import React from 'react';
import { Leaf, Mail, MapPin, Phone } from 'lucide-react';
import { tr } from '../i18n/translations.ts';

interface PortalPublicFooterProps {
  lang: 'en' | 'kn';
  supportEmail: string;
  helplineNumber: string;
  onOpenContact: () => void;
}

const VidhanaSoudhaGoldSilhouette: React.FC<{ className?: string }> = ({
  className = 'w-24 h-12',
}) => (
  <svg
    viewBox="0 0 180 76"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Central Dome */}
    <path
      d="M90 6L92.5 14H87.5L90 6Z"
      fill="#FFC928"
    />
    <path
      d="M78 24C78 17.5 83.4 13 90 13C96.6 13 102 17.5 102 24H78Z"
      stroke="#FFC928"
      strokeWidth="2"
      fill="#FFC928"
      fillOpacity="0.18"
    />
    <rect x="76" y="24" width="28" height="7" stroke="#FFC928" strokeWidth="1.6" />
    {/* Flanking Small Domes */}
    <path d="M58 31C58 26.8 61.2 24 65 24C68.8 24 72 26.8 72 31H58Z" stroke="#FFC928" strokeWidth="1.6" />
    <path d="M108 31C108 26.8 111.2 24 115 24C118.8 24 122 26.8 122 31H108Z" stroke="#FFC928" strokeWidth="1.6" />
    {/* Outer Corner Domes */}
    <path d="M18 39C18 35.8 20.6 33.5 24 33.5C27.4 33.5 30 35.8 30 39H18Z" stroke="#FFC928" strokeWidth="1.5" />
    <path d="M150 39C150 35.8 152.6 33.5 156 33.5C159.4 33.5 162 35.8 162 39H150Z" stroke="#FFC928" strokeWidth="1.5" />
    {/* Main Facade Wings */}
    <rect x="14" y="40" width="152" height="27" stroke="#FFC928" strokeWidth="1.8" />
    <rect x="65" y="31" width="50" height="36" stroke="#FFC928" strokeWidth="1.8" fill="#06265B" />
    {/* Central Portico Columns */}
    {[72, 80, 88, 96, 104, 110].map((x) => (
      <line key={x} x1={x} y1="36" x2={x} y2="66" stroke="#FFC928" strokeWidth="1.5" />
    ))}
    {/* Wing Arches / Windows */}
    {[22, 31, 40, 49, 58, 122, 131, 140, 149, 158].map((x) => (
      <g key={x}>
        <rect x={x - 2.5} y="44" width="5" height="8" rx="2.5" stroke="#FFC928" strokeWidth="1.2" />
        <rect x={x - 2.5} y="55" width="5" height="8" rx="2.5" stroke="#FFC928" strokeWidth="1.2" />
      </g>
    ))}
    {/* Grand Steps Base */}
    <line x1="6" y1="68" x2="174" y2="68" stroke="#FFC928" strokeWidth="2.2" />
    <line x1="58" y1="72" x2="122" y2="72" stroke="#FFC928" strokeWidth="1.6" />
  </svg>
);

export const PortalPublicFooter: React.FC<PortalPublicFooterProps> = ({
  lang,
  supportEmail,
  helplineNumber,
  onOpenContact,
}) => {
  const socialChannels = [
    {
      id: 'youtube',
      label: 'YouTube',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M21.8 8.001a2.75 2.75 0 0 0-1.94-1.95C18.15 5.6 12 5.6 12 5.6s-6.15 0-7.86.45A2.75 2.75 0 0 0 2.2 8.001C1.75 9.72 1.75 12 1.75 12s0 2.28.45 3.999a2.75 2.75 0 0 0 1.94 1.95c1.71.45 7.86.45 7.86.45s6.15 0 7.86-.45a2.75 2.75 0 0 0 1.94-1.95c.45-1.719.45-3.999.45-3.999s0-2.28-.45-3.999ZM10.1 14.85V9.15L15.15 12l-5.05 2.85Z" />
        </svg>
      ),
    },
    {
      id: 'facebook',
      label: 'Facebook',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M13.5 21v-7.6h2.55l.38-2.96H13.5V8.55c0-.86.24-1.45 1.47-1.45h1.57V4.45c-.27-.04-1.2-.12-2.29-.12-2.27 0-3.82 1.38-3.82 3.92v2.19H7.86v2.96h2.57V21h3.07Z" />
        </svg>
      ),
    },
    {
      id: 'x',
      label: 'X',
      svg: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
        </svg>
      ),
    },
    {
      id: 'linkedin',
      label: 'LinkedIn',
      svg: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
          <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5a1.97 1.97 0 1 0 0 3.94 1.97 1.97 0 0 0 0-3.94ZM20.44 13.02c0-3.04-1.62-4.78-4.18-4.78-1.93 0-2.79 1.06-3.28 1.81V8.5H9.6c.04.96 0 11 0 11h3.38v-6.14c0-.33.02-.66.12-.89.26-.66.86-1.34 1.86-1.34 1.31 0 1.84 1 1.84 2.47V19.5h3.38l.26-6.48Z" />
        </svg>
      ),
    },
  ];

  return (
    <footer className="relative bg-[#06265B] text-white overflow-hidden">
      {/* Decorative Right-Side Gold & Emerald Ribbon Sweep */}
      <svg
        viewBox="0 0 520 120"
        preserveAspectRatio="none"
        className="pointer-events-none hidden lg:block absolute right-0 bottom-0 w-[440px] h-full"
        aria-hidden="true"
      >
        <path
          d="M110 120 C 210 55, 360 12, 520 4 L 520 42 C 375 44, 245 78, 175 120 Z"
          fill="#FFC928"
        />
        <path
          d="M165 120 C 255 72, 390 42, 520 38 L 520 120 Z"
          fill="#0B3B87"
          fillOpacity="0.88"
        />
        <path
          d="M270 120 C 350 96, 445 84, 520 82 L 520 120 Z"
          fill="#168B50"
          fillOpacity="0.28"
        />
      </svg>

      <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-y-4 gap-x-6">
        {/* Left: Vidhana Soudha Gold Silhouette + Government Identity */}
        <div className="flex items-center gap-4 min-w-0">
          <VidhanaSoudhaGoldSilhouette className="w-24 h-11 shrink-0" />
          <span className="hidden sm:block h-10 w-px bg-white/25 shrink-0" aria-hidden="true" />
          <div className="min-w-0 leading-snug">
            <p className="text-[16px] font-extrabold text-white tracking-tight">
              {tr(lang, 'Government of Karnataka', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ')}
            </p>
            <p className="text-[13.5px] font-semibold text-blue-100">
              {tr(
                lang,
                'Directorate of Municipal Administration · Smart Municipal Services for a Developed Karnataka',
                'ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ · ಅಭಿವೃದ್ಧಿ ಹೊಂದಿದ ಕರ್ನಾಟಕಕ್ಕಾಗಿ ಸ್ಮಾರ್ಟ್ ನಗರ ಪಾಲಿಕೆ ಸೇವೆಗಳು'
              )}
            </p>
          </div>
        </div>

        {/* Center: Verified Helpline & Official Support Email */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[14.5px]">
          <span className="hidden xl:block h-9 w-px bg-white/30" aria-hidden="true" />
          <div className="space-y-1">
            <button
              type="button"
              onClick={onOpenContact}
              className="flex items-center gap-2 text-white hover:text-[#FFC928] transition-colors cursor-pointer"
            >
              <Phone className="w-4 h-4 text-[#FFC928] shrink-0" />
              <span className="font-bold tabular-nums">
                {tr(lang, `Helpline : ${helplineNumber}`, `ಸಹಾಯವಾಣಿ : ${helplineNumber}`)}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenContact}
              className="flex items-center gap-2 text-blue-50 font-semibold hover:text-[#FFC928] transition-colors cursor-pointer"
            >
              <Mail className="w-4 h-4 text-[#FFC928] shrink-0" />
              <span>{supportEmail}</span>
            </button>
          </div>

          <span className="hidden md:block h-9 w-px bg-white/30" aria-hidden="true" />

          <div className="flex items-center gap-2 text-white">
            <MapPin className="w-4 h-4 text-[#FFC928] shrink-0" />
            <span className="font-bold whitespace-nowrap">
              {tr(lang, 'Karnataka State, India', 'ಕರ್ನಾಟಕ ರಾಜ್ಯ, ಭಾರತ')}
            </span>
          </div>
        </div>

        {/* Right: Social Icons + Clean City... Green Karnataka... */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            {socialChannels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={onOpenContact}
                aria-label={`${ch.label} — ${tr(lang, 'Official Karnataka Municipal Channels', 'ಅಧಿಕೃತ ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಸಂಪರ್ಕ')}`}
                className="w-9 h-9 rounded-full border border-white/45 bg-white/12 hover:bg-[#FFC928] hover:border-[#FFC928] hover:text-[#06265B] text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                {ch.svg}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 pl-1">
            <span
              className="text-[16.5px] sm:text-[17.5px] font-bold italic tracking-tight text-[#FFC928] whitespace-nowrap"
              style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
            >
              {tr(lang, 'Clean City... Green Karnataka...', 'ಸ್ವಚ್ಛ ನಗರ... ಹಸಿರು ಕರ್ನಾಟಕ...')}
            </span>
            <Leaf className="w-4 h-4 text-[#34D399] fill-[#168B50] shrink-0" />
          </div>
        </div>
      </div>
    </footer>
  );
};
