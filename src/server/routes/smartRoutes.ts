import crypto from 'crypto';
import fs from 'fs';
import { Router } from 'express';
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  applications,
  applicationStageHistory,
  appointmentSlots,
  appointments,
  auditLogs,
  citizenCategorySelections,
  citizenFeedback,
  citizenProfiles,
  civicComplaints,
  complaintAssignments,
  complaintEscalations,
  departments,
  documentVerificationHistory,
  employeeProfiles,
  idempotencyKeys,
  iotDevices,
  municipalOffices,
  notifications,
  officeAnnouncements,
  officeHolidays,
  officeSchedules,
  priorityApprovals,
  queueTransactions,
  roles,
  serviceCounters,
  serviceDocuments,
  services,
  systemSettings,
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
  RewardWalletError,
  markRewardPassAsUsed,
  verifyRewardPassByToken,
} from '../rewardWalletService.ts';
import { createInAppNotification, retryNotificationDelivery } from '../notifications.ts';
import { createAppointmentChangeReminder } from '../reminderService.ts';
import { ensureDatabaseSeeded } from '../seed.ts';
import { emitQueueUpdate } from '../socket.ts';
import { resolveSafeUploadPath, singleDocumentUploadMiddleware } from '../upload.ts';
import { deleteStoredFileBlob, persistUploadedFileToDb, readStoredFile } from '../fileStorage.ts';
import {
  DUPLICATE_UPLOAD_ERROR,
  checkDuplicateDocumentInTx,
  inferDocumentCategory,
  isPgUniqueViolation,
  safeUnlinkUploadedFile,
  verifyAndFingerprintUpload,
} from '../documentVerificationService.ts';
import {
  applyApplicationRewardPriority,
  cancelApplicationRewardPriority,
  getCitizenApplicationsWithPriority,
  getRewardPriorityConfig,
  getRewardPriorityHistory,
  RewardPriorityError,
  type RewardPriorityLevel,
  searchCitizensWithRewards,
  updateRewardPriorityConfig,
} from '../rewardPriorityService.ts';
import { attachIntParamValidators, parseClampedInt, parseOptionalPositiveInt, parsePositiveInt } from '../validation.ts';

const router = Router();
attachIntParamValidators(router);

const ALLOWED_PRIORITY_CATEGORIES = [
  'senior_citizen',
  'person_with_disability',
  'pregnant_woman',
  'medical_mobility_assistance',
  'other_special_assistance',
  'medical_emergency',
  'freedom_fighter',
  'official_directive',
] as const;

const APPLICATION_STAGES = [
  'application_submitted',
  'documents_under_verification',
  'verification_completed',
  'approved',
  'rejected',
  'processing',
  'service_completed',
] as const;

function maskMobile(mobile: string | null | undefined): string {
  if (!mobile) return 'Not provided';
  if (mobile.length < 4) return '****';
  return `${'X'.repeat(Math.max(0, mobile.length - 4))}${mobile.slice(-4)}`;
}

async function getSettingNumber(key: string, fallback: number): Promise<number> {
  const [row] = await db.select().from(systemSettings).where(eq(systemSettings.key, key)).limit(1);
  const parsed = Number(row?.value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

async function computeSmartQueuePrediction(params: {
  officeId: number;
  serviceId?: number | null;
  departmentId?: number | null;
  dateStr?: string;
}) {
  const dateStr = params.dateStr || new Date().toISOString().slice(0, 10);

  let serviceRow: typeof services.$inferSelect | null = null;
  if (params.serviceId) {
    const [svc] = await db.select().from(services).where(eq(services.id, params.serviceId)).limit(1);
    serviceRow = svc || null;
  }

  const deptId = params.departmentId || serviceRow?.departmentId || null;

  const waitingConditions = [
    eq(tokens.officeId, params.officeId),
    eq(tokens.tokenDate, dateStr),
    inArray(tokens.status, ['booked', 'confirmed', 'waiting']),
  ];
  if (deptId) {
    waitingConditions.push(eq(tokens.departmentId, deptId));
  }

  const [{ value: waitingTokensCount }] = await db
    .select({ value: count() })
    .from(tokens)
    .where(and(...waitingConditions));

  // Historical completed service duration for service category
  const histConditions = [eq(tokens.status, 'completed')];
  if (params.serviceId) {
    histConditions.push(eq(tokens.serviceId, params.serviceId));
  } else if (deptId) {
    histConditions.push(eq(tokens.departmentId, deptId));
  }

  const completedHistory = await db
    .select({
      startedAt: tokens.startedAt,
      calledAt: tokens.calledAt,
      completedAt: tokens.completedAt,
    })
    .from(tokens)
    .where(and(...histConditions))
    .orderBy(desc(tokens.completedAt))
    .limit(40);

  const durations = completedHistory
    .map((c) => {
      const start = c.startedAt || c.calledAt;
      if (!start || !c.completedAt) return null;
      return Math.max(2, Math.min(90, Math.round((new Date(c.completedAt).getTime() - new Date(start).getTime()) / 60000)));
    })
    .filter((v): v is number => v !== null);

  const baseDuration = serviceRow?.estimatedMinutes || 12;
  const historicalAvgMinutes =
    durations.length > 0
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : baseDuration;

  // Active available counters & employees at this office/department
  const counterConditions = [
    eq(serviceCounters.officeId, params.officeId),
    eq(serviceCounters.status, 'active'),
    eq(serviceCounters.isAvailable, true),
  ];
  if (deptId) {
    counterConditions.push(eq(serviceCounters.departmentId, deptId));
  }
  const activeCounters = await db.select().from(serviceCounters).where(and(...counterConditions));

  const empConditions = [
    eq(employeeProfiles.officeId, params.officeId),
    eq(employeeProfiles.isActive, true),
  ];
  if (deptId) {
    empConditions.push(eq(employeeProfiles.departmentId, deptId));
  }
  const activeEmployees = await db.select().from(employeeProfiles).where(and(...empConditions));

  const effectiveCounters = Math.max(1, activeCounters.length || activeEmployees.length || 1);
  const waitingCount = Number(waitingTokensCount || 0);
  const predictedMinutes = Math.max(
    waitingCount === 0 ? Math.min(5, historicalAvgMinutes) : 3,
    Math.ceil(((waitingCount + 1) * historicalAvgMinutes) / effectiveCounters)
  );

  return {
    officeId: params.officeId,
    serviceId: params.serviceId || null,
    serviceCategory: serviceRow?.nameEn || 'General Municipal Service',
    date: dateStr,
    waitingTokens: waitingCount,
    historicalAvgMinutes,
    historicalSampleSize: durations.length,
    activeCountersCount: activeCounters.length,
    availableEmployeesCount: activeEmployees.length,
    effectiveParallelCounters: effectiveCounters,
    predictedWaitMinutes: predictedMinutes,
    isPrediction: true,
    disclaimer:
      'Estimated waiting time is a real-time statistical prediction based on current queue load, historical service times, and active counters — not a guaranteed service time.',
  };
}

// =========================================================================
// 5. SMART QUEUE PREDICTION (Public/Authenticated)
// =========================================================================
router.get('/prediction', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const officeId = parseOptionalPositiveInt(req.query.officeId);
    const serviceId = parseOptionalPositiveInt(req.query.serviceId);
    const departmentId = parseOptionalPositiveInt(req.query.departmentId);
    const dateStr = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : undefined;

    if (!officeId) {
      return res.status(400).json({ error: 'Valid officeId is required.' });
    }

    const prediction = await computeSmartQueuePrediction({
      officeId,
      serviceId,
      departmentId,
      dateStr,
    });
    res.json(prediction);
  } catch (err) {
    console.error('Prediction error:', err);
    res.status(500).json({ error: 'Unable to calculate predicted wait time.' });
  }
});

// =========================================================================
// 1. SELF-SERVICE TOKEN KIOSK (Touchscreen Municipal Office Interface)
// =========================================================================
router.post('/kiosk/verify-appointment', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const { appointmentCode, mobile } = req.body as { appointmentCode?: string; mobile?: string };

    if (!appointmentCode?.trim() && !mobile?.trim()) {
      return res.status(400).json({ error: 'Provide an appointment code or 10-digit mobile number.' });
    }

    let matchRows: Array<{
      appointment: typeof appointments.$inferSelect;
      token: typeof tokens.$inferSelect;
      office: typeof municipalOffices.$inferSelect;
      service: typeof services.$inferSelect;
      department: typeof departments.$inferSelect;
      citizenName: string;
    }> = [];

    if (appointmentCode?.trim()) {
      matchRows = await db
        .select({
          appointment: appointments,
          token: tokens,
          office: municipalOffices,
          service: services,
          department: departments,
          citizenName: users.fullName,
        })
        .from(appointments)
        .innerJoin(tokens, eq(tokens.appointmentId, appointments.id))
        .innerJoin(municipalOffices, eq(appointments.officeId, municipalOffices.id))
        .innerJoin(services, eq(appointments.serviceId, services.id))
        .innerJoin(departments, eq(appointments.departmentId, departments.id))
        .innerJoin(users, eq(appointments.citizenUserId, users.id))
        .where(eq(appointments.appointmentCode, appointmentCode.trim().toUpperCase()))
        .limit(1);
    } else if (mobile?.trim()) {
      const cleanMobile = mobile.trim().replace(/\s+/g, '');
      const todayStr = new Date().toISOString().slice(0, 10);
      matchRows = await db
        .select({
          appointment: appointments,
          token: tokens,
          office: municipalOffices,
          service: services,
          department: departments,
          citizenName: users.fullName,
        })
        .from(appointments)
        .innerJoin(tokens, eq(tokens.appointmentId, appointments.id))
        .innerJoin(municipalOffices, eq(appointments.officeId, municipalOffices.id))
        .innerJoin(services, eq(appointments.serviceId, services.id))
        .innerJoin(departments, eq(appointments.departmentId, departments.id))
        .innerJoin(users, eq(appointments.citizenUserId, users.id))
        .where(
          and(
            or(eq(users.mobile, cleanMobile), eq(appointments.walkinMobile, cleanMobile)),
            gte(appointments.appointmentDate, todayStr),
            ne(appointments.status, 'cancelled')
          )
        )
        .orderBy(asc(appointments.appointmentDate))
        .limit(1);
    }

    const row = matchRows[0];
    if (!row) {
      return res.status(404).json({ error: 'No active appointment found for the provided details.' });
    }

    const prediction = await computeSmartQueuePrediction({
      officeId: row.office.id,
      serviceId: row.service.id,
      departmentId: row.department.id,
      dateStr: row.appointment.appointmentDate,
    });

    res.json({
      verified: true,
      appointmentCode: row.appointment.appointmentCode,
      tokenNumber: row.token.tokenNumber,
      status: row.token.status,
      arrivalStatus: row.token.arrivalStatus,
      appointmentDate: row.appointment.appointmentDate,
      reportingTime: row.appointment.reportingTime,
      citizenDisplayName: row.citizenName.split(' ')[0],
      officeNameEn: row.office.nameEn,
      officeNameKn: row.office.nameKn,
      serviceNameEn: row.service.nameEn,
      serviceNameKn: row.service.nameKn,
      departmentNameEn: row.department.nameEn,
      assignedCounter: row.token.counterNumber || 'Counter 1',
      prediction,
    });
  } catch (err) {
    console.error('Kiosk verify error:', err);
    res.status(500).json({ error: 'Unable to verify appointment at kiosk.' });
  }
});

router.post('/kiosk/walkin-token', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const idempotencyKey = String(req.headers['idempotency-key'] || '').trim();
    if (idempotencyKey) {
      const [existingKey] = await db
        .select()
        .from(idempotencyKeys)
        .where(eq(idempotencyKeys.key, idempotencyKey))
        .limit(1);
      if (existingKey) {
        return res.status(existingKey.statusCode).json(JSON.parse(existingKey.responseJson));
      }
    }

    const { officeId, serviceId, mobile, citizenName, language } = req.body as {
      officeId?: number;
      serviceId?: number;
      mobile?: string;
      citizenName?: string;
      language?: 'en' | 'kn';
    };

    if (!officeId || !serviceId) {
      return res.status(400).json({ error: 'Select both Municipal Office and Service to generate a walk-in token.' });
    }

    const cleanMobile = mobile?.trim() ? mobile.trim().replace(/\s+/g, '') : '';
    if (cleanMobile && !/^[6-9]\d{9}$/.test(cleanMobile)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number or leave blank if optional.' });
    }

    const todayStr = new Date().toISOString().slice(0, 10);

    // Verify office & service exist
    const [office] = await db.select().from(municipalOffices).where(eq(municipalOffices.id, Number(officeId))).limit(1);
    const [service] = await db.select().from(services).where(eq(services.id, Number(serviceId))).limit(1);
    if (!office || !office.isActive) {
      return res.status(404).json({ error: 'Selected municipal office is unavailable.' });
    }
    if (!service || !service.isActive) {
      return res.status(404).json({ error: 'Selected municipal service is unavailable.' });
    }

    const [dept] = await db.select().from(departments).where(eq(departments.id, service.departmentId)).limit(1);

    // Check holiday restriction
    const [enforceRow] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, 'enforce_holiday_restrictions'))
      .limit(1);
    if (enforceRow?.value !== 'false') {
      const [holiday] = await db
        .select()
        .from(officeHolidays)
        .where(
          and(
            eq(officeHolidays.holidayDate, todayStr),
            or(eq(officeHolidays.officeId, office.id), isNull(officeHolidays.officeId))
          )
        )
        .limit(1);
      if (holiday && holiday.isOfficeClosed !== false) {
        return res.status(400).json({ error: `Office is closed today for ${holiday.title}.` });
      }
    }

    // Check configurable walk-in capacity & office daily capacity
    const kioskDailyLimit = await getSettingNumber('kiosk_walkin_daily_limit', 40);
    const [{ value: totalTodayCount }] = await db
      .select({ value: count() })
      .from(tokens)
      .where(and(eq(tokens.officeId, office.id), eq(tokens.tokenDate, todayStr), ne(tokens.status, 'cancelled')));

    const [{ value: kioskTodayCount }] = await db
      .select({ value: count() })
      .from(tokens)
      .where(
        and(
          eq(tokens.officeId, office.id),
          eq(tokens.tokenDate, todayStr),
          eq(tokens.source, 'kiosk'),
          ne(tokens.status, 'cancelled')
        )
      );

    if (Number(totalTodayCount || 0) >= office.dailyCapacity) {
      return res.status(409).json({ error: 'Daily municipal office capacity has been reached. Please book an online slot for tomorrow.' });
    }
    if (Number(kioskTodayCount || 0) >= kioskDailyLimit) {
      return res.status(409).json({ error: 'Daily walk-in kiosk quota for this office is full. Please schedule an online appointment.' });
    }

    // Find an active slot for this office
    const [slot] = await db
      .select()
      .from(appointmentSlots)
      .where(and(eq(appointmentSlots.officeId, office.id), eq(appointmentSlots.isActive, true)))
      .orderBy(asc(appointmentSlots.startTime))
      .limit(1);
    if (!slot) {
      return res.status(400).json({ error: 'No active service slots configured for this office.' });
    }

    // Assign active counter for this office/department
    const [matchingCounter] = await db
      .select()
      .from(serviceCounters)
      .where(
        and(
          eq(serviceCounters.officeId, office.id),
          eq(serviceCounters.status, 'active'),
          eq(serviceCounters.isAvailable, true)
        )
      )
      .orderBy(asc(serviceCounters.completedCount), asc(serviceCounters.id))
      .limit(1);
    const assignedCounter = matchingCounter?.counterNumber || 'Counter 1';

    // Ensure a citizen user record exists (matched by mobile or dedicated kiosk walk-in citizen account)
    const [citizenRole] = await db.select().from(roles).where(eq(roles.name, 'citizen')).limit(1);
    if (!citizenRole) {
      return res.status(500).json({ error: 'Citizen role not configured.' });
    }

    let citizenUserId: number;
    if (cleanMobile) {
      const [existingUser] = await db.select().from(users).where(eq(users.mobile, cleanMobile)).limit(1);
      if (existingUser) {
        // Prevent duplicate active walk-in token for same mobile + office + service + date
        const [dup] = await db
          .select()
          .from(tokens)
          .where(
            and(
              eq(tokens.citizenUserId, existingUser.id),
              eq(tokens.officeId, office.id),
              eq(tokens.serviceId, service.id),
              eq(tokens.tokenDate, todayStr),
              inArray(tokens.status, ['booked', 'confirmed', 'waiting', 'serving'])
            )
          )
          .limit(1);
        if (dup) {
          return res.status(409).json({
            error: `An active token (${dup.tokenNumber}) is already issued for this mobile number and service today.`,
          });
        }
        citizenUserId = existingUser.id;
      } else {
        const [created] = await db
          .insert(users)
          .values({
            roleId: citizenRole.id,
            fullName: citizenName?.trim() || `Walk-In Citizen (${cleanMobile.slice(-4)})`,
            email: `kiosk.${cleanMobile}@walkin.karnataka-municipal.local`,
            mobile: cleanMobile,
            status: 'active',
            languagePref: language === 'kn' ? 'kn' : 'en',
          })
          .returning();
        await db.insert(citizenProfiles).values({ userId: created.id, totalRewardPoints: 0 }).onConflictDoNothing();
        citizenUserId = created.id;
      }
    } else {
      const guestEmail = 'kiosk.walkin@karnataka-municipal.local';
      const [guest] = await db.select().from(users).where(eq(users.email, guestEmail)).limit(1);
      if (guest) {
        citizenUserId = guest.id;
      } else {
        const [created] = await db
          .insert(users)
          .values({
            roleId: citizenRole.id,
            fullName: citizenName?.trim() || 'Walk-In Municipal Visitor',
            email: guestEmail,
            status: 'active',
            languagePref: language === 'kn' ? 'kn' : 'en',
          })
          .returning();
        await db.insert(citizenProfiles).values({ userId: created.id, totalRewardPoints: 0 }).onConflictDoNothing();
        citizenUserId = created.id;
      }
    }

    const result = await db.transaction(async (tx) => {
      const [{ value: todayOfficeTokens }] = await tx
        .select({ value: count() })
        .from(tokens)
        .where(and(eq(tokens.officeId, office.id), eq(tokens.tokenDate, todayStr)));

      const seq = Number(todayOfficeTokens || 0) + 1;
      const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const tokenNumber = `K-${office.officeCode}-${String(seq).padStart(3, '0')}-${suffix}`;
      const appointmentCode = `KSK-${todayStr.replace(/-/g, '')}-${String(seq).padStart(3, '0')}-${suffix}`;
      const applicationNumber = `APP-${todayStr.replace(/-/g, '')}-${String(seq).padStart(3, '0')}-${suffix}`;

      const [appt] = await tx
        .insert(appointments)
        .values({
          appointmentCode,
          citizenUserId,
          officeId: office.id,
          departmentId: service.departmentId,
          serviceId: service.id,
          slotId: slot.id,
          appointmentDate: todayStr,
          reportingTime: `Walk-In (${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})`,
          documentsConfirmed: true,
          priorityApplied: false,
          status: 'confirmed',
          source: 'kiosk',
          walkinMobile: cleanMobile || null,
        })
        .returning();

      const [tok] = await tx
        .insert(tokens)
        .values({
          tokenNumber,
          appointmentId: appt.id,
          citizenUserId,
          officeId: office.id,
          departmentId: service.departmentId,
          serviceId: service.id,
          counterNumber: assignedCounter,
          queueOrder: seq,
          priorityScore: 0,
          source: 'kiosk',
          arrivalStatus: 'arrived',
          arrivedAt: new Date(),
          status: 'waiting',
          tokenDate: todayStr,
        })
        .returning();

      const [appRow] = await tx
        .insert(applications)
        .values({
          applicationNumber,
          appointmentId: appt.id,
          citizenUserId,
          serviceId: service.id,
          officeId: office.id,
          status: 'submitted',
          remarks: 'Walk-in kiosk token issued at municipal office.',
        })
        .returning();

      await tx.insert(applicationStageHistory).values({
        applicationId: appRow.id,
        stage: 'application_submitted',
        remarks: 'Issued at Self-Service Municipal Kiosk',
        actorUserId: citizenUserId,
        actorRole: 'citizen',
      });

      await tx.insert(queueTransactions).values({
        tokenId: tok.id,
        actorUserId: citizenUserId,
        fromStatus: 'new',
        toStatus: 'waiting',
        counterNumber: assignedCounter,
        notes: 'Self-service kiosk walk-in token generated',
      });

      return { appt, tok, appRow };
    });

    const prediction = await computeSmartQueuePrediction({
      officeId: office.id,
      serviceId: service.id,
      departmentId: service.departmentId,
      dateStr: todayStr,
    });

    emitQueueUpdate(office.id, {
      action: 'kiosk_token_created',
      tokenNumber: result.tok.tokenNumber,
      officeId: office.id,
    });

    const payload = {
      tokenNumber: result.tok.tokenNumber,
      appointmentCode: result.appt.appointmentCode,
      applicationNumber: result.appRow.applicationNumber,
      assignedCounter,
      officeNameEn: office.nameEn,
      officeNameKn: office.nameKn,
      officeAddress: office.address,
      serviceNameEn: service.nameEn,
      serviceNameKn: service.nameKn,
      departmentNameEn: dept?.nameEn || 'Municipal Services',
      appointmentDate: todayStr,
      reportingTime: result.appt.reportingTime,
      feeInr: service.feeInr,
      maskedMobile: maskMobile(cleanMobile),
      prediction,
    };

    if (idempotencyKey) {
      await db
        .insert(idempotencyKeys)
        .values({
          key: idempotencyKey,
          scope: 'kiosk_walkin',
          userId: citizenUserId,
          statusCode: 201,
          responseJson: JSON.stringify(payload),
        })
        .onConflictDoNothing({ target: idempotencyKeys.key });
    }

    res.status(201).json(payload);
  } catch (err) {
    console.error('Kiosk walk-in token error:', err);
    res.status(500).json({ error: 'Unable to generate walk-in token.' });
  }
});

// =========================================================================
// 2. MULTIPLE COUNTER MANAGEMENT & REASONED TOKEN TRANSFER
// =========================================================================
router.get('/counters', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureDatabaseSeeded();
    const user = req.authUser!;
    let officeId = parseOptionalPositiveInt(req.query.officeId);
    if (user.role === 'employee' && user.employeeProfile) {
      officeId = user.employeeProfile.officeId;
    }
    const conditions = officeId ? [eq(serviceCounters.officeId, officeId)] : [];

    const rows = await db
      .select({
        counter: serviceCounters,
        officeNameEn: municipalOffices.nameEn,
        departmentNameEn: departments.nameEn,
        employeeName: users.fullName,
        currentTokenNumber: tokens.tokenNumber,
      })
      .from(serviceCounters)
      .innerJoin(municipalOffices, eq(serviceCounters.officeId, municipalOffices.id))
      .innerJoin(departments, eq(serviceCounters.departmentId, departments.id))
      .leftJoin(users, eq(serviceCounters.assignedEmployeeId, users.id))
      .leftJoin(tokens, eq(serviceCounters.currentTokenId, tokens.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(asc(serviceCounters.officeId), asc(serviceCounters.counterNumber));

    res.json({
      counters: rows.map((r) => ({
        ...r.counter,
        officeNameEn: r.officeNameEn,
        departmentNameEn: r.departmentNameEn,
        employeeName: r.employeeName,
        currentTokenNumber: r.currentTokenNumber,
      })),
    });
  } catch (err) {
    console.error('List counters error:', err);
    res.status(500).json({ error: 'Unable to load service counters.' });
  }
});

router.post('/counters', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { officeId, departmentId, counterNumber, assignedEmployeeId, status } = req.body as {
      officeId?: number;
      departmentId?: number;
      counterNumber?: string;
      assignedEmployeeId?: number | null;
      status?: string;
    };

    if (!officeId || !departmentId || !counterNumber?.trim()) {
      return res.status(400).json({ error: 'Office, department, and counter number are required.' });
    }

    const [office] = await db.select().from(municipalOffices).where(eq(municipalOffices.id, Number(officeId))).limit(1);
    if (!office) return res.status(404).json({ error: 'Municipal office not found.' });

    const cleanNum = counterNumber.trim();
    const counterCode = `${office.officeCode}-${cleanNum.replace(/\s+/g, '').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const [created] = await db
      .insert(serviceCounters)
      .values({
        counterCode,
        officeId: Number(officeId),
        departmentId: Number(departmentId),
        counterNumber: cleanNum,
        assignedEmployeeId: assignedEmployeeId ? Number(assignedEmployeeId) : null,
        status: status && ['active', 'paused', 'closed'].includes(status) ? status : 'active',
        isAvailable: status !== 'closed' && status !== 'paused',
      })
      .returning();

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'COUNTER_CREATED',
      entityType: 'service_counters',
      entityId: created.id,
      newValue: created,
      ipAddress: req.ip,
    });

    res.status(201).json({ counter: created });
  } catch (err: unknown) {
    const msg = err instanceof Error && err.message.includes('unique')
      ? 'A counter with this number already exists in the selected office.'
      : 'Unable to create counter.';
    res.status(400).json({ error: msg });
  }
});

router.patch('/counters/:id', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(serviceCounters).where(eq(serviceCounters.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Counter not found.' });

    const { status, isAvailable, assignedEmployeeId, departmentId } = req.body as {
      status?: string;
      isAvailable?: boolean;
      assignedEmployeeId?: number | null;
      departmentId?: number;
    };

    if (req.authUser!.role === 'employee') {
      if (assignedEmployeeId !== undefined || departmentId !== undefined) {
        return res.status(403).json({
          error: 'Only the Municipal Administrator can assign officers or departments to counters.',
        });
      }
      const profile = req.authUser!.employeeProfile;
      if (
        !profile ||
        existing.officeId !== profile.officeId ||
        !officerHasDepartmentAccess(req.authUser!, existing.departmentId) ||
        (existing.assignedEmployeeId != null && existing.assignedEmployeeId !== req.authUser!.id) ||
        (existing.assignedEmployeeId == null && existing.counterNumber !== profile.counterNumber)
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only manage their own assigned counter and departments.',
        });
      }
    }

    const nextStatus = status && ['active', 'paused', 'closed'].includes(status) ? status : existing.status;
    const nextAvailable = typeof isAvailable === 'boolean' ? isAvailable : nextStatus === 'active';

    const updateValues: Partial<typeof serviceCounters.$inferInsert> = {
      status: nextStatus,
      isAvailable: nextAvailable,
      updatedAt: new Date(),
    };
    if (req.authUser!.role === 'admin') {
      if (assignedEmployeeId !== undefined) updateValues.assignedEmployeeId = assignedEmployeeId;
      if (departmentId !== undefined) updateValues.departmentId = Number(departmentId);
    }

    const [updated] = await db
      .update(serviceCounters)
      .set(updateValues)
      .where(eq(serviceCounters.id, id))
      .returning();

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'COUNTER_UPDATED',
      entityType: 'service_counters',
      entityId: id,
      previousValue: { status: existing.status, isAvailable: existing.isAvailable, assignedEmployeeId: existing.assignedEmployeeId },
      newValue: { status: updated.status, isAvailable: updated.isAvailable, assignedEmployeeId: updated.assignedEmployeeId },
      ipAddress: req.ip,
    });

    emitQueueUpdate(existing.officeId, { action: 'counter_updated', counterId: id });
    res.json({ counter: updated });
  } catch (err) {
    console.error('Update counter error:', err);
    res.status(500).json({ error: 'Unable to update counter.' });
  }
});

router.post('/counters/transfer-token', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const { tokenId, targetCounterNumber, targetDepartmentId, reason } = req.body as {
      tokenId?: number;
      targetCounterNumber?: string;
      targetDepartmentId?: number;
      reason?: string;
    };

    const parsedTokenId = parsePositiveInt(tokenId);
    if (!parsedTokenId || !targetCounterNumber?.trim() || !reason?.trim()) {
      return res.status(400).json({ error: 'Valid token ID, target counter number, and transfer reason are required.' });
    }

    const parsedTargetDeptId =
      targetDepartmentId !== undefined && targetDepartmentId !== null
        ? parsePositiveInt(targetDepartmentId)
        : null;
    if (targetDepartmentId !== undefined && targetDepartmentId !== null && parsedTargetDeptId === null) {
      return res.status(400).json({ error: 'Invalid target department ID.' });
    }
    if (parsedTargetDeptId !== null) {
      const [deptExists] = await db
        .select({ id: departments.id })
        .from(departments)
        .where(eq(departments.id, parsedTargetDeptId))
        .limit(1);
      if (!deptExists) {
        return res.status(404).json({ error: 'Target department not found.' });
      }
    }

    if (req.authUser!.role === 'employee') {
      if (!req.authUser!.employeeProfile) {
        return res.status(403).json({ error: 'Municipal Officer profile assignment is required.' });
      }
      if (req.authUser!.employeeProfile.canTransferTokens === false) {
        return res.status(403).json({ error: 'You do not have permission to transfer tokens between counters.' });
      }
      const [checkTok] = await db
        .select({ officeId: tokens.officeId, departmentId: tokens.departmentId })
        .from(tokens)
        .where(eq(tokens.id, parsedTokenId))
        .limit(1);
      if (
        checkTok &&
        (checkTok.officeId !== req.authUser!.employeeProfile.officeId ||
          !officerHasDepartmentAccess(req.authUser!, checkTok.departmentId))
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only transfer tokens from their assigned municipal office and departments.',
        });
      }
    }

    const updated = await db.transaction(async (tx) => {
      const [tok] = await tx.select().from(tokens).where(eq(tokens.id, parsedTokenId)).limit(1);
      if (!tok) return null;

      const prevState = {
        counterNumber: tok.counterNumber,
        departmentId: tok.departmentId,
        status: tok.status,
      };

      const [nextTok] = await tx
        .update(tokens)
        .set({
          counterNumber: targetCounterNumber.trim(),
          departmentId: parsedTargetDeptId ?? tok.departmentId,
          transferReason: reason.trim(),
          status: tok.status === 'serving' ? 'waiting' : tok.status,
        })
        .where(eq(tokens.id, tok.id))
        .returning();

      await tx.insert(queueTransactions).values({
        tokenId: tok.id,
        actorUserId: req.authUser!.id,
        fromStatus: tok.status,
        toStatus: nextTok.status,
        counterNumber: targetCounterNumber.trim(),
        notes: `Transferred from ${tok.counterNumber || 'Unassigned'} to ${targetCounterNumber.trim()} — Reason: ${reason.trim()}`,
      });

      return { prevState, nextTok };
    });

    if (!updated) return res.status(404).json({ error: 'Token not found.' });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'TOKEN_TRANSFERRED_WITH_REASON',
      entityType: 'tokens',
      entityId: updated.nextTok.id,
      relatedTokenId: updated.nextTok.id,
      previousValue: updated.prevState,
      newValue: {
        counterNumber: updated.nextTok.counterNumber,
        departmentId: updated.nextTok.departmentId,
        reason: reason.trim(),
      },
      ipAddress: req.ip,
    });

    await createInAppNotification({
      userId: updated.nextTok.citizenUserId,
      title: `Token ${updated.nextTok.tokenNumber} Transferred`,
      message: `Your token has been transferred to ${targetCounterNumber.trim()}. Reason: ${reason.trim()}.`,
      type: 'queue',
    });

    emitQueueUpdate(updated.nextTok.officeId, {
      action: 'token_transferred',
      tokenId: updated.nextTok.id,
      targetCounterNumber: targetCounterNumber.trim(),
    });

    res.json({ token: updated.nextTok });
  } catch (err) {
    console.error('Transfer token error:', err);
    res.status(500).json({ error: 'Unable to transfer token.' });
  }
});

// =========================================================================
// 3. SMART APPOINTMENT RESCHEDULING (Configurable Rules + Holiday & Capacity Check)
// =========================================================================
router.patch('/appointments/:id/reschedule', requireAuth, requireRole('citizen', 'admin'), async (req: AuthRequest, res) => {
  try {
    const appointmentId = Number(req.params.id);
    const { newDate, newSlotId } = req.body as { newDate?: string; newSlotId?: number };

    if (!newDate || !/^\d{4}-\d{2}-\d{2}$/.test(newDate) || !newSlotId) {
      return res.status(400).json({ error: 'Valid new appointment date (YYYY-MM-DD) and slot are required.' });
    }

    const [appt] = await db.select().from(appointments).where(eq(appointments.id, appointmentId)).limit(1);
    if (!appt) return res.status(404).json({ error: 'Appointment not found.' });

    if (req.authUser!.role === 'citizen' && appt.citizenUserId !== req.authUser!.id) {
      return res.status(403).json({ error: 'You can only reschedule your own appointments.' });
    }
    if (!['booked', 'confirmed', 'rescheduled'].includes(appt.status)) {
      return res.status(400).json({ error: `Cannot reschedule an appointment with status "${appt.status}".` });
    }

    const maxReschedules = await getSettingNumber('max_reschedules_per_appointment', 2);
    if (req.authUser!.role === 'citizen' && appt.rescheduleCount >= maxReschedules) {
      return res.status(400).json({
        error: `Maximum reschedule limit (${maxReschedules}) reached for this appointment.`,
      });
    }

    // Check holidays & weekly schedule
    const [year, month, day] = newDate.split('-').map(Number);
    const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const [schedule] = await db
      .select()
      .from(officeSchedules)
      .where(and(eq(officeSchedules.officeId, appt.officeId), eq(officeSchedules.dayOfWeek, dayOfWeek)))
      .limit(1);
    if (schedule?.isWeeklyHoliday) {
      return res.status(400).json({ error: 'Selected date is a weekly municipal office holiday.' });
    }
    const [holiday] = await db
      .select()
      .from(officeHolidays)
      .where(
        and(
          eq(officeHolidays.holidayDate, newDate),
          or(eq(officeHolidays.officeId, appt.officeId), isNull(officeHolidays.officeId))
        )
      )
      .limit(1);
    if (holiday && holiday.isOfficeClosed !== false) {
      return res.status(400).json({ error: `Selected date is a holiday: ${holiday.title}.` });
    }

    const [slot] = await db
      .select()
      .from(appointmentSlots)
      .where(and(eq(appointmentSlots.id, Number(newSlotId)), eq(appointmentSlots.officeId, appt.officeId)))
      .limit(1);
    if (!slot || !slot.isActive) {
      return res.status(404).json({ error: 'Selected time slot is unavailable for this office.' });
    }

    const result = await db.transaction(async (tx) => {
      const [{ value: bookedInSlot }] = await tx
        .select({ value: count() })
        .from(appointments)
        .where(
          and(
            eq(appointments.officeId, appt.officeId),
            eq(appointments.slotId, slot.id),
            eq(appointments.appointmentDate, newDate),
            inArray(appointments.status, ['booked', 'confirmed', 'rescheduled']),
            ne(appointments.id, appt.id)
          )
        );
      if (Number(bookedInSlot || 0) >= slot.maxCapacity) {
        return { error: 'Selected time slot is already at full capacity.' };
      }

      // Prevent duplicate booking for same citizen + service + date
      const [dup] = await tx
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.citizenUserId, appt.citizenUserId),
            eq(appointments.serviceId, appt.serviceId),
            eq(appointments.appointmentDate, newDate),
            inArray(appointments.status, ['booked', 'confirmed', 'rescheduled']),
            ne(appointments.id, appt.id)
          )
        )
        .limit(1);
      if (dup) {
        return { error: 'You already have an appointment for this service on the selected date.' };
      }

      const [updatedAppt] = await tx
        .update(appointments)
        .set({
          appointmentDate: newDate,
          slotId: slot.id,
          reportingTime: slot.slotLabel,
          status: 'rescheduled',
          rescheduleCount: appt.rescheduleCount + 1,
          rescheduledFromDate: appt.appointmentDate,
        })
        .where(eq(appointments.id, appt.id))
        .returning();

      const [updatedToken] = await tx
        .update(tokens)
        .set({
          tokenDate: newDate,
          status: 'waiting',
        })
        .where(eq(tokens.appointmentId, appt.id))
        .returning();

      if (updatedToken) {
        await tx.insert(queueTransactions).values({
          tokenId: updatedToken.id,
          actorUserId: req.authUser!.id,
          fromStatus: 'booked',
          toStatus: 'waiting',
          notes: `Appointment rescheduled from ${appt.appointmentDate} to ${newDate} (${slot.slotLabel})`,
        });
      }

      return { updatedAppt, updatedToken };
    });

    if ('error' in result) {
      return res.status(409).json({ error: result.error });
    }

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'APPOINTMENT_RESCHEDULED',
      entityType: 'appointments',
      entityId: appt.id,
      relatedTokenId: result.updatedToken?.id ?? null,
      previousValue: { date: appt.appointmentDate, slotId: appt.slotId, reportingTime: appt.reportingTime },
      newValue: { date: newDate, slotId: slot.id, reportingTime: slot.slotLabel },
      ipAddress: req.ip,
    });

    await createInAppNotification({
      userId: appt.citizenUserId,
      title: `Appointment Rescheduled (${appt.appointmentCode})`,
      message: `Your appointment has been rescheduled to ${newDate} (${slot.slotLabel}).`,
      type: 'reminder',
    });

    await createAppointmentChangeReminder({
      appointmentId: appt.id,
      changeType: 'rescheduled',
      oldDate: appt.appointmentDate,
      newDate,
      newSlotLabel: slot.slotLabel,
    }).catch((e) => console.warn('Reschedule reminder hook skipped:', e));

    emitQueueUpdate(appt.officeId, { action: 'appointment_rescheduled', appointmentId: appt.id });
    res.json({ appointment: result.updatedAppt, token: result.updatedToken });
  } catch (err) {
    console.error('Reschedule error:', err);
    res.status(500).json({ error: 'Unable to reschedule appointment.' });
  }
});

// =========================================================================
// 4. APPLICATION TRACKING TIMELINE (6 Stages + Timestamps + Notifications)
// =========================================================================
router.get('/applications/:id/timeline', requireAuth, async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const [appRow] = await db.select().from(applications).where(eq(applications.id, appId)).limit(1);
    if (!appRow) return res.status(404).json({ error: 'Application not found.' });

    if (req.authUser!.role === 'citizen' && appRow.citizenUserId !== req.authUser!.id) {
      return res.status(403).json({ error: 'Access denied to this application timeline.' });
    }
    if (req.authUser!.role === 'employee') {
      const profile = req.authUser!.employeeProfile;
      const [svcRow] = await db
        .select({ departmentId: services.departmentId })
        .from(services)
        .where(eq(services.id, appRow.serviceId))
        .limit(1);
      if (
        !profile ||
        appRow.officeId !== profile.officeId ||
        !svcRow ||
        !officerHasDepartmentAccess(req.authUser!, svcRow.departmentId)
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only inspect timelines for applications in their assigned municipal office and departments.',
        });
      }
    }

    const stages = await db
      .select({
        entry: applicationStageHistory,
        actorName: users.fullName,
      })
      .from(applicationStageHistory)
      .leftJoin(users, eq(applicationStageHistory.actorUserId, users.id))
      .where(eq(applicationStageHistory.applicationId, appId))
      .orderBy(asc(applicationStageHistory.createdAt));

    // Synthesize initial submitted entry if legacy record had no history rows yet
    const timeline =
      stages.length > 0
        ? stages.map((s) => ({
            ...s.entry,
            actorName: s.actorName || 'Municipal System',
          }))
        : [
            {
              id: 0,
              applicationId: appRow.id,
              stage: 'application_submitted',
              remarks: appRow.remarks || 'Application registered with municipal portal.',
              actorUserId: appRow.citizenUserId,
              actorRole: 'citizen',
              actorName: 'Citizen Portal',
              createdAt: appRow.createdAt,
            },
          ];

    res.json({
      application: appRow,
      stagesOrder: APPLICATION_STAGES,
      timeline,
    });
  } catch (err) {
    console.error('Timeline fetch error:', err);
    res.status(500).json({ error: 'Unable to fetch application timeline.' });
  }
});

router.post('/applications/:id/stage', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const { stage, remarks } = req.body as { stage?: string; remarks?: string };

    if (!stage || !(APPLICATION_STAGES as readonly string[]).includes(stage)) {
      return res.status(400).json({ error: `Invalid stage. Allowed: ${APPLICATION_STAGES.join(', ')}` });
    }

    const [appRow] = await db.select().from(applications).where(eq(applications.id, appId)).limit(1);
    if (!appRow) return res.status(404).json({ error: 'Application not found.' });

    if (req.authUser!.role === 'employee') {
      const [appSvc] = await db
        .select({ departmentId: services.departmentId })
        .from(services)
        .where(eq(services.id, appRow.serviceId))
        .limit(1);
      if (
        !req.authUser!.employeeProfile ||
        appRow.officeId !== req.authUser!.employeeProfile.officeId ||
        (appSvc && !officerHasDepartmentAccess(req.authUser!, appSvc.departmentId))
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only update application stages for their assigned municipal office and departments.',
        });
      }
      if (
        appRow.assignedEmployeeId !== null &&
        appRow.assignedEmployeeId !== req.authUser!.id
      ) {
        return res.status(403).json({
          error: 'This application is currently assigned to another Municipal Officer.',
        });
      }
    }

    const statusMap: Record<string, string> = {
      application_submitted: 'submitted',
      documents_under_verification: 'under_review',
      verification_completed: 'under_review',
      approved: 'approved',
      rejected: 'rejected',
      processing: 'approved',
      service_completed: 'approved',
    };

    const nextAppStatus = statusMap[stage] || appRow.status;

    const [insertedStage] = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(applicationStageHistory)
        .values({
          applicationId: appId,
          stage,
          remarks: remarks?.trim() || null,
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
        })
        .returning();

      await tx
        .update(applications)
        .set({
          status: nextAppStatus,
          assignedEmployeeId: req.authUser!.id,
          remarks: remarks?.trim() || appRow.remarks,
          updatedAt: new Date(),
        })
        .where(eq(applications.id, appId));

      return inserted;
    });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'APPLICATION_STAGE_UPDATED',
      entityType: 'applications',
      entityId: appId,
      relatedApplicationId: appId,
      previousValue: { status: appRow.status },
      newValue: { stage, status: nextAppStatus, remarks: remarks?.trim() || null },
      ipAddress: req.ip,
    });

    const stageLabel = stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    await createInAppNotification({
      userId: appRow.citizenUserId,
      title: `Application ${appRow.applicationNumber}: ${stageLabel}`,
      message: remarks?.trim()
        ? `Stage updated to ${stageLabel}. Remarks: ${remarks.trim()}`
        : `Your municipal application has progressed to ${stageLabel}.`,
      type: 'application',
    });

    res.status(201).json({ stageEntry: insertedStage, applicationStatus: nextAppStatus });
  } catch (err) {
    console.error('Stage update error:', err);
    res.status(500).json({ error: 'Unable to update application stage.' });
  }
});

// =========================================================================
// 6. CITIZEN FEEDBACK SYSTEM (Duplicate-Prevented + Admin Analytics)
// =========================================================================
router.post('/feedback', requireAuth, requireRole('citizen'), async (req: AuthRequest, res) => {
  try {
    const { appointmentId, rating, feedbackText, problemReport, suggestions } = req.body as {
      appointmentId?: number;
      rating?: number;
      feedbackText?: string;
      problemReport?: string;
      suggestions?: string;
    };

    const numRating = Number(rating);
    if (!appointmentId || !Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      return res.status(400).json({ error: 'Select a completed appointment and an integer rating from 1 to 5.' });
    }

    const [appt] = await db.select().from(appointments).where(eq(appointments.id, Number(appointmentId))).limit(1);
    if (!appt || appt.citizenUserId !== req.authUser!.id) {
      return res.status(404).json({ error: 'Appointment not found for your account.' });
    }

    const [tok] = await db.select().from(tokens).where(eq(tokens.appointmentId, appt.id)).limit(1);
    if (appt.status !== 'completed' && tok?.status !== 'completed') {
      return res.status(400).json({ error: 'Feedback can only be submitted after your service is completed.' });
    }

    const [existing] = await db
      .select()
      .from(citizenFeedback)
      .where(eq(citizenFeedback.appointmentId, appt.id))
      .limit(1);
    if (existing) {
      return res.status(409).json({ error: 'Feedback has already been submitted for this completed appointment.' });
    }

    const [created] = await db
      .insert(citizenFeedback)
      .values({
        appointmentId: appt.id,
        citizenUserId: req.authUser!.id,
        officeId: appt.officeId,
        departmentId: appt.departmentId,
        employeeUserId: tok?.assignedEmployeeId || null,
        rating: numRating,
        feedbackText: feedbackText?.trim() || null,
        problemReport: problemReport?.trim() || null,
        suggestions: suggestions?.trim() || null,
      })
      .returning();

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'citizen',
      action: 'CITIZEN_FEEDBACK_SUBMITTED',
      entityType: 'citizen_feedback',
      entityId: created.id,
      relatedTokenId: tok?.id ?? null,
      newValue: { rating: numRating, appointmentId: appt.id },
      ipAddress: req.ip,
    });

    res.status(201).json({ feedback: created });
  } catch (err) {
    console.error('Submit feedback error:', err);
    res.status(500).json({ error: 'Unable to submit feedback.' });
  }
});

router.get('/feedback/my', requireAuth, requireRole('citizen'), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(citizenFeedback)
      .where(eq(citizenFeedback.citizenUserId, req.authUser!.id))
      .orderBy(desc(citizenFeedback.createdAt));
    res.json({ feedback: rows });
  } catch (err) {
    console.error('My feedback error:', err);
    res.status(500).json({ error: 'Unable to load your submitted feedback.' });
  }
});

router.get('/feedback/analytics', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const allFeedback = await db
      .select({
        fb: citizenFeedback,
        departmentName: departments.nameEn,
        officeName: municipalOffices.nameEn,
        citizenName: users.fullName,
      })
      .from(citizenFeedback)
      .innerJoin(departments, eq(citizenFeedback.departmentId, departments.id))
      .innerJoin(municipalOffices, eq(citizenFeedback.officeId, municipalOffices.id))
      .innerJoin(users, eq(citizenFeedback.citizenUserId, users.id))
      .orderBy(desc(citizenFeedback.createdAt));

    const employeeIds = Array.from(
      new Set(allFeedback.map((f) => f.fb.employeeUserId).filter((id): id is number => id != null))
    );
    const empUsers = employeeIds.length
      ? await db.select({ id: users.id, fullName: users.fullName }).from(users).where(inArray(users.id, employeeIds))
      : [];
    const empMap = new Map(empUsers.map((u) => [u.id, u.fullName]));

    const deptAgg = new Map<string, { sum: number; count: number }>();
    const empAgg = new Map<string, { sum: number; count: number }>();
    const dist = [0, 0, 0, 0, 0];

    let totalRating = 0;
    for (const row of allFeedback) {
      totalRating += row.fb.rating;
      if (row.fb.rating >= 1 && row.fb.rating <= 5) dist[row.fb.rating - 1]++;
      const d = deptAgg.get(row.departmentName) || { sum: 0, count: 0 };
      d.sum += row.fb.rating;
      d.count += 1;
      deptAgg.set(row.departmentName, d);

      const empName = row.fb.employeeUserId ? empMap.get(row.fb.employeeUserId) || `Officer #${row.fb.employeeUserId}` : 'Unassigned Counter';
      const e = empAgg.get(empName) || { sum: 0, count: 0 };
      e.sum += row.fb.rating;
      e.count += 1;
      empAgg.set(empName, e);
    }

    res.json({
      totalResponses: allFeedback.length,
      overallAverage: allFeedback.length ? Number((totalRating / allFeedback.length).toFixed(2)) : 0,
      ratingDistribution: [1, 2, 3, 4, 5].map((star, idx) => ({ star, count: dist[idx] })),
      byDepartment: Array.from(deptAgg.entries()).map(([department, v]) => ({
        department,
        averageRating: Number((v.sum / v.count).toFixed(2)),
        responses: v.count,
      })),
      byEmployee: Array.from(empAgg.entries()).map(([employee, v]) => ({
        employee,
        averageRating: Number((v.sum / v.count).toFixed(2)),
        responses: v.count,
      })),
      recent: allFeedback.slice(0, 25).map((r) => ({
        ...r.fb,
        departmentName: r.departmentName,
        officeName: r.officeName,
        citizenName: r.citizenName,
        employeeName: r.fb.employeeUserId ? empMap.get(r.fb.employeeUserId) || null : null,
      })),
    });
  } catch (err) {
    console.error('Feedback analytics error:', err);
    res.status(500).json({ error: 'Unable to load feedback analytics.' });
  }
});

// =========================================================================
// 7. PRIORITY QUEUE MANAGEMENT (Statutory / Official Verification & Audit)
// =========================================================================
router.post('/priority/request', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { tokenId, priorityCategory, reason } = req.body as {
      tokenId?: number;
      priorityCategory?: string;
      reason?: string;
    };

    if (!tokenId || !priorityCategory || !reason?.trim()) {
      return res.status(400).json({ error: 'Token ID, official priority category, and justification reason are required.' });
    }
    if (!(ALLOWED_PRIORITY_CATEGORIES as readonly string[]).includes(priorityCategory)) {
      return res.status(400).json({ error: `Invalid priority category. Allowed: ${ALLOWED_PRIORITY_CATEGORIES.join(', ')}` });
    }

    const parsedTokenId = parsePositiveInt(tokenId);
    if (!parsedTokenId) {
      return res.status(400).json({ error: 'Valid positive integer tokenId is required.' });
    }

    const [tok] = await db.select().from(tokens).where(eq(tokens.id, parsedTokenId)).limit(1);
    if (!tok) return res.status(404).json({ error: 'Token not found.' });

    if (req.authUser!.role === 'citizen' && tok.citizenUserId !== req.authUser!.id) {
      return res.status(403).json({ error: 'You may only request priority verification for your own token.' });
    }
    if (req.authUser!.role === 'employee') {
      const profile = req.authUser!.employeeProfile;
      if (!profile || tok.officeId !== profile.officeId || !officerHasDepartmentAccess(req.authUser!, tok.departmentId)) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only request priority for tokens in their assigned municipal office and departments.',
        });
      }
    }

    const [created] = await db
      .insert(priorityApprovals)
      .values({
        tokenId: tok.id,
        appointmentId: tok.appointmentId,
        citizenUserId: tok.citizenUserId,
        priorityCategory,
        reason: reason.trim(),
        status: 'pending',
        requestedByUserId: req.authUser!.id,
      })
      .returning();

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'PRIORITY_REQUESTED',
      entityType: 'priority_approvals',
      entityId: created.id,
      relatedTokenId: tok.id,
      newValue: { priorityCategory, reason: reason.trim(), status: 'pending' },
      ipAddress: req.ip,
    });

    res.status(201).json({ request: created });
  } catch (err) {
    console.error('Priority request error:', err);
    res.status(500).json({ error: 'Unable to submit priority request.' });
  }
});

router.get('/priority', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    let scopeCondition = undefined;
    if (user.role === 'citizen') {
      scopeCondition = eq(priorityApprovals.citizenUserId, user.id);
    } else if (user.role === 'employee') {
      const profile = user.employeeProfile;
      if (!profile) {
        return res.status(403).json({ error: 'Municipal Officer profile assignment is required.' });
      }
      const assignedDeptIds = getOfficerAssignedDepartmentIds(user);
      scopeCondition =
        assignedDeptIds.length > 0
          ? and(eq(tokens.officeId, profile.officeId), inArray(tokens.departmentId, assignedDeptIds))
          : eq(tokens.officeId, profile.officeId);
    }

    const rows = await db
      .select({
        req: priorityApprovals,
        tokenNumber: tokens.tokenNumber,
        tokenStatus: tokens.status,
        citizenName: users.fullName,
        officeName: municipalOffices.nameEn,
      })
      .from(priorityApprovals)
      .innerJoin(tokens, eq(priorityApprovals.tokenId, tokens.id))
      .innerJoin(users, eq(priorityApprovals.citizenUserId, users.id))
      .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
      .where(scopeCondition)
      .orderBy(desc(priorityApprovals.createdAt))
      .limit(100);

    res.json({
      categories: ALLOWED_PRIORITY_CATEGORIES,
      policyNote:
        'Statutory and officially verified priority categories always take precedence over reward-point eligibility and require explicit officer/administrator approval.',
      approvals: rows.map((r) => ({
        ...r.req,
        tokenNumber: r.tokenNumber,
        tokenStatus: r.tokenStatus,
        citizenName: r.citizenName,
        officeName: r.officeName,
      })),
    });
  } catch (err) {
    console.error('Priority list error:', err);
    res.status(500).json({ error: 'Unable to load priority approvals.' });
  }
});

router.patch('/priority/:id/review', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { decision, reviewRemarks } = req.body as { decision?: 'approved' | 'rejected'; reviewRemarks?: string };
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
    }

    const [existing] = await db.select().from(priorityApprovals).where(eq(priorityApprovals.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Priority request not found.' });

    const [tok] = await db.select().from(tokens).where(eq(tokens.id, existing.tokenId)).limit(1);
    if (!tok) return res.status(404).json({ error: 'Associated token not found.' });

    if (req.authUser!.role === 'employee') {
      if (
        !req.authUser!.employeeProfile ||
        tok.officeId !== req.authUser!.employeeProfile.officeId ||
        !officerHasDepartmentAccess(req.authUser!, tok.departmentId)
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only review priority requests for their assigned municipal office and departments.',
        });
      }
    }

    const prevTokenScore = tok.priorityScore;
    const prevCategory = tok.priorityCategory;

    const [updatedReq] = await db.transaction(async (tx) => {
      const updated = await tx
        .update(priorityApprovals)
        .set({
          status: decision,
          reviewedByUserId: req.authUser!.id,
          reviewRemarks: reviewRemarks?.trim() || null,
          reviewedAt: new Date(),
        })
        .where(eq(priorityApprovals.id, id))
        .returning();

      if (decision === 'approved') {
        // Statutory / official priority score = 100 (always outranks standard 0 and reward-based 10)
        const statutoryScore = existing.priorityCategory === 'medical_emergency' ? 150 : 100;
        await tx
          .update(tokens)
          .set({
            priorityScore: Math.max(tok.priorityScore, statutoryScore),
            priorityCategory: existing.priorityCategory,
          })
          .where(eq(tokens.id, tok.id));

        await tx.insert(queueTransactions).values({
          tokenId: tok.id,
          actorUserId: req.authUser!.id,
          fromStatus: tok.status,
          toStatus: tok.status,
          notes: `Official priority approved (${existing.priorityCategory}): ${existing.reason}`,
        });
      }

      return updated;
    });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: decision === 'approved' ? 'PRIORITY_APPROVED' : 'PRIORITY_REJECTED',
      entityType: 'priority_approvals',
      entityId: id,
      relatedTokenId: tok.id,
      previousValue: { status: existing.status, priorityScore: prevTokenScore, priorityCategory: prevCategory },
      newValue: { status: decision, priorityCategory: existing.priorityCategory, reviewRemarks: reviewRemarks?.trim() || null },
      ipAddress: req.ip,
    });

    await createInAppNotification({
      userId: existing.citizenUserId,
      title: `Priority Request ${decision === 'approved' ? 'Approved' : 'Rejected'} (${tok.tokenNumber})`,
      message:
        decision === 'approved'
          ? `Your official priority request (${existing.priorityCategory.replace(/_/g, ' ')}) has been verified and applied to Token ${tok.tokenNumber}.`
          : `Your priority request for Token ${tok.tokenNumber} was not approved. ${reviewRemarks?.trim() || ''}`,
      type: 'queue',
    });

    emitQueueUpdate(tok.officeId, { action: 'priority_reviewed', tokenId: tok.id, decision });
    res.json({ approval: updatedReq });
  } catch (err) {
    console.error('Review priority error:', err);
    res.status(500).json({ error: 'Unable to review priority request.' });
  }
});

// =========================================================================
// 8. COMPLAINT ESCALATION SYSTEM (SLA Deadlines + Admin Notifications)
// =========================================================================
router.get('/complaints/escalations', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const slaHours = await getSettingNumber('complaint_sla_hours', 72);
    const now = Date.now();
    const user = req.authUser!;

    let complaintScopeCondition = undefined;
    if (user.role === 'employee' && user.employeeProfile) {
      const [officeRow] = await db
        .select({ id: municipalOffices.id, districtId: municipalOffices.districtId })
        .from(municipalOffices)
        .where(eq(municipalOffices.id, user.employeeProfile.officeId))
        .limit(1);
      complaintScopeCondition = officeRow
        ? or(eq(civicComplaints.officeId, officeRow.id), eq(civicComplaints.districtId, officeRow.districtId))
        : eq(civicComplaints.officeId, user.employeeProfile.officeId);
    }

    const rows = await db
      .select({
        complaint: civicComplaints,
        citizenName: users.fullName,
      })
      .from(civicComplaints)
      .innerJoin(users, eq(civicComplaints.citizenUserId, users.id))
      .where(complaintScopeCondition)
      .orderBy(desc(civicComplaints.escalationLevel), desc(civicComplaints.createdAt))
      .limit(100);

    const assignments = await db
      .select({
        complaintId: complaintAssignments.complaintId,
        employeeName: users.fullName,
        assignedAt: complaintAssignments.assignedAt,
      })
      .from(complaintAssignments)
      .innerJoin(users, eq(complaintAssignments.employeeUserId, users.id))
      .orderBy(desc(complaintAssignments.assignedAt));

    const assignMap = new Map<number, string>();
    for (const a of assignments) {
      if (!assignMap.has(a.complaintId)) assignMap.set(a.complaintId, a.employeeName);
    }

    const escalationLogs = await db
      .select()
      .from(complaintEscalations)
      .orderBy(desc(complaintEscalations.createdAt))
      .limit(100);

    const enriched = rows.map((r) => {
      const deadline =
        r.complaint.resolutionDeadline ||
        new Date(new Date(r.complaint.createdAt).getTime() + slaHours * 3600 * 1000);
      const isUnresolved = !['resolved', 'verified_approved', 'rejected'].includes(r.complaint.status);
      const isOverdue = isUnresolved && deadline.getTime() < now;
      return {
        ...r.complaint,
        citizenName: r.citizenName,
        assignedEmployeeName: assignMap.get(r.complaint.id) || 'Unassigned',
        computedDeadline: deadline.toISOString(),
        isOverdue,
        hoursOverdue: isOverdue ? Math.max(1, Math.round((now - deadline.getTime()) / 3600000)) : 0,
        history: escalationLogs.filter((e) => e.complaintId === r.complaint.id),
      };
    });

    res.json({
      slaHours,
      overdueCount: enriched.filter((c) => c.isOverdue).length,
      escalatedCount: enriched.filter((c) => c.escalationLevel > 0).length,
      complaints: enriched,
    });
  } catch (err) {
    console.error('Escalations list error:', err);
    res.status(500).json({ error: 'Unable to load complaint escalation monitor.' });
  }
});

router.post('/complaints/check-escalations', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const slaHours = await getSettingNumber('complaint_sla_hours', 72);
    const now = new Date();

    const unresolved = await db
      .select()
      .from(civicComplaints)
      .where(inArray(civicComplaints.status, ['submitted', 'assigned', 'in_progress']));

    const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
    const adminUsers = adminRole
      ? await db.select({ id: users.id }).from(users).where(eq(users.roleId, adminRole.id))
      : [];

    const escalatedIds: number[] = [];

    for (const c of unresolved) {
      const deadline =
        c.resolutionDeadline || new Date(new Date(c.createdAt).getTime() + slaHours * 3600 * 1000);

      if (deadline.getTime() < now.getTime()) {
        const nextLevel = Math.min(3, (c.escalationLevel || 0) + 1);
        if (nextLevel > (c.escalationLevel || 0)) {
          await db
            .update(civicComplaints)
            .set({
              resolutionDeadline: deadline,
              escalationLevel: nextLevel,
              escalatedAt: now,
              updatedAt: now,
            })
            .where(eq(civicComplaints.id, c.id));

          await db.insert(complaintEscalations).values({
            complaintId: c.id,
            escalationLevel: nextLevel,
            previousStatus: c.status,
            deadlineAt: deadline,
            escalatedByUserId: req.authUser!.id,
            reason: `Resolution SLA deadline (${slaHours}h) exceeded without resolution.`,
            notifiedAdmin: true,
          });

          for (const admin of adminUsers) {
            await createInAppNotification({
              userId: admin.id,
              title: `Escalation Level ${nextLevel}: Complaint ${c.trackingNumber}`,
              message: `Civic complaint ${c.trackingNumber} exceeded its resolution deadline (${deadline.toISOString().slice(0, 10)}). Immediate administrative action required.`,
              type: 'complaint',
              dedupeKey: `escalation:${c.id}:L${nextLevel}`,
            });
          }

          await logAudit({
            actorUserId: req.authUser!.id,
            actorRole: req.authUser!.role,
            action: 'COMPLAINT_ESCALATED',
            entityType: 'civic_complaints',
            entityId: c.id,
            previousValue: { escalationLevel: c.escalationLevel, status: c.status },
            newValue: { escalationLevel: nextLevel, deadlineAt: deadline.toISOString() },
            ipAddress: req.ip,
          });

          escalatedIds.push(c.id);
        }
      }
    }

    res.json({ checked: unresolved.length, newlyEscalatedCount: escalatedIds.length, escalatedIds });
  } catch (err) {
    console.error('Check escalations error:', err);
    res.status(500).json({ error: 'Unable to run escalation check.' });
  }
});

router.post('/complaints/:id/escalate', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { reason, resolutionRemarks, customDeadlineHours } = req.body as {
      reason?: string;
      resolutionRemarks?: string;
      customDeadlineHours?: number;
    };

    const [c] = await db.select().from(civicComplaints).where(eq(civicComplaints.id, id)).limit(1);
    if (!c) return res.status(404).json({ error: 'Complaint not found.' });

    const slaHours = customDeadlineHours && customDeadlineHours > 0
      ? Number(customDeadlineHours)
      : await getSettingNumber('complaint_sla_hours', 72);
    const deadline = c.resolutionDeadline || new Date(new Date(c.createdAt).getTime() + slaHours * 3600 * 1000);
    const nextLevel = Math.min(3, (c.escalationLevel || 0) + 1);

    await db
      .update(civicComplaints)
      .set({
        resolutionDeadline: deadline,
        escalationLevel: nextLevel,
        escalatedAt: new Date(),
        verificationRemarks: resolutionRemarks?.trim() || c.verificationRemarks,
        updatedAt: new Date(),
      })
      .where(eq(civicComplaints.id, id));

    const [record] = await db
      .insert(complaintEscalations)
      .values({
        complaintId: id,
        escalationLevel: nextLevel,
        previousStatus: c.status,
        deadlineAt: deadline,
        escalatedByUserId: req.authUser!.id,
        reason: reason?.trim() || 'Manual SLA escalation triggered by municipal staff.',
        resolutionRemarks: resolutionRemarks?.trim() || null,
        notifiedAdmin: true,
      })
      .returning();

    const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
    if (adminRole) {
      const admins = await db.select({ id: users.id }).from(users).where(eq(users.roleId, adminRole.id));
      for (const a of admins) {
        await createInAppNotification({
          userId: a.id,
          title: `Complaint ${c.trackingNumber} Escalated (Level ${nextLevel})`,
          message: reason?.trim() || 'Escalated for overdue resolution review.',
          type: 'complaint',
        });
      }
    }

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'COMPLAINT_MANUAL_ESCALATION',
      entityType: 'civic_complaints',
      entityId: id,
      previousValue: { escalationLevel: c.escalationLevel },
      newValue: { escalationLevel: nextLevel, reason: record.reason },
      ipAddress: req.ip,
    });

    res.status(201).json({ escalation: record, escalationLevel: nextLevel });
  } catch (err) {
    console.error('Manual escalate error:', err);
    res.status(500).json({ error: 'Unable to escalate complaint.' });
  }
});

// =========================================================================
// 9. QR CODE VERIFICATION & ARRIVAL CONFIRMATION (Non-PII QR Payload)
// =========================================================================
router.post('/qr/verify', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const { qrPayload, confirmArrival } = req.body as { qrPayload?: string; confirmArrival?: boolean };
    if (!qrPayload?.trim()) {
      return res.status(400).json({ error: 'QR payload, token number, or appointment code is required.' });
    }

    let tokenLookup = qrPayload.trim();
    let appointmentLookup = qrPayload.trim();
    try {
      const parsed = JSON.parse(qrPayload) as { token?: string; appointment?: string };
      if (parsed.token) tokenLookup = parsed.token.trim();
      if (parsed.appointment) appointmentLookup = parsed.appointment.trim();
    } catch {
      // Plain text token or appointment code
    }

    const rows = await db
      .select({
        token: tokens,
        appointment: appointments,
        service: services,
        office: municipalOffices,
        department: departments,
        citizen: {
          id: users.id,
          fullName: users.fullName,
          mobile: users.mobile,
        },
      })
      .from(tokens)
      .innerJoin(appointments, eq(tokens.appointmentId, appointments.id))
      .innerJoin(services, eq(tokens.serviceId, services.id))
      .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
      .innerJoin(departments, eq(tokens.departmentId, departments.id))
      .innerJoin(users, eq(tokens.citizenUserId, users.id))
      .where(
        or(
          eq(tokens.tokenNumber, tokenLookup),
          eq(appointments.appointmentCode, appointmentLookup)
        )
      )
      .limit(1);

    const found = rows[0];
    if (!found) {
      return res.status(404).json({ error: 'No matching municipal appointment or token found for this QR code.' });
    }

    if (req.authUser!.role === 'employee') {
      const profile = req.authUser!.employeeProfile;
      if (
        !profile ||
        found.token.officeId !== profile.officeId ||
        !officerHasDepartmentAccess(req.authUser!, found.token.departmentId)
      ) {
        return res.status(403).json({
          error: 'Access denied. Municipal Officers can only verify QR arrivals for their assigned municipal office and departments.',
        });
      }
    }

    let arrivalUpdated = false;
    let currentToken = found.token;
    if (confirmArrival !== false) {
      const prevArrival = found.token.arrivalStatus;
      const nextStatus = ['booked', 'confirmed'].includes(found.token.status) ? 'waiting' : found.token.status;
      const [updatedTok] = await db
        .update(tokens)
        .set({
          arrivalStatus: 'verified',
          arrivedAt: found.token.arrivedAt || new Date(),
          status: nextStatus,
        })
        .where(eq(tokens.id, found.token.id))
        .returning();
      currentToken = updatedTok;
      arrivalUpdated = true;

      await db.insert(queueTransactions).values({
        tokenId: found.token.id,
        actorUserId: req.authUser!.id,
        fromStatus: found.token.status,
        toStatus: nextStatus,
        counterNumber: req.authUser!.employeeProfile?.counterNumber || found.token.counterNumber,
        notes: 'Citizen arrival confirmed via QR verification',
      });

      await logAudit({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.role,
        action: 'QR_ARRIVAL_VERIFIED',
        entityType: 'tokens',
        entityId: found.token.id,
        relatedTokenId: found.token.id,
        previousValue: { arrivalStatus: prevArrival, status: found.token.status },
        newValue: { arrivalStatus: 'verified', status: nextStatus },
        ipAddress: req.ip,
      });

      emitQueueUpdate(found.office.id, { action: 'qr_arrival_verified', tokenId: found.token.id });
    }

    res.json({
      verified: true,
      arrivalUpdated,
      token: currentToken,
      appointment: {
        appointmentCode: found.appointment.appointmentCode,
        appointmentDate: found.appointment.appointmentDate,
        reportingTime: found.appointment.reportingTime,
        status: found.appointment.status,
      },
      citizen: {
        fullName: found.citizen.fullName,
        maskedMobile: maskMobile(found.citizen.mobile),
      },
      service: { nameEn: found.service.nameEn, nameKn: found.service.nameKn },
      department: { nameEn: found.department.nameEn },
      office: { nameEn: found.office.nameEn },
    });
  } catch (err) {
    console.error('QR verify error:', err);
    res.status(500).json({ error: 'Unable to verify QR code.' });
  }
});

// =========================================================================
// 10. OFFICE DIGITAL DISPLAY ANNOUNCEMENTS & RECENTLY CALLED TOKENS
// =========================================================================
router.get('/announcements', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const officeId = parseOptionalPositiveInt(req.query.officeId);
    const todayStr = new Date().toISOString().slice(0, 10);

    const anns = await db
      .select()
      .from(officeAnnouncements)
      .where(
        and(
          eq(officeAnnouncements.isActive, true),
          officeId ? or(eq(officeAnnouncements.officeId, officeId), isNull(officeAnnouncements.officeId)) : sql`true`
        )
      )
      .orderBy(desc(officeAnnouncements.createdAt))
      .limit(20);

    const recentlyCalled = officeId
      ? await db
          .select({
            id: tokens.id,
            tokenNumber: tokens.tokenNumber,
            counterNumber: tokens.counterNumber,
            status: tokens.status,
            calledAt: tokens.calledAt,
            serviceNameEn: services.nameEn,
            serviceNameKn: services.nameKn,
          })
          .from(tokens)
          .innerJoin(services, eq(tokens.serviceId, services.id))
          .where(
            and(
              eq(tokens.officeId, officeId),
              eq(tokens.tokenDate, todayStr),
              inArray(tokens.status, ['serving', 'completed', 'skipped', 'missed'])
            )
          )
          .orderBy(desc(tokens.calledAt))
          .limit(8)
      : [];

    res.json({ announcements: anns, recentlyCalled });
  } catch (err) {
    console.error('Announcements error:', err);
    res.status(500).json({ error: 'Unable to load office announcements.' });
  }
});

router.post('/announcements', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const { officeId, title, messageEn, messageKn, priority } = req.body as {
      officeId?: number | null;
      title?: string;
      messageEn?: string;
      messageKn?: string;
      priority?: string;
    };

    if (!title?.trim() || !messageEn?.trim()) {
      return res.status(400).json({ error: 'Announcement title and English message are required.' });
    }

    let resolvedOfficeId: number | null = officeId ? Number(officeId) : null;
    if (req.authUser!.role === 'employee') {
      const assignedOfficeId = req.authUser!.employeeProfile?.officeId ?? null;
      if (!assignedOfficeId) {
        return res.status(403).json({ error: 'Municipal Officer office assignment is required.' });
      }
      if (resolvedOfficeId === null || resolvedOfficeId !== assignedOfficeId) {
        return res.status(403).json({
          error: 'Only the Municipal Administrator can publish system-wide or cross-office announcements.',
        });
      }
      resolvedOfficeId = assignedOfficeId;
    }

    const [created] = await db
      .insert(officeAnnouncements)
      .values({
        officeId: resolvedOfficeId,
        title: title.trim(),
        messageEn: messageEn.trim(),
        messageKn: messageKn?.trim() || messageEn.trim(),
        priority: priority === 'urgent' ? 'urgent' : 'normal',
        isActive: true,
        createdByUserId: req.authUser!.id,
      })
      .returning();

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'ANNOUNCEMENT_CREATED',
      entityType: 'office_announcements',
      entityId: created.id,
      newValue: created,
      ipAddress: req.ip,
    });

    if (created.officeId) {
      emitQueueUpdate(created.officeId, { action: 'announcement_updated' });
    }

    res.status(201).json({ announcement: created });
  } catch (err) {
    console.error('Create announcement error:', err);
    res.status(500).json({ error: 'Unable to publish announcement.' });
  }
});

router.patch('/announcements/:id', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { isActive } = req.body as { isActive?: boolean };
    const [existingAnn] = await db
      .select()
      .from(officeAnnouncements)
      .where(eq(officeAnnouncements.id, id))
      .limit(1);
    if (!existingAnn) return res.status(404).json({ error: 'Announcement not found.' });

    if (req.authUser!.role === 'employee') {
      const assignedOfficeId = req.authUser!.employeeProfile?.officeId ?? null;
      if (!assignedOfficeId || existingAnn.officeId !== assignedOfficeId) {
        return res.status(403).json({
          error: 'Only the Municipal Administrator can modify system-wide or other office announcements.',
        });
      }
    }

    const [updated] = await db
      .update(officeAnnouncements)
      .set({ isActive: Boolean(isActive) })
      .where(eq(officeAnnouncements.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Announcement not found.' });
    res.json({ announcement: updated });
  } catch (err) {
    console.error('Toggle announcement error:', err);
    res.status(500).json({ error: 'Unable to update announcement.' });
  }
});

// =========================================================================
// 11. IOT DEVICE HEALTH & OFFLINE MONITORING
// =========================================================================
router.get('/iot/health', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const iotScope =
      req.authUser!.role === 'employee' && req.authUser!.employeeProfile
        ? eq(iotDevices.officeId, req.authUser!.employeeProfile.officeId)
        : undefined;

    const devices = await db
      .select({
        device: iotDevices,
        officeName: municipalOffices.nameEn,
      })
      .from(iotDevices)
      .innerJoin(municipalOffices, eq(iotDevices.officeId, municipalOffices.id))
      .where(iotScope)
      .orderBy(asc(iotDevices.id));

    const now = Date.now();
    const staleThresholdMs = 90 * 1000;

    const evaluated = devices.map(({ device, officeName }) => {
      const lastBeatMs = device.lastHeartbeatAt ? new Date(device.lastHeartbeatAt).getTime() : null;
      const secondsSinceHeartbeat = lastBeatMs ? Math.round((now - lastBeatMs) / 1000) : null;
      let computedConnectivity = device.status;
      if (device.mode === 'hardware') {
        computedConnectivity = lastBeatMs && now - lastBeatMs <= staleThresholdMs ? 'online' : 'offline';
      }
      return {
        id: device.id,
        deviceCode: device.deviceCode,
        name: device.name,
        officeId: device.officeId,
        officeName,
        mode: device.mode,
        status: computedConnectivity,
        lastTokenDisplayed: device.lastTokenDisplayed,
        lastCounterDisplayed: device.lastCounterDisplayed,
        lastHeartbeatAt: device.lastHeartbeatAt,
        secondsSinceHeartbeat,
        firmwareVersion: device.firmwareVersion,
      };
    });

    res.json({ devices: evaluated, checkedAtUtc: new Date().toISOString() });
  } catch (err) {
    console.error('IoT health error:', err);
    res.status(500).json({ error: 'Unable to load IoT connectivity health.' });
  }
});

// =========================================================================
// 12. ADVANCED ADMIN ANALYTICS (10 Real DB-Backed Operational Metrics)
// =========================================================================
router.get('/analytics/advanced', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const days = parseClampedInt(req.query.days, 30, 1, 365);
    const startDate = new Date(Date.now() - days * 86400000);
    const startDateStr = startDate.toISOString().slice(0, 10);

    const [allTokens, allAppointments, allComplaints, allFeedback, allCounters, allDepts, allUsers] = await Promise.all([
      db.select().from(tokens).where(gte(tokens.tokenDate, startDateStr)),
      db.select().from(appointments).where(gte(appointments.appointmentDate, startDateStr)),
      db.select().from(civicComplaints).where(gte(civicComplaints.createdAt, startDate)),
      db.select().from(citizenFeedback).where(gte(citizenFeedback.createdAt, startDate)),
      db.select().from(serviceCounters),
      db.select().from(departments),
      db.select({ id: users.id, fullName: users.fullName }).from(users),
    ]);

    const deptMap = new Map(allDepts.map((d) => [d.id, d.nameEn]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));

    // 1. Average Waiting Time (createdAt -> calledAt)
    const waitMinsList = allTokens
      .map((t) => {
        if (!t.calledAt) return null;
        return Math.max(1, Math.round((new Date(t.calledAt).getTime() - new Date(t.createdAt).getTime()) / 60000));
      })
      .filter((v): v is number => v !== null);
    const avgWaitingMinutes = waitMinsList.length
      ? Number((waitMinsList.reduce((a, b) => a + b, 0) / waitMinsList.length).toFixed(1))
      : 0;

    // 2. Average Service Completion Time (startedAt/calledAt -> completedAt)
    const serviceMinsList = allTokens
      .map((t) => {
        const start = t.startedAt || t.calledAt;
        if (!start || !t.completedAt) return null;
        return Math.max(1, Math.round((new Date(t.completedAt).getTime() - new Date(start).getTime()) / 60000));
      })
      .filter((v): v is number => v !== null);
    const avgServiceCompletionMinutes = serviceMinsList.length
      ? Number((serviceMinsList.reduce((a, b) => a + b, 0) / serviceMinsList.length).toFixed(1))
      : 0;

    // 3. Peak Office Hours (IST = UTC + 5:30)
    const hourBuckets = new Map<string, number>();
    for (let h = 9; h <= 18; h++) {
      hourBuckets.set(`${String(h).padStart(2, '0')}:00`, 0);
    }
    for (const tok of allTokens) {
      const istMs = new Date(tok.createdAt).getTime() + 5.5 * 3600000;
      const istHour = new Date(istMs).getUTCHours();
      const label = `${String(Math.min(18, Math.max(9, istHour))).padStart(2, '0')}:00`;
      hourBuckets.set(label, (hourBuckets.get(label) || 0) + 1);
    }
    const peakOfficeHours = Array.from(hourBuckets.entries()).map(([hour, countVal]) => ({
      hour,
      tokens: countVal,
    }));

    // 4. Department-wise Performance
    const deptPerfMap = new Map<number, { total: number; completed: number; missed: number; waitSum: number; waitCount: number }>();
    for (const t of allTokens) {
      const cur = deptPerfMap.get(t.departmentId) || { total: 0, completed: 0, missed: 0, waitSum: 0, waitCount: 0 };
      cur.total++;
      if (t.status === 'completed') cur.completed++;
      if (t.status === 'missed') cur.missed++;
      if (t.calledAt) {
        cur.waitSum += Math.max(1, Math.round((new Date(t.calledAt).getTime() - new Date(t.createdAt).getTime()) / 60000));
        cur.waitCount++;
      }
      deptPerfMap.set(t.departmentId, cur);
    }
    const departmentPerformance = Array.from(deptPerfMap.entries()).map(([deptId, v]) => ({
      department: deptMap.get(deptId) || `Dept #${deptId}`,
      total: v.total,
      completed: v.completed,
      missed: v.missed,
      completionRatePct: v.total ? Math.round((v.completed / v.total) * 100) : 0,
      avgWaitMins: v.waitCount ? Math.round(v.waitSum / v.waitCount) : 0,
    }));

    // 5. Counter Utilization
    const counterCounts = new Map<string, number>();
    for (const t of allTokens) {
      const key = t.counterNumber || 'Unassigned';
      counterCounts.set(key, (counterCounts.get(key) || 0) + 1);
    }
    const counterUtilization = allCounters.map((c) => ({
      counterCode: c.counterCode,
      counterNumber: c.counterNumber,
      status: c.status,
      tokensHandled: counterCounts.get(c.counterNumber) || c.completedCount,
    }));

    // 6. Employee Workload
    const empWork = new Map<number, { handled: number; completed: number }>();
    for (const t of allTokens) {
      if (!t.assignedEmployeeId) continue;
      const cur = empWork.get(t.assignedEmployeeId) || { handled: 0, completed: 0 };
      cur.handled++;
      if (t.status === 'completed') cur.completed++;
      empWork.set(t.assignedEmployeeId, cur);
    }
    const employeeWorkload = Array.from(empWork.entries()).map(([empId, v]) => ({
      employee: userMap.get(empId) || `Officer #${empId}`,
      handled: v.handled,
      completed: v.completed,
    }));

    // 7. Appointment Cancellation Rate
    const cancelledAppts = allAppointments.filter((a) => a.status === 'cancelled').length;
    const cancellationRatePct = allAppointments.length
      ? Number(((cancelledAppts / allAppointments.length) * 100).toFixed(1))
      : 0;

    // 8. Missed Appointment Rate
    const missedTokens = allTokens.filter((t) => t.status === 'missed').length;
    const missedRatePct = allTokens.length
      ? Number(((missedTokens / allTokens.length) * 100).toFixed(1))
      : 0;

    // 9. Complaint Resolution Time (average hours)
    const resolvedComplaints = allComplaints.filter((c) => ['resolved', 'verified_approved'].includes(c.status));
    const resolutionHoursList = resolvedComplaints.map((c) =>
      Math.max(0.5, (new Date(c.updatedAt).getTime() - new Date(c.createdAt).getTime()) / 3600000)
    );
    const avgComplaintResolutionHours = resolutionHoursList.length
      ? Number((resolutionHoursList.reduce((a, b) => a + b, 0) / resolutionHoursList.length).toFixed(1))
      : 0;

    // 10. Citizen Satisfaction Score
    const citizenSatisfactionScore = allFeedback.length
      ? Number((allFeedback.reduce((a, b) => a + b.rating, 0) / allFeedback.length).toFixed(2))
      : 0;

    res.json({
      periodDays: days,
      generatedAtUtc: new Date().toISOString(),
      summary: {
        totalTokens: allTokens.length,
        totalAppointments: allAppointments.length,
        avgWaitingMinutes,
        avgServiceCompletionMinutes,
        cancellationRatePct,
        missedRatePct,
        avgComplaintResolutionHours,
        citizenSatisfactionScore,
        feedbackResponses: allFeedback.length,
      },
      peakOfficeHours,
      departmentPerformance,
      counterUtilization,
      employeeWorkload,
    });
  } catch (err) {
    console.error('Advanced analytics error:', err);
    res.status(500).json({ error: 'Unable to compute advanced operational analytics.' });
  }
});

// =========================================================================
// 13. NOTIFICATION DELIVERY LOG & RETRY (Paginated + Filtered)
// =========================================================================
router.get('/notifications/logs', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const page = parseClampedInt(req.query.page, 1, 1, 100000);
    const limit = parseClampedInt(req.query.limit, 20, 5, 100);
    const status = typeof req.query.status === 'string' && req.query.status !== 'all' ? req.query.status : null;
    const channel = typeof req.query.channel === 'string' && req.query.channel !== 'all' ? req.query.channel : null;

    const conditions = [];
    if (status) conditions.push(eq(notifications.deliveryStatus, status));
    if (channel) conditions.push(eq(notifications.channel, channel));

    const [{ value: total }] = await db
      .select({ value: count() })
      .from(notifications)
      .where(conditions.length ? and(...conditions) : undefined);

    const rows = await db
      .select({
        notification: notifications,
        citizenName: users.fullName,
        citizenEmail: users.email,
      })
      .from(notifications)
      .innerJoin(users, eq(notifications.userId, users.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(notifications.createdAt))
      .limit(limit)
      .offset((page - 1) * limit);

    res.json({
      page,
      limit,
      total: Number(total || 0),
      totalPages: Math.max(1, Math.ceil(Number(total || 0) / limit)),
      logs: rows.map((r) => ({
        ...r.notification,
        citizenName: r.citizenName,
        citizenEmail: r.citizenEmail,
      })),
    });
  } catch (err) {
    console.error('Notification logs error:', err);
    res.status(500).json({ error: 'Unable to load notification delivery logs.' });
  }
});

router.post('/notifications/:id/retry', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const result = await retryNotificationDelivery(id);
    if (!result) return res.status(404).json({ error: 'Notification record not found.' });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'NOTIFICATION_RETRIED',
      entityType: 'notifications',
      entityId: id,
      newValue: { status: result.status, retryCount: result.notification.retryCount },
      ipAddress: req.ip,
    });

    res.json(result);
  } catch (err) {
    console.error('Retry notification error:', err);
    res.status(500).json({ error: 'Unable to retry notification delivery.' });
  }
});

// =========================================================================
// 14. DOCUMENT & FILE SECURITY (Authorized Downloads, Verification History, Retention)
// =========================================================================
async function officerCanAccessDocument(
  user: NonNullable<AuthRequest['authUser']>,
  doc: typeof uploadedDocuments.$inferSelect
): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (user.role === 'citizen') return doc.citizenUserId === user.id;
  if (user.role !== 'employee' || !user.employeeProfile) return false;
  if (doc.applicationId) {
    const [docApp] = await db
      .select({ officeId: applications.officeId, departmentId: services.departmentId })
      .from(applications)
      .innerJoin(services, eq(applications.serviceId, services.id))
      .where(eq(applications.id, doc.applicationId))
      .limit(1);

    if (
      docApp &&
      docApp.officeId === user.employeeProfile.officeId &&
      officerHasDepartmentAccess(user, docApp.departmentId)
    ) {
      return true;
    }
  }

  // Also allow assigned-office & assigned-department officers to view supporting docs attached to active citizen category requests
  const [catSel] = await db
    .select({
      officeId: citizenCategorySelections.officeId,
      departmentId: citizenCategorySelections.departmentId,
    })
    .from(citizenCategorySelections)
    .where(
      and(
        eq(citizenCategorySelections.supportingDocumentId, doc.id),
        eq(citizenCategorySelections.isActive, true)
      )
    )
    .limit(1);

  if (
    catSel &&
    catSel.officeId === user.employeeProfile.officeId &&
    catSel.departmentId !== null &&
    officerHasDepartmentAccess(user, catSel.departmentId)
  ) {
    return true;
  }

  return false;
}

router.get('/documents/:id/download', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [doc] = await db.select().from(uploadedDocuments).where(eq(uploadedDocuments.id, id)).limit(1);
    if (!doc || doc.isDeleted) {
      return res.status(404).json({ error: 'Document not found or removed under retention policy.' });
    }

    const allowed = await officerCanAccessDocument(req.authUser!, doc);
    if (!allowed) {
      return res.status(403).json({ error: 'Access denied. You are not authorized to download this document.' });
    }

    const filename = doc.storedPath.split('/').pop() || '';
    const stored = await readStoredFile({
      category: 'documents',
      filename,
      storedPath: doc.storedPath,
      fallbackMimeType: doc.mimeType,
    });
    if (!stored) {
      return res.status(404).json({
        error: 'The previously uploaded file is no longer available on the server. Please re-upload a valid document.',
        code: 'FILE_PERMANENTLY_MISSING',
        documentId: doc.id,
        canReupload: req.authUser!.role === 'admin' || doc.citizenUserId === req.authUser!.id,
      });
    }

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'DOCUMENT_DOWNLOADED',
      entityType: 'uploaded_documents',
      entityId: doc.id,
      relatedApplicationId: doc.applicationId ?? null,
      ipAddress: req.ip,
    });

    res.setHeader('Content-Type', stored.mimeType);
    res.setHeader('Content-Length', String(stored.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${doc.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    return res.send(stored.buffer);
  } catch (err) {
    console.error('Authorized download error:', err);
    res.status(500).json({ error: 'Unable to download document.' });
  }
});

// Secure re-upload for a permanently missing or rejected document (strictly restricted to document owner or Administrator)
router.post('/documents/:id/reupload', requireAuth, singleDocumentUploadMiddleware, async (req: AuthRequest, res) => {
  const uploadedFile = req.file;
  try {
    const id = Number(req.params.id);
    if (!uploadedFile) {
      return res.status(400).json({
        verificationStatus: 'rejected',
        error: 'Select a valid PDF, JPG, PNG, or WebP file (max 5 MB) to re-upload.',
      });
    }

    const [doc] = await db.select().from(uploadedDocuments).where(eq(uploadedDocuments.id, id)).limit(1);
    if (!doc || doc.isDeleted) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(404).json({ error: 'Document record not found.' });
    }

    const isOwner = req.authUser!.role === 'citizen' && doc.citizenUserId === req.authUser!.id;
    const isAdmin = req.authUser!.role === 'admin';
    if (!isOwner && !isAdmin) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(403).json({
        error: 'Access denied. Only the document owner (Citizen) or Municipal Administrator can re-upload this document.',
      });
    }

    let docCategory = inferDocumentCategory(null);
    if (doc.documentCategory === 'citizen_registration_photo') {
      docCategory = 'citizen_identity_photo';
    } else if (doc.serviceDocumentId) {
      const [svcDoc] = await db
        .select()
        .from(serviceDocuments)
        .where(eq(serviceDocuments.id, doc.serviceDocumentId))
        .limit(1);
      if (svcDoc) {
        docCategory = inferDocumentCategory(svcDoc.documentNameEn);
      }
    }

    const verification = await verifyAndFingerprintUpload({
      filePath: uploadedFile.path,
      declaredMimeType: uploadedFile.mimetype,
      originalName: uploadedFile.originalname,
      category: docCategory,
    });

    if (!verification.valid) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(422).json({
        verificationStatus: 'rejected',
        error: verification.reason,
      });
    }

    const existingStored = await readStoredFile({
      category: 'documents',
      filename: doc.storedPath.split('/').pop() || '',
      storedPath: doc.storedPath,
      fallbackMimeType: doc.mimeType,
    });
    const isMissingOnServer = !existingStored;
    const newStoredPath = `/api/uploads/documents/${uploadedFile.filename}`;

    const txResult = await db.transaction(async (tx) => {
      // Allow re-uploading the original document for THIS missing record, while still blocking duplicates of any other active document
      const dupCheck = await checkDuplicateDocumentInTx(tx, {
        fileSha256: verification.fileSha256,
        perceptualHash: verification.perceptualHash,
        averageHash: verification.averageHash,
        excludeUploadedDocIds: isMissingOnServer ? [doc.id] : [],
      });

      if (dupCheck.isDuplicate) {
        return { duplicate: true as const, matchType: dupCheck.matchType };
      }

      await persistUploadedFileToDb(
        {
          filePath: uploadedFile.path,
          storedPath: newStoredPath,
          category: 'documents',
          mimeType: verification.actualMime,
          sha256: verification.fileSha256,
        },
        tx
      );

      const [updated] = await tx
        .update(uploadedDocuments)
        .set({
          originalName: uploadedFile.originalname,
          storedPath: newStoredPath,
          mimeType: verification.actualMime,
          sizeBytes: verification.sizeBytes,
          fileSha256: verification.fileSha256,
          perceptualHash: verification.perceptualHash,
          averageHash: verification.averageHash,
          imageWidth: verification.imageWidth,
          imageHeight: verification.imageHeight,
          autoVerificationStatus: 'verified',
          autoVerificationReason: verification.verificationReason,
          verificationStatus: 'pending',
          verifiedBy: null,
          verifiedAt: null,
          remarks: null,
        })
        .where(eq(uploadedDocuments.id, doc.id))
        .returning();

      await tx.insert(documentVerificationHistory).values({
        documentId: doc.id,
        previousStatus: doc.verificationStatus,
        newStatus: 'pending',
        actorUserId: req.authUser!.id,
        remarks: isMissingOnServer
          ? `Document "${uploadedFile.originalname}" re-uploaded — pending officer verification`
          : `Replacement document "${uploadedFile.originalname}" uploaded — pending officer verification`,
      });

      return { duplicate: false as const, document: updated, previousStoredPath: doc.storedPath };
    });

    if (txResult.duplicate) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(409).json({
        verificationStatus: 'duplicate_detected',
        matchType: txResult.matchType,
        error: DUPLICATE_UPLOAD_ERROR,
      });
    }

    if (txResult.previousStoredPath && txResult.previousStoredPath !== newStoredPath) {
      await deleteStoredFileBlob(txResult.previousStoredPath);
      const oldName = txResult.previousStoredPath.split('/').pop() || '';
      const safeOld = resolveSafeUploadPath('documents', oldName);
      if (safeOld) await safeUnlinkUploadedFile(safeOld);
    }

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'DOCUMENT_REUPLOADED',
      entityType: 'uploaded_documents',
      entityId: doc.id,
      relatedApplicationId: doc.applicationId ?? null,
      previousValue: { originalName: doc.originalName, storedPath: doc.storedPath },
      newValue: {
        originalName: txResult.document.originalName,
        storedPath: txResult.document.storedPath,
        sha256Short: txResult.document.fileSha256?.slice(0, 12),
      },
      ipAddress: req.ip,
    });

    return res.status(200).json({
      verificationStatus: 'pending',
      autoVerificationStatus: 'verified',
      document: {
        ...txResult.document,
        fileAvailable: true,
      },
    });
  } catch (err) {
    await safeUnlinkUploadedFile(uploadedFile?.path);
    if (isPgUniqueViolation(err)) {
      return res.status(409).json({
        verificationStatus: 'duplicate_detected',
        error: DUPLICATE_UPLOAD_ERROR,
      });
    }
    console.error('Document re-upload error:', err);
    return res.status(500).json({ error: 'Unable to re-upload document right now. Please try again.' });
  }
});

router.get('/documents/:id/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [doc] = await db.select().from(uploadedDocuments).where(eq(uploadedDocuments.id, id)).limit(1);
    if (!doc) return res.status(404).json({ error: 'Document not found.' });

    const allowed = await officerCanAccessDocument(req.authUser!, doc);
    if (!allowed) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const history = await db
      .select({
        entry: documentVerificationHistory,
        actorName: users.fullName,
        actorEmployeeCode: employeeProfiles.employeeCode,
      })
      .from(documentVerificationHistory)
      .innerJoin(users, eq(documentVerificationHistory.actorUserId, users.id))
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .where(eq(documentVerificationHistory.documentId, id))
      .orderBy(desc(documentVerificationHistory.createdAt));

    const filteredHistory = history.filter(
      (h) => !/^\s*\[Automated Verification\]/i.test(h.entry.remarks || '')
    );

    res.json({
      document: doc,
      history: filteredHistory.map((h) => ({
        ...h.entry,
        actorName: h.actorName,
        actorEmployeeCode: h.actorEmployeeCode || null,
      })),
    });
  } catch (err) {
    console.error('Doc history error:', err);
    res.status(500).json({ error: 'Unable to load document verification history.' });
  }
});

router.patch('/documents/:id/verify', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status, remarks } = req.body as { status?: 'verified' | 'rejected' | 'pending'; remarks?: string };
    if (!status || !['verified', 'rejected', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Status must be verified, rejected, or pending.' });
    }
    const cleanRemarks = remarks?.trim() || null;
    if (status === 'rejected' && !cleanRemarks) {
      return res.status(400).json({ error: 'Please provide a rejection reason when rejecting a document.' });
    }

    const [doc] = await db.select().from(uploadedDocuments).where(eq(uploadedDocuments.id, id)).limit(1);
    if (!doc || doc.isDeleted) return res.status(404).json({ error: 'Document not found.' });

    const allowed = await officerCanAccessDocument(req.authUser!, doc);
    if (!allowed) {
      return res.status(403).json({
        error: 'Access denied. Municipal Officers can only verify documents for their assigned municipal office and departments.',
      });
    }

    if (req.authUser!.role === 'employee' && doc.applicationId) {
      const [app] = await db
        .select({ assignedEmployeeId: applications.assignedEmployeeId })
        .from(applications)
        .where(eq(applications.id, doc.applicationId))
        .limit(1);
      if (app?.assignedEmployeeId && app.assignedEmployeeId !== req.authUser!.id) {
        return res.status(403).json({
          error: 'Access denied. This application is assigned to another Municipal Officer.',
        });
      }
    }

    const retentionDays = await getSettingNumber('document_retention_days', 365);
    const retentionUntil = new Date(Date.now() + retentionDays * 86400000);
    const previousStatusNormalized =
      doc.verificationStatus === 'verified' && !doc.verifiedBy ? 'pending' : doc.verificationStatus;
    const effectiveRemarks =
      cleanRemarks ||
      (status === 'verified'
        ? `Manually verified by ${req.authUser!.fullName}`
        : status === 'pending'
        ? 'Reset to pending officer verification'
        : null);

    const [updated] = await db.transaction(async (tx) => {
      const u = await tx
        .update(uploadedDocuments)
        .set({
          verificationStatus: status,
          verifiedBy: status === 'pending' ? null : req.authUser!.id,
          verifiedAt: status === 'pending' ? null : new Date(),
          remarks: effectiveRemarks,
          retentionUntil: status === 'verified' ? retentionUntil : doc.retentionUntil,
        })
        .where(eq(uploadedDocuments.id, id))
        .returning();

      await tx.insert(documentVerificationHistory).values({
        documentId: id,
        previousStatus: previousStatusNormalized,
        newStatus: status,
        actorUserId: req.authUser!.id,
        remarks: effectiveRemarks,
      });

      return u;
    });

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'DOCUMENT_VERIFICATION_UPDATED',
      entityType: 'uploaded_documents',
      entityId: id,
      relatedApplicationId: doc.applicationId ?? null,
      previousValue: { verificationStatus: previousStatusNormalized },
      newValue: { verificationStatus: status, remarks: effectiveRemarks },
      ipAddress: req.ip,
    });

    res.json({ document: updated });
  } catch (err) {
    console.error('Verify document error:', err);
    res.status(500).json({ error: 'Unable to update document verification status.' });
  }
});

router.delete('/documents/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [doc] = await db.select().from(uploadedDocuments).where(eq(uploadedDocuments.id, id)).limit(1);
    if (!doc || doc.isDeleted) return res.status(404).json({ error: 'Document not found.' });

    if (req.authUser!.role === 'citizen' && doc.citizenUserId !== req.authUser!.id) {
      return res.status(403).json({ error: 'Only the document owner or administrator can remove this document.' });
    }
    if (req.authUser!.role === 'employee') {
      return res.status(403).json({ error: 'Safe deletion is restricted to administrators or document owners.' });
    }

    await db
      .update(uploadedDocuments)
      .set({ isDeleted: true, deletedAt: new Date() })
      .where(eq(uploadedDocuments.id, id));

    const filename = doc.storedPath.split('/').pop() || '';
    const safePath = resolveSafeUploadPath('documents', filename);
    if (safePath && fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
    await deleteStoredFileBlob(doc.storedPath);

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'DOCUMENT_SAFELY_DELETED',
      entityType: 'uploaded_documents',
      entityId: id,
      relatedApplicationId: doc.applicationId ?? null,
      previousValue: { originalName: doc.originalName, verificationStatus: doc.verificationStatus },
      newValue: { isDeleted: true },
      ipAddress: req.ip,
    });

    res.json({ deleted: true, id });
  } catch (err) {
    console.error('Safe delete document error:', err);
    res.status(500).json({ error: 'Unable to delete document safely.' });
  }
});

// =========================================================================
// 15. IMMUTABLE AUDIT LOGS (Paginated, Filterable, Admin-Only) & LOGICAL BACKUP
// =========================================================================
router.get('/audit-logs', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const page = parseClampedInt(req.query.page, 1, 1, 100000);
    const limit = parseClampedInt(req.query.limit, 25, 5, 100);
    const roleFilter = typeof req.query.role === 'string' && req.query.role !== 'all' ? req.query.role : null;
    const actionSearch = typeof req.query.action === 'string' && req.query.action.trim() ? req.query.action.trim() : null;
    const sortDir = req.query.sort === 'asc' ? 'asc' : 'desc';

    const conditions = [];
    if (roleFilter) conditions.push(eq(auditLogs.actorRole, roleFilter));
    if (actionSearch) conditions.push(ilike(auditLogs.action, `%${actionSearch}%`));

    const [{ value: total }] = await db
      .select({ value: count() })
      .from(auditLogs)
      .where(conditions.length ? and(...conditions) : undefined);

    const rows = await db
      .select({
        log: auditLogs,
        actorName: users.fullName,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(sortDir === 'asc' ? asc(auditLogs.createdAt) : desc(auditLogs.createdAt))
      .limit(limit)
      .offset((page - 1) * limit);

    res.json({
      page,
      limit,
      total: Number(total || 0),
      totalPages: Math.max(1, Math.ceil(Number(total || 0) / limit)),
      immutable: true,
      logs: rows.map((r) => ({
        ...r.log,
        actorName: r.actorName || 'System',
      })),
    });
  } catch (err) {
    console.error('Paginated audit logs error:', err);
    res.status(500).json({ error: 'Unable to load audit logs.' });
  }
});

// Paginated, server-side filtered & sorted Tokens directory (Part 16 #5 & #6)
router.get('/records/tokens', requireAuth, requireRole('employee', 'admin'), async (req: AuthRequest, res) => {
  try {
    const page = parseClampedInt(req.query.page, 1, 1, 100000);
    const limit = parseClampedInt(req.query.limit, 20, 5, 100);
    const status = typeof req.query.status === 'string' && req.query.status !== 'all' ? req.query.status : null;
    const source = typeof req.query.source === 'string' && req.query.source !== 'all' ? req.query.source : null;
    const search = typeof req.query.search === 'string' && req.query.search.trim() ? req.query.search.trim() : null;
    const dateFrom = typeof req.query.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.dateFrom) ? req.query.dateFrom : null;
    const dateTo = typeof req.query.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.dateTo) ? req.query.dateTo : null;
    const sortDir = req.query.sort === 'asc' ? 'asc' : 'desc';

    const conditions = [];
    if (req.authUser!.role === 'employee' && req.authUser!.employeeProfile) {
      const assignedDeptIds = getOfficerAssignedDepartmentIds(req.authUser!);
      conditions.push(eq(tokens.officeId, req.authUser!.employeeProfile.officeId));
      if (assignedDeptIds.length > 0) {
        conditions.push(inArray(tokens.departmentId, assignedDeptIds));
      }
    }
    if (status) conditions.push(eq(tokens.status, status));
    if (source) conditions.push(eq(tokens.source, source));
    if (search) conditions.push(ilike(tokens.tokenNumber, `%${search}%`));
    if (dateFrom) conditions.push(gte(tokens.tokenDate, dateFrom));
    if (dateTo) conditions.push(lte(tokens.tokenDate, dateTo));

    const [{ value: total }] = await db
      .select({ value: count() })
      .from(tokens)
      .where(conditions.length ? and(...conditions) : undefined);

    const rows = await db
      .select({
        token: tokens,
        citizenName: users.fullName,
        officeName: municipalOffices.nameEn,
        serviceName: services.nameEn,
      })
      .from(tokens)
      .innerJoin(users, eq(tokens.citizenUserId, users.id))
      .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
      .innerJoin(services, eq(tokens.serviceId, services.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(sortDir === 'asc' ? asc(tokens.createdAt) : desc(tokens.createdAt))
      .limit(limit)
      .offset((page - 1) * limit);

    res.json({
      page,
      limit,
      total: Number(total || 0),
      totalPages: Math.max(1, Math.ceil(Number(total || 0) / limit)),
      records: rows.map((r) => ({
        ...r.token,
        citizenName: r.citizenName,
        officeName: r.officeName,
        serviceName: r.serviceName,
      })),
    });
  } catch (err) {
    console.error('Paginated tokens error:', err);
    res.status(500).json({ error: 'Unable to fetch paginated token records.' });
  }
});

// Logical Database Backup Snapshot Export (Admin-Only, excludes password hashes & secret API keys)
router.get('/backup/export', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const [
      officesData,
      deptsData,
      servicesData,
      countersData,
      settingsData,
      appointmentsData,
      tokensData,
      complaintsData,
      feedbackData,
      priorityData,
    ] = await Promise.all([
      db.select().from(municipalOffices),
      db.select().from(departments),
      db.select().from(services),
      db.select().from(serviceCounters),
      db.select().from(systemSettings),
      db.select().from(appointments),
      db.select().from(tokens),
      db.select().from(civicComplaints),
      db.select().from(citizenFeedback),
      db.select().from(priorityApprovals),
    ]);

    await logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'DATABASE_LOGICAL_BACKUP_EXPORTED',
      entityType: 'system',
      details: {
        offices: officesData.length,
        appointments: appointmentsData.length,
        tokens: tokensData.length,
        complaints: complaintsData.length,
      },
      ipAddress: req.ip,
    });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="karnataka-municipal-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.json({
      exportedAtUtc: new Date().toISOString(),
      schemaVersion: '2.0-part15-16',
      note: 'Sanitized logical backup snapshot (user password hashes and IoT secret keys excluded).',
      tables: {
        municipal_offices: officesData,
        departments: deptsData,
        services: servicesData,
        service_counters: countersData,
        system_settings: settingsData,
        appointments: appointmentsData,
        tokens: tokensData,
        civic_complaints: complaintsData,
        citizen_feedback: feedbackData,
        priority_approvals: priorityData,
      },
    });
  } catch (err) {
    console.error('Backup export error:', err);
    res.status(500).json({ error: 'Unable to generate logical database backup.' });
  }
});

// =========================================================================
// 17. REWARD POINTS BASED APPLICATION PRIORITY MANAGEMENT (Admin & Officer)
// =========================================================================

function handleRewardPriorityError(err: unknown, res: import('express').Response, fallbackMsg: string) {
  if (err instanceof RewardPriorityError) {
    return res.status(err.statusCode).json({ error: err.message, code: err.code });
  }
  console.error(fallbackMsg, err);
  return res.status(500).json({ error: fallbackMsg });
}

router.get('/reward-priority/config', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const config = await getRewardPriorityConfig();
    res.json({ config });
  } catch (err) {
    handleRewardPriorityError(err, res, 'Unable to load reward priority configuration.');
  }
});

router.put('/reward-priority/config', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.authUser!.role !== 'admin') {
      return res.status(403).json({
        error: 'Access denied. Only Administrators can configure reward priority thresholds.',
        code: 'FORBIDDEN_ADMIN_ONLY',
      });
    }
    const { eligibilityThreshold, secondPriorityPoints, firstPriorityPoints } = req.body as {
      eligibilityThreshold?: number;
      secondPriorityPoints?: number;
      firstPriorityPoints?: number;
    };
    const config = await updateRewardPriorityConfig({
      actor: req.authUser!,
      eligibilityThreshold: Number(eligibilityThreshold),
      secondPriorityPoints: Number(secondPriorityPoints),
      firstPriorityPoints: Number(firstPriorityPoints),
      ipAddress: req.ip,
    });
    res.json({ config });
  } catch (err) {
    handleRewardPriorityError(err, res, 'Unable to update reward priority configuration.');
  }
});

router.get('/reward-priority/citizens', requireAuth, async (req: AuthRequest, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const limit = parseClampedInt(req.query.limit, 40, 1, 100);
    const data = await searchCitizensWithRewards({
      actor: req.authUser!,
      search,
      limit,
    });
    res.json(data);
  } catch (err) {
    handleRewardPriorityError(err, res, 'Unable to search citizens with reward points.');
  }
});

router.get('/reward-priority/citizens/:citizenId/applications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const citizenUserId = Number(req.params.citizenId);
    if (!Number.isInteger(citizenUserId) || citizenUserId <= 0) {
      return res.status(400).json({ error: 'Invalid citizen ID.' });
    }
    const data = await getCitizenApplicationsWithPriority({
      actor: req.authUser!,
      citizenUserId,
    });
    res.json(data);
  } catch (err) {
    handleRewardPriorityError(err, res, 'Unable to load citizen applications for priority management.');
  }
});

router.post('/reward-priority/apply', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { applicationId, priorityLevel, reason } = req.body as {
      applicationId?: number;
      priorityLevel?: RewardPriorityLevel;
      reason?: string;
    };
    const result = await applyApplicationRewardPriority({
      actor: req.authUser!,
      applicationId: Number(applicationId),
      priorityLevel: priorityLevel as RewardPriorityLevel,
      reason: String(reason || ''),
      ipAddress: req.ip,
    });
    res.status(201).json(result);
  } catch (err) {
    handleRewardPriorityError(err, res, 'Unable to apply reward priority to application.');
  }
});

router.post('/reward-priority/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { applicationId, cancelReason, reason } = req.body as {
      applicationId?: number;
      cancelReason?: string;
      reason?: string;
    };
    const result = await cancelApplicationRewardPriority({
      actor: req.authUser!,
      applicationId: Number(applicationId),
      cancelReason: String(cancelReason || reason || ''),
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (err) {
    handleRewardPriorityError(err, res, 'Unable to cancel reward priority on application.');
  }
});

router.get('/reward-priority/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const citizenUserId = parseOptionalPositiveInt(req.query.citizenId);
    const limit = parseClampedInt(req.query.limit, 60, 1, 200);
    const history = await getRewardPriorityHistory({
      actor: req.authUser!,
      citizenUserId,
      limit,
    });
    res.json({ history });
  } catch (err) {
    handleRewardPriorityError(err, res, 'Unable to load reward priority audit history.');
  }
});

// ==================== DIGITAL REWARD PASS QR VERIFICATION (STAFF & ADMIN) ====================

router.get(
  '/rewards/verify-pass',
  requireAuth,
  requireRole('admin', 'employee'),
  async (req: AuthRequest, res) => {
    try {
      const rawToken = String(req.query.token || '').trim();
      const result = await verifyRewardPassByToken({
        rawToken,
        actor: req.authUser!,
        ipAddress: req.ip,
      });
      return res.json(result);
    } catch (err) {
      if (err instanceof RewardWalletError) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('Staff reward pass verify error:', err);
      return res.status(500).json({ error: 'Unable to verify digital reward pass.' });
    }
  }
);

router.post(
  '/rewards/verify-pass/use',
  requireAuth,
  requireRole('admin', 'employee'),
  async (req: AuthRequest, res) => {
    try {
      const { token, usedLocation, verificationNotes } = req.body as {
        token?: string;
        usedLocation?: string;
        verificationNotes?: string;
      };
      const result = await markRewardPassAsUsed({
        actor: req.authUser!,
        rawToken: String(token || ''),
        usedLocation,
        verificationNotes,
        ipAddress: req.ip,
      });
      return res.json(result);
    } catch (err) {
      if (err instanceof RewardWalletError) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.error('Staff mark reward pass used error:', err);
      return res.status(500).json({ error: 'Unable to mark reward pass as used.' });
    }
  }
);

export default router;
