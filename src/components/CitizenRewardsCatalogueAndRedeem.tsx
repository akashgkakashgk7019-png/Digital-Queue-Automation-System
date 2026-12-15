import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  Download,
  Gift,
  History,
  Lock,
  MapPin,
  QrCode,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { tr, translateError } from '../i18n/translations.ts';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';
import {
  type DigitalRewardReceiptData,
  downloadRewardReceiptPdf,
} from '../lib/rewardReceiptPdf.ts';
import { DigitalRewardReceiptModal } from './DigitalRewardReceiptModal.tsx';
import { PortalBackButton } from './PortalBackButton.tsx';
import type { CitizenRewardWalletData } from './citizenTypes.ts';

interface RedemptionReceipt extends DigitalRewardReceiptData {
  balanceBefore: number;
  balanceAfter: number;
  remainingStockAfter: number | null;
}

interface CitizenRewardsCatalogueAndRedeemProps {
  lang: 'en' | 'kn';
  token: string | null;
  wallet: CitizenRewardWalletData | null;
  fallbackAvailablePoints: number;
  onRefreshWallet: () => Promise<void>;
  onError: (message: string) => void;
  onSuccessBanner: (message: string) => void;
}

export const CitizenRewardsCatalogueAndRedeem: React.FC<CitizenRewardsCatalogueAndRedeemProps> = ({
  lang,
  token,
  wallet,
  fallbackAvailablePoints,
  onRefreshWallet,
  onError,
  onSuccessBanner,
}) => {
  // Section 1: Redeemable Rewards Catalogue search & status filter
  const [catalogueSearch, setCatalogueSearch] = useState('');
  const [catalogueStatusFilter, setCatalogueStatusFilter] = useState<
    'all' | 'active' | 'inactive' | 'out_of_stock'
  >('all');

  // Section 2: Redeem Rewards interactive selection, confirmation dialog & receipt state
  const [redeemFilter, setRedeemFilter] = useState<'all_active' | 'eligible_only'>('all_active');
  const [selectedRewardId, setSelectedRewardId] = useState<number | null>(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<RedemptionReceipt | null>(null);
  const [activeReceiptModal, setActiveReceiptModal] = useState<DigitalRewardReceiptData | null>(null);
  const [downloadingPdfTxId, setDownloadingPdfTxId] = useState<string | null>(null);

  const availablePoints = wallet?.summary.availablePoints ?? fallbackAvailablePoints ?? 0;
  const allCatalogItems = wallet?.catalog || [];

  // Catalogue filtered list (all Admin-configured rewards, active & inactive)
  const filteredCatalogue = useMemo(() => {
    const q = catalogueSearch.trim().toLowerCase();
    return allCatalogItems.filter((item) => {
      if (catalogueStatusFilter === 'active' && item.statusLabel !== 'Active') return false;
      if (catalogueStatusFilter === 'inactive' && item.statusLabel !== 'Inactive') return false;
      if (catalogueStatusFilter === 'out_of_stock' && item.statusLabel !== 'Out of Stock') return false;
      if (q) {
        const hay = `${item.titleEn} ${item.titleKn} ${item.code} ${item.descriptionEn} ${item.descriptionKn}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allCatalogItems, catalogueSearch, catalogueStatusFilter]);

  // Redeem Rewards workspace items (active rewards; can toggle Eligible Only)
  const redeemableCards = useMemo(() => {
    const activeItems = allCatalogItems.filter((item) => item.isActive);
    if (redeemFilter === 'eligible_only') {
      return activeItems.filter((item) => item.canRedeem);
    }
    return activeItems;
  }, [allCatalogItems, redeemFilter]);

  // Keep a valid selected reward for smooth UX
  useEffect(() => {
    if (allCatalogItems.length === 0) {
      setSelectedRewardId(null);
      return;
    }
    if (selectedRewardId !== null && allCatalogItems.some((i) => i.id === selectedRewardId)) {
      return;
    }
    const firstEligible = allCatalogItems.find((i) => i.canRedeem);
    const firstActive = allCatalogItems.find((i) => i.isActive);
    setSelectedRewardId((firstEligible || firstActive || allCatalogItems[0]).id);
  }, [allCatalogItems, selectedRewardId]);

  const selectedReward = useMemo(
    () => allCatalogItems.find((i) => i.id === selectedRewardId) || null,
    [allCatalogItems, selectedRewardId]
  );

  const handleOpenConfirmModal = () => {
    if (!selectedReward || !selectedReward.canRedeem) return;
    setLocalError(null);
    setConfirmModalOpen(true);
  };

  const handleExecuteRedemption = async () => {
    if (!token || !selectedReward || redeeming) return;
    setRedeeming(true);
    setLocalError(null);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `rdm-${selectedReward.id}-${crypto.randomUUID()}`
          : `rdm-${selectedReward.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const res = await apiFetch<RedemptionReceipt>('/api/citizen/rewards/redeem', {
        method: 'POST',
        token,
        idempotencyKey,
        body: {
          rewardId: selectedReward.id,
          confirmed: true,
          idempotencyKey,
        },
      });

      setConfirmModalOpen(false);
      setLastReceipt(res);
      setActiveReceiptModal(res);
      onSuccessBanner(
        tr(
          lang,
          `Reward redeemed successfully! Redemption ID: ${res.transactionId}. Deducted ${res.pointsDeducted} pts — Updated Balance: ${res.balanceAfter} pts.`,
          `ಬಹುಮಾನ ಯಶಸ್ವಿಯಾಗಿ ರಿಡೀಮ್ ಆಗಿದೆ! ವಿನಿಮಯ ಸಂಖ್ಯೆ: ${res.transactionId}. ${res.pointsDeducted} ಅಂಕ ಕಡಿತಗೊಂಡಿದೆ — ಉಳಿದ ಬ್ಯಾಲೆನ್ಸ್: ${res.balanceAfter} ಅಂಕ.`
        )
      );
      await onRefreshWallet();
    } catch (err: unknown) {
      const msg = translateError(
        lang,
        err,
        'Unable to complete reward redemption.',
        'ಬಹುಮಾನ ರಿಡೀಮ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
      );
      setLocalError(msg);
      onError(msg);
      setConfirmModalOpen(false);
    } finally {
      setRedeeming(false);
    }
  };

  const handleQuickDownloadPdf = async (receipt: DigitalRewardReceiptData) => {
    setDownloadingPdfTxId(receipt.transactionId);
    try {
      await downloadRewardReceiptPdf(receipt, lang);
    } catch (err) {
      onError(
        translateError(
          lang,
          err,
          'Unable to generate receipt PDF.',
          'ರಸೀದಿ PDF ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setDownloadingPdfTxId(null);
    }
  };

  const scrollToRedemptionHistory = () => {
    const el = document.getElementById('citizen-redemption-history');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderPassUsageBadge = (usageStatus: 'valid' | 'used' | 'expired' | 'cancelled') => {
    if (usageStatus === 'used') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800">
          {tr(lang, 'USED', 'ಬಳಸಲಾಗಿದೆ')}
        </span>
      );
    }
    if (usageStatus === 'expired') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800">
          {tr(lang, 'EXPIRED', 'ಅವಧಿ ಮುಗಿದಿದೆ')}
        </span>
      );
    }
    if (usageStatus === 'cancelled') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-100 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:text-slate-300">
          {tr(lang, 'CANCELLED', 'ರದ್ದಾಗಿದೆ')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
        {tr(lang, 'VALID', 'ಮಾನ್ಯ')}
      </span>
    );
  };

  const renderStatusBadge = (statusLabel: 'Active' | 'Inactive' | 'Out of Stock') => {
    if (statusLabel === 'Active') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
          {tr(lang, 'Active', 'ಸಕ್ರಿಯ')}
        </span>
      );
    }
    if (statusLabel === 'Out of Stock') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800">
          {tr(lang, 'Out of Stock', 'ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-slate-100 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
        {tr(lang, 'Inactive', 'ನಿಷ್ಕ್ರಿಯ')}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* ========================================================================
          SECTION 1: REDEEMABLE REWARDS CATALOGUE (INFORMATION DIRECTORY)
          Read-only directory of ALL Admin-configured municipal rewards
      ======================================================================== */}
      <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="bg-gradient-to-r from-[#0B2545] to-[#1557B0] px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#FFC928] shrink-0" />
            <div>
              <h2 className="text-base font-extrabold tracking-tight">
                {tr(lang, 'Redeemable Rewards Catalogue', 'ವಿನಿಮಯ ಮಾಡಬಹುದಾದ ಬಹುಮಾನಗಳ ಪಟ್ಟಿ')}
              </h2>
              <p className="text-xs text-blue-100 font-medium">
                {tr(
                  lang,
                  'Official municipal reward information configured by Administrators (view-only directory)',
                  'ಆಡಳಿತಾಧಿಕಾರಿಗಳು ಸಂರಚಿಸಿದ ಅಧಿಕೃತ ನಗರ ಪಾಲಿಕೆ ಬಹುಮಾನಗಳ ಮಾಹಿತಿ ಪಟ್ಟಿ'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 md:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={catalogueSearch}
                onChange={(e) => setCatalogueSearch(e.target.value)}
                placeholder={tr(lang, 'Search reward name, ID...', 'ಬಹುಮಾನದ ಹೆಸರು, ಐಡಿ ಹುಡುಕಿ...')}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 text-xs font-semibold border border-blue-200 focus:outline-none focus:ring-2 focus:ring-[#FFC928]"
              />
            </div>
            <select
              value={catalogueStatusFilter}
              onChange={(e) =>
                setCatalogueStatusFilter(
                  e.target.value as 'all' | 'active' | 'inactive' | 'out_of_stock'
                )
              }
              aria-label={tr(lang, 'Filter catalogue by status', 'ಸ್ಥಿತಿಯ ಮೂಲಕ ಫಿಲ್ಟರ್ ಮಾಡಿ')}
              className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-bold border border-blue-200 cursor-pointer"
            >
              <option value="all">{tr(lang, 'All Status', 'ಎಲ್ಲಾ ಸ್ಥಿತಿ')}</option>
              <option value="active">{tr(lang, 'Active', 'ಸಕ್ರಿಯ')}</option>
              <option value="inactive">{tr(lang, 'Inactive', 'ನಿಷ್ಕ್ರಿಯ')}</option>
              <option value="out_of_stock">{tr(lang, 'Out of Stock', 'ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ')}</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[#0B2545] dark:text-sky-300 font-extrabold">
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
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredCatalogue.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 font-semibold">
                    {tr(
                      lang,
                      'No municipal rewards match your search or status filter.',
                      'ನಿಮ್ಮ ಹುಡುಕಾಟ ಅಥವಾ ಫಿಲ್ಟರ್‌ಗೆ ಯಾವುದೇ ಬಹುಮಾನಗಳು ಹೊಂದಿಕೆಯಾಗುವುದಿಲ್ಲ.'
                    )}
                  </td>
                </tr>
              ) : (
                filteredCatalogue.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                      {lang === 'kn' ? item.titleKn : item.titleEn}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-[#1557B0] dark:text-sky-400 whitespace-nowrap">
                      {item.code}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300 max-w-md space-y-1">
                      <p>{lang === 'kn' ? item.descriptionKn : item.descriptionEn}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Clock className="w-3 h-3 text-[#1557B0] dark:text-sky-400" />
                          {tr(lang, `Valid ${item.validityDays || 90} days`, `${item.validityDays || 90} ದಿನಗಳ ಮಾನ್ಯತೆ`)}
                        </span>
                        {item.participatingLocations && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="truncate max-w-[260px]" title={item.participatingLocations}>
                              {item.participatingLocations}
                            </span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                      {item.requiredPoints} {tr(lang, 'pts', 'ಅಂಕ')}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {item.totalStockLimit != null
                        ? item.totalStockLimit.toLocaleString('en-IN')
                        : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {item.maxRedemptionsPerCitizen != null
                        ? item.maxRedemptionsPerCitizen
                        : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-extrabold text-slate-900 dark:text-white">
                      {item.stockRemaining != null
                        ? item.stockRemaining.toLocaleString('en-IN')
                        : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {renderStatusBadge(item.statusLabel)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ========================================================================
          SECTION 2: REDEEM REWARDS (INTERACTIVE POINTS EXCHANGE WORKSPACE)
          Visually distinct card selector + checkout summary + confirmation dialog
      ======================================================================== */}
      <section className="bg-white dark:bg-slate-900 rounded-xl border-2 border-[#1557B0]/25 dark:border-sky-800/60 shadow-sm overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-[#EEF5FF] via-white to-[#FFFBEB] dark:from-slate-800 dark:via-slate-900 dark:to-slate-800 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B2545] text-[#FFC928] flex items-center justify-center shrink-0 shadow-xs">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0B2545] dark:text-white">
                {tr(lang, 'Redeem Rewards', 'ಬಹುಮಾನಗಳನ್ನು ರಿಡೀಮ್ ಮಾಡಿ')}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tr(
                  lang,
                  'Select an available reward below, verify your balance and limits, and confirm to exchange your points.',
                  'ಕೆಳಗಿನ ಲಭ್ಯವಿರುವ ಬಹುಮಾನವನ್ನು ಆಯ್ಕೆಮಾಡಿ, ನಿಮ್ಮ ಬ್ಯಾಲೆನ್ಸ್ ಮತ್ತು ಮಿತಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ನಂತರ ಅಂಕಗಳನ್ನು ವಿನಿಮಯ ಮಾಡಲು ದೃಢೀಕರಿಸಿ.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setRedeemFilter('all_active')}
                className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                  redeemFilter === 'all_active'
                    ? 'bg-[#0B2545] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {tr(lang, 'All Available', 'ಎಲ್ಲಾ ಲಭ್ಯ')}
              </button>
              <button
                type="button"
                onClick={() => setRedeemFilter('eligible_only')}
                className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                  redeemFilter === 'eligible_only'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {tr(lang, 'Eligible Now', 'ಈಗ ಅರ್ಹ')}
              </button>
            </div>

            <div className="px-3.5 py-2 rounded-xl bg-[#0B2545] text-white flex items-center gap-2 shadow-xs">
              <Coins className="w-4 h-4 text-[#FFC928]" />
              <div className="leading-tight">
                <p className="text-[10px] uppercase tracking-wide text-blue-200 font-bold">
                  {tr(lang, 'Your Wallet Balance', 'ನಿಮ್ಮ ಬ್ಯಾಲೆನ್ಸ್')}
                </p>
                <p className="text-sm font-mono font-extrabold tabular-nums">
                  {availablePoints} {tr(lang, 'pts', 'ಅಂಕ')}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Success Receipt Card after completed redemption */}
        {lastReceipt && (
          <div className="mx-5 mt-5 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5 text-xs">
                <p className="text-sm font-extrabold text-emerald-950 dark:text-emerald-200">
                  {tr(lang, 'SUCCESSFULLY REDEEMED — Digital Reward Receipt & QR Pass Ready', 'ಯಶಸ್ವಿಯಾಗಿ ರಿಡೀಮ್ ಆಗಿದೆ — ಡಿಜಿಟಲ್ ರಸೀದಿ ಮತ್ತು QR ಪಾಸ್ ಸಿದ್ಧ')}
                </p>
                <p className="text-emerald-900 dark:text-emerald-300 font-semibold">
                  {lastReceipt.rewardTitle} ({lastReceipt.rewardCode})
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[12px] text-emerald-900 dark:text-emerald-200 pt-0.5">
                  <span>
                    <strong>{tr(lang, 'Redemption ID:', 'ವಿನಿಮಯ ಸಂಖ್ಯೆ:')}</strong> {lastReceipt.transactionId}
                  </span>
                  <span>
                    <strong>{tr(lang, 'Points Deducted:', 'ಕಡಿತ:')}</strong> -{lastReceipt.pointsDeducted} {tr(lang, 'pts', 'ಅಂಕ')}
                  </span>
                  <span>
                    <strong>{tr(lang, 'Updated Balance:', 'ಹೊಸ ಬ್ಯಾಲೆನ್ಸ್:')}</strong> {lastReceipt.balanceAfter} {tr(lang, 'pts', 'ಅಂಕ')}
                  </span>
                  {lastReceipt.validUntil && (
                    <span>
                      <strong>{tr(lang, 'Valid Until:', 'ಮಾನ್ಯತೆ:')}</strong> {formatIstDateTime(lastReceipt.validUntil)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveReceiptModal(lastReceipt)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B2545] hover:bg-[#1557B0] text-white text-xs font-extrabold cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'View Digital Pass & QR', 'ಡಿಜಿಟಲ್ ಪಾಸ್ ಮತ್ತು QR ನೋಡಿ')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickDownloadPdf(lastReceipt)}
                    disabled={downloadingPdfTxId === lastReceipt.transactionId}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {downloadingPdfTxId === lastReceipt.transactionId
                        ? tr(lang, 'Generating PDF...', 'PDF ಸಿದ್ಧವಾಗುತ್ತಿದೆ...')
                        : tr(lang, 'Download Receipt PDF', 'ರಸೀದಿ PDF ಡೌನ್‌ಲೋಡ್')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={scrollToRedemptionHistory}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-400 bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200 text-xs font-bold hover:bg-emerald-100/60 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'View in My Redemption History', 'ಇತಿಹಾಸದಲ್ಲಿ ನೋಡಿ')}</span>
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLastReceipt(null)}
              className="p-1.5 rounded-lg text-emerald-800 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/40 cursor-pointer"
              aria-label={tr(lang, 'Dismiss receipt', 'ರಸೀದಿ ಮುಚ್ಚಿ')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {localError && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-3 text-xs font-bold text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{localError}</span>
            </div>
            <button
              type="button"
              onClick={() => setLocalError(null)}
              className="text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
            >
              {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
            </button>
          </div>
        )}

        {/* Two-column Interactive Redemption Workspace: Selectable Reward Cards (Left) + Checkout Panel (Right) */}
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 7 columns: Selectable Reward Cards */}
          <div className="lg:col-span-7 space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {tr(lang, 'Step 1 — Choose a Reward to Redeem', 'ಹಂತ 1 — ರಿಡೀಮ್ ಮಾಡಲು ಬಹುಮಾನ ಆಯ್ಕೆಮಾಡಿ')}
            </p>
            {redeemableCards.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 font-semibold">
                {redeemFilter === 'eligible_only'
                  ? tr(
                      lang,
                      'You do not currently have enough points or remaining limits for an active reward. Switch to "All Available" to view requirements.',
                      'ಪ್ರಸ್ತುತ ಸಕ್ರಿಯ ಬಹುಮಾನಕ್ಕೆ ಸಾಕಷ್ಟು ಅಂಕಗಳು ಅಥವಾ ಮಿತಿ ಲಭ್ಯವಿಲ್ಲ.'
                    )
                  : tr(lang, 'No active redeemable rewards are currently available.', 'ಯಾವುದೇ ಸಕ್ರಿಯ ಬಹುಮಾನಗಳು ಪ್ರಸ್ತುತ ಲಭ್ಯವಿಲ್ಲ.')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {redeemableCards.map((item) => {
                  const isSelected = selectedReward?.id === item.id;
                  const outOfStock = item.stockRemaining !== null && item.stockRemaining <= 0;
                  const limitReached =
                    item.maxRedemptionsPerCitizen != null &&
                    item.citizenRedeemedCount >= item.maxRedemptionsPerCitizen;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedRewardId(item.id);
                        setLocalError(null);
                      }}
                      className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                        isSelected
                          ? 'border-[#1557B0] bg-[#EEF5FF]/70 dark:bg-sky-950/30 shadow-sm'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#1557B0]/50'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-[#1557B0] dark:text-sky-400 bg-blue-50 dark:bg-sky-950/60 px-2 py-0.5 rounded">
                            {item.code}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-[#0B2545] text-[#FFC928] text-xs font-mono font-extrabold shrink-0">
                            {item.requiredPoints} {tr(lang, 'pts', 'ಅಂಕ')}
                          </span>
                        </div>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                          {lang === 'kn' ? item.titleKn : item.titleEn}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {lang === 'kn' ? item.descriptionKn : item.descriptionEn}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                        <span className="font-semibold text-slate-600 dark:text-slate-400">
                          {item.stockRemaining != null
                            ? tr(lang, `Stock: ${item.stockRemaining}`, `ಸ್ಟಾಕ್: ${item.stockRemaining}`)
                            : tr(lang, 'Stock: Unlimited', 'ಸ್ಟಾಕ್: ಅನಿಯಮಿತ')}
                          {' · '}
                          {tr(lang, `${item.validityDays || 90}d`, `${item.validityDays || 90} ದಿನ`)}
                        </span>
                        {item.canRedeem ? (
                          <span className="inline-flex items-center gap-1 font-extrabold text-emerald-700 dark:text-emerald-400">
                            <Sparkles className="w-3 h-3" />
                            {tr(lang, 'Eligible', 'ಅರ್ಹ')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400">
                            <Lock className="w-3 h-3" />
                            {outOfStock
                              ? tr(lang, 'Out of Stock', 'ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ')
                              : limitReached
                                ? tr(lang, 'Limit Reached', 'ಮಿತಿ ತಲುಪಿದೆ')
                                : tr(lang, `Need ${item.requiredPoints - availablePoints} more pts`, `ಇನ್ನೂ ${item.requiredPoints - availablePoints} ಅಂಕ ಬೇಕು`)}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right 5 columns: Selected Reward Checkout & Balance Verification Panel */}
          <div className="lg:col-span-5">
            <div className="h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-5 flex flex-col justify-between gap-4">
              {!selectedReward ? (
                <div className="my-auto text-center py-8 text-xs text-slate-500 font-semibold">
                  {tr(lang, 'Select a reward card on the left to view redemption details.', 'ವಿವರಗಳನ್ನು ನೋಡಲು ಎಡಭಾಗದ ಬಹುಮಾನವನ್ನು ಆಯ್ಕೆಮಾಡಿ.')}
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-[#0B2545] dark:text-sky-300">
                        {tr(lang, 'Step 2 — Review & Redeem', 'ಹಂತ 2 — ಪರಿಶೀಲಿಸಿ ಮತ್ತು ರಿಡೀಮ್ ಮಾಡಿ')}
                      </p>
                      {renderStatusBadge(selectedReward.statusLabel)}
                    </div>

                    <div>
                      <p className="text-base font-extrabold text-slate-900 dark:text-white">
                        {lang === 'kn' ? selectedReward.titleKn : selectedReward.titleEn}
                      </p>
                      <p className="text-xs font-mono font-bold text-[#1557B0] dark:text-sky-400 mt-0.5">
                        {tr(lang, 'Reward ID:', 'ಬಹುಮಾನ ಐಡಿ:')} {selectedReward.code}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                        {lang === 'kn' ? selectedReward.descriptionKn : selectedReward.descriptionEn}
                      </p>
                    </div>

                    {/* Points & Limits Breakdown Box */}
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 dark:text-slate-400 font-semibold">
                          {tr(lang, 'Your Available Balance', 'ಲಭ್ಯವಿರುವ ಬ್ಯಾಲೆನ್ಸ್')}
                        </span>
                        <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                          {availablePoints} {tr(lang, 'pts', 'ಅಂಕ')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 dark:text-slate-400 font-semibold">
                          {tr(lang, 'Points Required', 'ಅಗತ್ಯವಿರುವ ಅಂಕಗಳು')}
                        </span>
                        <span className="font-mono font-extrabold text-amber-700 dark:text-amber-400">
                          -{selectedReward.requiredPoints} {tr(lang, 'pts', 'ಅಂಕ')}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <span className="font-extrabold text-slate-900 dark:text-white">
                          {tr(lang, 'Balance After Redemption', 'ರಿಡೆಂಪ್ಶನ್ ನಂತರದ ಬ್ಯಾಲೆನ್ಸ್')}
                        </span>
                        <span
                          className={`font-mono font-extrabold ${
                            availablePoints >= selectedReward.requiredPoints
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {availablePoints >= selectedReward.requiredPoints
                            ? `${availablePoints - selectedReward.requiredPoints} ${tr(lang, 'pts', 'ಅಂಕ')}`
                            : tr(lang, 'Insufficient', 'ಸಾಕಷ್ಟಿಲ್ಲ')}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-500 block">{tr(lang, 'Stock Availability', 'ಸ್ಟಾಕ್ ಲಭ್ಯತೆ')}</span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {selectedReward.stockRemaining != null
                              ? `${selectedReward.stockRemaining} / ${selectedReward.totalStockLimit}`
                              : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">{tr(lang, 'Personal Limit', 'ವೈಯಕ್ತಿಕ ಮಿತಿ')}</span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {selectedReward.maxRedemptionsPerCitizen != null
                              ? `${selectedReward.citizenRedeemedCount} / ${selectedReward.maxRedemptionsPerCitizen} ${tr(lang, 'used', 'ಬಳಸಿದೆ')}`
                              : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">{tr(lang, 'Pass Validity', 'ಪಾಸ್ ಮಾನ್ಯತೆ')}</span>
                          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                            {selectedReward.validityDays || 90} {tr(lang, 'days', 'ದಿನ')}
                          </span>
                        </div>
                      </div>
                      {selectedReward.participatingLocations && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#1557B0] dark:text-sky-400 shrink-0 mt-0.5" />
                          <span>
                            <strong className="text-slate-800 dark:text-slate-200">
                              {tr(lang, 'Authorized Locations:', 'ಅಧಿಕೃತ ಸ್ಥಳಗಳು:')}{' '}
                            </strong>
                            {selectedReward.participatingLocations}
                          </span>
                        </div>
                      )}
                      {selectedReward.termsAndConditions && (
                        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
                          <strong>{tr(lang, 'Terms:', 'ನಿಯಮಗಳು:')}</strong> {selectedReward.termsAndConditions}
                        </p>
                      )}
                    </div>

                    {!selectedReward.canRedeem && (
                      <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-start gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          {selectedReward.ineligibilityReason ||
                            tr(lang, 'You are not eligible to redeem this reward right now.', 'ಪ್ರಸ್ತುತ ಈ ಬಹುಮಾನವನ್ನು ರಿಡೀಮ್ ಮಾಡಲು ಅರ್ಹರಿಲ್ಲ.')}
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenConfirmModal}
                    disabled={!selectedReward.canRedeem || redeeming}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#0B2545] hover:bg-[#1557B0] disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 text-white text-sm font-extrabold shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    <Gift className="w-4 h-4" />
                    <span>
                      {selectedReward.canRedeem
                        ? tr(lang, `Redeem for ${selectedReward.requiredPoints} Points`, `${selectedReward.requiredPoints} ಅಂಕಗಳಿಗೆ ರಿಡೀಮ್ ಮಾಡಿ`)
                        : tr(lang, 'Redemption Unavailable', 'ರಿಡೆಂಪ್ಶನ್ ಲಭ್ಯವಿಲ್ಲ')}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Citizen Redemption History Table */}
        <div id="citizen-redemption-history" className="border-t border-slate-200 dark:border-slate-800">
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#0B2545] dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-[#1557B0] dark:text-sky-400" />
              <span>{tr(lang, 'My Redemption History & Digital Passes', 'ನನ್ನ ರಿಡೆಂಪ್ಶನ್ ಇತಿಹಾಸ ಮತ್ತು ಡಿಜಿಟಲ್ ಪಾಸ್‌ಗಳು')}</span>
            </h3>
            <span className="text-xs font-mono font-bold text-slate-500">
              {wallet?.redemptions.length ?? 0} {tr(lang, 'transactions', 'ವಹಿವಾಟುಗಳು')}
            </span>
          </div>

          {!wallet || wallet.redemptions.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500 font-semibold">
              {tr(
                lang,
                'You have not redeemed any rewards yet. Select an eligible reward above to complete your first redemption.',
                'ನೀವು ಇನ್ನೂ ಯಾವುದೇ ಬಹುಮಾನಗಳನ್ನು ರಿಡೀಮ್ ಮಾಡಿಲ್ಲ.'
              )}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-extrabold">
                    <th className="px-4 py-2.5">{tr(lang, 'Redeemed Reward', 'ರಿಡೀಮ್ ಮಾಡಿದ ಬಹುಮಾನ')}</th>
                    <th className="px-4 py-2.5">{tr(lang, 'Redemption ID', 'ವಿನಿಮಯ ಸಂಖ್ಯೆ')}</th>
                    <th className="px-4 py-2.5 text-center">{tr(lang, 'Points Deducted', 'ಕಡಿತಗೊಂಡ ಅಂಕ')}</th>
                    <th className="px-4 py-2.5">{tr(lang, 'Redeemed & Valid Until', 'ದಿನಾಂಕ ಮತ್ತು ಮಾನ್ಯತೆ')}</th>
                    <th className="px-4 py-2.5 text-center">{tr(lang, 'Pass Usage Status', 'ಪಾಸ್ ಬಳಕೆ ಸ್ಥಿತಿ')}</th>
                    <th className="px-4 py-2.5 text-right">{tr(lang, 'Digital Receipt & QR', 'ಡಿಜಿಟಲ್ ರಸೀದಿ ಮತ್ತು QR')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {wallet.redemptions.map((rd) => {
                    const receiptObj: DigitalRewardReceiptData = {
                      id: rd.id,
                      transactionId: rd.transactionId,
                      verificationToken: rd.verificationToken || rd.transactionId,
                      citizenName: rd.citizenName,
                      citizenCode: rd.citizenCode,
                      rewardId: rd.rewardId,
                      rewardCode: rd.rewardCode,
                      rewardTitle: rd.rewardTitle,
                      rewardDescription: rd.rewardDescription,
                      pointsDeducted: rd.pointsDeducted,
                      balanceBefore: rd.balanceBefore,
                      balanceAfter: rd.balanceAfter,
                      status: rd.status,
                      usageStatus: rd.usageStatus || 'valid',
                      validUntil: rd.validUntil,
                      usedAt: rd.usedAt,
                      usedByName: rd.usedByName,
                      usedLocation: rd.usedLocation,
                      participatingLocations: rd.participatingLocations,
                      termsAndConditions: rd.termsAndConditions,
                      createdAt: rd.createdAt,
                    };
                    return (
                      <tr key={rd.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5">
                          <p className="font-bold text-slate-900 dark:text-white">{rd.rewardTitle}</p>
                          <p className="font-mono text-[11px] font-semibold text-slate-500">{rd.rewardCode}</p>
                        </td>
                        <td className="px-4 py-2.5 font-mono font-extrabold text-[#1557B0] dark:text-sky-400 whitespace-nowrap">
                          {rd.transactionId}
                        </td>
                        <td className="px-4 py-2.5 text-center whitespace-nowrap">
                          <span className="font-mono font-extrabold text-amber-700 dark:text-amber-400 block">
                            -{rd.pointsDeducted} {tr(lang, 'pts', 'ಅಂಕ')}
                          </span>
                          <span className="font-mono text-[10.5px] text-slate-500">
                            {rd.balanceBefore} → {rd.balanceAfter}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          <div>{formatIstDateTime(rd.createdAt)}</div>
                          {rd.validUntil && (
                            <div className="text-[10.5px] text-emerald-700 dark:text-emerald-400 font-semibold">
                              {tr(lang, 'Valid:', 'ಮಾನ್ಯತೆ:')} {formatIstDateTime(rd.validUntil)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center whitespace-nowrap">
                          <div className="flex flex-col items-center gap-0.5">
                            {renderPassUsageBadge(rd.usageStatus || 'valid')}
                            {rd.usageStatus === 'used' && rd.usedLocation && (
                              <span className="text-[10px] text-slate-500 max-w-[140px] truncate" title={rd.usedLocation}>
                                {rd.usedLocation}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setActiveReceiptModal(receiptObj)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B2545] hover:bg-[#1557B0] text-white text-[11px] font-bold cursor-pointer"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>{tr(lang, 'View Receipt', 'ರಸೀದಿ ನೋಡಿ')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleQuickDownloadPdf(receiptObj)}
                              disabled={downloadingPdfTxId === rd.transactionId}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              title={tr(lang, 'Download Receipt PDF', 'ರಸೀದಿ PDF ಡೌನ್‌ಲೋಡ್')}
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{downloadingPdfTxId === rd.transactionId ? '...' : 'PDF'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* ========================================================================
          CONFIRMATION MODAL DIALOG BEFORE EVERY REDEMPTION
      ======================================================================== */}
      {confirmModalOpen && selectedReward && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-redeem-dialog-title"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B2545] to-[#1557B0] px-5 py-3.5 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Gift className="w-5 h-5 text-[#FFC928]" />
                <h3 id="confirm-redeem-dialog-title" className="text-sm font-extrabold">
                  {tr(lang, 'Confirm Reward Redemption', 'ಬಹುಮಾನ ರಿಡೆಂಪ್ಶನ್ ದೃಢೀಕರಿಸಿ')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !redeeming && setConfirmModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
                aria-label={tr(lang, 'Close confirmation dialog', 'ದೃಢೀಕರಣ ಸಂವಾದ ಮುಚ್ಚಿ')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {tr(
                  lang,
                  'Please review the selected reward and points deduction below. Points are deducted immediately once confirmed.',
                  'ಕೆಳಗಿನ ಆಯ್ಕೆಮಾಡಿದ ಬಹುಮಾನ ಮತ್ತು ಅಂಕ ಕಡಿತವನ್ನು ಪರಿಶೀಲಿಸಿ. ದೃಢೀಕರಿಸಿದ ತಕ್ಷಣ ಅಂಕಗಳು ಕಡಿತಗೊಳ್ಳುತ್ತವೆ.'
                )}
              </p>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {lang === 'kn' ? selectedReward.titleKn : selectedReward.titleEn}
                </p>
                <p className="font-mono text-[11px] font-bold text-[#1557B0] dark:text-sky-400">
                  {tr(lang, 'Reward ID:', 'ಬಹುಮಾನ ಐಡಿ:')} {selectedReward.code}
                </p>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Current Balance', 'ಪ್ರಸ್ತುತ ಬ್ಯಾಲೆನ್ಸ್')}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {availablePoints} {tr(lang, 'pts', 'ಅಂಕ')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Points Required', 'ಅಗತ್ಯವಿರುವ ಅಂಕ')}</span>
                    <span className="font-mono font-extrabold text-amber-700 dark:text-amber-400">
                      -{selectedReward.requiredPoints} {tr(lang, 'pts', 'ಅಂಕ')}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-700">
                    <span className="font-extrabold text-slate-900 dark:text-white">
                      {tr(lang, 'New Wallet Balance', 'ಹೊಸ ಬ್ಯಾಲೆನ್ಸ್')}
                    </span>
                    <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400">
                      {availablePoints - selectedReward.requiredPoints} {tr(lang, 'pts', 'ಅಂಕ')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <PortalBackButton
                  lang={lang}
                  onClick={() => !redeeming && setConfirmModalOpen(false)}
                  size="sm"
                  disabled={redeeming}
                />
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmModalOpen(false)}
                    disabled={redeeming}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                  >
                    {tr(lang, 'Cancel', 'ರದ್ದುಮಾಡಿ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExecuteRedemption()}
                    disabled={redeeming}
                    className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {redeeming
                      ? tr(lang, 'Processing Redemption...', 'ಪ್ರಕ್ರಿಯೆಯಲ್ಲಿದೆ...')
                      : tr(lang, 'Confirm Redemption', 'ರಿಡೆಂಪ್ಶನ್ ದೃಢೀಕರಿಸಿ')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          OFFICIAL DIGITAL REWARD RECEIPT & QR PASS MODAL
      ======================================================================== */}
      {activeReceiptModal && (
        <DigitalRewardReceiptModal
          lang={lang}
          receipt={activeReceiptModal}
          onClose={() => setActiveReceiptModal(null)}
          onViewHistory={scrollToRedemptionHistory}
        />
      )}
    </div>
  );
};
