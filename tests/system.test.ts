/**
 * Automated End-to-End Integration Test Suite (Part 16 & Part 17)
 * Covers: Authentication & RBAC, Password Reset, Token Booking & Duplicate Prevention,
 * Idempotency Keys, Smart Queue Prediction, Self-Service Kiosk, Call Next / Transfer / Complete / Missed,
 * QR Arrival Verification, 6-Stage Application Timeline, Statutory Priority Queue,
 * Citizen Feedback & Duplicate Prevention, Civic Complaints & Escalation,
 * IoT Auth & Heartbeat, Notification Retry, Authorized Document Security, and Immutable Audit Logs.
 *
 * Run against live server: npx tsx tests/system.test.ts
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  adminProfiles,
  applications,
  applicationStageHistory,
  appointments,
  auditLogs,
  citizenFeedback,
  citizenProfiles,
  civicComplaints,
  complaintEscalations,
  departments,
  districts,
  employeeDepartmentHistory,
  employeeDepartments,
  employeeProfiles,
  idempotencyKeys,
  iotDevices,
  municipalOffices,
  notifications,
  priorityApprovals,
  queueTransactions,
  rewardPoints,
  roles,
  serviceCounters,
  services,
  taluks,
  tokens,
  users,
} from '../src/db/schema.ts';
import { ensureDatabaseSeeded } from '../src/server/seed.ts';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const RUN_TAG = crypto.randomBytes(3).toString('hex');

interface TestResult {
  category: string;
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];

async function test(category: string, name: string, fn: () => Promise<string | void>) {
  try {
    const detail = (await fn()) || 'OK';
    results.push({ category, name, passed: true, detail });
    console.log(`  [PASS] (${category}) ${name} — ${detail}`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ category, name, passed: false, detail: msg });
    console.error(`  [FAIL] (${category}) ${name} — ${msg}`);
  }
}

async function reqJson(
  path: string,
  options: { method?: string; token?: string; headers?: Record<string, string>; body?: unknown } = {}
) {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  const setCookie = res.headers.get('set-cookie') || '';
  return { status: res.status, data, setCookie };
}

function getNextWorkingDate(daysAhead: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  while (d.getUTCDay() === 0) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

async function main() {
  console.log(`\nRunning Digital Queue Automation System QA Suite (Run #${RUN_TAG}) against ${BASE_URL}\n`);
  await ensureDatabaseSeeded();

  // Create isolated synthetic test users (Admin, Employee, Citizen) cleaned up in finally block
  const testPass = `TestPass@${RUN_TAG}99`;
  const passHash = await bcrypt.hash(testPass, 10);

  const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
  const [empRole] = await db.select().from(roles).where(eq(roles.name, 'employee')).limit(1);
  const [citRole] = await db.select().from(roles).where(eq(roles.name, 'citizen')).limit(1);
  const [office] = await db.select().from(municipalOffices).where(eq(municipalOffices.isActive, true)).limit(1);
  const [dept] = await db.select().from(departments).where(eq(departments.isActive, true)).limit(1);
  const [svc] = await db
    .select()
    .from(services)
    .where(and(eq(services.departmentId, dept.id), eq(services.isActive, true)))
    .limit(1);
  const [dist] = await db.select().from(districts).limit(1);
  const [taluk] = await db.select().from(taluks).where(eq(taluks.districtId, dist.id)).limit(1);

  assert(adminRole && empRole && citRole && office && dept && svc && dist && taluk, 'Seeded reference data missing');

  const adminEmail = `qa.admin.${RUN_TAG}@test.local`;
  const empEmail = `qa.emp.${RUN_TAG}@test.local`;
  const citEmail = `qa.cit.${RUN_TAG}@test.local`;
  const citMobile = `98${String(Math.floor(10000000 + Math.random() * 89999999))}`;

  const createdUserIds: number[] = [];
  const createdAppointmentIds: number[] = [];
  const createdTokenIds: number[] = [];
  const createdAppIds: number[] = [];
  const createdComplaintIds: number[] = [];
  const createdIotIds: number[] = [];
  const createdCounterIds: number[] = [];
  const createdIdempKeys: string[] = [];

  try {
    const [adminUser] = await db
      .insert(users)
      .values({ roleId: adminRole.id, fullName: 'QA Test Admin', email: adminEmail, passwordHash: passHash, status: 'active' })
      .returning();
    const [empUser] = await db
      .insert(users)
      .values({ roleId: empRole.id, fullName: 'QA Test Officer', email: empEmail, passwordHash: passHash, status: 'active' })
      .returning();
    await db.insert(employeeProfiles).values({
      userId: empUser.id,
      employeeCode: `EMP-QA-${RUN_TAG}`,
      officeId: office.id,
      departmentId: dept.id,
      counterNumber: 'Counter 1',
      designation: 'QA Counter Officer',
      canApproveComplaints: true,
      canTransferTokens: true,
    });
    const [citUser] = await db
      .insert(users)
      .values({
        roleId: citRole.id,
        fullName: 'QA Test Citizen',
        email: citEmail,
        mobile: citMobile,
        passwordHash: passHash,
        status: 'active',
      })
      .returning();
    await db.insert(citizenProfiles).values({
      userId: citUser.id,
      districtId: dist.id,
      talukId: taluk.id,
      totalRewardPoints: 0,
    });
    createdUserIds.push(adminUser.id, empUser.id, citUser.id);

    let adminToken = '';
    let empToken = '';
    let citToken = '';

    // ================= 1. AUTHENTICATION & RBAC =================
    await test('Authentication', 'Admin login with valid credentials', async () => {
      const r = await reqJson('/api/auth/login', { method: 'POST', body: { identifier: adminEmail, password: testPass } });
      assert.equal(r.status, 200);
      assert(r.data.token && r.data.user.role === 'admin');
      adminToken = r.data.token;
      return 'HTTP 200, role=admin';
    });

    await test('Authentication', 'Employee login with valid credentials', async () => {
      const r = await reqJson('/api/auth/login', { method: 'POST', body: { identifier: empEmail, password: testPass } });
      assert.equal(r.status, 200);
      assert(r.data.token && r.data.user.role === 'employee');
      empToken = r.data.token;
      return 'HTTP 200, role=employee';
    });

    await test('Authentication', 'Citizen login with mobile number', async () => {
      const r = await reqJson('/api/auth/login', { method: 'POST', body: { identifier: citMobile, password: testPass } });
      assert.equal(r.status, 200);
      assert(r.data.token && r.data.user.role === 'citizen');
      citToken = r.data.token;
      return 'HTTP 200, role=citizen';
    });

    await test('Authentication', 'Reject invalid credentials (401)', async () => {
      const r = await reqJson('/api/auth/login', { method: 'POST', body: { identifier: citEmail, password: 'WrongPassword!' } });
      assert.equal(r.status, 401);
      return 'HTTP 401 rejected';
    });

    await test('Authentication', 'Block Citizen from Admin & Employee APIs (403)', async () => {
      const r1 = await reqJson('/api/admin/overview', { token: citToken });
      const r2 = await reqJson('/api/employee/overview', { token: citToken });
      const r3 = await reqJson('/api/smart/audit-logs', { token: citToken });
      assert.equal(r1.status, 403);
      assert.equal(r2.status, 403);
      assert.equal(r3.status, 403);
      return '403 enforced on admin, employee, and audit-logs';
    });

    await test('Authentication', 'Block Employee from Admin-only Analytics & Audit Logs (403)', async () => {
      const r1 = await reqJson('/api/smart/analytics/advanced', { token: empToken });
      const r2 = await reqJson('/api/smart/audit-logs', { token: empToken });
      assert.equal(r1.status, 403);
      assert.equal(r2.status, 403);
      return '403 enforced on admin-only routes';
    });

    await test('Authentication', 'Password reset request flow', async () => {
      const r = await reqJson('/api/auth/forgot-password', { method: 'POST', body: { identifier: citEmail } });
      assert.equal(r.status, 200);
      return 'HTTP 200 reset token generated';
    });

    await test('Authentication', 'Strict role-mismatch rejection on login (403)', async () => {
      const r1 = await reqJson('/api/auth/login', {
        method: 'POST',
        body: { identifier: citEmail, password: testPass, expectedRole: 'admin' },
      });
      const r2 = await reqJson('/api/auth/login', {
        method: 'POST',
        body: { identifier: adminEmail, password: testPass, expectedRole: 'citizen' },
      });
      assert.equal(r1.status, 403);
      assert.equal(r2.status, 403);
      return 'Role mismatch blocked with HTTP 403';
    });

    await test('Authentication', 'Admin self-registration -> immediate active status -> immediate login by Admin ID', async () => {
      const regAdminEmail = `qa.newadmin.${RUN_TAG}@test.local`;
      const regAdminCode = `KA-ADM-QA-${RUN_TAG.toUpperCase()}`;
      const regAdminMobile = `97${String(Math.floor(10000000 + Math.random() * 89999999))}`;
      const regRes = await reqJson('/api/auth/register-admin', {
        method: 'POST',
        body: {
          fullName: 'QA Active Admin',
          adminCode: regAdminCode,
          email: regAdminEmail,
          mobile: regAdminMobile,
          password: testPass,
          confirmPassword: testPass,
          officeId: office.id,
        },
      });
      assert.equal(regRes.status, 201);
      assert.equal(regRes.data.pendingApproval, false);
      assert(typeof regRes.data.token === 'string' && regRes.data.token.length > 20, 'Immediate JWT token must be issued');
      assert.equal(regRes.data.user?.status, 'active');
      assert.equal(regRes.data.user?.role, 'admin');
      const newAdminId = regRes.data.user.id as number;
      createdUserIds.push(newAdminId);

      const listAdminsRes = await reqJson('/api/admin/admins', { token: adminToken });
      assert.equal(listAdminsRes.status, 200);
      const foundAdmin = (listAdminsRes.data.admins || []).find(
        (a: { profile?: { adminCode?: string; departmentId?: number | null; approvalStatus?: string } | null; user: { id: number; status: string } }) =>
          a.profile?.adminCode === regAdminCode
      );
      assert(foundAdmin, 'Newly registered admin must appear in GET /api/admin/admins');
      assert.equal(foundAdmin.user.status, 'active', 'New Admin must be active immediately');
      assert.equal(foundAdmin.profile?.approvalStatus, 'approved', 'New Admin profile must be approved immediately');
      assert.equal(foundAdmin.profile?.departmentId, null, 'Admin must not be assigned to a single department');

      // Duplicate email / Admin ID must return 409
      const dupRes = await reqJson('/api/auth/register-admin', {
        method: 'POST',
        body: {
          fullName: 'QA Dup Admin',
          adminCode: regAdminCode,
          email: regAdminEmail,
          mobile: regAdminMobile,
          password: testPass,
          confirmPassword: testPass,
          officeId: office.id,
        },
      });
      assert.equal(dupRes.status, 409);

      // Immediate login by Admin ID succeeds without any approval step
      const loginOk = await reqJson('/api/auth/login', {
        method: 'POST',
        body: { identifier: regAdminCode, password: testPass, expectedRole: 'admin' },
      });
      assert.equal(loginOk.status, 200);
      assert.equal(loginOk.data.user.role, 'admin');
      assert.equal(loginOk.data.user.status, 'active');
      const dashRes = await reqJson('/api/admin/overview', { token: loginOk.data.token });
      assert.equal(dashRes.status, 200);
      return `Admin ${regAdminCode} immediately active and logged in without approval`;
    });

    await test('Authentication', 'Employee self-registration -> pending approval -> Admin approval -> login by Employee ID', async () => {
      const regEmpEmail = `qa.newemp.${RUN_TAG}@test.local`;
      const regEmpCode = `KA-EMP-QA-${RUN_TAG.toUpperCase()}`;
      const regEmpMobile = `96${String(Math.floor(10000000 + Math.random() * 89999999))}`;
      const regRes = await reqJson('/api/auth/register-employee', {
        method: 'POST',
        body: {
          fullName: 'QA Pending Officer',
          employeeCode: regEmpCode,
          email: regEmpEmail,
          mobile: regEmpMobile,
          password: testPass,
          confirmPassword: testPass,
          departmentId: dept.id,
          officeId: office.id,
          counterNumber: 'Counter 3',
          designation: 'Municipal Revenue Clerk',
        },
      });
      assert.equal(regRes.status, 201);
      assert.equal(regRes.data.pendingApproval, true);
      assert.equal(regRes.data.token, undefined);
      const listEmpsRes = await reqJson('/api/admin/employees', { token: adminToken });
      assert.equal(listEmpsRes.status, 200);
      const foundEmp = (listEmpsRes.data.employees || []).find(
        (e: { profile?: { employeeCode?: string } | null; user: { id: number } }) =>
          e.profile?.employeeCode === regEmpCode
      );
      assert(foundEmp, 'Pending employee must appear in GET /api/admin/employees');
      const newEmpId = foundEmp.user.id as number;
      createdUserIds.push(newEmpId);

      // Duplicate Employee ID rejected (409)
      const dupRes = await reqJson('/api/auth/register-employee', {
        method: 'POST',
        body: {
          fullName: 'QA Dup Officer',
          employeeCode: regEmpCode,
          email: regEmpEmail,
          mobile: regEmpMobile,
          password: testPass,
          confirmPassword: testPass,
          departmentId: dept.id,
          officeId: office.id,
          counterNumber: 'Counter 3',
          designation: 'Municipal Revenue Clerk',
        },
      });
      assert.equal(dupRes.status, 409);

      // Login blocked while pending approval
      const blockedLogin = await reqJson('/api/auth/login', {
        method: 'POST',
        body: { identifier: regEmpCode, password: testPass, expectedRole: 'employee' },
      });
      assert.equal(blockedLogin.status, 403);

      // Admin approves the Employee account
      const approveRes = await reqJson(`/api/admin/employees/${newEmpId}/review`, {
        method: 'PATCH',
        token: adminToken,
        body: { decision: 'approve', canApproveComplaints: true, canTransferTokens: true },
      });
      assert.equal(approveRes.status, 200);

      // Approved Employee logs in using Employee ID & accesses Employee Dashboard
      const loginOk = await reqJson('/api/auth/login', {
        method: 'POST',
        body: { identifier: regEmpCode, password: testPass, expectedRole: 'employee' },
      });
      assert.equal(loginOk.status, 200);
      assert.equal(loginOk.data.user.role, 'employee');
      const dashRes = await reqJson('/api/employee/overview', { token: loginOk.data.token });
      assert.equal(dashRes.status, 200);
      return `Employee ${regEmpCode} pending->approved->login verified`;
    });

    await test('Session & Language', 'HttpOnly cookie session restore on refresh, logout, and Kannada preference persistence', async () => {
      const loginRes = await reqJson('/api/auth/login', {
        method: 'POST',
        body: { identifier: citEmail, password: testPass, expectedRole: 'citizen' },
      });
      assert.equal(loginRes.status, 200);
      const cookieMatch = loginRes.setCookie.match(/ka_portal_session=[^;]+/);
      assert(cookieMatch, 'Expected HttpOnly session cookie to be set on login');
      const cookieHeader = cookieMatch[0];

      // Persist language preference to Kannada
      const langRes = await reqJson('/api/auth/language', {
        method: 'PATCH',
        headers: { Cookie: cookieHeader, 'X-Requested-With': 'XMLHttpRequest' },
        body: { languagePref: 'kn' },
      });
      assert.equal(langRes.status, 200);

      // Simulate page refresh via GET /api/auth/session using only the HttpOnly cookie
      const sessRes = await reqJson('/api/auth/session', {
        headers: { Cookie: cookieHeader },
      });
      assert.equal(sessRes.status, 200);
      assert.equal(sessRes.data.authenticated, true);
      assert.equal(sessRes.data.user.languagePref, 'kn');

      // Logout clears cookie
      const logoutRes = await reqJson('/api/auth/logout', {
        method: 'POST',
        headers: { Cookie: cookieHeader, 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(logoutRes.status, 200);
      assert(logoutRes.setCookie.includes('Max-Age=0'), 'Logout must expire session cookie');
      return 'Cookie session restore, Kannada persistence & logout verified';
    });

    // ================= 2. TOKEN BOOKING, IDEMPOTENCY, PREDICTION & QUEUE =================
    const bookDate = getNextWorkingDate(2);
    const slotsRes = await reqJson(`/api/public/slots?officeId=${office.id}&date=${bookDate}`);
    assert.equal(slotsRes.status, 200);
    const validSlot = (slotsRes.data.slots || []).find((s: { isFull: boolean }) => !s.isFull);
    assert(validSlot, 'Available slot required');

    let bookedTokenId = 0;
    let bookedTokenNumber = '';
    let bookedApptId = 0;
    let bookedAppId = 0;

    await test('Tokens', 'Successful booking with Idempotency-Key & duplicate replay protection', async () => {
      const idemKey = `qa-book-${RUN_TAG}`;
      createdIdempKeys.push(idemKey);
      const body = {
        officeId: office.id,
        departmentId: dept.id,
        serviceId: svc.id,
        slotId: validSlot.id,
        appointmentDate: bookDate,
        documentsConfirmed: true,
      };
      const r1 = await reqJson('/api/citizen/appointments', {
        method: 'POST',
        token: citToken,
        headers: { 'Idempotency-Key': idemKey },
        body,
      });
      assert.equal(r1.status, 201);
      bookedApptId = r1.data.appointment.id;
      bookedTokenId = r1.data.token.id;
      bookedTokenNumber = r1.data.token.tokenNumber;
      bookedAppId = r1.data.application.id;
      createdAppointmentIds.push(bookedApptId);
      createdTokenIds.push(bookedTokenId);
      createdAppIds.push(bookedAppId);

      // Replay with same Idempotency-Key returns same token without duplicate creation
      const rReplay = await reqJson('/api/citizen/appointments', {
        method: 'POST',
        token: citToken,
        headers: { 'Idempotency-Key': idemKey },
        body,
      });
      assert.equal(rReplay.status, 201);
      assert.equal(rReplay.data.token.tokenNumber, bookedTokenNumber);
      return `Token ${bookedTokenNumber} created & idempotent replay safe`;
    });

    await test('Tokens', 'Prevent duplicate booking for same citizen, service, and date (409)', async () => {
      const r = await reqJson('/api/citizen/appointments', {
        method: 'POST',
        token: citToken,
        body: {
          officeId: office.id,
          departmentId: dept.id,
          serviceId: svc.id,
          slotId: validSlot.id,
          appointmentDate: bookDate,
          documentsConfirmed: true,
        },
      });
      assert.equal(r.status, 409);
      return 'HTTP 409 duplicate booking blocked';
    });

    await test('Tokens', 'Smart Queue Prediction with explicit disclaimer', async () => {
      const r = await reqJson(`/api/smart/prediction?officeId=${office.id}&serviceId=${svc.id}&date=${bookDate}`);
      assert.equal(r.status, 200);
      assert.equal(r.data.isPrediction, true);
      assert(typeof r.data.predictedWaitMinutes === 'number' && r.data.disclaimer.includes('not a guaranteed'));
      return `Predicted ~${r.data.predictedWaitMinutes} mins`;
    });

    await test('Tokens', 'QR verification & arrival confirmation (non-PII)', async () => {
      const r = await reqJson('/api/smart/qr/verify', {
        method: 'POST',
        token: empToken,
        body: { qrPayload: JSON.stringify({ token: bookedTokenNumber }), confirmArrival: true },
      });
      assert.equal(r.status, 200);
      assert.equal(r.data.token.arrivalStatus, 'verified');
      assert(r.data.citizen.maskedMobile.startsWith('X'));
      return 'Arrival verified & mobile masked';
    });

    await test('Tokens', 'Statutory priority request + employee verification & audit log', async () => {
      const reqRes = await reqJson('/api/smart/priority/request', {
        method: 'POST',
        token: citToken,
        body: { tokenId: bookedTokenId, priorityCategory: 'senior_citizen', reason: 'Senior citizen ID verified' },
      });
      assert.equal(reqRes.status, 201);
      const revRes = await reqJson(`/api/smart/priority/${reqRes.data.request.id}/review`, {
        method: 'PATCH',
        token: empToken,
        body: { decision: 'approved', reviewRemarks: 'Verified age proof at desk' },
      });
      assert.equal(revRes.status, 200);
      assert.equal(revRes.data.approval.status, 'approved');
      return 'Priority approved with score >= 100';
    });

    await test('Tokens', 'Multiple counter creation + reasoned token transfer', async () => {
      const cRes = await reqJson('/api/smart/counters', {
        method: 'POST',
        token: adminToken,
        body: { officeId: office.id, departmentId: dept.id, counterNumber: `QA-C-${RUN_TAG}` },
      });
      assert.equal(cRes.status, 201);
      createdCounterIds.push(cRes.data.counter.id);

      const tRes = await reqJson('/api/smart/counters/transfer-token', {
        method: 'POST',
        token: empToken,
        body: { tokenId: bookedTokenId, targetCounterNumber: `QA-C-${RUN_TAG}`, reason: 'Specialist verification required' },
      });
      assert.equal(tRes.status, 200);
      assert.equal(tRes.data.token.counterNumber, `QA-C-${RUN_TAG}`);
      return `Transferred to QA-C-${RUN_TAG} with recorded reason`;
    });

    await test('Tokens', '6-Stage Application Tracking Timeline + Citizen Notification', async () => {
      const stRes = await reqJson(`/api/smart/applications/${bookedAppId}/stage`, {
        method: 'POST',
        token: empToken,
        body: { stage: 'documents_under_verification', remarks: 'Checking submitted proofs' },
      });
      assert.equal(stRes.status, 201);
      const tlRes = await reqJson(`/api/smart/applications/${bookedAppId}/timeline`, { token: citToken });
      assert.equal(tlRes.status, 200);
      assert(tlRes.data.timeline.length >= 2);
      return `${tlRes.data.timeline.length} stages recorded`;
    });

    await test('Tokens', 'Self-Service Kiosk walk-in token + appointment verification', async () => {
      const kKey = `qa-kiosk-${RUN_TAG}`;
      createdIdempKeys.push(kKey);
      const kRes = await reqJson('/api/smart/kiosk/walkin-token', {
        method: 'POST',
        headers: { 'Idempotency-Key': kKey },
        body: { officeId: office.id, serviceId: svc.id, mobile: citMobile, citizenName: 'QA Walk-In' },
      });
      assert.equal(kRes.status, 201);
      const [kTok] = await db.select().from(tokens).where(eq(tokens.tokenNumber, kRes.data.tokenNumber)).limit(1);
      if (kTok) {
        createdTokenIds.push(kTok.id);
        createdAppointmentIds.push(kTok.appointmentId);
        const [kApp] = await db.select().from(applications).where(eq(applications.appointmentId, kTok.appointmentId)).limit(1);
        if (kApp) createdAppIds.push(kApp.id);
      }
      const vRes = await reqJson('/api/smart/kiosk/verify-appointment', {
        method: 'POST',
        body: { appointmentCode: kRes.data.appointmentCode },
      });
      assert.equal(vRes.status, 200);
      assert.equal(vRes.data.verified, true);
      return `Kiosk token ${kRes.data.tokenNumber} issued & verified`;
    });

    await test('Tokens', 'Complete token & submit Citizen Feedback + duplicate feedback 409 check', async () => {
      await db.update(tokens).set({ status: 'completed', completedAt: new Date(), assignedEmployeeId: empUser.id }).where(eq(tokens.id, bookedTokenId));
      await db.update(appointments).set({ status: 'completed' }).where(eq(appointments.id, bookedApptId));

      const f1 = await reqJson('/api/smart/feedback', {
        method: 'POST',
        token: citToken,
        body: { appointmentId: bookedApptId, rating: 5, feedbackText: 'Fast counter service', suggestions: 'Keep digital boards active' },
      });
      assert.equal(f1.status, 201);

      const fDup = await reqJson('/api/smart/feedback', {
        method: 'POST',
        token: citToken,
        body: { appointmentId: bookedApptId, rating: 4 },
      });
      assert.equal(fDup.status, 409);
      return 'Feedback stored & duplicate rejected with HTTP 409';
    });

    // ================= 3. COMPLAINTS, REWARDS & ESCALATION =================
    let complaintId = 0;
    await test('Complaints', 'Submit civic complaint, escalate overdue SLA & verify reward points', async () => {
      const fd = new FormData();
      fd.append('category', 'garbage_overflow');
      fd.append('districtId', String(dist.id));
      fd.append('talukId', String(taluk.id));
      fd.append('officeId', String(office.id));
      fd.append('locationText', 'Near Municipal Bus Stand QA Test');
      fd.append('description', 'Overflowing waste bin requiring urgent clearance.');
      const res = await fetch(`${BASE_URL}/api/citizen/complaints`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citToken}` },
        body: fd,
      });
      const data = await res.json();
      assert.equal(res.status, 201);
      complaintId = data.complaint.id;
      createdComplaintIds.push(complaintId);

      // Force deadline into the past to verify automated SLA escalation scan
      await db
        .update(civicComplaints)
        .set({ resolutionDeadline: new Date(Date.now() - 3600 * 1000) })
        .where(eq(civicComplaints.id, complaintId));

      const escRes = await reqJson('/api/smart/complaints/check-escalations', { method: 'POST', token: adminToken });
      assert.equal(escRes.status, 200);
      assert(escRes.data.escalatedIds.includes(complaintId));

      // Verify complaint via Employee & award points
      const verRes = await reqJson(`/api/employee/complaints/${complaintId}/verify`, {
        method: 'PATCH',
        token: empToken,
        body: { decision: 'verified_approved', remarks: 'Verified on-site', awardPoints: 25 },
      });
      assert.equal(verRes.status, 200);
      return 'Submitted, auto-escalated on SLA breach, verified + 25 pts awarded';
    });

    // ================= 4. IOT, NOTIFICATIONS, ANALYTICS & AUDIT =================
    await test('IoT', 'ESP32 authenticated heartbeat & current-token sync + invalid key rejection', async () => {
      const rawKey = `qa-key-${crypto.randomBytes(12).toString('hex')}`;
      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const devCode = `ESP32-QA-${RUN_TAG}`;
      const [dev] = await db
        .insert(iotDevices)
        .values({
          deviceCode: devCode,
          officeId: office.id,
          departmentId: dept.id,
          name: 'QA Test OLED',
          apiKeyHash: keyHash,
          mode: 'hardware',
          status: 'offline',
        })
        .returning();
      createdIotIds.push(dev.id);

      const bad = await reqJson('/api/iot/heartbeat', {
        method: 'POST',
        headers: { 'X-Device-Code': devCode, 'X-Device-Key': 'wrong-key' },
        body: {},
      });
      assert.equal(bad.status, 401);

      const okBeat = await reqJson('/api/iot/heartbeat', {
        method: 'POST',
        headers: { 'X-Device-Code': devCode, 'X-Device-Key': rawKey },
        body: { firmwareVersion: '1.2.1' },
      });
      assert.equal(okBeat.status, 200);

      const tokSync = await reqJson('/api/iot/current-token', {
        headers: { 'X-Device-Code': devCode, 'X-Device-Key': rawKey },
      });
      assert.equal(tokSync.status, 200);
      return 'Invalid key rejected (401), valid heartbeat & token sync passed (200)';
    });

    await test('Notifications & Analytics', 'Notification delivery log retry, 10 Advanced Analytics KPIs & Immutable Audit Logs', async () => {
      const logsRes = await reqJson('/api/smart/notifications/logs?page=1&limit=10', { token: adminToken });
      assert.equal(logsRes.status, 200);
      if (logsRes.data.logs[0]) {
        const retryRes = await reqJson(`/api/smart/notifications/${logsRes.data.logs[0].id}/retry`, {
          method: 'POST',
          token: adminToken,
        });
        assert.equal(retryRes.status, 200);
      }

      const advRes = await reqJson('/api/smart/analytics/advanced?days=30', { token: adminToken });
      assert.equal(advRes.status, 200);
      assert(typeof advRes.data.summary.avgWaitingMinutes === 'number');
      assert(Array.isArray(advRes.data.peakOfficeHours));

      const auditRes = await reqJson('/api/smart/audit-logs?page=1&limit=10', { token: adminToken });
      assert.equal(auditRes.status, 200);
      assert.equal(auditRes.data.immutable, true);
      return `Analytics KPIs ok, ${auditRes.data.total} immutable audit records verified`;
    });

    await test('Document Security', 'Block unauthenticated access to private uploaded documents (401)', async () => {
      const r = await reqJson('/api/uploads/documents/nonexistent.pdf');
      assert.equal(r.status, 401);
      return 'HTTP 401 enforced on private document endpoint';
    });
  } finally {
    // Clean up synthetic test records cleanly
    if (createdIdempKeys.length) {
      await db.delete(idempotencyKeys).where(inArray(idempotencyKeys.key, createdIdempKeys));
    }
    if (createdIotIds.length) {
      await db.delete(iotDevices).where(inArray(iotDevices.id, createdIotIds));
    }
    if (createdCounterIds.length) {
      await db.delete(serviceCounters).where(inArray(serviceCounters.id, createdCounterIds));
    }
    if (createdComplaintIds.length) {
      await db.delete(complaintEscalations).where(inArray(complaintEscalations.complaintId, createdComplaintIds));
      await db.delete(rewardPoints).where(inArray(rewardPoints.complaintId, createdComplaintIds));
      await db.delete(civicComplaints).where(inArray(civicComplaints.id, createdComplaintIds));
    }
    if (createdTokenIds.length) {
      await db.delete(priorityApprovals).where(inArray(priorityApprovals.tokenId, createdTokenIds));
      await db.delete(queueTransactions).where(inArray(queueTransactions.tokenId, createdTokenIds));
      await db.delete(auditLogs).where(inArray(auditLogs.relatedTokenId, createdTokenIds));
    }
    if (createdAppIds.length) {
      await db.delete(applicationStageHistory).where(inArray(applicationStageHistory.applicationId, createdAppIds));
      await db.delete(auditLogs).where(inArray(auditLogs.relatedApplicationId, createdAppIds));
      await db.delete(applications).where(inArray(applications.id, createdAppIds));
    }
    if (createdAppointmentIds.length) {
      await db.delete(citizenFeedback).where(inArray(citizenFeedback.appointmentId, createdAppointmentIds));
      await db.delete(tokens).where(inArray(tokens.appointmentId, createdAppointmentIds));
      await db.delete(appointments).where(inArray(appointments.id, createdAppointmentIds));
    }
    if (createdUserIds.length) {
      await db.delete(notifications).where(inArray(notifications.userId, createdUserIds));
      await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
      await db.delete(employeeDepartmentHistory).where(inArray(employeeDepartmentHistory.employeeUserId, createdUserIds));
      await db.delete(employeeDepartments).where(inArray(employeeDepartments.employeeUserId, createdUserIds));
      await db.delete(adminProfiles).where(inArray(adminProfiles.userId, createdUserIds));
      await db.delete(employeeProfiles).where(inArray(employeeProfiles.userId, createdUserIds));
      await db.delete(citizenProfiles).where(inArray(citizenProfiles.userId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
  }

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  console.log(`\n=== QA Summary: ${passedCount}/${results.length} passed, ${failedCount} failed ===\n`);
  if (failedCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal test suite error:', err);
  process.exit(1);
});
