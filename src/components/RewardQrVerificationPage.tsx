import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  QrCode,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { tr, translateError, translateServerMessage } from '../i18n/translations.ts';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';

export interface VerifiedRewardPassResponse {
  found: boolean;
  verificationStatus: 'VALID' | 'ALREADY_USED' | 'EXPIRED' | 'CANCELLED' | 'INVALID';
  message: string;
  canMarkAsUsed: boolean;
  staffAuthorized?: boolean;
  pass: {
    transactionId: string;
    verificationToken: string;
    rewardCode: string;
    rewardTitle: string;
    rewardTitleKn?: string;
    rewardDescription?: string;
    citizenName: string;
    citizenCode: string;
    pointsDeducted: number;
    redemptionStatus?: string;
    usageStatus: 'valid' | 'used' | 'expired' | 'cancelled';
    redeemedAt: string;
    validUntil: string | null;
    usedAt: string | null;
    usedByName: string | null;
    usedLocation: string | null;
    verificationNotes: string | null;
    participatingLocations: string | null;
    termsAndConditions: string | null;
  } | null;
}

interface RewardPassVerifierWidgetProps {
  lang: 'en' | 'kn';
  token: string | null;
  initialQueryToken?: string;
  compact?: boolean;
  onMarkedUsed?: () => void;
}

/**
 * Reusable QR Reward Pass Verifier used both on the standalone /verify-reward page
 * and inside the Municipal Officer & Administrator dashboards.
 */
export const RewardPassVerifierWidget: React.FC<RewardPassVerifierWidgetProps> = ({
  lang,
  token,
  initialQueryToken = '',
  compact = false,
  onMarkedUsed,
}) => {
  const [inputToken, setInputToken] = useState(initialQueryToken);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifiedRewardPassResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [usedLocation, setUsedLocation] = useState('');
  const [verificationNotes, setVerificationNotes] = useState('');
  const [markingUsed, setMarkingUsed] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const verifyToken = useCallback(
    async (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;
      setLoading(true);
      setError(null);
      setActionBanner(null);
      try {
        const endpoint = token
          ? `/api/smart/rewards/verify-pass?token=${encodeURIComponent(clean)}`
          : `/api/public/rewards/verify?token=${encodeURIComponent(clean)}`;
        const res = await apiFetch<VerifiedRewardPassResponse>(
          endpoint,
          token ? { token } : undefined
        );
        setResult(res);
      } catch (err) {
        // Fallback to public verify if citizen is signed in (smart endpoint is admin/employee only)
        if (token) {
          try {
            const pubRes = await apiFetch<VerifiedRewardPassResponse>(
              `/api/public/rewards/verify?token=${encodeURIComponent(clean)}`,
              { token }
            );
            setResult(pubRes);
            return;
          } catch {
            // Fall through to error message
          }
        }
        setError(
          translateError(
            lang,
            err,
            'Unable to verify reward QR pass.',
            'ಬಹುಮಾನ QR ಪಾಸ್ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
          )
        );
        setResult(null);
      } finally {
        setLoading(false);
      }
    },
    [token, lang]
  );

  useEffect(() => {
    if (initialQueryToken.trim()) {
      setInputToken(initialQueryToken);
      void verifyToken(initialQueryToken);
    }
  }, [initialQueryToken, verifyToken]);

  const handleSubmitLookup = (e: React.FormEvent) => {
    e.preventDefault();
    void verifyToken(inputToken);
  };

  const handleMarkAsUsed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !result?.pass) return;
    setMarkingUsed(true);
    setError(null);
    setActionBanner(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/smart/rewards/verify-pass/use', {
        method: 'POST',
        token,
        body: {
          token: result.pass.verificationToken || result.pass.transactionId,
          usedLocation: usedLocation.trim() || 'Authorized Verification Counter',
          verificationNotes: verificationNotes.trim() || undefined,
        },
      });
      setActionBanner(translateServerMessage(lang, res.message));
      setUsedLocation('');
      setVerificationNotes('');
      await verifyToken(result.pass.verificationToken || result.pass.transactionId);
      onMarkedUsed?.();
    } catch (err) {
      setError(
        translateError(
          lang,
          err,
          'Unable to mark reward pass as USED.',
          'ಬಹುಮಾನ ಪಾಸ್ ಅನ್ನು ಬಳಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setMarkingUsed(false);
    }
  };

  const statusMeta = result
    ? result.verificationStatus === 'VALID'
      ? {
          wrap: 'bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200',
          icon: <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />,
          title: tr(lang, 'VALID DIGITAL REWARD PASS', 'ಮಾನ್ಯವಾದ ಡಿಜಿಟಲ್ ಬಹುಮಾನ ಪಾಸ್'),
        }
      : result.verificationStatus === 'ALREADY_USED'
        ? {
            wrap: 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200',
            icon: <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />,
            title: tr(lang, 'ALREADY USED — DUPLICATE ENTRY BLOCKED', 'ಈಗಾಗಲೇ ಬಳಸಲಾಗಿದೆ — ಮರುಬಳಕೆ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ'),
          }
        : result.verificationStatus === 'EXPIRED'
          ? {
              wrap: 'bg-rose-50 border-rose-300 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200',
              icon: <Clock className="w-5 h-5 text-rose-600 shrink-0" />,
              title: tr(lang, 'EXPIRED REWARD PASS', 'ಅವಧಿ ಮುಗಿದ ಬಹುಮಾನ ಪಾಸ್'),
            }
          : {
              wrap: 'bg-rose-50 border-rose-300 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200',
              icon: <XCircle className="w-5 h-5 text-rose-600 shrink-0" />,
              title: tr(lang, 'INVALID OR UNRECOGNIZED QR CODE', 'ಅಮಾನ್ಯ QR ಕೋಡ್'),
            }
    : null;

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <form onSubmit={handleSubmitLookup} className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <QrCode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={inputToken}
            onChange={(e) => setInputToken(e.target.value)}
            placeholder={tr(
              lang,
              'Scan/paste QR URL, Verification Token (KAV-...), or Redemption ID (RDM-KA-...)',
              'QR URL, ಪರಿಶೀಲನೆ ಟೋಕನ್ (KAV-...), ಅಥವಾ ವಿನಿಮಯ ಐಡಿ ನಮೂದಿಸಿ...'
            )}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0A3A8A]"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !inputToken.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0A3A8A] hover:bg-[#0D4DB8] text-white text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          <span>{loading ? tr(lang, 'Verifying...', 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...') : tr(lang, 'Verify QR Pass', 'QR ಪಾಸ್ ಪರಿಶೀಲಿಸಿ')}</span>
        </button>
      </form>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs font-bold text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {actionBanner && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionBanner}</span>
        </div>
      )}

      {result && statusMeta && (
        <div className="space-y-3">
          <div className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 ${statusMeta.wrap}`}>
            {statusMeta.icon}
            <div className="text-xs">
              <p className="font-extrabold tracking-wide">{statusMeta.title}</p>
              <p className="mt-0.5 font-medium">{translateServerMessage(lang, result.message)}</p>
            </div>
          </div>

          {result.pass && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden text-xs">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {lang === 'kn' && result.pass.rewardTitleKn ? result.pass.rewardTitleKn : result.pass.rewardTitle}
                  </p>
                  <p className="font-mono text-[11px] font-bold text-[#0A3A8A] dark:text-sky-400">
                    {result.pass.rewardCode} · {result.pass.transactionId}
                  </p>
                </div>
                <span className="font-mono font-extrabold text-amber-700 dark:text-amber-400">
                  -{result.pass.pointsDeducted} {tr(lang, 'pts', 'ಅಂಕಗಳು')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-700">
                <div className="p-3.5 space-y-1.5">
                  <p>
                    <span className="text-slate-500">{tr(lang, 'Citizen Name:', 'ನಾಗರಿಕ ಹೆಸರು:')}</span>{' '}
                    <strong className="text-slate-900 dark:text-white">{result.pass.citizenName}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">{tr(lang, 'Citizen ID:', 'ನಾಗರಿಕ ಐಡಿ:')}</span>{' '}
                    <strong className="font-mono text-slate-800 dark:text-slate-200">{result.pass.citizenCode}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">{tr(lang, 'Redeemed On:', 'ವಿನಿಮಯ ದಿನಾಂಕ:')}</span>{' '}
                    <strong className="font-mono">{formatIstDateTime(result.pass.redeemedAt)}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">{tr(lang, 'Valid Until:', 'ಮಾನ್ಯತೆಯ ಅವಧಿ:')}</span>{' '}
                    <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                      {result.pass.validUntil ? formatIstDateTime(result.pass.validUntil) : 'No Expiry'}
                    </strong>
                  </p>
                </div>
                <div className="p-3.5 space-y-1.5">
                  <p className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#0A3A8A] shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-700 dark:text-slate-200">
                        {tr(lang, 'Participating Locations:', 'ಭಾಗವಹಿಸುವ ಸ್ಥಳಗಳು:')}{' '}
                      </strong>
                      {result.pass.participatingLocations || 'Admin-Configured Participating Locations'}
                    </span>
                  </p>
                  {result.pass.usedAt && (
                    <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200">
                      <p className="font-bold">
                        {tr(lang, 'Used At:', 'ಬಳಸಿದ ಸಮಯ:')} {formatIstDateTime(result.pass.usedAt)}
                      </p>
                      {result.pass.usedLocation && <p>{tr(lang, 'Venue:', 'ಸ್ಥಳ:')} {result.pass.usedLocation}</p>}
                      {result.pass.usedByName && <p>{tr(lang, 'Verified By:', 'ಪರಿಶೀಲಿಸಿದವರು:')} {result.pass.usedByName}</p>}
                    </div>
                  )}
                </div>
              </div>

              {/* Staff-only Mark as USED Action */}
              {result.canMarkAsUsed && (
                <form
                  onSubmit={handleMarkAsUsed}
                  className="p-4 bg-emerald-50/70 dark:bg-emerald-950/20 border-t border-emerald-200 dark:border-emerald-800 space-y-2.5"
                >
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>
                      {tr(
                        lang,
                        'Authorized Verification Action — Mark Reward Pass as USED',
                        'ಅಧಿಕೃತ ಪರಿಶೀಲನಾ ಕ್ರಮ — ಬಹುಮಾನ ಪಾಸ್ ಅನ್ನು ಬಳಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿ'
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={usedLocation}
                      onChange={(e) => setUsedLocation(e.target.value)}
                      placeholder={tr(
                        lang,
                        'Participating location / gate / counter name...',
                        'ಭಾಗವಹಿಸುವ ಸ್ಥಳ / ಗೇಟ್ / ಕೌಂಟರ್ ಹೆಸರು...'
                      )}
                      className="px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={verificationNotes}
                      onChange={(e) => setVerificationNotes(e.target.value)}
                      placeholder={tr(lang, 'Optional staff remarks...', 'ಐಚ್ಛಿಕ ಸಿಬ್ಬಂದಿ ಟಿಪ್ಪಣಿ...')}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={markingUsed}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {markingUsed
                        ? tr(lang, 'Marking as USED...', 'ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...')
                        : tr(lang, 'Confirm & Mark Pass as USED', 'ದೃಢೀಕರಿಸಿ ಮತ್ತು ಬಳಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿ')}
                    </span>
                  </button>
                </form>
              )}

              {result.verificationStatus === 'VALID' && !result.canMarkAsUsed && (
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {tr(
                    lang,
                    'Sign in as an Authorized Municipal Verification Officer or Administrator to mark this pass as USED.',
                    'ಈ ಪಾಸ್ ಅನ್ನು ಬಳಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲು ಅಧಿಕೃತ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಅಥವಾ ಆಡಳಿತಾಧಿಕಾರಿಯಾಗಿ ಸೈನ್ ಇನ್ ಮಾಡಿ.'
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const RewardQrVerificationPage: React.FC<{
  initialToken: string;
  onBackToPortal: () => void;
}> = ({ initialToken, onBackToPortal }) => {
  const { user, token, lang } = useAuth();

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950">
      <div className="h-1.5 w-full bg-gradient-to-r from-[#FF9933] via-white to-[#138808]" />
      <header className="bg-[#0B2545] text-white px-4 sm:px-6 py-4 shadow-sm">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-6 h-6 text-[#FFC928] shrink-0" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                {tr(lang, 'Government of Karnataka · KA Municipal Queue', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ · KA ಮುನಿಸಿಪಲ್ ಕ್ಯೂ')}
              </p>
              <h1 className="text-base sm:text-lg font-extrabold">
                {tr(lang, 'Digital Reward Pass QR Verification', 'ಡಿಜಿಟಲ್ ಬಹುಮಾನ ಪಾಸ್ QR ಪರಿಶೀಲನೆ')}
              </h1>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToPortal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              {user
                ? tr(lang, 'Back to Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹಿಂತಿರುಗಿ')
                : tr(lang, 'Back to Portal', 'ಪೋರ್ಟಲ್‌ಗೆ ಹಿಂತಿರುಗಿ')}
            </span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 sm:p-6">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {tr(lang, 'Verify Citizen Digital Reward Pass', 'ನಾಗರಿಕ ಡಿಜಿಟಲ್ ಬಹುಮಾನ ಪಾಸ್ ಪರಿಶೀಲಿಸಿ')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  lang,
                  'Instant verification of pass validity, expiry, and single-use status without exposing sensitive personal information.',
                  'ಸೂಕ್ಷ್ಮ ವೈಯಕ್ತಿಕ ಮಾಹಿತಿಯನ್ನು ಬಹಿರಂಗಪಡಿಸದೆ ಪಾಸ್ ಮಾನ್ಯತೆ, ಅವಧಿ ಮತ್ತು ಬಳಕೆಯ ಸ್ಥಿತಿಯನ್ನು ತಕ್ಷಣ ಪರಿಶೀಲಿಸಿ.'
                )}
              </p>
            </div>
            {user && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-[11px] font-bold text-[#0A3A8A] dark:text-sky-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {user.fullName} ({user.role})
                </span>
              </span>
            )}
          </div>

          <RewardPassVerifierWidget
            lang={lang}
            token={token}
            initialQueryToken={initialToken}
          />
        </div>
      </main>
    </div>
  );
};
