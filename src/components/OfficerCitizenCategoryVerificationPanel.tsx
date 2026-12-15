import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { tr, translateError, translateStatus } from '../i18n/translations.ts';
import { apiFetch, downloadAuthorizedDocument, formatIstDateTime } from '../lib/api.ts';

interface OfficerCategoryRequest {
  id: number;
  citizenUserId: number;
  citizenName: string;
  citizenEmail: string;
  categoryId: number;
  categoryCode: string;
  categoryNameEn: string;
  categoryNameKn: string;
  priorityLevel: string;
  priorityScore: number;
  minAge: number | null;
  requiresDocument: boolean;
  status: string;
  declaredAge: number | null;
  privateNote: string | null;
  supportingDocumentId: number | null;
  supportingDocumentName: string | null;
  supportingDocumentStatus: string | null;
  officeId: number | null;
  officeNameEn: string | null;
  officeNameKn: string | null;
  departmentId: number | null;
  departmentNameEn: string | null;
  departmentNameKn: string | null;
  changeRequested: boolean;
  changeRequestReason: string | null;
  reviewedByName: string | null;
  reviewedByRole: string | null;
  reviewRemarks: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface OfficerCategoryHistoryItem {
  id: number;
  selectionId: number;
  citizenName: string;
  categoryNameEn: string;
  categoryNameKn: string;
  action: string;
  previousStatus: string | null;
  newStatus: string;
  actorName: string;
  actorRole: string;
  remarks: string | null;
  createdAt: string;
}

interface OfficerCategoryResponse {
  counts: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
  };
  requests: OfficerCategoryRequest[];
  history: OfficerCategoryHistoryItem[];
}

function statusPillClass(status: string): string {
  if (status === 'approved') {
    return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
  }
  if (status === 'rejected') {
    return 'bg-rose-100 text-rose-800 border border-rose-200';
  }
  return 'bg-amber-100 text-amber-800 border border-amber-200';
}

function priorityLevelLabel(lang: 'en' | 'kn', level: string): string {
  switch (level) {
    case 'priority_highest':
      return tr(lang, 'Highest Priority', 'ಅತ್ಯುನ್ನತ ಆದ್ಯತೆ');
    case 'priority_high':
      return tr(lang, 'High Priority', 'ಉನ್ನತ ಆದ್ಯತೆ');
    case 'priority_medium':
      return tr(lang, 'Priority Assistance', 'ಆದ್ಯತಾ ಸಹಾಯ');
    default:
      return tr(lang, 'Standard Queue', 'ಸಾಮಾನ್ಯ ಸರತಿ');
  }
}

export const OfficerCitizenCategoryVerificationPanel: React.FC<{
  token: string;
  lang: 'en' | 'kn';
  onPreviewDocument?: (docId: number, originalName: string) => void;
  onChanged?: () => void;
}> = ({ token, lang, onPreviewDocument, onChanged }) => {
  const [data, setData] = useState<OfficerCategoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [search, setSearch] = useState('');
  const [remarksMap, setRemarksMap] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const qs = params.toString();
      const res = await apiFetch<OfficerCategoryResponse>(
        `/api/employee/citizen-category-requests${qs ? `?${qs}` : ''}`,
        { token }
      );
      setData(res);
      setError(null);
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to load citizen priority category verification requests.',
          'ನಾಗರಿಕರ ಆದ್ಯತಾ ವರ್ಗ ಪರಿಶೀಲನೆ ವಿನಂತಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, search, lang]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const handleReview = async (reqItem: OfficerCategoryRequest, decision: 'approved' | 'rejected') => {
    const remarks = (remarksMap[reqItem.id] || '').trim();
    if (decision === 'rejected' && !remarks) {
      setError(
        tr(
          lang,
          'Please enter a clear rejection reason before rejecting this category request.',
          'ಈ ವರ್ಗ ವಿನಂತಿಯನ್ನು ತಿರಸ್ಕರಿಸುವ ಮೊದಲು ಸ್ಪಷ್ಟ ತಿರಸ್ಕಾರ ಕಾರಣವನ್ನು ನಮೂದಿಸಿ.'
        )
      );
      return;
    }

    setBusyId(reqItem.id);
    setError(null);
    setBanner(null);
    try {
      await apiFetch(`/api/employee/citizen-category-requests/${reqItem.id}/review`, {
        method: 'PATCH',
        token,
        body: {
          decision,
          reviewRemarks: remarks || undefined,
        },
      });
      setRemarksMap((prev) => {
        const next = { ...prev };
        delete next[reqItem.id];
        return next;
      });
      setBanner(
        decision === 'approved'
          ? tr(
              lang,
              `Approved "${reqItem.categoryNameEn}" for ${reqItem.citizenName}. Queue priority updated and citizen notified.`,
              `${reqItem.citizenName} ಅವರಿಗೆ "${reqItem.categoryNameKn}" ಅನುಮೋದಿಸಲಾಗಿದೆ. ಸರತಿ ಆದ್ಯತೆ ನವೀಕರಿಸಿ ನಾಗರಿಕರಿಗೆ ತಿಳಿಸಲಾಗಿದೆ.`
            )
          : tr(
              lang,
              `Rejected "${reqItem.categoryNameEn}" for ${reqItem.citizenName}. Reason logged and citizen notified.`,
              `${reqItem.citizenName} ಅವರಿಗೆ "${reqItem.categoryNameKn}" ತಿರಸ್ಕರಿಸಲಾಗಿದೆ. ಕಾರಣ ದಾಖಲಿಸಿ ನಾಗರಿಕರಿಗೆ ತಿಳಿಸಲಾಗಿದೆ.`
            )
      );
      await loadRequests();
      onChanged?.();
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to save category verification decision.',
          'ವರ್ಗ ಪರಿಶೀಲನೆ ನಿರ್ಧಾರವನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadDoc = async (docId: number, originalName: string) => {
    setError(null);
    try {
      await downloadAuthorizedDocument(docId, originalName, token);
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to download supporting document.',
          'ಪೂರಕ ದಾಖಲೆಯನ್ನು ಡೌನ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    }
  };

  const counts = data?.counts || { total: 0, pending: 0, approved: 0, rejected: 0 };
  const requests = data?.requests || [];
  const history = data?.history || [];

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_14px_rgba(12,42,99,0.07)] overflow-hidden">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#082B60] to-[#1355B8] px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <UserCheck className="w-5 h-5 text-[#FFC928] shrink-0" />
          <div>
            <h3 className="text-sm sm:text-base font-bold">
              {tr(
                lang,
                'Citizen Queue Category Verification (Office & Department Scoped)',
                'ನಾಗರಿಕ ಸರತಿ ವರ್ಗ ಪರಿಶೀಲನೆ (ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆ ವ್ಯಾಪ್ತಿ)'
              )}
            </h3>
            <p className="text-[11px] text-blue-100">
              {tr(
                lang,
                'Verify Senior Citizen, Disability, Pregnancy, or Special Assistance requests within your assigned municipal office and departments. Separate from Reward Points.',
                'ನಿಮ್ಮ ನಿಯೋಜಿತ ಪೌರ ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಗಳ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ಹಿರಿಯ ನಾಗರಿಕರು, ಅಂಗವೈಕಲ್ಯ, ಗರ್ಭಿಣಿಯರು ಅಥವಾ ವಿಶೇಷ ಸಹಾಯ ವಿನಂತಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ. ಬಹುಮಾನ ಅಂಕಗಳಿಂದ ಪ್ರತ್ಯೇಕವಾಗಿದೆ.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {showHistory
                ? tr(lang, 'Hide History', 'ಇತಿಹಾಸ ಮರೆಮಾಡಿ')
                : tr(lang, `History (${history.length})`, `ಇತಿಹಾಸ (${history.length})`)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void loadRequests()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Refresh', 'ರಿಫ್ರೆಶ್')}</span>
          </button>
        </div>
      </div>

      {/* Privacy Notice + Status Filter Bar */}
      <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: tr(lang, `All (${counts.total})`, `ಎಲ್ಲಾ (${counts.total})`) },
              {
                id: 'pending',
                label: tr(lang, `Pending (${counts.pending})`, `ಬಾಕಿ (${counts.pending})`),
              },
              {
                id: 'approved',
                label: tr(lang, `Approved (${counts.approved})`, `ಅನುಮೋದಿತ (${counts.approved})`),
              },
              {
                id: 'rejected',
                label: tr(lang, `Rejected (${counts.rejected})`, `ತಿರಸ್ಕೃತ (${counts.rejected})`),
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#082B60] text-white border-[#082B60]'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(lang, 'Search citizen or category...', 'ನಾಗರಿಕ ಅಥವಾ ವರ್ಗ ಹುಡುಕಿ...')}
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
          />
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Strict Confidentiality Banner */}
        <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-blue-50/80 border border-blue-200 text-xs text-[#082B60]">
          <Lock className="w-4 h-4 text-[#1355B8] shrink-0 mt-0.5" />
          <p>
            <strong>{tr(lang, 'Confidential Verification:', 'ಗೌಪ್ಯ ಪರಿಶೀಲನೆ:')}</strong>{' '}
            {tr(
              lang,
              'Medical, disability, pregnancy, and personal assistance notes are visible only to authorized officers for verification and never appear on public waiting-hall screens or ESP32 OLED displays.',
              'ವೈದ್ಯಕೀಯ, ಅಂಗವೈಕಲ್ಯ, ಗರ್ಭಧಾರಣೆ ಮತ್ತು ವಿಶೇಷ ಸಹಾಯದ ವಿವರಗಳು ಪರಿಶೀಲನೆಗಾಗಿ ಅಧಿಕೃತ ಅಧಿಕಾರಿಗಳಿಗೆ ಮಾತ್ರ ಗೋಚರಿಸುತ್ತವೆ; ಸಾರ್ವಜನಿಕ ನಿರೀಕ್ಷಣಾ ಪರದೆ ಅಥವಾ ESP32 OLED ನಲ್ಲಿ ಎಂದಿಗೂ ಪ್ರದರ್ಶಿಸಲಾಗುವುದಿಲ್ಲ.'
            )}
          </p>
        </div>

        {banner && (
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {banner}
            </span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-emerald-700 hover:underline font-bold cursor-pointer"
            >
              {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
            </button>
          </div>
        )}

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-rose-700 hover:underline font-bold cursor-pointer"
            >
              {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
            </button>
          </div>
        )}

        {/* Requests List */}
        {loading && !data ? (
          <div className="py-8 text-center text-xs text-slate-500">
            {tr(lang, 'Loading citizen category requests...', 'ನಾಗರಿಕ ವರ್ಗ ವಿನಂತಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...')}
          </div>
        ) : requests.length === 0 ? (
          <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60">
            <ShieldCheck className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-600">
              {tr(
                lang,
                'No citizen priority category verification requests in your assigned municipal office and department scope.',
                'ನಿಮ್ಮ ನಿಯೋಜಿತ ಪೌರ ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ಯಾವುದೇ ನಾಗರಿಕ ಆದ್ಯತಾ ವರ್ಗ ಪರಿಶೀಲನೆ ವಿನಂತಿಗಳಿಲ್ಲ.'
              )}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {requests.map((reqItem) => {
              const catLabel =
                lang === 'kn' && reqItem.categoryNameKn
                  ? reqItem.categoryNameKn
                  : reqItem.categoryNameEn;
              const secondaryCatLabel =
                lang === 'kn' ? reqItem.categoryNameEn : reqItem.categoryNameKn;
              const isBusy = busyId === reqItem.id;

              return (
                <div key={reqItem.id} className="p-4 bg-white hover:bg-slate-50/50 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[#082B60]">
                          {reqItem.citizenName}
                        </span>
                        <span className="text-[11px] text-slate-500">{reqItem.citizenEmail}</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${statusPillClass(
                            reqItem.status
                          )}`}
                        >
                          {translateStatus(lang, reqItem.status)}
                        </span>
                        {reqItem.changeRequested && (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-800">
                            {tr(lang, 'Change / Re-verification Request', 'ಬದಲಾವಣೆ / ಮರುಪರಿಶೀಲನೆ ವಿನಂತಿ')}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2.5 py-0.5 rounded-md bg-[#EAF3FF] border border-blue-200 font-bold text-[#082B60]">
                          {catLabel}
                          {secondaryCatLabel ? (
                            <span className="font-normal text-slate-600"> · {secondaryCatLabel}</span>
                          ) : null}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900">
                          {priorityLevelLabel(lang, reqItem.priorityLevel)} (
                          {tr(lang, 'Score', 'ಅಂಕ')}: {reqItem.priorityScore})
                        </span>
                        {reqItem.declaredAge !== null && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">
                            {tr(lang, 'Declared Age:', 'ಘೋಷಿತ ವಯಸ್ಸು:')} {reqItem.declaredAge}
                            {reqItem.minAge ? ` (${tr(lang, 'Min', 'ಕನಿಷ್ಠ')} ${reqItem.minAge}+)` : ''}
                          </span>
                        )}
                      </div>

                      {(reqItem.officeNameEn || reqItem.departmentNameEn) && (
                        <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {lang === 'kn' && reqItem.officeNameKn
                              ? reqItem.officeNameKn
                              : reqItem.officeNameEn || tr(lang, 'Assigned Municipal Office', 'ನಿಯೋಜಿತ ಪೌರ ಕಚೇರಿ')}
                          </span>
                          {reqItem.departmentNameEn && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-slate-700">
                                {lang === 'kn' && reqItem.departmentNameKn
                                  ? reqItem.departmentNameKn
                                  : reqItem.departmentNameEn}
                              </span>
                            </>
                          )}
                        </p>
                      )}
                    </div>

                    <div className="text-right text-[11px] text-slate-500 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{formatIstDateTime(reqItem.updatedAt)}</span>
                    </div>
                  </div>

                  {/* Confidential Citizen Note & Change Reason */}
                  {(reqItem.privateNote || reqItem.changeRequestReason) && (
                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs space-y-1">
                      {reqItem.privateNote && (
                        <p className="text-slate-700">
                          <strong className="text-[#082B60]">
                            {tr(lang, 'Confidential Citizen Note:', 'ಗೌಪ್ಯ ನಾಗರಿಕ ಟಿಪ್ಪಣಿ:')}
                          </strong>{' '}
                          {reqItem.privateNote}
                        </p>
                      )}
                      {reqItem.changeRequestReason && (
                        <p className="text-indigo-900">
                          <strong>
                            {tr(lang, 'Change Request Reason:', 'ಬದಲಾವಣೆ ವಿನಂತಿ ಕಾರಣ:')}
                          </strong>{' '}
                          {reqItem.changeRequestReason}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Supporting Document Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F4F8FF] border border-[#D8E5FA] px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[#1355B8] shrink-0" />
                      {reqItem.supportingDocumentId && reqItem.supportingDocumentName ? (
                        <span className="truncate font-semibold text-[#082B60]">
                          {reqItem.supportingDocumentName}
                          {reqItem.supportingDocumentStatus && (
                            <span className="ml-2 text-[11px] font-normal text-slate-600">
                              ({translateStatus(lang, reqItem.supportingDocumentStatus)})
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-600">
                          {reqItem.requiresDocument
                            ? tr(
                                lang,
                                'No supporting document attached (proof required — verify physically at counter or request upload).',
                                'ಪೂರಕ ದಾಖಲೆ ಲಗತ್ತಿಸಲಾಗಿಲ್ಲ (ಪುರಾವೆ ಅಗತ್ಯ — ಕೌಂಟರ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ ಅಥವಾ ಅಪ್‌ಲೋಡ್ ಕೋರಿ).'
                              )
                            : tr(lang, 'No supporting document attached.', 'ಯಾವುದೇ ಪೂರಕ ದಾಖಲೆ ಲಗತ್ತಿಸಲಾಗಿಲ್ಲ.')}
                        </span>
                      )}
                    </div>

                    {reqItem.supportingDocumentId && reqItem.supportingDocumentName && (
                      <div className="flex items-center gap-2 shrink-0">
                        {onPreviewDocument && (
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewDocument(
                                reqItem.supportingDocumentId!,
                                reqItem.supportingDocumentName!
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-blue-200 text-[#082B60] hover:bg-blue-50 text-[11px] font-bold cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{tr(lang, 'Preview', 'ಪೂರ್ವವೀಕ್ಷಣೆ')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadDoc(
                              reqItem.supportingDocumentId!,
                              reqItem.supportingDocumentName!
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 text-[11px] font-bold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'Download', 'ಡೌನ್‌ಲೋಡ್')}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Previous Review Info */}
                  {reqItem.reviewedByName && (
                    <p className="text-[11px] text-slate-600">
                      {tr(lang, 'Last reviewed by', 'ಕೊನೆಯ ಪರಿಶೀಲನೆ:')}{' '}
                      <strong>{reqItem.reviewedByName}</strong>
                      {reqItem.reviewedAt ? ` · ${formatIstDateTime(reqItem.reviewedAt)}` : ''}
                      {reqItem.reviewRemarks ? ` — "${reqItem.reviewRemarks}"` : ''}
                    </p>
                  )}

                  {/* Officer Action Controls */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={remarksMap[reqItem.id] || ''}
                      onChange={(e) =>
                        setRemarksMap((prev) => ({ ...prev, [reqItem.id]: e.target.value }))
                      }
                      placeholder={tr(
                        lang,
                        'Verification remarks (mandatory for rejection)...',
                        'ಪರಿಶೀಲನಾ ಟಿಪ್ಪಣಿ (ತಿರಸ್ಕರಣೆಗೆ ಕಡ್ಡಾಯ)...'
                      )}
                      className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReview(reqItem, 'approved')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {reqItem.status === 'approved'
                            ? tr(lang, 'Re-Approve', 'ಮರು-ಅನುಮೋದಿಸಿ')
                            : tr(lang, 'Approve Priority', 'ಆದ್ಯತೆ ಅನುಮೋದಿಸಿ')}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReview(reqItem, 'rejected')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-rose-700 hover:bg-rose-800 text-white disabled:opacity-60 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'Reject', 'ತಿರಸ್ಕರಿಸಿ')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Verification History Drawer */}
        {showHistory && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <h4 className="text-xs font-extrabold text-[#082B60] flex items-center gap-1.5">
              <History className="w-4 h-4 text-[#1355B8]" />
              {tr(lang, 'Category Verification Audit History', 'ವರ್ಗ ಪರಿಶೀಲನೆ ಆಡಿಟ್ ಇತಿಹಾಸ')}
            </h4>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500">
                {tr(lang, 'No verification history recorded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಪರಿಶೀಲನಾ ಇತಿಹಾಸ ದಾಖಲಾಗಿಲ್ಲ.')}
              </p>
            ) : (
              <div className="divide-y divide-slate-200 bg-white rounded-lg border border-slate-200 max-h-64 overflow-y-auto">
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold text-[#082B60]">{h.citizenName}</span>
                      <span className="text-slate-500"> · </span>
                      <span className="font-semibold">
                        {lang === 'kn' && h.categoryNameKn ? h.categoryNameKn : h.categoryNameEn}
                      </span>
                      <span className="text-slate-500"> · </span>
                      <span>
                        {h.previousStatus ? `${translateStatus(lang, h.previousStatus)} → ` : ''}
                        <strong>{translateStatus(lang, h.newStatus)}</strong>
                      </span>
                      <span className="text-slate-500"> · {h.actorName}</span>
                      {h.remarks ? <span className="text-slate-600"> — {h.remarks}</span> : null}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      {formatIstDateTime(h.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
