import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FolderKanban,
  Hourglass,
  PieChart,
  RefreshCw,
  Settings,
  Ticket,
  TrendingUp,
  Trophy,
  Tv,
  UserCheck,
  Users,
  Volume2,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { localizedName, tr, translateCategory, translateStatus } from '../i18n/translations.ts';
import { formatIstDateTime } from '../lib/api.ts';
import type { ReferenceData } from '../types/index.ts';
import { AnimatedCounter } from './AnimatedCounter.tsx';
import {
  AdminComplaintsDonutChart,
  AdminDepartmentBarChart,
  AdminTokenTrendChart,
} from './AdminOverviewCharts.tsx';
import type { AdminOverviewResponse } from './adminTypes.ts';

interface AdminOverviewViewProps {
  lang: 'en' | 'kn';
  overview: AdminOverviewResponse | null;
  referenceData: ReferenceData | null;
  loading: boolean;
  socketConnected: boolean;
  trendDays: 7 | 14 | 30;
  onChangeTrendDays: (days: 7 | 14 | 30) => void;
  deptOfficeFilter: string;
  onChangeDeptOfficeFilter: (officeId: string) => void;
  deptRangeFilter: 'all' | 'today' | '7d' | '30d';
  onChangeDeptRangeFilter: (range: 'all' | 'today' | '7d' | '30d') => void;
  onRefresh: () => void;
  onNavigateTab: (tabId: string) => void;
  onOpenLiveDisplay: () => void;
}

const COMPLAINT_COLORS: Record<string, string> = {
  water_supply: '#1675E8',
  sanitation: '#F59E0B',
  roads_infrastructure: '#16A34A',
  roads: '#16A34A',
  property_tax: '#7C3AED',
  street_lights: '#0891B2',
  drainage: '#0EA5E9',
  other: '#14B8A6',
};

const FALLBACK_DONUT_COLORS = ['#1675E8', '#F59E0B', '#16A34A', '#7C3AED', '#0891B2', '#DC2626'];

function formatTrendDateLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate.slice(5);
  return d.toLocaleDateString('en-IN', { month: 'short', day: '2-digit', timeZone: 'UTC' });
}

function formatShortTimeIst(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function getQueueStatusColor(status: string): string {
  const normalized = status.toLowerCase().trim();
  if (normalized === 'serving' || normalized === 'completed' || normalized === 'called') {
    return 'text-[#16A34A]';
  }
  if (normalized === 'skipped' || normalized === 'cancelled' || normalized === 'no_show') {
    return 'text-[#DC2626]';
  }
  if (normalized === 'waiting' || normalized === 'queued' || normalized === 'booked') {
    return 'text-[#0756C8]';
  }
  return 'text-[#06265B]';
}

export const AdminOverviewView: React.FC<AdminOverviewViewProps> = ({
  lang,
  overview,
  referenceData,
  loading,
  socketConnected,
  trendDays,
  onChangeTrendDays,
  deptOfficeFilter,
  onChangeDeptOfficeFilter,
  deptRangeFilter,
  onChangeDeptRangeFilter,
  onRefresh,
  onNavigateTab,
  onOpenLiveDisplay,
}) => {
  const [clockText, setClockText] = useState<string>(() =>
    new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
  );
  const [perfTab, setPerfTab] = useState<'offices' | 'departments'>('offices');

  useEffect(() => {
    const id = setInterval(() => {
      setClockText(
        new Date().toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: 'short',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        })
      );
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const stats = overview?.stats;
  const deltas = overview?.deltas;
  const iot = overview?.iotStatus;

  const primaryKpis = useMemo(
    () => [
      {
        id: 'citizens',
        label: tr(lang, 'Total Citizens', 'ಒಟ್ಟು ನಾಗರಿಕರು'),
        value: stats?.totalCitizens ?? 0,
        subText: `+${deltas?.citizensToday ?? 0} ${tr(lang, 'today', 'ಇಂದು')}`,
        gradient: 'from-[#187AF5] via-[#1066DC] to-[#0756C8]',
        shadow: 'shadow-[0_6px_18px_rgba(7,86,200,0.28)]',
        icon: <Users className="w-7 h-7 text-white" />,
        targetTab: 'citizens',
      },
      {
        id: 'officers',
        label: tr(lang, 'Municipal Officers', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗಳು'),
        value: stats?.totalEmployees ?? 0,
        subText:
          (deltas?.pendingOfficerApprovals ?? 0) > 0
            ? `${deltas?.pendingOfficerApprovals} ${tr(lang, 'pending review', 'ಪರಿಶೀಲನೆ ಬಾಕಿ')}`
            : `+${deltas?.employeesToday ?? 0} ${tr(lang, 'today', 'ಇಂದು')}`,
        gradient: 'from-[#1AB353] via-[#149C46] to-[#0D853B]',
        shadow: 'shadow-[0_6px_18px_rgba(22,163,74,0.26)]',
        icon: <UserCheck className="w-7 h-7 text-white" />,
        targetTab: 'employees',
      },
      {
        id: 'offices',
        label: tr(lang, 'Municipal Offices', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳು'),
        value: stats?.totalMunicipalOffices ?? 0,
        subText: `${deltas?.activeOffices ?? stats?.totalMunicipalOffices ?? 0} ${tr(lang, 'active', 'ಸಕ್ರಿಯ')}`,
        gradient: 'from-[#9353F7] via-[#7C3AED] to-[#6325D1]',
        shadow: 'shadow-[0_6px_18px_rgba(124,58,237,0.26)]',
        icon: <Building2 className="w-7 h-7 text-white" />,
        targetTab: 'offices',
      },
      {
        id: 'departments',
        label: tr(lang, 'Departments', 'ಇಲಾಖೆಗಳು'),
        value: stats?.totalDepartments ?? 0,
        subText: `${deltas?.activeDepartments ?? stats?.totalDepartments ?? 0} ${tr(lang, 'active', 'ಸಕ್ರಿಯ')}`,
        gradient: 'from-[#FBA414] via-[#F28B09] to-[#DF7302]',
        shadow: 'shadow-[0_6px_18px_rgba(245,158,11,0.28)]',
        icon: <FolderKanban className="w-7 h-7 text-white" />,
        targetTab: 'departments',
      },
      {
        id: 'services',
        label: tr(lang, 'Available Services', 'ಲಭ್ಯವಿರುವ ಸೇವೆಗಳು'),
        value: stats?.availableServices ?? 0,
        subText: tr(lang, 'Live catalog', 'ನೇರ ಸೇವೆಗಳು'),
        gradient: 'from-[#11BAA8] via-[#0B9E96] to-[#088196]',
        shadow: 'shadow-[0_6px_18px_rgba(8,145,178,0.26)]',
        icon: <Settings className="w-7 h-7 text-white" />,
        targetTab: 'services',
      },
    ],
    [stats, deltas, lang]
  );

  const secondaryKpis = useMemo(
    () => [
      {
        id: 'appointments',
        label: tr(lang, "Today's Appointments", 'ಇಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು'),
        value: stats?.todayAppointments ?? 0,
        subText: overview?.today || tr(lang, 'Today', 'ಇಂದು'),
        iconColor: 'text-[#1675E8]',
        iconBg: 'bg-[#EBF4FF]',
        surface: 'bg-white border-[#C9DDF8] hover:border-[#1675E8]',
        subColor: 'text-[#16A34A]',
        icon: <CalendarDays className="w-6 h-6" />,
        targetTab: 'tokens',
      },
      {
        id: 'activeTokens',
        label: tr(lang, 'Active Tokens', 'ಸಕ್ರಿಯ ಟೋಕನ್‌ಗಳು'),
        value: stats?.activeTokens ?? 0,
        subText: `${deltas?.servingNow ?? 0} ${tr(lang, 'serving now', 'ಈಗ ಸೇವೆಯಲ್ಲಿ')}`,
        iconColor: 'text-[#16A34A]',
        iconBg: 'bg-[#EAFBF0]',
        surface: 'bg-white border-[#C9DDF8] hover:border-[#16A34A]',
        subColor: 'text-[#16A34A]',
        icon: <CheckCircle2 className="w-6 h-6" />,
        targetTab: 'tokens',
      },
      {
        id: 'pendingApps',
        label: tr(lang, 'Pending Applications', 'ಬಾಕಿ ಅರ್ಜಿಗಳು'),
        value: stats?.pendingApplications ?? 0,
        subText: `+${deltas?.pendingAppsToday ?? 0} ${tr(lang, 'today', 'ಇಂದು')}`,
        iconColor: 'text-[#7C3AED]',
        iconBg: 'bg-[#F3EDFF]',
        surface: 'bg-white border-[#C9DDF8] hover:border-[#7C3AED]',
        subColor: 'text-[#7C3AED]',
        icon: <Hourglass className="w-6 h-6" />,
        targetTab: 'application_assignments',
      },
      {
        id: 'completedApps',
        label: tr(lang, 'Completed Applications', 'ಪೂರ್ಣಗೊಂಡ ಅರ್ಜಿಗಳು'),
        value: stats?.completedApplications ?? 0,
        subText: `+${deltas?.completedAppsToday ?? 0} ${tr(lang, 'today', 'ಇಂದು')}`,
        iconColor: 'text-[#16A34A]',
        iconBg: 'bg-[#EAFBF0]',
        surface: 'bg-white border-[#C9DDF8] hover:border-[#16A34A]',
        subColor: 'text-[#16A34A]',
        icon: <CheckCircle2 className="w-6 h-6" />,
        targetTab: 'reports',
      },
      {
        id: 'pendingComplaints',
        label: tr(lang, 'Pending Complaints', 'ಬಾಕಿ ದೂರುಗಳು'),
        value: stats?.pendingComplaints ?? 0,
        subText: `+${deltas?.pendingComplaintsToday ?? 0} ${tr(lang, 'today', 'ಇಂದು')}`,
        iconColor: 'text-[#DC2626]',
        iconBg: 'bg-[#FEE2E2]',
        surface: 'bg-[#FFF3F3] border-[#FECACA] hover:border-[#DC2626]',
        subColor: (stats?.pendingComplaints ?? 0) > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]',
        icon: <AlertTriangle className="w-6 h-6" />,
        targetTab: 'complaints',
      },
    ],
    [stats, deltas, overview?.today, lang]
  );

  // Prepare real Donut Chart items from PostgreSQL complaint categories
  const complaintDonutItems = useMemo(() => {
    const raw = overview?.charts.complaintsByCategory || [];
    return raw.map((c, idx) => {
      const key = (c.categoryKey || c.label || 'other').toLowerCase().replace(/\s+/g, '_');
      return {
        label: translateCategory(lang, key),
        count: c.count,
        color: COMPLAINT_COLORS[key] || FALLBACK_DONUT_COLORS[idx % FALLBACK_DONUT_COLORS.length],
      };
    });
  }, [overview?.charts.complaintsByCategory, lang]);

  // Real ESP32 telemetry state
  const esp32State = useMemo(() => {
    if (!iot || iot.totalDevices === 0) {
      return {
        label: tr(lang, 'Not Registered', 'ನೋಂದಾಯಿಸಿಲ್ಲ'),
        tone: 'text-slate-700',
        cardBg: 'bg-[#F4F8FF] border-[#D4E4FA]',
        iconColor: 'text-slate-500',
        detail: tr(lang, 'Register a unit in ESP32 IoT Hardware', 'ESP32 ಘಟಕವನ್ನು ನೋಂದಾಯಿಸಿ'),
      };
    }
    if (iot.onlineCount > 0) {
      return {
        label: tr(lang, `Online (${iot.onlineCount}/${iot.totalDevices})`, `ಆನ್‌ಲೈನ್ (${iot.onlineCount}/${iot.totalDevices})`),
        tone: 'text-[#16A34A]',
        cardBg: 'bg-[#EFFCF3] border-[#BBF7D0]',
        iconColor: 'text-[#16A34A]',
        detail: `${tr(lang, 'Last Sync', 'ಕೊನೆಯ ಸಿಂಕ್')}: ${formatShortTimeIst(iot.lastSyncAt)}`,
      };
    }
    if (iot.simulatedCount > 0 && iot.offlineCount === 0) {
      return {
        label: tr(lang, `Simulating (${iot.simulatedCount})`, `ಸಿಮ್ಯುಲೇಷನ್ (${iot.simulatedCount})`),
        tone: 'text-[#0756C8]',
        cardBg: 'bg-[#EDF5FF] border-[#C5DDFC]',
        iconColor: 'text-[#1675E8]',
        detail: iot.lastSyncAt
          ? `${tr(lang, 'Last Sync', 'ಕೊನೆಯ ಸಿಂಕ್')}: ${formatShortTimeIst(iot.lastSyncAt)}`
          : tr(lang, 'Simulation mode ready', 'ಸಿಮ್ಯುಲೇಷನ್ ಮೋಡ್ ಸಿದ್ಧವಾಗಿದೆ'),
      };
    }
    return {
      label: tr(lang, `Offline (${iot.offlineCount}/${iot.totalDevices})`, `ಆಫ್‌ಲೈನ್ (${iot.offlineCount}/${iot.totalDevices})`),
      tone: 'text-[#DC2626]',
      cardBg: 'bg-[#FFF2F2] border-[#FECACA]',
      iconColor: 'text-[#DC2626]',
      detail: iot.lastSyncAt
        ? `${tr(lang, 'Last Sync', 'ಕೊನೆಯ ಸಿಂಕ್')}: ${formatShortTimeIst(iot.lastSyncAt)}`
        : tr(lang, 'No heartbeat received yet', 'ಇನ್ನೂ ಹಾರ್ಟ್‌ಬೀಟ್ ಬಂದಿಲ್ಲ'),
    };
  }, [iot, lang]);

  const alertsList = overview?.alerts || [];
  const firstAlertTargetTab = alertsList[0]?.targetTab || 'application_assignments';

  return (
    <div className="space-y-4">
      {/* SECTION 4A: STATE MUNICIPAL COMMAND OVERVIEW HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#1675E8] to-[#0756C8] text-white flex items-center justify-center shrink-0 shadow-[0_6px_16px_rgba(7,86,200,0.3)]">
            <BarChart3 className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[22px] sm:text-[26px] font-extrabold tracking-tight text-[#06265B] leading-tight">
              {tr(lang, 'State Municipal Command Overview', 'ರಾಜ್ಯ ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತ ಅವಲೋಕನ')}
            </h1>
            <p className="text-[13.5px] sm:text-[14.5px] text-[#324D75] font-semibold leading-snug mt-0.5">
              {tr(
                lang,
                'Live SQL-backed metrics across Karnataka municipal corporations',
                'ಕರ್ನಾಟಕದ ನಗರ ಪಾಲಿಕೆಗಳ ನೇರ SQL ಅಂಕಿಅಂಶಗಳು'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* IST Date & Time Chip */}
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#C5DAF7] text-[13px] font-bold text-[#06265B] font-mono tabular-nums shadow-2xs whitespace-nowrap">
            <CalendarDays className="w-4 h-4 text-[#0756C8] shrink-0" />
            <span>{clockText} IST</span>
          </div>

          {/* Refresh Live Stats Button */}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#16A34A] to-[#12893D] hover:from-[#15803D] hover:to-[#0E7434] text-white text-[13.5px] font-extrabold shadow-[0_4px_14px_rgba(22,163,74,0.3)] transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Refresh Live Stats', 'ಅಂಕಿಅಂಶ ನವೀಕರಿಸಿ')}</span>
          </button>

          {/* Live Status Pill */}
          <div
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl bg-white border border-[#C5DAF7] text-[13.5px] font-extrabold shadow-2xs whitespace-nowrap shrink-0"
            title={
              socketConnected
                ? tr(lang, 'Connected to live Socket.IO feed', 'ನೇರ Socket.IO ಸಂಪರ್ಕ ಸಕ್ರಿಯ')
                : tr(lang, 'Live Socket.IO disconnected', 'Socket.IO ಸಂಪರ್ಕ ಕಡಿತಗೊಂಡಿದೆ')
            }
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                socketConnected ? 'bg-[#16A34A]' : 'bg-[#F59E0B]'
              }`}
            />
            <span className={socketConnected ? 'text-[#15803D]' : 'text-[#B45309]'}>
              {socketConnected ? tr(lang, 'Live', 'ನೇರ') : tr(lang, 'Offline', 'ಆಫ್‌ಲೈನ್')}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION 4B: ROW 1 — FIVE PRIMARY GRADIENT SUMMARY CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {primaryKpis.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => onNavigateTab(card.targetTab)}
            className={`ka-dash-card group text-left rounded-2xl bg-gradient-to-br ${card.gradient} ${card.shadow} text-white px-4 py-4 ring-1 ring-white/25 cursor-pointer`}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/18 flex items-center justify-center shrink-0">
                {card.icon}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold text-white/95 leading-snug truncate">
                  {card.label}
                </p>
                <p className="text-[31px] font-extrabold font-mono leading-none mt-1.5 tabular-nums">
                  <AnimatedCounter value={card.value} />
                </p>
                <p className="text-[12px] font-bold text-white/90 mt-1.5 flex items-center gap-1 truncate">
                  <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{card.subText}</span>
                </p>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* SECTION 4C: ROW 2 — FIVE SECONDARY LIGHT-SURFACE SUMMARY CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {secondaryKpis.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => onNavigateTab(card.targetTab)}
            className={`ka-dash-card group text-left rounded-2xl border ${card.surface} px-4 py-3.5 shadow-[0_4px_14px_rgba(6,38,91,0.06)] cursor-pointer`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-xl ${card.iconBg} ${card.iconColor} flex items-center justify-center shrink-0`}
              >
                {card.icon}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-extrabold text-[#06265B] truncate">{card.label}</p>
                <p className="text-[28px] font-extrabold font-mono text-[#06265B] leading-tight mt-0.5 tabular-nums">
                  <AnimatedCounter value={card.value} />
                </p>
                <p className={`text-[12px] font-bold mt-0.5 flex items-center gap-1 truncate ${card.subColor}`}>
                  <TrendingUp className="w-3 h-3 shrink-0" />
                  <span className="truncate">{card.subText}</span>
                </p>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* SECTION 5: ANALYTICS ROW — 7-DAY TOKEN VOLUME TREND + CIVIC COMPLAINTS BY CATEGORY */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* A. Token Volume Trend */}
        <section className="xl:col-span-7 bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2.5">
              <TrendingUp className="w-5 h-5 text-[#FFC928] shrink-0" />
              <h2 className="text-[16.5px] sm:text-[17.5px] font-extrabold tracking-tight">
                {trendDays === 7
                  ? tr(lang, '7-Day Token Volume Trend', '7 ದಿನಗಳ ಟೋಕನ್ ಪ್ರವೃತ್ತಿ')
                  : tr(lang, `${trendDays}-Day Token Volume Trend`, `${trendDays} ದಿನಗಳ ಟೋಕನ್ ಪ್ರವೃತ್ತಿ`)}
              </h2>
            </div>
            <div className="flex items-center gap-1 bg-white/14 p-1 rounded-full">
              {([7, 14, 30] as const).map((daysOpt) => (
                <button
                  key={daysOpt}
                  type="button"
                  onClick={() => onChangeTrendDays(daysOpt)}
                  className={`px-3 py-1 rounded-full text-[12px] font-extrabold transition-colors cursor-pointer ${
                    trendDays === daysOpt
                      ? 'bg-white text-[#06265B] shadow-xs'
                      : 'text-[#DCEBFF] hover:bg-white/15'
                  }`}
                >
                  {daysOpt}D
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 flex-1">
            <AdminTokenTrendChart
              labels={(overview?.charts.dailyTrend || []).map((d) => formatTrendDateLabel(d.date))}
              totalValues={(overview?.charts.dailyTrend || []).map((d) => d.count)}
              completedValues={(overview?.charts.dailyTrend || []).map((d) => d.completed ?? 0)}
              totalLabel={tr(lang, 'Total Tokens', 'ಒಟ್ಟು ಟೋಕನ್‌ಗಳು')}
              completedLabel={tr(lang, 'Completed', 'ಪೂರ್ಣಗೊಂಡವು')}
              height={225}
            />
          </div>
        </section>

        {/* B. Civic Complaints by Category */}
        <section className="xl:col-span-5 bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2.5">
              <PieChart className="w-5 h-5 text-[#FFC928] shrink-0" />
              <h2 className="text-[16.5px] sm:text-[17.5px] font-extrabold tracking-tight">
                {tr(lang, 'Civic Complaints by Category', 'ವರ್ಗವಾರು ನಾಗರಿಕ ದೂರುಗಳು')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('complaints')}
              className="px-3.5 py-1.5 rounded-full bg-[#1675E8] hover:bg-[#2385FA] text-[12px] font-extrabold text-white inline-flex items-center gap-1 shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <span>{tr(lang, 'Manage', 'ನಿರ್ವಹಿಸಿ')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-4 flex-1 flex items-center">
            <div className="w-full">
              <AdminComplaintsDonutChart
                items={complaintDonutItems}
                emptyText={tr(
                  lang,
                  'No civic complaints recorded in PostgreSQL yet.',
                  'ಇನ್ನೂ ಯಾವುದೇ ನಾಗರಿಕ ದೂರುಗಳು ದಾಖಲಾಗಿಲ್ಲ.'
                )}
              />
            </div>
          </div>
        </section>
      </div>

      {/* SECTION 6: DEPARTMENT-WISE TOKEN VOLUME + LIVE IOT & SYSTEM STATUS */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* C. Department-Wise Token Volume */}
        <section className="xl:col-span-7 bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-[#FFC928] shrink-0" />
              <h2 className="text-[16.5px] sm:text-[17.5px] font-extrabold tracking-tight">
                {tr(lang, 'Department-Wise Token Volume', 'ಇಲಾಖಾವಾರು ಟೋಕನ್ ಸಂಖ್ಯೆ')}
              </h2>
            </div>

            {/* Real SQL Filter Controls: Municipal Office + Date Range */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={deptOfficeFilter}
                onChange={(e) => onChangeDeptOfficeFilter(e.target.value)}
                aria-label={tr(lang, 'Filter department volume by municipal office', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಪ್ರಕಾರ ಇಲಾಖಾ ಟೋಕನ್ ಫಿಲ್ಟರ್ ಮಾಡಿ')}
                className="px-3 py-1 rounded-full bg-[#1675E8] border border-white/25 text-[12px] font-bold text-white focus:outline-none focus:ring-2 focus:ring-[#FFC928] max-w-[190px] cursor-pointer"
              >
                <option value="" className="text-slate-900">
                  {tr(lang, 'All Municipal Offices', 'ಎಲ್ಲಾ ಕಚೇರಿಗಳು')}
                </option>
                {(referenceData?.offices || []).map((o) => (
                  <option key={o.id} value={o.id} className="text-slate-900">
                    {localizedName(lang, o)}
                  </option>
                ))}
              </select>

              <select
                value={deptRangeFilter}
                onChange={(e) =>
                  onChangeDeptRangeFilter(e.target.value as 'all' | 'today' | '7d' | '30d')
                }
                aria-label={tr(lang, 'Filter department volume by date range', 'ದಿನಾಂಕ ಶ್ರೇಣಿ ಪ್ರಕಾರ ಇಲಾಖಾ ಟೋಕನ್ ಫಿಲ್ಟರ್ ಮಾಡಿ')}
                className="px-3 py-1 rounded-full bg-[#1675E8] border border-white/25 text-[12px] font-bold text-white focus:outline-none focus:ring-2 focus:ring-[#FFC928] cursor-pointer"
              >
                <option value="all" className="text-slate-900">
                  {tr(lang, 'All Time', 'ಎಲ್ಲಾ ಅವಧಿ')}
                </option>
                <option value="today" className="text-slate-900">
                  {tr(lang, 'Today', 'ಇಂದು')}
                </option>
                <option value="7d" className="text-slate-900">
                  {tr(lang, 'Last 7 Days', 'ಕಳೆದ 7 ದಿನ')}
                </option>
                <option value="30d" className="text-slate-900">
                  {tr(lang, 'Last 30 Days', 'ಕಳೆದ 30 ದಿನ')}
                </option>
              </select>
            </div>
          </div>

          <div className="p-4 flex-1">
            <AdminDepartmentBarChart
              labels={(overview?.charts.byDepartment || []).map((d) => d.label)}
              values={(overview?.charts.byDepartment || []).map((d) => d.count)}
              datasetLabel={tr(lang, 'Tokens', 'ಟೋಕನ್‌ಗಳು')}
              emptyText={tr(
                lang,
                'No token records found for the selected office/date filter.',
                'ಆಯ್ಕೆಮಾಡಿದ ಫಿಲ್ಟರ್‌ಗೆ ಯಾವುದೇ ಟೋಕನ್ ದಾಖಲೆಗಳಿಲ್ಲ.'
              )}
              height={220}
            />
          </div>
        </section>

        {/* D. Live IoT & System Status */}
        <section className="xl:col-span-5 bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2.5">
              <Zap className="w-5 h-5 text-[#FFC928] shrink-0" />
              <h2 className="text-[16.5px] sm:text-[17.5px] font-extrabold tracking-tight">
                {tr(lang, 'Live IoT & System Status', 'ನೇರ IoT ಮತ್ತು ವ್ಯವಸ್ಥೆ ಸ್ಥಿತಿ')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('iot')}
              className="px-3.5 py-1.5 rounded-full bg-[#1675E8] hover:bg-[#2385FA] text-[12px] font-extrabold text-white inline-flex items-center gap-1 shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <span>{tr(lang, 'ESP32 Console', 'ESP32 ಕನ್ಸೋಲ್')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-4 flex-1 flex flex-col justify-center gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. ESP32 Connection Status */}
              <div className={`rounded-xl border p-3.5 ${esp32State.cardBg}`}>
                <div className="flex items-start gap-2.5">
                  {iot && iot.offlineCount > 0 && iot.onlineCount === 0 && iot.simulatedCount === 0 ? (
                    <WifiOff className={`w-6 h-6 mt-0.5 shrink-0 ${esp32State.iconColor}`} />
                  ) : (
                    <Wifi className={`w-6 h-6 mt-0.5 shrink-0 ${esp32State.iconColor}`} />
                  )}
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-extrabold text-[#06265B]">
                      {tr(lang, 'ESP32 Status', 'ESP32 ಸ್ಥಿತಿ')}
                    </p>
                    <p className={`text-[15px] font-extrabold mt-0.5 ${esp32State.tone}`}>
                      {esp32State.label}
                    </p>
                    <p className="text-[11.5px] text-slate-700 font-mono font-semibold tabular-nums mt-0.5 truncate">
                      {esp32State.detail}
                    </p>
                  </div>
                </div>
              </div>

              {/* 2. Real Socket.IO Status */}
              <div
                className={`rounded-xl border p-3.5 ${
                  socketConnected
                    ? 'bg-[#EFFCF3] border-[#BBF7D0]'
                    : 'bg-[#FFFBEB] border-[#FDE68A]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2
                    className={`w-6 h-6 mt-0.5 shrink-0 ${
                      socketConnected ? 'text-[#16A34A]' : 'text-[#D97706]'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-extrabold text-[#06265B]">Socket.IO</p>
                    <p
                      className={`text-[15px] font-extrabold mt-0.5 ${
                        socketConnected ? 'text-[#16A34A]' : 'text-[#B45309]'
                      }`}
                    >
                      {socketConnected
                        ? tr(lang, 'Connected', 'ಸಂಪರ್ಕಿತ')
                        : tr(lang, 'Disconnected', 'ಸಂಪರ್ಕ ಕಡಿತ')}
                    </p>
                    <p className="text-[11.5px] text-slate-700 font-semibold mt-0.5">
                      {socketConnected
                        ? tr(lang, 'Real-time Updates', 'ನೇರ ನವೀಕರಣಗಳು')
                        : tr(lang, 'Attempting reconnect', 'ಮರುಸಂಪರ್ಕ ಪ್ರಯತ್ನ')}
                    </p>
                  </div>
                </div>
              </div>

              {/* 3. Waiting-Hall Display Status */}
              <button
                type="button"
                onClick={onOpenLiveDisplay}
                className="text-left rounded-xl border bg-[#EDF5FF] border-[#C5DDFC] hover:border-[#1675E8] p-3.5 transition-colors cursor-pointer"
              >
                <div className="flex items-start gap-2.5">
                  <Tv className="w-6 h-6 mt-0.5 shrink-0 text-[#0756C8]" />
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-extrabold text-[#06265B]">
                      {tr(lang, 'Waiting-Hall Display', 'ನಿರೀಕ್ಷಣಾ ಸಭಾಂಗಣ ಪರದೆ')}
                    </p>
                    <p className="text-[15px] font-extrabold text-[#0756C8] mt-0.5">
                      {(iot?.activeServingCount ?? 0) > 0
                        ? tr(lang, 'Active', 'ಸಕ್ರಿಯ')
                        : tr(lang, 'Standby', 'ಸಿದ್ಧ')}
                    </p>
                    <p className="text-[11.5px] text-slate-700 font-semibold mt-0.5 tabular-nums">
                      {(iot?.activeServingCount ?? 0) > 0
                        ? `${iot?.activeServingCount} ${tr(lang, 'token(s) serving', 'ಸೇವೆಯಲ್ಲಿವೆ')}`
                        : tr(lang, 'No Active Token', 'ಸಕ್ರಿಯ ಟೋಕನ್ ಇಲ್ಲ')}
                    </p>
                  </div>
                </div>
              </button>

              {/* 4. Speaker & Active Counters */}
              <button
                type="button"
                onClick={() => onNavigateTab('smart_counters')}
                className="text-left rounded-xl border bg-[#EDF7FF] border-[#BAE0FF] hover:border-[#0891B2] p-3.5 transition-colors cursor-pointer"
              >
                <div className="flex items-start gap-2.5">
                  <Volume2 className="w-6 h-6 mt-0.5 shrink-0 text-[#0756C8]" />
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-extrabold text-[#06265B]">
                      {tr(lang, 'Speaker & Counters', 'ಸ್ಪೀಕರ್ ಮತ್ತು ಕೌಂಟರ್‌ಗಳು')}
                    </p>
                    <p className="text-[15px] font-extrabold text-[#0756C8] mt-0.5">
                      {socketConnected
                        ? tr(lang, 'Ready', 'ಸಿದ್ಧವಾಗಿದೆ')
                        : tr(lang, 'Offline', 'ಆಫ್‌ಲೈನ್')}
                    </p>
                    <p className="text-[11.5px] text-slate-700 font-semibold mt-0.5 tabular-nums">
                      {iot?.activeCountersCount ?? 0}{' '}
                      {tr(lang, 'active counter(s)', 'ಸಕ್ರಿಯ ಕೌಂಟರ್‌ಗಳು')}
                    </p>
                  </div>
                </div>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* SECTION 7: ADMINISTRATIVE MANAGEMENT SECTION — 3 CARDS IN ONE ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-[1fr_1.45fr_1.05fr] gap-4 items-stretch">
        {/* 1. LEFT CARD (PURPLE HEADER): Pending Actions & System Alerts */}
        <section className="bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#A78BFA] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#7C3AED] to-[#6D28D9] px-4 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4.5 h-4.5 text-white shrink-0" />
              <h2 className="text-[15px] font-extrabold tracking-tight truncate">
                {tr(lang, 'Pending Actions & System Alerts', 'ಬಾಕಿ ಕ್ರಿಯೆಗಳು ಮತ್ತು ಎಚ್ಚರಿಕೆಗಳು')}
              </h2>
              <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#DC2626] text-white text-[11px] font-mono font-extrabold flex items-center justify-center tabular-nums shrink-0">
                {alertsList.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab(firstAlertTargetTab)}
              className="px-2.5 py-1 rounded-full bg-white/18 hover:bg-white/28 text-[11.5px] font-extrabold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="p-3.5 flex-1 space-y-2.5">
            {alertsList.length === 0 ? (
              <div className="py-7 text-center">
                <CheckCircle2 className="w-8 h-8 text-[#16A34A] mx-auto mb-2" />
                <p className="text-[13px] font-extrabold text-[#06265B]">
                  {tr(lang, 'All Municipal Operations Nominal', 'ಎಲ್ಲಾ ಕಾರ್ಯಾಚರಣೆಗಳು ಸಹಜವಾಗಿವೆ')}
                </p>
                <p className="text-[12px] text-slate-600 mt-1">
                  {tr(
                    lang,
                    'No pending approvals or critical alerts.',
                    'ಯಾವುದೇ ಬಾಕಿ ಅನುಮೋದನೆಗಳು ಅಥವಾ ಎಚ್ಚರಿಕೆಗಳಿಲ್ಲ.'
                  )}
                </p>
              </div>
            ) : (
              alertsList.slice(0, 4).map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => onNavigateTab(al.targetTab)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center gap-3 cursor-pointer ${
                    al.severity === 'critical'
                      ? 'bg-[#FFF3F3] border-[#FECACA] hover:border-[#DC2626]'
                      : al.severity === 'warning'
                      ? 'bg-[#FFFBEB] border-[#FDE68A] hover:border-[#F59E0B]'
                      : 'bg-[#EFF6FF] border-[#BFDBFE] hover:border-[#1675E8]'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-white font-extrabold text-sm ${
                      al.severity === 'critical'
                        ? 'bg-[#DC2626]'
                        : al.severity === 'warning'
                        ? 'bg-[#F59E0B]'
                        : 'bg-[#1675E8]'
                    }`}
                  >
                    !
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-extrabold text-[#06265B] leading-snug">
                      {al.title}
                    </p>
                    <p className="text-[12px] text-slate-600 font-medium mt-0.5 leading-snug">
                      {al.detail}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#06265B] shrink-0" />
                </button>
              ))
            )}
          </div>
        </section>

        {/* 2. CENTRE CARD (ROYAL BLUE HEADER): Municipal Office Performance */}
        <section className="bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#60A5FA] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#0756C8] to-[#1675E8] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Trophy className="w-4.5 h-4.5 text-[#FFC928] shrink-0" />
              <h2 className="text-[15px] font-extrabold tracking-tight truncate">
                {perfTab === 'offices'
                  ? tr(lang, 'Municipal Office Performance', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಕಾರ್ಯಕ್ಷಮತೆ')
                  : tr(lang, 'Department Performance', 'ಇಲಾಖಾ ಕಾರ್ಯಕ್ಷಮತೆ')}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center bg-white/18 p-0.5 rounded-full">
                <button
                  type="button"
                  onClick={() => setPerfTab('offices')}
                  className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-extrabold transition-colors cursor-pointer ${
                    perfTab === 'offices'
                      ? 'bg-white text-[#0756C8] shadow-xs'
                      : 'text-[#DCEBFF] hover:text-white'
                  }`}
                >
                  {tr(lang, 'Offices', 'ಕಚೇರಿಗಳು')}
                </button>
                <button
                  type="button"
                  onClick={() => setPerfTab('departments')}
                  className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-extrabold transition-colors cursor-pointer ${
                    perfTab === 'departments'
                      ? 'bg-white text-[#0756C8] shadow-xs'
                      : 'text-[#DCEBFF] hover:text-white'
                  }`}
                >
                  {tr(lang, 'Departments', 'ಇಲಾಖೆಗಳು')}
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab(perfTab === 'offices' ? 'offices' : 'departments')}
                className="px-2.5 py-1 rounded-full bg-white/18 hover:bg-white/28 text-[11.5px] font-extrabold text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            {perfTab === 'offices' ? (
              <table className="w-full text-left text-[12.5px]">
                <thead className="border-b border-[#DCE8FA] text-[#06265B] bg-[#F5F9FF]">
                  <tr>
                    <th className="py-2.5 px-3.5 font-extrabold">
                      {tr(lang, 'Municipal Office', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')}
                    </th>
                    <th className="py-2.5 px-2 font-extrabold text-center">
                      {tr(lang, 'Total', 'ಒಟ್ಟು')}
                    </th>
                    <th className="py-2.5 px-2 font-extrabold text-center">
                      {tr(lang, 'Completed', 'ಪೂರ್ಣ')}
                    </th>
                    <th className="py-2.5 px-2 font-extrabold text-center">
                      {tr(lang, 'Active', 'ಸಕ್ರಿಯ')}
                    </th>
                    <th className="py-2.5 px-3 font-extrabold text-right">
                      {tr(lang, 'Completion', 'ಪೂರ್ಣ ದರ')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(overview?.officePerformance || []).slice(0, 5).map((off) => (
                    <tr key={off.officeId} className="hover:bg-[#F4F8FF] transition-colors">
                      <td className="py-2.5 px-3.5">
                        <p className="font-extrabold text-[#06265B] leading-snug truncate max-w-[195px]">
                          {off.officeName}
                        </p>
                        <p className="text-[11px] font-mono font-semibold text-slate-500">
                          ({off.officeCode})
                        </p>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-extrabold text-[#06265B] tabular-nums">
                        {off.totalTokens}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-extrabold text-[#06265B] tabular-nums">
                        {off.completedTokens}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-extrabold text-[#0756C8] tabular-nums">
                        {off.activeTokens}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[#06265B] tabular-nums">
                        {off.completionRate}%
                      </td>
                    </tr>
                  ))}
                  {(overview?.officePerformance || []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500 font-semibold">
                        {tr(lang, 'No office records available.', 'ಯಾವುದೇ ಕಚೇರಿ ದಾಖಲೆಗಳಿಲ್ಲ.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-[12.5px]">
                <thead className="border-b border-[#DCE8FA] text-[#06265B] bg-[#F5F9FF]">
                  <tr>
                    <th className="py-2.5 px-3.5 font-extrabold">
                      {tr(lang, 'Department', 'ಇಲಾಖೆ')}
                    </th>
                    <th className="py-2.5 px-2 font-extrabold text-center">
                      {tr(lang, 'Total', 'ಒಟ್ಟು')}
                    </th>
                    <th className="py-2.5 px-2 font-extrabold text-center">
                      {tr(lang, 'Completed', 'ಪೂರ್ಣ')}
                    </th>
                    <th className="py-2.5 px-2 font-extrabold text-center">
                      {tr(lang, 'Active', 'ಸಕ್ರಿಯ')}
                    </th>
                    <th className="py-2.5 px-3 font-extrabold text-right">
                      {tr(lang, 'Completion', 'ಪೂರ್ಣ ದರ')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(overview?.departmentPerformance || []).slice(0, 5).map((dept) => (
                    <tr key={dept.departmentId} className="hover:bg-[#F4F8FF] transition-colors">
                      <td className="py-2.5 px-3.5">
                        <p className="font-extrabold text-[#06265B] truncate max-w-[195px]">
                          {dept.label}
                        </p>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-extrabold text-[#06265B] tabular-nums">
                        {dept.total}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-extrabold text-[#06265B] tabular-nums">
                        {dept.completed}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-extrabold text-[#0756C8] tabular-nums">
                        {dept.active}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[#06265B] tabular-nums">
                        {dept.completionRate}%
                      </td>
                    </tr>
                  ))}
                  {(overview?.departmentPerformance || []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500 font-semibold">
                        {tr(lang, 'No department performance records available.', 'ಯಾವುದೇ ಇಲಾಖಾ ದಾಖಲೆಗಳಿಲ್ಲ.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* 3. RIGHT CARD (GREEN HEADER): Recent Administrative Activities */}
        <section className="lg:col-span-2 xl:col-span-1 bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#4ADE80] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden flex flex-col transition-colors">
          <div className="bg-gradient-to-r from-[#16A34A] to-[#15803D] px-4 py-3 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <ClipboardList className="w-4.5 h-4.5 text-white shrink-0" />
              <h2 className="text-[15px] font-extrabold tracking-tight truncate">
                {tr(lang, 'Recent Administrative Activities', 'ಇತ್ತೀಚಿನ ಆಡಳಿತ ಚಟುವಟಿಕೆಗಳು')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('settings')}
              className="px-2.5 py-1 rounded-full bg-white/18 hover:bg-white/28 text-[11.5px] font-extrabold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{tr(lang, 'View All', 'ಎಲ್ಲಾ')}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {(overview?.recentActivities || []).length === 0 ? (
              <div className="p-6 text-center">
                <Activity className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <p className="text-[13px] font-semibold text-slate-500">
                  {tr(lang, 'No administrative audit records yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಆಡಿಟ್ ದಾಖಲೆಗಳಿಲ್ಲ.')}
                </p>
              </div>
            ) : (
              (overview?.recentActivities || []).slice(0, 5).map((act) => (
                <div
                  key={act.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-2.5 hover:bg-[#F4FBF6] transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#1675E8] mt-1.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-extrabold text-[#06265B] uppercase tracking-tight truncate">
                        {act.action.replace(/_/g, ' ')}
                      </p>
                      <p className="text-[11.5px] text-slate-600 font-semibold truncate mt-0.5">
                        {act.actorName || tr(lang, 'System', 'ವ್ಯವಸ್ಥೆ')} - {act.entityType}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-[#334E73] tabular-nums shrink-0 text-right">
                    {formatIstDateTime(act.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* SECTION 8 (MUST INCLUDE): RECENT TOKEN TRANSACTIONS — FULL-WIDTH TABLE */}
      <section className="bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] overflow-hidden transition-colors">
        <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-2.5">
            <Ticket className="w-5 h-5 text-[#FFC928] shrink-0" />
            <h2 className="text-[16.5px] sm:text-[17.5px] font-extrabold tracking-tight">
              {tr(lang, 'Recent Token Transactions', 'ಇತ್ತೀಚಿನ ಟೋಕನ್ ವಹಿವಾಟುಗಳು')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('tokens')}
            className="px-3.5 py-1.5 rounded-full bg-[#1675E8] hover:bg-[#2385FA] text-[12px] font-extrabold text-white inline-flex items-center gap-1 shadow-xs transition-colors cursor-pointer shrink-0"
          >
            <span>{tr(lang, 'Token Queue', 'ಟೋಕನ್ ನಿರ್ವಹಣೆ')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px]">
            <thead className="border-b border-[#DCE8FA] bg-[#F5F9FF] text-[#06265B]">
              <tr>
                <th className="py-3 px-4 sm:px-5 font-extrabold">
                  {tr(lang, 'Token Number', 'ಟೋಕನ್ ಸಂಖ್ಯೆ')}
                </th>
                <th className="py-3 px-4 font-extrabold">
                  {tr(lang, 'Queue Status', 'ಸರತಿ ಸ್ಥಿತಿ')}
                </th>
                <th className="py-3 px-4 font-extrabold">
                  {tr(lang, 'Municipal Office', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')}
                </th>
                <th className="py-3 px-4 font-extrabold">
                  {tr(lang, 'Transaction Date & Time', 'ವಹಿವಾಟು ದಿನಾಂಕ ಮತ್ತು ಸಮಯ')}
                </th>
                <th className="py-3 px-4 sm:px-5 font-extrabold text-right">
                  {tr(lang, 'Token Queue', 'ಟೋಕನ್ ಸರತಿ')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(overview?.recentTransactions || []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-7 text-center text-slate-500 font-semibold">
                    {tr(lang, 'No queue transactions recorded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಟೋಕನ್ ವಹಿವಾಟುಗಳಿಲ್ಲ.')}
                  </td>
                </tr>
              ) : (
                (overview?.recentTransactions || []).map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#F4F8FF] transition-colors">
                    <td className="py-3 px-4 sm:px-5 font-mono font-extrabold text-[#06265B] whitespace-nowrap">
                      {tx.tokenNumber}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`font-extrabold ${getQueueStatusColor(tx.toStatus)}`}>
                        {translateStatus(lang, tx.toStatus)}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold text-[#0F294A]">
                      <span>{tx.officeName}</span>
                      {tx.counterNumber ? (
                        <span className="ml-1.5 text-[12px] font-semibold text-slate-500">
                          · {tx.counterNumber}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#1E3A5F] tabular-nums whitespace-nowrap">
                      {formatIstDateTime(tx.createdAt)}
                    </td>
                    <td className="py-3 px-4 sm:px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigateTab('tokens')}
                        className="inline-flex items-center gap-1 text-[13px] font-extrabold text-[#0756C8] hover:text-[#06265B] hover:underline cursor-pointer"
                      >
                        <span>{tr(lang, 'View Queue', 'ಸರತಿ ನೋಡಿ')}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
