import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Cpu,
  FileText,
  HelpCircle,
  Home,
  Leaf,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Trophy,
  UserCircle2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { tr } from '../i18n/translations.ts';
import { localizeNotification } from '../i18n/notificationLocalization.ts';
import { formatIstDateTime } from '../lib/api.ts';
import { KarnatakaEmblem } from './Emblem.tsx';
import { PageBackBar } from './PortalBackButton.tsx';
import type { OfficerNotificationItem } from './officerTypes.ts';
import vidhanaSoudhaImg from '../assets/images/vidhana_soudha_hero_1796813470348.jpg';

export type OfficerNavTabId =
  | 'queue'
  | 'applications'
  | 'complaints'
  | 'rewards'
  | 'holidays'
  | 'iot'
  | 'reports'
  | 'smart_tools';

export type OfficerQueueFocusMode = 'dashboard' | 'counter' | 'sms';

interface OfficerPortalShellProps {
  activeTab: OfficerNavTabId;
  queueFocusMode?: OfficerQueueFocusMode;
  onSelectTab: (tab: OfficerNavTabId, focusMode?: OfficerQueueFocusMode) => void;
  onOpenLiveDisplay: () => void;
  officerName: string;
  employeeCode: string;
  officeSubtitle?: string;
  isOnline: boolean;
  unreadCount: number;
  notifications: OfficerNotificationItem[];
  onMarkAllNotificationsRead: () => void;
  badges?: Partial<Record<OfficerNavTabId, number>>;
  canGoBack?: boolean;
  onGoBack?: () => void;
  currentPageLabel?: string;
  previousPageLabel?: string | null;
  children: React.ReactNode;
}

type TopNavKey =
  | 'dashboard'
  | 'counter_queue'
  | 'applications'
  | 'complaints'
  | 'rewards'
  | 'reports'
  | 'iot'
  | 'settings'
  | 'help';

type SidebarKey =
  | 'dashboard'
  | 'queue_mgmt'
  | 'rewards'
  | 'verification'
  | 'holidays'
  | 'reports'
  | 'iot'
  | 'sms'
  | 'office_mgmt'
  | 'help';

export const OfficerPortalShell: React.FC<OfficerPortalShellProps> = ({
  activeTab,
  queueFocusMode: controlledFocusMode,
  onSelectTab,
  onOpenLiveDisplay,
  officerName,
  employeeCode,
  officeSubtitle,
  isOnline,
  unreadCount,
  notifications,
  onMarkAllNotificationsRead,
  badges = {},
  canGoBack = false,
  onGoBack,
  currentPageLabel,
  previousPageLabel,
  children,
}) => {
  const { user, lang, setLang, logout, referenceData } = useAuth();
  const isOfficerOnly = user?.role === 'employee';
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [heritageImgFailed, setHeritageImgFailed] = useState(false);
  const [internalFocusMode, setInternalFocusMode] = useState<OfficerQueueFocusMode>('dashboard');
  const queueFocusMode = controlledFocusMode ?? internalFocusMode;
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    if (notifOpen) {
      document.addEventListener('mousedown', onDocClick);
      document.addEventListener('keydown', onKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notifOpen]);

  const scrollToElementById = (elementId: string) => {
    setTimeout(() => {
      const el = document.getElementById(elementId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
  };

  const handleSelectTabAndScroll = (
    tab: OfficerNavTabId,
    focusMode: OfficerQueueFocusMode = 'dashboard',
    scrollId?: string
  ) => {
    setInternalFocusMode(focusMode);
    onSelectTab(tab, focusMode);
    setMobileDrawerOpen(false);
    if (scrollId) {
      scrollToElementById(scrollId);
    } else if (tab === 'queue' && focusMode === 'dashboard') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activeTopKey: TopNavKey =
    activeTab === 'queue'
      ? queueFocusMode === 'counter'
        ? 'counter_queue'
        : 'dashboard'
      : activeTab === 'applications'
      ? 'applications'
      : activeTab === 'complaints'
      ? 'complaints'
      : activeTab === 'rewards'
      ? 'rewards'
      : activeTab === 'reports'
      ? 'reports'
      : activeTab === 'iot'
      ? 'iot'
      : 'settings';

  const activeSidebarKey: SidebarKey =
    activeTab === 'queue'
      ? queueFocusMode === 'counter'
        ? 'queue_mgmt'
        : queueFocusMode === 'sms'
        ? 'sms'
        : 'dashboard'
      : activeTab === 'rewards'
      ? 'rewards'
      : activeTab === 'applications' || activeTab === 'complaints'
      ? 'verification'
      : activeTab === 'holidays'
      ? 'holidays'
      : activeTab === 'reports'
      ? 'reports'
      : activeTab === 'iot'
      ? 'iot'
      : 'help';

  // Section 2: Top Navigation — EXACTLY these 8 items
  const topNavItems: Array<{
    key: TopNavKey;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      key: 'dashboard',
      label: tr(lang, 'Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್'),
      icon: <Home className="w-4 h-4 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('queue', 'dashboard'),
    },
    {
      key: 'counter_queue',
      label: tr(lang, 'Counter Queue', 'ಕೌಂಟರ್ ಸರತಿ'),
      icon: <Briefcase className="w-4 h-4 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('queue', 'counter', 'officer-counter-queue-desk'),
    },
    {
      key: 'applications',
      label: tr(lang, 'Applications', 'ಅರ್ಜಿಗಳು'),
      icon: <FileText className="w-4 h-4 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('applications'),
    },
    {
      key: 'complaints',
      label: tr(lang, 'Complaints', 'ದೂರುಗಳು'),
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('complaints'),
    },
    ...(isOfficerOnly
      ? [
          {
            key: 'rewards' as TopNavKey,
            label: tr(lang, 'Rewards', 'ಬಹುಮಾನಗಳು'),
            icon: <Trophy className="w-4 h-4 shrink-0" />,
            onClick: () => handleSelectTabAndScroll('rewards'),
          },
        ]
      : []),
    {
      key: 'reports',
      label: tr(lang, 'Reports', 'ವರದಿಗಳು'),
      icon: <BarChart3 className="w-4 h-4 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('reports'),
    },
    {
      key: 'iot',
      label: tr(lang, 'IoT Control', 'IoT ನಿಯಂತ್ರಣ'),
      icon: <Wifi className="w-4 h-4 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('iot'),
    },
    {
      key: 'settings',
      label: tr(lang, 'Settings', 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು'),
      icon: <Settings className="w-4 h-4 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('smart_tools'),
    },
    {
      key: 'help',
      label: tr(lang, 'Help', 'ಸಹಾಯ'),
      icon: <HelpCircle className="w-4 h-4 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('smart_tools'),
    },
  ];

  // Section 3: Left Sidebar — EXACTLY these 8 items, each displayed ONLY ONCE
  const sidebarItems: Array<{
    key: SidebarKey;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    onClick: () => void;
  }> = [
    {
      key: 'dashboard',
      label: tr(lang, 'Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್'),
      icon: <Home className="w-4.5 h-4.5 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('queue', 'dashboard'),
    },
    {
      key: 'queue_mgmt',
      label: tr(lang, 'Queue Management', 'ಸರತಿ ನಿರ್ವಹಣೆ'),
      icon: <Users className="w-4.5 h-4.5 shrink-0" />,
      badge: badges.queue,
      onClick: () => handleSelectTabAndScroll('queue', 'counter', 'officer-counter-queue-desk'),
    },
    ...(isOfficerOnly
      ? [
          {
            key: 'rewards' as SidebarKey,
            label: tr(lang, 'Rewards', 'ಬಹುಮಾನಗಳು'),
            icon: <Trophy className="w-4.5 h-4.5 shrink-0" />,
            badge: badges.rewards,
            onClick: () => handleSelectTabAndScroll('rewards'),
          },
        ]
      : []),
    {
      key: 'verification',
      label: tr(lang, 'Verification', 'ಪರಿಶೀಲನೆ'),
      icon: <CheckCircle2 className="w-4.5 h-4.5 shrink-0" />,
      badge: (badges.applications ?? 0) + (badges.complaints ?? 0),
      onClick: () => handleSelectTabAndScroll('applications'),
    },
    {
      key: 'holidays',
      label: tr(lang, 'Public Holidays', 'ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳು'),
      icon: <CalendarDays className="w-4.5 h-4.5 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('holidays'),
    },
    {
      key: 'reports',
      label: tr(lang, 'Reports & Analytics', 'ವರದಿಗಳು ಮತ್ತು ವಿಶ್ಲೇಷಣೆ'),
      icon: <BarChart3 className="w-4.5 h-4.5 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('reports'),
    },
    {
      key: 'iot',
      label: tr(lang, 'IoT Control', 'IoT ನಿಯಂತ್ರಣ'),
      icon: <Cpu className="w-4.5 h-4.5 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('iot'),
    },
    {
      key: 'sms',
      label: tr(lang, 'SMS Alerts', 'SMS ಎಚ್ಚರಿಕೆಗಳು'),
      icon: <MessageSquare className="w-4.5 h-4.5 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('queue', 'sms', 'officer-sms-alert-card'),
    },
    {
      key: 'office_mgmt',
      label: tr(lang, 'Office Management', 'ಕಚೇರಿ ನಿರ್ವಹಣೆ'),
      icon: <ClipboardList className="w-4.5 h-4.5 shrink-0" />,
      onClick: () => {
        setMobileDrawerOpen(false);
        onOpenLiveDisplay();
      },
    },
    {
      key: 'help',
      label: tr(lang, 'Help & Support', 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ'),
      icon: <HelpCircle className="w-4.5 h-4.5 shrink-0" />,
      onClick: () => handleSelectTabAndScroll('smart_tools'),
    },
  ];

  const renderSidebarItem = (item: (typeof sidebarItems)[number]) => {
    const isActive = activeSidebarKey === item.key;
    return (
      <button
        key={item.key}
        type="button"
        onClick={item.onClick}
        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[42px] rounded-xl text-left text-[14.5px] font-bold transition-all cursor-pointer ${
          isActive
            ? 'bg-gradient-to-r from-[#FFC928] to-[#F3B718] text-[#06265B] font-extrabold shadow-[0_6px_16px_rgba(255,201,40,0.34)]'
            : 'text-[#E3EEFF] hover:bg-white/12 hover:text-white'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <span className={isActive ? 'text-[#06265B] shrink-0' : 'text-[#8EC0FF] shrink-0'}>
            {item.icon}
          </span>
          <span className="truncate">{item.label}</span>
        </span>
        {typeof item.badge === 'number' && item.badge > 0 && (
          <span
            className={`min-w-[20px] h-[20px] px-1.5 rounded-full text-[11px] font-extrabold tabular-nums flex items-center justify-center shrink-0 ${
              isActive ? 'bg-[#06265B] text-[#FFC928]' : 'bg-[#DC2626] text-white'
            }`}
          >
            {item.badge > 99 ? '99+' : item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="ka-dashboard min-h-screen flex flex-col bg-[#EAF3FF] text-slate-900">
      {/* SECTION 1 & 2: KARNATAKA GOVERNMENT HEADER + TOP NAVIGATION BAR */}
      <header className="sticky top-0 z-40 shadow-[0_8px_24px_rgba(6,38,91,0.32)]">
        {/* ROW 1: PREMIUM GOVERNMENT BANNER HEADER */}
        <div className="relative bg-gradient-to-r from-[#06265B] via-[#0B469E] to-[#06265B] text-white">
          {/* Architectural Vidhana Soudha Photo Backdrop */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            {!heritageImgFailed && (
              <div className="absolute inset-y-0 right-[22%] w-[36%] hidden xl:block overflow-hidden">
                <img
                  src={vidhanaSoudhaImg}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setHeritageImgFailed(true)}
                  className="w-full h-full object-cover object-[center_42%] opacity-70"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#083B8A] via-transparent to-[#07347C]" />
                <div className="absolute inset-0 bg-gradient-to-b from-[#07347C]/20 via-transparent to-[#06265B]/45" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#06265B]/95 via-[#0756C8]/30 to-[#06265B]/95" />
          </div>

          <div className="relative z-20 max-w-[1760px] mx-auto px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3">
            {/* LEFT: Mobile Trigger + Emblem + Gov of Karnataka + Divider + KA Municipal Queue */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="lg:hidden p-2 rounded-xl text-blue-100 hover:bg-white/15 cursor-pointer shrink-0"
                aria-label={tr(lang, 'Open navigation menu', 'ನ್ಯಾವಿಗೇಷನ್ ಮೆನು ತೆರೆಯಿರಿ')}
              >
                <Menu className="w-5 h-5" />
              </button>

              <KarnatakaEmblem className="w-11 h-11 sm:w-[50px] sm:h-[50px] shrink-0 drop-shadow-md" />

              <div className="min-w-0">
                <p className="text-[14.5px] sm:text-[16.5px] font-extrabold text-white leading-tight truncate">
                  {tr(lang, 'Government of Karnataka', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ')}
                </p>
                <p className="text-[12px] sm:text-[13px] text-[#CFE4FF] font-semibold leading-tight truncate mt-0.5">
                  {tr(lang, 'Directorate of Municipal Administration', 'ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ')}
                </p>
              </div>

              <div className="hidden md:block h-10 w-[1.5px] bg-white/35 mx-1 shrink-0" aria-hidden="true" />

              <div className="hidden md:flex flex-col min-w-0">
                <span className="text-xl lg:text-[24px] xl:text-[26px] font-extrabold tracking-tight text-white leading-none whitespace-nowrap">
                  {tr(lang, 'KA Municipal Queue', 'ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ')}
                </span>
                <span className="text-[12px] lg:text-[13.5px] font-extrabold text-[#FFC928] leading-tight mt-1 whitespace-nowrap">
                  {tr(lang, 'Digital Queue Automation System', 'ಡಿಜಿಟಲ್ ಸರತಿ ಸ್ವಯಂಚಾಲಿತ ವ್ಯವಸ್ಥೆ')}
                </span>
              </div>
            </div>

            {/* RIGHT: Officer Profile Pill + Notifications + Kannada/EN Switcher + Gold Sign Out */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {/* Frosted Officer Profile + Language + Sign Out Capsule */}
              <div className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3 py-1.5 rounded-2xl bg-[#041B45]/85 border border-white/20 shadow-md">
                {/* Officer Profile & Online Status */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative w-9 h-9 rounded-full bg-gradient-to-br from-[#2B8BFF] to-[#0756C8] text-white flex items-center justify-center shrink-0 ring-2 ring-white/35">
                    <UserCircle2 className="w-6 h-6" />
                  </div>
                  <div className="hidden sm:block text-left leading-tight max-w-[155px]">
                    <p className="text-[13.5px] font-extrabold text-white truncate">{officerName}</p>
                    <p
                      className="text-[11px] font-mono font-bold text-[#CFE4FF] truncate"
                      title={officeSubtitle || employeeCode}
                    >
                      {employeeCode}
                    </p>
                    <div className="flex items-center gap-1 mt-0.5">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isOnline ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'
                        }`}
                      />
                      <span
                        className={`text-[10.5px] font-bold ${
                          isOnline ? 'text-[#4ADE80]' : 'text-[#FDE047]'
                        }`}
                      >
                        {isOnline ? tr(lang, 'Online', 'ಆನ್‌ಲೈನ್') : tr(lang, 'Syncing', 'ಸಿಂಕ್')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Notifications Bell (preserves existing officer alerts dropdown cleanly) */}
                <div className="relative" ref={notifRef}>
                  <button
                    type="button"
                    onClick={() => setNotifOpen((prev) => !prev)}
                    className="relative p-1.5 rounded-lg text-[#CFE4FF] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
                    aria-label={tr(lang, 'Officer Notifications', 'ಅಧಿಕಾರಿ ಅಧಿಸೂಚನೆಗಳು')}
                  >
                    <Bell className="w-4.5 h-4.5" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-xs">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 top-full mt-3 w-80 sm:w-96 max-w-[calc(100vw-1.5rem)] bg-white text-slate-900 rounded-2xl border border-[#C5DAF7] shadow-2xl z-[75] overflow-hidden">
                      <div className="px-4 py-3 bg-gradient-to-r from-[#06265B] to-[#0756C8] text-white flex items-center justify-between gap-2">
                        <span className="text-[13px] font-extrabold">
                          {tr(lang, 'Officer Notifications', 'ಅಧಿಕಾರಿ ಅಧಿಸೂಚನೆಗಳು')} ({unreadCount})
                        </span>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onMarkAllNotificationsRead();
                              setNotifOpen(false);
                            }}
                            className="text-[11.5px] font-extrabold text-[#FFC928] hover:underline cursor-pointer"
                          >
                            {tr(lang, 'Mark All Read', 'ಎಲ್ಲಾ ಓದಲಾಗಿದೆ')}
                          </button>
                        )}
                      </div>
                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                        {notifications.length === 0 ? (
                          <p className="p-5 text-center text-[12.5px] font-semibold text-slate-500">
                            {tr(lang, 'No notifications yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ.')}
                          </p>
                        ) : (
                          notifications.slice(0, 10).map((n) => {
                            const localized = localizeNotification(lang, n, referenceData);
                            return (
                              <div
                                key={n.id}
                                className={`px-4 py-3 text-[12.5px] ${n.isRead ? 'bg-white' : 'bg-blue-50/55'}`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="font-extrabold text-[#06265B]">{localized.title}</p>
                                  {!n.isRead && (
                                    <span className="w-2 h-2 rounded-full bg-[#1675E8] mt-1 shrink-0" />
                                  )}
                                </div>
                                <p className="text-slate-600 mt-0.5 line-clamp-2">{localized.message}</p>
                                <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px]">
                                  <span className="font-semibold text-[#0756C8]">
                                    {localized.typeLabel} ·{' '}
                                    {n.isRead ? tr(lang, 'Read', 'ಓದಲಾಗಿದೆ') : tr(lang, 'Unread', 'ಓದಿಲ್ಲ')}
                                  </span>
                                  <span className="font-mono text-slate-400 tabular-nums">
                                    {formatIstDateTime(n.createdAt, lang)}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Kannada / English Switcher */}
                <div
                  className="hidden md:flex items-center gap-1 pl-2 border-l border-white/15"
                  role="group"
                  aria-label={tr(lang, 'Language selection', 'ಭಾಷೆ ಆಯ್ಕೆ')}
                >
                  <button
                    type="button"
                    onClick={() => setLang('kn')}
                    className={`px-2 py-1 rounded-lg text-[12.5px] font-extrabold transition-colors cursor-pointer ${
                      lang === 'kn'
                        ? 'bg-[#1675E8] text-white shadow-xs'
                        : 'text-[#DCEBFF] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    ಕನ್ನಡ
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2 py-1 rounded-lg text-[12.5px] font-extrabold transition-colors cursor-pointer ${
                      lang === 'en'
                        ? 'bg-[#1675E8] text-white shadow-xs'
                        : 'text-[#DCEBFF] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    EN
                  </button>
                </div>

                {/* Gold Sign Out Button */}
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl bg-gradient-to-b from-[#FFD447] to-[#FFC01A] hover:from-[#FFDC64] hover:to-[#F5B40F] text-[#06265B] text-[13.5px] font-extrabold shadow-[0_4px_12px_rgba(255,201,40,0.32)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 stroke-[2.5]" />
                  <span className="hidden sm:inline">{tr(lang, 'Sign Out', 'ಸೈನ್ ಔಟ್')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ROW 2: DEEP NAVY TOP NAVIGATION BAR — EXACTLY 8 ITEMS */}
        <div className="bg-[#041B45] border-t border-white/15 text-white">
          <div className="max-w-[1760px] mx-auto px-3 sm:px-5 flex items-center">
            {/* Spacer aligning top nav bar cleanly with main workspace on desktop */}
            <div className="hidden lg:block lg:w-[238px] shrink-0" aria-hidden="true" />
            <nav
              aria-label={tr(lang, 'Officer top navigation', 'ಅಧಿಕಾರಿ ಮೇಲಿನ ನ್ಯಾವಿಗೇಷನ್')}
              className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1"
            >
              {topNavItems.map((item) => {
                const active = activeTopKey === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 text-[13.5px] font-extrabold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      active
                        ? 'bg-gradient-to-b from-[#FFD23F] to-[#FFC01A] text-[#06265B] shadow-sm'
                        : 'text-[#DCEBFF] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {/* BODY: DEEP NAVY VERTICAL SIDEBAR + FULL-PAGE SCROLLABLE WORKSPACE */}
      <div className="flex-1 flex items-stretch max-w-[1760px] w-full mx-auto">
        {/* Desktop Left Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:w-[250px] shrink-0 bg-gradient-to-b from-[#06265B] via-[#072B6B] to-[#041B45] text-white shadow-[4px_0_20px_rgba(6,38,91,0.18)]">
          <div>
            {/* Top Vidhana Soudha + Clean City Green Karnataka Banner (matching reference image) */}
            <div className="relative overflow-hidden border-b border-white/15">
              {!heritageImgFailed ? (
                <div className="relative h-36 w-full">
                  <img
                    src={vidhanaSoudhaImg}
                    alt={tr(lang, 'Vidhana Soudha, Karnataka', 'ವಿಧಾನ ಸೌಧ, ಕರ್ನಾಟಕ')}
                    referrerPolicy="no-referrer"
                    onError={() => setHeritageImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-b from-[#06265B]/15 via-transparent to-[#041B45]" />
                </div>
              ) : (
                <div className="h-24 bg-gradient-to-br from-[#0756C8] to-[#041B45] flex items-center justify-center">
                  <Building2 className="w-10 h-10 text-[#FFC928]" />
                </div>
              )}
              <div className="px-3.5 py-2.5 bg-[#041B45]/95 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                  <Leaf className="w-4.5 h-4.5 text-[#4ADE80]" />
                </div>
                <div className="min-w-0 leading-tight">
                  <p className="text-[14px] font-extrabold text-white truncate">
                    {tr(lang, 'Clean City', 'ಸ್ವಚ್ಛ ನಗರ')}
                  </p>
                  <p className="text-[12px] font-extrabold text-[#4ADE80] truncate">
                    {tr(lang, 'Green Karnataka', 'ಹಸಿರು ಕರ್ನಾಟಕ')}
                  </p>
                </div>
              </div>
            </div>

            {/* 8 Sidebar Menu Items — Each Displayed ONLY ONCE */}
            <nav className="px-3 py-3.5 space-y-1" aria-label={tr(lang, 'Officer sidebar navigation', 'ಅಧಿಕಾರಿ ಸೈಡ್‌ಬಾರ್ ನ್ಯಾವಿಗೇಷನ್')}>
              {sidebarItems.map(renderSidebarItem)}
            </nav>
          </div>

          {/* Bottom Vidhana Soudha Bengaluru Heritage Branding */}
          <div className="p-3 pt-4 border-t border-white/12">
            <div className="overflow-hidden rounded-xl border border-white/15 bg-[#04183D] shadow-md">
              {!heritageImgFailed ? (
                <div className="relative h-28 w-full">
                  <img
                    src={vidhanaSoudhaImg}
                    alt={tr(lang, 'Vidhana Soudha, Bengaluru', 'ವಿಧಾನ ಸೌಧ, ಬೆಂಗಳೂರು')}
                    referrerPolicy="no-referrer"
                    onError={() => setHeritageImgFailed(true)}
                    className="w-full h-full object-cover object-center opacity-90"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#04183D] via-transparent to-transparent" />
                </div>
              ) : (
                <div className="h-16 bg-[#072B6B] flex items-center justify-center">
                  <KarnatakaEmblem className="w-9 h-9" />
                </div>
              )}
              <div className="px-3 py-2 text-center bg-[#04183D]">
                <p className="text-[13px] font-extrabold text-[#FFC928] leading-tight">
                  {tr(lang, 'Vidhana Soudha', 'ವಿಧಾನ ಸೌಧ')}
                </p>
                <p className="text-[11.5px] font-bold text-[#DCEBFF] mt-0.5">
                  {tr(lang, 'Bengaluru', 'ಬೆಂಗಳೂರು')}
                </p>
              </div>
            </div>
          </div>
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <div className="relative w-72 max-w-[85vw] bg-gradient-to-b from-[#06265B] via-[#072B6B] to-[#041B45] text-white flex flex-col shadow-2xl z-10">
              <div className="px-4 py-3.5 border-b border-white/15 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <KarnatakaEmblem className="w-8 h-8" />
                  <div>
                    <p className="text-sm font-extrabold text-white leading-tight">
                      {tr(lang, 'KA Municipal Queue', 'ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ')}
                    </p>
                    <p className="text-[11px] font-bold text-[#FFC928]">
                      {tr(lang, 'Municipal Officer Portal', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಪೋರ್ಟಲ್')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-white/12 cursor-pointer"
                  aria-label={tr(lang, 'Close navigation menu', 'ನ್ಯಾವಿಗೇಷನ್ ಮೆನು ಮುಚ್ಚಿ')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 py-3 border-b border-white/12 flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold truncate">{officerName}</p>
                  <p className="text-[11px] font-mono text-[#CFE4FF] truncate">{employeeCode}</p>
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-white/10 p-0.5 text-[11px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => setLang('kn')}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      lang === 'kn' ? 'bg-[#FFC928] text-[#06265B]' : 'text-blue-100'
                    }`}
                  >
                    ಕನ್ನಡ
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      lang === 'en' ? 'bg-[#FFC928] text-[#06265B]' : 'text-blue-100'
                    }`}
                  >
                    EN
                  </button>
                </div>
              </div>

              <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
                {sidebarItems.map(renderSidebarItem)}
              </nav>

              <div className="p-3 border-t border-white/12 text-center">
                <p className="text-xs font-extrabold text-[#FFC928]">
                  {tr(lang, 'Clean City · Green Karnataka', 'ಸ್ವಚ್ಛ ನಗರ · ಹಸಿರು ಕರ್ನಾಟಕ')}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Main Content Workspace */}
        <main className="flex-1 min-w-0 px-3.5 sm:px-5 lg:px-6 py-4 sm:py-5 overflow-x-hidden">
          {onGoBack && (
            <PageBackBar
              lang={lang}
              canGoBack={canGoBack}
              onBack={onGoBack}
              currentLabel={currentPageLabel}
              previousLabel={previousPageLabel}
            />
          )}
          {children}
        </main>
      </div>
    </div>
  );
};
