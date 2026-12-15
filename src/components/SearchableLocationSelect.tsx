import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { LangCode } from '../types/index.ts';

export interface SearchableLocationOption {
  value: string;
  label: string;
  /** Combined English + Kannada (and optional metadata) text used for instant bilingual filtering. */
  searchText?: string;
}

export function buildLocationSearchText(
  item: { nameEn: string; nameKn?: string | null },
  extra?: string
): string {
  return `${item.nameEn} ${item.nameKn || ''} ${extra || ''}`.trim();
}

interface SearchableLocationSelectProps {
  kind: 'district' | 'taluk';
  value: string;
  onChange: (nextValue: string) => void;
  options: SearchableLocationOption[];
  emptyOption?: { value: string; label: string };
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  required?: boolean;
  ariaLabel?: string;
  className?: string;
  wrapperClassName?: string;
  lang?: LangCode;
}

interface PopoverRect {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

export const SearchableLocationSelect: React.FC<SearchableLocationSelectProps> = ({
  kind,
  value,
  onChange,
  options,
  emptyOption,
  placeholder,
  searchPlaceholder,
  disabled = false,
  required = false,
  ariaLabel,
  className = '',
  wrapperClassName,
  lang = 'en',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [rect, setRect] = useState<PopoverRect | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const resolvedSearchPlaceholder =
    searchPlaceholder || (kind === 'district' ? 'Search District...' : 'Search Taluk...');

  const normalizedValue = String(value ?? '');

  // All selectable entries (empty/default option first, followed by district/taluk options)
  const allEntries = useMemo<SearchableLocationOption[]>(() => {
    if (!emptyOption) return options;
    return [
      {
        value: emptyOption.value,
        label: emptyOption.label,
        searchText: emptyOption.label,
      },
      ...options,
    ];
  }, [emptyOption, options]);

  const selectedEntry = useMemo(
    () => allEntries.find((opt) => String(opt.value) === normalizedValue) || null,
    [allEntries, normalizedValue]
  );

  // Instant case-insensitive filtering supporting both English & Kannada names
  const filteredEntries = useMemo<SearchableLocationOption[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries;
    // When actively searching, filter across actual District/Taluk options (and include emptyOption only if it matches)
    const tokens = q.split(/\s+/).filter(Boolean);
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.searchText || ''}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [allEntries, options, query]);

  const computePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const menuWidth = Math.min(Math.max(r.width, 240), viewportW - 16);
    const spaceBelow = viewportH - r.bottom;
    const spaceAbove = r.top;
    const openUpward = spaceBelow < 270 && spaceAbove > spaceBelow;
    const left = Math.max(8, Math.min(r.left, viewportW - menuWidth - 8));
    const top = openUpward ? Math.max(8, r.top - 6) : Math.min(viewportH - 8, r.bottom + 4);
    setRect({ top, left, width: menuWidth, openUpward });
  }, []);

  const closeMenu = useCallback(() => {
    setOpen(false);
    setQuery('');
    setHighlightedIdx(-1);
  }, []);

  const handleToggle = () => {
    if (disabled) return;
    if (open) {
      closeMenu();
    } else {
      computePosition();
      setOpen(true);
      setQuery('');
      setHighlightedIdx(0);
    }
  };

  // Focus search box whenever dropdown opens
  useEffect(() => {
    if (!open) return;
    computePosition();
    const raf = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, computePosition]);

  // Reposition on scroll/resize & close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      closeMenu();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
        triggerRef.current?.focus();
      }
    };
    const onViewportChange = () => computePosition();

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, closeMenu, computePosition]);

  // Close if component becomes disabled
  useEffect(() => {
    if (disabled && open) closeMenu();
  }, [disabled, open, closeMenu]);

  // Keep highlighted index valid when search results change
  useEffect(() => {
    if (!open) return;
    setHighlightedIdx(filteredEntries.length > 0 ? 0 : -1);
  }, [query, filteredEntries.length, open]);

  const handleSelectOption = (optValue: string) => {
    onChange(optValue);
    closeMenu();
    triggerRef.current?.focus();
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredEntries.length === 0) return;
      setHighlightedIdx((prev) => {
        const next = prev < filteredEntries.length - 1 ? prev + 1 : 0;
        const itemEl = listRef.current?.children[next] as HTMLElement | undefined;
        itemEl?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredEntries.length === 0) return;
      setHighlightedIdx((prev) => {
        const next = prev > 0 ? prev - 1 : filteredEntries.length - 1;
        const itemEl = listRef.current?.children[next] as HTMLElement | undefined;
        itemEl?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIdx >= 0 && highlightedIdx < filteredEntries.length) {
        handleSelectOption(filteredEntries[highlightedIdx].value);
      } else if (filteredEntries.length === 1) {
        handleSelectOption(filteredEntries[0].value);
      }
    }
  };

  const displayLabel =
    selectedEntry?.label ||
    emptyOption?.label ||
    placeholder ||
    (kind === 'district' ? 'Select District' : 'Select Taluk');

  const inferredWrapperClass =
    wrapperClassName ?? (className.includes('w-full') ? 'relative w-full' : 'relative inline-block max-w-full');

  return (
    <div className={inferredWrapperClass}>
      {/* Hidden input keeps native HTML5 required form validation intact */}
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          disabled={disabled}
          value={normalizedValue}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={handleToggle}
        className={`flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed ${className}`}
      >
        <span className="truncate block min-w-0 flex-1">{displayLabel}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 opacity-70 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        rect &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              top: rect.top,
              left: rect.left,
              width: rect.width,
              transform: rect.openUpward ? 'translateY(-100%)' : undefined,
              zIndex: 9999,
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
          >
            {/* Inside-dropdown Search Box */}
            <div className="p-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/70">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={resolvedSearchPlaceholder}
                  aria-label={resolvedSearchPlaceholder}
                  autoComplete="off"
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1557B0]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label={lang === 'kn' ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear search'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Filtered Options List */}
            <div
              ref={listRef}
              role="listbox"
              aria-label={
                ariaLabel ||
                (kind === 'district'
                  ? lang === 'kn'
                    ? 'ಜಿಲ್ಲೆ ಆಯ್ಕೆಗಳು'
                    : 'District options'
                  : lang === 'kn'
                    ? 'ತಾಲೂಕು ಆಯ್ಕೆಗಳು'
                    : 'Taluk options')
              }
              className="max-h-60 overflow-y-auto py-1 divide-y divide-slate-100/60 dark:divide-slate-800/60"
            >
              {filteredEntries.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <p>{lang === 'kn' ? 'ಯಾವುದೇ ಫಲಿತಾಂಶಗಳು ಕಂಡುಬಂದಿಲ್ಲ' : 'No Results Found'}</p>
                </div>
              ) : (
                filteredEntries.map((opt, idx) => {
                  const isSelected = String(opt.value) === normalizedValue;
                  const isHighlighted = idx === highlightedIdx;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedIdx(idx)}
                      onClick={() => handleSelectOption(opt.value)}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-sky-950/60 text-[#0B2545] dark:text-sky-200 font-bold'
                          : isHighlighted
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-[#1557B0] dark:text-sky-400 shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
