import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminProfiles,
  auditLogs,
  citizenProfiles,
  employeeDepartments,
  employeeProfiles,
  roles,
  users,
} from '../db/schema.ts';
import { ensureDatabaseSeeded } from './seed.ts';

// Ephemeral in-memory fallback JWT secret if JWT_SECRET env var is not configured
const JWT_SIGNING_KEY = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
export const SESSION_COOKIE_NAME = 'ka_portal_session';
const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

// Server-side revoked token store (token SHA-256 -> expiry epoch ms) so logged-out JWTs cannot be reused
const revokedTokens = new Map<string, number>();

function hashTokenForRevocation(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function pruneExpiredRevocations(): void {
  const now = Date.now();
  for (const [key, expiresAt] of revokedTokens.entries()) {
    if (expiresAt <= now) {
      revokedTokens.delete(key);
    }
  }
}

export function revokeSessionToken(token: string): void {
  if (!token) return;
  pruneExpiredRevocations();
  let expiresAt = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;
  try {
    const decoded = jwt.decode(token) as { exp?: number } | null;
    if (decoded?.exp && Number.isFinite(decoded.exp)) {
      expiresAt = decoded.exp * 1000;
    }
  } catch {
    // use default session TTL
  }
  revokedTokens.set(hashTokenForRevocation(token), expiresAt);
}

export function isSessionTokenRevoked(token: string): boolean {
  if (!token) return false;
  const key = hashTokenForRevocation(token);
  const exp = revokedTokens.get(key);
  if (exp === undefined) return false;
  if (exp <= Date.now()) {
    revokedTokens.delete(key);
    return false;
  }
  return true;
}

export function normalizeIndianMobile(raw: string): string {
  const digits = raw.replace(/[\s\-()+]/g, '');
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return digits.slice(2);
  }
  if (/^0[6-9]\d{9}$/.test(digits)) {
    return digits.slice(1);
  }
  return digits;
}

export type PortalRole = 'admin' | 'employee' | 'citizen';

const REMOVED_ROLES = new Set(['municipal_officer', 'officer', 'super_admin']);

export function isRemovedRole(role: string | null | undefined): boolean {
  return Boolean(role && REMOVED_ROLES.has(role.toLowerCase()));
}

export function getRolePermissions(role: PortalRole, user?: AuthenticatedUser): string[] {
  switch (role) {
    case 'admin':
      return [
        'admin:manage_portal',
        'admin:manage_all_departments',
        'admin:manage_officers',
        'admin:assign_counters',
        'admin:manage_settings',
        'admin:analytics',
        'admin:audit_logs',
        'admin:backup_export',
        'officer:escalate_complaints',
        'officer:queue_operations',
        'officer:verify_documents',
        'officer:verify_complaints',
        'officer:approve_priority',
        'officer:transfer_tokens',
        'citizen:self_service',
      ];
    case 'employee': {
      const perms = [
        'officer:queue_operations',
        'officer:verify_documents',
        'officer:approve_priority',
      ];
      if (!user || !user.employeeProfile || user.employeeProfile.canApproveComplaints) {
        perms.push('officer:verify_complaints');
      }
      if (!user || !user.employeeProfile || user.employeeProfile.canTransferTokens) {
        perms.push('officer:transfer_tokens');
      }
      return perms;
    }
    case 'citizen':
    default:
      return ['citizen:self_service', 'citizen:book_tokens', 'citizen:file_complaints', 'citizen:submit_feedback'];
  }
}

export function getOfficerAssignedOfficeId(user: AuthenticatedUser): number | null {
  if (user.role !== 'employee') return null;
  return user.employeeProfile?.officeId ?? null;
}

export function getRoleDisplayLabel(role: PortalRole): string {
  if (role === 'admin') return 'Admin';
  if (role === 'employee') return 'Municipal Officer';
  return 'Citizen';
}

export interface AuthenticatedUser {
  id: number;
  uid: string | null;
  role: PortalRole;
  roleId: number;
  fullName: string;
  email: string;
  mobile: string | null;
  status: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  languagePref: string;
  adminProfile: {
    id: number;
    adminCode: string;
    officeId: number | null;
    departmentId: number | null;
    isSuperAdmin: boolean;
    approvalStatus: string;
  } | null;
  citizenProfile: {
    id: number;
    districtId: number | null;
    talukId: number | null;
    address: string | null;
    wardNumber: string | null;
    totalRewardPoints: number;
  } | null;
  employeeProfile: {
    id: number;
    employeeCode: string;
    officeId: number;
    departmentId: number;
    departmentIds: number[];
    counterNumber: string;
    designation: string;
    canApproveComplaints: boolean;
    canTransferTokens: boolean;
    canVerifyRewardPasses: boolean;
    approvalStatus: string;
    isActive: boolean;
  } | null;
}

export function getOfficerAssignedDepartmentIds(user: AuthenticatedUser): number[] {
  if (!user.employeeProfile) return [];
  const ids = Array.isArray(user.employeeProfile.departmentIds)
    ? user.employeeProfile.departmentIds
    : [];
  const merged = new Set<number>(ids);
  if (typeof user.employeeProfile.departmentId === 'number') {
    merged.add(user.employeeProfile.departmentId);
  }
  return Array.from(merged);
}

export function officerHasDepartmentAccess(user: AuthenticatedUser, departmentId: number): boolean {
  if (user.role === 'admin') return true;
  if (!user.employeeProfile) return false;
  return getOfficerAssignedDepartmentIds(user).includes(departmentId);
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

export function signSessionToken(payload: { userId: number; role: string; email: string }): string {
  return jwt.sign(payload, JWT_SIGNING_KEY, { expiresIn: '12h' });
}

export function verifySessionToken(token: string): { userId: number; role: string; email: string } | null {
  try {
    if (isSessionTokenRevoked(token)) {
      return null;
    }
    const decoded = jwt.verify(token, JWT_SIGNING_KEY) as {
      userId: number;
      role: string;
      email: string;
    };
    if (typeof decoded?.userId === 'number') {
      return decoded;
    }
    return null;
  } catch {
    return null;
  }
}

export function parseSessionCookie(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

function isSecureRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || xfProto.includes('https');
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function isCsrfSafeForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function getAccountAccessError(user: AuthenticatedUser): string | null {
  if (isRemovedRole(user.role)) {
    return 'This account belongs to a removed role and can no longer access the portal.';
  }
  if (user.status === 'pending_approval' && user.role !== 'admin') {
    return 'Your Municipal Officer registration is pending approval by the Municipal Administrator.';
  }
  if (user.status === 'rejected') {
    return 'Your account registration request was rejected by the Municipal Administrator.';
  }
  if (user.status !== 'active' && user.status !== 'pending_email_verification') {
    return 'Account is suspended. Contact the municipal administrator.';
  }
  if (user.role === 'employee' && user.employeeProfile) {
    if (user.employeeProfile.approvalStatus === 'pending') {
      return 'Your Municipal Officer registration is pending approval by the Municipal Administrator.';
    }
    if (user.employeeProfile.approvalStatus === 'rejected') {
      return 'Your Municipal Officer registration request was rejected.';
    }
    if (!user.employeeProfile.isActive) {
      return 'Your Municipal Officer account is currently suspended. Contact the Municipal Administrator.';
    }
  }
  return null;
}

export async function loadFullUser(userId: number): Promise<AuthenticatedUser | null> {
  const rows = await db
    .select({
      user: users,
      roleName: roles.name,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const [[aProfile], [cProfile], [eProfile], empDeptRows] = await Promise.all([
    db.select().from(adminProfiles).where(eq(adminProfiles.userId, row.user.id)).limit(1),
    db.select().from(citizenProfiles).where(eq(citizenProfiles.userId, row.user.id)).limit(1),
    db.select().from(employeeProfiles).where(eq(employeeProfiles.userId, row.user.id)).limit(1),
    db
      .select({
        departmentId: employeeDepartments.departmentId,
        isPrimary: employeeDepartments.isPrimary,
      })
      .from(employeeDepartments)
      .where(eq(employeeDepartments.employeeUserId, row.user.id)),
  ]);

  const resolvedDeptIds: number[] = [];
  if (eProfile) {
    const primaryFirst = [...empDeptRows].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    for (const d of primaryFirst) {
      if (!resolvedDeptIds.includes(d.departmentId)) resolvedDeptIds.push(d.departmentId);
    }
    if (!resolvedDeptIds.includes(eProfile.departmentId)) {
      resolvedDeptIds.unshift(eProfile.departmentId);
    }
  }

  return {
    id: row.user.id,
    uid: row.user.uid,
    role: row.roleName as PortalRole,
    roleId: row.user.roleId,
    fullName: row.user.fullName,
    email: row.user.email,
    mobile: row.user.mobile,
    status: row.user.status,
    emailVerified: Boolean(row.user.emailVerified),
    emailVerifiedAt: row.user.emailVerifiedAt ? new Date(row.user.emailVerifiedAt).toISOString() : null,
    languagePref: row.user.languagePref,
    adminProfile: aProfile
      ? {
          id: aProfile.id,
          adminCode: aProfile.adminCode,
          officeId: aProfile.officeId,
          departmentId: aProfile.departmentId,
          isSuperAdmin: aProfile.isSuperAdmin,
          approvalStatus: aProfile.approvalStatus,
        }
      : null,
    citizenProfile: cProfile
      ? {
          id: cProfile.id,
          districtId: cProfile.districtId,
          talukId: cProfile.talukId,
          address: cProfile.address,
          wardNumber: cProfile.wardNumber,
          totalRewardPoints: cProfile.totalRewardPoints,
        }
      : null,
    employeeProfile: eProfile
      ? {
          id: eProfile.id,
          employeeCode: eProfile.employeeCode,
          officeId: eProfile.officeId,
          departmentId: eProfile.departmentId,
          departmentIds: resolvedDeptIds,
          counterNumber: eProfile.counterNumber,
          designation: eProfile.designation,
          canApproveComplaints: eProfile.canApproveComplaints,
          canTransferTokens: eProfile.canTransferTokens,
          canVerifyRewardPasses: eProfile.canVerifyRewardPasses,
          approvalStatus: eProfile.approvalStatus,
          isActive: eProfile.isActive,
        }
      : null,
  };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await ensureDatabaseSeeded();
    const authHeader = req.headers.authorization;
    let token = '';
    let usingCookieAuth = false;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const cookieToken = parseSessionCookie(req);
      if (cookieToken) {
        if (!isCsrfSafeForCookieMutation(req)) {
          return res.status(403).json({ error: 'Cross-site state-changing request blocked.' });
        }
        token = cookieToken;
        usingCookieAuth = true;
      }
    }

    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }

    const jwtPayload = verifySessionToken(token);
    if (jwtPayload) {
      const user = await loadFullUser(jwtPayload.userId);
      if (!user) {
        if (usingCookieAuth) clearSessionCookie(req, res);
        return res.status(401).json({ error: 'Session expired or user not found.' });
      }
      const accessErr = getAccountAccessError(user);
      if (accessErr) {
        if (usingCookieAuth) clearSessionCookie(req, res);
        return res.status(403).json({ error: accessErr });
      }
      req.authUser = user;
      return next();
    }

    if (usingCookieAuth) clearSessionCookie(req, res);
    return res.status(401).json({ error: 'Invalid or expired authentication session.' });
  } catch (err) {
    console.error('Authentication error:', err);
    return res.status(500).json({ error: 'Authentication service temporarily unavailable.' });
  }
};

export const requireRole = (...allowed: PortalRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowed.includes(req.authUser.role)) {
      const allowedLabels = allowed.map((r) => getRoleDisplayLabel(r)).join(' / ');
      return res.status(403).json({
        error: `Access denied. This portal section is restricted to ${allowedLabels} accounts.`,
      });
    }
    next();
  };
};

export async function logAudit(params: {
  actorUserId?: number | null;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  previousValue?: unknown;
  newValue?: unknown;
  relatedTokenId?: number | null;
  relatedApplicationId?: number | null;
  details?: Record<string, unknown>;
  ipAddress?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorRole: params.actorRole ?? 'system',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId != null ? String(params.entityId) : null,
      previousValueJson:
        params.previousValue !== undefined ? JSON.stringify(params.previousValue) : null,
      newValueJson: params.newValue !== undefined ? JSON.stringify(params.newValue) : null,
      relatedTokenId: params.relatedTokenId ?? null,
      relatedApplicationId: params.relatedApplicationId ?? null,
      detailsJson: params.details ? JSON.stringify(params.details) : null,
      ipAddress: params.ipAddress ?? null,
    });
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}
