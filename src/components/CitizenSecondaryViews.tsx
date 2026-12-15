import React, { useMemo, useState } from 'react';
import {
  Award,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Headphones,
  Mail,
  MapPin,
  Phone,
  QrCode,
  Search,
  ShieldCheck,
  Upload,
  User,
} from 'lucide-react';
import type { AuthUser, LangCode, ReferenceData } from '../types/index.ts';
import type { ReceiptPayload } from '../lib/exportReports.ts';
import { downloadTokenReceiptPdf } from '../lib/exportReports.ts';
import { localizedName, tr, translateStatus } from '../i18n/translations.ts';
import type { CitizenAppointmentItem, CitizenOverviewData } from './citizenTypes.ts';
import { PriorityLevelBadge } from './RewardPriorityManagementPanel.tsx';
import {
  SearchableLocationSelect,
  buildLocationSearchText,
} from './SearchableLocationSelect.tsx';

interface SecondaryViewCommonProps {
  lang: LangCode;
  user: AuthUser | null;
  data: CitizenOverviewData | null;
  referenceData: ReferenceData | null;
  onNavigateTab: (tab: string) => void;
}

/* ============================================================================
 * 1. MY PROFILE VIEW
 * ========================================================================== */
export const CitizenProfileView: React.FC<SecondaryViewCommonProps> = ({
  lang,
  user,
  data,
  onNavigateTab,
}) => {
  const district =
    lang === 'kn' && data?.profile?.districtNameKn
      ? data.profile.districtNameKn
      : data?.profile?.districtNameEn || '—';
  const taluk =
    lang === 'kn' && data?.profile?.talukNameKn
      ? data.profile.talukNameKn
      : data?.profile?.talukNameEn || '—';

  const appointments = data?.appointments || [];
  const completedServicesCount = appointments.filter(
    (a) => a.token.status === 'completed' || a.application?.status === 'approved'
  ).length;
  const activeTokensCount = appointments.filter((a) =>
    ['booked', 'confirmed', 'waiting', 'called', 'serving'].includes(a.token.status)
  ).length;
  const totalUploadedDocsCount =
    appointments.reduce((sum, a) => sum + a.uploadedDocuments.length, 0) +
    (data?.draftDocuments?.length ?? 0);
  const unreadNotificationsCount = (data?.notifications || []).filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06265B] dark:text-white">
          {tr(lang, 'My Citizen Profile', 'ನನ್ನ ನಾಗರಿಕ ಪ್ರೊಫೈಲ್')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
          {tr(
            lang,
            'Your registered Karnataka Municipal Queue account details, service statistics, and quick navigation.',
            'ನಿಮ್ಮ ನೋಂದಾಯಿತ ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಕ್ಯೂ ಖಾತೆ ವಿವರಗಳು, ಸೇವಾ ಅಂಕಿಅಂಶಗಳು ಮತ್ತು ತ್ವರಿತ ನ್ಯಾವಿಗೇಷನ್.'
          )}
        </p>
      </div>

      {/* Live Citizen Account Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
            {tr(lang, 'Active Tokens', 'ಸಕ್ರಿಯ ಟೋಕನ್‌ಗಳು')}
          </p>
          <p className="text-2xl font-extrabold font-mono text-[#0756C8] dark:text-sky-400 tabular-nums mt-1">
            {activeTokensCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
            {tr(lang, 'Completed Services', 'ಪೂರ್ಣಗೊಂಡ ಸೇವೆಗಳು')}
          </p>
          <p className="text-2xl font-extrabold font-mono text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
            {completedServicesCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
            {tr(lang, 'Uploaded Documents', 'ಅಪ್‌ಲೋಡ್ ದಾಖಲೆಗಳು')}
          </p>
          <p className="text-2xl font-extrabold font-mono text-[#06265B] dark:text-white tabular-nums mt-1">
            {totalUploadedDocsCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
            {tr(lang, 'Reward Points', 'ಬಹುಮಾನ ಅಂಕಗಳು')}
          </p>
          <p className="text-2xl font-extrabold font-mono text-amber-600 dark:text-amber-400 tabular-nums mt-1">
            {data?.rewards.totalPoints ?? 0} {tr(lang, 'pts', 'ಅಂಕ')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#0756C8] to-[#06265B] text-white text-xl font-extrabold flex items-center justify-center shadow-sm ring-2 ring-[#FFC928]/60">
              {(user?.fullName || 'KA')
                .split(/\s+/)
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-[#06265B] dark:text-white">{user?.fullName}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 font-mono">{user?.email}</p>
              <span className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-300">
                <ShieldCheck className="w-4 h-4" />
                {tr(lang, 'Verified Karnataka Citizen Account', 'ಪರಿಶೀಲಿತ ಕರ್ನಾಟಕ ನಾಗರಿಕ ಖಾತೆ')}
              </span>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <dt className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <User className="w-4 h-4 text-[#0756C8]" />
                {tr(lang, 'Full Name', 'ಪೂರ್ಣ ಹೆಸರು')}
              </dt>
              <dd className="font-bold text-slate-900 dark:text-white mt-1">{user?.fullName || '—'}</dd>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <dt className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-[#0756C8]" />
                {tr(lang, 'Email Address', 'ಇಮೇಲ್ ವಿಳಾಸ')}
              </dt>
              <dd className="font-bold font-mono text-slate-900 dark:text-white mt-1 break-all">
                {user?.email || '—'}
              </dd>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <dt className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Phone className="w-4 h-4 text-[#0756C8]" />
                {tr(lang, 'Mobile Number', 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ')}
              </dt>
              <dd className="font-bold font-mono text-slate-900 dark:text-white mt-1">
                {user?.mobile || '—'}
              </dd>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <dt className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#0756C8]" />
                {tr(lang, 'District & Taluk', 'ಜಿಲ್ಲೆ ಮತ್ತು ತಾಲೂಕು')}
              </dt>
              <dd className="font-bold text-slate-900 dark:text-white mt-1">
                {district} · {taluk}
              </dd>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <dt className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {tr(lang, 'Ward Number', 'ವಾರ್ಡ್ ಸಂಖ್ಯೆ')}
              </dt>
              <dd className="font-bold font-mono text-slate-900 dark:text-white mt-1">
                {data?.profile?.wardNumber || '—'}
              </dd>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
              <dt className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {tr(lang, 'Residential Address', 'ವಾಸದ ವಿಳಾಸ')}
              </dt>
              <dd className="font-bold text-slate-900 dark:text-white mt-1">
                {data?.profile?.address || '—'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 space-y-4">
            <h3 className="text-base font-extrabold text-[#06265B] dark:text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              {tr(lang, 'Civic Activity Summary', 'ನಾಗರಿಕ ಚಟುವಟಿಕೆ ಸಾರಾಂಶ')}
            </h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  {tr(lang, 'Total Appointments', 'ಒಟ್ಟು ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು')}
                </span>
                <span className="font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {appointments.length}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  {tr(lang, 'Civic Complaints Filed', 'ದಾಖಲಿಸಿದ ದೂರುಗಳು')}
                </span>
                <span className="font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {data?.complaints.length ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  {tr(lang, 'Unread Notifications', 'ಓದದ ಅಧಿಸೂಚನೆಗಳು')}
                </span>
                <span className="font-mono font-extrabold text-[#0756C8] dark:text-sky-400 tabular-nums">
                  {unreadNotificationsCount}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  {tr(lang, 'Current Reward Points', 'ಪ್ರಸ್ತುತ ಬಹುಮಾನ ಅಂಕಗಳು')}
                </span>
                <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {data?.rewards.totalPoints ?? 0} {tr(lang, 'pts', 'ಅಂಕ')}
                </span>
              </div>
            </div>
            <div className="pt-2 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateTab('my_appointments')}
                className="w-full py-2.5 text-sm font-bold rounded-xl bg-[#0756C8] hover:bg-[#06265B] text-white cursor-pointer"
              >
                {tr(lang, 'View Booking History', 'ಬುಕಿಂಗ್ ಇತಿಹಾಸ ನೋಡಿ')}
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('downloads')}
                className="w-full py-2.5 text-sm font-bold rounded-xl border border-slate-300 dark:border-slate-700 text-[#06265B] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {tr(lang, 'Open Download Centre', 'ಡೌನ್‌ಲೋಡ್ ಕೇಂದ್ರ ತೆರೆಯಿರಿ')}
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('help')}
                className="w-full py-2.5 text-sm font-bold rounded-xl border border-blue-200 dark:border-slate-700 bg-blue-50/70 dark:bg-slate-800/60 text-[#06265B] dark:text-sky-300 hover:bg-blue-100/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                {tr(lang, 'Help & Municipal Support', 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. MY APPOINTMENTS & BOOKING HISTORY VIEW
 * ========================================================================== */
interface AppointmentsHistoryProps extends SecondaryViewCommonProps {
  onOpenReceiptModal: (receipt: ReceiptPayload) => void;
  onUploadApptDoc: (appointmentId: number, file: File, serviceDocumentId?: number | null) => Promise<void>;
  onDownloadDocument: (docId: number, originalName: string) => Promise<void>;
  onPreviewDocument: (docId: number, originalName: string) => Promise<void>;
  onReuploadDocument?: (docId: number, file: File) => Promise<void>;
  reuploadingDocId?: number | null;
  onCancelAppointment: (appointmentId: number) => Promise<void>;
  uploadingForAppt: number | null;
}

export const CitizenAppointmentsView: React.FC<AppointmentsHistoryProps> = ({
  lang,
  user,
  data,
  onNavigateTab,
  onOpenReceiptModal,
  onUploadApptDoc,
  onDownloadDocument,
  onPreviewDocument,
  onReuploadDocument,
  reuploadingDocId,
  onCancelAppointment,
  uploadingForAppt,
}) => {
  const [filter, setFilter] = useState<'all' | 'active' | 'completed' | 'cancelled'>('all');
  const [query, setQuery] = useState('');

  const appointments = data?.appointments || [];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return appointments.filter((a) => {
      const tokSt = a.token.status.toLowerCase();
      if (filter === 'active' && !['booked', 'confirmed', 'waiting', 'called', 'serving'].includes(tokSt)) {
        return false;
      }
      if (filter === 'completed' && tokSt !== 'completed') return false;
      if (filter === 'cancelled' && !['cancelled', 'skipped', 'missed'].includes(tokSt)) return false;
      if (!q) return true;
      return (
        a.appointmentCode.toLowerCase().includes(q) ||
        a.token.tokenNumber.toLowerCase().includes(q) ||
        a.service.nameEn.toLowerCase().includes(q) ||
        a.office.nameEn.toLowerCase().includes(q)
      );
    });
  }, [appointments, filter, query]);

  const toReceipt = (appt: CitizenAppointmentItem): ReceiptPayload => ({
    tokenNumber: appt.token.tokenNumber,
    appointmentCode: appt.appointmentCode,
    citizenName: user?.fullName || '',
    serviceName: localizedName(lang, appt.service),
    departmentName: localizedName(lang, appt.department),
    officeName: localizedName(lang, appt.office),
    officeAddress: appt.office.address,
    appointmentDate: appt.appointmentDate,
    reportingTime: appt.reportingTime,
    counterNumber: appt.token.counterNumber,
    priorityApplied: appt.priorityApplied,
    feeInr: appt.service.feeInr,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0B2D6B] dark:text-white">
            {tr(lang, 'My Appointments & Booking History', 'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಮತ್ತು ಬುಕಿಂಗ್ ಇತಿಹಾಸ')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(
              lang,
              'Track queue status and application status separately, download receipts, inspect QR codes, and upload documents.',
              'ಸರತಿ ಸ್ಥಿತಿ ಮತ್ತು ಅರ್ಜಿ ಸ್ಥಿತಿಯನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ, ರಸೀದಿ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ ಮತ್ತು ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('book')}
          className="portal-btn px-4 py-2 text-xs font-semibold rounded-lg bg-[#1557B0] hover:bg-[#0E438C] text-white cursor-pointer"
        >
          {tr(lang, 'Book New Token', 'ಹೊಸ ಟೋಕನ್ ಬುಕ್ ಮಾಡಿ')}
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(['all', 'active', 'completed', 'cancelled'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                filter === key
                  ? 'bg-[#1557B0] text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {key === 'all'
                ? tr(lang, 'All', 'ಎಲ್ಲಾ')
                : key === 'active'
                  ? tr(lang, 'Active', 'ಸಕ್ರಿಯ')
                  : key === 'completed'
                    ? tr(lang, 'Completed', 'ಪೂರ್ಣಗೊಂಡವು')
                    : tr(lang, 'Missed / Cancelled', 'ತಪ್ಪಿದ / ರದ್ದಾದ')}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(lang, 'Search appointment ID, token, service...', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಐಡಿ, ಟೋಕನ್ ಹುಡುಕಿ...')}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
          <CalendarCheck className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            {tr(lang, 'No matching appointments found', 'ಯಾವುದೇ ಹೊಂದಾಣಿಕೆಯ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಕಂಡುಬಂದಿಲ್ಲ')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((appt) => (
            <div
              key={appt.id}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs p-5 space-y-3.5"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-sm text-[#1557B0] dark:text-sky-400">
                      {appt.appointmentCode}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {tr(lang, 'Token:', 'ಟೋಕನ್:')} {appt.token.tokenNumber}
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {localizedName(lang, appt.service)}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {localizedName(lang, appt.office)} · {localizedName(lang, appt.department)}
                  </p>
                  <p className="text-xs font-mono text-slate-500 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#1557B0]" />
                    <span>
                      {appt.appointmentDate} · {appt.reportingTime}
                    </span>
                  </p>
                </div>

                {/* Separate Queue Status and Application Status */}
                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      {tr(lang, 'Queue Status', 'ಸರತಿ ಸ್ಥಿತಿ')}
                    </p>
                    <span className="mt-1 inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
                      {translateStatus(lang, appt.token.status)}
                    </span>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      {tr(lang, 'Application Status', 'ಅರ್ಜಿ ಸ್ಥಿತಿ')}
                    </p>
                    <span className="mt-1 inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                      {translateStatus(lang, appt.application?.status || appt.status)}
                    </span>
                  </div>
                  {appt.application && (
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        {tr(lang, 'Priority Status', 'ಆದ್ಯತಾ ಸ್ಥಿತಿ')}
                      </p>
                      <div className="mt-1">
                        <PriorityLevelBadge level={appt.application.priorityLevel} lang={lang} size="xs" />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {appt.application && appt.application.priorityLevel && appt.application.priorityLevel !== 'normal' && (
                <div className="p-3 rounded-lg bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-950 dark:text-amber-200 space-y-0.5">
                  <p className="font-bold flex flex-wrap items-center gap-2">
                    <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      {tr(lang, 'Reward Priority Approved', 'ಬಹುಮಾನ ಆದ್ಯತೆ ಅನುಮೋದಿತ')} ·{' '}
                      {appt.application.rewardPointsUsed || 0} {tr(lang, 'pts redeemed', 'ಅಂಕ ಬಳಸಲಾಗಿದೆ')}
                    </span>
                    {appt.application.priorityApprovedAt && (
                      <span className="font-mono font-normal text-[11px] text-amber-800 dark:text-amber-300">
                        ({new Date(appt.application.priorityApprovedAt).toLocaleString('en-IN')})
                      </span>
                    )}
                  </p>
                  {(appt.application.priorityApprovedByName || appt.application.priorityReason) && (
                    <p className="text-[11px]">
                      {appt.application.priorityApprovedByName && (
                        <span>
                          {tr(lang, 'Approved by:', 'ಅನುಮೋದಿಸಿದವರು:')} {appt.application.priorityApprovedByName} (
                          {appt.application.priorityApprovedRole === 'admin' ? 'Administrator' : 'Municipal Officer'})
                          {appt.application.priorityReason ? ' · ' : ''}
                        </span>
                      )}
                      {appt.application.priorityReason && (
                        <span>
                          {tr(lang, 'Reason:', 'ಕಾರಣ:')} {appt.application.priorityReason}
                        </span>
                      )}
                    </p>
                  )}
                </div>
              )}

              {appt.uploadedDocuments.length > 0 && (
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500">
                    {tr(lang, 'Uploaded Documents', 'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆಗಳು')} ({appt.uploadedDocuments.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {appt.uploadedDocuments.map((d) => (
                      <div
                        key={d.id}
                        className={`inline-flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs ${
                          d.fileAvailable === false
                            ? 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200'
                            : d.verificationStatus === 'rejected'
                              ? 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/30 dark:border-red-900 dark:text-red-300'
                              : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5 text-[#1557B0] shrink-0" />
                        <span className="truncate max-w-[160px] font-medium">{d.originalName}</span>
                        <span className="text-[10px] opacity-75">
                          ({translateStatus(lang, d.verificationStatus)})
                        </span>
                        {d.fileAvailable === false ? (
                          <>
                            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300">
                              {tr(lang, 'File missing — re-upload required', 'ಫೈಲ್ ಲಭ್ಯವಿಲ್ಲ — ಮರು-ಅಪ್‌ಲೋಡ್ ಅಗತ್ಯ')}
                            </span>
                            {onReuploadDocument && (
                              <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold cursor-pointer">
                                <Upload className="w-3 h-3" />
                                <span>
                                  {reuploadingDocId === d.id
                                    ? tr(lang, 'Uploading...', 'ಅಪ್‌ಲೋಡ್...')
                                    : tr(lang, 'Re-upload', 'ಮರು-ಅಪ್‌ಲೋಡ್')}
                                </span>
                                <input
                                  type="file"
                                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                                  className="hidden"
                                  disabled={reuploadingDocId === d.id}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) onReuploadDocument(d.id, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onPreviewDocument(d.id, d.originalName)}
                              className="text-[#1557B0] dark:text-sky-400 hover:underline font-semibold cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDownloadDocument(d.id, d.originalName)}
                              className="text-[#1557B0] dark:text-sky-400 hover:underline font-semibold cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadTokenReceiptPdf(toReceipt(appt), lang)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-[#1557B0] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'Download Receipt', 'ರಸೀದಿ ಡೌನ್‌ಲೋಡ್')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenReceiptModal(toReceipt(appt))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1557B0] hover:bg-[#0E438C] text-white cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'QR Code', 'QR ಕೋಡ್')}</span>
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingForAppt === appt.id
                        ? tr(lang, 'Uploading...', 'ಅಪ್‌ಲೋಡ್...')
                        : tr(lang, 'Upload Document', 'ದಾಖಲೆ ಅಪ್‌ಲೋಡ್')}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onUploadApptDoc(appt.id, f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {['booked', 'confirmed', 'waiting'].includes(appt.token.status) && (
                  <button
                    type="button"
                    onClick={() => onCancelAppointment(appt.id)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    {tr(lang, 'Cancel', 'ರದ್ದುಮಾಡಿ')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 3. DOWNLOAD CENTRE VIEW
 * ========================================================================== */
interface DownloadCentreProps extends SecondaryViewCommonProps {
  onDownloadDocument: (docId: number, originalName: string) => Promise<void>;
  onPreviewDocument: (docId: number, originalName: string) => Promise<void>;
  onReuploadDocument?: (docId: number, file: File) => Promise<void>;
  reuploadingDocId?: number | null;
}

export const CitizenDownloadsView: React.FC<DownloadCentreProps> = ({
  lang,
  user,
  data,
  onDownloadDocument,
  onPreviewDocument,
  onReuploadDocument,
  reuploadingDocId,
  onNavigateTab,
}) => {
  const [downloadSearch, setDownloadSearch] = useState('');
  const [docStatusFilter, setDocStatusFilter] = useState<'all' | 'verified' | 'pending' | 'rejected'>('all');

  const appointments = data?.appointments || [];
  const allUploadedDocs = useMemo(() => {
    const docs: Array<{
      id: number;
      originalName: string;
      label: string;
      verificationStatus: string;
      source: string;
      fileAvailable?: boolean;
    }> = [];
    for (const appt of appointments) {
      for (const d of appt.uploadedDocuments) {
        docs.push({
          id: d.id,
          originalName: d.originalName,
          label:
            (lang === 'kn' && d.serviceDocumentNameKn
              ? d.serviceDocumentNameKn
              : d.serviceDocumentNameEn) || d.originalName,
          verificationStatus: d.verificationStatus,
          source: appt.appointmentCode,
          fileAvailable: d.fileAvailable,
        });
      }
    }
    for (const d of data?.draftDocuments || []) {
      docs.push({
        id: d.id,
        originalName: d.originalName,
        label:
          (lang === 'kn' && d.serviceDocumentNameKn
            ? d.serviceDocumentNameKn
            : d.serviceDocumentNameEn) || d.originalName,
        verificationStatus: d.verificationStatus,
        source: tr(lang, 'Pre-Booking Upload', 'ಬುಕಿಂಗ್ ಪೂರ್ವ ಅಪ್‌ಲೋಡ್'),
        fileAvailable: d.fileAvailable,
      });
    }
    return docs;
  }, [appointments, data?.draftDocuments, lang]);

  const filteredAppointments = useMemo(() => {
    const q = downloadSearch.trim().toLowerCase();
    if (!q) return appointments;
    return appointments.filter(
      (a) =>
        a.token.tokenNumber.toLowerCase().includes(q) ||
        a.appointmentCode.toLowerCase().includes(q) ||
        a.service.nameEn.toLowerCase().includes(q) ||
        (a.service.nameKn || '').toLowerCase().includes(q) ||
        a.office.nameEn.toLowerCase().includes(q)
    );
  }, [appointments, downloadSearch]);

  const filteredDocs = useMemo(() => {
    const q = downloadSearch.trim().toLowerCase();
    return allUploadedDocs.filter((doc) => {
      if (docStatusFilter !== 'all' && doc.verificationStatus !== docStatusFilter) return false;
      if (!q) return true;
      return (
        doc.label.toLowerCase().includes(q) ||
        doc.originalName.toLowerCase().includes(q) ||
        doc.source.toLowerCase().includes(q)
      );
    });
  }, [allUploadedDocs, downloadSearch, docStatusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06265B] dark:text-white">
            {tr(lang, 'Download Centre', 'ಡೌನ್‌ಲೋಡ್ ಕೇಂದ್ರ')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            {tr(
              lang,
              'Search and download official PDF token receipts or preview your securely uploaded municipal documents.',
              'ಅಧಿಕೃತ PDF ಟೋಕನ್ ರಸೀದಿಗಳನ್ನು ಹುಡುಕಿ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ನಿಮ್ಮ ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
            )}
          </p>
        </div>

        {/* Search & Verification Filter Bar */}
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={downloadSearch}
              onChange={(e) => setDownloadSearch(e.target.value)}
              placeholder={tr(lang, 'Search token, service, or file...', 'ಟೋಕನ್, ಸೇವೆ ಅಥವಾ ಫೈಲ್ ಹುಡುಕಿ...')}
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
          </div>
          <select
            value={docStatusFilter}
            onChange={(e) =>
              setDocStatusFilter(e.target.value as 'all' | 'verified' | 'pending' | 'rejected')
            }
            aria-label={tr(lang, 'Filter documents by verification status', 'ಪರಿಶೀಲನಾ ಸ್ಥಿತಿಯ ಪ್ರಕಾರ ಫಿಲ್ಟರ್ ಮಾಡಿ')}
            className="px-3 py-2 text-sm font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#06265B] dark:text-white"
          >
            <option value="all">{tr(lang, 'All Document Statuses', 'ಎಲ್ಲಾ ದಾಖಲೆ ಸ್ಥಿತಿಗಳು')}</option>
            <option value="verified">{tr(lang, 'Verified Only', 'ಪರಿಶೀಲಿತ ಮಾತ್ರ')}</option>
            <option value="pending">{tr(lang, 'Pending Review', 'ಪರಿಶೀಲನೆ ಬಾಕಿ')}</option>
            <option value="rejected">{tr(lang, 'Rejected', 'ತಿರಸ್ಕೃತ')}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Token Receipts */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-5 py-4 bg-gradient-to-r from-[#06265B] to-[#0756C8] text-white flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#FFC928]" />
              <span>
                {tr(lang, 'Official Token Receipts (PDF)', 'ಅಧಿಕೃತ ಟೋಕನ್ ರಸೀದಿಗಳು (PDF)')} ({filteredAppointments.length})
              </span>
            </h2>
          </div>
          {filteredAppointments.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {appointments.length === 0
                  ? tr(lang, 'No appointment receipts available yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರಸೀದಿಗಳು ಲಭ್ಯವಿಲ್ಲ.')
                  : tr(lang, 'No token receipts match your search.', 'ನಿಮ್ಮ ಹುಡುಕಾಟಕ್ಕೆ ಹೊಂದುವ ರಸೀದಿಗಳು ಕಂಡುಬಂದಿಲ್ಲ.')}
              </p>
              {appointments.length === 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('book')}
                  className="px-4 py-2 text-sm font-bold rounded-xl bg-[#0756C8] hover:bg-[#06265B] text-white cursor-pointer"
                >
                  {tr(lang, 'Book Service Token', 'ಸೇವಾ ಟೋಕನ್ ಬುಕ್ ಮಾಡಿ')}
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAppointments.map((appt) => (
                <div key={appt.id} className="px-5 py-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold font-mono text-[#0756C8] dark:text-sky-400">
                      {appt.token.tokenNumber} · {appt.appointmentCode}
                    </p>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {localizedName(lang, appt.service)}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {localizedName(lang, appt.office)} · {appt.appointmentDate} · {appt.reportingTime}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTokenReceiptPdf(
                        {
                          tokenNumber: appt.token.tokenNumber,
                          appointmentCode: appt.appointmentCode,
                          citizenName: user?.fullName || '',
                          serviceName: localizedName(lang, appt.service),
                          departmentName: localizedName(lang, appt.department),
                          officeName: localizedName(lang, appt.office),
                          officeAddress: appt.office.address,
                          appointmentDate: appt.appointmentDate,
                          reportingTime: appt.reportingTime,
                          counterNumber: appt.token.counterNumber,
                          priorityApplied: appt.priorityApplied,
                          feeInr: appt.service.feeInr,
                        },
                        lang
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold rounded-xl bg-[#0756C8] hover:bg-[#06265B] text-white shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>PDF</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Uploaded Documents */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-5 py-4 bg-gradient-to-r from-[#06265B] to-[#0756C8] text-white flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#FFC928]" />
              <span>
                {tr(lang, 'My Uploaded Documents', 'ನಾನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆಗಳು')} ({filteredDocs.length})
              </span>
            </h2>
          </div>
          {filteredDocs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-300">
              {allUploadedDocs.length === 0
                ? tr(lang, 'No documents uploaded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿಲ್ಲ.')
                : tr(lang, 'No documents match your filter.', 'ನಿಮ್ಮ ಫಿಲ್ಟರ್‌ಗೆ ಹೊಂದುವ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.')}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredDocs.map((doc) => (
                <div key={doc.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{doc.label}</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                          doc.verificationStatus === 'verified'
                            ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : doc.verificationStatus === 'rejected'
                              ? 'bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}
                      >
                        {translateStatus(lang, doc.verificationStatus)}
                      </span>
                      {doc.fileAvailable === false && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-700">
                          {tr(lang, 'File Missing — Re-upload Required', 'ಫೈಲ್ ಲಭ್ಯವಿಲ್ಲ — ಮರು-ಅಪ್‌ಲೋಡ್ ಅಗತ್ಯ')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                      {doc.originalName} · {doc.source}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {doc.fileAvailable === false && onReuploadDocument ? (
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {reuploadingDocId === doc.id
                            ? tr(lang, 'Re-uploading...', 'ಮರು-ಅಪ್‌ಲೋಡ್...')
                            : tr(lang, 'Re-upload Document', 'ದಾಖಲೆ ಮರು-ಅಪ್‌ಲೋಡ್')}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp"
                          className="hidden"
                          disabled={reuploadingDocId === doc.id}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) onReuploadDocument(doc.id, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onPreviewDocument(doc.id, doc.originalName)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'Preview', 'ನೋಡಿ')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadDocument(doc.id, doc.originalName)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold rounded-lg border border-[#0756C8] text-[#0756C8] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'Download', 'ಡೌನ್‌ಲೋಡ್')}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. HELP & SUPPORT VIEW
 * ========================================================================== */
export const CitizenHelpView: React.FC<SecondaryViewCommonProps> = ({
  lang,
  referenceData,
  onNavigateTab,
}) => {
  const [officeQuery, setOfficeQuery] = useState('');
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>('all');

  const districts = referenceData?.districts || [];
  const allOffices = referenceData?.offices || [];
  const districtById = useMemo(
    () => new Map(districts.map((d) => [d.id, d])),
    [districts]
  );

  const filteredOffices = useMemo(() => {
    const q = officeQuery.trim().toLowerCase();
    return allOffices.filter((o) => {
      if (selectedDistrictId !== 'all' && String(o.districtId) !== selectedDistrictId) {
        return false;
      }
      if (!q) return true;
      const dist = districtById.get(o.districtId);
      const hay = [
        o.nameEn,
        o.nameKn || '',
        o.address || '',
        o.contactPhone || '',
        o.contactEmail || '',
        dist?.nameEn || '',
        dist?.nameKn || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allOffices, selectedDistrictId, officeQuery, districtById]);

  const faqs = useMemo(
    () => [
      {
        q: tr(lang, 'How do I book a municipal service token?', 'ನಗರ ಪಾಲಿಕೆ ಸೇವಾ ಟೋಕನ್ ಹೇಗೆ ಬುಕ್ ಮಾಡುವುದು?'),
        a: tr(
          lang,
          'Open Book Service Token, choose your Karnataka district, municipal office, department, and service, upload verified mandatory documents, review your confirmation summary, and select an available slot.',
          'ಸೇವಾ ಟೋಕನ್ ಬುಕಿಂಗ್ ತೆರೆಯಿರಿ, ಜಿಲ್ಲೆ, ಕಚೇರಿ, ಇಲಾಖೆ ಮತ್ತು ಸೇವೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ, ಪರಿಶೀಲಿತ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ, ಪರಿಶೀಲನಾ ಸಾರಾಂಶವನ್ನು ದೃಢೀಕರಿಸಿ ಸ್ಲಾಟ್ ಆರಿಸಿ.'
        ),
      },
      {
        q: tr(lang, 'Why are Queue Status and Application Status separate?', 'ಸರತಿ ಸ್ಥಿತಿ ಮತ್ತು ಅರ್ಜಿ ಸ್ಥಿತಿ ಏಕೆ ಪ್ರತ್ಯೇಕವಾಗಿವೆ?'),
        a: tr(
          lang,
          'Queue Status tracks your physical counter visit (Waiting, Serving, Completed, Skipped), while Application Status tracks officer document verification and final approval of your request.',
          'ಸರತಿ ಸ್ಥಿತಿಯು ನಿಮ್ಮ ಕೌಂಟರ್ ಭೇಟಿಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡುತ್ತದೆ ಮತ್ತು ಅರ್ಜಿ ಸ್ಥಿತಿಯು ಅಧಿಕಾರಿ ದಾಖಲೆ ಪರಿಶೀಲನೆ ಹಾಗೂ ಅಂತಿಮ ಅನುಮೋದನೆಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡುತ್ತದೆ.'
        ),
      },
      {
        q: tr(lang, 'Why was my uploaded document marked Duplicate Detected?', 'ನನ್ನ ಅಪ್‌ಲೋಡ್ ದಾಖಲೆ ನಕಲಿ ಎಂದು ಏಕೆ ಗುರುತಿಸಲಾಗಿದೆ?'),
        a: tr(
          lang,
          'Every uploaded photo or document is checked with cryptographic hashing and image similarity checks. If the same image was already submitted, please upload a different valid document for that requirement.',
          'ಪ್ರತಿ ಅಪ್‌ಲೋಡ್ ಫೋಟೋ ಅಥವಾ ದಾಖಲೆಯನ್ನು ಸುರಕ್ಷಿತ ಹ್ಯಾಶ್ ಮತ್ತು ಚಿತ್ರ ಸಾಮ್ಯತೆ ಮೂಲಕ ಪರಿಶೀಲಿಸಲಾಗುತ್ತದೆ. ಅದೇ ಚಿತ್ರವನ್ನು ಈಗಾಗಲೇ ಸಲ್ಲಿಸಿದ್ದರೆ, ದಯವಿಟ್ಟು ಬೇರೆ ಮಾನ್ಯ ದಾಖಲೆಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.'
        ),
      },
      {
        q: tr(lang, 'How do I receive live queue and SMS updates?', 'ಲೈವ್ ಸರತಿ ಮತ್ತು SMS ನವೀಕರಣಗಳನ್ನು ಹೇಗೆ ಪಡೆಯುವುದು?'),
        a: tr(
          lang,
          'Keep your mobile number updated in your account and check the Real-Time Queue or Notifications tab. When a municipal officer calls your token, your screen updates live and SMS alerts are logged.',
          'ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನವೀಕರಿಸಿ ಮತ್ತು ರಿಯಲ್-ಟೈಮ್ ಸರತಿ ಅಥವಾ ಅಧಿಸೂಚನೆಗಳ ಟ್ಯಾಬ್ ಪರಿಶೀಲಿಸಿ. ಅಧಿಕಾರಿ ನಿಮ್ಮ ಟೋಕನ್ ಕರೆದಾಗ ನೇರ ಅಪ್‌ಡೇಟ್ ಮತ್ತು SMS ಸೂಚನೆ ಲಭ್ಯವಾಗುತ್ತದೆ.'
        ),
      },
      {
        q: tr(lang, 'How do Civic Reward Points help with priority service?', 'ನಾಗರಿಕ ಬಹುಮಾನ ಅಂಕಗಳು ಆದ್ಯತೆ ಸೇವೆಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡುತ್ತವೆ?'),
        a: tr(
          lang,
          'When you submit genuine civic complaints with photo evidence and a Municipal Officer verifies them, you earn Reward Points. Reaching the required threshold unlocks Priority Queue eligibility.',
          'ಫೋಟೋ ಸಾಕ್ಷ್ಯದೊಂದಿಗೆ ನೈಜ ನಾಗರಿಕ ದೂರುಗಳನ್ನು ಸಲ್ಲಿಸಿ ಅಧಿಕಾರಿ ಪರಿಶೀಲಿಸಿದಾಗ ನಿಮಗೆ ಬಹುಮಾನ ಅಂಕಗಳು ದೊರೆಯುತ್ತವೆ. ಅಗತ್ಯ ಅಂಕಗಳನ್ನು ತಲುಪಿದಾಗ ಆದ್ಯತೆ ಸರತಿ ಅರ್ಹತೆ ಲಭ್ಯವಾಗುತ್ತದೆ.'
        ),
      },
      {
        q: tr(lang, 'Where can I download my token receipt and QR code?', 'ನನ್ನ ಟೋಕನ್ ರಸೀದಿ ಮತ್ತು QR ಕೋಡ್ ಎಲ್ಲಿ ಡೌನ್‌ಲೋಡ್ ಮಾಡಬಹುದು?'),
        a: tr(
          lang,
          'Open the Download Centre or My Appointments tab at any time to download official PDF receipts with your counter verification QR code and preview previously uploaded files.',
          'ಕೌಂಟರ್ ಪರಿಶೀಲನೆ QR ಕೋಡ್ ಸಹಿತ ಅಧಿಕೃತ PDF ರಸೀದಿಗಳನ್ನು ಡೌನ್‌ಲೋಡ್ ಮಾಡಲು ಮತ್ತು ಹಿಂದೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಫೈಲ್‌ಗಳನ್ನು ನೋಡಲು ಡೌನ್‌ಲೋಡ್ ಕೇಂದ್ರ ಅಥವಾ ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳ ಟ್ಯಾಬ್ ತೆರೆಯಿರಿ.'
        ),
      },
    ],
    [lang]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06265B] dark:text-white">
          {tr(lang, 'Help & Municipal Support', 'ಸಹಾಯ ಮತ್ತು ನಗರ ಪಾಲಿಕೆ ಬೆಂಬಲ')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
          {tr(
            lang,
            'Karnataka Directorate of Municipal Administration citizen helpline, office directory, working hours, and service guidance.',
            'ಕರ್ನಾಟಕ ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯದ ನಾಗರಿಕ ಸಹಾಯವಾಣಿ, ಕಚೇರಿ ಡೈರೆಕ್ಟರಿ, ಕೆಲಸದ ಸಮಯ ಮತ್ತು ಸೇವಾ ಮಾರ್ಗದರ್ಶನ.'
          )}
        </p>
      </div>

      {/* Top 3 Helpline, Office Hours & Quick Actions Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5 shadow-xs">
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-slate-800 text-[#0756C8] dark:text-sky-400 flex items-center justify-center">
            <Headphones className="w-5 h-5" />
          </div>
          <h2 className="text-base font-extrabold text-[#06265B] dark:text-white">
            {tr(lang, 'Citizen Helpline', 'ನಾಗರಿಕ ಸಹಾಯವಾಣಿ')}
          </h2>
          <p className="text-2xl font-mono font-extrabold text-[#0756C8] dark:text-sky-300 tabular-nums">
            1800-425-0000
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {tr(lang, 'Toll-free Karnataka Municipal Support Desk', 'ಉಚಿತ ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಸಹಾಯ ಕೇಂದ್ರ')}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5 shadow-xs">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <h2 className="text-base font-extrabold text-[#06265B] dark:text-white">
            {tr(lang, 'Office Working Hours', 'ಕಚೇರಿ ಕೆಲಸದ ಸಮಯ')}
          </h2>
          <p className="text-base font-bold text-slate-900 dark:text-white">
            {tr(lang, 'Monday – Saturday', 'ಸೋಮವಾರ – ಶನಿವಾರ')}
          </p>
          <p className="text-sm font-mono font-bold text-[#0756C8] dark:text-sky-300">
            {tr(lang, '10:00 AM – 5:30 PM IST', 'ಬೆಳಿಗ್ಗೆ 10:00 – ಸಂಜೆ 5:30 (IST)')}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {tr(lang, 'Closed on Sundays & Karnataka State Holidays', 'ಭಾನುವಾರ ಮತ್ತು ರಾಜ್ಯ ರಜಾದಿನಗಳಲ್ಲಿ ಮುಚ್ಚಿರುತ್ತದೆ')}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5 shadow-xs">
          <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-slate-800 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
          <h2 className="text-base font-extrabold text-[#06265B] dark:text-white">
            {tr(lang, 'Need Immediate Assistance?', 'ತಕ್ಷಣದ ಸಹಾಯ ಬೇಕೇ?')}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {tr(
              lang,
              'Locate your nearest Municipal Office, verify documents, or submit a civic complaint.',
              'ನಿಮ್ಮ ಹತ್ತಿರದ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಹುಡುಕಿ, ದಾಖಲೆ ಪರಿಶೀಲಿಸಿ ಅಥವಾ ದೂರು ಸಲ್ಲಿಸಿ.'
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigateTab('offices')}
              className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#0756C8] hover:bg-[#06265B] text-white cursor-pointer"
            >
              {tr(lang, 'Office Locator', 'ಕಚೇರಿ ಪತ್ತೆದಾರ')}
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('find_office')}
              className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#FFC928] text-[#06265B] hover:bg-amber-300 cursor-pointer"
            >
              {tr(lang, 'Required Docs', 'ಅಗತ್ಯ ದಾಖಲೆಗಳು')}
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('complaints')}
              className="px-3.5 py-2 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {tr(lang, 'File Complaint', 'ದೂರು ದಾಖಲಿಸಿ')}
            </button>
          </div>
        </div>
      </div>

      {/* Searchable Full Karnataka Municipal Office Contact Directory */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-[#06265B] to-[#0756C8] text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold">
              {tr(lang, 'Karnataka Municipal Office Contact Directory', 'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಸಂಪರ್ಕ ಡೈರೆಕ್ಟರಿ')} (
              {filteredOffices.length})
            </h2>
            <p className="text-xs text-blue-100 mt-0.5">
              {tr(
                lang,
                'Filter by district or search office name, address, phone, or official email.',
                'ಜಿಲ್ಲೆಯ ಪ್ರಕಾರ ಶೋಧಿಸಿ ಅಥವಾ ಕಚೇರಿ ಹೆಸರು, ವಿಳಾಸ, ಫೋನ್ ಅಥವಾ ಇಮೇಲ್ ಹುಡುಕಿ.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-blue-200 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={officeQuery}
                onChange={(e) => setOfficeQuery(e.target.value)}
                placeholder={tr(lang, 'Search office or city...', 'ಕಚೇರಿ ಅಥವಾ ನಗರ ಹುಡುಕಿ...')}
                className="pl-9 pr-3 py-1.5 text-sm rounded-lg bg-white text-[#06265B] placeholder:text-slate-500 w-52"
              />
            </div>
            <SearchableLocationSelect
              kind="district"
              lang={lang}
              value={selectedDistrictId}
              onChange={(nextVal) => setSelectedDistrictId(nextVal)}
              ariaLabel={tr(lang, 'Filter offices by district', 'ಜಿಲ್ಲೆಯ ಪ್ರಕಾರ ಶೋಧಿಸಿ')}
              emptyOption={{ value: 'all', label: tr(lang, 'All Districts', 'ಎಲ್ಲಾ ಜಿಲ್ಲೆಗಳು') }}
              options={districts.map((d) => ({
                value: String(d.id),
                label: localizedName(lang, d),
                searchText: buildLocationSearchText(d),
              }))}
              wrapperClassName="relative inline-block min-w-[180px]"
              className="w-full px-3 py-1.5 text-sm font-bold rounded-lg bg-white text-[#06265B]"
            />
          </div>
        </div>

        {filteredOffices.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-300">
            {tr(lang, 'No municipal offices match your filter.', 'ನಿಮ್ಮ ಹುಡುಕಾಟಕ್ಕೆ ಹೊಂದುವ ಕಚೇರಿಗಳು ಕಂಡುಬಂದಿಲ್ಲ.')}
          </div>
        ) : (
          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filteredOffices.map((o) => {
              const dist = districtById.get(o.districtId);
              return (
                <div
                  key={o.id}
                  className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-extrabold text-[#06265B] dark:text-white">
                        {localizedName(lang, o)}
                      </p>
                      {dist && (
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-slate-800 border border-blue-200 dark:border-slate-700 text-xs font-bold text-[#0756C8] dark:text-sky-300">
                          {localizedName(lang, dist)}
                        </span>
                      )}
                    </div>
                    {o.address && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0756C8]" />
                        <span>{o.address}</span>
                      </p>
                    )}
                  </div>
                  <div className="text-left sm:text-right font-mono text-xs space-y-0.5 shrink-0">
                    {o.contactPhone && (
                      <p className="font-bold text-slate-900 dark:text-white flex items-center sm:justify-end gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-[#0756C8]" />
                        <span>{o.contactPhone}</span>
                      </p>
                    )}
                    {o.contactEmail && (
                      <p className="text-[#0756C8] dark:text-sky-300 font-semibold">{o.contactEmail}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Comprehensive Citizen Frequently Asked Questions */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-xs">
        <h2 className="text-lg font-extrabold text-[#06265B] dark:text-white">
          {tr(lang, 'Frequently Asked Questions', 'ಪದೇ ಪದೇ ಕೇಳಲಾಗುವ ಪ್ರಶ್ನೆಗಳು')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {faqs.map((item, idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 space-y-1.5"
            >
              <p className="text-sm font-extrabold text-[#06265B] dark:text-white flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0756C8] shrink-0 mt-1" />
                <span>{item.q}</span>
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed pl-6">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
