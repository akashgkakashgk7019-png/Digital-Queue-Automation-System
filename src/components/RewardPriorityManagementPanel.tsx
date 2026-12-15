import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Coins,
  History,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { tr, translateError, translateRewardCategory, translateStatus } from '../i18n/translations.ts';
import { RewardPassVerifierWidget } from './RewardQrVerificationPage.tsx';
import { PortalBackButton } from './PortalBackButton.tsx';
import type { LangCode } from '../types/index.ts';

export type RewardPriorityTier = 'first_priority' | 'second_priority';
export type AppPriorityTier = 'normal' | RewardPriorityTier;

export interface RewardPriorityConfigDto {
  eligibilityThreshold: number;
  secondPriorityPoints: number;
  firstPriorityPoints: number;
}

interface CitizenRewardSearchItem {
  id: number;
  fullName: string;
  email: string;
  mobile: string | null;
  availablePoints: number;
  earnedPoints: number;
  redeemedPoints: number;
  isEligible: boolean;
  eligibleForSecondPriority: boolean;
  eligibleForFirstPriority: boolean;
  totalApplications: number;
  eligibleApplications: number;
  prioritizedApplications: number;
}

export interface CitizenRewardApplicationItem {
  id: number;
  applicationNumber: string;
  appointmentCode: string;
  appointmentDate: string;
  reportingTime: string;
  tokenId: number | null;
  tokenNumber: string;
  tokenStatus: string;
  tokenPriorityScore: number;
  hasStatutoryPriority: boolean;
  status: string;
  priorityLevel: AppPriorityTier;
  rewardPointsUsed: number;
  priorityApprovedBy: number | null;
  priorityApprovedByName: string | null;
  priorityApprovedRole: string | null;
  priorityApprovedAt: string | null;
  priorityReason: string | null;
  officeId: number;
  officeNameEn: string;
  departmentId: number;
  departmentNameEn: string;
  serviceId: number;
  serviceNameEn: string;
  createdAt: string;
  eligibilityStatus: 'eligible' | 'already_prioritized' | 'closed_application' | 'insufficient_points';
  eligibilityNote: string;
  canApplySecondPriority: boolean;
  canApplyFirstPriority: boolean;
  canCancelPriority: boolean;
}

interface RewardPriorityHistoryItem {
  id: number;
  citizenUserId: number;
  citizenName: string;
  citizenEmail: string;
  applicationId: number;
  applicationNumber: string;
  applicationStatus: string;
  officeNameEn: string;
  departmentNameEn: string;
  serviceNameEn: string;
  pointsBefore: number;
  pointsUsed: number;
  pointsRemaining: number;
  priorityLevel: RewardPriorityTier;
  status: 'approved' | 'cancelled';
  appliedByName: string;
  appliedByRole: string;
  reason: string;
  cancelledByName: string | null;
  cancelledByRole: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

interface AdminRewardCategoryRule {
  id: number;
  category: string;
  labelEn: string;
  labelKn: string;
  points: number;
  isActive: boolean;
}

interface AdminRedeemableRewardItem {
  id: number;
  code: string;
  titleEn: string;
  titleKn: string;
  descriptionEn: string;
  descriptionKn: string;
  category: string;
  requiredPoints: number;
  validityDays?: number;
  participatingLocations?: string | null;
  termsAndConditions?: string | null;
  maxRedemptionsPerCitizen: number | null;
  totalStockLimit: number | null;
  redeemedCount: number;
  isActive: boolean;
}

interface AdminRewardsOverviewDto {
  categoryRules: AdminRewardCategoryRule[];
  catalog: AdminRedeemableRewardItem[];
  claims: Array<{
    id: number;
    claimCode: string;
    trackingNumber: string;
    citizenName: string;
    citizenEmail: string;
    pointsAmount: number;
    status: string;
    claimedAt: string;
  }>;
  redemptions: Array<{
    id: number;
    transactionId: string;
    verificationToken?: string;
    citizenName: string;
    citizenEmail: string;
    rewardCode?: string;
    rewardTitle: string;
    pointsDeducted: number;
    balanceBefore: number;
    balanceAfter: number;
    status: string;
    usageStatus?: 'valid' | 'used' | 'expired' | 'cancelled';
    validUntil?: string | null;
    usedAt?: string | null;
    usedByName?: string | null;
    usedLocation?: string | null;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    action: string;
    actorRole: string;
    actorName: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
  }>;
}

export function PriorityLevelBadge({
  level,
  lang = 'en',
  size = 'sm',
}: {
  level: string | null | undefined;
  lang?: LangCode;
  size?: 'xs' | 'sm';
}) {
  const pad = size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';
  if (level === 'first_priority') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border font-extrabold whitespace-nowrap bg-amber-100 text-amber-900 border-amber-400 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-600 ${pad}`}
      >
        <Award className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
        <span>{tr(lang, 'First Priority', 'ಪ್ರಥಮ ಆದ್ಯತೆ')}</span>
      </span>
    );
  }
  if (level === 'second_priority') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border font-extrabold whitespace-nowrap bg-purple-100 text-purple-900 border-purple-400 dark:bg-purple-900/40 dark:text-purple-200 dark:border-purple-600 ${pad}`}
      >
        <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-300 shrink-0" />
        <span>{tr(lang, 'Second Priority', 'ದ್ವಿತೀಯ ಆದ್ಯತೆ')}</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-bold whitespace-nowrap bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-200 dark:border-blue-800 ${pad}`}
    >
      <span>{tr(lang, 'Normal Priority', 'ಸಾಮಾನ್ಯ ಆದ್ಯತೆ')}</span>
    </span>
  );
}

export interface RewardPriorityModalTarget {
  mode: 'apply' | 'cancel';
  applicationId: number;
  applicationNumber: string;
  serviceNameEn: string;
  departmentNameEn?: string;
  tokenNumber?: string;
  citizenName: string;
  availablePoints: number;
  currentPriorityLevel?: string | null;
  currentPointsUsed?: number;
}

export function RewardPriorityActionModal({
  token,
  lang,
  config,
  target,
  onClose,
  onSuccess,
}: {
  token: string;
  lang: LangCode;
  config: RewardPriorityConfigDto;
  target: RewardPriorityModalTarget;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const canFirst =
    target.availablePoints >= config.eligibilityThreshold &&
    target.availablePoints >= config.firstPriorityPoints;
  const canSecond =
    target.availablePoints >= config.eligibilityThreshold &&
    target.availablePoints >= config.secondPriorityPoints;

  const [selectedTier, setSelectedTier] = useState<RewardPriorityTier>(
    canFirst ? 'first_priority' : 'second_priority'
  );
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const requiredPts =
    selectedTier === 'first_priority' ? config.firstPriorityPoints : config.secondPriorityPoints;
  const pointsAfter = Math.max(0, target.availablePoints - requiredPts);
  const tierAffordable =
    target.availablePoints >= config.eligibilityThreshold && target.availablePoints >= requiredPts;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    if (reason.trim().length < 5) {
      setErrMsg(
        tr(
          lang,
          'Please enter a clear reason (at least 5 characters).',
          'ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟ ಕಾರಣವನ್ನು ನಮೂದಿಸಿ (ಕನಿಷ್ಠ 5 ಅಕ್ಷರಗಳು).'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      if (target.mode === 'apply') {
        const res = await apiFetch<{ pointsUsed: number; pointsRemaining: number }>(
          '/api/smart/reward-priority/apply',
          {
            method: 'POST',
            token,
            body: {
              applicationId: target.applicationId,
              priorityLevel: selectedTier,
              reason: reason.trim(),
            },
          }
        );
        onSuccess(
          tr(
            lang,
            `${selectedTier === 'first_priority' ? 'First Priority' : 'Second Priority'} applied to ${target.applicationNumber}. Redeemed ${res.pointsUsed} pts (${res.pointsRemaining} pts remaining).`,
            `${target.applicationNumber} ಅರ್ಜಿಗೆ ${selectedTier === 'first_priority' ? 'ಮೊದಲ ಆದ್ಯತೆ' : 'ಎರಡನೇ ಆದ್ಯತೆ'} ಅನ್ವಯಿಸಲಾಗಿದೆ. ${res.pointsUsed} ಅಂಕಗಳು ಬಳಸಲಾಗಿದೆ (${res.pointsRemaining} ಅಂಕಗಳು ಉಳಿದಿವೆ).`
          )
        );
      } else {
        const res = await apiFetch<{ refundedPoints: number; pointsRemaining: number }>(
          '/api/smart/reward-priority/cancel',
          {
            method: 'POST',
            token,
            body: {
              applicationId: target.applicationId,
              cancelReason: reason.trim(),
            },
          }
        );
        onSuccess(
          tr(
            lang,
            `Reward priority cancelled on ${target.applicationNumber}. Refunded ${res.refundedPoints} pts (Balance: ${res.pointsRemaining} pts).`,
            `${target.applicationNumber} ಅರ್ಜಿಯ ಬಹುಮಾನ ಆದ್ಯತೆ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ. ${res.refundedPoints} ಅಂಕಗಳು ಮರುಪಾವತಿಯಾಗಿವೆ (ಶೇಷ: ${res.pointsRemaining} ಅಂಕಗಳು).`
          )
        );
      }
      onClose();
    } catch (err) {
      setErrMsg(
        translateError(
          lang,
          err,
          'Unable to process reward priority request.',
          'ಬಹುಮಾನ ಆದ್ಯತೆ ವಿನಂತಿಯನ್ನು ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-[#06265B] to-[#0B57D0] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {target.mode === 'apply' ? (
              <Award className="w-5 h-5 text-amber-300 shrink-0" />
            ) : (
              <RotateCcw className="w-5 h-5 text-amber-300 shrink-0" />
            )}
            <h3 className="text-base font-bold">
              {target.mode === 'apply'
                ? tr(lang, 'Confirm Reward Priority Application', 'ಬಹುಮಾನ ಆದ್ಯತೆ ಅನ್ವಯ ದೃಢೀಕರಣ')
                : tr(lang, 'Cancel Reward Priority & Refund Points', 'ಬಹುಮಾನ ಆದ್ಯತೆ ರದ್ದು ಮತ್ತು ಅಂಕ ಮರುಪಾವತಿ')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
            aria-label={tr(lang, 'Close', 'ಮುಚ್ಚಿ')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-bold text-[#06265B] dark:text-sky-300">
                {target.applicationNumber}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold">
                <Coins className="w-3.5 h-3.5" />
                {target.availablePoints} {tr(lang, 'pts available', 'ಅಂಕ ಲಭ್ಯ')}
              </span>
            </div>
            <p className="font-semibold text-slate-900 dark:text-white">
              {target.citizenName} · {target.serviceNameEn}
            </p>
            {(target.departmentNameEn || target.tokenNumber) && (
              <p className="text-slate-600 dark:text-slate-400">
                {target.departmentNameEn ? `${target.departmentNameEn}` : ''}
                {target.tokenNumber ? ` · ${tr(lang, 'Token', 'ಟೋಕನ್')} ${target.tokenNumber}` : ''}
              </p>
            )}
          </div>

          {target.mode === 'apply' ? (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Select Priority Level', 'ಆದ್ಯತಾ ಮಟ್ಟವನ್ನು ಆಯ್ಕೆಮಾಡಿ')}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={!canFirst || submitting}
                    onClick={() => setSelectedTier('first_priority')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      selectedTier === 'first_priority' && canFirst
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 ring-2 ring-amber-400/50'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                    } ${!canFirst ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-amber-400'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <PriorityLevelBadge level="first_priority" lang={lang} size="xs" />
                      <span className="text-xs font-mono font-extrabold text-amber-800 dark:text-amber-300">
                        {config.firstPriorityPoints} {tr(lang, 'pts', 'ಅಂಕ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">
                      {canFirst
                        ? tr(lang, 'Highest reward tier within department queue', 'ಇಲಾಖಾ ಸರತಿಯಲ್ಲಿ ಅತ್ಯುನ್ನತ ಬಹುಮಾನ ಆದ್ಯತೆ')
                        : tr(
                            lang,
                            `Needs ${config.firstPriorityPoints} pts (available: ${target.availablePoints})`,
                            `${config.firstPriorityPoints} ಅಂಕಗಳು ಅಗತ್ಯವಿದೆ (ಲಭ್ಯ: ${target.availablePoints})`
                          )}
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={!canSecond || submitting}
                    onClick={() => setSelectedTier('second_priority')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      selectedTier === 'second_priority' && canSecond
                        ? 'border-purple-500 bg-purple-50 dark:bg-purple-950/40 ring-2 ring-purple-400/50'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                    } ${!canSecond ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-purple-400'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <PriorityLevelBadge level="second_priority" lang={lang} size="xs" />
                      <span className="text-xs font-mono font-extrabold text-purple-800 dark:text-purple-300">
                        {config.secondPriorityPoints} {tr(lang, 'pts', 'ಅಂಕ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">
                      {canSecond
                        ? tr(lang, 'Priority ahead of Normal Priority applications', 'ಸಾಮಾನ್ಯ ಆದ್ಯತೆಯ ಅರ್ಜಿಗಳಿಗಿಂತ ಮುಂದೆ')
                        : tr(
                            lang,
                            `Needs ${config.secondPriorityPoints} pts (available: ${target.availablePoints})`,
                            `${config.secondPriorityPoints} ಅಂಕಗಳು ಅಗತ್ಯವಿದೆ (ಲಭ್ಯ: ${target.availablePoints})`
                          )}
                    </p>
                  </button>
                </div>
              </div>

              {tierAffordable && (
                <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-center text-xs">
                  <div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {tr(lang, 'Before', 'ಮೊದಲು')}
                    </p>
                    <p className="font-mono font-extrabold text-slate-900 dark:text-white">
                      {target.availablePoints} {tr(lang, 'pts', 'ಅಂಕ')}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {tr(lang, 'Points Used', 'ಬಳಸುವ ಅಂಕ')}
                    </p>
                    <p className="font-mono font-extrabold text-amber-700 dark:text-amber-300">
                      -{requiredPts} {tr(lang, 'pts', 'ಅಂಕ')}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {tr(lang, 'Remaining', 'ಉಳಿದ ಅಂಕ')}
                    </p>
                    <p className="font-mono font-extrabold text-emerald-700 dark:text-emerald-300">
                      {pointsAfter} {tr(lang, 'pts', 'ಅಂಕ')}
                    </p>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-600 dark:text-slate-400 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg p-2.5">
                {tr(
                  lang,
                  'Statutory & medical emergency priorities always retain higher precedence. Reward priority applies only to this specific application within its office & department queue.',
                  'ಕಾನೂನುಬದ್ಧ ಮತ್ತು ವೈದ್ಯಕೀಯ ತುರ್ತು ಆದ್ಯತೆಗಳು ಯಾವಾಗಲೂ ಹೆಚ್ಚಿನ ಪ್ರಾಶಸ್ತ್ಯ ಹೊಂದಿರುತ್ತವೆ. ಬಹುಮಾನ ಆದ್ಯತೆಯು ಈ ನಿರ್ದಿಷ್ಟ ಅರ್ಜಿಗೆ ಮಾತ್ರ ಅನ್ವಯಿಸುತ್ತದೆ.'
                )}
              </p>
            </>
          ) : (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <p className="font-bold">
                {tr(
                  lang,
                  `Cancelling ${target.currentPriorityLevel === 'first_priority' ? 'First Priority' : 'Second Priority'} will refund ${target.currentPointsUsed ?? 0} reward points back to ${target.citizenName}.`,
                  `ಬಹುಮಾನ ಆದ್ಯತೆಯನ್ನು ರದ್ದುಪಡಿಸುವುದರಿಂದ ${target.currentPointsUsed ?? 0} ಅಂಕಗಳು ನಾಗರಿಕರಿಗೆ ಮರುಪಾವತಿಯಾಗುತ್ತವೆ.`
                )}
              </p>
              <p className="text-[11px]">
                {tr(
                  lang,
                  'The application will return to Normal Priority (unless statutory priority is active) and the citizen will be notified.',
                  'ಅರ್ಜಿಯು ಸಾಮಾನ್ಯ ಆದ್ಯತೆಗೆ ಮರಳುತ್ತದೆ ಮತ್ತು ನಾಗರಿಕರಿಗೆ ಸೂಚನೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.'
                )}
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {target.mode === 'apply'
                ? tr(lang, 'Reason for Priority Approval *', 'ಆದ್ಯತೆ ಅನುಮೋದನೆಯ ಕಾರಣ *')
                : tr(lang, 'Reason for Cancellation *', 'ರದ್ದುಪಡಿಸುವ ಕಾರಣ *')}
            </label>
            <textarea
              required
              minLength={5}
              maxLength={500}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                target.mode === 'apply'
                  ? tr(
                      lang,
                      'e.g., Citizen verified eligible with active civic reward points; approved for priority counter processing.',
                      'ಉದಾ: ನಾಗರಿಕರ ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ; ಆದ್ಯತಾ ಪ್ರಕ್ರಿಯೆಗೆ ಅನುಮೋದಿಸಲಾಗಿದೆ.'
                    )
                  : tr(
                      lang,
                      'e.g., Priority applied on incorrect application; points refunded to citizen balance.',
                      'ಉದಾ: ತಪ್ಪಾದ ಅರ್ಜಿಗೆ ಆದ್ಯತೆ ಅನ್ವಯಿಸಲಾಗಿದೆ; ಅಂಕಗಳನ್ನು ಮರುಪಾವತಿಸಲಾಗಿದೆ.'
                    )
              }
              className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          {errMsg && (
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <PortalBackButton lang={lang} onClick={onClose} size="sm" disabled={submitting} />
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {tr(lang, 'Cancel', 'ರದ್ದು')}
              </button>
              <button
                type="submit"
                disabled={submitting || (target.mode === 'apply' && !tierAffordable)}
                className={`px-4 py-2 text-xs font-extrabold rounded-lg text-white cursor-pointer disabled:opacity-50 ${
                  target.mode === 'apply'
                    ? 'bg-[#06265B] hover:bg-[#0B57D0]'
                    : 'bg-red-700 hover:bg-red-800'
                }`}
              >
                {submitting
                  ? tr(lang, 'Processing...', 'ಪ್ರಕ್ರಿಯೆಯಲ್ಲಿದೆ...')
                  : target.mode === 'apply'
                    ? tr(lang, 'Confirm & Apply Priority', 'ದೃಢೀಕರಿಸಿ ಮತ್ತು ಆದ್ಯತೆ ಅನ್ವಯಿಸಿ')
                    : tr(lang, 'Confirm Cancellation & Refund', 'ರದ್ದತಿ ದೃಢೀಕರಿಸಿ')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export const RewardPriorityManagementPanel: React.FC<{
  token: string;
  lang: LangCode;
  role: 'admin' | 'employee';
  onChanged?: () => void;
}> = ({ token, lang, role, onChanged }) => {
  const [config, setConfig] = useState<RewardPriorityConfigDto>({
    eligibilityThreshold: 50,
    secondPriorityPoints: 50,
    firstPriorityPoints: 100,
  });
  const [cfgEligibility, setCfgEligibility] = useState('50');
  const [cfgSecond, setCfgSecond] = useState('50');
  const [cfgFirst, setCfgFirst] = useState('100');
  const [savingConfig, setSavingConfig] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [citizens, setCitizens] = useState<CitizenRewardSearchItem[]>([]);
  const [loadingCitizens, setLoadingCitizens] = useState(false);

  const [selectedCitizenId, setSelectedCitizenId] = useState<number | null>(null);
  const [selectedCitizenDetail, setSelectedCitizenDetail] = useState<{
    citizen: CitizenRewardSearchItem;
    applications: CitizenRewardApplicationItem[];
  } | null>(null);
  const [loadingApps, setLoadingApps] = useState(false);

  const [history, setHistory] = useState<RewardPriorityHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [modalTarget, setModalTarget] = useState<RewardPriorityModalTarget | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadCitizensAndConfig = useCallback(
    async (query = '') => {
      setLoadingCitizens(true);
      try {
        const qs = query.trim() ? `?search=${encodeURIComponent(query.trim())}` : '';
        const res = await apiFetch<{
          config: RewardPriorityConfigDto;
          citizens: CitizenRewardSearchItem[];
        }>(`/api/smart/reward-priority/citizens${qs}`, { token });
        setConfig(res.config);
        setCfgEligibility(String(res.config.eligibilityThreshold));
        setCfgSecond(String(res.config.secondPriorityPoints));
        setCfgFirst(String(res.config.firstPriorityPoints));
        setCitizens(res.citizens);
      } catch (err) {
        setNotice({
          type: 'error',
          text: translateError(lang, err, 'Unable to load citizens with reward points.', 'ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಹೊಂದಿರುವ ನಾಗರಿಕರನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
        });
      } finally {
        setLoadingCitizens(false);
      }
    },
    [token]
  );

  const loadCitizenApps = useCallback(
    async (citizenId: number) => {
      setLoadingApps(true);
      try {
        const res = await apiFetch<{
          config: RewardPriorityConfigDto;
          citizen: CitizenRewardSearchItem;
          applications: CitizenRewardApplicationItem[];
        }>(`/api/smart/reward-priority/citizens/${citizenId}/applications`, { token });
        setConfig(res.config);
        setSelectedCitizenDetail({ citizen: res.citizen, applications: res.applications });
      } catch (err) {
        setNotice({
          type: 'error',
          text: translateError(lang, err, 'Unable to load citizen applications.', 'ನಾಗರಿಕ ಅರ್ಜಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
        });
      } finally {
        setLoadingApps(false);
      }
    },
    [token]
  );

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await apiFetch<{ history: RewardPriorityHistoryItem[] }>(
        '/api/smart/reward-priority/history?limit=40',
        { token }
      );
      setHistory(res.history);
    } catch {
      // Non-fatal
    } finally {
      setLoadingHistory(false);
    }
  }, [token]);

  useEffect(() => {
    void loadCitizensAndConfig('');
    void loadHistory();
  }, [loadCitizensAndConfig, loadHistory]);

  useEffect(() => {
    if (selectedCitizenId) {
      void loadCitizenApps(selectedCitizenId);
    }
  }, [selectedCitizenId, loadCitizenApps]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSavingConfig(true);
    try {
      const res = await apiFetch<{ config: RewardPriorityConfigDto }>(
        '/api/smart/reward-priority/config',
        {
          method: 'PUT',
          token,
          body: {
            eligibilityThreshold: Number(cfgEligibility),
            secondPriorityPoints: Number(cfgSecond),
            firstPriorityPoints: Number(cfgFirst),
          },
        }
      );
      setConfig(res.config);
      setNotice({
        type: 'success',
        text: tr(
          lang,
          `Thresholds updated: Eligibility ${res.config.eligibilityThreshold} pts · Second Priority ${res.config.secondPriorityPoints} pts · First Priority ${res.config.firstPriorityPoints} pts.`,
          `ಮಿತಿಗಳನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ: ಅರ್ಹತೆ ${res.config.eligibilityThreshold} ಅಂಕಗಳು · ಎರಡನೇ ಆದ್ಯತೆ ${res.config.secondPriorityPoints} ಅಂಕಗಳು · ಮೊದಲ ಆದ್ಯತೆ ${res.config.firstPriorityPoints} ಅಂಕಗಳು.`
        ),
      });
      void loadCitizensAndConfig(searchTerm);
      if (selectedCitizenId) void loadCitizenApps(selectedCitizenId);
      onChanged?.();
    } catch (err) {
      setNotice({
        type: 'error',
        text: translateError(lang, err, 'Unable to save reward priority thresholds.', 'ಬಹುಮಾನ ಆದ್ಯತೆ ಮಿತಿಗಳನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const [adminRewards, setAdminRewards] = useState<AdminRewardsOverviewDto | null>(null);
  const [catPointsDraft, setCatPointsDraft] = useState<Record<string, number>>({});
  const [savingCatRules, setSavingCatRules] = useState(false);
  const [newRewardTitle, setNewRewardTitle] = useState('');
  const [newRewardCode, setNewRewardCode] = useState('');
  const [newRewardDesc, setNewRewardDesc] = useState('');
  const [newRewardCategory, setNewRewardCategory] = useState('municipal_benefit');
  const [newRewardPoints, setNewRewardPoints] = useState('30');
  const [newRewardValidityDays, setNewRewardValidityDays] = useState('90');
  const [newRewardMaxPerCitizen, setNewRewardMaxPerCitizen] = useState('1');
  const [newRewardStock, setNewRewardStock] = useState('');
  const [newRewardLocations, setNewRewardLocations] = useState('');
  const [newRewardTerms, setNewRewardTerms] = useState('');
  const [editingRewardId, setEditingRewardId] = useState<number | null>(null);
  const [savingCatalog, setSavingCatalog] = useState(false);
  const [adminCatalogSearch, setAdminCatalogSearch] = useState('');
  const [adminCatalogStatusFilter, setAdminCatalogStatusFilter] = useState<
    'all' | 'active' | 'inactive' | 'out_of_stock'
  >('all');

  const loadAdminRewards = useCallback(async () => {
    if (role !== 'admin') return;
    try {
      const res = await apiFetch<AdminRewardsOverviewDto>('/api/admin/rewards/overview', { token });
      setAdminRewards(res);
      const draft: Record<string, number> = {};
      for (const r of res.categoryRules) draft[r.category] = r.points;
      setCatPointsDraft(draft);
    } catch {
      // Non-fatal
    }
  }, [role, token]);

  useEffect(() => {
    void loadAdminRewards();
  }, [loadAdminRewards]);

  const handleSaveCategoryRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminRewards) return;
    setSavingCatRules(true);
    setNotice(null);
    try {
      const rules = adminRewards.categoryRules.map((r) => ({
        category: r.category,
        points: Number(catPointsDraft[r.category] ?? r.points),
        isActive: r.isActive,
      }));
      await apiFetch('/api/admin/rewards/category-rules', {
        method: 'PUT',
        token,
        body: { rules },
      });
      setNotice({
        type: 'success',
        text: tr(lang, 'Complaint category reward points saved.', 'ದೂರು ವರ್ಗದ ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ.'),
      });
      await loadAdminRewards();
    } catch (err) {
      setNotice({
        type: 'error',
        text: translateError(lang, err, 'Unable to save category reward rules.', 'ವರ್ಗ ಬಹುಮಾನ ನಿಯಮಗಳನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    } finally {
      setSavingCatRules(false);
    }
  };

  const resetCatalogForm = () => {
    setEditingRewardId(null);
    setNewRewardTitle('');
    setNewRewardCode('');
    setNewRewardDesc('');
    setNewRewardCategory('municipal_benefit');
    setNewRewardPoints('30');
    setNewRewardValidityDays('90');
    setNewRewardMaxPerCitizen('1');
    setNewRewardStock('');
    setNewRewardLocations('');
    setNewRewardTerms('');
  };

  const handleSaveCatalogReward = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCatalog(true);
    setNotice(null);
    try {
      const payload = {
        code: !editingRewardId && newRewardCode.trim() ? newRewardCode.trim().toUpperCase() : undefined,
        titleEn: newRewardTitle.trim(),
        descriptionEn: newRewardDesc.trim(),
        category: newRewardCategory,
        requiredPoints: Number(newRewardPoints),
        validityDays: Math.max(1, Math.min(3650, Number(newRewardValidityDays) || 90)),
        maxRedemptionsPerCitizen: newRewardMaxPerCitizen.trim() ? Number(newRewardMaxPerCitizen) : null,
        totalStockLimit: newRewardStock.trim() ? Number(newRewardStock) : null,
        participatingLocations: newRewardLocations.trim() || null,
        termsAndConditions: newRewardTerms.trim() || null,
      };
      if (editingRewardId) {
        await apiFetch(`/api/admin/rewards/catalog/${editingRewardId}`, {
          method: 'PUT',
          token,
          body: payload,
        });
        setNotice({
          type: 'success',
          text: tr(lang, 'Redeemable reward updated.', 'ರಿಡೀಮ್ ಮಾಡಬಹುದಾದ ಬಹುಮಾನವನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.'),
        });
      } else {
        await apiFetch('/api/admin/rewards/catalog', {
          method: 'POST',
          token,
          body: payload,
        });
        setNotice({
          type: 'success',
          text: tr(lang, 'New redeemable reward created.', 'ಹೊಸ ರಿಡೀಮ್ ಮಾಡಬಹುದಾದ ಬಹುಮಾನವನ್ನು ರಚಿಸಲಾಗಿದೆ.'),
        });
      }
      resetCatalogForm();
      await loadAdminRewards();
    } catch (err) {
      setNotice({
        type: 'error',
        text: translateError(lang, err, 'Unable to save redeemable reward.', 'ಬಹುಮಾನವನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleToggleRewardActive = async (item: AdminRedeemableRewardItem) => {
    setNotice(null);
    try {
      await apiFetch(`/api/admin/rewards/catalog/${item.id}`, {
        method: 'PUT',
        token,
        body: { isActive: !item.isActive },
      });
      setNotice({
        type: 'success',
        text: item.isActive
          ? tr(lang, `Reward "${item.titleEn}" deactivated.`, `"${item.titleEn}" ಬಹುಮಾನವನ್ನು ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.`)
          : tr(lang, `Reward "${item.titleEn}" activated.`, `"${item.titleEn}" ಬಹುಮಾನವನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.`),
      });
      await loadAdminRewards();
    } catch (err) {
      setNotice({
        type: 'error',
        text: translateError(lang, err, 'Unable to update reward status.', 'ಬಹುಮಾನದ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    }
  };

  const refreshAll = () => {
    void loadCitizensAndConfig(searchTerm);
    void loadHistory();
    void loadAdminRewards();
    if (selectedCitizenId) void loadCitizenApps(selectedCitizenId);
    onChanged?.();
  };

  return (
    <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-600" />
            {role === 'admin'
              ? tr(
                  lang,
                  'Reward Points Based Application Priority Management',
                  'ಬಹುಮಾನ ಅಂಕ ಆಧಾರಿತ ಅರ್ಜಿ ಆದ್ಯತೆ ನಿರ್ವಹಣೆ'
                )
              : tr(
                  lang,
                  'Apply Citizen Reward Points to Assigned Department Applications',
                  'ನಿಯೋಜಿತ ಇಲಾಖಾ ಅರ್ಜಿಗಳಿಗೆ ನಾಗರಿಕ ಬಹುಮಾನ ಅಂಕ ಅನ್ವಯ'
                )}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              `Eligibility: ${config.eligibilityThreshold} pts · Second Priority: ${config.secondPriorityPoints} pts · First Priority: ${config.firstPriorityPoints} pts. Statutory priorities always take higher precedence.`,
              `ಅರ್ಹತೆ: ${config.eligibilityThreshold} ಅಂಕ · ದ್ವಿತೀಯ ಆದ್ಯತೆ: ${config.secondPriorityPoints} ಅಂಕ · ಪ್ರಥಮ ಆದ್ಯತೆ: ${config.firstPriorityPoints} ಅಂಕ.`
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={refreshAll}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {tr(lang, 'Refresh', 'ನವೀಕರಿಸಿ')}
        </button>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 border ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Admin-Only Configurable Thresholds */}
      {role === 'admin' && (
        <form
          onSubmit={handleSaveConfig}
          className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {tr(lang, 'Eligibility Threshold (pts)', 'ಅರ್ಹತಾ ಮಿತಿ (ಅಂಕ)')}
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              required
              value={cfgEligibility}
              onChange={(e) => setCfgEligibility(e.target.value)}
              className="portal-input w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-purple-800 dark:text-purple-300 mb-1">
              {tr(lang, 'Second Priority Points', 'ದ್ವಿತೀಯ ಆದ್ಯತೆ ಅಂಕ')}
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              required
              value={cfgSecond}
              onChange={(e) => setCfgSecond(e.target.value)}
              className="portal-input w-full text-xs px-3 py-2 rounded-lg border border-purple-300 dark:border-purple-700 bg-white dark:bg-slate-900 font-mono font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-amber-800 dark:text-amber-300 mb-1">
              {tr(lang, 'First Priority Points', 'ಪ್ರಥಮ ಆದ್ಯತೆ ಅಂಕ')}
            </label>
            <input
              type="number"
              min={2}
              max={10000}
              required
              value={cfgFirst}
              onChange={(e) => setCfgFirst(e.target.value)}
              className="portal-input w-full text-xs px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 font-mono font-bold"
            />
          </div>
          <button
            type="submit"
            disabled={savingConfig}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-[#06265B] hover:bg-[#0B57D0] text-white cursor-pointer disabled:opacity-50"
          >
            <Settings className="w-3.5 h-3.5" />
            {savingConfig
              ? tr(lang, 'Saving...', 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...')
              : tr(lang, 'Save Thresholds', 'ಮಿತಿಗಳನ್ನು ಉಳಿಸಿ')}
          </button>
        </form>
      )}

      {/* Citizen Search + Selected Citizen Applications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Search & Select Citizen */}
        <div className="lg:col-span-5 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadCitizensAndConfig(searchTerm);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={tr(lang, 'Search citizen by name, email, or mobile...', 'ನಾಗರಿಕರ ಹೆಸರು, ಇಮೇಲ್ ಅಥವಾ ಮೊಬೈಲ್ ಹುಡುಕಿ...')}
                className="portal-input w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 text-xs font-bold rounded-lg bg-[#0B57D0] text-white hover:bg-[#06265B] cursor-pointer"
            >
              {tr(lang, 'Search', 'ಹುಡುಕಿ')}
            </button>
          </form>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 max-h-96 overflow-y-auto">
            {loadingCitizens ? (
              <p className="p-4 text-xs text-slate-500">{tr(lang, 'Loading citizens...', 'ನಾಗರಿಕರನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...')}</p>
            ) : citizens.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">
                {role === 'employee'
                  ? tr(
                      lang,
                      'No citizens with applications found in your assigned office & departments.',
                      'ನಿಮ್ಮ ನಿಯೋಜಿತ ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಗಳಲ್ಲಿ ಯಾವುದೇ ನಾಗರಿಕ ಅರ್ಜಿಗಳು ಕಂಡುಬಂದಿಲ್ಲ.'
                    )
                  : tr(lang, 'No matching citizens found.', 'ಯಾವುದೇ ನಾಗರಿಕರು ಕಂಡುಬಂದಿಲ್ಲ.')}
              </p>
            ) : (
              citizens.map((c) => {
                const isSelected = selectedCitizenId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCitizenId(c.id)}
                    className={`w-full text-left p-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/40 border-l-4 border-l-[#0B57D0]'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {c.fullName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{c.email}</p>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-extrabold ${
                          c.isEligible
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <Coins className="w-3 h-3" />
                        {c.availablePoints} {tr(lang, 'pts', 'ಅಂಕ')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                      <span>{tr(lang, 'Apps:', 'ಅರ್ಜಿಗಳು:')} {c.totalApplications}</span>
                      <span>·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {tr(lang, 'Eligible:', 'ಅರ್ಹ:')} {c.eligibleApplications}
                      </span>
                      {c.prioritizedApplications > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-amber-700 dark:text-amber-300 font-semibold">
                            {tr(lang, 'Prioritized:', 'ಆದ್ಯತೆ ನೀಡಿದ:')} {c.prioritizedApplications}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Selected Citizen's Reward Balance & Applications */}
        <div className="lg:col-span-7 space-y-3">
          {!selectedCitizenId ? (
            <div className="h-full min-h-[220px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center p-6 text-center text-slate-500">
              <UserCheck className="w-8 h-8 text-slate-400 mb-2" />
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {tr(lang, 'Select a Citizen to View Applications & Apply Priority', 'ಅರ್ಜಿಗಳನ್ನು ನೋಡಲು ಮತ್ತು ಆದ್ಯತೆ ಅನ್ವಯಿಸಲು ನಾಗರಿಕರನ್ನು ಆಯ್ಕೆಮಾಡಿ')}
              </p>
              <p className="text-[11px] mt-1">
                {tr(
                  lang,
                  'Reward points can only be redeemed for a specific eligible citizen application by an authorized Administrator or Municipal Officer.',
                  'ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಅಧಿಕೃತ ಆಡಳಿತಾಧಿಕಾರಿ ಅಥವಾ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಮಾತ್ರ ನಿರ್ದಿಷ್ಟ ಅರ್ಜಿಗೆ ಅನ್ವಯಿಸಬಹುದು.'
                )}
              </p>
            </div>
          ) : loadingApps ? (
            <div className="p-6 text-xs text-slate-500">
              {tr(lang, 'Loading citizen applications...', 'ನಾಗರಿಕ ಅರ್ಜಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...')}
            </div>
          ) : selectedCitizenDetail ? (
            <>
              <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {selectedCitizenDetail.citizen.fullName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {selectedCitizenDetail.citizen.email}
                    {selectedCitizenDetail.citizen.mobile ? ` · ${selectedCitizenDetail.citizen.mobile}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-3 py-1 rounded-full bg-emerald-600 text-white font-mono font-extrabold">
                    {tr(lang, 'Available:', 'ಲಭ್ಯ:')} {selectedCitizenDetail.citizen.availablePoints} {tr(lang, 'pts', 'ಅಂಕ')}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300">
                    {tr(lang, 'Earned:', 'ಗಳಿಸಿದ:')} {selectedCitizenDetail.citizen.earnedPoints}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300">
                    {tr(lang, 'Redeemed:', 'ಬಳಸಿದ:')} {selectedCitizenDetail.citizen.redeemedPoints}
                  </span>
                </div>
              </div>

              {selectedCitizenDetail.applications.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 border border-slate-200 dark:border-slate-800 rounded-xl">
                  {tr(lang, 'No applications found for this citizen in your scope.', 'ಈ ನಾಗರಿಕರ ಯಾವುದೇ ಅರ್ಜಿಗಳು ಕಂಡುಬಂದಿಲ್ಲ.')}
                </p>
              ) : (
                <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                  {selectedCitizenDetail.applications.map((app) => (
                    <div
                      key={app.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-extrabold text-[#06265B] dark:text-sky-300">
                              {app.applicationNumber}
                            </span>
                            <PriorityLevelBadge level={app.priorityLevel} lang={lang} size="xs" />
                            {app.hasStatutoryPriority && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800 border border-red-300">
                                <ShieldCheck className="w-3 h-3" />
                                {tr(lang, 'Statutory Precedence Active', 'ಕಾನೂನುಬದ್ಧ ಪ್ರಾಶಸ್ತ್ಯ ಸಕ್ರಿಯ')}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {app.serviceNameEn} · {app.departmentNameEn}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {app.officeNameEn} · {tr(lang, 'Token', 'ಟೋಕನ್')} {app.tokenNumber} ({translateStatus(lang, app.tokenStatus)}) ·{' '}
                            {tr(lang, 'App Status:', 'ಅರ್ಜಿ ಸ್ಥಿತಿ:')}{' '}
                            <span className="font-semibold uppercase">{translateStatus(lang, app.status)}</span>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {app.eligibilityStatus === 'eligible' && (
                            <button
                              type="button"
                              onClick={() =>
                                setModalTarget({
                                  mode: 'apply',
                                  applicationId: app.id,
                                  applicationNumber: app.applicationNumber,
                                  serviceNameEn: app.serviceNameEn,
                                  departmentNameEn: app.departmentNameEn,
                                  tokenNumber: app.tokenNumber,
                                  citizenName: selectedCitizenDetail.citizen.fullName,
                                  availablePoints: selectedCitizenDetail.citizen.availablePoints,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-extrabold rounded-lg bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                            >
                              <Award className="w-3.5 h-3.5" />
                              {tr(lang, 'Apply Priority', 'ಆದ್ಯತೆ ಅನ್ವಯಿಸಿ')}
                            </button>
                          )}
                          {app.canCancelPriority && (
                            <button
                              type="button"
                              onClick={() =>
                                setModalTarget({
                                  mode: 'cancel',
                                  applicationId: app.id,
                                  applicationNumber: app.applicationNumber,
                                  serviceNameEn: app.serviceNameEn,
                                  departmentNameEn: app.departmentNameEn,
                                  tokenNumber: app.tokenNumber,
                                  citizenName: selectedCitizenDetail.citizen.fullName,
                                  availablePoints: selectedCitizenDetail.citizen.availablePoints,
                                  currentPriorityLevel: app.priorityLevel,
                                  currentPointsUsed: app.rewardPointsUsed,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {tr(lang, 'Cancel & Refund', 'ರದ್ದು & ಮರುಪಾವತಿ')}
                            </button>
                          )}
                        </div>
                      </div>

                      {app.priorityLevel !== 'normal' ? (
                        <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-950 dark:text-amber-200 space-y-0.5">
                          <p>
                            <span className="font-bold">{tr(lang, 'Points Used:', 'ಬಳಸಿದ ಅಂಕ:')}</span>{' '}
                            {app.rewardPointsUsed} {tr(lang, 'pts', 'ಅಂಕ')} ·{' '}
                            <span className="font-bold">{tr(lang, 'Approved By:', 'ಅನುಮೋದಿಸಿದವರು:')}</span>{' '}
                            {app.priorityApprovedByName || tr(lang, 'Staff', 'ಸಿಬ್ಬಂದಿ')} ({translateStatus(lang, app.priorityApprovedRole || 'employee')})
                            {app.priorityApprovedAt
                              ? ` · ${new Date(app.priorityApprovedAt).toLocaleString('en-IN')}`
                              : ''}
                          </p>
                          {app.priorityReason && (
                            <p>
                              <span className="font-bold">{tr(lang, 'Reason:', 'ಕಾರಣ:')}</span> {app.priorityReason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500">{app.eligibilityNote}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Reward Priority Transaction & Audit History */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <History className="w-4 h-4 text-[#0B57D0]" />
          {tr(lang, 'Reward Priority Transaction & Audit History', 'ಬಹುಮಾನ ಆದ್ಯತೆ ವಹಿವಾಟು ಮತ್ತು ಆಡಿಟ್ ಇತಿಹಾಸ')}
        </h4>
        {loadingHistory ? (
          <p className="text-xs text-slate-500">{tr(lang, 'Loading history...', 'ಇತಿಹಾಸ ಲೋಡ್ ಆಗುತ್ತಿದೆ...')}</p>
        ) : history.length === 0 ? (
          <p className="text-xs text-slate-500">
            {tr(lang, 'No reward priority transactions recorded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಬಹುಮಾನ ಆದ್ಯತೆ ವಹಿವಾಟು ದಾಖಲಾಗಿಲ್ಲ.')}
          </p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2.5 font-bold">{tr(lang, 'Citizen', 'ನಾಗರಿಕ')}</th>
                  <th className="px-3 py-2.5 font-bold">{tr(lang, 'Application & Dept', 'ಅರ್ಜಿ ಮತ್ತು ಇಲಾಖೆ')}</th>
                  <th className="px-3 py-2.5 font-bold">{tr(lang, 'Priority', 'ಆದ್ಯತೆ')}</th>
                  <th className="px-3 py-2.5 font-bold">{tr(lang, 'Points (Before / Used / Rem)', 'ಅಂಕಗಳು')}</th>
                  <th className="px-3 py-2.5 font-bold">{tr(lang, 'Applied By', 'ಅನ್ವಯಿಸಿದವರು')}</th>
                  <th className="px-3 py-2.5 font-bold">{tr(lang, 'Reason & Status', 'ಕಾರಣ ಮತ್ತು ಸ್ಥಿತಿ')}</th>
                  <th className="px-3 py-2.5 font-bold">{tr(lang, 'Date & Time', 'ದಿನಾಂಕ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5">
                      <p className="font-bold text-slate-900 dark:text-white">{h.citizenName}</p>
                      <p className="text-[11px] text-slate-500">{h.citizenEmail}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-mono font-bold text-[#06265B] dark:text-sky-300">
                        {h.applicationNumber}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        {h.serviceNameEn} · {h.departmentNameEn}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <PriorityLevelBadge level={h.priorityLevel} lang={lang} size="xs" />
                    </td>
                    <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                      <span className="text-slate-600 dark:text-slate-400">{h.pointsBefore}</span> →{' '}
                      <span className="font-bold text-amber-700 dark:text-amber-300">-{h.pointsUsed}</span> →{' '}
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        {h.pointsRemaining}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900 dark:text-white">{h.appliedByName}</p>
                      <p className="text-[11px] text-slate-500 uppercase">{h.appliedByRole}</p>
                    </td>
                    <td className="px-3 py-2.5 max-w-xs">
                      <p className="text-slate-800 dark:text-slate-200">{h.reason}</p>
                      {h.status === 'cancelled' ? (
                        <p className="text-[11px] font-semibold text-red-700 dark:text-red-300 mt-0.5">
                          {tr(
                            lang,
                            `Cancelled by ${h.cancelledByName || 'Staff'}: ${h.cancelReason} (Refunded)`,
                            `${h.cancelledByName || 'ಸಿಬ್ಬಂದಿ'} ರದ್ದುಗೊಳಿಸಿದ್ದಾರೆ: ${h.cancelReason} (ಮರುಪಾವತಿಯಾಗಿದೆ)`
                          )}
                        </p>
                      ) : (
                        <span className="inline-block mt-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          {tr(lang, 'Approved', 'ಅನುಮೋದಿಸಲಾಗಿದೆ')}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(h.createdAt).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {role === 'admin' && adminRewards && (
        <div className="space-y-5 pt-4 border-t border-slate-200 dark:border-slate-800">
          {/* Complaint Category Reward Points */}
          <form onSubmit={handleSaveCategoryRules} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {tr(lang, 'Approved Complaint Category Reward Points', 'ಅನುಮೋದಿತ ದೂರು ವರ್ಗದ ಬಹುಮಾನ ಅಂಕಗಳು')}
              </h4>
              <button
                type="submit"
                disabled={savingCatRules}
                className="px-3 py-1.5 text-xs font-bold rounded-lg bg-[#06265B] hover:bg-[#0B57D0] text-white disabled:opacity-50 cursor-pointer"
              >
                {savingCatRules
                  ? tr(lang, 'Saving...', 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...')
                  : tr(lang, 'Save Category Points', 'ವರ್ಗ ಅಂಕಗಳನ್ನು ಉಳಿಸಿ')}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {adminRewards.categoryRules.map((rule) => (
                <label
                  key={rule.category}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {lang === 'kn' ? rule.labelKn : rule.labelEn}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={catPointsDraft[rule.category] ?? rule.points}
                    onChange={(e) =>
                      setCatPointsDraft((prev) => ({
                        ...prev,
                        [rule.category]: Number(e.target.value),
                      }))
                    }
                    className="w-16 px-2 py-1 font-mono font-bold rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-right"
                  />
                </label>
              ))}
            </div>
          </form>

          {/* Redeemable Rewards Catalog Management */}
          <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {tr(lang, 'Redeemable Rewards Catalogue Management', 'ರಿಡೀಮ್ ಮಾಡಬಹುದಾದ ಬಹುಮಾನಗಳ ಪಟ್ಟಿ ನಿರ್ವಹಣೆ')}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {tr(
                    lang,
                    'Create, edit, activate/deactivate rewards, and manage total stock & per-citizen redemption limits.',
                    'ಬಹುಮಾನಗಳನ್ನು ರಚಿಸಿ, ತಿದ್ದುಪಡಿ ಮಾಡಿ, ಸಕ್ರಿಯ/ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿ ಮತ್ತು ಒಟ್ಟು ಸ್ಟಾಕ್ ಹಾಗೂ ಪ್ರತಿ ನಾಗರಿಕ ಮಿತಿಯನ್ನು ನಿರ್ವಹಿಸಿ.'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={adminCatalogSearch}
                    onChange={(e) => setAdminCatalogSearch(e.target.value)}
                    placeholder={tr(lang, 'Search name or ID...', 'ಹೆಸರು ಅಥವಾ ಐಡಿ ಹುಡುಕಿ...')}
                    className="pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-44"
                  />
                </div>
                <select
                  value={adminCatalogStatusFilter}
                  onChange={(e) =>
                    setAdminCatalogStatusFilter(
                      e.target.value as 'all' | 'active' | 'inactive' | 'out_of_stock'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                >
                  <option value="all">{tr(lang, 'All Status', 'ಎಲ್ಲಾ ಸ್ಥಿತಿ')}</option>
                  <option value="active">{tr(lang, 'Active', 'ಸಕ್ರಿಯ')}</option>
                  <option value="inactive">{tr(lang, 'Inactive', 'ನಿಷ್ಕ್ರಿಯ')}</option>
                  <option value="out_of_stock">{tr(lang, 'Out of Stock', 'ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ')}</option>
                </select>
              </div>
            </div>

            <form onSubmit={handleSaveCatalogReward} className="space-y-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newRewardTitle}
                  onChange={(e) => setNewRewardTitle(e.target.value)}
                  placeholder={tr(lang, 'Reward Name (e.g., Museum Entry Pass)...', 'ಬಹುಮಾನದ ಹೆಸರು...')}
                  className="sm:col-span-4 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  type="text"
                  disabled={Boolean(editingRewardId)}
                  value={newRewardCode}
                  onChange={(e) => setNewRewardCode(e.target.value)}
                  placeholder={tr(lang, 'Reward ID (optional auto)', 'ಬಹುಮಾನ ಐಡಿ')}
                  title={tr(lang, 'Unique Reward ID (auto-generated if blank)', 'ಅನನ್ಯ ಬಹುಮಾನ ಐಡಿ (ಖಾಲಿ ಬಿಟ್ಟರೆ ಸ್ವಯಂ ರಚನೆಯಾಗುತ್ತದೆ)')}
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono disabled:opacity-60"
                />
                <select
                  value={newRewardCategory}
                  onChange={(e) => setNewRewardCategory(e.target.value)}
                  aria-label={tr(lang, 'Reward category', 'ಬಹುಮಾನದ ವರ್ಗ')}
                  className="sm:col-span-2 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
                >
                  <option value="municipal_benefit">{translateRewardCategory(lang, 'municipal_benefit')}</option>
                  <option value="heritage_tourism">{translateRewardCategory(lang, 'heritage_tourism')}</option>
                  <option value="eco_green">{translateRewardCategory(lang, 'eco_green')}</option>
                  <option value="education_recreation">{translateRewardCategory(lang, 'education_recreation')}</option>
                  <option value="recognition">{translateRewardCategory(lang, 'recognition')}</option>
                  <option value="community_events">{translateRewardCategory(lang, 'community_events')}</option>
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  max={10000}
                  value={newRewardPoints}
                  onChange={(e) => setNewRewardPoints(e.target.value)}
                  placeholder={tr(lang, 'Points', 'ಅಂಕಗಳು')}
                  title={tr(lang, 'Required Points', 'ಅಗತ್ಯವಿರುವ ಅಂಕಗಳು')}
                  className="sm:col-span-1 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
                <input
                  type="number"
                  required
                  min={1}
                  max={3650}
                  value={newRewardValidityDays}
                  onChange={(e) => setNewRewardValidityDays(e.target.value)}
                  placeholder={tr(lang, 'Days', 'ದಿನಗಳು')}
                  title={tr(lang, 'Validity Period (days)', 'ಮಾನ್ಯತೆಯ ಅವಧಿ (ದಿನಗಳು)')}
                  className="sm:col-span-1 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
                <input
                  type="number"
                  min={1}
                  value={newRewardMaxPerCitizen}
                  onChange={(e) => setNewRewardMaxPerCitizen(e.target.value)}
                  placeholder={tr(lang, 'Limit', 'ಮಿತಿ')}
                  title={tr(lang, 'Max redemptions per citizen (blank = unlimited)', 'ಪ್ರತಿ ನಾಗರಿಕರಿಗೆ ಗರಿಷ್ಠ ವಿನಿಮಯ (ಖಾಲಿ = ಅನಿಯಮಿತ)')}
                  className="sm:col-span-1 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
                <input
                  type="number"
                  min={1}
                  value={newRewardStock}
                  onChange={(e) => setNewRewardStock(e.target.value)}
                  placeholder={tr(lang, 'Stock', 'ಸ್ಟಾಕ್')}
                  title={tr(lang, 'Total stock limit (blank = unlimited)', 'ಒಟ್ಟು ಸ್ಟಾಕ್ ಮಿತಿ (ಖಾಲಿ = ಅನಿಯಮಿತ)')}
                  className="sm:col-span-1 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  minLength={5}
                  value={newRewardDesc}
                  onChange={(e) => setNewRewardDesc(e.target.value)}
                  placeholder={tr(lang, 'Reward Description...', 'ಬಹುಮಾನದ ವಿವರಣೆ...')}
                  className="sm:col-span-4 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  type="text"
                  value={newRewardLocations}
                  onChange={(e) => setNewRewardLocations(e.target.value)}
                  placeholder={tr(lang, 'Participating Authorized Locations (Admin configured)...', 'ಭಾಗವಹಿಸುವ ಅಧಿಕೃತ ಸ್ಥಳಗಳು...')}
                  className="sm:col-span-4 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  type="text"
                  value={newRewardTerms}
                  onChange={(e) => setNewRewardTerms(e.target.value)}
                  placeholder={tr(lang, 'Terms & Conditions...', 'ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು...')}
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <div className="sm:col-span-2 flex gap-1.5 justify-end">
                  <button
                    type="submit"
                    disabled={savingCatalog}
                    className="flex-1 px-3 py-2 rounded-lg bg-[#06265B] hover:bg-[#0B57D0] text-white font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {editingRewardId ? tr(lang, 'Update Reward', 'ನವೀಕರಿಸಿ') : tr(lang, 'Add Reward', 'ಸೇರಿಸಿ')}
                  </button>
                  {editingRewardId && (
                    <button
                      type="button"
                      onClick={resetCatalogForm}
                      className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                      title={tr(lang, 'Cancel Edit', 'ತಿದ್ದುಪಡಿ ರದ್ದು')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </form>

            {(() => {
              const q = adminCatalogSearch.trim().toLowerCase();
              const filteredAdminCatalog = adminRewards.catalog.filter((item) => {
                const remaining =
                  item.totalStockLimit != null
                    ? Math.max(0, item.totalStockLimit - item.redeemedCount)
                    : null;
                const isOutOfStock = remaining !== null && remaining <= 0;
                if (adminCatalogStatusFilter === 'active' && (!item.isActive || isOutOfStock)) return false;
                if (adminCatalogStatusFilter === 'inactive' && item.isActive) return false;
                if (adminCatalogStatusFilter === 'out_of_stock' && (!item.isActive || !isOutOfStock)) return false;
                if (!q) return true;
                return (
                  item.titleEn.toLowerCase().includes(q) ||
                  item.code.toLowerCase().includes(q) ||
                  item.descriptionEn.toLowerCase().includes(q)
                );
              });

              if (filteredAdminCatalog.length === 0) {
                return (
                  <p className="text-xs text-slate-500 py-3">
                    {tr(lang, 'No catalogue rewards match the current search or filter.', 'ಪ್ರಸ್ತುತ ಹುಡುಕಾಟ ಅಥವಾ ಫಿಲ್ಟರ್‌ಗೆ ಯಾವುದೇ ಬಹುಮಾನಗಳು ಕಂಡುಬಂದಿಲ್ಲ.')}
                  </p>
                );
              }

              return (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {filteredAdminCatalog.map((item) => {
                    const remaining =
                      item.totalStockLimit != null
                        ? Math.max(0, item.totalStockLimit - item.redeemedCount)
                        : null;
                    const statusBadge = !item.isActive
                      ? {
                          label: tr(lang, 'Inactive', 'ನಿಷ್ಕ್ರಿಯ'),
                          cls: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
                        }
                      : remaining !== null && remaining <= 0
                        ? {
                            label: tr(lang, 'Out of Stock', 'ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ'),
                            cls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
                          }
                        : {
                            label: tr(lang, 'Active', 'ಸಕ್ರಿಯ'),
                            cls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
                          };
                    return (
                      <div key={item.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5 max-w-2xl">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {item.titleEn}
                            </p>
                            <span className="font-mono text-[11px] font-bold text-[#0A3A8A] dark:text-sky-400">
                              {item.code}
                            </span>
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge.cls}`}>
                              {statusBadge.label}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">{item.descriptionEn}</p>
                          <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {tr(lang, 'Required:', 'ಅಗತ್ಯ:')} {item.requiredPoints} {tr(lang, 'pts', 'ಅಂಕ')} ·{' '}
                            {tr(lang, 'Validity:', 'ಮಾನ್ಯತೆ:')} {item.validityDays ?? 90}{tr(lang, 'd', ' ದಿ')} ·{' '}
                            {tr(lang, 'Total Stock:', 'ಒಟ್ಟು ಸ್ಟಾಕ್:')}{' '}
                            {item.totalStockLimit != null ? item.totalStockLimit : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')} ·{' '}
                            {tr(lang, 'Remaining:', 'ಉಳಿದಿರುವುದು:')}{' '}
                            {remaining != null ? remaining : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')} ·{' '}
                            {tr(lang, 'Redeemed:', 'ವಿನಿಮಯ:')} {item.redeemedCount} ·{' '}
                            {tr(lang, 'Per Citizen:', 'ಪ್ರತಿ ನಾಗರಿಕ:')}{' '}
                            {item.maxRedemptionsPerCitizen != null
                              ? item.maxRedemptionsPerCitizen
                              : tr(lang, 'Unlimited', 'ಅನಿಯಮಿತ')}
                          </p>
                          {item.participatingLocations && (
                            <p className="text-[11px] text-slate-500">
                              <strong className="text-slate-700 dark:text-slate-300">
                                {tr(lang, 'Locations:', 'ಸ್ಥಳಗಳು:')}
                              </strong>{' '}
                              {item.participatingLocations}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRewardId(item.id);
                              setNewRewardCode(item.code);
                              setNewRewardTitle(item.titleEn);
                              setNewRewardDesc(item.descriptionEn);
                              setNewRewardCategory(item.category || 'municipal_benefit');
                              setNewRewardPoints(String(item.requiredPoints));
                              setNewRewardValidityDays(String(item.validityDays ?? 90));
                              setNewRewardMaxPerCitizen(
                                item.maxRedemptionsPerCitizen != null ? String(item.maxRedemptionsPerCitizen) : ''
                              );
                              setNewRewardStock(item.totalStockLimit != null ? String(item.totalStockLimit) : '');
                              setNewRewardLocations(item.participatingLocations || '');
                              setNewRewardTerms(item.termsAndConditions || '');
                            }}
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                          >
                            {tr(lang, 'Edit', 'ತಿದ್ದುಪಡಿ')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleRewardActive(item)}
                            className={`px-2.5 py-1 rounded font-semibold cursor-pointer text-white ${
                              item.isActive ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-700 hover:bg-emerald-800'
                            }`}
                          >
                            {item.isActive ? tr(lang, 'Deactivate', 'ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿ') : tr(lang, 'Activate', 'ಸಕ್ರಿಯಗೊಳಿಸಿ')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Citizen Reward Claims, Redemptions & Audit Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 dark:text-white">
                {tr(lang, 'Recent Citizen Reward Claims', 'ಇತ್ತೀಚಿನ ನಾಗರಿಕ ಬಹುಮಾನ ಕ್ಲೈಮ್‌ಗಳು')} ({adminRewards.claims.length})
              </h4>
              {adminRewards.claims.length === 0 ? (
                <p className="text-slate-500">{tr(lang, 'No reward claims recorded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಕ್ಲೈಮ್ ದಾಖಲಾಗಿಲ್ಲ.')}</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-56 overflow-y-auto">
                  {adminRewards.claims.map((cl) => (
                    <div key={cl.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {cl.citizenName} · <span className="font-mono">{cl.trackingNumber}</span>
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {cl.claimCode} · {new Date(cl.claimedAt).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        +{cl.pointsAmount} {tr(lang, 'pts', 'ಅಂಕ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 dark:text-white">
                {tr(lang, 'Recent Reward Redemptions & Audit', 'ಇತ್ತೀಚಿನ ರಿಡೆಂಪ್ಶನ್‌ಗಳು ಮತ್ತು ಆಡಿಟ್')} ({adminRewards.redemptions.length})
              </h4>
              {adminRewards.redemptions.length === 0 ? (
                <p className="text-slate-500">{tr(lang, 'No reward redemptions recorded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ರಿಡೆಂಪ್ಶನ್ ದಾಖಲಾಗಿಲ್ಲ.')}</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-56 overflow-y-auto">
                  {adminRewards.redemptions.map((rd) => {
                    const usageCls =
                      rd.usageStatus === 'used'
                        ? 'bg-blue-100 text-blue-800 border-blue-200'
                        : rd.usageStatus === 'expired'
                          ? 'bg-rose-100 text-rose-800 border-rose-200'
                          : rd.usageStatus === 'cancelled'
                            ? 'bg-slate-100 text-slate-700 border-slate-300'
                            : 'bg-emerald-100 text-emerald-800 border-emerald-200';
                    return (
                      <div key={rd.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {rd.citizenName} · {rd.rewardTitle}
                            {rd.rewardCode ? (
                              <span className="ml-1.5 font-mono text-[11px] text-[#0A3A8A] dark:text-sky-400">
                                ({rd.rewardCode})
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500">
                            {rd.transactionId} · {rd.balanceBefore}→{rd.balanceAfter} {tr(lang, 'pts', 'ಅಂಕ')} · {new Date(rd.createdAt).toLocaleString('en-IN')}
                          </p>
                          {rd.usageStatus === 'used' && (rd.usedLocation || rd.usedByName) && (
                            <p className="text-[10.5px] text-blue-700 dark:text-sky-400 font-semibold">
                              {tr(lang, 'Used at', 'ಬಳಸಿದ ಸ್ಥಳ:')} {rd.usedLocation || tr(lang, 'Verified Venue', 'ಪರಿಶೀಲಿತ ಸ್ಥಳ')}
                              {rd.usedByName ? ` · ${tr(lang, 'Verified by', 'ಪರಿಶೀಲಿಸಿದವರು:')} ${rd.usedByName}` : ''}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0 space-y-0.5">
                          <span className="font-mono font-bold text-amber-700 dark:text-amber-400 block">
                            -{rd.pointsDeducted} {tr(lang, 'pts', 'ಅಂಕ')}
                          </span>
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold border uppercase ${usageCls}`}>
                            {translateStatus(lang, rd.usageStatus || 'valid')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Admin QR Reward Pass Verification & QR Verification Audit History */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-800/30">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#0A3A8A] dark:text-sky-400" />
                <h4 className="font-bold text-slate-900 dark:text-white">
                  {tr(lang, 'QR Reward Pass Verification (Admin Desk)', 'QR ಬಹುಮಾನ ಪಾಸ್ ಪರಿಶೀಲನೆ (ಆಡಳಿತಾಧಿಕಾರಿ)')}
                </h4>
              </div>
              <RewardPassVerifierWidget
                lang={lang}
                token={token}
                compact
                onMarkedUsed={() => void loadAdminRewards()}
              />
            </div>

            <div className="lg:col-span-5 space-y-2">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>
                  {tr(lang, 'QR Verification & Reward Audit History', 'QR ಪರಿಶೀಲನೆ ಮತ್ತು ಬಹುಮಾನ ಆಡಿಟ್ ಇತಿಹಾಸ')} (
                  {adminRewards.auditLogs.length})
                </span>
              </h4>
              {adminRewards.auditLogs.length === 0 ? (
                <p className="text-slate-500">{tr(lang, 'No reward audit entries yet.', 'ಯಾವುದೇ ಆಡಿಟ್ ದಾಖಲೆಗಳು ಇನ್ನೂ ಇಲ್ಲ.')}</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-64 overflow-y-auto">
                  {adminRewards.auditLogs.slice(0, 25).map((log) => (
                    <div key={log.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-[11px] text-[#0A3A8A] dark:text-sky-400 truncate">
                          {log.action}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                          {log.actorName} ({log.actorRole})
                          {log.entityId ? ` · #${log.entityId}` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-[10.5px] text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {modalTarget && (
        <RewardPriorityActionModal
          token={token}
          lang={lang}
          config={config}
          target={modalTarget}
          onClose={() => setModalTarget(null)}
          onSuccess={(msg) => {
            setNotice({ type: 'success', text: msg });
            refreshAll();
          }}
        />
      )}
    </section>
  );
};
