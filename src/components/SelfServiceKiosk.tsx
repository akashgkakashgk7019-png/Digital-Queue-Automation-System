import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Printer,
  Search,
  Ticket,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { localizedName, tr, translateServerMessage, translateStatus } from '../i18n/translations.ts';
import { apiFetch } from '../lib/api.ts';
import { useNavigationHistory } from '../lib/useNavigationHistory.ts';
import { downloadTokenReceiptPdf } from '../lib/exportReports.ts';
import { KarnatakaEmblem, TricolourAccentBar } from './Emblem.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';
import { PortalBackButton } from './PortalBackButton.tsx';

interface KioskPrediction {
  waitingTokens: number;
  historicalAvgMinutes: number;
  effectiveParallelCounters: number;
  predictedWaitMinutes: number;
  disclaimer: string;
}

interface KioskWalkinResult {
  tokenNumber: string;
  appointmentCode: string;
  applicationNumber: string;
  assignedCounter: string;
  officeNameEn: string;
  officeNameKn: string;
  officeAddress: string;
  serviceNameEn: string;
  serviceNameKn: string;
  departmentNameEn: string;
  appointmentDate: string;
  reportingTime: string;
  feeInr: number;
  maskedMobile: string;
  prediction: KioskPrediction;
}

interface KioskVerifyResult {
  verified: boolean;
  appointmentCode: string;
  tokenNumber: string;
  status: string;
  arrivalStatus: string;
  appointmentDate: string;
  reportingTime: string;
  citizenDisplayName: string;
  officeNameEn: string;
  officeNameKn: string;
  serviceNameEn: string;
  serviceNameKn: string;
  departmentNameEn: string;
  assignedCounter: string;
  prediction: KioskPrediction;
}

export const SelfServiceKiosk: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { referenceData, lang, setLang } = useAuth();
  const tabHistory = useNavigationHistory<'walkin' | 'verify'>('walkin');
  const tab = tabHistory.current;
  const setTab = tabHistory.navigate;
  const [officeId, setOfficeId] = useState<number>(referenceData?.offices[0]?.id || 1);
  const [serviceId, setServiceId] = useState<number>(referenceData?.services[0]?.id || 1);
  const [mobile, setMobile] = useState('');
  const [visitorName, setVisitorName] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyMobile, setVerifyMobile] = useState('');

  const [prediction, setPrediction] = useState<KioskPrediction | null>(null);
  const [walkinResult, setWalkinResult] = useState<KioskWalkinResult | null>(null);
  const [verifyResult, setVerifyResult] = useState<KioskVerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [pendingKey, setPendingKey] = useState<string>(() => `kiosk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!officeId || !serviceId) return;
    apiFetch<KioskPrediction>(`/api/smart/prediction?officeId=${officeId}&serviceId=${serviceId}`)
      .then(setPrediction)
      .catch(() => {});
  }, [officeId, serviceId]);

  const handleGenerateWalkin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setError(
        tr(
          lang,
          'Office token service is offline. Wait for network recovery before generating tokens to prevent conflicts.',
          'ಕಚೇರಿ ಟೋಕನ್ ಸೇವೆ ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿದೆ. ಟೋಕನ್ ರಚಿಸುವ ಮೊದಲು ನೆಟ್‌ವರ್ಕ್ ಪುನಃಸ್ಥಾಪನೆಗಾಗಿ ಕಾಯಿರಿ.'
        )
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<KioskWalkinResult>('/api/smart/kiosk/walkin-token', {
        method: 'POST',
        idempotencyKey: pendingKey,
        body: {
          officeId,
          serviceId,
          mobile: mobile.trim() || undefined,
          citizenName: visitorName.trim() || undefined,
          language: lang,
        },
      });
      setWalkinResult(res);
      setPendingKey(`kiosk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Unable to generate office token.', 'ಕಚೇರಿ ಟೋಕನ್ ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setVerifyResult(null);
    try {
      const res = await apiFetch<KioskVerifyResult>('/api/smart/kiosk/verify-appointment', {
        method: 'POST',
        body: {
          appointmentCode: verifyCode.trim() || undefined,
          mobile: verifyMobile.trim() || undefined,
        },
      });
      setVerifyResult(res);
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'No matching appointment found.', 'ಹೊಂದಾಣಿಕೆಯಾಗುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಕಂಡುಬಂದಿಲ್ಲ.')
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePrintPdf = async () => {
    if (!walkinResult) return;
    await downloadTokenReceiptPdf(
      {
        tokenNumber: walkinResult.tokenNumber,
        appointmentCode: walkinResult.appointmentCode,
        citizenName:
          visitorName.trim() || tr(lang, 'Office Visitor Citizen', 'ಕಚೇರಿ ಭೇಟಿ ನಾಗರಿಕ'),
        serviceName: walkinResult.serviceNameEn,
        departmentName: walkinResult.departmentNameEn,
        officeName: walkinResult.officeNameEn,
        officeAddress: walkinResult.officeAddress,
        appointmentDate: walkinResult.appointmentDate,
        reportingTime: walkinResult.reportingTime,
        counterNumber: walkinResult.assignedCounter,
        feeInr: walkinResult.feeInr,
      },
      lang
    );
  };

  const handleKioskStepBack = () => {
    setError(null);
    if (tab === 'walkin' && walkinResult) {
      setWalkinResult(null);
      return;
    }
    if (tab === 'verify' && verifyResult) {
      setVerifyResult(null);
      return;
    }
    if (tabHistory.canGoBack) {
      tabHistory.goBack();
      return;
    }
    onClose();
  };

  const hasInnerStep =
    (tab === 'walkin' && Boolean(walkinResult)) ||
    (tab === 'verify' && Boolean(verifyResult)) ||
    tabHistory.canGoBack;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col portal-fade-in">
      <TricolourAccentBar />
      <header className="bg-[#0B2545] text-white px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <KarnatakaEmblem className="w-11 h-11 shrink-0" />
          <div>
            <p className="text-xs text-amber-300">
              {tr(
                lang,
                'Government of Karnataka · Municipal Office Token Service',
                'ಕರ್ನಾಟಕ ಸರ್ಕಾರ · ಪುರಸಭೆ ಕಚೇರಿ ಟೋಕನ್ ಸೇವೆ'
              )}
            </p>
            <h1 className="text-xl font-bold tracking-tight">
              {tr(lang, 'Get Token at Office', 'ಕಚೇರಿಯಲ್ಲಿ ಟೋಕನ್ ಪಡೆಯಿರಿ')}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 text-xs">
            {isOnline ? (
              <>
                <Wifi className="w-4 h-4 text-emerald-400" />
                <span>{tr(lang, 'Online', 'ಆನ್‌ಲೈನ್')}</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4 text-rose-400" />
                <span>{tr(lang, 'Offline — Token Issuance Paused', 'ಆಫ್‌ಲೈನ್ — ಟೋಕನ್ ವಿತರಣೆ ವಿರಾಮ')}</span>
              </>
            )}
          </div>

          <LanguageSwitcher lang={lang} onChange={setLang} variant="dark" />

          <PortalBackButton
            lang={lang}
            variant="dark"
            label={
              hasInnerStep
                ? tr(lang, 'Back', 'ಹಿಂದೆ')
                : tr(lang, 'Back to Portal', 'ಪೋರ್ಟಲ್‌ಗೆ ಹಿಂತಿರುಗಿ')
            }
            onClick={handleKioskStepBack}
          />
          {hasInnerStep && (
            <button
              type="button"
              onClick={onClose}
              className="portal-btn inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold rounded-xl bg-white text-[#0B2545] hover:bg-slate-200 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{tr(lang, 'Back to Portal', 'ಪೋರ್ಟಲ್‌ಗೆ ಹಿಂತಿರುಗಿ')}</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-6 space-y-6">
        {/* Touchscreen Mode Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 print:hidden">
          <button
            type="button"
            onClick={() => {
              setTab('walkin');
              setError(null);
            }}
            className={`portal-card p-5 rounded-xl border-2 text-left transition-all cursor-pointer ${
              tab === 'walkin'
                ? 'bg-[#0B2545] text-white border-[#0B2545] shadow-md'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[#0B2545]'
            }`}
          >
            <div className="flex items-center gap-3">
              <Ticket className="w-7 h-7 text-amber-400" />
              <div>
                <p className="text-lg font-bold">
                  {tr(lang, 'Get Token at Office', 'ಕಚೇರಿಯಲ್ಲಿ ಟೋಕನ್ ಪಡೆಯಿರಿ')}
                </p>
                <p className="text-xs opacity-80">
                  {tr(
                    lang,
                    'For citizens visiting the municipal office in person to get a queue token',
                    'ನೇರವಾಗಿ ಪುರಸಭೆ ಕಚೇರಿಗೆ ಭೇಟಿ ನೀಡಿ ಸರತಿ ಟೋಕನ್ ಪಡೆಯುವ ನಾಗರಿಕರಿಗೆ'
                  )}
                </p>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('verify');
              setError(null);
            }}
            className={`portal-card p-5 rounded-xl border-2 text-left transition-all cursor-pointer ${
              tab === 'verify'
                ? 'bg-[#0B2545] text-white border-[#0B2545] shadow-md'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[#0B2545]'
            }`}
          >
            <div className="flex items-center gap-3">
              <Search className="w-7 h-7 text-emerald-400" />
              <div>
                <p className="text-lg font-bold">
                  {tr(lang, 'Verify Online Appointment', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಪರಿಶೀಲಿಸಿ')}
                </p>
                <p className="text-xs opacity-80">
                  {tr(
                    lang,
                    'Check assigned counter and estimated wait time',
                    'ಬುಕಿಂಗ್ ಕೋಡ್ ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಿಂದ ಪರಿಶೀಲಿಸಿ'
                  )}
                </p>
              </div>
            </div>
          </button>
        </div>

        {error && (
          <div className="portal-alert p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm font-medium">
            {error}
          </div>
        )}

        {tab === 'walkin' && !walkinResult && (
          <form
            onSubmit={handleGenerateWalkin}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6 shadow-sm"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-semibold mb-2">
                  {tr(lang, '1. Select Municipal Office', '1. ಪುರಸಭೆ ಕಚೇರಿ ಆಯ್ಕೆಮಾಡಿ')}
                </label>
                <select
                  value={officeId}
                  onChange={(e) => setOfficeId(Number(e.target.value))}
                  className="portal-input w-full p-3.5 text-base rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {(referenceData?.offices || []).map((o) => (
                    <option key={o.id} value={o.id}>
                      {localizedName(lang, o)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-2">
                  {tr(lang, '2. Mobile Number (10 digits, optional)', '2. ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (10 ಅಂಕಿಗಳು, ಐಚ್ಛಿಕ)')}
                </label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="9845XXXXXX"
                  maxLength={10}
                  className="portal-input w-full p-3.5 text-base rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold mb-2">
                {tr(lang, '3. Tap Municipal Service', '3. ಪುರಸಭೆ ಸೇವೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ')}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(referenceData?.services || []).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setServiceId(s.id)}
                    className={`portal-card p-4 rounded-xl border-2 text-left transition-colors cursor-pointer ${
                      serviceId === s.id
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <p className="text-sm font-bold">{localizedName(lang, s)}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      ~{s.estimatedMinutes} {tr(lang, 'min', 'ನಿಮಿಷ')} ·{' '}
                      {s.feeInr > 0
                        ? `₹${s.feeInr}`
                        : tr(lang, 'Free', 'ಉಚಿತ')}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
              <div>
                <label className="block text-xs font-semibold mb-1.5 text-slate-600 dark:text-slate-400">
                  {tr(lang, 'Citizen Name (Optional)', 'ನಾಗರಿಕರ ಹೆಸರು (ಐಚ್ಛಿಕ)')}
                </label>
                <input
                  type="text"
                  value={visitorName}
                  onChange={(e) => setVisitorName(e.target.value)}
                  placeholder={tr(lang, 'Enter visitor name', 'ನಿಮ್ಮ ಹೆಸರು ನಮೂದಿಸಿ')}
                  className="portal-input w-full p-3 text-base rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>

              {prediction && (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-900 dark:text-amber-200">
                    <Clock className="w-4 h-4" />
                    <span>
                      {tr(lang, 'Predicted Wait Time:', 'ಅಂದಾಜು ಕಾಯುವ ಸಮಯ:')} ~{prediction.predictedWaitMinutes}{' '}
                      {tr(lang, 'mins', 'ನಿಮಿಷ')} ({prediction.waitingTokens}{' '}
                      {tr(lang, 'waiting', 'ಕಾಯುತ್ತಿದ್ದಾರೆ')})
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-1">
                    {tr(
                      lang,
                      `Prediction only (based on ${prediction.effectiveParallelCounters} active counter(s)) — not a guaranteed service time.`,
                      `ಕೇವಲ ಅಂದಾಜು (${prediction.effectiveParallelCounters} ಸಕ್ರಿಯ ಕೌಂಟರ್‌ಗಳ ಆಧಾರದಲ್ಲಿ) — ಖಚಿತ ಸೇವಾ ಸಮಯವಲ್ಲ.`
                    )}
                  </p>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy || !isOnline}
              className="portal-btn w-full py-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-lg font-bold shadow cursor-pointer"
            >
              {busy
                ? tr(lang, 'Generating Token...', 'ಟೋಕನ್ ರಚಿಸಲಾಗುತ್ತಿದೆ...')
                : tr(lang, 'Get Token at Office', 'ಕಚೇರಿಯಲ್ಲಿ ಟೋಕನ್ ಪಡೆಯಿರಿ')}
            </button>
          </form>
        )}

        {/* Office Token Receipt View (Printable) */}
        {tab === 'walkin' && walkinResult && (
          <div className="portal-fade-in bg-white dark:bg-slate-900 border-2 border-emerald-600 rounded-2xl p-8 text-center space-y-5 shadow-md">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <div>
              <p className="text-xs uppercase tracking-widest text-slate-500">
                {tr(lang, 'YOUR OFFICIAL OFFICE TOKEN', 'ನಿಮ್ಮ ಅಧಿಕೃತ ಕಚೇರಿ ಟೋಕನ್')}
              </p>
              <p className="text-5xl font-mono font-extrabold text-[#0B2545] dark:text-white tracking-wider mt-2">
                {walkinResult.tokenNumber}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl mx-auto text-left">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
                <p className="text-xs text-slate-500">{tr(lang, 'Assigned Counter', 'ನಿಯೋಜಿತ ಕೌಂಟರ್')}</p>
                <p className="text-lg font-bold text-[#0B2545] dark:text-amber-300">{walkinResult.assignedCounter}</p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
                <p className="text-xs text-slate-500">{tr(lang, 'Predicted Wait Time', 'ಅಂದಾಜು ಕಾಯುವ ಸಮಯ')}</p>
                <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                  ~{walkinResult.prediction.predictedWaitMinutes} {tr(lang, 'min*', 'ನಿಮಿಷ*')}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800">
                <p className="text-xs text-slate-500">{tr(lang, 'Appointment ID', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಐಡಿ')}</p>
                <p className="text-sm font-mono font-semibold">{walkinResult.appointmentCode}</p>
              </div>
            </div>

            <div className="text-sm text-slate-600 dark:text-slate-300 space-y-1">
              <p className="font-semibold">
                {lang === 'kn' ? walkinResult.officeNameKn : walkinResult.officeNameEn}
              </p>
              <p>{lang === 'kn' ? walkinResult.serviceNameKn : walkinResult.serviceNameEn}</p>
              <p className="text-xs text-slate-500">
                {tr(
                  lang,
                  '*Predicted wait time is an estimate based on live queue conditions, not a guaranteed timing.',
                  '*ಅಂದಾಜು ಕಾಯುವ ಸಮಯವು ನೇರ ಸರತಿ ಸ್ಥಿತಿಯನ್ನು ಆಧರಿಸಿದೆ, ಖಚಿತ ಸಮಯವಲ್ಲ.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2 print:hidden">
              <PortalBackButton
                lang={lang}
                label={tr(lang, 'Back to Form', 'ಫಾರ್ಮ್‌ಗೆ ಹಿಂತಿರುಗಿ')}
                onClick={() => setWalkinResult(null)}
                className="py-3 px-5"
              />
              <button
                type="button"
                onClick={() => window.print()}
                className="portal-btn inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0B2545] text-white font-semibold hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{tr(lang, 'Print Receipt', 'ರಸೀದಿ ಮುದ್ರಿಸಿ')}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintPdf}
                className="portal-btn inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span>{tr(lang, 'Download QR PDF', 'QR PDF ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWalkinResult(null);
                  setMobile('');
                  setVisitorName('');
                }}
                className="portal-btn inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 cursor-pointer"
              >
                <span>{tr(lang, 'Issue Another Token', 'ಮತ್ತೊಂದು ಟೋಕನ್ ಪಡೆಯಿರಿ')}</span>
              </button>
            </div>
          </div>
        )}

        {/* Verify Online Appointment Tab */}
        {tab === 'verify' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <form onSubmit={handleVerifyAppointment} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-sm font-semibold mb-1.5">
                  {tr(lang, 'Appointment Code', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಕೋಡ್')}
                </label>
                <input
                  type="text"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="APT-..."
                  className="portal-input w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1.5">
                  {tr(lang, 'Or Registered Mobile', 'ಅಥವಾ ನೋಂದಾಯಿತ ಮೊಬೈಲ್')}
                </label>
                <input
                  type="tel"
                  value={verifyMobile}
                  onChange={(e) => setVerifyMobile(e.target.value)}
                  placeholder={tr(lang, '10-digit mobile', '10 ಅಂಕಿಗಳ ಮೊಬೈಲ್')}
                  maxLength={10}
                  className="portal-input w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="portal-btn py-3.5 px-5 rounded-xl bg-[#0B2545] text-white font-bold hover:bg-slate-800 cursor-pointer"
              >
                {busy ? tr(lang, 'Checking...', 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...') : tr(lang, 'Verify Booking', 'ಬುಕಿಂಗ್ ಪರಿಶೀಲಿಸಿ')}
              </button>
            </form>

            {verifyResult && (
              <div className="portal-alert p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-lg font-bold text-emerald-900 dark:text-emerald-200">
                    {tr(lang, 'Verified Token:', 'ಪರಿಶೀಲಿತ ಟೋಕನ್:')}{' '}
                    <span className="font-mono">{verifyResult.tokenNumber}</span>
                  </p>
                  <span className="text-xs font-mono px-2.5 py-1 rounded bg-white dark:bg-slate-900 border">
                    {verifyResult.assignedCounter} · {translateStatus(lang, verifyResult.status)}
                  </span>
                </div>
                <p className="text-sm">
                  {lang === 'kn' ? verifyResult.serviceNameKn : verifyResult.serviceNameEn} ·{' '}
                  {lang === 'kn' ? verifyResult.officeNameKn : verifyResult.officeNameEn}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {tr(lang, 'Date:', 'ದಿನಾಂಕ:')} {verifyResult.appointmentDate} ·{' '}
                  {tr(lang, 'Slot:', 'ಸಮಯ:')} {verifyResult.reportingTime} ·{' '}
                  {tr(lang, 'Predicted Wait:', 'ಅಂದಾಜು ಕಾಯುವಿಕೆ:')} ~{verifyResult.prediction.predictedWaitMinutes}{' '}
                  {tr(lang, 'mins (estimate only)', 'ನಿಮಿಷ (ಕೇವಲ ಅಂದಾಜು)')}
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
