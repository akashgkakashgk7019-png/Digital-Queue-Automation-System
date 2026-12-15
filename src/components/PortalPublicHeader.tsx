import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Globe,
  Home,
  Menu,
  X,
} from 'lucide-react';
import { localizedName, tr } from '../i18n/translations.ts';
import type { ReferenceData } from '../types/index.ts';
import { KarnatakaEmblem } from './Emblem.tsx';

export type PublicModalKind = 'services' | 'complaints' | 'about' | 'contact' | null;

interface PortalPublicHeaderProps {
  lang: 'en' | 'kn';
  onChangeLang: (lang: 'en' | 'kn') => void;
  referenceData: ReferenceData | null;
  activeSection: 'home' | 'services' | 'complaints' | 'about' | 'contact';
  onSelectHome: () => void;
  onOpenModal: (kind: Exclude<PublicModalKind, null>, deptId?: number) => void;
  onOpenLiveDisplay: () => void;
}

export const PortalPublicHeader: React.FC<PortalPublicHeaderProps> = ({
  lang,
  onChangeLang,
  referenceData,
  activeSection,
  onSelectHome,
  onOpenModal,
  onOpenLiveDisplay,
}) => {
  const [servicesOpen, setServicesOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const servicesRef = useRef<HTMLDivElement | null>(null);
  const langRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (servicesRef.current && !servicesRef.current.contains(target)) setServicesOpen(false);
      if (langRef.current && !langRef.current.contains(target)) setLangOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const departments = referenceData?.departments || [];

  return (
    <header className="sticky top-0 z-40 bg-gradient-to-r from-[#041D4A] via-[#06265B] to-[#083173] text-white border-b-[3px] border-[#FFC928] shadow-[0_6px_22px_rgba(4,24,62,0.34)]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-4">
        {/* Left: Karnataka Government Emblem + Official Identity + KA Municipal Queue */}
        <button
          type="button"
          onClick={onSelectHome}
          className="flex items-center gap-3 min-w-0 text-left cursor-pointer shrink-0"
        >
          <KarnatakaEmblem className="w-11 h-11 shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]" />
          <div className="min-w-0 leading-tight">
            <p className="text-[15px] sm:text-[16px] font-extrabold tracking-tight text-white whitespace-nowrap">
              {tr(lang, 'Government of Karnataka', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ')}
            </p>
            <p className="text-[12.5px] sm:text-[13px] font-semibold text-blue-100 whitespace-nowrap">
              {tr(lang, 'Directorate of Municipal Administration', 'ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ')}
            </p>
          </div>
          <span
            className="hidden md:block h-8 w-px bg-white/30 mx-1 shrink-0"
            aria-hidden="true"
          />
          <span className="hidden md:inline-block text-[19px] lg:text-[21px] font-extrabold tracking-tight text-[#FFC928] whitespace-nowrap">
            {tr(lang, 'KA Municipal Queue', 'ಕೆಎ ನಗರ ಪಾಲಿಕೆ ಸರತಿ')}
          </span>
        </button>

        {/* Center/Right: Official Portal Navigation */}
        <div className="flex items-center gap-2 lg:gap-4 shrink-0">
          <nav
            aria-label={tr(lang, 'Primary Portal Navigation', 'ಮುಖ್ಯ ಪೋರ್ಟಲ್ ನ್ಯಾವಿಗೇಷನ್')}
            className="hidden xl:flex items-center gap-1.5 text-[15px] font-bold"
          >
            <button
              type="button"
              onClick={onSelectHome}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === 'home'
                  ? 'bg-[#FFC928] text-[#06265B] font-extrabold shadow-[0_3px_10px_rgba(255,201,40,0.35)]'
                  : 'text-white hover:text-[#FFC928] hover:bg-white/10'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>{tr(lang, 'Home', 'ಮುಖಪುಟ')}</span>
            </button>

            {/* Services Dropdown */}
            <div ref={servicesRef} className="relative">
              <button
                type="button"
                onClick={() => setServicesOpen((v) => !v)}
                aria-expanded={servicesOpen}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSection === 'services' || servicesOpen
                    ? 'bg-white/15 text-[#FFC928]'
                    : 'text-white/95 hover:text-[#FFC928] hover:bg-white/10'
                }`}
              >
                <span>{tr(lang, 'Services', 'ಸೇವೆಗಳು')}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    servicesOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {servicesOpen && (
                <div className="absolute left-0 mt-2.5 w-72 rounded-2xl bg-white text-slate-900 shadow-[0_18px_42px_rgba(6,38,91,0.28)] border border-slate-200 overflow-hidden z-50">
                  <div className="px-4 py-2.5 bg-[#06265B] text-white flex items-center justify-between">
                    <span className="text-xs font-bold tracking-tight">
                      {tr(lang, 'Municipal Departments', 'ನಗರ ಪಾಲಿಕೆ ಇಲಾಖೆಗಳು')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setServicesOpen(false);
                        onOpenModal('services');
                      }}
                      className="text-[11px] font-semibold text-[#FFC928] hover:underline cursor-pointer"
                    >
                      {tr(lang, 'View All', 'ಎಲ್ಲಾ ನೋಡಿ')}
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {departments.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setServicesOpen(false);
                          onOpenModal('services');
                        }}
                        className="w-full text-left px-4 py-3 text-xs font-medium text-slate-700 hover:bg-[#EAF3FF] cursor-pointer"
                      >
                        {tr(lang, 'Browse Municipal Services Directory', 'ನಗರ ಪಾಲಿಕೆ ಸೇವೆಗಳ ಪಟ್ಟಿ ನೋಡಿ')}
                      </button>
                    ) : (
                      departments.map((dept) => (
                        <button
                          key={dept.id}
                          type="button"
                          onClick={() => {
                            setServicesOpen(false);
                            onOpenModal('services', dept.id);
                          }}
                          className="w-full text-left px-4 py-2.5 text-xs font-semibold text-[#06265B] hover:bg-[#EAF3FF] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate">{localizedName(lang, dept)}</span>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {dept.code}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenLiveDisplay}
              className="px-3 py-1.5 rounded-xl text-white/95 hover:text-[#FFC928] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {tr(lang, 'Track Queue', 'ಸರತಿ ಟ್ರ್ಯಾಕ್')}
            </button>

            <button
              type="button"
              onClick={() => onOpenModal('complaints')}
              className={`px-3 py-1.5 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === 'complaints'
                  ? 'bg-white/15 text-[#FFC928]'
                  : 'text-white/95 hover:text-[#FFC928] hover:bg-white/10'
              }`}
            >
              {tr(lang, 'Civic Complaints', 'ನಾಗರಿಕ ದೂರುಗಳು')}
            </button>

            <button
              type="button"
              onClick={() => onOpenModal('about')}
              className={`px-3 py-1.5 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === 'about'
                  ? 'bg-white/15 text-[#FFC928]'
                  : 'text-white/95 hover:text-[#FFC928] hover:bg-white/10'
              }`}
            >
              {tr(lang, 'About', 'ನಮ್ಮ ಬಗ್ಗೆ')}
            </button>

            <button
              type="button"
              onClick={() => onOpenModal('contact')}
              className={`px-3 py-1.5 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === 'contact'
                  ? 'bg-white/15 text-[#FFC928]'
                  : 'text-white/95 hover:text-[#FFC928] hover:bg-white/10'
              }`}
            >
              {tr(lang, 'Contact', 'ಸಂಪರ್ಕಿಸಿ')}
            </button>
          </nav>

          <span
            className="hidden xl:block h-6 w-px bg-white/25 shrink-0"
            aria-hidden="true"
          />

          {/* English / Kannada Language Selector */}
          <div ref={langRef} className="relative">
            <button
              type="button"
              onClick={() => setLangOpen((v) => !v)}
              aria-label={tr(lang, 'Select Portal Language', 'ಪೋರ್ಟಲ್ ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ')}
              aria-expanded={langOpen}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/25 text-[14.5px] font-bold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-4 h-4 text-[#FFC928] shrink-0" />
              <span>{lang === 'en' ? 'English' : 'ಕನ್ನಡ'}</span>
              <ChevronDown className="w-4 h-4 text-white/90 shrink-0" />
            </button>

            {langOpen && (
              <div className="absolute right-0 mt-2 w-40 rounded-xl bg-white text-slate-900 shadow-[0_14px_34px_rgba(6,38,91,0.28)] border border-slate-200 overflow-hidden z-50">
                <button
                  type="button"
                  onClick={() => {
                    onChangeLang('en');
                    setLangOpen(false);
                  }}
                  className={`w-full text-left px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between cursor-pointer ${
                    lang === 'en'
                      ? 'bg-[#EAF3FF] text-[#06265B]'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>English</span>
                  {lang === 'en' && <span className="text-[#0756C8]">✓</span>}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeLang('kn');
                    setLangOpen(false);
                  }}
                  className={`w-full text-left px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between cursor-pointer ${
                    lang === 'kn'
                      ? 'bg-[#EAF3FF] text-[#06265B]'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>ಕನ್ನಡ</span>
                  {lang === 'kn' && <span className="text-[#0756C8]">✓</span>}
                </button>
              </div>
            )}
          </div>

          {/* Mobile / Tablet Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={tr(lang, 'Toggle navigation menu', 'ನ್ಯಾವಿಗೇಷನ್ ಮೆನು ತೆರೆಯಿರಿ')}
            className="xl:hidden p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="xl:hidden border-t border-white/15 bg-[#05204F] px-4 py-3 space-y-1.5">
          <p className="md:hidden text-sm font-extrabold text-[#FFC928] px-3 pb-1.5 border-b border-white/10">
            {tr(lang, 'KA Municipal Queue', 'ಕೆಎ ನಗರ ಪಾಲಿಕೆ ಸರತಿ')}
          </p>
          {[
            {
              id: 'home',
              label: tr(lang, 'Home', 'ಮುಖಪುಟ'),
              action: () => {
                onSelectHome();
                setMobileMenuOpen(false);
              },
            },
            {
              id: 'services',
              label: tr(lang, 'Services', 'ಸೇವೆಗಳು'),
              action: () => {
                onOpenModal('services');
                setMobileMenuOpen(false);
              },
            },
            {
              id: 'track',
              label: tr(lang, 'Track Queue', 'ಸರತಿ ಟ್ರ್ಯಾಕ್'),
              action: () => {
                onOpenLiveDisplay();
                setMobileMenuOpen(false);
              },
            },
            {
              id: 'complaints',
              label: tr(lang, 'Civic Complaints', 'ನಾಗರಿಕ ದೂರುಗಳು'),
              action: () => {
                onOpenModal('complaints');
                setMobileMenuOpen(false);
              },
            },
            {
              id: 'about',
              label: tr(lang, 'About', 'ನಮ್ಮ ಬಗ್ಗೆ'),
              action: () => {
                onOpenModal('about');
                setMobileMenuOpen(false);
              },
            },
            {
              id: 'contact',
              label: tr(lang, 'Contact', 'ಸಂಪರ್ಕಿಸಿ'),
              action: () => {
                onOpenModal('contact');
                setMobileMenuOpen(false);
              },
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.action}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                activeSection === item.id
                  ? 'bg-[#FFC928] text-[#06265B]'
                  : 'text-white/95 hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </header>
  );
};
