import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { localizedName, tr } from '../i18n/translations.ts';
import type { District, LangCode, MunicipalOffice, Taluk } from '../types/index.ts';
import { SearchableLocationSelect, buildLocationSearchText } from './SearchableLocationSelect.tsx';

export type UlbFilterKey =
  | 'all'
  | 'municipal_corporation'
  | 'city_municipal_council'
  | 'town_municipal_council'
  | 'town_panchayat';

interface SearchableOfficeSelectorProps {
  offices: MunicipalOffice[];
  districts: District[];
  taluks: Taluk[];
  selectedOfficeId: number;
  onSelectOffice: (officeId: number) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  lang: LangCode;
}

function matchesUlbFilter(officeType: string, filter: UlbFilterKey): boolean {
  if (filter === 'all') return true;
  const lower = (officeType || '').toLowerCase();
  switch (filter) {
    case 'municipal_corporation':
      return lower.includes('city corporation') || lower.includes('municipal corporation');
    case 'city_municipal_council':
      return lower.includes('city municipal council') || lower.includes('(cmc)');
    case 'town_municipal_council':
      return lower.includes('town municipal council') || lower.includes('(tmc)');
    case 'town_panchayat':
      return lower.includes('town panchayat') || lower.includes('pattana panchayat');
    default:
      return true;
  }
}

export function formatUlbTypeLabel(officeType: string, lang: LangCode): string {
  const lower = (officeType || '').toLowerCase();
  if (lower.includes('city corporation') || lower.includes('municipal corporation')) {
    return tr(lang, 'Municipal Corporation', 'ಮಹಾನಗರ ಪಾಲಿಕೆ');
  }
  if (lower.includes('city municipal council') || lower.includes('(cmc)')) {
    return tr(lang, 'City Municipal Council', 'ನಗರಸಭೆ');
  }
  if (lower.includes('town municipal council') || lower.includes('(tmc)')) {
    return tr(lang, 'Town Municipal Council', 'ಪುರಸಭೆ');
  }
  if (lower.includes('town panchayat')) {
    return tr(lang, 'Town Panchayat', 'ಪಟ್ಟಣ ಪಂಚಾಯತಿ');
  }
  return officeType || tr(lang, 'Municipal Office', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ');
}

export const SearchableOfficeSelector: React.FC<SearchableOfficeSelectorProps> = ({
  offices,
  districts,
  taluks,
  selectedOfficeId,
  onSelectOffice,
  onRefresh,
  refreshing = false,
  lang,
}) => {
  const [open, setOpen] = useState(false);
  const [nameQuery, setNameQuery] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [talukFilter, setTalukFilter] = useState('');
  const [ulbFilter, setUlbFilter] = useState<UlbFilterKey>('all');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const districtMap = useMemo(() => {
    const map = new Map<number, District>();
    for (const d of districts) map.set(d.id, d);
    return map;
  }, [districts]);

  const talukMap = useMemo(() => {
    const map = new Map<number, Taluk>();
    for (const tk of taluks) map.set(tk.id, tk);
    return map;
  }, [taluks]);

  const selectedOffice = useMemo(
    () => offices.find((o) => o.id === selectedOfficeId) || offices[0] || null,
    [offices, selectedOfficeId]
  );

  const availableTaluks = useMemo(() => {
    if (!districtFilter) return taluks;
    const distId = Number(districtFilter);
    return taluks.filter((tk) => tk.districtId === distId);
  }, [taluks, districtFilter]);

  const filteredOffices = useMemo(() => {
    const q = nameQuery.trim().toLowerCase();
    const distId = districtFilter ? Number(districtFilter) : null;
    const talukId = talukFilter ? Number(talukFilter) : null;

    return offices.filter((office) => {
      if (distId && office.districtId !== distId) return false;
      if (talukId && office.talukId !== talukId) return false;
      if (!matchesUlbFilter(office.officeType, ulbFilter)) return false;

      if (!q) return true;
      const dist = districtMap.get(office.districtId);
      const taluk = talukMap.get(office.talukId);
      const haystack = [
        office.nameEn,
        office.nameKn,
        office.officeCode,
        office.officeType,
        dist?.nameEn || '',
        dist?.nameKn || '',
        taluk?.nameEn || '',
        taluk?.nameKn || '',
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [offices, nameQuery, districtFilter, talukFilter, ulbFilter, districtMap, talukMap]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[role="listbox"]')) return;
      if (containerRef.current && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const hasActiveFilters = Boolean(
    nameQuery.trim() || districtFilter || talukFilter || ulbFilter !== 'all'
  );

  const resetFilters = () => {
    setNameQuery('');
    setDistrictFilter('');
    setTalukFilter('');
    setUlbFilter('all');
  };

  const selectedDistrict = selectedOffice ? districtMap.get(selectedOffice.districtId) : null;
  const selectedTaluk = selectedOffice ? talukMap.get(selectedOffice.talukId) : null;

  const ulbTabs: Array<{ key: UlbFilterKey; labelEn: string; labelKn: string }> = [
    { key: 'all', labelEn: 'All Types', labelKn: 'ಎಲ್ಲಾ ವಿಧಗಳು' },
    { key: 'municipal_corporation', labelEn: 'Municipal Corporation', labelKn: 'ಮಹಾನಗರ ಪಾಲಿಕೆ' },
    { key: 'city_municipal_council', labelEn: 'City Municipal Council', labelKn: 'ನಗರಸಭೆ' },
    { key: 'town_municipal_council', labelEn: 'Town Municipal Council', labelKn: 'ಪುರಸಭೆ' },
    { key: 'town_panchayat', labelEn: 'Town Panchayat', labelKn: 'ಪಟ್ಟಣ ಪಂಚಾಯತಿ' },
  ];

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Selected Municipal Office Card */}
      <div className="bg-white border border-slate-200/90 rounded-xl shadow-xs px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-[#0645A8]/10 text-[#0645A8] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#0645A8]">
              {tr(lang, 'Selected Municipal Office', 'ಆಯ್ಕೆಮಾಡಿದ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')}
            </p>
            <div className="flex items-center gap-2.5 flex-wrap mt-0.5">
              <h2 className="text-sm sm:text-base font-bold text-[#172554] leading-snug">
                {selectedOffice
                  ? localizedName(lang, selectedOffice)
                  : tr(lang, 'Select Municipal Office', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಆಯ್ಕೆಮಾಡಿ')}
              </h2>
            </div>
            {selectedOffice && (
              <p className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap mt-1">
                <MapPin className="w-3.5 h-3.5 text-[#0645A8] shrink-0" />
                <span>{selectedDistrict ? localizedName(lang, selectedDistrict) : '—'}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>{selectedTaluk ? localizedName(lang, selectedTaluk) : '—'}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>{formatUlbTypeLabel(selectedOffice.officeType, lang)}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap shrink-0">
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            aria-haspopup="dialog"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg border border-slate-300 bg-white hover:bg-[#F1F5FB] hover:border-[#0645A8] text-[#082B60] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{tr(lang, 'Switch Office', 'ಕಚೇರಿ ಬದಲಿಸಿ')}</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg border border-[#0645A8]/40 bg-[#F1F5FB] hover:bg-[#0645A8] hover:text-white text-[#082B60] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{tr(lang, 'Refresh Queue', 'ಸರತಿ ನವೀಕರಿಸಿ')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Searchable Office Selection Dropdown */}
      {open && (
        <div
          role="dialog"
          aria-label={tr(lang, 'Search Municipal Offices', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಹುಡುಕಿ')}
          className="absolute left-0 right-0 mt-2 z-50 bg-white border border-slate-300 rounded-xl shadow-xl overflow-hidden"
        >
          <div className="p-4 bg-[#F1F5FB] border-b border-slate-200 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              {/* Search Office Name */}
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={nameQuery}
                  onChange={(e) => setNameQuery(e.target.value)}
                  placeholder={tr(
                    lang,
                    'Search Office Name, District or Taluk...',
                    'ಕಚೇರಿ ಹೆಸರು, ಜಿಲ್ಲೆ ಅಥವಾ ತಾಲೂಕು ಹುಡುಕಿ...'
                  )}
                  className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-slate-300 bg-white text-[#172554] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0645A8]/25 focus:border-[#0645A8]"
                />
                {nameQuery && (
                  <button
                    type="button"
                    onClick={() => setNameQuery('')}
                    aria-label={tr(lang, 'Clear search', 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Search by District */}
              <div className="md:col-span-4">
                <SearchableLocationSelect
                  kind="district"
                  lang={lang}
                  value={districtFilter}
                  onChange={(nextDist) => {
                    setDistrictFilter(nextDist);
                    setTalukFilter('');
                  }}
                  emptyOption={{
                    value: '',
                    label: tr(lang, 'All Districts', 'ಎಲ್ಲಾ ಜಿಲ್ಲೆಗಳು'),
                  }}
                  options={districts.map((d) => ({
                    value: String(d.id),
                    label: localizedName(lang, d),
                    searchText: buildLocationSearchText(d),
                  }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-[#172554]"
                />
              </div>

              {/* Search by Taluk */}
              <div className="md:col-span-3">
                <SearchableLocationSelect
                  kind="taluk"
                  lang={lang}
                  value={talukFilter}
                  onChange={(nextTaluk) => setTalukFilter(nextTaluk)}
                  emptyOption={{
                    value: '',
                    label: tr(lang, 'All Taluks', 'ಎಲ್ಲಾ ತಾಲೂಕುಗಳು'),
                  }}
                  options={availableTaluks.map((tk) => ({
                    value: String(tk.id),
                    label: localizedName(lang, tk),
                    searchText: buildLocationSearchText(tk),
                  }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-[#172554]"
                />
              </div>
            </div>

            {/* ULB Type Filter Buttons */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {ulbTabs.map((tab) => {
                  const active = ulbFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setUlbFilter(tab.key)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#082B60] text-white'
                          : 'bg-white text-[#172554] border border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {tr(lang, tab.labelEn, tab.labelKn)}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  {tr(
                    lang,
                    `${filteredOffices.length} of ${offices.length} offices`,
                    `${offices.length} ರಲ್ಲಿ ${filteredOffices.length} ಕಚೇರಿಗಳು`
                  )}
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 font-semibold text-[#0645A8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'Reset', 'ಮರುಹೊಂದಿಸಿ')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Scrollable Office List */}
          <div className="max-h-72 sm:max-h-80 overflow-y-auto divide-y divide-slate-100">
            {filteredOffices.length === 0 ? (
              <div className="py-10 px-4 text-center">
                <p className="text-sm font-semibold text-[#172554]">
                  {tr(lang, 'No Results Found', 'ಯಾವುದೇ ಫಲಿತಾಂಶ ಕಂಡುಬಂದಿಲ್ಲ')}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {tr(
                    lang,
                    'Try adjusting the office name, district, taluk, or municipal body type filter.',
                    'ಕಚೇರಿ ಹೆಸರು, ಜಿಲ್ಲೆ, ತಾಲೂಕು ಅಥವಾ ನಗರ ಸ್ಥಳೀಯ ಸಂಸ್ಥೆಯ ವಿಧದ ಫಿಲ್ಟರ್ ಬದಲಾಯಿಸಿ ಪ್ರಯತ್ನಿಸಿ.'
                  )}
                </p>
              </div>
            ) : (
              filteredOffices.map((office) => {
                const dist = districtMap.get(office.districtId);
                const taluk = talukMap.get(office.talukId);
                const isSelected = office.id === selectedOfficeId;
                return (
                  <button
                    key={office.id}
                    type="button"
                    onClick={() => {
                      onSelectOffice(office.id);
                      setOpen(false);
                    }}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#0645A8]/5' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-sm font-semibold truncate ${
                            isSelected ? 'text-[#082B60]' : 'text-[#172554]'
                          }`}
                        >
                          {localizedName(lang, office)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 truncate">
                        {tr(lang, 'District:', 'ಜಿಲ್ಲೆ:')}{' '}
                        <span className="font-medium text-[#172554]">
                          {dist ? localizedName(lang, dist) : '—'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        {tr(lang, 'Taluk:', 'ತಾಲೂಕು:')}{' '}
                        <span className="font-medium text-[#172554]">
                          {taluk ? localizedName(lang, taluk) : '—'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{formatUlbTypeLabel(office.officeType, lang)}</span>
                      </p>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#1355B8] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
