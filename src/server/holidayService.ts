import { and, asc, desc, eq, gte, inArray, isNull, ne, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appointments,
  citizenReminders,
  departments,
  districts,
  employeeProfiles,
  municipalOffices,
  notifications,
  officeHolidays,
  officeSchedules,
  roles,
  services,
  systemSettings,
  taluks,
  tokens,
  users,
} from '../db/schema.ts';
import { fetchEmployeeDepartmentMap } from './applicationAssignmentService.ts';
import { type AuthenticatedUser, getOfficerAssignedDepartmentIds, logAudit } from './auth.ts';
import { createInAppNotification } from './notifications.ts';
import { toIstDateString } from './reminderService.ts';
import { emitHolidaysUpdated, emitUserNotification, emitUserReminder } from './socket.ts';

export class HolidayServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, message: string, code = 'HOLIDAY_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface UpsertHolidayPayload {
  holidayDate?: string;
  title?: string;
  titleKn?: string | null;
  descriptionEn?: string | null;
  descriptionKn?: string | null;
  isStatewide?: boolean;
  officeId?: number | null;
  isOfficeClosed?: boolean;
}

export interface EnrichedHolidayDto {
  id: number;
  officeId: number | null;
  officeNameEn: string | null;
  officeNameKn: string | null;
  districtNameEn: string | null;
  districtNameKn: string | null;
  talukNameEn: string | null;
  talukNameKn: string | null;
  holidayDate: string;
  dayOfWeekEn: string;
  dayOfWeekKn: string;
  title: string;
  titleKn: string;
  descriptionEn: string;
  descriptionKn: string;
  isStatewide: boolean;
  isOfficeClosed: boolean;
  isUpcoming: boolean;
  isToday: boolean;
  daysUntil: number;
  createdAt: Date;
  updatedAt: Date;
}

const KNOWN_HOLIDAY_TRANSLATIONS: Record<
  string,
  { titleKn: string; descriptionEn: string; descriptionKn: string }
> = {
  'republic day': {
    titleKn: 'ಗಣರಾಜ್ಯೋತ್ಸವ',
    descriptionEn: 'National public holiday across Karnataka. Municipal office counters remain closed.',
    descriptionKn: 'ಕರ್ನಾಟಕದಾದ್ಯಂತ ರಾಷ್ಟ್ರೀಯ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಪೌರ ಕಚೇರಿ ಕೌಂಟರ್‌ಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  },
  'independence day': {
    titleKn: 'ಸ್ವಾತಂತ್ರ್ಯ ದಿನಾಚರಣೆ',
    descriptionEn: 'National public holiday across Karnataka. Municipal office counters remain closed.',
    descriptionKn: 'ಕರ್ನಾಟಕದಾದ್ಯಂತ ರಾಷ್ಟ್ರೀಯ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಪೌರ ಕಚೇರಿ ಕೌಂಟರ್‌ಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  },
  'gandhi jayanti': {
    titleKn: 'ಗಾಂಧಿ ಜಯಂತಿ',
    descriptionEn: 'Statewide public holiday in observance of Mahatma Gandhi Jayanti. Municipal offices remain closed.',
    descriptionKn: 'ಮಹಾತ್ಮ ಗಾಂಧಿ ಜಯಂತಿ ಪ್ರಯುಕ್ತ ರಾಜ್ಯವ್ಯಾಪಿ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಪೌರ ಕಚೇರಿಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  },
  'karnataka rajyotsava': {
    titleKn: 'ಕರ್ನಾಟಕ ರಾಜ್ಯೋತ್ಸವ',
    descriptionEn: 'Karnataka State Formation Day public holiday. All Karnataka municipal offices remain closed.',
    descriptionKn: 'ಕರ್ನಾಟಕ ರಾಜ್ಯೋತ್ಸವ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಕರ್ನಾಟಕದ ಎಲ್ಲಾ ಪೌರ ಕಚೇರಿಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  },
  'christmas day': {
    titleKn: 'ಕ್ರಿಸ್‌ಮಸ್',
    descriptionEn: 'Karnataka Government public holiday. Municipal office counters remain closed.',
    descriptionKn: 'ಕರ್ನಾಟಕ ಸರ್ಕಾರದ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಪೌರ ಕಚೇರಿ ಕೌಂಟರ್‌ಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  },
  christmas: {
    titleKn: 'ಕ್ರಿಸ್‌ಮಸ್',
    descriptionEn: 'Karnataka Government public holiday. Municipal office counters remain closed.',
    descriptionKn: 'ಕರ್ನಾಟಕ ಸರ್ಕಾರದ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಪೌರ ಕಚೇರಿ ಕೌಂಟರ್‌ಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  },
  ugadi: {
    titleKn: 'ಯುಗಾದಿ',
    descriptionEn: 'Karnataka State public holiday for Ugadi festival. Municipal offices remain closed.',
    descriptionKn: 'ಯುಗಾದಿ ಹಬ್ಬದ ಪ್ರಯುಕ್ತ ರಾಜ್ಯ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಪೌರ ಕಚೇರಿಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  },
  dasara: {
    titleKn: 'ದಸರಾ / ವಿಜಯದಶಮಿ',
    descriptionEn: 'Karnataka State public holiday for Dasara. Municipal offices remain closed.',
    descriptionKn: 'ದಸರಾ ಪ್ರಯುಕ್ತ ರಾಜ್ಯ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಪೌರ ಕಚೇರಿಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  },
  deepavali: {
    titleKn: 'ದೀಪಾವಳಿ',
    descriptionEn: 'Karnataka State public holiday for Deepavali. Municipal offices remain closed.',
    descriptionKn: 'ದೀಪಾವಳಿ ಪ್ರಯುಕ್ತ ರಾಜ್ಯ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಪೌರ ಕಚೇರಿಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  },
};

const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_KN = ['ಭಾನುವಾರ', 'ಸೋಮವಾರ', 'ಮಂಗಳವಾರ', 'ಬುಧವಾರ', 'ಗುರವಾರ', 'ಶುಕ್ರವಾರ', 'ಶನಿವಾರ'];

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function assertAdminRole(actor: AuthenticatedUser) {
  if (actor.role !== 'admin') {
    throw new HolidayServiceError(
      403,
      'Access denied. Only Administrators are permitted to add, edit, or delete public holidays.',
      'ADMIN_ONLY_HOLIDAY_MANAGEMENT'
    );
  }
}

function parseValidDate(dateStr: string): Date {
  if (!DATE_REGEX.test(dateStr)) {
    throw new HolidayServiceError(400, 'Holiday date must be in YYYY-MM-DD format.', 'INVALID_HOLIDAY_DATE');
  }
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dateStr) {
    throw new HolidayServiceError(400, 'Invalid calendar date for public holiday.', 'INVALID_HOLIDAY_DATE');
  }
  return d;
}

function computeDateMeta(holidayDate: string, todayIst: string) {
  const target = new Date(`${holidayDate}T00:00:00Z`);
  const today = new Date(`${todayIst}T00:00:00Z`);
  const dayIdx = Number.isNaN(target.getTime()) ? 0 : target.getUTCDay();
  const daysUntil = Number.isNaN(target.getTime())
    ? 0
    : Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
  return {
    dayOfWeekEn: DAYS_EN[dayIdx] || 'Day',
    dayOfWeekKn: DAYS_KN[dayIdx] || 'ದಿನ',
    daysUntil,
    isToday: daysUntil === 0,
    isUpcoming: daysUntil >= 0,
  };
}

function enrichHolidayRow(
  row: {
    holiday: typeof officeHolidays.$inferSelect;
    officeNameEn: string | null;
    officeNameKn: string | null;
    districtNameEn: string | null;
    districtNameKn: string | null;
    talukNameEn: string | null;
    talukNameKn: string | null;
  },
  todayIst: string
): EnrichedHolidayDto {
  const h = row.holiday;
  const known = KNOWN_HOLIDAY_TRANSLATIONS[h.title.trim().toLowerCase()];
  const meta = computeDateMeta(h.holidayDate, todayIst);

  const defaultDescEn = h.isStatewide
    ? h.isOfficeClosed
      ? 'Karnataka State Public Holiday. All municipal offices and counter services remain closed.'
      : 'Karnataka State Holiday with limited municipal services.'
    : h.isOfficeClosed
      ? `Declared local holiday for ${row.officeNameEn || 'the selected municipal office'}. In-person counters remain closed.`
      : `Special schedule notice for ${row.officeNameEn || 'the selected municipal office'}.`;

  const defaultDescKn = h.isStatewide
    ? h.isOfficeClosed
      ? 'ಕರ್ನಾಟಕ ರಾಜ್ಯ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ. ಎಲ್ಲಾ ಪೌರ ಕಚೇರಿಗಳು ಮತ್ತು ಕೌಂಟರ್ ಸೇವೆಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.'
      : 'ಸೀಮಿತ ಪೌರ ಸೇವೆಗಳೊಂದಿಗೆ ಕರ್ನಾಟಕ ರಾಜ್ಯ ರಜಾದಿನ.'
    : h.isOfficeClosed
      ? `${row.officeNameKn || row.officeNameEn || 'ಆಯ್ಕೆಮಾಡಿದ ಪೌರ ಕಚೇರಿ'} ಗೆ ಘೋಷಿತ ಸ್ಥಳೀಯ ರಜಾದಿನ. ನೇರ ಕೌಂಟರ್ ಸೇವೆಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.`
      : `${row.officeNameKn || row.officeNameEn || 'ಆಯ್ಕೆಮಾಡಿದ ಪೌರ ಕಚೇರಿ'} ಗಾಗಿ ವಿಶೇಷ ವೇಳಾಪಟ್ಟಿ ಸೂಚನೆ.`;

  return {
    id: h.id,
    officeId: h.officeId,
    officeNameEn: row.officeNameEn,
    officeNameKn: row.officeNameKn,
    districtNameEn: row.districtNameEn,
    districtNameKn: row.districtNameKn,
    talukNameEn: row.talukNameEn,
    talukNameKn: row.talukNameKn,
    holidayDate: h.holidayDate,
    dayOfWeekEn: meta.dayOfWeekEn,
    dayOfWeekKn: meta.dayOfWeekKn,
    title: h.title,
    titleKn: (h.titleKn && h.titleKn.trim()) || known?.titleKn || h.title,
    descriptionEn: (h.descriptionEn && h.descriptionEn.trim()) || known?.descriptionEn || defaultDescEn,
    descriptionKn: (h.descriptionKn && h.descriptionKn.trim()) || known?.descriptionKn || defaultDescKn,
    isStatewide: h.isStatewide,
    isOfficeClosed: h.isOfficeClosed,
    isUpcoming: meta.isUpcoming,
    isToday: meta.isToday,
    daysUntil: meta.daysUntil,
    createdAt: h.createdAt,
    updatedAt: h.updatedAt,
  };
}

export async function listEnrichedHolidays(params?: {
  officeId?: number | null;
  includePast?: boolean;
}): Promise<EnrichedHolidayDto[]> {
  const todayIst = toIstDateString(new Date());
  const conditions = [];

  if (params?.officeId) {
    conditions.push(or(eq(officeHolidays.isStatewide, true), isNull(officeHolidays.officeId), eq(officeHolidays.officeId, params.officeId)));
  }
  if (params?.includePast === false) {
    conditions.push(gte(officeHolidays.holidayDate, todayIst));
  }

  const rows = await db
    .select({
      holiday: officeHolidays,
      officeNameEn: municipalOffices.nameEn,
      officeNameKn: municipalOffices.nameKn,
      districtNameEn: districts.nameEn,
      districtNameKn: districts.nameKn,
      talukNameEn: taluks.nameEn,
      talukNameKn: taluks.nameKn,
    })
    .from(officeHolidays)
    .leftJoin(municipalOffices, eq(officeHolidays.officeId, municipalOffices.id))
    .leftJoin(districts, eq(municipalOffices.districtId, districts.id))
    .leftJoin(taluks, eq(municipalOffices.talukId, taluks.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(officeHolidays.holidayDate), asc(officeHolidays.id));

  return rows.map((r) => enrichHolidayRow(r, todayIst));
}

async function getHolidayPolicyFlags() {
  const settings = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(
      inArray(systemSettings.key, ['enforce_holiday_restrictions', 'enforce_holiday_blocks'])
    );
  const map = new Map(settings.map((s) => [s.key, s.value]));
  const enforceHolidayRestrictions =
    map.get('enforce_holiday_restrictions') !== 'false' &&
    map.get('enforce_holiday_blocks') !== 'false';
  return { enforceHolidayRestrictions };
}

function holidayAppliesToOffice(holiday: { isStatewide: boolean; officeId: number | null }, officeId: number) {
  return holiday.isStatewide || holiday.officeId === null || holiday.officeId === officeId;
}

/**
 * Dispatches automatic bilingual notifications & citizen reminders when an Admin adds, edits, or deletes a holiday.
 * Strictly NEVER cancels existing citizen appointments — only notifies and guides to the existing reschedule option.
 */
async function dispatchHolidayChangeNotifications(params: {
  action: 'created' | 'updated' | 'deleted';
  holiday: EnrichedHolidayDto;
}) {
  const { action, holiday } = params;
  const todayIst = toIstDateString(new Date());

  // Only trigger live alerts for today or future dates
  if (holiday.holidayDate < todayIst) {
    return { notifiedCitizens: 0, affectedAppointmentsCount: 0, notifiedOfficers: 0 };
  }

  // 1. Find active citizen appointments affected by this holiday (NEVER cancel them!)
  const activeApptStatuses = ['booked', 'confirmed', 'rescheduled'];
  const apptConditions = [
    eq(appointments.appointmentDate, holiday.holidayDate),
    inArray(appointments.status, activeApptStatuses),
  ];
  if (!holiday.isStatewide && holiday.officeId) {
    apptConditions.push(eq(appointments.officeId, holiday.officeId));
  }

  const affectedAppts = await db
    .select({
      id: appointments.id,
      appointmentCode: appointments.appointmentCode,
      citizenUserId: appointments.citizenUserId,
      officeId: appointments.officeId,
      officeNameEn: municipalOffices.nameEn,
      officeNameKn: municipalOffices.nameKn,
      serviceNameEn: services.nameEn,
      serviceNameKn: services.nameKn,
      citizenLang: users.languagePref,
    })
    .from(appointments)
    .innerJoin(municipalOffices, eq(appointments.officeId, municipalOffices.id))
    .innerJoin(services, eq(appointments.serviceId, services.id))
    .innerJoin(users, eq(appointments.citizenUserId, users.id))
    .where(and(...apptConditions));

  const affectedCitizenIds = new Set<number>();

  for (const appt of affectedAppts) {
    affectedCitizenIds.add(appt.citizenUserId);
    const isKn = appt.citizenLang === 'kn';
    const titleEn =
      action === 'deleted'
        ? `Public Holiday Removed on ${holiday.holidayDate}`
        : `Appointment Affected by Public Holiday: ${holiday.title}`;
    const titleKn =
      action === 'deleted'
        ? `${holiday.holidayDate} ರಂದು ಸಾರ್ವಜನಿಕ ರಜೆ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ`
        : `ಸಾರ್ವಜನಿಕ ರಜಾದಿನದಿಂದ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಪ್ರಭಾವಿತವಾಗಿದೆ: ${holiday.titleKn}`;

    const messageEn =
      action === 'deleted'
        ? `The holiday "${holiday.title}" on ${holiday.holidayDate} has been removed. Your appointment ${appt.appointmentCode} at ${appt.officeNameEn} remains active.`
        : `${appt.officeNameEn} is closed on ${holiday.holidayDate} (${holiday.dayOfWeekEn}) for ${holiday.title}. Your appointment ${appt.appointmentCode} (${appt.serviceNameEn}) has not been cancelled — please reschedule to a working day.`;

    const messageKn =
      action === 'deleted'
        ? `${holiday.holidayDate} ರಂದು "${holiday.titleKn}" ರಜೆಯನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ. ${appt.officeNameKn} ನಲ್ಲಿ ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ${appt.appointmentCode} ಸಕ್ರಿಯವಾಗಿದೆ.`
        : `${holiday.titleKn} ಪ್ರಯುಕ್ತ ${holiday.holidayDate} (${holiday.dayOfWeekKn}) ರಂದು ${appt.officeNameKn} ಮುಚ್ಚಿರುತ್ತದೆ. ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ${appt.appointmentCode} (${appt.serviceNameKn}) ರದ್ದುಗೊಂಡಿಲ್ಲ — ದಯವಿಟ್ಟು ಕಾರ್ಯದಿನಕ್ಕೆ ಮರುನಿಗದಿಪಡಿಸಿ.`;

    const notif = await createInAppNotification({
      userId: appt.citizenUserId,
      title: isKn ? titleKn : titleEn,
      message: isKn ? messageKn : messageEn,
      type: 'reminder',
    });
    emitUserNotification(appt.citizenUserId, {
      id: notif.id,
      title: notif.title,
      message: notif.message,
      type: notif.type,
      createdAt: notif.createdAt,
    });

    // Integrate with existing Citizen Reminders system for affected appointments (deduped)
    if (action !== 'deleted' && holiday.isOfficeClosed) {
      const dedupeKey = `holiday_affected:${holiday.id}:appt:${appt.id}`;
      const [existingRem] = await db
        .select({ id: citizenReminders.id })
        .from(citizenReminders)
        .where(eq(citizenReminders.dedupeKey, dedupeKey))
        .limit(1);

      const now = new Date();
      const dueAt = new Date(`${holiday.holidayDate}T04:30:00.000Z`);
      if (existingRem) {
        await db
          .update(citizenReminders)
          .set({
            titleEn,
            titleKn,
            descriptionEn: messageEn,
            descriptionKn: messageKn,
            requiredActionEn: 'Reschedule Appointment to a Working Day',
            requiredActionKn: 'ಕಾರ್ಯದಿನಕ್ಕೆ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮರುನಿಗದಿಪಡಿಸಿ',
            dueAt,
            priority: 'high',
            status: 'sent',
            isRead: false,
            lastNotifiedAt: now,
            inAppStatus: 'delivered',
            updatedAt: now,
          })
          .where(eq(citizenReminders.id, existingRem.id));
      } else {
        await db.insert(citizenReminders).values({
          citizenUserId: appt.citizenUserId,
          category: 'appointment_change',
          priority: 'high',
          status: 'sent',
          titleEn,
          titleKn,
          descriptionEn: messageEn,
          descriptionKn: messageKn,
          requiredActionEn: 'Reschedule Appointment to a Working Day',
          requiredActionKn: 'ಕಾರ್ಯದಿನಕ್ಕೆ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮರುನಿಗದಿಪಡಿಸಿ',
          referenceType: 'appointment',
          referenceId: appt.id,
          referenceCode: appt.appointmentCode,
          targetTab: 'my_appointments',
          dueAt,
          scheduledFor: now,
          lastNotifiedAt: now,
          inAppStatus: 'delivered',
          dedupeKey,
        });
      }
      emitUserReminder(appt.citizenUserId, {
        reason: 'holiday_appointment_affected',
        appointmentId: appt.id,
        holidayId: holiday.id,
      });
    }
  }

  // 2. Notify Municipal Officers assigned to applicable offices
  const officerWhere = holiday.isStatewide || !holiday.officeId
    ? eq(employeeProfiles.isActive, true)
    : and(eq(employeeProfiles.isActive, true), eq(employeeProfiles.officeId, holiday.officeId));

  const targetOfficers = await db
    .select({
      userId: users.id,
      lang: users.languagePref,
      officeId: employeeProfiles.officeId,
    })
    .from(employeeProfiles)
    .innerJoin(users, eq(employeeProfiles.userId, users.id))
    .where(officerWhere);

  const affectedByOffice = new Map<number, number>();
  for (const a of affectedAppts) {
    affectedByOffice.set(a.officeId, (affectedByOffice.get(a.officeId) || 0) + 1);
  }

  for (const off of targetOfficers) {
    const isKn = off.lang === 'kn';
    const officeAffectedCount = affectedByOffice.get(off.officeId) || 0;
    const titleEn =
      action === 'deleted'
        ? `Public Holiday Removed: ${holiday.title}`
        : action === 'updated'
          ? `Public Holiday Updated: ${holiday.title}`
          : `New Public Holiday Declared: ${holiday.title}`;
    const titleKn =
      action === 'deleted'
        ? `ಸಾರ್ವಜನಿಕ ರಜೆ ತೆಗೆದುಹಾಕಲಾಗಿದೆ: ${holiday.titleKn}`
        : action === 'updated'
          ? `ಸಾರ್ವಜನಿಕ ರಜೆ ನವೀಕರಿಸಲಾಗಿದೆ: ${holiday.titleKn}`
          : `ಹೊಸ ಸಾರ್ವಜನಿಕ ರಜೆ ಘೋಷಿಸಲಾಗಿದೆ: ${holiday.titleKn}`;

    const affectedNoteEn =
      officeAffectedCount > 0
        ? ` ${officeAffectedCount} booked appointment(s) at your office are impacted.`
        : '';
    const affectedNoteKn =
      officeAffectedCount > 0
        ? ` ನಿಮ್ಮ ಕಚೇರಿಯಲ್ಲಿ ${officeAffectedCount} ಬುಕ್ ಮಾಡಿದ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಪ್ರಭಾವಿತವಾಗಿವೆ.`
        : '';

    const messageEn =
      action === 'deleted'
        ? `Administrator removed the holiday "${holiday.title}" (${holiday.holidayDate}). Office schedule restored.`
        : `${holiday.holidayDate} (${holiday.dayOfWeekEn}) — ${holiday.title}. ${
            holiday.isOfficeClosed ? 'Municipal office closed.' : 'Special holiday schedule applies.'
          }${affectedNoteEn}`;
    const messageKn =
      action === 'deleted'
        ? `ಆಡಳಿತಾಧಿಕಾರಿಗಳು "${holiday.titleKn}" (${holiday.holidayDate}) ರಜೆಯನ್ನು ತೆಗೆದುಹಾಕಿದ್ದಾರೆ. ಕಚೇರಿ ವೇಳಾಪಟ್ಟಿ ಮರುಸ್ಥಾಪಿಸಲಾಗಿದೆ.`
        : `${holiday.holidayDate} (${holiday.dayOfWeekKn}) — ${holiday.titleKn}. ${
            holiday.isOfficeClosed ? 'ಪೌರ ಕಚೇರಿ ಮುಚ್ಚಿರುತ್ತದೆ.' : 'ವಿಶೇಷ ರಜಾ ವೇಳಾಪಟ್ಟಿ ಅನ್ವಯಿಸುತ್ತದೆ.'
          }${affectedNoteKn}`;

    const notif = await createInAppNotification({
      userId: off.userId,
      title: isKn ? titleKn : titleEn,
      message: isKn ? messageKn : messageEn,
      type: 'system',
    });
    emitUserNotification(off.userId, {
      id: notif.id,
      title: notif.title,
      message: notif.message,
      type: notif.type,
      createdAt: notif.createdAt,
    });
  }

  // 3. Notify active Citizens for upcoming holiday announcements (capped reasonably, excluding already-notified affected citizens)
  let generalNotifiedCitizens = 0;
  if (action !== 'deleted' && holiday.daysUntil >= 0 && holiday.daysUntil <= 30) {
    const citizenRows = await db
      .select({ id: users.id, lang: users.languagePref })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(and(eq(roles.name, 'citizen'), eq(users.status, 'active')))
      .limit(200);

    for (const c of citizenRows) {
      if (affectedCitizenIds.has(c.id)) continue;
      const isKn = c.lang === 'kn';
      const scopeEn = holiday.isStatewide
        ? 'All Karnataka municipal offices'
        : holiday.officeNameEn || 'Selected municipal office';
      const scopeKn = holiday.isStatewide
        ? 'ಕರ್ನಾಟಕದ ಎಲ್ಲಾ ಪೌರ ಕಚೇರಿಗಳು'
        : holiday.officeNameKn || holiday.officeNameEn || 'ಆಯ್ಕೆಮಾಡಿದ ಪೌರ ಕಚೇರಿ';

      const notif = await createInAppNotification({
        userId: c.id,
        title: isKn
          ? `ಮುಂಬರುವ ಸಾರ್ವಜನಿಕ ರಜೆ: ${holiday.titleKn} (${holiday.holidayDate})`
          : `Upcoming Public Holiday: ${holiday.title} (${holiday.holidayDate})`,
        message: isKn
          ? `${holiday.holidayDate} (${holiday.dayOfWeekKn}) ರಂದು ${scopeKn} ${
              holiday.isOfficeClosed ? 'ಮುಚ್ಚಿರುತ್ತದೆ' : 'ವಿಶೇಷ ವೇಳಾಪಟ್ಟಿಯಲ್ಲಿ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ'
            }. ${holiday.descriptionKn}`
          : `${scopeEn} will be ${
              holiday.isOfficeClosed ? 'closed' : 'operating on holiday schedule'
            } on ${holiday.holidayDate} (${holiday.dayOfWeekEn}). ${holiday.descriptionEn}`,
        type: 'system',
      });
      emitUserNotification(c.id, {
        id: notif.id,
        title: notif.title,
        message: notif.message,
        type: notif.type,
        createdAt: notif.createdAt,
      });
      generalNotifiedCitizens += 1;
    }
  }

  return {
    notifiedCitizens: affectedCitizenIds.size + generalNotifiedCitizens,
    affectedAppointmentsCount: affectedAppts.length,
    notifiedOfficers: targetOfficers.length,
  };
}

// =========================================================================
// 1. STRICT ADMINISTRATOR-ONLY HOLIDAY CRUD (Add / Edit / Delete)
// =========================================================================

export async function createAdminHoliday(params: {
  actor: AuthenticatedUser;
  payload: UpsertHolidayPayload;
  ipAddress?: string;
}) {
  assertAdminRole(params.actor);

  const holidayDate = String(params.payload.holidayDate || '').trim();
  const title = String(params.payload.title || '').trim();
  if (!holidayDate || !title) {
    throw new HolidayServiceError(400, 'Holiday date and title are required.', 'MISSING_FIELDS');
  }
  if (title.length < 2 || title.length > 160) {
    throw new HolidayServiceError(400, 'Holiday title must be between 2 and 160 characters.', 'INVALID_TITLE');
  }
  parseValidDate(holidayDate);

  const isStatewide =
    params.payload.isStatewide !== undefined
      ? Boolean(params.payload.isStatewide)
      : !params.payload.officeId;

  let resolvedOfficeId: number | null = null;
  if (!isStatewide) {
    const parsedOfficeId = Number(params.payload.officeId);
    if (!Number.isInteger(parsedOfficeId) || parsedOfficeId <= 0) {
      throw new HolidayServiceError(
        400,
        'Please select a valid Municipal Office for an office-specific holiday.',
        'INVALID_OFFICE'
      );
    }
    const [officeExists] = await db
      .select({ id: municipalOffices.id })
      .from(municipalOffices)
      .where(eq(municipalOffices.id, parsedOfficeId))
      .limit(1);
    if (!officeExists) {
      throw new HolidayServiceError(404, 'Selected Municipal Office was not found.', 'OFFICE_NOT_FOUND');
    }
    resolvedOfficeId = officeExists.id;
  }

  const titleKn = params.payload.titleKn ? String(params.payload.titleKn).trim().slice(0, 180) : null;
  const descriptionEn = params.payload.descriptionEn
    ? String(params.payload.descriptionEn).trim().slice(0, 600)
    : null;
  const descriptionKn = params.payload.descriptionKn
    ? String(params.payload.descriptionKn).trim().slice(0, 600)
    : null;
  const isOfficeClosed =
    params.payload.isOfficeClosed !== undefined ? Boolean(params.payload.isOfficeClosed) : true;

  const [created] = await db
    .insert(officeHolidays)
    .values({
      officeId: isStatewide ? null : resolvedOfficeId,
      holidayDate,
      title,
      titleKn,
      descriptionEn,
      descriptionKn,
      isStatewide,
      isOfficeClosed,
      updatedAt: new Date(),
    })
    .returning();

  const allEnriched = await listEnrichedHolidays();
  const enriched = allEnriched.find((h) => h.id === created.id)!;

  await logAudit({
    actorUserId: params.actor.id,
    actorRole: params.actor.role,
    action: 'HOLIDAY_CREATED',
    entityType: 'office_holidays',
    entityId: created.id,
    newValue: {
      holidayDate: created.holidayDate,
      title: created.title,
      titleKn: created.titleKn,
      descriptionEn: created.descriptionEn,
      descriptionKn: created.descriptionKn,
      isStatewide: created.isStatewide,
      officeId: created.officeId,
      isOfficeClosed: created.isOfficeClosed,
    },
    ipAddress: params.ipAddress,
  });

  const notificationSummary = await dispatchHolidayChangeNotifications({
    action: 'created',
    holiday: enriched,
  });

  emitHolidaysUpdated({
    action: 'created',
    holidayId: created.id,
    holidayDate: created.holidayDate,
    officeId: created.officeId,
    isStatewide: created.isStatewide,
  });

  return { holiday: enriched, notificationSummary };
}

export async function updateAdminHoliday(params: {
  actor: AuthenticatedUser;
  holidayId: number;
  payload: UpsertHolidayPayload;
  ipAddress?: string;
}) {
  assertAdminRole(params.actor);

  const [existing] = await db
    .select()
    .from(officeHolidays)
    .where(eq(officeHolidays.id, params.holidayId))
    .limit(1);

  if (!existing) {
    throw new HolidayServiceError(404, 'Public holiday record not found.', 'HOLIDAY_NOT_FOUND');
  }

  const holidayDate =
    params.payload.holidayDate !== undefined
      ? String(params.payload.holidayDate).trim()
      : existing.holidayDate;
  parseValidDate(holidayDate);

  const title =
    params.payload.title !== undefined ? String(params.payload.title).trim() : existing.title;
  if (!title || title.length < 2 || title.length > 160) {
    throw new HolidayServiceError(400, 'Holiday title must be between 2 and 160 characters.', 'INVALID_TITLE');
  }

  const isStatewide =
    params.payload.isStatewide !== undefined
      ? Boolean(params.payload.isStatewide)
      : existing.isStatewide;

  let resolvedOfficeId: number | null = isStatewide ? null : existing.officeId;
  if (!isStatewide) {
    const candidateOfficeId =
      params.payload.officeId !== undefined ? Number(params.payload.officeId) : existing.officeId;
    if (!candidateOfficeId || !Number.isInteger(candidateOfficeId) || candidateOfficeId <= 0) {
      throw new HolidayServiceError(
        400,
        'Please select a valid Municipal Office for an office-specific holiday.',
        'INVALID_OFFICE'
      );
    }
    const [officeExists] = await db
      .select({ id: municipalOffices.id })
      .from(municipalOffices)
      .where(eq(municipalOffices.id, candidateOfficeId))
      .limit(1);
    if (!officeExists) {
      throw new HolidayServiceError(404, 'Selected Municipal Office was not found.', 'OFFICE_NOT_FOUND');
    }
    resolvedOfficeId = officeExists.id;
  }

  const titleKn =
    params.payload.titleKn !== undefined
      ? params.payload.titleKn
        ? String(params.payload.titleKn).trim().slice(0, 180)
        : null
      : existing.titleKn;
  const descriptionEn =
    params.payload.descriptionEn !== undefined
      ? params.payload.descriptionEn
        ? String(params.payload.descriptionEn).trim().slice(0, 600)
        : null
      : existing.descriptionEn;
  const descriptionKn =
    params.payload.descriptionKn !== undefined
      ? params.payload.descriptionKn
        ? String(params.payload.descriptionKn).trim().slice(0, 600)
        : null
      : existing.descriptionKn;
  const isOfficeClosed =
    params.payload.isOfficeClosed !== undefined
      ? Boolean(params.payload.isOfficeClosed)
      : existing.isOfficeClosed;

  const [updated] = await db
    .update(officeHolidays)
    .set({
      officeId: isStatewide ? null : resolvedOfficeId,
      holidayDate,
      title,
      titleKn,
      descriptionEn,
      descriptionKn,
      isStatewide,
      isOfficeClosed,
      updatedAt: new Date(),
    })
    .where(eq(officeHolidays.id, existing.id))
    .returning();

  const allEnriched = await listEnrichedHolidays();
  const enriched = allEnriched.find((h) => h.id === updated.id)!;

  await logAudit({
    actorUserId: params.actor.id,
    actorRole: params.actor.role,
    action: 'HOLIDAY_UPDATED',
    entityType: 'office_holidays',
    entityId: existing.id,
    previousValue: {
      holidayDate: existing.holidayDate,
      title: existing.title,
      titleKn: existing.titleKn,
      descriptionEn: existing.descriptionEn,
      descriptionKn: existing.descriptionKn,
      isStatewide: existing.isStatewide,
      officeId: existing.officeId,
      isOfficeClosed: existing.isOfficeClosed,
    },
    newValue: {
      holidayDate: updated.holidayDate,
      title: updated.title,
      titleKn: updated.titleKn,
      descriptionEn: updated.descriptionEn,
      descriptionKn: updated.descriptionKn,
      isStatewide: updated.isStatewide,
      officeId: updated.officeId,
      isOfficeClosed: updated.isOfficeClosed,
    },
    ipAddress: params.ipAddress,
  });

  const notificationSummary = await dispatchHolidayChangeNotifications({
    action: 'updated',
    holiday: enriched,
  });

  emitHolidaysUpdated({
    action: 'updated',
    holidayId: updated.id,
    holidayDate: updated.holidayDate,
    officeId: updated.officeId,
    isStatewide: updated.isStatewide,
  });

  return { holiday: enriched, notificationSummary };
}

export async function deleteAdminHoliday(params: {
  actor: AuthenticatedUser;
  holidayId: number;
  ipAddress?: string;
}) {
  assertAdminRole(params.actor);

  const allBefore = await listEnrichedHolidays();
  const target = allBefore.find((h) => h.id === params.holidayId);
  if (!target) {
    throw new HolidayServiceError(404, 'Public holiday record not found.', 'HOLIDAY_NOT_FOUND');
  }

  await db.delete(officeHolidays).where(eq(officeHolidays.id, params.holidayId));

  await logAudit({
    actorUserId: params.actor.id,
    actorRole: params.actor.role,
    action: 'HOLIDAY_DELETED',
    entityType: 'office_holidays',
    entityId: params.holidayId,
    previousValue: {
      holidayDate: target.holidayDate,
      title: target.title,
      titleKn: target.titleKn,
      isStatewide: target.isStatewide,
      officeId: target.officeId,
      isOfficeClosed: target.isOfficeClosed,
    },
    ipAddress: params.ipAddress,
  });

  await dispatchHolidayChangeNotifications({
    action: 'deleted',
    holiday: target,
  });

  emitHolidaysUpdated({
    action: 'deleted',
    holidayId: params.holidayId,
    holidayDate: target.holidayDate,
    officeId: target.officeId,
    isStatewide: target.isStatewide,
  });

  return { ok: true, deletedId: params.holidayId };
}

// =========================================================================
// 2. CITIZEN VIEW-ONLY PUBLIC HOLIDAYS (Connected to Existing office_holidays)
// =========================================================================

export async function getCitizenPublicHolidaysView(citizenUserId: number) {
  const todayIst = toIstDateString(new Date());
  const [holidays, policy, myActiveAppts] = await Promise.all([
    listEnrichedHolidays(),
    getHolidayPolicyFlags(),
    db
      .select({
        id: appointments.id,
        appointmentCode: appointments.appointmentCode,
        appointmentDate: appointments.appointmentDate,
        reportingTime: appointments.reportingTime,
        status: appointments.status,
        officeId: appointments.officeId,
        officeNameEn: municipalOffices.nameEn,
        officeNameKn: municipalOffices.nameKn,
        serviceId: appointments.serviceId,
        serviceNameEn: services.nameEn,
        serviceNameKn: services.nameKn,
        departmentNameEn: departments.nameEn,
        departmentNameKn: departments.nameKn,
        tokenNumber: tokens.tokenNumber,
      })
      .from(appointments)
      .innerJoin(municipalOffices, eq(appointments.officeId, municipalOffices.id))
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(departments, eq(appointments.departmentId, departments.id))
      .leftJoin(tokens, eq(tokens.appointmentId, appointments.id))
      .where(
        and(
          eq(appointments.citizenUserId, citizenUserId),
          gte(appointments.appointmentDate, todayIst),
          ne(appointments.status, 'cancelled'),
          ne(appointments.status, 'completed')
        )
      )
      .orderBy(asc(appointments.appointmentDate)),
  ]);

  const upcomingHolidays = holidays.filter((h) => h.isUpcoming);
  const pastHolidays = holidays.filter((h) => !h.isUpcoming).reverse();

  // Detect any upcoming citizen appointments falling on a configured public holiday
  const affectedAppointments: Array<{
    appointmentId: number;
    appointmentCode: string;
    tokenNumber: string | null;
    appointmentDate: string;
    reportingTime: string;
    status: string;
    officeId: number;
    officeNameEn: string;
    officeNameKn: string;
    serviceNameEn: string;
    serviceNameKn: string;
    departmentNameEn: string;
    departmentNameKn: string;
    holidayId: number;
    holidayTitle: string;
    holidayTitleKn: string;
    holidayDayEn: string;
    holidayDayKn: string;
    isOfficeClosed: boolean;
  }> = [];

  for (const appt of myActiveAppts) {
    const matchedHoliday = holidays.find(
      (h) => h.holidayDate === appt.appointmentDate && holidayAppliesToOffice(h, appt.officeId)
    );
    if (matchedHoliday) {
      affectedAppointments.push({
        appointmentId: appt.id,
        appointmentCode: appt.appointmentCode,
        tokenNumber: appt.tokenNumber,
        appointmentDate: appt.appointmentDate,
        reportingTime: appt.reportingTime,
        status: appt.status,
        officeId: appt.officeId,
        officeNameEn: appt.officeNameEn,
        officeNameKn: appt.officeNameKn,
        serviceNameEn: appt.serviceNameEn,
        serviceNameKn: appt.serviceNameKn,
        departmentNameEn: appt.departmentNameEn,
        departmentNameKn: appt.departmentNameKn,
        holidayId: matchedHoliday.id,
        holidayTitle: matchedHoliday.title,
        holidayTitleKn: matchedHoliday.titleKn,
        holidayDayEn: matchedHoliday.dayOfWeekEn,
        holidayDayKn: matchedHoliday.dayOfWeekKn,
        isOfficeClosed: matchedHoliday.isOfficeClosed,
      });
    }
  }

  // Upcoming holiday alerts (holidays within next 30 days)
  const upcomingAlerts = upcomingHolidays
    .filter((h) => h.daysUntil <= 30)
    .map((h) => ({
      holidayId: h.id,
      holidayDate: h.holidayDate,
      daysUntil: h.daysUntil,
      isToday: h.isToday,
      title: h.title,
      titleKn: h.titleKn,
      dayOfWeekEn: h.dayOfWeekEn,
      dayOfWeekKn: h.dayOfWeekKn,
      isStatewide: h.isStatewide,
      isOfficeClosed: h.isOfficeClosed,
      officeNameEn: h.officeNameEn,
      officeNameKn: h.officeNameKn,
      descriptionEn: h.descriptionEn,
      descriptionKn: h.descriptionKn,
    }));

  // Fetch recent holiday-related notifications for this citizen
  const recentNotifs = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, citizenUserId))
    .orderBy(desc(notifications.createdAt))
    .limit(40);

  const holidayNotifications = recentNotifs
    .filter((n) => /holiday|ರಜೆ|ರಜಾದಿನ/i.test(`${n.title} ${n.message}`))
    .slice(0, 10);

  return {
    role: 'citizen' as const,
    canManage: false,
    todayIst,
    enforceHolidayRestrictions: policy.enforceHolidayRestrictions,
    summary: {
      totalHolidays: holidays.length,
      upcomingCount: upcomingHolidays.length,
      statewideCount: upcomingHolidays.filter((h) => h.isStatewide).length,
      officeSpecificCount: upcomingHolidays.filter((h) => !h.isStatewide).length,
      nextHoliday: upcomingHolidays[0] || null,
      affectedAppointmentsCount: affectedAppointments.length,
    },
    upcomingHolidays,
    pastHolidays,
    holidays,
    upcomingAlerts,
    affectedAppointments,
    holidayNotifications,
  };
}

// =========================================================================
// 3. MUNICIPAL OFFICER VIEW-ONLY PUBLIC HOLIDAYS (Assigned Office Scoped)
// =========================================================================

export async function getOfficerPublicHolidaysView(actor: AuthenticatedUser) {
  const todayIst = toIstDateString(new Date());
  let officeId: number | null = null;
  let assignedDeptIds: number[] = [];

  if (actor.role === 'employee') {
    if (!actor.employeeProfile) {
      throw new HolidayServiceError(
        403,
        'Municipal Officer profile assignment is required.',
        'OFFICER_OFFICE_REQUIRED'
      );
    }
    officeId = actor.employeeProfile.officeId;
    const deptMap = await fetchEmployeeDepartmentMap([actor.id]);
    assignedDeptIds = (deptMap.get(actor.id) || []).map((d) => d.departmentId);
    if (assignedDeptIds.length === 0) {
      assignedDeptIds = getOfficerAssignedDepartmentIds(actor);
    }
  }

  const [holidays, policy, officeRow, weeklySchedules] = await Promise.all([
    listEnrichedHolidays({ officeId }),
    getHolidayPolicyFlags(),
    officeId
      ? db
          .select({
            id: municipalOffices.id,
            nameEn: municipalOffices.nameEn,
            nameKn: municipalOffices.nameKn,
            districtNameEn: districts.nameEn,
            districtNameKn: districts.nameKn,
            talukNameEn: taluks.nameEn,
            talukNameKn: taluks.nameKn,
          })
          .from(municipalOffices)
          .leftJoin(districts, eq(municipalOffices.districtId, districts.id))
          .leftJoin(taluks, eq(municipalOffices.talukId, taluks.id))
          .where(eq(municipalOffices.id, officeId))
          .limit(1)
      : Promise.resolve([]),
    officeId
      ? db
          .select()
          .from(officeSchedules)
          .where(and(eq(officeSchedules.officeId, officeId), eq(officeSchedules.isWeeklyHoliday, true)))
      : Promise.resolve([]),
  ]);

  const upcomingHolidays = holidays.filter((h) => h.isUpcoming);
  const pastHolidays = holidays.filter((h) => !h.isUpcoming).reverse();

  // Identify upcoming appointments & services at the officer's office affected by upcoming holidays
  const upcomingDates = Array.from(new Set(upcomingHolidays.map((h) => h.holidayDate)));
  const affectedAppointments: Array<{
    appointmentId: number;
    appointmentCode: string;
    tokenNumber: string | null;
    appointmentDate: string;
    reportingTime: string;
    status: string;
    citizenName: string;
    serviceNameEn: string;
    serviceNameKn: string;
    departmentNameEn: string;
    departmentNameKn: string;
    holidayId: number;
    holidayTitle: string;
    holidayTitleKn: string;
    isOfficeClosed: boolean;
  }> = [];

  if (upcomingDates.length > 0) {
    const apptConditions = [
      inArray(appointments.appointmentDate, upcomingDates),
      ne(appointments.status, 'cancelled'),
      ne(appointments.status, 'completed'),
    ];
    if (officeId) {
      apptConditions.push(eq(appointments.officeId, officeId));
    }
    if (assignedDeptIds.length > 0) {
      apptConditions.push(inArray(appointments.departmentId, assignedDeptIds));
    }

    const rawAppts = await db
      .select({
        id: appointments.id,
        appointmentCode: appointments.appointmentCode,
        appointmentDate: appointments.appointmentDate,
        reportingTime: appointments.reportingTime,
        status: appointments.status,
        officeId: appointments.officeId,
        citizenName: users.fullName,
        serviceNameEn: services.nameEn,
        serviceNameKn: services.nameKn,
        departmentNameEn: departments.nameEn,
        departmentNameKn: departments.nameKn,
        tokenNumber: tokens.tokenNumber,
      })
      .from(appointments)
      .innerJoin(users, eq(appointments.citizenUserId, users.id))
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(departments, eq(appointments.departmentId, departments.id))
      .leftJoin(tokens, eq(tokens.appointmentId, appointments.id))
      .where(and(...apptConditions))
      .orderBy(asc(appointments.appointmentDate))
      .limit(100);

    for (const appt of rawAppts) {
      const matched = upcomingHolidays.find(
        (h) => h.holidayDate === appt.appointmentDate && holidayAppliesToOffice(h, appt.officeId)
      );
      if (matched) {
        affectedAppointments.push({
          appointmentId: appt.id,
          appointmentCode: appt.appointmentCode,
          tokenNumber: appt.tokenNumber,
          appointmentDate: appt.appointmentDate,
          reportingTime: appt.reportingTime,
          status: appt.status,
          citizenName: appt.citizenName,
          serviceNameEn: appt.serviceNameEn,
          serviceNameKn: appt.serviceNameKn,
          departmentNameEn: appt.departmentNameEn,
          departmentNameKn: appt.departmentNameKn,
          holidayId: matched.id,
          holidayTitle: matched.title,
          holidayTitleKn: matched.titleKn,
          isOfficeClosed: matched.isOfficeClosed,
        });
      }
    }
  }

  // Group affected services summary for officer planning
  const serviceImpactMap = new Map<
    string,
    { serviceNameEn: string; serviceNameKn: string; count: number }
  >();
  for (const a of affectedAppointments) {
    const key = a.serviceNameEn;
    const prev = serviceImpactMap.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      serviceImpactMap.set(key, {
        serviceNameEn: a.serviceNameEn,
        serviceNameKn: a.serviceNameKn,
        count: 1,
      });
    }
  }

  const upcomingAlerts = upcomingHolidays
    .filter((h) => h.daysUntil <= 30)
    .map((h) => ({
      holidayId: h.id,
      holidayDate: h.holidayDate,
      daysUntil: h.daysUntil,
      isToday: h.isToday,
      title: h.title,
      titleKn: h.titleKn,
      dayOfWeekEn: h.dayOfWeekEn,
      dayOfWeekKn: h.dayOfWeekKn,
      isStatewide: h.isStatewide,
      isOfficeClosed: h.isOfficeClosed,
      officeNameEn: h.officeNameEn,
      officeNameKn: h.officeNameKn,
      descriptionEn: h.descriptionEn,
      descriptionKn: h.descriptionKn,
    }));

  const recentNotifs = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, actor.id))
    .orderBy(desc(notifications.createdAt))
    .limit(40);

  const holidayNotifications = recentNotifs
    .filter((n) => /holiday|ರಜೆ|ರಜಾದಿನ/i.test(`${n.title} ${n.message}`))
    .slice(0, 10);

  const weeklyHolidayDaysEn = weeklySchedules.map((s) => DAYS_EN[s.dayOfWeek] || 'Sunday');
  const weeklyHolidayDaysKn = weeklySchedules.map((s) => DAYS_KN[s.dayOfWeek] || 'ಭಾನುವಾರ');

  return {
    role: actor.role,
    canManage: false,
    todayIst,
    enforceHolidayRestrictions: policy.enforceHolidayRestrictions,
    assignedOffice: officeRow[0] || null,
    weeklyHolidayDaysEn: weeklyHolidayDaysEn.length > 0 ? weeklyHolidayDaysEn : ['Sunday'],
    weeklyHolidayDaysKn: weeklyHolidayDaysKn.length > 0 ? weeklyHolidayDaysKn : ['ಭಾನುವಾರ'],
    summary: {
      totalHolidays: holidays.length,
      upcomingCount: upcomingHolidays.length,
      statewideCount: upcomingHolidays.filter((h) => h.isStatewide).length,
      officeSpecificCount: upcomingHolidays.filter((h) => !h.isStatewide).length,
      nextHoliday: upcomingHolidays[0] || null,
      affectedAppointmentsCount: affectedAppointments.length,
      affectedServicesCount: serviceImpactMap.size,
    },
    upcomingHolidays,
    pastHolidays,
    holidays,
    upcomingAlerts,
    affectedAppointments,
    affectedServices: Array.from(serviceImpactMap.values()),
    holidayNotifications,
  };
}
