import React, { useState } from 'react';
import { LogOut, Menu, Monitor, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { t, tr } from '../i18n/translations.ts';
import { KarnatakaEmblem, TricolourAccentBar } from './Emblem.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

interface DashboardShellProps {
  portalLabel: string;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onOpenLiveDisplay: () => void;
  children: React.ReactNode;
}

export const DashboardShell: React.FC<DashboardShellProps> = ({
  portalLabel,
  navItems,
  activeTab,
  onSelectTab,
  onOpenLiveDisplay,
  children,
}) => {
  const { user, lang, setLang, theme, toggleTheme, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeNav = navItems.find((n) => n.id === activeTab);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TricolourAccentBar />

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#0B2545] text-slate-100 border-r border-slate-800">
          <div className="px-5 py-4 border-b border-white/10 flex items-center gap-3">
            <KarnatakaEmblem className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] text-amber-300 truncate">{portalLabel}</p>
              <p className="text-sm font-bold text-white truncate">
                {tr(lang, 'KA Municipal Queue', 'ಕರ್ನಾಟಕ ನಗರ ಕ್ಯೂ')}
              </p>
            </div>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const isActive = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`portal-btn w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                    isActive
                      ? 'bg-white text-[#0B2545] font-semibold shadow-xs'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge != null && item.badge > 0 && (
                    <span className="font-mono text-[11px] tabular-nums opacity-80">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-white/10 space-y-2">
            <button
              type="button"
              onClick={onOpenLiveDisplay}
              className="portal-btn w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-amber-200 hover:bg-white/10 cursor-pointer"
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span className="truncate">{t(lang, 'liveHallDisplay')}</span>
            </button>

            <div className="pt-2 border-t border-white/10">
              <p className="text-xs font-semibold text-white truncate">{user?.fullName}</p>
              <p className="text-[11px] text-slate-400 truncate">
                {user?.adminProfile?.adminCode || user?.employeeProfile?.employeeCode || user?.email}
              </p>
            </div>

            <button
              type="button"
              onClick={logout}
              className="portal-btn w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-red-600/80 text-white cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t(lang, 'logout')}</span>
            </button>
          </div>
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="portal-modal-backdrop fixed inset-0 bg-slate-950/60"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="portal-drawer relative z-10 w-72 max-w-[85vw] bg-[#0B2545] text-white flex flex-col h-full">
              <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <KarnatakaEmblem className="w-8 h-8" />
                  <span className="text-sm font-bold">{portalLabel}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded hover:bg-white/10 cursor-pointer"
                  aria-label={t(lang, 'close')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`portal-btn w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                      item.id === activeTab
                        ? 'bg-white text-[#0B2545] font-semibold'
                        : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {item.badge != null && item.badge > 0 && (
                      <span className="font-mono text-[11px]">{item.badge}</span>
                    )}
                  </button>
                ))}
              </nav>
              <div className="p-4 border-t border-white/10 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenLiveDisplay();
                  }}
                  className="portal-btn w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-amber-200 hover:bg-white/10 cursor-pointer"
                >
                  <Monitor className="w-4 h-4" />
                  <span>{t(lang, 'liveHallDisplay')}</span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="portal-btn w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs bg-white/10 hover:bg-red-600/80 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t(lang, 'logout')}</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Workspace Viewport */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                aria-label={t(lang, 'toggleMenu')}
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
                <span className="text-slate-500 dark:text-slate-400 hidden sm:inline truncate">
                  {portalLabel}
                </span>
                <span className="text-slate-400 hidden sm:inline">/</span>
                <span className="font-semibold text-slate-900 dark:text-white truncate">
                  {activeNav?.label || tr(lang, 'Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <LanguageSwitcher lang={lang} onChange={setLang} />
              <button
                type="button"
                onClick={toggleTheme}
                className="portal-btn p-2 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                aria-label={theme === 'light' ? t(lang, 'switchToDark') : t(lang, 'switchToLight')}
              >
                {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
            <div key={activeTab} className="portal-fade-in max-w-7xl mx-auto">
              {children}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};
