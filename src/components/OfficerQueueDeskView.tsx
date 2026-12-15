import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  BarChart3,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cpu,
  Eye,
  FastForward,
  FileCheck2,
  FileText,
  Mail,
  MessageSquareMore,
  Monitor,
  Play,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Star,
  User,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';
import { localizedName, tr, translateCategory, translateStatus } from '../i18n/translations.ts';
import type { ReferenceData } from '../types/index.ts';
import { AnimatedCounter } from './AnimatedCounter.tsx';
import type { OfficerNavTabId } from './OfficerPortalShell.tsx';
import { OfficerServiceTrendChart } from './OfficerServiceTrendChart.tsx';
import type {
  EmployeeOverviewData,
  OfficerApplicationItem,
  OfficerComplaintItem,
  OfficerQueueItem,
} from './officerTypes.ts';

interface OfficerQueueDeskViewProps {
  lang: 'en' | 'kn';
  data: EmployeeOverviewData | null;
  referenceData: ReferenceData | null;
  loading: boolean;
  busy: boolean;
  isLiveConnected: boolean;
  lastUpdatedAt: Date | null;
  activeServingToken: OfficerQueueItem | null;
  waitingQueue: OfficerQueueItem[];
  selectedQueueTokenId: number | null;
  onSelectQueueToken: (tokenId: number | null) => void;
  lastCompletedTokenNumber: string | null;
  onNavigateTab: (tab: OfficerNavTabId) => void;
  onRefresh: () => void;
  onCallNext: () => void;
  onTokenAction: (tokenId: number, action: 'recall' | 'start_service' | 'complete' | 'skip' | 'transfer') => void;
  transferCounter: string;
  setTransferCounter: (v: string) => void;
  transferDeptId: string;
  setTransferDeptId: (v: string) => void;
  onOpenQrModal: () => void;
  onQuickAppDecision: (appId: number, status: 'approved' | 'rejected' | 'missing_documents', remarks?: string) => Promise<void>;
  onPreviewDocument: (docId: number, originalName: string) => void;
  onQuickComplaintDecision: (complaintId: number, decision: 'verified_approved' | 'resolved' | 'rejected', remarks?: string) => Promise<void>;
  onPushTokenToOled: (tokenNumber: string) => Promise<void>;
  pushingOled: boolean;
  smsTokenNumber: string;
  setSmsTokenNumber: (v: string) => void;
  smsMessage: string;
  setSmsMessage: (v: string) => void;
  sendingSms: boolean;
  smsFeedback: {
    smsStatus: string;
    smsDetail: string;
    composedMessage: string;
    smsProvider?: string | null;
    smsRequestId?: string | null;
    mobileMasked?: string | null;
  } | null;
  onSendTokenSms: (e: React.FormEvent, useArrivalTemplate?: boolean) => void;
  onQuickArrivalSms: (tokenNumber: string) => void;
}

const OFFICIAL_ARRIVAL_TEMPLATE_KEY = '__arrival__';

const SMS_TEMPLATES = [
  'Your turn is next. Please wait near the counter with original documents.',
  'Please proceed to the counter immediately for document verification.',
  'Your application requires an additional supporting document at the counter.',
];

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function formatShortDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatServiceHours(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return '0 mins';
  if (totalMinutes < 60) return `${totalMinutes} mins`;
  const hrs = (totalMinutes / 60).toFixed(1);
  return `${hrs} hrs`;
}

export const OfficerQueueDeskView: React.FC<OfficerQueueDeskViewProps> = ({
  lang,
  data,
  referenceData,
  loading,
  busy,
  isLiveConnected,
  lastUpdatedAt,
  activeServingToken,
  waitingQueue,
  selectedQueueTokenId,
  onSelectQueueToken,
  lastCompletedTokenNumber,
  onNavigateTab,
  onRefresh,
  onCallNext,
  onTokenAction,
  transferCounter,
  setTransferCounter,
  transferDeptId,
  setTransferDeptId,
  onOpenQrModal,
  onQuickAppDecision,
  onPreviewDocument,
  onQuickComplaintDecision,
  onPushTokenToOled,
  pushingOled,
  smsTokenNumber,
  setSmsTokenNumber,
  smsMessage,
  setSmsMessage,
  sendingSms,
  smsFeedback,
  onSendTokenSms,
  onQuickArrivalSms,
}) => {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('waiting_only');
  const [showTransferBar, setShowTransferBar] = useState(false);

  // Quick reject inline input for Application Verification card
  const [rejectingAppId, setRejectingAppId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [appMenuOpen, setAppMenuOpen] = useState(false);
  const [compMenuOpen, setCompMenuOpen] = useState(false);
  const [smsTemplateChoice, setSmsTemplateChoice] = useState(OFFICIAL_ARRIVAL_TEMPLATE_KEY);

  const allQueue = data?.queue || [];

  const serviceOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of allQueue) {
      if (item.service?.id) {
        map.set(item.service.id, localizedName(lang, item.service));
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [allQueue, lang]);

  const filteredQueue = useMemo(() => {
    return allQueue.filter((item) => {
      if (statusFilter === 'waiting_only') {
        if (!['waiting', 'confirmed', 'booked'].includes(item.status)) return false;
      } else if (statusFilter !== 'all') {
        if (item.status !== statusFilter) return false;
      }
      if (serviceFilter !== 'all' && String(item.service.id) !== serviceFilter) {
        return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hay = `${item.tokenNumber} ${item.citizen.fullName} ${item.service.nameEn} ${item.appointmentCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allQueue, statusFilter, serviceFilter, searchTerm]);

  // Top pending application & open complaint for lower dashboard cards
  const pendingApps = useMemo(
    () =>
      (data?.applications || []).filter((a) =>
        ['submitted', 'under_review', 'missing_documents'].includes(a.status)
      ),
    [data?.applications]
  );
  const featuredApp: OfficerApplicationItem | null =
    pendingApps[0] || (data?.applications || [])[0] || null;

  const openComplaints = useMemo(
    () =>
      (data?.complaints || []).filter((c) =>
        ['submitted', 'assigned', 'in_progress'].includes(c.status)
      ),
    [data?.complaints]
  );
  const featuredComplaint: OfficerComplaintItem | null =
    openComplaints[0] || (data?.complaints || [])[0] || null;

  const primaryDevice = (data?.iotDevices || [])[0] || null;
  const oledTokenToSend =
    activeServingToken?.tokenNumber ||
    waitingQueue[0]?.tokenNumber ||
    '';
  const oledDisplayLabel =
    activeServingToken?.tokenNumber ||
    (primaryDevice?.lastTokenDisplayed &&
    !['READY', 'WAIT', '--', ''].includes(primaryDevice.lastTokenDisplayed.trim().toUpperCase())
      ? primaryDevice.lastTokenDisplayed
      : 'No Active Token');

  const avgMinsPerToken =
    (data?.stats.avgServiceMinutes && data.stats.avgServiceMinutes > 0
      ? data.stats.avgServiceMinutes
      : activeServingToken?.service.estimatedMinutes || 5);
  const estWaitMins =
    waitingQueue.length > 0
      ? Math.max(1, Math.round(waitingQueue.length * Math.min(avgMinsPerToken, 15)))
      : 0;

  const handleTemplateSelect = (val: string) => {
    setSmsTemplateChoice(val);
    if (val !== 'custom' && val !== OFFICIAL_ARRIVAL_TEMPLATE_KEY) {
      setSmsMessage(val);
    }
  };

  const getSmsStatusBadgeClass = (status: string) => {
    switch (status) {
      case 'delivered':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'submitted':
        return 'bg-blue-50 text-blue-800 border-blue-200';
      case 'failed':
        return 'bg-rose-50 text-rose-800 border-rose-200';
      case 'not_configured':
      case 'opted_out':
        return 'bg-amber-50 text-amber-900 border-amber-200';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  const getStatusPill = (status: string) => {
    switch (status) {
      case 'serving':
        return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
      case 'completed':
        return 'bg-purple-100 text-purple-800 border border-purple-200';
      case 'skipped':
        return 'bg-amber-100 text-amber-800 border border-amber-300';
      case 'missed':
      case 'rejected':
      case 'cancelled':
        return 'bg-rose-100 text-rose-700 border border-rose-200';
      case 'approved':
      case 'resolved':
      case 'verified_approved':
        return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
      case 'submitted':
      case 'under_review':
      case 'missing_documents':
        return 'bg-amber-100 text-amber-900 border border-amber-200';
      default:
        return 'bg-blue-100 text-[#0756C8] border border-blue-200';
    }
  };

  // Recall Token target selection & frontend disable rules
  const skippedTokens = useMemo(
    () => allQueue.filter((q) => q.status === 'skipped'),
    [allQueue]
  );
  const selectedQueueToken = useMemo(
    () => allQueue.find((q) => q.id === selectedQueueTokenId) || null,
    [allQueue, selectedQueueTokenId]
  );
  const lastCompletedToken = useMemo(
    () =>
      lastCompletedTokenNumber
        ? allQueue.find((q) => q.tokenNumber === lastCompletedTokenNumber) || null
        : null,
    [allQueue, lastCompletedTokenNumber]
  );

  const recallTargetToken =
    selectedQueueToken ||
    activeServingToken ||
    (lastCompletedToken?.status === 'completed' ? lastCompletedToken : null) ||
    skippedTokens[0] ||
    waitingQueue[0] ||
    null;

  const isRecallTargetCompleted = Boolean(
    recallTargetToken?.status === 'completed' ||
      (!selectedQueueToken && !activeServingToken && Boolean(lastCompletedTokenNumber))
  );

  const isRecallDisabled = Boolean(busy || !recallTargetToken || isRecallTargetCompleted);

  const recallStatusNotice = useMemo((): { tone: 'ready' | 'error' | 'info'; text: string } | null => {
    if (isRecallTargetCompleted) {
      return {
        tone: 'error',
        text: tr(
          lang,
          'This token is already completed and cannot be recalled.',
          'ಈ ಟೋಕನ್ ಈಗಾಗಲೇ ಪೂರ್ಣಗೊಂಡಿದೆ ಮತ್ತು ಮರು ಕರೆ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ.'
        ),
      };
    }
    if (recallTargetToken?.status === 'skipped') {
      return {
        tone: 'ready',
        text: tr(
          lang,
          `Eligible skipped token ${recallTargetToken.tokenNumber} ready — click Recall Token to call back to counter.`,
          `ಅರ್ಹ ಬಿಟ್ಟುಬಿಟ್ಟ ಟೋಕನ್ ${recallTargetToken.tokenNumber} ಸಿದ್ಧವಾಗಿದೆ — ಕೌಂಟರ್‌ಗೆ ಕರೆಯಲು ಮರು ಕರೆ ಕ್ಲಿಕ್ ಮಾಡಿ.`
        ),
      };
    }
    if (selectedQueueToken) {
      return {
        tone: 'info',
        text: tr(
          lang,
          `Selected token ${selectedQueueToken.tokenNumber} (${translateStatus(lang, selectedQueueToken.status)}).`,
          `ಆಯ್ಕೆಮಾಡಿದ ಟೋಕನ್ ${selectedQueueToken.tokenNumber} (${translateStatus(lang, selectedQueueToken.status)}).`
        ),
      };
    }
    return null;
  }, [isRecallTargetCompleted, recallTargetToken, selectedQueueToken, lang]);

  return (
    <div className="space-y-4">
      {/* SECTION 4: EXACTLY FOUR COLOURFUL SUMMARY CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Today's Appointments – Blue */}
        <div className="ka-dash-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1675E8] via-[#1066DC] to-[#0756C8] text-white p-4.5 shadow-[0_8px_20px_rgba(7,86,200,0.28)] ring-1 ring-white/20">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/18 flex items-center justify-center shrink-0">
              <Calendar className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[34px] font-extrabold font-mono leading-none tabular-nums">
                <AnimatedCounter value={data?.stats.todayAppointments ?? 0} />
              </p>
              <p className="text-[14.5px] font-extrabold text-white/95 mt-1.5 leading-snug">
                {tr(lang, "Today's Appointments", 'ಇಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು')}
              </p>
            </div>
          </div>
          <div className="mt-3.5 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                searchInputRef.current?.focus();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-full bg-white text-[#0756C8] text-[13px] font-extrabold shadow-xs hover:bg-[#EAF3FF] transition-colors cursor-pointer"
            >
              <span>{tr(lang, 'View Details', 'ವಿವರ ನೋಡಿ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 2. Active Tokens – Green */}
        <div className="ka-dash-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#18B855] via-[#15A34A] to-[#0D8A3C] text-white p-4.5 shadow-[0_8px_20px_rgba(22,163,74,0.28)] ring-1 ring-white/20">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/18 flex items-center justify-center shrink-0">
              <Users className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[34px] font-extrabold font-mono leading-none tabular-nums">
                <AnimatedCounter value={data?.stats.activeTokens ?? 0} />
              </p>
              <p className="text-[14.5px] font-extrabold text-white/95 mt-1.5 leading-snug">
                {tr(lang, 'Active Tokens', 'ಸಕ್ರಿಯ ಟೋಕನ್‌ಗಳು')}
              </p>
            </div>
          </div>
          <div className="mt-3.5 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('waiting_only');
                searchInputRef.current?.focus();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-full bg-white text-[#12893D] text-[13px] font-extrabold shadow-xs hover:bg-emerald-50 transition-colors cursor-pointer"
            >
              <span>{tr(lang, 'View Queue', 'ಸರತಿ ನೋಡಿ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 3. Pending Applications – Orange */}
        <div className="ka-dash-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#FBA516] via-[#F59E0B] to-[#DE7502] text-white p-4.5 shadow-[0_8px_20px_rgba(245,158,11,0.28)] ring-1 ring-white/20">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/18 flex items-center justify-center shrink-0">
              <FileText className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[34px] font-extrabold font-mono leading-none tabular-nums">
                <AnimatedCounter value={data?.stats.pendingApplications ?? 0} />
              </p>
              <p className="text-[14.5px] font-extrabold text-white/95 mt-1.5 leading-snug">
                {tr(lang, 'Pending Applications', 'ಬಾಕಿ ಅರ್ಜಿಗಳು')}
              </p>
            </div>
          </div>
          <div className="mt-3.5 flex justify-end">
            <button
              type="button"
              onClick={() => onNavigateTab('applications')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-full bg-white text-[#D97706] text-[13px] font-extrabold shadow-xs hover:bg-amber-50 transition-colors cursor-pointer"
            >
              <span>{tr(lang, 'View Details', 'ವಿವರ ನೋಡಿ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 4. Completed Services – Purple */}
        <div className="ka-dash-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#9254F7] via-[#7C3AED] to-[#6325D1] text-white p-4.5 shadow-[0_8px_20px_rgba(124,58,237,0.28)] ring-1 ring-white/20">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/18 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[34px] font-extrabold font-mono leading-none tabular-nums">
                <AnimatedCounter value={data?.stats.completedServices ?? 0} />
              </p>
              <p className="text-[14.5px] font-extrabold text-white/95 mt-1.5 leading-snug">
                {tr(lang, 'Completed Services', 'ಪೂರ್ಣಗೊಂಡ ಸೇವೆಗಳು')}
              </p>
            </div>
          </div>
          <div className="mt-3.5 flex justify-end">
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-full bg-white text-[#6D28D9] text-[13px] font-extrabold shadow-xs hover:bg-purple-50 transition-colors cursor-pointer"
            >
              <span>{tr(lang, 'View Reports', 'ವರದಿ ನೋಡಿ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 5: MY APPLICATION WORKLOAD & CAPACITY */}
      {data?.workloadSummary && (
        <section className="bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.07)] px-4 sm:px-5 py-3.5 transition-colors">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-2 flex-1 min-w-[260px]">
              {/* Top line: Title + Active/Limit/Left */}
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4.5 h-4.5 text-[#F59E0B] shrink-0" />
                  <h2 className="text-[14px] font-extrabold uppercase tracking-wide text-[#06265B]">
                    {tr(lang, 'My Application Workload & Capacity', 'ನನ್ನ ಅರ್ಜಿ ಕಾರ್ಯಭಾರ ಮತ್ತು ಸಾಮರ್ಥ್ಯ')}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[13.5px] font-extrabold">
                  <span className="text-[#06265B]">
                    {tr(lang, 'Active / Limit:', 'ಸಕ್ರಿಯ / ಮಿತಿ:')}{' '}
                    <span className="font-mono tabular-nums">
                      {data.workloadSummary.activeWorkload}/{data.workloadSummary.workloadLimit}
                    </span>
                  </span>
                  <span
                    className={`font-mono tabular-nums ${
                      data.workloadSummary.remainingCapacity === 0
                        ? 'text-[#DC2626]'
                        : 'text-[#16A34A]'
                    }`}
                  >
                    {tr(lang, 'Left:', 'ಉಳಿದಿದೆ:')} {data.workloadSummary.remainingCapacity}
                  </span>
                </div>
              </div>

              {/* Second line: Totals + Service Category Pills */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px]">
                <span className="font-extrabold text-[#06265B]">
                  {tr(lang, 'Total:', 'ಒಟ್ಟು:')}{' '}
                  <strong className="font-mono tabular-nums">{data.workloadSummary.totalAssigned}</strong>
                </span>
                <span className="font-extrabold text-[#D97706]">
                  {tr(lang, 'Pending:', 'ಬಾಕಿ:')}{' '}
                  <strong className="font-mono tabular-nums">{data.workloadSummary.pendingCount}</strong>
                </span>
                <span className="font-extrabold text-[#0756C8]">
                  {tr(lang, 'In Progress:', 'ಪ್ರಗತಿ:')}{' '}
                  <strong className="font-mono tabular-nums">{data.workloadSummary.inProgressCount}</strong>
                </span>
                <span className="font-extrabold text-[#16A34A]">
                  {tr(lang, 'Completed:', 'ಪೂರ್ಣ:')}{' '}
                  <strong className="font-mono tabular-nums">{data.workloadSummary.completedCount}</strong>
                </span>
              </div>

              {data.workloadSummary.categoryBreakdown.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {data.workloadSummary.categoryBreakdown.slice(0, 3).map((cat) => (
                    <span
                      key={cat.serviceId}
                      className="px-3 py-1 rounded-full bg-[#EEF5FF] border border-[#C5DAF7] text-[12.5px] font-bold text-[#06265B]"
                    >
                      {cat.serviceNameEn} ({cat.total})
                    </span>
                  ))}
                  {data.workloadSummary.categoryBreakdown.length > 3 && (
                    <span className="px-2.5 py-1 rounded-full bg-[#EEF5FF] border border-[#C5DAF7] text-[12.5px] font-extrabold text-[#0756C8]">
                      +{data.workloadSummary.categoryBreakdown.length - 3}
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('applications')}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-gradient-to-r from-[#0756C8] to-[#1675E8] hover:from-[#0648AA] hover:to-[#0F65D4] text-white text-[13.5px] font-extrabold shadow-[0_4px_12px_rgba(7,86,200,0.28)] transition-all cursor-pointer shrink-0"
            >
              <span>{tr(lang, 'Applications & History', 'ಅರ್ಜಿಗಳು ಮತ್ತು ಇತಿಹಾಸ')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {data.assignedDepartments && data.assignedDepartments.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#DCE8FA] flex flex-wrap items-center gap-2">
              <span className="text-[12.5px] font-extrabold text-[#06265B] uppercase tracking-wide">
                {tr(
                  lang,
                  `Assigned Departments (${data.assignedDepartments.length}):`,
                  `ನಿಯೋಜಿತ ಇಲಾಖೆಗಳು (${data.assignedDepartments.length}):`
                )}
              </span>
              {data.assignedDepartments.map((dept) => (
                <button
                  key={dept.departmentId}
                  type="button"
                  onClick={() => onNavigateTab('applications')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F3F8FF] hover:bg-[#E4F0FF] border border-[#C5DAF7] text-[12.5px] font-bold text-[#06265B] transition-colors cursor-pointer"
                >
                  <span>{lang === 'kn' && dept.nameKn ? dept.nameKn : dept.nameEn}</span>
                  {dept.isPrimary && (
                    <span className="px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[10px] font-extrabold uppercase">
                      {tr(lang, 'Primary', 'ಪ್ರಾಥಮಿಕ')}
                    </span>
                  )}
                  <span className="font-mono text-[11.5px] font-bold text-[#0756C8] tabular-nums">
                    ({dept.workload.activeWorkload}A · {dept.workload.completedCount}C · {dept.workload.unassignedEligibleCount}U)
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION 6: MAIN QUEUE SECTION — COUNTER QUEUE DESK (LEFT) + WAITING QUEUE (RIGHT) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* LEFT: Counter Queue Desk */}
        <section
          id="officer-counter-queue-desk"
          className="xl:col-span-7 bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors"
        >
          {/* Deep Navy → Royal Blue Header + Gold Counter Selector Pill */}
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2.5">
              <Users className="w-5 h-5 text-[#FFC928] shrink-0" />
              <h2 className="text-[17.5px] font-extrabold tracking-tight">
                {tr(lang, 'Counter Queue Desk', 'ಕೌಂಟರ್ ಸರತಿ ಡೆಸ್ಕ್')}
              </h2>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#FFC928] text-[#06265B] text-[13px] font-extrabold shadow-xs">
              <span>{data?.employee.counterNumber || 'Counter 1'}</span>
              {data?.employee.canTransferTokens && (
                <button
                  type="button"
                  onClick={() => setShowTransferBar((prev) => !prev)}
                  className="hover:opacity-80 cursor-pointer"
                  title={tr(lang, 'Toggle token transfer options', 'ಟೋಕನ್ ವರ್ಗಾವಣೆ ಆಯ್ಕೆ')}
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Desk Content */}
          <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
            {/* Three-part Status Display matching reference image */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
              {/* Left Box: Currently Serving + Token Number */}
              <div className="md:col-span-4 rounded-2xl bg-[#EEF5FF] border border-[#CFE0FA] p-4 flex flex-col items-center justify-center text-center">
                <span className="inline-block px-3.5 py-1 rounded-full bg-gradient-to-r from-[#1675E8] to-[#0756C8] text-white text-[12.5px] font-extrabold shadow-xs">
                  {tr(lang, 'Currently Serving', 'ಪ್ರಸ್ತುತ ಸೇವೆಯಲ್ಲಿ')}
                </span>
                <p className="text-[13px] font-extrabold text-[#06265B] mt-2.5 uppercase tracking-wider">
                  {tr(lang, 'Token', 'ಟೋಕನ್')}
                </p>
                <p className="text-3xl sm:text-[34px] font-mono font-extrabold text-[#06265B] tracking-tight tabular-nums mt-0.5 break-all">
                  {activeServingToken ? activeServingToken.tokenNumber : '—'}
                </p>
              </div>

              {/* Middle Box: Citizen Details OR Counter Ready */}
              <div className="md:col-span-5 rounded-2xl bg-[#F4F8FF] border border-[#D4E3FA] p-4 flex flex-col justify-center">
                {activeServingToken ? (
                  <div className="space-y-2">
                    <div className="flex items-start gap-2">
                      <User className="w-4 h-4 text-[#0756C8] mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[15.5px] font-extrabold text-[#06265B] leading-snug truncate">
                          {activeServingToken.citizen.fullName}
                        </p>
                        <p className="text-[13px] font-bold text-[#0756C8] truncate">
                          {localizedName(lang, activeServingToken.service)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-[12.5px] text-slate-700 font-semibold">
                      <CalendarDays className="w-3.5 h-3.5 text-[#0756C8] shrink-0" />
                      <span className="font-mono font-bold truncate">
                        {tr(lang, 'Appt:', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್:')} {activeServingToken.appointmentCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[12.5px] text-slate-700 font-semibold">
                      <Clock className="w-3.5 h-3.5 text-[#0756C8] shrink-0" />
                      <span>
                        {tr(lang, 'Called:', 'ಕರೆದ ಸಮಯ:')}{' '}
                        <strong className="font-extrabold text-[#06265B]">
                          {formatShortTime(activeServingToken.calledAt)}
                        </strong>
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" />
                      <p className="text-[16px] font-extrabold text-[#15803D]">
                        {tr(lang, 'Counter Ready', 'ಕೌಂಟರ್ ಸಿದ್ಧವಾಗಿದೆ')}
                      </p>
                    </div>
                    <p className="text-[13px] text-[#1E3A5F] font-semibold leading-relaxed">
                      {tr(
                        lang,
                        'No token is currently being served. Click "Call Next Token" to summon the next eligible citizen in queue.',
                        'ಪ್ರಸ್ತುತ ಯಾವುದೇ ಟೋಕನ್ ಸೇವೆಯಲ್ಲಿಲ್ಲ. ಮುಂದಿನ ನಾಗರಿಕರನ್ನು ಕರೆಯಲು "ಮುಂದಿನ ಟೋಕನ್ ಕರೆಯಿರಿ" ಕ್ಲಿಕ್ ಮಾಡಿ.'
                      )}
                    </p>
                  </div>
                )}
              </div>

              {/* Right Box: People Ahead + Estimated Wait Time */}
              <div className="md:col-span-3 rounded-2xl bg-[#EEF5FF] border border-[#CFE0FA] p-3.5 flex flex-row md:flex-col items-center justify-around md:justify-center gap-2 text-center">
                <div className="flex flex-col items-center">
                  <Users className="w-5 h-5 text-[#06265B] mb-1" />
                  <p className="text-[12.5px] font-extrabold text-[#06265B]">
                    {tr(lang, 'People Ahead', 'ಮುಂದಿರುವ ಜನರು')}
                  </p>
                  <p className="text-[24px] font-extrabold font-mono text-[#06265B] leading-tight tabular-nums">
                    {waitingQueue.length}
                  </p>
                </div>

                <div className="md:pt-2 md:border-t md:border-[#CFE0FA] md:w-full">
                  <p className="text-[12px] font-bold text-[#334E73]">
                    {tr(lang, 'Est. Wait', 'ಅಂದಾಜು ಕಾಯುವಿಕೆ')}
                  </p>
                  <p className="text-[16px] font-extrabold font-mono text-[#06265B] tabular-nums">
                    {estWaitMins > 0 ? `~ ${estWaitMins} min` : '0 min'}
                  </p>
                </div>
              </div>
            </div>

            {/* EXACTLY FIVE ACTION BUTTONS: Blue, Green, Orange, Red, Teal */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {/* 1. Call Next Token – Blue */}
              <button
                type="button"
                disabled={busy}
                onClick={onCallNext}
                className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 min-h-[74px] rounded-xl bg-gradient-to-b from-[#1675E8] to-[#0756C8] hover:from-[#1E82FA] hover:to-[#0960D8] hover:-translate-y-0.5 text-white font-extrabold text-[13.5px] shadow-[0_6px_14px_rgba(7,86,200,0.3)] transition-all disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span className="text-center leading-tight">
                  {tr(lang, 'Call Next Token', 'ಮುಂದಿನ ಟೋಕನ್')}
                </span>
              </button>

              {/* 2. Complete Service – Green */}
              <button
                type="button"
                disabled={busy || !activeServingToken}
                onClick={() => activeServingToken && onTokenAction(activeServingToken.id, 'complete')}
                className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 min-h-[74px] rounded-xl bg-gradient-to-b from-[#18B052] to-[#128A3E] hover:from-[#16A34A] hover:to-[#0E7A36] hover:-translate-y-0.5 text-white font-extrabold text-[13.5px] shadow-[0_6px_14px_rgba(22,163,74,0.28)] transition-all disabled:opacity-45 cursor-pointer"
              >
                <Check className="w-5 h-5 stroke-[2.8]" />
                <span className="text-center leading-tight">
                  {tr(lang, 'Complete Service', 'ಸೇವೆ ಪೂರ್ಣಗೊಳಿಸಿ')}
                </span>
              </button>

              {/* 3. Skip Token – Orange */}
              <button
                type="button"
                disabled={busy || !activeServingToken}
                onClick={() => activeServingToken && onTokenAction(activeServingToken.id, 'skip')}
                className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 min-h-[74px] rounded-xl bg-gradient-to-b from-[#F59E0B] to-[#DF7602] hover:from-[#EB9206] hover:to-[#CA6802] hover:-translate-y-0.5 text-white font-extrabold text-[13.5px] shadow-[0_6px_14px_rgba(245,158,11,0.28)] transition-all disabled:opacity-45 cursor-pointer"
              >
                <FastForward className="w-5 h-5 fill-current" />
                <span className="text-center leading-tight">
                  {tr(lang, 'Skip Token', 'ಟೋಕನ್ ಬಿಡಿ')}
                </span>
              </button>

              {/* 4. Recall Token – Red */}
              <button
                type="button"
                disabled={isRecallDisabled}
                onClick={() =>
                  !isRecallDisabled &&
                  recallTargetToken &&
                  onTokenAction(recallTargetToken.id, 'recall')
                }
                title={recallStatusNotice?.text || tr(lang, 'Recall Token', 'ಮರು ಕರೆ')}
                className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 min-h-[74px] rounded-xl bg-gradient-to-b from-[#EF4444] to-[#DC2626] hover:from-[#E03535] hover:to-[#B91C1C] hover:-translate-y-0.5 text-white font-extrabold text-[13.5px] shadow-[0_6px_14px_rgba(220,38,38,0.28)] transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <RefreshCw className="w-5 h-5" />
                <span className="text-center leading-tight">
                  {tr(lang, 'Recall Token', 'ಮರು ಕರೆ')}
                </span>
              </button>

              {/* 5. Verify QR – Teal */}
              <button
                type="button"
                onClick={onOpenQrModal}
                className="col-span-2 sm:col-span-1 flex flex-col items-center justify-center gap-1.5 py-3 px-2 min-h-[74px] rounded-xl bg-gradient-to-b from-[#0AA5B4] to-[#088196] hover:from-[#0891B2] hover:to-[#077185] hover:-translate-y-0.5 text-white font-extrabold text-[13.5px] shadow-[0_6px_14px_rgba(8,145,178,0.28)] transition-all cursor-pointer"
              >
                <QrCode className="w-5 h-5" />
                <span className="text-center leading-tight">
                  {tr(lang, 'Verify QR', 'QR ಪರಿಶೀಲಿಸಿ')}
                </span>
              </button>
            </div>

            {/* Eligible Skipped Tokens & Recall Status Notice */}
            {(recallStatusNotice || skippedTokens.length > 0) && (
              <div className="space-y-2">
                {recallStatusNotice && (
                  <div
                    className={`px-3 py-2 rounded-xl text-[12px] font-bold flex flex-wrap items-center justify-between gap-2 border ${
                      recallStatusNotice.tone === 'error'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : recallStatusNotice.tone === 'ready'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-blue-50 border-blue-200 text-[#06265B]'
                    }`}
                  >
                    <span>{recallStatusNotice.text}</span>
                    {selectedQueueToken && (
                      <button
                        type="button"
                        onClick={() => onSelectQueueToken(null)}
                        className="text-[11px] font-extrabold underline opacity-85 hover:opacity-100 cursor-pointer"
                      >
                        {tr(lang, 'Clear Selection', 'ಆಯ್ಕೆ ತೆರವು')}
                      </button>
                    )}
                  </div>
                )}

                {skippedTokens.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    <span className="font-extrabold text-[#B45309]">
                      {tr(lang, 'Eligible Skipped Tokens:', 'ಅರ್ಹ ಬಿಟ್ಟುಬಿಟ್ಟ ಟೋಕನ್‌ಗಳು:')}
                    </span>
                    {skippedTokens.map((sk) => {
                      const isPicked = selectedQueueTokenId === sk.id;
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => {
                            onSelectQueueToken(isPicked ? null : sk.id);
                            setSmsTokenNumber(sk.tokenNumber);
                          }}
                          className={`px-2.5 py-1 rounded-full font-mono font-extrabold border transition-colors cursor-pointer ${
                            isPicked
                              ? 'bg-[#DC2626] text-white border-[#B91C1C] shadow-2xs'
                              : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                          }`}
                        >
                          {sk.tokenNumber} · {sk.citizen.fullName.split(' ')[0]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Existing Active Serving Quick SMS / Start Service / Transfer Bar (only shown while serving) */}
            {activeServingToken && (
              <div className="pt-2.5 border-t border-[#DCE8FA] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || sendingSms}
                    onClick={() => onQuickArrivalSms(activeServingToken.tokenNumber)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E9F9EE] hover:bg-[#D7F4E0] text-[#117730] font-extrabold border border-[#B2E6C1] disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {sendingSms
                        ? tr(lang, 'Sending SMS...', 'SMS ಕಳುಹಿಸುತ್ತಿದೆ...')
                        : tr(lang, 'Notify Citizen via SMS', 'ನಾಗರಿಕರಿಗೆ SMS ಕಳುಹಿಸಿ')}
                    </span>
                  </button>

                  {!activeServingToken.startedAt && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onTokenAction(activeServingToken.id, 'start_service')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#0756C8] font-extrabold border border-[#C3DAFE] cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'Mark Service Started', 'ಸೇವೆ ಪ್ರಾರಂಭಿಸಿ')}</span>
                    </button>
                  )}
                </div>

                {data?.employee.canTransferTokens && showTransferBar && (
                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                    <input
                      type="text"
                      value={transferCounter}
                      onChange={(e) => setTransferCounter(e.target.value)}
                      placeholder={tr(lang, 'Target Counter', 'ಗುರಿ ಕೌಂಟರ್')}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white w-28"
                    />
                    <select
                      value={transferDeptId}
                      onChange={(e) => setTransferDeptId(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">{tr(lang, 'Same Dept', 'ಅದೇ ಇಲಾಖೆ')}</option>
                      {(referenceData?.departments || []).map((d) => (
                        <option key={d.id} value={d.id}>
                          {localizedName(lang, d)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onTokenAction(activeServingToken.id, 'transfer')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0756C8] text-white font-extrabold hover:bg-[#06265B] cursor-pointer"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'Transfer', 'ವರ್ಗಾವಣೆ')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT: Live Waiting Queue */}
        <section className="xl:col-span-5 bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2.5">
              <Users className="w-5 h-5 text-[#FFC928] shrink-0" />
              <h2 className="text-[17.5px] font-extrabold tracking-tight">
                {tr(lang, 'Waiting Queue', 'ಕಾಯುತ್ತಿರುವ ಸರತಿ')}
              </h2>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[13px] font-extrabold ${
                isLiveConnected
                  ? 'bg-[#A7F3D0] text-[#065F46]'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>{isLiveConnected ? tr(lang, 'Live', 'ನೇರ') : tr(lang, 'Sync', 'ಸಿಂಕ್')}</span>
            </span>
          </div>

          {/* Search & Filters */}
          <div className="px-3.5 py-2.5 border-b border-[#DCE8FA] bg-[#F5F9FF] flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 min-w-[140px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={tr(lang, 'Search Token...', 'ಟೋಕನ್ ಹುಡುಕಿ...')}
                className="w-full pl-8 pr-2.5 py-1.5 text-[13px] font-semibold rounded-xl border border-[#C5DAF7] bg-white text-[#06265B] focus:outline-none focus:ring-2 focus:ring-[#1675E8]/30 focus:border-[#1675E8]"
              />
            </div>
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="px-2.5 py-1.5 text-[12.5px] font-bold rounded-xl border border-[#C5DAF7] bg-white text-[#06265B] max-w-[135px]"
            >
              <option value="all">{tr(lang, 'All Services', 'ಎಲ್ಲಾ ಸೇವೆಗಳು')}</option>
              {serviceOptions.map((svc) => (
                <option key={svc.id} value={String(svc.id)}>
                  {svc.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-[12.5px] font-bold rounded-xl border border-[#C5DAF7] bg-white text-[#06265B]"
            >
              <option value="waiting_only">{tr(lang, 'Waiting', 'ಕಾಯುತ್ತಿದೆ')}</option>
              <option value="all">{tr(lang, 'All', 'ಎಲ್ಲಾ')}</option>
              <option value="serving">{tr(lang, 'Serving', 'ಸೇವೆಯಲ್ಲಿ')}</option>
              <option value="skipped">{tr(lang, 'Skipped', 'ಬಿಟ್ಟುಬಿಡಲಾಗಿದೆ')}</option>
              <option value="completed">{tr(lang, 'Completed', 'ಪೂರ್ಣಗೊಂಡಿದೆ')}</option>
              <option value="missed">{tr(lang, 'Missed', 'ತಪ್ಪಿದೆ')}</option>
            </select>
          </div>

          {/* Queue Table */}
          <div className="flex-1 overflow-x-auto max-h-[245px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#EAF3FF] text-[#06265B] font-extrabold border-b border-[#CFE0FA] sticky top-0 z-10">
                  <th className="py-2.5 pl-3.5 pr-2">{tr(lang, 'Token No.', 'ಟೋಕನ್')}</th>
                  <th className="py-2.5 px-2">{tr(lang, 'Citizen Name', 'ನಾಗರಿಕ')}</th>
                  <th className="py-2.5 px-2">{tr(lang, 'Service', 'ಸೇವೆ')}</th>
                  <th className="py-2.5 pl-2 pr-3.5 text-right">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-[13px] font-semibold text-slate-500">
                      {tr(lang, 'Loading live queue...', 'ಸರತಿ ಲೋಡ್ ಆಗುತ್ತಿದೆ...')}
                    </td>
                  </tr>
                ) : filteredQueue.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center">
                      <div className="flex flex-col items-center justify-center gap-2 text-slate-500">
                        <div className="w-12 h-12 rounded-full bg-[#EAF3FF] flex items-center justify-center text-[#1675E8]">
                          <Users className="w-6 h-6" />
                        </div>
                        <p className="text-[13.5px] font-extrabold text-[#06265B]">
                          {tr(lang, 'No matching tokens in the queue right now.', 'ಪ್ರಸ್ತುತ ಸರತಿಯಲ್ಲಿ ಯಾವುದೇ ಟೋಕನ್‌ಗಳಿಲ್ಲ.')}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredQueue.map((item) => {
                    const isSelectedRow = selectedQueueTokenId === item.id;
                    return (
                      <tr
                        key={item.id}
                        onClick={() => {
                          onSelectQueueToken(isSelectedRow ? null : item.id);
                          setSmsTokenNumber(item.tokenNumber);
                        }}
                        title={tr(
                          lang,
                          'Click to select token (skipped tokens can be recalled; also pre-fills SMS token)',
                          'ಟೋಕನ್ ಆಯ್ಕೆಮಾಡಲು ಕ್ಲಿಕ್ ಮಾಡಿ'
                        )}
                        className={`transition-colors cursor-pointer ${
                          isSelectedRow
                            ? 'bg-red-50/70 ring-1 ring-inset ring-red-300'
                            : 'hover:bg-[#F4F8FF]'
                        }`}
                      >
                        <td className="py-2.5 pl-3.5 pr-2 font-mono font-extrabold text-[#06265B] whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <span>{item.tokenNumber}</span>
                            {(item.priorityApplied || item.priorityScore > 0) && (
                              <Star className="w-3.5 h-3.5 fill-[#F59E0B] text-[#F59E0B] shrink-0" />
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-bold text-[#0F294A] max-w-[120px] truncate">
                          {item.citizen.fullName}
                        </td>
                        <td className="py-2.5 px-2 font-semibold text-slate-600 max-w-[130px] truncate">
                          {localizedName(lang, item.service)}
                        </td>
                        <td className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[11.5px] font-extrabold ${getStatusPill(
                              item.status
                            )}`}
                          >
                            {translateStatus(lang, item.status)}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer: Auto Refresh + Last Updated */}
          <div className="px-3.5 py-2.5 border-t border-[#DCE8FA] bg-[#F5F9FF] flex items-center justify-center gap-3 text-[12.5px] font-bold text-[#06265B]">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 text-[#0756C8] hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Auto Refresh: ON', 'ಸ್ವಯಂ ನವೀಕರಣ: ಚಾಲೂ')}</span>
            </button>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
              <span>
                {tr(lang, 'Last Updated:', 'ಕೊನೆಯ ನವೀಕರಣ:')}{' '}
                <strong className="font-mono tabular-nums">
                  {lastUpdatedAt ? formatShortTime(lastUpdatedAt.toISOString()) : '—'}
                </strong>
              </span>
            </span>
          </div>
        </section>
      </div>

      {/* SECTION 7: EXACTLY FOUR FUNCTIONAL CARDS IN ONE ROW */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        {/* 1. Application Verification */}
        <section className="bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-3.5 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <FileCheck2 className="w-4.5 h-4.5 text-[#FFC928] shrink-0" />
              <h3 className="text-[15px] font-extrabold truncate">
                {tr(lang, 'Application Verification', 'ಅರ್ಜಿ ಪರಿಶೀಲನೆ')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('applications')}
              className="px-2.5 py-1 rounded-full bg-[#1675E8] hover:bg-[#2285FA] text-[11.5px] font-extrabold text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
            {featuredApp ? (
              <>
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1">
                    <p className="text-[13.5px] font-mono font-extrabold text-[#06265B] truncate">
                      {featuredApp.applicationNumber}
                    </p>
                    <p className="text-[13.5px] font-extrabold text-[#0756C8] line-clamp-1">
                      {featuredApp.serviceNameEn}
                    </p>
                    <p className="text-[13px] font-semibold text-slate-700 flex items-center gap-1.5 truncate">
                      <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="truncate">{featuredApp.citizen.fullName}</span>
                    </p>
                    <p className="text-[12px] font-semibold text-slate-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{formatShortDate(featuredApp.createdAt || featuredApp.appointmentDate)}</span>
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${getStatusPill(
                        featuredApp.status
                      )}`}
                    >
                      {translateStatus(lang, featuredApp.status)}
                    </span>
                    {featuredApp.documents.length > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          onPreviewDocument(
                            featuredApp.documents[0].id,
                            featuredApp.documents[0].originalName
                          )
                        }
                        className="w-15 h-15 rounded-xl border border-[#C5DAF7] bg-[#F3F8FF] hover:bg-[#E4F0FF] flex flex-col items-center justify-center gap-1 text-[11px] font-extrabold text-[#0756C8] transition-colors cursor-pointer"
                        title={featuredApp.documents[0].originalName}
                      >
                        <Eye className="w-4.5 h-4.5" />
                        <span>{tr(lang, 'Preview', 'ಪೂರ್ವವೀಕ್ಷಣೆ')}</span>
                      </button>
                    ) : (
                      <div className="w-15 h-15 rounded-xl border border-dashed border-[#C5DAF7] bg-[#F8FAFE] flex flex-col items-center justify-center text-[10.5px] font-bold text-slate-400 text-center px-1">
                        <FileText className="w-4 h-4 mb-0.5" />
                        <span>{tr(lang, 'No Doc', 'ದಾಖಲೆ ಇಲ್ಲ')}</span>
                      </div>
                    )}
                  </div>
                </div>

                {rejectingAppId === featuredApp.id && (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder={tr(lang, 'Rejection reason...', 'ತಿರಸ್ಕಾರದ ಕಾರಣ...')}
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-rose-300 bg-rose-50/40"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!rejectReason.trim()) return;
                        await onQuickAppDecision(featuredApp.id, 'rejected', rejectReason.trim());
                        setRejectingAppId(null);
                        setRejectReason('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#DC2626] text-white text-xs font-extrabold cursor-pointer"
                    >
                      {tr(lang, 'Confirm', 'ದೃಢೀಕರಿಸಿ')}
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1 relative">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onQuickAppDecision(featuredApp.id, 'approved', 'Verified at municipal counter desk')
                    }
                    className="flex-1 py-2 px-2.5 rounded-xl bg-[#0756C8] hover:bg-[#0645A4] text-white text-[13px] font-extrabold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {tr(lang, 'Verify', 'ಪರಿಶೀಲಿಸಿ')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setRejectingAppId((prev) => (prev === featuredApp.id ? null : featuredApp.id))
                    }
                    className="flex-1 py-2 px-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[13px] font-extrabold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {tr(lang, 'Reject', 'ತಿರಸ್ಕರಿಸಿ')}
                  </button>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setAppMenuOpen((v) => !v)}
                      className="inline-flex items-center gap-0.5 py-2 px-2.5 rounded-xl border border-[#C5DAF7] bg-[#F5F9FF] hover:bg-[#E8F1FF] text-[#06265B] text-[13px] font-extrabold cursor-pointer"
                    >
                      <span>{tr(lang, 'More', 'ಹೆಚ್ಚು')}</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    {appMenuOpen && (
                      <div className="absolute right-0 bottom-11 w-48 bg-white rounded-xl border border-[#C5DAF7] shadow-xl py-1 z-20 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setAppMenuOpen(false);
                            onQuickAppDecision(
                              featuredApp.id,
                              'missing_documents',
                              'Please upload missing mandatory documents.'
                            );
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-[#EAF3FF] text-[#B45309] font-bold cursor-pointer"
                        >
                          {tr(lang, 'Request Missing Docs', 'ದಾಖಲೆ ಕೋರಿ')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAppMenuOpen(false);
                            onNavigateTab('applications');
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-[#EAF3FF] text-[#06265B] font-bold cursor-pointer"
                        >
                          {tr(lang, 'Open Full Review', 'ಪೂರ್ಣ ಪರಿಶೀಲನೆ ತೆರೆಯಿರಿ')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-6 text-center text-[13px] font-semibold text-slate-500">
                {tr(lang, 'No pending applications in your department.', 'ನಿಮ್ಮ ಇಲಾಖೆಯಲ್ಲಿ ಯಾವುದೇ ಬಾಕಿ ಅರ್ಜಿಗಳಿಲ್ಲ.')}
              </div>
            )}
          </div>
        </section>

        {/* 2. Complaint Verification */}
        <section className="bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-3.5 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquareMore className="w-4.5 h-4.5 text-[#FFC928] shrink-0" />
              <h3 className="text-[15px] font-extrabold truncate">
                {tr(lang, 'Complaint Verification', 'ದೂರು ಪರಿಶೀಲನೆ')}
              </h3>
              <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#DC2626] text-white text-[11px] font-extrabold tabular-nums flex items-center justify-center shrink-0">
                {openComplaints.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('complaints')}
              className="px-2.5 py-1 rounded-full bg-[#1675E8] hover:bg-[#2285FA] text-[11.5px] font-extrabold text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
            {featuredComplaint ? (
              <>
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1">
                    <p className="text-[13.5px] font-mono font-extrabold text-[#06265B] truncate">
                      {featuredComplaint.trackingNumber}
                    </p>
                    <p className="text-[13.5px] font-extrabold text-[#0756C8] line-clamp-1">
                      {translateCategory(lang, featuredComplaint.category)}
                    </p>
                    {featuredComplaint.description && (
                      <p className="text-[12px] font-semibold text-slate-600 line-clamp-1">
                        {featuredComplaint.description}
                      </p>
                    )}
                    <p className="text-[13px] font-semibold text-slate-700 flex items-center gap-1.5 truncate">
                      <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="truncate">{featuredComplaint.citizen.fullName}</span>
                    </p>
                    <p className="text-[12px] font-semibold text-slate-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{formatShortDate(featuredComplaint.createdAt)}</span>
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${getStatusPill(
                        featuredComplaint.status
                      )}`}
                    >
                      {translateStatus(lang, featuredComplaint.status)}
                    </span>
                    {featuredComplaint.images.length > 0 ? (
                      <a
                        href={featuredComplaint.images[0].storedPath}
                        target="_blank"
                        rel="noreferrer"
                        className="block w-15 h-15 rounded-xl overflow-hidden border border-[#C5DAF7]"
                      >
                        <img
                          src={featuredComplaint.images[0].storedPath}
                          alt={tr(lang, 'Complaint evidence', 'ದೂರಿನ ಸಾಕ್ಷ್ಯ')}
                          className="w-full h-full object-cover"
                        />
                      </a>
                    ) : (
                      <div className="w-15 h-15 rounded-xl border border-[#C5DAF7] bg-[#F8FAFE] flex flex-col items-center justify-center text-[10.5px] font-bold text-slate-500 text-center px-1">
                        <FileText className="w-4 h-4 mb-0.5 text-[#0756C8]" />
                        <span>{tr(lang, 'Evidence', 'ಸಾಕ್ಷ್ಯ')}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1 relative">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('complaints')}
                    className="flex-1 py-2 px-2.5 rounded-xl bg-[#0756C8] hover:bg-[#0645A4] text-white text-[13px] font-extrabold transition-colors cursor-pointer"
                  >
                    {tr(lang, 'View', 'ನೋಡಿ')}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !data?.employee.canApproveComplaints}
                    onClick={() =>
                      onQuickComplaintDecision(
                        featuredComplaint.id,
                        'resolved',
                        'Verified and marked resolved by Municipal Officer.'
                      )
                    }
                    title={
                      data?.employee.canApproveComplaints
                        ? tr(lang, 'Mark complaint resolved', 'ದೂರು ಪರಿಹರಿಸಿ')
                        : tr(lang, 'Complaint approval permission not granted', 'ದೂರು ಅನುಮೋದನೆ ಅನುಮತಿ ಇಲ್ಲ')
                    }
                    className="flex-1 py-2 px-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-[13px] font-extrabold transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    {tr(lang, 'Resolve', 'ಪರಿಹರಿಸಿ')}
                  </button>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setCompMenuOpen((v) => !v)}
                      className="inline-flex items-center gap-0.5 py-2 px-2.5 rounded-xl border border-[#C5DAF7] bg-[#F5F9FF] hover:bg-[#E8F1FF] text-[#06265B] text-[13px] font-extrabold cursor-pointer"
                    >
                      <span>{tr(lang, 'More', 'ಹೆಚ್ಚು')}</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    {compMenuOpen && (
                      <div className="absolute right-0 bottom-11 w-48 bg-white rounded-xl border border-[#C5DAF7] shadow-xl py-1 z-20 text-xs">
                        {data?.employee.canApproveComplaints && (
                          <button
                            type="button"
                            onClick={() => {
                              setCompMenuOpen(false);
                              onQuickComplaintDecision(
                                featuredComplaint.id,
                                'verified_approved',
                                'Field verified and reward points approved.'
                              );
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-[#EAF3FF] text-[#15803D] font-bold cursor-pointer"
                          >
                            {tr(lang, 'Approve & Award Points', 'ಅನುಮೋದಿಸಿ & ಅಂಕ ನೀಡಿ')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setCompMenuOpen(false);
                            onNavigateTab('complaints');
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-[#EAF3FF] text-[#06265B] font-bold cursor-pointer"
                        >
                          {tr(lang, 'Open All Complaints', 'ಎಲ್ಲಾ ದೂರು ತೆರೆಯಿರಿ')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-6 text-center text-[13px] font-semibold text-slate-500">
                {tr(lang, 'No civic complaints assigned to your office.', 'ನಿಮ್ಮ ಕಚೇರಿಗೆ ಯಾವುದೇ ದೂರುಗಳಿಲ್ಲ.')}
              </div>
            )}
          </div>
        </section>

        {/* 3. ESP32 IoT Control */}
        <section className="bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#0756C8] to-[#0891B2] px-3.5 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Wifi className="w-4.5 h-4.5 text-[#FFC928] shrink-0" />
              <h3 className="text-[15px] font-extrabold truncate">
                {tr(lang, 'ESP32 IoT Control', 'ESP32 IoT ನಿಯಂತ್ರಣ')}
              </h3>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#A7F3D0] text-[#065F46] text-[11.5px] font-extrabold shrink-0">
              {primaryDevice
                ? primaryDevice.mode === 'hardware'
                  ? primaryDevice.status === 'online'
                    ? tr(lang, 'Connected', 'ಸಂಪರ್ಕಿತ')
                    : tr(lang, 'Offline', 'ಆಫ್‌ಲೈನ್')
                  : tr(lang, 'Connected', 'ಸಂಪರ್ಕಿತ')
                : tr(lang, 'No Device', 'ಸಾಧನ ಇಲ್ಲ')}
            </span>
          </div>

          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
            <div className="flex items-center gap-3">
              {/* ESP32 OLED Display Visual */}
              <div className="w-[86px] h-[74px] rounded-xl bg-gradient-to-br from-[#06265B] to-[#0F3F88] border-2 border-[#2A62B5] p-1.5 flex flex-col justify-between shrink-0 shadow-inner">
                <div className="flex items-center justify-between text-[7.5px] font-mono font-bold text-[#FFC928]">
                  <span>ESP32</span>
                  <Cpu className="w-2.5 h-2.5 text-sky-300" />
                </div>
                <div className="rounded bg-[#020A1A] border border-sky-400/60 py-1 px-1 text-center">
                  <p className="text-[7px] font-mono text-[#FFC928] leading-none">OLED</p>
                  <p className="text-[10.5px] font-mono font-extrabold text-sky-300 truncate leading-tight mt-0.5">
                    {oledDisplayLabel}
                  </p>
                </div>
                <div className="flex justify-between px-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FFC928]" />
                </div>
              </div>

              {/* Status Checklist */}
              <div className="space-y-1.5 text-[13px] min-w-0">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${primaryDevice ? 'text-[#16A34A]' : 'text-slate-400'}`}
                  />
                  <span className="text-slate-700 font-semibold truncate">
                    OLED:{' '}
                    <strong className="font-extrabold text-[#06265B]">
                      {primaryDevice
                        ? primaryDevice.mode === 'simulation'
                          ? tr(lang, 'Online (Sim)', 'ಆನ್‌ಲೈನ್')
                          : translateStatus(lang, primaryDevice.status)
                        : tr(lang, 'Unregistered', 'ನೋಂದಾಯಿಸಿಲ್ಲ')}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
                  <span className="text-slate-700 font-semibold truncate">
                    {tr(lang, 'Speaker:', 'ಸ್ಪೀಕರ್:')}{' '}
                    <strong className="font-extrabold text-[#06265B]">{tr(lang, 'Online', 'ಆನ್‌ಲೈನ್')}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
                  <span className="text-slate-700 font-semibold truncate">
                    {tr(lang, 'Token:', 'ಟೋಕನ್:')}{' '}
                    <strong className="font-mono font-extrabold text-[#06265B]">
                      {oledDisplayLabel}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={pushingOled || !primaryDevice || !oledTokenToSend}
                onClick={() => oledTokenToSend && onPushTokenToOled(oledTokenToSend)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-gradient-to-r from-[#1675E8] to-[#0756C8] hover:from-[#1D80FA] hover:to-[#0861DE] text-white text-[13px] font-extrabold shadow-xs transition-all disabled:opacity-45 cursor-pointer"
              >
                <Monitor className="w-4 h-4" />
                <span>
                  {pushingOled
                    ? tr(lang, 'Sending to OLED...', 'OLED ಗೆ ಕಳುಹಿಸುತ್ತಿದೆ...')
                    : tr(lang, 'Send Token to OLED', 'OLED ಗೆ ಟೋಕನ್ ಕಳುಹಿಸಿ')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('iot')}
                className="w-full py-1.5 px-3 rounded-xl border border-[#C5DAF7] bg-[#F3F8FF] hover:bg-[#E4F0FF] text-center text-[12px] font-extrabold text-[#0756C8] transition-colors cursor-pointer"
              >
                {tr(lang, 'Open ESP32 OLED & Speaker Console →', 'ESP32 ಕನ್ಸೋಲ್ ತೆರೆಯಿರಿ →')}
              </button>
            </div>
          </div>
        </section>

        {/* 4. SMS Alert */}
        <form
          id="officer-sms-alert-card"
          onSubmit={(e) => onSendTokenSms(e, smsTemplateChoice === OFFICIAL_ARRIVAL_TEMPLATE_KEY)}
          className="bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#4ADE80] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors"
        >
          <div className="bg-gradient-to-r from-[#16A34A] to-[#12853D] px-3.5 py-3 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <Mail className="w-4.5 h-4.5 text-white shrink-0" />
              <h3 className="text-[15px] font-extrabold">
                {tr(lang, 'SMS Alert', 'SMS ಎಚ್ಚರಿಕೆ')}
              </h3>
            </div>
            {data?.messagingConfig?.smsConfigured && data?.messagingConfig?.smsProvider && (
              <span className="text-[11px] font-mono font-extrabold uppercase px-2 py-0.5 rounded bg-white/20">
                {data.messagingConfig.smsProvider}
              </span>
            )}
          </div>

          <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
            <div className="space-y-2">
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-5 text-[12.5px] font-extrabold text-[#06265B]">
                  {tr(lang, 'Token No.', 'ಟೋಕನ್ ಸಂ.')}
                </label>
                <input
                  type="text"
                  required
                  value={smsTokenNumber}
                  onChange={(e) => setSmsTokenNumber(e.target.value)}
                  placeholder={activeServingToken?.tokenNumber || 'DVG-001'}
                  className="col-span-7 px-2.5 py-1.5 text-[12.5px] font-mono font-extrabold uppercase rounded-xl border border-[#C5DAF7] bg-white text-[#06265B] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/30"
                />
              </div>

              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-5 text-[12.5px] font-extrabold text-[#06265B] leading-tight">
                  {tr(lang, 'Message Template', 'ಸಂದೇಶ ಮಾದರಿ')}
                </label>
                <select
                  value={smsTemplateChoice}
                  onChange={(e) => handleTemplateSelect(e.target.value)}
                  className="col-span-7 px-2 py-1.5 text-[12px] font-bold rounded-xl border border-[#C5DAF7] bg-white text-[#06265B]"
                >
                  <option value={OFFICIAL_ARRIVAL_TEMPLATE_KEY}>
                    {tr(lang, 'Official Token Arrival SMS', 'ಅಧಿಕೃತ ಟೋಕನ್ ಆಗಮನ SMS')}
                  </option>
                  <option value={SMS_TEMPLATES[0]}>
                    {tr(lang, 'Your turn is next...', 'ನಿಮ್ಮ ಸರದಿ ಮುಂದಿದೆ...')}
                  </option>
                  <option value={SMS_TEMPLATES[1]}>
                    {tr(lang, 'Proceed to counter...', 'ಕೌಂಟರ್‌ಗೆ ಬನ್ನಿ...')}
                  </option>
                  <option value={SMS_TEMPLATES[2]}>
                    {tr(lang, 'Supporting doc needed...', 'ಹೆಚ್ಚುವರಿ ದಾಖಲೆ ಬೇಕು...')}
                  </option>
                  <option value="custom">{tr(lang, 'Custom message...', 'ಸ್ವಂತ ಸಂದೇಶ...')}</option>
                </select>
              </div>

              {smsTemplateChoice === 'custom' && (
                <input
                  type="text"
                  required
                  minLength={5}
                  value={smsMessage}
                  onChange={(e) => setSmsMessage(e.target.value)}
                  placeholder={tr(lang, 'Type citizen alert message...', 'ನಾಗರಿಕರಿಗೆ ಸಂದೇಶ ಟೈಪ್ ಮಾಡಿ...')}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-[#C5DAF7] bg-white"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <button
                type="submit"
                disabled={sendingSms}
                onClick={() => {
                  if (
                    !smsMessage.trim() &&
                    smsTemplateChoice !== 'custom' &&
                    smsTemplateChoice !== OFFICIAL_ARRIVAL_TEMPLATE_KEY
                  ) {
                    setSmsMessage(smsTemplateChoice);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-gradient-to-r from-[#16A34A] to-[#12853D] hover:from-[#15803D] hover:to-[#0F7033] text-white text-[13px] font-extrabold shadow-xs transition-all disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>
                  {sendingSms
                    ? tr(lang, 'Sending...', 'ಕಳುಹಿಸುತ್ತಿದೆ...')
                    : tr(lang, 'Send Alert', 'ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಿ')}
                </span>
              </button>

              <p className="text-[11.5px] text-center font-bold flex items-center justify-center gap-1 text-[#06265B]">
                <CheckCircle2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    data?.messagingConfig?.smsConfigured ? 'text-[#16A34A]' : 'text-[#F59E0B]'
                  }`}
                />
                <span>
                  {data?.messagingConfig?.smsConfigured
                    ? tr(
                        lang,
                        `SMS Active${data.messagingConfig.smsSenderId ? ` · ${data.messagingConfig.smsSenderId}` : ''}`,
                        `SMS ಸಕ್ರಿಯ${data.messagingConfig.smsSenderId ? ` · ${data.messagingConfig.smsSenderId}` : ''}`
                      )
                    : tr(lang, 'SMS Not Configured (In-App Active)', 'SMS ಸಂರಚಿಸಿಲ್ಲ (ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ಸಕ್ರಿಯ)')}
                </span>
              </p>

              {smsFeedback && (
                <div
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] leading-snug ${getSmsStatusBadgeClass(
                    smsFeedback.smsStatus
                  )}`}
                  title={smsFeedback.composedMessage}
                >
                  <div className="flex items-center justify-between gap-1 font-extrabold">
                    <span>
                      {tr(lang, 'SMS:', 'SMS:')} {translateStatus(lang, smsFeedback.smsStatus)}
                    </span>
                    {smsFeedback.mobileMasked && (
                      <span className="font-mono opacity-80">{smsFeedback.mobileMasked}</span>
                    )}
                  </div>
                  <p className="truncate opacity-90 mt-0.5" title={smsFeedback.smsDetail}>
                    {smsFeedback.smsDetail}
                  </p>
                </div>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* SECTION 8: BOTTOM SECTION — EXACTLY THREE CARDS (DAILY REPORTS + SERVICE TREND + QUICK TOOLS) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* 1. Daily Reports */}
        <section className="lg:col-span-4 bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-4 py-3 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4.5 h-4.5 text-[#FFC928] shrink-0" />
              <h3 className="text-[16px] font-extrabold">
                {tr(lang, 'Daily Reports', 'ದೈನಂದಿನ ವರದಿಗಳು')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="text-[12.5px] font-extrabold text-[#DCEBFF] hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{tr(lang, 'View Reports', 'ವರದಿ ನೋಡಿ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-4 flex-1 grid grid-cols-2 sm:grid-cols-4 gap-2 items-center text-center divide-x divide-[#E2ECFA]">
            <div className="flex flex-col items-center px-1">
              <Calendar className="w-5.5 h-5.5 text-[#1675E8] mb-1.5" />
              <p className="text-[13.5px] font-extrabold text-[#06265B] leading-tight">
                {formatShortDate(data?.today)}
              </p>
              <p className="text-[11.5px] text-slate-600 font-bold mt-0.5">
                ({tr(lang, 'Today', 'ಇಂದು')})
              </p>
            </div>

            <div className="flex flex-col items-center px-1">
              <CheckCircle2 className="w-5.5 h-5.5 text-[#16A34A] mb-1.5" />
              <p className="text-[22px] font-extrabold font-mono text-[#06265B] leading-tight tabular-nums">
                {data?.stats.completedServices ?? 0}
              </p>
              <p className="text-[11.5px] text-slate-600 font-bold mt-0.5">
                {tr(lang, 'Tokens Served', 'ಸೇವೆ ಟೋಕನ್')}
              </p>
            </div>

            <div className="flex flex-col items-center px-1">
              <Clock className="w-5.5 h-5.5 text-[#1675E8] mb-1.5" />
              <p className="text-[16px] font-extrabold font-mono text-[#06265B] leading-tight tabular-nums">
                {formatServiceHours(data?.stats.totalServiceMinutes ?? 0)}
              </p>
              <p className="text-[11.5px] text-slate-600 font-bold mt-0.5">
                {tr(lang, 'Service Time', 'ಸೇವಾ ಸಮಯ')}
              </p>
            </div>

            <div className="flex flex-col items-center px-1">
              <BarChart3 className="w-5.5 h-5.5 text-[#1675E8] mb-1.5" />
              <p className="text-[20px] font-extrabold font-mono text-[#06265B] leading-tight tabular-nums">
                {data?.stats.serviceEfficiency !== null && data?.stats.serviceEfficiency !== undefined
                  ? `${data.stats.serviceEfficiency}%`
                  : '—'}
              </p>
              <p className="text-[11.5px] text-slate-600 font-bold mt-0.5">
                {tr(lang, 'Efficiency', 'ದಕ್ಷತೆ')}
              </p>
            </div>
          </div>
        </section>

        {/* 2. Service Trend */}
        <section className="lg:col-span-4">
          <OfficerServiceTrendChart
            lang={lang}
            daily={data?.serviceTrend?.daily || []}
            hourly={data?.serviceTrend?.hourly || []}
          />
        </section>

        {/* 3. Quick Tools — EXACTLY FOUR QUICK TOOLS */}
        <section className="lg:col-span-4 bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-4 py-3 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <Zap className="w-4.5 h-4.5 text-[#FFC928] shrink-0" />
              <h3 className="text-[16px] font-extrabold">
                {tr(lang, 'Quick Tools', 'ತ್ವರಿತ ಪರಿಕರಗಳು')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('smart_tools')}
              className="text-[12.5px] font-extrabold text-[#DCEBFF] hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-4 flex-1 grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-stretch">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                searchInputRef.current?.focus();
                searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[96px] rounded-xl border border-[#C5DAF7] bg-[#F3F8FF] hover:bg-[#E4F0FF] hover:border-[#0756C8] hover:-translate-y-0.5 text-[#06265B] transition-all cursor-pointer"
            >
              <Search className="w-5.5 h-5.5 text-[#1675E8]" />
              <span className="text-[12.5px] font-extrabold text-center leading-tight">
                {tr(lang, 'Token Search', 'ಟೋಕನ್ ಹುಡುಕಾಟ')}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenQrModal}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[96px] rounded-xl border border-[#C5DAF7] bg-[#F3F8FF] hover:bg-[#E4F0FF] hover:border-[#0756C8] hover:-translate-y-0.5 text-[#06265B] transition-all cursor-pointer"
            >
              <QrCode className="w-5.5 h-5.5 text-[#1675E8]" />
              <span className="text-[12.5px] font-extrabold text-center leading-tight">
                {tr(lang, 'QR Verification', 'QR ಪರಿಶೀಲನೆ')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('smart_tools')}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[96px] rounded-xl border border-[#C5DAF7] bg-[#F3F8FF] hover:bg-[#E4F0FF] hover:border-[#0756C8] hover:-translate-y-0.5 text-[#06265B] transition-all cursor-pointer"
            >
              <Monitor className="w-5.5 h-5.5 text-[#1675E8]" />
              <span className="text-[12.5px] font-extrabold text-center leading-tight">
                {tr(lang, 'Counter Status', 'ಕೌಂಟರ್ ಸ್ಥಿತಿ')}
              </span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[96px] rounded-xl border border-[#C5DAF7] bg-[#F3F8FF] hover:bg-[#E4F0FF] hover:border-[#0756C8] hover:-translate-y-0.5 text-[#06265B] transition-all cursor-pointer"
            >
              <RefreshCw className={`w-5.5 h-5.5 text-[#1675E8] ${busy ? 'animate-spin' : ''}`} />
              <span className="text-[12.5px] font-extrabold text-center leading-tight">
                {tr(lang, 'Queue Refresh', 'ಸರತಿ ನವೀಕರಣ')}
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
