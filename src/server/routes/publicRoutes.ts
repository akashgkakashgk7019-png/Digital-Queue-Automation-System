import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, count, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { db, isTransientDbError, withDbRetry } from '../../db/index.ts';
import {
  appointmentSlots,
  appointments,
  departments,
  districts,
  employeeProfiles,
  iotDevices,
  municipalOffices,
  officeHolidays,
  officeSchedules,
  queueTransactions,
  serviceCounters,
  serviceDocuments,
  services,
  systemSettings,
  taluks,
  tokens,
} from '../../db/schema.ts';
import { loadFullUser, parseSessionCookie, verifySessionToken } from '../auth.ts';
import { processSmsDeliveryReport } from '../notifications.ts';
import { verifyRewardPassByToken } from '../rewardWalletService.ts';
import { ensureDatabaseSeeded } from '../seed.ts';
import { attachIntParamValidators, parseOptionalPositiveInt } from '../validation.ts';
import { listEnrichedHolidays } from '../holidayService.ts';
import { toIstDateString } from '../reminderService.ts';

const router = Router();
attachIntParamValidators(router, ['officeId']);

// Reference dataset for registration, service booking, and maps
router.get('/reference-data', async (_req, res) => {
  try {
    const [
      allDistricts,
      allTaluks,
      allOffices,
      allDepartments,
      allServices,
      allServiceDocs,
      allSchedules,
      allHolidays,
      settingsRows,
    ] = await withDbRetry(async () => {
      await ensureDatabaseSeeded();
      return Promise.all([
        db.select().from(districts).orderBy(asc(districts.nameEn)),
        db.select().from(taluks).orderBy(asc(taluks.nameEn)),
        db.select().from(municipalOffices).where(eq(municipalOffices.isActive, true)).orderBy(asc(municipalOffices.nameEn)),
        db.select().from(departments).where(eq(departments.isActive, true)).orderBy(asc(departments.nameEn)),
        db.select().from(services).where(eq(services.isActive, true)).orderBy(asc(services.nameEn)),
        db.select().from(serviceDocuments).orderBy(asc(serviceDocuments.id)),
        db.select().from(officeSchedules),
        listEnrichedHolidays(),
        db.select().from(systemSettings),
      ]);
    });

    const settingsMap = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));

    res.json({
      districts: allDistricts,
      taluks: allTaluks,
      offices: allOffices,
      departments: allDepartments,
      services: allServices.map((svc) => ({
        ...svc,
        documents: allServiceDocs.filter((d) => d.serviceId === svc.id),
      })),
      schedules: allSchedules,
      holidays: allHolidays,
      datasetAttribution: {
        source: settingsMap.dataset_source_attribution || 'Local Government Directory (LGD), Govt. of India & Revenue Dept., Govt. of Karnataka',
        lastUpdated: '2026-01-15',
        demoNotice: '',
      },
      rules: {
        priorityRewardThreshold: Number(settingsMap.priority_reward_threshold || 50),
        rewardPointsPerComplaint: Number(settingsMap.reward_points_per_verified_complaint || 25),
        enforceHolidayRestrictions: settingsMap.enforce_holiday_restrictions !== 'false',
      },
    });
  } catch (err) {
    if (isTransientDbError(err)) {
      console.warn('Reference data temporarily unavailable during database reconnect.');
      return res.status(503).json({ error: 'Database is starting up. Please retry in a moment.' });
    }
    console.error('Reference data error:', err);
    res.status(500).json({ error: 'Unable to load Karnataka municipal reference data.' });
  }
});

// Smart appointment slot availability with weekly & special holiday enforcement
router.get('/slots', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const officeId = parseOptionalPositiveInt(req.query.officeId);
    const dateStr = String(req.query.date || '');

    if (!officeId || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Valid officeId and date (YYYY-MM-DD) are required.' });
    }

    // Check holiday enforcement setting
    const [enforceSetting] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, 'enforce_holiday_restrictions'))
      .limit(1);
    const enforceHolidays = enforceSetting?.value !== 'false';

    if (enforceHolidays) {
      // Check weekly holiday
      const [year, month, day] = dateStr.split('-').map(Number);
      const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
      const [schedule] = await db
        .select()
        .from(officeSchedules)
        .where(and(eq(officeSchedules.officeId, officeId), eq(officeSchedules.dayOfWeek, dayOfWeek)))
        .limit(1);

      if (schedule?.isWeeklyHoliday) {
        return res.json({
          isHoliday: true,
          holidayReason: 'Weekly Municipal Office Holiday',
          slots: [],
        });
      }

      // Check statewide or office-specific special holiday
      const holidays = await db
        .select()
        .from(officeHolidays)
        .where(
          and(
            eq(officeHolidays.holidayDate, dateStr),
            or(eq(officeHolidays.officeId, officeId), isNull(officeHolidays.officeId))
          )
        )
        .limit(1);

      if (holidays[0] && holidays[0].isOfficeClosed !== false) {
        return res.json({
          isHoliday: true,
          holidayReason: `${holidays[0].title}${holidays[0].isStatewide ? ' (Karnataka State Holiday)' : ' (Office Holiday)'}`,
          slots: [],
        });
      }
    }

    const officeSlots = await db
      .select()
      .from(appointmentSlots)
      .where(and(eq(appointmentSlots.officeId, officeId), eq(appointmentSlots.isActive, true)))
      .orderBy(asc(appointmentSlots.startTime));

    const existingBookings = await db
      .select({
        slotId: appointments.slotId,
        booked: count(),
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.officeId, officeId),
          eq(appointments.appointmentDate, dateStr),
          inArray(appointments.status, ['booked', 'confirmed', 'completed'])
        )
      )
      .groupBy(appointments.slotId);

    const bookedMap = new Map(existingBookings.map((b) => [b.slotId, Number(b.booked)]));

    const slots = officeSlots.map((slot) => {
      const bookedCount = bookedMap.get(slot.id) || 0;
      const available = Math.max(0, slot.maxCapacity - bookedCount);
      return {
        ...slot,
        bookedCount,
        available,
        isFull: available <= 0,
      };
    });

    res.json({
      isHoliday: false,
      holidayReason: null,
      slots,
    });
  } catch (err) {
    console.error('Slots error:', err);
    res.status(500).json({ error: 'Unable to fetch appointment slots.' });
  }
});

// Public municipal waiting-hall live token display board (strictly read-only, zero citizen PII, office-isolated)
router.get('/live-board/:officeId', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const officeId = Number(req.params.officeId);
    if (!officeId) {
      return res.status(400).json({ error: 'Invalid office ID.' });
    }

    const todayStr = toIstDateString(new Date());
    const [officeRow] = await db
      .select({
        office: municipalOffices,
        district: districts,
        taluk: taluks,
      })
      .from(municipalOffices)
      .leftJoin(districts, eq(municipalOffices.districtId, districts.id))
      .leftJoin(taluks, eq(municipalOffices.talukId, taluks.id))
      .where(eq(municipalOffices.id, officeId))
      .limit(1);

    if (!officeRow) {
      return res.status(404).json({ error: 'Municipal office not found.' });
    }

    const office = officeRow.office;

    const [officeTokens, devices, officeCounters] = await Promise.all([
      db
        .select({
          token: tokens,
          department: departments,
          service: services,
        })
        .from(tokens)
        .innerJoin(departments, eq(tokens.departmentId, departments.id))
        .innerJoin(services, eq(tokens.serviceId, services.id))
        .where(and(eq(tokens.officeId, officeId), eq(tokens.tokenDate, todayStr)))
        .orderBy(desc(tokens.priorityScore), asc(tokens.queueOrder)),
      db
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
        .where(eq(iotDevices.officeId, officeId)),
      db
        .select({
          id: serviceCounters.id,
          counterNumber: serviceCounters.counterNumber,
          departmentId: serviceCounters.departmentId,
          status: serviceCounters.status,
          isAvailable: serviceCounters.isAvailable,
        })
        .from(serviceCounters)
        .where(eq(serviceCounters.officeId, officeId)),
    ]);

    const rawServing = officeTokens
      .filter((t) => t.token.status === 'serving')
      .sort((a, b) => {
        const ta = a.token.calledAt ? new Date(a.token.calledAt).getTime() : 0;
        const tb = b.token.calledAt ? new Date(b.token.calledAt).getTime() : 0;
        return tb - ta;
      });

    const servingTokenIds = rawServing.map((t) => t.token.id);
    const servingEmpIds = Array.from(
      new Set(
        rawServing
          .map((t) => t.token.assignedEmployeeId)
          .filter((id): id is number => typeof id === 'number' && id > 0)
      )
    );

    const [recentServingTx, servingEmpProfiles] = await Promise.all([
      servingTokenIds.length > 0
        ? db
            .select({
              tokenId: queueTransactions.tokenId,
              fromStatus: queueTransactions.fromStatus,
              toStatus: queueTransactions.toStatus,
              createdAt: queueTransactions.createdAt,
            })
            .from(queueTransactions)
            .where(inArray(queueTransactions.tokenId, servingTokenIds))
            .orderBy(desc(queueTransactions.createdAt))
        : Promise.resolve([]),
      servingEmpIds.length > 0
        ? db
            .select({
              userId: employeeProfiles.userId,
              counterNumber: employeeProfiles.counterNumber,
            })
            .from(employeeProfiles)
            .where(inArray(employeeProfiles.userId, servingEmpIds))
        : Promise.resolve([]),
    ]);

    const latestTxByToken = new Map<number, { fromStatus: string; toStatus: string }>();
    for (const txRow of recentServingTx) {
      if (!latestTxByToken.has(txRow.tokenId)) {
        latestTxByToken.set(txRow.tokenId, {
          fromStatus: txRow.fromStatus,
          toStatus: txRow.toStatus,
        });
      }
    }

    const empCounterByUserId = new Map<number, string>();
    for (const ep of servingEmpProfiles) {
      empCounterByUserId.set(ep.userId, ep.counterNumber);
    }

    const serving = rawServing.map((t) => {
      const latestTx = latestTxByToken.get(t.token.id);
      const isRecalled =
        latestTx?.fromStatus === 'skipped' && latestTx?.toStatus === 'serving';
      const callStatus: 'recalled' | 'serving' | 'called' = isRecalled
        ? 'recalled'
        : t.token.startedAt
          ? 'serving'
          : 'called';
      const counterNumber = t.token.counterNumber || 'Counter 1';
      const assignedCounter =
        (t.token.assignedEmployeeId && empCounterByUserId.get(t.token.assignedEmployeeId)) ||
        counterNumber;
      const lastUpdatedAt = t.token.startedAt || t.token.calledAt || t.token.createdAt;

      return {
        id: t.token.id,
        tokenNumber: t.token.tokenNumber,
        counterNumber,
        assignedCounter,
        departmentNameEn: t.department.nameEn,
        departmentNameKn: t.department.nameKn,
        serviceNameEn: t.service.nameEn,
        serviceNameKn: t.service.nameKn,
        callStatus,
        calledAt: t.token.calledAt,
        startedAt: t.token.startedAt,
        lastUpdatedAt,
      };
    });

    const allWaiting = officeTokens.filter(
      (t) => t.token.status === 'waiting' || t.token.status === 'confirmed' || t.token.status === 'booked'
    );

    const completedTokens = officeTokens.filter((t) => t.token.status === 'completed');
    const skippedTokens = officeTokens.filter(
      (t) => t.token.status === 'skipped' || t.token.status === 'missed'
    );
    const completedCount = completedTokens.length;
    const skippedCount = skippedTokens.length;

    const activeCountersCount = officeCounters.filter((c) => c.status === 'active').length;
    const pausedCountersCount = officeCounters.filter((c) => c.status === 'paused').length;
    const closedCountersCount = officeCounters.filter((c) => c.status === 'closed').length;
    const queueState: 'active' | 'paused' | 'no_active_counter' | 'idle' =
      serving.length > 0
        ? 'active'
        : officeCounters.length > 0 && activeCountersCount === 0 && pausedCountersCount > 0
          ? 'paused'
          : officeCounters.length > 0 && activeCountersCount === 0
            ? 'no_active_counter'
            : 'idle';

    // Strictly calculate waiting time ONLY from actual completed service durations today (never invent estimates)
    const completedDurations = completedTokens
      .map((t) => {
        const start = t.token.startedAt || t.token.calledAt;
        if (!start || !t.token.completedAt) return null;
        const diffMins = Math.round(
          (new Date(t.token.completedAt).getTime() - new Date(start).getTime()) / 60000
        );
        if (diffMins < 1 || diffMins > 180) return null;
        return diffMins;
      })
      .filter((v): v is number => v !== null);

    const hasSufficientWaitData = completedDurations.length >= 2;
    const avgMinutesPerToken = hasSufficientWaitData
      ? Math.max(
          1,
          Math.round(completedDurations.reduce((a, b) => a + b, 0) / completedDurations.length)
        )
      : null;

    const activeDivisor = Math.max(1, serving.length || activeCountersCount || 1);

    const waiting = allWaiting.slice(0, 200).map((t, idx) => ({
      id: t.token.id,
      tokenNumber: t.token.tokenNumber,
      position: idx + 1,
      priorityScore: t.token.priorityScore,
      departmentNameEn: t.department.nameEn,
      departmentNameKn: t.department.nameKn,
      serviceNameEn: t.service.nameEn,
      serviceNameKn: t.service.nameKn,
      counterNumber: t.token.counterNumber || null,
      status: idx === 0 ? ('next' as const) : ('waiting' as const),
      estimatedMinutes:
        hasSufficientWaitData && avgMinutesPerToken !== null
          ? Math.max(1, Math.round(((idx + 1) * avgMinutesPerToken) / activeDivisor))
          : null,
    }));

    const nextToken = allWaiting[0]?.token.tokenNumber || null;
    const nextTokenDetails = allWaiting[0]
      ? {
          tokenNumber: allWaiting[0].token.tokenNumber,
          counterNumber: allWaiting[0].token.counterNumber || null,
          departmentNameEn: allWaiting[0].department.nameEn,
          departmentNameKn: allWaiting[0].department.nameKn,
          serviceNameEn: allWaiting[0].service.nameEn,
          serviceNameKn: allWaiting[0].service.nameKn,
          status: 'next' as const,
        }
      : null;
    const currentlyServingToken = serving[0]?.tokenNumber || null;
    const totalWaiting = allWaiting.length;
    const estimatedWaitMinutes =
      hasSufficientWaitData && avgMinutesPerToken !== null
        ? totalWaiting === 0
          ? 0
          : Math.max(1, Math.round((totalWaiting * avgMinutesPerToken) / activeDivisor))
        : null;

    // Optional read-only token lookup strictly scoped to this office & today
    const lookupQuery = String(req.query.tokenNumber || '').trim().toUpperCase().slice(0, 64);
    let tokenLookup: {
      found: boolean;
      tokenNumber: string;
      status?: string;
      position?: number | null;
      tokensAhead?: number;
      estimatedWaitMinutes?: number | null;
      hasSufficientWaitData?: boolean;
      counterNumber?: string | null;
      departmentNameEn?: string;
      departmentNameKn?: string;
      serviceNameEn?: string;
      serviceNameKn?: string;
      calledAt?: Date | string | null;
      completedAt?: Date | string | null;
    } | null = null;

    if (lookupQuery) {
      const servingMatch = serving.find((s) => s.tokenNumber.toUpperCase() === lookupQuery);
      if (servingMatch) {
        tokenLookup = {
          found: true,
          tokenNumber: servingMatch.tokenNumber,
          status: servingMatch.callStatus, // 'called' | 'serving' | 'recalled'
          position: 0,
          tokensAhead: 0,
          estimatedWaitMinutes: 0,
          hasSufficientWaitData: true,
          counterNumber: servingMatch.counterNumber,
          departmentNameEn: servingMatch.departmentNameEn,
          departmentNameKn: servingMatch.departmentNameKn,
          serviceNameEn: servingMatch.serviceNameEn,
          serviceNameKn: servingMatch.serviceNameKn,
          calledAt: servingMatch.calledAt,
          completedAt: null,
        };
      } else {
        const waitIdx = allWaiting.findIndex((w) => w.token.tokenNumber.toUpperCase() === lookupQuery);
        if (waitIdx >= 0) {
          const w = allWaiting[waitIdx];
          tokenLookup = {
            found: true,
            tokenNumber: w.token.tokenNumber,
            status: waitIdx === 0 ? 'next' : 'waiting',
            position: waitIdx + 1,
            tokensAhead: waitIdx,
            estimatedWaitMinutes:
              hasSufficientWaitData && avgMinutesPerToken !== null
                ? Math.max(1, Math.round(((waitIdx + 1) * avgMinutesPerToken) / activeDivisor))
                : null,
            hasSufficientWaitData,
            counterNumber: w.token.counterNumber || null,
            departmentNameEn: w.department.nameEn,
            departmentNameKn: w.department.nameKn,
            serviceNameEn: w.service.nameEn,
            serviceNameKn: w.service.nameKn,
            calledAt: w.token.calledAt,
            completedAt: null,
          };
        } else {
          const anyMatch = officeTokens.find((t) => t.token.tokenNumber.toUpperCase() === lookupQuery);
          if (anyMatch) {
            const normalizedStatus =
              anyMatch.token.status === 'missed' ? 'skipped' : anyMatch.token.status;
            tokenLookup = {
              found: true,
              tokenNumber: anyMatch.token.tokenNumber,
              status: normalizedStatus,
              position: null,
              tokensAhead: 0,
              estimatedWaitMinutes: null,
              hasSufficientWaitData: false,
              counterNumber: anyMatch.token.counterNumber || null,
              departmentNameEn: anyMatch.department.nameEn,
              departmentNameKn: anyMatch.department.nameKn,
              serviceNameEn: anyMatch.service.nameEn,
              serviceNameKn: anyMatch.service.nameKn,
              calledAt: anyMatch.token.calledAt,
              completedAt: anyMatch.token.completedAt,
            };
          } else {
            tokenLookup = {
              found: false,
              tokenNumber: lookupQuery,
            };
          }
        }
      }
    }

    // Canonical OLED mirror state — NEVER displays a completed/skipped token as active
    const oledMirror = {
      hasActiveToken: serving.length > 0,
      tokenNumber: serving[0]?.tokenNumber || null,
      counterNumber: serving[0]?.counterNumber || null,
      nextToken,
      deviceCode: devices[0]?.deviceCode || 'ESP32-SIM',
      deviceMode: devices[0]?.mode || 'simulation',
      deviceStatus: devices[0]?.status || 'simulated',
      lastHeartbeatAt: devices[0]?.lastHeartbeatAt || null,
    };

    res.json({
      office,
      district: officeRow.district
        ? {
            id: officeRow.district.id,
            nameEn: officeRow.district.nameEn,
            nameKn: officeRow.district.nameKn,
          }
        : null,
      taluk: officeRow.taluk
        ? {
            id: officeRow.taluk.id,
            nameEn: officeRow.taluk.nameEn,
            nameKn: officeRow.taluk.nameKn,
          }
        : null,
      date: todayStr,
      serverTime: new Date().toISOString(),
      currentlyServingToken,
      nextToken,
      nextTokenDetails,
      serving,
      waiting,
      totalWaiting,
      skippedCount,
      completedCount,
      totalToday: officeTokens.length,
      avgMinutesPerToken,
      estimatedWaitMinutes,
      hasSufficientWaitData,
      countersSummary: {
        total: officeCounters.length,
        active: activeCountersCount,
        paused: pausedCountersCount,
        closed: closedCountersCount,
        queueState,
      },
      oledMirror,
      tokenLookup,
      iotDevices: devices,
    });
  } catch (err) {
    console.error('Live board error:', err);
    res.status(500).json({ error: 'Unable to load live token display board.' });
  }
});

// Secured SMS Carrier Delivery Report (DLR) Webhook for Fast2SMS, MSG91, Twilio, and Generic Gateways
router.post('/sms/dlr', async (req, res) => {
  try {
    const expectedSecret = (process.env.SMS_WEBHOOK_SECRET || '').trim();
    if (!expectedSecret) {
      return res.status(503).json({
        error: 'SMS_WEBHOOK_SECRET is not configured on the server; DLR webhook is disabled.',
      });
    }

    const headerSecret =
      (typeof req.headers['x-sms-webhook-secret'] === 'string' && req.headers['x-sms-webhook-secret'].trim()) ||
      (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : '');

    const expectedBuf = Buffer.from(expectedSecret, 'utf8');
    const receivedBuf = Buffer.from(headerSecret, 'utf8');
    if (
      expectedBuf.length !== receivedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, receivedBuf)
    ) {
      return res.status(401).json({ error: 'Unauthorized DLR webhook signature.' });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const providerMessageId = String(
      body.request_id ||
        body.requestId ||
        body.MessageSid ||
        body.messageId ||
        body.sid ||
        ''
    ).trim();
    const rawStatus = String(
      body.status ||
        body.MessageStatus ||
        body.delivery_status ||
        body.desc ||
        ''
    ).trim();
    const provider = typeof body.provider === 'string' ? body.provider.trim() : undefined;
    const detail = typeof body.detail === 'string'
      ? body.detail
      : typeof body.error === 'string'
        ? body.error
        : typeof body.ErrorMessage === 'string'
          ? body.ErrorMessage
          : undefined;

    if (!providerMessageId || !rawStatus) {
      return res.status(400).json({ error: 'Both provider message ID (request_id/MessageSid) and status are required.' });
    }

    const outcome = await processSmsDeliveryReport({
      providerMessageId,
      rawStatus,
      provider,
      detail,
    });

    if (!outcome.updated && !outcome.notificationId) {
      return res.status(404).json({ ok: false, error: 'Matching SMS log record not found.' });
    }

    return res.json({ ok: true, ...outcome });
  } catch (err) {
    console.error('SMS DLR webhook error:', err);
    return res.status(500).json({ error: 'Unable to process SMS delivery report.' });
  }
});

// Privacy-safe QR Code verification for Digital Reward Passes (no sensitive Citizen PII exposed)
router.get('/rewards/verify', async (req, res) => {
  try {
    const rawToken = String(req.query.token || '').trim();
    let optionalActor = null;
    try {
      const authHeader = req.headers.authorization;
      const jwtToken =
        authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : parseSessionCookie(req);
      if (jwtToken) {
        const decoded = verifySessionToken(jwtToken);
        if (decoded) {
          optionalActor = await loadFullUser(decoded.userId);
        }
      }
    } catch {
      optionalActor = null;
    }

    const result = await verifyRewardPassByToken({
      rawToken,
      actor: optionalActor,
      ipAddress: req.ip,
    });
    return res.json(result);
  } catch (err) {
    console.error('Public reward QR verify error:', err);
    return res.status(500).json({ error: 'Unable to verify reward QR code right now.' });
  }
});

export default router;
