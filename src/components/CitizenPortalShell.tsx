import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlarmClock,
  Award,
  Bell,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Download,
  FileSearch,
  FileText,
  HelpCircle,
  Home,
  LayoutGrid,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Monitor,
  Moon,
  Sparkles,
  Sun,
  Ticket,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { t, tr } from '../i18n/translations.ts';
import { KarnatakaEmblem } from './Emblem.tsx';
import { PageBackBar } from './PortalBackButton.tsx';
import vidhanaSoudhaImg from '../assets/images/vidhana_soudha_hero_1796813470348.jpg';

export interface CitizenTopNavItem {
  id: string;
  label: string;
  badge?: number;
}

interface CitizenPortalShellProps {
  topNavItems: CitizenTopNavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onOpenLiveDisplay: () => void;
  unreadNotifications: number;
  unreadReminders?: number;
  canGoBack?: boolean;
  onGoBack?: () => void;
  currentPageLabel?: string;
  previousPageLabel?: string | null;
  children: React.ReactNode;
}

function getInitials(name?: string | null): string {
  if (!name) return 'KA';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getTopNavIcon(id: string): React.ReactNode {
  switch (id) {
    case 'overview':
      return <Home className="w-4 h-4 shrink-0" />;
    case 'book':
      return <CalendarCheck className="w-4 h-4 shrink-0" />;
    case 'queue':
      return <Clock className="w-4 h-4 shrink-0" />;
    case 'complaints':
      return <Megaphone className="w-4 h-4 shrink-0" />;
    case 'rewards':
      return <Award className="w-4 h-4 shrink-0" />;
    case 'offices':
      return <MapPin className="w-4 h-4 shrink-0" />;
    case 'find_office':
      return <FileSearch className="w-4 h-4 shrink-0" />;
    case 'notifications':
      return <Bell className="w-4 h-4 shrink-0" />;
    case 'reminders':
      return <AlarmClock className="w-4 h-4 shrink-0" />;
    case 'citizen_category':
      return <UserCheck className="w-4 h-4 shrink-0" />;
    case 'holidays':
      return <CalendarDays className="w-4 h-4 shrink-0" />;
    case 'smart_tools':
      return <Sparkles className="w-4 h-4 shrink-0" />;
    default:
      return <ClipboardCheck className="w-4 h-4 shrink-0" />;
  }
}

export const CitizenPortalShell: React.FC<CitizenPortalShellProps> = ({
  topNavItems,
  activeTab,
  onSelectTab,
  onOpenLiveDisplay,
  unreadNotifications,
  unreadReminders = 0,
  canGoBack = false,
  onGoBack,
  currentPageLabel,
  previousPageLabel,
  children,
}) => {
  const { user, lang, setLang, theme, toggleTheme, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [heritageImgFailed, setHeritageImgFailed] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const triggerButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerButtonRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // If the trigger scrolled completely out of view (e.g. non-sticky mobile header), close cleanly
    if (rect.bottom < 0 || rect.top > vh) {
      setProfileMenuOpen(false);
      return;
    }

    const margin = 12;
    const width = Math.min(256, Math.max(200, vw - margin * 2));
    const preferredLeft = rect.right - width;
    const left = Math.max(margin, Math.min(preferredLeft, vw - width - margin));
    const top = Math.max(margin, Math.min(rect.bottom + 8, vh - 120));
    const maxHeight = Math.max(160, vh - top - margin);

    setMenuPos({ top, left, width, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!profileMenuOpen) {
      setMenuPos(null);
      return;
    }
    updateMenuPosition();
  }, [profileMenuOpen, updateMenuPosition]);

  useEffect(() => {
    if (!profileMenuOpen) return;

    const onOutsidePointer = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (dropdownRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setProfileMenuOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setProfileMenuOpen(false);
        triggerButtonRef.current?.focus();
      }
    };

    const onViewportChange = () => {
      updateMenuPosition();
    };

    document.addEventListener('mousedown', onOutsidePointer);
    document.addEventListener('touchstart', onOutsidePointer, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('scroll', onViewportChange, { passive: true });

    return () => {
      document.removeEventListener('mousedown', onOutsidePointer);
      document.removeEventListener('touchstart', onOutsidePointer);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange);
    };
  }, [profileMenuOpen, updateMenuPosition]);

  const focusMenuItemAt = useCallback((index: number) => {
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    if (!items || items.length === 0) return;
    const safeIndex = ((index % items.length) + items.length) % items.length;
    items[safeIndex]?.focus();
  }, []);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!profileMenuOpen) {
        setProfileMenuOpen(true);
        window.requestAnimationFrame(() => focusMenuItemAt(0));
      } else {
        focusMenuItemAt(0);
      }
    } else if (e.key === 'ArrowUp' && profileMenuOpen) {
      e.preventDefault();
      focusMenuItemAt(-1);
    } else if (e.key === 'Escape' && profileMenuOpen) {
      e.preventDefault();
      setProfileMenuOpen(false);
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusMenuItemAt(currentIndex >= 0 ? currentIndex + 1 : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusMenuItemAt(currentIndex >= 0 ? currentIndex - 1 : items.length - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusMenuItemAt(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusMenuItemAt(items.length - 1);
    } else if (e.key === 'Tab') {
      setProfileMenuOpen(false);
    }
  };

  const sidebarItems: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'overview',
      label: tr(lang, 'Citizen Dashboard', 'ನಾಗರಿಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್'),
      icon: <LayoutGrid className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'find_office',
      label: tr(lang, 'Find Office & Documents', 'ಕಚೇರಿ ಮತ್ತು ದಾಖಲೆಗಳು'),
      icon: <FileSearch className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'profile',
      label: tr(lang, 'My Profile', 'ನನ್ನ ಪ್ರೊಫೈಲ್'),
      icon: <User className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'citizen_category',
      label: tr(lang, 'Citizen Category', 'ನಾಗರಿಕರ ವರ್ಗ'),
      icon: <UserCheck className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'my_appointments',
      label: tr(lang, 'My Appointments', 'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು'),
      icon: <CalendarCheck className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'complaints',
      label: tr(lang, 'My Complaints', 'ನನ್ನ ದೂರುಗಳು'),
      icon: <FileText className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'queue',
      label: tr(lang, 'My Tokens', 'ನನ್ನ ಟೋಕನ್‌ಗಳು'),
      icon: <Ticket className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'rewards',
      label: tr(lang, 'Reward Points', 'ಬಹುಮಾನ ಅಂಕಗಳು'),
      icon: <Award className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'downloads',
      label: tr(lang, 'Download Centre', 'ಡೌನ್‌ಲೋಡ್ ಕೇಂದ್ರ'),
      icon: <Download className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'reminders',
      label: tr(lang, 'Reminders', 'ಜ್ಞಾಪನೆಗಳು'),
      icon: <AlarmClock className="w-5 h-5 shrink-0" />,
      badge: unreadReminders > 0 ? unreadReminders : undefined,
    },
    {
      id: 'holidays',
      label: tr(lang, 'Public Holidays', 'ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳು'),
      icon: <CalendarDays className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'notifications',
      label: tr(lang, 'Notifications', 'ಅಧಿಸೂಚನೆಗಳು'),
      icon: <Bell className="w-5 h-5 shrink-0" />,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
    {
      id: 'help',
      label: tr(lang, 'Help & Support', 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ'),
      icon: <HelpCircle className="w-5 h-5 shrink-0" />,
    },
  ];

  const handleSelect = (id: string) => {
    onSelectTab(id);
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="ka-dashboard min-h-screen flex flex-col bg-gradient-to-b from-[#EAF3FF] via-[#F2F7FF] to-[#E4EFFD] dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 text-[#06265B] dark:text-slate-100">
      {/* Sticky Desktop Top Government Header + Blue Navigation Bar */}
      <div className="lg:sticky lg:top-0 z-30 shadow-md shadow-[#06265B]/15">
        {/* Government of Karnataka Royal-Navy Header */}
        <header className="relative overflow-visible bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#0B47A1] text-white px-3 sm:px-6 py-2.5">
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_62%_15%,rgba(125,211,252,0.34),transparent_58%)]" />
          </div>
          <div className="relative max-w-[1680px] mx-auto flex items-center justify-between gap-4">
            {/* Left: Emblem + Government Title + KA Municipal Queue Branding */}
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2.5 rounded-xl border border-white/25 bg-white/10 text-white hover:bg-white/20 cursor-pointer shrink-0 transition-colors"
                aria-label={t(lang, 'toggleMenu')}
              >
                <Menu className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => handleSelect('overview')}
                className="flex items-center gap-3 sm:gap-4 text-left min-w-0 cursor-pointer group"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/10 p-1 ring-1 ring-white/25 flex items-center justify-center shrink-0">
                  <KarnatakaEmblem className="w-full h-full" />
                </div>

                <div className="hidden md:block min-w-0 pr-4 border-r border-white/25">
                  <p className="text-sm lg:text-[15px] font-extrabold text-white tracking-tight leading-tight whitespace-nowrap">
                    {tr(lang, 'Government of Karnataka', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ')}
                  </p>
                  <p className="text-[11px] lg:text-xs font-medium text-blue-100/95 leading-snug whitespace-nowrap mt-0.5">
                    {tr(lang, 'Directorate of Municipal Administration', 'ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ')}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-lg sm:text-2xl font-extrabold text-[#FFC928] tracking-tight leading-tight truncate font-display drop-shadow-2xs">
                    {tr(lang, 'KA Municipal Queue', 'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಕ್ಯೂ')}
                  </p>
                  <p className="text-[11px] sm:text-xs font-semibold italic text-[#FFE07D] truncate mt-0.5">
                    {tr(
                      lang,
                      'Smart Municipal Services for a Better Karnataka',
                      'ಉತ್ತಮ ಕರ್ನಾಟಕಕ್ಕಾಗಿ ಸ್ಮಾರ್ಟ್ ನಗರ ಪಾಲಿಕೆ ಸೇವೆಗಳು'
                    )}
                  </p>
                </div>
              </button>
            </div>

            {/* Right: Citizen Profile Dropdown & Prominent Gold Sign Out Button */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
              <div className="relative" ref={dropdownRef}>
                <button
                  ref={triggerButtonRef}
                  type="button"
                  onClick={() => setProfileMenuOpen((prev) => !prev)}
                  onKeyDown={handleTriggerKeyDown}
                  className="flex items-center gap-2 sm:gap-2.5 px-2 sm:px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/20 transition-colors cursor-pointer"
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  aria-controls={profileMenuOpen ? 'citizen-profile-dropdown-menu' : undefined}
                >
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#2B8CFF] to-[#0756C8] text-white font-extrabold text-xs flex items-center justify-center shadow-sm shrink-0 ring-2 ring-white/50">
                    {getInitials(user?.fullName)}
                  </div>
                  <div className="hidden sm:block text-left min-w-0 max-w-[185px]">
                    <p className="text-sm font-bold text-white truncate leading-tight">
                      {user?.fullName || tr(lang, 'Citizen', 'ನಾಗರಿಕ')}
                    </p>
                    <p className="text-[11px] text-blue-100/90 truncate mt-0.5">
                      {user?.email || user?.mobile || ''}
                    </p>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-blue-100 shrink-0 transition-transform duration-150 ${
                      profileMenuOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {profileMenuOpen &&
                  menuPos &&
                  typeof document !== 'undefined' &&
                  createPortal(
                    <div
                      id="citizen-profile-dropdown-menu"
                      ref={menuRef}
                      role="menu"
                      aria-label={tr(lang, 'User profile menu', 'ಬಳಕೆದಾರರ ಪ್ರೊಫೈಲ್ ಮೆನು')}
                      onKeyDown={handleMenuKeyDown}
                      style={{
                        top: `${menuPos.top}px`,
                        left: `${menuPos.left}px`,
                        width: `${menuPos.width}px`,
                        maxHeight: `${menuPos.maxHeight}px`,
                      }}
                      className="portal-dropdown fixed rounded-2xl bg-white dark:bg-slate-900 border border-[#C9DDF8] dark:border-slate-700 shadow-2xl py-2 z-[90] overflow-y-auto"
                    >
                      <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                        <p className="text-sm font-bold text-[#06265B] dark:text-white truncate">
                          {user?.fullName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {user?.email || user?.mobile}
                        </p>
                      </div>
                      <div className="py-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleSelect('profile')}
                          className="w-full px-4 py-2.5 text-left text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 focus:bg-[#EAF3FF] dark:focus:bg-slate-800 flex items-center gap-3 cursor-pointer"
                        >
                          <User className="w-4 h-4 text-[#0756C8]" />
                          <span>{tr(lang, 'My Profile', 'ನನ್ನ ಪ್ರೊಫೈಲ್')}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleSelect('my_appointments')}
                          className="w-full px-4 py-2.5 text-left text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 focus:bg-[#EAF3FF] dark:focus:bg-slate-800 flex items-center gap-3 cursor-pointer"
                        >
                          <CalendarCheck className="w-4 h-4 text-[#0756C8]" />
                          <span>{tr(lang, 'My Appointments', 'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು')}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleSelect('downloads')}
                          className="w-full px-4 py-2.5 text-left text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 focus:bg-[#EAF3FF] dark:focus:bg-slate-800 flex items-center gap-3 cursor-pointer"
                        >
                          <Download className="w-4 h-4 text-[#0756C8]" />
                          <span>{tr(lang, 'Download Centre', 'ಡೌನ್‌ಲೋಡ್ ಕೇಂದ್ರ')}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            onOpenLiveDisplay();
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 focus:bg-[#EAF3FF] dark:focus:bg-slate-800 flex items-center gap-3 cursor-pointer"
                        >
                          <Monitor className="w-4 h-4 text-[#0756C8]" />
                          <span>{t(lang, 'liveHallDisplay')}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            toggleTheme();
                            setProfileMenuOpen(false);
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 focus:bg-[#EAF3FF] dark:focus:bg-slate-800 flex items-center gap-3 cursor-pointer"
                        >
                          {theme === 'light' ? (
                            <Moon className="w-4 h-4 text-[#0756C8]" />
                          ) : (
                            <Sun className="w-4 h-4 text-amber-400" />
                          )}
                          <span>
                            {theme === 'light'
                              ? tr(lang, 'Switch to Dark Mode', 'ಡಾರ್ಕ್ ಮೋಡ್‌ಗೆ ಬದಲಿಸಿ')
                              : tr(lang, 'Switch to Light Mode', 'ಲೈಟ್ ಮೋಡ್‌ಗೆ ಬದಲಿಸಿ')}
                          </span>
                        </button>
                      </div>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={logout}
                        className="w-full px-4 py-2.5 text-left text-xs sm:text-sm font-bold text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 focus:bg-red-50 dark:focus:bg-red-950/30 flex items-center gap-3 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>{tr(lang, 'Sign Out', 'ಲಾಗ್ ಔಟ್')}</span>
                      </button>
                    </div>,
                    document.body
                  )}
              </div>

              <button
                type="button"
                onClick={logout}
                className="portal-btn hidden sm:inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] text-xs sm:text-sm font-extrabold rounded-xl bg-[#FFC928] hover:bg-[#F5B800] text-[#06265B] shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{tr(lang, 'Sign Out', 'ಲಾಗ್ ಔಟ್')}</span>
                <LogOut className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </header>

        {/* Professional Dark-Navy Horizontal Navigation Bar with Icons & Gold Active Tab */}
        <nav
          aria-label={tr(lang, 'Primary portal navigation', 'ಮುಖ್ಯ ಪೋರ್ಟಲ್ ನ್ಯಾವಿಗೇಷನ್')}
          className="bg-[#06265B] text-white border-t border-white/10 border-b border-[#041B42]"
        >
          <div className="max-w-[1680px] mx-auto px-3 sm:px-6 py-1.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {topNavItems.map((item) => {
                const isActive = activeTab === item.id;
                const badgeCount =
                  item.id === 'notifications' && unreadNotifications > 0
                    ? unreadNotifications
                    : item.badge;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`portal-btn px-3.5 py-2 min-h-[40px] rounded-xl text-[13.5px] whitespace-nowrap shrink-0 flex items-center gap-2 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-gradient-to-r from-[#FFC928] to-[#FBBF24] text-[#06265B] font-extrabold shadow-md shadow-[#FFC928]/25'
                        : 'text-blue-50/95 font-semibold hover:bg-white/14 hover:text-white'
                    }`}
                  >
                    {getTopNavIcon(item.id)}
                    <span>{item.label}</span>
                    {badgeCount != null && badgeCount > 0 && (
                      <span className="ml-0.5 min-w-[20px] h-5 px-1.5 text-[11px] font-mono font-extrabold rounded-full bg-[#DC2626] text-white inline-flex items-center justify-center leading-none tabular-nums shadow-xs">
                        {badgeCount > 99 ? '99+' : badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Kannada | English Language Selector */}
            <div className="flex items-center gap-1.5 pl-3 shrink-0 text-xs sm:text-[13px] font-bold border-l border-white/15">
              <button
                type="button"
                onClick={() => setLang('kn')}
                className={`portal-btn px-3 py-1.5 min-h-[34px] rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  lang === 'kn'
                    ? 'bg-[#FFC928] text-[#06265B] font-extrabold shadow-xs'
                    : 'text-white/90 hover:text-white hover:bg-white/12'
                }`}
                aria-pressed={lang === 'kn'}
              >
                ಕನ್ನಡ
              </button>
              <span className="text-blue-300/60 select-none" aria-hidden="true">
                |
              </span>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`portal-btn px-3 py-1.5 min-h-[34px] rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#FFC928] text-[#06265B] font-extrabold shadow-xs'
                    : 'text-white/90 hover:text-white hover:bg-white/12'
                }`}
                aria-pressed={lang === 'en'}
              >
                English
              </button>
            </div>
          </div>
        </nav>
      </div>

      {/* Main Body: Left Dark-Navy Sidebar + Smoothly Scrolling Content */}
      <div className="flex-1 flex items-start max-w-[1680px] w-full mx-auto">
        {/* Desktop Left Sidebar — Sticky & Independently Scrollable if Viewport is Short */}
        <aside className="hidden lg:flex lg:flex-col w-64 xl:w-[270px] shrink-0 bg-gradient-to-b from-[#06265B] via-[#08347A] to-[#06265B] text-white shadow-lg lg:sticky lg:top-[128px] lg:min-h-[calc(100vh-128px)] lg:max-h-[calc(100vh-128px)] lg:overflow-y-auto no-scrollbar">
          <nav
            aria-label={tr(lang, 'Citizen account menu', 'ನಾಗರಿಕ ಖಾತೆ ಮೆನು')}
            className="p-3.5 space-y-1.5 flex-1"
          >
            {sidebarItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`portal-btn w-full flex items-center justify-between gap-2.5 px-4 py-3 min-h-[45px] rounded-xl text-[14.5px] transition-all cursor-pointer text-left ${
                    isActive
                      ? 'bg-gradient-to-r from-[#FFC928] to-[#FBBF24] text-[#06265B] font-extrabold shadow-[0_6px_16px_rgba(255,201,40,0.34)]'
                      : 'text-blue-50/95 font-semibold hover:bg-white/14 hover:text-white hover:translate-x-0.5'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className={isActive ? 'text-[#06265B]' : 'text-[#FFC928]/95'}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge != null && item.badge > 0 && (
                    <span className="min-w-[22px] h-5.5 px-1.5 text-[11px] font-mono font-extrabold rounded-full bg-[#DC2626] text-white inline-flex items-center justify-center leading-none tabular-nums shrink-0 shadow-xs">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Karnataka Vidhana Soudha Artwork & Clean City Motto */}
          <div className="mt-auto pt-1 overflow-hidden shrink-0">
            <div className="relative h-40 w-full overflow-hidden">
              {!heritageImgFailed ? (
                <img
                  src={vidhanaSoudhaImg}
                  alt={tr(lang, 'Vidhana Soudha, Government of Karnataka', 'ವಿಧಾನ ಸೌಧ, ಕರ್ನಾಟಕ ಸರ್ಕಾರ')}
                  referrerPolicy="no-referrer"
                  onError={() => setHeritageImgFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-b from-[#0756C8] to-[#06265B] flex items-center justify-center">
                  <KarnatakaEmblem className="w-16 h-16 opacity-70" />
                </div>
              )}
              <div
                className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-[#072E6E] to-transparent"
                aria-hidden="true"
              />
              {/* Curved Yellow-Blue Karnataka Ribbon Transition */}
              <svg
                viewBox="0 0 260 36"
                preserveAspectRatio="none"
                className="absolute bottom-0 inset-x-0 w-full h-9 pointer-events-none"
                aria-hidden="true"
              >
                <path d="M0,26 Q130,0 260,24 L260,36 L0,36 Z" fill="#FFC928" />
                <path d="M0,30 Q130,8 260,28 L260,36 L0,36 Z" fill="#0756C8" />
                <path d="M0,33 Q130,14 260,32 L260,36 L0,36 Z" fill="#06265B" />
              </svg>
            </div>

            <div className="bg-gradient-to-b from-[#06265B] to-[#041B42] px-4 pt-2 pb-4 text-center">
              <p className="text-[15px] font-extrabold text-white tracking-wide leading-snug">
                ಸ್ವಚ್ಛ ನಗರ
              </p>
              <p className="text-[15px] font-extrabold text-white tracking-wide leading-snug">
                ಸುಂದರ ನಗರ
              </p>
              <p className="text-xs font-bold italic text-[#FFC928] mt-1.5">
                {tr(lang, 'Clean City... Green Karnataka...', 'ಸ್ವಚ್ಛ ನಗರ... ಹಸಿರು ಕರ್ನಾಟಕ...')}
              </p>
            </div>
          </div>
        </aside>

        {/* Mobile Slide-Over Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="portal-modal-backdrop fixed inset-0 bg-slate-950/65"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="portal-drawer relative z-10 w-76 max-w-[86vw] bg-gradient-to-b from-[#06265B] via-[#08347A] to-[#06265B] text-white flex flex-col h-full shadow-2xl">
              <div className="px-4 py-4 border-b border-white/15 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <KarnatakaEmblem className="w-9 h-9 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#FFC928] truncate">
                      {tr(lang, 'KA Municipal Queue', 'ಕರ್ನಾಟಕ ನಗರ ಕ್ಯೂ')}
                    </p>
                    <p className="text-xs text-blue-100 truncate">{user?.fullName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-lg hover:bg-white/15 cursor-pointer"
                  aria-label={t(lang, 'close')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
                <div>
                  <p className="px-3 pb-2 text-xs font-bold text-[#FFC928]">
                    {tr(lang, 'Citizen Menu', 'ನಾಗರಿಕ ಮೆನು')}
                  </p>
                  <div className="space-y-1.5">
                    {sidebarItems.map((item) => {
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelect(item.id)}
                          className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm cursor-pointer ${
                            isActive
                              ? 'bg-[#FFC928] text-[#06265B] font-extrabold shadow-xs'
                              : 'text-blue-50 font-semibold hover:bg-white/10'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            {item.icon}
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.badge != null && item.badge > 0 && (
                            <span className="px-2 py-0.5 text-xs font-mono font-bold rounded-full bg-[#DC2626] text-white shrink-0">
                              {item.badge > 99 ? '99+' : item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-white/15 pt-4">
                  <p className="px-3 pb-2 text-xs font-bold text-[#FFC928]">
                    {tr(lang, 'Quick Portal Sections', 'ತ್ವರಿತ ವಿಭಾಗಗಳು')}
                  </p>
                  <div className="space-y-1.5">
                    {topNavItems
                      .filter((n) => !sidebarItems.some((s) => s.id === n.id))
                      .map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelect(item.id)}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm cursor-pointer ${
                            activeTab === item.id
                              ? 'bg-[#FFC928] text-[#06265B] font-extrabold'
                              : 'text-blue-50 font-semibold hover:bg-white/10'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            {getTopNavIcon(item.id)}
                            <span>{item.label}</span>
                          </span>
                          {item.badge != null && item.badge > 0 && (
                            <span className="px-2 py-0.5 text-xs font-mono font-bold rounded-full bg-[#DC2626] text-white">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      ))}
                  </div>
                </div>
              </div>

              <div className="p-4 border-t border-white/15 space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenLiveDisplay();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold bg-white/12 hover:bg-white/20 text-white cursor-pointer"
                >
                  <Monitor className="w-4 h-4" />
                  <span>{t(lang, 'liveHallDisplay')}</span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-extrabold bg-[#FFC928] hover:bg-[#F5B800] text-[#06265B] cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{tr(lang, 'Sign Out', 'ಲಾಗ್ ಔಟ್')}</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Scrollable Content Area */}
        <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-6">
          {onGoBack && (
            <PageBackBar
              lang={lang}
              canGoBack={canGoBack}
              onBack={onGoBack}
              currentLabel={currentPageLabel}
              previousLabel={previousPageLabel}
            />
          )}
          <div key={activeTab} className="portal-fade-in">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
