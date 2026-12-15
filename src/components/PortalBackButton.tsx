import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { tr } from '../i18n/translations.ts';
import type { LangCode } from '../types/index.ts';

export type BackButtonVariant = 'surface' | 'dark' | 'subtle';

interface PortalBackButtonProps {
  lang: LangCode;
  onClick: () => void;
  label?: string;
  title?: string;
  disabled?: boolean;
  variant?: BackButtonVariant;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Consistent Karnataka Municipal Queue Back button with left-arrow icon.
 * Supports English and Kannada and adapts cleanly to light, dark, and header surfaces.
 */
export const PortalBackButton: React.FC<PortalBackButtonProps> = ({
  lang,
  onClick,
  label,
  title,
  disabled = false,
  variant = 'surface',
  size = 'md',
  className = '',
}) => {
  const resolvedLabel = label || tr(lang, 'Back', 'ಹಿಂದೆ');
  const isSm = size === 'sm';

  const variantClasses =
    variant === 'dark'
      ? `${isSm ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm'} rounded-xl border border-white/25 bg-white/12 hover:bg-white/22 text-white font-bold shadow-xs`
      : variant === 'subtle'
        ? `${isSm ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-xs'} rounded-lg font-bold text-[#0756C8] dark:text-sky-300 hover:text-[#06265B] dark:hover:text-white hover:bg-[#EAF3FF] dark:hover:bg-slate-800`
        : `${isSm ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-1.5 text-xs sm:text-sm'} rounded-xl border border-[#C5DAF7] dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-[#EAF3FF] dark:hover:bg-slate-800 text-[#06265B] dark:text-sky-200 font-extrabold shadow-xs`;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title || resolvedLabel}
      aria-label={title || resolvedLabel}
      className={`inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
        disabled ? 'opacity-45 cursor-not-allowed pointer-events-none' : 'cursor-pointer active:scale-[0.98]'
      } ${variantClasses} ${className}`}
    >
      <ArrowLeft className={`${isSm ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0 stroke-[2.25]`} />
      <span>{resolvedLabel}</span>
    </button>
  );
};

interface PageBackBarProps {
  lang: LangCode;
  canGoBack: boolean;
  onBack: () => void;
  currentLabel?: string;
  previousLabel?: string | null;
}

/**
 * Compact, consistent page-level Back navigation strip rendered across
 * Administrator, Municipal Officer, and Citizen Dashboard views.
 */
export const PageBackBar: React.FC<PageBackBarProps> = ({
  lang,
  canGoBack,
  onBack,
  currentLabel,
  previousLabel,
}) => {
  return (
    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/85 dark:bg-slate-900/80 border border-[#CFE0F8] dark:border-slate-800 px-3 py-2 shadow-2xs print:hidden">
      <div className="flex items-center gap-2.5 min-w-0">
        <PortalBackButton
          lang={lang}
          onClick={onBack}
          disabled={!canGoBack}
          title={
            canGoBack
              ? previousLabel
                ? tr(lang, `Back to ${previousLabel}`, `${previousLabel} ಗೆ ಹಿಂತಿರುಗಿ`)
                : tr(lang, 'Go to previous page', 'ಹಿಂದಿನ ಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ')
              : tr(lang, 'Currently on main dashboard page', 'ಪ್ರಸ್ತುತ ಮುಖ್ಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಪುಟದಲ್ಲಿದ್ದೀರಿ')
          }
        />
        {canGoBack && previousLabel ? (
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
            {tr(lang, 'Previous:', 'ಹಿಂದಿನದು:')}{' '}
            <span className="font-bold text-[#0756C8] dark:text-sky-300">{previousLabel}</span>
          </span>
        ) : !canGoBack ? (
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
            {tr(lang, 'Main Dashboard', 'ಮುಖ್ಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್')}
          </span>
        ) : null}
      </div>

      {currentLabel && (
        <span className="text-xs font-extrabold text-[#06265B] dark:text-slate-200 truncate">
          {currentLabel}
        </span>
      )}
    </div>
  );
};
