import { and, asc, desc, eq, inArray, isNotNull, lte, ne, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  applications,
  appointments,
  citizenProfiles,
  citizenReminderPreferences,
  citizenReminders,
  civicComplaints,
  municipalOffices,
  notifications,
  redeemableRewards,
  reminderDeliveryLogs,
  rewardRedemptions,
  serviceDocuments,
  services,
  systemSettings,
  tokens,
  uploadedDocuments,
  users,
} from '../db/schema.ts';
import { logAudit } from './auth.ts';
import {
  createInAppNotification,
  getDetailedSmsConfigStatus,
  getUnavailableEmailChannelResult,
  maskIndianMobile,
  sendSmsViaGateway,
  type SmsDeliveryStatus,
  type SmsProviderType,
} from './notifications.ts';
import { emitUserReminder } from './socket.ts';

export const REMINDER_CATEGORIES = [
  'appointment_upcoming',
  'token_approaching',
  'application_pending',
  'document_deadline',
  'application_status',
  'complaint_update',
  'reward_expiry',
  'appointment_change',
] as const;

export type ReminderCategory = (typeof REMINDER_CATEGORIES)[number];

export type ReminderPriority = 'low' | 'normal' | 'high' | 'urgent';
export type ReminderStatus = 'pending' | 'sent' | 'snoozed' | 'completed' | 'expired';
export type ReminderBucket = 'today' | 'upcoming' | 'overdue' | 'completed' | 'history';

export const ALLOWED_CITIZEN_TARGET_TABS = new Set([
  'overview',
  'my_appointments',
  'queue',
  'book',
  'complaints',
  'rewards',
  'smart_tools',
  'notifications',
  'reminders',
  'downloads',
]);

export interface AdminReminderConfig {
  reminderLeadHours: number;
  tokenTurnThreshold: number;
  docDeadlineHours: number;
  rewardExpiryDays: number;
  enabledCategories: ReminderCategory[];
}

export interface CitizenReminderPreferencesDto {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  categoryAppointmentUpcoming: boolean;
  categoryTokenApproaching: boolean;
  categoryApplicationPending: boolean;
  categoryDocumentDeadline: boolean;
  categoryApplicationStatus: boolean;
  categoryComplaintUpdate: boolean;
  categoryRewardExpiry: boolean;
  categoryAppointmentChange: boolean;
}

const DEFAULT_PREFERENCES: CitizenReminderPreferencesDto = {
  inAppEnabled: true,
  emailEnabled: true,
  smsEnabled: true,
  categoryAppointmentUpcoming: true,
  categoryTokenApproaching: true,
  categoryApplicationPending: true,
  categoryDocumentDeadline: true,
  categoryApplicationStatus: true,
  categoryComplaintUpdate: true,
  categoryRewardExpiry: true,
  categoryAppointmentChange: true,
};

const CATEGORY_PREF_KEY: Record<ReminderCategory, keyof CitizenReminderPreferencesDto> = {
  appointment_upcoming: 'categoryAppointmentUpcoming',
  token_approaching: 'categoryTokenApproaching',
  application_pending: 'categoryApplicationPending',
  document_deadline: 'categoryDocumentDeadline',
  application_status: 'categoryApplicationStatus',
  complaint_update: 'categoryComplaintUpdate',
  reward_expiry: 'categoryRewardExpiry',
  appointment_change: 'categoryAppointmentChange',
};

/** Returns YYYY-MM-DD in India Standard Time (UTC+05:30). */
export function toIstDateString(date: Date): string {
  const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

/** Parses an appointmentDate (YYYY-MM-DD) + reportingTime ('10:00 AM - 11:00 AM' or '10:00') as an IST Date. */
export function parseAppointmentIstDateTime(appointmentDate: string, reportingTime?: string | null): Date {
  let hours = 10;
  let minutes = 0;

  if (reportingTime) {
    const amPmMatch = reportingTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    const twentyFourMatch = reportingTime.match(/(\d{1,2}):(\d{2})/);
    if (amPmMatch) {
      let h = Number(amPmMatch[1]);
      const m = Number(amPmMatch[2]);
      const meridiem = amPmMatch[3].toUpperCase();
      if (meridiem === 'PM' && h < 12) h += 12;
      if (meridiem === 'AM' && h === 12) h = 0;
      hours = h;
      minutes = m;
    } else if (twentyFourMatch) {
      hours = Math.min(23, Math.max(0, Number(twentyFourMatch[1])));
      minutes = Math.min(59, Math.max(0, Number(twentyFourMatch[2])));
    }
  }

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const parsed = new Date(`${appointmentDate}T${hh}:${mm}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(`${appointmentDate}T10:00:00+05:30`);
  }
  return parsed;
}

export function computeReminderBucket(
  reminder: Pick<typeof citizenReminders.$inferSelect, 'status' | 'dueAt' | 'scheduledFor'>,
  now = new Date()
): ReminderBucket {
  if (reminder.status === 'completed') return 'completed';
  if (reminder.status === 'expired') return 'history';

  const effectiveDue = reminder.dueAt ? new Date(reminder.dueAt) : null;
  if (effectiveDue && effectiveDue.getTime() < now.getTime()) {
    return 'overdue';
  }

  const anchor = effectiveDue || new Date(reminder.scheduledFor);
  const todayIst = toIstDateString(now);
  const anchorIst = toIstDateString(anchor);

  if (anchorIst <= todayIst) {
    return 'today';
  }
  return 'upcoming';
}

async function upsertSystemSetting(key: string, value: string, description: string) {
  const existing = await db.select().from(systemSettings).where(eq(systemSettings.key, key)).limit(1);
  if (existing[0]) {
    await db
      .update(systemSettings)
      .set({ value, updatedAt: new Date() })
      .where(eq(systemSettings.key, key));
  } else {
    await db.insert(systemSettings).values({ key, value, description });
  }
}

export async function getAdminReminderConfig(): Promise<AdminReminderConfig> {
  const rows = await db
    .select()
    .from(systemSettings)
    .where(
      inArray(systemSettings.key, [
        'reminder_lead_hours',
        'reminder_token_turn_threshold',
        'reminder_doc_deadline_hours',
        'reminder_reward_expiry_days',
        'reminder_enabled_categories',
      ])
    );

  const map = new Map<string, string>(rows.map((r) => [r.key, r.value]));

  const parseBounded = (raw: string | undefined, fallback: number, min: number, max: number) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  let enabledCategories: ReminderCategory[] = [...REMINDER_CATEGORIES];
  const rawCats = map.get('reminder_enabled_categories');
  if (rawCats) {
    try {
      const parsed = JSON.parse(rawCats);
      if (Array.isArray(parsed)) {
        enabledCategories = parsed.filter((c): c is ReminderCategory =>
          (REMINDER_CATEGORIES as readonly string[]).includes(String(c))
        );
      }
    } catch {
      const split = rawCats
        .split(',')
        .map((s) => s.trim())
        .filter((c): c is ReminderCategory => (REMINDER_CATEGORIES as readonly string[]).includes(c));
      if (split.length > 0) enabledCategories = split;
    }
  }

  return {
    reminderLeadHours: parseBounded(map.get('reminder_lead_hours'), 24, 1, 168),
    tokenTurnThreshold: parseBounded(map.get('reminder_token_turn_threshold'), 3, 1, 15),
    docDeadlineHours: parseBounded(map.get('reminder_doc_deadline_hours'), 48, 6, 336),
    rewardExpiryDays: parseBounded(map.get('reminder_reward_expiry_days'), 7, 1, 30),
    enabledCategories,
  };
}

export async function updateAdminReminderConfig(params: {
  actorUserId: number;
  ipAddress?: string;
  reminderLeadHours?: number;
  tokenTurnThreshold?: number;
  docDeadlineHours?: number;
  rewardExpiryDays?: number;
  enabledCategories?: string[];
}): Promise<AdminReminderConfig> {
  const prev = await getAdminReminderConfig();

  if (params.reminderLeadHours !== undefined) {
    const v = Math.min(168, Math.max(1, Math.round(Number(params.reminderLeadHours) || 24)));
    await upsertSystemSetting(
      'reminder_lead_hours',
      String(v),
      'Hours before scheduled appointment date when automatic reminders are dispatched'
    );
  }
  if (params.tokenTurnThreshold !== undefined) {
    const v = Math.min(15, Math.max(1, Math.round(Number(params.tokenTurnThreshold) || 3)));
    await upsertSystemSetting(
      'reminder_token_turn_threshold',
      String(v),
      'Queue positions ahead of citizen turn when approaching-token reminders trigger'
    );
  }
  if (params.docDeadlineHours !== undefined) {
    const v = Math.min(336, Math.max(6, Math.round(Number(params.docDeadlineHours) || 48)));
    await upsertSystemSetting(
      'reminder_doc_deadline_hours',
      String(v),
      'Hours given for required document submission deadline reminders'
    );
  }
  if (params.rewardExpiryDays !== undefined) {
    const v = Math.min(30, Math.max(1, Math.round(Number(params.rewardExpiryDays) || 7)));
    await upsertSystemSetting(
      'reminder_reward_expiry_days',
      String(v),
      'Days before reward voucher/points expiry to send citizen reminder alerts'
    );
  }
  if (Array.isArray(params.enabledCategories)) {
    const valid = params.enabledCategories.filter((c): c is ReminderCategory =>
      (REMINDER_CATEGORIES as readonly string[]).includes(c)
    );
    await upsertSystemSetting(
      'reminder_enabled_categories',
      JSON.stringify(valid),
      'Enabled automatic citizen reminder categories'
    );
  }

  const next = await getAdminReminderConfig();
  await logAudit({
    actorUserId: params.actorUserId,
    actorRole: 'admin',
    action: 'REMINDER_CONFIG_UPDATED',
    entityType: 'system_settings',
    previousValue: prev,
    newValue: next,
    ipAddress: params.ipAddress,
  });

  return next;
}

export async function getOrCreateCitizenReminderPreferences(
  citizenUserId: number
): Promise<CitizenReminderPreferencesDto> {
  const [row] = await db
    .select()
    .from(citizenReminderPreferences)
    .where(eq(citizenReminderPreferences.citizenUserId, citizenUserId))
    .limit(1);

  if (row) {
    return {
      inAppEnabled: row.inAppEnabled,
      emailEnabled: row.emailEnabled,
      smsEnabled: row.smsEnabled,
      categoryAppointmentUpcoming: row.categoryAppointmentUpcoming,
      categoryTokenApproaching: row.categoryTokenApproaching,
      categoryApplicationPending: row.categoryApplicationPending,
      categoryDocumentDeadline: row.categoryDocumentDeadline,
      categoryApplicationStatus: row.categoryApplicationStatus,
      categoryComplaintUpdate: row.categoryComplaintUpdate,
      categoryRewardExpiry: row.categoryRewardExpiry,
      categoryAppointmentChange: row.categoryAppointmentChange,
    };
  }

  // Respect existing citizen_profiles.smsConsent as default for smsEnabled
  const [prof] = await db
    .select({ smsConsent: citizenProfiles.smsConsent })
    .from(citizenProfiles)
    .where(eq(citizenProfiles.userId, citizenUserId))
    .limit(1);

  const initial: CitizenReminderPreferencesDto = {
    ...DEFAULT_PREFERENCES,
    smsEnabled: prof ? prof.smsConsent !== false : true,
  };

  await db
    .insert(citizenReminderPreferences)
    .values({
      citizenUserId,
      ...initial,
    })
    .onConflictDoNothing();

  return initial;
}

export async function updateCitizenReminderPreferences(params: {
  citizenUserId: number;
  updates: Partial<CitizenReminderPreferencesDto>;
  ipAddress?: string;
}): Promise<CitizenReminderPreferencesDto> {
  const prev = await getOrCreateCitizenReminderPreferences(params.citizenUserId);
  const next: CitizenReminderPreferencesDto = {
    inAppEnabled:
      typeof params.updates.inAppEnabled === 'boolean' ? params.updates.inAppEnabled : prev.inAppEnabled,
    emailEnabled:
      typeof params.updates.emailEnabled === 'boolean' ? params.updates.emailEnabled : prev.emailEnabled,
    smsEnabled:
      typeof params.updates.smsEnabled === 'boolean' ? params.updates.smsEnabled : prev.smsEnabled,
    categoryAppointmentUpcoming:
      typeof params.updates.categoryAppointmentUpcoming === 'boolean'
        ? params.updates.categoryAppointmentUpcoming
        : prev.categoryAppointmentUpcoming,
    categoryTokenApproaching:
      typeof params.updates.categoryTokenApproaching === 'boolean'
        ? params.updates.categoryTokenApproaching
        : prev.categoryTokenApproaching,
    categoryApplicationPending:
      typeof params.updates.categoryApplicationPending === 'boolean'
        ? params.updates.categoryApplicationPending
        : prev.categoryApplicationPending,
    categoryDocumentDeadline:
      typeof params.updates.categoryDocumentDeadline === 'boolean'
        ? params.updates.categoryDocumentDeadline
        : prev.categoryDocumentDeadline,
    categoryApplicationStatus:
      typeof params.updates.categoryApplicationStatus === 'boolean'
        ? params.updates.categoryApplicationStatus
        : prev.categoryApplicationStatus,
    categoryComplaintUpdate:
      typeof params.updates.categoryComplaintUpdate === 'boolean'
        ? params.updates.categoryComplaintUpdate
        : prev.categoryComplaintUpdate,
    categoryRewardExpiry:
      typeof params.updates.categoryRewardExpiry === 'boolean'
        ? params.updates.categoryRewardExpiry
        : prev.categoryRewardExpiry,
    categoryAppointmentChange:
      typeof params.updates.categoryAppointmentChange === 'boolean'
        ? params.updates.categoryAppointmentChange
        : prev.categoryAppointmentChange,
  };

  await db
    .insert(citizenReminderPreferences)
    .values({
      citizenUserId: params.citizenUserId,
      ...next,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: citizenReminderPreferences.citizenUserId,
      set: { ...next, updatedAt: new Date() },
    });

  // Keep citizenProfiles.smsConsent in sync when citizen explicitly changes SMS preference
  if (typeof params.updates.smsEnabled === 'boolean') {
    await db
      .update(citizenProfiles)
      .set({ smsConsent: params.updates.smsEnabled })
      .where(eq(citizenProfiles.userId, params.citizenUserId));
  }

  await logAudit({
    actorUserId: params.citizenUserId,
    actorRole: 'citizen',
    action: 'CITIZEN_REMINDER_PREFERENCES_UPDATED',
    entityType: 'citizen_reminder_preferences',
    entityId: String(params.citizenUserId),
    previousValue: prev,
    newValue: next,
    ipAddress: params.ipAddress,
  });

  return next;
}

export interface CreateReminderInput {
  citizenUserId: number;
  category: ReminderCategory;
  priority?: ReminderPriority;
  titleEn: string;
  titleKn: string;
  descriptionEn: string;
  descriptionKn: string;
  requiredActionEn: string;
  requiredActionKn: string;
  referenceType?: 'appointment' | 'token' | 'application' | 'complaint' | 'reward' | 'redemption';
  referenceId?: number;
  referenceCode?: string;
  targetTab?: string;
  scheduledFor: Date;
  dueAt?: Date | null;
  dedupeKey: string;
  metadata?: Record<string, unknown>;
  dispatchImmediatelyIfDue?: boolean;
  /** Skip external Email/SMS when caller already dispatched them (e.g. queue progression SMS) to prevent duplicates */
  skipExternalChannels?: boolean;
}

/**
 * Creates a deduplicated reminder in PostgreSQL and optionally dispatches it immediately if scheduledFor <= now.
 */
export async function createOrGetReminder(input: CreateReminderInput): Promise<{
  reminder: typeof citizenReminders.$inferSelect;
  created: boolean;
  dispatched: boolean;
}> {
  const safeTargetTab = input.targetTab && ALLOWED_CITIZEN_TARGET_TABS.has(input.targetTab)
    ? input.targetTab
    : 'overview';

  const [existing] = await db
    .select()
    .from(citizenReminders)
    .where(eq(citizenReminders.dedupeKey, input.dedupeKey))
    .limit(1);

  if (existing) {
    return { reminder: existing, created: false, dispatched: false };
  }

  const [inserted] = await db
    .insert(citizenReminders)
    .values({
      citizenUserId: input.citizenUserId,
      category: input.category,
      priority: input.priority || 'normal',
      titleEn: input.titleEn,
      titleKn: input.titleKn,
      descriptionEn: input.descriptionEn,
      descriptionKn: input.descriptionKn,
      requiredActionEn: input.requiredActionEn,
      requiredActionKn: input.requiredActionKn,
      referenceType: input.referenceType || null,
      referenceId: input.referenceId ?? null,
      referenceCode: input.referenceCode || null,
      targetTab: safeTargetTab,
      scheduledFor: input.scheduledFor,
      dueAt: input.dueAt ?? null,
      status: 'pending',
      isRead: false,
      inAppStatus: 'pending',
      emailStatus: input.skipExternalChannels ? 'skipped' : 'pending',
      smsStatus: input.skipExternalChannels ? 'skipped' : 'pending',
      dedupeKey: input.dedupeKey,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
    })
    .onConflictDoNothing()
    .returning();

  if (!inserted) {
    const [raceRow] = await db
      .select()
      .from(citizenReminders)
      .where(eq(citizenReminders.dedupeKey, input.dedupeKey))
      .limit(1);
    return { reminder: raceRow, created: false, dispatched: false };
  }

  await logAudit({
    actorUserId: null,
    actorRole: 'system',
    action: 'REMINDER_CREATED',
    entityType: 'citizen_reminders',
    entityId: String(inserted.id),
    details: {
      citizenUserId: inserted.citizenUserId,
      category: inserted.category,
      referenceCode: inserted.referenceCode,
      scheduledFor: inserted.scheduledFor.toISOString(),
    },
  });

  emitUserReminder(inserted.citizenUserId, {
    event: 'created',
    reminderId: inserted.id,
    category: inserted.category,
  });

  const now = new Date();
  const shouldDispatchNow =
    input.dispatchImmediatelyIfDue !== false && inserted.scheduledFor.getTime() <= now.getTime();

  if (shouldDispatchNow) {
    const updated = await deliverReminderChannels(inserted, {
      skipExternalChannels: input.skipExternalChannels,
    });
    return { reminder: updated, created: true, dispatched: true };
  }

  return { reminder: inserted, created: true, dispatched: false };
}

/**
 * Dispatches a reminder across Dashboard (in_app), Email (real SMTP), and SMS (real Gateway)
 * while respecting Admin category controls, Citizen preferences, and honest delivery statuses.
 */
export async function deliverReminderChannels(
  reminder: typeof citizenReminders.$inferSelect,
  options?: { isSnoozeWake?: boolean; skipExternalChannels?: boolean }
): Promise<typeof citizenReminders.$inferSelect> {
  const [config, prefs, citizenRows, profRows] = await Promise.all([
    getAdminReminderConfig(),
    getOrCreateCitizenReminderPreferences(reminder.citizenUserId),
    db.select().from(users).where(eq(users.id, reminder.citizenUserId)).limit(1),
    db
      .select({ smsConsent: citizenProfiles.smsConsent })
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, reminder.citizenUserId))
      .limit(1),
  ]);

  const citizen = citizenRows[0];
  if (!citizen) return reminder;

  const category = reminder.category as ReminderCategory;
  const adminAllowsCategory = config.enabledCategories.includes(category);
  const citizenAllowsCategory = Boolean(prefs[CATEGORY_PREF_KEY[category]]);

  if (!adminAllowsCategory || !citizenAllowsCategory) {
    const skipDetail = !adminAllowsCategory
      ? 'Reminder category disabled by portal administrator.'
      : 'Citizen has disabled this reminder category in preferences.';
    const [updated] = await db
      .update(citizenReminders)
      .set({
        status: 'sent',
        inAppStatus: 'skipped',
        emailStatus: 'skipped',
        smsStatus: 'skipped',
        lastNotifiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(citizenReminders.id, reminder.id))
      .returning();

    await db.insert(reminderDeliveryLogs).values({
      reminderId: reminder.id,
      citizenUserId: reminder.citizenUserId,
      channel: 'in_app',
      status: 'skipped',
      providerName: 'portal_in_app',
      detail: skipDetail,
      attemptNumber: 1,
    });
    return updated || reminder;
  }

  const channelsAttempted: string[] = [];
  const wakeSuffix = options?.isSnoozeWake ? `:wake:${reminder.snoozeCount}` : '';
  const dedupeBase = `rem:${reminder.id}${wakeSuffix}`;

  // 1. Dashboard (In-App) Notification — ALWAYS works independently of Email/SMS
  let inAppStatus = reminder.inAppStatus;
  if (prefs.inAppEnabled) {
    channelsAttempted.push('in_app');
    try {
      const notif = await createInAppNotification({
        userId: reminder.citizenUserId,
        title: reminder.titleEn,
        message: `${reminder.descriptionEn} Action: ${reminder.requiredActionEn}`,
        type: 'reminder',
        dedupeKey: `${dedupeBase}:in_app`,
      });
      inAppStatus = 'delivered';
      await db.insert(reminderDeliveryLogs).values({
        reminderId: reminder.id,
        citizenUserId: reminder.citizenUserId,
        notificationId: notif.id,
        channel: 'in_app',
        status: 'delivered',
        providerName: 'portal_in_app',
        detail: options?.isSnoozeWake
          ? 'Snoozed reminder re-delivered to Citizen Dashboard'
          : 'Delivered to Citizen Dashboard Reminders & Notifications',
        attemptNumber: 1,
      });
    } catch (err) {
      inAppStatus = 'failed';
      await db.insert(reminderDeliveryLogs).values({
        reminderId: reminder.id,
        citizenUserId: reminder.citizenUserId,
        channel: 'in_app',
        status: 'failed',
        providerName: 'portal_in_app',
        detail: err instanceof Error ? err.message : 'Dashboard notification insert failed',
        attemptNumber: 1,
      });
    }
  } else {
    inAppStatus = 'opted_out';
    await db.insert(reminderDeliveryLogs).values({
      reminderId: reminder.id,
      citizenUserId: reminder.citizenUserId,
      channel: 'in_app',
      status: 'opted_out',
      providerName: 'portal_in_app',
      detail: 'Citizen disabled dashboard reminder alerts in preferences.',
      attemptNumber: 1,
    });
  }

  // 2. Email Notification (Handled gracefully while outgoing email channel is unavailable)
  let emailStatus = reminder.emailStatus;
  if (!options?.skipExternalChannels && !options?.isSnoozeWake) {
    if (!prefs.emailEnabled) {
      emailStatus = 'opted_out';
      await db.insert(reminderDeliveryLogs).values({
        reminderId: reminder.id,
        citizenUserId: reminder.citizenUserId,
        channel: 'email',
        status: 'opted_out',
        providerName: null,
        detail: 'Citizen disabled email reminder notifications in preferences.',
        attemptNumber: 1,
      });
    } else if (!citizen.email) {
      emailStatus = 'failed';
      await db.insert(reminderDeliveryLogs).values({
        reminderId: reminder.id,
        citizenUserId: reminder.citizenUserId,
        channel: 'email',
        status: 'failed',
        providerName: null,
        detail: 'Citizen email address is not registered.',
        attemptNumber: 1,
      });
    } else {
      channelsAttempted.push('email');
      const emailKey = `${dedupeBase}:email`;
      const [existingEmailNotif] = await db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, reminder.citizenUserId), eq(notifications.dedupeKey, emailKey)))
        .limit(1);

      if (existingEmailNotif) {
        emailStatus = existingEmailNotif.deliveryStatus;
      } else {
        const emailBody = [
          `Dear ${citizen.fullName},`,
          '',
          reminder.titleEn,
          reminder.descriptionEn,
          reminder.referenceCode ? `Reference: ${reminder.referenceCode}` : null,
          `Required Action: ${reminder.requiredActionEn}`,
          '',
          `—`,
          `KA Municipal Queue · Directorate of Municipal Administration, Government of Karnataka`,
        ]
          .filter((line) => line !== null)
          .join('\n');

        const emailRes = getUnavailableEmailChannelResult();
        emailStatus = emailRes.status;

        const [emailNotif] = await db
          .insert(notifications)
          .values({
            userId: reminder.citizenUserId,
            title: `${reminder.titleEn} (Email)`,
            message: emailBody,
            type: 'reminder',
            channel: 'email',
            deliveryStatus: emailRes.status,
            deliveryDetail: emailRes.detail,
            providerName: null,
            providerMessageId: null,
            providerResponse: `email:${emailRes.status} — ${emailRes.detail}`,
            dedupeKey: emailKey,
            isRead: false,
          })
          .returning();

        await db.insert(reminderDeliveryLogs).values({
          reminderId: reminder.id,
          citizenUserId: reminder.citizenUserId,
          notificationId: emailNotif?.id ?? null,
          channel: 'email',
          status: emailRes.status,
          providerName: null,
          providerMessageId: null,
          detail: emailRes.detail,
          attemptNumber: 1,
        });

        if (emailRes.status === 'failed') {
          await logAudit({
            actorUserId: null,
            actorRole: 'system',
            action: 'REMINDER_EMAIL_DELIVERY_FAILED',
            entityType: 'citizen_reminders',
            entityId: String(reminder.id),
            details: { citizenUserId: reminder.citizenUserId, detail: emailRes.detail },
          });
        }
      }
    }
  }

  // 3. SMS Notification (Real Gateway only; never falsely marked sent if unconfigured)
  let smsStatus = reminder.smsStatus;
  if (!options?.skipExternalChannels && !options?.isSnoozeWake) {
    const smsConsentOk = profRows[0] ? profRows[0].smsConsent !== false : true;
    if (!prefs.smsEnabled || !smsConsentOk) {
      smsStatus = 'opted_out';
      await db.insert(reminderDeliveryLogs).values({
        reminderId: reminder.id,
        citizenUserId: reminder.citizenUserId,
        channel: 'sms',
        status: 'opted_out',
        providerName: null,
        detail: 'Citizen has disabled SMS notifications in portal preferences.',
        attemptNumber: 1,
      });
    } else if (!citizen.mobile) {
      smsStatus = 'failed';
      await db.insert(reminderDeliveryLogs).values({
        reminderId: reminder.id,
        citizenUserId: reminder.citizenUserId,
        channel: 'sms',
        status: 'failed',
        providerName: null,
        detail: 'Citizen mobile number not registered.',
        attemptNumber: 1,
      });
    } else {
      channelsAttempted.push('sms');
      const smsKey = `${dedupeBase}:sms`;
      const [existingSmsNotif] = await db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, reminder.citizenUserId), eq(notifications.dedupeKey, smsKey)))
        .limit(1);

      if (existingSmsNotif) {
        smsStatus = existingSmsNotif.deliveryStatus;
      } else {
        const smsText = `KA Municipal Queue Reminder: ${reminder.titleEn}. ${reminder.descriptionEn}${
          reminder.referenceCode ? ` Ref: ${reminder.referenceCode}.` : ''
        }`.slice(0, 320);

        const smsRes = await sendSmsViaGateway(citizen.mobile, smsText);
        smsStatus = smsRes.status;

        const [smsNotif] = await db
          .insert(notifications)
          .values({
            userId: reminder.citizenUserId,
            title: `${reminder.titleEn} (SMS)`,
            message: smsText,
            type: 'reminder',
            channel: 'sms',
            deliveryStatus: smsRes.status,
            deliveryDetail: smsRes.detail,
            providerName: smsRes.provider,
            providerMessageId: smsRes.requestId || null,
            recipientMobileMasked: maskIndianMobile(citizen.mobile),
            providerResponse: `sms:${smsRes.provider || 'unconfigured'}:${smsRes.status}${
              smsRes.requestId ? ` [ref=${smsRes.requestId}]` : ''
            } — ${smsRes.detail}`,
            dedupeKey: smsKey,
            isRead: false,
          })
          .returning();

        await db.insert(reminderDeliveryLogs).values({
          reminderId: reminder.id,
          citizenUserId: reminder.citizenUserId,
          notificationId: smsNotif?.id ?? null,
          channel: 'sms',
          status: smsRes.status,
          providerName: smsRes.provider,
          providerMessageId: smsRes.requestId || null,
          detail: smsRes.detail,
          attemptNumber: 1,
        });

        if (smsRes.status === 'failed') {
          await logAudit({
            actorUserId: null,
            actorRole: 'system',
            action: 'REMINDER_SMS_DELIVERY_FAILED',
            entityType: 'citizen_reminders',
            entityId: String(reminder.id),
            details: { citizenUserId: reminder.citizenUserId, detail: smsRes.detail },
          });
        }
      }
    }
  }

  const now = new Date();
  const [updated] = await db
    .update(citizenReminders)
    .set({
      status: 'sent',
      snoozedUntil: null,
      lastNotifiedAt: now,
      channelsAttempted: channelsAttempted.join(','),
      inAppStatus,
      emailStatus,
      smsStatus,
      updatedAt: now,
    })
    .where(eq(citizenReminders.id, reminder.id))
    .returning();

  // Keep appointments.reminderSentAt / reminderChannel synchronized for upcoming appointment reminders
  if (reminder.referenceType === 'appointment' && reminder.referenceId && reminder.category === 'appointment_upcoming') {
    const confirmedChannels = [
      inAppStatus === 'delivered' ? 'in_app' : null,
      emailStatus === 'delivered' ? 'email' : null,
      smsStatus === 'submitted' || smsStatus === 'delivered' ? 'sms' : null,
    ]
      .filter(Boolean)
      .join(',');

    await db
      .update(appointments)
      .set({
        reminderSentAt: now,
        reminderChannel: confirmedChannels || 'in_app',
      })
      .where(eq(appointments.id, reminder.referenceId));
  }

  emitUserReminder(reminder.citizenUserId, {
    event: options?.isSnoozeWake ? 'snooze_woken' : 'dispatched',
    reminderId: reminder.id,
    category: reminder.category,
    titleEn: reminder.titleEn,
    titleKn: reminder.titleKn,
  });

  await logAudit({
    actorUserId: null,
    actorRole: 'system',
    action: options?.isSnoozeWake ? 'REMINDER_SNOOZE_WOKEN' : 'REMINDER_DISPATCHED',
    entityType: 'citizen_reminders',
    entityId: String(reminder.id),
    details: {
      citizenUserId: reminder.citizenUserId,
      category: reminder.category,
      inAppStatus,
      emailStatus,
      smsStatus,
    },
  });

  return updated || reminder;
}

// ============================================================================
// EVENT-DRIVEN IMMEDIATE REMINDER TRIGGERS (Called directly from real routes)
// ============================================================================

export async function createAppointmentBookedReminder(appointmentId: number) {
  const [row] = await db
    .select({
      appointment: appointments,
      token: tokens,
      service: services,
      office: municipalOffices,
    })
    .from(appointments)
    .innerJoin(tokens, eq(tokens.appointmentId, appointments.id))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(municipalOffices, eq(municipalOffices.id, appointments.officeId))
    .where(eq(appointments.id, appointmentId))
    .limit(1);

  if (!row || !['booked', 'confirmed', 'rescheduled'].includes(row.appointment.status)) return null;

  const config = await getAdminReminderConfig();
  const dueAt = parseAppointmentIstDateTime(row.appointment.appointmentDate, row.appointment.reportingTime);
  const scheduledFor = new Date(dueAt.getTime() - config.reminderLeadHours * 60 * 60 * 1000);

  return createOrGetReminder({
    citizenUserId: row.appointment.citizenUserId,
    category: 'appointment_upcoming',
    priority: 'high',
    titleEn: `Upcoming Appointment: ${row.service.nameEn} (Token ${row.token.tokenNumber})`,
    titleKn: `ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್: ${row.service.nameKn || row.service.nameEn} (ಟೋಕನ್ ${row.token.tokenNumber})`,
    descriptionEn: `Scheduled on ${row.appointment.appointmentDate} (${row.appointment.reportingTime}) at ${row.office.nameEn}.`,
    descriptionKn: `${row.appointment.appointmentDate} (${row.appointment.reportingTime}) ರಂದು ${row.office.nameKn || row.office.nameEn} ನಲ್ಲಿ ನಿಗದಿಯಾಗಿದೆ.`,
    requiredActionEn: 'Arrive 15 minutes early with your Token QR receipt and required original documents.',
    requiredActionKn: 'ನಿಮ್ಮ ಟೋಕನ್ QR ರಸೀದಿ ಮತ್ತು ಅಗತ್ಯವಿರುವ ಮೂಲ ದಾಖಲೆಗಳೊಂದಿಗೆ 15 ನಿಮಿಷ ಮುಂಚಿತವಾಗಿ ಹಾಜರಾಗಿ.',
    referenceType: 'appointment',
    referenceId: row.appointment.id,
    referenceCode: row.appointment.appointmentCode,
    targetTab: 'my_appointments',
    scheduledFor,
    dueAt,
    dedupeKey: `appt_upcoming:${row.appointment.id}:${row.appointment.appointmentDate}:${row.appointment.slotId}`,
    metadata: {
      tokenNumber: row.token.tokenNumber,
      officeNameEn: row.office.nameEn,
      officeNameKn: row.office.nameKn,
      serviceNameEn: row.service.nameEn,
      serviceNameKn: row.service.nameKn,
      appointmentDate: row.appointment.appointmentDate,
      reportingTime: row.appointment.reportingTime,
    },
    dispatchImmediatelyIfDue: true,
  });
}

export async function createAppointmentChangeReminder(params: {
  appointmentId: number;
  changeType: 'rescheduled' | 'cancelled';
  oldDate?: string;
  newDate?: string;
  newSlotLabel?: string;
  reason?: string;
}) {
  const [row] = await db
    .select({
      appointment: appointments,
      token: tokens,
      service: services,
      office: municipalOffices,
    })
    .from(appointments)
    .leftJoin(tokens, eq(tokens.appointmentId, appointments.id))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(municipalOffices, eq(municipalOffices.id, appointments.officeId))
    .where(eq(appointments.id, params.appointmentId))
    .limit(1);

  if (!row) return null;

  // Automatically close prior upcoming reminders for this appointment
  await db
    .update(citizenReminders)
    .set({
      status: 'completed',
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(citizenReminders.citizenUserId, row.appointment.citizenUserId),
        eq(citizenReminders.referenceType, 'appointment'),
        eq(citizenReminders.referenceId, row.appointment.id),
        eq(citizenReminders.category, 'appointment_upcoming'),
        inArray(citizenReminders.status, ['pending', 'sent', 'snoozed'])
      )
    );

  const now = new Date();
  const isReschedule = params.changeType === 'rescheduled';
  const tokenStr = row.token?.tokenNumber || row.appointment.appointmentCode;

  const createdChange = await createOrGetReminder({
    citizenUserId: row.appointment.citizenUserId,
    category: 'appointment_change',
    priority: 'high',
    titleEn: isReschedule
      ? `Appointment Rescheduled: ${row.service.nameEn}`
      : `Appointment Cancelled: ${row.service.nameEn}`,
    titleKn: isReschedule
      ? `ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮರುನಿಗದಿಪಡಿಸಲಾಗಿದೆ: ${row.service.nameKn || row.service.nameEn}`
      : `ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ: ${row.service.nameKn || row.service.nameEn}`,
    descriptionEn: isReschedule
      ? `Your appointment (${row.appointment.appointmentCode}, Token ${tokenStr}) at ${row.office.nameEn} moved${
          params.oldDate ? ` from ${params.oldDate}` : ''
        } to ${params.newDate || row.appointment.appointmentDate}${params.newSlotLabel ? ` (${params.newSlotLabel})` : ''}.`
      : `Your appointment (${row.appointment.appointmentCode}) at ${row.office.nameEn} has been cancelled.${
          params.reason ? ` Note: ${params.reason}` : ''
        }`,
    descriptionKn: isReschedule
      ? `${row.office.nameKn || row.office.nameEn} ನಲ್ಲಿನ ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ (${row.appointment.appointmentCode}, ಟೋಕನ್ ${tokenStr}) ಅನ್ನು ${
          params.newDate || row.appointment.appointmentDate
        }${params.newSlotLabel ? ` (${params.newSlotLabel})` : ''} ಕ್ಕೆ ಮರುನಿಗದಿಪಡಿಸಲಾಗಿದೆ.`
      : `${row.office.nameKn || row.office.nameEn} ನಲ್ಲಿನ ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ (${row.appointment.appointmentCode}) ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.`,
    requiredActionEn: isReschedule
      ? 'Review your updated reporting time and download your updated Token QR receipt.'
      : 'Book a new municipal appointment anytime from Book Service Token if still required.',
    requiredActionKn: isReschedule
      ? 'ನಿಮ್ಮ ಹೊಸ ವರದಿ ಸಮಯವನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ನವೀಕರಿಸಿದ ಟೋಕನ್ QR ರಸೀದಿಯನ್ನು ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ.'
      : 'ಅಗತ್ಯವಿದ್ದರೆ ಸೇವಾ ಟೋಕನ್ ಬುಕ್ ಮಾಡಿ ವಿಭಾಗದಿಂದ ಹೊಸ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಿ.',
    referenceType: 'appointment',
    referenceId: row.appointment.id,
    referenceCode: row.appointment.appointmentCode,
    targetTab: 'my_appointments',
    scheduledFor: now,
    dueAt: isReschedule
      ? parseAppointmentIstDateTime(
          params.newDate || row.appointment.appointmentDate,
          params.newSlotLabel || row.appointment.reportingTime
        )
      : now,
    dedupeKey: `appt_change:${row.appointment.id}:${params.changeType}:${row.appointment.rescheduleCount}:${params.newDate || 'x'}`,
    dispatchImmediatelyIfDue: true,
  });

  // If rescheduled, also schedule the new upcoming appointment reminder
  if (isReschedule) {
    await createAppointmentBookedReminder(row.appointment.id);
  }

  return createdChange;
}

export async function createTokenApproachingReminder(params: {
  citizenUserId: number;
  tokenId: number;
  tokenNumber: string;
  officeNameEn: string;
  officeNameKn?: string | null;
  serviceNameEn: string;
  serviceNameKn?: string | null;
  position: number; // 0 = called now, 1 = next, 2..N = approaching
  counterNumber?: string | null;
  estWaitMins?: number;
  skipExternalChannels?: boolean;
}) {
  const now = new Date();
  const isCalled = params.position === 0;
  const isNext = params.position === 1;
  const tier = isCalled ? 'called' : isNext ? 'next' : `pos_${params.position}`;

  return createOrGetReminder({
    citizenUserId: params.citizenUserId,
    category: 'token_approaching',
    priority: isCalled || isNext ? 'urgent' : 'high',
    titleEn: isCalled
      ? `Token Called Now: ${params.tokenNumber} (Counter ${params.counterNumber || '1'})`
      : isNext
        ? `Your Turn Is Next! Token ${params.tokenNumber}`
        : `Token Approaching (#${params.position} in Queue): ${params.tokenNumber}`,
    titleKn: isCalled
      ? `ಟೋಕನ್ ಈಗ ಕರೆಯಲಾಗಿದೆ: ${params.tokenNumber} (ಕೌಂಟರ್ ${params.counterNumber || '1'})`
      : isNext
        ? `ಮುಂದಿನ ಸರತಿ ನಿಮ್ಮದು! ಟೋಕನ್ ${params.tokenNumber}`
        : `ನಿಮ್ಮ ಟೋಕನ್ ಹತ್ತಿರದಲ್ಲಿದೆ (ಸರತಿ #${params.position}): ${params.tokenNumber}`,
    descriptionEn: isCalled
      ? `Token ${params.tokenNumber} for ${params.serviceNameEn} is now being served at ${params.officeNameEn}, Counter ${params.counterNumber || '1'}.`
      : `Token ${params.tokenNumber} for ${params.serviceNameEn} at ${params.officeNameEn} is #${params.position} in line${
          params.estWaitMins ? ` (~${params.estWaitMins} mins estimated wait)` : ''
        }.`,
    descriptionKn: isCalled
      ? `${params.officeNameKn || params.officeNameEn} ಕೌಂಟರ್ ${params.counterNumber || '1'} ನಲ್ಲಿ ${params.serviceNameKn || params.serviceNameEn} ಗಾಗಿ ಟೋಕನ್ ${params.tokenNumber} ಅನ್ನು ಈಗ ಕರೆಯಲಾಗಿದೆ.`
      : `${params.officeNameKn || params.officeNameEn} ನಲ್ಲಿ ಟೋಕನ್ ${params.tokenNumber} ಸರತಿಯಲ್ಲಿ #${params.position} ನೇ ಸ್ಥಾನದಲ್ಲಿದೆ${
          params.estWaitMins ? ` (ಸುಮಾರು ${params.estWaitMins} ನಿಮಿಷ ಕಾಯುವಿಕೆ)` : ''
        }.`,
    requiredActionEn: isCalled
      ? `Proceed immediately to Counter ${params.counterNumber || '1'} with your original documents.`
      : 'Stay in the waiting hall with your original documents and QR receipt ready.',
    requiredActionKn: isCalled
      ? `ನಿಮ್ಮ ಮೂಲ ದಾಖಲೆಗಳೊಂದಿಗೆ ತಕ್ಷಣ ಕೌಂಟರ್ ${params.counterNumber || '1'} ಗೆ ತೆರಳಿ.`
      : 'ನಿಮ್ಮ ಮೂಲ ದಾಖಲೆಗಳು ಮತ್ತು QR ರಸೀದಿಯೊಂದಿಗೆ ಕಾಯುವ ಕೊಠಡಿಯಲ್ಲಿ ಸಿದ್ಧರಾಗಿರಿ.',
    referenceType: 'token',
    referenceId: params.tokenId,
    referenceCode: params.tokenNumber,
    targetTab: 'queue',
    scheduledFor: now,
    dueAt: new Date(now.getTime() + (isCalled ? 10 : Math.max(15, params.estWaitMins || 20)) * 60 * 1000),
    dedupeKey: `token_turn:${params.tokenId}:${tier}`,
    dispatchImmediatelyIfDue: true,
    skipExternalChannels: params.skipExternalChannels,
  });
}

export async function createApplicationStatusReminder(params: {
  applicationId: number;
  status: string;
  remarks?: string | null;
  missingDocumentsNote?: string | null;
}) {
  const [row] = await db
    .select({
      app: applications,
      service: services,
      office: municipalOffices,
    })
    .from(applications)
    .innerJoin(services, eq(services.id, applications.serviceId))
    .innerJoin(municipalOffices, eq(municipalOffices.id, applications.officeId))
    .where(eq(applications.id, params.applicationId))
    .limit(1);

  if (!row) return null;

  const now = new Date();
  const config = await getAdminReminderConfig();

  // When approved or rejected, auto-complete any open pending/document_deadline reminders for this application
  if (params.status === 'approved' || params.status === 'rejected') {
    await db
      .update(citizenReminders)
      .set({
        status: 'completed',
        completedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(citizenReminders.citizenUserId, row.app.citizenUserId),
          eq(citizenReminders.referenceType, 'application'),
          eq(citizenReminders.referenceId, row.app.id),
          inArray(citizenReminders.category, ['application_pending', 'document_deadline']),
          inArray(citizenReminders.status, ['pending', 'sent', 'snoozed'])
        )
      );

    const isApproved = params.status === 'approved';
    return createOrGetReminder({
      citizenUserId: row.app.citizenUserId,
      category: 'application_status',
      priority: 'high',
      titleEn: isApproved
        ? `Application Approved: ${row.app.applicationNumber}`
        : `Application Rejected: ${row.app.applicationNumber}`,
      titleKn: isApproved
        ? `ಅರ್ಜಿ ಅನುಮೋದಿಸಲಾಗಿದೆ: ${row.app.applicationNumber}`
        : `ಅರ್ಜಿ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ: ${row.app.applicationNumber}`,
      descriptionEn: isApproved
        ? `Your ${row.service.nameEn} application at ${row.office.nameEn} has been approved.${
            params.remarks ? ` Officer remarks: ${params.remarks}` : ''
          }`
        : `Your ${row.service.nameEn} application at ${row.office.nameEn} was rejected.${
            params.remarks ? ` Reason: ${params.remarks}` : ''
          }`,
      descriptionKn: isApproved
        ? `${row.office.nameKn || row.office.nameEn} ನಲ್ಲಿನ ನಿಮ್ಮ ${row.service.nameKn || row.service.nameEn} ಅರ್ಜಿಯನ್ನು ಅನುಮೋದಿಸಲಾಗಿದೆ.${
            params.remarks ? ` ಅಧಿಕಾರಿಯ ಟಿಪ್ಪಣಿ: ${params.remarks}` : ''
          }`
        : `${row.office.nameKn || row.office.nameEn} ನಲ್ಲಿನ ನಿಮ್ಮ ${row.service.nameKn || row.service.nameEn} ಅರ್ಜಿಯನ್ನು ತಿರಸ್ಕರಿಸಲಾಗಿದೆ.${
            params.remarks ? ` ಕಾರಣ: ${params.remarks}` : ''
          }`,
      requiredActionEn: isApproved
        ? 'Review your approval details and download any issued receipts/documents in My Appointments.'
        : 'Review the officer remarks and submit a fresh application if needed.',
      requiredActionKn: isApproved
        ? 'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳಲ್ಲಿ ನಿಮ್ಮ ಅನುಮೋದನೆ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
        : 'ಅಧಿಕಾರಿಯ ಟಿಪ್ಪಣಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಅಗತ್ಯವಿದ್ದರೆ ಹೊಸ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.',
      referenceType: 'application',
      referenceId: row.app.id,
      referenceCode: row.app.applicationNumber,
      targetTab: 'my_appointments',
      scheduledFor: now,
      dueAt: now,
      dedupeKey: `app_status:${row.app.id}:${params.status}`,
      dispatchImmediatelyIfDue: true,
    });
  }

  if (params.status === 'missing_documents') {
    const dueAt = new Date(now.getTime() + config.docDeadlineHours * 60 * 60 * 1000);
    const note = params.missingDocumentsNote || params.remarks || 'Required supporting documents are missing or need re-upload.';
    return createOrGetReminder({
      citizenUserId: row.app.citizenUserId,
      category: 'document_deadline',
      priority: 'urgent',
      titleEn: `Document Submission Required: ${row.app.applicationNumber}`,
      titleKn: `ದಾಖಲೆ ಸಲ್ಲಿಕೆ ಅಗತ್ಯವಿದೆ: ${row.app.applicationNumber}`,
      descriptionEn: `Action required within ${config.docDeadlineHours} hours for ${row.service.nameEn} at ${row.office.nameEn}. ${note}`,
      descriptionKn: `${row.office.nameKn || row.office.nameEn} ನಲ್ಲಿನ ${row.service.nameKn || row.service.nameEn} ಅರ್ಜಿಗೆ ${config.docDeadlineHours} ಗಂಟೆಗಳ ಒಳಗೆ ದಾಖಲೆ ಸಲ್ಲಿಸಬೇಕು. ${note}`,
      requiredActionEn: 'Upload or bring the requested supporting documents before the submission deadline.',
      requiredActionKn: 'ಕೊನೆಯ ದಿನಾಂಕದ ಮೊದಲು ಅಗತ್ಯವಿರುವ ಪೂರಕ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಸಲ್ಲಿಸಿ.',
      referenceType: 'application',
      referenceId: row.app.id,
      referenceCode: row.app.applicationNumber,
      targetTab: 'my_appointments',
      scheduledFor: now,
      dueAt,
      dedupeKey: `app_doc_deadline:${row.app.id}:${row.app.updatedAt.toISOString().slice(0, 13)}`,
      dispatchImmediatelyIfDue: true,
    });
  }

  return null;
}

export async function createComplaintUpdateReminder(params: {
  complaintId: number;
  status: string;
  officerRemarks?: string | null;
  rewardPoints?: number;
}) {
  const [complaint] = await db
    .select()
    .from(civicComplaints)
    .where(eq(civicComplaints.id, params.complaintId))
    .limit(1);

  if (!complaint) return null;

  const now = new Date();
  const isRewardEligible = params.status === 'verified_approved' || complaint.rewardStatus === 'eligible';

  return createOrGetReminder({
    citizenUserId: complaint.citizenUserId,
    category: 'complaint_update',
    priority: isRewardEligible || params.status === 'resolved' ? 'high' : 'normal',
    titleEn: `Civic Complaint Update (${complaint.trackingNumber}): ${params.status.replace(/_/g, ' ').toUpperCase()}`,
    titleKn: `ನಾಗರಿಕ ದೂರು ನವೀಕರಣ (${complaint.trackingNumber})`,
    descriptionEn: `Your complaint at ${complaint.locationText} is now "${params.status.replace(/_/g, ' ')}".${
      params.officerRemarks ? ` Officer response: ${params.officerRemarks}` : ''
    }${params.rewardPoints ? ` Eligible reward: +${params.rewardPoints} pts.` : ''}`,
    descriptionKn: `${complaint.locationText} ನಲ್ಲಿನ ನಿಮ್ಮ ದೂರಿನ ಸ್ಥಿತಿ "${params.status.replace(/_/g, ' ')}" ಎಂದು ನವೀಕರಿಸಲಾಗಿದೆ.${
      params.officerRemarks ? ` ಅಧಿಕಾರಿಯ ಪ್ರತಿಕ್ರಿಯೆ: ${params.officerRemarks}` : ''
    }`,
    requiredActionEn: isRewardEligible
      ? 'Open Reward Points to claim your verified civic reward points.'
      : 'Open My Complaints to review the officer response and current resolution status.',
    requiredActionKn: isRewardEligible
      ? 'ನಿಮ್ಮ ಪರಿಶೀಲಿತ ನಾಗರಿಕ ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಪಡೆಯಲು ಬಹುಮಾನ ಅಂಕಗಳು ವಿಭಾಗ ತೆರೆಯಿರಿ.'
      : 'ಅಧಿಕಾರಿಯ ಪ್ರತಿಕ್ರಿಯೆ ಮತ್ತು ಪ್ರಸ್ತುತ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ನನ್ನ ದೂರುಗಳು ವಿಭಾಗ ತೆರೆಯಿರಿ.',
    referenceType: 'complaint',
    referenceId: complaint.id,
    referenceCode: complaint.trackingNumber,
    targetTab: isRewardEligible ? 'rewards' : 'complaints',
    scheduledFor: now,
    dueAt: now,
    dedupeKey: `complaint_update:${complaint.id}:${params.status}:${complaint.updatedAt.toISOString().slice(0, 13)}`,
    dispatchImmediatelyIfDue: true,
  });
}

// ============================================================================
// SCHEDULED SWEEP ENGINE (Runs periodically in server.ts + on-demand + citizen sync)
// ============================================================================

export interface ReminderSweepSummary {
  checkedAt: string;
  checkedDate: string;
  leadHours: number;
  createdCount: number;
  processedCount: number;
  dispatchedCount: number;
  snoozeWokenCount: number;
  autoResolvedCount: number;
  expiredCount: number;
}

export async function runReminderSchedulerSweep(options?: {
  citizenUserId?: number;
  triggerSource?: 'scheduler' | 'admin_manual' | 'citizen_sync';
}): Promise<ReminderSweepSummary> {
  const now = new Date();
  const config = await getAdminReminderConfig();
  const scopeUserId = options?.citizenUserId;

  let createdCount = 0;
  let dispatchedCount = 0;
  let snoozeWokenCount = 0;
  let autoResolvedCount = 0;
  let expiredCount = 0;

  // ------------------------------------------------------------------
  // 1. Auto-resolve / Auto-expire existing open reminders against real DB state
  // ------------------------------------------------------------------
  const openConditions = [inArray(citizenReminders.status, ['pending', 'sent', 'snoozed'])];
  if (scopeUserId) openConditions.push(eq(citizenReminders.citizenUserId, scopeUserId));

  const openReminders = await db
    .select()
    .from(citizenReminders)
    .where(and(...openConditions));

  const apptIds = openReminders
    .filter((r) => r.referenceType === 'appointment' && r.referenceId)
    .map((r) => r.referenceId as number);
  const tokenIds = openReminders
    .filter((r) => r.referenceType === 'token' && r.referenceId)
    .map((r) => r.referenceId as number);
  const appIds = openReminders
    .filter((r) => r.referenceType === 'application' && r.referenceId)
    .map((r) => r.referenceId as number);
  const redemptionIds = openReminders
    .filter((r) => r.referenceType === 'redemption' && r.referenceId)
    .map((r) => r.referenceId as number);
  const complaintIds = openReminders
    .filter((r) => r.referenceType === 'complaint' && r.referenceId)
    .map((r) => r.referenceId as number);

  const [apptRows, tokenRows, appRows, redempRows, compRows] = await Promise.all([
    apptIds.length > 0 ? db.select().from(appointments).where(inArray(appointments.id, apptIds)) : Promise.resolve([]),
    tokenIds.length > 0 ? db.select().from(tokens).where(inArray(tokens.id, tokenIds)) : Promise.resolve([]),
    appIds.length > 0 ? db.select().from(applications).where(inArray(applications.id, appIds)) : Promise.resolve([]),
    redemptionIds.length > 0
      ? db.select().from(rewardRedemptions).where(inArray(rewardRedemptions.id, redemptionIds))
      : Promise.resolve([]),
    complaintIds.length > 0
      ? db.select().from(civicComplaints).where(inArray(civicComplaints.id, complaintIds))
      : Promise.resolve([]),
  ]);

  const apptMap = new Map(apptRows.map((a) => [a.id, a]));
  const tokenMap = new Map(tokenRows.map((t) => [t.id, t]));
  const appMap = new Map(appRows.map((a) => [a.id, a]));
  const redempMap = new Map(redempRows.map((r) => [r.id, r]));
  const compMap = new Map(compRows.map((c) => [c.id, c]));

  for (const rem of openReminders) {
    let nextStatus: 'completed' | 'expired' | null = null;

    if (rem.category === 'appointment_upcoming' && rem.referenceId) {
      const a = apptMap.get(rem.referenceId);
      if (!a || a.status === 'completed' || a.status === 'cancelled') {
        nextStatus = 'completed';
      } else if (rem.dueAt && rem.dueAt.getTime() < now.getTime() - 24 * 60 * 60 * 1000) {
        nextStatus = 'expired';
      }
    } else if (rem.category === 'token_approaching' && rem.referenceId) {
      const tk = tokenMap.get(rem.referenceId);
      if (!tk || ['completed', 'cancelled', 'missed'].includes(tk.status)) {
        nextStatus = 'completed';
      } else if (rem.dueAt && rem.dueAt.getTime() < now.getTime() - 6 * 60 * 60 * 1000) {
        nextStatus = 'expired';
      }
    } else if (
      (rem.category === 'application_pending' || rem.category === 'document_deadline') &&
      rem.referenceId
    ) {
      const ap = appMap.get(rem.referenceId);
      if (!ap || ['approved', 'rejected'].includes(ap.status)) {
        nextStatus = 'completed';
      }
    } else if (rem.category === 'reward_expiry' && rem.referenceType === 'redemption' && rem.referenceId) {
      const rd = redempMap.get(rem.referenceId);
      if (!rd || ['used', 'cancelled'].includes(rd.usageStatus)) {
        nextStatus = 'completed';
      } else if (rd.usageStatus === 'expired' || (rd.validUntil && new Date(rd.validUntil).getTime() < now.getTime())) {
        nextStatus = 'expired';
      }
    } else if (rem.category === 'reward_expiry' && rem.referenceType === 'complaint' && rem.referenceId) {
      const cmp = compMap.get(rem.referenceId);
      if (!cmp || cmp.rewardStatus !== 'eligible') {
        nextStatus = 'completed';
      }
    }

    if (nextStatus) {
      await db
        .update(citizenReminders)
        .set({
          status: nextStatus,
          completedAt: nextStatus === 'completed' ? now : rem.completedAt,
          snoozedUntil: null,
          updatedAt: now,
        })
        .where(eq(citizenReminders.id, rem.id));
      if (nextStatus === 'completed') autoResolvedCount++;
      else expiredCount++;
    }
  }

  // ------------------------------------------------------------------
  // 2. Wake up any snoozed reminders whose snoozedUntil <= now
  // ------------------------------------------------------------------
  const snoozeConditions = [
    eq(citizenReminders.status, 'snoozed'),
    isNotNull(citizenReminders.snoozedUntil),
    lte(citizenReminders.snoozedUntil, now),
  ];
  if (scopeUserId) snoozeConditions.push(eq(citizenReminders.citizenUserId, scopeUserId));

  const dueSnoozed = await db
    .select()
    .from(citizenReminders)
    .where(and(...snoozeConditions));

  for (const rem of dueSnoozed) {
    await deliverReminderChannels(rem, { isSnoozeWake: true });
    snoozeWokenCount++;
    dispatchedCount++;
  }

  // ------------------------------------------------------------------
  // 3. Scan REAL Upcoming Appointments (respecting Admin reminder_lead_hours)
  // ------------------------------------------------------------------
  if (config.enabledCategories.includes('appointment_upcoming')) {
    const todayIst = toIstDateString(now);
    const apptConditions = [
      inArray(appointments.status, ['booked', 'confirmed', 'rescheduled']),
    ];
    if (scopeUserId) apptConditions.push(eq(appointments.citizenUserId, scopeUserId));

    const activeAppts = await db
      .select({
        appointment: appointments,
        token: tokens,
        service: services,
        office: municipalOffices,
      })
      .from(appointments)
      .innerJoin(tokens, eq(tokens.appointmentId, appointments.id))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(municipalOffices, eq(municipalOffices.id, appointments.officeId))
      .where(and(...apptConditions));

    for (const row of activeAppts) {
      if (row.appointment.appointmentDate < todayIst) continue;
      if (['completed', 'cancelled', 'missed'].includes(row.token.status)) continue;

      const dueAt = parseAppointmentIstDateTime(row.appointment.appointmentDate, row.appointment.reportingTime);
      if (dueAt.getTime() < now.getTime() - 2 * 60 * 60 * 1000) continue;

      const scheduledFor = new Date(dueAt.getTime() - config.reminderLeadHours * 60 * 60 * 1000);
      const res = await createOrGetReminder({
        citizenUserId: row.appointment.citizenUserId,
        category: 'appointment_upcoming',
        priority: 'high',
        titleEn: `Upcoming Appointment: ${row.service.nameEn} (Token ${row.token.tokenNumber})`,
        titleKn: `ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್: ${row.service.nameKn || row.service.nameEn} (ಟೋಕನ್ ${row.token.tokenNumber})`,
        descriptionEn: `Scheduled on ${row.appointment.appointmentDate} (${row.appointment.reportingTime}) at ${row.office.nameEn}.`,
        descriptionKn: `${row.appointment.appointmentDate} (${row.appointment.reportingTime}) ರಂದು ${row.office.nameKn || row.office.nameEn} ನಲ್ಲಿ ನಿಗದಿಯಾಗಿದೆ.`,
        requiredActionEn: 'Carry your Token QR receipt and required original documents.',
        requiredActionKn: 'ನಿಮ್ಮ ಟೋಕನ್ QR ರಸೀದಿ ಮತ್ತು ಅಗತ್ಯವಿರುವ ಮೂಲ ದಾಖಲೆಗಳನ್ನು ತೆಗೆದುಕೊಂಡು ಹೋಗಿ.',
        referenceType: 'appointment',
        referenceId: row.appointment.id,
        referenceCode: row.appointment.appointmentCode,
        targetTab: 'my_appointments',
        scheduledFor,
        dueAt,
        dedupeKey: `appt_upcoming:${row.appointment.id}:${row.appointment.appointmentDate}:${row.appointment.slotId}`,
        metadata: {
          tokenNumber: row.token.tokenNumber,
          officeNameEn: row.office.nameEn,
          serviceNameEn: row.service.nameEn,
          appointmentDate: row.appointment.appointmentDate,
          reportingTime: row.appointment.reportingTime,
        },
        dispatchImmediatelyIfDue: true,
      });

      if (res.created) createdCount++;
      if (res.dispatched) dispatchedCount++;
    }
  }

  // ------------------------------------------------------------------
  // 4. Scan REAL Pending Applications & Required Document Deadlines
  // ------------------------------------------------------------------
  if (
    config.enabledCategories.includes('document_deadline') ||
    config.enabledCategories.includes('application_pending')
  ) {
    const appConditions = [inArray(applications.status, ['missing_documents', 'submitted', 'under_review'])];
    if (scopeUserId) appConditions.push(eq(applications.citizenUserId, scopeUserId));

    const activeApps = await db
      .select({
        app: applications,
        appt: appointments,
        service: services,
        office: municipalOffices,
      })
      .from(applications)
      .innerJoin(appointments, eq(appointments.id, applications.appointmentId))
      .innerJoin(services, eq(services.id, applications.serviceId))
      .innerJoin(municipalOffices, eq(municipalOffices.id, applications.officeId))
      .where(and(...appConditions));

    if (activeApps.length > 0) {
      const svcIds = [...new Set(activeApps.map((r) => r.service.id))];
      const apIds = activeApps.map((r) => r.app.id);

      const [mandatoryDocs, uploadedDocs] = await Promise.all([
        db
          .select()
          .from(serviceDocuments)
          .where(and(inArray(serviceDocuments.serviceId, svcIds), eq(serviceDocuments.isMandatory, true))),
        db
          .select()
          .from(uploadedDocuments)
          .where(and(inArray(uploadedDocuments.applicationId, apIds), eq(uploadedDocuments.isDeleted, false))),
      ]);

      for (const row of activeApps) {
        if (row.appt.status === 'cancelled' || row.appt.status === 'completed') continue;

        const requiredForSvc = mandatoryDocs.filter((d) => d.serviceId === row.service.id);
        const docsForApp = uploadedDocs.filter((d) => d.applicationId === row.app.id);
        const rejectedDocs = docsForApp.filter(
          (d) => d.verificationStatus === 'rejected' || d.verificationStatus === 'duplicate_detected'
        );
        const uploadedReqIds = new Set(
          docsForApp
            .filter((d) => d.verificationStatus !== 'rejected' && d.verificationStatus !== 'duplicate_detected')
            .map((d) => d.serviceDocumentId)
            .filter((id): id is number => id != null)
        );
        const missingReqDocs = requiredForSvc.filter((reqDoc) => !uploadedReqIds.has(reqDoc.id));

        if (row.app.status === 'missing_documents' || rejectedDocs.length > 0 || missingReqDocs.length > 0) {
          if (!config.enabledCategories.includes('document_deadline')) continue;
          const apptDue = parseAppointmentIstDateTime(row.appt.appointmentDate, row.appt.reportingTime);
          const fallbackDue = new Date(row.app.updatedAt.getTime() + config.docDeadlineHours * 60 * 60 * 1000);
          const dueAt = apptDue.getTime() > now.getTime() ? apptDue : fallbackDue;

          const missingNames = missingReqDocs.slice(0, 3).map((d) => d.documentNameEn).join(', ');
          const reasonEn =
            row.app.missingDocumentsNote ||
            (rejectedDocs.length > 0
              ? `${rejectedDocs.length} uploaded document(s) require valid re-upload.`
              : `Pending mandatory documents: ${missingNames || 'Required service documents'}.`);
          const reasonKn =
            row.app.missingDocumentsNote ||
            (rejectedDocs.length > 0
              ? `${rejectedDocs.length} ದಾಖಲೆ(ಗಳನ್ನು) ಮರು-ಅಪ್‌ಲೋಡ್ ಮಾಡಬೇಕಾಗಿದೆ.`
              : `ಬಾಕಿ ಇರುವ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳು: ${missingNames || 'ಅಗತ್ಯ ಸೇವಾ ದಾಖಲೆಗಳು'}.`);

          const res = await createOrGetReminder({
            citizenUserId: row.app.citizenUserId,
            category: 'document_deadline',
            priority: row.app.status === 'missing_documents' || rejectedDocs.length > 0 ? 'urgent' : 'high',
            titleEn: `Document Submission Deadline: ${row.app.applicationNumber}`,
            titleKn: `ದಾಖಲೆ ಸಲ್ಲಿಕೆ ಕೊನೆಯ ದಿನಾಂಕ: ${row.app.applicationNumber}`,
            descriptionEn: `${row.service.nameEn} (${row.office.nameEn}) — ${reasonEn}`,
            descriptionKn: `${row.service.nameKn || row.service.nameEn} (${row.office.nameKn || row.office.nameEn}) — ${reasonKn}`,
            requiredActionEn: 'Upload or verify all mandatory documents before your appointment/deadline.',
            requiredActionKn: 'ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್/ಕೊನೆಯ ದಿನಾಂಕದ ಮೊದಲು ಎಲ್ಲಾ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
            referenceType: 'application',
            referenceId: row.app.id,
            referenceCode: row.app.applicationNumber,
            targetTab: 'my_appointments',
            scheduledFor: now,
            dueAt,
            dedupeKey: `doc_deadline:${row.app.id}:${row.app.status}:${missingReqDocs.length}:${rejectedDocs.length}`,
            dispatchImmediatelyIfDue: true,
          });
          if (res.created) createdCount++;
          if (res.dispatched) dispatchedCount++;
        } else if (
          row.app.status === 'submitted' &&
          config.enabledCategories.includes('application_pending') &&
          now.getTime() - row.app.createdAt.getTime() >= 24 * 60 * 60 * 1000
        ) {
          const apptDue = parseAppointmentIstDateTime(row.appt.appointmentDate, row.appt.reportingTime);
          const res = await createOrGetReminder({
            citizenUserId: row.app.citizenUserId,
            category: 'application_pending',
            priority: 'normal',
            titleEn: `Pending Application Check: ${row.app.applicationNumber}`,
            titleKn: `ಬಾಕಿ ಅರ್ಜಿ ಪರಿಶೀಲನೆ: ${row.app.applicationNumber}`,
            descriptionEn: `Your ${row.service.nameEn} application at ${row.office.nameEn} is pending verification ahead of ${row.appt.appointmentDate}.`,
            descriptionKn: `${row.office.nameKn || row.office.nameEn} ನಲ್ಲಿನ ನಿಮ್ಮ ${row.service.nameKn || row.service.nameEn} ಅರ್ಜಿ ಪರಿಶೀಲನೆಗೆ ಬಾಕಿ ಇದೆ.`,
            requiredActionEn: 'Verify application stage and keep your Token QR & original documents ready.',
            requiredActionKn: 'ಅರ್ಜಿಯ ಹಂತವನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ನಿಮ್ಮ ಟೋಕನ್ QR ಹಾಗೂ ಮೂಲ ದಾಖಲೆಗಳನ್ನು ಸಿದ್ಧವಾಗಿಡಿ.',
            referenceType: 'application',
            referenceId: row.app.id,
            referenceCode: row.app.applicationNumber,
            targetTab: 'smart_tools',
            scheduledFor: now,
            dueAt: apptDue,
            dedupeKey: `app_pending:${row.app.id}:${row.appt.appointmentDate}`,
            dispatchImmediatelyIfDue: true,
          });
          if (res.created) createdCount++;
          if (res.dispatched) dispatchedCount++;
        }
      }
    }
  }

  // ------------------------------------------------------------------
  // 5. Scan REAL Expiring Reward Redemptions & Unclaimed Eligible Rewards
  // ------------------------------------------------------------------
  if (config.enabledCategories.includes('reward_expiry')) {
    const expiryCutoff = new Date(now.getTime() + config.rewardExpiryDays * 24 * 60 * 60 * 1000);

    const redempConditions = [
      eq(rewardRedemptions.usageStatus, 'valid'),
      isNotNull(rewardRedemptions.validUntil),
      lte(rewardRedemptions.validUntil, expiryCutoff),
    ];
    if (scopeUserId) redempConditions.push(eq(rewardRedemptions.citizenUserId, scopeUserId));

    const expiringRedemptions = await db
      .select({
        redemption: rewardRedemptions,
        reward: redeemableRewards,
      })
      .from(rewardRedemptions)
      .leftJoin(redeemableRewards, eq(redeemableRewards.id, rewardRedemptions.rewardId))
      .where(and(...redempConditions));

    for (const row of expiringRedemptions) {
      const validUntil = row.redemption.validUntil ? new Date(row.redemption.validUntil) : null;
      if (!validUntil || validUntil.getTime() < now.getTime()) continue;
      const daysLeft = Math.max(0, Math.ceil((validUntil.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
      const expiryDateStr = toIstDateString(validUntil);

      const res = await createOrGetReminder({
        citizenUserId: row.redemption.citizenUserId,
        category: 'reward_expiry',
        priority: daysLeft <= 2 ? 'urgent' : 'high',
        titleEn: `Reward Pass Expiring Soon: ${row.redemption.rewardTitleSnapshot}`,
        titleKn: `ಬಹುಮಾನ ಪಾಸ್ ಅವಧಿ ಶೀಘ್ರದಲ್ಲೇ ಮುಗಿಯಲಿದೆ: ${row.reward?.titleKn || row.redemption.rewardTitleSnapshot}`,
        descriptionEn: `Your redeemed reward pass (${row.redemption.transactionId}) expires on ${expiryDateStr} (${daysLeft} day(s) remaining).`,
        descriptionKn: `ನಿಮ್ಮ ರಿಡೀಮ್ ಮಾಡಿದ ಬಹುಮಾನ ಪಾಸ್ (${row.redemption.transactionId}) ${expiryDateStr} ರಂದು ಅವಧಿ ಮುಗಿಯುತ್ತದೆ (${daysLeft} ದಿನಗಳು ಬಾಕಿ).`,
        requiredActionEn: 'Present your Digital Reward QR Receipt at a participating facility before expiry.',
        requiredActionKn: 'ಅವಧಿ ಮುಗಿಯುವ ಮೊದಲು ಭಾಗವಹಿಸುವ ಕೇಂದ್ರದಲ್ಲಿ ನಿಮ್ಮ ಡಿಜಿಟಲ್ ಬಹುಮಾನ QR ರಸೀದಿಯನ್ನು ತೋರಿಸಿ.',
        referenceType: 'redemption',
        referenceId: row.redemption.id,
        referenceCode: row.redemption.transactionId,
        targetTab: 'rewards',
        scheduledFor: now,
        dueAt: validUntil,
        dedupeKey: `reward_redemp_expiry:${row.redemption.id}:${expiryDateStr}`,
        dispatchImmediatelyIfDue: true,
      });
      if (res.created) createdCount++;
      if (res.dispatched) dispatchedCount++;
    }

    // Also remind citizens who have verified-approved civic complaints with unclaimed reward points
    const eligibleCompConditions = [eq(civicComplaints.rewardStatus, 'eligible')];
    if (scopeUserId) eligibleCompConditions.push(eq(civicComplaints.citizenUserId, scopeUserId));

    const unclaimedComplaints = await db
      .select()
      .from(civicComplaints)
      .where(and(...eligibleCompConditions));

    for (const cmp of unclaimedComplaints) {
      const claimDue = new Date(cmp.updatedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
      const res = await createOrGetReminder({
        citizenUserId: cmp.citizenUserId,
        category: 'reward_expiry',
        priority: 'normal',
        titleEn: `Unclaimed Civic Reward (+${cmp.eligibleRewardPoints} pts): ${cmp.trackingNumber}`,
        titleKn: `ಪಡೆಯದ ನಾಗರಿಕ ಬಹುಮಾನ (+${cmp.eligibleRewardPoints} ಅಂಕ): ${cmp.trackingNumber}`,
        descriptionEn: `Your verified civic complaint ${cmp.trackingNumber} earned +${cmp.eligibleRewardPoints} reward points ready to claim.`,
        descriptionKn: `ನಿಮ್ಮ ಪರಿಶೀಲಿತ ನಾಗರಿಕ ದೂರು ${cmp.trackingNumber} +${cmp.eligibleRewardPoints} ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಗಳಿಸಿದೆ.`,
        requiredActionEn: 'Open Reward Points and click Claim Reward to add points to your wallet.',
        requiredActionKn: 'ಬಹುಮಾನ ಅಂಕಗಳು ವಿಭಾಗ ತೆರೆದು ನಿಮ್ಮ ವಾಲೆಟ್‌ಗೆ ಅಂಕಗಳನ್ನು ಸೇರಿಸಲು ಬಹುಮಾನ ಪಡೆಯಿರಿ ಕ್ಲಿಕ್ ಮಾಡಿ.',
        referenceType: 'complaint',
        referenceId: cmp.id,
        referenceCode: cmp.trackingNumber,
        targetTab: 'rewards',
        scheduledFor: now,
        dueAt: claimDue,
        dedupeKey: `reward_claim_pending:${cmp.id}`,
        dispatchImmediatelyIfDue: true,
      });
      if (res.created) createdCount++;
      if (res.dispatched) dispatchedCount++;
    }
  }

  // ------------------------------------------------------------------
  // 6. Dispatch any previously scheduled `pending` reminders whose scheduledFor <= now
  // ------------------------------------------------------------------
  const duePendingConditions = [
    eq(citizenReminders.status, 'pending'),
    lte(citizenReminders.scheduledFor, now),
  ];
  if (scopeUserId) duePendingConditions.push(eq(citizenReminders.citizenUserId, scopeUserId));

  const duePending = await db
    .select()
    .from(citizenReminders)
    .where(and(...duePendingConditions));

  for (const rem of duePending) {
    await deliverReminderChannels(rem);
    dispatchedCount++;
  }

  const tomorrow = new Date(now.getTime() + config.reminderLeadHours * 60 * 60 * 1000);
  const checkedDate = toIstDateString(tomorrow);

  return {
    checkedAt: now.toISOString(),
    checkedDate,
    leadHours: config.reminderLeadHours,
    createdCount,
    processedCount: dispatchedCount + createdCount,
    dispatchedCount,
    snoozeWokenCount,
    autoResolvedCount,
    expiredCount,
  };
}

// ============================================================================
// CITIZEN REMINDER QUERIES & ACTIONS
// ============================================================================

export async function getCitizenRemindersOverview(params: {
  citizenUserId: number;
  bucket?: string;
  category?: string;
  search?: string;
  skipSync?: boolean;
}) {
  if (!params.skipSync) {
    try {
      await runReminderSchedulerSweep({ citizenUserId: params.citizenUserId, triggerSource: 'citizen_sync' });
    } catch (err) {
      console.warn('Citizen reminder sync skipped:', err instanceof Error ? err.message : err);
    }
  }

  const [allRows, preferences, messagingStatus, adminConfig] = await Promise.all([
    db
      .select()
      .from(citizenReminders)
      .where(eq(citizenReminders.citizenUserId, params.citizenUserId))
      .orderBy(desc(citizenReminders.updatedAt), desc(citizenReminders.createdAt)),
    getOrCreateCitizenReminderPreferences(params.citizenUserId),
    getDetailedSmsConfigStatus(),
    getAdminReminderConfig(),
  ]);

  const reminderIds = allRows.map((r) => r.id);
  const logs =
    reminderIds.length > 0
      ? await db
          .select()
          .from(reminderDeliveryLogs)
          .where(inArray(reminderDeliveryLogs.reminderId, reminderIds))
          .orderBy(desc(reminderDeliveryLogs.createdAt))
      : [];

  const logsByReminder = new Map<number, Array<typeof reminderDeliveryLogs.$inferSelect>>();
  for (const log of logs) {
    const list = logsByReminder.get(log.reminderId) || [];
    list.push(log);
    logsByReminder.set(log.reminderId, list);
  }

  const now = new Date();
  const enriched = allRows.map((row) => {
    const bucket = computeReminderBucket(row, now);
    return {
      ...row,
      bucket,
      isOverdue: bucket === 'overdue',
      deliveryLogs: logsByReminder.get(row.id) || [],
    };
  });

  const counts = {
    total: enriched.length,
    unread: enriched.filter((r) => !r.isRead && r.status !== 'completed' && r.status !== 'expired').length,
    today: enriched.filter((r) => r.bucket === 'today').length,
    upcoming: enriched.filter((r) => r.bucket === 'upcoming').length,
    overdue: enriched.filter((r) => r.bucket === 'overdue').length,
    completed: enriched.filter((r) => r.bucket === 'completed').length,
    history: enriched.length,
    activeBadge: enriched.filter(
      (r) => (r.bucket === 'today' || r.bucket === 'overdue') && !r.isRead
    ).length || enriched.filter((r) => r.bucket === 'overdue').length,
  };

  let filtered = enriched;
  if (params.bucket && params.bucket !== 'all' && params.bucket !== 'history') {
    filtered = filtered.filter((r) => r.bucket === params.bucket);
  }
  if (params.category && params.category !== 'all') {
    filtered = filtered.filter((r) => r.category === params.category);
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter((r) =>
      [r.titleEn, r.titleKn, r.descriptionEn, r.descriptionKn, r.referenceCode || '', r.category]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  return {
    reminders: filtered,
    counts,
    preferences,
    channelAvailability: {
      inAppConfigured: true,
      smtpConfigured: messagingStatus.smtpConfigured,
      smsConfigured: messagingStatus.smsConfigured,
      smsProvider: messagingStatus.smsProvider,
    },
    adminConfig: {
      reminderLeadHours: adminConfig.reminderLeadHours,
      enabledCategories: adminConfig.enabledCategories,
    },
  };
}

export async function performCitizenReminderAction(params: {
  citizenUserId: number;
  reminderId: number;
  action: 'mark_read' | 'mark_unread' | 'complete' | 'reopen' | 'snooze';
  snoozeMinutes?: number;
  snoozeUntil?: string;
  ipAddress?: string;
}): Promise<{ reminder: typeof citizenReminders.$inferSelect } | { error: string; status: number }> {
  const [existing] = await db
    .select()
    .from(citizenReminders)
    .where(and(eq(citizenReminders.id, params.reminderId), eq(citizenReminders.citizenUserId, params.citizenUserId)))
    .limit(1);

  if (!existing) {
    return { error: 'Reminder not found or access denied.', status: 404 };
  }

  const now = new Date();
  let updateFields: Partial<typeof citizenReminders.$inferInsert> = { updatedAt: now };

  if (params.action === 'mark_read') {
    updateFields = { ...updateFields, isRead: true, readAt: now };
  } else if (params.action === 'mark_unread') {
    updateFields = { ...updateFields, isRead: false, readAt: null };
  } else if (params.action === 'complete') {
    updateFields = {
      ...updateFields,
      status: 'completed',
      completedAt: now,
      snoozedUntil: null,
      isRead: true,
      readAt: existing.readAt || now,
    };
  } else if (params.action === 'reopen') {
    if (existing.status === 'expired') {
      return { error: 'Expired reminders cannot be reopened.', status: 400 };
    }
    updateFields = {
      ...updateFields,
      status: existing.lastNotifiedAt ? 'sent' : 'pending',
      completedAt: null,
    };
  } else if (params.action === 'snooze') {
    if (existing.status === 'completed' || existing.status === 'expired') {
      return { error: 'Completed or expired reminders cannot be snoozed.', status: 400 };
    }
    let targetDate: Date | null = null;
    if (params.snoozeUntil) {
      const d = new Date(params.snoozeUntil);
      if (!Number.isNaN(d.getTime())) targetDate = d;
    } else if (params.snoozeMinutes) {
      const mins = Math.min(7 * 24 * 60, Math.max(5, Math.round(Number(params.snoozeMinutes))));
      targetDate = new Date(now.getTime() + mins * 60 * 1000);
    }
    if (!targetDate || targetDate.getTime() <= now.getTime()) {
      return { error: 'Choose a valid future snooze time (between 5 minutes and 7 days).', status: 400 };
    }
    if (targetDate.getTime() > now.getTime() + 7 * 24 * 60 * 60 * 1000) {
      return { error: 'Reminders can be snoozed for up to 7 days maximum.', status: 400 };
    }

    updateFields = {
      ...updateFields,
      status: 'snoozed',
      snoozedUntil: targetDate,
      snoozeCount: (existing.snoozeCount || 0) + 1,
      isRead: true,
      readAt: existing.readAt || now,
    };
  }

  const [updated] = await db
    .update(citizenReminders)
    .set(updateFields)
    .where(and(eq(citizenReminders.id, existing.id), eq(citizenReminders.citizenUserId, params.citizenUserId)))
    .returning();

  await logAudit({
    actorUserId: params.citizenUserId,
    actorRole: 'citizen',
    action: `CITIZEN_REMINDER_${params.action.toUpperCase()}`,
    entityType: 'citizen_reminders',
    entityId: String(existing.id),
    previousValue: { status: existing.status, isRead: existing.isRead, snoozedUntil: existing.snoozedUntil },
    newValue: { status: updated.status, isRead: updated.isRead, snoozedUntil: updated.snoozedUntil },
    ipAddress: params.ipAddress,
  });

  emitUserReminder(params.citizenUserId, {
    event: params.action,
    reminderId: updated.id,
  });

  return { reminder: updated };
}

export async function markAllCitizenRemindersRead(citizenUserId: number, ipAddress?: string): Promise<number> {
  const now = new Date();
  const updated = await db
    .update(citizenReminders)
    .set({ isRead: true, readAt: now, updatedAt: now })
    .where(and(eq(citizenReminders.citizenUserId, citizenUserId), eq(citizenReminders.isRead, false)))
    .returning({ id: citizenReminders.id });

  if (updated.length > 0) {
    await logAudit({
      actorUserId: citizenUserId,
      actorRole: 'citizen',
      action: 'CITIZEN_REMINDERS_MARK_ALL_READ',
      entityType: 'citizen_reminders',
      details: { count: updated.length },
      ipAddress,
    });
    emitUserReminder(citizenUserId, { event: 'mark_all_read', count: updated.length });
  }
  return updated.length;
}

// ============================================================================
// ADMINISTRATOR REMINDER MONITORING, LOGS & RETRY
// ============================================================================

export async function getAdminRemindersOverview(params: {
  status?: string;
  category?: string;
  channel?: string;
  deliveryStatus?: string;
  search?: string;
  limit?: number;
}) {
  const limit = Math.min(200, Math.max(10, Number(params.limit) || 100));

  const [allReminders, allLogs, config, messagingStatus] = await Promise.all([
    db
      .select({
        reminder: citizenReminders,
        citizenName: users.fullName,
        citizenEmail: users.email,
        citizenMobile: users.mobile,
      })
      .from(citizenReminders)
      .innerJoin(users, eq(users.id, citizenReminders.citizenUserId))
      .orderBy(desc(citizenReminders.updatedAt), desc(citizenReminders.createdAt))
      .limit(500),
    db
      .select({
        log: reminderDeliveryLogs,
        reminderTitleEn: citizenReminders.titleEn,
        reminderCategory: citizenReminders.category,
        referenceCode: citizenReminders.referenceCode,
        citizenName: users.fullName,
        citizenEmail: users.email,
        citizenMobile: users.mobile,
      })
      .from(reminderDeliveryLogs)
      .innerJoin(citizenReminders, eq(citizenReminders.id, reminderDeliveryLogs.reminderId))
      .innerJoin(users, eq(users.id, reminderDeliveryLogs.citizenUserId))
      .orderBy(desc(reminderDeliveryLogs.createdAt))
      .limit(300),
    getAdminReminderConfig(),
    getDetailedSmsConfigStatus(),
  ]);

  const now = new Date();
  const enrichedReminders = allReminders.map((row) => {
    const bucket = computeReminderBucket(row.reminder, now);
    return {
      ...row.reminder,
      bucket,
      isOverdue: bucket === 'overdue',
      citizenName: row.citizenName,
      citizenEmail: row.citizenEmail,
      citizenMobileMasked: maskIndianMobile(row.citizenMobile),
    };
  });

  const stats = {
    total: enrichedReminders.length,
    today: enrichedReminders.filter((r) => r.bucket === 'today').length,
    upcoming: enrichedReminders.filter((r) => r.bucket === 'upcoming').length,
    overdue: enrichedReminders.filter((r) => r.bucket === 'overdue').length,
    completed: enrichedReminders.filter((r) => r.status === 'completed').length,
    snoozed: enrichedReminders.filter((r) => r.status === 'snoozed').length,
    expired: enrichedReminders.filter((r) => r.status === 'expired').length,
    deliveriesTotal: allLogs.length,
    deliveriesSuccessful: allLogs.filter((l) => l.log.status === 'delivered' || l.log.status === 'submitted').length,
    deliveriesPending: allLogs.filter((l) => l.log.status === 'pending').length,
    deliveriesFailed: allLogs.filter((l) => l.log.status === 'failed').length,
    deliveriesNotConfigured: allLogs.filter((l) => l.log.status === 'not_configured').length,
    deliveriesOptedOut: allLogs.filter((l) => l.log.status === 'opted_out').length,
  };

  let filteredReminders = enrichedReminders;
  if (params.status && params.status !== 'all') {
    if (params.status === 'overdue') {
      filteredReminders = filteredReminders.filter((r) => r.bucket === 'overdue');
    } else if (params.status === 'today') {
      filteredReminders = filteredReminders.filter((r) => r.bucket === 'today');
    } else if (params.status === 'upcoming') {
      filteredReminders = filteredReminders.filter((r) => r.bucket === 'upcoming');
    } else {
      filteredReminders = filteredReminders.filter((r) => r.status === params.status);
    }
  }
  if (params.category && params.category !== 'all') {
    filteredReminders = filteredReminders.filter((r) => r.category === params.category);
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    filteredReminders = filteredReminders.filter((r) =>
      [r.titleEn, r.referenceCode || '', r.citizenName, r.citizenEmail, r.category]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  let filteredLogs = allLogs.map((row) => ({
    ...row.log,
    reminderTitleEn: row.reminderTitleEn,
    reminderCategory: row.reminderCategory,
    referenceCode: row.referenceCode,
    citizenName: row.citizenName,
    citizenEmail: row.citizenEmail,
    citizenMobileMasked: maskIndianMobile(row.citizenMobile),
  }));

  if (params.channel && params.channel !== 'all') {
    filteredLogs = filteredLogs.filter((l) => l.channel === params.channel);
  }
  if (params.deliveryStatus && params.deliveryStatus !== 'all') {
    filteredLogs = filteredLogs.filter((l) => l.status === params.deliveryStatus);
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    filteredLogs = filteredLogs.filter((l) =>
      [l.reminderTitleEn, l.referenceCode || '', l.citizenName, l.citizenEmail, l.detail || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  return {
    stats,
    config,
    channelStatus: {
      inAppConfigured: true,
      smtpConfigured: messagingStatus.smtpConfigured,
      smtpHost: messagingStatus.smtpHost,
      smsConfigured: messagingStatus.smsConfigured,
      smsProvider: messagingStatus.smsProvider,
    },
    reminders: filteredReminders.slice(0, limit),
    deliveryLogs: filteredLogs.slice(0, limit),
  };
}

export async function retryReminderDeliveryLog(params: {
  logId: number;
  actorUserId: number;
  ipAddress?: string;
}): Promise<
  | { log: typeof reminderDeliveryLogs.$inferSelect; status: string; detail: string }
  | { error: string; status: number }
> {
  const [row] = await db
    .select({
      log: reminderDeliveryLogs,
      reminder: citizenReminders,
      citizen: users,
    })
    .from(reminderDeliveryLogs)
    .innerJoin(citizenReminders, eq(citizenReminders.id, reminderDeliveryLogs.reminderId))
    .innerJoin(users, eq(users.id, reminderDeliveryLogs.citizenUserId))
    .where(eq(reminderDeliveryLogs.id, params.logId))
    .limit(1);

  if (!row) {
    return { error: 'Delivery log record not found.', status: 404 };
  }

  if (row.log.status === 'delivered' || row.log.status === 'submitted') {
    return { error: 'This notification was already delivered/submitted. Duplicate retry blocked.', status: 409 };
  }

  let nextStatus: string = 'failed';
  let detail = '';
  let providerName: string | null = row.log.providerName;
  let providerMessageId: string | null = null;

  if (row.log.channel === 'email') {
    if (!row.citizen.email) {
      nextStatus = 'failed';
      detail = 'Citizen email address not registered.';
    } else {
      const emailRes = getUnavailableEmailChannelResult();
      nextStatus = emailRes.status;
      detail = emailRes.detail;
      providerName = null;
      providerMessageId = null;
      await db
        .update(citizenReminders)
        .set({ emailStatus: nextStatus, updatedAt: new Date() })
        .where(eq(citizenReminders.id, row.reminder.id));
    }
  } else if (row.log.channel === 'sms') {
    const [prof] = await db
      .select({ smsConsent: citizenProfiles.smsConsent })
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, row.citizen.id))
      .limit(1);

    if (prof && prof.smsConsent === false) {
      nextStatus = 'opted_out';
      detail = 'Citizen has opted out of SMS notifications.';
    } else if (!row.citizen.mobile) {
      nextStatus = 'failed';
      detail = 'Citizen mobile number not registered.';
    } else {
      const smsText = `KA Municipal Queue Reminder: ${row.reminder.titleEn}. ${row.reminder.descriptionEn}`.slice(0, 320);
      const smsRes = await sendSmsViaGateway(row.citizen.mobile, smsText);
      nextStatus = smsRes.status;
      detail = smsRes.detail;
      providerName = smsRes.provider;
      providerMessageId = smsRes.requestId || null;
      await db
        .update(citizenReminders)
        .set({ smsStatus: nextStatus, updatedAt: new Date() })
        .where(eq(citizenReminders.id, row.reminder.id));
    }
  } else {
    await createInAppNotification({
      userId: row.citizen.id,
      title: row.reminder.titleEn,
      message: `${row.reminder.descriptionEn} Action: ${row.reminder.requiredActionEn}`,
      type: 'reminder',
      dedupeKey: `rem:${row.reminder.id}:retry:${Date.now()}`,
    });
    nextStatus = 'delivered';
    detail = 'Re-delivered to Citizen Dashboard notification centre';
    providerName = 'portal_in_app';
    await db
      .update(citizenReminders)
      .set({ inAppStatus: 'delivered', updatedAt: new Date() })
      .where(eq(citizenReminders.id, row.reminder.id));
  }

  const [newLog] = await db
    .insert(reminderDeliveryLogs)
    .values({
      reminderId: row.reminder.id,
      citizenUserId: row.citizen.id,
      notificationId: row.log.notificationId,
      channel: row.log.channel,
      status: nextStatus,
      providerName,
      providerMessageId,
      detail,
      attemptNumber: (row.log.attemptNumber || 1) + 1,
    })
    .returning();

  await logAudit({
    actorUserId: params.actorUserId,
    actorRole: 'admin',
    action: 'REMINDER_DELIVERY_RETRIED',
    entityType: 'reminder_delivery_logs',
    entityId: String(newLog.id),
    details: {
      originalLogId: row.log.id,
      reminderId: row.reminder.id,
      channel: row.log.channel,
      resultStatus: nextStatus,
    },
    ipAddress: params.ipAddress,
  });

  return { log: newLog, status: nextStatus, detail };
}
