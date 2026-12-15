import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  Bell,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  Gift,
  Headphones,
  History,
  MapPin,
  MessageSquare,
  Phone,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Star,
  Ticket,
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser, LangCode, MunicipalOffice, ReferenceData } from '../types/index.ts';
import type { ReceiptPayload } from '../lib/exportReports.ts';
import { downloadTokenReceiptPdf } from '../lib/exportReports.ts';
import { localizedName, tr, translateCategory, translateStatus } from '../i18n/translations.ts';
import { localizeNotification } from '../i18n/notificationLocalization.ts';
import { AnimatedCounter } from './AnimatedCounter.tsx';
import { PortalBackButton } from './PortalBackButton.tsx';
import type {
  CitizenAppointmentItem,
  CitizenDraftDoc,
  CitizenOverviewData,
  CitizenUploadedDoc,
  DocUploadFeedbackMap,
} from './citizenTypes.ts';
import serviceHallThumb from '../assets/images/karnataka_service_hall_1795795120764.jpg';
import { PriorityLevelBadge } from './RewardPriorityManagementPanel.tsx';

interface CitizenOverviewSectionsProps {
  lang: LangCode;
  user: AuthUser | null;
  data: CitizenOverviewData | null;
  loading: boolean;
  referenceData: ReferenceData | null;
  socketConnected: boolean;
  bookDeptId: string;
  bookServiceId: string;
  onChangeDept: (deptId: string) => void;
  onChangeService: (serviceId: string) => void;
  onNavigateTab: (tab: string) => void;
  onOpenReceiptModal: (receipt: ReceiptPayload) => void;
  onUploadPreBookingDoc: (serviceDocumentId: number, file: File) => Promise<void>;
  onDeletePreBookingDoc: (docId: number, serviceDocId?: number | null) => Promise<void>;
  onUploadApptDoc: (appointmentId: number, file: File, serviceDocumentId?: number | null) => Promise<void>;
  onDownloadDocument: (docId: number, originalName: string) => Promise<void>;
  onPreviewDocument: (docId: number, originalName: string) => Promise<void>;
  onCancelAppointment: (appointmentId: number) => Promise<void>;
  onMarkSingleNotificationRead: (notifId: number) => Promise<void>;
  onFocusOfficeInLocator: (office: MunicipalOffice) => void;
  uploadingDraftDocId: number | null;
  uploadingForAppt: number | null;
  uploadProgress: number | null;
  docUploadFeedbackMap?: DocUploadFeedbackMap;
  onRefresh: () => void;
}

function getQueueStatusStyle(status: string): string {
  const key = status.toLowerCase();
  if (key === 'serving' || key === 'completed' || key === 'called') {
    return 'bg-[#16A34A] text-white shadow-xs';
  }
  if (key === 'waiting' || key === 'booked' || key === 'confirmed') {
    return 'bg-[#1675E8] text-white shadow-xs';
  }
  if (key === 'skipped' || key === 'missed' || key === 'cancelled' || key === 'no_show') {
    return 'bg-[#DC2626] text-white shadow-xs';
  }
  return 'bg-slate-600 text-white';
}

function getApplicationStatusStyle(status: string): string {
  const key = status.toLowerCase();
  if (key === 'approved' || key === 'verified' || key === 'completed') {
    return 'bg-[#16A34A] text-white shadow-xs';
  }
  if (key === 'rejected') {
    return 'bg-[#DC2626] text-white shadow-xs';
  }
  if (key === 'missing_documents' || key === 'on_hold') {
    return 'bg-[#F59E0B] text-white shadow-xs';
  }
  return 'bg-[#0756C8] text-white shadow-xs';
}

function getComplaintStatusStyle(status: string): string {
  const key = status.toLowerCase();
  if (key === 'resolved' || key === 'verified_approved') {
    return 'bg-[#16A34A] text-white';
  }
  if (key === 'rejected') {
    return 'bg-[#DC2626] text-white';
  }
  return 'bg-[#F59E0B] text-white';
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d
    .toLocaleDateString('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    .replace(/\//g, '-');
}

function formatRelativeTime(iso: string, lang: LangCode): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return tr(lang, 'Just now', 'ಈಗ ತಾನೇ');
  if (mins < 60) return lang === 'kn' ? `${mins} ನಿಮಿಷಗಳ ಹಿಂದೆ` : `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return lang === 'kn' ? `${hrs} ಗಂಟೆಗಳ ಹಿಂದೆ` : `${hrs} ${hrs === 1 ? 'hour' : 'hours'} ago`;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CitizenOverviewSections: React.FC<CitizenOverviewSectionsProps> = ({
  lang,
  user,
  data,
  loading,
  referenceData,
  socketConnected,
  bookDeptId,
  bookServiceId,
  onChangeDept,
  onChangeService,
  onNavigateTab,
  onOpenReceiptModal,
  onUploadPreBookingDoc,
  onDeletePreBookingDoc,
  onUploadApptDoc,
  onDownloadDocument,
  onPreviewDocument,
  onCancelAppointment,
  onMarkSingleNotificationRead,
  onFocusOfficeInLocator,
  uploadingDraftDocId,
  uploadingForAppt,
  uploadProgress,
  docUploadFeedbackMap,
  onRefresh,
}) => {
  const [featuredApptIndex, setFeaturedApptIndex] = useState(0);
  const [detailAppt, setDetailAppt] = useState<CitizenAppointmentItem | null>(null);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  const today = data?.today || new Date().toISOString().slice(0, 10);
  const appointments = data?.appointments || [];
  const complaints = data?.complaints || [];
  const notifications = data?.notifications || [];

  // Live metrics computed strictly from real PostgreSQL records
  const metrics = useMemo(() => {
    const activeTokensCount = appointments.filter((a) =>
      ['booked', 'confirmed', 'waiting', 'called', 'serving'].includes(a.token.status.toLowerCase())
    ).length;

    const upcomingAppointmentsCount = appointments.filter(
      (a) =>
        a.appointmentDate >= today &&
        !['cancelled', 'completed'].includes(a.status.toLowerCase()) &&
        !['cancelled', 'completed'].includes(a.token.status.toLowerCase())
    ).length;

    const pendingApplicationsCount = appointments.filter((a) => {
      if (!a.application) return false;
      const st = a.application.status.toLowerCase();
      return !['approved', 'rejected', 'completed', 'cancelled'].includes(st);
    }).length;

    const completedServicesCount = appointments.filter(
      (a) =>
        a.token.status.toLowerCase() === 'completed' ||
        a.status.toLowerCase() === 'completed' ||
        a.application?.status.toLowerCase() === 'completed'
    ).length;

    const openComplaintsCount = complaints.filter(
      (c) => !['resolved', 'rejected', 'closed'].includes(c.status.toLowerCase())
    ).length;

    const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;
    const totalPoints = data?.rewards.totalPoints ?? 0;

    return {
      activeTokensCount,
      upcomingAppointmentsCount,
      pendingApplicationsCount,
      completedServicesCount,
      openComplaintsCount,
      totalPoints,
      unreadNotificationsCount,
    };
  }, [appointments, complaints, notifications, data?.rewards.totalPoints, today]);

  // Reward earned vs used computed directly from reward_points history
  const rewardStats = useMemo(() => {
    const history = data?.rewards.history || [];
    let earned = 0;
    let used = 0;
    for (const h of history) {
      if (h.pointsDelta >= 0) earned += h.pointsDelta;
      else used += Math.abs(h.pointsDelta);
    }
    const current = data?.rewards.totalPoints ?? 0;
    if (earned === 0 && current > 0) earned = current;
    const threshold = data?.priorityThreshold ?? 50;
    const pct = Math.min(100, Math.round((current / Math.max(1, threshold)) * 100));
    return { earned, used, current, threshold, pct };
  }, [data?.rewards, data?.priorityThreshold]);

  // Draft docs lookup
  const uploadedDraftByDocId = useMemo(() => {
    const map: Record<number, CitizenDraftDoc> = {};
    for (const d of data?.draftDocuments || []) {
      if (d.serviceDocumentId) map[d.serviceDocumentId] = d;
    }
    return map;
  }, [data?.draftDocuments]);

  // Any rejected uploaded documents across citizen's appointments so citizen sees reason & can re-upload
  const rejectedDocs = useMemo(() => {
    const list: Array<{ appt: CitizenAppointmentItem; doc: CitizenUploadedDoc }> = [];
    for (const appt of appointments) {
      for (const doc of appt.uploadedDocuments) {
        if (doc.verificationStatus.toLowerCase() === 'rejected') {
          list.push({ appt, doc });
        }
      }
    }
    return list;
  }, [appointments]);

  const filteredServices = useMemo(
    () => (referenceData?.services || []).filter((s) => s.departmentId === Number(bookDeptId)),
    [referenceData?.services, bookDeptId]
  );

  const selectedService = useMemo(
    () => (referenceData?.services || []).find((s) => s.id === Number(bookServiceId)) || null,
    [referenceData?.services, bookServiceId]
  );

  // Featured appointment (clamped safely)
  const safeApptIndex = Math.min(featuredApptIndex, Math.max(0, appointments.length - 1));
  const featuredAppt = appointments[safeApptIndex] || null;

  // Primary municipal office for Office Locator card (matched to citizen's district, else first active)
  const featuredOffice = useMemo(() => {
    const offices = referenceData?.offices || [];
    if (offices.length === 0) return null;
    if (data?.liveQueue?.officeId) {
      const liveOffice = offices.find((o) => o.id === data.liveQueue?.officeId);
      if (liveOffice) return liveOffice;
    }
    if (data?.profile?.districtId) {
      const distOffice = offices.find((o) => o.districtId === data.profile?.districtId);
      if (distOffice) return distOffice;
    }
    return offices[0];
  }, [referenceData?.offices, data?.liveQueue?.officeId, data?.profile?.districtId]);

  const buildReceipt = (appt: CitizenAppointmentItem): ReceiptPayload => ({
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

  // 7 Colourful Summary Cards (exact palette & sequence)
  const summaryCards = [
    {
      id: 'active_tokens',
      title: tr(lang, 'Active Tokens', 'ಸಕ್ರಿಯ ಟೋಕನ್‌ಗಳು'),
      count: metrics.activeTokensCount,
      suffix: '',
      icon: <Ticket className="w-6 h-6 text-white" />,
      gradient: 'from-[#1675E8] to-[#0756C8]',
      targetTab: 'queue',
    },
    {
      id: 'upcoming_appts',
      title: tr(lang, 'Upcoming Appointments', 'ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್'),
      count: metrics.upcomingAppointmentsCount,
      suffix: '',
      icon: <CalendarCheck className="w-6 h-6 text-white" />,
      gradient: 'from-[#22C55E] to-[#16A34A]',
      targetTab: 'my_appointments',
    },
    {
      id: 'pending_apps',
      title: tr(lang, 'Pending Applications', 'ಬಾಕಿ ಇರುವ ಅರ್ಜಿಗಳು'),
      count: metrics.pendingApplicationsCount,
      suffix: '',
      icon: <FileText className="w-6 h-6 text-white" />,
      gradient: 'from-[#F59E0B] to-[#D97706]',
      targetTab: 'smart_tools',
    },
    {
      id: 'completed_services',
      title: tr(lang, 'Completed Services', 'ಪೂರ್ಣಗೊಂಡ ಸೇವೆಗಳು'),
      count: metrics.completedServicesCount,
      suffix: '',
      icon: <CheckCircle2 className="w-6 h-6 text-white" />,
      gradient: 'from-[#8B5CF6] to-[#7C3AED]',
      targetTab: 'my_appointments',
    },
    {
      id: 'open_complaints',
      title: tr(lang, 'Open Civic Complaints', 'ತೆರೆದ ನಾಗರಿಕ ದೂರುಗಳು'),
      count: metrics.openComplaintsCount,
      suffix: '',
      icon: <MessageSquare className="w-6 h-6 text-white" />,
      gradient: 'from-[#06B6D4] to-[#0891B2]',
      targetTab: 'complaints',
    },
    {
      id: 'reward_points',
      title: tr(lang, 'Reward Points', 'ಬಹುಮಾನ ಅಂಕಗಳು'),
      count: metrics.totalPoints,
      suffix: ` ${tr(lang, 'pts', 'ಅಂಕ')}`,
      icon: <Star className="w-6 h-6 text-[#FFC928] fill-[#FFC928]" />,
      gradient: 'from-[#84CC16] to-[#65A30D]',
      targetTab: 'rewards',
    },
    {
      id: 'unread_notifications',
      title: tr(lang, 'Unread Notifications', 'ಓದದ ಅಧಿಸೂಚನೆಗಳು'),
      count: metrics.unreadNotificationsCount,
      suffix: '',
      icon: <Bell className="w-6 h-6 text-white" />,
      gradient: 'from-[#EF4444] to-[#DC2626]',
      targetTab: 'notifications',
    },
  ];

  const liveQueueStatusMessage = useMemo(() => {
    if (!data?.liveQueue) return null;
    const st = data.liveQueue.status.toLowerCase();
    if (st === 'serving') {
      return {
        text: tr(lang, 'Your Token is Currently Being Served', 'ನಿಮ್ಮ ಟೋಕನ್ ಪ್ರಸ್ತುತ ಸೇವೆಯಲ್ಲಿದೆ'),
        tone: 'bg-[#DCFCE7] text-[#14532D] border-[#86EFAC] dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800',
        iconTone: 'text-[#16A34A]',
      };
    }
    if (st === 'called') {
      return {
        text: tr(
          lang,
          'Your Token Has Been Called — Please Proceed to Counter',
          'ನಿಮ್ಮ ಟೋಕನ್ ಕರೆಯಲಾಗಿದೆ — ದಯವಿಟ್ಟು ಕೌಂಟರ್‌ಗೆ ತೆರಳಿ'
        ),
        tone: 'bg-amber-50 text-amber-950 border-amber-300 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800',
        iconTone: 'text-[#F59E0B]',
      };
    }
    return {
      text: tr(lang, 'Queue Running Normally', 'ಸರತಿ ಸಾಮಾನ್ಯವಾಗಿ ನಡೆಯುತ್ತಿದೆ'),
      tone: 'bg-[#DCFCE7] text-[#14532D] border-[#86EFAC] dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800',
      iconTone: 'text-[#16A34A]',
    };
  }, [data?.liveQueue, lang]);

  return (
    <div className="space-y-5">
      {/* 5. Seven Colourful Summary Cards Directly Below Top Navigation Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-4">
        {summaryCards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => onNavigateTab(card.targetTab)}
            className={`ka-dash-card text-left rounded-2xl bg-gradient-to-br ${card.gradient} text-white p-4 shadow-md shadow-[#06265B]/15 ring-1 ring-white/15 flex flex-col justify-between min-h-[140px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#06265B]`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="w-11 h-11 rounded-xl bg-white/20 ring-1 ring-white/25 flex items-center justify-center shrink-0 shadow-xs">
                {card.icon}
              </div>
              <div className="text-right min-w-0">
                <p className="text-2xl sm:text-[30px] font-extrabold leading-none tabular-nums font-display tracking-tight drop-shadow-2xs">
                  {loading ? '—' : <AnimatedCounter value={card.count} />}
                  {!loading && card.suffix && (
                    <span className="text-sm font-bold ml-0.5 opacity-95">{card.suffix}</span>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-3">
              <p className="text-[14.5px] font-extrabold leading-snug text-white line-clamp-2">
                {card.title}
              </p>
              <div className="mt-2.5 pt-2 border-t border-white/25 flex items-center justify-between text-[13px] font-bold text-white/95">
                <span>{tr(lang, 'View Details', 'ವಿವರ ನೋಡಿ')}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* 5. MAIN DASHBOARD — FIRST ROW: My Appointments & Applications + Real-Time Queue */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Card 1: My Appointments & Applications */}
        <section className="xl:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] hover:border-[#8DBAF8] dark:border-slate-800 shadow-md shadow-[#06265B]/8 overflow-hidden flex flex-col">
          <div className="bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#1675E8] text-white px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <CalendarCheck className="w-5 h-5 text-[#FFC928]" />
              </span>
              <h2 className="text-[18px] sm:text-[19px] font-extrabold tracking-tight truncate">
                {tr(lang, 'My Appointments & Applications', 'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಮತ್ತು ಅರ್ಜಿಗಳು')}
              </h2>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {appointments.length > 1 && (
                <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/15 text-xs font-mono font-bold text-white">
                  <button
                    type="button"
                    disabled={safeApptIndex === 0}
                    onClick={() => setFeaturedApptIndex((i) => Math.max(0, i - 1))}
                    className="p-0.5 rounded hover:bg-white/20 disabled:opacity-35 cursor-pointer"
                    aria-label={tr(lang, 'Previous appointment', 'ಹಿಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್')}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="tabular-nums px-1">
                    {safeApptIndex + 1}/{appointments.length}
                  </span>
                  <button
                    type="button"
                    disabled={safeApptIndex >= appointments.length - 1}
                    onClick={() => setFeaturedApptIndex((i) => Math.min(appointments.length - 1, i + 1))}
                    className="p-0.5 rounded hover:bg-white/20 disabled:opacity-35 cursor-pointer"
                    aria-label={tr(lang, 'Next appointment', 'ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್')}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => onNavigateTab('my_appointments')}
                className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-xl bg-white/18 hover:bg-white/28 text-white text-xs sm:text-[13px] font-bold whitespace-nowrap cursor-pointer"
              >
                <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ ನೋಡಿ')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-5">
            {loading ? (
              <div className="animate-pulse space-y-4 py-4">
                <div className="h-6 w-1/2 bg-slate-200 dark:bg-slate-800 rounded-lg" />
                <div className="h-4 w-2/3 bg-slate-100 dark:bg-slate-800 rounded-lg" />
                <div className="h-11 w-full bg-slate-100 dark:bg-slate-800 rounded-xl" />
              </div>
            ) : !featuredAppt ? (
              <div className="py-7 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#EAF3FF] dark:bg-slate-800 text-[#0756C8] dark:text-sky-400 flex items-center justify-center mx-auto">
                  <CalendarCheck className="w-6 h-6" />
                </div>
                <p className="text-base font-extrabold text-[#06265B] dark:text-white">
                  {tr(lang, 'No appointments booked yet', 'ಇನ್ನೂ ಯಾವುದೇ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಿಲ್ಲ')}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  {tr(
                    lang,
                    'Book a Karnataka municipal service token to track your appointment, queue status, and application progress here.',
                    'ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್, ಸರತಿ ಸ್ಥಿತಿ ಮತ್ತು ಅರ್ಜಿ ಪ್ರಗತಿಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಸೇವಾ ಟೋಕನ್ ಬುಕ್ ಮಾಡಿ.'
                  )}
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('book')}
                    className="portal-btn px-5 py-2.5 min-h-[44px] text-sm font-bold rounded-xl bg-gradient-to-r from-[#0756C8] to-[#1675E8] hover:from-[#0645A3] hover:to-[#0F62CC] text-white shadow-sm cursor-pointer"
                  >
                    {tr(lang, 'Book Service Token', 'ಸೇವಾ ಟೋಕನ್ ಬುಕ್ ಮಾಡಿ')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                  {/* Left: Service Hall Photo + Appointment Details */}
                  <div className="md:col-span-8 flex items-start gap-4 min-w-0">
                    <div className="w-24 h-24 sm:w-28 sm:h-24 rounded-xl overflow-hidden border border-[#C9DDF8] dark:border-slate-700 shrink-0 bg-[#EAF3FF] dark:bg-slate-800 flex items-center justify-center shadow-xs">
                      {!thumbFailed ? (
                        <img
                          src={serviceHallThumb}
                          alt={localizedName(lang, featuredAppt.office)}
                          referrerPolicy="no-referrer"
                          onError={() => setThumbFailed(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Building2 className="w-9 h-9 text-[#0756C8]" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <p className="text-base sm:text-lg font-extrabold font-mono text-[#0756C8] dark:text-sky-400 truncate tabular-nums">
                        {featuredAppt.appointmentCode}
                      </p>
                      <p className="text-[15px] font-extrabold text-[#06265B] dark:text-white leading-snug">
                        {localizedName(lang, featuredAppt.service)}
                      </p>
                      <p className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 flex items-start gap-1.5 leading-snug">
                        <MapPin className="w-4 h-4 text-[#0756C8] dark:text-sky-400 shrink-0 mt-0.5" />
                        <span>{localizedName(lang, featuredAppt.office)}</span>
                      </p>
                      <p className="text-xs sm:text-sm font-bold text-[#06265B] dark:text-slate-200 font-mono flex items-center gap-1.5 tabular-nums">
                        <Calendar className="w-4 h-4 text-[#0756C8] dark:text-sky-400 shrink-0" />
                        <span>
                          {featuredAppt.appointmentDate} · {featuredAppt.reportingTime}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Right: Separate Queue Status & Application Status */}
                  <div className="md:col-span-4 md:border-l md:border-[#DCE8FA] dark:md:border-slate-800 md:pl-5 flex flex-row md:flex-col items-center md:items-center justify-around md:justify-center gap-4 text-center">
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        {tr(lang, 'Queue Status', 'ಸರತಿ ಸ್ಥಿತಿ')}
                      </p>
                      <span
                        className={`inline-flex items-center justify-center min-w-[104px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-extrabold ${getQueueStatusStyle(
                          featuredAppt.token.status
                        )}`}
                      >
                        {translateStatus(lang, featuredAppt.token.status)}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        {tr(lang, 'Application Status', 'ಅರ್ಜಿ ಸ್ಥಿತಿ')}
                      </p>
                      <span
                        className={`inline-flex items-center justify-center min-w-[104px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-extrabold ${getApplicationStatusStyle(
                          featuredAppt.application?.status || featuredAppt.status
                        )}`}
                      >
                        {translateStatus(lang, featuredAppt.application?.status || featuredAppt.status)}
                      </span>
                      {featuredAppt.application?.priorityLevel &&
                        featuredAppt.application.priorityLevel !== 'normal' && (
                          <div className="pt-1">
                            <PriorityLevelBadge
                              level={featuredAppt.application.priorityLevel}
                              lang={lang}
                              size="xs"
                            />
                          </div>
                        )}
                    </div>
                  </div>
                </div>

                {/* Well-Spaced Action Buttons Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-4 border-t border-[#E6EFFC] dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setDetailAppt(featuredAppt)}
                    className="portal-btn inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-bold rounded-xl border border-[#BFD8FA] dark:border-slate-700 bg-[#F4F8FF] dark:bg-slate-800 text-[#06265B] dark:text-sky-300 hover:bg-[#EAF3FF] dark:hover:bg-slate-700 hover:border-[#0756C8] shadow-2xs whitespace-nowrap cursor-pointer"
                  >
                    <Eye className="w-4 h-4 text-[#0756C8] dark:text-sky-400 shrink-0" />
                    <span>{tr(lang, 'View Details', 'ವಿವರ ನೋಡಿ')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadTokenReceiptPdf(buildReceipt(featuredAppt), lang)}
                    className="portal-btn inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-bold rounded-xl border border-[#BFD8FA] dark:border-slate-700 bg-[#F4F8FF] dark:bg-slate-800 text-[#06265B] dark:text-sky-300 hover:bg-[#EAF3FF] dark:hover:bg-slate-700 hover:border-[#0756C8] shadow-2xs whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#0756C8] dark:text-sky-400 shrink-0" />
                    <span>{tr(lang, 'Download Receipt', 'ರಸೀದಿ ಡೌನ್‌ಲೋಡ್')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenReceiptModal(buildReceipt(featuredAppt))}
                    className="portal-btn inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-bold rounded-xl border border-[#BFD8FA] dark:border-slate-700 bg-[#F4F8FF] dark:bg-slate-800 text-[#06265B] dark:text-sky-300 hover:bg-[#EAF3FF] dark:hover:bg-slate-700 hover:border-[#0756C8] shadow-2xs whitespace-nowrap cursor-pointer"
                  >
                    <QrCode className="w-4 h-4 text-[#0756C8] dark:text-sky-400 shrink-0" />
                    <span>{tr(lang, 'QR Code', 'QR ಕೋಡ್')}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Card 2: Real-Time Queue */}
        <section className="xl:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] hover:border-[#8DBAF8] dark:border-slate-800 shadow-md shadow-[#06265B]/8 overflow-hidden flex flex-col">
          <div className="bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#1675E8] text-white px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5 text-[#FFC928]" />
              </span>
              <h2 className="text-[18px] sm:text-[19px] font-extrabold tracking-tight truncate">
                {tr(lang, 'Real-Time Queue', 'ನೈಜ-ಸಮಯದ ಸರತಿ')}
              </h2>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${
                  socketConnected
                    ? 'bg-[#16A34A] text-white'
                    : 'bg-[#F59E0B] text-white'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${socketConnected ? 'bg-[#BBF7D0]' : 'bg-white'}`}
                  aria-hidden="true"
                />
                {socketConnected ? tr(lang, 'Live', 'ಲೈವ್') : tr(lang, 'Syncing', 'ಸಿಂಕ್ ಆಗುತ್ತಿದೆ')}
              </span>
              <button
                type="button"
                onClick={onRefresh}
                className="portal-btn p-2 min-w-[36px] min-h-[36px] rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                aria-label={tr(lang, 'Refresh queue', 'ಸರತಿ ನವೀಕರಿಸಿ')}
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            {loading ? (
              <div className="animate-pulse space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-xl" />
                <div className="grid grid-cols-3 gap-3">
                  <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-xl" />
                  <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-xl" />
                  <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-xl" />
                </div>
              </div>
            ) : !data?.liveQueue ? (
              <div className="py-5 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#EAF3FF] dark:bg-slate-800 text-[#0756C8] dark:text-sky-400 flex items-center justify-center mx-auto">
                  <Clock className="w-6 h-6" />
                </div>
                <p className="text-base font-extrabold text-[#06265B] dark:text-white">
                  {tr(lang, 'No Active Queue Token Today', 'ಇಂದು ಯಾವುದೇ ಸಕ್ರಿಯ ಸರತಿ ಟೋಕನ್ ಇಲ್ಲ')}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {tr(
                    lang,
                    'Book a service token to see your live token number, people ahead, counter, and estimated wait time.',
                    'ನಿಮ್ಮ ನೇರ ಟೋಕನ್ ಸಂಖ್ಯೆ, ಮುಂದಿರುವವರು, ಕೌಂಟರ್ ಮತ್ತು ಅಂದಾಜು ಕಾಯುವ ಸಮಯ ನೋಡಲು ಟೋಕನ್ ಬುಕ್ ಮಾಡಿ.'
                  )}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('book')}
                    className="portal-btn px-4 py-2.5 min-h-[42px] text-sm font-bold rounded-xl bg-gradient-to-r from-[#0756C8] to-[#1675E8] hover:from-[#0645A3] hover:to-[#0F62CC] text-white cursor-pointer"
                  >
                    {tr(lang, 'Book Token', 'ಟೋಕನ್ ಬುಕ್ ಮಾಡಿ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('queue')}
                    className="portal-btn px-4 py-2.5 min-h-[42px] text-sm font-bold rounded-xl border border-[#BFD8FA] dark:border-slate-700 text-[#06265B] dark:text-slate-200 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {tr(lang, 'Hall Display', 'ಹಾಲ್ ಪ್ರದರ್ಶನ')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 divide-x divide-[#C9DDF8] dark:divide-slate-700 bg-[#EAF3FF] dark:bg-slate-800/70 rounded-xl border border-[#C9DDF8] dark:border-slate-700 py-4 px-3 text-center">
                  <div className="px-2">
                    <p className="text-xs font-bold text-[#06265B]/75 dark:text-slate-300">
                      {tr(lang, 'Your Token', 'ನಿಮ್ಮ ಟೋಕನ್')}
                    </p>
                    <p className="text-xl sm:text-2xl font-extrabold font-mono text-[#0756C8] dark:text-sky-400 mt-1 tabular-nums break-all">
                      {data.liveQueue.tokenNumber}
                    </p>
                  </div>
                  <div className="px-2">
                    <p className="text-xs font-bold text-[#06265B]/75 dark:text-slate-300">
                      {tr(lang, 'Now Serving', 'ಈಗ ಸೇವೆಯಲ್ಲಿ')}
                    </p>
                    <p className="text-xl sm:text-2xl font-extrabold font-mono text-[#06265B] dark:text-white mt-1 tabular-nums break-all">
                      {data.liveQueue.currentlyServingToken || tr(lang, 'Waiting', 'ಕಾಯುತ್ತಿದೆ')}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl bg-[#F5F9FF] dark:bg-slate-800/50 border border-[#DCE8FA] dark:border-slate-800 p-3">
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-400 flex items-center justify-center gap-1">
                      <Users className="w-3.5 h-3.5 text-[#0756C8] shrink-0" />
                      <span className="truncate">{tr(lang, 'People Ahead', 'ಮುಂದಿರುವವರು')}</span>
                    </p>
                    <p className="text-lg font-extrabold font-mono text-[#06265B] dark:text-white mt-1 tabular-nums">
                      <AnimatedCounter value={data.liveQueue.tokensAhead} />
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#F5F9FF] dark:bg-slate-800/50 border border-[#DCE8FA] dark:border-slate-800 p-3">
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-400 flex items-center justify-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#0756C8] shrink-0" />
                      <span className="truncate">{tr(lang, 'Est. Wait', 'ಅಂದಾಜು ಸಮಯ')}</span>
                    </p>
                    <p className="text-lg font-extrabold font-mono text-[#06265B] dark:text-white mt-1 tabular-nums">
                      {data.liveQueue.estimatedWaitMinutes != null
                        ? `~${data.liveQueue.estimatedWaitMinutes} ${tr(lang, 'min', 'ನಿ')}`
                        : '—'}
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#F5F9FF] dark:bg-slate-800/50 border border-[#DCE8FA] dark:border-slate-800 p-3">
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-400 flex items-center justify-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-[#0756C8] shrink-0" />
                      <span className="truncate">{tr(lang, 'Counter', 'ಕೌಂಟರ್')}</span>
                    </p>
                    <p className="text-lg font-extrabold font-mono text-[#06265B] dark:text-white mt-1 truncate">
                      {data.liveQueue.assignedCounter || '—'}
                    </p>
                  </div>
                </div>

                {liveQueueStatusMessage && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('queue')}
                    className={`portal-btn w-full rounded-xl border px-4 py-3 min-h-[44px] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer ${liveQueueStatusMessage.tone}`}
                  >
                    <CheckCircle2 className={`w-5 h-5 shrink-0 ${liveQueueStatusMessage.iconTone}`} />
                    <span>{liveQueueStatusMessage.text}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </section>
      </div>

      {/* 5. SECOND ROW: Required Documents Check & Upload + Civic Complaints + Reward Points */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Card 3: Required Documents Check & Upload */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 hover:border-[#8DBAF8] shadow-md shadow-[#06265B]/8 overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#1675E8] text-white px-5 py-4 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <FileCheck2 className="w-5 h-5 text-[#FFC928]" />
              </span>
              <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight truncate">
                {tr(lang, 'Required Documents Check & Upload', 'ಅಗತ್ಯ ದಾಖಲೆಗಳ ಪರಿಶೀಲನೆ ಮತ್ತು ಅಪ್‌ಲೋಡ್')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('book')}
              className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-xl bg-white/18 hover:bg-white/28 text-white text-[13px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <p className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
                {tr(
                  lang,
                  'Select a department and service to view required documents and upload files.',
                  'ಅಗತ್ಯ ದಾಖಲೆಗಳನ್ನು ನೋಡಲು ಮತ್ತು ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಲು ಇಲಾಖೆ ಮತ್ತು ಸೇವೆ ಆಯ್ಕೆಮಾಡಿ.'
                )}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  aria-label={tr(lang, 'Select Department', 'ಇಲಾಖೆ ಆಯ್ಕೆಮಾಡಿ')}
                  value={bookDeptId}
                  onChange={(e) => onChangeDept(e.target.value)}
                  className="portal-input w-full px-3 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold rounded-xl border border-[#BFD8FA] dark:border-slate-700 bg-[#F7FAFF] dark:bg-slate-950 text-[#06265B] dark:text-slate-100"
                >
                  <option value="">{tr(lang, 'Select Department', 'ಇಲಾಖೆ ಆಯ್ಕೆಮಾಡಿ')}</option>
                  {(referenceData?.departments || []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {localizedName(lang, d)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={tr(lang, 'Select Service', 'ಸೇವೆ ಆಯ್ಕೆಮಾಡಿ')}
                  value={bookServiceId}
                  onChange={(e) => onChangeService(e.target.value)}
                  disabled={!bookDeptId}
                  className="portal-input w-full px-3 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold rounded-xl border border-[#BFD8FA] dark:border-slate-700 bg-[#F7FAFF] dark:bg-slate-950 text-[#06265B] dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="">{tr(lang, 'Select Service', 'ಸೇವೆ ಆಯ್ಕೆಮಾಡಿ')}</option>
                  {filteredServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {localizedName(lang, s)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Active upload progress indicator */}
              {uploadProgress !== null && (
                <div className="rounded-xl bg-[#EAF3FF] dark:bg-blue-950/40 border border-[#BFD8FA] dark:border-blue-800 px-3.5 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[#0756C8] dark:text-sky-300">
                    <span>{tr(lang, 'Uploading document...', 'ದಾಖಲೆ ಅಪ್‌ಲೋಡ್ ಆಗುತ್ತಿದೆ...')}</span>
                    <span className="font-mono tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-blue-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#0756C8] transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Rejected documents alert with reason & re-upload */}
              {rejectedDocs.length > 0 && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-3 space-y-2.5">
                  <p className="text-xs font-extrabold text-[#DC2626] dark:text-red-300 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {tr(lang, 'Rejected Document — Re-upload Required', 'ತಿರಸ್ಕೃತ ದಾಖಲೆ — ಮರು-ಅಪ್‌ಲೋಡ್ ಅಗತ್ಯ')}
                    </span>
                  </p>
                  {rejectedDocs.slice(0, 2).map(({ appt, doc }) => (
                    <div key={doc.id} className="text-xs text-red-900 dark:text-red-200 space-y-1.5">
                      <p className="font-bold truncate">
                        {doc.serviceDocumentNameEn || doc.originalName} ({appt.appointmentCode})
                      </p>
                      <p className="text-red-700 dark:text-red-300">
                        {tr(lang, 'Reason:', 'ಕಾರಣ:')}{' '}
                        {doc.remarks ||
                          tr(
                            lang,
                            'Marked unclear/invalid by officer. Please upload a clear copy.',
                            'ಅಧಿಕಾರಿಯಿಂದ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ. ಸ್ಪಷ್ಟ ಪ್ರತಿಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.'
                          )}
                      </p>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-[#DC2626] hover:bg-red-700 text-white font-bold cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingForAppt === appt.id
                            ? tr(lang, 'Re-uploading...', 'ಮರು-ಅಪ್‌ಲೋಡ್...')
                            : tr(lang, 'Re-upload Document', 'ದಾಖಲೆ ಮರು-ಅಪ್‌ಲೋಡ್')}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) onUploadApptDoc(appt.id, f, doc.serviceDocumentId);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              )}

              {/* Selected Service Documents Checklist */}
              {selectedService ? (
                <ul className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {selectedService.documents.map((doc) => {
                    const uploaded = uploadedDraftByDocId[doc.id];
                    const fb = docUploadFeedbackMap?.[doc.id];
                    const effectiveStatus =
                      fb?.status === 'pending' || fb?.status === 'rejected' || fb?.status === 'duplicate_detected'
                        ? fb.status
                        : uploaded?.verificationStatus || null;
                    const isBusy = uploadingDraftDocId === doc.id;
                    return (
                      <li
                        key={doc.id}
                        className="flex items-start justify-between gap-3 text-xs py-2 border-b border-[#E6EFFC] dark:border-slate-800 last:border-0"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              effectiveStatus === 'verified'
                                ? 'text-[#16A34A] dark:text-emerald-400'
                                : effectiveStatus === 'rejected' || effectiveStatus === 'duplicate_detected'
                                  ? 'text-[#DC2626]'
                                  : doc.isMandatory
                                    ? 'text-[#0756C8]/70 dark:text-sky-400/70'
                                    : 'text-slate-400'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-[#06265B] dark:text-slate-100 leading-snug">
                              {lang === 'kn' ? doc.documentNameKn : doc.documentNameEn}{' '}
                              <span
                                className={`text-[11px] font-semibold ${
                                  doc.isMandatory ? 'text-slate-500' : 'text-slate-400'
                                }`}
                              >
                                ({doc.isMandatory ? tr(lang, 'Required', 'ಕಡ್ಡಾಯ') : tr(lang, 'Optional', 'ಐಚ್ಛಿಕ')})
                              </span>
                            </p>
                            {uploaded ? (
                              <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px]">
                                <span className="text-[#16A34A] dark:text-emerald-400 font-semibold truncate max-w-[130px]">
                                  {uploaded.originalName}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                                    uploaded.verificationStatus === 'verified'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : uploaded.verificationStatus === 'pending'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-red-100 text-red-800'
                                  }`}
                                >
                                  {translateStatus(lang, uploaded.verificationStatus)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onPreviewDocument(uploaded.id, uploaded.originalName)}
                                  className="text-[#0756C8] dark:text-sky-400 hover:underline font-bold cursor-pointer"
                                >
                                  {tr(lang, 'Preview', 'ನೋಡಿ')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeletePreBookingDoc(uploaded.id, doc.id)}
                                  className="text-[#DC2626] hover:text-red-700 cursor-pointer p-0.5"
                                  aria-label={tr(lang, 'Remove document', 'ತೆಗೆದುಹಾಕಿ')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {tr(lang, 'Not uploaded yet', 'ಇನ್ನೂ ಅಪ್‌ಲೋಡ್ ಮಾಡಿಲ್ಲ')}
                              </p>
                            )}
                            {fb && (fb.status === 'rejected' || fb.status === 'duplicate_detected') && (
                              <p className="text-[11px] font-bold text-[#DC2626] dark:text-red-300 mt-1">
                                [{translateStatus(lang, fb.status)}] {fb.message}
                              </p>
                            )}
                          </div>
                        </div>

                        <label
                          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-bold rounded-lg border border-[#BFD8FA] dark:border-slate-700 ${
                            isBusy
                              ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                              : 'bg-[#EAF3FF] dark:bg-slate-800 text-[#0756C8] dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-slate-700 cursor-pointer'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {isBusy
                              ? '...'
                              : uploaded
                                ? tr(lang, 'Replace', 'ಬದಲಿಸಿ')
                                : tr(lang, 'Upload', 'ಅಪ್‌ಲೋಡ್')}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                            disabled={isBusy}
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) onUploadPreBookingDoc(doc.id, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="rounded-xl bg-[#EAF3FF]/75 dark:bg-slate-800/60 border border-dashed border-[#9DC3F7] dark:border-slate-700 p-4 text-center space-y-2">
                  <FileText className="w-8 h-8 text-[#0756C8] dark:text-sky-400 mx-auto" />
                  <p className="text-xs sm:text-sm font-bold text-[#06265B] dark:text-slate-200 leading-snug">
                    {tr(
                      lang,
                      'Choose a department & service above to inspect mandatory documents.',
                      'ಕಡ್ಡಾಯ ದಾಖಲೆಗಳನ್ನು ನೋಡಲು ಮೇಲೆ ಇಲಾಖೆ ಮತ್ತು ಸೇವೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
                    )}
                  </p>
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {tr(lang, 'Supports PDF, JPG, JPEG, PNG up to 5 MB', 'PDF, JPG, JPEG, PNG (ಗರಿಷ್ಠ 5 MB)')}
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('book')}
              className="portal-btn w-full py-3 px-5 min-h-[44px] text-sm font-extrabold rounded-xl bg-gradient-to-r from-[#0756C8] to-[#1675E8] hover:from-[#0645A3] hover:to-[#0F62CC] text-white flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>{tr(lang, 'Upload Documents & Book', 'ದಾಖಲೆ ಅಪ್‌ಲೋಡ್ ಮತ್ತು ಬುಕ್ ಮಾಡಿ')}</span>
            </button>
          </div>
        </section>

        {/* Card 4: My Civic Complaints */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 hover:border-[#8DBAF8] shadow-md shadow-[#06265B]/8 overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#1675E8] text-white px-5 py-4 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5 text-[#FFC928]" />
              </span>
              <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight truncate">
                {tr(lang, 'My Civic Complaints', 'ನನ್ನ ನಾಗರಿಕ ದೂರುಗಳು')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('complaints')}
              className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-xl bg-white/18 hover:bg-white/28 text-white text-[13px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            {loading ? (
              <div className="animate-pulse space-y-3">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-xl" />
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-xl" />
              </div>
            ) : complaints.length === 0 ? (
              <div className="py-7 text-center space-y-2.5">
                <AlertTriangle className="w-8 h-8 text-[#F59E0B] mx-auto" />
                <p className="text-sm font-extrabold text-[#06265B] dark:text-slate-200">
                  {tr(lang, 'No civic complaints submitted yet', 'ಇನ್ನೂ ಯಾವುದೇ ನಾಗರಿಕ ದೂರು ಸಲ್ಲಿಸಿಲ್ಲ')}
                </p>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  {tr(
                    lang,
                    'Report water, sanitation, drainage, or streetlight issues to earn +10 reward points.',
                    'ನೀರು, ನೈರ್ಮಲ್ಯ, ಚರಂಡಿ ಅಥವಾ ಬೀದಿದೀಪ ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ +10 ಬಹುಮಾನ ಅಂಕ ಗಳಿಸಿ.'
                  )}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E6EFFC] dark:divide-slate-800">
                {complaints.slice(0, 3).map((c) => (
                  <div key={c.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold font-mono text-[#06265B] dark:text-sky-300 truncate">
                          {c.trackingNumber}
                        </p>
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate mt-0.5">
                          {translateCategory(lang, c.category)}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-extrabold whitespace-nowrap ${getComplaintStatusStyle(
                            c.status
                          )}`}
                        >
                          {translateStatus(lang, c.status)}
                        </span>
                        <span className="text-xs font-bold font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                          {formatShortDate(c.createdAt)}
                        </span>
                      </div>
                    </div>
                    {c.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                        {c.description}
                      </p>
                    )}
                    {c.verificationRemarks && (
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 line-clamp-2">
                        <span className="font-bold text-[#06265B] dark:text-slate-100">
                          {tr(lang, 'Officer:', 'ಅಧಿಕಾರಿ:')}
                        </span>{' '}
                        {c.verificationRemarks}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigateTab('complaints')}
              className="portal-btn w-full py-3 px-5 min-h-[44px] text-sm font-extrabold rounded-xl bg-gradient-to-r from-[#0756C8] to-[#1675E8] hover:from-[#0645A3] hover:to-[#0F62CC] text-white flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>{tr(lang, 'File New Complaint', 'ಹೊಸ ದೂರು ದಾಖಲಿಸಿ')}</span>
            </button>
          </div>
        </section>

        {/* Card 5: My Reward Points */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 hover:border-[#8DBAF8] shadow-md shadow-[#06265B]/8 overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#1675E8] text-white px-5 py-4 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <Star className="w-5 h-5 text-[#FFC928] fill-[#FFC928]" />
              </span>
              <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight truncate">
                {tr(lang, 'My Reward Points', 'ನನ್ನ ಬಹುಮಾನ ಅಂಕಗಳು')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('rewards')}
              className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-xl bg-white/18 hover:bg-white/28 text-white text-[13px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-center gap-4 py-1">
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#FFE07D] via-[#FFC928] to-[#F59E0B] flex items-center justify-center shadow-md ring-4 ring-[#FFF4CC] dark:ring-amber-900/40 shrink-0">
                <Star className="w-8 h-8 text-white fill-white" />
              </div>
              <div>
                <p className="text-3xl sm:text-4xl font-extrabold text-[#06265B] dark:text-white leading-none tabular-nums font-display">
                  <AnimatedCounter value={rewardStats.current} />{' '}
                  <span className="text-lg font-extrabold">{tr(lang, 'pts', 'ಅಂಕ')}</span>
                </p>
                <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-400 mt-1">
                  {tr(lang, 'Current Points', 'ಪ್ರಸ್ತುತ ಅಂಕಗಳು')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F5F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-800">
                <Trophy className="w-6 h-6 text-[#F59E0B] shrink-0" />
                <div>
                  <p className="text-sm sm:text-base font-extrabold font-mono text-[#06265B] dark:text-white tabular-nums">
                    {rewardStats.earned} {tr(lang, 'pts', 'ಅಂಕ')}
                  </p>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {tr(lang, 'Earned', 'ಗಳಿಸಿದವು')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F5F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-800">
                <Gift className="w-6 h-6 text-[#DC2626] shrink-0" />
                <div>
                  <p className="text-sm sm:text-base font-extrabold font-mono text-[#06265B] dark:text-white tabular-nums">
                    {rewardStats.used} {tr(lang, 'pts', 'ಅಂಕ')}
                  </p>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {tr(lang, 'Used', 'ಬಳಸಿದವು')}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <div className="h-3 w-full rounded-full bg-[#E6EFFC] dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FFC928] to-[#F59E0B] transition-all duration-300"
                  style={{ width: `${rewardStats.pct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-[13px] font-bold text-[#06265B] dark:text-slate-200">
                  {data?.rewards.priorityEligible
                    ? tr(lang, 'Eligible for Priority Services', 'ಆದ್ಯತಾ ಸೇವೆಗಳಿಗೆ ಅರ್ಹರು')
                    : lang === 'kn'
                      ? `ಆದ್ಯತೆಗೆ ${rewardStats.threshold} ಅಂಕಗಳು ಅಗತ್ಯ`
                      : `Need ${rewardStats.threshold} pts for Priority Services`}
                </span>
                <button
                  type="button"
                  onClick={() => setRulesModalOpen(true)}
                  className="portal-btn inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-lg bg-[#EAF3FF] dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-slate-700 font-extrabold text-xs sm:text-[13px] text-[#0756C8] dark:text-sky-400 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{tr(lang, 'View Rules', 'ನಿಯಮಗಳು')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 5. THIRD ROW: Notifications + Office Locator + Quick Links */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Card 6: My Notifications */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 hover:border-[#8DBAF8] shadow-md shadow-[#06265B]/8 overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#6D28D9] via-[#7C3AED] to-[#8B5CF6] text-white px-5 py-4 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white/18 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5 text-white" />
              </span>
              <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight truncate">
                {tr(lang, 'My Notifications', 'ನನ್ನ ಅಧಿಸೂಚನೆಗಳು')}
              </h2>
              {metrics.unreadNotificationsCount > 0 && (
                <span className="min-w-[24px] h-6 px-2 text-xs font-mono font-extrabold rounded-full bg-[#DC2626] text-white inline-flex items-center justify-center tabular-nums shadow-xs">
                  {metrics.unreadNotificationsCount}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('notifications')}
              className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-xl bg-white/18 hover:bg-white/28 text-white text-[13px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-5 flex-1">
            {notifications.length === 0 ? (
              <div className="py-7 text-center space-y-2">
                <Bell className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
                  {tr(lang, 'No notifications yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ.')}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E6EFFC] dark:divide-slate-800">
                {notifications.slice(0, 3).map((n) => (
                  <div key={n.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        n.isRead
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          : 'bg-[#EAF3FF] dark:bg-blue-950/60 text-[#0756C8] dark:text-sky-400'
                      }`}
                    >
                      <Bell className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs sm:text-[13.5px] leading-snug ${
                            n.isRead
                              ? 'font-semibold text-slate-700 dark:text-slate-300'
                              : 'font-extrabold text-[#06265B] dark:text-white'
                          }`}
                        >
                          {localizeNotification(lang, n, referenceData).title}
                        </p>
                        <span className="text-[11px] font-semibold text-slate-500 font-mono whitespace-nowrap shrink-0">
                          {formatRelativeTime(n.createdAt, lang)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1 mt-0.5">
                        {localizeNotification(lang, n, referenceData).message}
                      </p>
                      <div className="mt-1.5 flex items-center justify-end">
                        {!n.isRead ? (
                          <button
                            type="button"
                            onClick={() => onMarkSingleNotificationRead(n.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#EAF3FF] dark:bg-slate-800 hover:bg-blue-100 text-xs font-bold text-[#0756C8] dark:text-sky-400 cursor-pointer"
                          >
                            {tr(lang, 'Mark as Read', 'ಓದಿದೆ ಎಂದು ಗುರುತಿಸಿ')}
                          </button>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-400">
                            {tr(lang, 'Read', 'ಓದಲಾಗಿದೆ')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Card 7: Office Locator */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 hover:border-[#8DBAF8] shadow-md shadow-[#06265B]/8 overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#0756C8] via-[#0B74B8] to-[#0891B2] text-white px-5 py-4 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white/18 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5 text-[#FFC928]" />
              </span>
              <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight truncate">
                {tr(lang, 'Office Locator', 'ಕಚೇರಿ ಪತ್ತೆದಾರ')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('offices')}
              className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-xl bg-white/18 hover:bg-white/28 text-white text-[13px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-center">
            {featuredOffice ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                <div className="sm:col-span-7 space-y-2 min-w-0">
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[#06265B] dark:text-white leading-snug">
                        {localizedName(lang, featuredOffice)}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                        {featuredOffice.address}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs font-bold text-[#06265B] dark:text-slate-200 flex items-center gap-2 font-mono">
                    <Phone className="w-3.5 h-3.5 text-[#0756C8] shrink-0" />
                    <span className="truncate">{featuredOffice.contactPhone}</span>
                  </p>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-[#0756C8] shrink-0" />
                    <span className="truncate">
                      {tr(lang, 'Mon - Sat : 9:00 AM - 5:30 PM', 'ಸೋಮ - ಶನಿ : ಬೆ 9:00 - ಸಂ 5:30')}
                    </span>
                  </p>
                </div>

                {/* Styled Civic Map Preview Box */}
                <div className="sm:col-span-5 rounded-xl border border-[#BFD8FA] dark:border-slate-700 bg-gradient-to-br from-[#E6F1FC] via-[#EEF7EC] to-[#FDF6E4] dark:from-slate-800 dark:to-slate-900 p-3 flex flex-col items-center justify-between gap-3 min-h-[126px] relative overflow-hidden">
                  <svg
                    viewBox="0 0 120 70"
                    className="absolute inset-0 w-full h-full opacity-40 pointer-events-none"
                    aria-hidden="true"
                  >
                    <path d="M0 20 L120 45 M25 0 L65 70 M85 0 L40 70" stroke="#1675E8" strokeWidth="3" fill="none" />
                    <path d="M0 55 Q60 35 120 15" stroke="#16A34A" strokeWidth="2.5" fill="none" />
                  </svg>
                  <div className="relative z-10 w-9 h-9 rounded-full bg-white dark:bg-slate-800 shadow-sm flex items-center justify-center mt-1">
                    <MapPin className="w-5 h-5 text-[#DC2626]" />
                  </div>
                  <button
                    type="button"
                    onClick={() => onFocusOfficeInLocator(featuredOffice)}
                    className="portal-btn relative z-10 w-full px-3 py-2 min-h-[38px] text-xs font-extrabold rounded-xl bg-white dark:bg-slate-800 text-[#0756C8] dark:text-sky-300 border border-[#BFD8FA] dark:border-slate-600 hover:bg-[#EAF3FF] shadow-xs whitespace-nowrap cursor-pointer"
                  >
                    {tr(lang, 'Get Directions', 'ಮಾರ್ಗದರ್ಶನ')}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm font-medium text-slate-500 text-center py-6">
                {tr(lang, 'Loading municipal offices...', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...')}
              </p>
            )}
          </div>
        </section>

        {/* Card 8: Citizen Quick Links */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 hover:border-[#8DBAF8] shadow-md shadow-[#06265B]/8 overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#16A34A] via-[#38A832] to-[#65A30D] text-white px-5 py-4 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white/18 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#FFC928]" />
              </span>
              <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight truncate">
                {tr(lang, 'Citizen Quick Links', 'ನಾಗರಿಕ ತ್ವರಿತ ಲಿಂಕ್‌ಗಳು')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('downloads')}
              className="portal-btn p-1.5 min-w-[34px] min-h-[34px] rounded-xl bg-white/18 hover:bg-white/28 text-white flex items-center justify-center cursor-pointer"
              aria-label={tr(lang, 'Open Download Centre', 'ಡೌನ್‌ಲೋಡ್ ಕೇಂದ್ರ ತೆರೆಯಿರಿ')}
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 flex-1 flex items-center">
            <div className="grid grid-cols-3 gap-3.5 w-full">
              <button
                type="button"
                onClick={() => onNavigateTab('my_appointments')}
                className="portal-card rounded-2xl border border-[#C9DDF8] dark:border-slate-700 bg-[#F7FAFF] dark:bg-slate-800/70 hover:bg-[#EAF3FF] hover:border-[#0756C8] dark:hover:border-sky-500 p-3.5 flex flex-col items-center justify-center gap-2.5 text-center cursor-pointer min-h-[112px]"
              >
                <span className="w-11 h-11 rounded-xl bg-[#EAF3FF] dark:bg-slate-700 text-[#0756C8] dark:text-sky-300 flex items-center justify-center shadow-2xs">
                  <History className="w-5 h-5" />
                </span>
                <span className="text-xs sm:text-[13px] font-extrabold text-[#06265B] dark:text-slate-100 leading-tight">
                  {tr(lang, 'Booking History', 'ಬುಕಿಂಗ್ ಇತಿಹಾಸ')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('downloads')}
                className="portal-card rounded-2xl border border-[#C9DDF8] dark:border-slate-700 bg-[#F7FAFF] dark:bg-slate-800/70 hover:bg-[#EAF3FF] hover:border-[#0756C8] dark:hover:border-sky-500 p-3.5 flex flex-col items-center justify-center gap-2.5 text-center cursor-pointer min-h-[112px]"
              >
                <span className="w-11 h-11 rounded-xl bg-[#EAF3FF] dark:bg-slate-700 text-[#0756C8] dark:text-sky-300 flex items-center justify-center shadow-2xs">
                  <Download className="w-5 h-5" />
                </span>
                <span className="text-xs sm:text-[13px] font-extrabold text-[#06265B] dark:text-slate-100 leading-tight">
                  {tr(lang, 'Download Centre', 'ಡೌನ್‌ಲೋಡ್ ಕೇಂದ್ರ')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('help')}
                className="portal-card rounded-2xl border border-[#C9DDF8] dark:border-slate-700 bg-[#F7FAFF] dark:bg-slate-800/70 hover:bg-[#EAF3FF] hover:border-[#0756C8] dark:hover:border-sky-500 p-3.5 flex flex-col items-center justify-center gap-2.5 text-center cursor-pointer min-h-[112px]"
              >
                <span className="w-11 h-11 rounded-xl bg-[#EAF3FF] dark:bg-slate-700 text-[#0756C8] dark:text-sky-300 flex items-center justify-center shadow-2xs">
                  <Headphones className="w-5 h-5" />
                </span>
                <span className="text-xs sm:text-[13px] font-extrabold text-[#06265B] dark:text-slate-100 leading-tight">
                  {tr(lang, 'Help & Support', 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ')}
                </span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Appointment Details Modal */}
      {detailAppt && (
        <div className="portal-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto">
          <div className="portal-modal-panel w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#1675E8] text-white px-6 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-[#FFC928] font-mono font-bold">{detailAppt.appointmentCode}</p>
                <h3 className="text-lg font-extrabold mt-0.5">{localizedName(lang, detailAppt.service)}</h3>
              </div>
              <div className="flex items-center gap-2">
                <PortalBackButton lang={lang} onClick={() => setDetailAppt(null)} variant="dark" size="sm" />
                <button
                  type="button"
                  onClick={() => setDetailAppt(null)}
                  className="p-2 rounded-xl hover:bg-white/15 cursor-pointer"
                  aria-label={tr(lang, 'Close details', 'ವಿವರ ಮುಚ್ಚಿ')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5 max-h-[76vh] overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs sm:text-sm">
                <div className="p-3.5 rounded-xl bg-[#F5F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700">
                  <p className="text-xs font-semibold text-slate-500">{tr(lang, 'Token Number', 'ಟೋಕನ್ ಸಂಖ್ಯೆ')}</p>
                  <p className="font-mono font-extrabold text-[#06265B] dark:text-sky-300 mt-1">
                    {detailAppt.token.tokenNumber}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F5F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700">
                  <p className="text-xs font-semibold text-slate-500">{tr(lang, 'Queue Status', 'ಸರತಿ ಸ್ಥಿತಿ')}</p>
                  <span
                    className={`mt-1.5 inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${getQueueStatusStyle(
                      detailAppt.token.status
                    )}`}
                  >
                    {translateStatus(lang, detailAppt.token.status)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F5F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700">
                  <p className="text-xs font-semibold text-slate-500">{tr(lang, 'Application Status', 'ಅರ್ಜಿ ಸ್ಥಿತಿ')}</p>
                  <span
                    className={`mt-1.5 inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${getApplicationStatusStyle(
                      detailAppt.application?.status || detailAppt.status
                    )}`}
                  >
                    {translateStatus(lang, detailAppt.application?.status || detailAppt.status)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F5F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700">
                  <p className="text-xs font-semibold text-slate-500">{tr(lang, 'Counter', 'ಕೌಂಟರ್')}</p>
                  <p className="font-mono font-extrabold text-[#06265B] dark:text-white mt-1">
                    {detailAppt.token.counterNumber || tr(lang, 'Pending', 'ಬಾಕಿ')}
                  </p>
                </div>
              </div>

              <div className="text-sm space-y-2 bg-[#EAF3FF]/70 dark:bg-slate-800/40 rounded-xl p-4 border border-[#BFD8FA] dark:border-slate-700">
                <p>
                  <strong className="text-[#06265B] dark:text-slate-100">
                    {tr(lang, 'Municipal Office:', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ:')}
                  </strong>{' '}
                  {localizedName(lang, detailAppt.office)}
                </p>
                <p>
                  <strong className="text-[#06265B] dark:text-slate-100">
                    {tr(lang, 'Department:', 'ಇಲಾಖೆ:')}
                  </strong>{' '}
                  {localizedName(lang, detailAppt.department)}
                </p>
                <p>
                  <strong className="text-[#06265B] dark:text-slate-100">
                    {tr(lang, 'Schedule:', 'ಸಮಯ:')}
                  </strong>{' '}
                  <span className="font-mono font-semibold">
                    {detailAppt.appointmentDate} · {detailAppt.reportingTime}
                  </span>
                </p>
                {detailAppt.application?.remarks && (
                  <p>
                    <strong className="text-[#06265B] dark:text-slate-100">
                      {tr(lang, 'Officer Remarks:', 'ಅಧಿಕಾರಿಯ ಟಿಪ್ಪಣಿ:')}
                    </strong>{' '}
                    {detailAppt.application.remarks}
                  </p>
                )}
                {detailAppt.application?.missingDocumentsNote && (
                  <p className="text-amber-700 dark:text-amber-300 font-semibold">
                    {tr(lang, 'Missing Documents:', 'ಕೊರತೆಯ ದಾಖಲೆಗಳು:')}{' '}
                    {detailAppt.application.missingDocumentsNote}
                  </p>
                )}
              </div>

              {/* Uploaded Documents inside Details Modal */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-[#06265B] dark:text-white">
                    {tr(lang, 'Uploaded Documents', 'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆಗಳು')} (
                    {detailAppt.uploadedDocuments.length})
                  </h4>
                  <label className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-bold rounded-xl bg-[#0756C8] hover:bg-[#0645A3] text-white cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>
                      {uploadingForAppt === detailAppt.id
                        ? tr(lang, 'Uploading...', 'ಅಪ್‌ಲೋಡ್...')
                        : tr(lang, 'Upload Document', 'ದಾಖಲೆ ಅಪ್‌ಲೋಡ್')}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onUploadApptDoc(detailAppt.id, f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {detailAppt.uploadedDocuments.length === 0 ? (
                  <p className="text-xs sm:text-sm text-slate-500">
                    {tr(
                      lang,
                      'No documents uploaded for this appointment yet.',
                      'ಈ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗೆ ಇನ್ನೂ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿಲ್ಲ.'
                    )}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-[#DCE8FA] dark:border-slate-800 rounded-xl">
                    {detailAppt.uploadedDocuments.map((d) => (
                      <li key={d.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                        <div className="min-w-0">
                          <p className="font-bold text-[#06265B] dark:text-slate-100 truncate">
                            {d.serviceDocumentNameEn
                              ? lang === 'kn' && d.serviceDocumentNameKn
                                ? d.serviceDocumentNameKn
                                : d.serviceDocumentNameEn
                              : d.originalName}
                          </p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {d.originalName} · {translateStatus(lang, d.verificationStatus)}
                          </p>
                          {d.verificationStatus === 'rejected' && d.remarks && (
                            <p className="text-xs text-[#DC2626] dark:text-red-400 mt-0.5 font-medium">
                              {tr(lang, 'Rejection Reason:', 'ತಿರಸ್ಕಾರ ಕಾರಣ:')} {d.remarks}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPreviewDocument(d.id, d.originalName)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-bold rounded-lg border border-[#BFD8FA] dark:border-slate-700 text-[#0756C8] dark:text-sky-300 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {tr(lang, 'Preview', 'ನೋಡಿ')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadDocument(d.id, d.originalName)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-bold rounded-lg border border-[#BFD8FA] dark:border-slate-700 text-[#0756C8] dark:text-sky-300 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {tr(lang, 'Download', 'ಡೌನ್‌ಲೋಡ್')}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div>
                  {['booked', 'confirmed', 'waiting'].includes(detailAppt.token.status) && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onCancelAppointment(detailAppt.id);
                        setDetailAppt(null);
                      }}
                      className="portal-btn px-4 py-2 min-h-[40px] text-xs sm:text-sm font-bold rounded-xl border border-red-200 dark:border-red-900 text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      {tr(lang, 'Cancel Appointment', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರದ್ದುಮಾಡಿ')}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateTab('smart_tools');
                      setDetailAppt(null);
                    }}
                    className="portal-btn inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs sm:text-sm font-bold rounded-xl border border-[#BFD8FA] dark:border-slate-700 text-[#06265B] dark:text-slate-100 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{tr(lang, 'Track Stages', 'ಹಂತಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const receipt = buildReceipt(detailAppt);
                      setDetailAppt(null);
                      onOpenReceiptModal(receipt);
                    }}
                    className="portal-btn inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs sm:text-sm font-bold rounded-xl bg-gradient-to-r from-[#0756C8] to-[#1675E8] hover:from-[#0645A3] hover:to-[#0F62CC] text-white cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>{tr(lang, 'Receipt / QR', 'ರಸೀದಿ / QR')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Priority Eligibility & Reward Rules Modal */}
      {rulesModalOpen && (
        <div className="portal-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="portal-modal-panel w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#1675E8] text-white px-5 py-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Award className="w-5 h-5 text-[#FFC928]" />
                <h3 className="text-base font-extrabold">
                  {tr(lang, 'Priority Service Eligibility & Rules', 'ಆದ್ಯತಾ ಸೇವಾ ಅರ್ಹತೆ ಮತ್ತು ನಿಯಮಗಳು')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRulesModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                aria-label={tr(lang, 'Close rules', 'ನಿಯಮಗಳನ್ನು ಮುಚ್ಚಿ')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm text-slate-700 dark:text-slate-300">
              <p className="leading-relaxed">
                {tr(
                  lang,
                  `Citizens who accumulate at least ${rewardStats.threshold} verified Civic Reward Points qualify for permitted Priority Queue scheduling on eligible municipal services.`,
                  `ಕನಿಷ್ಠ ${rewardStats.threshold} ಪರಿಶೀಲಿತ ನಾಗರಿಕ ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಗಳಿಸಿದ ನಾಗರಿಕರು ಅರ್ಹ ನಗರ ಪಾಲಿಕೆ ಸೇವೆಗಳಿಗೆ ಆದ್ಯತಾ ಸರತಿಗೆ ಅರ್ಹರಾಗುತ್ತಾರೆ.`
                )}
              </p>
              <ul className="list-disc pl-5 space-y-2 text-xs sm:text-sm">
                <li>
                  {tr(
                    lang,
                    'Earn +10 reward points automatically when you submit a valid civic issue report.',
                    'ಮಾನ್ಯ ನಾಗರಿಕ ಸಮಸ್ಯೆ ವರದಿ ಸಲ್ಲಿಸಿದಾಗ ಸ್ವಯಂಚಾಲಿತವಾಗಿ +10 ಅಂಕಗಳನ್ನು ಗಳಿಸಿ.'
                  )}
                </li>
                <li>
                  {tr(
                    lang,
                    'Earn bonus points after a Municipal Officer verifies and approves your civic report.',
                    'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನಿಮ್ಮ ವರದಿಯನ್ನು ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸಿದ ನಂತರ ಹೆಚ್ಚುವರಿ ಅಂಕಗಳನ್ನು ಗಳಿಸಿ.'
                  )}
                </li>
                <li>
                  {tr(
                    lang,
                    'Duplicate claims for the same civic report are strictly prevented by audit rules.',
                    'ಒಂದೇ ದೂರಿಗೆ ನಕಲಿ ಅಂಕಗಳನ್ನು ಕಟ್ಟುನಿಟ್ಟಾಗಿ ತಡೆಯಲಾಗುತ್ತದೆ.'
                  )}
                </li>
              </ul>
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <PortalBackButton lang={lang} onClick={() => setRulesModalOpen(false)} size="sm" />
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRulesModalOpen(false)}
                    className="portal-btn px-4 py-2 min-h-[40px] text-xs sm:text-sm font-bold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {tr(lang, 'Close', 'ಮುಚ್ಚಿ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRulesModalOpen(false);
                      onNavigateTab('rewards');
                    }}
                    className="portal-btn px-4 py-2 min-h-[40px] text-xs sm:text-sm font-bold rounded-xl bg-gradient-to-r from-[#0756C8] to-[#1675E8] text-white hover:from-[#0645A3] hover:to-[#0F62CC] cursor-pointer"
                  >
                    {tr(lang, 'View Full Reward History', 'ಪೂರ್ಣ ಬಹುಮಾನ ಇತಿಹಾಸ ನೋಡಿ')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
