import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  applicationAssignmentHistory,
  applications,
  appointments,
  citizenProfiles,
  civicComplaints,
  complaintAssignments,
  complaintImages,
  departments,
  districts,
  documentVerificationHistory,
  employeeDepartmentHistory,
  employeeProfiles,
  iotDevices,
  municipalOffices,
  notifications,
  queueTransactions,
  rewardPoints,
  services,
  systemSettings,
  taluks,
  tokens,
  uploadedDocuments,
  users,
} from '../../db/schema.ts';
import {
  type AuthRequest,
  getOfficerAssignedDepartmentIds,
  logAudit,
  officerHasDepartmentAccess,
  requireAuth,
  requireRole,
} from '../auth.ts';
import {
  type AssignedDepartmentSummary,
  computeOfficerWorkloadFromRows,
  fetchAssignedApplicationsForOfficers,
  fetchEmployeeDepartmentMap,
  isEligibleApplicationStatus,
} from '../applicationAssignmentService.ts';
import { getRewardPriorityConfig, priorityLevelRank } from '../rewardPriorityService.ts';
import {
  getConfiguredPointsForCategory,
  getOfficerRewardsDashboard,
  resolveComplaintRewardStatus,
  RewardWalletError,
} from '../rewardWalletService.ts';
import {
  createApplicationStatusReminder,
  createComplaintUpdateReminder,
  createTokenApproachingReminder,
} from '../reminderService.ts';
import {
  CitizenCategoryError,
  getOfficerCitizenCategoryRequests,
  reviewCitizenCategorySelection,
} from '../citizenCategoryService.ts';
import { getOfficerPublicHolidaysView, HolidayServiceError } from '../holidayService.ts';
import {
  buildTokenArrivalSmsMessage,
  buildTokenRecallSmsMessage,
  createInAppNotification,
  formatCounterLabel,
  getDetailedSmsConfigStatus,
  maskIndianMobile,
  notifyQueueProgression,
  sendCitizenSmsAndInAppNotification,
} from '../notifications.ts';
import { emitIotDisplayUpdate, emitQueueUpdate, emitTokenCalled } from '../socket.ts';
import { getAvailableStoredPaths } from '../fileStorage.ts';
import { attachIntParamValidators, parseOptionalPositiveInt } from '../validation.ts';

const router = Router();
attachIntParamValidators(router);
router.use(requireAuth, requireRole('employee', 'admin'));

// Employee Dashboard Overview
router.get('/overview', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const todayStr = new Date().toISOString().slice(0, 10);

    const rawDeptQuery = req.query.departmentId;
    const requestedDeptId =
      rawDeptQuery !== undefined && rawDeptQuery !== '' ? parseOptionalPositiveInt(rawDeptQuery) : null;
    if (rawDeptQuery !== undefined && rawDeptQuery !== '' && requestedDeptId === null) {
      return res.status(400).json({ error: 'Invalid departmentId query parameter.' });
    }

    // Strict office & multi-department scope for Municipal Officers
    let officeId: number | null = null;
    let assignedDepartmentsList: AssignedDepartmentSummary[] = [];
    let assignedDepartmentIds: number[] = [];

    if (user.role === 'employee') {
      if (!user.employeeProfile) {
        return res.status(403).json({ error: 'Municipal Officer profile assignment is required.' });
      }
      officeId = user.employeeProfile.officeId;
      const deptMap = await fetchEmployeeDepartmentMap([user.id]);
      assignedDepartmentsList = deptMap.get(user.id) || [];
      assignedDepartmentIds = assignedDepartmentsList.map((d) => d.departmentId);
      if (assignedDepartmentIds.length === 0) {
        assignedDepartmentIds = getOfficerAssignedDepartmentIds(user);
      }

      if (requestedDeptId !== null) {
        if (!Number.isInteger(requestedDeptId) || !assignedDepartmentIds.includes(requestedDeptId)) {
          return res.status(403).json({
            error: 'Access denied. Municipal Officers can only view departments assigned to their profile.',
          });
        }
      }
    } else {
      officeId = parseOptionalPositiveInt(req.query.officeId);
      if (requestedDeptId && Number.isInteger(requestedDeptId)) {
        const [dRow] = await db.select().from(departments).where(eq(departments.id, requestedDeptId)).limit(1);
        if (dRow) {
          assignedDepartmentsList = [
            { departmentId: dRow.id, code: dRow.code, nameEn: dRow.nameEn, nameKn: dRow.nameKn, isPrimary: true },
          ];
          assignedDepartmentIds = [dRow.id];
        }
      }
    }

    const activeDepartmentIds = requestedDeptId ? [requestedDeptId] : assignedDepartmentIds;
    const primaryDepartmentId =
      assignedDepartmentsList.find((d) => d.isPrimary)?.departmentId ||
      user.employeeProfile?.departmentId ||
      activeDepartmentIds[0] ||
      null;
    const counterNumber = user.employeeProfile?.counterNumber || 'Counter 1';

    if (!officeId) {
      const [firstOffice] = await db.select().from(municipalOffices).limit(1);
      officeId = firstOffice?.id || 1;
    }

    const [office] = await db.select().from(municipalOffices).where(eq(municipalOffices.id, officeId)).limit(1);
    const [dept] = primaryDepartmentId
      ? await db.select().from(departments).where(eq(departments.id, primaryDepartmentId)).limit(1)
      : [null];

    const tokenConditions = [eq(tokens.officeId, officeId), eq(tokens.tokenDate, todayStr)];
    if (activeDepartmentIds.length > 0) {
      tokenConditions.push(inArray(tokens.departmentId, activeDepartmentIds));
    }

    const todayTokens = await db
      .select({
        token: tokens,
        appointment: appointments,
        citizen: {
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          mobile: users.mobile,
        },
        service: services,
        department: departments,
      })
      .from(tokens)
      .innerJoin(appointments, eq(tokens.appointmentId, appointments.id))
      .innerJoin(users, eq(tokens.citizenUserId, users.id))
      .innerJoin(services, eq(tokens.serviceId, services.id))
      .innerJoin(departments, eq(tokens.departmentId, departments.id))
      .where(and(...tokenConditions))
      .orderBy(desc(tokens.priorityScore), asc(tokens.queueOrder));

    // Load all applications across officer's assigned departments (within officer's office)
    const allAssignedDeptAppConditions = [eq(applications.officeId, officeId)];
    if (assignedDepartmentIds.length > 0) {
      allAssignedDeptAppConditions.push(inArray(services.departmentId, assignedDepartmentIds));
    }

    const allAssignedOfficeApps = await db
      .select({
        application: applications,
        appointment: appointments,
        token: tokens,
        service: services,
        department: departments,
        citizen: {
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          mobile: users.mobile,
        },
      })
      .from(applications)
      .innerJoin(appointments, eq(applications.appointmentId, appointments.id))
      .leftJoin(tokens, eq(tokens.appointmentId, appointments.id))
      .innerJoin(services, eq(applications.serviceId, services.id))
      .innerJoin(departments, eq(services.departmentId, departments.id))
      .innerJoin(users, eq(applications.citizenUserId, users.id))
      .where(and(...allAssignedDeptAppConditions))
      .orderBy(desc(applications.createdAt))
      .limit(200);

    // Filter displayed applications if a specific assigned department filter was requested
    const officeApps = requestedDeptId
      ? allAssignedOfficeApps.filter((a) => a.department.id === requestedDeptId)
      : allAssignedOfficeApps;

    const appIds = officeApps.map((a) => a.application.id);
    const appDocs =
      appIds.length > 0
        ? await db
            .select()
            .from(uploadedDocuments)
            .where(and(inArray(uploadedDocuments.applicationId, appIds), eq(uploadedDocuments.isDeleted, false)))
        : [];

    // Load services belonging to each assigned department
    const assignedDeptServices =
      assignedDepartmentIds.length > 0
        ? await db
            .select({
              id: services.id,
              departmentId: services.departmentId,
              code: services.code,
              nameEn: services.nameEn,
              nameKn: services.nameKn,
              estimatedMinutes: services.estimatedMinutes,
              feeInr: services.feeInr,
            })
            .from(services)
            .where(and(inArray(services.departmentId, assignedDepartmentIds), eq(services.isActive, true)))
            .orderBy(asc(services.nameEn))
        : [];

    // Resolve assigned officer names & priority approver names for department applications
    const assignedOfficerIds = Array.from(
      new Set(
        officeApps
          .flatMap((a) => [a.application.assignedEmployeeId, a.application.priorityApprovedBy])
          .filter((id): id is number => typeof id === 'number')
      )
    );
    const assignedOfficerNameMap = new Map<number, string>();
    if (assignedOfficerIds.length > 0) {
      const assignedUsers = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, assignedOfficerIds));
      for (const u of assignedUsers) assignedOfficerNameMap.set(u.id, u.fullName);
    }

    // Resolve available citizen reward points for applications in officer's assigned departments
    const appCitizenIds = Array.from(new Set(officeApps.map((a) => a.citizen.id)));
    const citizenPointsMap = new Map<number, number>();
    if (appCitizenIds.length > 0) {
      const cProfiles = await db
        .select({
          userId: citizenProfiles.userId,
          totalRewardPoints: citizenProfiles.totalRewardPoints,
        })
        .from(citizenProfiles)
        .where(inArray(citizenProfiles.userId, appCitizenIds));
      for (const cp of cProfiles) citizenPointsMap.set(cp.userId, Math.max(0, Number(cp.totalRewardPoints || 0)));
    }

    const rewardPriorityConfig = await getRewardPriorityConfig();

    // Sort active applications by priority level (First > Second > Normal), then oldest first for fair FIFO within tier
    const sortedOfficeApps = [...officeApps].sort((a, b) => {
      const aActive = isEligibleApplicationStatus(a.application.status) ? 1 : 0;
      const bActive = isEligibleApplicationStatus(b.application.status) ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      const rankDiff = priorityLevelRank(b.application.priorityLevel) - priorityLevelRank(a.application.priorityLevel);
      if (rankDiff !== 0) return rankDiff;
      return new Date(b.application.createdAt).getTime() - new Date(a.application.createdAt).getTime();
    });

    // Fetch live workload limit & personal workload metrics (including per-department breakdown)
    const [freshEmpProfile] = await db
      .select({ workloadLimit: employeeProfiles.workloadLimit })
      .from(employeeProfiles)
      .where(eq(employeeProfiles.userId, user.id))
      .limit(1);
    const effectiveWorkloadLimit = freshEmpProfile?.workloadLimit ?? 15;
    const myAssignedApps = await fetchAssignedApplicationsForOfficers([user.id]);
    const baseWorkload = computeOfficerWorkloadFromRows(
      user.id,
      effectiveWorkloadLimit,
      myAssignedApps,
      assignedDepartmentsList
    );
    const unassignedDepartmentEligibleCount = allAssignedOfficeApps.filter(
      (a) => a.application.assignedEmployeeId === null && isEligibleApplicationStatus(a.application.status)
    ).length;

    // Build enriched per-department portfolio (services + separate workload metrics per department)
    const assignedDepartmentsWithMetrics = assignedDepartmentsList.map((d) => {
      const deptApps = allAssignedOfficeApps.filter((a) => a.department.id === d.departmentId);
      const deptWorkload = baseWorkload.departmentBreakdown.find((b) => b.departmentId === d.departmentId);
      const deptServices = assignedDeptServices
        .filter((s) => s.departmentId === d.departmentId)
        .map((s) => {
          const svcApps = deptApps.filter((a) => a.service.id === s.id);
          return {
            ...s,
            totalApplications: svcApps.length,
            myAssignedApplications: svcApps.filter((a) => a.application.assignedEmployeeId === user.id).length,
            pendingApplications: svcApps.filter((a) => isEligibleApplicationStatus(a.application.status)).length,
          };
        });
      return {
        ...d,
        services: deptServices,
        workload: {
          totalAssigned: deptWorkload?.totalAssigned ?? 0,
          pendingCount: deptWorkload?.pendingCount ?? 0,
          inProgressCount: deptWorkload?.inProgressCount ?? 0,
          completedCount: deptWorkload?.completedCount ?? 0,
          activeWorkload: deptWorkload?.activeWorkload ?? 0,
          unassignedEligibleCount: deptApps.filter(
            (a) => a.application.assignedEmployeeId === null && isEligibleApplicationStatus(a.application.status)
          ).length,
          totalDepartmentApplications: deptApps.length,
        },
      };
    });

    // Fetch recent department assignment history for this officer
    const rawDeptAssignHistory = await db
      .select({
        id: employeeDepartmentHistory.id,
        departmentId: employeeDepartmentHistory.departmentId,
        departmentNameEn: departments.nameEn,
        departmentCode: departments.code,
        action: employeeDepartmentHistory.action,
        reason: employeeDepartmentHistory.reason,
        actorUserId: employeeDepartmentHistory.actorUserId,
        createdAt: employeeDepartmentHistory.createdAt,
      })
      .from(employeeDepartmentHistory)
      .innerJoin(departments, eq(employeeDepartmentHistory.departmentId, departments.id))
      .where(eq(employeeDepartmentHistory.employeeUserId, user.id))
      .orderBy(desc(employeeDepartmentHistory.createdAt))
      .limit(20);

    // Fetch recent assignment history involving this officer
    const rawAssignHistory = await db
      .select({
        id: applicationAssignmentHistory.id,
        applicationId: applicationAssignmentHistory.applicationId,
        applicationNumber: applications.applicationNumber,
        serviceNameEn: services.nameEn,
        departmentNameEn: departments.nameEn,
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
      .innerJoin(services, eq(applicationAssignmentHistory.serviceId, services.id))
      .innerJoin(departments, eq(applicationAssignmentHistory.departmentId, departments.id))
      .where(
        or(
          eq(applicationAssignmentHistory.toEmployeeId, user.id),
          eq(applicationAssignmentHistory.fromEmployeeId, user.id)
        )
      )
      .orderBy(desc(applicationAssignmentHistory.createdAt))
      .limit(25);

    const histUserIds = Array.from(
      new Set(
        rawAssignHistory
          .flatMap((h) => [h.fromEmployeeId, h.toEmployeeId, h.assignedByUserId])
          .filter((id): id is number => typeof id === 'number')
      )
    );
    const histUserMap = new Map<number, string>();
    if (histUserIds.length > 0) {
      const hUsers = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, histUserIds));
      for (const u of hUsers) histUserMap.set(u.id, u.fullName);
    }
    const assignmentHistory = rawAssignHistory.map((h) => ({
      ...h,
      fromEmployeeName: h.fromEmployeeId ? histUserMap.get(h.fromEmployeeId) || `Officer #${h.fromEmployeeId}` : null,
      toEmployeeName: histUserMap.get(h.toEmployeeId) || `Officer #${h.toEmployeeId}`,
      assignedByName: histUserMap.get(h.assignedByUserId) || `Admin #${h.assignedByUserId}`,
    }));

    const officeComplaints = await db
      .select({
        complaint: civicComplaints,
        citizen: {
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          mobile: users.mobile,
        },
        districtName: districts.nameEn,
        talukName: taluks.nameEn,
      })
      .from(civicComplaints)
      .innerJoin(users, eq(civicComplaints.citizenUserId, users.id))
      .innerJoin(districts, eq(civicComplaints.districtId, districts.id))
      .innerJoin(taluks, eq(civicComplaints.talukId, taluks.id))
      .where(
        office
          ? or(eq(civicComplaints.officeId, office.id), eq(civicComplaints.districtId, office.districtId))
          : sql`true`
      )
      .orderBy(desc(civicComplaints.createdAt))
      .limit(50);

    const compIds = officeComplaints.map((c) => c.complaint.id);
    const compImgs =
      compIds.length > 0
        ? await db.select().from(complaintImages).where(inArray(complaintImages.complaintId, compIds))
        : [];

    const devices = await db
      .select({
        id: iotDevices.id,
        deviceCode: iotDevices.deviceCode,
        name: iotDevices.name,
        mode: iotDevices.mode,
        status: iotDevices.status,
        lastTokenDisplayed: iotDevices.lastTokenDisplayed,
        lastCounterDisplayed: iotDevices.lastCounterDisplayed,
        lastAnnouncementText: iotDevices.lastAnnouncementText,
        lastHeartbeatAt: iotDevices.lastHeartbeatAt,
      })
      .from(iotDevices)
      .where(eq(iotDevices.officeId, officeId));

    const completedTokens = todayTokens.filter((t) => t.token.status === 'completed');
    const durations = completedTokens
      .map((t) => {
        const start = t.token.startedAt || t.token.calledAt;
        if (!start || !t.token.completedAt) return null;
        return Math.max(1, Math.round((new Date(t.token.completedAt).getTime() - new Date(start).getTime()) / 60000));
      })
      .filter((v): v is number => v !== null);

    const totalServiceMinutes = durations.reduce((a, b) => a + b, 0);
    const avgServiceMinutes =
      durations.length > 0 ? Math.round(totalServiceMinutes / durations.length) : 0;
    const serviceEfficiency =
      todayTokens.length > 0 ? Math.round((completedTokens.length / todayTokens.length) * 100) : null;

    // Real 7-day historical trend for Service Trend chart (scoped to assigned office & department)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    const sevenDaysAgoStr = sevenDaysAgo.toISOString().slice(0, 10);
    const trendConditions = [
      eq(tokens.officeId, officeId),
      gte(tokens.tokenDate, sevenDaysAgoStr),
    ];
    if (activeDepartmentIds.length > 0) {
      trendConditions.push(inArray(tokens.departmentId, activeDepartmentIds));
    }
    const recentTokens = await db
      .select({
        tokenDate: tokens.tokenDate,
        status: tokens.status,
      })
      .from(tokens)
      .where(and(...trendConditions));

    const dateBuckets: Array<{ date: string; label: string; appointments: number; served: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      const dayRows = recentTokens.filter((r) => r.tokenDate === iso);
      dateBuckets.push({
        date: iso,
        label,
        appointments: dayRows.length,
        served: dayRows.filter((r) => r.status === 'completed').length,
      });
    }

    // Also compute today's slot-based hourly trend from actual todayTokens
    const hourLabels = ['9 AM', '10 AM', '11 AM', '12 PM', '1 PM', '2 PM', '3 PM', '4 PM'];
    const hourlyTrend = hourLabels.map((label, idx) => {
      const hour24 = 9 + idx;
      const matching = todayTokens.filter((row) => {
        const rep = (row.appointment.reportingTime || '').trim();
        const match12 = rep.match(/^(\d{1,2}):\d{2}\s*(AM|PM)?/i);
        if (match12) {
          let h = Number(match12[1]);
          const meridiem = (match12[2] || '').toUpperCase();
          if (meridiem === 'PM' && h < 12) h += 12;
          if (meridiem === 'AM' && h === 12) h = 0;
          return h === hour24;
        }
        return false;
      });
      return {
        label,
        appointments: matching.length,
        served: matching.filter((m) => m.token.status === 'completed').length,
      };
    });

    const officerNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(25);

    const availablePaths = await getAvailableStoredPaths([
      ...appDocs.map((d) => ({ storedPath: d.storedPath, category: 'documents' as const })),
      ...compImgs.map((img) => ({ storedPath: img.storedPath, category: 'complaints' as const })),
    ]);

    const docVerifierIds = Array.from(
      new Set(
        appDocs
          .map((d) => d.verifiedBy)
          .filter((id): id is number => typeof id === 'number')
      )
    );
    const docVerifierNameMap = new Map<number, string>();
    if (docVerifierIds.length > 0) {
      const vUsers = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, docVerifierIds));
      for (const u of vUsers) docVerifierNameMap.set(u.id, u.fullName);
    }

    const appDocsWithAvail = appDocs.map((d) => {
      const hasManualVerifier = typeof d.verifiedBy === 'number';
      const normalizedStatus =
        d.verificationStatus === 'verified' && !hasManualVerifier
          ? 'pending'
          : d.verificationStatus;
      const sanitizedRemarks =
        d.remarks && /automated verification/i.test(d.remarks)
          ? null
          : d.remarks;
      return {
        ...d,
        verificationStatus: normalizedStatus,
        remarks: sanitizedRemarks,
        verifiedByName: hasManualVerifier ? docVerifierNameMap.get(d.verifiedBy!) || null : null,
        fileAvailable: availablePaths.has(d.storedPath),
      };
    });
    const compImgsWithAvail = compImgs.map((img) => ({
      ...img,
      fileAvailable: availablePaths.has(img.storedPath),
    }));

    res.json({
      today: todayStr,
      employee: {
        id: user.id,
        fullName: user.fullName,
        employeeCode: user.employeeProfile?.employeeCode || 'ADMIN-VIEW',
        designation: user.employeeProfile?.designation || 'Municipal Officer',
        counterNumber,
        canApproveComplaints: user.employeeProfile?.canApproveComplaints ?? true,
        canTransferTokens: user.employeeProfile?.canTransferTokens ?? true,
        workloadLimit: effectiveWorkloadLimit,
        assignedDepartmentIds,
      },
      office,
      department: dept,
      assignedDepartments: assignedDepartmentsWithMetrics,
      departmentAssignmentHistory: rawDeptAssignHistory,
      stats: {
        todayAppointments: todayTokens.length,
        activeTokens: todayTokens.filter((t) => ['waiting', 'confirmed', 'booked', 'serving'].includes(t.token.status)).length,
        pendingApplications: officeApps.filter((a) => ['submitted', 'under_review', 'missing_documents'].includes(a.application.status)).length,
        completedServices: completedTokens.length,
        avgServiceMinutes,
        totalServiceMinutes,
        serviceEfficiency,
      },
      workloadSummary: {
        ...baseWorkload,
        unassignedDepartmentEligibleCount,
      },
      assignmentHistory,
      serviceTrend: {
        daily: dateBuckets,
        hourly: hourlyTrend,
      },
      notifications: officerNotifications,
      unreadNotificationCount: officerNotifications.filter((n) => !n.isRead).length,
      queue: todayTokens.map((t) => ({
        ...t.token,
        reportingTime: t.appointment.reportingTime,
        appointmentCode: t.appointment.appointmentCode,
        priorityApplied: t.appointment.priorityApplied,
        citizen: t.citizen,
        service: t.service,
        department: t.department,
      })),
      applications: sortedOfficeApps.map((a) => ({
        ...a.application,
        appointmentCode: a.appointment.appointmentCode,
        appointmentDate: a.appointment.appointmentDate,
        tokenNumber: a.token?.tokenNumber || a.appointment.appointmentCode,
        tokenStatus: a.token?.status || 'waiting',
        serviceId: a.service.id,
        serviceNameEn: a.service.nameEn,
        serviceNameKn: a.service.nameKn,
        departmentId: a.department.id,
        departmentCode: a.department.code,
        departmentNameEn: a.department.nameEn,
        departmentNameKn: a.department.nameKn,
        assignedEmployeeName: a.application.assignedEmployeeId
          ? assignedOfficerNameMap.get(a.application.assignedEmployeeId) || `Officer #${a.application.assignedEmployeeId}`
          : null,
        priorityApprovedByName: a.application.priorityApprovedBy
          ? assignedOfficerNameMap.get(a.application.priorityApprovedBy) || `Staff #${a.application.priorityApprovedBy}`
          : null,
        citizenRewardPoints: citizenPointsMap.get(a.citizen.id) ?? 0,
        citizen: a.citizen,
        documents: appDocsWithAvail.filter((d) => d.applicationId === a.application.id),
      })),
      rewardPriorityConfig,
      complaints: officeComplaints.map((c) => ({
        ...c.complaint,
        rewardStatus: resolveComplaintRewardStatus(c.complaint),
        citizen: c.citizen,
        districtName: c.districtName,
        talukName: c.talukName,
        images: compImgsWithAvail.filter((img) => img.complaintId === c.complaint.id),
      })),
      iotDevices: devices,
      messagingConfig: await getDetailedSmsConfigStatus(),
    });
  } catch (err) {
    console.error('Employee overview error:', err);
    res.status(500).json({ error: 'Unable to load employee dashboard.' });
  }
});

// Concurrency-safe Call Next Token (PostgreSQL row lock FOR UPDATE SKIP LOCKED)
router.post('/queue/call-next', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const officeId = user.role === 'employee' ? user.employeeProfile?.officeId : Number(req.body.officeId);
    const requestedDeptId = req.body.departmentId ? Number(req.body.departmentId) : null;
    let allowedDepartmentIds: number[] = [];
    if (user.role === 'employee') {
      if (!user.employeeProfile) {
        return res.status(403).json({ error: 'Municipal Officer profile assignment is required.' });
      }
      const assignedIds = getOfficerAssignedDepartmentIds(user);
      if (requestedDeptId) {
        if (!assignedIds.includes(requestedDeptId)) {
          return res.status(403).json({
            error: 'Access denied. You can only call tokens for departments assigned to you.',
          });
        }
        allowedDepartmentIds = [requestedDeptId];
      } else {
        allowedDepartmentIds = assignedIds;
      }
    } else if (requestedDeptId) {
      allowedDepartmentIds = [requestedDeptId];
    }

    const counterNumber = user.employeeProfile?.counterNumber || String(req.body.counterNumber || 'Counter 1');
    const todayStr = new Date().toISOString().slice(0, 10);

    if (!officeId) {
      return res.status(400).json({ error: 'Assigned municipal office is required.' });
    }

    const calledResult = await db.transaction(async (tx) => {
      const conditions = [
        eq(tokens.officeId, officeId),
        eq(tokens.tokenDate, todayStr),
        inArray(tokens.status, ['waiting', 'confirmed', 'booked']),
        or(isNull(tokens.counterNumber), eq(tokens.counterNumber, counterNumber)),
      ];
      if (allowedDepartmentIds.length > 0) {
        conditions.push(inArray(tokens.departmentId, allowedDepartmentIds));
      }

      // Row-level lock prevents two counters from claiming the same token concurrently
      const [nextToken] = await tx
        .select()
        .from(tokens)
        .where(and(...conditions))
        .orderBy(desc(tokens.priorityScore), asc(tokens.queueOrder))
        .limit(1)
        .for('update', { skipLocked: true });

      if (!nextToken) {
        return null;
      }

      const [updated] = await tx
        .update(tokens)
        .set({
          status: 'serving',
          assignedEmployeeId: user.id,
          counterNumber,
          calledAt: new Date(),
        })
        .where(eq(tokens.id, nextToken.id))
        .returning();

      await tx.insert(queueTransactions).values({
        tokenId: updated.id,
        actorUserId: user.id,
        fromStatus: nextToken.status,
        toStatus: 'serving',
        counterNumber,
        notes: `Called to ${counterNumber} by ${user.fullName}`,
      });

      const announcementText = `Token number ${updated.tokenNumber}, please proceed to ${counterNumber}.`;
      await tx
        .update(iotDevices)
        .set({
          lastTokenDisplayed: updated.tokenNumber,
          lastCounterDisplayed: counterNumber,
          lastAnnouncementText: announcementText,
          lastHeartbeatAt: new Date(),
        })
        .where(
          and(
            eq(iotDevices.officeId, officeId),
            or(isNull(iotDevices.departmentId), eq(iotDevices.departmentId, updated.departmentId))
          )
        );

      return updated;
    });

    if (!calledResult) {
      return res.status(404).json({ error: 'No waiting tokens left in queue for today.' });
    }

    const [[svc], [officeRow], [citizenRow]] = await Promise.all([
      db.select().from(services).where(eq(services.id, calledResult.serviceId)).limit(1),
      db.select().from(municipalOffices).where(eq(municipalOffices.id, officeId)).limit(1),
      db.select().from(users).where(eq(users.id, calledResult.citizenUserId)).limit(1),
    ]);
    const announcementEn = `Token number ${calledResult.tokenNumber}, please proceed to ${counterNumber}.`;
    const announcementKn = `ಟೋಕನ್ ಸಂಖ್ಯೆ ${calledResult.tokenNumber}, ದಯವಿಟ್ಟು ${counterNumber} ಗೆ ಬನ್ನಿ.`;

    const officeName = officeRow?.nameEn || 'Municipal Office';
    const serviceName = svc?.nameEn || 'Municipal Service';
    const arrivalSmsText = buildTokenArrivalSmsMessage({
      tokenNumber: calledResult.tokenNumber,
      officeName,
      counterNumber,
      serviceName,
    });

    const smsResult = await sendCitizenSmsAndInAppNotification({
      userId: calledResult.citizenUserId,
      mobile: citizenRow?.mobile,
      title: `Now Serving Your Token: ${calledResult.tokenNumber}`,
      inAppMessage: arrivalSmsText,
      smsMessage: arrivalSmsText,
      type: 'queue',
      dedupeKeyBase: `queue_called:${calledResult.id}`,
      templateVars: {
        var1: calledResult.tokenNumber,
        var2: officeName,
        var3: formatCounterLabel(counterNumber),
        var4: serviceName,
      },
      respectConsent: true,
      respectAutoSendToggle: true,
    });

    // Notify waiting citizens in the same queue (queue moving, approaching, and next alerts + auto SMS)
    const progression = await notifyQueueProgression({
      officeId,
      departmentId: calledResult.departmentId,
      tokenDate: calledResult.tokenDate,
      currentlyServingToken: calledResult.tokenNumber,
    });

    await createTokenApproachingReminder({
      citizenUserId: calledResult.citizenUserId,
      tokenId: calledResult.id,
      tokenNumber: calledResult.tokenNumber,
      officeNameEn: officeName,
      officeNameKn: officeRow?.nameKn,
      serviceNameEn: serviceName,
      serviceNameKn: svc?.nameKn,
      position: 0,
      counterNumber,
      skipExternalChannels: true,
    }).catch((e) => console.warn('Token called reminder hook skipped:', e));

    const [deptRow] = await db
      .select({ nameEn: departments.nameEn, nameKn: departments.nameKn })
      .from(departments)
      .where(eq(departments.id, calledResult.departmentId))
      .limit(1);

    emitTokenCalled(officeId, calledResult.citizenUserId, {
      tokenId: calledResult.id,
      tokenNumber: calledResult.tokenNumber,
      counterNumber,
      departmentNameEn: deptRow?.nameEn || '',
      departmentNameKn: deptRow?.nameKn || '',
      serviceNameEn: svc?.nameEn || '',
      serviceNameKn: svc?.nameKn || '',
      announcementEn,
      announcementKn,
      calledAt: calledResult.calledAt,
      active: true,
      shouldAnnounce: true,
    });
    emitQueueUpdate(officeId, { event: 'token_called', tokenId: calledResult.id });

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'TOKEN_CALLED',
      entityType: 'tokens',
      entityId: calledResult.id,
      details: {
        tokenNumber: calledResult.tokenNumber,
        counterNumber,
        smsStatus: smsResult.smsStatus,
        smsProvider: smsResult.smsProvider,
        smsRequestId: smsResult.smsRequestId,
        queueNotificationsSent: progression.notifiedCount,
      },
      ipAddress: req.ip,
    });

    res.json({
      token: calledResult,
      announcementEn,
      announcementKn,
      smsNotification: {
        status: smsResult.smsStatus,
        detail: smsResult.smsDetail,
        provider: smsResult.smsProvider,
        requestId: smsResult.smsRequestId,
        duplicate: smsResult.duplicate,
        recipientMobileMasked: maskIndianMobile(citizenRow?.mobile),
        message: arrivalSmsText,
      },
      queueNotifications: progression,
    });
  } catch (err) {
    console.error('Call next token error:', err);
    res.status(500).json({ error: 'Failed to call next token.' });
  }
});

// Queue Actions: recall | start_service | complete | skip | transfer
router.post('/queue/:tokenId/action', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const tokenId = Number(req.params.tokenId);
    const { action, targetCounter, targetDepartmentId, notes } = req.body as {
      action?: 'recall' | 'start_service' | 'complete' | 'skip' | 'transfer';
      targetCounter?: string;
      targetDepartmentId?: number;
      notes?: string;
    };

    const [tok] = await db.select().from(tokens).where(eq(tokens.id, tokenId)).limit(1);
    if (!tok) return res.status(404).json({ error: 'Token not found.' });

    if (user.role === 'employee') {
      if (!user.employeeProfile) {
        return res.status(403).json({ error: 'Municipal Officer profile assignment is required.' });
      }
      if (
        tok.officeId !== user.employeeProfile.officeId ||
        !officerHasDepartmentAccess(user, tok.departmentId)
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only process queue tokens for their assigned municipal office and departments.',
        });
      }
    }

    const counter = tok.counterNumber || user.employeeProfile?.counterNumber || 'Counter 1';

    if (action === 'recall') {
      const recallResult = await db.transaction(async (tx) => {
        // Lock the target token row to prevent concurrent / duplicate recall operations
        const [lockedTok] = await tx
          .select()
          .from(tokens)
          .where(eq(tokens.id, tokenId))
          .limit(1)
          .for('update');

        if (!lockedTok) {
          return { ok: false, errorStatus: 404, error: 'Token not found.' } as const;
        }

        if (lockedTok.status === 'completed') {
          return {
            ok: false,
            errorStatus: 409,
            error: 'This token is already completed and cannot be recalled.',
          } as const;
        }

        if (lockedTok.status === 'cancelled') {
          return {
            ok: false,
            errorStatus: 409,
            error: 'Cancelled tokens cannot be recalled.',
          } as const;
        }

        if (lockedTok.status === 'serving') {
          return {
            ok: false,
            errorStatus: 409,
            error: 'Duplicate recall prevented: this token has already been recalled and is currently serving.',
          } as const;
        }

        if (lockedTok.status !== 'skipped') {
          return {
            ok: false,
            errorStatus: 409,
            error: `Only skipped tokens can be recalled. Current token status is "${lockedTok.status}".`,
          } as const;
        }

        // Ensure another token is not already actively serving at the same counter
        const [activeAtCounter] = await tx
          .select({ id: tokens.id, tokenNumber: tokens.tokenNumber })
          .from(tokens)
          .where(
            and(
              eq(tokens.officeId, lockedTok.officeId),
              eq(tokens.tokenDate, lockedTok.tokenDate),
              eq(tokens.counterNumber, counter),
              eq(tokens.status, 'serving'),
              ne(tokens.id, lockedTok.id)
            )
          )
          .limit(1)
          .for('update');

        if (activeAtCounter) {
          return {
            ok: false,
            errorStatus: 409,
            error: `Complete or skip currently serving token ${activeAtCounter.tokenNumber} before recalling a skipped token.`,
          } as const;
        }

        const [recalled] = await tx
          .update(tokens)
          .set({
            status: 'serving',
            assignedEmployeeId: user.id,
            counterNumber: counter,
            calledAt: new Date(),
          })
          .where(eq(tokens.id, lockedTok.id))
          .returning();

        await tx.insert(queueTransactions).values({
          tokenId: recalled.id,
          actorUserId: user.id,
          fromStatus: 'skipped',
          toStatus: 'serving',
          counterNumber: counter,
          notes: notes || 'Eligible skipped token recalled to counter via speaker and OLED',
        });

        const announcementText = `Recall notice: Token number ${recalled.tokenNumber}, please report to ${counter}.`;
        await tx
          .update(iotDevices)
          .set({
            lastTokenDisplayed: recalled.tokenNumber,
            lastCounterDisplayed: counter,
            lastAnnouncementText: announcementText,
            lastHeartbeatAt: new Date(),
          })
          .where(
            and(
              eq(iotDevices.officeId, recalled.officeId),
              or(isNull(iotDevices.departmentId), eq(iotDevices.departmentId, recalled.departmentId))
            )
          );

        return { ok: true, recalled } as const;
      });

      if (!recallResult.ok) {
        return res.status(recallResult.errorStatus).json({ error: recallResult.error });
      }

      const recalledTok = recallResult.recalled;
      const [[recallSvc], [recallOffice], [recallCitizen]] = await Promise.all([
        db.select().from(services).where(eq(services.id, recalledTok.serviceId)).limit(1),
        db.select().from(municipalOffices).where(eq(municipalOffices.id, recalledTok.officeId)).limit(1),
        db.select().from(users).where(eq(users.id, recalledTok.citizenUserId)).limit(1),
      ]);
      const announcementEn = `Recall notice: Token number ${recalledTok.tokenNumber}, please report to ${counter}.`;
      const announcementKn = `ಮರು ಘೋಷಣೆ: ಟೋಕನ್ ಸಂಖ್ಯೆ ${recalledTok.tokenNumber}, ದಯವಿಟ್ಟು ${counter} ಗೆ ಬನ್ನಿ.`;

      const recallOfficeName = recallOffice?.nameEn || 'Municipal Office';
      const recallServiceName = recallSvc?.nameEn || 'Municipal Service';
      const recallSmsText = buildTokenRecallSmsMessage({
        tokenNumber: recalledTok.tokenNumber,
        officeName: recallOfficeName,
        counterNumber: counter,
        serviceName: recallServiceName,
      });
      const recallMinuteBucket = Math.floor(Date.now() / 60_000);

      const recallSmsResult = await sendCitizenSmsAndInAppNotification({
        userId: recalledTok.citizenUserId,
        mobile: recallCitizen?.mobile,
        title: `Token ${recalledTok.tokenNumber} Recalled`,
        inAppMessage: recallSmsText,
        smsMessage: recallSmsText,
        type: 'queue',
        dedupeKeyBase: `queue_recall:${recalledTok.id}:${recallMinuteBucket}`,
        templateVars: {
          var1: recalledTok.tokenNumber,
          var2: recallOfficeName,
          var3: formatCounterLabel(counter),
          var4: recallServiceName,
        },
        respectConsent: true,
        respectAutoSendToggle: true,
      });

      const [recallDept] = await db
        .select({ nameEn: departments.nameEn, nameKn: departments.nameKn })
        .from(departments)
        .where(eq(departments.id, recalledTok.departmentId))
        .limit(1);

      emitTokenCalled(recalledTok.officeId, recalledTok.citizenUserId, {
        tokenId: recalledTok.id,
        tokenNumber: recalledTok.tokenNumber,
        counterNumber: counter,
        departmentNameEn: recallDept?.nameEn || '',
        departmentNameKn: recallDept?.nameKn || '',
        serviceNameEn: recallSvc?.nameEn || '',
        serviceNameKn: recallSvc?.nameKn || '',
        calledAt: recalledTok.calledAt,
        isRecall: true,
        active: true,
        shouldAnnounce: true,
        announcementEn,
        announcementKn,
      });
      emitQueueUpdate(recalledTok.officeId, { event: 'token_recalled', tokenId: recalledTok.id });

      await logAudit({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'TOKEN_RECALLED',
        entityType: 'tokens',
        entityId: recalledTok.id,
        details: {
          tokenNumber: recalledTok.tokenNumber,
          fromStatus: 'skipped',
          toStatus: 'serving',
          counterNumber: counter,
          smsStatus: recallSmsResult.smsStatus,
          smsProvider: recallSmsResult.smsProvider,
          smsRequestId: recallSmsResult.smsRequestId,
        },
        ipAddress: req.ip,
      });

      return res.json({
        token: recalledTok,
        announcementEn,
        announcementKn,
        smsNotification: {
          status: recallSmsResult.smsStatus,
          detail: recallSmsResult.smsDetail,
          provider: recallSmsResult.smsProvider,
          requestId: recallSmsResult.smsRequestId,
          duplicate: recallSmsResult.duplicate,
          recipientMobileMasked: maskIndianMobile(recallCitizen?.mobile),
          message: recallSmsText,
        },
      });
    }

    if (action === 'start_service') {
      if (tok.status === 'completed' || tok.status === 'cancelled') {
        return res.status(409).json({ error: `Cannot start service for a ${tok.status} token.` });
      }
      const [updated] = await db
        .update(tokens)
        .set({
          status: 'serving',
          assignedEmployeeId: user.id,
          counterNumber: counter,
          startedAt: new Date(),
          calledAt: tok.calledAt || new Date(),
        })
        .where(eq(tokens.id, tok.id))
        .returning();

      await db.insert(queueTransactions).values({
        tokenId: tok.id,
        actorUserId: user.id,
        fromStatus: tok.status,
        toStatus: 'serving',
        counterNumber: counter,
        notes: 'Service counter processing started',
      });

      emitQueueUpdate(tok.officeId, { event: 'service_started', tokenId: tok.id });
      return res.json({ token: updated });
    }

    if (action === 'complete') {
      const completeResult = await db.transaction(async (tx) => {
        const [lockedTok] = await tx
          .select()
          .from(tokens)
          .where(eq(tokens.id, tok.id))
          .limit(1)
          .for('update');

        if (!lockedTok) {
          return { ok: false, errorStatus: 404, error: 'Token not found.' } as const;
        }
        if (lockedTok.status === 'completed') {
          return {
            ok: false,
            errorStatus: 409,
            error: 'This token is already completed and cannot be recalled.',
          } as const;
        }
        if (lockedTok.status === 'cancelled') {
          return { ok: false, errorStatus: 409, error: 'Cancelled tokens cannot be completed.' } as const;
        }

        // 1. Mark current token completed in PostgreSQL
        const [resTok] = await tx
          .update(tokens)
          .set({ status: 'completed', completedAt: new Date() })
          .where(eq(tokens.id, lockedTok.id))
          .returning();

        await tx
          .update(appointments)
          .set({ status: 'completed' })
          .where(eq(appointments.id, lockedTok.appointmentId));

        await tx.insert(queueTransactions).values({
          tokenId: lockedTok.id,
          actorUserId: user.id,
          fromStatus: lockedTok.status,
          toStatus: 'completed',
          counterNumber: counter,
          notes: notes || 'Service completed at counter',
        });

        // 2. Ensure this counter doesn't already have another serving token before auto-advancing
        const [alreadyServingAtCounter] = await tx
          .select({ id: tokens.id })
          .from(tokens)
          .where(
            and(
              eq(tokens.officeId, lockedTok.officeId),
              eq(tokens.departmentId, lockedTok.departmentId),
              eq(tokens.tokenDate, lockedTok.tokenDate),
              eq(tokens.counterNumber, counter),
              eq(tokens.status, 'serving'),
              ne(tokens.id, lockedTok.id)
            )
          )
          .limit(1);

        // 3. Atomically select the next eligible waiting token from the SAME office, department, date, and counter (or unassigned counter)
        let nextServing: typeof resTok | null = null;
        if (!alreadyServingAtCounter) {
          const [nextCandidate] = await tx
            .select()
            .from(tokens)
            .where(
              and(
                eq(tokens.officeId, lockedTok.officeId),
                eq(tokens.departmentId, lockedTok.departmentId),
                eq(tokens.tokenDate, lockedTok.tokenDate),
                ne(tokens.id, lockedTok.id),
                inArray(tokens.status, ['waiting', 'confirmed', 'booked']),
                or(isNull(tokens.counterNumber), eq(tokens.counterNumber, counter))
              )
            )
            .orderBy(desc(tokens.priorityScore), asc(tokens.queueOrder))
            .limit(1)
            .for('update', { skipLocked: true });

          if (nextCandidate) {
            const [promoted] = await tx
              .update(tokens)
              .set({
                status: 'serving',
                assignedEmployeeId: user.id,
                counterNumber: counter,
                calledAt: new Date(),
              })
              .where(eq(tokens.id, nextCandidate.id))
              .returning();

            await tx.insert(queueTransactions).values({
              tokenId: promoted.id,
              actorUserId: user.id,
              fromStatus: nextCandidate.status,
              toStatus: 'serving',
              counterNumber: counter,
              notes: `Automatically called to ${counter} after completing ${lockedTok.tokenNumber}`,
            });

            nextServing = promoted;
          }
        }

        // 4. Update ESP32 OLED devices for this office & department (NEVER send completed token again)
        const iotScope = and(
          eq(iotDevices.officeId, lockedTok.officeId),
          or(isNull(iotDevices.departmentId), eq(iotDevices.departmentId, lockedTok.departmentId))
        );

        let fallbackActiveServing: typeof resTok | null = null;
        if (nextServing) {
          const nextAnnouncementText = `Token number ${nextServing.tokenNumber}, please proceed to ${counter}.`;
          await tx
            .update(iotDevices)
            .set({
              lastTokenDisplayed: nextServing.tokenNumber,
              lastCounterDisplayed: counter,
              lastAnnouncementText: nextAnnouncementText,
              lastHeartbeatAt: new Date(),
            })
            .where(iotScope);
        } else {
          // Check if another active serving token still exists at another counter in this office
          const [otherServing] = await tx
            .select()
            .from(tokens)
            .where(
              and(
                eq(tokens.officeId, lockedTok.officeId),
                eq(tokens.tokenDate, lockedTok.tokenDate),
                eq(tokens.status, 'serving'),
                ne(tokens.id, lockedTok.id)
              )
            )
            .orderBy(desc(tokens.calledAt))
            .limit(1);

          fallbackActiveServing = otherServing || null;

          await tx
            .update(iotDevices)
            .set({
              lastTokenDisplayed: otherServing ? otherServing.tokenNumber : 'No Active Token',
              lastCounterDisplayed: otherServing ? otherServing.counterNumber || 'Counter 1' : '--',
              lastAnnouncementText: otherServing
                ? `Token number ${otherServing.tokenNumber}, please proceed to ${otherServing.counterNumber || 'Counter 1'}.`
                : '',
              lastHeartbeatAt: new Date(),
            })
            .where(iotScope);
        }

        return { ok: true, updated: resTok, nextToken: nextServing, fallbackActiveServing } as const;
      });

      if (!completeResult.ok) {
        return res.status(completeResult.errorStatus).json({ error: completeResult.error });
      }

      const updated = completeResult.updated;
      const nextToken = completeResult.nextToken;

      await createInAppNotification({
        userId: tok.citizenUserId,
        title: `Service Completed — Token ${tok.tokenNumber}`,
        message: `Your counter service for Token ${tok.tokenNumber} has been marked completed.`,
        type: 'queue',
      });

      if (nextToken) {
        const [[nextSvc], [officeRow], [nextCitizen]] = await Promise.all([
          db.select().from(services).where(eq(services.id, nextToken.serviceId)).limit(1),
          db.select().from(municipalOffices).where(eq(municipalOffices.id, nextToken.officeId)).limit(1),
          db.select().from(users).where(eq(users.id, nextToken.citizenUserId)).limit(1),
        ]);

        const announcementEn = `Token number ${nextToken.tokenNumber}, please proceed to ${counter}.`;
        const announcementKn = `ಟೋಕನ್ ಸಂಖ್ಯೆ ${nextToken.tokenNumber}, ದಯವಿಟ್ಟು ${counter} ಗೆ ಬನ್ನಿ.`;

        const nextOfficeName = officeRow?.nameEn || 'Municipal Office';
        const nextServiceName = nextSvc?.nameEn || 'Municipal Service';
        const nextArrivalSmsText = buildTokenArrivalSmsMessage({
          tokenNumber: nextToken.tokenNumber,
          officeName: nextOfficeName,
          counterNumber: counter,
          serviceName: nextServiceName,
        });

        const nextSmsResult = await sendCitizenSmsAndInAppNotification({
          userId: nextToken.citizenUserId,
          mobile: nextCitizen?.mobile,
          title: `Now Serving Your Token: ${nextToken.tokenNumber}`,
          inAppMessage: nextArrivalSmsText,
          smsMessage: nextArrivalSmsText,
          type: 'queue',
          dedupeKeyBase: `queue_called:${nextToken.id}`,
          templateVars: {
            var1: nextToken.tokenNumber,
            var2: nextOfficeName,
            var3: formatCounterLabel(counter),
            var4: nextServiceName,
          },
          respectConsent: true,
          respectAutoSendToggle: true,
        });

        await notifyQueueProgression({
          officeId: tok.officeId,
          departmentId: tok.departmentId,
          tokenDate: tok.tokenDate,
          currentlyServingToken: nextToken.tokenNumber,
        });

        // Broadcast ONLY the next waiting token to ESP32 OLED & speaker — NEVER the completed token
        emitTokenCalled(tok.officeId, nextToken.citizenUserId, {
          tokenId: nextToken.id,
          tokenNumber: nextToken.tokenNumber,
          counterNumber: counter,
          serviceNameEn: nextSvc?.nameEn || '',
          serviceNameKn: nextSvc?.nameKn || '',
          announcementEn,
          announcementKn,
          calledAt: nextToken.calledAt,
          active: true,
          shouldAnnounce: true,
          autoCalledAfterComplete: true,
        });
        emitQueueUpdate(tok.officeId, {
          event: 'token_completed_and_next_called',
          completedTokenId: tok.id,
          nextTokenId: nextToken.id,
          nextTokenNumber: nextToken.tokenNumber,
        });

        await logAudit({
          actorUserId: user.id,
          actorRole: user.role,
          action: 'TOKEN_COMPLETED',
          entityType: 'tokens',
          entityId: tok.id,
          details: {
            tokenNumber: tok.tokenNumber,
            counterNumber: counter,
            nextTokenId: nextToken.id,
            nextTokenNumber: nextToken.tokenNumber,
          },
          ipAddress: req.ip,
        });

        await logAudit({
          actorUserId: user.id,
          actorRole: user.role,
          action: 'TOKEN_AUTO_CALLED',
          entityType: 'tokens',
          entityId: nextToken.id,
          details: {
            tokenNumber: nextToken.tokenNumber,
            counterNumber: counter,
            previousCompletedToken: tok.tokenNumber,
            smsStatus: nextSmsResult.smsStatus,
            smsProvider: nextSmsResult.smsProvider,
            smsRequestId: nextSmsResult.smsRequestId,
          },
          ipAddress: req.ip,
        });

        return res.json({
          token: updated,
          completedToken: updated,
          nextToken,
          smsNotification: {
            status: nextSmsResult.smsStatus,
            detail: nextSmsResult.smsDetail,
            provider: nextSmsResult.smsProvider,
            requestId: nextSmsResult.smsRequestId,
            duplicate: nextSmsResult.duplicate,
            recipientMobileMasked: maskIndianMobile(nextCitizen?.mobile),
            message: nextArrivalSmsText,
          },
          esp32: {
            active: true,
            displayToken: nextToken.tokenNumber,
            counterNumber: counter,
            shouldAnnounce: true,
            announcementEn,
            announcementKn,
          },
          announcementEn,
          announcementKn,
          message: 'This token is already completed and cannot be recalled.',
        });
      }

      // No waiting token exists: OLED shows remaining active token (silent) or "No Active Token"
      await notifyQueueProgression({
        officeId: tok.officeId,
        departmentId: tok.departmentId,
        tokenDate: tok.tokenDate,
      });

      const fallbackServing = completeResult.fallbackActiveServing;
      emitIotDisplayUpdate(tok.officeId, {
        active: Boolean(fallbackServing),
        shouldAnnounce: false,
        tokenNumber: fallbackServing ? fallbackServing.tokenNumber : 'No Active Token',
        displayText: fallbackServing ? fallbackServing.tokenNumber : 'No Active Token',
        counterNumber: fallbackServing ? fallbackServing.counterNumber || 'Counter 1' : '--',
        announcementEn: '',
        announcementKn: '',
      });
      emitQueueUpdate(tok.officeId, {
        event: 'token_completed',
        tokenId: tok.id,
        nextTokenId: null,
      });

      await logAudit({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'TOKEN_COMPLETED',
        entityType: 'tokens',
        entityId: tok.id,
        details: {
          tokenNumber: tok.tokenNumber,
          counterNumber: counter,
          nextTokenNumber: null,
          esp32Display: 'No Active Token',
        },
        ipAddress: req.ip,
      });

      return res.json({
        token: updated,
        completedToken: updated,
        nextToken: null,
        esp32: {
          active: false,
          displayToken: 'No Active Token',
          counterNumber: '--',
          shouldAnnounce: false,
          announcementEn: '',
          announcementKn: '',
        },
        announcementEn: null,
        announcementKn: null,
        message: 'This token is already completed and cannot be recalled.',
      });
    }

    if (action === 'skip') {
      const skipResult = await db.transaction(async (tx) => {
        const [lockedTok] = await tx
          .select()
          .from(tokens)
          .where(eq(tokens.id, tok.id))
          .limit(1)
          .for('update');

        if (!lockedTok) {
          return { ok: false, errorStatus: 404, error: 'Token not found.' } as const;
        }
        if (lockedTok.status === 'completed') {
          return {
            ok: false,
            errorStatus: 409,
            error: 'This token is already completed and cannot be skipped.',
          } as const;
        }
        if (lockedTok.status === 'cancelled') {
          return { ok: false, errorStatus: 409, error: 'Cancelled tokens cannot be skipped.' } as const;
        }
        if (lockedTok.status === 'skipped') {
          return { ok: false, errorStatus: 409, error: 'This token is already marked as skipped.' } as const;
        }

        const [updatedTok] = await tx
          .update(tokens)
          .set({ status: 'skipped' })
          .where(eq(tokens.id, lockedTok.id))
          .returning();

        await tx.insert(queueTransactions).values({
          tokenId: lockedTok.id,
          actorUserId: user.id,
          fromStatus: lockedTok.status,
          toStatus: 'skipped',
          counterNumber: counter,
          notes: notes || 'Citizen did not report when called; marked skipped (eligible for recall)',
        });

        const [otherActiveAfterSkip] = await tx
          .select()
          .from(tokens)
          .where(
            and(
              eq(tokens.officeId, lockedTok.officeId),
              eq(tokens.tokenDate, lockedTok.tokenDate),
              eq(tokens.status, 'serving'),
              ne(tokens.id, lockedTok.id)
            )
          )
          .orderBy(desc(tokens.calledAt))
          .limit(1);

        await tx
          .update(iotDevices)
          .set({
            lastTokenDisplayed: otherActiveAfterSkip ? otherActiveAfterSkip.tokenNumber : 'No Active Token',
            lastCounterDisplayed: otherActiveAfterSkip ? otherActiveAfterSkip.counterNumber || 'Counter 1' : '--',
            lastAnnouncementText: '',
            lastHeartbeatAt: new Date(),
          })
          .where(
            and(
              eq(iotDevices.officeId, lockedTok.officeId),
              eq(iotDevices.lastTokenDisplayed, lockedTok.tokenNumber),
              or(isNull(iotDevices.departmentId), eq(iotDevices.departmentId, lockedTok.departmentId))
            )
          );

        return { ok: true, updated: updatedTok, otherActiveAfterSkip: otherActiveAfterSkip || null } as const;
      });

      if (!skipResult.ok) {
        return res.status(skipResult.errorStatus).json({ error: skipResult.error });
      }

      const updated = skipResult.updated;

      await createInAppNotification({
        userId: tok.citizenUserId,
        title: `Token ${tok.tokenNumber} Skipped`,
        message: `Your token was skipped at ${counter}. Please check with the counter officer for recall eligibility.`,
        type: 'queue',
      });

      await notifyQueueProgression({
        officeId: tok.officeId,
        departmentId: tok.departmentId,
        tokenDate: tok.tokenDate,
      });

      const activeFallback = skipResult.otherActiveAfterSkip;
      emitIotDisplayUpdate(tok.officeId, {
        active: Boolean(activeFallback),
        shouldAnnounce: false,
        tokenNumber: activeFallback ? activeFallback.tokenNumber : 'No Active Token',
        displayText: activeFallback ? activeFallback.tokenNumber : 'No Active Token',
        counterNumber: activeFallback ? activeFallback.counterNumber || 'Counter 1' : '--',
        announcementEn: '',
        announcementKn: '',
      });
      emitQueueUpdate(tok.officeId, { event: 'token_skipped', tokenId: tok.id });

      await logAudit({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'TOKEN_SKIPPED',
        entityType: 'tokens',
        entityId: tok.id,
        details: { tokenNumber: tok.tokenNumber, counterNumber: counter, toStatus: 'skipped' },
        ipAddress: req.ip,
      });

      return res.json({ token: updated });
    }

    if (action === 'transfer') {
      if (user.role === 'employee' && user.employeeProfile && !user.employeeProfile.canTransferTokens) {
        return res.status(403).json({ error: 'You are not authorized to transfer tokens.' });
      }
      const nextCounter = targetCounter?.trim() || 'Counter 2';
      const nextDeptId = targetDepartmentId ? Number(targetDepartmentId) : tok.departmentId;

      const [updated] = await db
        .update(tokens)
        .set({
          status: 'waiting',
          departmentId: nextDeptId,
          counterNumber: nextCounter,
          assignedEmployeeId: null,
        })
        .where(eq(tokens.id, tok.id))
        .returning();

      await db.insert(queueTransactions).values({
        tokenId: tok.id,
        actorUserId: user.id,
        fromStatus: tok.status,
        toStatus: 'waiting',
        counterNumber: nextCounter,
        notes: notes || `Transferred to ${nextCounter}`,
      });

      await createInAppNotification({
        userId: tok.citizenUserId,
        title: `Token ${tok.tokenNumber} Transferred`,
        message: `Your token has been transferred to ${nextCounter}. Please wait for your call.`,
        type: 'queue',
      });

      emitQueueUpdate(tok.officeId, { event: 'token_transferred', tokenId: tok.id });
      return res.json({ token: updated });
    }

    res.status(400).json({ error: 'Unsupported queue action.' });
  } catch (err) {
    console.error('Queue action error:', err);
    res.status(500).json({ error: 'Failed to execute queue action.' });
  }
});

// QR Code / Token Verification Lookup
router.get('/verify-token/:code', async (req: AuthRequest, res) => {
  try {
    const code = String(req.params.code || '').trim();
    if (!code) return res.status(400).json({ error: 'Token or appointment code required.' });

    const [match] = await db
      .select({
        token: tokens,
        appointment: appointments,
        citizen: {
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          mobile: users.mobile,
        },
        service: services,
        office: municipalOffices,
        department: departments,
      })
      .from(tokens)
      .innerJoin(appointments, eq(tokens.appointmentId, appointments.id))
      .innerJoin(users, eq(tokens.citizenUserId, users.id))
      .innerJoin(services, eq(tokens.serviceId, services.id))
      .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
      .innerJoin(departments, eq(tokens.departmentId, departments.id))
      .where(or(eq(tokens.tokenNumber, code), eq(appointments.appointmentCode, code)))
      .limit(1);

    if (!match) {
      return res.status(404).json({ error: 'No valid token or appointment found for that QR/code.' });
    }

    res.json({ verified: true, ...match });
  } catch (err) {
    console.error('Verify token error:', err);
    res.status(500).json({ error: 'Verification lookup failed.' });
  }
});

// Review Citizen Application (Approve / Reject / Request Missing Documents)
router.patch('/applications/:id', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const appId = Number(req.params.id);
    const { status, remarks, missingDocumentsNote } = req.body as {
      status?: 'under_review' | 'missing_documents' | 'approved' | 'rejected';
      remarks?: string;
      missingDocumentsNote?: string;
    };

    if (!status || !['under_review', 'missing_documents', 'approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid application status.' });
    }
    if (status === 'rejected' && !remarks?.trim()) {
      return res.status(400).json({ error: 'A rejection reason is required.' });
    }

    const [existingApp] = await db
      .select({
        application: applications,
        serviceDepartmentId: services.departmentId,
      })
      .from(applications)
      .innerJoin(services, eq(applications.serviceId, services.id))
      .where(eq(applications.id, appId))
      .limit(1);
    if (!existingApp) return res.status(404).json({ error: 'Application not found.' });

    if (user.role === 'employee') {
      if (
        !user.employeeProfile ||
        existingApp.application.officeId !== user.employeeProfile.officeId ||
        !officerHasDepartmentAccess(user, existingApp.serviceDepartmentId)
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only review applications for their assigned municipal office and departments.',
        });
      }
      if (
        existingApp.application.assignedEmployeeId !== null &&
        existingApp.application.assignedEmployeeId !== user.id
      ) {
        return res.status(403).json({
          error: 'This application is currently assigned to another Municipal Officer. Request an Administrator reassignment if needed.',
        });
      }
    }

    const [updated] = await db
      .update(applications)
      .set({
        status,
        assignedEmployeeId: user.id,
        remarks: remarks?.trim() || null,
        missingDocumentsNote: missingDocumentsNote?.trim() || null,
        updatedAt: new Date(),
      })
      .where(eq(applications.id, appId))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Application not found.' });

    const statusLabel = status.replace(/_/g, ' ');
    await createInAppNotification({
      userId: updated.citizenUserId,
      title: `Application ${updated.applicationNumber}: ${statusLabel.toUpperCase()}`,
      message:
        status === 'missing_documents'
          ? `Additional documents required: ${missingDocumentsNote || remarks || 'Check portal checklist.'}`
          : remarks || `Your application status has been updated to ${statusLabel}.`,
      type: 'application',
    });

    await createApplicationStatusReminder({
      applicationId: updated.id,
      status,
      remarks: remarks?.trim() || null,
      missingDocumentsNote: missingDocumentsNote?.trim() || null,
    }).catch((e) => console.warn('Application status reminder hook skipped:', e));

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'APPLICATION_REVIEWED',
      entityType: 'applications',
      entityId: updated.id,
      details: { status, remarks },
      ipAddress: req.ip,
    });

    res.json({ application: updated });
  } catch (err) {
    console.error('Review application error:', err);
    res.status(500).json({ error: 'Failed to update application.' });
  }
});

// Verify individual uploaded document
router.patch('/documents/:docId', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const docId = Number(req.params.docId);
    const { verificationStatus, remarks } = req.body as {
      verificationStatus?: 'verified' | 'rejected' | 'pending';
      remarks?: string;
    };
    if (!verificationStatus || !['verified', 'rejected', 'pending'].includes(verificationStatus)) {
      return res.status(400).json({ error: 'Invalid verification status.' });
    }

    const cleanRemarks = remarks?.trim() || null;
    if (verificationStatus === 'rejected' && !cleanRemarks) {
      return res.status(400).json({
        error: 'Please provide a rejection reason when rejecting a citizen document.',
      });
    }

    const [existingDoc] = await db
      .select()
      .from(uploadedDocuments)
      .where(eq(uploadedDocuments.id, docId))
      .limit(1);
    if (!existingDoc || existingDoc.isDeleted) {
      return res.status(404).json({ error: 'Uploaded document not found.' });
    }

    if (user.role === 'employee') {
      if (!existingDoc.applicationId) {
        return res.status(403).json({
          error: 'Access denied. Only administrators can verify standalone registration documents.',
        });
      }
      const [docApp] = await db
        .select({
          officeId: applications.officeId,
          departmentId: services.departmentId,
          assignedEmployeeId: applications.assignedEmployeeId,
        })
        .from(applications)
        .innerJoin(services, eq(applications.serviceId, services.id))
        .where(eq(applications.id, existingDoc.applicationId))
        .limit(1);
      if (
        !user.employeeProfile ||
        !docApp ||
        docApp.officeId !== user.employeeProfile.officeId ||
        !officerHasDepartmentAccess(user, docApp.departmentId)
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only verify documents for their assigned municipal office and departments.',
        });
      }
      if (docApp.assignedEmployeeId != null && docApp.assignedEmployeeId !== user.id) {
        return res.status(403).json({
          error: 'Access denied. This application is assigned to another Municipal Officer.',
        });
      }
    }

    const previousEffectiveStatus =
      existingDoc.verificationStatus === 'verified' && !existingDoc.verifiedBy
        ? 'pending'
        : existingDoc.verificationStatus;
    const effectiveRemarks =
      cleanRemarks ||
      (verificationStatus === 'verified'
        ? `Manually verified by ${user.fullName}`
        : null);

    const [updated] = await db.transaction(async (tx) => {
      const u = await tx
        .update(uploadedDocuments)
        .set({
          verificationStatus,
          verifiedBy: verificationStatus === 'pending' ? null : user.id,
          verifiedAt: verificationStatus === 'pending' ? null : new Date(),
          remarks: effectiveRemarks,
        })
        .where(eq(uploadedDocuments.id, docId))
        .returning();

      await tx.insert(documentVerificationHistory).values({
        documentId: docId,
        previousStatus: previousEffectiveStatus,
        newStatus: verificationStatus,
        actorUserId: user.id,
        remarks:
          effectiveRemarks ||
          (verificationStatus === 'verified'
            ? `Manually verified by ${user.fullName}`
            : 'Status updated by Municipal Officer'),
      });

      return u;
    });

    if (!updated) return res.status(404).json({ error: 'Uploaded document not found.' });

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'DOCUMENT_VERIFICATION_UPDATED',
      entityType: 'uploaded_documents',
      entityId: docId,
      relatedApplicationId: existingDoc.applicationId ?? null,
      previousValue: { verificationStatus: previousEffectiveStatus },
      newValue: {
        verificationStatus,
        remarks: effectiveRemarks,
        verifiedByUserId: user.id,
        verifiedByName: user.fullName,
      },
      ipAddress: req.ip,
    });

    if (verificationStatus === 'rejected') {
      await createInAppNotification({
        userId: existingDoc.citizenUserId,
        title: 'Uploaded Document Rejected — Replacement Required',
        message: `Your uploaded document "${existingDoc.originalName}" was rejected (${cleanRemarks}). Please upload a valid replacement document.`,
        type: 'application',
      });
    }

    res.json({
      document: {
        ...updated,
        verifiedByName: verificationStatus === 'pending' ? null : user.fullName,
      },
    });
  } catch (err) {
    console.error('Verify doc error:', err);
    res.status(500).json({ error: 'Failed to update document verification status.' });
  }
});

// Verify Civic Complaint & Award Authorized Reward Points
router.patch('/complaints/:id/verify', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (user.role === 'employee' && user.employeeProfile && !user.employeeProfile.canApproveComplaints) {
      return res.status(403).json({ error: 'You are not authorized to verify civic complaints.' });
    }

    const complaintId = Number(req.params.id);
    const { decision, remarks, awardPoints } = req.body as {
      decision?: 'verified_approved' | 'rejected' | 'resolved' | 'in_progress';
      remarks?: string;
      awardPoints?: number;
    };

    if (!decision || !['verified_approved', 'rejected', 'resolved', 'in_progress'].includes(decision)) {
      return res.status(400).json({ error: 'Invalid complaint verification decision.' });
    }
    if (decision === 'rejected' && !remarks?.trim()) {
      return res.status(400).json({ error: 'Provide a reason when rejecting a civic complaint.' });
    }

    if (user.role === 'employee') {
      if (!user.employeeProfile) {
        return res.status(403).json({ error: 'Municipal Officer profile assignment is required.' });
      }
      const [targetComp] = await db
        .select()
        .from(civicComplaints)
        .where(eq(civicComplaints.id, complaintId))
        .limit(1);
      if (!targetComp) {
        return res.status(404).json({ error: 'Civic complaint not found.' });
      }
      const [officerOffice] = await db
        .select({ id: municipalOffices.id, districtId: municipalOffices.districtId })
        .from(municipalOffices)
        .where(eq(municipalOffices.id, user.employeeProfile.officeId))
        .limit(1);
      const [directAssignment] = await db
        .select({ id: complaintAssignments.id })
        .from(complaintAssignments)
        .where(
          and(
            eq(complaintAssignments.complaintId, complaintId),
            eq(complaintAssignments.employeeUserId, user.id)
          )
        )
        .limit(1);
      const isDirectlyAssigned = Boolean(directAssignment);
      const isSameOffice = targetComp.officeId != null && targetComp.officeId === user.employeeProfile.officeId;
      const isSameDistrictUnassignedOffice =
        targetComp.officeId == null && officerOffice && targetComp.districtId === officerOffice.districtId;
      if (!isDirectlyAssigned && !isSameOffice && !isSameDistrictUnassignedOffice) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only verify complaints within their assigned municipal office.',
        });
      }
    }

    const updatedComplaint = await db.transaction(async (tx) => {
      // Row-level lock prevents concurrent race conditions during officer verification
      const [existing] = await tx
        .select()
        .from(civicComplaints)
        .where(eq(civicComplaints.id, complaintId))
        .limit(1)
        .for('update');

      if (!existing) return null;

      const currentRewardStatus = resolveComplaintRewardStatus(existing);
      const alreadyClaimed = currentRewardStatus === 'claimed';

      // Officers do NOT directly modify Citizen wallet balances or set arbitrary point amounts.
      // Points are always resolved from Admin-configured category rules and become Eligible to Claim by the Citizen.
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
          verifiedBy: user.id,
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

    if (!updatedComplaint) return res.status(404).json({ error: 'Civic complaint not found.' });

    await createInAppNotification({
      userId: updatedComplaint.updated.citizenUserId,
      title: `Complaint ${updatedComplaint.updated.trackingNumber} — ${decision.replace(/_/g, ' ').toUpperCase()}`,
      message:
        updatedComplaint.becameEligible && updatedComplaint.eligibleRewardPoints > 0
          ? `Your civic report has been verified and approved! You are now eligible to claim +${updatedComplaint.eligibleRewardPoints} reward points in your Reward Wallet.`
          : decision === 'rejected'
            ? `Your civic report was rejected (${remarks?.trim() || 'not verified'}) and is not eligible for reward points.`
            : remarks || `Your civic report status is now ${decision.replace(/_/g, ' ')}.`,
      type: updatedComplaint.becameEligible ? 'reward' : 'complaint',
    });

    await createComplaintUpdateReminder({
      complaintId: updatedComplaint.updated.id,
      status: decision,
      officerRemarks: remarks?.trim() || null,
      rewardPoints: updatedComplaint.becameEligible ? updatedComplaint.eligibleRewardPoints : 0,
    }).catch((e) => console.warn('Complaint update reminder hook skipped:', e));

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'COMPLAINT_VERIFIED',
      entityType: 'civic_complaints',
      entityId: complaintId,
      details: {
        decision,
        rewardStatus: updatedComplaint.rewardStatus,
        eligibleRewardPoints: updatedComplaint.eligibleRewardPoints,
      },
      ipAddress: req.ip,
    });

    res.json(updatedComplaint);
  } catch (err) {
    console.error('Verify complaint error:', err);
    res.status(500).json({ error: 'Failed to verify civic complaint.' });
  }
});

// Municipal Officer SMS + In-App Notification to Citizen by Token Number or Token ID
router.post('/notify-token', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const { tokenId, tokenNumber, message, useArrivalTemplate } = req.body as {
      tokenId?: number;
      tokenNumber?: string;
      message?: string;
      useArrivalTemplate?: boolean;
    };

    if ((!tokenId && !tokenNumber?.trim()) || (!useArrivalTemplate && !message?.trim())) {
      return res.status(400).json({ error: 'Provide a valid token number/ID and message text.' });
    }
    if (message && message.trim().length > 400) {
      return res.status(400).json({ error: 'Message must be 400 characters or fewer.' });
    }

    const matchCondition = tokenId
      ? eq(tokens.id, Number(tokenId))
      : eq(tokens.tokenNumber, tokenNumber!.trim().toUpperCase());

    const [match] = await db
      .select({
        token: tokens,
        citizen: {
          id: users.id,
          fullName: users.fullName,
          mobile: users.mobile,
        },
        office: municipalOffices,
        service: services,
      })
      .from(tokens)
      .innerJoin(users, eq(tokens.citizenUserId, users.id))
      .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
      .innerJoin(services, eq(tokens.serviceId, services.id))
      .where(matchCondition)
      .limit(1);

    if (!match) {
      return res.status(404).json({ error: 'No citizen token found matching that token number.' });
    }

    if (user.role === 'employee') {
      if (
        !user.employeeProfile ||
        match.token.officeId !== user.employeeProfile.officeId ||
        !officerHasDepartmentAccess(user, match.token.departmentId)
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only notify tokens belonging to their assigned municipal office and departments.',
        });
      }
    }

    // Do not send arrival or counter SMS alerts for completed, skipped, or cancelled tokens
    if (['completed', 'skipped', 'cancelled'].includes(match.token.status)) {
      return res.status(400).json({
        error: `Cannot send queue arrival SMS for a ${match.token.status} token (${match.token.tokenNumber}). Recall a skipped token first if needed.`,
      });
    }

    const counterLabel =
      match.token.counterNumber || user.employeeProfile?.counterNumber || 'Counter 1';
    let fullMessage: string;
    let templateVars: Record<string, string> | undefined;

    if (useArrivalTemplate) {
      fullMessage = buildTokenArrivalSmsMessage({
        tokenNumber: match.token.tokenNumber,
        officeName: match.office.nameEn,
        counterNumber: counterLabel,
        serviceName: match.service.nameEn,
      });
      templateVars = {
        var1: match.token.tokenNumber,
        var2: match.office.nameEn,
        var3: formatCounterLabel(counterLabel),
        var4: match.service.nameEn,
      };
    } else {
      const queueRows = await db
        .select({ id: tokens.id, status: tokens.status })
        .from(tokens)
        .where(
          and(
            eq(tokens.officeId, match.token.officeId),
            eq(tokens.departmentId, match.token.departmentId),
            eq(tokens.tokenDate, match.token.tokenDate),
            inArray(tokens.status, ['waiting', 'confirmed', 'booked'])
          )
        )
        .orderBy(desc(tokens.priorityScore), asc(tokens.queueOrder));

      const posIdx = queueRows.findIndex((q) => q.id === match.token.id);
      const queueStatusNote =
        match.token.status === 'serving'
          ? `Counter ${formatCounterLabel(counterLabel)}`
          : posIdx >= 0
            ? `Queue position #${posIdx + 1} (${queueRows.length} waiting)`
            : `Status: ${match.token.status}`;

      fullMessage = `KA Municipal Queue: Token ${match.token.tokenNumber} | ${match.office.nameEn} (${queueStatusNote}) | Service: ${match.service.nameEn}. ${message!.trim()}`;
    }

    const msgHash = crypto.createHash('sha256').update(fullMessage.toLowerCase()).digest('hex').slice(0, 12);
    const fiveMinBucket = Math.floor(Date.now() / (5 * 60 * 1000));
    const dedupeKeyBase = `officer_sms:${match.token.id}:${msgHash}:${fiveMinBucket}`;

    const result = await sendCitizenSmsAndInAppNotification({
      userId: match.citizen.id,
      mobile: match.citizen.mobile,
      title: `Municipal Officer Alert — Token ${match.token.tokenNumber}`,
      inAppMessage: fullMessage,
      smsMessage: fullMessage,
      type: 'queue',
      dedupeKeyBase,
      templateVars,
      respectConsent: true,
      respectAutoSendToggle: false,
    });

    if (result.duplicate) {
      return res.status(409).json({
        error: 'Duplicate notification prevented: this exact SMS alert was already submitted for this token within the last 5 minutes.',
      });
    }

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'OFFICER_TOKEN_SMS_SENT',
      entityType: 'tokens',
      entityId: match.token.id,
      details: {
        tokenNumber: match.token.tokenNumber,
        citizenUserId: match.citizen.id,
        smsStatus: result.smsStatus,
        smsProvider: result.smsProvider,
        smsRequestId: result.smsRequestId,
      },
      ipAddress: req.ip,
    });

    return res.json({
      ok: true,
      tokenNumber: match.token.tokenNumber,
      citizenName: match.citizen.fullName,
      mobileMasked: maskIndianMobile(match.citizen.mobile),
      officeName: match.office.nameEn,
      composedMessage: fullMessage,
      inAppDelivered: true,
      smsStatus: result.smsStatus,
      smsDetail: result.smsDetail,
      smsProvider: result.smsProvider,
      smsRequestId: result.smsRequestId,
    });
  } catch (err) {
    console.error('Officer notify-token error:', err);
    return res.status(500).json({ error: 'Failed to send citizen token notification.' });
  }
});

// Mark all notifications read for authenticated Municipal Officer
router.patch('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    return res.json({ ok: true });
  } catch (err) {
    console.error('Officer mark notifications read error:', err);
    return res.status(500).json({ error: 'Unable to update notifications.' });
  }
});

// Office-scoped ESP32 OLED & Speaker Push (allows Municipal Officer to push active/test token to their office display)
router.post('/iot/push-token', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const { deviceId, tokenNumber, counterNumber } = req.body as {
      deviceId?: number;
      tokenNumber?: string;
      counterNumber?: string;
    };

    const assignedOfficeId = user.employeeProfile?.officeId || null;
    const cleanToken = String(tokenNumber || '').trim().toUpperCase();
    const cleanCounter = String(counterNumber || user.employeeProfile?.counterNumber || 'Counter 1').trim();

    if (!cleanToken || ['NO ACTIVE TOKEN', 'READY', 'WAIT', '--'].includes(cleanToken)) {
      return res.status(400).json({ error: 'A valid active token number is required to send to ESP32 OLED.' });
    }

    let targetDevice;
    if (deviceId) {
      const [found] = await db.select().from(iotDevices).where(eq(iotDevices.id, Number(deviceId))).limit(1);
      targetDevice = found;
    } else if (assignedOfficeId) {
      const [found] = await db.select().from(iotDevices).where(eq(iotDevices.officeId, assignedOfficeId)).limit(1);
      targetDevice = found;
    }

    if (!targetDevice) {
      return res.status(404).json({ error: 'No ESP32 display unit registered for your assigned municipal office.' });
    }

    if (user.role === 'employee' && assignedOfficeId && targetDevice.officeId !== assignedOfficeId) {
      return res.status(403).json({
        error: 'Access denied. Municipal Officers can only broadcast to ESP32 units in their assigned municipal office.',
      });
    }

    // Prevent completed or cancelled tokens from ever being pushed to ESP32 OLED or announced again
    const [existingToken] = await db
      .select({ id: tokens.id, status: tokens.status, tokenNumber: tokens.tokenNumber })
      .from(tokens)
      .where(and(eq(tokens.officeId, targetDevice.officeId), eq(tokens.tokenNumber, cleanToken)))
      .limit(1);

    if (existingToken) {
      if (existingToken.status === 'completed') {
        return res.status(409).json({
          error: 'Completed tokens cannot be sent to ESP32 OLED or announced again.',
        });
      }
      if (existingToken.status === 'cancelled') {
        return res.status(409).json({
          error: 'Cancelled tokens cannot be sent to ESP32 OLED or announced.',
        });
      }
    }

    const announcementEn = `Token number ${cleanToken}, please proceed to ${cleanCounter}.`;
    const announcementKn = `ಟೋಕನ್ ಸಂಖ್ಯೆ ${cleanToken}, ದಯವಿಟ್ಟು ${cleanCounter} ಗೆ ಬನ್ನಿ.`;

    const [updated] = await db
      .update(iotDevices)
      .set({
        lastTokenDisplayed: cleanToken,
        lastCounterDisplayed: cleanCounter,
        lastAnnouncementText: announcementEn,
        lastHeartbeatAt: new Date(),
      })
      .where(eq(iotDevices.id, targetDevice.id))
      .returning();

    emitTokenCalled(targetDevice.officeId, null, {
      tokenId: existingToken?.id,
      tokenNumber: cleanToken,
      counterNumber: cleanCounter,
      announcementEn,
      announcementKn,
      isOledPush: true,
      active: true,
      shouldAnnounce: true,
    });

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ESP32_OLED_TOKEN_PUSHED',
      entityType: 'iot_devices',
      entityId: updated.id,
      details: { deviceCode: updated.deviceCode, tokenNumber: cleanToken, counterNumber: cleanCounter },
      ipAddress: req.ip,
    });

    return res.json({
      ok: true,
      device: {
        id: updated.id,
        deviceCode: updated.deviceCode,
        name: updated.name,
        mode: updated.mode,
        status: updated.status,
        lastTokenDisplayed: updated.lastTokenDisplayed,
        lastCounterDisplayed: updated.lastCounterDisplayed,
        lastAnnouncementText: updated.lastAnnouncementText,
        lastHeartbeatAt: updated.lastHeartbeatAt,
      },
      announcementEn,
      announcementKn,
    });
  } catch (err) {
    console.error('Officer ESP32 push error:', err);
    return res.status(500).json({ error: 'Unable to send token to ESP32 OLED display.' });
  }
});

// ==================== MUNICIPAL OFFICER-ONLY REWARDS DASHBOARD ====================
// Strictly accessible ONLY to Municipal Officers (role === 'employee'); rejects Citizens & Admins with 403.
router.get('/rewards-dashboard', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (user.role !== 'employee') {
      return res.status(403).json({
        error: 'Access denied. The Officer Rewards Dashboard is accessible exclusively to Municipal Officers.',
        code: 'FORBIDDEN_OFFICER_ONLY',
      });
    }
    if (!user.employeeProfile) {
      return res.status(403).json({
        error: 'Municipal Officer profile assignment is required.',
        code: 'OFFICER_OFFICE_REQUIRED',
      });
    }

    const rawDeptQuery = req.query.departmentId;
    const requestedDeptId =
      rawDeptQuery !== undefined && rawDeptQuery !== '' ? parseOptionalPositiveInt(rawDeptQuery) : null;
    if (rawDeptQuery !== undefined && rawDeptQuery !== '' && requestedDeptId === null) {
      return res.status(400).json({ error: 'Invalid departmentId query parameter.' });
    }

    const deptMap = await fetchEmployeeDepartmentMap([user.id]);
    const assignedDepartments = deptMap.get(user.id) || [];
    let assignedDepartmentIds = assignedDepartments.map((d) => d.departmentId);
    if (assignedDepartmentIds.length === 0) {
      assignedDepartmentIds = getOfficerAssignedDepartmentIds(user);
    }

    const dashboard = await getOfficerRewardsDashboard({
      actor: user,
      assignedDepartmentIds,
      assignedDepartments,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      departmentId: requestedDeptId,
      claimStatus: typeof req.query.claimStatus === 'string' ? req.query.claimStatus : undefined,
    });

    return res.json(dashboard);
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Officer rewards dashboard error:', err);
    return res.status(500).json({ error: 'Unable to load Municipal Officer Rewards Dashboard.' });
  }
});

// ==================== MUNICIPAL OFFICER CITIZEN CATEGORY VERIFICATION ====================
// Strictly scoped to the officer's assigned municipal office and assigned departments.
router.get('/citizen-category-requests', async (req: AuthRequest, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const data = await getOfficerCitizenCategoryRequests({
      actor: req.authUser!,
      statusFilter,
      search,
    });
    return res.json(data);
  } catch (err) {
    if (err instanceof CitizenCategoryError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Officer citizen category requests error:', err);
    return res.status(500).json({ error: 'Unable to load citizen category verification requests.' });
  }
});

router.patch('/citizen-category-requests/:id/review', async (req: AuthRequest, res) => {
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
    console.error('Officer citizen category review error:', err);
    return res.status(500).json({ error: 'Unable to review citizen category request.' });
  }
});

// ==================== MUNICIPAL OFFICER PUBLIC HOLIDAYS (VIEW ONLY) ====================
router.get('/holidays', async (req: AuthRequest, res) => {
  try {
    const view = await getOfficerPublicHolidaysView(req.authUser!);
    return res.json(view);
  } catch (err) {
    if (err instanceof HolidayServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Officer holidays load error:', err);
    return res.status(500).json({ error: 'Unable to load public holidays.' });
  }
});

const rejectOfficerHolidayMutation = (_req: AuthRequest, res: import('express').Response) =>
  res.status(403).json({
    error: 'Access denied. Only Administrators can add, edit, or delete public holidays.',
    code: 'ADMIN_ONLY_HOLIDAY_MANAGEMENT',
  });

router.post('/holidays', rejectOfficerHolidayMutation);
router.put('/holidays/:id', rejectOfficerHolidayMutation);
router.patch('/holidays/:id', rejectOfficerHolidayMutation);
router.delete('/holidays/:id', rejectOfficerHolidayMutation);

export default router;
