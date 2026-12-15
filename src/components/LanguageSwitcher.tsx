import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import type { LangCode } from '../types/index.ts';

interface LanguageSwitcherProps {
  lang: LangCode;
  onChange: (lang: LangCode) => void;
  variant?: 'light' | 'dark';
  compact?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  lang,
  onChange,
  variant = 'light',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const activeLabel = lang === 'en' ? 'English' : 'ಕನ್ನಡ';

  const triggerClass =
    variant === 'dark'
      ? 'bg-white/10 hover:bg-white/20 text-white border border-white/20'
      : 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700';

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={lang === 'en' ? 'Select Language' : 'ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ'}
        className={`portal-btn inline-flex items-center gap-1.5 rounded font-medium ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-1.5 text-xs'
        } ${triggerClass}`}
      >
        <Globe className="w-3.5 h-3.5 shrink-0" />
        <span>{activeLabel}</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          className="portal-dropdown absolute right-0 mt-1.5 w-36 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-50"
        >
          <button
            type="button"
            role="option"
            aria-selected={lang === 'en'}
            onClick={() => {
              onChange('en');
              setOpen(false);
            }}
            className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors ${
              lang === 'en'
                ? 'bg-slate-100 dark:bg-slate-800 font-semibold text-[#0B2545] dark:text-white'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <span>English</span>
            {lang === 'en' && <Check className="w-3.5 h-3.5 text-emerald-600" />}
          </button>
          <button
            type="button"
            role="option"
            aria-selected={lang === 'kn'}
            onClick={() => {
              onChange('kn');
              setOpen(false);
            }}
            className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors ${
              lang === 'kn'
                ? 'bg-slate-100 dark:bg-slate-800 font-semibold text-[#0B2545] dark:text-white'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <span>ಕನ್ನಡ</span>
            {lang === 'kn' && <Check className="w-3.5 h-3.5 text-emerald-600" />}
          </button>
        </div>
      )}
    </div>
  );
};
