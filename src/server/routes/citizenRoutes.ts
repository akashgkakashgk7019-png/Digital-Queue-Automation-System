import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, count, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { db, withDbRetry } from '../../db/index.ts';
import {
  applications,
  applicationStageHistory,
  appointmentSlots,
  appointments,
  citizenProfiles,
  civicComplaints,
  complaintImages,
  departments,
  districts,
  documentVerificationHistory,
  idempotencyKeys,
  municipalOffices,
  notifications,
  officeHolidays,
  officeSchedules,
  queueTransactions,
  rewardPoints,
  serviceDocuments,
  services,
  storedFileBlobs,
  systemSettings,
  taluks,
  tokens,
  uploadedDocuments,
  users,
} from '../../db/schema.ts';
import { type AuthRequest, logAudit, requireAuth, requireRole } from '../auth.ts';
import { getRewardPriorityConfig } from '../rewardPriorityService.ts';
import {
  RewardWalletError,
  claimComplaintReward,
  getCitizenRedemptionReceipt,
  getCitizenRewardWallet,
  redeemCitizenReward,
  resolveComplaintRewardStatus,
} from '../rewardWalletService.ts';
import { createInAppNotification, getUnavailableEmailChannelResult } from '../notifications.ts';
import {
  createAppointmentBookedReminder,
  createAppointmentChangeReminder,
  getCitizenRemindersOverview,
  getOrCreateCitizenReminderPreferences,
  markAllCitizenRemindersRead,
  performCitizenReminderAction,
  toIstDateString,
  updateCitizenReminderPreferences,
} from '../reminderService.ts';
import {
  CitizenCategoryError,
  getCitizenApprovedCategoryPriority,
  getCitizenCategoryPortalState,
  saveCitizenCategorySelections,
} from '../citizenCategoryService.ts';
import { getCitizenPublicHolidaysView, HolidayServiceError } from '../holidayService.ts';
import { emitQueueUpdate } from '../socket.ts';
import {
  resolveSafeUploadPath,
  singleComplaintPhotoUploadMiddleware,
  singleDocumentUploadMiddleware,
} from '../upload.ts';
import {
  DUPLICATE_UPLOAD_ERROR,
  checkDuplicateDocumentInTx,
  inferDocumentCategory,
  isPerceptuallyDuplicate,
  isPgUniqueViolation,
  safeUnlinkUploadedFile,
  verifyAndFingerprintUpload,
} from '../documentVerificationService.ts';
import {
  deleteStoredFileBlob,
  getAvailableStoredPaths,
  persistUploadedFileToDb,
} from '../fileStorage.ts';
import { attachIntParamValidators, parseOptionalPositiveInt } from '../validation.ts';

const router = Router();
attachIntParamValidators(router);
router.use(requireAuth, requireRole('citizen', 'admin'));

function formatDateKey(dateStr: string) {
  return dateStr.replace(/-/g, '');
}

// Citizen Dashboard Overview
router.get('/overview', async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const todayStr = toIstDateString(new Date());

    const [profileRow] = await withDbRetry(() =>
      db
        .select({
          profile: citizenProfiles,
          districtNameEn: districts.nameEn,
          districtNameKn: districts.nameKn,
          talukNameEn: taluks.nameEn,
          talukNameKn: taluks.nameKn,
        })
        .from(citizenProfiles)
        .leftJoin(districts, eq(citizenProfiles.districtId, districts.id))
        .leftJoin(taluks, eq(citizenProfiles.talukId, taluks.id))
        .where(eq(citizenProfiles.userId, userId))
        .limit(1)
    );

    const myAppointments = await db
      .select({
        appointment: appointments,
        token: tokens,
        application: applications,
        office: municipalOffices,
        department: departments,
        service: services,
      })
      .from(appointments)
      .innerJoin(tokens, eq(tokens.appointmentId, appointments.id))
      .leftJoin(applications, eq(applications.appointmentId, appointments.id))
      .innerJoin(municipalOffices, eq(appointments.officeId, municipalOffices.id))
      .innerJoin(departments, eq(appointments.departmentId, departments.id))
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .where(eq(appointments.citizenUserId, userId))
      .orderBy(desc(appointments.createdAt));

    const myDocsRaw = await db
      .select({
        doc: uploadedDocuments,
        serviceDocNameEn: serviceDocuments.documentNameEn,
        serviceDocNameKn: serviceDocuments.documentNameKn,
        serviceDocMandatory: serviceDocuments.isMandatory,
        serviceDocServiceId: serviceDocuments.serviceId,
      })
      .from(uploadedDocuments)
      .leftJoin(serviceDocuments, eq(uploadedDocuments.serviceDocumentId, serviceDocuments.id))
      .where(and(eq(uploadedDocuments.citizenUserId, userId), eq(uploadedDocuments.isDeleted, false)))
      .orderBy(asc(uploadedDocuments.serviceDocumentId), asc(uploadedDocuments.createdAt));

    const myDocs = myDocsRaw.map((r) => ({
      ...r.doc,
      serviceDocumentNameEn: r.serviceDocNameEn || null,
      serviceDocumentNameKn: r.serviceDocNameKn || null,
      isMandatory: r.serviceDocMandatory ?? null,
      serviceId: r.serviceDocServiceId ?? null,
    }));

    const myNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    const myComplaints = await db
      .select({
        complaint: civicComplaints,
        districtName: districts.nameEn,
        talukName: taluks.nameEn,
      })
      .from(civicComplaints)
      .innerJoin(districts, eq(civicComplaints.districtId, districts.id))
      .innerJoin(taluks, eq(civicComplaints.talukId, taluks.id))
      .where(eq(civicComplaints.citizenUserId, userId))
      .orderBy(desc(civicComplaints.createdAt));

    const myRewards = await db
      .select()
      .from(rewardPoints)
      .where(eq(rewardPoints.citizenUserId, userId))
      .orderBy(desc(rewardPoints.createdAt));

    // Find active token & compute live queue metrics
    const activeItem = myAppointments.find((a) =>
      ['booked', 'confirmed', 'waiting', 'serving'].includes(a.token.status)
    );

    let liveQueue: {
      tokenId: number;
      tokenNumber: string;
      status: string;
      officeId: number;
      officeNameEn: string;
      officeNameKn: string;
      departmentNameEn: string;
      serviceNameEn: string;
      currentlyServingToken: string | null;
      nextTokenNumber: string | null;
      totalWaiting: number;
      citizenPosition: number;
      tokensAhead: number;
      estimatedWaitMinutes: number | null;
      hasSufficientWaitData: boolean;
      assignedCounter: string | null;
      tokenDate: string;
      reportingTime: string;
      priorityApplied: boolean;
    } | null = null;

    if (activeItem) {
      const sameDayQueue = await db
        .select()
        .from(tokens)
        .where(
          and(
            eq(tokens.officeId, activeItem.token.officeId),
            eq(tokens.departmentId, activeItem.token.departmentId),
            eq(tokens.tokenDate, activeItem.token.tokenDate)
          )
        )
        .orderBy(desc(tokens.priorityScore), asc(tokens.queueOrder));

      const servingToken = sameDayQueue.find((t) => t.status === 'serving') || null;
      const waitingList = sameDayQueue.filter((t) =>
        ['booked', 'confirmed', 'waiting'].includes(t.status)
      );
      const myPos = waitingList.findIndex((t) => t.id === activeItem.token.id);
      const tokensAhead = activeItem.token.status === 'serving' ? 0 : Math.max(0, myPos);
      const citizenPosition = activeItem.token.status === 'serving' ? 0 : myPos >= 0 ? myPos + 1 : 1;
      const nextTokenNumber = waitingList[0]?.tokenNumber || null;

      // Historical average wait time from completed tokens for this service
      const completedForService = await db
        .select({
          startedAt: tokens.startedAt,
          calledAt: tokens.calledAt,
          completedAt: tokens.completedAt,
        })
        .from(tokens)
        .where(and(eq(tokens.serviceId, activeItem.service.id), eq(tokens.status, 'completed')))
        .limit(25);

      let avgServiceMinutes = activeItem.service.estimatedMinutes || 12;
      const validDurations = completedForService
        .map((c) => {
          const start = c.startedAt || c.calledAt;
          if (!start || !c.completedAt) return null;
          return Math.max(2, Math.round((new Date(c.completedAt).getTime() - new Date(start).getTime()) / 60000));
        })
        .filter((v): v is number => v !== null);
      if (validDurations.length > 0) {
        avgServiceMinutes = Math.round(validDurations.reduce((a, b) => a + b, 0) / validDurations.length);
      }

      liveQueue = {
        tokenId: activeItem.token.id,
        tokenNumber: activeItem.token.tokenNumber,
        status: activeItem.token.status,
        officeId: activeItem.office.id,
        officeNameEn: activeItem.office.nameEn,
        officeNameKn: activeItem.office.nameKn,
        departmentNameEn: activeItem.department.nameEn,
        serviceNameEn: activeItem.service.nameEn,
        currentlyServingToken: servingToken?.tokenNumber || null,
        nextTokenNumber,
        totalWaiting: waitingList.length,
        citizenPosition,
        tokensAhead,
        estimatedWaitMinutes: activeItem.token.status === 'serving' ? 0 : (tokensAhead + 1) * avgServiceMinutes,
        hasSufficientWaitData: validDurations.length > 0 || Boolean(activeItem.service.estimatedMinutes),
        assignedCounter: activeItem.token.counterNumber || servingToken?.counterNumber || null,
        tokenDate: activeItem.token.tokenDate,
        reportingTime: activeItem.appointment.reportingTime,
        priorityApplied: activeItem.appointment.priorityApplied,
      };
    }

    const rewardPriorityConfig = await getRewardPriorityConfig();
    const priorityThreshold = rewardPriorityConfig.eligibilityThreshold;

    const priorityApproverIds = Array.from(
      new Set(
        myAppointments
          .map((row) => row.application?.priorityApprovedBy)
          .filter((id): id is number => typeof id === 'number')
      )
    );
    const priorityApproverMap = new Map<number, string>();
    if (priorityApproverIds.length > 0) {
      const approverUsers = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, priorityApproverIds));
      for (const u of approverUsers) priorityApproverMap.set(u.id, u.fullName);
    }

    const complaintIds = myComplaints.map((c) => c.complaint.id);
    const complaintImgs =
      complaintIds.length > 0
        ? await db
            .select()
            .from(complaintImages)
            .where(inArray(complaintImages.complaintId, complaintIds))
        : [];

    const availableFilePaths = await getAvailableStoredPaths([
      ...myDocs.map((d) => ({ storedPath: d.storedPath, category: 'documents' as const })),
      ...complaintImgs.map((img) => ({ storedPath: img.storedPath, category: 'complaints' as const })),
    ]);

    const myDocsWithAvail = myDocs.map((d) => ({
      ...d,
      fileAvailable: availableFilePaths.has(d.storedPath),
    }));
    const complaintImgsWithAvail = complaintImgs.map((img) => ({
      ...img,
      fileAvailable: availableFilePaths.has(img.storedPath),
    }));

    const earnedPoints = myRewards.reduce((acc, r) => (r.pointsDelta > 0 ? acc + r.pointsDelta : acc), 0);
    const redeemedPoints = myRewards.reduce(
      (acc, r) => (r.pointsDelta < 0 ? acc + Math.abs(r.pointsDelta) : acc),
      0
    );

    res.json({
      today: todayStr,
      profile: profileRow
        ? {
            ...profileRow.profile,
            districtNameEn: profileRow.districtNameEn,
            districtNameKn: profileRow.districtNameKn,
            talukNameEn: profileRow.talukNameEn,
            talukNameKn: profileRow.talukNameKn,
          }
        : null,
      priorityThreshold,
      rewardPriorityConfig,
      liveQueue,
      appointments: myAppointments.map((row) => ({
        ...row.appointment,
        token: row.token,
        application: row.application
          ? {
              ...row.application,
              priorityApprovedByName: row.application.priorityApprovedBy
                ? priorityApproverMap.get(row.application.priorityApprovedBy) ||
                  `Staff #${row.application.priorityApprovedBy}`
                : null,
            }
          : null,
        office: row.office,
        department: row.department,
        service: row.service,
        uploadedDocuments: myDocsWithAvail.filter((d) => d.appointmentId === row.appointment.id),
      })),
      draftDocuments: myDocsWithAvail.filter((d) => d.appointmentId === null),
      complaints: myComplaints.map((c) => ({
        ...c.complaint,
        rewardStatus: resolveComplaintRewardStatus(c.complaint),
        districtName: c.districtName,
        talukName: c.talukName,
        images: complaintImgsWithAvail.filter((img) => img.complaintId === c.complaint.id),
      })),
      rewards: {
        totalPoints: profileRow?.profile.totalRewardPoints || 0,
        earnedPoints: earnedPoints || (profileRow?.profile.totalRewardPoints || 0),
        redeemedPoints,
        pendingRewardsCount: myComplaints.filter(
          (c) => resolveComplaintRewardStatus(c.complaint) === 'pending'
        ).length,
        eligibleRewardsCount: myComplaints.filter(
          (c) => resolveComplaintRewardStatus(c.complaint) === 'eligible'
        ).length,
        verifiedComplaints: myComplaints.filter(
          (c) => c.complaint.status === 'verified_approved' || c.complaint.status === 'resolved'
        ).length,
        rejectedComplaints: myComplaints.filter((c) => c.complaint.status === 'rejected').length,
        history: myRewards,
        priorityEligible: (profileRow?.profile.totalRewardPoints || 0) >= priorityThreshold,
      },
      notifications: myNotifications,
      reminderSummary: await getCitizenRemindersOverview({
        citizenUserId: userId,
        skipSync: false,
      })
        .then((r) => r.counts)
        .catch(() => ({
          total: 0,
          unread: 0,
          today: 0,
          upcoming: 0,
          overdue: 0,
          completed: 0,
          history: 0,
          activeBadge: 0,
        })),
      categorySummary: await getCitizenCategoryPortalState(userId)
        .then((c) => ({
          selectedCount: c.selections.length,
          approvedCount: c.selections.filter((s) => s.status === 'approved').length,
          pendingCount: c.selections.filter((s) => s.status === 'pending').length,
          rejectedCount: c.selections.filter((s) => s.status === 'rejected').length,
          effectivePriorityScore: c.approvedPriority.effectiveScore,
          primaryCategoryCode: c.approvedPriority.primaryCategoryCode,
          primaryCategoryNameEn: c.approvedPriority.primaryCategoryNameEn,
          primaryCategoryNameKn: c.approvedPriority.primaryCategoryNameKn,
        }))
        .catch(() => ({
          selectedCount: 0,
          approvedCount: 0,
          pendingCount: 0,
          rejectedCount: 0,
          effectivePriorityScore: 0,
          primaryCategoryCode: null,
          primaryCategoryNameEn: null,
          primaryCategoryNameKn: null,
        })),
    });
  } catch (err) {
    console.error('Citizen overview error:', err);
    res.status(500).json({ error: 'Unable to load citizen dashboard data.' });
  }
});

// Book Municipal Service & Generate Unique Token
router.post('/appointments', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const {
      officeId,
      departmentId,
      serviceId,
      slotId,
      appointmentDate,
      documentsConfirmed,
      applyRewardPriority,
      uploadedDocumentIds,
      requireUploadedDocuments,
      applicationDetails,
    } = req.body as {
      officeId?: number;
      departmentId?: number;
      serviceId?: number;
      slotId?: number;
      appointmentDate?: string;
      documentsConfirmed?: boolean;
      applyRewardPriority?: boolean;
      uploadedDocumentIds?: number[];
      requireUploadedDocuments?: boolean;
      applicationDetails?: string;
    };

    const rawIdempotencyKey = String(req.headers['idempotency-key'] || '').trim();
    const idempotencyKey = rawIdempotencyKey ? rawIdempotencyKey.slice(0, 128) : '';

    if (idempotencyKey) {
      const [existingKey] = await db
        .select()
        .from(idempotencyKeys)
        .where(and(eq(idempotencyKeys.key, idempotencyKey), eq(idempotencyKeys.userId, user.id)))
        .limit(1);
      if (existingKey) {
        return res.status(existingKey.statusCode).json(JSON.parse(existingKey.responseJson));
      }
    }

    if (!officeId || !departmentId || !serviceId || !slotId || !appointmentDate) {
      return res.status(400).json({ error: 'Select municipal office, department, service, date, and time slot.' });
    }
    if (
      !Number.isInteger(Number(officeId)) ||
      !Number.isInteger(Number(departmentId)) ||
      !Number.isInteger(Number(serviceId)) ||
      !Number.isInteger(Number(slotId))
    ) {
      return res.status(400).json({ error: 'Invalid selection identifiers supplied. Please review your selections and try again.' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)) {
      return res.status(400).json({ error: 'Invalid appointment date format.' });
    }

    const cleanApplicationDetails =
      typeof applicationDetails === 'string' ? applicationDetails.trim() : '';
    if (cleanApplicationDetails.length > 1000) {
      return res.status(400).json({
        error: 'Application details cannot exceed 1000 characters.',
      });
    }

    if (documentsConfirmed !== true) {
      return res.status(400).json({
        error: 'You must confirm that all mandatory required documents are ready before submitting your application.',
      });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    if (appointmentDate < todayStr) {
      return res.status(400).json({ error: 'Cannot book appointments for past dates.' });
    }

    const [office] = await db.select().from(municipalOffices).where(eq(municipalOffices.id, Number(officeId))).limit(1);
    const [dept] = await db.select().from(departments).where(eq(departments.id, Number(departmentId))).limit(1);
    const [svc] = await db.select().from(services).where(eq(services.id, Number(serviceId))).limit(1);
    const [slot] = await db.select().from(appointmentSlots).where(eq(appointmentSlots.id, Number(slotId))).limit(1);

    if (!office || !office.isActive) return res.status(404).json({ error: 'Selected municipal office is unavailable.' });
    if (!dept || !dept.isActive) return res.status(404).json({ error: 'Selected municipal department is unavailable.' });
    if (!svc || !svc.isActive) return res.status(404).json({ error: 'Selected municipal service is unavailable.' });
    if (svc.departmentId !== dept.id) {
      return res.status(400).json({ error: 'Selected service does not belong to the chosen municipal department.' });
    }
    if (!slot || !slot.isActive) return res.status(404).json({ error: 'Selected appointment slot is unavailable.' });

    const [officeDistrict] = await db
      .select()
      .from(districts)
      .where(eq(districts.id, office.districtId))
      .limit(1);
    const [officeTaluk] = await db
      .select()
      .from(taluks)
      .where(eq(taluks.id, office.talukId))
      .limit(1);

    // Validate pre-uploaded required documents when provided or enforced
    const cleanDocIds = Array.isArray(uploadedDocumentIds)
      ? Array.from(new Set(uploadedDocumentIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)))
      : [];

    let validatedDraftDocs: Array<typeof uploadedDocuments.$inferSelect> = [];
    if (cleanDocIds.length > 0) {
      validatedDraftDocs = await db
        .select()
        .from(uploadedDocuments)
        .where(
          and(
            inArray(uploadedDocuments.id, cleanDocIds),
            eq(uploadedDocuments.citizenUserId, user.id),
            eq(uploadedDocuments.documentCategory, 'application_document'),
            isNull(uploadedDocuments.appointmentId),
            eq(uploadedDocuments.isDeleted, false)
          )
        );
    }

    // Early duplicate-booking check so resubmissions with already-attached draft document IDs return 409 clearly
    const [preExistingBooking] = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.citizenUserId, user.id),
          eq(appointments.officeId, office.id),
          eq(appointments.serviceId, svc.id),
          eq(appointments.appointmentDate, appointmentDate),
          inArray(appointments.status, ['booked', 'confirmed', 'rescheduled'])
        )
      )
      .limit(1);
    if (preExistingBooking) {
      return res.status(409).json({
        error: 'You already have an active appointment/application for this service at this office on the selected date.',
      });
    }

    // Enforce automated photo/document verification on all attached draft documents
    const invalidDraftDoc = validatedDraftDocs.find(
      (d) =>
        d.verificationStatus === 'rejected' ||
        d.verificationStatus === 'duplicate_detected' ||
        d.autoVerificationStatus === 'rejected' ||
        d.autoVerificationStatus === 'duplicate_detected' ||
        (d.autoVerificationStatus !== 'verified' && d.verificationStatus !== 'verified')
    );
    if (invalidDraftDoc) {
      return res.status(400).json({
        error:
          invalidDraftDoc.verificationStatus === 'duplicate_detected' ||
          invalidDraftDoc.autoVerificationStatus === 'duplicate_detected'
            ? DUPLICATE_UPLOAD_ERROR
            : `Uploaded document "${invalidDraftDoc.originalName}" failed verification (${invalidDraftDoc.remarks || invalidDraftDoc.autoVerificationReason || 'unverified'}). Please replace it with a valid document before submitting.`,
      });
    }

    // Ensure no two attached draft documents in this submission are duplicates of each other
    for (let i = 0; i < validatedDraftDocs.length; i++) {
      for (let j = i + 1; j < validatedDraftDocs.length; j++) {
        const a = validatedDraftDocs[i];
        const b = validatedDraftDocs[j];
        const exactMatch = Boolean(a.fileSha256 && b.fileSha256 && a.fileSha256 === b.fileSha256);
        const perceptualMatch = isPerceptuallyDuplicate(
          a.perceptualHash,
          a.averageHash,
          b.perceptualHash,
          b.averageHash
        );
        if (exactMatch || perceptualMatch) {
          return res.status(409).json({ error: DUPLICATE_UPLOAD_ERROR });
        }
      }
    }

    if (requireUploadedDocuments) {
      const mandatoryDocs = await db
        .select()
        .from(serviceDocuments)
        .where(and(eq(serviceDocuments.serviceId, svc.id), eq(serviceDocuments.isMandatory, true)))
        .orderBy(asc(serviceDocuments.id));

      const uploadedServiceDocIds = new Set(
        validatedDraftDocs
          .filter((d) => d.autoVerificationStatus === 'verified' || d.verificationStatus === 'verified')
          .map((d) => d.serviceDocumentId)
          .filter((id): id is number => typeof id === 'number')
      );
      const missingDocs = mandatoryDocs.filter((md) => !uploadedServiceDocIds.has(md.id));
      if (missingDocs.length > 0) {
        return res.status(400).json({
          error: `Please upload and verify all mandatory required documents before submitting your application: ${missingDocs
            .map((d) => d.documentNameEn)
            .join(', ')}.`,
          missingDocuments: missingDocs.map((d) => ({
            id: d.id,
            nameEn: d.documentNameEn,
            nameKn: d.documentNameKn,
          })),
        });
      }
    }

    // Holiday validation
    const [enforceSetting] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, 'enforce_holiday_restrictions'))
      .limit(1);
    if (enforceSetting?.value !== 'false') {
      const [y, m, d] = appointmentDate.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const [sched] = await db
        .select()
        .from(officeSchedules)
        .where(and(eq(officeSchedules.officeId, office.id), eq(officeSchedules.dayOfWeek, dow)))
        .limit(1);
      if (sched?.isWeeklyHoliday) {
        return res.status(400).json({ error: 'Bookings are closed on the municipal office weekly holiday.' });
      }
      const [hol] = await db
        .select()
        .from(officeHolidays)
        .where(
          and(
            eq(officeHolidays.holidayDate, appointmentDate),
            or(eq(officeHolidays.officeId, office.id), isNull(officeHolidays.officeId))
          )
        )
        .limit(1);
      if (hol && hol.isOfficeClosed !== false) {
        return res.status(400).json({ error: `Bookings are closed on ${hol.title} (${appointmentDate}).` });
      }
    }

    // Enforce strict governance rule: Citizens cannot self-assign priority to their own applications.
    // Reward points must be applied to a specific application by an authorized Administrator or Municipal Officer.
    if (Boolean(applyRewardPriority) && user.role === 'citizen') {
      return res.status(403).json({
        error:
          'Citizens cannot assign priority to their own applications. Only an authorized Municipal Officer or Administrator can apply reward points to an application.',
        code: 'FORBIDDEN_CITIZEN_SELF_PRIORITY',
      });
    }

    const [profile] = await db
      .select()
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, user.id))
      .limit(1);

    const approvedCategoryPriority = await getCitizenApprovedCategoryPriority(user.id);
    const eligibleForCategoryPriority = approvedCategoryPriority.effectiveScore > 0;
    const eligibleForPriority = false;

    const applicantInfo = {
      fullName: user.fullName,
      email: user.email,
      mobileNumber: user.mobile || null,
      address: profile?.address || null,
      wardNumber: profile?.wardNumber || null,
    };

    const applicationRemarks = cleanApplicationDetails
      ? eligibleForPriority
        ? `${cleanApplicationDetails} [Civic-reward priority applied]`
        : cleanApplicationDetails
      : eligibleForPriority
        ? 'Submitted with municipal civic-reward queue priority.'
        : 'Application submitted online with document checklist confirmed.';

    let bookingResult: {
      replayed?: boolean;
      statusCode?: number;
      replayedBody?: Record<string, unknown>;
      appointment?: typeof appointments.$inferSelect;
      token?: typeof tokens.$inferSelect;
      application?: typeof applications.$inferSelect;
      attachedDocuments?: Array<{
        id: number;
        originalName: string;
        serviceDocumentId: number | null;
        verificationStatus: string;
      }>;
    };

    try {
      bookingResult = await db.transaction(async (tx) => {
        // Re-check idempotency inside the transaction to close concurrent double-click race windows
        if (idempotencyKey) {
          const [txExistingKey] = await tx
            .select()
            .from(idempotencyKeys)
            .where(and(eq(idempotencyKeys.key, idempotencyKey), eq(idempotencyKeys.userId, user.id)))
            .limit(1);
          if (txExistingKey) {
            return {
              replayed: true,
              statusCode: txExistingKey.statusCode,
              replayedBody: JSON.parse(txExistingKey.responseJson) as Record<string, unknown>,
            };
          }
        }

        // Prevent duplicate booking for the same citizen, office, service, and date
        const [existingBooking] = await tx
          .select({ id: appointments.id, appointmentCode: appointments.appointmentCode })
          .from(appointments)
          .where(
            and(
              eq(appointments.citizenUserId, user.id),
              eq(appointments.officeId, office.id),
              eq(appointments.serviceId, svc.id),
              eq(appointments.appointmentDate, appointmentDate),
              inArray(appointments.status, ['booked', 'confirmed', 'rescheduled'])
            )
          )
          .limit(1);
        if (existingBooking) {
          throw new Error('DUPLICATE_BOOKING');
        }

        // Check slot capacity
        const [slotBooked] = await tx
          .select({ value: count() })
          .from(appointments)
          .where(
            and(
              eq(appointments.officeId, office.id),
              eq(appointments.slotId, slot.id),
              eq(appointments.appointmentDate, appointmentDate),
              inArray(appointments.status, ['booked', 'confirmed', 'completed'])
            )
          );
        if (Number(slotBooked?.value || 0) >= slot.maxCapacity) {
          throw new Error('SLOT_FULL');
        }

        // Compute daily sequence number for this office + date from MAX(queue_order) so deletions never cause collisions
        const [dailySeqRow] = await tx
          .select({ maxOrder: sql<number>`COALESCE(MAX(${tokens.queueOrder}), 0)` })
          .from(tokens)
          .where(and(eq(tokens.officeId, office.id), eq(tokens.tokenDate, appointmentDate)));

        const seq = Number(dailySeqRow?.maxOrder || 0) + 1;
        const districtPrefix = office.officeCode.split('-')[1] || 'KA';
        const officeTag = `${districtPrefix}${String(office.id).padStart(2, '0')}`;
        const dateKey = formatDateKey(appointmentDate);
        const suffix = String(seq).padStart(3, '0');
        const uniqueRand = crypto.randomInt(1000, 9999);

        // Guarantee globally unique token_number across all 182 Karnataka ULBs (prevents 23505 unique constraint errors)
        let tokenSeq = seq;
        let tokenNumber = `${officeTag}-${dateKey.slice(4)}-${String(tokenSeq).padStart(3, '0')}`;
        for (let attempt = 0; attempt < 25; attempt++) {
          const [existingTok] = await tx
            .select({ id: tokens.id })
            .from(tokens)
            .where(eq(tokens.tokenNumber, tokenNumber))
            .limit(1);
          if (!existingTok) break;
          tokenSeq += 1;
          tokenNumber = `${officeTag}-${dateKey.slice(4)}-${String(tokenSeq).padStart(3, '0')}`;
        }

        const appointmentCode = `APT-${officeTag}-${dateKey}-${suffix}${uniqueRand}`;
        const applicationNumber = `APP-${officeTag}-${dateKey}-${suffix}${uniqueRand}`;

        const [appointment] = await tx
          .insert(appointments)
          .values({
            appointmentCode,
            citizenUserId: user.id,
            officeId: office.id,
            departmentId: dept.id,
            serviceId: svc.id,
            slotId: slot.id,
            appointmentDate,
            reportingTime: slot.slotLabel,
            documentsConfirmed: true,
            priorityApplied: eligibleForPriority || eligibleForCategoryPriority,
            status: 'booked',
          })
          .returning();

        const [token] = await tx
          .insert(tokens)
          .values({
            tokenNumber,
            appointmentId: appointment.id,
            citizenUserId: user.id,
            officeId: office.id,
            departmentId: dept.id,
            serviceId: svc.id,
            queueOrder: seq,
            priorityScore: eligibleForCategoryPriority
              ? approvedCategoryPriority.effectiveScore
              : eligibleForPriority
              ? 10
              : 0,
            priorityCategory: eligibleForCategoryPriority
              ? approvedCategoryPriority.primaryCategoryCode
              : null,
            status: 'waiting',
            tokenDate: appointmentDate,
          })
          .returning();

        const [application] = await tx
          .insert(applications)
          .values({
            applicationNumber,
            appointmentId: appointment.id,
            citizenUserId: user.id,
            serviceId: svc.id,
            officeId: office.id,
            status: 'submitted',
            remarks: applicationRemarks,
          })
          .returning();

        await tx.insert(applicationStageHistory).values({
          applicationId: application.id,
          stage: 'application_submitted',
          remarks: applicationRemarks,
          actorUserId: user.id,
          actorRole: user.role,
        });

        await tx.insert(queueTransactions).values({
          tokenId: token.id,
          actorUserId: user.id,
          fromStatus: 'booked',
          toStatus: 'waiting',
          notes: `Token ${tokenNumber} generated for ${svc.nameEn} (${slot.slotLabel}) · Ref ${applicationNumber}`,
        });

        let attachedDocuments: Array<{
          id: number;
          originalName: string;
          serviceDocumentId: number | null;
          verificationStatus: string;
        }> = [];

        if (validatedDraftDocs.length > 0) {
          const updatedDocs = await tx
            .update(uploadedDocuments)
            .set({
              appointmentId: appointment.id,
              applicationId: application.id,
            })
            .where(
              and(
                inArray(
                  uploadedDocuments.id,
                  validatedDraftDocs.map((d) => d.id)
                ),
                eq(uploadedDocuments.citizenUserId, user.id),
                isNull(uploadedDocuments.appointmentId),
                eq(uploadedDocuments.isDeleted, false)
              )
            )
            .returning({
              id: uploadedDocuments.id,
              originalName: uploadedDocuments.originalName,
              serviceDocumentId: uploadedDocuments.serviceDocumentId,
              verificationStatus: uploadedDocuments.verificationStatus,
            });
          attachedDocuments = updatedDocs;
        }

        const txResponseBody = {
          appointment,
          token,
          application,
          office,
          department: dept,
          district: officeDistrict || null,
          taluk: officeTaluk || null,
          service: svc,
          uploadedDocuments: attachedDocuments,
          applicant: applicantInfo,
          submittedAt: application.createdAt,
        };

        // Atomically persist idempotency key inside the same database transaction
        if (idempotencyKey) {
          await tx
            .insert(idempotencyKeys)
            .values({
              key: idempotencyKey,
              scope: 'citizen_booking',
              userId: user.id,
              statusCode: 201,
              responseJson: JSON.stringify(txResponseBody),
            })
            .onConflictDoNothing({ target: idempotencyKeys.key });
        }

        return { appointment, token, application, attachedDocuments };
      });
    } catch (txErr: unknown) {
      // If a simultaneous duplicate click raced on the same idempotency key, replay the committed 201 response
      if (idempotencyKey) {
        const [racedKey] = await db
          .select()
          .from(idempotencyKeys)
          .where(and(eq(idempotencyKeys.key, idempotencyKey), eq(idempotencyKeys.userId, user.id)))
          .limit(1);
        if (racedKey) {
          return res.status(racedKey.statusCode).json(JSON.parse(racedKey.responseJson));
        }
      }
      throw txErr;
    }

    if (bookingResult.replayed && bookingResult.replayedBody) {
      return res.status(bookingResult.statusCode || 201).json(bookingResult.replayedBody);
    }

    const committedAppt = bookingResult.appointment!;
    const committedToken = bookingResult.token!;
    const committedApp = bookingResult.application!;
    const attachedDocs = bookingResult.attachedDocuments || [];

    // Notify citizen in-app and record unavailable email channel gracefully
    await createInAppNotification({
      userId: user.id,
      title: `Application ${committedApp.applicationNumber} Submitted`,
      message: `Registered ${svc.nameEn} at ${office.nameEn} on ${appointmentDate} (${slot.slotLabel}). Token: ${committedToken.tokenNumber} · Application Ref: ${committedApp.applicationNumber}.`,
      type: 'queue',
    });

    const emailConfirm = getUnavailableEmailChannelResult();

    await db.insert(notifications).values({
      userId: user.id,
      title: `Application Confirmation Email (${committedApp.applicationNumber})`,
      message: `Application confirmation for ${svc.nameEn} on ${appointmentDate}.`,
      type: 'reminder',
      channel: 'email',
      deliveryStatus: emailConfirm.status,
      deliveryDetail: emailConfirm.detail,
      isRead: false,
    });

    await createAppointmentBookedReminder(committedAppt.id).catch((e) =>
      console.warn('Appointment booking reminder hook skipped:', e)
    );

    emitQueueUpdate(office.id, {
      event: 'token_booked',
      tokenNumber: committedToken.tokenNumber,
      departmentId: dept.id,
    });

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'APPOINTMENT_BOOKED',
      entityType: 'appointments',
      entityId: committedAppt.id,
      details: {
        applicationNumber: committedApp.applicationNumber,
        applicationId: committedApp.id,
        tokenNumber: committedToken.tokenNumber,
        serviceId: svc.id,
        officeId: office.id,
        attachedDocumentCount: attachedDocs.length,
        priorityApplied: eligibleForPriority,
      },
      ipAddress: req.ip,
    });

    const responseBody = {
      appointment: committedAppt,
      token: committedToken,
      application: committedApp,
      office,
      department: dept,
      district: officeDistrict || null,
      taluk: officeTaluk || null,
      service: svc,
      uploadedDocuments: attachedDocs,
      applicant: applicantInfo,
      submittedAt: committedApp.createdAt,
      emailDelivery: emailConfirm,
    };

    res.status(201).json(responseBody);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'DUPLICATE_BOOKING') {
      return res.status(409).json({
        error: 'Duplicate submission prevented: you already have an active application and appointment for this service at this municipal office on the selected date.',
      });
    }
    if (err instanceof Error && err.message === 'SLOT_FULL') {
      return res.status(409).json({ error: 'Selected appointment slot is now full. Please go back and pick another time slot.' });
    }
    console.error('Book appointment error:', err);
    res.status(500).json({ error: 'Failed to submit application and register your booking. Please retry.' });
  }
});

// Upload Supporting Document (or Replace Rejected Document) for Appointment/Application
router.post('/appointments/:id/documents', singleDocumentUploadMiddleware, async (req: AuthRequest, res) => {
  const uploadedFile = req.file;
  try {
    const user = req.authUser!;
    const appointmentId = Number(req.params.id);
    if (!uploadedFile) {
      return res.status(400).json({
        verificationStatus: 'rejected',
        error: 'Select a valid PDF, JPG, PNG, or WebP file (max 5 MB) to upload.',
      });
    }

    const [appt] = await db
      .select()
      .from(appointments)
      .where(and(eq(appointments.id, appointmentId), eq(appointments.citizenUserId, user.id)))
      .limit(1);

    if (!appt) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(404).json({ error: 'Appointment not found for this account.' });
    }

    const [appRow] = await db
      .select()
      .from(applications)
      .where(eq(applications.appointmentId, appt.id))
      .limit(1);

    const serviceDocumentId = req.body.serviceDocumentId ? Number(req.body.serviceDocumentId) : null;
    let docCategory = inferDocumentCategory(null);
    if (serviceDocumentId) {
      const [svcDoc] = await db
        .select()
        .from(serviceDocuments)
        .where(eq(serviceDocuments.id, serviceDocumentId))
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

    const storedPath = `/api/uploads/documents/${uploadedFile.filename}`;

    const txResult = await db.transaction(async (tx) => {
      // Check duplicates BEFORE replacing any rejected document so re-uploading the same file is always blocked
      const dupCheck = await checkDuplicateDocumentInTx(tx, {
        fileSha256: verification.fileSha256,
        perceptualHash: verification.perceptualHash,
        averageHash: verification.averageHash,
      });

      if (dupCheck.isDuplicate) {
        return { duplicate: true as const, matchType: dupCheck.matchType };
      }

      // If replacing a rejected document for the same appointment & serviceDocumentId, mark the rejected one replaced
      if (serviceDocumentId) {
        await tx
          .update(uploadedDocuments)
          .set({ isDeleted: true, deletedAt: new Date() })
          .where(
            and(
              eq(uploadedDocuments.appointmentId, appt.id),
              eq(uploadedDocuments.citizenUserId, user.id),
              eq(uploadedDocuments.serviceDocumentId, serviceDocumentId),
              eq(uploadedDocuments.verificationStatus, 'rejected'),
              eq(uploadedDocuments.isDeleted, false)
            )
          );
      }

      const [doc] = await tx
        .insert(uploadedDocuments)
        .values({
          applicationId: appRow?.id ?? null,
          appointmentId: appt.id,
          serviceDocumentId,
          citizenUserId: user.id,
          originalName: uploadedFile.originalname,
          storedPath,
          mimeType: verification.actualMime,
          sizeBytes: verification.sizeBytes,
          documentCategory: 'application_document',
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
        .returning();

      await persistUploadedFileToDb(
        {
          filePath: uploadedFile.path,
          storedPath,
          category: 'documents',
          mimeType: verification.actualMime,
          sha256: verification.fileSha256,
        },
        tx
      );

      return { duplicate: false as const, document: doc };
    });

    if (txResult.duplicate) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(409).json({
        verificationStatus: 'duplicate_detected',
        matchType: txResult.matchType,
        error: DUPLICATE_UPLOAD_ERROR,
      });
    }

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'CITIZEN_DOCUMENT_VERIFIED_UPLOAD',
      entityType: 'uploaded_documents',
      entityId: txResult.document.id,
      relatedApplicationId: appRow?.id ?? null,
      details: {
        originalName: txResult.document.originalName,
        mimeType: txResult.document.mimeType,
        sha256Short: txResult.document.fileSha256?.slice(0, 12),
      },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      verificationStatus: 'pending',
      autoVerificationStatus: 'verified',
      document: txResult.document,
    });
  } catch (err) {
    await safeUnlinkUploadedFile(uploadedFile?.path);
    if (isPgUniqueViolation(err)) {
      return res.status(409).json({
        verificationStatus: 'duplicate_detected',
        error: DUPLICATE_UPLOAD_ERROR,
      });
    }
    console.error('Document upload error:', err);
    return res.status(500).json({ error: 'Failed to upload document.' });
  }
});

// Pre-booking Required Document Upload (PDF / JPG / JPEG / PNG / WebP, max 5 MB)
router.get('/documents/draft', async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const serviceId = parseOptionalPositiveInt(req.query.serviceId);

    const rows = await db
      .select({
        doc: uploadedDocuments,
        serviceDocNameEn: serviceDocuments.documentNameEn,
        serviceDocNameKn: serviceDocuments.documentNameKn,
        isMandatory: serviceDocuments.isMandatory,
        serviceId: serviceDocuments.serviceId,
      })
      .from(uploadedDocuments)
      .leftJoin(serviceDocuments, eq(uploadedDocuments.serviceDocumentId, serviceDocuments.id))
      .where(
        and(
          eq(uploadedDocuments.citizenUserId, userId),
          eq(uploadedDocuments.documentCategory, 'application_document'),
          isNull(uploadedDocuments.appointmentId),
          eq(uploadedDocuments.isDeleted, false)
        )
      )
      .orderBy(asc(uploadedDocuments.serviceDocumentId), asc(uploadedDocuments.createdAt));

    const filtered = serviceId ? rows.filter((r) => r.serviceId === serviceId) : rows;
    const availablePaths = await getAvailableStoredPaths(
      filtered.map((r) => ({ storedPath: r.doc.storedPath, category: 'documents' as const }))
    );
    res.json({
      documents: filtered.map((r) => ({
        ...r.doc,
        fileAvailable: availablePaths.has(r.doc.storedPath),
        serviceDocumentNameEn: r.serviceDocNameEn || null,
        serviceDocumentNameKn: r.serviceDocNameKn || null,
        isMandatory: r.isMandatory ?? null,
        serviceId: r.serviceId ?? null,
      })),
    });
  } catch (err) {
    console.error('Draft documents error:', err);
    res.status(500).json({ error: 'Unable to fetch uploaded draft documents.' });
  }
});

router.post('/documents/pre-upload', singleDocumentUploadMiddleware, async (req: AuthRequest, res) => {
  const uploadedFile = req.file;
  try {
    const user = req.authUser!;
    if (!uploadedFile) {
      return res.status(400).json({
        verificationStatus: 'rejected',
        error: 'Select a valid PDF, JPG, JPEG, PNG, or WebP document (max 5 MB) to upload.',
      });
    }
    const serviceDocumentId = req.body.serviceDocumentId ? Number(req.body.serviceDocumentId) : null;
    if (!serviceDocumentId) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(400).json({ error: 'Required document type (serviceDocumentId) is required.' });
    }

    const [svcDoc] = await db
      .select()
      .from(serviceDocuments)
      .where(eq(serviceDocuments.id, serviceDocumentId))
      .limit(1);
    if (!svcDoc) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(404).json({ error: 'Selected required document type was not found.' });
    }

    const category = inferDocumentCategory(svcDoc.documentNameEn);
    const verification = await verifyAndFingerprintUpload({
      filePath: uploadedFile.path,
      declaredMimeType: uploadedFile.mimetype,
      originalName: uploadedFile.originalname,
      category,
    });

    if (!verification.valid) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(422).json({
        verificationStatus: 'rejected',
        error: verification.reason,
      });
    }

    const storedPath = `/api/uploads/documents/${uploadedFile.filename}`;

    const txResult = await db.transaction(async (tx) => {
      // Run duplicate check BEFORE replacing any existing draft so re-uploading the same photo is blocked
      const dupCheck = await checkDuplicateDocumentInTx(tx, {
        fileSha256: verification.fileSha256,
        perceptualHash: verification.perceptualHash,
        averageHash: verification.averageHash,
      });

      if (dupCheck.isDuplicate) {
        return { duplicate: true as const, matchType: dupCheck.matchType, replacedPaths: [] as string[] };
      }

      // Soft-replace any previous unattached draft for the exact same required document
      const previousDrafts = await tx
        .update(uploadedDocuments)
        .set({ isDeleted: true, deletedAt: new Date() })
        .where(
          and(
            eq(uploadedDocuments.citizenUserId, user.id),
            eq(uploadedDocuments.serviceDocumentId, serviceDocumentId),
            eq(uploadedDocuments.documentCategory, 'application_document'),
            isNull(uploadedDocuments.appointmentId),
            eq(uploadedDocuments.isDeleted, false)
          )
        )
        .returning({ storedPath: uploadedDocuments.storedPath });

      const [doc] = await tx
        .insert(uploadedDocuments)
        .values({
          applicationId: null,
          appointmentId: null,
          serviceDocumentId,
          citizenUserId: user.id,
          originalName: uploadedFile.originalname,
          storedPath,
          mimeType: verification.actualMime,
          sizeBytes: verification.sizeBytes,
          documentCategory: 'application_document',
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
        .returning();

      await persistUploadedFileToDb(
        {
          filePath: uploadedFile.path,
          storedPath,
          category: 'documents',
          mimeType: verification.actualMime,
          sha256: verification.fileSha256,
        },
        tx
      );

      return {
        duplicate: false as const,
        document: doc,
        replacedPaths: previousDrafts.map((d) => d.storedPath),
      };
    });

    if (txResult.duplicate) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(409).json({
        verificationStatus: 'duplicate_detected',
        matchType: txResult.matchType,
        error: DUPLICATE_UPLOAD_ERROR,
      });
    }

    // Safely clean up any replaced old draft files from disk and blob store
    for (const oldStoredPath of txResult.replacedPaths) {
      const oldName = oldStoredPath.split('/').pop() || '';
      const safeOld = resolveSafeUploadPath('documents', oldName);
      if (safeOld) await safeUnlinkUploadedFile(safeOld);
      await deleteStoredFileBlob(oldStoredPath);
    }

    return res.status(201).json({
      verificationStatus: 'pending',
      autoVerificationStatus: 'verified',
      document: {
        ...txResult.document,
        fileAvailable: true,
        serviceDocumentNameEn: svcDoc.documentNameEn,
        serviceDocumentNameKn: svcDoc.documentNameKn,
        isMandatory: svcDoc.isMandatory,
        serviceId: svcDoc.serviceId,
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
    console.error('Pre-upload document error:', err);
    return res.status(500).json({ error: 'Failed to upload required document.' });
  }
});

router.delete('/documents/draft/:id', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const docId = Number(req.params.id);
    const [updated] = await db
      .update(uploadedDocuments)
      .set({ isDeleted: true, deletedAt: new Date() })
      .where(
        and(
          eq(uploadedDocuments.id, docId),
          eq(uploadedDocuments.citizenUserId, user.id),
          eq(uploadedDocuments.documentCategory, 'application_document'),
          isNull(uploadedDocuments.appointmentId),
          eq(uploadedDocuments.isDeleted, false)
        )
      )
      .returning();
    if (!updated) {
      return res.status(404).json({ error: 'Draft document not found.' });
    }
    const filename = updated.storedPath.split('/').pop() || '';
    const safePath = resolveSafeUploadPath('documents', filename);
    if (safePath) await safeUnlinkUploadedFile(safePath);
    await deleteStoredFileBlob(updated.storedPath);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete draft doc error:', err);
    res.status(500).json({ error: 'Failed to remove draft document.' });
  }
});

// Cancel Citizen Appointment
router.patch('/appointments/:id/cancel', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const appointmentId = Number(req.params.id);

    const [appt] = await db
      .select()
      .from(appointments)
      .where(and(eq(appointments.id, appointmentId), eq(appointments.citizenUserId, user.id)))
      .limit(1);

    if (!appt) return res.status(404).json({ error: 'Appointment not found.' });
    if (appt.status === 'completed' || appt.status === 'cancelled') {
      return res.status(400).json({ error: 'This appointment can no longer be cancelled.' });
    }

    const cancelOutcome = await db.transaction(async (tx) => {
      const [existingTok] = await tx
        .select()
        .from(tokens)
        .where(eq(tokens.appointmentId, appt.id))
        .limit(1)
        .for('update');

      if (existingTok && (existingTok.status === 'serving' || existingTok.status === 'completed')) {
        return {
          ok: false as const,
          error:
            existingTok.status === 'serving'
              ? 'This appointment is currently being served at a counter and cannot be cancelled.'
              : 'This appointment has already been completed and cannot be cancelled.',
        };
      }

      await tx
        .update(appointments)
        .set({ status: 'cancelled' })
        .where(eq(appointments.id, appt.id));

      if (existingTok) {
        const previousTokenStatus = existingTok.status;
        await tx
          .update(tokens)
          .set({ status: 'cancelled' })
          .where(eq(tokens.id, existingTok.id));

        await tx.insert(queueTransactions).values({
          tokenId: existingTok.id,
          actorUserId: user.id,
          fromStatus: previousTokenStatus,
          toStatus: 'cancelled',
          notes: 'Cancelled by citizen via portal',
        });
      }

      return { ok: true as const };
    });

    if (!cancelOutcome.ok) {
      return res.status(409).json({ error: cancelOutcome.error });
    }

    await createAppointmentChangeReminder({
      appointmentId: appt.id,
      changeType: 'cancelled',
      reason: 'Cancelled by citizen via portal',
    }).catch((e) => console.warn('Appointment cancel reminder hook skipped:', e));

    emitQueueUpdate(appt.officeId, { event: 'token_cancelled', appointmentId: appt.id });
    res.json({ message: 'Appointment and token cancelled.' });
  } catch (err) {
    console.error('Cancel appointment error:', err);
    res.status(500).json({ error: 'Unable to cancel appointment.' });
  }
});

// Submit Civic Issue Complaint (with optional photograph & GPS coordinates, duplicate prevention & atomic persistent blob storage)
router.post('/complaints', singleComplaintPhotoUploadMiddleware, async (req: AuthRequest, res) => {
  const uploadedFile = req.file;
  try {
    const user = req.authUser!;
    const rawIdemKey = req.header('Idempotency-Key') || req.header('X-Idempotency-Key') || '';
    const idemKey = rawIdemKey.trim().slice(0, 128);

    if (idemKey) {
      const [existingIdem] = await withDbRetry(() =>
        db
          .select()
          .from(idempotencyKeys)
          .where(
            and(
              eq(idempotencyKeys.key, idemKey),
              eq(idempotencyKeys.userId, user.id),
              eq(idempotencyKeys.scope, 'POST /api/citizen/complaints')
            )
          )
          .limit(1)
      );
      if (existingIdem?.responseJson) {
        await safeUnlinkUploadedFile(uploadedFile?.path);
        try {
          return res.status(existingIdem.statusCode || 201).json(JSON.parse(existingIdem.responseJson));
        } catch {
          return res.status(existingIdem.statusCode || 201).json({ status: 'ok' });
        }
      }
    }

    const {
      category,
      description,
      districtId,
      talukId,
      officeId,
      locationText,
      latitude,
      longitude,
    } = req.body as {
      category?: string;
      description?: string;
      districtId?: string;
      talukId?: string;
      officeId?: string;
      locationText?: string;
      latitude?: string;
      longitude?: string;
    };

    const allowedCategories = new Set([
      'garbage_overflow',
      'illegal_dumping',
      'drainage',
      'road_damage',
      'streetlight',
      'water_supply',
      'public_toilet_sanitation',
      'park_public_space',
      'stray_animals',
      'noise_air_pollution',
      'illegal_construction',
      'other',
    ]);

    if (!category || !allowedCategories.has(category)) {
      await safeUnlinkUploadedFile(uploadedFile?.path);
      return res.status(400).json({ error: 'Select a valid civic complaint category.' });
    }
    const cleanDescription = (description || '').trim();
    const cleanLocation = (locationText || '').trim();
    if (!cleanDescription || cleanDescription.length < 10) {
      await safeUnlinkUploadedFile(uploadedFile?.path);
      return res.status(400).json({ error: 'Provide a clear description (at least 10 characters).' });
    }
    const parsedDistrictId = Number(districtId);
    const parsedTalukId = Number(talukId);
    const parsedOfficeId = officeId ? Number(officeId) : null;
    if (
      !Number.isInteger(parsedDistrictId) ||
      parsedDistrictId <= 0 ||
      !Number.isInteger(parsedTalukId) ||
      parsedTalukId <= 0 ||
      !cleanLocation
    ) {
      await safeUnlinkUploadedFile(uploadedFile?.path);
      return res.status(400).json({ error: 'District, taluk, and street/landmark location are required.' });
    }
    if (parsedOfficeId !== null && (!Number.isInteger(parsedOfficeId) || parsedOfficeId <= 0)) {
      await safeUnlinkUploadedFile(uploadedFile?.path);
      return res.status(400).json({ error: 'Invalid municipal office selected.' });
    }

    const parsedLat = latitude !== undefined && latitude !== '' ? Number(latitude) : null;
    const parsedLng = longitude !== undefined && longitude !== '' ? Number(longitude) : null;
    if (parsedLat !== null && (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)) {
      await safeUnlinkUploadedFile(uploadedFile?.path);
      return res.status(400).json({ error: 'Invalid latitude coordinate.' });
    }
    if (parsedLng !== null && (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180)) {
      await safeUnlinkUploadedFile(uploadedFile?.path);
      return res.status(400).json({ error: 'Invalid longitude coordinate.' });
    }

    // Verify uploaded complaint photograph (magic bytes, JPG/JPEG/PNG/WebP validity, SHA-256 fingerprint)
    let photoVerification: Awaited<ReturnType<typeof verifyAndFingerprintUpload>> | null = null;
    if (uploadedFile) {
      photoVerification = await verifyAndFingerprintUpload({
        filePath: uploadedFile.path,
        declaredMimeType: uploadedFile.mimetype,
        originalName: uploadedFile.originalname,
        category: 'photo_document',
      });
      if (!photoVerification.valid) {
        await safeUnlinkUploadedFile(uploadedFile.path);
        return res.status(422).json({ error: photoVerification.reason });
      }
    }

    // Prevent duplicate complaint submissions by the same citizen (recent identical report or duplicate photo hash)
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentMyComplaints = await withDbRetry(() =>
      db
        .select({
          id: civicComplaints.id,
          trackingNumber: civicComplaints.trackingNumber,
          category: civicComplaints.category,
          locationText: civicComplaints.locationText,
          description: civicComplaints.description,
          status: civicComplaints.status,
        })
        .from(civicComplaints)
        .where(
          and(
            eq(civicComplaints.citizenUserId, user.id),
            ne(civicComplaints.status, 'rejected'),
            gte(civicComplaints.createdAt, twentyFourHoursAgo)
          )
        )
    );

    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const duplicateReport = recentMyComplaints.find(
      (c) =>
        c.category === category &&
        norm(c.locationText) === norm(cleanLocation) &&
        norm(c.description) === norm(cleanDescription)
    );
    if (duplicateReport) {
      await safeUnlinkUploadedFile(uploadedFile?.path);
      return res.status(409).json({
        error: `A similar civic complaint (${duplicateReport.trackingNumber}) was already submitted recently. Duplicate submissions are not permitted.`,
        trackingNumber: duplicateReport.trackingNumber,
      });
    }

    if (photoVerification?.fileSha256) {
      const [dupPhoto] = await withDbRetry(() =>
        db
          .select({
            complaintId: complaintImages.complaintId,
            trackingNumber: civicComplaints.trackingNumber,
          })
          .from(complaintImages)
          .innerJoin(civicComplaints, eq(complaintImages.complaintId, civicComplaints.id))
          .innerJoin(storedFileBlobs, eq(storedFileBlobs.storedPath, complaintImages.storedPath))
          .where(
            and(
              eq(civicComplaints.citizenUserId, user.id),
              ne(civicComplaints.status, 'rejected'),
              eq(storedFileBlobs.sha256, photoVerification.fileSha256!)
            )
          )
          .limit(1)
      );
      if (dupPhoto) {
        await safeUnlinkUploadedFile(uploadedFile?.path);
        return res.status(409).json({
          error: `This complaint photograph was already submitted under report ${dupPhoto.trackingNumber}. Please upload a new photograph for a separate issue.`,
          trackingNumber: dupPhoto.trackingNumber,
        });
      }
    }

    const todayKey = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randCode = Math.floor(1000 + Math.random() * 9000);
    const trackingNumber = `CMP-KA-${todayKey}-${randCode}`;

    const [slaRow] = await withDbRetry(() =>
      db
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, 'complaint_sla_hours'))
        .limit(1)
    );
    const slaHours = Math.max(1, Number(slaRow?.value || 72));
    const resolutionDeadline = new Date(Date.now() + slaHours * 3600 * 1000);

    const { created, uploadedPhoto } = await db.transaction(async (tx) => {
      let persistedBlobMeta: { sizeBytes: number; sha256: string } | null = null;
      const complaintStoredPath = uploadedFile ? `/api/uploads/complaints/${uploadedFile.filename}` : null;

      // Persist photograph binary to Cloud SQL BEFORE creating the complaint record so submission succeeds only after safe storage
      if (uploadedFile && complaintStoredPath && photoVerification) {
        persistedBlobMeta = await persistUploadedFileToDb(
          {
            filePath: uploadedFile.path,
            storedPath: complaintStoredPath,
            category: 'complaints',
            mimeType: photoVerification.actualMime,
            sha256: photoVerification.fileSha256,
          },
          tx
        );
        if (!persistedBlobMeta || persistedBlobMeta.sizeBytes <= 0) {
          throw new Error('Complaint photograph could not be persisted to storage.');
        }
      }

      // Newly submitted complaints start with rewardStatus = 'pending' and 0 points awarded;
      // reward becomes eligible only after manual Municipal Officer verification & approval.
      const [inserted] = await tx
        .insert(civicComplaints)
        .values({
          trackingNumber,
          citizenUserId: user.id,
          districtId: parsedDistrictId,
          talukId: parsedTalukId,
          officeId: parsedOfficeId,
          category,
          description: cleanDescription,
          locationText: cleanLocation,
          latitude: parsedLat,
          longitude: parsedLng,
          resolutionDeadline,
          rewardPointsAwarded: 0,
          rewardStatus: 'pending',
          eligibleRewardPoints: 0,
          status: 'submitted',
        })
        .returning();

      let photoRow = null;
      if (uploadedFile && complaintStoredPath && photoVerification && persistedBlobMeta) {
        const [img] = await tx
          .insert(complaintImages)
          .values({
            complaintId: inserted.id,
            originalName: uploadedFile.originalname,
            storedPath: complaintStoredPath,
            mimeType: photoVerification.actualMime,
            sizeBytes: persistedBlobMeta.sizeBytes,
          })
          .returning();
        photoRow = img;
      }

      return { created: inserted, uploadedPhoto: photoRow };
    });

    const responsePayload = {
      complaint: created,
      image: uploadedPhoto ? { ...uploadedPhoto, fileAvailable: true } : null,
      pointsAwarded: 0,
      rewardPointsAwarded: 0,
      rewardStatus: 'pending',
    };

    if (idemKey) {
      await db
        .insert(idempotencyKeys)
        .values({
          key: idemKey,
          scope: 'POST /api/citizen/complaints',
          userId: user.id,
          statusCode: 201,
          responseJson: JSON.stringify(responsePayload),
        })
        .onConflictDoNothing();
    }

    await createInAppNotification({
      userId: user.id,
      title: `Civic Issue Reported (${trackingNumber})`,
      message: `Your report for ${category.replace(/_/g, ' ')} at ${cleanLocation} has been registered. Reward status is Pending until a Municipal Officer verifies and approves your report.`,
      type: 'complaint',
    });

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'CIVIC_COMPLAINT_SUBMITTED',
      entityType: 'civic_complaints',
      entityId: created.id,
      details: { trackingNumber, category, rewardStatus: 'pending', hasPhoto: Boolean(uploadedPhoto) },
      ipAddress: req.ip,
    });

    res.status(201).json(responsePayload);
  } catch (err) {
    await safeUnlinkUploadedFile(uploadedFile?.path);
    console.error('Submit complaint error:', err);
    res.status(500).json({ error: 'Failed to register civic complaint. Please try again.' });
  }
});

// Secure re-upload of a missing civic complaint photograph (strictly restricted to complaint owner or Admin)
router.post('/complaints/:id/reupload-photo', singleComplaintPhotoUploadMiddleware, async (req: AuthRequest, res) => {
  const uploadedFile = req.file;
  try {
    const user = req.authUser!;
    const complaintId = Number(req.params.id);
    if (!uploadedFile) {
      return res.status(400).json({ error: 'Select a valid JPG, JPEG, PNG, or WebP photograph (max 5 MB) to re-upload.' });
    }

    const [complaint] = await withDbRetry(() =>
      db
        .select()
        .from(civicComplaints)
        .where(eq(civicComplaints.id, complaintId))
        .limit(1)
    );
    if (!complaint) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(404).json({ error: 'Civic complaint not found.' });
    }
    if (user.role !== 'admin' && complaint.citizenUserId !== user.id) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(403).json({ error: 'Access denied. You can only update photographs on your own complaints.' });
    }

    const verification = await verifyAndFingerprintUpload({
      filePath: uploadedFile.path,
      declaredMimeType: uploadedFile.mimetype,
      originalName: uploadedFile.originalname,
      category: 'photo_document',
    });
    if (!verification.valid) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(422).json({ error: verification.reason });
    }

    const complaintStoredPath = `/api/uploads/complaints/${uploadedFile.filename}`;
    const savedImg = await db.transaction(async (tx) => {
      const persisted = await persistUploadedFileToDb(
        {
          filePath: uploadedFile.path,
          storedPath: complaintStoredPath,
          category: 'complaints',
          mimeType: verification.actualMime,
          sha256: verification.fileSha256,
        },
        tx
      );
      if (!persisted || persisted.sizeBytes <= 0) {
        throw new Error('Replacement complaint photograph could not be persisted.');
      }

      const [existingImg] = await tx
        .select()
        .from(complaintImages)
        .where(eq(complaintImages.complaintId, complaint.id))
        .limit(1);

      if (existingImg) {
        const [updatedImg] = await tx
          .update(complaintImages)
          .set({
            originalName: uploadedFile.originalname,
            storedPath: complaintStoredPath,
            mimeType: verification.actualMime,
            sizeBytes: persisted.sizeBytes,
          })
          .where(eq(complaintImages.id, existingImg.id))
          .returning();
        return updatedImg;
      }

      const [insertedImg] = await tx
        .insert(complaintImages)
        .values({
          complaintId: complaint.id,
          originalName: uploadedFile.originalname,
          storedPath: complaintStoredPath,
          mimeType: verification.actualMime,
          sizeBytes: persisted.sizeBytes,
        })
        .returning();
      return insertedImg;
    });

    await logAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'COMPLAINT_PHOTO_REUPLOADED',
      entityType: 'civic_complaints',
      entityId: complaint.id,
      details: { imageId: savedImg.id, originalName: savedImg.originalName },
      ipAddress: req.ip,
    });

    return res.status(200).json({
      message: 'Complaint photograph securely re-uploaded and saved in persistent storage.',
      image: { ...savedImg, fileAvailable: true },
    });
  } catch (err) {
    await safeUnlinkUploadedFile(uploadedFile?.path);
    console.error('Complaint photo re-upload error:', err);
    return res.status(500).json({ error: 'Unable to re-upload complaint photograph.' });
  }
});

// Mark a single notification as read (scoped to authenticated citizen)
router.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const notifId = Number(req.params.id);
    if (!Number.isInteger(notifId) || notifId <= 0) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, notifId), eq(notifications.userId, req.authUser!.id)))
      .returning({ id: notifications.id, isRead: notifications.isRead });
    if (!updated) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    res.json({ ok: true, notification: updated });
  } catch (err) {
    console.error('Read single notification error:', err);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

// Mark all notifications read
router.patch('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Read notifications error:', err);
    res.status(500).json({ error: 'Failed to update notifications.' });
  }
});

// Update Citizen SMS Notification Consent Preference (scoped strictly to authenticated citizen)
router.patch('/sms-consent', async (req: AuthRequest, res) => {
  try {
    const { smsConsent } = req.body as { smsConsent?: unknown };
    if (typeof smsConsent !== 'boolean') {
      return res.status(400).json({ error: 'smsConsent must be a boolean value.' });
    }
    const userId = req.authUser!.id;
    const [existing] = await db
      .select({ id: citizenProfiles.id })
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, userId))
      .limit(1);

    if (existing) {
      await db
        .update(citizenProfiles)
        .set({ smsConsent })
        .where(eq(citizenProfiles.userId, userId));
    } else {
      await db.insert(citizenProfiles).values({
        userId,
        smsConsent,
        totalRewardPoints: 0,
      });
    }

    await logAudit({
      actorUserId: userId,
      actorRole: req.authUser!.role,
      action: 'CITIZEN_SMS_CONSENT_UPDATED',
      entityType: 'citizen_profiles',
      entityId: userId,
      details: { smsConsent },
      ipAddress: req.ip,
    });

    return res.json({ ok: true, smsConsent });
  } catch (err) {
    console.error('Update citizen SMS consent error:', err);
    return res.status(500).json({ error: 'Unable to update SMS notification preference.' });
  }
});

// ==================== CITIZEN REWARD WALLET, CLAIM & REDEEM ====================

// Get authenticated Citizen's own Reward Wallet, complaint reward statuses, redeemable catalog, redemptions, and transaction history
router.get('/rewards/wallet', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const wallet = await withDbRetry(() => getCitizenRewardWallet(user.id));
    return res.json(wallet);
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Citizen reward wallet error:', err);
    return res.status(500).json({ error: 'Unable to load citizen reward wallet.' });
  }
});

// Claim eligible reward points for an approved civic complaint (atomic & race-safe; server-side points only)
router.post('/rewards/claim', async (req: AuthRequest, res) => {
  try {
    const { complaintId } = req.body as { complaintId?: number };
    const result = await claimComplaintReward({
      actor: req.authUser!,
      complaintId: Number(complaintId),
      ipAddress: req.ip,
    });
    return res.status(201).json(result);
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    if (isPgUniqueViolation(err)) {
      return res.status(409).json({
        error: 'Reward for this complaint has already been claimed.',
        code: 'ALREADY_CLAIMED',
      });
    }
    console.error('Citizen claim reward error:', err);
    return res.status(500).json({ error: 'Unable to claim reward points.' });
  }
});

// Redeem a configured catalog reward from Citizen's own Reward Wallet (requires confirmation; atomic & race-safe)
router.post('/rewards/redeem', async (req: AuthRequest, res) => {
  try {
    const { rewardId, confirmed, idempotencyKey } = req.body as {
      rewardId?: number;
      confirmed?: boolean;
      idempotencyKey?: string;
    };
    const headerIdem = req.header('Idempotency-Key') || req.header('X-Idempotency-Key') || undefined;
    const result = await redeemCitizenReward({
      actor: req.authUser!,
      rewardId: Number(rewardId),
      confirmed: confirmed === true,
      idempotencyKey: idempotencyKey || headerIdem,
      ipAddress: req.ip,
    });
    return res.status(201).json(result);
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    if (isPgUniqueViolation(err)) {
      return res.status(409).json({
        error: 'Duplicate reward redemption detected. Please refresh your wallet.',
        code: 'DUPLICATE_REDEMPTION',
      });
    }
    console.error('Citizen redeem reward error:', err);
    return res.status(500).json({ error: 'Unable to redeem reward.' });
  }
});

router.get('/rewards/receipts/:transactionId', async (req: AuthRequest, res) => {
  try {
    const receipt = await withDbRetry(() =>
      getCitizenRedemptionReceipt(req.authUser!.id, String(req.params.transactionId || ''))
    );
    return res.json({ receipt });
  } catch (err) {
    if (err instanceof RewardWalletError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Citizen get reward receipt error:', err);
    return res.status(500).json({ error: 'Unable to load digital reward receipt.' });
  }
});

// =========================================================================
// CITIZEN REMINDER SYSTEM (Scoped strictly to authenticated citizen)
// =========================================================================

router.get('/reminders', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const skipSync = req.query.skipSync === 'true';

    const overview = await withDbRetry(() =>
      getCitizenRemindersOverview({
        citizenUserId: user.id,
        bucket,
        category,
        search,
        skipSync,
      })
    );
    return res.json(overview);
  } catch (err) {
    console.error('Citizen reminders fetch error:', err);
    return res.status(500).json({ error: 'Unable to load citizen reminders.' });
  }
});

router.post('/reminders/mark-all-read', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const updatedCount = await markAllCitizenRemindersRead(user.id, req.ip);
    return res.json({ ok: true, updatedCount });
  } catch (err) {
    console.error('Citizen reminders mark-all-read error:', err);
    return res.status(500).json({ error: 'Unable to mark reminders as read.' });
  }
});

router.get('/reminders/preferences', async (req: AuthRequest, res) => {
  try {
    const preferences = await getOrCreateCitizenReminderPreferences(req.authUser!.id);
    return res.json({ preferences });
  } catch (err) {
    console.error('Citizen reminder preferences fetch error:', err);
    return res.status(500).json({ error: 'Unable to load reminder preferences.' });
  }
});

router.put('/reminders/preferences', async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const preferences = await updateCitizenReminderPreferences({
      citizenUserId: req.authUser!.id,
      updates: {
        inAppEnabled: typeof body.inAppEnabled === 'boolean' ? body.inAppEnabled : undefined,
        emailEnabled: typeof body.emailEnabled === 'boolean' ? body.emailEnabled : undefined,
        smsEnabled: typeof body.smsEnabled === 'boolean' ? body.smsEnabled : undefined,
        categoryAppointmentUpcoming:
          typeof body.categoryAppointmentUpcoming === 'boolean' ? body.categoryAppointmentUpcoming : undefined,
        categoryTokenApproaching:
          typeof body.categoryTokenApproaching === 'boolean' ? body.categoryTokenApproaching : undefined,
        categoryApplicationPending:
          typeof body.categoryApplicationPending === 'boolean' ? body.categoryApplicationPending : undefined,
        categoryDocumentDeadline:
          typeof body.categoryDocumentDeadline === 'boolean' ? body.categoryDocumentDeadline : undefined,
        categoryApplicationStatus:
          typeof body.categoryApplicationStatus === 'boolean' ? body.categoryApplicationStatus : undefined,
        categoryComplaintUpdate:
          typeof body.categoryComplaintUpdate === 'boolean' ? body.categoryComplaintUpdate : undefined,
        categoryRewardExpiry:
          typeof body.categoryRewardExpiry === 'boolean' ? body.categoryRewardExpiry : undefined,
        categoryAppointmentChange:
          typeof body.categoryAppointmentChange === 'boolean' ? body.categoryAppointmentChange : undefined,
      },
      ipAddress: req.ip,
    });
    return res.json({ preferences });
  } catch (err) {
    console.error('Citizen reminder preferences update error:', err);
    return res.status(500).json({ error: 'Unable to save reminder preferences.' });
  }
});

router.patch('/reminders/:id', async (req: AuthRequest, res) => {
  try {
    const reminderId = Number(req.params.id);
    if (!Number.isInteger(reminderId) || reminderId <= 0) {
      return res.status(400).json({ error: 'Valid reminder ID is required.' });
    }
    const { action, snoozeMinutes, snoozeUntil } = (req.body || {}) as {
      action?: 'mark_read' | 'mark_unread' | 'complete' | 'reopen' | 'snooze';
      snoozeMinutes?: number;
      snoozeUntil?: string;
    };
    if (!action || !['mark_read', 'mark_unread', 'complete', 'reopen', 'snooze'].includes(action)) {
      return res.status(400).json({ error: 'Valid reminder action is required.' });
    }

    const result = await performCitizenReminderAction({
      citizenUserId: req.authUser!.id,
      reminderId,
      action,
      snoozeMinutes,
      snoozeUntil,
      ipAddress: req.ip,
    });

    if ('error' in result) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.json({ reminder: result.reminder });
  } catch (err) {
    console.error('Citizen reminder update error:', err);
    return res.status(500).json({ error: 'Unable to update reminder.' });
  }
});

// ==================== CITIZEN QUEUE CATEGORY SELECTION ====================
router.get('/categories', async (req: AuthRequest, res) => {
  try {
    const state = await getCitizenCategoryPortalState(req.authUser!.id);
    return res.json(state);
  } catch (err) {
    if (err instanceof CitizenCategoryError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Citizen categories load error:', err);
    return res.status(500).json({ error: 'Unable to load Citizen Queue Categories.' });
  }
});

router.put('/categories', async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as {
      categoryIds?: number[];
      declaredAge?: number | null;
      privateNote?: string | null;
      supportingDocumentId?: number | null;
      officeId?: number | null;
      departmentId?: number | null;
      isChangeRequest?: boolean;
      changeRequestReason?: string | null;
    };

    const state = await saveCitizenCategorySelections({
      citizenUserId: req.authUser!.id,
      categoryIds: Array.isArray(body.categoryIds) ? body.categoryIds : [],
      declaredAge: body.declaredAge,
      privateNote: body.privateNote,
      supportingDocumentId: body.supportingDocumentId,
      officeId: body.officeId,
      departmentId: body.departmentId,
      isChangeRequest: Boolean(body.isChangeRequest),
      changeRequestReason: body.changeRequestReason,
      ipAddress: req.ip,
    });
    return res.json(state);
  } catch (err) {
    if (err instanceof CitizenCategoryError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Citizen categories save error:', err);
    return res.status(500).json({ error: 'Unable to save Citizen Queue Category selection.' });
  }
});

// ==================== CITIZEN PUBLIC HOLIDAYS (VIEW ONLY) ====================
router.get('/holidays', async (req: AuthRequest, res) => {
  try {
    const view = await getCitizenPublicHolidaysView(req.authUser!.id);
    return res.json(view);
  } catch (err) {
    if (err instanceof HolidayServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('Citizen holidays load error:', err);
    return res.status(500).json({ error: 'Unable to load public holidays.' });
  }
});

const rejectCitizenHolidayMutation = (_req: AuthRequest, res: import('express').Response) =>
  res.status(403).json({
    error: 'Access denied. Only Administrators can add, edit, or delete public holidays.',
    code: 'ADMIN_ONLY_HOLIDAY_MANAGEMENT',
  });

router.post('/holidays', rejectCitizenHolidayMutation);
router.put('/holidays/:id', rejectCitizenHolidayMutation);
router.patch('/holidays/:id', rejectCitizenHolidayMutation);
router.delete('/holidays/:id', rejectCitizenHolidayMutation);

export default router;
