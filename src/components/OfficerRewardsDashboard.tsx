import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Gift,
  History,
  MapPin,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';
import { tr, translateError } from '../i18n/translations.ts';
import { RewardPassVerifierWidget } from './RewardQrVerificationPage.tsx';
import type { OfficerRewardsDashboardData } from './officerTypes.ts';

interface OfficerRewardsDashboardProps {
  lang: 'en' | 'kn';
  token: string | null;
  onOpenReportsTab?: () => void;
}

export const OfficerRewardsDashboard: React.FC<OfficerRewardsDashboardProps> = ({
  lang,
  token,
  onOpenReportsTab,
}) => {
  const [data, setData] = useState<OfficerRewardsDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Section 2 Search state
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selectedCitizenId, setSelectedCitizenId] = useState<number | null>(null);

  // Section 3 Catalogue search & status filter state
  const [catalogueSearch, setCatalogueSearch] = useState('');
  const [catalogueStatusFilter, setCatalogueStatusFilter] = useState<
    'all' | 'Active' | 'Inactive' | 'Out of Stock'
  >('all');

  // Section 4 Claim Monitoring filter state
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [claimStatusFilter, setClaimStatusFilter] = useState<string>('all');

  // Section 5 Redemption Monitoring search, status filter & expand state
  const [redemptionSearch, setRedemptionSearch] = useState('');
  const [redemptionStatusFilter, setRedemptionStatusFilter] = useState<'all' | 'completed' | 'cancelled'>('all');
  const [showFullRedemptions, setShowFullRedemptions] = useState(false);

  const loadDashboard = useCallback(
    async (opts?: {
      search?: string;
      departmentId?: string;
      claimStatus?: string;
      silent?: boolean;
    }) => {
      if (!token) return;
      const s = opts?.search !== undefined ? opts.search : appliedSearch;
      const d = opts?.departmentId !== undefined ? opts.departmentId : departmentFilter;
      const cs = opts?.claimStatus !== undefined ? opts.claimStatus : claimStatusFilter;

      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const params = new URLSearchParams();
        if (s.trim()) params.set('search', s.trim());
        if (d && d !== 'all') params.set('departmentId', d);
        if (cs && cs !== 'all') params.set('claimStatus', cs);
        const qs = params.toString();
        const res = await apiFetch<OfficerRewardsDashboardData>(
          `/api/employee/rewards-dashboard${qs ? `?${qs}` : ''}`,
          { token }
        );
        setData(res);
        setError(null);
      } catch (err: unknown) {
        setError(
          translateError(
            lang,
            err,
            'Unable to load Municipal Officer Rewards Dashboard.',
            'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಬಹುಮಾನ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
          )
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, appliedSearch, departmentFilter, claimStatusFilter]
  );

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    void loadDashboard({ search: searchInput.trim(), silent: true });
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedSearch('');
    setSelectedCitizenId(null);
    void loadDashboard({ search: '', silent: true });
  };

  const handleClaimFilterSearch = () => {
    void loadDashboard({
      departmentId: departmentFilter,
      claimStatus: claimStatusFilter,
      silent: true,
    });
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const selectedCitizenSummary = useMemo(() => {
    if (!data || selectedCitizenId === null) return null;
    const match = data.citizenRewardDetails.find((r) => r.citizenUserId === selectedCitizenId);
    if (!match) return null;
    return {
      citizenName: match.citizenName,
      citizenCode: match.citizenCode,
      availablePoints: match.availablePoints,
    };
  }, [data, selectedCitizenId]);

  const visibleCatalogue = useMemo(() => {
    const items = data?.catalogue || [];
    const q = catalogueSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (catalogueStatusFilter !== 'all' && item.statusLabel !== catalogueStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.titleEn.toLowerCase().includes(q) ||
        item.titleKn.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.descriptionEn.toLowerCase().includes(q) ||
        item.descriptionKn.toLowerCase().includes(q)
      );
    });
  }, [data?.catalogue, catalogueSearch, catalogueStatusFilter]);

  const filteredRedemptions = useMemo(() => {
    const list = data?.redemptionHistory || [];
    const q = redemptionSearch.trim().toLowerCase();
    return list.filter((r) => {
      if (selectedCitizenId !== null && r.citizenUserId !== selectedCitizenId) {
        return false;
      }
      if (redemptionStatusFilter === 'completed') {
        if (r.status !== 'completed' && r.status !== 'fulfilled') return false;
      } else if (redemptionStatusFilter === 'cancelled') {
        if (r.status !== 'cancelled') return false;
      }
      if (!q) return true;
      return (
        r.citizenName.toLowerCase().includes(q) ||
        r.citizenCode.toLowerCase().includes(q) ||
        r.rewardTitleEn.toLowerCase().includes(q) ||
        r.rewardTitleKn.toLowerCase().includes(q) ||
        r.rewardCode.toLowerCase().includes(q) ||
        r.transactionId.toLowerCase().includes(q)
      );
    });
  }, [data?.redemptionHistory, selectedCitizenId, redemptionSearch, redemptionStatusFilter]);

  const visibleRedemptions = useMemo(
    () => (showFullRedemptions ? filteredRedemptions : filteredRedemptions.slice(0, 10)),
    [filteredRedemptions, showFullRedemptions]
  );

  const visibleTransactions = useMemo(() => {
    const list = data?.applicationPriority.recentTransactions || [];
    const scoped =
      selectedCitizenId !== null
        ? list.filter((tx) => tx.citizenUserId === selectedCitizenId)
        : list;
    return scoped.slice(0, 10);
  }, [data?.applicationPriority.recentTransactions, selectedCitizenId]);

  const renderApprovalBadge = (status: string) => {
    if (status === 'Approved') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
          {tr(lang, 'Approved', 'ಅನುಮೋದಿಸಲಾಗಿದೆ')}
        </span>
      );
    }
    if (status === 'Rejected') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-100 text-rose-800 border border-rose-200">
          {tr(lang, 'Rejected', 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ')}
        </span>
      );
    }
    if (status === 'In Progress') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-sky-100 text-sky-800 border border-sky-200">
          {tr(lang, 'In Progress', 'ಪ್ರಗತಿಯಲ್ಲಿದೆ')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 border border-amber-200">
        {tr(lang, 'Pending', 'ಬಾಕಿ ಇದೆ')}
      </span>
    );
  };

  const renderRewardStatusBadge = (status: 'pending' | 'eligible' | 'claimed' | 'not_eligible') => {
    if (status === 'claimed') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
          {tr(lang, 'Claimed', 'ಪಡೆಯಲಾಗಿದೆ')}
        </span>
      );
    }
    if (status === 'eligible') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-blue-100 text-blue-800 border border-blue-200">
          {tr(lang, 'Eligible to Claim', 'ಪಡೆಯಲು ಅರ್ಹ')}
        </span>
      );
    }
    if (status === 'not_eligible') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-slate-100 text-slate-700 border border-slate-300">
          {tr(lang, 'Not Eligible', 'ಅರ್ಹವಲ್ಲ')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 border border-amber-200">
        {tr(lang, 'Pending', 'ಬಾಕಿ ಇದೆ')}
      </span>
    );
  };

  const renderCatalogueStatusBadge = (statusLabel: 'Active' | 'Inactive' | 'Out of Stock') => {
    if (statusLabel === 'Active') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
          {tr(lang, 'Active', 'ಸಕ್ರಿಯ')}
        </span>
      );
    }
    if (statusLabel === 'Out of Stock') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-100 text-rose-800 border border-rose-200">
          {tr(lang, 'Out of Stock', 'ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-slate-100 text-slate-700 border border-slate-300">
        {tr(lang, 'Inactive', 'ನಿಷ್ಕ್ರಿಯ')}
      </span>
    );
  };

  const renderPassUsageBadge = (usageStatus?: 'valid' | 'used' | 'expired' | 'cancelled') => {
    if (usageStatus === 'used') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-blue-100 text-blue-800 border border-blue-200">
          {tr(lang, 'Used', 'ಬಳಸಲಾಗಿದೆ')}
        </span>
      );
    }
    if (usageStatus === 'expired') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-100 text-rose-800 border border-rose-200">
          {tr(lang, 'Expired', 'ಅವಧಿ ಮುಗಿದಿದೆ')}
        </span>
      );
    }
    if (usageStatus === 'cancelled') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-slate-100 text-slate-700 border border-slate-300">
          {tr(lang, 'Cancelled', 'ರದ್ದಾಗಿದೆ')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
        {tr(lang, 'Valid', 'ಮಾನ್ಯ')}
      </span>
    );
  };

  if (loading && !data) {
    return (
      <div className="bg-white rounded-2xl border border-[#C5DAF7] p-10 text-center shadow-sm">
        <div className="w-8 h-8 border-3 border-[#0A3A8A] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm font-bold text-[#0A3A8A]">
          {tr(lang, 'Loading Municipal Officer Rewards Dashboard...', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಬಹುಮಾನ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ...')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-sm font-bold text-rose-800 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadDashboard({ silent: true })}
            className="px-3 py-1 rounded-lg bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
          >
            {tr(lang, 'Retry', 'ಮರುಪ್ರಯತ್ನಿಸಿ')}
          </button>
        </div>
      )}

      {/* Subtle Officer Scope & Read-Only Permission Strip */}
      {data && (
        <div className="px-4 py-2.5 rounded-xl bg-white border border-[#C5DAF7] shadow-2xs flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#0A3A8A]">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0D4DB8] shrink-0" />
            <span>
              {tr(lang, 'Assigned Office Scope:', 'ನಿಯೋಜಿತ ಕಚೇರಿ ವ್ಯಾಪ್ತಿ:')}{' '}
              <strong className="text-slate-900">
                {lang === 'kn' ? data.scope.officeNameKn : data.scope.officeNameEn}
              </strong>
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-600 font-semibold">
              {tr(
                lang,
                'Monitoring View Only — Citizens claim & redeem via Citizen Dashboard; Admin configures rewards.',
                'ಮೇಲ್ವಿಚಾರಣೆ ಮಾತ್ರ — ನಾಗರಿಕರು ತಮ್ಮ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಬಹುಮಾನ ಪಡೆಯುತ್ತಾರೆ ಮತ್ತು ವಿನಿಮಯ ಮಾಡುತ್ತಾರೆ.'
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard({ silent: true })}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EEF5FF] hover:bg-[#DCEBFF] text-[#0A3A8A] border border-[#C5DAF7] text-xs font-extrabold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Refresh Data', 'ಡೇಟಾ ರಿಫ್ರೆಶ್')}</span>
          </button>
        </div>
      )}

      {/* ==================== SECTION 1: REWARD OVERVIEW ==================== */}
      <section
        id="officer-rewards-overview"
        className="bg-white rounded-2xl border border-[#C5DAF7] shadow-sm overflow-hidden"
      >
        <div className="bg-gradient-to-r from-[#0A3A8A] via-[#0D4DB8] to-[#0A3A8A] px-5 py-3 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#FFC928] shrink-0" />
            <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight">
              {tr(lang, 'Reward Overview', 'ಬಹುಮಾನ ಅವಲೋಕನ')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenReportsTab ? onOpenReportsTab() : scrollToSection('officer-rewards-priority-tx')
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/22 text-white text-xs sm:text-[13px] font-extrabold transition-colors cursor-pointer"
          >
            <BarChart3 className="w-4 h-4 text-[#93C5FD]" />
            <span>{tr(lang, 'View Detailed Report', 'ವಿವರವಾದ ವರದಿ ನೋಡಿ')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* KPI 1 */}
          <div className="rounded-xl bg-[#EEF5FF] border border-[#C5DAF7] p-3.5 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white border border-[#C5DAF7] flex items-center justify-center shrink-0">
              <Users className="w-6 h-6 text-[#1D4ED8]" />
            </div>
            <div className="min-w-0">
              <p className="text-[12.5px] font-extrabold text-[#1E3A8A] leading-snug">
                {tr(lang, 'Total Citizens with Reward Points', 'ಬಹುಮಾನ ಅಂಕಗಳಿರುವ ನಾಗರಿಕರು')}
              </p>
              <p className="text-[26px] font-extrabold text-[#1D4ED8] leading-tight tabular-nums mt-0.5">
                {(data?.overview.totalCitizensWithPoints ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* KPI 2 */}
          <div className="rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] p-3.5 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white border border-[#BBF7D0] flex items-center justify-center shrink-0">
              <Gift className="w-6 h-6 text-[#15803D]" />
            </div>
            <div className="min-w-0">
              <p className="text-[12.5px] font-extrabold text-[#14532D] leading-snug">
                {tr(lang, 'Total Eligible Reward Claims', 'ಅರ್ಹ ಬಹುಮಾನ ಹಕ್ಕುಗಳು')}
              </p>
              <p className="text-[26px] font-extrabold text-[#15803D] leading-tight tabular-nums mt-0.5">
                {(data?.overview.totalEligibleClaims ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* KPI 3 */}
          <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3.5 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white border border-[#FED7AA] flex items-center justify-center shrink-0">
              <Clock className="w-6 h-6 text-[#EA580C]" />
            </div>
            <div className="min-w-0">
              <p className="text-[12.5px] font-extrabold text-[#9A3412] leading-snug">
                {tr(lang, 'Pending Reward Claims', 'ಬಾಕಿ ಬಹುಮಾನ ಹಕ್ಕುಗಳು')}
              </p>
              <p className="text-[26px] font-extrabold text-[#EA580C] leading-tight tabular-nums mt-0.5">
                {(data?.overview.pendingClaims ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* KPI 4 */}
          <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white border border-[#A7F3D0] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 text-[#059669]" />
            </div>
            <div className="min-w-0">
              <p className="text-[12.5px] font-extrabold text-[#065F46] leading-snug">
                {tr(lang, 'Successfully Claimed Rewards', 'ಯಶಸ್ವಿಯಾಗಿ ಪಡೆದ ಬಹುಮಾನಗಳು')}
              </p>
              <p className="text-[26px] font-extrabold text-[#059669] leading-tight tabular-nums mt-0.5">
                {(data?.overview.successfullyClaimed ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* KPI 5 */}
          <div className="rounded-xl bg-[#F5F3FF] border border-[#DDD6FE] p-3.5 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white border border-[#DDD6FE] flex items-center justify-center shrink-0">
              <Star className="w-6 h-6 text-[#7C3AED] fill-[#A78BFA]/40" />
            </div>
            <div className="min-w-0">
              <p className="text-[12.5px] font-extrabold text-[#4C1D95] leading-snug">
                {tr(lang, 'Total Reward Points (Earned)', 'ಒಟ್ಟು ಗಳಿಸಿದ ಬಹುಮಾನ ಅಂಕಗಳು')}
              </p>
              <p className="text-[26px] font-extrabold text-[#6D28D9] leading-tight tabular-nums mt-0.5">
                {(data?.overview.totalRewardPointsEarned ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== SECTION 2: CITIZEN REWARD DETAILS ==================== */}
      <section
        id="officer-rewards-citizen-details"
        className="bg-white rounded-2xl border border-[#C5DAF7] shadow-sm overflow-hidden"
      >
        <div className="bg-gradient-to-r from-[#0A3A8A] via-[#0D4DB8] to-[#0A3A8A] px-5 py-3 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <UserCheck className="w-5 h-5 text-[#93C5FD] shrink-0" />
            <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight">
              {tr(lang, 'Citizen Reward Details', 'ನಾಗರಿಕ ಬಹುಮಾನ ವಿವರಗಳು')}
            </h2>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={tr(
                  lang,
                  'Search by Name, Email, Mobile or Citizen ID...',
                  'ಹೆಸರು, ಇಮೇಲ್, ಮೊಬೈಲ್ ಅಥವಾ ಐಡಿ ಹುಡುಕಿ...'
                )}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-semibold border border-blue-200 focus:outline-none focus:ring-2 focus:ring-[#FFC928]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-[#1D6AE5] hover:bg-[#1558C4] text-white text-[13px] font-extrabold border border-white/25 cursor-pointer shrink-0"
            >
              {tr(lang, 'Search', 'ಹುಡುಕಿ')}
            </button>
            {appliedSearch && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold cursor-pointer shrink-0"
              >
                {tr(lang, 'Clear', 'ತೆರವುಗೊಳಿಸಿ')}
              </button>
            )}
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F1F6FF] border-b border-[#D6E4FA] text-[#0A3A8A] text-[13px] font-extrabold">
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Citizen Name', 'ನಾಗರಿಕ ಹೆಸರು')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Citizen ID', 'ನಾಗರಿಕ ಐಡಿ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Available Points', 'ಲಭ್ಯ ಅಂಕಗಳು')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Complaint ID', 'ದೂರು ಸಂಖ್ಯೆ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Category', 'ವರ್ಗ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Approval Status', 'ಅನುಮೋದನೆ ಸ್ಥಿತಿ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Reward Status', 'ಬಹುಮಾನ ಸ್ಥಿತಿ')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Claimed', 'ಪಡೆಯಲಾಗಿದೆ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13.5px]">
              {!data || data.citizenRewardDetails.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 font-semibold">
                    {tr(
                      lang,
                      'No citizen reward records found within your assigned Municipal Office and Departments.',
                      'ನಿಮ್ಮ ನಿಯೋಜಿತ ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಗಳಲ್ಲಿ ಯಾವುದೇ ನಾಗರಿಕ ಬಹುಮಾನ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.'
                    )}
                  </td>
                </tr>
              ) : (
                data.citizenRewardDetails.map((row, idx) => {
                  const isSelected = selectedCitizenId === row.citizenUserId;
                  return (
                    <tr
                      key={`${row.citizenUserId}-${row.complaintId ?? 'general'}-${idx}`}
                      onClick={() =>
                        setSelectedCitizenId((prev) =>
                          prev === row.citizenUserId ? null : row.citizenUserId
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#EEF5FF]' : 'hover:bg-slate-50/90'
                      }`}
                      title={tr(
                        lang,
                        'Click to inspect this citizen in Reward Summary & Transactions',
                        'ಬಹುಮಾನ ಸಾರಾಂಶದಲ್ಲಿ ಈ ನಾಗರಿಕರನ್ನು ವೀಕ್ಷಿಸಲು ಕ್ಲಿಕ್ ಮಾಡಿ'
                      )}
                    >
                      <td className="px-4 py-3 font-extrabold text-slate-900 whitespace-nowrap">
                        <div>{row.citizenName}</div>
                        <div className="text-[11.5px] font-medium text-slate-500">{row.citizenEmail}</div>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-700 whitespace-nowrap">
                        {row.citizenCode}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200 tabular-nums">
                          {row.availablePoints} {tr(lang, 'pts', 'ಅಂಕ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#0A3A8A] whitespace-nowrap">
                        {row.trackingNumber}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                        {lang === 'kn' ? row.categoryLabelKn : row.categoryLabelEn}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {row.complaintId !== null ? (
                          renderApprovalBadge(row.approvalStatus)
                        ) : (
                          <span className="text-xs font-semibold text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {renderRewardStatusBadge(row.rewardStatus)}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {row.claimed ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            {tr(lang, 'Yes', 'ಹೌದು')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-100 text-rose-700 border border-rose-200">
                            {tr(lang, 'No', 'ಇಲ್ಲ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ==================== SECTION 3: AVAILABLE REWARDS ==================== */}
      <section
        id="officer-rewards-catalogue"
        className="bg-white rounded-2xl border border-[#C5DAF7] shadow-sm overflow-hidden"
      >
        <div className="bg-gradient-to-r from-[#0A3A8A] via-[#0D4DB8] to-[#0A3A8A] px-5 py-3 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Gift className="w-5 h-5 text-[#FFC928] shrink-0" />
            <div>
              <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight">
                {tr(lang, 'Available Rewards', 'ಲಭ್ಯವಿರುವ ಬಹುಮಾನಗಳು')}
              </h2>
              <p className="text-[11px] font-semibold text-blue-100">
                {tr(
                  lang,
                  'Read-only overview of all Administrator-configured available rewards and live stock availability',
                  'ಆಡಳಿತಾಧಿಕಾರಿ ಸಂರಚಿಸಿದ ಎಲ್ಲಾ ಲಭ್ಯವಿರುವ ಬಹುಮಾನಗಳು ಮತ್ತು ಪ್ರಸ್ತುತ ಸ್ಟಾಕ್ ಮಾಹಿತಿ (ವೀಕ್ಷಣೆ ಮಾತ್ರ)'
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-60">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={catalogueSearch}
                onChange={(e) => setCatalogueSearch(e.target.value)}
                placeholder={tr(lang, 'Search reward name, ID or info...', 'ಬಹುಮಾನದ ಹೆಸರು ಅಥವಾ ಐಡಿ ಹುಡುಕಿ...')}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-semibold border border-blue-200 focus:outline-none focus:ring-2 focus:ring-[#FFC928]"
              />
            </div>
            <select
              value={catalogueStatusFilter}
              onChange={(e) =>
                setCatalogueStatusFilter(
                  e.target.value as 'all' | 'Active' | 'Inactive' | 'Out of Stock'
                )
              }
              aria-label={tr(lang, 'Filter available rewards by status', 'ಸ್ಥಿತಿಯ ಮೂಲಕ ಲಭ್ಯವಿರುವ ಬಹುಮಾನಗಳನ್ನು ಫಿಲ್ಟರ್ ಮಾಡಿ')}
              className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-[13px] font-bold border border-blue-200 cursor-pointer"
            >
              <option value="all">{tr(lang, 'All Status', 'ಎಲ್ಲಾ ಸ್ಥಿತಿ')}</option>
              <option value="Active">{tr(lang, 'Active', 'ಸಕ್ರಿಯ')}</option>
              <option value="Inactive">{tr(lang, 'Inactive', 'ನಿಷ್ಕ್ರಿಯ')}</option>
              <option value="Out of Stock">{tr(lang, 'Out of Stock', 'ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ')}</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F1F6FF] border-b border-[#D6E4FA] text-[#0A3A8A] text-[13px] font-extrabold">
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Reward Name', 'ಬಹುಮಾನದ ಹೆಸರು')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Reward ID', 'ಬಹುಮಾನ ಐಡಿ')}</th>
                <th className="px-4 py-3">{tr(lang, 'Description', 'ವಿವರಣೆ')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Required Points', 'ಅಗತ್ಯ ಅಂಕಗಳು')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Total Stock', 'ಒಟ್ಟು ಸ್ಟಾಕ್')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Per Citizen Limit', 'ಪ್ರತಿ ನಾಗರಿಕ ಮಿತಿ')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Remaining Stock', 'ಉಳಿದ ಸ್ಟಾಕ್')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13.5px]">
              {visibleCatalogue.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 font-semibold">
                    {tr(lang, 'No rewards match the selected search or status filter.', 'ಆಯ್ಕೆ ಮಾಡಿದ ಹುಡುಕಾಟ ಅಥವಾ ಸ್ಥಿತಿಗೆ ಯಾವುದೇ ಬಹುಮಾನಗಳು ಕಂಡುಬಂದಿಲ್ಲ.')}
                  </td>
                </tr>
              ) : (
                visibleCatalogue.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/90">
                    <td className="px-4 py-3 font-extrabold text-slate-900">
                      <div>{lang === 'kn' ? item.titleKn : item.titleEn}</div>
                      {item.officeRedemptionsCount > 0 && (
                        <div className="text-[11px] font-bold text-[#0D4DB8]">
                          {item.officeRedemptionsCount}{' '}
                          {tr(lang, 'redeemed in this office', 'ಈ ಕಚೇರಿಯಲ್ಲಿ ವಿನಿಮಯ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-[#0A3A8A] whitespace-nowrap">
                      {item.code}
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-medium max-w-md space-y-1">
                      <p>{lang === 'kn' ? item.descriptionKn : item.descriptionEn}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 font-bold text-[#0A3A8A]">
                          <Clock className="w-3 h-3" />
                          {tr(lang, `Valid ${item.validityDays ?? 90} days`, `${item.validityDays ?? 90} ದಿನಗಳ ಮಾನ್ಯತೆ`)}
                        </span>
                        {item.participatingLocations && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span className="truncate max-w-[260px]" title={item.participatingLocations}>
                              {item.participatingLocations}
                            </span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center font-extrabold text-[#0A3A8A] tabular-nums">
                      {item.requiredPoints.toLocaleString('en-IN')} {tr(lang, 'pts', 'ಅಂಕ')}
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-slate-700 tabular-nums">
                      {item.totalStockLimit !== null
                        ? item.totalStockLimit.toLocaleString('en-IN')
                        : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')}
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-slate-700 tabular-nums">
                      {item.maxRedemptionsPerCitizen !== null
                        ? item.maxRedemptionsPerCitizen.toLocaleString('en-IN')
                        : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')}
                    </td>
                    <td className="px-4 py-3 text-center font-extrabold text-slate-800 tabular-nums">
                      {item.remainingStock !== null
                        ? item.remainingStock.toLocaleString('en-IN')
                        : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {renderCatalogueStatusBadge(item.statusLabel)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ==================== SECTION 4: REWARD CLAIM MONITORING ==================== */}
      <section
        id="officer-rewards-claim-monitoring"
        className="bg-white rounded-2xl border border-[#C5DAF7] shadow-sm overflow-hidden"
      >
        <div className="bg-gradient-to-r from-[#0A3A8A] via-[#0D4DB8] to-[#0A3A8A] px-5 py-3 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Search className="w-5 h-5 text-[#93C5FD] shrink-0" />
            <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight">
              {tr(lang, 'Reward Claim Monitoring', 'ಬಹುಮಾನ ಹಕ್ಕು ಮೇಲ್ವಿಚಾರಣೆ')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={departmentFilter}
              onChange={(e) => {
                const next = e.target.value;
                setDepartmentFilter(next);
                void loadDashboard({ departmentId: next, silent: true });
              }}
              aria-label={tr(lang, 'Filter by authorized department', 'ಇಲಾಖೆಯ ಮೂಲಕ ಫಿಲ್ಟರ್ ಮಾಡಿ')}
              className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-[13px] font-bold border border-blue-200 cursor-pointer"
            >
              <option value="all">{tr(lang, 'All Departments', 'ಎಲ್ಲಾ ಇಲಾಖೆಗಳು')}</option>
              {(data?.scope.assignedDepartments || []).map((dept) => (
                <option key={dept.departmentId} value={String(dept.departmentId)}>
                  {lang === 'kn' ? dept.nameKn : dept.nameEn}
                </option>
              ))}
            </select>

            <select
              value={claimStatusFilter}
              onChange={(e) => {
                const next = e.target.value;
                setClaimStatusFilter(next);
                void loadDashboard({ claimStatus: next, silent: true });
              }}
              aria-label={tr(lang, 'Filter by claim status', 'ಹಕ್ಕು ಸ್ಥಿತಿಯ ಮೂಲಕ ಫಿಲ್ಟರ್ ಮಾಡಿ')}
              className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-[13px] font-bold border border-blue-200 cursor-pointer"
            >
              <option value="all">{tr(lang, 'All Status', 'ಎಲ್ಲಾ ಸ್ಥಿತಿ')}</option>
              <option value="claimed">{tr(lang, 'Claimed', 'ಪಡೆಯಲಾಗಿದೆ')}</option>
              <option value="eligible">{tr(lang, 'Eligible to Claim', 'ಪಡೆಯಲು ಅರ್ಹ')}</option>
              <option value="pending">{tr(lang, 'Pending', 'ಬಾಕಿ ಇದೆ')}</option>
              <option value="not_eligible">{tr(lang, 'Not Eligible', 'ಅರ್ಹವಲ್ಲ')}</option>
            </select>

            <button
              type="button"
              onClick={handleClaimFilterSearch}
              className="px-4 py-1.5 rounded-lg bg-[#1D6AE5] hover:bg-[#1558C4] text-white text-[13px] font-extrabold border border-white/25 cursor-pointer"
            >
              {tr(lang, 'Search', 'ಹುಡುಕಿ')}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F1F6FF] border-b border-[#D6E4FA] text-[#0A3A8A] text-[13px] font-extrabold">
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Citizen Name', 'ನಾಗರಿಕ ಹೆಸರು')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Citizen ID', 'ನಾಗರಿಕ ಐಡಿ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Complaint ID', 'ದೂರು ಸಂಖ್ಯೆ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Category', 'ವರ್ಗ')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Eligible Points', 'ಅರ್ಹ ಅಂಕಗಳು')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Claim Status', 'ಹಕ್ಕು ಸ್ಥಿತಿ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Claim Date & Time', 'ಪಡೆದ ದಿನಾಂಕ ಮತ್ತು ಸಮಯ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13.5px]">
              {!data || data.rewardClaimMonitoring.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 font-semibold">
                    {tr(
                      lang,
                      'No complaint reward claims match the selected filters.',
                      'ಆಯ್ಕೆ ಮಾಡಿದ ಫಿಲ್ಟರ್‌ಗಳಿಗೆ ಯಾವುದೇ ದೂರು ಬಹುಮಾನ ಹಕ್ಕುಗಳು ಹೊಂದಿಕೆಯಾಗುವುದಿಲ್ಲ.'
                    )}
                  </td>
                </tr>
              ) : (
                data.rewardClaimMonitoring.map((row) => (
                  <tr key={row.complaintId ?? row.trackingNumber} className="hover:bg-slate-50/90">
                    <td className="px-4 py-3 font-extrabold text-slate-900 whitespace-nowrap">
                      {row.citizenName}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-700 whitespace-nowrap">
                      {row.citizenCode}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-[#0A3A8A] whitespace-nowrap">
                      {row.trackingNumber}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                      {lang === 'kn' ? row.categoryLabelKn : row.categoryLabelEn}
                    </td>
                    <td className="px-4 py-3 text-center font-extrabold text-slate-900 tabular-nums whitespace-nowrap">
                      {row.eligiblePoints} {tr(lang, 'pts', 'ಅಂಕ')}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {renderRewardStatusBadge(row.rewardStatus)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12.5px] font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                      {row.claimDateTime ? formatIstDateTime(row.claimDateTime) : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ==================== SECTION 5: REWARD TRACKING ==================== */}
      <section
        id="officer-rewards-redemption-history"
        className="bg-white rounded-2xl border border-[#C5DAF7] shadow-sm overflow-hidden"
      >
        <div className="bg-gradient-to-r from-[#0A3A8A] via-[#0D4DB8] to-[#0A3A8A] px-5 py-3 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-[#FFC928] shrink-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight">
                  {tr(lang, 'Reward Tracking', 'ಬಹುಮಾನ ಟ್ರ್ಯಾಕಿಂಗ್')}
                </h2>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold text-[#FFE082]">
                  {tr(lang, 'Read-Only Officer View', 'ಅಧಿಕಾರಿ ವೀಕ್ಷಣೆ ಮಾತ್ರ')}
                </span>
              </div>
              <p className="text-[11px] font-semibold text-blue-100">
                {tr(
                  lang,
                  'Live Citizen reward tracking within your assigned Municipal Office. Citizens redeem directly from Citizen Dashboard.',
                  'ನಿಮ್ಮ ನಿಯೋಜಿತ ಕಚೇರಿ ವ್ಯಾಪ್ತಿಯ ನಾಗರಿಕ ಬಹುಮಾನ ಟ್ರ್ಯಾಕಿಂಗ್ (ನಾಗರಿಕರು ತಮ್ಮ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ವಿನಿಮಯ ಮಾಡುತ್ತಾರೆ).'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={redemptionSearch}
                onChange={(e) => setRedemptionSearch(e.target.value)}
                placeholder={tr(lang, 'Citizen, Reward, Tx ID...', 'ನಾಗರಿಕ, ಬಹುಮಾನ, ವಹಿವಾಟು...')}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-semibold border border-blue-200 focus:outline-none focus:ring-2 focus:ring-[#FFC928]"
              />
            </div>
            <select
              value={redemptionStatusFilter}
              onChange={(e) =>
                setRedemptionStatusFilter(e.target.value as 'all' | 'completed' | 'cancelled')
              }
              aria-label={tr(lang, 'Filter reward tracking by status', 'ಬಹುಮಾನ ಟ್ರ್ಯಾಕಿಂಗ್ ಸ್ಥಿತಿ ಫಿಲ್ಟರ್ ಮಾಡಿ')}
              className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-[13px] font-bold border border-blue-200 cursor-pointer"
            >
              <option value="all">{tr(lang, 'All Status', 'ಎಲ್ಲಾ ಸ್ಥಿತಿ')}</option>
              <option value="completed">{tr(lang, 'Success', 'ಯಶಸ್ವಿ')}</option>
              <option value="cancelled">{tr(lang, 'Cancelled', 'ರದ್ದಾಗಿದೆ')}</option>
            </select>
            {filteredRedemptions.length > 10 && (
              <button
                type="button"
                onClick={() => setShowFullRedemptions((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-[#0A3A8A] text-xs sm:text-[13px] font-extrabold shadow-xs cursor-pointer"
              >
                <span>
                  {showFullRedemptions
                    ? tr(lang, 'Show Recent', 'ಇತ್ತೀಚಿನದು')
                    : tr(lang, `View All (${filteredRedemptions.length})`, `ಎಲ್ಲಾ ನೋಡಿ (${filteredRedemptions.length})`)}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F1F6FF] border-b border-[#D6E4FA] text-[#0A3A8A] text-[13px] font-extrabold">
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Citizen Name', 'ನಾಗರಿಕ ಹೆಸರು')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Citizen ID', 'ನಾಗರಿಕ ಐಡಿ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Redeemed Reward Name', 'ವಿನಿಮಯ ಮಾಡಿದ ಬಹುಮಾನ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Reward ID', 'ಬಹುಮಾನ ಐಡಿ')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Points Deducted', 'ಕಡಿತಗೊಂಡ ಅಂಕಗಳು')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Transaction ID', 'ವಹಿವಾಟು ಸಂಖ್ಯೆ')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tr(lang, 'Date & Time', 'ದಿನಾಂಕ ಮತ್ತು ಸಮಯ')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Redemption Status', 'ವಿನಿಮಯ ಸ್ಥಿತಿ')}</th>
                <th className="px-4 py-3 whitespace-nowrap text-center">{tr(lang, 'Pass Usage Status', 'ಪಾಸ್ ಬಳಕೆ ಸ್ಥಿತಿ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13.5px]">
              {visibleRedemptions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500 font-semibold">
                    {tr(
                      lang,
                      'No citizen reward redemption transactions match your current filter within this Municipal Office scope.',
                      'ನಿಮ್ಮ ಕಚೇರಿ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ಫಿಲ್ಟರ್‌ಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಯಾವುದೇ ಬಹುಮಾನ ವಿನಿಮಯ ವಹಿವಾಟುಗಳು ಕಂಡುಬಂದಿಲ್ಲ.'
                    )}
                  </td>
                </tr>
              ) : (
                visibleRedemptions.map((rd) => (
                  <tr key={rd.id} className="hover:bg-slate-50/90">
                    <td className="px-4 py-3 font-extrabold text-slate-900 whitespace-nowrap">
                      {rd.citizenName}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-700 whitespace-nowrap">
                      {rd.citizenCode}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {lang === 'kn' ? rd.rewardTitleKn : rd.rewardTitleEn}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-[#0A3A8A] whitespace-nowrap">
                      {rd.rewardCode}
                    </td>
                    <td className="px-4 py-3 text-center font-extrabold text-amber-800 tabular-nums whitespace-nowrap">
                      -{rd.pointsDeducted} {tr(lang, 'pts', 'ಅಂಕ')}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-[#0A3A8A] whitespace-nowrap">
                      {rd.transactionId}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12.5px] font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                      <div>{formatIstDateTime(rd.createdAt)}</div>
                      {rd.validUntil && (
                        <div className="text-[11px] text-emerald-700 font-semibold">
                          {tr(lang, 'Valid:', 'ಮಾನ್ಯತೆ:')} {formatIstDateTime(rd.validUntil)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {rd.status === 'cancelled' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-100 text-rose-800 border border-rose-200">
                          {tr(lang, 'Cancelled', 'ರದ್ದಾಗಿದೆ')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          {rd.status === 'completed' || rd.status === 'fulfilled'
                            ? tr(lang, 'Success', 'ಯಶಸ್ವಿ')
                            : rd.status}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <div className="flex flex-col items-center gap-0.5">
                        {renderPassUsageBadge(rd.usageStatus)}
                        {rd.usageStatus === 'used' && (rd.usedLocation || rd.usedAt) && (
                          <span
                            className="text-[10.5px] text-slate-500 max-w-[150px] truncate"
                            title={`${rd.usedLocation || ''}${rd.usedByName ? ` · ${rd.usedByName}` : ''}`}
                          >
                            {rd.usedLocation || (rd.usedAt ? formatIstDateTime(rd.usedAt) : '')}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ==================== SECTION 6: AUTHORIZED QR REWARD PASS VERIFICATION ==================== */}
      {data?.scope.canVerifyRewardPasses && (
        <section
          id="officer-rewards-qr-verification"
          className="bg-white rounded-2xl border border-[#C5DAF7] shadow-sm overflow-hidden"
        >
          <div className="bg-gradient-to-r from-[#0A3A8A] via-[#0D4DB8] to-[#0A3A8A] px-5 py-3 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <QrCode className="w-5 h-5 text-[#FFC928] shrink-0" />
              <div>
                <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight">
                  {tr(lang, 'Verify Citizen Digital Reward Pass (QR / Token)', 'ನಾಗರಿಕ ಡಿಜಿಟಲ್ ಬಹುಮಾನ ಪಾಸ್ ಪರಿಶೀಲನೆ (QR / ಟೋಕನ್)')}
                </h2>
                <p className="text-[11px] font-semibold text-blue-100">
                  {tr(
                    lang,
                    'Scan or enter a Citizen Digital Reward Pass QR token to validate authenticity and mark it as USED at participating locations.',
                    'ಭಾಗವಹಿಸುವ ಸ್ಥಳಗಳಲ್ಲಿ ನಾಗರಿಕರ ಡಿಜಿಟಲ್ ಪಾಸ್ QR ಟೋಕನ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಬಳಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿ.'
                  )}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-300/40 text-[11px] font-extrabold text-emerald-100">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Authorized Verifier', 'ಅಧಿಕೃತ ಪರಿಶೀಲಕರು')}</span>
            </span>
          </div>
          <div className="p-4">
            <RewardPassVerifierWidget
              lang={lang}
              token={token}
              compact
              onMarkedUsed={() => void loadDashboard({ silent: true })}
            />
          </div>
        </section>
      )}

      {/* ==================== SECTION 7: APPLICATION PRIORITY & TRANSACTION HISTORY ==================== */}
      <section
        id="officer-rewards-priority-tx"
        className="bg-white rounded-2xl border border-[#C5DAF7] shadow-sm overflow-hidden"
      >
        <div className="bg-gradient-to-r from-[#0A3A8A] via-[#0D4DB8] to-[#0A3A8A] px-5 py-3 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Star className="w-5 h-5 text-[#FFC928] fill-[#FFC928] shrink-0" />
            <h2 className="text-[17px] sm:text-[18px] font-extrabold tracking-tight">
              {tr(lang, 'Application Priority & Transaction History', 'ಅರ್ಜಿ ಆದ್ಯತೆ ಮತ್ತು ವಹಿವಾಟು ಇತಿಹಾಸ')}
            </h2>
          </div>
          {selectedCitizenSummary && (
            <button
              type="button"
              onClick={() => setSelectedCitizenId(null)}
              className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold cursor-pointer"
            >
              {tr(lang, 'Reset to Office Summary', 'ಕಚೇರಿ ಸಾರಾಂಶಕ್ಕೆ ಹಿಂತಿರುಗಿ')}
            </button>
          )}
        </div>

        <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Card: Priority Thresholds (Existing Rules) */}
          <div className="lg:col-span-4 rounded-xl bg-[#F8FBFF] border border-[#D6E4FA] p-4 flex flex-col justify-between">
            <div>
              <h3 className="text-[15px] font-extrabold text-[#0A3A8A] mb-3">
                {tr(lang, 'Priority Thresholds (Existing Rules)', 'ಆದ್ಯತೆ ಮಿತಿಗಳು (ಪ್ರಸ್ತುತ ನಿಯಮಗಳು)')}
              </h3>

              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-white border border-[#DCE8FA]">
                  <Star className="w-5 h-5 text-[#F59E0B] fill-[#FBBF24] shrink-0" />
                  <div className="text-[14px] font-extrabold text-[#0A3A8A]">
                    <span>{tr(lang, 'Second Priority', 'ಎರಡನೇ ಆದ್ಯತೆ')}</span>
                    <span className="mx-2 text-slate-400">:</span>
                    <span className="text-slate-900 tabular-nums">
                      {data?.applicationPriority.priorityConfig.secondPriorityPoints ?? 50}{' '}
                      {tr(lang, 'Points', 'ಅಂಕಗಳು')}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-white border border-[#DCE8FA]">
                  <Star className="w-5 h-5 text-[#D97706] fill-[#F59E0B] shrink-0" />
                  <div className="text-[14px] font-extrabold text-[#0A3A8A]">
                    <span>{tr(lang, 'First Priority', 'ಮೊದಲ ಆದ್ಯತೆ')}</span>
                    <span className="mx-2 text-slate-400">:</span>
                    <span className="text-slate-900 tabular-nums">
                      {data?.applicationPriority.priorityConfig.firstPriorityPoints ?? 100}{' '}
                      {tr(lang, 'Points', 'ಅಂಕಗಳು')}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {(data?.applicationPriority.priorityApplications.length ?? 0) > 0 && (
              <div className="mt-3 pt-3 border-t border-[#DCE8FA]">
                <p className="text-[12px] font-extrabold text-[#0A3A8A] mb-1.5">
                  {tr(lang, 'Priority Applications in Office', 'ಕಚೇರಿಯಲ್ಲಿನ ಆದ್ಯತೆ ಅರ್ಜಿಗಳು')} (
                  {data?.applicationPriority.priorityApplications.length})
                </p>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {data?.applicationPriority.priorityApplications.slice(0, 4).map((app) => (
                    <div
                      key={app.applicationId}
                      className="flex items-center justify-between gap-2 text-[12px] bg-white px-2.5 py-1.5 rounded-lg border border-slate-100"
                    >
                      <span className="font-mono font-bold text-[#0A3A8A] truncate">
                        {app.applicationNumber}
                      </span>
                      <span className="font-bold text-amber-800 shrink-0">
                        {app.priorityLevel === 'first_priority'
                          ? tr(lang, '1st', '1ನೇ')
                          : tr(lang, '2nd', '2ನೇ')}{' '}
                        ({app.rewardPointsUsed} {tr(lang, 'pts', 'ಅಂಕ')})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Middle Card: Recent Transactions */}
          <div className="lg:col-span-5 rounded-xl bg-[#F8FBFF] border border-[#D6E4FA] p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-[15px] font-extrabold text-[#0A3A8A]">
                {tr(lang, 'Recent Transactions', 'ಇತ್ತೀಚಿನ ವಹಿವಾಟುಗಳು')}
              </h3>
              {selectedCitizenSummary && (
                <span className="text-[11.5px] font-extrabold text-[#0D4DB8]">
                  {selectedCitizenSummary.citizenName} ({selectedCitizenSummary.citizenCode})
                </span>
              )}
            </div>

            {visibleTransactions.length === 0 ? (
              <p className="text-sm font-semibold text-slate-500 py-6 text-center">
                {tr(lang, 'No reward transactions found yet.', 'ಯಾವುದೇ ಬಹುಮಾನ ವಹಿವಾಟುಗಳು ಇನ್ನೂ ಕಂಡುಬಂದಿಲ್ಲ.')}
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {visibleTransactions.map((tx) => {
                  const isCredit = tx.points >= 0;
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white border border-[#E2ECFB]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums shrink-0 ${
                            isCredit
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-orange-100 text-orange-800 border border-orange-200'
                          }`}
                        >
                          {isCredit ? `+${tx.points}` : tx.points} {tr(lang, 'pts', 'ಅಂಕ')}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-slate-900 truncate" title={tx.reason}>
                            {tx.reason}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500 truncate">
                            {tx.citizenName} ({tx.citizenCode})
                            {tx.referenceCode ? ` · ${tx.referenceCode}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11.5px] font-mono font-semibold text-slate-600 whitespace-nowrap shrink-0 tabular-nums">
                        {formatIstDateTime(tx.createdAt)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Card: Reward Summary */}
          <div className="lg:col-span-3 rounded-xl bg-[#F8FBFF] border border-[#D6E4FA] p-4 flex flex-col justify-between">
            <h3 className="text-[15px] font-extrabold text-[#0A3A8A]">
              {tr(lang, 'Reward Summary', 'ಬಹುಮಾನ ಸಾರಾಂಶ')}
            </h3>

            <div className="my-4 flex items-center justify-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <Trophy className="w-9 h-9 text-[#F59E0B]" />
              </div>
              <div className="text-left">
                <p className="text-[34px] font-extrabold text-[#0A3A8A] leading-none tabular-nums">
                  {(
                    selectedCitizenSummary?.availablePoints ??
                    data?.overview.totalAvailablePoints ??
                    0
                  ).toLocaleString('en-IN')}
                </p>
                <p className="text-[13.5px] font-extrabold text-[#1E40AF] mt-1">
                  {tr(lang, 'Available Points', 'ಲಭ್ಯ ಅಂಕಗಳು')}
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#DCE8FA] text-[12px] font-bold text-slate-600 flex items-center justify-between gap-2">
              <span>
                {selectedCitizenSummary
                  ? `${selectedCitizenSummary.citizenName} (${selectedCitizenSummary.citizenCode})`
                  : tr(
                      lang,
                      `Office Total (${data?.overview.scopedCitizensCount ?? 0} Citizens)`,
                      `ಕಚೇರಿ ಒಟ್ಟು (${data?.overview.scopedCitizensCount ?? 0} ನಾಗರಿಕರು)`
                    )}
              </span>
              <span className="font-mono text-[#0A3A8A]">
                -{data?.overview.totalRedeemedPoints ?? 0} {tr(lang, 'pts', 'ಅಂಕ')}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
