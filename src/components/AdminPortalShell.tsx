import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Bell,
  CalendarPlus,
  ChevronDown,
  FileSearch,
  Home,
  Leaf,
  ListChecks,
  LogOut,
  MapPin,
  Menu,
  MessageSquareWarning,
  ShieldCheck,
  Target,
  Tv,
  UserCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { tr } from '../i18n/translations.ts';
import { localizeAdminAlert, localizeNotification } from '../i18n/notificationLocalization.ts';
import { formatIstDateTime } from '../lib/api.ts';
import { KarnatakaEmblem } from './Emblem.tsx';
import { PageBackBar } from './PortalBackButton.tsx';
import type { NavItem } from './DashboardShell.tsx';
import type { AdminAlertItem, AdminNotificationItem } from './adminTypes.ts';
import vidhanaSoudhaImg from '../assets/images/vidhana_soudha_hero_1796813470348.jpg';

interface AdminPortalShellProps {
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  onOpenLiveDisplay: () => void;
  adminName: string;
  adminCode: string;
  adminEmail: string;
  isOnline: boolean;
  notifications: AdminNotificationItem[];
  unreadCount: number;
  alerts: AdminAlertItem[];
  onMarkAllNotificationsRead: () => void;
  canGoBack?: boolean;
  onGoBack?: () => void;
  currentPageLabel?: string;
  previousPageLabel?: string | null;
  children: React.ReactNode;
}

const SECONDARY_ADMIN_TAB_IDS = new Set([
  'citizen_categories',
  'settings',
  'smart_counters',
  'smart_governance',
  'smart_analytics',
  'smart_ops_security',
]);

export const AdminPortalShell: React.FC<AdminPortalShellProps> = ({
  navItems,
  activeTab,
  onSelectTab,
  onOpenLiveDisplay,
  adminName,
  adminCode,
  adminEmail,
  isOnline,
  notifications,
  unreadCount,
  alerts,
  onMarkAllNotificationsRead,
  canGoBack = false,
  onGoBack,
  currentPageLabel,
  previousPageLabel,
  children,
}) => {
  const { lang, setLang, logout, referenceData } = useAuth();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [heritageFailed, setHeritageFailed] = useState(false);

  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutsidePointer = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsidePointer);
    document.addEventListener('touchstart', onOutsidePointer, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutsidePointer);
      document.removeEventListener('touchstart', onOutsidePointer);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleSelectNav = (tabId: string) => {
    onSelectTab(tabId);
    setMobileDrawerOpen(false);
  };

  // Deduplicate nav items defensively so every sidebar entry renders ONLY ONCE
  const uniqueNavItems = navItems.filter(
    (item, idx, arr) => arr.findIndex((other) => other.id === item.id) === idx
  );
  const primaryNavItems = uniqueNavItems.filter((item) => !SECONDARY_ADMIN_TAB_IDS.has(item.id));
  const utilityNavItems = uniqueNavItems.filter((item) => SECONDARY_ADMIN_TAB_IDS.has(item.id));

  const totalAttentionCount = unreadCount + alerts.filter((a) => a.severity !== 'info').length;

  const topQuickNavItems: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'top_overview',
      label: tr(lang, 'Overview', 'ಅವಲೋಕನ'),
      icon: <Home className="w-3.5 h-3.5 shrink-0" />,
      active: activeTab === 'overview',
      onClick: () => handleSelectNav('overview'),
    },
    {
      id: 'top_tokens',
      label: tr(lang, 'Book Service Token', 'ಸೇವಾ ಟೋಕನ್'),
      icon: <CalendarPlus className="w-3.5 h-3.5 shrink-0" />,
      active: activeTab === 'tokens',
      onClick: () => handleSelectNav('tokens'),
    },
    {
      id: 'top_queue',
      label: tr(lang, 'Real-Time Queue', 'ನೇರ ಸರತಿ'),
      icon: <ListChecks className="w-3.5 h-3.5 shrink-0" />,
      active: false,
      onClick: () => onOpenLiveDisplay(),
    },
    {
      id: 'top_complaints',
      label: tr(lang, 'Civic Reporting', 'ನಾಗರಿಕ ದೂರುಗಳು'),
      icon: <MessageSquareWarning className="w-3.5 h-3.5 shrink-0" />,
      active: activeTab === 'complaints',
      onClick: () => handleSelectNav('complaints'),
    },
    {
      id: 'top_rewards',
      label: tr(lang, 'Reward Points', 'ಬಹುಮಾನ ಅಂಕಗಳು'),
      icon: <Award className="w-3.5 h-3.5 shrink-0" />,
      active: activeTab === 'smart_governance',
      onClick: () => handleSelectNav('smart_governance'),
    },
    {
      id: 'top_offices',
      label: tr(lang, 'Office Locator', 'ಕಚೇರಿ ಪತ್ತೆ'),
      icon: <MapPin className="w-3.5 h-3.5 shrink-0" />,
      active: activeTab === 'offices',
      onClick: () => handleSelectNav('offices'),
    },
    {
      id: 'top_services',
      label: tr(lang, 'Find Office & Documents', 'ಕಚೇರಿ ಮತ್ತು ದಾಖಲೆಗಳು'),
      icon: <FileSearch className="w-3.5 h-3.5 shrink-0" />,
      active: activeTab === 'services',
      onClick: () => handleSelectNav('services'),
    },
  ];

  const renderSidebarButton = (item: NavItem) => {
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectNav(item.id)}
        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[42px] rounded-xl text-[14px] font-bold transition-all duration-150 cursor-pointer ${
          active
            ? 'bg-gradient-to-r from-[#FFC928] to-[#F3B718] text-[#06265B] font-extrabold shadow-[0_6px_16px_rgba(255,201,40,0.34)]'
            : 'text-[#E3EEFF] hover:bg-white/12 hover:text-white'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <span className={active ? 'text-[#06265B] shrink-0' : 'text-[#8EC0FF] shrink-0'}>
            {item.icon}
          </span>
          <span className="truncate">{item.label}</span>
        </span>
        {item.badge !== undefined && item.badge > 0 && (
          <span
            className={`min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-extrabold tabular-nums flex items-center justify-center shrink-0 ${
              active ? 'bg-[#06265B] text-[#FFC928]' : 'bg-[#DC2626] text-white shadow-xs'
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
      {/* TOP KARNATAKA GOVERNMENT HEADER + HORIZONTAL QUICK NAVIGATION BAR */}
      <header className="sticky top-0 z-40 shadow-[0_8px_24px_rgba(6,38,91,0.32)]">
        {/* ROW 1: PREMIUM GOVERNMENT BANNER HEADER */}
        <div className="relative bg-gradient-to-r from-[#06265B] via-[#0B469E] to-[#06265B] text-white">
          {/* Clipped architectural Vidhana Soudha visual backdrop */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            {!heritageFailed && (
              <div className="absolute inset-y-0 right-[18%] w-[36%] hidden xl:block overflow-hidden">
                <img
                  src={vidhanaSoudhaImg}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setHeritageFailed(true)}
                  className="w-full h-full object-cover object-[center_42%] opacity-65"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#083B8A] via-transparent to-[#07347C]" />
                <div className="absolute inset-0 bg-gradient-to-b from-[#07347C]/20 via-transparent to-[#06265B]/45" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#06265B]/95 via-[#0756C8]/35 to-[#06265B]/95" />
          </div>

          <div className="relative z-20 max-w-[1760px] mx-auto px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3">
            {/* LEFT: Mobile Menu + Emblem + Government Title + Divider + Gold Brand Title */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="lg:hidden p-2 rounded-xl text-blue-100 hover:bg-white/15 transition-colors cursor-pointer shrink-0"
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
                <span className="text-xl lg:text-[24px] xl:text-[27px] font-extrabold tracking-tight text-[#FFC928] leading-none whitespace-nowrap drop-shadow-xs">
                  {tr(lang, 'KA Municipal Queue', 'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಸರತಿ')}
                </span>
                <span className="text-[12px] lg:text-[13.5px] italic font-semibold text-white/95 leading-tight mt-1 whitespace-nowrap">
                  {tr(
                    lang,
                    'Smart Municipal Services for a Better Karnataka',
                    'ಉತ್ತಮ ಕರ್ನಾಟಕಕ್ಕಾಗಿ ಸ್ಮಾರ್ಟ್ ನಗರ ಪಾಲಿಕೆ ಸೇವೆಗಳು'
                  )}
                </span>
              </div>
            </div>

            {/* RIGHT: Admin Profile Dropdown + Prominent Gold Sign Out Button */}
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              {/* Admin Profile Dropdown */}
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((prev) => !prev);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/20 transition-colors cursor-pointer"
                >
                  <div className="relative w-9 h-9 rounded-full bg-gradient-to-br from-[#2B8BFF] to-[#0756C8] text-white flex items-center justify-center shrink-0 ring-2 ring-white/40 shadow-sm">
                    <UserCircle2 className="w-6 h-6" />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#06265B] ${
                        isOnline ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                      title={isOnline ? tr(lang, 'Live Sync Active', 'ಲೈವ್ ಸಿಂಕ್ ಸಕ್ರಿಯ') : tr(lang, 'Reconnecting', 'ಮರುಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ')}
                    />
                  </div>
                  <div className="hidden sm:block text-left leading-tight max-w-[165px]">
                    <p className="text-[14px] font-extrabold text-white truncate">{adminName}</p>
                    <p className="text-[11.5px] text-[#CFE4FF] font-mono font-semibold truncate">
                      {adminCode}
                    </p>
                  </div>
                  <ChevronDown className="w-4 h-4 text-[#CFE4FF] hidden sm:block shrink-0" />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white text-slate-900 border border-[#C5DAF7] shadow-2xl overflow-hidden z-[70]">
                    <div className="px-4 py-3.5 bg-gradient-to-r from-[#06265B] to-[#0756C8] text-white">
                      <p className="text-[14px] font-extrabold truncate">{adminName}</p>
                      <p className="text-[12px] text-[#D7E8FF] truncate mt-0.5">{adminEmail}</p>
                      <p className="text-[11.5px] font-mono font-bold text-[#FFC928] mt-1.5">
                        {tr(lang, 'Administrator', 'ಆಡಳಿತಾಧಿಕಾರಿ')} · {adminCode}
                      </p>
                    </div>
                    <div className="p-2 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onOpenLiveDisplay();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-bold text-[#06265B] hover:bg-[#EAF3FF] transition-colors cursor-pointer"
                      >
                        <Tv className="w-4 h-4 text-[#0756C8]" />
                        <span>{tr(lang, 'Open Waiting-Hall Display', 'ನೇರ ಪ್ರದರ್ಶನ ಪರದೆ ತೆರೆಯಿರಿ')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onSelectTab('settings');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-bold text-[#06265B] hover:bg-[#EAF3FF] transition-colors cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
                        <span>{tr(lang, 'Settings & Audit Logs', 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಮತ್ತು ಆಡಿಟ್ ಲಾಗ್')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Prominent Gold Sign Out Button */}
              <button
                type="button"
                onClick={() => logout()}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-b from-[#FFD447] to-[#FFC01A] hover:from-[#FFDC64] hover:to-[#F7B70D] text-[#06265B] text-[14px] font-extrabold shadow-[0_4px_14px_rgba(255,201,40,0.35)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4 stroke-[2.5]" />
                <span className="hidden sm:inline">{tr(lang, 'Sign Out', 'ಸೈನ್ ಔಟ್')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* ROW 2: DEEP NAVY TOP NAVIGATION BAR */}
        <div className="bg-[#041B45] border-t border-white/12 text-white">
          <div
            ref={notifRef}
            className="relative max-w-[1760px] mx-auto px-3 sm:px-5 py-1.5 flex items-center justify-between gap-2"
          >
            {/* Scrollable quick-nav strip on narrower screens; clean single row on desktop */}
            <nav
              aria-label={tr(lang, 'Administrator quick navigation', 'ಆಡಳಿತಾಧಿಕಾರಿ ತ್ವರಿತ ನ್ಯಾವಿಗೇಷನ್')}
              className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 flex-1 min-w-0"
            >
              {topQuickNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    item.active
                      ? 'bg-gradient-to-r from-[#FFC928] to-[#F5BA18] text-[#06265B] font-extrabold shadow-[0_2px_10px_rgba(255,201,40,0.35)]'
                      : 'text-[#DCEBFF] hover:bg-white/12 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}

              {/* Notifications trigger in Top Bar (with live badge) */}
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setProfileOpen(false);
                }}
                aria-expanded={notifOpen}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  notifOpen
                    ? 'bg-white/20 text-white'
                    : 'text-[#DCEBFF] hover:bg-white/12 hover:text-white'
                }`}
                aria-label={tr(lang, 'Notifications', 'ಅಧಿಸೂಚನೆಗಳು')}
              >
                <Bell className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(lang, 'Notifications', 'ಅಧಿಸೂಚನೆಗಳು')}</span>
                {totalAttentionCount > 0 && (
                  <span className="min-w-[19px] h-[19px] px-1 rounded-full bg-[#DC2626] text-white text-[10.5px] font-extrabold flex items-center justify-center tabular-nums shadow-xs">
                    {totalAttentionCount > 99 ? '99+' : totalAttentionCount}
                  </span>
                )}
              </button>

              {/* Tracking & Feedback */}
              <button
                type="button"
                onClick={() => handleSelectNav('smart_analytics')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTab === 'smart_analytics'
                    ? 'bg-gradient-to-r from-[#FFC928] to-[#F5BA18] text-[#06265B] font-extrabold'
                    : 'text-[#DCEBFF] hover:bg-white/12 hover:text-white'
                }`}
              >
                <Target className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(lang, 'Tracking & Feedback', 'ಟ್ರ್ಯಾಕಿಂಗ್ ಮತ್ತು ಪ್ರತಿಕ್ರಿಯೆ')}</span>
              </button>
            </nav>

            {/* Notifications Dropdown Panel (rendered outside overflow-x-auto so it never clips) */}
            {notifOpen && (
              <div className="absolute right-3 sm:right-28 top-full mt-2 w-80 sm:w-96 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white text-slate-900 border border-[#C5DAF7] shadow-2xl overflow-hidden z-[75]">
                <div className="px-4 py-3 bg-gradient-to-r from-[#06265B] to-[#0756C8] text-white flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-extrabold">
                      {tr(lang, 'Command Alerts & Notifications', 'ಆಡಳಿತ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಅಧಿಸೂಚನೆಗಳು')}
                    </p>
                    <p className="text-[11.5px] text-[#CFE4FF]">
                      {unreadCount} {tr(lang, 'unread', 'ಓದದ')} · {alerts.length}{' '}
                      {tr(lang, 'active alerts', 'ಸಕ್ರಿಯ ಎಚ್ಚರಿಕೆಗಳು')}
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllNotificationsRead}
                      className="text-[11.5px] font-extrabold text-[#FFC928] hover:underline cursor-pointer"
                    >
                      {tr(lang, 'Mark All Read', 'ಎಲ್ಲಾ ಓದಲಾಗಿದೆ')}
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {alerts.map((al) => {
                    const localizedAlert = localizeAdminAlert(lang, al);
                    return (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => {
                          onSelectTab(al.targetTab);
                          setNotifOpen(false);
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-[#EAF3FF]/70 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[12px] font-extrabold ${
                              al.severity === 'critical'
                                ? 'text-[#DC2626]'
                                : al.severity === 'warning'
                                ? 'text-[#B45309]'
                                : 'text-[#0756C8]'
                            }`}
                          >
                            {localizedAlert.title}
                          </span>
                          <span className="text-[11px] font-bold text-[#0756C8] shrink-0">
                            {tr(lang, 'View →', 'ನೋಡಿ →')}
                          </span>
                        </div>
                        <p className="text-[12px] text-slate-600 mt-0.5">{localizedAlert.detail}</p>
                      </button>
                    );
                  })}

                  {notifications.length === 0 && alerts.length === 0 ? (
                    <div className="px-4 py-8 text-center text-[12.5px] font-semibold text-slate-500">
                      {tr(
                        lang,
                        'All systems nominal. No unread notifications.',
                        'ಎಲ್ಲಾ ವ್ಯವಸ್ಥೆಗಳು ಸಹಜವಾಗಿವೆ. ಯಾವುದೇ ಓದದ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ.'
                      )}
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const localized = localizeNotification(lang, n, referenceData);
                      return (
                        <div
                          key={n.id}
                          className={`px-4 py-3 ${n.isRead ? 'bg-white' : 'bg-blue-50/50'}`}
                        >
                          <p className="text-[12.5px] font-bold text-[#06265B]">{localized.title}</p>
                          <p className="text-[12px] text-slate-600 mt-0.5">{localized.message}</p>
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

            {/* Right: Kannada / English Language Switcher */}
            <div
              className="flex items-center gap-1 pl-2 border-l border-white/15 shrink-0"
              role="group"
              aria-label={tr(lang, 'Language switcher', 'ಭಾಷೆ ಆಯ್ಕೆ')}
            >
              <button
                type="button"
                onClick={() => setLang('kn')}
                aria-pressed={lang === 'kn'}
                className={`px-2.5 py-1 rounded-lg text-[12.5px] font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                  lang === 'kn'
                    ? 'bg-[#FFC928] text-[#06265B] shadow-xs'
                    : 'text-[#DCEBFF] hover:text-white hover:bg-white/10'
                }`}
              >
                ಕನ್ನಡ
              </button>
              <span className="text-white/35 text-xs select-none" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang === 'en'}
                className={`px-2.5 py-1 rounded-lg text-[12.5px] font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                  lang === 'en'
                    ? 'bg-[#FFC928] text-[#06265B] shadow-xs'
                    : 'text-[#DCEBFF] hover:text-white hover:bg-white/10'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* BODY: DEEP NAVY VERTICAL SIDEBAR + FULL-PAGE SCROLLABLE MAIN CONTENT */}
      <div className="flex-1 flex items-stretch max-w-[1760px] w-full mx-auto">
        {/* Desktop Sidebar (flows cleanly with full page scroll — zero nested scroll traps) */}
        <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:w-[258px] shrink-0 bg-gradient-to-b from-[#06265B] via-[#072B6B] to-[#041B45] text-white shadow-[4px_0_20px_rgba(6,38,91,0.18)]">
          <div className="px-3 py-4 space-y-1.5">
            <nav className="space-y-1" aria-label={tr(lang, 'Administrator modules', 'ಆಡಳಿತಾಧಿಕಾರಿ ವಿಭಾಗಗಳು')}>
              {primaryNavItems.map(renderSidebarButton)}
            </nav>

            {utilityNavItems.length > 0 && (
              <div className="pt-3 mt-3 border-t border-white/12">
                <p className="px-3.5 pb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#8EB7F0]">
                  {tr(lang, 'System & Governance', 'ವ್ಯವಸ್ಥೆ ಮತ್ತು ಆಡಳಿತ')}
                </p>
                <nav className="space-y-1" aria-label={tr(lang, 'System administration tools', 'ವ್ಯವಸ್ಥೆ ಆಡಳಿತ ಪರಿಕರಗಳು')}>
                  {utilityNavItems.map(renderSidebarButton)}
                </nav>
              </div>
            )}
          </div>

          {/* BOTTOM VISUAL SECTION: ONE Vidhana Soudha Card + ONE Clean City Motto Card */}
          <div className="p-3 space-y-2.5 border-t border-white/12">
            {/* Single Vidhana Soudha Card */}
            <div className="overflow-hidden rounded-xl border border-white/20 bg-[#041940] shadow-md">
              {!heritageFailed ? (
                <div className="relative h-32 w-full">
                  <img
                    src={vidhanaSoudhaImg}
                    alt={tr(lang, 'Vidhana Soudha, Government of Karnataka', 'ವಿಧಾನ ಸೌಧ, ಕರ್ನಾಟಕ ಸರ್ಕಾರ')}
                    referrerPolicy="no-referrer"
                    onError={() => setHeritageFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#041940] via-transparent to-transparent" />
                </div>
              ) : (
                <div className="h-20 bg-gradient-to-br from-[#0756C8] to-[#041940] flex items-center justify-center">
                  <KarnatakaEmblem className="w-10 h-10" />
                </div>
              )}
              <div className="px-3 py-2.5 text-center bg-[#041940]">
                <p className="text-[13px] font-extrabold text-white tracking-tight">
                  {tr(lang, 'KA Municipal Queue', 'ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ')}
                </p>
                <p className="text-[11.5px] text-[#FFC928] font-bold mt-0.5">
                  {tr(lang, 'Government of Karnataka', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ')}
                </p>
              </div>
            </div>

            {/* Single Clean City... Green Karnataka Motto Box */}
            <div className="rounded-xl border border-emerald-400/35 bg-gradient-to-r from-[#0A4E33] via-[#0B5B3B] to-[#083F2A] px-3.5 py-2.5 flex items-center gap-3 shadow-sm">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center shrink-0">
                <Leaf className="w-5 h-5 text-[#4ADE80]" />
              </div>
              <div className="min-w-0 leading-snug">
                <p className="text-[13px] font-extrabold text-white truncate">
                  {tr(lang, 'Clean City...', 'ಸ್ವಚ್ಛ ನಗರ...')}
                </p>
                <p className="text-[12.5px] font-extrabold text-[#FFC928] truncate">
                  {tr(lang, 'Green Karnataka...', 'ಹಸಿರು ಕರ್ನಾಟಕ...')}
                </p>
              </div>
            </div>
          </div>
        </aside>

        {/* Mobile / Tablet Responsive Navigation Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="relative z-10 w-[274px] max-w-[85vw] flex flex-col bg-gradient-to-b from-[#06265B] via-[#072B6B] to-[#041B45] text-white shadow-2xl">
              <div className="px-4 py-3.5 border-b border-white/12 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <KarnatakaEmblem className="w-8 h-8 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#FFC928] truncate">
                      {tr(lang, 'KA Municipal Queue', 'ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ')}
                    </p>
                    <p className="text-[11px] text-[#CFE4FF] truncate">
                      {tr(lang, 'Administrator Command', 'ಆಡಳಿತ ನಿಯಂತ್ರಣ ಕೇಂದ್ರ')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="p-1.5 rounded-lg text-blue-100 hover:bg-white/12 cursor-pointer"
                  aria-label={tr(lang, 'Close navigation menu', 'ನ್ಯಾವಿಗೇಷನ್ ಮೆನು ಮುಚ್ಚಿ')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
                {primaryNavItems.map(renderSidebarButton)}
                {utilityNavItems.length > 0 && (
                  <div className="pt-3 mt-3 border-t border-white/12 space-y-1">
                    <p className="px-3.5 pb-1 text-[10.5px] font-extrabold uppercase tracking-wider text-[#8EB7F0]">
                      {tr(lang, 'System & Governance', 'ವ್ಯವಸ್ಥೆ ಮತ್ತು ಆಡಳಿತ')}
                    </p>
                    {utilityNavItems.map(renderSidebarButton)}
                  </div>
                )}
              </div>

              <div className="p-3 border-t border-white/12 text-center text-xs text-[#CFE4FF] font-semibold">
                {adminName} · <span className="font-mono text-[#FFC928]">{adminCode}</span>
              </div>
            </aside>
          </div>
        )}

        {/* MAIN CONTENT VIEWPORT */}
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

      {/* CLEAN GOVERNMENT FOOTER */}
      <footer className="bg-[#041B45] text-[#DCEBFF] border-t border-white/15">
        <div className="max-w-[1760px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold">
          <span className="flex items-center gap-2 text-[#E3EEFF]">
            <ShieldCheck className="w-4.5 h-4.5 text-[#22C55E] shrink-0" />
            <span>{tr(lang, 'Secure · Reliable · Scalable', 'ಸುರಕ್ಷಿತ · ವಿಶ್ವಾಸಾರ್ಹ · ವಿಸ್ತರಿಸಬಹುದಾದ')}</span>
          </span>
          <span className="text-white/95 font-bold">
            © {new Date().getFullYear()}{' '}
            {tr(
              lang,
              'Karnataka State Municipal Queue. All rights reserved.',
              'ಕರ್ನಾಟಕ ರಾಜ್ಯ ನಗರ ಪಾಲಿಕೆ ಸರತಿ ವ್ಯವಸ್ಥೆ. ಎಲ್ಲಾ ಹಕ್ಕುಗಳನ್ನು ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ.'
            )}
          </span>
          <span className="flex items-center gap-2.5 text-[#E3EEFF] font-bold">
            <span className="w-6 h-[3px] rounded-full bg-[#FFC928] inline-block" aria-hidden="true" />
            <span>{tr(lang, 'Digital Karnataka - DMA', 'ಡಿಜಿಟಲ್ ಕರ್ನಾಟಕ - ಪೌರಾಡಳಿತ')}</span>
          </span>
        </div>
      </footer>
    </div>
  );
};
