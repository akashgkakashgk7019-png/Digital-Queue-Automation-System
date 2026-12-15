import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  History,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { tr, translateError, translateStatus } from '../i18n/translations.ts';
import {
  apiFetch,
  downloadAuthorizedDocument,
  fetchAuthorizedDocumentBlobUrl,
  formatIstDateTime,
  reuploadAuthorizedDocument,
} from '../lib/api.ts';
import type { LangCode } from '../types/index.ts';
import { PortalBackButton } from './PortalBackButton.tsx';

interface AdminDocHistoryEntry {
  id: number;
  previousStatus: string;
  newStatus: string;
  actorUserId: number;
  actorName: string;
  remarks: string | null;
  createdAt: string;
}

interface AdminDocumentRow {
  id: number;
  applicationId: number | null;
  applicationNumber: string | null;
  appointmentId: number | null;
  serviceDocumentId: number | null;
  serviceDocumentNameEn: string | null;
  documentCategory: string;
  citizenUserId: number;
  citizenName: string;
  citizenEmail: string;
  citizenMobile: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  imageWidth: number | null;
  imageHeight: number | null;
  fileSha256Short: string | null;
  hasPerceptualHash: boolean;
  autoVerificationStatus: string;
  autoVerificationReason: string | null;
  verificationStatus: string;
  verifiedAt: string | null;
  remarks: string | null;
  createdAt: string;
  fileAvailable?: boolean;
  history: AdminDocHistoryEntry[];
}

function statusPillClass(status: string): string {
  switch (status) {
    case 'verified':
      return 'bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'rejected':
    case 'duplicate_detected':
      return 'bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
    default:
      return 'bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
  }
}

export const AdminDocumentVerificationSection: React.FC<{
  lang: LangCode;
  token: string | null;
}> = ({ lang, token }) => {
  const [docs, setDocs] = useState<AdminDocumentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [expandedHistoryId, setExpandedHistoryId] = useState<number | null>(null);
  const [rejectingDocId, setRejectingDocId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busyDocId, setBusyDocId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ name: string; url: string; contentType: string } | null>(null);

  const loadDocs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (categoryFilter !== 'all') qs.set('category', categoryFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ documents: AdminDocumentRow[] }>(`/api/admin/documents?${qs.toString()}`, {
        token,
      });
      setDocs(res.documents || []);
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: translateError(lang, err, 'Unable to load citizen documents.', 'ನಾಗರಿಕ ದಾಖಲೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, categoryFilter, search]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const handleDecision = async (docId: number, status: 'verified' | 'rejected', remarks?: string) => {
    if (!token) return;
    if (status === 'rejected' && !remarks?.trim()) {
      setFeedback({
        kind: 'err',
        text: tr(lang, 'Please enter a rejection reason before rejecting a document.', 'ದಾಖಲೆಯನ್ನು ತಿರಸ್ಕರಿಸುವ ಮೊದಲು ಕಾರಣವನ್ನು ನಮೂದಿಸಿ.'),
      });
      return;
    }
    setBusyDocId(docId);
    setFeedback(null);
    try {
      await apiFetch(`/api/smart/documents/${docId}/verify`, {
        method: 'PATCH',
        token,
        body: { status, remarks: remarks?.trim() || undefined },
      });
      setRejectingDocId(null);
      setRejectReason('');
      setFeedback({
        kind: 'ok',
        text:
          status === 'verified'
            ? tr(lang, 'Document marked as Verified and recorded in verification history.', 'ದಾಖಲೆಯನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.')
            : tr(lang, 'Document marked as Rejected with reason logged in verification history.', 'ದಾಖಲೆಯನ್ನು ತಿರಸ್ಕರಿಸಲಾಗಿದೆ ಮತ್ತು ಕಾರಣವನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ.'),
      });
      await loadDocs();
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: translateError(lang, err, 'Unable to update document verification status.', 'ದಾಖಲೆ ಪರಿಶೀಲನಾ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handlePreview = async (docId: number, originalName: string) => {
    if (!token) return;
    try {
      const res = await fetchAuthorizedDocumentBlobUrl(docId, token);
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      setPreviewDoc({ name: originalName, url: res.url, contentType: res.contentType });
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: translateError(lang, err, 'Unable to preview document.', 'ದಾಖಲೆಯನ್ನು ಪೂರ್ವವೀಕ್ಷಣೆ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    }
  };

  const handleDownload = async (docId: number, originalName: string) => {
    if (!token) return;
    try {
      await downloadAuthorizedDocument(docId, originalName, token);
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: translateError(lang, err, 'Unable to download document.', 'ದಾಖಲೆಯನ್ನು ಡೌನ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    }
  };

  const handleReupload = async (docId: number, file: File) => {
    if (!token) return;
    setBusyDocId(docId);
    setFeedback(null);
    try {
      await reuploadAuthorizedDocument(docId, file, token);
      setFeedback({
        kind: 'ok',
        text: tr(
          lang,
          'Replacement document uploaded and saved to persistent storage.',
          'ಬದಲಿ ದಾಖಲೆಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಶಾಶ್ವತ ಸಂಗ್ರಹಣೆಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.'
        ),
      });
      await loadDocs();
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: translateError(lang, err, 'Unable to re-upload document.', 'ದಾಖಲೆಯನ್ನು ಮರು-ಅಪ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    } finally {
      setBusyDocId(null);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#0B2545] dark:text-sky-400" />
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {tr(
                lang,
                `Citizen Photo & Document Verification Queue (${docs.length})`,
                `ನಾಗರಿಕ ಫೋಟೋ ಮತ್ತು ದಾಖಲೆ ಪರಿಶೀಲನಾ ಸರತಿ (${docs.length})`
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {tr(
                lang,
                'Inspect citizen registration photos and service application documents with SHA-256 duplicate protection and full verification history.',
                'SHA-256 ನಕಲಿ ತಡೆ ಮತ್ತು ಪೂರ್ಣ ಪರಿಶೀಲನಾ ಇತಿಹಾಸದೊಂದಿಗೆ ನಾಗರಿಕ ನೋಂದಣಿ ಫೋಟೋಗಳು ಮತ್ತು ಅರ್ಜಿ ದಾಖಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(lang, 'Search citizen, file, app #...', 'ನಾಗರಿಕ, ಫೈಲ್, ಅರ್ಜಿ ಹುಡುಕಿ...')}
            className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{tr(lang, 'All Categories', 'ಎಲ್ಲಾ ವಿಭಾಗಗಳು')}</option>
            <option value="citizen_registration_photo">
              {tr(lang, 'Registration Photos', 'ನೋಂದಣಿ ಫೋಟೋಗಳು')}
            </option>
            <option value="application_document">
              {tr(lang, 'Application Documents', 'ಅರ್ಜಿ ದಾಖಲೆಗಳು')}
            </option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{tr(lang, 'All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು')}</option>
            <option value="verified">{translateStatus(lang, 'verified')}</option>
            <option value="pending">{translateStatus(lang, 'pending')}</option>
            <option value="rejected">{translateStatus(lang, 'rejected')}</option>
          </select>
          <button
            type="button"
            onClick={loadDocs}
            disabled={loading}
            className="portal-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0B2545] text-white cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Refresh', 'ರಿಫ್ರೆಶ್')}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 border border-rose-200 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
          }`}
        >
          <span className="flex items-center gap-1.5 font-medium">
            {feedback.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {docs.length === 0 ? (
        <p className="text-xs text-slate-500 py-6 text-center">
          {loading
            ? tr(lang, 'Loading citizen uploaded documents...', 'ನಾಗರಿಕ ದಾಖಲೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...')
            : tr(lang, 'No uploaded documents match the selected filters.', 'ಆಯ್ಕೆ ಮಾಡಿದ ಫಿಲ್ಟರ್‌ಗಳಿಗೆ ಯಾವುದೇ ದಾಖಲೆಗಳಿಲ್ಲ.')}
        </p>
      ) : (
        <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
          {docs.map((doc) => {
            const showHistory = expandedHistoryId === doc.id;
            const isRejecting = rejectingDocId === doc.id;
            return (
              <div
                key={doc.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-[#0B2545] dark:text-sky-400 shrink-0" />
                      <span className="font-bold text-slate-900 dark:text-white truncate max-w-[260px]">
                        {doc.originalName}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusPillClass(doc.verificationStatus)}`}>
                        {translateStatus(lang, doc.verificationStatus)}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-[#0B2545] dark:text-sky-300 text-[10px] font-semibold">
                        {doc.documentCategory === 'citizen_registration_photo'
                          ? tr(lang, 'Registration Photo', 'ನೋಂದಣಿ ಫೋಟೋ')
                          : doc.serviceDocumentNameEn || tr(lang, 'Application Document', 'ಅರ್ಜಿ ದಾಖಲೆ')}
                      </span>
                      {doc.applicationNumber && (
                        <span className="font-mono text-[10.5px] text-slate-600 dark:text-slate-400">
                          {doc.applicationNumber}
                        </span>
                      )}
                      {doc.fileAvailable === false && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-700 text-[10px] font-bold">
                          {tr(lang, 'File Missing on Server — Re-upload Required', 'ಫೈಲ್ ಸರ್ವರ್‌ನಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ — ಮರು-ಅಪ್‌ಲೋಡ್ ಅಗತ್ಯ')}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>
                        <strong>{doc.citizenName}</strong> ({doc.citizenEmail})
                      </span>
                      <span className="font-mono text-[10.5px]">
                        {(doc.sizeBytes / 1024).toFixed(1)} KB
                        {doc.imageWidth && doc.imageHeight ? ` · ${doc.imageWidth}×${doc.imageHeight}px` : ''}
                        {doc.fileSha256Short ? ` · SHA-256: ${doc.fileSha256Short}…` : ''}
                      </span>
                      <span>{formatIstDateTime(doc.createdAt)}</span>
                    </p>
                    {doc.remarks && (
                      <p className="text-[11px] text-slate-700 dark:text-slate-300">
                        <span className="font-semibold">{tr(lang, 'Remarks:', 'ಟಿಪ್ಪಣಿ:')}</span> {doc.remarks}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {doc.fileAvailable === false ? (
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>
                          {busyDocId === doc.id
                            ? tr(lang, 'Uploading...', 'ಅಪ್‌ಲೋಡ್...')
                            : tr(lang, 'Re-upload File', 'ಫೈಲ್ ಮರು-ಅಪ್‌ಲೋಡ್')}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp"
                          className="hidden"
                          disabled={busyDocId === doc.id}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleReupload(doc.id, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePreview(doc.id, doc.originalName)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0E4CA8] dark:text-sky-300 font-semibold text-[11px] hover:bg-blue-50 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>{tr(lang, 'Preview', 'ನೋಡಿ')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(doc.id, doc.originalName)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold text-[11px] hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>{tr(lang, 'Download', 'ಡೌನ್‌ಲೋಡ್')}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={busyDocId === doc.id}
                      onClick={() => handleDecision(doc.id, 'verified', 'Verified by Administrator')}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                    >
                      {tr(lang, 'Verify', 'ಪರಿಶೀಲಿಸಿ')}
                    </button>
                    <button
                      type="button"
                      disabled={busyDocId === doc.id}
                      onClick={() => {
                        setRejectingDocId(isRejecting ? null : doc.id);
                        setRejectReason(doc.remarks || '');
                      }}
                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                    >
                      {tr(lang, 'Reject', 'ತಿರಸ್ಕರಿಸಿ')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryId(showHistory ? null : doc.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold text-[11px] hover:bg-slate-100 cursor-pointer"
                    >
                      <History className="w-3 h-3" />
                      <span>
                        {tr(lang, 'History', 'ಇತಿಹಾಸ')} ({doc.history.length})
                      </span>
                    </button>
                  </div>
                </div>

                {isRejecting && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder={tr(
                        lang,
                        'Enter rejection reason (required — e.g. blurred photo, mismatched document)...',
                        'ತಿರಸ್ಕರಣೆಯ ಕಾರಣ ನಮೂದಿಸಿ (ಕಡ್ಡಾಯ)...'
                      )}
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      disabled={busyDocId === doc.id || !rejectReason.trim()}
                      onClick={() => handleDecision(doc.id, 'rejected', rejectReason)}
                      className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs disabled:opacity-50 cursor-pointer"
                    >
                      {tr(lang, 'Confirm Reject', 'ತಿರಸ್ಕರಣೆ ದೃಢೀಕರಿಸಿ')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRejectingDocId(null);
                        setRejectReason('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      {tr(lang, 'Cancel', 'ರದ್ದು')}
                    </button>
                  </div>
                )}

                {showHistory && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      {tr(lang, 'Verification History', 'ಪರಿಶೀಲನಾ ಇತಿಹಾಸ')}
                    </p>
                    {doc.history.length === 0 ? (
                      <p className="text-[11px] text-slate-500">
                        {tr(lang, 'No verification events recorded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಪರಿಶೀಲನಾ ದಾಖಲೆಗಳಿಲ್ಲ.')}
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {doc.history.map((h) => (
                          <li
                            key={h.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800"
                          >
                            <div>
                              <span className="font-semibold text-slate-800 dark:text-slate-100">{h.actorName}</span>
                              <span className="mx-1.5 text-slate-400">·</span>
                              <span className="font-mono text-slate-500">{translateStatus(lang, h.previousStatus)}</span>
                              <span className="mx-1 text-slate-400">→</span>
                              <span className="font-bold text-slate-900 dark:text-white">
                                {translateStatus(lang, h.newStatus)}
                              </span>
                              {h.remarks && <span className="ml-2 text-slate-600 dark:text-slate-300">— {h.remarks}</span>}
                            </div>
                            <span className="text-[10.5px] text-slate-500 font-mono">{formatIstDateTime(h.createdAt)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 max-w-3xl w-full overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <PortalBackButton
                  lang={lang}
                  onClick={() => {
                    URL.revokeObjectURL(previewDoc.url);
                    setPreviewDoc(null);
                  }}
                  size="sm"
                />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{previewDoc.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewDoc.url);
                  setPreviewDoc(null);
                }}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label={tr(lang, 'Close', 'ಮುಚ್ಚಿ')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950">
              {previewDoc.contentType.startsWith('image/') ? (
                <img src={previewDoc.url} alt={previewDoc.name} className="max-h-[68vh] rounded-lg object-contain" />
              ) : (
                <iframe src={previewDoc.url} title={previewDoc.name} className="w-full h-[68vh] rounded-lg border-0 bg-white" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
