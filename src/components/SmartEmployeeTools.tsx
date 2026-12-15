import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  FileCheck2,
  Megaphone,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  tr,
  translatePriorityCategory,
  translateServerMessage,
  translateStage,
  translateStatus,
} from '../i18n/translations.ts';
import { apiFetch, downloadAuthorizedDocument, formatIstDateTime } from '../lib/api.ts';
import { useDraftState } from '../lib/useNavigationHistory.ts';
import { OfficerCitizenCategoryVerificationPanel } from './OfficerCitizenCategoryVerificationPanel.tsx';

interface CounterRow {
  id: number;
  counterCode: string;
  counterNumber: string;
  officeNameEn: string;
  departmentNameEn: string;
  employeeName: string | null;
  status: string;
  isAvailable: boolean;
  currentTokenNumber: string | null;
  completedCount: number;
}

interface PriorityRow {
  id: number;
  tokenId: number;
  tokenNumber: string;
  citizenName: string;
  officeName: string;
  priorityCategory: string;
  reason: string;
  status: string;
  reviewRemarks: string | null;
  createdAt: string;
}

interface EmployeeQueueBrief {
  id: number;
  tokenNumber: string;
  status: string;
  counterNumber: string | null;
}

interface EmployeeAppBrief {
  id: number;
  applicationNumber: string;
  serviceNameEn: string;
  status: string;
  documents: Array<{ id: number; originalName: string; verificationStatus: string }>;
}

const APPLICATION_STAGE_VALUES = [
  'application_submitted',
  'documents_under_verification',
  'verification_completed',
  'approved',
  'rejected',
  'processing',
  'service_completed',
];

export const SmartEmployeeTools: React.FC<{
  officeId: number | null;
  queue: EmployeeQueueBrief[];
  applications: EmployeeAppBrief[];
  onRefresh: () => void;
}> = ({ officeId, queue, applications, onRefresh }) => {
  const { token, lang } = useAuth();
  const [counters, setCounters] = useState<CounterRow[]>([]);
  const [priorities, setPriorities] = useState<PriorityRow[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Reasoned Counter Transfer
  const [transferTokenId, setTransferTokenId] = useState<number>(queue[0]?.id || 0);
  const [transferTarget, setTransferTarget] = useDraftState<string>('ka_emp_transfer_target', 'Counter 2');
  const [transferReason, setTransferReason] = useDraftState<string>('ka_emp_transfer_reason', '');

  // QR Verification & Arrival Confirmation
  const [qrInput, setQrInput] = useDraftState<string>('ka_emp_qr_input', '');
  const [qrVerified, setQrVerified] = useState<{
    token: { tokenNumber: string; status: string; arrivalStatus: string };
    appointment: { appointmentCode: string; appointmentDate: string; reportingTime: string };
    citizen: { fullName: string; maskedMobile: string };
    service: { nameEn: string };
  } | null>(null);

  // 6-Stage Application Stage Updater
  const [stageAppId, setStageAppId] = useState<number>(applications[0]?.id || 0);
  const [stageValue, setStageValue] = useDraftState<string>('ka_emp_stage_val', 'documents_under_verification');
  const [stageRemarks, setStageRemarks] = useDraftState<string>('ka_emp_stage_remarks', '');

  // Announcement Publisher
  const [annTitle, setAnnTitle] = useDraftState<string>('ka_emp_ann_title', '');
  const [annEn, setAnnEn] = useDraftState<string>('ka_emp_ann_en', '');
  const [annKn, setAnnKn] = useDraftState<string>('ka_emp_ann_kn', '');
  const [annPriority, setAnnPriority] = useDraftState<'normal' | 'urgent'>('ka_emp_ann_priority', 'normal');

  const loadSmartData = useCallback(async () => {
    if (!token) return;
    try {
      const [cRes, pRes] = await Promise.all([
        apiFetch<{ counters: CounterRow[] }>(
          `/api/smart/counters${officeId ? `?officeId=${officeId}` : ''}`,
          { token }
        ),
        apiFetch<{ approvals: PriorityRow[] }>('/api/smart/priority', { token }),
      ]);
      setCounters(cRes.counters);
      setPriorities(pRes.approvals);
    } catch {
      // Non-fatal
    }
  }, [token, officeId]);

  useEffect(() => {
    loadSmartData();
  }, [loadSmartData]);

  const handleToggleCounter = async (c: CounterRow, nextStatus: 'active' | 'paused' | 'closed') => {
    if (!token) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch(`/api/smart/counters/${c.id}`, {
        method: 'PATCH',
        token,
        body: { status: nextStatus, isAvailable: nextStatus === 'active' },
      });
      setMsg(
        lang === 'kn'
          ? `ಕೌಂಟರ್ ${c.counterNumber} ಸ್ಥಿತಿಯನ್ನು ${translateStatus(lang, nextStatus)} ಗೆ ನವೀಕರಿಸಲಾಗಿದೆ.`
          : `Counter ${c.counterNumber} updated to ${translateStatus(lang, nextStatus)}.`
      );
      loadSmartData();
    } catch (e: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e instanceof Error ? e.message : tr(lang, 'Unable to update counter status.', 'ಕೌಂಟರ್ ಸ್ಥಿತಿ ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleReasonedTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !transferTokenId || !transferReason.trim()) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/smart/counters/transfer-token', {
        method: 'POST',
        token,
        body: {
          tokenId: transferTokenId,
          targetCounterNumber: transferTarget,
          reason: transferReason,
        },
      });
      setMsg(
        tr(
          lang,
          'Token transferred with recorded reason and citizen notification.',
          'ದಾಖಲಿತ ಕಾರಣ ಮತ್ತು ನಾಗರಿಕ ಅಧಿಸೂಚನೆಯೊಂದಿಗೆ ಟೋಕನ್ ವರ್ಗಾವಣೆ ಮಾಡಲಾಗಿದೆ.'
        )
      );
      setTransferReason('');
      onRefresh();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to transfer token.', 'ಟೋಕನ್ ವರ್ಗಾವಣೆ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleQrArrivalVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !qrInput.trim()) return;
    setMsg(null);
    setErr(null);
    setQrVerified(null);
    try {
      const res = await apiFetch<NonNullable<typeof qrVerified>>('/api/smart/qr/verify', {
        method: 'POST',
        token,
        body: { qrPayload: qrInput, confirmArrival: true },
      });
      setQrVerified(res);
      setMsg(
        lang === 'kn'
          ? `ಟೋಕನ್ ${res.token.tokenNumber} ಆಗಮನ ದೃಢೀಕರಿಸಲಾಗಿದೆ.`
          : `Arrival confirmed for Token ${res.token.tokenNumber}.`
      );
      onRefresh();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'QR verification failed.', 'QR ಪರಿಶೀಲನೆ ವಿಫಲವಾಗಿದೆ.')
        )
      );
    }
  };

  const handleUpdateStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !stageAppId) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch(`/api/smart/applications/${stageAppId}/stage`, {
        method: 'POST',
        token,
        body: { stage: stageValue, remarks: stageRemarks },
      });
      setMsg(
        tr(
          lang,
          'Application timeline stage recorded and citizen notified.',
          'ಅರ್ಜಿ ವೇಳಾಪಟ್ಟಿ ಹಂತವನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ ಮತ್ತು ನಾಗರಿಕರಿಗೆ ತಿಳಿಸಲಾಗಿದೆ.'
        )
      );
      setStageRemarks('');
      onRefresh();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to update application stage.', 'ಅರ್ಜಿ ಹಂತ ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleVerifyDocument = async (docId: number, status: 'verified' | 'rejected') => {
    if (!token) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch(`/api/smart/documents/${docId}/verify`, {
        method: 'PATCH',
        token,
        body: { status, remarks: `Marked ${status} by counter officer` },
      });
      setMsg(
        lang === 'kn'
          ? `ದಾಖಲೆ ಪರಿಶೀಲನೆ ಇತಿಹಾಸವನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ (${translateStatus(lang, status)}).`
          : `Document verification history updated (${translateStatus(lang, status)}).`
      );
      onRefresh();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to verify document.', 'ದಾಖಲೆ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleReviewPriority = async (id: number, decision: 'approved' | 'rejected') => {
    if (!token) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch(`/api/smart/priority/${id}/review`, {
        method: 'PATCH',
        token,
        body: { decision, reviewRemarks: `Reviewed at municipal counter (${decision})` },
      });
      setMsg(
        lang === 'kn'
          ? `ಆದ್ಯತೆ ವಿನಂತಿಯನ್ನು ${translateStatus(lang, decision)} ಮತ್ತು ಆಡಿಟ್ ಲಾಗ್‌ನಲ್ಲಿ ದಾಖಲಿಸಲಾಗಿದೆ.`
          : `Priority request ${translateStatus(lang, decision)} and recorded in audit log.`
      );
      loadSmartData();
      onRefresh();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to review priority request.', 'ಆದ್ಯತೆ ವಿನಂತಿ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !annTitle.trim() || !annEn.trim()) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/smart/announcements', {
        method: 'POST',
        token,
        body: {
          officeId,
          title: annTitle,
          messageEn: annEn,
          messageKn: annKn || annEn,
          priority: annPriority,
        },
      });
      setMsg(
        tr(
          lang,
          'Announcement published to Office Live Digital Display.',
          'ಕಚೇರಿಯ ನೇರ ಡಿಜಿಟಲ್ ಪ್ರದರ್ಶನದಲ್ಲಿ ಪ್ರಕಟಣೆಯನ್ನು ಪ್ರಕಟಿಸಲಾಗಿದೆ.'
        )
      );
      setAnnTitle('');
      setAnnEn('');
      setAnnKn('');
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to publish announcement.', 'ಪ್ರಕಟಣೆ ಪ್ರಕಟಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const selectedApp = applications.find((a) => a.id === stageAppId);

  return (
    <div className="space-y-6">
      {msg && (
        <div className="portal-alert p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium">
          {msg}
        </div>
      )}
      {err && (
        <div className="portal-alert p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium">
          {err}
        </div>
      )}

      {/* 1. QR Arrival Verification (Non-PII) + Reasoned Counter Transfer */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#0B2545] dark:text-sky-400" />
            {tr(lang, 'QR Code Arrival Confirmation (Privacy-Safe)', 'QR ಕೋಡ್ ಆಗಮನ ದೃಢೀಕರಣ (ಗೌಪ್ಯತೆ-ಸುರಕ್ಷಿತ)')}
          </h3>
          <form onSubmit={handleQrArrivalVerify} className="flex gap-2">
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder={tr(lang, 'Paste QR JSON or Token / APT code', 'QR JSON ಅಥವಾ ಟೋಕನ್ / APT ಕೋಡ್ ಅಂಟಿಸಿ')}
              className="portal-input flex-1 text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
            />
            <button
              type="submit"
              className="portal-btn px-4 py-2 rounded-lg bg-[#0B2545] text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              {tr(lang, 'Verify & Check-In', 'ಪರಿಶೀಲಿಸಿ ಚೆಕ್-ಇನ್ ಮಾಡಿ')}
            </button>
          </form>
          {qrVerified && (
            <div className="portal-alert p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
              <p className="font-bold text-emerald-900 dark:text-emerald-200">
                {tr(lang, 'Token', 'ಟೋಕನ್')} {qrVerified.token.tokenNumber} ·{' '}
                {tr(lang, 'Arrival:', 'ಆಗಮನ:')} {translateStatus(lang, qrVerified.token.arrivalStatus)}
              </p>
              <p>
                {tr(lang, 'Citizen:', 'ನಾಗರಿಕ:')} {qrVerified.citizen.fullName} (
                {tr(lang, 'Mobile:', 'ಮೊಬೈಲ್:')} {qrVerified.citizen.maskedMobile})
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                {qrVerified.service.nameEn} · {qrVerified.appointment.appointmentDate} ({qrVerified.appointment.reportingTime})
              </p>
            </div>
          )}
        </section>

        <section className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-amber-600" />
            {tr(lang, 'Transfer Token Between Counters (Reason Recorded)', 'ಕೌಂಟರ್‌ಗಳ ನಡುವೆ ಟೋಕನ್ ವರ್ಗಾವಣೆ (ಕಾರಣ ದಾಖಲಾಗುತ್ತದೆ)')}
          </h3>
          <form onSubmit={handleReasonedTransfer} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={transferTokenId}
                onChange={(e) => setTransferTokenId(Number(e.target.value))}
                className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value={0}>{tr(lang, 'Select Token', 'ಟೋಕನ್ ಆಯ್ಕೆಮಾಡಿ')}</option>
                {queue.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.tokenNumber} ({translateStatus(lang, q.status)})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={transferTarget}
                onChange={(e) => setTransferTarget(e.target.value)}
                placeholder={tr(lang, 'Target Counter (e.g. Counter 2)', 'ಗುರಿ ಕೌಂಟರ್ (ಉದಾ: ಕೌಂಟರ್ 2)')}
                className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <input
              type="text"
              value={transferReason}
              onChange={(e) => setTransferReason(e.target.value)}
              placeholder={tr(
                lang,
                'Mandatory transfer reason (logged in queue history & audit trail)',
                'ಕಡ್ಡಾಯ ವರ್ಗಾವಣೆ ಕಾರಣ (ಸರತಿ ಇತಿಹಾಸ ಮತ್ತು ಆಡಿಟ್ ಲಾಗ್‌ನಲ್ಲಿ ದಾಖಲಾಗುತ್ತದೆ)'
              )}
              className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <button
              type="submit"
              className="portal-btn px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 cursor-pointer"
            >
              {tr(lang, 'Transfer Token', 'ಟೋಕನ್ ವರ್ಗಾವಣೆ ಮಾಡಿ')}
            </button>
          </form>
        </section>
      </div>

      {/* 2. Office Counter Status Control */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold">
          {tr(lang, 'Municipal Service Counters Status', 'ನಗರ ಪಾಲಿಕೆ ಸೇವಾ ಕೌಂಟರ್‌ಗಳ ಸ್ಥಿತಿ')}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {counters.map((c) => (
            <div key={c.id} className="portal-card p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold">{c.counterNumber}</p>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {translateStatus(lang, c.status)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">{c.departmentNameEn}</p>
              <div className="flex gap-1.5">
                {(['active', 'paused', 'closed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleToggleCounter(c, st)}
                    className={`portal-btn px-2 py-1 text-[11px] rounded border cursor-pointer ${
                      c.status === st
                        ? 'bg-[#0B2545] text-white border-[#0B2545]'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {translateStatus(lang, st)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. 6-Stage Application Timeline Updater & Secure Document Verification */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <FileCheck2 className="w-4 h-4 text-emerald-700" />
          {tr(lang, '6-Stage Application Tracking & Document Verification', '6-ಹಂತದ ಅರ್ಜಿ ಟ್ರ್ಯಾಕಿಂಗ್ ಮತ್ತು ದಾಖಲೆ ಪರಿಶೀಲನೆ')}
        </h3>
        <form onSubmit={handleUpdateStage} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <select
            value={stageAppId}
            onChange={(e) => setStageAppId(Number(e.target.value))}
            className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value={0}>{tr(lang, 'Select Application', 'ಅರ್ಜಿ ಆಯ್ಕೆಮಾಡಿ')}</option>
            {applications.map((a) => (
              <option key={a.id} value={a.id}>
                {a.applicationNumber} — {a.serviceNameEn}
              </option>
            ))}
          </select>
          <select
            value={stageValue}
            onChange={(e) => setStageValue(e.target.value)}
            className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            {APPLICATION_STAGE_VALUES.map((s) => (
              <option key={s} value={s}>
                {translateStage(lang, s)}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={stageRemarks}
            onChange={(e) => setStageRemarks(e.target.value)}
            placeholder={tr(lang, 'Stage remarks (sent to citizen)', 'ಹಂತದ ಟಿಪ್ಪಣಿ (ನಾಗರಿಕರಿಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ)')}
            className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          <button
            type="submit"
            className="portal-btn px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
          >
            {tr(lang, 'Record Stage', 'ಹಂತ ದಾಖಲಿಸಿ')}
          </button>
        </form>

        {selectedApp && selectedApp.documents.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {tr(lang, 'Uploaded Verification Documents', 'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಪರಿಶೀಲನೆ ದಾಖಲೆಗಳು')} ({selectedApp.applicationNumber})
            </p>
            {selectedApp.documents.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-xs p-2.5 rounded bg-slate-50 dark:bg-slate-800/60">
                <span>
                  {d.originalName} · <strong>{translateStatus(lang, d.verificationStatus)}</strong>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => token && downloadAuthorizedDocument(d.id, d.originalName, token)}
                    className="portal-btn inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> {tr(lang, 'Download', 'ಡೌನ್‌ಲೋಡ್')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVerifyDocument(d.id, 'verified')}
                    className="portal-btn px-2 py-1 rounded bg-emerald-700 text-white cursor-pointer"
                  >
                    {tr(lang, 'Verify', 'ಪರಿಶೀಲಿಸಿ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVerifyDocument(d.id, 'rejected')}
                    className="portal-btn px-2 py-1 rounded bg-rose-700 text-white cursor-pointer"
                  >
                    {tr(lang, 'Reject', 'ತಿರಸ್ಕರಿಸಿ')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4A. Citizen Queue Category Verification (Office & Department Scoped) */}
      {token && (
        <OfficerCitizenCategoryVerificationPanel
          token={token}
          lang={lang}
          onChanged={onRefresh}
        />
      )}

      {/* 4B. Official Priority Queue Verification */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-amber-600" />
          {tr(lang, 'Official Priority Queue Requests', 'ಅಧಿಕೃತ ಆದ್ಯತಾ ಸರತಿ ವಿನಂತಿಗಳು')}
        </h3>
        {priorities.length === 0 ? (
          <p className="text-xs text-slate-500">
            {tr(lang, 'No priority verification requests pending.', 'ಯಾವುದೇ ಆದ್ಯತೆ ಪರಿಶೀಲನೆ ವಿನಂತಿಗಳು ಬಾಕಿ ಇಲ್ಲ.')}
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {priorities.slice(0, 10).map((p) => (
              <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold">
                    <span className="font-mono">{p.tokenNumber}</span> · {p.citizenName} (
                    {translatePriorityCategory(lang, p.priorityCategory)})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {tr(lang, 'Reason:', 'ಕಾರಣ:')} {p.reason} · {formatIstDateTime(p.createdAt)}
                  </p>
                </div>
                {p.status === 'pending' ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleReviewPriority(p.id, 'approved')}
                      className="portal-btn inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-700 text-white font-semibold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> {tr(lang, 'Approve', 'ಅನುಮೋದಿಸಿ')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewPriority(p.id, 'rejected')}
                      className="portal-btn inline-flex items-center gap-1 px-3 py-1.5 rounded bg-rose-700 text-white font-semibold cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" /> {tr(lang, 'Reject', 'ತಿರಸ್ಕರಿಸಿ')}
                    </button>
                  </div>
                ) : (
                  <span className="font-mono text-[11px] font-bold">{translateStatus(lang, p.status)}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Office Display Announcement Publisher */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-[#0B2545] dark:text-amber-400" />
          {tr(lang, 'Publish Office Digital Display Announcement', 'ಕಚೇರಿ ಡಿಜಿಟಲ್ ಪ್ರದರ್ಶನ ಪ್ರಕಟಣೆ ಪ್ರಕಟಿಸಿ')}
        </h3>
        <form onSubmit={handlePublishAnnouncement} className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            placeholder={tr(lang, 'Announcement Headline', 'ಪ್ರಕಟಣೆಯ ಶೀರ್ಷಿಕೆ')}
            className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          <select
            value={annPriority}
            onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'urgent')}
            className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="normal">{tr(lang, 'Normal Notice', 'ಸಾಮಾನ್ಯ ಸೂಚನೆ')}</option>
            <option value="urgent">{tr(lang, 'Urgent Public Alert', 'ತುರ್ತು ಸಾರ್ವಜನಿಕ ಎಚ್ಚರಿಕೆ')}</option>
          </select>
          <input
            type="text"
            value={annEn}
            onChange={(e) => setAnnEn(e.target.value)}
            placeholder={tr(lang, 'Message in English', 'ಇಂಗ್ಲಿಷ್ ಸಂದೇಶ')}
            className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          <input
            type="text"
            value={annKn}
            onChange={(e) => setAnnKn(e.target.value)}
            placeholder={tr(lang, 'Message in Kannada (Optional)', 'ಕನ್ನಡದಲ್ಲಿ ಪ್ರಕಟಣೆ (ಐಚ್ಛಿಕ)')}
            className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          <div className="md:col-span-2">
            <button
              type="submit"
              className="portal-btn px-4 py-2 rounded-lg bg-[#0B2545] text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              {tr(lang, 'Broadcast to Waiting-Hall Display', 'ನಿರೀಕ್ಷಣಾ ಸಭಾಂಗಣದ ಪರದೆಯಲ್ಲಿ ಪ್ರಸಾರ ಮಾಡಿ')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
