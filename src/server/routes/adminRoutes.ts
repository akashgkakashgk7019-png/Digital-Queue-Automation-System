import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { and, asc, count, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  adminProfiles,
  applicationAssignmentHistory,
  applications,
  appointmentSlots,
  appointments,
  auditLogs,
  citizenProfiles,
  civicComplaints,
  complaintAssignments,
  complaintImages,
  departments,
  districts,
  documentVerificationHistory,
  employeeDepartmentHistory,
  employeeDepartments,
  employeeProfiles,
  iotDevices,
  municipalOffices,
  notifications,
  officeHolidays,
  officeSchedules,
  queueTransactions,
  rewardPoints,
  roles,
  serviceCounters,
  serviceDocuments,
  services,
  systemSettings,
  taluks,
  tokens,
  uploadedDocuments,
  users,
} from '../../db/schema.ts';
import { type AuthRequest, logAudit, requireAuth, requireRole } from '../auth.ts';
import {
  computeOfficerWorkloadFromRows,
  fetchAssignedApplicationsForOfficers,
  fetchEmployeeDepartmentMap,
  isCompletedApplicationStatus,
  isEligibleApplicationStatus,
} from '../applicationAssignmentService.ts';
import {
  createInAppNotification,
  dispatchUpcomingAppointmentReminders,
  getDetailedSmsConfigStatus,
  sendAdminTestSms,
  sendCitizenSmsAndInAppNotification,
} from '../notifications.ts';
import {
  createAppointmentChangeReminder,
  createComplaintUpdateReminder,
  getAdminRemindersOverview,
  retryReminderDeliveryLog,
  runReminderSchedulerSweep,
  updateAdminReminderConfig,
} from '../reminderService.ts';
import { emitQueueUpdate, emitTokenCalled } from '../socket.ts';
import { getAvailableStoredPaths } from '../fileStorage.ts';
import { attachIntParamValidators, parseClampedInt, parseOptionalPositiveInt } from '../validation.ts';
import {
  RewardWalletError,
  createAdminRedeemableReward,
  getAdminRewardsOverview,
  getConfiguredPointsForCategory,
  resolveComplaintRewardStatus,
  updateAdminCategoryRewardRules,
  updateAdminRedeemableReward,
  updateOfficerQrPermission,
} from '../rewardWalletService.ts';
import {
  CitizenCategoryError,
  createAdminCitizenCategory,
  getAdminCitizenCategoriesOverview,
  reviewCitizenCategorySelection,
  updateAdminCitizenCategory,
  type UpsertCitizenCategoryPayload,
} from '../citizenCategoryService.ts';
import {
  HolidayServiceError,
  createAdminHoliday,
  deleteAdminHoliday,
  listEnrichedHolidays,
  updateAdminHoliday,
  type UpsertHolidayPayload,
} from '../holidayService.ts';

const router = Router();
attachIntParamValidators(router);
router.use(requireAuth, requireRole('admin'));

// 1. Admin Dashboard Live Overview & Analytics
router.get('/overview', async (req: AuthRequest, res) => {
  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayStart = new Date(`${todayStr}T00:00:00.000Z`);

    // Optional interactive chart filter query params
    const rawDays = parseClampedInt(req.query.days, 7, 1, 365);
    const trendDays = rawDays === 14 || rawDays === 30 ? rawDays : 7;
    const deptOfficeId = parseOptionalPositiveInt(req.query.officeId);
    const deptRange = String(req.query.deptRange || 'all'); // 'all' | 'today' | '7d' | '30d'

    const [citizenRole] = await db.select().from(roles).where(eq(roles.name, 'citizen')).limit(1);
    const [employeeRole] = await db.select().from(roles).where(eq(roles.name, 'employee')).limit(1);

    const [
      [totalCitizens],
      [totalEmployees],
      [totalOffices],
      [activeOffices],
      [totalDepartments],
      [activeDepartments],
      [totalServices],
      [todayAppointments],
      [activeTokens],
      [servingNowTokens],
      [pendingApplications],
      [completedApplications],
      [pendingComplaints],
      [citizensToday],
      [employeesToday],
      [pendingOfficerApprovals],
      [pendingAppsToday],
      [completedAppsToday],
      [pendingComplaintsToday],
      [activeCountersCount],
    ] = await Promise.all([
      citizenRole
        ? db.select({ value: count() }).from(users).where(eq(users.roleId, citizenRole.id))
        : Promise.resolve([{ value: 0 }]),
      employeeRole
        ? db.select({ value: count() }).from(users).where(eq(users.roleId, employeeRole.id))
        : Promise.resolve([{ value: 0 }]),
      db.select({ value: count() }).from(municipalOffices),
      db.select({ value: count() }).from(municipalOffices).where(eq(municipalOffices.isActive, true)),
      db.select({ value: count() }).from(departments),
      db.select({ value: count() }).from(departments).where(eq(departments.isActive, true)),
      db.select({ value: count() }).from(services).where(eq(services.isActive, true)),
      db.select({ value: count() }).from(appointments).where(eq(appointments.appointmentDate, todayStr)),
      db
        .select({ value: count() })
        .from(tokens)
        .where(inArray(tokens.status, ['booked', 'confirmed', 'waiting', 'serving'])),
      db
        .select({ value: count() })
        .from(tokens)
        .where(and(eq(tokens.tokenDate, todayStr), eq(tokens.status, 'serving'))),
      db
        .select({ value: count() })
        .from(applications)
        .where(inArray(applications.status, ['submitted', 'under_review', 'missing_documents'])),
      db.select({ value: count() }).from(applications).where(eq(applications.status, 'approved')),
      db
        .select({ value: count() })
        .from(civicComplaints)
        .where(inArray(civicComplaints.status, ['submitted', 'assigned', 'in_progress'])),
      citizenRole
        ? db
            .select({ value: count() })
            .from(users)
            .where(and(eq(users.roleId, citizenRole.id), gte(users.createdAt, todayStart)))
        : Promise.resolve([{ value: 0 }]),
      employeeRole
        ? db
            .select({ value: count() })
            .from(users)
            .where(and(eq(users.roleId, employeeRole.id), gte(users.createdAt, todayStart)))
        : Promise.resolve([{ value: 0 }]),
      db
        .select({ value: count() })
        .from(employeeProfiles)
        .where(eq(employeeProfiles.approvalStatus, 'pending')),
      db
        .select({ value: count() })
        .from(applications)
        .where(
          and(
            inArray(applications.status, ['submitted', 'under_review', 'missing_documents']),
            gte(applications.createdAt, todayStart)
          )
        ),
      db
        .select({ value: count() })
        .from(applications)
        .where(and(eq(applications.status, 'approved'), gte(applications.createdAt, todayStart))),
      db
        .select({ value: count() })
        .from(civicComplaints)
        .where(
          and(
            inArray(civicComplaints.status, ['submitted', 'assigned', 'in_progress']),
            gte(civicComplaints.createdAt, todayStart)
          )
        ),
      db.select({ value: count() }).from(serviceCounters).where(eq(serviceCounters.status, 'open')),
    ]);

    // Chart data: tokens by department (supports optional municipal office + date range filters)
    const deptFilterConditions = [];
    if (deptOfficeId && Number.isFinite(deptOfficeId)) {
      deptFilterConditions.push(eq(tokens.officeId, deptOfficeId));
    }
    if (deptRange === 'today') {
      deptFilterConditions.push(eq(tokens.tokenDate, todayStr));
    } else if (deptRange === '7d' || deptRange === '30d') {
      const lookback = new Date();
      lookback.setDate(lookback.getDate() - (deptRange === '7d' ? 6 : 29));
      deptFilterConditions.push(gte(tokens.tokenDate, lookback.toISOString().slice(0, 10)));
    }

    const allDepartmentsList = await db
      .select({ id: departments.id, nameEn: departments.nameEn })
      .from(departments)
      .where(eq(departments.isActive, true))
      .orderBy(asc(departments.nameEn));

    const deptTokenRows = await db
      .select({
        departmentId: tokens.departmentId,
        status: tokens.status,
      })
      .from(tokens)
      .where(deptFilterConditions.length ? and(...deptFilterConditions) : sql`true`);

    const deptStatsMap = new Map<number, { total: number; completed: number; active: number }>();
    for (const row of deptTokenRows) {
      const entry = deptStatsMap.get(row.departmentId) || { total: 0, completed: 0, active: 0 };
      entry.total += 1;
      if (row.status === 'completed') entry.completed += 1;
      if (['booked', 'confirmed', 'waiting', 'serving'].includes(row.status)) entry.active += 1;
      deptStatsMap.set(row.departmentId, entry);
    }

    const departmentPerformance = allDepartmentsList
      .map((d) => {
        const s = deptStatsMap.get(d.id) || { total: 0, completed: 0, active: 0 };
        return {
          departmentId: d.id,
          label: d.nameEn,
          total: s.total,
          completed: s.completed,
          active: s.active,
          completionRate: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0,
        };
      })
      .sort((a, b) => b.total - a.total);

    const byDepartment = departmentPerformance.map((d) => ({ label: d.label, count: d.total }));

    // Chart data: complaints by category
    const complaintCatCounts = await db
      .select({
        category: civicComplaints.category,
        total: count(),
      })
      .from(civicComplaints)
      .groupBy(civicComplaints.category);

    // Chart data: N-day token volume & completed volume trend
    const trendDates: string[] = [];
    for (let i = trendDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      trendDates.push(d.toISOString().slice(0, 10));
    }
    const trendRows = await db
      .select({
        date: tokens.tokenDate,
        status: tokens.status,
      })
      .from(tokens)
      .where(gte(tokens.tokenDate, trendDates[0]));

    const dailyTotalMap = new Map<string, number>();
    const dailyCompletedMap = new Map<string, number>();
    for (const row of trendRows) {
      dailyTotalMap.set(row.date, (dailyTotalMap.get(row.date) || 0) + 1);
      if (row.status === 'completed') {
        dailyCompletedMap.set(row.date, (dailyCompletedMap.get(row.date) || 0) + 1);
      }
    }
    const dailyTrend = trendDates.map((d) => ({
      date: d,
      count: dailyTotalMap.get(d) || 0,
      completed: dailyCompletedMap.get(d) || 0,
    }));

    // Real IoT Device Status, Recent Activities, Recent Token Transactions, Office Performance, & Admin Notifications
    const [allIot, recentAuditRows, recentTxRows, allOfficeRows, allTokenOfficeRows, adminNotifRows] =
      await Promise.all([
        db
          .select({
            id: iotDevices.id,
            deviceCode: iotDevices.deviceCode,
            name: iotDevices.name,
            officeId: iotDevices.officeId,
            mode: iotDevices.mode,
            status: iotDevices.status,
            lastTokenDisplayed: iotDevices.lastTokenDisplayed,
            lastCounterDisplayed: iotDevices.lastCounterDisplayed,
            lastHeartbeatAt: iotDevices.lastHeartbeatAt,
            officeName: municipalOffices.nameEn,
          })
          .from(iotDevices)
          .leftJoin(municipalOffices, eq(iotDevices.officeId, municipalOffices.id))
          .orderBy(desc(iotDevices.lastHeartbeatAt)),
        db
          .select({
            id: auditLogs.id,
            action: auditLogs.action,
            entityType: auditLogs.entityType,
            actorRole: auditLogs.actorRole,
            createdAt: auditLogs.createdAt,
            actorName: users.fullName,
          })
          .from(auditLogs)
          .leftJoin(users, eq(auditLogs.actorUserId, users.id))
          .orderBy(desc(auditLogs.createdAt))
          .limit(8),
        db
          .select({
            id: queueTransactions.id,
            fromStatus: queueTransactions.fromStatus,
            toStatus: queueTransactions.toStatus,
            counterNumber: queueTransactions.counterNumber,
            notes: queueTransactions.notes,
            createdAt: queueTransactions.createdAt,
            tokenNumber: tokens.tokenNumber,
            officeName: municipalOffices.nameEn,
          })
          .from(queueTransactions)
          .innerJoin(tokens, eq(queueTransactions.tokenId, tokens.id))
          .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
          .orderBy(desc(queueTransactions.createdAt))
          .limit(8),
        db
          .select({
            id: municipalOffices.id,
            nameEn: municipalOffices.nameEn,
            officeCode: municipalOffices.officeCode,
            dailyCapacity: municipalOffices.dailyCapacity,
            isActive: municipalOffices.isActive,
          })
          .from(municipalOffices)
          .where(eq(municipalOffices.isActive, true))
          .orderBy(asc(municipalOffices.nameEn)),
        db
          .select({
            officeId: tokens.officeId,
            status: tokens.status,
            tokenDate: tokens.tokenDate,
          })
          .from(tokens),
        req.authUser
          ? db
              .select()
              .from(notifications)
              .where(eq(notifications.userId, req.authUser.id))
              .orderBy(desc(notifications.createdAt))
              .limit(15)
          : Promise.resolve([]),
      ]);

    const officePerfMap = new Map<number, { total: number; completed: number; active: number; today: number }>();
    for (const r of allTokenOfficeRows) {
      const entry = officePerfMap.get(r.officeId) || { total: 0, completed: 0, active: 0, today: 0 };
      entry.total += 1;
      if (r.status === 'completed') entry.completed += 1;
      if (['booked', 'confirmed', 'waiting', 'serving'].includes(r.status)) entry.active += 1;
      if (r.tokenDate === todayStr) entry.today += 1;
      officePerfMap.set(r.officeId, entry);
    }

    const officePerformance = allOfficeRows
      .map((o) => {
        const s = officePerfMap.get(o.id) || { total: 0, completed: 0, active: 0, today: 0 };
        return {
          officeId: o.id,
          officeCode: o.officeCode,
          officeName: o.nameEn,
          dailyCapacity: o.dailyCapacity,
          totalTokens: s.total,
          completedTokens: s.completed,
          activeTokens: s.active,
          todayTokens: s.today,
          completionRate: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0,
        };
      })
      .sort((a, b) => b.totalTokens - a.totalTokens)
      .slice(0, 8);

    const onlineIotCount = allIot.filter((d) => d.status === 'online').length;
    const simulatedIotCount = allIot.filter((d) => d.mode === 'simulation' || d.status === 'simulated').length;
    const offlineIotCount = allIot.filter((d) => d.status === 'offline').length;
    const latestSync = allIot.find((d) => d.lastHeartbeatAt)?.lastHeartbeatAt || null;

    // Build honest system alerts strictly from real SQL counts
    const alerts: Array<{
      id: string;
      severity: 'critical' | 'warning' | 'info';
      title: string;
      detail: string;
      targetTab: string;
      count: number;
    }> = [];

    const pendingOfficersNum = Number(pendingOfficerApprovals?.value || 0);
    const pendingComplaintsNum = Number(pendingComplaints?.value || 0);
    const pendingAppsNum = Number(pendingApplications?.value || 0);
    const activeTokensNum = Number(activeTokens?.value || 0);

    if (pendingOfficersNum > 0) {
      alerts.push({
        id: 'pending-officers',
        severity: 'warning',
        title: `${pendingOfficersNum} Municipal Officer approval${pendingOfficersNum > 1 ? 's' : ''} awaiting review`,
        detail: 'Review officer credentials and assign counter duties.',
        targetTab: 'employees',
        count: pendingOfficersNum,
      });
    }
    if (offlineIotCount > 0) {
      alerts.push({
        id: 'offline-iot',
        severity: 'critical',
        title: `${offlineIotCount} ESP32 display unit${offlineIotCount > 1 ? 's' : ''} reporting offline`,
        detail: 'Inspect hardware heartbeats or verify Wi-Fi connectivity in ESP32 IoT Hardware.',
        targetTab: 'iot',
        count: offlineIotCount,
      });
    }
    if (pendingComplaintsNum > 0) {
      alerts.push({
        id: 'pending-complaints',
        severity: 'warning',
        title: `${pendingComplaintsNum} open civic complaint${pendingComplaintsNum > 1 ? 's' : ''} requiring action`,
        detail: 'Assign or verify citizen reports within municipal SLA timelines.',
        targetTab: 'complaints',
        count: pendingComplaintsNum,
      });
    }
    if (pendingAppsNum > 0) {
      alerts.push({
        id: 'pending-applications',
        severity: 'info',
        title: `${pendingAppsNum} pending service application${pendingAppsNum > 1 ? 's' : ''} in review`,
        detail: 'Monitor verification turnaround across departments.',
        targetTab: 'reports',
        count: pendingAppsNum,
      });
    }

    res.json({
      today: todayStr,
      generatedAt: new Date().toISOString(),
      stats: {
        totalCitizens: Number(totalCitizens?.value || 0),
        totalEmployees: Number(totalEmployees?.value || 0),
        totalMunicipalOffices: Number(totalOffices?.value || 0),
        totalDepartments: Number(totalDepartments?.value || 0),
        availableServices: Number(totalServices?.value || 0),
        todayAppointments: Number(todayAppointments?.value || 0),
        activeTokens: activeTokensNum,
        pendingApplications: pendingAppsNum,
        completedApplications: Number(completedApplications?.value || 0),
        pendingComplaints: pendingComplaintsNum,
      },
      deltas: {
        citizensToday: Number(citizensToday?.value || 0),
        employeesToday: Number(employeesToday?.value || 0),
        activeOffices: Number(activeOffices?.value || 0),
        activeDepartments: Number(activeDepartments?.value || 0),
        pendingOfficerApprovals: pendingOfficersNum,
        servingNow: Number(servingNowTokens?.value || 0),
        pendingAppsToday: Number(pendingAppsToday?.value || 0),
        completedAppsToday: Number(completedAppsToday?.value || 0),
        pendingComplaintsToday: Number(pendingComplaintsToday?.value || 0),
      },
      charts: {
        trendDays,
        dailyTrend,
        byDepartment,
        complaintsByCategory: complaintCatCounts.map((r) => ({
          categoryKey: r.category,
          label: r.category.replace(/_/g, ' '),
          count: Number(r.total),
        })),
      },
      iotStatus: {
        totalDevices: allIot.length,
        onlineCount: onlineIotCount,
        simulatedCount: simulatedIotCount,
        offlineCount: offlineIotCount,
        lastSyncAt: latestSync,
        activeServingCount: Number(servingNowTokens?.value || 0),
        activeCountersCount: Number(activeCountersCount?.value || 0),
        devices: allIot.slice(0, 6),
      },
      officePerformance,
      departmentPerformance,
      recentActivities: recentAuditRows,
      recentTransactions: recentTxRows,
      alerts,
      adminNotifications: adminNotifRows,
      unreadNotificationCount: adminNotifRows.filter((n) => !n.isRead).length,
      messagingConfig: await getDetailedSmsConfigStatus(),
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load administrative statistics.' });
  }
});

// Mark all notifications read for authenticated Administrator
router.patch('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    return res.json({ ok: true });
  } catch (err) {
    console.error('Admin mark notifications read error:', err);
    return res.status(500).json({ error: 'Unable to update notifications.' });
  }
});

// 2. Citizen Management
router.get('/citizens', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim().toLowerCase();
    const districtId = parseOptionalPositiveInt(req.query.districtId);
    const talukId = parseOptionalPositiveInt(req.query.talukId);

    const [citizenRole] = await db.select().from(roles).where(eq(roles.name, 'citizen')).limit(1);
    if (!citizenRole) return res.json({ citizens: [] });

    const rows = await db
      .select({
        user: {
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          mobile: users.mobile,
          status: users.status,
          createdAt: users.createdAt,
          lastLoginAt: users.lastLoginAt,
        },
        profile: citizenProfiles,
        districtName: districts.nameEn,
        talukName: taluks.nameEn,
      })
      .from(users)
      .leftJoin(citizenProfiles, eq(citizenProfiles.userId, users.id))
      .leftJoin(districts, eq(citizenProfiles.districtId, districts.id))
      .leftJoin(taluks, eq(citizenProfiles.talukId, taluks.id))
      .where(eq(users.roleId, citizenRole.id))
      .orderBy(desc(users.createdAt));

    const filtered = rows.filter((r) => {
      if (districtId && r.profile?.districtId !== districtId) return false;
      if (talukId && r.profile?.talukId !== talukId) return false;
      if (search) {
        const hay = `${r.user.fullName} ${r.user.email} ${r.user.mobile || ''} ${r.districtName || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    res.json({ citizens: filtered });
  } catch (err) {
    console.error('Admin citizens error:', err);
    res.status(500).json({ error: 'Unable to list registered citizens.' });
  }
});

router.get('/citizens/:id/history', async (req, res) => {
  try {
    const citizenId = Number(req.params.id);
    const [appts, comps, rewards] = await Promise.all([
      db
        .select({
          appointment: appointments,
          tokenNumber: tokens.tokenNumber,
          tokenStatus: tokens.status,
          serviceName: services.nameEn,
          officeName: municipalOffices.nameEn,
        })
        .from(appointments)
        .innerJoin(tokens, eq(tokens.appointmentId, appointments.id))
        .innerJoin(services, eq(appointments.serviceId, services.id))
        .innerJoin(municipalOffices, eq(appointments.officeId, municipalOffices.id))
        .where(eq(appointments.citizenUserId, citizenId))
        .orderBy(desc(appointments.createdAt)),
      db
        .select()
        .from(civicComplaints)
        .where(eq(civicComplaints.citizenUserId, citizenId))
        .orderBy(desc(civicComplaints.createdAt)),
      db
        .select()
        .from(rewardPoints)
        .where(eq(rewardPoints.citizenUserId, citizenId))
        .orderBy(desc(rewardPoints.createdAt)),
    ]);

    res.json({ appointments: appts, complaints: comps, rewards });
  } catch (err) {
    console.error('Citizen history error:', err);
    res.status(500).json({ error: 'Unable to load citizen history.' });
  }
});

router.patch('/citizens/:id/status', async (req: AuthRequest, res) => {
  try {
    const citizenId = Number(req.params.id);
    const { status } = req.body as { status?: 'active' | 'suspended' };
    if (!status || !['active', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Status must be active or suspended.' });
    }
    const [updated] = await db
      .update(users)
      .set({ status, updatedAt: new Date() })
      .where(eq(users.id, citizenId))
      .returning({ id: users.id, status: users.status, fullName: users.fullName });

    if (!updated) return res.status(404).json({ error: 'Citizen not found.' });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: `CITIZEN_${status.toUpperCase()}`,
      entityType: 'users',
      entityId: citizenId,
      ipAddress: req.ip,
    });

    res.json({ citizen: updated });
  } catch (err) {
    console.error('Update citizen status error:', err);
    res.status(500).json({ error: 'Failed to update citizen status.' });
  }
});

// 3. Employee (Municipal Officer) Account Management
router.get('/employees', async (_req, res) => {
  try {
    const [empRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.name, 'employee'))
      .limit(1);
    if (!empRole) return res.json({ employees: [] });

    const rows = await db
      .select({
        user: {
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          mobile: users.mobile,
          status: users.status,
          createdAt: users.createdAt,
        },
        roleName: roles.name,
        profile: employeeProfiles,
        officeName: municipalOffices.nameEn,
        departmentName: departments.nameEn,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .leftJoin(municipalOffices, eq(employeeProfiles.officeId, municipalOffices.id))
      .leftJoin(departments, eq(employeeProfiles.departmentId, departments.id))
      .where(eq(users.roleId, empRole.id))
      .orderBy(desc(users.createdAt));

    const empUserIds = rows.map((r) => r.user.id);
    const [assignedApps, deptMap] = await Promise.all([
      fetchAssignedApplicationsForOfficers(empUserIds),
      fetchEmployeeDepartmentMap(empUserIds),
    ]);

    const enriched = rows.map((r) => {
      const assignedDepartments = deptMap.get(r.user.id) || [];
      return {
        ...r,
        assignedDepartments,
        workload: computeOfficerWorkloadFromRows(
          r.user.id,
          r.profile.workloadLimit ?? 15,
          assignedApps,
          assignedDepartments
        ),
      };
    });

    res.json({ employees: enriched });
  } catch (err) {
    console.error('List employees error:', err);
    res.status(500).json({ error: 'Failed to load employees.' });
  }
});

router.post('/employees', async (req: AuthRequest, res) => {
  try {
    const {
      fullName,
      email,
      mobile,
      password,
      employeeCode,
      officeId,
      departmentId,
      departmentIds,
      counterNumber,
      designation,
      canApproveComplaints,
      canTransferTokens,
      role,
    } = req.body as {
      fullName?: string;
      email?: string;
      mobile?: string;
      password?: string;
      employeeCode?: string;
      officeId?: number;
      departmentId?: number;
      departmentIds?: number[];
      counterNumber?: string;
      designation?: string;
      canApproveComplaints?: boolean;
      canTransferTokens?: boolean;
      role?: string;
    };

    if (role && ['municipal_officer', 'officer', 'super_admin'].includes(String(role).toLowerCase())) {
      return res.status(400).json({
        error: 'This role has been removed. New accounts with this role cannot be created.',
      });
    }

    const parsedDeptIds = Array.from(
      new Set(
        [
          ...(Array.isArray(departmentIds) ? departmentIds : []),
          ...(departmentId !== undefined && departmentId !== null ? [departmentId] : []),
        ]
          .map((v) => Number(v))
          .filter((v) => Number.isInteger(v) && v > 0)
      )
    );
    const primaryDepartmentId =
      departmentId && parsedDeptIds.includes(Number(departmentId))
        ? Number(departmentId)
        : parsedDeptIds[0];

    if (!fullName?.trim() || !email?.trim() || !password || password.length < 8 || !officeId || !primaryDepartmentId) {
      return res.status(400).json({
        error: 'Full name, email, password (8+ chars), municipal office, and at least one department are required.',
      });
    }

    const validDepts = await db
      .select({ id: departments.id })
      .from(departments)
      .where(inArray(departments.id, parsedDeptIds));
    if (validDepts.length !== parsedDeptIds.length) {
      return res.status(400).json({ error: 'One or more selected departments are invalid.' });
    }

    const [empRole] = await db.select().from(roles).where(eq(roles.name, 'employee')).limit(1);
    if (!empRole) return res.status(500).json({ error: 'Employee role missing.' });

    const cleanEmail = email.trim().toLowerCase();
    const cleanMobile = mobile?.trim() ? mobile.trim().replace(/\s+/g, '') : null;

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(cleanMobile ? or(eq(users.email, cleanEmail), eq(users.mobile, cleanMobile)) : eq(users.email, cleanEmail))
      .limit(1);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Email or mobile number already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const code = (employeeCode?.trim() || `KA-EMP-${Math.floor(1000 + Math.random() * 9000)}`).toUpperCase();

    const existingCode = await db
      .select({ id: employeeProfiles.id })
      .from(employeeProfiles)
      .where(eq(employeeProfiles.employeeCode, code))
      .limit(1);
    if (existingCode.length > 0) {
      return res.status(409).json({ error: 'Employee ID already exists.' });
    }

    const created = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({
          roleId: empRole.id,
          fullName: fullName.trim(),
          email: cleanEmail,
          mobile: cleanMobile,
          passwordHash,
          status: 'active',
        })
        .returning({ id: users.id, fullName: users.fullName, email: users.email });

      const [prof] = await tx
        .insert(employeeProfiles)
        .values({
          userId: u.id,
          employeeCode: code,
          officeId: Number(officeId),
          departmentId: primaryDepartmentId,
          counterNumber: counterNumber?.trim() || 'Counter 1',
          designation: designation?.trim() || 'Municipal Service Officer',
          canApproveComplaints: canApproveComplaints !== false,
          canTransferTokens: canTransferTokens !== false,
          approvalStatus: 'approved',
          approvedBy: req.authUser!.id,
          approvedAt: new Date(),
          isActive: true,
        })
        .returning();

      for (const dId of parsedDeptIds) {
        await tx
          .insert(employeeDepartments)
          .values({
            employeeUserId: u.id,
            departmentId: dId,
            isPrimary: dId === primaryDepartmentId,
            assignedByUserId: req.authUser!.id,
          })
          .onConflictDoNothing();

        await tx.insert(employeeDepartmentHistory).values({
          employeeUserId: u.id,
          officeId: Number(officeId),
          departmentId: dId,
          action: 'assigned',
          actorUserId: req.authUser!.id,
          reason: dId === primaryDepartmentId ? 'Initial primary department assignment' : 'Initial multi-department assignment',
        });
      }

      return { user: u, profile: prof, departmentIds: parsedDeptIds };
    });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'EMPLOYEE_CREATED',
      entityType: 'employee_profiles',
      entityId: created.profile.id,
      details: { employeeCode: code, officeId, departmentId: primaryDepartmentId, departmentIds: parsedDeptIds },
      ipAddress: req.ip,
    });

    res.status(201).json(created);
  } catch (err) {
    console.error('Create employee error:', err);
    res.status(500).json({ error: 'Failed to create employee account.' });
  }
});

router.patch('/employees/:userId', async (req: AuthRequest, res) => {
  try {
    const empUserId = Number(req.params.userId);
    const {
      fullName,
      officeId,
      departmentId,
      departmentIds,
      counterNumber,
      designation,
      canApproveComplaints,
      canTransferTokens,
      workloadLimit,
      status,
    } = req.body as {
      fullName?: string;
      officeId?: number;
      departmentId?: number;
      departmentIds?: number[];
      counterNumber?: string;
      designation?: string;
      canApproveComplaints?: boolean;
      canTransferTokens?: boolean;
      workloadLimit?: number;
      status?: 'active' | 'suspended';
    };

    let parsedWorkloadLimit: number | undefined;
    if (workloadLimit !== undefined && workloadLimit !== null) {
      const n = Number(workloadLimit);
      if (!Number.isInteger(n) || n < 1 || n > 500) {
        return res.status(400).json({ error: 'Workload limit must be an integer between 1 and 500.' });
      }
      parsedWorkloadLimit = n;
    }

    const [existingProfile] = await db
      .select()
      .from(employeeProfiles)
      .where(eq(employeeProfiles.userId, empUserId))
      .limit(1);
    if (!existingProfile) {
      return res.status(404).json({ error: 'Municipal Officer profile not found.' });
    }

    let nextDeptIds: number[] | null = null;
    let nextPrimaryDeptId: number | undefined = departmentId ? Number(departmentId) : undefined;
    if (Array.isArray(departmentIds)) {
      nextDeptIds = Array.from(
        new Set(departmentIds.map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0))
      );
      if (nextDeptIds.length === 0) {
        return res.status(400).json({ error: 'At least one department must remain assigned to a Municipal Officer.' });
      }
      const validDepts = await db
        .select({ id: departments.id })
        .from(departments)
        .where(inArray(departments.id, nextDeptIds));
      if (validDepts.length !== nextDeptIds.length) {
        return res.status(400).json({ error: 'One or more selected departments are invalid.' });
      }
      if (!nextPrimaryDeptId || !nextDeptIds.includes(nextPrimaryDeptId)) {
        nextPrimaryDeptId = nextDeptIds.includes(existingProfile.departmentId)
          ? existingProfile.departmentId
          : nextDeptIds[0];
      }
    }

    await db.transaction(async (tx) => {
      if (fullName || status) {
        await tx
          .update(users)
          .set({
            ...(fullName ? { fullName: fullName.trim() } : {}),
            ...(status ? { status } : {}),
            updatedAt: new Date(),
          })
          .where(eq(users.id, empUserId));
      }

      const resolvedOfficeId = officeId ? Number(officeId) : existingProfile.officeId;

      await tx
        .update(employeeProfiles)
        .set({
          ...(officeId ? { officeId: resolvedOfficeId } : {}),
          ...(nextPrimaryDeptId ? { departmentId: nextPrimaryDeptId } : {}),
          ...(counterNumber ? { counterNumber: counterNumber.trim() } : {}),
          ...(designation ? { designation: designation.trim() } : {}),
          ...(typeof canApproveComplaints === 'boolean' ? { canApproveComplaints } : {}),
          ...(typeof canTransferTokens === 'boolean' ? { canTransferTokens } : {}),
          ...(parsedWorkloadLimit !== undefined ? { workloadLimit: parsedWorkloadLimit } : {}),
          ...(status ? { isActive: status === 'active' } : {}),
        })
        .where(eq(employeeProfiles.userId, empUserId));

      if (nextDeptIds) {
        const currentRows = await tx
          .select({ departmentId: employeeDepartments.departmentId })
          .from(employeeDepartments)
          .where(eq(employeeDepartments.employeeUserId, empUserId));
        const currentSet = new Set(currentRows.map((r) => r.departmentId));
        currentSet.add(existingProfile.departmentId);

        const nextSet = new Set(nextDeptIds);
        const added = nextDeptIds.filter((id) => !currentSet.has(id));
        const removed = Array.from(currentSet).filter((id) => !nextSet.has(id));

        await tx.delete(employeeDepartments).where(eq(employeeDepartments.employeeUserId, empUserId));
        for (const dId of nextDeptIds) {
          await tx.insert(employeeDepartments).values({
            employeeUserId: empUserId,
            departmentId: dId,
            isPrimary: dId === nextPrimaryDeptId,
            assignedByUserId: req.authUser!.id,
          });
        }
        for (const dId of added) {
          await tx.insert(employeeDepartmentHistory).values({
            employeeUserId: empUserId,
            officeId: resolvedOfficeId,
            departmentId: dId,
            action: 'assigned',
            actorUserId: req.authUser!.id,
            reason: 'Updated via Municipal Officer profile',
          });
        }
        for (const dId of removed) {
          await tx.insert(employeeDepartmentHistory).values({
            employeeUserId: empUserId,
            officeId: resolvedOfficeId,
            departmentId: dId,
            action: 'removed',
            actorUserId: req.authUser!.id,
            reason: 'Removed via Municipal Officer profile',
          });
        }
      } else if (nextPrimaryDeptId && nextPrimaryDeptId !== existingProfile.departmentId) {
        await tx
          .update(employeeDepartments)
          .set({ isPrimary: false })
          .where(eq(employeeDepartments.employeeUserId, empUserId));
        await tx
          .insert(employeeDepartments)
          .values({
            employeeUserId: empUserId,
            departmentId: nextPrimaryDeptId,
            isPrimary: true,
            assignedByUserId: req.authUser!.id,
          })
          .onConflictDoUpdate({
            target: [employeeDepartments.employeeUserId, employeeDepartments.departmentId],
            set: { isPrimary: true },
          });
        await tx.insert(employeeDepartmentHistory).values({
          employeeUserId: empUserId,
          officeId: resolvedOfficeId,
          departmentId: nextPrimaryDeptId,
          action: 'set_primary',
          actorUserId: req.authUser!.id,
          reason: 'Primary department updated via Municipal Officer profile',
        });
      }
    });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'MUNICIPAL_OFFICER_UPDATED',
      entityType: 'employee_profiles',
      entityId: existingProfile.id,
      previousValue: {
        officeId: existingProfile.officeId,
        departmentId: existingProfile.departmentId,
        counterNumber: existingProfile.counterNumber,
        designation: existingProfile.designation,
        canApproveComplaints: existingProfile.canApproveComplaints,
        canTransferTokens: existingProfile.canTransferTokens,
        workloadLimit: existingProfile.workloadLimit,
        isActive: existingProfile.isActive,
      },
      newValue: {
        officeId: officeId ? Number(officeId) : existingProfile.officeId,
        departmentId: nextPrimaryDeptId || existingProfile.departmentId,
        departmentIds: nextDeptIds || undefined,
        counterNumber: counterNumber ? counterNumber.trim() : existingProfile.counterNumber,
        designation: designation ? designation.trim() : existingProfile.designation,
        canApproveComplaints:
          typeof canApproveComplaints === 'boolean'
            ? canApproveComplaints
            : existingProfile.canApproveComplaints,
        canTransferTokens:
          typeof canTransferTokens === 'boolean' ? canTransferTokens : existingProfile.canTransferTokens,
        workloadLimit: parsedWorkloadLimit ?? existingProfile.workloadLimit,
        isActive: status ? status === 'active' : existingProfile.isActive,
      },
      details: { targetUserId: empUserId, employeeCode: existingProfile.employeeCode },
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Update municipal officer error:', err);
    res.status(500).json({ error: 'Failed to update Municipal Officer details.' });
  }
});

// Approve / Reject / Activate / Suspend an Employee registration or account
router.patch('/employees/:userId/review', async (req: AuthRequest, res) => {
  try {
    const empUserId = Number(req.params.userId);
    const {
      decision,
      canApproveComplaints,
      canTransferTokens,
      counterNumber,
      designation,
      officeId,
      departmentId,
    } = req.body as {
      decision?: 'approve' | 'reject' | 'activate' | 'suspend';
      canApproveComplaints?: boolean;
      canTransferTokens?: boolean;
      counterNumber?: string;
      designation?: string;
      officeId?: number;
      departmentId?: number;
    };

    if (!decision || !['approve', 'reject', 'activate', 'suspend'].includes(decision)) {
      return res.status(400).json({ error: 'Valid review decision (approve, reject, activate, suspend) is required.' });
    }

    const [empProfile] = await db
      .select()
      .from(employeeProfiles)
      .where(eq(employeeProfiles.userId, empUserId))
      .limit(1);
    if (!empProfile) {
      return res.status(404).json({ error: 'Employee profile not found.' });
    }

    const nextUserStatus =
      decision === 'approve' || decision === 'activate'
        ? 'active'
        : decision === 'reject'
          ? 'rejected'
          : 'suspended';

    const nextApprovalStatus =
      decision === 'approve' || decision === 'activate'
        ? 'approved'
        : decision === 'reject'
          ? 'rejected'
          : empProfile.approvalStatus;

    const nextActive = decision === 'approve' || decision === 'activate';

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ status: nextUserStatus, updatedAt: new Date() })
        .where(eq(users.id, empUserId));

      await tx
        .update(employeeProfiles)
        .set({
          approvalStatus: nextApprovalStatus,
          isActive: nextActive,
          approvedBy: req.authUser!.id,
          approvedAt: new Date(),
          ...(typeof canApproveComplaints === 'boolean' ? { canApproveComplaints } : {}),
          ...(typeof canTransferTokens === 'boolean' ? { canTransferTokens } : {}),
          ...(counterNumber?.trim() ? { counterNumber: counterNumber.trim() } : {}),
          ...(designation?.trim() ? { designation: designation.trim() } : {}),
          ...(officeId ? { officeId: Number(officeId) } : {}),
          ...(departmentId ? { departmentId: Number(departmentId) } : {}),
        })
        .where(eq(employeeProfiles.userId, empUserId));
    });

    await createInAppNotification({
      userId: empUserId,
      title: `Municipal Officer Account ${decision.toUpperCase()}`,
      message:
        nextActive
          ? 'Your Municipal Officer account has been approved and activated by the Municipal Administrator.'
          : decision === 'reject'
            ? 'Your Municipal Officer registration request was declined by the Municipal Administrator.'
            : 'Your Municipal Officer account has been suspended by the Municipal Administrator.',
      type: 'system',
    });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: `EMPLOYEE_ACCOUNT_${decision.toUpperCase()}`,
      entityType: 'employee_profiles',
      entityId: empProfile.id,
      details: { targetUserId: empUserId, employeeCode: empProfile.employeeCode, decision },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status: nextUserStatus, approvalStatus: nextApprovalStatus, isActive: nextActive });
  } catch (err) {
    console.error('Review employee error:', err);
    res.status(500).json({ error: 'Failed to update employee account approval status.' });
  }
});

// List all Administrators & pending Admin registration requests
router.get('/admins', async (_req, res) => {
  try {
    const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
    if (!adminRole) return res.json({ admins: [] });

    const rows = await db
      .select({
        user: {
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          mobile: users.mobile,
          status: users.status,
          createdAt: users.createdAt,
          lastLoginAt: users.lastLoginAt,
        },
        profile: adminProfiles,
        officeName: municipalOffices.nameEn,
        departmentName: departments.nameEn,
      })
      .from(users)
      .leftJoin(adminProfiles, eq(adminProfiles.userId, users.id))
      .leftJoin(municipalOffices, eq(adminProfiles.officeId, municipalOffices.id))
      .leftJoin(departments, eq(adminProfiles.departmentId, departments.id))
      .where(eq(users.roleId, adminRole.id))
      .orderBy(desc(users.createdAt));

    res.json({ admins: rows });
  } catch (err) {
    console.error('List admins error:', err);
    res.status(500).json({ error: 'Failed to load administrator accounts.' });
  }
});

// Approve / Reject / Activate / Suspend an Administrator registration request
router.patch('/admins/:userId/review', async (req: AuthRequest, res) => {
  try {
    const targetAdminUserId = Number(req.params.userId);
    const { decision } = req.body as {
      decision?: 'approve' | 'reject' | 'activate' | 'suspend';
    };

    if (!decision || !['approve', 'reject', 'activate', 'suspend'].includes(decision)) {
      return res.status(400).json({ error: 'Valid review decision (approve, reject, activate, suspend) is required.' });
    }

    if (targetAdminUserId === req.authUser!.id && (decision === 'reject' || decision === 'suspend')) {
      return res.status(400).json({ error: 'You cannot suspend or reject your own active administrator account.' });
    }

    const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
    if (!adminRole) return res.status(500).json({ error: 'Admin role not configured.' });

    const [targetUser] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, targetAdminUserId), eq(users.roleId, adminRole.id)))
      .limit(1);

    if (!targetUser) {
      return res.status(404).json({ error: 'Administrator account not found.' });
    }

    const nextUserStatus =
      decision === 'approve' || decision === 'activate'
        ? 'active'
        : decision === 'reject'
          ? 'rejected'
          : 'suspended';

    const nextApprovalStatus =
      decision === 'approve' || decision === 'activate'
        ? 'approved'
        : decision === 'reject'
          ? 'rejected'
          : 'approved';

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ status: nextUserStatus, updatedAt: new Date() })
        .where(eq(users.id, targetAdminUserId));

      const [existingProf] = await tx
        .select()
        .from(adminProfiles)
        .where(eq(adminProfiles.userId, targetAdminUserId))
        .limit(1);

      if (existingProf) {
        await tx
          .update(adminProfiles)
          .set({
            approvalStatus: decision === 'suspend' ? existingProf.approvalStatus : nextApprovalStatus,
            approvedBy: req.authUser!.id,
            approvedAt: new Date(),
          })
          .where(eq(adminProfiles.userId, targetAdminUserId));
      } else {
        await tx.insert(adminProfiles).values({
          userId: targetAdminUserId,
          adminCode: `KA-ADM-${String(targetAdminUserId).padStart(4, '0')}`,
          isSuperAdmin: false,
          approvalStatus: nextApprovalStatus,
          approvedBy: req.authUser!.id,
          approvedAt: new Date(),
        });
      }
    });

    await createInAppNotification({
      userId: targetAdminUserId,
      title: `Administrator Account ${decision.toUpperCase()}`,
      message:
        nextUserStatus === 'active'
          ? 'Your Administrator account is now active.'
          : decision === 'reject'
            ? 'Your Administrator account status was updated.'
            : 'Your Administrator account has been suspended.',
      type: 'system',
    });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: `ADMIN_ACCOUNT_${decision.toUpperCase()}`,
      entityType: 'admin_profiles',
      entityId: targetAdminUserId,
      details: { targetAdminUserId, decision },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status: nextUserStatus, approvalStatus: nextApprovalStatus });
  } catch (err) {
    console.error('Review admin error:', err);
    res.status(500).json({ error: 'Failed to update administrator account status.' });
  }
});

// 4. Municipal Offices, Schedules & Holidays
const ALLOWED_OFFICE_TYPES = new Set([
  'City Corporation',
  'City Municipal Council (CMC)',
  'Town Municipal Council (TMC)',
  'Town Panchayat',
]);

const ALLOWED_VERIFICATION_STATUSES = new Set([
  'verified',
  'pending_verification',
  'needs_review',
]);

function normalizeOfficeNameForDupCheck(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function validateOfficialHttpUrl(
  raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  const trimmed = String(raw).trim();
  if (!trimmed) return { ok: true, value: null };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Official source URL must start with https:// or http://.' };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: 'Official source URL is not a valid URL.' };
  }
}

function parseOptionalCoordinatePair(
  latRaw: unknown,
  lngRaw: unknown
): { ok: true; latitude: number | null; longitude: number | null } | { ok: false; error: string } {
  const latStr = latRaw === undefined || latRaw === null ? '' : String(latRaw).trim();
  const lngStr = lngRaw === undefined || lngRaw === null ? '' : String(lngRaw).trim();
  if (!latStr && !lngStr) {
    return { ok: true, latitude: null, longitude: null };
  }
  if (!latStr || !lngStr) {
    return {
      ok: false,
      error: 'Both latitude and longitude must be provided together, or both left blank.',
    };
  }
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    (lat === 0 && lng === 0)
  ) {
    return {
      ok: false,
      error: 'Latitude and longitude must be valid non-zero geographic coordinates.',
    };
  }
  return { ok: true, latitude: lat, longitude: lng };
}

router.get('/offices', async (req, res) => {
  try {
    const districtIdFilter = parseOptionalPositiveInt(req.query.districtId);
    const talukIdFilter = parseOptionalPositiveInt(req.query.talukId);
    const officeTypeFilter = String(req.query.officeType || '').trim();
    const statusFilter = String(
      req.query.verificationStatus || req.query.officeVerificationStatus || ''
    ).trim();
    const locationStatusFilter = String(req.query.locationVerificationStatus || '').trim();
    const searchFilter = String(req.query.search || '').trim().toLowerCase();

    const [offices, schedules, holidays] = await Promise.all([
      db
        .select({
          office: municipalOffices,
          districtName: districts.nameEn,
          talukName: taluks.nameEn,
        })
        .from(municipalOffices)
        .innerJoin(districts, eq(municipalOffices.districtId, districts.id))
        .innerJoin(taluks, eq(municipalOffices.talukId, taluks.id))
        .orderBy(asc(districts.nameEn), asc(municipalOffices.nameEn)),
      db.select().from(officeSchedules),
      listEnrichedHolidays(),
    ]);

    const isGpsVerifiedRow = (o: typeof municipalOffices.$inferSelect) =>
      o.locationVerificationStatus === 'verified' &&
      o.latitude !== null &&
      o.longitude !== null &&
      (o.latitude !== 0 || o.longitude !== 0);

    const summary = {
      total: offices.length,
      verified: offices.filter((o) => o.office.verificationStatus === 'verified').length,
      pendingVerification: offices.filter((o) => o.office.verificationStatus === 'pending_verification').length,
      needsReview: offices.filter((o) => o.office.verificationStatus === 'needs_review').length,
      gpsVerified: offices.filter((o) => isGpsVerifiedRow(o.office)).length,
      gpsPending: offices.filter((o) => !isGpsVerifiedRow(o.office)).length,
      gpsNeedsReview: offices.filter((o) => o.office.locationVerificationStatus === 'needs_review').length,
    };

    const filtered = offices.filter((o) => {
      if (districtIdFilter && o.office.districtId !== districtIdFilter) return false;
      if (talukIdFilter && o.office.talukId !== talukIdFilter) return false;
      if (officeTypeFilter && o.office.officeType !== officeTypeFilter) return false;
      if (statusFilter) {
        if (statusFilter === 'pending') {
          if (o.office.verificationStatus === 'verified') return false;
        } else if (o.office.verificationStatus !== statusFilter) {
          return false;
        }
      }
      if (locationStatusFilter) {
        const gpsOk = isGpsVerifiedRow(o.office);
        if (locationStatusFilter === 'verified') {
          if (!gpsOk) return false;
        } else if (locationStatusFilter === 'pending' || locationStatusFilter === 'pending_verification') {
          if (gpsOk) return false;
        } else if (locationStatusFilter === 'needs_review') {
          if (o.office.locationVerificationStatus !== 'needs_review') return false;
        }
      }
      if (searchFilter) {
        const hay = [
          o.office.nameEn,
          o.office.nameKn,
          o.office.officeCode,
          o.office.officeType,
          o.office.address || '',
          o.districtName,
          o.talukName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchFilter)) return false;
      }
      return true;
    });

    res.json({
      offices: filtered.map((o) => ({
        ...o.office,
        districtName: o.districtName,
        talukName: o.talukName,
        schedules: schedules.filter((s) => s.officeId === o.office.id),
      })),
      holidays,
      summary,
    });
  } catch (err) {
    console.error('List offices error:', err);
    res.status(500).json({ error: 'Failed to load municipal offices.' });
  }
});

router.post('/offices', async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const districtId = Number(body.districtId);
    const talukId = Number(body.talukId);
    const nameEn = String(body.nameEn || '').trim();
    const nameKn = String(body.nameKn || '').trim() || nameEn;
    const officeType = String(body.officeType || 'Town Municipal Council (TMC)').trim();
    const addressRaw = body.address !== undefined && body.address !== null ? String(body.address).trim() : '';
    const contactPhoneRaw =
      body.contactPhone !== undefined && body.contactPhone !== null ? String(body.contactPhone).trim() : '';
    const contactEmailRaw =
      body.contactEmail !== undefined && body.contactEmail !== null ? String(body.contactEmail).trim() : '';
    const dailyCapacity = Number(body.dailyCapacity || 120);
    const verificationStatus = String(body.verificationStatus || 'pending_verification').trim();
    const reviewNotesRaw =
      body.reviewNotes !== undefined && body.reviewNotes !== null ? String(body.reviewNotes).trim() : '';
    const requestedLocationStatus = String(
      body.locationVerificationStatus || 'pending_verification'
    ).trim();
    const locationNotesRaw =
      body.locationVerificationNotes !== undefined && body.locationVerificationNotes !== null
        ? String(body.locationVerificationNotes).trim()
        : '';

    if (!Number.isInteger(districtId) || districtId <= 0 || !Number.isInteger(talukId) || talukId <= 0 || !nameEn) {
      return res.status(400).json({ error: 'District, taluk, and official office name (English) are required.' });
    }
    if (!ALLOWED_OFFICE_TYPES.has(officeType)) {
      return res.status(400).json({
        error:
          'Office type must be one of: City Corporation, City Municipal Council (CMC), Town Municipal Council (TMC), or Town Panchayat.',
      });
    }
    if (!ALLOWED_VERIFICATION_STATUSES.has(verificationStatus)) {
      return res.status(400).json({ error: 'Invalid verification status.' });
    }
    if (!ALLOWED_VERIFICATION_STATUSES.has(requestedLocationStatus)) {
      return res.status(400).json({ error: 'Invalid location verification status.' });
    }
    if (!Number.isFinite(dailyCapacity) || dailyCapacity < 1 || dailyCapacity > 5000) {
      return res.status(400).json({ error: 'Daily capacity must be between 1 and 5000.' });
    }

    const urlCheck = validateOfficialHttpUrl(body.sourceUrl);
    if (!urlCheck.ok) {
      return res.status(400).json({ error: urlCheck.error });
    }
    if (verificationStatus === 'verified' && !urlCheck.value) {
      return res.status(400).json({
        error: 'An official government source URL (https://...) is required to mark an office as verified.',
      });
    }

    const locUrlCheck = validateOfficialHttpUrl(body.locationSourceUrl);
    if (!locUrlCheck.ok) {
      return res.status(400).json({ error: locUrlCheck.error });
    }

    const coordCheck = parseOptionalCoordinatePair(body.latitude, body.longitude);
    if (!coordCheck.ok) {
      return res.status(400).json({ error: coordCheck.error });
    }

    const hasCoords = coordCheck.latitude !== null && coordCheck.longitude !== null;
    const effectiveLocationSourceUrl = locUrlCheck.value;
    const locationVerificationStatus = hasCoords ? requestedLocationStatus : 'pending_verification';

    if (requestedLocationStatus === 'verified' && !hasCoords) {
      return res.status(400).json({
        error: 'Exact verified latitude and longitude are required to mark GPS location as verified.',
      });
    }
    if (locationVerificationStatus === 'verified' && !effectiveLocationSourceUrl) {
      return res.status(400).json({
        error:
          'A verifiable location evidence URL (https://...) is required to mark GPS location as verified.',
      });
    }

    // Verify district & taluk relationship
    const [[talukRow], [districtRow]] = await Promise.all([
      db
        .select()
        .from(taluks)
        .where(and(eq(taluks.id, talukId), eq(taluks.districtId, districtId)))
        .limit(1),
      db.select().from(districts).where(eq(districts.id, districtId)).limit(1),
    ]);
    if (!talukRow || !districtRow) {
      return res.status(400).json({ error: 'Selected taluk does not belong to the selected district.' });
    }

    if (
      hasCoords &&
      Math.abs(coordCheck.latitude! - districtRow.latitude) < 0.0002 &&
      Math.abs(coordCheck.longitude! - districtRow.longitude) < 0.0002
    ) {
      return res.status(400).json({
        error:
          'District centre coordinates cannot be used as an office location. Enter the exact municipal building coordinates.',
      });
    }

    const code = String(
      body.officeCode || `KA-ULB-${districtId}-${talukId}-${crypto.randomInt(1000, 9999)}`
    )
      .trim()
      .toUpperCase();

    // Prevent duplicate office code or duplicate (districtId, talukId, normalized nameEn)
    const existingCandidates = await db
      .select({
        id: municipalOffices.id,
        officeCode: municipalOffices.officeCode,
        nameEn: municipalOffices.nameEn,
        districtId: municipalOffices.districtId,
        talukId: municipalOffices.talukId,
      })
      .from(municipalOffices)
      .where(
        or(
          eq(municipalOffices.officeCode, code),
          and(eq(municipalOffices.districtId, districtId), eq(municipalOffices.talukId, talukId))
        )
      );

    const normalizedName = normalizeOfficeNameForDupCheck(nameEn);
    const duplicate = existingCandidates.find(
      (c) =>
        c.officeCode.toUpperCase() === code ||
        (c.districtId === districtId &&
          c.talukId === talukId &&
          normalizeOfficeNameForDupCheck(c.nameEn) === normalizedName)
    );
    if (duplicate) {
      return res.status(409).json({
        error: `Duplicate municipal office prevented: "${duplicate.nameEn}" (${duplicate.officeCode}) already exists for this district and taluk.`,
      });
    }

    // Prevent duplicate exact GPS coordinates with another office
    if (hasCoords) {
      const mappedOffices = await db
        .select({
          id: municipalOffices.id,
          nameEn: municipalOffices.nameEn,
          latitude: municipalOffices.latitude,
          longitude: municipalOffices.longitude,
        })
        .from(municipalOffices);
      const coordDup = mappedOffices.find(
        (m) =>
          m.latitude !== null &&
          m.longitude !== null &&
          Math.abs(m.latitude - coordCheck.latitude!) < 0.0003 &&
          Math.abs(m.longitude - coordCheck.longitude!) < 0.0003
      );
      if (coordDup) {
        return res.status(409).json({
          error: `Duplicate GPS coordinates detected: these coordinates match "${coordDup.nameEn}".`,
        });
      }
    }

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(municipalOffices)
        .values({
          districtId,
          talukId,
          officeCode: code,
          nameEn,
          nameKn,
          officeType,
          address: addressRaw || null,
          contactPhone: contactPhoneRaw || null,
          contactEmail: contactEmailRaw || null,
          latitude: coordCheck.latitude,
          longitude: coordCheck.longitude,
          dailyCapacity: Math.round(dailyCapacity),
          sourceUrl: urlCheck.value,
          verificationStatus,
          verifiedAt: verificationStatus === 'verified' ? new Date() : null,
          verifiedBy: verificationStatus === 'verified' ? req.authUser!.id : null,
          reviewNotes: reviewNotesRaw || null,
          locationVerificationStatus,
          locationVerifiedAt: locationVerificationStatus === 'verified' ? new Date() : null,
          locationVerifiedBy: locationVerificationStatus === 'verified' ? req.authUser!.id : null,
          locationSourceUrl: locUrlCheck.value,
          locationVerificationNotes: locationNotesRaw || null,
          isDemoData: false,
          isActive: true,
        })
        .returning();

      await tx.insert(officeSchedules).values(
        [0, 1, 2, 3, 4, 5, 6].map((day) => ({
          officeId: row.id,
          dayOfWeek: day,
          openTime: '10:00',
          closeTime: '17:30',
          isWeeklyHoliday: day === 0,
        }))
      );

      await tx.insert(appointmentSlots).values([
        { officeId: row.id, slotLabel: '10:00 AM - 11:00 AM', startTime: '10:00', endTime: '11:00', maxCapacity: 20 },
        { officeId: row.id, slotLabel: '11:00 AM - 12:00 PM', startTime: '11:00', endTime: '12:00', maxCapacity: 20 },
        { officeId: row.id, slotLabel: '02:00 PM - 03:00 PM', startTime: '14:00', endTime: '15:00', maxCapacity: 20 },
        { officeId: row.id, slotLabel: '03:00 PM - 04:00 PM', startTime: '15:00', endTime: '16:00', maxCapacity: 20 },
      ]);

      return row;
    });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'OFFICE_CREATED',
      entityType: 'municipal_offices',
      entityId: created.id,
      details: {
        officeCode: created.officeCode,
        officeType: created.officeType,
        verificationStatus: created.verificationStatus,
        locationVerificationStatus: created.locationVerificationStatus,
        sourceUrl: created.sourceUrl,
        locationSourceUrl: created.locationSourceUrl,
      },
      ipAddress: req.ip,
    });

    res.status(201).json({ office: created });
  } catch (err) {
    console.error('Create office error:', err);
    res.status(500).json({ error: 'Failed to add municipal office.' });
  }
});

router.patch('/offices/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid office ID.' });
    }

    const [existing] = await db
      .select()
      .from(municipalOffices)
      .where(eq(municipalOffices.id, id))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Office not found.' });
    }

    const body = req.body as Record<string, unknown>;
    const nextDistrictId =
      body.districtId !== undefined ? Number(body.districtId) : existing.districtId;
    const nextTalukId = body.talukId !== undefined ? Number(body.talukId) : existing.talukId;
    const nextNameEn =
      body.nameEn !== undefined ? String(body.nameEn).trim() : existing.nameEn;
    const nextNameKn =
      body.nameKn !== undefined ? String(body.nameKn).trim() || nextNameEn : existing.nameKn;
    const nextOfficeType =
      body.officeType !== undefined ? String(body.officeType).trim() : existing.officeType;

    if (!nextNameEn) {
      return res.status(400).json({ error: 'Office name (English) cannot be empty.' });
    }
    if (!ALLOWED_OFFICE_TYPES.has(nextOfficeType)) {
      return res.status(400).json({
        error:
          'Office type must be one of: City Corporation, City Municipal Council (CMC), Town Municipal Council (TMC), or Town Panchayat.',
      });
    }

    const [districtRow] = await db
      .select()
      .from(districts)
      .where(eq(districts.id, nextDistrictId))
      .limit(1);
    if (!districtRow) {
      return res.status(400).json({ error: 'Invalid district selected.' });
    }

    if (nextDistrictId !== existing.districtId || nextTalukId !== existing.talukId) {
      const [talukRow] = await db
        .select()
        .from(taluks)
        .where(and(eq(taluks.id, nextTalukId), eq(taluks.districtId, nextDistrictId)))
        .limit(1);
      if (!talukRow) {
        return res.status(400).json({ error: 'Selected taluk does not belong to the selected district.' });
      }
    }

    // Prevent duplicate (districtId, talukId, normalized nameEn) against any other office record
    const siblings = await db
      .select({ id: municipalOffices.id, nameEn: municipalOffices.nameEn, officeCode: municipalOffices.officeCode })
      .from(municipalOffices)
      .where(
        and(eq(municipalOffices.districtId, nextDistrictId), eq(municipalOffices.talukId, nextTalukId))
      );
    const normalizedNextName = normalizeOfficeNameForDupCheck(nextNameEn);
    const dupSibling = siblings.find(
      (s) => s.id !== id && normalizeOfficeNameForDupCheck(s.nameEn) === normalizedNextName
    );
    if (dupSibling) {
      return res.status(409).json({
        error: `Duplicate municipal office prevented: "${dupSibling.nameEn}" (${dupSibling.officeCode}) already exists in this district and taluk.`,
      });
    }

    let nextSourceUrl = existing.sourceUrl;
    if (body.sourceUrl !== undefined) {
      const urlCheck = validateOfficialHttpUrl(body.sourceUrl);
      if (!urlCheck.ok) return res.status(400).json({ error: urlCheck.error });
      nextSourceUrl = urlCheck.value;
    }

    let nextLocationSourceUrl = existing.locationSourceUrl;
    if (body.locationSourceUrl !== undefined) {
      const locUrlCheck = validateOfficialHttpUrl(body.locationSourceUrl);
      if (!locUrlCheck.ok) return res.status(400).json({ error: locUrlCheck.error });
      nextLocationSourceUrl = locUrlCheck.value;
    }

    let nextLatitude = existing.latitude;
    let nextLongitude = existing.longitude;
    const coordsUpdated = body.latitude !== undefined || body.longitude !== undefined;
    if (coordsUpdated) {
      const coordCheck = parseOptionalCoordinatePair(
        body.latitude !== undefined ? body.latitude : existing.latitude,
        body.longitude !== undefined ? body.longitude : existing.longitude
      );
      if (!coordCheck.ok) return res.status(400).json({ error: coordCheck.error });
      nextLatitude = coordCheck.latitude;
      nextLongitude = coordCheck.longitude;
    }

    const hasNextCoords = nextLatitude !== null && nextLongitude !== null;

    if (
      coordsUpdated &&
      hasNextCoords &&
      Math.abs(nextLatitude! - districtRow.latitude) < 0.0002 &&
      Math.abs(nextLongitude! - districtRow.longitude) < 0.0002
    ) {
      return res.status(400).json({
        error:
          'District centre coordinates cannot be used as an office location. Enter the exact municipal building coordinates.',
      });
    }

    if (coordsUpdated && hasNextCoords) {
      const otherOffices = await db
        .select({
          id: municipalOffices.id,
          nameEn: municipalOffices.nameEn,
          latitude: municipalOffices.latitude,
          longitude: municipalOffices.longitude,
        })
        .from(municipalOffices);
      const coordDup = otherOffices.find(
        (m) =>
          m.id !== id &&
          m.latitude !== null &&
          m.longitude !== null &&
          Math.abs(m.latitude - nextLatitude!) < 0.0003 &&
          Math.abs(m.longitude - nextLongitude!) < 0.0003
      );
      if (coordDup) {
        return res.status(409).json({
          error: `Duplicate GPS coordinates detected: these coordinates match "${coordDup.nameEn}".`,
        });
      }
    }

    const nextVerificationStatus =
      body.verificationStatus !== undefined
        ? String(body.verificationStatus).trim()
        : existing.verificationStatus;
    if (!ALLOWED_VERIFICATION_STATUSES.has(nextVerificationStatus)) {
      return res.status(400).json({ error: 'Invalid verification status.' });
    }
    if (nextVerificationStatus === 'verified' && !nextSourceUrl) {
      return res.status(400).json({
        error: 'An official government source URL (https://...) is required before verifying an office.',
      });
    }

    let nextLocationVerificationStatus =
      body.locationVerificationStatus !== undefined
        ? String(body.locationVerificationStatus).trim()
        : existing.locationVerificationStatus;
    if (!ALLOWED_VERIFICATION_STATUSES.has(nextLocationVerificationStatus)) {
      return res.status(400).json({ error: 'Invalid location verification status.' });
    }

    if (!hasNextCoords) {
      if (body.locationVerificationStatus === 'verified') {
        return res.status(400).json({
          error: 'Exact verified latitude and longitude are required before verifying GPS location.',
        });
      }
      // Automatically reset GPS verification status if coordinates are cleared
      nextLocationVerificationStatus = 'pending_verification';
    }

    const effectiveLocationSource = nextLocationSourceUrl;
    if (nextLocationVerificationStatus === 'verified' && !effectiveLocationSource) {
      return res.status(400).json({
        error:
          'A verifiable location evidence URL (https://...) is required before verifying GPS location.',
      });
    }

    const nextDailyCapacity =
      body.dailyCapacity !== undefined ? Number(body.dailyCapacity) : existing.dailyCapacity;
    if (!Number.isFinite(nextDailyCapacity) || nextDailyCapacity < 1 || nextDailyCapacity > 5000) {
      return res.status(400).json({ error: 'Daily capacity must be between 1 and 5000.' });
    }

    const nextAddress =
      body.address !== undefined
        ? String(body.address || '').trim() || null
        : existing.address;
    const nextContactPhone =
      body.contactPhone !== undefined
        ? String(body.contactPhone || '').trim() || null
        : existing.contactPhone;
    const nextContactEmail =
      body.contactEmail !== undefined
        ? String(body.contactEmail || '').trim() || null
        : existing.contactEmail;
    const isPromotingDemoOffice =
      existing.isDemoData && nextVerificationStatus === 'verified';
    if (
      isPromotingDemoOffice &&
      (!nextAddress ||
        /\bdemo\b/i.test(`${nextNameEn} ${nextAddress}`) ||
        /\.example\b/i.test(nextContactEmail || ''))
    ) {
      return res.status(400).json({
        error:
          'Replace demo-only office details with verified office name and address before marking this record as verified.',
      });
    }
    const nextReviewNotes =
      body.reviewNotes !== undefined
        ? String(body.reviewNotes || '').trim() || null
        : nextVerificationStatus === 'needs_review' && !existing.reviewNotes
          ? 'Marked outdated for review by administrator.'
          : nextVerificationStatus === 'verified'
            ? null
            : existing.reviewNotes;
    const nextLocationVerificationNotes =
      body.locationVerificationNotes !== undefined
        ? String(body.locationVerificationNotes || '').trim() || null
        : existing.locationVerificationNotes;
    const nextIsActive =
      typeof body.isActive === 'boolean' ? body.isActive : existing.isActive;

    const isVerifyingNow =
      nextVerificationStatus === 'verified' &&
      (existing.verificationStatus !== 'verified' || body.verificationStatus === 'verified');
    const isVerifyingLocationNow =
      nextLocationVerificationStatus === 'verified' &&
      (existing.locationVerificationStatus !== 'verified' ||
        body.locationVerificationStatus === 'verified' ||
        coordsUpdated);

    const [updated] = await db
      .update(municipalOffices)
      .set({
        districtId: nextDistrictId,
        talukId: nextTalukId,
        nameEn: nextNameEn,
        nameKn: nextNameKn,
        officeType: nextOfficeType,
        address: nextAddress,
        contactPhone: nextContactPhone,
        contactEmail: nextContactEmail,
        latitude: nextLatitude,
        longitude: nextLongitude,
        dailyCapacity: Math.round(nextDailyCapacity),
        sourceUrl: nextSourceUrl,
        verificationStatus: nextVerificationStatus,
        verifiedAt: isVerifyingNow
          ? new Date()
          : nextVerificationStatus === 'verified'
            ? existing.verifiedAt
            : null,
        verifiedBy: isVerifyingNow
          ? req.authUser!.id
          : nextVerificationStatus === 'verified'
            ? existing.verifiedBy
            : null,
        reviewNotes: nextReviewNotes,
        locationVerificationStatus: nextLocationVerificationStatus,
        locationVerifiedAt: isVerifyingLocationNow
          ? new Date()
          : nextLocationVerificationStatus === 'verified'
            ? existing.locationVerifiedAt
            : null,
        locationVerifiedBy: isVerifyingLocationNow
          ? req.authUser!.id
          : nextLocationVerificationStatus === 'verified'
            ? existing.locationVerifiedBy
            : null,
        locationSourceUrl: nextLocationSourceUrl,
        locationVerificationNotes: nextLocationVerificationNotes,
        isDemoData: isPromotingDemoOffice ? false : existing.isDemoData,
        isActive: nextIsActive,
      })
      .where(eq(municipalOffices.id, id))
      .returning();

    const auditAction =
      isVerifyingLocationNow && existing.locationVerificationStatus !== 'verified'
        ? 'OFFICE_LOCATION_VERIFIED'
        : nextVerificationStatus === 'verified' && existing.verificationStatus !== 'verified'
          ? 'OFFICE_VERIFIED'
          : nextVerificationStatus === 'needs_review' && existing.verificationStatus !== 'needs_review'
            ? 'OFFICE_MARKED_FOR_REVIEW'
            : coordsUpdated
              ? 'OFFICE_LOCATION_UPDATED'
              : 'OFFICE_UPDATED';

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: auditAction,
      entityType: 'municipal_offices',
      entityId: id,
      details: {
        officeCode: updated.officeCode,
        verificationStatus: updated.verificationStatus,
        locationVerificationStatus: updated.locationVerificationStatus,
        latitude: updated.latitude,
        longitude: updated.longitude,
        sourceUrl: updated.sourceUrl,
        locationSourceUrl: updated.locationSourceUrl,
        reviewNotes: updated.reviewNotes,
        locationVerificationNotes: updated.locationVerificationNotes,
      },
      ipAddress: req.ip,
    });

    res.json({ office: updated });
  } catch (err) {
    console.error('Update office error:', err);
    res.status(500).json({ error: 'Failed to update municipal office.' });
  }
});

router.put('/offices/:id/schedules', async (req: AuthRequest, res) => {
  try {
    const officeId = Number(req.params.id);
    const { schedules } = req.body as {
      schedules?: Array<{ dayOfWeek: number; openTime: string; closeTime: string; isWeeklyHoliday: boolean }>;
    };
    if (!Array.isArray(schedules)) return res.status(400).json({ error: 'Schedules array required.' });

    for (const s of schedules) {
      await db
        .insert(officeSchedules)
        .values({
          officeId,
          dayOfWeek: s.dayOfWeek,
          openTime: s.openTime,
          closeTime: s.closeTime,
          isWeeklyHoliday: Boolean(s.isWeeklyHoliday),
        })
        .onConflictDoUpdate({
          target: [officeSchedules.officeId, officeSchedules.dayOfWeek],
          set: {
            openTime: s.openTime,
            closeTime: s.closeTime,
            isWeeklyHoliday: Boolean(s.isWeeklyHoliday),
          },
        });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Update schedules error:', err);
    res.status(500).json({ error: 'Failed to update office schedules.' });
  }
});

router.get('/holidays', async (_req: AuthRequest, res) => {
  try {
    const holidays = await listEnrichedHolidays();
    return res.json({ holidays, canManage: true });
  } catch (err) {
    console.error('List admin holidays error:', err);
    return res.status(500).json({ error: 'Failed to load public holidays.' });
  }
});

router.post('/holidays', async (req: AuthRequest, res) => {
  try {
    const result = await createAdminHoliday({
      actor: req.authUser!,
      payload: (req.body || {}) as UpsertHolidayPayload,
      ipAddress: req.ip,
    });
    return res.status(201).json(result);
  } catch (err) {
    if (err instanceof HolidayServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Create holiday error:', err);
    return res.status(500).json({ error: 'Failed to add holiday.' });
  }
});

const handleAdminHolidayUpdate = async (req: AuthRequest, res: import('express').Response) => {
  try {
    const result = await updateAdminHoliday({
      actor: req.authUser!,
      holidayId: Number(req.params.id),
      payload: (req.body || {}) as UpsertHolidayPayload,
      ipAddress: req.ip,
    });
    return res.json(result);
  } catch (err) {
    if (err instanceof HolidayServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Update holiday error:', err);
    return res.status(500).json({ error: 'Failed to update holiday.' });
  }
};

router.patch('/holidays/:id', handleAdminHolidayUpdate);
router.put('/holidays/:id', handleAdminHolidayUpdate);

router.delete('/holidays/:id', async (req: AuthRequest, res) => {
  try {
    const result = await deleteAdminHoliday({
      actor: req.authUser!,
      holidayId: Number(req.params.id),
      ipAddress: req.ip,
    });
    return res.json(result);
  } catch (err) {
    if (err instanceof HolidayServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Delete holiday error:', err);
    return res.status(500).json({ error: 'Failed to remove holiday.' });
  }
});

// 5. Department Management
router.get('/departments', async (_req, res) => {
  try {
    const [rows, empRows] = await Promise.all([
      db.select().from(departments).orderBy(asc(departments.nameEn)),
      db
        .select({
          userId: users.id,
          fullName: users.fullName,
          employeeCode: employeeProfiles.employeeCode,
          officeId: employeeProfiles.officeId,
          officeNameEn: municipalOffices.nameEn,
          isActive: employeeProfiles.isActive,
          approvalStatus: employeeProfiles.approvalStatus,
        })
        .from(employeeProfiles)
        .innerJoin(users, eq(employeeProfiles.userId, users.id))
        .innerJoin(municipalOffices, eq(employeeProfiles.officeId, municipalOffices.id)),
    ]);

    const empDeptMap = await fetchEmployeeDepartmentMap(empRows.map((e) => e.userId));
    const deptOfficersMap = new Map<
      number,
      Array<{ userId: number; fullName: string; employeeCode: string; officeNameEn: string; isPrimary: boolean }>
    >();

    for (const emp of empRows) {
      const assigned = empDeptMap.get(emp.userId) || [];
      for (const d of assigned) {
        const list = deptOfficersMap.get(d.departmentId) || [];
        list.push({
          userId: emp.userId,
          fullName: emp.fullName,
          employeeCode: emp.employeeCode,
          officeNameEn: emp.officeNameEn,
          isPrimary: d.isPrimary,
        });
        deptOfficersMap.set(d.departmentId, list);
      }
    }

    const enriched = rows.map((d) => {
      const assignedOfficers = deptOfficersMap.get(d.id) || [];
      return {
        ...d,
        assignedOfficerCount: assignedOfficers.length,
        assignedOfficers,
      };
    });

    res.json({ departments: enriched });
  } catch (err) {
    console.error('List departments error:', err);
    res.status(500).json({ error: 'Failed to load departments.' });
  }
});

router.post('/departments', async (req: AuthRequest, res) => {
  try {
    const { code, nameEn, nameKn, description } = req.body as {
      code?: string;
      nameEn?: string;
      nameKn?: string;
      description?: string;
    };
    if (!nameEn?.trim()) return res.status(400).json({ error: 'Department name is required.' });
    const cleanCode = (code?.trim() || nameEn.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')).slice(0, 24);
    const [created] = await db
      .insert(departments)
      .values({
        code: cleanCode,
        nameEn: nameEn.trim(),
        nameKn: nameKn?.trim() || nameEn.trim(),
        description: description?.trim() || 'Municipal corporation department.',
        isActive: true,
      })
      .returning();

    res.status(201).json({ department: created });
  } catch (err) {
    console.error('Create dept error:', err);
    res.status(500).json({ error: 'Failed to create department.' });
  }
});

router.patch('/departments/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { nameEn, nameKn, description, isActive } = req.body as {
      nameEn?: string;
      nameKn?: string;
      description?: string;
      isActive?: boolean;
    };
    const [updated] = await db
      .update(departments)
      .set({
        ...(nameEn ? { nameEn: nameEn.trim() } : {}),
        ...(nameKn ? { nameKn: nameKn.trim() } : {}),
        ...(description ? { description: description.trim() } : {}),
        ...(typeof isActive === 'boolean' ? { isActive } : {}),
      })
      .where(eq(departments.id, id))
      .returning();
    res.json({ department: updated });
  } catch (err) {
    console.error('Update dept error:', err);
    res.status(500).json({ error: 'Failed to update department.' });
  }
});

// 6. Service Management + Documents
router.get('/services', async (_req, res) => {
  try {
    const [svcs, docs, depts] = await Promise.all([
      db.select().from(services).orderBy(asc(services.nameEn)),
      db.select().from(serviceDocuments).orderBy(asc(serviceDocuments.id)),
      db.select().from(departments),
    ]);
    const deptMap = new Map(depts.map((d) => [d.id, d.nameEn]));
    res.json({
      services: svcs.map((s) => ({
        ...s,
        departmentName: deptMap.get(s.departmentId) || '',
        documents: docs.filter((d) => d.serviceId === s.id),
      })),
    });
  } catch (err) {
    console.error('List services error:', err);
    res.status(500).json({ error: 'Failed to load services.' });
  }
});

router.post('/services', async (req: AuthRequest, res) => {
  try {
    const {
      departmentId,
      code,
      nameEn,
      nameKn,
      descriptionEn,
      descriptionKn,
      feeInr,
      feeNote,
      estimatedMinutes,
      priorityAllowed,
      documents,
    } = req.body as {
      departmentId?: number;
      code?: string;
      nameEn?: string;
      nameKn?: string;
      descriptionEn?: string;
      descriptionKn?: string;
      feeInr?: number;
      feeNote?: string;
      estimatedMinutes?: number;
      priorityAllowed?: boolean;
      documents?: Array<{ en: string; kn?: string; mandatory?: boolean }>;
    };

    if (!departmentId || !nameEn?.trim()) {
      return res.status(400).json({ error: 'Department and service name are required.' });
    }

    const cleanCode = (code?.trim() || nameEn.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')).slice(0, 24);
    const [created] = await db
      .insert(services)
      .values({
        departmentId: Number(departmentId),
        code: `${cleanCode}_${Math.floor(10 + Math.random() * 89)}`,
        nameEn: nameEn.trim(),
        nameKn: nameKn?.trim() || nameEn.trim(),
        descriptionEn: descriptionEn?.trim() || nameEn.trim(),
        descriptionKn: descriptionKn?.trim() || nameKn?.trim() || nameEn.trim(),
        feeInr: Number(feeInr || 0),
        feeNote: feeNote?.trim() || 'Verify official municipal tariff',
        estimatedMinutes: Number(estimatedMinutes || 15),
        priorityAllowed: priorityAllowed !== false,
        isActive: true,
        isDemoData: false,
      })
      .returning();

    if (Array.isArray(documents) && documents.length > 0) {
      await db.insert(serviceDocuments).values(
        documents
          .filter((d) => d.en?.trim())
          .map((d) => ({
            serviceId: created.id,
            documentNameEn: d.en.trim(),
            documentNameKn: d.kn?.trim() || d.en.trim(),
            isMandatory: d.mandatory !== false,
          }))
      );
    }

    res.status(201).json({ service: created });
  } catch (err) {
    console.error('Create service error:', err);
    res.status(500).json({ error: 'Failed to create municipal service.' });
  }
});

router.patch('/services/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { nameEn, nameKn, feeInr, estimatedMinutes, priorityAllowed, isActive } = req.body as {
      nameEn?: string;
      nameKn?: string;
      feeInr?: number;
      estimatedMinutes?: number;
      priorityAllowed?: boolean;
      isActive?: boolean;
    };
    const [updated] = await db
      .update(services)
      .set({
        ...(nameEn ? { nameEn: nameEn.trim() } : {}),
        ...(nameKn ? { nameKn: nameKn.trim() } : {}),
        ...(typeof feeInr === 'number' ? { feeInr } : {}),
        ...(typeof estimatedMinutes === 'number' ? { estimatedMinutes } : {}),
        ...(typeof priorityAllowed === 'boolean' ? { priorityAllowed } : {}),
        ...(typeof isActive === 'boolean' ? { isActive } : {}),
      })
      .where(eq(services.id, id))
      .returning();
    res.json({ service: updated });
  } catch (err) {
    console.error('Update service error:', err);
    res.status(500).json({ error: 'Failed to update service.' });
  }
});

router.post('/services/:id/documents', async (req, res) => {
  try {
    const serviceId = Number(req.params.id);
    const { documentNameEn, documentNameKn, isMandatory } = req.body as {
      documentNameEn?: string;
      documentNameKn?: string;
      isMandatory?: boolean;
    };
    if (!documentNameEn?.trim()) return res.status(400).json({ error: 'Document name required.' });
    const [doc] = await db
      .insert(serviceDocuments)
      .values({
        serviceId,
        documentNameEn: documentNameEn.trim(),
        documentNameKn: documentNameKn?.trim() || documentNameEn.trim(),
        isMandatory: isMandatory !== false,
      })
      .returning();
    res.status(201).json({ document: doc });
  } catch (err) {
    console.error('Add service doc error:', err);
    res.status(500).json({ error: 'Failed to add required document.' });
  }
});

router.delete('/service-documents/:docId', async (req, res) => {
  try {
    await db.delete(serviceDocuments).where(eq(serviceDocuments.id, Number(req.params.docId)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete service doc error:', err);
    res.status(500).json({ error: 'Failed to remove document.' });
  }
});

// 7. Token Management
router.get('/tokens', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim().toLowerCase();
    const status = String(req.query.status || '').trim();

    const rows = await db
      .select({
        token: tokens,
        appointment: appointments,
        citizenName: users.fullName,
        citizenEmail: users.email,
        citizenMobile: users.mobile,
        officeName: municipalOffices.nameEn,
        departmentName: departments.nameEn,
        serviceName: services.nameEn,
      })
      .from(tokens)
      .innerJoin(appointments, eq(tokens.appointmentId, appointments.id))
      .innerJoin(users, eq(tokens.citizenUserId, users.id))
      .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
      .innerJoin(departments, eq(tokens.departmentId, departments.id))
      .innerJoin(services, eq(tokens.serviceId, services.id))
      .orderBy(desc(tokens.createdAt))
      .limit(150);

    const filtered = rows.filter((r) => {
      if (status && status !== 'all' && r.token.status !== status) return false;
      if (search) {
        const hay = `${r.token.tokenNumber} ${r.appointment.appointmentCode} ${r.citizenName} ${r.officeName} ${r.serviceName}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    res.json({ tokens: filtered });
  } catch (err) {
    console.error('Admin tokens error:', err);
    res.status(500).json({ error: 'Failed to load tokens.' });
  }
});

router.patch('/tokens/:id', async (req: AuthRequest, res) => {
  try {
    const tokenId = Number(req.params.id);
    const { action, newDate } = req.body as { action?: 'cancel' | 'reschedule' | 'restore'; newDate?: string };
    const [tok] = await db.select().from(tokens).where(eq(tokens.id, tokenId)).limit(1);
    if (!tok) return res.status(404).json({ error: 'Token not found.' });

    if (action === 'cancel') {
      await db.update(tokens).set({ status: 'cancelled' }).where(eq(tokens.id, tokenId));
      await db.update(appointments).set({ status: 'cancelled' }).where(eq(appointments.id, tok.appointmentId));
      await db.insert(queueTransactions).values({
        tokenId,
        actorUserId: req.authUser!.id,
        fromStatus: tok.status,
        toStatus: 'cancelled',
        notes: 'Cancelled by system administrator',
      });
    } else if (action === 'reschedule' && newDate && /^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
      await db.update(tokens).set({ tokenDate: newDate, status: 'waiting' }).where(eq(tokens.id, tokenId));
      await db
        .update(appointments)
        .set({ appointmentDate: newDate, status: 'booked' })
        .where(eq(appointments.id, tok.appointmentId));
      await db.insert(queueTransactions).values({
        tokenId,
        actorUserId: req.authUser!.id,
        fromStatus: tok.status,
        toStatus: 'waiting',
        notes: `Rescheduled to ${newDate} by administrator`,
      });
    } else if (action === 'restore') {
      await db.update(tokens).set({ status: 'waiting' }).where(eq(tokens.id, tokenId));
      await db.update(appointments).set({ status: 'booked' }).where(eq(appointments.id, tok.appointmentId));
    }

    if (action === 'cancel') {
      await createAppointmentChangeReminder({
        appointmentId: tok.appointmentId,
        changeType: 'cancelled',
        reason: 'Cancelled by system administrator',
      }).catch((e) => console.warn('Admin cancel reminder hook skipped:', e));
    } else if (action === 'reschedule' && newDate && /^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
      await createAppointmentChangeReminder({
        appointmentId: tok.appointmentId,
        changeType: 'rescheduled',
        oldDate: tok.tokenDate,
        newDate,
      }).catch((e) => console.warn('Admin reschedule reminder hook skipped:', e));
    }

    emitQueueUpdate(tok.officeId, { event: 'admin_token_update', tokenId });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update token error:', err);
    res.status(500).json({ error: 'Failed to update token.' });
  }
});

// 8. Civic Complaint Management
router.get('/complaints', async (_req, res) => {
  try {
    const rows = await db
      .select({
        complaint: civicComplaints,
        citizenName: users.fullName,
        citizenEmail: users.email,
        citizenMobile: users.mobile,
        districtName: districts.nameEn,
        talukName: taluks.nameEn,
        officeName: municipalOffices.nameEn,
      })
      .from(civicComplaints)
      .innerJoin(users, eq(civicComplaints.citizenUserId, users.id))
      .innerJoin(districts, eq(civicComplaints.districtId, districts.id))
      .innerJoin(taluks, eq(civicComplaints.talukId, taluks.id))
      .leftJoin(municipalOffices, eq(civicComplaints.officeId, municipalOffices.id))
      .orderBy(desc(civicComplaints.createdAt))
      .limit(100);

    const cids = rows.map((r) => r.complaint.id);
    const [imgs, assigns] =
      cids.length > 0
        ? await Promise.all([
            db.select().from(complaintImages).where(inArray(complaintImages.complaintId, cids)),
            db
              .select({
                assignment: complaintAssignments,
                employeeName: users.fullName,
              })
              .from(complaintAssignments)
              .innerJoin(users, eq(complaintAssignments.employeeUserId, users.id))
              .where(inArray(complaintAssignments.complaintId, cids)),
          ])
        : [[], []];

    res.json({
      complaints: rows.map((r) => ({
        ...r.complaint,
        citizenName: r.citizenName,
        citizenEmail: r.citizenEmail,
        citizenMobile: r.citizenMobile,
        districtName: r.districtName,
        talukName: r.talukName,
        officeName: r.officeName,
        images: imgs.filter((i) => i.complaintId === r.complaint.id),
        assignments: assigns.filter((a) => a.assignment.complaintId === r.complaint.id),
      })),
    });
  } catch (err) {
    console.error('Admin complaints error:', err);
    res.status(500).json({ error: 'Failed to load civic complaints.' });
  }
});

router.post('/complaints/:id/assign', async (req: AuthRequest, res) => {
  try {
    const complaintId = Number(req.params.id);
    const { employeeUserId, notes } = req.body as { employeeUserId?: number; notes?: string };
    if (!employeeUserId) return res.status(400).json({ error: 'Select an employee to assign.' });

    await db.transaction(async (tx) => {
      await tx.insert(complaintAssignments).values({
        complaintId,
        employeeUserId: Number(employeeUserId),
        assignedBy: req.authUser!.id,
        notes: notes?.trim() || 'Assigned by municipal administrator',
      });
      await tx
        .update(civicComplaints)
        .set({ status: 'assigned', updatedAt: new Date() })
        .where(eq(civicComplaints.id, complaintId));
    });

    await createInAppNotification({
      userId: Number(employeeUserId),
      title: 'Civic Complaint Assigned',
      message: `Complaint #${complaintId} has been assigned to you for field verification.`,
      type: 'complaint',
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Assign complaint error:', err);
    res.status(500).json({ error: 'Failed to assign complaint.' });
  }
});

router.patch('/complaints/:id/review', async (req: AuthRequest, res) => {
  try {
    const complaintId = Number(req.params.id);
    const { decision, remarks } = req.body as {
      decision?: 'verified_approved' | 'rejected' | 'resolved' | 'in_progress';
      remarks?: string;
    };
    if (!decision || !['verified_approved', 'rejected', 'resolved', 'in_progress'].includes(decision)) {
      return res.status(400).json({ error: 'Valid decision required.' });
    }

    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(civicComplaints)
        .where(eq(civicComplaints.id, complaintId))
        .limit(1)
        .for('update');
      if (!existing) return null;

      const currentRewardStatus = resolveComplaintRewardStatus(existing);
      const alreadyClaimed = currentRewardStatus === 'claimed';

      let nextRewardStatus = existing.rewardStatus;
      let nextEligiblePoints = existing.eligibleRewardPoints;
      let becameEligible = false;

      if (!alreadyClaimed) {
        if (decision === 'verified_approved' || decision === 'resolved') {
          const configuredPoints = await getConfiguredPointsForCategory(existing.category, tx);
          nextRewardStatus = configuredPoints > 0 ? 'eligible' : 'not_eligible';
          nextEligiblePoints = configuredPoints;
          becameEligible = configuredPoints > 0 && currentRewardStatus !== 'eligible';
        } else if (decision === 'rejected') {
          nextRewardStatus = 'not_eligible';
          nextEligiblePoints = 0;
        } else {
          nextRewardStatus = 'pending';
          nextEligiblePoints = 0;
        }
      }

      const [updated] = await tx
        .update(civicComplaints)
        .set({
          status: decision,
          verificationRemarks: remarks?.trim() || existing.verificationRemarks,
          verifiedBy: req.authUser!.id,
          rewardStatus: nextRewardStatus,
          eligibleRewardPoints: nextEligiblePoints,
          updatedAt: new Date(),
        })
        .where(eq(civicComplaints.id, complaintId))
        .returning();

      return {
        updated,
        pointsToGrant: 0,
        eligibleRewardPoints: nextEligiblePoints,
        rewardStatus: nextRewardStatus,
        becameEligible,
      };
    });

    if (!result) return res.status(404).json({ error: 'Complaint not found.' });

    await createInAppNotification({
      userId: result.updated.citizenUserId,
      title: `Complaint ${result.updated.trackingNumber} Updated`,
      message:
        result.becameEligible && result.eligibleRewardPoints > 0
          ? `Approved! You are now eligible to claim +${result.eligibleRewardPoints} civic reward points in your Reward Wallet.`
          : decision === 'rejected'
            ? `Your civic report was rejected (${remarks?.trim() || 'not verified'}) and is not eligible for reward points.`
            : remarks || `Status updated to ${decision.replace(/_/g, ' ')}.`,
      type: result.becameEligible ? 'reward' : 'complaint',
    });

    await createComplaintUpdateReminder({
      complaintId: result.updated.id,
      status: decision,
      officerRemarks: remarks?.trim() || null,
      rewardPoints: result.becameEligible ? result.eligibleRewardPoints : 0,
    }).catch((e) => console.warn('Admin complaint reminder hook skipped:', e));

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'ADMIN_COMPLAINT_REVIEWED',
      entityType: 'civic_complaints',
      entityId: complaintId,
      details: {
        decision,
        rewardStatus: result.rewardStatus,
        eligibleRewardPoints: result.eligibleRewardPoints,
      },
      ipAddress: req.ip,
    });

    res.json(result);
  } catch (err) {
    console.error('Admin review complaint error:', err);
    res.status(500).json({ error: 'Failed to review complaint.' });
  }
});

// 9. Reports & Analytics (Daily / Weekly / Monthly + Export Dataset)
router.get('/reports', async (req, res) => {
  try {
    const period = String(req.query.period || 'monthly'); // 'daily' | 'weekly' | 'monthly'
    const now = new Date();
    const startDate = new Date(now);
    if (period === 'daily') startDate.setDate(now.getDate());
    else if (period === 'weekly') startDate.setDate(now.getDate() - 7);
    else startDate.setDate(now.getDate() - 30);
    const startStr = startDate.toISOString().slice(0, 10);

    const [tokenRows, complaintRows] = await Promise.all([
      db
        .select({
          token: tokens,
          serviceName: services.nameEn,
          departmentName: departments.nameEn,
          officeName: municipalOffices.nameEn,
          employeeName: users.fullName,
        })
        .from(tokens)
        .innerJoin(services, eq(tokens.serviceId, services.id))
        .innerJoin(departments, eq(tokens.departmentId, departments.id))
        .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
        .leftJoin(users, eq(tokens.assignedEmployeeId, users.id))
        .where(gte(tokens.tokenDate, startStr)),
      db.select().from(civicComplaints),
    ]);

    const byServiceMap = new Map<string, { service: string; total: number; completed: number; missed: number; avgWaitMins: number; waitSamples: number[] }>();
    const byDeptMap = new Map<string, { department: string; total: number; completed: number; active: number }>();
    const byEmpMap = new Map<string, { employee: string; processed: number; completed: number; avgServiceMins: number; samples: number[] }>();

    for (const row of tokenRows) {
      // Service-wise
      const sEntry = byServiceMap.get(row.serviceName) || {
        service: row.serviceName,
        total: 0,
        completed: 0,
        missed: 0,
        avgWaitMins: 0,
        waitSamples: [],
      };
      sEntry.total++;
      if (row.token.status === 'completed') sEntry.completed++;
      if (row.token.status === 'missed') sEntry.missed++;
      if (row.token.calledAt && row.token.createdAt) {
        const wait = Math.max(0, Math.round((new Date(row.token.calledAt).getTime() - new Date(row.token.createdAt).getTime()) / 60000));
        if (wait <= 300) sEntry.waitSamples.push(wait);
      }
      byServiceMap.set(row.serviceName, sEntry);

      // Dept-wise
      const dEntry = byDeptMap.get(row.departmentName) || {
        department: row.departmentName,
        total: 0,
        completed: 0,
        active: 0,
      };
      dEntry.total++;
      if (row.token.status === 'completed') dEntry.completed++;
      if (['waiting', 'serving', 'booked', 'confirmed'].includes(row.token.status)) dEntry.active++;
      byDeptMap.set(row.departmentName, dEntry);

      // Employee performance
      if (row.employeeName) {
        const eEntry = byEmpMap.get(row.employeeName) || {
          employee: row.employeeName,
          processed: 0,
          completed: 0,
          avgServiceMins: 0,
          samples: [],
        };
        eEntry.processed++;
        if (row.token.status === 'completed') {
          eEntry.completed++;
          const st = row.token.startedAt || row.token.calledAt;
          if (st && row.token.completedAt) {
            const dur = Math.max(1, Math.round((new Date(row.token.completedAt).getTime() - new Date(st).getTime()) / 60000));
            eEntry.samples.push(dur);
          }
        }
        byEmpMap.set(row.employeeName, eEntry);
      }
    }

    const serviceWise = Array.from(byServiceMap.values()).map((s) => ({
      service: s.service,
      total: s.total,
      completed: s.completed,
      missed: s.missed,
      avgWaitMins:
        s.waitSamples.length > 0
          ? Math.round(s.waitSamples.reduce((a, b) => a + b, 0) / s.waitSamples.length)
          : 0,
    }));

    const employeePerformance = Array.from(byEmpMap.values()).map((e) => ({
      employee: e.employee,
      processed: e.processed,
      completed: e.completed,
      avgServiceMins:
        e.samples.length > 0
          ? Math.round(e.samples.reduce((a, b) => a + b, 0) / e.samples.length)
          : 0,
    }));

    const complaintSummary = {
      total: complaintRows.length,
      submitted: complaintRows.filter((c) => c.status === 'submitted').length,
      assigned: complaintRows.filter((c) => c.status === 'assigned' || c.status === 'in_progress').length,
      approvedOrResolved: complaintRows.filter((c) => c.status === 'verified_approved' || c.status === 'resolved').length,
      rejected: complaintRows.filter((c) => c.status === 'rejected').length,
      totalPointsAwarded: complaintRows.reduce((sum, c) => sum + c.rewardPointsAwarded, 0),
    };

    res.json({
      period,
      startDate: startStr,
      generatedAt: new Date().toISOString(),
      totalTokensInPeriod: tokenRows.length,
      serviceWise,
      departmentWise: Array.from(byDeptMap.values()),
      employeePerformance,
      complaintSummary,
    });
  } catch (err) {
    console.error('Admin reports error:', err);
    res.status(500).json({ error: 'Failed to generate analytical report.' });
  }
});

// 10. IoT ESP32 Device Management & Simulation Control
router.get('/iot-devices', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: iotDevices.id,
        deviceCode: iotDevices.deviceCode,
        officeId: iotDevices.officeId,
        departmentId: iotDevices.departmentId,
        name: iotDevices.name,
        mode: iotDevices.mode,
        status: iotDevices.status,
        lastTokenDisplayed: iotDevices.lastTokenDisplayed,
        lastCounterDisplayed: iotDevices.lastCounterDisplayed,
        lastAnnouncementText: iotDevices.lastAnnouncementText,
        lastHeartbeatAt: iotDevices.lastHeartbeatAt,
        firmwareVersion: iotDevices.firmwareVersion,
        officeName: municipalOffices.nameEn,
      })
      .from(iotDevices)
      .innerJoin(municipalOffices, eq(iotDevices.officeId, municipalOffices.id))
      .orderBy(asc(iotDevices.id));

    res.json({ devices: rows });
  } catch (err) {
    console.error('List IoT devices error:', err);
    res.status(500).json({ error: 'Failed to load ESP32 devices.' });
  }
});

router.post('/iot-devices', async (req: AuthRequest, res) => {
  try {
    const { officeId, name, deviceCode, mode } = req.body as {
      officeId?: number;
      name?: string;
      deviceCode?: string;
      mode?: 'simulation' | 'hardware';
    };
    if (!officeId || !name?.trim()) {
      return res.status(400).json({ error: 'Office and device name are required.' });
    }
    const code = (deviceCode?.trim() || `ESP32-${Math.floor(1000 + Math.random() * 9000)}`).toUpperCase();
    const rawApiKey = `esp32_${crypto.randomBytes(18).toString('hex')}`;
    const apiKeyHash = crypto.createHash('sha256').update(rawApiKey).digest('hex');

    const [created] = await db
      .insert(iotDevices)
      .values({
        deviceCode: code,
        officeId: Number(officeId),
        name: name.trim(),
        apiKeyHash,
        mode: mode === 'hardware' ? 'hardware' : 'simulation',
        status: mode === 'hardware' ? 'offline' : 'simulated',
        lastTokenDisplayed: 'READY',
        lastCounterDisplayed: 'HALL',
        firmwareVersion: '1.2.0-esp32',
      })
      .returning({
        id: iotDevices.id,
        deviceCode: iotDevices.deviceCode,
        officeId: iotDevices.officeId,
        name: iotDevices.name,
        mode: iotDevices.mode,
        status: iotDevices.status,
      });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'IOT_DEVICE_REGISTERED',
      entityType: 'iot_devices',
      entityId: created.id,
      details: { deviceCode: code },
      ipAddress: req.ip,
    });

    // Return raw API key once for flashing into ESP32 firmware
    res.status(201).json({ device: created, oneTimeApiKey: rawApiKey });
  } catch (err) {
    console.error('Register IoT device error:', err);
    res.status(500).json({ error: 'Failed to register ESP32 unit.' });
  }
});

router.patch('/iot-devices/:id/mode', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { mode } = req.body as { mode?: 'simulation' | 'hardware' };
    const nextMode = mode === 'hardware' ? 'hardware' : 'simulation';
    const [updated] = await db
      .update(iotDevices)
      .set({
        mode: nextMode,
        status: nextMode === 'simulation' ? 'simulated' : 'offline',
      })
      .where(eq(iotDevices.id, id))
      .returning();
    res.json({ device: updated });
  } catch (err) {
    console.error('IoT mode error:', err);
    res.status(500).json({ error: 'Failed to update IoT mode.' });
  }
});

router.post('/iot-devices/:id/test', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { tokenNumber, counterNumber } = req.body as { tokenNumber?: string; counterNumber?: string };
    const [device] = await db.select().from(iotDevices).where(eq(iotDevices.id, id)).limit(1);
    if (!device) return res.status(404).json({ error: 'Device not found.' });

    const tok = tokenNumber?.trim() || 'TEST-001';
    const ctr = counterNumber?.trim() || 'Counter 1';
    const announcementEn = `Token number ${tok}, please proceed to ${ctr}.`;
    const announcementKn = `ಟೋಕನ್ ಸಂಖ್ಯೆ ${tok}, ದಯವಿಟ್ಟು ${ctr} ಗೆ ಬನ್ನಿ.`;

    await db
      .update(iotDevices)
      .set({
        lastTokenDisplayed: tok,
        lastCounterDisplayed: ctr,
        lastAnnouncementText: announcementEn,
        lastHeartbeatAt: new Date(),
      })
      .where(eq(iotDevices.id, id));

    emitTokenCalled(device.officeId, req.authUser!.id, {
      tokenNumber: tok,
      counterNumber: ctr,
      isTest: true,
      announcementEn,
      announcementKn,
    });

    res.json({ ok: true, tokenNumber: tok, counterNumber: ctr, announcementEn, announcementKn });
  } catch (err) {
    console.error('IoT test error:', err);
    res.status(500).json({ error: 'Failed to trigger ESP32 test broadcast.' });
  }
});

// 11. System Settings, Reminders & Audit Logs
router.get('/settings', async (_req, res) => {
  try {
    const rows = await db.select().from(systemSettings).orderBy(asc(systemSettings.key));
    res.json({
      settings: rows,
      messagingConfig: await getDetailedSmsConfigStatus(),
    });
  } catch (err) {
    console.error('Get settings error:', err);
    res.status(500).json({ error: 'Failed to load settings.' });
  }
});

router.put('/settings', async (req: AuthRequest, res) => {
  try {
    const { updates } = req.body as { updates?: Array<{ key: string; value: string }> };
    if (!Array.isArray(updates)) return res.status(400).json({ error: 'Settings updates array required.' });

    for (const item of updates) {
      if (!item.key) continue;
      await db
        .update(systemSettings)
        .set({ value: String(item.value), updatedAt: new Date() })
        .where(eq(systemSettings.key, item.key));
    }

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'SETTINGS_UPDATED',
      entityType: 'system_settings',
      details: { keys: updates.map((u) => u.key) },
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Update settings error:', err);
    res.status(500).json({ error: 'Failed to update system settings.' });
  }
});

router.get('/reminders/overview', async (req: AuthRequest, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const channel = typeof req.query.channel === 'string' ? req.query.channel : undefined;
    const deliveryStatus = typeof req.query.deliveryStatus === 'string' ? req.query.deliveryStatus : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const limit = parseOptionalPositiveInt(req.query.limit) ?? 100;

    const overview = await getAdminRemindersOverview({
      status,
      category,
      channel,
      deliveryStatus,
      search,
      limit,
    });
    return res.json(overview);
  } catch (err) {
    console.error('Admin reminders overview error:', err);
    return res.status(500).json({ error: 'Failed to load reminder monitoring data.' });
  }
});

router.put('/reminders/config', async (req: AuthRequest, res) => {
  try {
    const {
      reminderLeadHours,
      tokenTurnThreshold,
      docDeadlineHours,
      rewardExpiryDays,
      enabledCategories,
    } = (req.body || {}) as {
      reminderLeadHours?: number;
      tokenTurnThreshold?: number;
      docDeadlineHours?: number;
      rewardExpiryDays?: number;
      enabledCategories?: string[];
    };

    const config = await updateAdminReminderConfig({
      actorUserId: req.authUser!.id,
      ipAddress: req.ip,
      reminderLeadHours,
      tokenTurnThreshold,
      docDeadlineHours,
      rewardExpiryDays,
      enabledCategories,
    });
    return res.json({ ok: true, config });
  } catch (err) {
    console.error('Admin reminders config update error:', err);
    return res.status(500).json({ error: 'Failed to save reminder configuration.' });
  }
});

router.post('/reminders/trigger', async (req: AuthRequest, res) => {
  try {
    const result = await runReminderSchedulerSweep({ triggerSource: 'admin_manual' });
    void dispatchUpcomingAppointmentReminders;
    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'REMINDERS_DISPATCHED',
      entityType: 'citizen_reminders',
      details: {
        checkedDate: result.checkedDate,
        leadHours: result.leadHours,
        createdCount: result.createdCount,
        dispatchedCount: result.dispatchedCount,
        snoozeWokenCount: result.snoozeWokenCount,
        autoResolvedCount: result.autoResolvedCount,
        expiredCount: result.expiredCount,
      },
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (err) {
    console.error('Trigger reminders error:', err);
    res.status(500).json({ error: 'Failed to dispatch reminders.' });
  }
});

router.post('/reminders/deliveries/:logId/retry', async (req: AuthRequest, res) => {
  try {
    const logId = Number(req.params.logId);
    if (!Number.isInteger(logId) || logId <= 0) {
      return res.status(400).json({ error: 'Valid delivery log ID is required.' });
    }
    const result = await retryReminderDeliveryLog({
      logId,
      actorUserId: req.authUser!.id,
      ipAddress: req.ip,
    });
    if ('error' in result) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.json(result);
  } catch (err) {
    console.error('Retry reminder delivery error:', err);
    return res.status(500).json({ error: 'Failed to retry reminder delivery.' });
  }
});

router.get('/audit-logs', async (_req, res) => {
  try {
    const rows = await db
      .select({
        log: auditLogs,
        actorName: users.fullName,
        actorEmail: users.email,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);
    res.json({ logs: rows });
  } catch (err) {
    console.error('Audit logs error:', err);
    res.status(500).json({ error: 'Failed to fetch audit logs.' });
  }
});

// 12. Administrator SMS + In-App Citizen Notification Dispatch (with token/office context & duplicate prevention)
router.post('/sms/send', async (req: AuthRequest, res) => {
  try {
    const { citizenUserId, tokenNumber, message } = req.body as {
      citizenUserId?: number;
      tokenNumber?: string;
      message?: string;
    };

    if ((!citizenUserId && !tokenNumber?.trim()) || !message?.trim()) {
      return res.status(400).json({ error: 'Select a citizen or enter a token number, along with a message.' });
    }
    if (message.trim().length > 400) {
      return res.status(400).json({ error: 'Message must be 400 characters or fewer.' });
    }

    let targetUserId: number | null = citizenUserId ? Number(citizenUserId) : null;
    let tokenContext: {
      tokenId: number;
      tokenNumber: string;
      status: string;
      counterNumber: string | null;
      officeName: string;
      officeAddress: string;
    } | null = null;

    if (tokenNumber?.trim()) {
      const [tokMatch] = await db
        .select({
          token: tokens,
          office: municipalOffices,
        })
        .from(tokens)
        .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
        .where(eq(tokens.tokenNumber, tokenNumber.trim().toUpperCase()))
        .limit(1);

      if (!tokMatch) {
        return res.status(404).json({ error: 'No token found matching that token number.' });
      }
      targetUserId = tokMatch.token.citizenUserId;
      tokenContext = {
        tokenId: tokMatch.token.id,
        tokenNumber: tokMatch.token.tokenNumber,
        status: tokMatch.token.status,
        counterNumber: tokMatch.token.counterNumber,
        officeName: tokMatch.office.nameEn,
        officeAddress: tokMatch.office.address || '',
      };
    } else if (targetUserId) {
      // Attach citizen's most recent active token if available
      const [latestTok] = await db
        .select({
          token: tokens,
          office: municipalOffices,
        })
        .from(tokens)
        .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
        .where(
          and(
            eq(tokens.citizenUserId, targetUserId),
            inArray(tokens.status, ['waiting', 'confirmed', 'booked', 'serving'])
          )
        )
        .orderBy(desc(tokens.createdAt))
        .limit(1);

      if (latestTok) {
        tokenContext = {
          tokenId: latestTok.token.id,
          tokenNumber: latestTok.token.tokenNumber,
          status: latestTok.token.status,
          counterNumber: latestTok.token.counterNumber,
          officeName: latestTok.office.nameEn,
          officeAddress: latestTok.office.address || '',
        };
      }
    }

    if (!targetUserId) {
      return res.status(400).json({ error: 'Could not identify target citizen.' });
    }

    const [citizen] = await db
      .select({ id: users.id, fullName: users.fullName, mobile: users.mobile })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    if (!citizen) {
      return res.status(404).json({ error: 'Target citizen account not found.' });
    }

    const prefix = tokenContext
      ? `Token ${tokenContext.tokenNumber} | ${tokenContext.officeName} (${tokenContext.officeAddress}) | Status: ${tokenContext.status}`
      : 'Karnataka Municipal Administration Notice';
    const composedMessage = `${prefix}: ${message.trim()}`;

    const msgHash = crypto.createHash('sha256').update(message.trim().toLowerCase()).digest('hex').slice(0, 12);
    const fiveMinBucket = Math.floor(Date.now() / (5 * 60 * 1000));
    const dedupeKeyBase = `admin_sms:${citizen.id}:${tokenContext?.tokenId || 0}:${msgHash}:${fiveMinBucket}`;

    const result = await sendCitizenSmsAndInAppNotification({
      userId: citizen.id,
      mobile: citizen.mobile,
      title: tokenContext
        ? `Municipal Admin Alert — Token ${tokenContext.tokenNumber}`
        : 'Municipal Administration Notification',
      inAppMessage: composedMessage,
      smsMessage: composedMessage,
      type: tokenContext ? 'queue' : 'system',
      dedupeKeyBase,
    });

    if (result.duplicate) {
      return res.status(409).json({
        error: 'Duplicate notification prevented: an identical SMS alert was recently dispatched to this citizen.',
      });
    }

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'ADMIN_SMS_SENT',
      entityType: 'users',
      entityId: citizen.id,
      details: {
        tokenNumber: tokenContext?.tokenNumber || null,
        smsStatus: result.smsStatus,
      },
      ipAddress: req.ip,
    });

    return res.json({
      ok: true,
      citizenName: citizen.fullName,
      mobileMasked: citizen.mobile ? `XXXXXX${citizen.mobile.slice(-4)}` : null,
      tokenNumber: tokenContext?.tokenNumber || null,
      composedMessage,
      inAppDelivered: true,
      smsStatus: result.smsStatus,
      smsDetail: result.smsDetail,
      smsProvider: result.smsProvider,
      smsRequestId: result.smsRequestId,
    });
  } catch (err) {
    console.error('Admin SMS send error:', err);
    return res.status(500).json({ error: 'Failed to dispatch SMS notification.' });
  }
});

// 13. Admin Non-Secret SMS Gateway & TRAI DLT Configuration (API secrets stay strictly in server process.env)
router.put('/sms-config', async (req: AuthRequest, res) => {
  try {
    const {
      provider,
      smsProvider,
      senderId,
      smsSenderId,
      dltEntityId,
      dltTemplateId,
      autoSendOnTokenCall,
    } = req.body as {
      provider?: string;
      smsProvider?: string;
      senderId?: string;
      smsSenderId?: string;
      dltEntityId?: string;
      dltTemplateId?: string;
      autoSendOnTokenCall?: boolean;
    };

    const allowedProviders = new Set(['auto', 'fast2sms', 'msg91', 'twilio', 'generic']);
    const cleanProvider = String(provider || smsProvider || 'auto').trim().toLowerCase();
    if (!allowedProviders.has(cleanProvider)) {
      return res.status(400).json({ error: 'Invalid SMS provider. Supported values: auto, fast2sms, msg91, twilio, generic.' });
    }

    const cleanSenderId = String(senderId || smsSenderId || 'KMUNIC').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,11}$/.test(cleanSenderId)) {
      return res.status(400).json({ error: 'Sender ID must be 3 to 11 alphanumeric characters (e.g., KMUNIC).' });
    }

    const cleanDltEntityId = String(dltEntityId || '').trim();
    if (cleanDltEntityId && !/^[A-Za-z0-9_-]{4,64}$/.test(cleanDltEntityId)) {
      return res.status(400).json({ error: 'DLT Entity ID must be 4 to 64 alphanumeric characters.' });
    }

    const cleanDltTemplateId = String(dltTemplateId || '').trim();
    if (cleanDltTemplateId && !/^[A-Za-z0-9_-]{4,64}$/.test(cleanDltTemplateId)) {
      return res.status(400).json({ error: 'Approved Template ID must be 4 to 64 alphanumeric characters.' });
    }

    const cleanAutoSend = autoSendOnTokenCall === false ? 'false' : 'true';

    const pairs: Array<{ key: string; value: string; description: string }> = [
      {
        key: 'sms_provider',
        value: cleanProvider === 'auto' ? '' : cleanProvider,
        description: 'Selected SMS gateway provider (fast2sms, msg91, twilio, generic, or blank for auto-detect)',
      },
      {
        key: 'sms_sender_id',
        value: cleanSenderId,
        description: 'TRAI DLT approved 6-character alphanumeric SMS Sender ID',
      },
      {
        key: 'sms_dlt_entity_id',
        value: cleanDltEntityId,
        description: 'Indian TRAI DLT Principal Entity ID for municipal SMS alerts',
      },
      {
        key: 'sms_template_id',
        value: cleanDltTemplateId,
        description: 'Indian TRAI DLT Approved Template / Flow ID for token arrival SMS',
      },
      {
        key: 'sms_auto_send_on_token_call',
        value: cleanAutoSend,
        description: 'Automatically dispatch SMS when a Municipal Officer calls a citizen token',
      },
    ];

    for (const pair of pairs) {
      await db
        .insert(systemSettings)
        .values({
          key: pair.key,
          value: pair.value,
          description: pair.description,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: {
            value: pair.value,
            description: pair.description,
            updatedAt: new Date(),
          },
        });
    }

    const updatedConfig = await getDetailedSmsConfigStatus();

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'ADMIN_SMS_CONFIG_UPDATED',
      entityType: 'system_settings',
      details: {
        provider: cleanProvider,
        senderId: cleanSenderId,
        hasDltEntityId: Boolean(cleanDltEntityId),
        hasDltTemplateId: Boolean(cleanDltTemplateId),
        autoSendOnTokenCall: cleanAutoSend === 'true',
      },
      ipAddress: req.ip,
    });

    return res.json({ ok: true, messagingConfig: updatedConfig });
  } catch (err) {
    console.error('Update SMS config error:', err);
    return res.status(500).json({ error: 'Failed to update SMS gateway configuration.' });
  }
});

// 14. Admin Real Test SMS Dispatch & Live Provider Verification
router.post('/sms/test', async (req: AuthRequest, res) => {
  try {
    const { mobile, message } = req.body as { mobile?: string; message?: string };
    if (!mobile?.trim()) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number to run Test SMS.' });
    }
    if (message && message.trim().length > 320) {
      return res.status(400).json({ error: 'Test SMS message must be 320 characters or fewer.' });
    }

    const result = await sendAdminTestSms({
      adminUserId: req.authUser!.id,
      mobile: mobile.trim(),
      customMessage: message?.trim(),
    });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'ADMIN_TEST_SMS_DISPATCHED',
      entityType: 'notifications',
      entityId: result.notificationId,
      details: {
        mobileMasked: result.mobileMasked,
        status: result.status,
        provider: result.provider,
        requestId: result.requestId,
      },
      ipAddress: req.ip,
    });

    const httpStatus = result.status === 'submitted' || result.status === 'delivered' ? 200 : 200;
    return res.status(httpStatus).json({ ok: result.status === 'submitted' || result.status === 'delivered', ...result });
  } catch (err) {
    console.error('Admin test SMS error:', err);
    return res.status(500).json({ error: 'Unable to dispatch test SMS right now.' });
  }
});

// 15. Configure Per-Officer Workload Limit
router.patch('/employees/:userId/workload-limit', async (req: AuthRequest, res) => {
  try {
    const empUserId = Number(req.params.userId);
    if (!Number.isInteger(empUserId) || empUserId <= 0) {
      return res.status(400).json({ error: 'Invalid Municipal Officer user ID.' });
    }

    const parsedLimit = Number((req.body as { workloadLimit?: unknown }).workloadLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 500) {
      return res.status(400).json({ error: 'Workload limit must be an integer between 1 and 500.' });
    }

    const [existingProfile] = await db
      .select()
      .from(employeeProfiles)
      .where(eq(employeeProfiles.userId, empUserId))
      .limit(1);

    if (!existingProfile) {
      return res.status(404).json({ error: 'Municipal Officer profile not found.' });
    }

    const previousLimit = existingProfile.workloadLimit ?? 15;
    await db
      .update(employeeProfiles)
      .set({ workloadLimit: parsedLimit })
      .where(eq(employeeProfiles.id, existingProfile.id));

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'OFFICER_WORKLOAD_LIMIT_UPDATED',
      entityType: 'employee_profiles',
      entityId: existingProfile.id,
      previousValue: { workloadLimit: previousLimit },
      newValue: { workloadLimit: parsedLimit },
      details: { targetUserId: empUserId, employeeCode: existingProfile.employeeCode },
      ipAddress: req.ip,
    });

    emitQueueUpdate(existingProfile.officeId, {
      event: 'officer_workload_limit_updated',
      officerUserId: empUserId,
      workloadLimit: parsedLimit,
    });

    return res.json({
      ok: true,
      userId: empUserId,
      previousLimit,
      workloadLimit: parsedLimit,
    });
  } catch (err) {
    console.error('Update officer workload limit error:', err);
    return res.status(500).json({ error: 'Failed to update officer workload limit.' });
  }
});

// 15b. One Municipal Officer -> Multiple Department Assignment Management
router.get('/employees/:userId/departments', async (req: AuthRequest, res) => {
  try {
    const empUserId = Number(req.params.userId);
    if (!Number.isInteger(empUserId) || empUserId <= 0) {
      return res.status(400).json({ error: 'Invalid Municipal Officer ID.' });
    }

    const [officerRow] = await db
      .select({
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        employeeCode: employeeProfiles.employeeCode,
        officeId: employeeProfiles.officeId,
        officeNameEn: municipalOffices.nameEn,
        departmentId: employeeProfiles.departmentId,
        workloadLimit: employeeProfiles.workloadLimit,
      })
      .from(employeeProfiles)
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .innerJoin(municipalOffices, eq(employeeProfiles.officeId, municipalOffices.id))
      .where(eq(employeeProfiles.userId, empUserId))
      .limit(1);

    if (!officerRow) {
      return res.status(404).json({ error: 'Municipal Officer profile not found.' });
    }

    const [deptMap, assignedApps, rawHistory] = await Promise.all([
      fetchEmployeeDepartmentMap([empUserId]),
      fetchAssignedApplicationsForOfficers([empUserId]),
      db
        .select({
          id: employeeDepartmentHistory.id,
          employeeUserId: employeeDepartmentHistory.employeeUserId,
          officeId: employeeDepartmentHistory.officeId,
          officeNameEn: municipalOffices.nameEn,
          departmentId: employeeDepartmentHistory.departmentId,
          departmentCode: departments.code,
          departmentNameEn: departments.nameEn,
          action: employeeDepartmentHistory.action,
          actorUserId: employeeDepartmentHistory.actorUserId,
          reason: employeeDepartmentHistory.reason,
          createdAt: employeeDepartmentHistory.createdAt,
        })
        .from(employeeDepartmentHistory)
        .innerJoin(municipalOffices, eq(employeeDepartmentHistory.officeId, municipalOffices.id))
        .innerJoin(departments, eq(employeeDepartmentHistory.departmentId, departments.id))
        .where(eq(employeeDepartmentHistory.employeeUserId, empUserId))
        .orderBy(desc(employeeDepartmentHistory.createdAt))
        .limit(30),
    ]);

    const assignedDepartments = deptMap.get(empUserId) || [];
    const workload = computeOfficerWorkloadFromRows(
      empUserId,
      officerRow.workloadLimit ?? 15,
      assignedApps,
      assignedDepartments
    );

    const actorIds = Array.from(new Set(rawHistory.map((h) => h.actorUserId)));
    const actorMap = new Map<number, string>();
    if (actorIds.length > 0) {
      const actors = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, actorIds));
      for (const a of actors) actorMap.set(a.id, a.fullName);
    }

    return res.json({
      officer: officerRow,
      assignedDepartments,
      workload,
      history: rawHistory.map((h) => ({
        ...h,
        actorName: actorMap.get(h.actorUserId) || `Admin #${h.actorUserId}`,
      })),
    });
  } catch (err) {
    console.error('Get officer departments error:', err);
    return res.status(500).json({ error: 'Failed to load officer department assignments.' });
  }
});

router.put('/employees/:userId/departments', async (req: AuthRequest, res) => {
  try {
    const adminUser = req.authUser!;
    const empUserId = Number(req.params.userId);
    if (!Number.isInteger(empUserId) || empUserId <= 0) {
      return res.status(400).json({ error: 'Invalid Municipal Officer ID.' });
    }

    const { departmentIds, primaryDepartmentId, reason } = req.body as {
      departmentIds?: number[];
      primaryDepartmentId?: number;
      reason?: string;
    };

    const uniqueDeptIds = Array.isArray(departmentIds)
      ? Array.from(
          new Set(
            departmentIds
              .map((v) => Number(v))
              .filter((v) => Number.isInteger(v) && v > 0)
          )
        )
      : [];

    if (uniqueDeptIds.length === 0) {
      return res.status(400).json({
        error: 'At least one department must be assigned to a Municipal Officer.',
      });
    }

    const [profile] = await db
      .select({
        id: employeeProfiles.id,
        userId: employeeProfiles.userId,
        employeeCode: employeeProfiles.employeeCode,
        officeId: employeeProfiles.officeId,
        departmentId: employeeProfiles.departmentId,
        workloadLimit: employeeProfiles.workloadLimit,
        fullName: users.fullName,
      })
      .from(employeeProfiles)
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .where(eq(employeeProfiles.userId, empUserId))
      .limit(1);

    if (!profile) {
      return res.status(404).json({ error: 'Municipal Officer profile not found.' });
    }

    const validDepts = await db
      .select({ id: departments.id, nameEn: departments.nameEn })
      .from(departments)
      .where(inArray(departments.id, uniqueDeptIds));
    if (validDepts.length !== uniqueDeptIds.length) {
      return res.status(400).json({ error: 'One or more selected departments do not exist.' });
    }

    const resolvedPrimaryId =
      primaryDepartmentId && uniqueDeptIds.includes(Number(primaryDepartmentId))
        ? Number(primaryDepartmentId)
        : uniqueDeptIds.includes(profile.departmentId)
          ? profile.departmentId
          : uniqueDeptIds[0];

    const cleanReason = String(reason || '').trim() || 'Updated by Municipal Administrator';

    const syncResult = await db.transaction(async (tx) => {
      const currentRows = await tx
        .select({
          departmentId: employeeDepartments.departmentId,
          isPrimary: employeeDepartments.isPrimary,
        })
        .from(employeeDepartments)
        .where(eq(employeeDepartments.employeeUserId, empUserId));

      const currentSet = new Set(currentRows.map((r) => r.departmentId));
      currentSet.add(profile.departmentId);
      const nextSet = new Set(uniqueDeptIds);

      const addedIds = uniqueDeptIds.filter((id) => !currentSet.has(id));
      const removedIds = Array.from(currentSet).filter((id) => !nextSet.has(id));
      const primaryChanged = profile.departmentId !== resolvedPrimaryId;

      await tx
        .delete(employeeDepartments)
        .where(eq(employeeDepartments.employeeUserId, empUserId));

      for (const dId of uniqueDeptIds) {
        await tx.insert(employeeDepartments).values({
          employeeUserId: empUserId,
          departmentId: dId,
          isPrimary: dId === resolvedPrimaryId,
          assignedByUserId: adminUser.id,
        });
      }

      if (primaryChanged) {
        await tx
          .update(employeeProfiles)
          .set({ departmentId: resolvedPrimaryId })
          .where(eq(employeeProfiles.userId, empUserId));
      }

      for (const dId of addedIds) {
        await tx.insert(employeeDepartmentHistory).values({
          employeeUserId: empUserId,
          officeId: profile.officeId,
          departmentId: dId,
          action: 'assigned',
          actorUserId: adminUser.id,
          reason: cleanReason,
        });
      }
      for (const dId of removedIds) {
        await tx.insert(employeeDepartmentHistory).values({
          employeeUserId: empUserId,
          officeId: profile.officeId,
          departmentId: dId,
          action: 'removed',
          actorUserId: adminUser.id,
          reason: cleanReason,
        });
      }
      if (primaryChanged && !addedIds.includes(resolvedPrimaryId)) {
        await tx.insert(employeeDepartmentHistory).values({
          employeeUserId: empUserId,
          officeId: profile.officeId,
          departmentId: resolvedPrimaryId,
          action: 'set_primary',
          actorUserId: adminUser.id,
          reason: cleanReason,
        });
      }

      return {
        previousDepartmentIds: Array.from(currentSet),
        addedIds,
        removedIds,
        primaryChanged,
      };
    });

    const [deptMap, assignedApps] = await Promise.all([
      fetchEmployeeDepartmentMap([empUserId]),
      fetchAssignedApplicationsForOfficers([empUserId]),
    ]);
    const assignedDepartments = deptMap.get(empUserId) || [];
    const workload = computeOfficerWorkloadFromRows(
      empUserId,
      profile.workloadLimit ?? 15,
      assignedApps,
      assignedDepartments
    );

    const deptNamesList = assignedDepartments.map((d) => d.nameEn).join(', ');
    await createInAppNotification({
      userId: empUserId,
      title: 'Assigned Municipal Departments Updated',
      message: `Your assigned departments (${assignedDepartments.length}) have been updated by ${adminUser.fullName}: ${deptNamesList}.`,
      type: 'system',
    });

    emitQueueUpdate(profile.officeId, {
      event: 'officer_departments_updated',
      officerUserId: empUserId,
      departmentIds: uniqueDeptIds,
    });

    await logAudit({
      actorUserId: adminUser.id,
      actorRole: 'admin',
      action: 'MUNICIPAL_OFFICER_DEPARTMENTS_UPDATED',
      entityType: 'employee_departments',
      entityId: empUserId,
      previousValue: {
        departmentIds: syncResult.previousDepartmentIds,
        primaryDepartmentId: profile.departmentId,
      },
      newValue: {
        departmentIds: uniqueDeptIds,
        primaryDepartmentId: resolvedPrimaryId,
      },
      details: {
        employeeCode: profile.employeeCode,
        officerName: profile.fullName,
        officeId: profile.officeId,
        addedIds: syncResult.addedIds,
        removedIds: syncResult.removedIds,
        reason: cleanReason,
      },
      ipAddress: req.ip,
    });

    return res.json({
      ok: true,
      officerUserId: empUserId,
      primaryDepartmentId: resolvedPrimaryId,
      assignedDepartments,
      workload,
      addedDepartmentIds: syncResult.addedIds,
      removedDepartmentIds: syncResult.removedIds,
    });
  } catch (err) {
    console.error('Update officer departments error:', err);
    return res.status(500).json({ error: 'Failed to update Municipal Officer department assignments.' });
  }
});

router.post('/employees/:userId/departments', async (req: AuthRequest, res) => {
  try {
    const adminUser = req.authUser!;
    const empUserId = Number(req.params.userId);
    if (!Number.isInteger(empUserId) || empUserId <= 0) {
      return res.status(400).json({ error: 'Invalid Municipal Officer ID.' });
    }

    const { departmentId, departmentIds, reason } = req.body as {
      departmentId?: number;
      departmentIds?: number[];
      reason?: string;
    };

    const toAdd = Array.from(
      new Set(
        [
          ...(Array.isArray(departmentIds) ? departmentIds : []),
          ...(departmentId !== undefined && departmentId !== null ? [departmentId] : []),
        ]
          .map((v) => Number(v))
          .filter((v) => Number.isInteger(v) && v > 0)
      )
    );

    if (toAdd.length === 0) {
      return res.status(400).json({ error: 'Select at least one department to assign.' });
    }

    const [profile] = await db
      .select({
        id: employeeProfiles.id,
        userId: employeeProfiles.userId,
        employeeCode: employeeProfiles.employeeCode,
        officeId: employeeProfiles.officeId,
        departmentId: employeeProfiles.departmentId,
        workloadLimit: employeeProfiles.workloadLimit,
        fullName: users.fullName,
      })
      .from(employeeProfiles)
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .where(eq(employeeProfiles.userId, empUserId))
      .limit(1);

    if (!profile) {
      return res.status(404).json({ error: 'Municipal Officer profile not found.' });
    }

    const validDepts = await db
      .select({ id: departments.id, nameEn: departments.nameEn })
      .from(departments)
      .where(inArray(departments.id, toAdd));
    if (validDepts.length !== toAdd.length) {
      return res.status(400).json({ error: 'One or more selected departments do not exist.' });
    }

    const cleanReason = String(reason || '').trim() || 'Additional department assigned by Administrator';

    const { addedIds, alreadyAssignedIds } = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select({ departmentId: employeeDepartments.departmentId })
        .from(employeeDepartments)
        .where(eq(employeeDepartments.employeeUserId, empUserId));
      const existingSet = new Set(existingRows.map((r) => r.departmentId));
      existingSet.add(profile.departmentId);

      // Ensure primary profile department is persisted in join table
      if (!existingRows.some((r) => r.departmentId === profile.departmentId)) {
        await tx
          .insert(employeeDepartments)
          .values({
            employeeUserId: empUserId,
            departmentId: profile.departmentId,
            isPrimary: true,
            assignedByUserId: adminUser.id,
          })
          .onConflictDoNothing();
      }

      const added: number[] = [];
      const already: number[] = [];
      for (const dId of toAdd) {
        if (existingSet.has(dId)) {
          already.push(dId);
          continue;
        }
        await tx
          .insert(employeeDepartments)
          .values({
            employeeUserId: empUserId,
            departmentId: dId,
            isPrimary: false,
            assignedByUserId: adminUser.id,
          })
          .onConflictDoNothing();
        await tx.insert(employeeDepartmentHistory).values({
          employeeUserId: empUserId,
          officeId: profile.officeId,
          departmentId: dId,
          action: 'assigned',
          actorUserId: adminUser.id,
          reason: cleanReason,
        });
        added.push(dId);
      }
      return { addedIds: added, alreadyAssignedIds: already };
    });

    const [deptMap, assignedApps] = await Promise.all([
      fetchEmployeeDepartmentMap([empUserId]),
      fetchAssignedApplicationsForOfficers([empUserId]),
    ]);
    const assignedDepartments = deptMap.get(empUserId) || [];
    const workload = computeOfficerWorkloadFromRows(
      empUserId,
      profile.workloadLimit ?? 15,
      assignedApps,
      assignedDepartments
    );

    if (addedIds.length > 0) {
      const addedNames = validDepts
        .filter((d) => addedIds.includes(d.id))
        .map((d) => d.nameEn)
        .join(', ');
      await createInAppNotification({
        userId: empUserId,
        title: 'New Municipal Department(s) Assigned',
        message: `You have been assigned to ${addedNames} by ${adminUser.fullName}.`,
        type: 'system',
      });
      emitQueueUpdate(profile.officeId, {
        event: 'officer_departments_updated',
        officerUserId: empUserId,
      });
      await logAudit({
        actorUserId: adminUser.id,
        actorRole: 'admin',
        action: 'MUNICIPAL_OFFICER_DEPARTMENT_ADDED',
        entityType: 'employee_departments',
        entityId: empUserId,
        newValue: { addedDepartmentIds: addedIds },
        details: { employeeCode: profile.employeeCode, officeId: profile.officeId, reason: cleanReason },
        ipAddress: req.ip,
      });
    }

    return res.status(201).json({
      ok: true,
      officerUserId: empUserId,
      addedDepartmentIds: addedIds,
      alreadyAssignedDepartmentIds: alreadyAssignedIds,
      assignedDepartments,
      workload,
    });
  } catch (err) {
    console.error('Add officer departments error:', err);
    return res.status(500).json({ error: 'Failed to add department assignments.' });
  }
});

router.delete('/employees/:userId/departments/:departmentId', async (req: AuthRequest, res) => {
  try {
    const adminUser = req.authUser!;
    const empUserId = Number(req.params.userId);
    const deptIdToRemove = Number(req.params.departmentId);
    const cleanReason =
      String((req.body as { reason?: string } | undefined)?.reason || req.query.reason || '').trim() ||
      'Removed by Municipal Administrator';

    if (!Number.isInteger(empUserId) || empUserId <= 0 || !Number.isInteger(deptIdToRemove) || deptIdToRemove <= 0) {
      return res.status(400).json({ error: 'Invalid Municipal Officer ID or Department ID.' });
    }

    const [profile] = await db
      .select({
        id: employeeProfiles.id,
        userId: employeeProfiles.userId,
        employeeCode: employeeProfiles.employeeCode,
        officeId: employeeProfiles.officeId,
        departmentId: employeeProfiles.departmentId,
        workloadLimit: employeeProfiles.workloadLimit,
        fullName: users.fullName,
      })
      .from(employeeProfiles)
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .where(eq(employeeProfiles.userId, empUserId))
      .limit(1);

    if (!profile) {
      return res.status(404).json({ error: 'Municipal Officer profile not found.' });
    }

    const currentMap = await fetchEmployeeDepartmentMap([empUserId]);
    const currentDepts = currentMap.get(empUserId) || [];
    const targetDept = currentDepts.find((d) => d.departmentId === deptIdToRemove);
    if (!targetDept) {
      return res.status(404).json({ error: 'This department is not currently assigned to the officer.' });
    }

    const remaining = currentDepts.filter((d) => d.departmentId !== deptIdToRemove);
    if (remaining.length === 0) {
      return res.status(400).json({
        error: 'Cannot remove the only remaining department. Every Municipal Officer must remain assigned to at least one department.',
      });
    }

    const newPrimaryDeptId =
      profile.departmentId === deptIdToRemove ? remaining[0].departmentId : profile.departmentId;

    await db.transaction(async (tx) => {
      // Ensure remaining departments exist in join table
      for (const rem of remaining) {
        await tx
          .insert(employeeDepartments)
          .values({
            employeeUserId: empUserId,
            departmentId: rem.departmentId,
            isPrimary: rem.departmentId === newPrimaryDeptId,
            assignedByUserId: adminUser.id,
          })
          .onConflictDoUpdate({
            target: [employeeDepartments.employeeUserId, employeeDepartments.departmentId],
            set: { isPrimary: rem.departmentId === newPrimaryDeptId },
          });
      }

      await tx
        .delete(employeeDepartments)
        .where(
          and(
            eq(employeeDepartments.employeeUserId, empUserId),
            eq(employeeDepartments.departmentId, deptIdToRemove)
          )
        );

      if (profile.departmentId === deptIdToRemove) {
        await tx
          .update(employeeProfiles)
          .set({ departmentId: newPrimaryDeptId })
          .where(eq(employeeProfiles.userId, empUserId));

        await tx.insert(employeeDepartmentHistory).values({
          employeeUserId: empUserId,
          officeId: profile.officeId,
          departmentId: newPrimaryDeptId,
          action: 'set_primary',
          actorUserId: adminUser.id,
          reason: `Auto-promoted to primary after removing ${targetDept.nameEn}`,
        });
      }

      await tx.insert(employeeDepartmentHistory).values({
        employeeUserId: empUserId,
        officeId: profile.officeId,
        departmentId: deptIdToRemove,
        action: 'removed',
        actorUserId: adminUser.id,
        reason: cleanReason,
      });
    });

    const [updatedDeptMap, assignedApps] = await Promise.all([
      fetchEmployeeDepartmentMap([empUserId]),
      fetchAssignedApplicationsForOfficers([empUserId]),
    ]);
    const assignedDepartments = updatedDeptMap.get(empUserId) || [];
    const workload = computeOfficerWorkloadFromRows(
      empUserId,
      profile.workloadLimit ?? 15,
      assignedApps,
      assignedDepartments
    );

    await createInAppNotification({
      userId: empUserId,
      title: 'Department Assignment Removed',
      message: `${targetDept.nameEn} has been removed from your assigned departments by ${adminUser.fullName}.`,
      type: 'system',
    });

    emitQueueUpdate(profile.officeId, {
      event: 'officer_departments_updated',
      officerUserId: empUserId,
    });

    await logAudit({
      actorUserId: adminUser.id,
      actorRole: 'admin',
      action: 'MUNICIPAL_OFFICER_DEPARTMENT_REMOVED',
      entityType: 'employee_departments',
      entityId: empUserId,
      previousValue: { departmentId: deptIdToRemove, departmentName: targetDept.nameEn },
      newValue: { primaryDepartmentId: newPrimaryDeptId, remainingDepartmentIds: assignedDepartments.map((d) => d.departmentId) },
      details: { employeeCode: profile.employeeCode, officeId: profile.officeId, reason: cleanReason },
      ipAddress: req.ip,
    });

    return res.json({
      ok: true,
      removedDepartmentId: deptIdToRemove,
      primaryDepartmentId: newPrimaryDeptId,
      assignedDepartments,
      workload,
    });
  } catch (err) {
    console.error('Remove officer department error:', err);
    return res.status(500).json({ error: 'Failed to remove department assignment.' });
  }
});

// 15c. Department-wise & Officer-wise Assignment History (both Department Assignments & Application Assignments)
router.get('/department-assignment-history', async (req: AuthRequest, res) => {
  try {
    const officerUserId = parseOptionalPositiveInt(req.query.officerUserId);
    const departmentId = parseOptionalPositiveInt(req.query.departmentId);
    const officeId = parseOptionalPositiveInt(req.query.officeId);
    const districtId = parseOptionalPositiveInt(req.query.districtId);
    const limit = parseClampedInt(req.query.limit, 60, 10, 120);

    const deptHistConds = [];
    if (officerUserId && Number.isInteger(officerUserId)) {
      deptHistConds.push(eq(employeeDepartmentHistory.employeeUserId, officerUserId));
    }
    if (departmentId && Number.isInteger(departmentId)) {
      deptHistConds.push(eq(employeeDepartmentHistory.departmentId, departmentId));
    }
    if (officeId && Number.isInteger(officeId)) {
      deptHistConds.push(eq(employeeDepartmentHistory.officeId, officeId));
    }
    if (districtId && Number.isInteger(districtId)) {
      deptHistConds.push(eq(municipalOffices.districtId, districtId));
    }

    const appHistConds = [];
    if (officerUserId && Number.isInteger(officerUserId)) {
      appHistConds.push(
        or(
          eq(applicationAssignmentHistory.toEmployeeId, officerUserId),
          eq(applicationAssignmentHistory.fromEmployeeId, officerUserId)
        )!
      );
    }
    if (departmentId && Number.isInteger(departmentId)) {
      appHistConds.push(eq(applicationAssignmentHistory.departmentId, departmentId));
    }
    if (officeId && Number.isInteger(officeId)) {
      appHistConds.push(eq(applicationAssignmentHistory.officeId, officeId));
    }
    if (districtId && Number.isInteger(districtId)) {
      appHistConds.push(eq(municipalOffices.districtId, districtId));
    }

    const [rawDeptHistory, rawAppHistory] = await Promise.all([
      db
        .select({
          id: employeeDepartmentHistory.id,
          employeeUserId: employeeDepartmentHistory.employeeUserId,
          employeeCode: employeeProfiles.employeeCode,
          officeId: employeeDepartmentHistory.officeId,
          officeNameEn: municipalOffices.nameEn,
          districtId: municipalOffices.districtId,
          departmentId: employeeDepartmentHistory.departmentId,
          departmentCode: departments.code,
          departmentNameEn: departments.nameEn,
          action: employeeDepartmentHistory.action,
          actorUserId: employeeDepartmentHistory.actorUserId,
          reason: employeeDepartmentHistory.reason,
          createdAt: employeeDepartmentHistory.createdAt,
        })
        .from(employeeDepartmentHistory)
        .innerJoin(employeeProfiles, eq(employeeDepartmentHistory.employeeUserId, employeeProfiles.userId))
        .innerJoin(municipalOffices, eq(employeeDepartmentHistory.officeId, municipalOffices.id))
        .innerJoin(departments, eq(employeeDepartmentHistory.departmentId, departments.id))
        .where(deptHistConds.length > 0 ? and(...deptHistConds) : undefined)
        .orderBy(desc(employeeDepartmentHistory.createdAt))
        .limit(limit),
      db
        .select({
          id: applicationAssignmentHistory.id,
          applicationId: applicationAssignmentHistory.applicationId,
          applicationNumber: applications.applicationNumber,
          officeId: applicationAssignmentHistory.officeId,
          officeNameEn: municipalOffices.nameEn,
          departmentId: applicationAssignmentHistory.departmentId,
          departmentNameEn: departments.nameEn,
          serviceId: applicationAssignmentHistory.serviceId,
          serviceNameEn: services.nameEn,
          fromEmployeeId: applicationAssignmentHistory.fromEmployeeId,
          toEmployeeId: applicationAssignmentHistory.toEmployeeId,
          assignedByUserId: applicationAssignmentHistory.assignedByUserId,
          assignmentMode: applicationAssignmentHistory.assignmentMode,
          isAdminOverride: applicationAssignmentHistory.isAdminOverride,
          reason: applicationAssignmentHistory.reason,
          createdAt: applicationAssignmentHistory.createdAt,
        })
        .from(applicationAssignmentHistory)
        .innerJoin(applications, eq(applicationAssignmentHistory.applicationId, applications.id))
        .innerJoin(municipalOffices, eq(applicationAssignmentHistory.officeId, municipalOffices.id))
        .innerJoin(departments, eq(applicationAssignmentHistory.departmentId, departments.id))
        .innerJoin(services, eq(applicationAssignmentHistory.serviceId, services.id))
        .where(appHistConds.length > 0 ? and(...appHistConds) : undefined)
        .orderBy(desc(applicationAssignmentHistory.createdAt))
        .limit(limit),
    ]);

    const userIds = Array.from(
      new Set(
        [
          ...rawDeptHistory.flatMap((h) => [h.employeeUserId, h.actorUserId]),
          ...rawAppHistory.flatMap((h) => [h.fromEmployeeId, h.toEmployeeId, h.assignedByUserId]),
        ].filter((id): id is number => typeof id === 'number')
      )
    );
    const userMap = new Map<number, string>();
    if (userIds.length > 0) {
      const userRows = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, userIds));
      for (const u of userRows) userMap.set(u.id, u.fullName);
    }

    return res.json({
      departmentHistory: rawDeptHistory.map((h) => ({
        ...h,
        officerName: userMap.get(h.employeeUserId) || `Officer #${h.employeeUserId}`,
        actorName: userMap.get(h.actorUserId) || `Admin #${h.actorUserId}`,
      })),
      applicationHistory: rawAppHistory.map((h) => ({
        ...h,
        fromEmployeeName: h.fromEmployeeId ? userMap.get(h.fromEmployeeId) || `Officer #${h.fromEmployeeId}` : null,
        toEmployeeName: userMap.get(h.toEmployeeId) || `Officer #${h.toEmployeeId}`,
        assignedByName: userMap.get(h.assignedByUserId) || `Admin #${h.assignedByUserId}`,
      })),
    });
  } catch (err) {
    console.error('Department assignment history error:', err);
    return res.status(500).json({ error: 'Failed to load department and officer assignment history.' });
  }
});

// 16. Application Assignment & Officer Workload Overview (District -> Office -> Department -> Category)
router.get('/application-assignments', async (req: AuthRequest, res) => {
  try {
    const districtId = parseOptionalPositiveInt(req.query.districtId);
    const officeId = parseOptionalPositiveInt(req.query.officeId);
    const departmentId = parseOptionalPositiveInt(req.query.departmentId);
    const serviceId = parseOptionalPositiveInt(req.query.serviceId);
    const statusFilter = String(req.query.status || 'all').trim();
    const assignmentState = String(req.query.assignmentState || 'all').trim(); // 'all' | 'unassigned' | 'assigned'
    const assignedEmployeeId = parseOptionalPositiveInt(req.query.assignedEmployeeId);
    const search = String(req.query.search || '').trim().toLowerCase();

    const appConditions = [];
    if (districtId && Number.isInteger(districtId)) {
      appConditions.push(eq(municipalOffices.districtId, districtId));
    }
    if (officeId && Number.isInteger(officeId)) {
      appConditions.push(eq(applications.officeId, officeId));
    }
    if (departmentId && Number.isInteger(departmentId)) {
      appConditions.push(eq(services.departmentId, departmentId));
    }
    if (serviceId && Number.isInteger(serviceId)) {
      appConditions.push(eq(applications.serviceId, serviceId));
    }
    if (assignedEmployeeId && Number.isInteger(assignedEmployeeId)) {
      appConditions.push(eq(applications.assignedEmployeeId, assignedEmployeeId));
    }

    const rawApps = await db
      .select({
        application: applications,
        appointmentCode: appointments.appointmentCode,
        appointmentDate: appointments.appointmentDate,
        reportingTime: appointments.reportingTime,
        tokenNumber: tokens.tokenNumber,
        tokenStatus: tokens.status,
        serviceId: services.id,
        serviceNameEn: services.nameEn,
        serviceNameKn: services.nameKn,
        departmentId: departments.id,
        departmentNameEn: departments.nameEn,
        departmentNameKn: departments.nameKn,
        officeId: municipalOffices.id,
        officeNameEn: municipalOffices.nameEn,
        officeNameKn: municipalOffices.nameKn,
        districtId: districts.id,
        districtNameEn: districts.nameEn,
        talukNameEn: taluks.nameEn,
        citizenId: users.id,
        citizenName: users.fullName,
        citizenEmail: users.email,
        citizenMobile: users.mobile,
      })
      .from(applications)
      .innerJoin(appointments, eq(applications.appointmentId, appointments.id))
      .innerJoin(tokens, eq(tokens.appointmentId, appointments.id))
      .innerJoin(services, eq(applications.serviceId, services.id))
      .innerJoin(departments, eq(services.departmentId, departments.id))
      .innerJoin(municipalOffices, eq(applications.officeId, municipalOffices.id))
      .innerJoin(districts, eq(municipalOffices.districtId, districts.id))
      .innerJoin(taluks, eq(municipalOffices.talukId, taluks.id))
      .innerJoin(users, eq(applications.citizenUserId, users.id))
      .where(appConditions.length > 0 ? and(...appConditions) : undefined)
      .orderBy(asc(applications.createdAt))
      .limit(300);

    const appIds = rawApps.map((r) => r.application.id);
    const docCountsMap = new Map<number, number>();
    if (appIds.length > 0) {
      const docRows = await db
        .select({
          applicationId: uploadedDocuments.applicationId,
          docCount: count(),
        })
        .from(uploadedDocuments)
        .where(inArray(uploadedDocuments.applicationId, appIds))
        .groupBy(uploadedDocuments.applicationId);
      for (const dr of docRows) {
        if (dr.applicationId) docCountsMap.set(dr.applicationId, Number(dr.docCount));
      }
    }

    // Fetch Municipal Officers matching office/district scope (multi-department filter applied via employee_departments)
    const [empRole] = await db.select().from(roles).where(eq(roles.name, 'employee')).limit(1);
    const officerConditions = [];
    if (empRole) officerConditions.push(eq(users.roleId, empRole.id));
    if (districtId && Number.isInteger(districtId)) {
      officerConditions.push(eq(municipalOffices.districtId, districtId));
    }
    if (officeId && Number.isInteger(officeId)) {
      officerConditions.push(eq(employeeProfiles.officeId, officeId));
    }

    const allScopeOfficers = await db
      .select({
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        mobile: users.mobile,
        userStatus: users.status,
        profileId: employeeProfiles.id,
        employeeCode: employeeProfiles.employeeCode,
        designation: employeeProfiles.designation,
        counterNumber: employeeProfiles.counterNumber,
        officeId: employeeProfiles.officeId,
        departmentId: employeeProfiles.departmentId,
        workloadLimit: employeeProfiles.workloadLimit,
        isActive: employeeProfiles.isActive,
        approvalStatus: employeeProfiles.approvalStatus,
        officeNameEn: municipalOffices.nameEn,
        districtId: municipalOffices.districtId,
        districtNameEn: districts.nameEn,
        departmentNameEn: departments.nameEn,
      })
      .from(users)
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .innerJoin(municipalOffices, eq(employeeProfiles.officeId, municipalOffices.id))
      .innerJoin(districts, eq(municipalOffices.districtId, districts.id))
      .innerJoin(departments, eq(employeeProfiles.departmentId, departments.id))
      .where(officerConditions.length > 0 ? and(...officerConditions) : undefined)
      .orderBy(asc(users.fullName));

    const allScopeOfficerIds = allScopeOfficers.map((o) => o.userId);
    const officerDeptMap = await fetchEmployeeDepartmentMap(allScopeOfficerIds);

    const rawOfficers =
      departmentId && Number.isInteger(departmentId)
        ? allScopeOfficers.filter((o) => {
            const depts = officerDeptMap.get(o.userId) || [];
            return depts.some((d) => d.departmentId === departmentId) || o.departmentId === departmentId;
          })
        : allScopeOfficers;

    // Fetch ALL applications assigned to these officers (global workload, unaffected by category/status filters)
    const officerIds = rawOfficers.map((o) => o.userId);
    const allOfficerAssignedApps = await fetchAssignedApplicationsForOfficers(officerIds);

    // Map any assigned officer names referenced in applications
    const referencedEmpIds = Array.from(
      new Set([
        ...officerIds,
        ...rawApps
          .map((r) => r.application.assignedEmployeeId)
          .filter((id): id is number => typeof id === 'number'),
      ])
    );
    const empNameMap = new Map<number, { fullName: string; employeeCode?: string }>();
    for (const o of rawOfficers) {
      empNameMap.set(o.userId, { fullName: o.fullName, employeeCode: o.employeeCode });
    }
    const missingEmpIds = referencedEmpIds.filter((id) => !empNameMap.has(id));
    if (missingEmpIds.length > 0) {
      const extraUsers = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, missingEmpIds));
      for (const u of extraUsers) {
        empNameMap.set(u.id, { fullName: u.fullName });
      }
    }

    const officers = rawOfficers.map((o) => {
      const isEligibleOfficer =
        o.userStatus === 'active' && o.isActive && o.approvalStatus === 'approved';
      const assignedDepartments = officerDeptMap.get(o.userId) || [];
      const workload = computeOfficerWorkloadFromRows(
        o.userId,
        o.workloadLimit ?? 15,
        allOfficerAssignedApps,
        assignedDepartments
      );
      return {
        userId: o.userId,
        fullName: o.fullName,
        email: o.email,
        mobile: o.mobile,
        employeeCode: o.employeeCode,
        designation: o.designation,
        counterNumber: o.counterNumber,
        officeId: o.officeId,
        officeNameEn: o.officeNameEn,
        districtId: o.districtId,
        districtNameEn: o.districtNameEn,
        departmentId: o.departmentId,
        departmentNameEn: o.departmentNameEn,
        assignedDepartments,
        userStatus: o.userStatus,
        approvalStatus: o.approvalStatus,
        isActive: o.isActive,
        isEligibleOfficer,
        ...workload,
      };
    });

    const enrichedApps = rawApps
      .map((r) => {
        const assignedEmp = r.application.assignedEmployeeId
          ? empNameMap.get(r.application.assignedEmployeeId)
          : null;
        const eligible = isEligibleApplicationStatus(r.application.status);
        const completed = isCompletedApplicationStatus(r.application.status);
        return {
          id: r.application.id,
          applicationNumber: r.application.applicationNumber,
          appointmentId: r.application.appointmentId,
          appointmentCode: r.appointmentCode,
          appointmentDate: r.appointmentDate,
          reportingTime: r.reportingTime,
          tokenNumber: r.tokenNumber,
          tokenStatus: r.tokenStatus,
          status: r.application.status,
          remarks: r.application.remarks,
          createdAt: r.application.createdAt,
          updatedAt: r.application.updatedAt,
          officeId: r.officeId,
          officeNameEn: r.officeNameEn,
          officeNameKn: r.officeNameKn,
          districtId: r.districtId,
          districtNameEn: r.districtNameEn,
          talukNameEn: r.talukNameEn,
          departmentId: r.departmentId,
          departmentNameEn: r.departmentNameEn,
          departmentNameKn: r.departmentNameKn,
          serviceId: r.serviceId,
          serviceNameEn: r.serviceNameEn,
          serviceNameKn: r.serviceNameKn,
          assignedEmployeeId: r.application.assignedEmployeeId,
          assignedEmployeeName: assignedEmp?.fullName || null,
          assignedEmployeeCode: assignedEmp?.employeeCode || null,
          citizen: {
            id: r.citizenId,
            fullName: r.citizenName,
            email: r.citizenEmail,
            mobile: r.citizenMobile,
          },
          documentCount: docCountsMap.get(r.application.id) || 0,
          isEligibleForAssignment: eligible,
          isCompletedOrClosed: completed,
        };
      })
      .filter((app) => {
        if (statusFilter && statusFilter !== 'all') {
          if (statusFilter === 'eligible') {
            if (!app.isEligibleForAssignment) return false;
          } else if (statusFilter === 'completed_closed') {
            if (!app.isCompletedOrClosed) return false;
          } else if (app.status !== statusFilter) {
            return false;
          }
        }
        if (assignmentState === 'unassigned' && app.assignedEmployeeId !== null) return false;
        if (assignmentState === 'assigned' && app.assignedEmployeeId === null) return false;
        if (search) {
          const hay = `${app.applicationNumber} ${app.tokenNumber} ${app.citizen.fullName} ${app.serviceNameEn} ${app.departmentNameEn} ${app.officeNameEn} ${app.assignedEmployeeName || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

    // Fetch Assignment History for the selected scope (supports department-wise & officer-wise filtering)
    const histConditions = [];
    if (districtId && Number.isInteger(districtId)) {
      histConditions.push(eq(municipalOffices.districtId, districtId));
    }
    if (officeId && Number.isInteger(officeId)) {
      histConditions.push(eq(applicationAssignmentHistory.officeId, officeId));
    }
    if (departmentId && Number.isInteger(departmentId)) {
      histConditions.push(eq(applicationAssignmentHistory.departmentId, departmentId));
    }
    if (assignedEmployeeId && Number.isInteger(assignedEmployeeId)) {
      histConditions.push(
        or(
          eq(applicationAssignmentHistory.toEmployeeId, assignedEmployeeId),
          eq(applicationAssignmentHistory.fromEmployeeId, assignedEmployeeId)
        )!
      );
    }

    const rawHistory = await db
      .select({
        id: applicationAssignmentHistory.id,
        applicationId: applicationAssignmentHistory.applicationId,
        applicationNumber: applications.applicationNumber,
        officeId: applicationAssignmentHistory.officeId,
        officeNameEn: municipalOffices.nameEn,
        departmentId: applicationAssignmentHistory.departmentId,
        departmentNameEn: departments.nameEn,
        serviceId: applicationAssignmentHistory.serviceId,
        serviceNameEn: services.nameEn,
        fromEmployeeId: applicationAssignmentHistory.fromEmployeeId,
        toEmployeeId: applicationAssignmentHistory.toEmployeeId,
        assignedByUserId: applicationAssignmentHistory.assignedByUserId,
        assignmentMode: applicationAssignmentHistory.assignmentMode,
        isAdminOverride: applicationAssignmentHistory.isAdminOverride,
        reason: applicationAssignmentHistory.reason,
        createdAt: applicationAssignmentHistory.createdAt,
      })
      .from(applicationAssignmentHistory)
      .innerJoin(applications, eq(applicationAssignmentHistory.applicationId, applications.id))
      .innerJoin(municipalOffices, eq(applicationAssignmentHistory.officeId, municipalOffices.id))
      .innerJoin(departments, eq(applicationAssignmentHistory.departmentId, departments.id))
      .innerJoin(services, eq(applicationAssignmentHistory.serviceId, services.id))
      .where(histConditions.length > 0 ? and(...histConditions) : undefined)
      .orderBy(desc(applicationAssignmentHistory.createdAt))
      .limit(60);

    const histUserIds = Array.from(
      new Set(
        rawHistory
          .flatMap((h) => [h.fromEmployeeId, h.toEmployeeId, h.assignedByUserId])
          .filter((id): id is number => typeof id === 'number')
      )
    );
    const histUserMap = new Map<number, string>();
    if (histUserIds.length > 0) {
      const histUsers = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, histUserIds));
      for (const u of histUsers) histUserMap.set(u.id, u.fullName);
    }

    const history = rawHistory.map((h) => ({
      ...h,
      fromEmployeeName: h.fromEmployeeId ? histUserMap.get(h.fromEmployeeId) || `Officer #${h.fromEmployeeId}` : null,
      toEmployeeName: histUserMap.get(h.toEmployeeId) || `Officer #${h.toEmployeeId}`,
      assignedByName: histUserMap.get(h.assignedByUserId) || `Admin #${h.assignedByUserId}`,
    }));

    // Available services (categories) for the selected department
    const availableServices = departmentId && Number.isInteger(departmentId)
      ? await db
          .select({
            id: services.id,
            departmentId: services.departmentId,
            nameEn: services.nameEn,
            nameKn: services.nameKn,
          })
          .from(services)
          .where(and(eq(services.departmentId, departmentId), eq(services.isActive, true)))
          .orderBy(asc(services.nameEn))
      : await db
          .select({
            id: services.id,
            departmentId: services.departmentId,
            nameEn: services.nameEn,
            nameKn: services.nameKn,
          })
          .from(services)
          .where(eq(services.isActive, true))
          .orderBy(asc(services.nameEn));

    const summary = {
      totalApplications: enrichedApps.length,
      unassignedEligible: enrichedApps.filter((a) => a.isEligibleForAssignment && a.assignedEmployeeId === null).length,
      assignedEligible: enrichedApps.filter((a) => a.isEligibleForAssignment && a.assignedEmployeeId !== null).length,
      pendingCount: enrichedApps.filter((a) => a.status === 'submitted').length,
      inProgressCount: enrichedApps.filter((a) => a.status === 'under_review' || a.status === 'missing_documents').length,
      completedCount: enrichedApps.filter((a) => a.isCompletedOrClosed).length,
      eligibleOfficers: officers.filter((o) => o.isEligibleOfficer).length,
      totalRemainingCapacity: officers
        .filter((o) => o.isEligibleOfficer)
        .reduce((sum, o) => sum + o.remainingCapacity, 0),
    };

    return res.json({
      summary,
      officers,
      applications: enrichedApps,
      history,
      availableServices,
    });
  } catch (err) {
    console.error('Load application assignments error:', err);
    return res.status(500).json({ error: 'Failed to load application assignment workspace.' });
  }
});

// 17. Flexible Application Assignment, Auto-Distribution, Category Mapping & Reassignment
router.post('/applications/assign', async (req: AuthRequest, res) => {
  try {
    const adminUser = req.authUser!;
    const body = req.body as {
      mode?: 'count' | 'all_eligible' | 'selected' | 'auto_distribute' | 'category_mapping' | 'reassign';
      officeId?: number;
      departmentId?: number;
      serviceId?: number;
      targetEmployeeId?: number;
      fromEmployeeId?: number;
      count?: number;
      applicationIds?: number[];
      categoryAssignments?: Array<{ serviceId: number; employeeId: number; count?: number | 'all' }>;
      autoDistributeTargetIds?: number[];
      autoDistributeReassign?: boolean;
      adminOverride?: boolean;
      overrideReason?: string;
    };

    const allowedModes = [
      'count',
      'all_eligible',
      'selected',
      'auto_distribute',
      'category_mapping',
      'reassign',
    ] as const;
    if (!body.mode || !(allowedModes as readonly string[]).includes(body.mode)) {
      return res.status(400).json({
        error: 'Invalid assignment mode. Allowed modes: count, all_eligible, selected, auto_distribute, category_mapping, reassign.',
      });
    }

    const mode = body.mode;
    const isAdminOverride = Boolean(body.adminOverride);
    const overrideReason = String(body.overrideReason || '').trim();
    if (isAdminOverride && overrideReason.length < 5) {
      return res.status(400).json({
        error: 'Authorised Admin Override requires a clear reason (at least 5 characters).',
      });
    }

    const parsedOfficeId = body.officeId ? Number(body.officeId) : null;
    const parsedDeptId = body.departmentId ? Number(body.departmentId) : null;
    const parsedServiceId = body.serviceId ? Number(body.serviceId) : null;
    const parsedTargetEmpId = body.targetEmployeeId ? Number(body.targetEmployeeId) : null;
    const parsedFromEmpId = body.fromEmployeeId ? Number(body.fromEmployeeId) : null;
    const parsedCount =
      body.count !== undefined && body.count !== null && String(body.count).trim() !== ''
        ? Number(body.count)
        : null;

    if (parsedCount !== null && (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 500)) {
      return res.status(400).json({ error: 'Assignment count must be an integer between 1 and 500.' });
    }

    const uniqueAppIds = Array.isArray(body.applicationIds)
      ? Array.from(
          new Set(
            body.applicationIds
              .map((v) => Number(v))
              .filter((v) => Number.isInteger(v) && v > 0)
          )
        )
      : [];

    if (mode === 'count') {
      if (!parsedOfficeId || !parsedDeptId || !parsedTargetEmpId || !parsedCount) {
        return res.status(400).json({
          error: 'Count assignment requires Municipal Office, Department, target Municipal Officer, and a valid count.',
        });
      }
    } else if (mode === 'all_eligible') {
      if (!parsedOfficeId || !parsedDeptId || !parsedTargetEmpId) {
        return res.status(400).json({
          error: 'Assign All Eligible requires Municipal Office, Department, and target Municipal Officer.',
        });
      }
    } else if (mode === 'selected') {
      if (!parsedTargetEmpId || uniqueAppIds.length === 0) {
        return res.status(400).json({
          error: 'Selected assignment requires a target Municipal Officer and at least one selected application.',
        });
      }
    } else if (mode === 'auto_distribute') {
      if (!parsedOfficeId || !parsedDeptId) {
        return res.status(400).json({
          error: 'Automatic workload distribution requires Municipal Office and Department.',
        });
      }
    } else if (mode === 'category_mapping') {
      if (
        !parsedOfficeId ||
        !parsedDeptId ||
        !Array.isArray(body.categoryAssignments) ||
        body.categoryAssignments.length === 0
      ) {
        return res.status(400).json({
          error: 'Category assignment requires Municipal Office, Department, and at least one category-to-officer mapping.',
        });
      }
    } else if (mode === 'reassign') {
      if (!parsedFromEmpId && uniqueAppIds.length === 0) {
        return res.status(400).json({
          error: 'Reassignment requires a source Municipal Officer or selected application IDs.',
        });
      }
      if (!parsedTargetEmpId && !body.autoDistributeReassign) {
        return res.status(400).json({
          error: 'Reassignment requires a target Municipal Officer or automatic workload redistribution.',
        });
      }
      if (parsedFromEmpId && parsedTargetEmpId && parsedFromEmpId === parsedTargetEmpId) {
        return res.status(400).json({
          error: 'Source and target Municipal Officers must be different to reassign applications.',
        });
      }
    }

    type CandidateApp = {
      id: number;
      applicationNumber: string;
      officeId: number;
      departmentId: number;
      serviceId: number;
      serviceNameEn: string;
      status: string;
      assignedEmployeeId: number | null;
      createdAt: Date;
    };

    type OfficerState = {
      userId: number;
      fullName: string;
      employeeCode: string;
      officeId: number;
      departmentId: number;
      departmentIds: number[];
      workloadLimit: number;
      activeWorkload: number;
      remainingCapacity: number;
    };

    type PlannedAssignment = {
      app: CandidateApp;
      toOfficer: OfficerState;
      historyMode: string;
      reason: string;
    };

    class AssignmentHttpError extends Error {
      statusCode: number;
      payload?: Record<string, unknown>;
      constructor(statusCode: number, message: string, payload?: Record<string, unknown>) {
        super(message);
        this.statusCode = statusCode;
        this.payload = payload;
      }
    }

    const txResult = await db.transaction(async (tx) => {
      // Load candidate applications inside transaction with row-level FOR UPDATE lock
      // to prevent two concurrent requests from assigning the same application simultaneously
      const loadApps = async (opts: {
        officeId?: number | null;
        departmentId?: number | null;
        serviceId?: number | null;
        ids?: number[];
        assignedTo?: number | null;
      }): Promise<CandidateApp[]> => {
        const conds = [];
        if (opts.officeId) conds.push(eq(applications.officeId, opts.officeId));
        if (opts.departmentId) conds.push(eq(services.departmentId, opts.departmentId));
        if (opts.serviceId) conds.push(eq(applications.serviceId, opts.serviceId));
        if (opts.ids && opts.ids.length > 0) conds.push(inArray(applications.id, opts.ids));
        if (opts.assignedTo) conds.push(eq(applications.assignedEmployeeId, opts.assignedTo));

        const initialIds = await tx
          .select({ id: applications.id })
          .from(applications)
          .innerJoin(services, eq(applications.serviceId, services.id))
          .where(conds.length > 0 ? and(...conds) : undefined)
          .orderBy(asc(applications.createdAt), asc(applications.id));

        if (initialIds.length === 0) return [];

        // Lock target application rows exclusively in deterministic ID order to avoid deadlocks
        await tx
          .select({ id: applications.id })
          .from(applications)
          .where(inArray(applications.id, initialIds.map((r) => r.id)))
          .orderBy(asc(applications.id))
          .for('update');

        return tx
          .select({
            id: applications.id,
            applicationNumber: applications.applicationNumber,
            officeId: applications.officeId,
            departmentId: services.departmentId,
            serviceId: applications.serviceId,
            serviceNameEn: services.nameEn,
            status: applications.status,
            assignedEmployeeId: applications.assignedEmployeeId,
            createdAt: applications.createdAt,
          })
          .from(applications)
          .innerJoin(services, eq(applications.serviceId, services.id))
          .where(inArray(applications.id, initialIds.map((r) => r.id)))
          .orderBy(asc(applications.createdAt), asc(applications.id));
      };

      const loadOfficerStates = async (opts: {
        userIds?: number[];
        officeId?: number | null;
        departmentId?: number | null;
      }): Promise<OfficerState[]> => {
        const conds = [
          eq(users.status, 'active'),
          eq(employeeProfiles.isActive, true),
          eq(employeeProfiles.approvalStatus, 'approved'),
        ];
        if (opts.userIds && opts.userIds.length > 0) {
          conds.push(inArray(users.id, opts.userIds));
        }
        if (opts.officeId) conds.push(eq(employeeProfiles.officeId, opts.officeId));

        const rows = await tx
          .select({
            userId: users.id,
            fullName: users.fullName,
            employeeCode: employeeProfiles.employeeCode,
            officeId: employeeProfiles.officeId,
            departmentId: employeeProfiles.departmentId,
            workloadLimit: employeeProfiles.workloadLimit,
          })
          .from(users)
          .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
          .where(and(...conds))
          .orderBy(asc(users.id));

        if (rows.length === 0) return [];
        const ids = rows.map((r) => r.userId);
        const [existingAssigned, deptJoinRows] = await Promise.all([
          tx
            .select({
              assignedEmployeeId: applications.assignedEmployeeId,
              status: applications.status,
            })
            .from(applications)
            .where(inArray(applications.assignedEmployeeId, ids)),
          tx
            .select({
              employeeUserId: employeeDepartments.employeeUserId,
              departmentId: employeeDepartments.departmentId,
            })
            .from(employeeDepartments)
            .where(inArray(employeeDepartments.employeeUserId, ids)),
        ]);

        const deptIdsByUser = new Map<number, number[]>();
        for (const r of rows) {
          deptIdsByUser.set(r.userId, [r.departmentId]);
        }
        for (const dj of deptJoinRows) {
          const list = deptIdsByUser.get(dj.employeeUserId) || [];
          if (!list.includes(dj.departmentId)) list.push(dj.departmentId);
          deptIdsByUser.set(dj.employeeUserId, list);
        }

        const states = rows.map((r) => {
          const activeWorkload = existingAssigned.filter(
            (a) => a.assignedEmployeeId === r.userId && isEligibleApplicationStatus(a.status)
          ).length;
          const limit = Math.max(1, r.workloadLimit ?? 15);
          return {
            userId: r.userId,
            fullName: r.fullName,
            employeeCode: r.employeeCode,
            officeId: r.officeId,
            departmentId: r.departmentId,
            departmentIds: deptIdsByUser.get(r.userId) || [r.departmentId],
            workloadLimit: limit,
            activeWorkload,
            remainingCapacity: Math.max(0, limit - activeWorkload),
          };
        });

        if (opts.departmentId) {
          return states.filter((o) => o.departmentIds.includes(opts.departmentId!));
        }
        return states;
      };

      const skippedDuplicateIds: number[] = [];
      const skippedCompletedIds: number[] = [];
      const skippedIneligibleIds: number[] = [];
      const planned: PlannedAssignment[] = [];

      const assertOfficerEligibleForApp = (officer: OfficerState, app: CandidateApp) => {
        if (officer.officeId !== app.officeId) {
          throw new AssignmentHttpError(
            400,
            `Officer ${officer.fullName} belongs to a different Municipal Office than application ${app.applicationNumber}.`
          );
        }
        if (!officer.departmentIds.includes(app.departmentId) && !isAdminOverride) {
          throw new AssignmentHttpError(
            400,
            `Officer ${officer.fullName} is not assigned to the Department of application ${app.applicationNumber}. Assign the department to this officer first or enable Authorised Admin Override with a reason.`
          );
        }
      };

      const reserveForOfficer = (
        officer: OfficerState,
        app: CandidateApp,
        historyMode: string,
        defaultReason: string
      ) => {
        if (app.assignedEmployeeId === officer.userId) {
          skippedDuplicateIds.push(app.id);
          return false;
        }
        if (officer.remainingCapacity <= 0 && !isAdminOverride) {
          throw new AssignmentHttpError(
            409,
            `Officer ${officer.fullName} has reached their workload limit (${officer.activeWorkload}/${officer.workloadLimit} active applications, 0 remaining capacity). Increase their limit, use Auto-Distribute, or enable Authorised Admin Override with a reason.`,
            {
              code: 'WORKLOAD_LIMIT_EXCEEDED',
              officerUserId: officer.userId,
              officerName: officer.fullName,
              activeWorkload: officer.activeWorkload,
              workloadLimit: officer.workloadLimit,
              remainingCapacity: officer.remainingCapacity,
            }
          );
        }
        officer.activeWorkload += 1;
        officer.remainingCapacity = Math.max(0, officer.workloadLimit - officer.activeWorkload);
        planned.push({
          app,
          toOfficer: officer,
          historyMode,
          reason: isAdminOverride ? `Admin Override: ${overrideReason}` : defaultReason,
        });
        return true;
      };

      if (mode === 'count' || mode === 'all_eligible') {
        const [officer] = await loadOfficerStates({ userIds: [parsedTargetEmpId!] });
        if (!officer) {
          throw new AssignmentHttpError(
            404,
            'Target Municipal Officer not found or is not an active approved officer.'
          );
        }
        if (officer.officeId !== parsedOfficeId) {
          throw new AssignmentHttpError(
            400,
            `Selected officer ${officer.fullName} does not belong to the selected Municipal Office.`
          );
        }
        if (!officer.departmentIds.includes(parsedDeptId!) && !isAdminOverride) {
          throw new AssignmentHttpError(
            400,
            `Selected officer ${officer.fullName} is not assigned to the selected Department.`
          );
        }

        const scopeApps = await loadApps({
          officeId: parsedOfficeId,
          departmentId: parsedDeptId,
          serviceId: parsedServiceId,
        });

        const eligibleUnassigned = scopeApps.filter((a) => {
          if (isCompletedApplicationStatus(a.status)) {
            skippedCompletedIds.push(a.id);
            return false;
          }
          if (!isEligibleApplicationStatus(a.status)) {
            skippedIneligibleIds.push(a.id);
            return false;
          }
          if (a.assignedEmployeeId === officer.userId) {
            skippedDuplicateIds.push(a.id);
            return false;
          }
          return a.assignedEmployeeId === null;
        });

        if (eligibleUnassigned.length === 0) {
          throw new AssignmentHttpError(
            409,
            'No unassigned eligible applications match the selected Municipal Office, Department, and Category.'
          );
        }

        const batch =
          mode === 'count' ? eligibleUnassigned.slice(0, parsedCount!) : eligibleUnassigned;

        if (batch.length > officer.remainingCapacity && !isAdminOverride) {
          throw new AssignmentHttpError(
            409,
            `Cannot assign ${batch.length} application(s) to ${officer.fullName}: remaining capacity is ${officer.remainingCapacity} (Active: ${officer.activeWorkload}/${officer.workloadLimit}). Reduce count, raise officer limit, use Auto-Distribute, or enable Authorised Admin Override.`,
            {
              code: 'WORKLOAD_LIMIT_EXCEEDED',
              officerUserId: officer.userId,
              officerName: officer.fullName,
              requestedCount: batch.length,
              activeWorkload: officer.activeWorkload,
              workloadLimit: officer.workloadLimit,
              remainingCapacity: officer.remainingCapacity,
            }
          );
        }

        const defaultReason =
          mode === 'count'
            ? `Admin batch assignment (${batch.length} application${batch.length === 1 ? '' : 's'})`
            : `Admin assigned all eligible applications (${batch.length})`;

        for (const app of batch) {
          reserveForOfficer(officer, app, mode, defaultReason);
        }
      } else if (mode === 'selected') {
        const [officer] = await loadOfficerStates({ userIds: [parsedTargetEmpId!] });
        if (!officer) {
          throw new AssignmentHttpError(
            404,
            'Target Municipal Officer not found or is not an active approved officer.'
          );
        }

        const selectedApps = await loadApps({ ids: uniqueAppIds });
        if (selectedApps.length === 0) {
          throw new AssignmentHttpError(404, 'None of the selected applications were found.');
        }

        const validToAssign: CandidateApp[] = [];
        for (const app of selectedApps) {
          if (parsedOfficeId && app.officeId !== parsedOfficeId) {
            skippedIneligibleIds.push(app.id);
            continue;
          }
          if (parsedDeptId && app.departmentId !== parsedDeptId) {
            skippedIneligibleIds.push(app.id);
            continue;
          }
          if (isCompletedApplicationStatus(app.status)) {
            skippedCompletedIds.push(app.id);
            continue;
          }
          if (!isEligibleApplicationStatus(app.status)) {
            skippedIneligibleIds.push(app.id);
            continue;
          }
          assertOfficerEligibleForApp(officer, app);
          if (app.assignedEmployeeId === officer.userId) {
            skippedDuplicateIds.push(app.id);
            continue;
          }
          if (app.assignedEmployeeId !== null && !isAdminOverride) {
            throw new AssignmentHttpError(
              409,
              `Application ${app.applicationNumber} is already assigned to another officer. Use Reassign Pending Applications or enable Authorised Admin Override.`,
              { code: 'ALREADY_ASSIGNED', applicationId: app.id }
            );
          }
          validToAssign.push(app);
        }

        if (validToAssign.length === 0) {
          if (skippedDuplicateIds.length > 0) {
            throw new AssignmentHttpError(
              409,
              `Duplicate assignment prevented: selected application(s) are already assigned to ${officer.fullName}.`,
              { code: 'DUPLICATE_ASSIGNMENT', skippedDuplicateIds }
            );
          }
          if (skippedCompletedIds.length > 0) {
            throw new AssignmentHttpError(
              400,
              'Completed, approved, or rejected applications cannot be assigned.',
              { code: 'INELIGIBLE_COMPLETED', skippedCompletedIds }
            );
          }
          throw new AssignmentHttpError(
            400,
            'Selected applications are not eligible for assignment under the chosen office/department.'
          );
        }

        if (validToAssign.length > officer.remainingCapacity && !isAdminOverride) {
          throw new AssignmentHttpError(
            409,
            `Cannot assign ${validToAssign.length} selected application(s) to ${officer.fullName}: remaining capacity is ${officer.remainingCapacity} (Active: ${officer.activeWorkload}/${officer.workloadLimit}).`,
            {
              code: 'WORKLOAD_LIMIT_EXCEEDED',
              officerUserId: officer.userId,
              officerName: officer.fullName,
              requestedCount: validToAssign.length,
              activeWorkload: officer.activeWorkload,
              workloadLimit: officer.workloadLimit,
              remainingCapacity: officer.remainingCapacity,
            }
          );
        }

        const historyMode = validToAssign.length === 1 ? 'individual' : 'bulk';
        const defaultReason =
          validToAssign.length === 1
            ? 'Admin individual application assignment'
            : `Admin bulk selection assignment (${validToAssign.length} applications)`;

        for (const app of validToAssign) {
          reserveForOfficer(officer, app, historyMode, defaultReason);
        }
      } else if (mode === 'auto_distribute') {
        const targetIds = Array.isArray(body.autoDistributeTargetIds)
          ? body.autoDistributeTargetIds
              .map((v) => Number(v))
              .filter((v) => Number.isInteger(v) && v > 0)
          : [];

        const eligibleOfficers = await loadOfficerStates({
          officeId: parsedOfficeId,
          departmentId: parsedDeptId,
          userIds: targetIds.length > 0 ? targetIds : undefined,
        });

        if (eligibleOfficers.length === 0) {
          throw new AssignmentHttpError(
            404,
            'No active approved Municipal Officers found for the selected Municipal Office and Department.'
          );
        }

        const scopeApps = await loadApps({
          officeId: parsedOfficeId,
          departmentId: parsedDeptId,
          serviceId: parsedServiceId,
          ids: uniqueAppIds.length > 0 ? uniqueAppIds : undefined,
        });

        let eligiblePool = scopeApps.filter((a) => {
          if (isCompletedApplicationStatus(a.status)) {
            skippedCompletedIds.push(a.id);
            return false;
          }
          if (!isEligibleApplicationStatus(a.status)) {
            skippedIneligibleIds.push(a.id);
            return false;
          }
          if (a.assignedEmployeeId !== null) {
            skippedDuplicateIds.push(a.id);
            return false;
          }
          return true;
        });

        if (parsedCount) {
          eligiblePool = eligiblePool.slice(0, parsedCount);
        }

        if (eligiblePool.length === 0) {
          throw new AssignmentHttpError(
            409,
            'No unassigned eligible applications available to auto-distribute for the selected filters.'
          );
        }

        const totalCapacity = eligibleOfficers.reduce((sum, o) => sum + o.remainingCapacity, 0);
        if (totalCapacity === 0 && !isAdminOverride) {
          throw new AssignmentHttpError(
            409,
            'All eligible Municipal Officers in this office & department are currently at full workload capacity. Raise officer limits or enable Authorised Admin Override.',
            { code: 'ALL_OFFICERS_AT_CAPACITY' }
          );
        }

        for (const app of eligiblePool) {
          const candidates = isAdminOverride
            ? [...eligibleOfficers]
            : eligibleOfficers.filter((o) => o.remainingCapacity > 0);
          if (candidates.length === 0) break;

          // Fair workload balance: pick officer with highest remaining capacity, then lowest active load
          candidates.sort(
            (a, b) =>
              b.remainingCapacity - a.remainingCapacity ||
              a.activeWorkload - b.activeWorkload ||
              a.userId - b.userId
          );
          const chosen = candidates[0];
          reserveForOfficer(
            chosen,
            app,
            'auto_distribute',
            'Automatic workload-balanced distribution by Admin'
          );
        }
      } else if (mode === 'category_mapping') {
        const mappings = body.categoryAssignments || [];
        const officerIds = Array.from(
          new Set(
            mappings
              .map((m) => Number(m.employeeId))
              .filter((id) => Number.isInteger(id) && id > 0)
          )
        );
        const officerStates = await loadOfficerStates({ userIds: officerIds });
        const officerMap = new Map(officerStates.map((o) => [o.userId, o]));

        // Validate services belong to selected department
        const serviceIds = Array.from(
          new Set(
            mappings
              .map((m) => Number(m.serviceId))
              .filter((id) => Number.isInteger(id) && id > 0)
          )
        );
        const validServices =
          serviceIds.length > 0
            ? await tx
                .select({ id: services.id, departmentId: services.departmentId, nameEn: services.nameEn })
                .from(services)
                .where(inArray(services.id, serviceIds))
            : [];
        const serviceMap = new Map(validServices.map((s) => [s.id, s]));

        const usedAppIds = new Set<number>();

        for (const entry of mappings) {
          const sId = Number(entry.serviceId);
          const eId = Number(entry.employeeId);
          const svc = serviceMap.get(sId);
          if (!svc || svc.departmentId !== parsedDeptId) {
            throw new AssignmentHttpError(
              400,
              `Selected service category #${sId} does not belong to the chosen Department.`
            );
          }
          const officer = officerMap.get(eId);
          if (!officer) {
            throw new AssignmentHttpError(
              404,
              `Mapped Municipal Officer #${eId} is not an active approved officer.`
            );
          }
          if (officer.officeId !== parsedOfficeId) {
            throw new AssignmentHttpError(
              400,
              `Mapped officer ${officer.fullName} does not belong to the selected Municipal Office.`
            );
          }
          if (!officer.departmentIds.includes(parsedDeptId!) && !isAdminOverride) {
            throw new AssignmentHttpError(
              400,
              `Mapped officer ${officer.fullName} is not assigned to the selected Department.`
            );
          }

          const categoryApps = await loadApps({
            officeId: parsedOfficeId,
            departmentId: parsedDeptId,
            serviceId: sId,
          });

          const unassigned = categoryApps.filter((a) => {
            if (usedAppIds.has(a.id)) return false;
            if (isCompletedApplicationStatus(a.status)) {
              skippedCompletedIds.push(a.id);
              return false;
            }
            if (!isEligibleApplicationStatus(a.status)) {
              skippedIneligibleIds.push(a.id);
              return false;
            }
            if (a.assignedEmployeeId === officer.userId) {
              skippedDuplicateIds.push(a.id);
              return false;
            }
            return a.assignedEmployeeId === null;
          });

          const limitCount =
            entry.count === undefined || entry.count === 'all'
              ? unassigned.length
              : Math.max(0, Number(entry.count));
          const batch = unassigned.slice(0, limitCount);

          for (const app of batch) {
            usedAppIds.add(app.id);
            reserveForOfficer(
              officer,
              app,
              'category_mapping',
              `Category assignment (${svc.nameEn}) to ${officer.fullName}`
            );
          }
        }

        if (planned.length === 0) {
          throw new AssignmentHttpError(
            409,
            'No unassigned eligible applications matched the configured category-to-officer mappings.'
          );
        }
      } else if (mode === 'reassign') {
        const candidateApps = await loadApps({
          officeId: parsedOfficeId,
          departmentId: parsedDeptId,
          serviceId: parsedServiceId,
          ids: uniqueAppIds.length > 0 ? uniqueAppIds : undefined,
          assignedTo: parsedFromEmpId,
        });

        // CRITICAL: Never transfer approved, rejected, or completed applications
        let eligiblePending = candidateApps.filter((a) => {
          if (isCompletedApplicationStatus(a.status)) {
            skippedCompletedIds.push(a.id);
            return false;
          }
          if (!isEligibleApplicationStatus(a.status)) {
            skippedIneligibleIds.push(a.id);
            return false;
          }
          if (parsedTargetEmpId && a.assignedEmployeeId === parsedTargetEmpId) {
            skippedDuplicateIds.push(a.id);
            return false;
          }
          if (a.assignedEmployeeId === null && !uniqueAppIds.length) {
            return false;
          }
          return true;
        });

        if (parsedCount) {
          eligiblePending = eligiblePending.slice(0, parsedCount);
        }

        if (eligiblePending.length === 0) {
          if (skippedCompletedIds.length > 0) {
            throw new AssignmentHttpError(
              409,
              `No pending/in-progress applications available to reassign (${skippedCompletedIds.length} completed/approved/rejected application(s) were protected from automatic transfer).`,
              { code: 'ONLY_COMPLETED_FOUND', skippedCompletedIds }
            );
          }
          throw new AssignmentHttpError(
            409,
            'No eligible pending applications found to reassign.'
          );
        }

        if (body.autoDistributeReassign) {
          const refOfficeId = parsedOfficeId || eligiblePending[0].officeId;
          const refDeptId = parsedDeptId || eligiblePending[0].departmentId;
          const peerOfficers = (
            await loadOfficerStates({ officeId: refOfficeId, departmentId: refDeptId })
          ).filter((o) => o.userId !== parsedFromEmpId);

          if (peerOfficers.length === 0) {
            throw new AssignmentHttpError(
              404,
              'No other active approved Municipal Officers found in this office & department for redistribution.'
            );
          }

          const totalCap = peerOfficers.reduce((s, o) => s + o.remainingCapacity, 0);
          if (totalCap === 0 && !isAdminOverride) {
            throw new AssignmentHttpError(
              409,
              'Other eligible officers in this department are at full workload capacity. Raise limits or enable Authorised Admin Override.'
            );
          }

          for (const app of eligiblePending) {
            const candidates = peerOfficers.filter(
              (o) =>
                o.userId !== app.assignedEmployeeId &&
                o.officeId === app.officeId &&
                (o.departmentIds.includes(app.departmentId) || isAdminOverride) &&
                (isAdminOverride || o.remainingCapacity > 0)
            );
            if (candidates.length === 0) {
              skippedIneligibleIds.push(app.id);
              continue;
            }
            candidates.sort(
              (a, b) =>
                b.remainingCapacity - a.remainingCapacity ||
                a.activeWorkload - b.activeWorkload ||
                a.userId - b.userId
            );
            reserveForOfficer(
              candidates[0],
              app,
              'reassign',
              'Reassigned pending application via workload balancing'
            );
          }
        } else {
          const [targetOfficer] = await loadOfficerStates({ userIds: [parsedTargetEmpId!] });
          if (!targetOfficer) {
            throw new AssignmentHttpError(
              404,
              'Target Municipal Officer not found or is not an active approved officer.'
            );
          }

          for (const app of eligiblePending) {
            assertOfficerEligibleForApp(targetOfficer, app);
          }

          if (eligiblePending.length > targetOfficer.remainingCapacity && !isAdminOverride) {
            throw new AssignmentHttpError(
              409,
              `Cannot reassign ${eligiblePending.length} pending application(s) to ${targetOfficer.fullName}: remaining capacity is ${targetOfficer.remainingCapacity} (Active: ${targetOfficer.activeWorkload}/${targetOfficer.workloadLimit}).`,
              {
                code: 'WORKLOAD_LIMIT_EXCEEDED',
                officerUserId: targetOfficer.userId,
                officerName: targetOfficer.fullName,
                requestedCount: eligiblePending.length,
                activeWorkload: targetOfficer.activeWorkload,
                workloadLimit: targetOfficer.workloadLimit,
                remainingCapacity: targetOfficer.remainingCapacity,
              }
            );
          }

          for (const app of eligiblePending) {
            reserveForOfficer(
              targetOfficer,
              app,
              'reassign',
              `Reassigned pending application to ${targetOfficer.fullName}`
            );
          }
        }
      }

      if (planned.length === 0) {
        throw new AssignmentHttpError(
          409,
          'No applications could be assigned under the current workload limits and eligibility rules.'
        );
      }

      // Persist updates & assignment history atomically with compare-and-swap guard
      const now = new Date();
      for (const item of planned) {
        const ownershipGuard =
          item.app.assignedEmployeeId === null
            ? isNull(applications.assignedEmployeeId)
            : eq(applications.assignedEmployeeId, item.app.assignedEmployeeId);

        const updatedRows = await tx
          .update(applications)
          .set({
            assignedEmployeeId: item.toOfficer.userId,
            updatedAt: now,
          })
          .where(and(eq(applications.id, item.app.id), ownershipGuard))
          .returning({ id: applications.id });

        if (updatedRows.length === 0) {
          throw new AssignmentHttpError(
            409,
            `Application ${item.app.applicationNumber} was concurrently assigned to another Municipal Officer. Refresh and try again.`,
            { code: 'CONCURRENT_ASSIGNMENT_CONFLICT', applicationId: item.app.id }
          );
        }

        await tx.insert(applicationAssignmentHistory).values({
          applicationId: item.app.id,
          officeId: item.app.officeId,
          departmentId: item.app.departmentId,
          serviceId: item.app.serviceId,
          fromEmployeeId: item.app.assignedEmployeeId,
          toEmployeeId: item.toOfficer.userId,
          assignedByUserId: adminUser.id,
          assignmentMode: item.historyMode,
          isAdminOverride,
          reason: item.reason,
        });
      }

      const perOfficerMap = new Map<
        number,
        {
          officerUserId: number;
          officerName: string;
          employeeCode: string;
          assignedCount: number;
          applicationNumbers: string[];
          newActiveWorkload: number;
          workloadLimit: number;
          newRemainingCapacity: number;
        }
      >();
      const affectedFromOfficers = new Map<number, number>();
      const affectedOfficeIds = new Set<number>();

      for (const item of planned) {
        affectedOfficeIds.add(item.app.officeId);
        if (item.app.assignedEmployeeId && item.app.assignedEmployeeId !== item.toOfficer.userId) {
          affectedFromOfficers.set(
            item.app.assignedEmployeeId,
            (affectedFromOfficers.get(item.app.assignedEmployeeId) || 0) + 1
          );
        }
        const cur = perOfficerMap.get(item.toOfficer.userId) || {
          officerUserId: item.toOfficer.userId,
          officerName: item.toOfficer.fullName,
          employeeCode: item.toOfficer.employeeCode,
          assignedCount: 0,
          applicationNumbers: [],
          newActiveWorkload: item.toOfficer.activeWorkload,
          workloadLimit: item.toOfficer.workloadLimit,
          newRemainingCapacity: item.toOfficer.remainingCapacity,
        };
        cur.assignedCount += 1;
        cur.applicationNumbers.push(item.app.applicationNumber);
        cur.newActiveWorkload = item.toOfficer.activeWorkload;
        cur.newRemainingCapacity = item.toOfficer.remainingCapacity;
        perOfficerMap.set(item.toOfficer.userId, cur);
      }

      return {
        assignedCount: planned.length,
        assignedApplicationIds: planned.map((p) => p.app.id),
        perOfficerSummary: Array.from(perOfficerMap.values()),
        affectedFromOfficers: Array.from(affectedFromOfficers.entries()),
        affectedOfficeIds: Array.from(affectedOfficeIds),
        skippedDuplicateIds: Array.from(new Set(skippedDuplicateIds)),
        skippedCompletedIds: Array.from(new Set(skippedCompletedIds)),
        skippedIneligibleIds: Array.from(new Set(skippedIneligibleIds)),
      };
    }).catch((err: unknown) => {
      if (err instanceof AssignmentHttpError) {
        return { errorStatus: err.statusCode, errorMessage: err.message, errorPayload: err.payload };
      }
      throw err;
    });

    if ('errorStatus' in txResult) {
      return res.status(txResult.errorStatus).json({
        error: txResult.errorMessage,
        ...(txResult.errorPayload || {}),
      });
    }

    // Dispatch in-app notifications & real-time Socket.IO updates
    for (const officerSummary of txResult.perOfficerSummary) {
      await createInAppNotification({
        userId: officerSummary.officerUserId,
        title:
          mode === 'reassign'
            ? `${officerSummary.assignedCount} Application(s) Reassigned to You`
            : `${officerSummary.assignedCount} New Application(s) Assigned`,
        message: `${officerSummary.assignedCount} municipal application(s) (${officerSummary.applicationNumbers.slice(0, 4).join(', ')}${officerSummary.applicationNumbers.length > 4 ? '…' : ''}) have been assigned to you by ${adminUser.fullName}.${isAdminOverride ? ` [Admin Override: ${overrideReason}]` : ''}`,
        type: 'application',
      });
    }

    for (const [prevOfficerId, movedCount] of txResult.affectedFromOfficers) {
      await createInAppNotification({
        userId: prevOfficerId,
        title: `${movedCount} Pending Application(s) Reassigned`,
        message: `${movedCount} pending application(s) previously in your queue were reassigned by Administrator ${adminUser.fullName}. Completed and rejected applications remain untouched.`,
        type: 'application',
      });
    }

    await logAudit({
      actorUserId: adminUser.id,
      actorRole: 'admin',
      action: mode === 'reassign' ? 'APPLICATIONS_REASSIGNED' : 'APPLICATIONS_ASSIGNED',
      entityType: 'applications',
      details: {
        mode,
        assignedCount: txResult.assignedCount,
        assignedApplicationIds: txResult.assignedApplicationIds,
        perOfficerSummary: txResult.perOfficerSummary.map((o) => ({
          officerUserId: o.officerUserId,
          officerName: o.officerName,
          assignedCount: o.assignedCount,
        })),
        skippedDuplicateCount: txResult.skippedDuplicateIds.length,
        skippedCompletedCount: txResult.skippedCompletedIds.length,
        isAdminOverride,
        overrideReason: isAdminOverride ? overrideReason : null,
      },
      ipAddress: req.ip,
    });

    for (const oid of txResult.affectedOfficeIds) {
      emitQueueUpdate(oid, {
        event: 'applications_assigned',
        mode,
        assignedCount: txResult.assignedCount,
      });
    }

    return res.json({
      ok: true,
      mode,
      requestedCount: parsedCount,
      assignedCount: txResult.assignedCount,
      assignedApplicationIds: txResult.assignedApplicationIds,
      perOfficerSummary: txResult.perOfficerSummary,
      skippedDuplicateIds: txResult.skippedDuplicateIds,
      skippedCompletedIds: txResult.skippedCompletedIds,
      skippedIneligibleIds: txResult.skippedIneligibleIds,
      isAdminOverride,
      message: `Successfully ${mode === 'reassign' ? 'reassigned' : 'assigned'} ${txResult.assignedCount} application(s).${txResult.skippedCompletedIds.length > 0 ? ` Protected ${txResult.skippedCompletedIds.length} completed/closed application(s).` : ''}${txResult.skippedDuplicateIds.length > 0 ? ` Skipped ${txResult.skippedDuplicateIds.length} already-assigned duplicate(s).` : ''}`,
    });
  } catch (err) {
    console.error('Application assignment error:', err);
    return res.status(500).json({ error: 'Failed to process application assignment.' });
  }
});

// Admin Uploaded Document & Photo Verification Queue (with Verification History)
router.get('/documents', async (req, res) => {
  try {
    const statusFilter = String(req.query.status || 'all').trim();
    const categoryFilter = String(req.query.category || 'all').trim();
    const search = String(req.query.search || '').trim().toLowerCase();

    const rows = await db
      .select({
        doc: uploadedDocuments,
        citizenName: users.fullName,
        citizenEmail: users.email,
        citizenMobile: users.mobile,
        applicationNumber: applications.applicationNumber,
        serviceDocNameEn: serviceDocuments.documentNameEn,
      })
      .from(uploadedDocuments)
      .innerJoin(users, eq(uploadedDocuments.citizenUserId, users.id))
      .leftJoin(applications, eq(uploadedDocuments.applicationId, applications.id))
      .leftJoin(serviceDocuments, eq(uploadedDocuments.serviceDocumentId, serviceDocuments.id))
      .where(eq(uploadedDocuments.isDeleted, false))
      .orderBy(desc(uploadedDocuments.createdAt))
      .limit(150);

    const filtered = rows.filter((r) => {
      if (statusFilter !== 'all' && r.doc.verificationStatus !== statusFilter) return false;
      if (categoryFilter !== 'all' && r.doc.documentCategory !== categoryFilter) return false;
      if (search) {
        const hay = `${r.doc.originalName} ${r.citizenName} ${r.citizenEmail} ${r.applicationNumber || ''} ${r.serviceDocNameEn || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const docIds = filtered.map((r) => r.doc.id);
    const historyRows =
      docIds.length > 0
        ? await db
            .select({
              entry: documentVerificationHistory,
              actorName: users.fullName,
            })
            .from(documentVerificationHistory)
            .innerJoin(users, eq(documentVerificationHistory.actorUserId, users.id))
            .where(inArray(documentVerificationHistory.documentId, docIds))
            .orderBy(desc(documentVerificationHistory.createdAt))
        : [];

    const historyMap = new Map<number, Array<(typeof historyRows)[number]['entry'] & { actorName: string }>>();
    for (const h of historyRows) {
      const list = historyMap.get(h.entry.documentId) || [];
      list.push({ ...h.entry, actorName: h.actorName });
      historyMap.set(h.entry.documentId, list);
    }

    const availablePaths = await getAvailableStoredPaths(
      filtered.map((r) => ({ storedPath: r.doc.storedPath, category: 'documents' as const }))
    );

    return res.json({
      documents: filtered.map((r) => ({
        id: r.doc.id,
        applicationId: r.doc.applicationId,
        applicationNumber: r.applicationNumber || null,
        appointmentId: r.doc.appointmentId,
        serviceDocumentId: r.doc.serviceDocumentId,
        serviceDocumentNameEn: r.serviceDocNameEn || null,
        documentCategory: r.doc.documentCategory,
        citizenUserId: r.doc.citizenUserId,
        citizenName: r.citizenName,
        citizenEmail: r.citizenEmail,
        citizenMobile: r.citizenMobile,
        originalName: r.doc.originalName,
        mimeType: r.doc.mimeType,
        sizeBytes: r.doc.sizeBytes,
        imageWidth: r.doc.imageWidth,
        imageHeight: r.doc.imageHeight,
        fileSha256Short: r.doc.fileSha256 ? r.doc.fileSha256.slice(0, 12) : null,
        hasPerceptualHash: Boolean(r.doc.perceptualHash),
        fileAvailable: availablePaths.has(r.doc.storedPath),
        autoVerificationStatus: r.doc.autoVerificationStatus,
        autoVerificationReason: r.doc.autoVerificationReason,
        verificationStatus: r.doc.verificationStatus,
        verifiedAt: r.doc.verifiedAt,
        remarks: r.doc.remarks,
        createdAt: r.doc.createdAt,
        history: historyMap.get(r.doc.id) || [],
      })),
    });
  } catch (err) {
    console.error('Admin documents list error:', err);
    return res.status(500).json({ error: 'Unable to load citizen document verification queue.' });
  }
});

// ==================== ADMIN REWARD RULES, CATALOG & TRANSACTIONS ====================

router.get('/rewards/overview', async (_req: AuthRequest, res) => {
  try {
    const overview = await getAdminRewardsOverview();
    return res.json(overview);
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Admin rewards overview error:', err);
    return res.status(500).json({ error: 'Unable to load reward management data.' });
  }
});

router.put('/rewards/category-rules', async (req: AuthRequest, res) => {
  try {
    const { rules } = req.body as {
      rules?: Array<{ category: string; points: number; isActive?: boolean }>;
    };
    const updated = await updateAdminCategoryRewardRules({
      actor: req.authUser!,
      rules: Array.isArray(rules) ? rules : [],
      ipAddress: req.ip,
    });
    return res.json({ rules: updated });
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Admin update reward category rules error:', err);
    return res.status(500).json({ error: 'Unable to update complaint category reward points.' });
  }
});

router.post('/rewards/catalog', async (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      code?: string;
      titleEn?: string;
      titleKn?: string;
      descriptionEn?: string;
      descriptionKn?: string;
      category?: string;
      requiredPoints?: number;
      maxRedemptionsPerCitizen?: number | null;
      totalStockLimit?: number | null;
      validityDays?: number | null;
      participatingLocations?: string | null;
      termsAndConditions?: string | null;
      isActive?: boolean;
    };
    const reward = await createAdminRedeemableReward({
      actor: req.authUser!,
      code: body.code,
      titleEn: String(body.titleEn || ''),
      titleKn: body.titleKn,
      descriptionEn: String(body.descriptionEn || ''),
      descriptionKn: body.descriptionKn,
      category: body.category,
      requiredPoints: Number(body.requiredPoints),
      maxRedemptionsPerCitizen: body.maxRedemptionsPerCitizen,
      totalStockLimit: body.totalStockLimit,
      validityDays: body.validityDays,
      participatingLocations: body.participatingLocations,
      termsAndConditions: body.termsAndConditions,
      isActive: body.isActive,
      ipAddress: req.ip,
    });
    return res.status(201).json({ reward });
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Admin create redeemable reward error:', err);
    return res.status(500).json({ error: 'Unable to create redeemable reward.' });
  }
});

router.put('/rewards/catalog/:id', async (req: AuthRequest, res) => {
  try {
    const rewardId = Number(req.params.id);
    const body = req.body as {
      titleEn?: string;
      titleKn?: string;
      descriptionEn?: string;
      descriptionKn?: string;
      category?: string;
      requiredPoints?: number;
      maxRedemptionsPerCitizen?: number | null;
      totalStockLimit?: number | null;
      validityDays?: number | null;
      participatingLocations?: string | null;
      termsAndConditions?: string | null;
      isActive?: boolean;
    };
    const reward = await updateAdminRedeemableReward({
      actor: req.authUser!,
      rewardId,
      titleEn: body.titleEn,
      titleKn: body.titleKn,
      descriptionEn: body.descriptionEn,
      descriptionKn: body.descriptionKn,
      category: body.category,
      requiredPoints: body.requiredPoints,
      maxRedemptionsPerCitizen: body.maxRedemptionsPerCitizen,
      totalStockLimit: body.totalStockLimit,
      validityDays: body.validityDays,
      participatingLocations: body.participatingLocations,
      termsAndConditions: body.termsAndConditions,
      isActive: body.isActive,
      ipAddress: req.ip,
    });
    return res.json({ reward });
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Admin update redeemable reward error:', err);
    return res.status(500).json({ error: 'Unable to update redeemable reward.' });
  }
});

router.patch('/rewards/officers/:employeeUserId/qr-permission', async (req: AuthRequest, res) => {
  try {
    const employeeUserId = Number(req.params.employeeUserId);
    const { canVerifyRewardPasses } = req.body as { canVerifyRewardPasses?: boolean };
    const updated = await updateOfficerQrPermission({
      actor: req.authUser!,
      employeeUserId,
      canVerifyRewardPasses: Boolean(canVerifyRewardPasses),
      ipAddress: req.ip,
    });
    return res.json({
      ok: true,
      employeeUserId: updated.userId,
      canVerifyRewardPasses: updated.canVerifyRewardPasses,
    });
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Admin officer QR permission update error:', err);
    return res.status(500).json({ error: 'Unable to update officer QR verification permission.' });
  }
});

// ==================== CITIZEN QUEUE CATEGORY MANAGEMENT ====================
router.get('/citizen-categories', async (req: AuthRequest, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const rawCatId = req.query.categoryId;
    const categoryId =
      rawCatId !== undefined && rawCatId !== '' ? parseOptionalPositiveInt(rawCatId) : null;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const data = await getAdminCitizenCategoriesOverview({ statusFilter, categoryId, search });
    return res.json(data);
  } catch (err) {
    if (err instanceof CitizenCategoryError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Admin citizen categories list error:', err);
    return res.status(500).json({ error: 'Unable to load Citizen Queue Categories.' });
  }
});

router.post('/citizen-categories', async (req: AuthRequest, res) => {
  try {
    const category = await createAdminCitizenCategory({
      actor: req.authUser!,
      payload: (req.body || {}) as UpsertCitizenCategoryPayload,
      ipAddress: req.ip,
    });
    return res.status(201).json({ category });
  } catch (err) {
    if (err instanceof CitizenCategoryError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Admin create citizen category error:', err);
    return res.status(500).json({ error: 'Unable to create Citizen Queue Category.' });
  }
});

router.patch('/citizen-categories/:id', async (req: AuthRequest, res) => {
  try {
    const categoryId = Number(req.params.id);
    const category = await updateAdminCitizenCategory({
      actor: req.authUser!,
      categoryId,
      payload: (req.body || {}) as UpsertCitizenCategoryPayload,
      ipAddress: req.ip,
    });
    return res.json({ category });
  } catch (err) {
    if (err instanceof CitizenCategoryError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Admin update citizen category error:', err);
    return res.status(500).json({ error: 'Unable to update Citizen Queue Category.' });
  }
});

router.patch('/citizen-categories/requests/:id/review', async (req: AuthRequest, res) => {
  try {
    const selectionId = Number(req.params.id);
    const { decision, reviewRemarks } = (req.body || {}) as {
      decision?: 'approved' | 'rejected';
      reviewRemarks?: string;
    };
    const result = await reviewCitizenCategorySelection({
      actor: req.authUser!,
      selectionId,
      decision: decision as 'approved' | 'rejected',
      reviewRemarks,
      ipAddress: req.ip,
    });
    return res.json(result);
  } catch (err) {
    if (err instanceof CitizenCategoryError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Admin review citizen category request error:', err);
    return res.status(500).json({ error: 'Unable to review citizen category request.' });
  }
});

export default router;
