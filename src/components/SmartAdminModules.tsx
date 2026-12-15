import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  BarChart3,
  BellRing,
  CheckCircle2,
  Database,
  Megaphone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  localizedName,
  tr,
  translatePriorityCategory,
  translateServerMessage,
  translateStatus,
} from '../i18n/translations.ts';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';
import { useDraftState } from '../lib/useNavigationHistory.ts';
import { ChartCanvas } from './ChartCanvas.tsx';
import { RewardPriorityManagementPanel } from './RewardPriorityManagementPanel.tsx';

export type SmartAdminView =
  | 'smart_counters'
  | 'smart_governance'
  | 'smart_analytics'
  | 'smart_ops_security';

export const SmartAdminModules: React.FC<{ view: SmartAdminView }> = ({ view }) => {
  const { token, theme, lang, referenceData } = useAuth();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Counters
  const [counters, setCounters] = useState<
    Array<{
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
    }>
  >([]);
  const [cOfficeId, setCOfficeId] = useState<number>(referenceData?.offices[0]?.id || 1);
  const [cDeptId, setCDeptId] = useState<number>(referenceData?.departments[0]?.id || 1);
  const [cNumber, setCNumber] = useDraftState<string>('ka_admin_counter_num', 'Counter 4');

  // Governance (Priority + Complaint Escalations)
  const [priorities, setPriorities] = useState<
    Array<{
      id: number;
      tokenNumber: string;
      citizenName: string;
      officeName: string;
      priorityCategory: string;
      reason: string;
      status: string;
      createdAt: string;
    }>
  >([]);
  const [escalations, setEscalations] = useState<{
    slaHours: number;
    overdueCount: number;
    escalatedCount: number;
    complaints: Array<{
      id: number;
      trackingNumber: string;
      category: string;
      status: string;
      citizenName: string;
      assignedEmployeeName: string;
      escalationLevel: number;
      computedDeadline: string;
      isOverdue: boolean;
      hoursOverdue: number;
    }>;
  } | null>(null);

  // Analytics & Feedback
  const [days, setDays] = useState(30);
  const [advAnalytics, setAdvAnalytics] = useState<{
    summary: {
      totalTokens: number;
      totalAppointments: number;
      avgWaitingMinutes: number;
      avgServiceCompletionMinutes: number;
      cancellationRatePct: number;
      missedRatePct: number;
      avgComplaintResolutionHours: number;
      citizenSatisfactionScore: number;
      feedbackResponses: number;
    };
    peakOfficeHours: Array<{ hour: string; tokens: number }>;
    departmentPerformance: Array<{
      department: string;
      total: number;
      completed: number;
      missed: number;
      completionRatePct: number;
      avgWaitMins: number;
    }>;
    counterUtilization: Array<{ counterCode: string; counterNumber: string; status: string; tokensHandled: number }>;
    employeeWorkload: Array<{ employee: string; handled: number; completed: number }>;
  } | null>(null);

  const [feedbackAnalytics, setFeedbackAnalytics] = useState<{
    totalResponses: number;
    overallAverage: number;
    byDepartment: Array<{ department: string; averageRating: number; responses: number }>;
    byEmployee: Array<{ employee: string; averageRating: number; responses: number }>;
    recent: Array<{
      id: number;
      rating: number;
      feedbackText: string | null;
      problemReport: string | null;
      suggestions: string | null;
      departmentName: string;
      citizenName: string;
      createdAt: string;
    }>;
  } | null>(null);

  // Operations & Security
  const [notifLogs, setNotifLogs] = useState<{
    page: number;
    totalPages: number;
    total: number;
    logs: Array<{
      id: number;
      citizenName: string;
      type: string;
      channel: string;
      message: string;
      deliveryStatus: string;
      deliveryDetail?: string | null;
      providerName?: string | null;
      providerMessageId?: string | null;
      recipientMobileMasked?: string | null;
      providerResponse: string | null;
      retryCount: number;
      createdAt: string;
    }>;
  } | null>(null);
  const [notifPage, setNotifPage] = useState(1);
  const [notifStatusFilter, setNotifStatusFilter] = useState('all');
  const [notifChannelFilter, setNotifChannelFilter] = useState('all');

  const [auditData, setAuditData] = useState<{
    page: number;
    totalPages: number;
    total: number;
    logs: Array<{
      id: number;
      actorName: string;
      actorRole: string;
      action: string;
      entityType: string;
      entityId: string | null;
      previousValueJson: string | null;
      newValueJson: string | null;
      createdAt: string;
    }>;
  } | null>(null);
  const [auditPage, setAuditPage] = useState(1);
  const [auditRoleFilter, setAuditRoleFilter] = useState('all');

  const [iotHealth, setIotHealth] = useState<
    Array<{
      id: number;
      deviceCode: string;
      name: string;
      officeName: string;
      mode: string;
      status: string;
      lastHeartbeatAt: string | null;
      secondsSinceHeartbeat: number | null;
    }>
  >([]);

  const [annTitle, setAnnTitle] = useDraftState<string>('ka_admin_ann_title', '');
  const [annEn, setAnnEn] = useDraftState<string>('ka_admin_ann_en', '');
  const [annKn, setAnnKn] = useDraftState<string>('ka_admin_ann_kn', '');

  const loadViewData = useCallback(async () => {
    if (!token) return;
    setErr(null);
    try {
      if (view === 'smart_counters') {
        const res = await apiFetch<{ counters: typeof counters }>('/api/smart/counters', { token });
        setCounters(res.counters);
      } else if (view === 'smart_governance') {
        const [pRes, eRes] = await Promise.all([
          apiFetch<{ approvals: typeof priorities }>('/api/smart/priority', { token }),
          apiFetch<NonNullable<typeof escalations>>('/api/smart/complaints/escalations', { token }),
        ]);
        setPriorities(pRes.approvals);
        setEscalations(eRes);
      } else if (view === 'smart_analytics') {
        const [aRes, fRes] = await Promise.all([
          apiFetch<NonNullable<typeof advAnalytics>>(`/api/smart/analytics/advanced?days=${days}`, { token }),
          apiFetch<NonNullable<typeof feedbackAnalytics>>('/api/smart/feedback/analytics', { token }),
        ]);
        setAdvAnalytics(aRes);
        setFeedbackAnalytics(fRes);
      } else if (view === 'smart_ops_security') {
        const [nRes, aRes, iotRes] = await Promise.all([
          apiFetch<NonNullable<typeof notifLogs>>(
            `/api/smart/notifications/logs?page=${notifPage}&limit=10&status=${notifStatusFilter}&channel=${notifChannelFilter}`,
            { token }
          ),
          apiFetch<NonNullable<typeof auditData>>(
            `/api/smart/audit-logs?page=${auditPage}&limit=12&role=${auditRoleFilter}`,
            { token }
          ),
          apiFetch<{ devices: typeof iotHealth }>('/api/smart/iot/health', { token }),
        ]);
        setNotifLogs(nRes);
        setAuditData(aRes);
        setIotHealth(iotRes.devices);
      }
    } catch (e: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e instanceof Error ? e.message : tr(lang, 'Unable to load module data.', 'ಮಾಡ್ಯೂಲ್ ಡೇಟಾ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  }, [token, view, days, notifPage, notifStatusFilter, notifChannelFilter, auditPage, auditRoleFilter, lang]);

  useEffect(() => {
    loadViewData();
  }, [loadViewData]);

  const handleCreateCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/smart/counters', {
        method: 'POST',
        token,
        body: { officeId: cOfficeId, departmentId: cDeptId, counterNumber: cNumber },
      });
      setMsg(
        lang === 'kn'
          ? `ಸೇವಾ ಕೌಂಟರ್ "${cNumber}" ರಚಿಸಲಾಗಿದೆ.`
          : `Service counter "${cNumber}" created.`
      );
      setCNumber('');
      loadViewData();
    } catch (e2: unknown) {
      setErr(
        translateServerMessage(
          lang,
          e2 instanceof Error ? e2.message : tr(lang, 'Unable to create counter.', 'ಕೌಂಟರ್ ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleUpdateCounterStatus = async (id: number, status: 'active' | 'paused' | 'closed') => {
    if (!token) return;
    await apiFetch(`/api/smart/counters/${id}`, {
      method: 'PATCH',
      token,
      body: { status, isAvailable: status === 'active' },
    });
    setMsg(
      lang === 'kn'
        ? `ಕೌಂಟರ್ ಸ್ಥಿತಿಯನ್ನು ${translateStatus(lang, status)} ಗೆ ನವೀಕರಿಸಲಾಗಿದೆ.`
        : `Counter status updated to ${translateStatus(lang, status)}.`
    );
    loadViewData();
  };

  const handleRunEscalationCheck = async () => {
    if (!token) return;
    setMsg(null);
    const res = await apiFetch<{ checked: number; newlyEscalatedCount: number }>(
      '/api/smart/complaints/check-escalations',
      { method: 'POST', token }
    );
    setMsg(
      lang === 'kn'
        ? `${res.checked} ಬಾಕಿ ದೂರುಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ; ${res.newlyEscalatedCount} ಮೇಲ್ದರ್ಜೆಗೆ ಏರಿಸಲಾಗಿದೆ.`
        : `Checked ${res.checked} unresolved complaints; ${res.newlyEscalatedCount} escalated.`
    );
    loadViewData();
  };

  const handleManualEscalate = async (complaintId: number) => {
    if (!token) return;
    await apiFetch(`/api/smart/complaints/${complaintId}/escalate`, {
      method: 'POST',
      token,
      body: { reason: 'Escalated by administrator for overdue resolution SLA.' },
    });
    setMsg(
      tr(
        lang,
        'Complaint escalated and recorded in audit log.',
        'ದೂರನ್ನು ಮೇಲ್ದರ್ಜೆಗೆ ಏರಿಸಲಾಗಿದೆ ಮತ್ತು ಆಡಿಟ್ ಲಾಗ್‌ನಲ್ಲಿ ದಾಖಲಿಸಲಾಗಿದೆ.'
      )
    );
    loadViewData();
  };

  const handleReviewPriority = async (id: number, decision: 'approved' | 'rejected') => {
    if (!token) return;
    await apiFetch(`/api/smart/priority/${id}/review`, {
      method: 'PATCH',
      token,
      body: { decision, reviewRemarks: `Administrator ${decision}` },
    });
    setMsg(
      lang === 'kn'
        ? `ಆದ್ಯತೆ ಅನುಮೋದನೆ ಸ್ಥಿತಿ: ${translateStatus(lang, decision)}.`
        : `Priority approval ${translateStatus(lang, decision)}.`
    );
    loadViewData();
  };

  const handleRetryNotif = async (id: number) => {
    if (!token) return;
    const res = await apiFetch<{ status: string; detail: string }>(`/api/smart/notifications/${id}/retry`, {
      method: 'POST',
      token,
    });
    setMsg(
      lang === 'kn'
        ? `ಮರುಪ್ರಯತ್ನ ಪೂರ್ಣಗೊಂಡಿದೆ: ${translateStatus(lang, res.status)} (${res.detail})`
        : `Retry completed: ${res.status} (${res.detail})`
    );
    loadViewData();
  };

  const handleDownloadBackup = async () => {
    if (!token) return;
    const res = await fetch('/api/smart/backup/export', {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    });
    if (!res.ok) {
      setErr(tr(lang, 'Unable to export logical database backup.', 'ಡೇಟಾಬೇಸ್ ಬ್ಯಾಕಪ್ ರಫ್ತು ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'));
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `karnataka-municipal-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setMsg(
      tr(
        lang,
        'Logical database backup snapshot downloaded (recorded in audit log).',
        'ಡೇಟಾಬೇಸ್ ಬ್ಯಾಕಪ್ ಸ್ನ್ಯಾಪ್‌ಶಾಟ್ ಡೌನ್‌ಲೋಡ್ ಆಗಿದೆ (ಆಡಿಟ್ ಲಾಗ್‌ನಲ್ಲಿ ದಾಖಲಾಗಿದೆ).'
      )
    );
  };

  const handlePublishGlobalAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !annTitle.trim() || !annEn.trim()) return;
    await apiFetch('/api/smart/announcements', {
      method: 'POST',
      token,
      body: {
        officeId: null,
        title: annTitle,
        messageEn: annEn,
        messageKn: annKn || annEn,
        priority: 'normal',
      },
    });
    setMsg(
      tr(
        lang,
        'Statewide office display announcement published.',
        'ರಾಜ್ಯವ್ಯಾಪಿ ಕಚೇರಿ ಪ್ರದರ್ಶನ ಪ್ರಕಟಣೆಯನ್ನು ಪ್ರಕಟಿಸಲಾಗಿದೆ.'
      )
    );
    setAnnTitle('');
    setAnnEn('');
    setAnnKn('');
  };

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

      {/* VIEW 1: MULTIPLE COUNTER MANAGEMENT */}
      {view === 'smart_counters' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold">
              {tr(lang, 'Add Municipal Service Counter', 'ನಗರ ಪಾಲಿಕೆ ಸೇವಾ ಕೌಂಟರ್ ಸೇರಿಸಿ')}
            </h2>
            <form onSubmit={handleCreateCounter} className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <select
                value={cOfficeId}
                onChange={(e) => setCOfficeId(Number(e.target.value))}
                className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {(referenceData?.offices || []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {localizedName(lang, o)}
                  </option>
                ))}
              </select>
              <select
                value={cDeptId}
                onChange={(e) => setCDeptId(Number(e.target.value))}
                className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {(referenceData?.departments || []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {localizedName(lang, d)}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={cNumber}
                onChange={(e) => setCNumber(e.target.value)}
                placeholder={tr(lang, 'Counter Number (e.g. Counter 4)', 'ಕೌಂಟರ್ ಸಂಖ್ಯೆ (ಉದಾ: ಕೌಂಟರ್ 4)')}
                className="portal-input text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <button
                type="submit"
                className="portal-btn px-4 py-2 rounded-lg bg-[#0B2545] text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                {tr(lang, 'Create Counter', 'ಕೌಂಟರ್ ರಚಿಸಿ')}
              </button>
            </form>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 overflow-x-auto">
            <h2 className="text-sm font-bold mb-3">
              {tr(lang, 'All Configured Municipal Counters', 'ಎಲ್ಲಾ ವಿನ್ಯಾಸಗೊಳಿಸಿದ ನಗರ ಪಾಲಿಕೆ ಕೌಂಟರ್‌ಗಳು')} ({counters.length})
            </h2>
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">{tr(lang, 'Counter ID', 'ಕೌಂಟರ್ ಐಡಿ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Office', 'ಕಚೇರಿ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Department', 'ಇಲಾಖೆ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Counter', 'ಕೌಂಟರ್')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Serving', 'ಸೇವೆಯಲ್ಲಿ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Completed', 'ಪೂರ್ಣಗೊಂಡವು')}</th>
                  <th className="py-2">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {counters.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-3 font-mono">{c.counterCode}</td>
                    <td className="py-2.5 pr-3">{c.officeNameEn}</td>
                    <td className="py-2.5 pr-3">{c.departmentNameEn}</td>
                    <td className="py-2.5 pr-3 font-semibold">{c.counterNumber}</td>
                    <td className="py-2.5 pr-3 font-mono">{c.currentTokenNumber || tr(lang, 'Idle', 'ಖಾಲಿ')}</td>
                    <td className="py-2.5 pr-3 font-mono">{c.completedCount}</td>
                    <td className="py-2.5">
                      <select
                        value={c.status}
                        onChange={(e) => handleUpdateCounterStatus(c.id, e.target.value as 'active' | 'paused' | 'closed')}
                        className="text-xs px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        <option value="active">{translateStatus(lang, 'active')}</option>
                        <option value="paused">{translateStatus(lang, 'paused')}</option>
                        <option value="closed">{translateStatus(lang, 'closed')}</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* VIEW 2: PRIORITY GOVERNANCE & COMPLAINT ESCALATION */}
      {view === 'smart_governance' && (
        <div className="space-y-6">
          {token && (
            <RewardPriorityManagementPanel
              token={token}
              lang={lang}
              role="admin"
              onChanged={() => void loadViewData()}
            />
          )}

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              {tr(lang, 'Statutory & Official Priority Approvals', 'ಶಾಸನಬದ್ಧ ಮತ್ತು ಅಧಿಕೃತ ಆದ್ಯತೆ ಅನುಮೋದನೆಗಳು')}
            </h2>
            <p className="text-xs text-slate-500">
              {tr(
                lang,
                'Official priority approvals require staff verification and take strict precedence over civic reward points.',
                'ಅಧಿಕೃತ ಆದ್ಯತೆ ಅನುಮೋದನೆಗಳಿಗೆ ಸಿಬ್ಬಂದಿ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ ಮತ್ತು ನಾಗರಿಕ ಬಹುಮಾನ ಅಂಕಗಳಿಗಿಂತ ಇವುಗಳಿಗೆ ಹೆಚ್ಚಿನ ಆದ್ಯತೆ ನೀಡಲಾಗುತ್ತದೆ.'
              )}
            </p>
            {priorities.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                {tr(lang, 'No priority requests submitted yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಆದ್ಯತೆ ವಿನಂತಿಗಳನ್ನು ಸಲ್ಲಿಸಿಲ್ಲ.')}
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {priorities.map((p) => (
                  <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold">
                        <span className="font-mono">{p.tokenNumber}</span> · {p.citizenName} (
                        {translatePriorityCategory(lang, p.priorityCategory)})
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {p.officeName} · {tr(lang, 'Reason:', 'ಕಾರಣ:')} {p.reason} · {formatIstDateTime(p.createdAt)}
                      </p>
                    </div>
                    {p.status === 'pending' ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleReviewPriority(p.id, 'approved')}
                          className="portal-btn px-3 py-1 rounded bg-emerald-700 text-white font-semibold cursor-pointer"
                        >
                          {tr(lang, 'Approve', 'ಅನುಮೋದಿಸಿ')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewPriority(p.id, 'rejected')}
                          className="portal-btn px-3 py-1 rounded bg-rose-700 text-white font-semibold cursor-pointer"
                        >
                          {tr(lang, 'Reject', 'ತಿರಸ್ಕರಿಸಿ')}
                        </button>
                      </div>
                    ) : (
                      <span className="font-mono font-bold">{translateStatus(lang, p.status)}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4 text-rose-600" />
                  {tr(lang, 'Civic Complaint SLA & Escalation Monitor', 'ನಾಗರಿಕ ದೂರು SLA ಮತ್ತು ಮೇಲ್ದರ್ಜೆ ಮೇಲ್ವಿಚಾರಣೆ')}
                </h2>
                <p className="text-xs text-slate-500">
                  {tr(lang, 'Configured SLA:', 'ನಿಗದಿತ SLA:')} {escalations?.slaHours ?? 72}{' '}
                  {tr(lang, 'hours', 'ಗಂಟೆ')} · {tr(lang, 'Overdue:', 'ಅವಧಿ ಮೀರಿದವು:')}{' '}
                  {escalations?.overdueCount ?? 0} · {tr(lang, 'Escalated:', 'ಮೇಲ್ದರ್ಜೆಗೆ ಏರಿಸಿದವು:')}{' '}
                  {escalations?.escalatedCount ?? 0}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunEscalationCheck}
                className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Run Overdue SLA Escalation Scan', 'ಅವಧಿ ಮೀರಿದ SLA ಪರಿಶೀಲನೆ ನಡೆಸಿ')}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">{tr(lang, 'Tracking ID', 'ಟ್ರ್ಯಾಕಿಂಗ್ ಐಡಿ')}</th>
                    <th className="py-2 pr-3">{tr(lang, 'Citizen', 'ನಾಗರಿಕ')}</th>
                    <th className="py-2 pr-3">{tr(lang, 'Assigned Officer', 'ನಿಯೋಜಿತ ಅಧಿಕಾರಿ')}</th>
                    <th className="py-2 pr-3">{tr(lang, 'SLA Deadline (IST)', 'SLA ಗಡುವು (IST)')}</th>
                    <th className="py-2 pr-3">{tr(lang, 'Level', 'ಹಂತ')}</th>
                    <th className="py-2">{tr(lang, 'Action', 'ಕ್ರಿಯೆ')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(escalations?.complaints || []).slice(0, 20).map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3 font-mono font-semibold">{c.trackingNumber}</td>
                      <td className="py-2.5 pr-3">{c.citizenName}</td>
                      <td className="py-2.5 pr-3">{c.assignedEmployeeName}</td>
                      <td className="py-2.5 pr-3 font-mono">
                        {formatIstDateTime(c.computedDeadline)}
                        {c.isOverdue && (
                          <span className="ml-1.5 text-rose-600 font-bold">
                            ({c.hoursOverdue}h {tr(lang, 'overdue', 'ವಿಳಂಬ')})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">L{c.escalationLevel}</td>
                      <td className="py-2.5">
                        {!['resolved', 'verified_approved', 'rejected'].includes(c.status) && (
                          <button
                            type="button"
                            onClick={() => handleManualEscalate(c.id)}
                            className="portal-btn px-2.5 py-1 rounded border border-rose-300 text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            {tr(lang, 'Escalate', 'ಮೇಲ್ದರ್ಜೆಗೆ ಏರಿಸಿ')}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* VIEW 3: ADVANCED ANALYTICS & FEEDBACK ANALYTICS */}
      {view === 'smart_analytics' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#0B2545] dark:text-sky-400" />
              {tr(lang, 'Advanced Operational Analytics & Citizen Satisfaction', 'ಸುಧಾರಿತ ಕಾರ್ಯಾಚರಣೆ ವಿಶ್ಲೇಷಣೆ ಮತ್ತು ನಾಗರಿಕ ತೃಪ್ತಿ')}
            </h2>
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="portal-input text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value={7}>{tr(lang, 'Last 7 Days', 'ಕಳೆದ 7 ದಿನಗಳು')}</option>
              <option value={30}>{tr(lang, 'Last 30 Days', 'ಕಳೆದ 30 ದಿನಗಳು')}</option>
              <option value={90}>{tr(lang, 'Last 90 Days', 'ಕಳೆದ 90 ದಿನಗಳು')}</option>
            </select>
          </div>

          {advAnalytics && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  {
                    label: tr(lang, 'Avg Wait Time', 'ಸರಾಸರಿ ಕಾಯುವಿಕೆ'),
                    value: `${advAnalytics.summary.avgWaitingMinutes} ${tr(lang, 'min', 'ನಿ')}`,
                  },
                  {
                    label: tr(lang, 'Avg Service Time', 'ಸರಾಸರಿ ಸೇವಾ ಸಮಯ'),
                    value: `${advAnalytics.summary.avgServiceCompletionMinutes} ${tr(lang, 'min', 'ನಿ')}`,
                  },
                  {
                    label: tr(lang, 'Cancellation Rate', 'ರದ್ದತಿ ದರ'),
                    value: `${advAnalytics.summary.cancellationRatePct}%`,
                  },
                  {
                    label: tr(lang, 'Missed Token Rate', 'ತಪ್ಪಿದ ಟೋಕನ್ ದರ'),
                    value: `${advAnalytics.summary.missedRatePct}%`,
                  },
                  {
                    label: tr(lang, 'Complaint Resolution', 'ದೂರು ಪರಿಹಾರ'),
                    value: `${advAnalytics.summary.avgComplaintResolutionHours} ${tr(lang, 'hrs', 'ಗಂ')}`,
                  },
                  {
                    label: tr(lang, 'Satisfaction Score', 'ತೃಪ್ತಿ ಅಂಕ'),
                    value: `${advAnalytics.summary.citizenSatisfactionScore} / 5`,
                  },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="portal-card p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  >
                    <p className="text-[11px] text-slate-500">{card.label}</p>
                    <p className="text-lg font-mono font-bold mt-1">{card.value}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-xs font-bold mb-3">
                    {tr(lang, 'Peak Municipal Office Hours (IST)', 'ಗರಿಷ್ಠ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಸಮಯ (IST)')}
                  </h3>
                  <ChartCanvas
                    type="bar"
                    dark={theme === 'dark'}
                    labels={advAnalytics.peakOfficeHours.map((p) => p.hour)}
                    values={advAnalytics.peakOfficeHours.map((p) => p.tokens)}
                    datasetLabel={tr(lang, 'Tokens Issued', 'ವಿತರಿಸಿದ ಟೋಕನ್‌ಗಳು')}
                    emptyLabel={tr(lang, 'No data recorded yet', 'ಇನ್ನೂ ಯಾವುದೇ ಡೇಟಾ ದಾಖಲಾಗಿಲ್ಲ')}
                    colors={['#0B2545']}
                  />
                </div>

                <div className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-xs font-bold mb-3">
                    {tr(lang, 'Counter Utilization', 'ಕೌಂಟರ್ ಬಳಕೆ')}
                  </h3>
                  <ChartCanvas
                    type="bar"
                    dark={theme === 'dark'}
                    labels={advAnalytics.counterUtilization.slice(0, 10).map((c) => c.counterCode)}
                    values={advAnalytics.counterUtilization.slice(0, 10).map((c) => c.tokensHandled)}
                    datasetLabel={tr(lang, 'Tokens Handled', 'ನಿರ್ವಹಿಸಿದ ಟೋಕನ್‌ಗಳು')}
                    emptyLabel={tr(lang, 'No data recorded yet', 'ಇನ್ನೂ ಯಾವುದೇ ಡೇಟಾ ದಾಖಲಾಗಿಲ್ಲ')}
                    colors={['#15803D']}
                  />
                </div>
              </div>
            </>
          )}

          {feedbackAnalytics && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-500" />
                  {tr(lang, 'Citizen Feedback Analytics', 'ನಾಗರಿಕ ಪ್ರತಿಕ್ರಿಯೆ ವಿಶ್ಲೇಷಣೆ')} ({feedbackAnalytics.totalResponses}{' '}
                  {tr(lang, 'responses', 'ಪ್ರತಿಕ್ರಿಯೆಗಳು')} · {tr(lang, 'Avg', 'ಸರಾಸರಿ')} {feedbackAnalytics.overallAverage}/5)
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="font-semibold mb-2">{tr(lang, 'Department-Wise Ratings', 'ಇಲಾಖಾವಾರು ರೇಟಿಂಗ್‌ಗಳು')}</p>
                  {feedbackAnalytics.byDepartment.length === 0 ? (
                    <p className="text-slate-500">{tr(lang, 'No feedback recorded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಪ್ರತಿಕ್ರಿಯೆ ದಾಖಲಾಗಿಲ್ಲ.')}</p>
                  ) : (
                    feedbackAnalytics.byDepartment.map((d) => (
                      <div key={d.department} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span>{d.department}</span>
                        <span className="font-mono font-bold">{d.averageRating} ★ ({d.responses})</span>
                      </div>
                    ))
                  )}
                </div>
                <div>
                  <p className="font-semibold mb-2">{tr(lang, 'Municipal Officer Ratings', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ರೇಟಿಂಗ್‌ಗಳು')}</p>
                  {feedbackAnalytics.byEmployee.length === 0 ? (
                    <p className="text-slate-500">{tr(lang, 'No officer-linked feedback recorded yet.', 'ಇನ್ನೂ ಅಧಿಕಾರಿ ಆಧಾರಿತ ಪ್ರತಿಕ್ರಿಯೆ ದಾಖಲಾಗಿಲ್ಲ.')}</p>
                  ) : (
                    feedbackAnalytics.byEmployee.map((e) => (
                      <div key={e.employee} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span>{e.employee}</span>
                        <span className="font-mono font-bold">{e.averageRating} ★ ({e.responses})</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* VIEW 4: NOTIFICATIONS RETRY, IMMUTABLE AUDIT LOGS, ANNOUNCEMENTS, IOT HEALTH & BACKUP */}
      {view === 'smart_ops_security' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Database className="w-4 h-4 text-[#0B2545] dark:text-sky-400" />
                {tr(lang, 'Database Backup & IoT Connectivity Health', 'ಡೇಟಾಬೇಸ್ ಬ್ಯಾಕಪ್ ಮತ್ತು IoT ಸಂಪರ್ಕ ಸ್ಥಿತಿ')}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(
                  lang,
                  'Download a sanitized logical JSON backup snapshot of municipal tables or inspect live ESP32 heartbeat monitoring.',
                  'ನಗರ ಪಾಲಿಕೆ ಕೋಷ್ಟಕಗಳ ಸುರಕ್ಷಿತ JSON ಬ್ಯಾಕಪ್ ಸ್ನ್ಯಾಪ್‌ಶಾಟ್ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ನೇರ ESP32 ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.'
                )}
              </p>
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="portal-btn inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B2545] text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Export Logical Backup Snapshot', 'ಬ್ಯಾಕಪ್ ಸ್ನ್ಯಾಪ್‌ಶಾಟ್ ರಫ್ತು ಮಾಡಿ')}</span>
              </button>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                {iotHealth.map((d) => (
                  <div key={d.id} className="flex items-center justify-between">
                    <span className="font-mono">{d.deviceCode} ({d.officeName})</span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {translateStatus(lang, d.status)} ({translateStatus(lang, d.mode)})
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="portal-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-amber-600" />
                {tr(lang, 'Publish Statewide Waiting-Hall Announcement', 'ರಾಜ್ಯವ್ಯಾಪಿ ನಿರೀಕ್ಷಣಾ ಸಭಾಂಗಣ ಪ್ರಕಟಣೆ ಪ್ರಕಟಿಸಿ')}
              </h3>
              <form onSubmit={handlePublishGlobalAnnouncement} className="space-y-2.5">
                <input
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder={tr(lang, 'Announcement Title', 'ಪ್ರಕಟಣೆ ಶೀರ್ಷಿಕೆ')}
                  className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <input
                  type="text"
                  value={annEn}
                  onChange={(e) => setAnnEn(e.target.value)}
                  placeholder={tr(lang, 'English Display Message', 'ಇಂಗ್ಲಿಷ್ ಪ್ರದರ್ಶನ ಸಂದೇಶ')}
                  className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <input
                  type="text"
                  value={annKn}
                  onChange={(e) => setAnnKn(e.target.value)}
                  placeholder={tr(lang, 'Kannada Display Message (Optional)', 'ಕನ್ನಡ ಪ್ರದರ್ಶನ ಸಂದೇಶ (ಐಚ್ಛಿಕ)')}
                  className="portal-input w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  className="portal-btn px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                >
                  {tr(lang, 'Publish to Digital Displays', 'ಡಿಜಿಟಲ್ ಪರದೆಗಳಲ್ಲಿ ಪ್ರಕಟಿಸಿ')}
                </button>
              </form>
            </section>
          </div>

          {/* Notification Delivery Log & Retry */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#0B2545] dark:text-amber-400" />
                {tr(lang, 'Notification & SMS Delivery Log & Retry', 'ಅಧಿಸೂಚನೆ ಮತ್ತು SMS ವಿತರಣಾ ದಾಖಲೆ ಮತ್ತು ಮರುಪ್ರಯತ್ನ')} ({notifLogs?.total ?? 0})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={notifChannelFilter}
                  onChange={(e) => {
                    setNotifChannelFilter(e.target.value);
                    setNotifPage(1);
                  }}
                  className="text-xs px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="all">{tr(lang, 'All Channels', 'ಎಲ್ಲಾ ಮಾಧ್ಯಮಗಳು')}</option>
                  <option value="sms">{tr(lang, 'SMS Only', 'SMS ಮಾತ್ರ')}</option>
                  <option value="in_app">{tr(lang, 'In-App Only', 'ಆ್ಯಪ್ ಮಾತ್ರ')}</option>
                  <option value="email">{tr(lang, 'Email Only', 'ಇಮೇಲ್ ಮಾತ್ರ')}</option>
                </select>
                <select
                  value={notifStatusFilter}
                  onChange={(e) => {
                    setNotifStatusFilter(e.target.value);
                    setNotifPage(1);
                  }}
                  className="text-xs px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="all">{tr(lang, 'All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು')}</option>
                  <option value="delivered">{tr(lang, 'Delivered', 'ತಲುಪಿಸಲಾಗಿದೆ')}</option>
                  <option value="submitted">{tr(lang, 'Submitted', 'ಸಲ್ಲಿಸಲಾಗಿದೆ')}</option>
                  <option value="pending">{tr(lang, 'Pending', 'ಬಾಕಿ ಇದೆ')}</option>
                  <option value="failed">{tr(lang, 'Failed', 'ವಿಫಲವಾಗಿದೆ')}</option>
                  <option value="not_configured">{tr(lang, 'Not Configured', 'ಸಂರಚಿಸಲಾಗಿಲ್ಲ')}</option>
                  <option value="opted_out">{tr(lang, 'Opted Out', 'ಆಯ್ಕೆ ರದ್ದುಗೊಂಡಿದೆ')}</option>
                </select>
              </div>
            </div>
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">{tr(lang, 'ID', 'ಐಡಿ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Citizen / Mobile', 'ನಾಗರಿಕ / ಮೊಬೈಲ್')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Channel / Provider', 'ಮಾಧ್ಯಮ / ಪೂರೈಕೆದಾರ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Status & Detail', 'ಸ್ಥಿತಿ ಮತ್ತು ವಿವರ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Retries', 'ಮರುಪ್ರಯತ್ನ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Time (IST)', 'ಸಮಯ (IST)')}</th>
                  <th className="py-2">{tr(lang, 'Action', 'ಕ್ರಿಯೆ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(notifLogs?.logs || []).map((n) => {
                  const statusTone =
                    n.deliveryStatus === 'delivered'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : n.deliveryStatus === 'submitted'
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : n.deliveryStatus === 'failed'
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : n.deliveryStatus === 'not_configured' || n.deliveryStatus === 'opted_out'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200';
                  return (
                    <tr key={n.id}>
                      <td className="py-2 pr-3 font-mono align-top">#{n.id}</td>
                      <td className="py-2 pr-3 align-top">
                        <p className="font-semibold text-slate-900 dark:text-white">{n.citizenName}</p>
                        {n.recipientMobileMasked && (
                          <p className="text-[10px] font-mono text-slate-500">{n.recipientMobileMasked}</p>
                        )}
                      </td>
                      <td className="py-2 pr-3 align-top">
                        <p className="uppercase font-mono text-[11px] font-semibold">
                          {n.channel} · {n.type}
                        </p>
                        {(n.providerName || n.providerMessageId) && (
                          <p className="text-[10px] font-mono text-slate-500 truncate max-w-[180px]" title={n.providerMessageId || ''}>
                            {[n.providerName?.toUpperCase(), n.providerMessageId].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="py-2 pr-3 align-top">
                        <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${statusTone}`}>
                          {translateStatus(lang, n.deliveryStatus)}
                        </span>
                        {(n.deliveryDetail || n.providerResponse) && (
                          <p
                            className="text-[10px] text-slate-500 mt-0.5 max-w-[240px] truncate"
                            title={n.deliveryDetail || n.providerResponse || ''}
                          >
                            {n.deliveryDetail || n.providerResponse}
                          </p>
                        )}
                      </td>
                      <td className="py-2 pr-3 font-mono align-top">{n.retryCount}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] align-top">{formatIstDateTime(n.createdAt)}</td>
                      <td className="py-2 align-top">
                        {n.deliveryStatus !== 'delivered' ? (
                          <button
                            type="button"
                            onClick={() => handleRetryNotif(n.id)}
                            className="portal-btn inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-400 text-amber-700 dark:text-amber-300 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" /> {tr(lang, 'Retry', 'ಮರುಪ್ರಯತ್ನಿಸಿ')}
                          </button>
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {notifLogs && notifLogs.totalPages > 1 && (
              <div className="flex items-center justify-end gap-2 text-xs pt-2">
                <button
                  type="button"
                  disabled={notifPage <= 1}
                  onClick={() => setNotifPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded border disabled:opacity-40 cursor-pointer"
                >
                  {tr(lang, 'Prev', 'ಹಿಂದಿನ')}
                </button>
                <span className="font-mono">
                  {tr(lang, 'Page', 'ಪುಟ')} {notifLogs.page} / {notifLogs.totalPages}
                </span>
                <button
                  type="button"
                  disabled={notifPage >= notifLogs.totalPages}
                  onClick={() => setNotifPage((p) => p + 1)}
                  className="px-2.5 py-1 rounded border disabled:opacity-40 cursor-pointer"
                >
                  {tr(lang, 'Next', 'ಮುಂದಿನ')}
                </button>
              </div>
            )}
          </section>

          {/* Immutable Paginated Audit Logs */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">
                {tr(lang, 'Immutable Security & Accountability Audit Trail', 'ಬದಲಾಯಿಸಲಾಗದ ಭದ್ರತೆ ಮತ್ತು ಹೊಣೆಗಾರಿಕೆ ಆಡಿಟ್ ದಾಖಲೆ')} ({auditData?.total ?? 0})
              </h3>
              <select
                value={auditRoleFilter}
                onChange={(e) => {
                  setAuditRoleFilter(e.target.value);
                  setAuditPage(1);
                }}
                className="text-xs px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="all">{tr(lang, 'All Roles', 'ಎಲ್ಲಾ ಪಾತ್ರಗಳು')}</option>
                <option value="admin">{tr(lang, 'Admin', 'ಆಡಳಿತಾಧಿಕಾರಿ')}</option>
                <option value="employee">{tr(lang, 'Municipal Officer', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ')}</option>
                <option value="citizen">{tr(lang, 'Citizen', 'ನಾಗರಿಕ')}</option>
              </select>
            </div>
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">{tr(lang, 'Time (IST)', 'ಸಮಯ (IST)')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Actor / Role', 'ಬಳಕೆದಾರ / ಪಾತ್ರ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Action', 'ಕ್ರಿಯೆ')}</th>
                  <th className="py-2 pr-3">{tr(lang, 'Entity', 'ಘಟಕ')}</th>
                  <th className="py-2">{tr(lang, 'Before → After', 'ಮೊದಲು → ನಂತರ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(auditData?.logs || []).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 font-mono text-[11px] whitespace-nowrap">{formatIstDateTime(l.createdAt)}</td>
                    <td className="py-2 pr-3">
                      {l.actorName} <span className="text-slate-400">({l.actorRole})</span>
                    </td>
                    <td className="py-2 pr-3 font-mono font-semibold">{l.action}</td>
                    <td className="py-2 pr-3 font-mono text-[11px]">
                      {l.entityType}#{l.entityId || '—'}
                    </td>
                    <td className="py-2 font-mono text-[11px] max-w-xs truncate">
                      {l.previousValueJson || l.newValueJson
                        ? `${l.previousValueJson || '∅'} → ${l.newValueJson || '∅'}`
                        : tr(lang, 'Recorded', 'ದಾಖಲಾಗಿದೆ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {auditData && auditData.totalPages > 1 && (
              <div className="flex items-center justify-end gap-2 text-xs pt-2">
                <button
                  type="button"
                  disabled={auditPage <= 1}
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded border disabled:opacity-40 cursor-pointer"
                >
                  {tr(lang, 'Prev', 'ಹಿಂದಿನ')}
                </button>
                <span className="font-mono">
                  {tr(lang, 'Page', 'ಪುಟ')} {auditData.page} / {auditData.totalPages}
                </span>
                <button
                  type="button"
                  disabled={auditPage >= auditData.totalPages}
                  onClick={() => setAuditPage((p) => p + 1)}
                  className="px-2.5 py-1 rounded border disabled:opacity-40 cursor-pointer"
                >
                  {tr(lang, 'Next', 'ಮುಂದಿನ')}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
