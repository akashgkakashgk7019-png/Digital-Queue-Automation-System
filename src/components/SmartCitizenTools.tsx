import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  FileCheck,
  ShieldAlert,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  localizedName,
  tr,
  translatePriorityCategory,
  translateServerMessage,
  translateStage,
  translateStatus,
} from '../i18n/translations.ts';
import { apiFetch, downloadAuthorizedDocument, formatIstDateTime, reuploadAuthorizedDocument } from '../lib/api.ts';
import { useDraftState } from '../lib/useNavigationHistory.ts';
import type { AppointmentSlotInfo } from '../types/index.ts';
import { PriorityLevelBadge } from './RewardPriorityManagementPanel.tsx';

interface CitizenAppointmentSummary {
  id: number;
  appointmentCode: string;
  appointmentDate: string;
  reportingTime: string;
  status: string;
  token: { id: number; tokenNumber: string; status: string; counterNumber: string | null };
  application: {
    id: number;
    applicationNumber: string;
    status: string;
    priorityLevel?: string;
    rewardPointsUsed?: number;
    priorityApprovedByName?: string | null;
    priorityApprovedAt?: string | null;
    priorityReason?: string | null;
  } | null;
  office: { id: number; nameEn: string; nameKn?: string };
  service: { id: number; nameEn: string; nameKn?: string };
  uploadedDocuments: Array<{ id: number; originalName: string; verificationStatus: string; fileAvailable?: boolean }>;
}

interface TimelineStage {
  id: number;
  stage: string;
  remarks: string | null;
  actorRole: string;
  actorName: string;
  createdAt: string;
}

const PRIORITY_CATEGORY_VALUES = [
  'senior_citizen',
  'person_with_disability',
  'pregnant_woman',
  'medical_emergency',
  'freedom_fighter',
  'official_directive',
];

export const SmartCitizenTools: React.FC<{
  appointments: CitizenAppointmentSummary[];
  onDataChanged: () => void;
  initialApplicationId?: number | null;
}> = ({ appointments, onDataChanged, initialApplicationId }) => {
  const { token, lang } = useAuth();
  const [selectedAppId, setSelectedAppId] = useState<number | null>(
    initialApplicationId || appointments.find((a) => a.application)?.application?.id || null
  );

  useEffect(() => {
    if (initialApplicationId) {
      setSelectedAppId(initialApplicationId);
    }
  }, [initialApplicationId]);

  useEffect(() => {
    if (!initialApplicationId && selectedAppId === null) {
      const firstAppId = appointments.find((a) => a.application)?.application?.id || null;
      if (firstAppId) setSelectedAppId(firstAppId);
    }
  }, [initialApplicationId, appointments, selectedAppId]);
  const [timeline, setTimeline] = useState<TimelineStage[]>([]);
  const [prediction, setPrediction] = useState<{
    waitingTokens: number;
    historicalAvgMinutes: number;
    effectiveParallelCounters: number;
    predictedWaitMinutes: number;
    disclaimer: string;
  } | null>(null);

  // Reschedule state
  const [rescheduleApptId, setRescheduleApptId] = useState<number>(
    appointments.find((a) => ['booked', 'confirmed', 'rescheduled'].includes(a.status))?.id || 0
  );
  const [newDate, setNewDate] = useDraftState<string>('ka_citizen_reschedule_date', '');
  const [availableSlots, setAvailableSlots] = useState<AppointmentSlotInfo[]>([]);
  const [newSlotId, setNewSlotId] = useState<number>(0);

  // Official Priority Request state
  const [priorityTokenId, setPriorityTokenId] = useState<number>(
    appointments.find((a) => ['waiting', 'booked', 'confirmed'].includes(a.token.status))?.token.id || 0
  );
  const [priorityCategory, setPriorityCategory] = useDraftState<string>('ka_citizen_priority_cat', 'senior_citizen');
  const [priorityReason, setPriorityReason] = useDraftState<string>('ka_citizen_priority_reason', '');
  const [priorityList, setPriorityList] = useState<
    Array<{ id: number; tokenNumber: string; priorityCategory: string; status: string; reviewRemarks: string | null; createdAt: string }>
  >([]);

  // Citizen Feedback state
  const [myFeedbackApptIds, setMyFeedbackApptIds] = useState<Set<number>>(new Set());
  const [fbApptId, setFbApptId] = useState<number>(0);
  const [rating, setRating] = useDraftState<number>('ka_citizen_fb_rating', 5);
  const [feedbackText, setFeedbackText] = useDraftState<string>('ka_citizen_fb_text', '');
  const [problemReport, setProblemReport] = useDraftState<string>('ka_citizen_fb_problem', '');
  const [suggestions, setSuggestions] = useDraftState<string>('ka_citizen_fb_suggestions', '');

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const activeAppt = appointments.find((a) => ['waiting', 'booked', 'confirmed', 'serving'].includes(a.token.status));

  const loadAux = useCallback(async () => {
    if (!token) return;
    try {
      const [prio, fb] = await Promise.all([
        apiFetch<{ approvals: typeof priorityList }>('/api/smart/priority', { token }),
        apiFetch<{ feedback: Array<{ appointmentId: number }> }>('/api/smart/feedback/my', { token }),
      ]);
      setPriorityList(prio.approvals);
      setMyFeedbackApptIds(new Set(fb.feedback.map((f) => f.appointmentId)));
    } catch {
      // Non-fatal
    }
  }, [token]);

  useEffect(() => {
    loadAux();
  }, [loadAux]);

  const activeOfficeId = activeAppt?.office.id;
  const activeServiceId = activeAppt?.service.id;
  const activeApptDate = activeAppt?.appointmentDate;

  useEffect(() => {
    if (!activeOfficeId || !activeServiceId || !activeApptDate) return;
    let cancelled = false;
    apiFetch<typeof prediction>(
      `/api/smart/prediction?officeId=${activeOfficeId}&serviceId=${activeServiceId}&date=${activeApptDate}`
    )
      .then((res) => {
        if (!cancelled) setPrediction(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeOfficeId, activeServiceId, activeApptDate]);

  useEffect(() => {
    if (!selectedAppId || !token) {
      setTimeline([]);
      return;
    }
    let cancelled = false;
    apiFetch<{ timeline: TimelineStage[] }>(`/api/smart/applications/${selectedAppId}/timeline`, { token })
      .then((res) => {
        if (!cancelled) setTimeline(res.timeline);
      })
      .catch(() => {
        if (!cancelled) setTimeline([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedAppId, token]);

  useEffect(() => {
    const target = appointments.find((a) => a.id === rescheduleApptId);
    if (!target || !newDate) {
      setAvailableSlots([]);
      return;
    }
    apiFetch<{ isHoliday: boolean; slots: AppointmentSlotInfo[] }>(
      `/api/public/slots?officeId=${target.office.id}&date=${newDate}`
    )
      .then((res) => {
        setAvailableSlots(res.slots || []);
        setNewSlotId(res.slots?.[0]?.id || 0);
      })
      .catch(() => setAvailableSlots([]));
  }, [rescheduleApptId, newDate, appointments]);

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !rescheduleApptId || !newDate || !newSlotId) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch(`/api/smart/appointments/${rescheduleApptId}/reschedule`, {
        method: 'PATCH',
        token,
        body: { newDate, newSlotId },
      });
      setMsg(
        tr(
          lang,
          'Appointment rescheduled successfully according to municipal scheduling rules.',
          'ನಗರ ಪಾಲಿಕೆ ವೇಳಾಪಟ್ಟಿ ನಿಯಮಗಳ ಅನ್ವಯ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಯಶಸ್ವಿಯಾಗಿ ಮರುನಿಗದಿಪಡಿಸಲಾಗಿದೆ.'
        )
      );
      onDataChanged();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to reschedule appointment.', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮರುನಿಗದಿಪಡಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleRequestPriority = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !priorityTokenId || !priorityReason.trim()) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/smart/priority/request', {
        method: 'POST',
        token,
        body: { tokenId: priorityTokenId, priorityCategory, reason: priorityReason },
      });
      setMsg(
        tr(
          lang,
          'Official priority verification request submitted for officer/administrator review.',
          'ಅಧಿಕೃತ ಆದ್ಯತೆ ಪರಿಶೀಲನೆ ವಿನಂತಿಯನ್ನು ಅಧಿಕಾರಿ/ಆಡಳಿತಾಧಿಕಾರಿ ಪರಿಶೀಲನೆಗೆ ಸಲ್ಲಿಸಲಾಗಿದೆ.'
        )
      );
      setPriorityReason('');
      loadAux();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to submit priority request.', 'ಆದ್ಯತೆ ವಿನಂತಿ ಸಲ್ಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !fbApptId) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/smart/feedback', {
        method: 'POST',
        token,
        body: {
          appointmentId: fbApptId,
          rating,
          feedbackText,
          problemReport,
          suggestions,
        },
      });
      setMsg(
        tr(
          lang,
          'Thank you! Your service rating and feedback have been recorded.',
          'ಧನ್ಯವಾದಗಳು! ನಿಮ್ಮ ಸೇವಾ ರೇಟಿಂಗ್ ಮತ್ತು ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ.'
        )
      );
      setFeedbackText('');
      setProblemReport('');
      setSuggestions('');
      loadAux();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to submit feedback.', 'ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleSafeDownload = async (docId: number, originalName: string) => {
    if (!token) return;
    try {
      await downloadAuthorizedDocument(docId, originalName, token);
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to download document.', 'ದಾಖಲೆ ಡೌನ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const [reuploadingDocId, setReuploadingDocId] = useState<number | null>(null);

  const handleReuploadDoc = async (docId: number, file: File) => {
    if (!token) return;
    setMsg(null);
    setErr(null);
    setReuploadingDocId(docId);
    try {
      await reuploadAuthorizedDocument(docId, file, token);
      setMsg(
        tr(
          lang,
          'Document securely re-uploaded and stored in persistent municipal storage.',
          'ದಾಖಲೆಯನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಮರು-ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಶಾಶ್ವತ ಸಂಗ್ರಹಣೆಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.'
        )
      );
      onDataChanged();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error
            ? e2.message
            : tr(lang, 'Unable to re-upload document.', 'ದಾಖಲೆ ಮರು-ಅಪ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    } finally {
      setReuploadingDocId(null);
    }
  };

  const handleDeleteDoc = async (docId: number) => {
    if (!token) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch(`/api/smart/documents/${docId}`, { method: 'DELETE', token });
      setMsg(tr(lang, 'Document safely removed and recorded in audit log.', 'ದಾಖಲೆಯನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ತೆಗೆದುಹಾಕಲಾಗಿದೆ ಮತ್ತು ಆಡಿಟ್ ಲಾಗ್‌ನಲ್ಲಿ ದಾಖಲಿಸಲಾಗಿದೆ.'));
      onDataChanged();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to delete document.', 'ದಾಖಲೆ ಅಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const completedAppts = appointments.filter(
    (a) => (a.status === 'completed' || a.token.status === 'completed') && !myFeedbackApptIds.has(a.id)
  );
  const reschedulableAppts = appointments.filter((a) => ['booked', 'confirmed', 'rescheduled'].includes(a.status));
  const allDocs = appointments.flatMap((a) =>
    a.uploadedDocuments.map((d) => ({ ...d, appointmentCode: a.appointmentCode }))
  );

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

      {/* 1. Smart Queue Prediction Banner */}
      {prediction && activeAppt && (
        <section className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B2545] dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                {tr(lang, 'Smart Queue Waiting-Time Prediction', 'ಸ್ಮಾರ್ಟ್ ಸರತಿ ಕಾಯುವ ಸಮಯದ ಅಂದಾಜು')} ({activeAppt.token.tokenNumber})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  lang,
                  prediction.disclaimer,
                  'ಕೇವಲ ಅಂದಾಜು — ನೇರ ಸರತಿ ಸ್ಥಿತಿಯನ್ನು ಆಧರಿಸಿದೆ, ಖಚಿತ ಸೇವಾ ಸಮಯವಲ್ಲ.'
                )}
              </p>
            </div>
            <div className="text-right font-mono">
              <p className="text-2xl font-bold text-amber-700 dark:text-amber-400">
                ~{prediction.predictedWaitMinutes} {tr(lang, 'min', 'ನಿಮಿಷ')}
              </p>
              <p className="text-[11px] text-slate-500">
                {prediction.waitingTokens} {tr(lang, 'waiting', 'ಕಾಯುತ್ತಿದ್ದಾರೆ')} ·{' '}
                {prediction.effectiveParallelCounters} {tr(lang, 'active counter(s)', 'ಸಕ್ರಿಯ ಕೌಂಟರ್‌ಗಳು')} ·{' '}
                {tr(lang, 'avg', 'ಸರಾಸರಿ')} {prediction.historicalAvgMinutes}m
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 2. 6-Stage Application Tracking Timeline */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <FileCheck className="w-4 h-4 text-emerald-700" />
            {tr(lang, 'Application Tracking Timeline (IST)', 'ಅರ್ಜಿ ಟ್ರ್ಯಾಕಿಂಗ್ ವೇಳಾಪಟ್ಟಿ (IST)')}
          </h3>
          <select
            value={selectedAppId ?? ''}
            onChange={(e) => setSelectedAppId(e.target.value ? Number(e.target.value) : null)}
            className="portal-input text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">{tr(lang, 'Select Application', 'ಅರ್ಜಿ ಆಯ್ಕೆಮಾಡಿ')}</option>
            {appointments
              .filter((a) => a.application)
              .map((a) => (
                <option key={a.application!.id} value={a.application!.id}>
                  {a.application!.applicationNumber} — {localizedName(lang, a.service)}
                </option>
              ))}
          </select>
        </div>

        {(() => {
          const trackedAppt = appointments.find((a) => a.application?.id === selectedAppId);
          if (!trackedAppt || !trackedAppt.application) return null;
          return (
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono font-bold text-[#0B2545] dark:text-sky-300">
                    {trackedAppt.application.applicationNumber}
                  </p>
                  <PriorityLevelBadge level={trackedAppt.application.priorityLevel} lang={lang} size="xs" />
                </div>
                <p className="font-semibold text-slate-900 dark:text-white truncate">
                  {localizedName(lang, trackedAppt.service)} · {localizedName(lang, trackedAppt.office)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {tr(lang, 'Token:', 'ಟೋಕನ್:')} {trackedAppt.token.tokenNumber} · {trackedAppt.appointmentDate} ({trackedAppt.reportingTime})
                </p>
                {trackedAppt.application.priorityLevel && trackedAppt.application.priorityLevel !== 'normal' && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 pt-0.5">
                    {tr(lang, 'Reward Priority Approved', 'ಬಹುಮಾನ ಆದ್ಯತೆ ಅನುಮೋದಿತ')} ·{' '}
                    {trackedAppt.application.rewardPointsUsed || 0} {tr(lang, 'pts used', 'ಅಂಕ ಬಳಸಲಾಗಿದೆ')}
                    {trackedAppt.application.priorityApprovedByName
                      ? ` · ${tr(lang, 'By', 'ಅನುಮೋದಿಸಿದವರು:')} ${trackedAppt.application.priorityApprovedByName}`
                      : ''}
                    {trackedAppt.application.priorityReason
                      ? ` · ${trackedAppt.application.priorityReason}`
                      : ''}
                  </p>
                )}
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-bold text-xs shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{translateStatus(lang, trackedAppt.application.status)}</span>
              </span>
            </div>
          );
        })()}

        {timeline.length === 0 ? (
          <p className="text-xs text-slate-500">
            {tr(
              lang,
              'Select an application above to inspect every recorded stage and timestamp.',
              'ದಾಖಲಾದ ಪ್ರತಿಯೊಂದು ಹಂತ ಮತ್ತು ಸಮಯವನ್ನು ಪರಿಶೀಲಿಸಲು ಮೇಲಿನ ಅರ್ಜಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
            )}
          </p>
        ) : (
          <ol className="relative border-l-2 border-emerald-600/40 ml-2 pl-5 space-y-4">
            {timeline.map((stage) => (
              <li key={`${stage.id}-${stage.createdAt}`} className="relative">
                <span className="absolute -left-[27px] top-0.5 w-3.5 h-3.5 rounded-full bg-emerald-600 border-2 border-white dark:border-slate-900" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {translateStage(lang, stage.stage)}
                  </p>
                  <span className="text-[11px] font-mono text-slate-500">{formatIstDateTime(stage.createdAt)}</span>
                </div>
                {stage.remarks && <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{stage.remarks}</p>}
                <p className="text-[11px] text-slate-400">
                  {tr(lang, 'Updated by:', 'ನವೀಕರಿಸಿದವರು:')} {stage.actorName} ({stage.actorRole})
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 3. Smart Appointment Reschedule */}
        <section className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#0B2545] dark:text-sky-400" />
            {tr(lang, 'Reschedule Upcoming Appointment', 'ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮರುನಿಗದಿಪಡಿಸಿ')}
          </h3>
          <form onSubmit={handleReschedule} className="space-y-3">
            <select
              value={rescheduleApptId}
              onChange={(e) => setRescheduleApptId(Number(e.target.value))}
              className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value={0}>{tr(lang, 'Select appointment to reschedule', 'ಮರುನಿಗದಿಪಡಿಸಲು ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಆಯ್ಕೆಮಾಡಿ')}</option>
              {reschedulableAppts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.token.tokenNumber} · {localizedName(lang, a.service)} ({a.appointmentDate})
                </option>
              ))}
            </select>
            <input
              type="date"
              value={newDate}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setNewDate(e.target.value)}
              className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <select
              value={newSlotId}
              onChange={(e) => setNewSlotId(Number(e.target.value))}
              className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value={0}>{tr(lang, 'Select available time slot', 'ಲಭ್ಯವಿರುವ ಸಮಯದ ಸ್ಲಾಟ್ ಆಯ್ಕೆಮಾಡಿ')}</option>
              {availableSlots
                .filter((s) => !s.isFull)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.slotLabel} ({s.available} {tr(lang, 'left', 'ಲಭ್ಯ')})
                  </option>
                ))}
            </select>
            <button
              type="submit"
              className="portal-btn px-4 py-2 rounded-lg bg-[#0B2545] text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              {tr(lang, 'Confirm Reschedule', 'ಮರುನಿಗದಿ ದೃಢೀಕರಿಸಿ')}
            </button>
          </form>
        </section>

        {/* 4. Official / Statutory Priority Request */}
        <section className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600" />
            {tr(lang, 'Request Statutory / Official Priority Verification', 'ಶಾಸನಬದ್ಧ / ಅಧಿಕೃತ ಆದ್ಯತೆ ಪರಿಶೀಲನೆ ವಿನಂತಿಸಿ')}
          </h3>
          <p className="text-[11px] text-slate-500">
            {tr(
              lang,
              'Official priority categories require employee or administrator verification and always take precedence over reward-point priority.',
              'ಅಧಿಕೃತ ಆದ್ಯತಾ ವರ್ಗಗಳಿಗೆ ನೌಕರರ ಅಥವಾ ಆಡಳಿತಾಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ ಮತ್ತು ಬಹುಮಾನ ಅಂಕಗಳಿಗಿಂತ ಇವುಗಳಿಗೆ ಹೆಚ್ಚಿನ ಆದ್ಯತೆ ಇರುತ್ತದೆ.'
            )}
          </p>
          <form onSubmit={handleRequestPriority} className="space-y-3">
            <select
              value={priorityTokenId}
              onChange={(e) => setPriorityTokenId(Number(e.target.value))}
              className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value={0}>{tr(lang, 'Select active token', 'ಸಕ್ರಿಯ ಟೋಕನ್ ಆಯ್ಕೆಮಾಡಿ')}</option>
              {appointments
                .filter((a) => ['waiting', 'booked', 'confirmed'].includes(a.token.status))
                .map((a) => (
                  <option key={a.token.id} value={a.token.id}>
                    {a.token.tokenNumber} — {localizedName(lang, a.service)}
                  </option>
                ))}
            </select>
            <select
              value={priorityCategory}
              onChange={(e) => setPriorityCategory(e.target.value)}
              className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              {PRIORITY_CATEGORY_VALUES.map((cat) => (
                <option key={cat} value={cat}>
                  {translatePriorityCategory(lang, cat)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={priorityReason}
              onChange={(e) => setPriorityReason(e.target.value)}
              placeholder={tr(lang, 'State official eligibility reason (verified at counter)', 'ಅಧಿಕೃತ ಅರ್ಹತೆಯ ಕಾರಣವನ್ನು ನಮೂದಿಸಿ (ಕೌಂಟರ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಲಾಗುತ್ತದೆ)')}
              className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <button
              type="submit"
              className="portal-btn px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 cursor-pointer"
            >
              {tr(lang, 'Submit for Verification', 'ಪರಿಶೀಲನೆಗಾಗಿ ಸಲ್ಲಿಸಿ')}
            </button>
          </form>

          {priorityList.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              {priorityList.slice(0, 4).map((p) => (
                <div key={p.id} className="text-[11px] flex items-center justify-between">
                  <span>
                    <strong className="font-mono">{p.tokenNumber}</strong> ·{' '}
                    {translatePriorityCategory(lang, p.priorityCategory)}
                  </span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {translateStatus(lang, p.status)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 5. Post-Service Citizen Feedback (1-5 Rating) */}
      <section className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-500" />
          {tr(lang, 'Citizen Service Feedback (1–5 Rating)', 'ನಾಗರಿಕ ಸೇವಾ ಪ್ರತಿಕ್ರಿಯೆ (1–5 ರೇಟಿಂಗ್)')}
        </h3>
        {completedAppts.length === 0 ? (
          <p className="text-xs text-slate-500">
            {tr(
              lang,
              'Feedback opens automatically after a municipal service token is completed (duplicate feedback for the same appointment is prevented).',
              'ನಗರ ಪಾಲಿಕೆ ಸೇವಾ ಟೋಕನ್ ಪೂರ್ಣಗೊಂಡ ನಂತರ ಪ್ರತಿಕ್ರಿಯೆ ಫಾರ್ಮ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತೆರೆಯುತ್ತದೆ (ಒಂದೇ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗೆ ನಕಲಿ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ).'
            )}
          </p>
        ) : (
          <form onSubmit={handleSubmitFeedback} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <select
                value={fbApptId}
                onChange={(e) => setFbApptId(Number(e.target.value))}
                className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value={0}>{tr(lang, 'Select completed appointment', 'ಪೂರ್ಣಗೊಂಡ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಆಯ್ಕೆಮಾಡಿ')}</option>
                {completedAppts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.token.tokenNumber} — {localizedName(lang, a.service)} ({a.appointmentDate})
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className={`portal-btn px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                      rating >= n
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {n} ★
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder={tr(lang, 'Overall service experience', 'ಒಟ್ಟಾರೆ ಸೇವಾ ಅನುಭವ')}
                className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <input
                type="text"
                value={problemReport}
                onChange={(e) => setProblemReport(e.target.value)}
                placeholder={tr(lang, 'Report any service issue (optional)', 'ಯಾವುದೇ ಸೇವಾ ಸಮಸ್ಯೆ ಇದ್ದರೆ ವರದಿ ಮಾಡಿ (ಐಚ್ಛಿಕ)')}
                className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <input
                type="text"
                value={suggestions}
                onChange={(e) => setSuggestions(e.target.value)}
                placeholder={tr(lang, 'Suggestions for improvement (optional)', 'ಸುಧಾರಣೆಗಾಗಿ ಸಲಹೆಗಳು (ಐಚ್ಛಿಕ)')}
                className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <button
              type="submit"
              className="portal-btn inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Submit Feedback', 'ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ')}</span>
            </button>
          </form>
        )}
      </section>

      {/* 6. Secure Authorized Document Vault */}
      {allDocs.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold">
            {tr(lang, 'Authorized Document Access & Safe Removal', 'ಅಧಿಕೃತ ದಾಖಲೆ ಪ್ರವೇಶ ಮತ್ತು ಸುರಕ್ಷಿತ ತೆರವು')}
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {allDocs.map((doc) => (
              <div key={doc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold flex flex-wrap items-center gap-2">
                    <span>{doc.originalName}</span>
                    {doc.fileAvailable === false && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-bold">
                        {tr(lang, 'File missing on server — re-upload required', 'ಫೈಲ್ ಸರ್ವರ್‌ನಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ — ಮರು-ಅಪ್‌ಲೋಡ್ ಅಗತ್ಯ')}
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {tr(lang, 'Appointment:', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್:')} {doc.appointmentCode} ·{' '}
                    {tr(lang, 'Status:', 'ಸ್ಥಿತಿ:')} {translateStatus(lang, doc.verificationStatus)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {doc.fileAvailable === false ? (
                    <label className="portal-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {reuploadingDocId === doc.id
                          ? tr(lang, 'Re-uploading...', 'ಮರು-ಅಪ್‌ಲೋಡ್...')
                          : tr(lang, 'Re-upload File', 'ಫೈಲ್ ಮರು-ಅಪ್‌ಲೋಡ್')}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        className="hidden"
                        disabled={reuploadingDocId === doc.id}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleReuploadDoc(doc.id, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSafeDownload(doc.id, doc.originalName)}
                      className="portal-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'Secure Download', 'ಸುರಕ್ಷಿತ ಡೌನ್‌ಲೋಡ್')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteDoc(doc.id)}
                    className="portal-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-rose-300 text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'Remove', 'ತೆಗೆದುಹಾಕಿ')}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
