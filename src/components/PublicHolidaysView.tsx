import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  Calendar,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { tr, translateError, translateStatus } from '../i18n/translations.ts';
import { localizeNotification } from '../i18n/notificationLocalization.ts';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';

interface PublicHolidayItem {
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
}

interface HolidayAlertItem {
  holidayId: number;
  holidayDate: string;
  daysUntil: number;
  isToday: boolean;
  title: string;
  titleKn: string;
  dayOfWeekEn: string;
  dayOfWeekKn: string;
  isStatewide: boolean;
  isOfficeClosed: boolean;
  officeNameEn: string | null;
  officeNameKn: string | null;
  descriptionEn: string;
  descriptionKn: string;
}

interface AffectedAppointmentItem {
  appointmentId: number;
  appointmentCode: string;
  tokenNumber: string | null;
  appointmentDate: string;
  reportingTime: string;
  status: string;
  citizenName?: string;
  officeNameEn?: string;
  officeNameKn?: string;
  serviceNameEn: string;
  serviceNameKn: string;
  departmentNameEn: string;
  departmentNameKn: string;
  holidayId: number;
  holidayTitle: string;
  holidayTitleKn: string;
  holidayDayEn?: string;
  holidayDayKn?: string;
  isOfficeClosed: boolean;
}

interface HolidayNotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

interface HolidaysViewResponse {
  role: string;
  canManage: boolean;
  todayIst: string;
  enforceHolidayRestrictions: boolean;
  assignedOffice?: {
    id: number;
    nameEn: string;
    nameKn: string;
    districtNameEn: string | null;
    districtNameKn: string | null;
    talukNameEn: string | null;
    talukNameKn: string | null;
  } | null;
  weeklyHolidayDaysEn?: string[];
  weeklyHolidayDaysKn?: string[];
  summary: {
    totalHolidays: number;
    upcomingCount: number;
    statewideCount: number;
    officeSpecificCount: number;
    nextHoliday: PublicHolidayItem | null;
    affectedAppointmentsCount: number;
    affectedServicesCount?: number;
  };
  upcomingHolidays: PublicHolidayItem[];
  pastHolidays: PublicHolidayItem[];
  holidays: PublicHolidayItem[];
  upcomingAlerts: HolidayAlertItem[];
  affectedAppointments: AffectedAppointmentItem[];
  affectedServices?: Array<{ serviceNameEn: string; serviceNameKn: string; count: number }>;
  holidayNotifications: HolidayNotificationItem[];
}

export const PublicHolidaysView: React.FC<{
  mode: 'citizen' | 'officer';
  lang: 'en' | 'kn';
  token: string | null;
  onRescheduleAppointments?: () => void;
  onOpenBookAppointment?: () => void;
  onOpenOfficerApplications?: () => void;
}> = ({
  mode,
  lang,
  token,
  onRescheduleAppointments,
  onOpenBookAppointment,
  onOpenOfficerApplications,
}) => {
  const { socket, referenceData } = useAuth();
  const [data, setData] = useState<HolidaysViewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<'upcoming' | 'all' | 'past'>('upcoming');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'statewide' | 'office'>('all');
  const [search, setSearch] = useState('');

  const endpoint = mode === 'citizen' ? '/api/citizen/holidays' : '/api/employee/holidays';

  const loadHolidays = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await apiFetch<HolidaysViewResponse>(endpoint, { token });
      setData(res);
      setError(null);
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to load Public Holidays calendar.',
          'ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳ ಪಟ್ಟಿಯನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [endpoint, token, lang]);

  useEffect(() => {
    void loadHolidays();
  }, [loadHolidays]);

  // Automatic real-time sync whenever Administrator adds, edits, or deletes a holiday
  useEffect(() => {
    if (!socket) return;
    const onHolidaySync = () => {
      void loadHolidays();
    };
    socket.on('holidays:updated', onHolidaySync);
    return () => {
      socket.off('holidays:updated', onHolidaySync);
    };
  }, [socket, loadHolidays]);

  const filteredHolidays = useMemo(() => {
    if (!data) return [];
    const base =
      filterTab === 'upcoming'
        ? data.upcomingHolidays
        : filterTab === 'past'
          ? data.pastHolidays
          : data.holidays;

    return base.filter((h) => {
      if (scopeFilter === 'statewide' && !h.isStatewide) return false;
      if (scopeFilter === 'office' && h.isStatewide) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          h.title,
          h.titleKn,
          h.holidayDate,
          h.dayOfWeekEn,
          h.dayOfWeekKn,
          h.descriptionEn,
          h.descriptionKn,
          h.officeNameEn || '',
          h.officeNameKn || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, filterTab, scopeFilter, search]);

  const summary = data?.summary;
  const nextHoliday = summary?.nextHoliday || null;

  return (
    <div className="space-y-5">
      {/* Official Government Header Banner (Strictly View-Only for Citizen & Officer) */}
      <div className="bg-gradient-to-r from-[#082B60] via-[#0F3F91] to-[#1355B8] text-white rounded-2xl p-5 sm:p-6 shadow-md border border-blue-900/20">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-bold text-[#FFC928]">
              <Lock className="w-3.5 h-3.5" />
              <span>
                {tr(
                  lang,
                  'Official Administrator Holiday Schedule · View Only',
                  'ಅಧಿಕೃತ ಆಡಳಿತಾಧಿಕಾರಿ ರಜಾ ಪಟ್ಟಿ · ವೀಕ್ಷಣೆಗೆ ಮಾತ್ರ'
                )}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2.5">
              <CalendarDays className="w-6 h-6 text-[#FFC928] shrink-0" />
              <span>{tr(lang, 'Public Holidays', 'ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳು')}</span>
            </h1>
            <p className="text-xs sm:text-sm text-blue-100 max-w-2xl">
              {mode === 'citizen'
                ? tr(
                    lang,
                    'View Karnataka Statewide and Municipal Office public holidays, office closure status, and service availability before planning your visit.',
                    'ನಿಮ್ಮ ಭೇಟಿಯನ್ನು ಯೋಜಿಸುವ ಮೊದಲು ಕರ್ನಾಟಕ ರಾಜ್ಯವ್ಯಾಪಿ ಮತ್ತು ಪೌರ ಕಚೇರಿ ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳು, ಕಚೇರಿ ಮುಚ್ಚಿರುವ ಸ್ಥಿತಿ ಮತ್ತು ಸೇವಾ ಲಭ್ಯತೆಯನ್ನು ವೀಕ್ಷಿಸಿ.'
                  )
                : tr(
                    lang,
                    'View official Karnataka Statewide and office-specific holidays applicable to your assigned municipal office, along with affected appointments and services.',
                    'ನಿಮ್ಮ ನಿಯೋಜಿತ ಪೌರ ಕಚೇರಿಗೆ ಅನ್ವಯಿಸುವ ಅಧಿಕೃತ ಕರ್ನಾಟಕ ರಾಜ್ಯವ್ಯಾಪಿ ಮತ್ತು ಸ್ಥಳೀಯ ರಜಾದಿನಗಳು ಹಾಗೂ ಪ್ರಭಾವಿತ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮತ್ತು ಸೇವೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ.'
                  )}
            </p>
            {mode === 'officer' && data?.assignedOffice && (
              <p className="text-xs font-semibold text-amber-200 flex items-center gap-1.5 pt-1">
                <Building2 className="w-4 h-4 shrink-0" />
                <span>
                  {tr(lang, 'Assigned Office:', 'ನಿಯೋಜಿತ ಕಚೇರಿ:')}{' '}
                  {lang === 'kn' && data.assignedOffice.nameKn
                    ? data.assignedOffice.nameKn
                    : data.assignedOffice.nameEn}
                  {data.assignedOffice.districtNameEn
                    ? ` · ${
                        lang === 'kn' && data.assignedOffice.districtNameKn
                          ? data.assignedOffice.districtNameKn
                          : data.assignedOffice.districtNameEn
                      }`
                    : ''}
                </span>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => void loadHolidays()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Refresh Schedule', 'ಪಟ್ಟಿ ರಿಫ್ರೆಶ್ ಮಾಡಿ')}</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <p className="text-[11px] font-semibold text-blue-100">
              {tr(lang, 'Upcoming Holidays', 'ಮುಂಬರುವ ರಜಾದಿನಗಳು')}
            </p>
            <p className="text-2xl font-extrabold tabular-nums mt-0.5">
              {summary?.upcomingCount ?? 0}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <p className="text-[11px] font-semibold text-blue-100">
              {tr(lang, 'Next Public Holiday', 'ಮುಂದಿನ ಸಾರ್ವಜನಿಕ ರಜೆ')}
            </p>
            <p className="text-sm font-extrabold mt-1 truncate">
              {nextHoliday
                ? lang === 'kn' && nextHoliday.titleKn
                  ? nextHoliday.titleKn
                  : nextHoliday.title
                : tr(lang, 'None scheduled', 'ಯಾವುದೂ ನಿಗದಿಯಾಗಿಲ್ಲ')}
            </p>
            {nextHoliday && (
              <p className="text-[11px] font-mono text-amber-200 mt-0.5">
                {nextHoliday.holidayDate} ·{' '}
                {nextHoliday.isToday
                  ? tr(lang, 'Today', 'ಇಂದು')
                  : lang === 'kn'
                    ? `${nextHoliday.daysUntil} ದಿನಗಳಲ್ಲಿ`
                    : `In ${nextHoliday.daysUntil} day(s)`}
              </p>
            )}
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <p className="text-[11px] font-semibold text-blue-100">
              {tr(lang, 'Booking Restriction Policy', 'ಬುಕಿಂಗ್ ನಿರ್ಬಂಧ ನೀತಿ')}
            </p>
            <p className="text-sm font-extrabold mt-1 text-[#FFC928]">
              {data?.enforceHolidayRestrictions !== false
                ? tr(lang, 'Closed Days Enforced', 'ರಜಾದಿನಗಳಲ್ಲಿ ಕಚೇರಿ ಮುಚ್ಚಿದೆ')
                : tr(lang, 'Advisory Notice Active', 'ಸೂಚನೆ ಸಕ್ರಿಯವಾಗಿದೆ')}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <p className="text-[11px] font-semibold text-blue-100">
              {tr(lang, 'Affected Appointments', 'ಪ್ರಭಾವಿತ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು')}
            </p>
            <p
              className={`text-2xl font-extrabold tabular-nums mt-0.5 ${
                (summary?.affectedAppointmentsCount ?? 0) > 0 ? 'text-amber-300' : 'text-emerald-200'
              }`}
            >
              {summary?.affectedAppointmentsCount ?? 0}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void loadHolidays()}
            className="underline font-bold cursor-pointer"
          >
            {tr(lang, 'Retry', 'ಮರುಪ್ರಯತ್ನಿಸಿ')}
          </button>
        </div>
      )}

      {/* Affected Appointments Alert (Never auto-cancelled — guides Citizen to Reschedule or Officer to review) */}
      {data && data.affectedAppointments.length > 0 && (
        <section className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-amber-950">
                  {mode === 'citizen'
                    ? tr(
                        lang,
                        `Action Required: ${data.affectedAppointments.length} Appointment(s) Fall on a Public Holiday`,
                        `ಕ್ರಮ ಅಗತ್ಯವಿದೆ: ${data.affectedAppointments.length} ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಸಾರ್ವಜನಿಕ ರಜಾದಿನದಂದು ಬರುತ್ತವೆ`
                      )
                    : tr(
                        lang,
                        `${data.affectedAppointments.length} Booked Appointment(s) Affected by Upcoming Holidays`,
                        `ಮುಂಬರುವ ರಜಾದಿನಗಳಿಂದ ${data.affectedAppointments.length} ಬುಕ್ ಮಾಡಿದ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಪ್ರಭಾವಿತವಾಗಿವೆ`
                      )}
                </h2>
                <p className="text-xs text-amber-900 mt-0.5">
                  {mode === 'citizen'
                    ? tr(
                        lang,
                        'Your booking has NOT been automatically cancelled. Because the municipal office is closed on the holiday date, please reschedule to an available working day.',
                        'ನಿಮ್ಮ ಬುಕಿಂಗ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ರದ್ದುಗೊಂಡಿಲ್ಲ. ರಜಾದಿನದಂದು ಪೌರ ಕಚೇರಿ ಮುಚ್ಚಿರುವುದರಿಂದ ದಯವಿಟ್ಟು ಲಭ್ಯವಿರುವ ಕಾರ್ಯದಿನಕ್ಕೆ ಮರುನಿಗದಿಪಡಿಸಿ.'
                      )
                    : tr(
                        lang,
                        'These appointments fall on declared holiday dates for your assigned municipal office. Existing bookings remain preserved until citizens reschedule.',
                        'ಈ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ನಿಮ್ಮ ನಿಯೋಜಿತ ಪೌರ ಕಚೇರಿಯ ಘೋಷಿತ ರಜಾದಿನಗಳಲ್ಲಿ ಬರುತ್ತವೆ. ನಾಗರಿಕರು ಮರುನಿಗದಿಪಡಿಸುವವರೆಗೆ ಅಸ್ತಿತ್ವದಲ್ಲಿರುವ ಬುಕಿಂಗ್‌ಗಳು ಸುರಕ್ಷಿತವಾಗಿರುತ್ತವೆ.'
                      )}
                </p>
              </div>
            </div>
            {mode === 'citizen' && onRescheduleAppointments && (
              <button
                type="button"
                onClick={onRescheduleAppointments}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#082B60] hover:bg-[#1355B8] text-white text-xs font-bold cursor-pointer shrink-0"
              >
                <CalendarClock className="w-4 h-4" />
                <span>{tr(lang, 'Reschedule Appointment', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮರುನಿಗದಿಪಡಿಸಿ')}</span>
              </button>
            )}
            {mode === 'officer' && onOpenOfficerApplications && (
              <button
                type="button"
                onClick={onOpenOfficerApplications}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#082B60] hover:bg-[#1355B8] text-white text-xs font-bold cursor-pointer shrink-0"
              >
                <Calendar className="w-4 h-4" />
                <span>{tr(lang, 'Open Applications', 'ಅರ್ಜಿಗಳನ್ನು ತೆರೆಯಿರಿ')}</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-amber-200 bg-white rounded-xl border border-amber-200 overflow-hidden">
            {data.affectedAppointments.map((appt) => (
              <div
                key={`${appt.appointmentId}-${appt.holidayId}`}
                className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-bold text-[#082B60]">
                    <span className="font-mono">{appt.appointmentCode}</span>
                    {appt.tokenNumber ? (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 font-mono text-[11px]">
                        {appt.tokenNumber}
                      </span>
                    ) : null}
                    {mode === 'officer' && appt.citizenName ? ` · ${appt.citizenName}` : ''}
                  </p>
                  <p className="text-slate-700">
                    {lang === 'kn' && appt.serviceNameKn ? appt.serviceNameKn : appt.serviceNameEn}
                    {appt.officeNameEn
                      ? ` · ${lang === 'kn' && appt.officeNameKn ? appt.officeNameKn : appt.officeNameEn}`
                      : ''}
                  </p>
                  <p className="text-[11px] text-rose-700 font-semibold">
                    {tr(lang, 'Holiday:', 'ರಜಾದಿನ:')}{' '}
                    {lang === 'kn' ? appt.holidayTitleKn : appt.holidayTitle} ({appt.appointmentDate}{' '}
                    · {appt.reportingTime})
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold">
                  {translateStatus(lang, appt.status)}
                </span>
              </div>
            ))}
          </div>

          {mode === 'officer' && data.affectedServices && data.affectedServices.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-bold text-amber-950">
                {tr(lang, 'Affected Services:', 'ಪ್ರಭಾವಿತ ಸೇವೆಗಳು:')}
              </span>
              {data.affectedServices.map((svc) => (
                <span
                  key={svc.serviceNameEn}
                  className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-950"
                >
                  {lang === 'kn' && svc.serviceNameKn ? svc.serviceNameKn : svc.serviceNameEn} (
                  {svc.count})
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Service & Office Availability Notice + Upcoming 30-Day Holiday Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#082B60] flex items-center gap-1.5">
            <Info className="w-4 h-4 text-[#1355B8]" />
            <span>{tr(lang, 'Office & Service Availability', 'ಕಚೇರಿ ಮತ್ತು ಸೇವಾ ಲಭ್ಯತೆ')}</span>
          </h3>
          <ul className="space-y-2 text-xs text-slate-700">
            <li className="flex items-start gap-2">
              <CalendarX2 className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>
                {tr(
                  lang,
                  'In-person municipal counters, token calling, and Get Token at Office services are closed on declared closed holidays and weekly holidays (Sundays).',
                  'ಘೋಷಿತ ರಜಾದಿನಗಳು ಮತ್ತು ವಾರದ ರಜಾದಿನಗಳಲ್ಲಿ (ಭಾನುವಾರ) ನೇರ ಪೌರ ಕಚೇರಿ ಕೌಂಟರ್‌ಗಳು, ಟೋಕನ್ ಕರೆ ಮತ್ತು ಕಚೇರಿಯಲ್ಲಿ ಟೋಕನ್ ಪಡೆಯುವ ಸೇವೆಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.'
                )}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                {tr(
                  lang,
                  'Online portal services (application tracking, document downloads, civic complaints, and booking for working days) remain accessible 24×7.',
                  'ಆನ್‌ಲೈನ್ ಪೋರ್ಟಲ್ ಸೇವೆಗಳು (ಅರ್ಜಿ ಟ್ರ್ಯಾಕಿಂಗ್, ದಾಖಲೆ ಡೌನ್‌ಲೋಡ್, ದೂರು ಸಲ್ಲಿಕೆ ಮತ್ತು ಕಾರ್ಯದಿನಗಳ ಬುಕಿಂಗ್) 24×7 ಲಭ್ಯವಿರುತ್ತವೆ.'
                )}
              </span>
            </li>
          </ul>
          {mode === 'citizen' && onOpenBookAppointment && (
            <button
              type="button"
              onClick={onOpenBookAppointment}
              className="w-full mt-1 py-2 rounded-xl bg-[#EAF3FF] hover:bg-blue-100 border border-blue-200 text-[#082B60] text-xs font-bold cursor-pointer"
            >
              {tr(lang, 'Book Appointment on a Working Day →', 'ಕಾರ್ಯದಿನದಂದು ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಿ →')}
            </button>
          )}
        </div>

        {/* Upcoming Holiday Alerts & Recent Notifications */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#082B60] flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-amber-600" />
              <span>{tr(lang, 'Upcoming Holiday Alerts & Notifications', 'ಮುಂಬರುವ ರಜಾ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಅಧಿಸೂಚನೆಗಳು')}</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {tr(lang, 'Next 30 Days', 'ಮುಂದಿನ 30 ದಿನಗಳು')}
            </span>
          </div>

          {!data || (data.upcomingAlerts.length === 0 && data.holidayNotifications.length === 0) ? (
            <p className="text-xs text-slate-500 py-3">
              {tr(
                lang,
                'No public holidays are scheduled within the next 30 days. All regular working days operate normally.',
                'ಮುಂದಿನ 30 ದಿನಗಳಲ್ಲಿ ಯಾವುದೇ ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳು ನಿಗದಿಯಾಗಿಲ್ಲ. ಎಲ್ಲಾ ಸಾಮಾನ್ಯ ಕಾರ್ಯದಿನಗಳು ಎಂದಿನಂತೆ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತವೆ.'
              )}
            </p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {data.upcomingAlerts.map((alert) => (
                <div
                  key={`alert-${alert.holidayId}`}
                  className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#082B60]">
                      {lang === 'kn' ? alert.titleKn : alert.title}
                      <span className="ml-2 font-mono text-[11px] text-amber-900">
                        {alert.holidayDate} ({lang === 'kn' ? alert.dayOfWeekKn : alert.dayOfWeekEn})
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-700 mt-0.5">
                      {lang === 'kn' ? alert.descriptionKn : alert.descriptionEn}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold shrink-0">
                    {alert.isToday
                      ? tr(lang, 'Today · Closed', 'ಇಂದು · ಮುಚ್ಚಿದೆ')
                      : lang === 'kn'
                        ? `${alert.daysUntil} ದಿನ ಬಾಕಿ`
                        : `In ${alert.daysUntil}d`}
                  </span>
                </div>
              ))}
              {data.holidayNotifications.map((n) => {
                const localized = localizeNotification(lang, n, referenceData);
                return (
                  <div
                    key={`notif-${n.id}`}
                    className="p-2.5 rounded-xl bg-blue-50/60 border border-blue-200 text-xs flex flex-wrap items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#082B60]">{localized.title}</p>
                      <p className="text-[11px] text-slate-600 mt-0.5">{localized.message}</p>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0">
                      {formatIstDateTime(n.createdAt, lang)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Main Public Holidays Calendar List (View Only) */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  id: 'upcoming',
                  label: tr(
                    lang,
                    `Upcoming (${data?.upcomingHolidays.length ?? 0})`,
                    `ಮುಂಬರುವ (${data?.upcomingHolidays.length ?? 0})`
                  ),
                },
                {
                  id: 'all',
                  label: tr(
                    lang,
                    `All Holidays (${data?.holidays.length ?? 0})`,
                    `ಎಲ್ಲಾ ರಜಾದಿನಗಳು (${data?.holidays.length ?? 0})`
                  ),
                },
                {
                  id: 'past',
                  label: tr(
                    lang,
                    `Past (${data?.pastHolidays.length ?? 0})`,
                    `ಹಿಂದಿನ (${data?.pastHolidays.length ?? 0})`
                  ),
                },
              ] as const
            ).map((tItem) => (
              <button
                key={tItem.id}
                type="button"
                onClick={() => setFilterTab(tItem.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  filterTab === tItem.id
                    ? 'bg-[#082B60] text-white border-[#082B60]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                }`}
              >
                {tItem.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as 'all' | 'statewide' | 'office')}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-semibold text-[#082B60]"
            >
              <option value="all">{tr(lang, 'All Scopes', 'ಎಲ್ಲಾ ವ್ಯಾಪ್ತಿ')}</option>
              <option value="statewide">{tr(lang, 'Karnataka Statewide', 'ಕರ್ನಾಟಕ ರಾಜ್ಯವ್ಯಾಪಿ')}</option>
              <option value="office">{tr(lang, 'Office-Specific', 'ಕಚೇರಿ-ನಿರ್ದಿಷ್ಟ')}</option>
            </select>

            <div className="relative min-w-[210px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(lang, 'Search holiday or date...', 'ರಜೆ ಅಥವಾ ದಿನಾಂಕ ಹುಡುಕಿ...')}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
              />
            </div>
          </div>
        </div>

        {loading && !data ? (
          <div className="p-10 text-center text-xs text-slate-500">
            {tr(lang, 'Loading official Karnataka public holidays...', 'ಅಧಿಕೃತ ಕರ್ನಾಟಕ ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...')}
          </div>
        ) : filteredHolidays.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-xs font-semibold text-slate-600">
              {tr(
                lang,
                'No public holidays match your current filter.',
                'ಪ್ರಸ್ತುತ ಫಿಲ್ಟರ್‌ಗೆ ಹೊಂದಾಣಿಕೆಯಾಗುವ ಯಾವುದೇ ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳಿಲ್ಲ.'
              )}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredHolidays.map((h) => {
              const primaryTitle = lang === 'kn' && h.titleKn ? h.titleKn : h.title;
              const secondaryTitle =
                h.titleKn && h.titleKn !== h.title ? (lang === 'kn' ? h.title : h.titleKn) : null;
              const dayLabel = lang === 'kn' ? h.dayOfWeekKn : h.dayOfWeekEn;
              const desc = lang === 'kn' ? h.descriptionKn : h.descriptionEn;
              const scopeLabel = h.isStatewide
                ? tr(lang, 'Karnataka Statewide · All Municipal Offices', 'ಕರ್ನಾಟಕ ರಾಜ್ಯವ್ಯಾಪಿ · ಎಲ್ಲಾ ಪೌರ ಕಚೇರಿಗಳು')
                : lang === 'kn' && h.officeNameKn
                  ? h.officeNameKn
                  : h.officeNameEn || tr(lang, 'Municipal Office Holiday', 'ಪೌರ ಕಚೇರಿ ರಜಾದಿನ');

              return (
                <div
                  key={h.id}
                  className="p-4 sm:p-5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* Date Badge */}
                    <div
                      className={`shrink-0 w-24 rounded-xl border p-2.5 text-center ${
                        h.isToday
                          ? 'bg-rose-50 border-rose-300 text-rose-900'
                          : h.isUpcoming
                            ? 'bg-[#EAF3FF] border-blue-200 text-[#082B60]'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                      }`}
                    >
                      <p className="font-mono text-xs font-extrabold">{h.holidayDate}</p>
                      <p className="text-[11px] font-bold mt-0.5">{dayLabel}</p>
                    </div>

                    {/* Holiday Details */}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-extrabold text-[#082B60]">
                          {primaryTitle}
                        </h3>
                        {secondaryTitle && (
                          <span className="text-xs font-medium text-slate-500">
                            ({secondaryTitle})
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed">{desc}</p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[11px] font-bold text-[#082B60]">
                          <Building2 className="w-3 h-3" />
                          <span>{scopeLabel}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                            h.isOfficeClosed
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          {h.isOfficeClosed
                            ? tr(
                                lang,
                                'Municipal Offices & Services Closed',
                                'ಪೌರ ಕಚೇರಿಗಳು ಮತ್ತು ಸೇವೆಗಳು ಮುಚ್ಚಿರುತ್ತವೆ'
                              )
                            : tr(
                                lang,
                                'Special Holiday Schedule',
                                'ವಿಶೇಷ ರಜಾ ವೇಳಾಪಟ್ಟಿ'
                              )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Countdown / Status Pillar */}
                  <div className="shrink-0 sm:text-right">
                    {h.isToday ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-bold">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'Today', 'ಇಂದು')}</span>
                      </span>
                    ) : h.isUpcoming ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'kn'
                            ? `${h.daysUntil} ದಿನಗಳಲ್ಲಿ`
                            : `In ${h.daysUntil} day${h.daysUntil === 1 ? '' : 's'}`}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold">
                        {tr(lang, 'Observed', 'ಪೂರ್ಣಗೊಂಡಿದೆ')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
