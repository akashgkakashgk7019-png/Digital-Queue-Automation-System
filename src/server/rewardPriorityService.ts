import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  applicationRewardPriorities,
  applications,
  applicationStageHistory,
  appointments,
  citizenProfiles,
  departments,
  municipalOffices,
  priorityApprovals,
  queueTransactions,
  rewardPoints,
  roles,
  services,
  systemSettings,
  tokens,
  users,
} from '../db/schema.ts';
import { type AuthRequest, getOfficerAssignedDepartmentIds, logAudit } from './auth.ts';
import { fetchEmployeeDepartmentMap } from './applicationAssignmentService.ts';
import { createInAppNotification } from './notifications.ts';
import { emitQueueUpdate, emitUserNotification } from './socket.ts';

type AuthUser = NonNullable<AuthRequest['authUser']>;

export type RewardPriorityLevel = 'first_priority' | 'second_priority';
export type ApplicationPriorityLevel = 'normal' | RewardPriorityLevel;

/**
 * Statutory / legal / emergency priorities (from priority_approvals) use scores 100-150.
 * Reward-based priorities are strictly below statutory scores so they NEVER override
 * legally mandated or medical emergency priorities.
 */
export const REWARD_PRIORITY_SCORES: Record<ApplicationPriorityLevel, number> = {
  normal: 0,
  second_priority: 30,
  first_priority: 60,
};

export const ELIGIBLE_APP_STATUSES = ['submitted', 'under_review', 'missing_documents'] as const;
export const CLOSED_TOKEN_STATUSES = ['completed', 'cancelled'] as const;

export interface RewardPriorityConfig {
  eligibilityThreshold: number;
  secondPriorityPoints: number;
  firstPriorityPoints: number;
}

export class RewardPriorityError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, message: string, code = 'REWARD_PRIORITY_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === '23505' || e.cause?.code === '23505';
}

export function formatPriorityLabel(level: string): string {
  if (level === 'first_priority') return 'First Priority';
  if (level === 'second_priority') return 'Second Priority';
  return 'Normal Priority';
}

export function priorityLevelRank(level: string | null | undefined): number {
  if (level === 'first_priority') return 2;
  if (level === 'second_priority') return 1;
  return 0;
}

export async function getRewardPriorityConfig(): Promise<RewardPriorityConfig> {
  const rows = await db
    .select()
    .from(systemSettings)
    .where(
      inArray(systemSettings.key, [
        'priority_reward_threshold',
        'reward_second_priority_points',
        'reward_first_priority_points',
      ])
    );

  const map = new Map(rows.map((r) => [r.key, Number(r.value)]));
  const eligibilityThreshold =
    Number.isFinite(map.get('priority_reward_threshold')) && (map.get('priority_reward_threshold') as number) > 0
      ? Math.floor(map.get('priority_reward_threshold') as number)
      : 50;
  const secondPriorityPoints =
    Number.isFinite(map.get('reward_second_priority_points')) && (map.get('reward_second_priority_points') as number) > 0
      ? Math.floor(map.get('reward_second_priority_points') as number)
      : Math.max(50, eligibilityThreshold);
  const firstPriorityPoints =
    Number.isFinite(map.get('reward_first_priority_points')) && (map.get('reward_first_priority_points') as number) > 0
      ? Math.floor(map.get('reward_first_priority_points') as number)
      : Math.max(100, secondPriorityPoints + 50);

  return {
    eligibilityThreshold,
    secondPriorityPoints,
    firstPriorityPoints,
  };
}

export async function updateRewardPriorityConfig(params: {
  actor: AuthUser;
  eligibilityThreshold: number;
  secondPriorityPoints: number;
  firstPriorityPoints: number;
  ipAddress?: string;
}): Promise<RewardPriorityConfig> {
  if (params.actor.role !== 'admin') {
    throw new RewardPriorityError(
      403,
      'Only Administrators can update reward priority thresholds.',
      'FORBIDDEN_ADMIN_ONLY'
    );
  }

  const eligibility = Math.floor(Number(params.eligibilityThreshold));
  const secondPts = Math.floor(Number(params.secondPriorityPoints));
  const firstPts = Math.floor(Number(params.firstPriorityPoints));

  if (
    !Number.isInteger(eligibility) ||
    !Number.isInteger(secondPts) ||
    !Number.isInteger(firstPts) ||
    eligibility < 1 ||
    secondPts < 1 ||
    firstPts < 1 ||
    eligibility > 10000 ||
    secondPts > 10000 ||
    firstPts > 10000
  ) {
    throw new RewardPriorityError(
      400,
      'Threshold values must be positive whole numbers between 1 and 10000.',
      'INVALID_THRESHOLDS'
    );
  }
  if (secondPts < eligibility) {
    throw new RewardPriorityError(
      400,
      'Second Priority points must be greater than or equal to the eligibility threshold.',
      'INVALID_TIER_ORDER'
    );
  }
  if (firstPts <= secondPts) {
    throw new RewardPriorityError(
      400,
      'First Priority points must be strictly greater than Second Priority points.',
      'INVALID_TIER_ORDER'
    );
  }

  const prev = await getRewardPriorityConfig();
  const entries: Array<{ key: string; value: string; description: string }> = [
    {
      key: 'priority_reward_threshold',
      value: String(eligibility),
      description: 'Minimum available reward points required for priority eligibility',
    },
    {
      key: 'reward_second_priority_points',
      value: String(secondPts),
      description: 'Reward points redeemed for Second Priority on a citizen application',
    },
    {
      key: 'reward_first_priority_points',
      value: String(firstPts),
      description: 'Reward points redeemed for First Priority on a citizen application',
    },
  ];

  await db.transaction(async (tx) => {
    for (const item of entries) {
      await tx
        .insert(systemSettings)
        .values({
          key: item.key,
          value: item.value,
          description: item.description,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: {
            value: item.value,
            description: item.description,
            updatedAt: new Date(),
          },
        });
    }
  });

  const nextConfig = {
    eligibilityThreshold: eligibility,
    secondPriorityPoints: secondPts,
    firstPriorityPoints: firstPts,
  };

  await logAudit({
    actorUserId: params.actor.id,
    actorRole: params.actor.role,
    action: 'REWARD_PRIORITY_CONFIG_UPDATED',
    entityType: 'system_settings',
    previousValue: prev as unknown as Record<string, unknown>,
    newValue: nextConfig as unknown as Record<string, unknown>,
    ipAddress: params.ipAddress,
  });

  return nextConfig;
}

async function resolveOfficerScope(actor: AuthUser): Promise<{
  officeId: number;
  departmentIds: number[];
}> {
  if (!actor.employeeProfile || !actor.employeeProfile.officeId) {
    throw new RewardPriorityError(
      403,
      'Municipal Officer office assignment is required to manage application priority.',
      'OFFICER_SCOPE_MISSING'
    );
  }
  const deptMap = await fetchEmployeeDepartmentMap([actor.id]);
  const assignedList = deptMap.get(actor.id) || [];
  let departmentIds = assignedList.map((d) => d.departmentId);
  if (departmentIds.length === 0) {
    departmentIds = getOfficerAssignedDepartmentIds(actor);
  }
  if (departmentIds.length === 0) {
    throw new RewardPriorityError(
      403,
      'No departments are assigned to your Municipal Officer profile.',
      'OFFICER_NO_DEPARTMENTS'
    );
  }
  return {
    officeId: actor.employeeProfile.officeId,
    departmentIds,
  };
}

function assertStaffActor(actor: AuthUser) {
  if (actor.role !== 'admin' && actor.role !== 'employee') {
    throw new RewardPriorityError(
      403,
      'Citizens cannot assign or manage application priority. Only an authorized Municipal Officer or Administrator may apply reward points.',
      'FORBIDDEN_CITIZEN_SELF_PRIORITY'
    );
  }
}

export async function searchCitizensWithRewards(params: {
  actor: AuthUser;
  search?: string;
  limit?: number;
}) {
  assertStaffActor(params.actor);
  const config = await getRewardPriorityConfig();
  const limit = Math.min(Math.max(Number(params.limit || 40), 1), 100);
  const q = (params.search || '').trim();

  let scopedCitizenIds: number[] | null = null;
  let officerScope: { officeId: number; departmentIds: number[] } | null = null;

  if (params.actor.role === 'employee') {
    officerScope = await resolveOfficerScope(params.actor);
    const scopedApps = await db
      .selectDistinct({ citizenUserId: applications.citizenUserId })
      .from(applications)
      .innerJoin(services, eq(applications.serviceId, services.id))
      .where(
        and(
          eq(applications.officeId, officerScope.officeId),
          inArray(services.departmentId, officerScope.departmentIds)
        )
      );
    scopedCitizenIds = scopedApps.map((r) => r.citizenUserId);
    if (scopedCitizenIds.length === 0) {
      return { config, citizens: [] };
    }
  }

  const conditions = [eq(roles.name, 'citizen'), eq(users.status, 'active')];
  if (scopedCitizenIds !== null) {
    conditions.push(inArray(users.id, scopedCitizenIds));
  }
  if (q) {
    const pattern = `%${q}%`;
    conditions.push(
      or(ilike(users.fullName, pattern), ilike(users.email, pattern), ilike(users.mobile, pattern))!
    );
  }

  const citizenRows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      mobile: users.mobile,
      totalRewardPoints: citizenProfiles.totalRewardPoints,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .leftJoin(citizenProfiles, eq(citizenProfiles.userId, users.id))
    .where(and(...conditions))
    .orderBy(desc(sql`COALESCE(${citizenProfiles.totalRewardPoints}, 0)`), asc(users.fullName))
    .limit(limit);

  if (citizenRows.length === 0) {
    return { config, citizens: [] };
  }

  const ids = citizenRows.map((c) => c.id);

  // Compute earned and redeemed totals from reward_points ledger
  const ledgerRows = await db
    .select({
      citizenUserId: rewardPoints.citizenUserId,
      earned: sql<number>`COALESCE(SUM(CASE WHEN ${rewardPoints.pointsDelta} > 0 THEN ${rewardPoints.pointsDelta} ELSE 0 END), 0)`,
      redeemed: sql<number>`COALESCE(SUM(CASE WHEN ${rewardPoints.pointsDelta} < 0 THEN ABS(${rewardPoints.pointsDelta}) ELSE 0 END), 0)`,
    })
    .from(rewardPoints)
    .where(inArray(rewardPoints.citizenUserId, ids))
    .groupBy(rewardPoints.citizenUserId);

  const ledgerMap = new Map(
    ledgerRows.map((r) => [
      r.citizenUserId,
      { earned: Number(r.earned || 0), redeemed: Number(r.redeemed || 0) },
    ])
  );

  // Count applications (scoped for officer, all for admin)
  const appConds = [inArray(applications.citizenUserId, ids)];
  if (officerScope) {
    appConds.push(eq(applications.officeId, officerScope.officeId));
    appConds.push(inArray(services.departmentId, officerScope.departmentIds));
  }
  const appCountRows = await db
    .select({
      citizenUserId: applications.citizenUserId,
      totalApps: sql<number>`COUNT(*)`,
      eligibleApps: sql<number>`SUM(CASE WHEN ${applications.status} IN ('submitted', 'under_review', 'missing_documents') AND ${applications.priorityLevel} = 'normal' THEN 1 ELSE 0 END)`,
      prioritizedApps: sql<number>`SUM(CASE WHEN ${applications.priorityLevel} != 'normal' THEN 1 ELSE 0 END)`,
    })
    .from(applications)
    .innerJoin(services, eq(applications.serviceId, services.id))
    .where(and(...appConds))
    .groupBy(applications.citizenUserId);

  const appCountMap = new Map(
    appCountRows.map((r) => [
      r.citizenUserId,
      {
        totalApps: Number(r.totalApps || 0),
        eligibleApps: Number(r.eligibleApps || 0),
        prioritizedApps: Number(r.prioritizedApps || 0),
      },
    ])
  );

  return {
    config,
    citizens: citizenRows.map((c) => {
      const availablePoints = Math.max(0, Number(c.totalRewardPoints ?? 0));
      const ledger = ledgerMap.get(c.id);
      const counts = appCountMap.get(c.id) || { totalApps: 0, eligibleApps: 0, prioritizedApps: 0 };
      return {
        id: c.id,
        fullName: c.fullName,
        email: c.email,
        mobile: c.mobile,
        availablePoints,
        earnedPoints: ledger?.earned ?? availablePoints,
        redeemedPoints: ledger?.redeemed ?? 0,
        isEligible: availablePoints >= config.eligibilityThreshold,
        eligibleForSecondPriority:
          availablePoints >= config.eligibilityThreshold && availablePoints >= config.secondPriorityPoints,
        eligibleForFirstPriority:
          availablePoints >= config.eligibilityThreshold && availablePoints >= config.firstPriorityPoints,
        totalApplications: counts.totalApps,
        eligibleApplications: counts.eligibleApps,
        prioritizedApplications: counts.prioritizedApps,
      };
    }),
  };
}

export async function getCitizenApplicationsWithPriority(params: {
  actor: AuthUser;
  citizenUserId: number;
}) {
  assertStaffActor(params.actor);
  const config = await getRewardPriorityConfig();

  const [citizenRow] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      mobile: users.mobile,
      roleName: roles.name,
      totalRewardPoints: citizenProfiles.totalRewardPoints,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .leftJoin(citizenProfiles, eq(citizenProfiles.userId, users.id))
    .where(eq(users.id, params.citizenUserId))
    .limit(1);

  if (!citizenRow || citizenRow.roleName !== 'citizen') {
    throw new RewardPriorityError(404, 'Citizen account not found.', 'CITIZEN_NOT_FOUND');
  }

  let officerScope: { officeId: number; departmentIds: number[] } | null = null;
  if (params.actor.role === 'employee') {
    officerScope = await resolveOfficerScope(params.actor);
  }

  const appConds = [eq(applications.citizenUserId, citizenRow.id)];
  if (officerScope) {
    appConds.push(eq(applications.officeId, officerScope.officeId));
    appConds.push(inArray(services.departmentId, officerScope.departmentIds));
  }

  const rows = await db
    .select({
      application: applications,
      appointment: appointments,
      token: tokens,
      service: services,
      department: departments,
      office: municipalOffices,
    })
    .from(applications)
    .innerJoin(appointments, eq(applications.appointmentId, appointments.id))
    .leftJoin(tokens, eq(tokens.appointmentId, appointments.id))
    .innerJoin(services, eq(applications.serviceId, services.id))
    .innerJoin(departments, eq(services.departmentId, departments.id))
    .innerJoin(municipalOffices, eq(applications.officeId, municipalOffices.id))
    .where(and(...appConds))
    .orderBy(desc(applications.createdAt));

  const approverIds = Array.from(
    new Set(
      rows
        .map((r) => r.application.priorityApprovedBy)
        .filter((id): id is number => typeof id === 'number')
    )
  );
  const approverMap = new Map<number, string>();
  if (approverIds.length > 0) {
    const uRows = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(inArray(users.id, approverIds));
    for (const u of uRows) approverMap.set(u.id, u.fullName);
  }

  // Check statutory priority approvals on these tokens so UI can display precedence badge
  const tokenIds = rows.map((r) => r.token?.id).filter((id): id is number => typeof id === 'number');
  const statutoryTokenSet = new Set<number>();
  if (tokenIds.length > 0) {
    const statRows = await db
      .select({ tokenId: priorityApprovals.tokenId })
      .from(priorityApprovals)
      .where(and(inArray(priorityApprovals.tokenId, tokenIds), eq(priorityApprovals.status, 'approved')));
    for (const s of statRows) statutoryTokenSet.add(s.tokenId);
  }

  const [ledgerAgg] = await db
    .select({
      earned: sql<number>`COALESCE(SUM(CASE WHEN ${rewardPoints.pointsDelta} > 0 THEN ${rewardPoints.pointsDelta} ELSE 0 END), 0)`,
      redeemed: sql<number>`COALESCE(SUM(CASE WHEN ${rewardPoints.pointsDelta} < 0 THEN ABS(${rewardPoints.pointsDelta}) ELSE 0 END), 0)`,
    })
    .from(rewardPoints)
    .where(eq(rewardPoints.citizenUserId, citizenRow.id));

  const availablePoints = Math.max(0, Number(citizenRow.totalRewardPoints ?? 0));

  return {
    config,
    citizen: {
      id: citizenRow.id,
      fullName: citizenRow.fullName,
      email: citizenRow.email,
      mobile: citizenRow.mobile,
      availablePoints,
      earnedPoints: Number(ledgerAgg?.earned || 0) || availablePoints,
      redeemedPoints: Number(ledgerAgg?.redeemed || 0),
      isEligible: availablePoints >= config.eligibilityThreshold,
      eligibleForSecondPriority:
        availablePoints >= config.eligibilityThreshold && availablePoints >= config.secondPriorityPoints,
      eligibleForFirstPriority:
        availablePoints >= config.eligibilityThreshold && availablePoints >= config.firstPriorityPoints,
    },
    applications: rows.map((r) => {
      const app = r.application;
      const tok = r.token;
      const isAppActive = (ELIGIBLE_APP_STATUSES as readonly string[]).includes(app.status);
      const isTokenClosed = tok ? (CLOSED_TOKEN_STATUSES as readonly string[]).includes(tok.status) : false;
      const alreadyPrioritized = app.priorityLevel !== 'normal';
      const hasStatutoryPriority = tok ? statutoryTokenSet.has(tok.id) : false;

      let eligibilityStatus:
        | 'eligible'
        | 'already_prioritized'
        | 'closed_application'
        | 'insufficient_points' = 'eligible';
      let eligibilityNote = 'Eligible for reward-based priority.';

      if (alreadyPrioritized) {
        eligibilityStatus = 'already_prioritized';
        eligibilityNote = `${formatPriorityLabel(app.priorityLevel)} already applied (${app.rewardPointsUsed} pts).`;
      } else if (!isAppActive || isTokenClosed) {
        eligibilityStatus = 'closed_application';
        eligibilityNote = 'Completed, rejected, or cancelled applications cannot receive reward priority.';
      } else if (
        availablePoints < config.eligibilityThreshold ||
        availablePoints < config.secondPriorityPoints
      ) {
        eligibilityStatus = 'insufficient_points';
        eligibilityNote = `Requires at least ${Math.max(config.eligibilityThreshold, config.secondPriorityPoints)} available reward points.`;
      }

      return {
        id: app.id,
        applicationNumber: app.applicationNumber,
        appointmentCode: r.appointment.appointmentCode,
        appointmentDate: r.appointment.appointmentDate,
        reportingTime: r.appointment.reportingTime,
        tokenId: tok?.id ?? null,
        tokenNumber: tok?.tokenNumber ?? r.appointment.appointmentCode,
        tokenStatus: tok?.status ?? 'waiting',
        tokenPriorityScore: tok?.priorityScore ?? 0,
        hasStatutoryPriority,
        status: app.status,
        priorityLevel: app.priorityLevel as ApplicationPriorityLevel,
        rewardPointsUsed: app.rewardPointsUsed,
        priorityApprovedBy: app.priorityApprovedBy,
        priorityApprovedByName: app.priorityApprovedBy
          ? approverMap.get(app.priorityApprovedBy) || `Staff #${app.priorityApprovedBy}`
          : null,
        priorityApprovedRole: app.priorityApprovedRole,
        priorityApprovedAt: app.priorityApprovedAt,
        priorityReason: app.priorityReason,
        officeId: r.office.id,
        officeNameEn: r.office.nameEn,
        departmentId: r.department.id,
        departmentNameEn: r.department.nameEn,
        serviceId: r.service.id,
        serviceNameEn: r.service.nameEn,
        createdAt: app.createdAt,
        eligibilityStatus,
        eligibilityNote,
        canApplySecondPriority:
          eligibilityStatus === 'eligible' && availablePoints >= config.secondPriorityPoints,
        canApplyFirstPriority:
          eligibilityStatus === 'eligible' && availablePoints >= config.firstPriorityPoints,
        canCancelPriority: alreadyPrioritized && isAppActive && !isTokenClosed,
      };
    }),
  };
}

export async function applyApplicationRewardPriority(params: {
  actor: AuthUser;
  applicationId: number;
  priorityLevel: RewardPriorityLevel;
  reason: string;
  ipAddress?: string;
}) {
  assertStaffActor(params.actor);

  const appId = Number(params.applicationId);
  if (!Number.isInteger(appId) || appId <= 0) {
    throw new RewardPriorityError(400, 'Valid applicationId is required.', 'INVALID_APPLICATION_ID');
  }

  if (params.priorityLevel !== 'first_priority' && params.priorityLevel !== 'second_priority') {
    throw new RewardPriorityError(
      400,
      'Priority level must be "first_priority" or "second_priority".',
      'INVALID_PRIORITY_LEVEL'
    );
  }

  const cleanReason = String(params.reason || '').trim();
  if (cleanReason.length < 5) {
    throw new RewardPriorityError(
      400,
      'A clear approval reason (at least 5 characters) is mandatory.',
      'REASON_REQUIRED'
    );
  }
  if (cleanReason.length > 500) {
    throw new RewardPriorityError(
      400,
      'Approval reason cannot exceed 500 characters.',
      'REASON_TOO_LONG'
    );
  }

  let officerScope: { officeId: number; departmentIds: number[] } | null = null;
  if (params.actor.role === 'employee') {
    officerScope = await resolveOfficerScope(params.actor);
  }

  const config = await getRewardPriorityConfig();
  const requiredPoints =
    params.priorityLevel === 'first_priority'
      ? config.firstPriorityPoints
      : config.secondPriorityPoints;
  const rewardScore = REWARD_PRIORITY_SCORES[params.priorityLevel];

  // Pre-fetch application + service metadata to enforce RBAC before acquiring user lock
  const [metaRow] = await db
    .select({
      appId: applications.id,
      citizenUserId: applications.citizenUserId,
      officeId: applications.officeId,
      serviceId: applications.serviceId,
      departmentId: services.departmentId,
      serviceNameEn: services.nameEn,
      departmentNameEn: departments.nameEn,
      officeNameEn: municipalOffices.nameEn,
    })
    .from(applications)
    .innerJoin(services, eq(applications.serviceId, services.id))
    .innerJoin(departments, eq(services.departmentId, departments.id))
    .innerJoin(municipalOffices, eq(applications.officeId, municipalOffices.id))
    .where(eq(applications.id, appId))
    .limit(1);

  if (!metaRow) {
    throw new RewardPriorityError(404, 'Citizen application not found.', 'APPLICATION_NOT_FOUND');
  }

  if (officerScope) {
    if (
      metaRow.officeId !== officerScope.officeId ||
      !officerScope.departmentIds.includes(metaRow.departmentId)
    ) {
      throw new RewardPriorityError(
        403,
        'Access denied. Municipal Officers can only apply reward priority to applications within their assigned municipal office and assigned departments.',
        'FORBIDDEN_DEPARTMENT_SCOPE'
      );
    }
  }

  try {
    const result = await db.transaction(async (tx) => {
      // 1. Acquire deterministic row locks: citizen user -> application -> token
      const [lockedCitizen] = await tx
        .select({ id: users.id, fullName: users.fullName, email: users.email })
        .from(users)
        .where(eq(users.id, metaRow.citizenUserId))
        .for('update');

      if (!lockedCitizen) {
        throw new RewardPriorityError(404, 'Citizen account not found.', 'CITIZEN_NOT_FOUND');
      }

      const [lockedApp] = await tx
        .select()
        .from(applications)
        .where(eq(applications.id, appId))
        .for('update');

      if (!lockedApp) {
        throw new RewardPriorityError(404, 'Citizen application not found.', 'APPLICATION_NOT_FOUND');
      }

      if (!(ELIGIBLE_APP_STATUSES as readonly string[]).includes(lockedApp.status)) {
        throw new RewardPriorityError(
          409,
          `Application ${lockedApp.applicationNumber} is already "${lockedApp.status}" and cannot receive priority.`,
          'APPLICATION_NOT_ELIGIBLE'
        );
      }

      if (lockedApp.priorityLevel !== 'normal') {
        throw new RewardPriorityError(
          409,
          `Reward priority (${formatPriorityLabel(lockedApp.priorityLevel)}) has already been applied to application ${lockedApp.applicationNumber}.`,
          'DUPLICATE_APPLICATION_PRIORITY'
        );
      }

      const [existingActiveRecord] = await tx
        .select({ id: applicationRewardPriorities.id })
        .from(applicationRewardPriorities)
        .where(
          and(
            eq(applicationRewardPriorities.applicationId, appId),
            eq(applicationRewardPriorities.status, 'approved')
          )
        )
        .limit(1);

      if (existingActiveRecord) {
        throw new RewardPriorityError(
          409,
          `Reward priority has already been redeemed for application ${lockedApp.applicationNumber}.`,
          'DUPLICATE_REDEMPTION'
        );
      }

      const [lockedToken] = await tx
        .select()
        .from(tokens)
        .where(eq(tokens.appointmentId, lockedApp.appointmentId))
        .for('update');

      if (lockedToken && (CLOSED_TOKEN_STATUSES as readonly string[]).includes(lockedToken.status)) {
        throw new RewardPriorityError(
          409,
          `Token ${lockedToken.tokenNumber} is already "${lockedToken.status}" and cannot be prioritized.`,
          'TOKEN_CLOSED'
        );
      }

      // 2. Lock / ensure citizen_profiles row and verify real-time available reward points
      let [profile] = await tx
        .select()
        .from(citizenProfiles)
        .where(eq(citizenProfiles.userId, lockedCitizen.id))
        .for('update');

      if (!profile) {
        const [insertedProfile] = await tx
          .insert(citizenProfiles)
          .values({ userId: lockedCitizen.id, totalRewardPoints: 0 })
          .returning();
        profile = insertedProfile;
      }

      const pointsBefore = Math.max(0, Number(profile.totalRewardPoints || 0));

      if (pointsBefore < config.eligibilityThreshold) {
        throw new RewardPriorityError(
          400,
          `Citizen has ${pointsBefore} reward points. Minimum ${config.eligibilityThreshold} points are required to unlock priority benefits.`,
          'BELOW_ELIGIBILITY_THRESHOLD'
        );
      }

      if (pointsBefore < requiredPoints) {
        throw new RewardPriorityError(
          400,
          `Insufficient reward points for ${formatPriorityLabel(params.priorityLevel)}. Available: ${pointsBefore} pts, Required: ${requiredPoints} pts.`,
          'INSUFFICIENT_REWARD_POINTS'
        );
      }

      const pointsRemaining = pointsBefore - requiredPoints;
      const now = new Date();
      const priorityLabel = formatPriorityLabel(params.priorityLevel);

      // 3. Deduct points atomically in both reward_points ledger and citizen_profiles
      await tx.insert(rewardPoints).values({
        citizenUserId: lockedCitizen.id,
        complaintId: null,
        applicationId: lockedApp.id,
        pointsDelta: -requiredPoints,
        transactionType: 'priority_debit',
        transactionStatus: 'completed',
        referenceCode: lockedApp.applicationNumber,
        reason: `Redeemed for ${priorityLabel} on Application ${lockedApp.applicationNumber} (${metaRow.serviceNameEn}) — ${cleanReason}`,
        awardedBy: params.actor.id,
      });

      await tx
        .update(citizenProfiles)
        .set({ totalRewardPoints: pointsRemaining })
        .where(eq(citizenProfiles.userId, lockedCitizen.id));

      // 4. Record immutable reward priority transaction
      const [txRecord] = await tx
        .insert(applicationRewardPriorities)
        .values({
          citizenUserId: lockedCitizen.id,
          applicationId: lockedApp.id,
          tokenId: lockedToken?.id ?? null,
          officeId: metaRow.officeId,
          departmentId: metaRow.departmentId,
          serviceId: metaRow.serviceId,
          pointsBefore,
          pointsUsed: requiredPoints,
          pointsRemaining,
          priorityLevel: params.priorityLevel,
          status: 'approved',
          appliedByUserId: params.actor.id,
          appliedByRole: params.actor.role,
          reason: cleanReason,
        })
        .returning();

      // 5. Update application priority columns
      const [updatedApp] = await tx
        .update(applications)
        .set({
          priorityLevel: params.priorityLevel,
          rewardPointsUsed: requiredPoints,
          priorityApprovedBy: params.actor.id,
          priorityApprovedRole: params.actor.role,
          priorityApprovedAt: now,
          priorityReason: cleanReason,
          updatedAt: now,
        })
        .where(eq(applications.id, lockedApp.id))
        .returning();

      // 6. Update linked appointment & token priority within same office/department/service queue
      //    while strictly preserving higher statutory/emergency priority scores!
      await tx
        .update(appointments)
        .set({ priorityApplied: true })
        .where(eq(appointments.id, lockedApp.appointmentId));

      let updatedTokenScore = lockedToken?.priorityScore ?? 0;
      if (lockedToken) {
        const nextScore = Math.max(lockedToken.priorityScore, rewardScore);
        updatedTokenScore = nextScore;
        const preserveStatutoryCat =
          lockedToken.priorityScore >= 100 &&
          lockedToken.priorityCategory &&
          lockedToken.priorityCategory !== 'none' &&
          lockedToken.priorityCategory !== 'standard';

        await tx
          .update(tokens)
          .set({
            priorityScore: nextScore,
            priorityCategory: preserveStatutoryCat
              ? lockedToken.priorityCategory
              : `reward_${params.priorityLevel}`,
          })
          .where(eq(tokens.id, lockedToken.id));

        await tx.insert(queueTransactions).values({
          tokenId: lockedToken.id,
          actorUserId: params.actor.id,
          fromStatus: lockedToken.status,
          toStatus: lockedToken.status,
          notes: `Reward ${priorityLabel} applied (${requiredPoints} pts redeemed by ${params.actor.role} ${params.actor.fullName}): ${cleanReason}`,
        });
      }

      // 7. Record stage history note
      await tx.insert(applicationStageHistory).values({
        applicationId: lockedApp.id,
        stage: lockedApp.status === 'submitted' ? 'application_submitted' : 'documents_under_verification',
        remarks: `${priorityLabel} granted using ${requiredPoints} reward points by ${params.actor.fullName} (${params.actor.role === 'admin' ? 'Administrator' : 'Municipal Officer'}). Reason: ${cleanReason}`,
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
      });

      return {
        transaction: txRecord,
        application: updatedApp,
        citizen: lockedCitizen,
        token: lockedToken
          ? { id: lockedToken.id, tokenNumber: lockedToken.tokenNumber, priorityScore: updatedTokenScore }
          : null,
        pointsBefore,
        pointsUsed: requiredPoints,
        pointsRemaining,
      };
    });

    const priorityLabel = formatPriorityLabel(params.priorityLevel);
    const actorTitle = params.actor.role === 'admin' ? 'Administrator' : 'Municipal Officer';

    await logAudit({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action: 'REWARD_PRIORITY_APPLIED',
      entityType: 'applications',
      entityId: result.application.id,
      relatedTokenId: result.token?.id,
      previousValue: {
        priorityLevel: 'normal',
        rewardPointsUsed: 0,
        citizenPoints: result.pointsBefore,
      },
      newValue: {
        priorityLevel: params.priorityLevel,
        pointsUsed: result.pointsUsed,
        pointsRemaining: result.pointsRemaining,
        reason: cleanReason,
        transactionId: result.transaction.id,
      },
      ipAddress: params.ipAddress,
    });

    const notifTitle = `${priorityLabel} Approved — ${result.application.applicationNumber}`;
    const notifMessage = `Your application ${result.application.applicationNumber} (${metaRow.serviceNameEn} · ${metaRow.departmentNameEn}) has been assigned ${priorityLabel} by ${actorTitle} ${params.actor.fullName}. ${result.pointsUsed} reward points were redeemed (${result.pointsRemaining} pts remaining). Reason: ${cleanReason}`;

    await createInAppNotification({
      userId: result.citizen.id,
      title: notifTitle,
      message: notifMessage,
      type: 'reward',
    });

    emitUserNotification(result.citizen.id, {
      title: notifTitle,
      message: notifMessage,
      type: 'reward',
      applicationId: result.application.id,
      priorityLevel: params.priorityLevel,
      pointsRemaining: result.pointsRemaining,
    });

    emitQueueUpdate(metaRow.officeId, {
      action: 'reward_priority_applied',
      applicationId: result.application.id,
      tokenId: result.token?.id ?? null,
      priorityLevel: params.priorityLevel,
    });

    return result;
  } catch (err) {
    if (err instanceof RewardPriorityError) throw err;
    if (isPgUniqueViolation(err)) {
      throw new RewardPriorityError(
        409,
        'Reward priority has already been applied to this application. Duplicate redemption is prevented.',
        'DUPLICATE_REDEMPTION'
      );
    }
    throw err;
  }
}

export async function cancelApplicationRewardPriority(params: {
  actor: AuthUser;
  applicationId: number;
  cancelReason: string;
  ipAddress?: string;
}) {
  assertStaffActor(params.actor);

  const appId = Number(params.applicationId);
  if (!Number.isInteger(appId) || appId <= 0) {
    throw new RewardPriorityError(400, 'Valid applicationId is required.', 'INVALID_APPLICATION_ID');
  }

  const cleanReason = String(params.cancelReason || '').trim();
  if (cleanReason.length < 5) {
    throw new RewardPriorityError(
      400,
      'A cancellation reason (at least 5 characters) is mandatory.',
      'CANCEL_REASON_REQUIRED'
    );
  }

  let officerScope: { officeId: number; departmentIds: number[] } | null = null;
  if (params.actor.role === 'employee') {
    officerScope = await resolveOfficerScope(params.actor);
  }

  const [metaRow] = await db
    .select({
      appId: applications.id,
      citizenUserId: applications.citizenUserId,
      officeId: applications.officeId,
      departmentId: services.departmentId,
      serviceNameEn: services.nameEn,
    })
    .from(applications)
    .innerJoin(services, eq(applications.serviceId, services.id))
    .where(eq(applications.id, appId))
    .limit(1);

  if (!metaRow) {
    throw new RewardPriorityError(404, 'Citizen application not found.', 'APPLICATION_NOT_FOUND');
  }

  if (officerScope) {
    if (
      metaRow.officeId !== officerScope.officeId ||
      !officerScope.departmentIds.includes(metaRow.departmentId)
    ) {
      throw new RewardPriorityError(
        403,
        'Access denied. Municipal Officers can only manage reward priority within their assigned municipal office and assigned departments.',
        'FORBIDDEN_DEPARTMENT_SCOPE'
      );
    }
  }

  const result = await db.transaction(async (tx) => {
    const [lockedCitizen] = await tx
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, metaRow.citizenUserId))
      .for('update');

    if (!lockedCitizen) {
      throw new RewardPriorityError(404, 'Citizen account not found.', 'CITIZEN_NOT_FOUND');
    }

    const [lockedApp] = await tx
      .select()
      .from(applications)
      .where(eq(applications.id, appId))
      .for('update');

    if (!lockedApp) {
      throw new RewardPriorityError(404, 'Citizen application not found.', 'APPLICATION_NOT_FOUND');
    }

    if (!(ELIGIBLE_APP_STATUSES as readonly string[]).includes(lockedApp.status)) {
      throw new RewardPriorityError(
        409,
        `Cannot cancel reward priority because application ${lockedApp.applicationNumber} is already "${lockedApp.status}".`,
        'APPLICATION_CLOSED'
      );
    }

    const [activePrio] = await tx
      .select()
      .from(applicationRewardPriorities)
      .where(
        and(
          eq(applicationRewardPriorities.applicationId, appId),
          eq(applicationRewardPriorities.status, 'approved')
        )
      )
      .for('update');

    if (!activePrio || lockedApp.priorityLevel === 'normal') {
      throw new RewardPriorityError(
        404,
        'No active reward-based priority found on this application.',
        'NO_ACTIVE_REWARD_PRIORITY'
      );
    }

    const [lockedToken] = await tx
      .select()
      .from(tokens)
      .where(eq(tokens.appointmentId, lockedApp.appointmentId))
      .for('update');

    if (lockedToken && (CLOSED_TOKEN_STATUSES as readonly string[]).includes(lockedToken.status)) {
      throw new RewardPriorityError(
        409,
        `Token ${lockedToken.tokenNumber} is already "${lockedToken.status}".`,
        'TOKEN_CLOSED'
      );
    }

    let [profile] = await tx
      .select()
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, lockedCitizen.id))
      .for('update');

    if (!profile) {
      const [created] = await tx
        .insert(citizenProfiles)
        .values({ userId: lockedCitizen.id, totalRewardPoints: 0 })
        .returning();
      profile = created;
    }

    const refundPoints = Math.max(0, Number(activePrio.pointsUsed || 0));
    const pointsBeforeRefund = Math.max(0, Number(profile.totalRewardPoints || 0));
    const pointsAfterRefund = pointsBeforeRefund + refundPoints;
    const now = new Date();

    // Mark active reward priority record as cancelled
    const [cancelledRec] = await tx
      .update(applicationRewardPriorities)
      .set({
        status: 'cancelled',
        cancelledByUserId: params.actor.id,
        cancelledByRole: params.actor.role,
        cancelReason: cleanReason,
        cancelledAt: now,
      })
      .where(eq(applicationRewardPriorities.id, activePrio.id))
      .returning();

    // Refund points in reward_points ledger + citizen_profiles
    if (refundPoints > 0) {
      await tx.insert(rewardPoints).values({
        citizenUserId: lockedCitizen.id,
        complaintId: null,
        applicationId: lockedApp.id,
        pointsDelta: refundPoints,
        transactionType: 'priority_refund',
        transactionStatus: 'completed',
        referenceCode: lockedApp.applicationNumber,
        reason: `Refunded ${refundPoints} pts — ${formatPriorityLabel(activePrio.priorityLevel)} cancelled on Application ${lockedApp.applicationNumber} (${cleanReason})`,
        awardedBy: params.actor.id,
      });

      await tx
        .update(citizenProfiles)
        .set({ totalRewardPoints: pointsAfterRefund })
        .where(eq(citizenProfiles.userId, lockedCitizen.id));
    }

    // Reset application to Normal Priority
    const [updatedApp] = await tx
      .update(applications)
      .set({
        priorityLevel: 'normal',
        rewardPointsUsed: 0,
        priorityApprovedBy: null,
        priorityApprovedRole: null,
        priorityApprovedAt: null,
        priorityReason: null,
        updatedAt: now,
      })
      .where(eq(applications.id, lockedApp.id))
      .returning();

    // Restore token priority score — strictly preserving any approved statutory priority
    let hasStatutory = false;
    if (lockedToken) {
      const [approvedStatutory] = await tx
        .select()
        .from(priorityApprovals)
        .where(and(eq(priorityApprovals.tokenId, lockedToken.id), eq(priorityApprovals.status, 'approved')))
        .limit(1);

      if (approvedStatutory) {
        hasStatutory = true;
        const statScore = approvedStatutory.priorityCategory === 'medical_emergency' ? 150 : 100;
        await tx
          .update(tokens)
          .set({ priorityScore: statScore, priorityCategory: approvedStatutory.priorityCategory })
          .where(eq(tokens.id, lockedToken.id));
      } else {
        await tx
          .update(tokens)
          .set({ priorityScore: 0, priorityCategory: 'none' })
          .where(eq(tokens.id, lockedToken.id));
      }

      await tx.insert(queueTransactions).values({
        tokenId: lockedToken.id,
        actorUserId: params.actor.id,
        fromStatus: lockedToken.status,
        toStatus: lockedToken.status,
        notes: `Reward priority cancelled (${refundPoints} pts refunded by ${params.actor.role} ${params.actor.fullName}): ${cleanReason}`,
      });
    }

    await tx
      .update(appointments)
      .set({ priorityApplied: hasStatutory })
      .where(eq(appointments.id, lockedApp.appointmentId));

    await tx.insert(applicationStageHistory).values({
      applicationId: lockedApp.id,
      stage: lockedApp.status === 'submitted' ? 'application_submitted' : 'documents_under_verification',
      remarks: `Reward priority cancelled by ${params.actor.fullName}; ${refundPoints} reward points refunded. Reason: ${cleanReason}`,
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
    });

    return {
      transaction: cancelledRec,
      application: updatedApp,
      citizen: lockedCitizen,
      tokenId: lockedToken?.id ?? null,
      refundedPoints: refundPoints,
      pointsRemaining: pointsAfterRefund,
      previousLevel: activePrio.priorityLevel,
    };
  });

  await logAudit({
    actorUserId: params.actor.id,
    actorRole: params.actor.role,
    action: 'REWARD_PRIORITY_CANCELLED',
    entityType: 'applications',
    entityId: result.application.id,
    relatedTokenId: result.tokenId ?? undefined,
    previousValue: { priorityLevel: result.previousLevel, pointsUsed: result.refundedPoints },
    newValue: {
      priorityLevel: 'normal',
      refundedPoints: result.refundedPoints,
      pointsRemaining: result.pointsRemaining,
      cancelReason: cleanReason,
    },
    ipAddress: params.ipAddress,
  });

  const notifTitle = `Reward Priority Cancelled — ${result.application.applicationNumber}`;
  const notifMessage = `Reward-based priority on application ${result.application.applicationNumber} (${metaRow.serviceNameEn}) was cancelled by ${params.actor.fullName}. ${result.refundedPoints} reward points have been refunded to your account (Balance: ${result.pointsRemaining} pts). Reason: ${cleanReason}`;

  await createInAppNotification({
    userId: result.citizen.id,
    title: notifTitle,
    message: notifMessage,
    type: 'reward',
  });

  emitUserNotification(result.citizen.id, {
    title: notifTitle,
    message: notifMessage,
    type: 'reward',
    applicationId: result.application.id,
    priorityLevel: 'normal',
    pointsRemaining: result.pointsRemaining,
  });

  emitQueueUpdate(metaRow.officeId, {
    action: 'reward_priority_cancelled',
    applicationId: result.application.id,
    tokenId: result.tokenId,
  });

  return result;
}

export async function getRewardPriorityHistory(params: {
  actor: AuthUser;
  citizenUserId?: number | null;
  limit?: number;
}) {
  assertStaffActor(params.actor);
  const limit = Math.min(Math.max(Number(params.limit || 60), 1), 200);

  const conds = [];
  if (params.actor.role === 'employee') {
    const scope = await resolveOfficerScope(params.actor);
    conds.push(eq(applicationRewardPriorities.officeId, scope.officeId));
    conds.push(inArray(applicationRewardPriorities.departmentId, scope.departmentIds));
  }
  if (params.citizenUserId && Number.isInteger(params.citizenUserId)) {
    conds.push(eq(applicationRewardPriorities.citizenUserId, params.citizenUserId));
  }

  const rows = await db
    .select({
      tx: applicationRewardPriorities,
      applicationNumber: applications.applicationNumber,
      applicationStatus: applications.status,
      officeNameEn: municipalOffices.nameEn,
      departmentNameEn: departments.nameEn,
      serviceNameEn: services.nameEn,
    })
    .from(applicationRewardPriorities)
    .innerJoin(applications, eq(applicationRewardPriorities.applicationId, applications.id))
    .innerJoin(municipalOffices, eq(applicationRewardPriorities.officeId, municipalOffices.id))
    .innerJoin(departments, eq(applicationRewardPriorities.departmentId, departments.id))
    .innerJoin(services, eq(applicationRewardPriorities.serviceId, services.id))
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(desc(applicationRewardPriorities.createdAt))
    .limit(limit);

  const userIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.tx.citizenUserId, r.tx.appliedByUserId, r.tx.cancelledByUserId])
        .filter((id): id is number => typeof id === 'number')
    )
  );

  const userMap = new Map<number, { fullName: string; email: string }>();
  if (userIds.length > 0) {
    const uRows = await db
      .select({ id: users.id, fullName: users.fullName, email: users.email })
      .from(users)
      .where(inArray(users.id, userIds));
    for (const u of uRows) userMap.set(u.id, { fullName: u.fullName, email: u.email });
  }

  return rows.map((r) => ({
    id: r.tx.id,
    citizenUserId: r.tx.citizenUserId,
    citizenName: userMap.get(r.tx.citizenUserId)?.fullName || `Citizen #${r.tx.citizenUserId}`,
    citizenEmail: userMap.get(r.tx.citizenUserId)?.email || '',
    applicationId: r.tx.applicationId,
    applicationNumber: r.applicationNumber,
    applicationStatus: r.applicationStatus,
    officeId: r.tx.officeId,
    officeNameEn: r.officeNameEn,
    departmentId: r.tx.departmentId,
    departmentNameEn: r.departmentNameEn,
    serviceNameEn: r.serviceNameEn,
    pointsBefore: r.tx.pointsBefore,
    pointsUsed: r.tx.pointsUsed,
    pointsRemaining: r.tx.pointsRemaining,
    priorityLevel: r.tx.priorityLevel as RewardPriorityLevel,
    status: r.tx.status as 'approved' | 'cancelled',
    appliedByUserId: r.tx.appliedByUserId,
    appliedByName: userMap.get(r.tx.appliedByUserId)?.fullName || `Staff #${r.tx.appliedByUserId}`,
    appliedByRole: r.tx.appliedByRole,
    reason: r.tx.reason,
    cancelledByUserId: r.tx.cancelledByUserId,
    cancelledByName: r.tx.cancelledByUserId
      ? userMap.get(r.tx.cancelledByUserId)?.fullName || `Staff #${r.tx.cancelledByUserId}`
      : null,
    cancelledByRole: r.tx.cancelledByRole,
    cancelReason: r.tx.cancelReason,
    cancelledAt: r.tx.cancelledAt,
    createdAt: r.tx.createdAt,
  }));
}
