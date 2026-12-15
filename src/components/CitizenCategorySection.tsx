import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileCheck2,
  History,
  Info,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { localizedName, tr, translateError, translateStatus } from '../i18n/translations.ts';
import { apiFetch, formatIstDateTime, uploadFormDataWithProgress } from '../lib/api.ts';

interface EnabledCategoryItem {
  id: number;
  code: string;
  nameEn: string;
  nameKn: string;
  descriptionEn: string;
  descriptionKn: string;
  eligibilityRequirementsEn: string;
  eligibilityRequirementsKn: string;
  priorityLevel: string;
  priorityScore: number;
  minAge: number | null;
  requiresDocument: boolean;
  requiresVerification: boolean;
  allowMultiple: boolean;
  displayOrder: number;
}

interface CitizenCategorySelectionItem {
  id: number;
  categoryId: number;
  categoryCode: string;
  categoryNameEn: string;
  categoryNameKn: string;
  priorityLevel: string;
  priorityScore: number;
  minAge: number | null;
  requiresDocument: boolean;
  requiresVerification: boolean;
  isEnabled: boolean;
  status: 'approved' | 'pending' | 'rejected';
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

interface CitizenCategoryPortalResponse {
  categories: EnabledCategoryItem[];
  selections: CitizenCategorySelectionItem[];
  approvedPriority: {
    effectiveScore: number;
    primaryCategoryCode: string | null;
    primaryCategoryNameEn: string | null;
    primaryCategoryNameKn: string | null;
    approvedCategories: Array<{
      selectionId: number;
      categoryId: number;
      code: string;
      nameEn: string;
      nameKn: string;
      priorityLevel: string;
      priorityScore: number;
    }>;
  };
  suggestedScope: { officeId: number; departmentId: number } | null;
  availableDocuments: Array<{
    id: number;
    originalName: string;
    verificationStatus: string;
    createdAt: string;
  }>;
  history: Array<{
    id: number;
    selectionId: number;
    categoryId: number;
    categoryNameEn: string;
    categoryNameKn: string;
    action: string;
    previousStatus: string | null;
    newStatus: string;
    actorRole: string;
    remarks: string | null;
    createdAt: string;
  }>;
}

export const CitizenCategorySection: React.FC<{
  lang: 'en' | 'kn';
  token: string | null;
  onUpdated?: () => void;
}> = ({ lang, token, onUpdated }) => {
  const { referenceData } = useAuth();
  const [data, setData] = useState<CitizenCategoryPortalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Selection form state
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [declaredAge, setDeclaredAge] = useState('');
  const [privateNote, setPrivateNote] = useState('');
  const [supportingDocumentId, setSupportingDocumentId] = useState<string>('');
  const [officeId, setOfficeId] = useState<string>('');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [isChangeRequest, setIsChangeRequest] = useState(false);
  const [changeRequestReason, setChangeRequestReason] = useState('');

  const syncFormFromState = useCallback((res: CitizenCategoryPortalResponse) => {
    const activeIds = res.selections.map((s) => s.categoryId);
    if (activeIds.length > 0) {
      setSelectedIds(activeIds);
    } else {
      const general = res.categories.find((c) => c.code === 'general_citizen');
      setSelectedIds(general ? [general.id] : []);
    }
    const firstWithAge = res.selections.find((s) => s.declaredAge !== null);
    setDeclaredAge(firstWithAge?.declaredAge ? String(firstWithAge.declaredAge) : '');
    const firstWithNote = res.selections.find((s) => s.privateNote);
    setPrivateNote(firstWithNote?.privateNote || '');
    const firstWithDoc = res.selections.find((s) => s.supportingDocumentId);
    setSupportingDocumentId(firstWithDoc?.supportingDocumentId ? String(firstWithDoc.supportingDocumentId) : '');
    const firstWithOffice = res.selections.find((s) => s.officeId);
    setOfficeId(
      firstWithOffice?.officeId
        ? String(firstWithOffice.officeId)
        : res.suggestedScope?.officeId
        ? String(res.suggestedScope.officeId)
        : ''
    );
    const firstWithDept = res.selections.find((s) => s.departmentId);
    setDepartmentId(
      firstWithDept?.departmentId
        ? String(firstWithDept.departmentId)
        : res.suggestedScope?.departmentId
        ? String(res.suggestedScope.departmentId)
        : ''
    );
  }, []);

  const loadCategories = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<CitizenCategoryPortalResponse>('/api/citizen/categories', { token });
      setData(res);
      syncFormFromState(res);
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to load Citizen Categories.',
          'ನಾಗರಿಕರ ವರ್ಗಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [token, lang, syncFormFromState]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const categories = useMemo(() => data?.categories || [], [data]);
  const selectedCategoryObjs = useMemo(
    () => categories.filter((c) => selectedIds.includes(c.id)),
    [categories, selectedIds]
  );

  const needsVerification = selectedCategoryObjs.some((c) => c.requiresVerification);
  const needsDocument = selectedCategoryObjs.some((c) => c.requiresDocument);
  const requiredMinAge = useMemo(() => {
    const ages = selectedCategoryObjs
      .map((c) => c.minAge)
      .filter((a): a is number => typeof a === 'number' && a > 0);
    return ages.length > 0 ? Math.max(...ages) : null;
  }, [selectedCategoryObjs]);

  const toggleCategory = (cat: EnabledCategoryItem) => {
    setError(null);
    setSuccessMsg(null);
    setSelectedIds((prev) => {
      const exists = prev.includes(cat.id);
      if (cat.code === 'general_citizen' || !cat.allowMultiple) {
        return exists ? prev : [cat.id];
      }
      const generalCat = categories.find((c) => c.code === 'general_citizen');
      const withoutGeneral = generalCat ? prev.filter((id) => id !== generalCat.id) : prev;
      if (exists) {
        const next = withoutGeneral.filter((id) => id !== cat.id);
        return next.length > 0 ? next : generalCat ? [generalCat.id] : [];
      }
      return [...withoutGeneral, cat.id];
    });
  };

  const handleUploadSupportingDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setUploadingDoc(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('document', file);
      const uploaded = await uploadFormDataWithProgress<{
        document: { id: number; originalName: string; verificationStatus: string };
      }>('/api/citizen/documents/upload', fd, token);

      if (uploaded?.document?.id) {
        setSupportingDocumentId(String(uploaded.document.id));
        setData((prev) =>
          prev
            ? {
                ...prev,
                availableDocuments: [
                  {
                    id: uploaded.document.id,
                    originalName: uploaded.document.originalName,
                    verificationStatus: uploaded.document.verificationStatus,
                    createdAt: new Date().toISOString(),
                  },
                  ...prev.availableDocuments,
                ],
              }
            : prev
        );
        setSuccessMsg(
          tr(
            lang,
            `Uploaded supporting document "${uploaded.document.originalName}". Click Save Category Selection to attach it.`,
            `"${uploaded.document.originalName}" ಪೂರಕ ದಾಖಲೆಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಲಾಗಿದೆ. ಇದನ್ನು ಲಗತ್ತಿಸಲು ವರ್ಗ ಆಯ್ಕೆ ಉಳಿಸಿ ಕ್ಲಿಕ್ ಮಾಡಿ.`
          )
        );
      }
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to upload supporting document. Please upload a clear JPG, PNG, or PDF file.',
          'ಪೂರಕ ದಾಖಲೆಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟ JPG, PNG ಅಥವಾ PDF ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.'
        )
      );
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<CitizenCategoryPortalResponse>('/api/citizen/categories', {
        method: 'PUT',
        token,
        body: {
          categoryIds: selectedIds,
          declaredAge: declaredAge.trim() ? Number(declaredAge) : null,
          privateNote: privateNote.trim() || null,
          supportingDocumentId: supportingDocumentId ? Number(supportingDocumentId) : null,
          officeId: officeId ? Number(officeId) : null,
          departmentId: departmentId ? Number(departmentId) : null,
          isChangeRequest,
          changeRequestReason: isChangeRequest ? changeRequestReason.trim() || null : null,
        },
      });
      setData(res);
      syncFormFromState(res);
      setIsChangeRequest(false);
      setChangeRequestReason('');
      setSuccessMsg(
        needsVerification
          ? tr(
              lang,
              'Your Citizen Category selection has been saved. Special queue priority will activate automatically once verified and approved by the assigned Municipal Officer.',
              'ನಿಮ್ಮ ನಾಗರಿಕರ ವರ್ಗದ ಆಯ್ಕೆಯನ್ನು ಉಳಿಸಲಾಗಿದೆ. ನಿಯೋಜಿತ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸಿದ ನಂತರ ವಿಶೇಷ ಸರತಿ ಆದ್ಯತೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅನ್ವಯಿಸುತ್ತದೆ.'
            )
          : tr(
              lang,
              'Your Citizen Category selection has been saved to your profile.',
              'ನಿಮ್ಮ ನಾಗರಿಕರ ವರ್ಗದ ಆಯ್ಕೆಯನ್ನು ನಿಮ್ಮ ಪ್ರೊಫೈಲ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.'
            )
      );
      onUpdated?.();
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to save Citizen Category selection.',
          'ನಾಗರಿಕರ ವರ್ಗದ ಆಯ್ಕೆಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const officesList = referenceData?.offices || [];
  const departmentsList = referenceData?.departments || [];
  const existingSelections = data?.selections || [];
  const hasExistingSelection = existingSelections.length > 0;
  const approvedPriority = data?.approvedPriority;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#0B47A1] text-white rounded-2xl p-5 shadow-md">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#FFC928]">
              <UserCheck className="w-4 h-4" />
              <span>{tr(lang, 'Citizen Profile · Queue Eligibility', 'ನಾಗರಿಕ ಪ್ರೊಫೈಲ್ · ಸರತಿ ಅರ್ಹತೆ')}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              {tr(lang, 'Citizen Category', 'ನಾಗರಿಕರ ವರ್ಗ')}
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/95 max-w-3xl">
              {tr(
                lang,
                'Select the citizen queue category (or multiple applicable categories) that best describes your service needs. Only Administrator-enabled categories are listed below.',
                'ನಿಮ್ಮ ಸೇವಾ ಅಗತ್ಯಗಳಿಗೆ ಅನ್ವಯಿಸುವ ನಾಗರಿಕರ ವರ್ಗವನ್ನು (ಅಥವಾ ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ಸೂಕ್ತ ವರ್ಗಗಳನ್ನು) ಆಯ್ಕೆ ಮಾಡಿ. ಆಡಳಿತಾಧಿಕಾರಿ ಸಕ್ರಿಯಗೊಳಿಸಿದ ವರ್ಗಗಳನ್ನು ಮಾತ್ರ ಕೆಳಗೆ ತೋರಿಸಲಾಗಿದೆ.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={loadCategories}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-bold border border-white/20 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Refresh', 'ರಿಫ್ರೆಶ್')}</span>
          </button>
        </div>

        {/* Privacy Assurance Strip */}
        <div className="mt-4 pt-3 border-t border-white/15 flex flex-wrap items-center gap-4 text-[11.5px] text-blue-100">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Lock className="w-3.5 h-3.5 text-[#FFC928] shrink-0" />
            {tr(
              lang,
              'Your personal, age, medical, and disability information is strictly private and is NEVER displayed on public queue screens or ESP32 OLED boards.',
              'ನಿಮ್ಮ ವೈಯಕ್ತಿಕ, ವಯಸ್ಸು, ವೈದ್ಯಕೀಯ ಮತ್ತು ಅಂಗವೈಕಲ್ಯ ಮಾಹಿತಿಯನ್ನು ಸಂಪೂರ್ಣ ಗೌಪ್ಯವಾಗಿ ಇಡಲಾಗುತ್ತದೆ ಮತ್ತು ಸಾರ್ವಜನಿಕ ಪರದೆಗಳು ಅಥವಾ ESP32 OLED ನಲ್ಲಿ ಎಂದಿಗೂ ತೋರಿಸಲಾಗುವುದಿಲ್ಲ.'
            )}
          </span>
        </div>
      </div>

      {/* Feedback Alerts */}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Current Verification & Queue Priority Status Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs space-y-2.5">
          <h2 className="text-sm font-extrabold text-[#06265B] dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0756C8]" />
            <span>{tr(lang, 'Current Category & Verification Status', 'ಪ್ರಸ್ತುತ ವರ್ಗ ಮತ್ತು ಪರಿಶೀಲನೆ ಸ್ಥಿತಿ')}</span>
          </h2>
          {existingSelections.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tr(
                lang,
                'No category saved yet. You are currently served under General Citizen standard queue fairness.',
                'ಇನ್ನೂ ಯಾವುದೇ ವರ್ಗವನ್ನು ಉಳಿಸಲಾಗಿಲ್ಲ. ಪ್ರಸ್ತುತ ನೀವು ಸಾಮಾನ್ಯ ನಾಗರಿಕರ ಸರತಿ ಕ್ರಮದಲ್ಲಿದ್ದೀರಿ.'
              )}
            </p>
          ) : (
            <div className="space-y-2">
              {existingSelections.map((sel) => (
                <div
                  key={sel.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#06265B] dark:text-white">
                      {lang === 'kn' ? sel.categoryNameKn : sel.categoryNameEn}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                        sel.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : sel.status === 'rejected'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {sel.status === 'approved' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : sel.status === 'rejected' ? (
                        <XCircle className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      {translateStatus(lang, sel.status)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {sel.status === 'pending'
                      ? tr(
                          lang,
                          'Pending official verification by Municipal Officer. Priority will apply only after approval.',
                          'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ. ಅನುಮೋದನೆಯ ನಂತರ ಮಾತ್ರ ಆದ್ಯತೆ ಅನ್ವಯಿಸುತ್ತದೆ.'
                        )
                      : sel.status === 'approved'
                      ? sel.priorityScore > 0
                        ? tr(
                            lang,
                            'Verified & approved. Special queue priority is active for your municipal tokens.',
                            'ಪರಿಶೀಲಿತ ಮತ್ತು ಅನುಮೋದಿತ. ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಟೋಕನ್‌ಗಳಿಗೆ ವಿಶೇಷ ಸರತಿ ಆದ್ಯತೆ ಸಕ್ರಿಯವಾಗಿದೆ.'
                          )
                        : tr(
                            lang,
                            'Standard General Citizen queue category active.',
                            'ಸಾಮಾನ್ಯ ನಾಗರಿಕರ ಸರತಿ ವರ್ಗ ಸಕ್ರಿಯವಾಗಿದೆ.'
                          )
                      : tr(
                          lang,
                          `Not approved. ${sel.reviewRemarks || 'Please update supporting details or contact your municipal office.'}`,
                          `ಅನುಮೋದಿಸಲಾಗಿಲ್ಲ. ${sel.reviewRemarks || 'ದಯವಿಟ್ಟು ಪೂರಕ ವಿವರಗಳನ್ನು ನವೀಕರಿಸಿ.'}`
                        )}
                  </p>
                  {sel.reviewRemarks && sel.status !== 'rejected' && (
                    <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                      <strong>{tr(lang, 'Officer Remarks:', 'ಅಧಿಕಾರಿ ಟಿಪ್ಪಣಿ:')}</strong> {sel.reviewRemarks}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs space-y-2.5">
          <h2 className="text-sm font-extrabold text-[#06265B] dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span>{tr(lang, 'Queue Priority Integration', 'ಸರತಿ ಆದ್ಯತೆ ಏಕೀಕರಣ')}</span>
          </h2>
          {approvedPriority && approvedPriority.effectiveScore > 0 ? (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1">
              <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                {tr(lang, 'Special Queue Priority Active', 'ವಿಶೇಷ ಸರತಿ ಆದ್ಯತೆ ಸಕ್ರಿಯವಾಗಿದೆ')}
              </p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                {tr(lang, 'Approved Category:', 'ಅನುಮೋದಿತ ವರ್ಗ:')}{' '}
                <strong>
                  {lang === 'kn'
                    ? approvedPriority.primaryCategoryNameKn || approvedPriority.primaryCategoryNameEn
                    : approvedPriority.primaryCategoryNameEn}
                </strong>
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                {tr(
                  lang,
                  'Automatically applied when you book municipal tokens while preserving fair queue ordering.',
                  'ನ್ಯಾಯಸಮ್ಮತ ಸರತಿ ಕ್ರಮವನ್ನು ಕಾಪಾಡಿಕೊಂಡು ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಟೋಕನ್‌ಗಳಿಗೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅನ್ವಯಿಸುತ್ತದೆ.'
                )}
              </p>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 space-y-1">
              <p className="text-xs font-extrabold text-[#06265B] dark:text-blue-200">
                {tr(lang, 'Standard Queue Priority', 'ಸಾಮಾನ್ಯ ಸರತಿ ಆದ್ಯತೆ')}
              </p>
              <p className="text-[11.5px] text-slate-700 dark:text-slate-300">
                {tr(
                  lang,
                  'Special category priority is NEVER applied automatically before required officer verification is approved.',
                  'ಅಗತ್ಯವಿರುವ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಅನುಮೋದನೆಯಾಗುವ ಮೊದಲು ವಿಶೇಷ ವರ್ಗದ ಆದ್ಯತೆಯನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನೀಡಲಾಗುವುದಿಲ್ಲ.'
                )}
              </p>
            </div>
          )}
          <div className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
            <Info className="w-3.5 h-3.5 text-[#0756C8] shrink-0 mt-0.5" />
            <span>
              {tr(
                lang,
                'Note: Citizen Queue Category priority is separate from Civic Reward Points priority (50 & 100 points). Your reward points balance is never deducted for category priority.',
                'ಸೂಚನೆ: ನಾಗರಿಕ ಸರತಿ ವರ್ಗದ ಆದ್ಯತೆಯು ಬಹುಮಾನ ಅಂಕಗಳ ಆದ್ಯತೆಯಿಂದ (50 ಮತ್ತು 100 ಅಂಕಗಳು) ಪ್ರತ್ಯೇಕವಾಗಿದೆ. ವರ್ಗ ಆದ್ಯತೆಗಾಗಿ ನಿಮ್ಮ ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಕಡಿತಗೊಳಿಸಲಾಗುವುದಿಲ್ಲ.'
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Category Selection Form */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-5"
      >
        <div>
          <h2 className="text-base font-extrabold text-[#06265B] dark:text-white">
            {tr(lang, 'Select Your Applicable Citizen Category', 'ನಿಮಗೆ ಅನ್ವಯಿಸುವ ನಾಗರಿಕರ ವರ್ಗವನ್ನು ಆಯ್ಕೆ ಮಾಡಿ')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'You may select one or multiple applicable special assistance categories. Selecting General Citizen clears special categories.',
              'ನೀವು ಒಂದು ಅಥವಾ ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ಸೂಕ್ತ ವಿಶೇಷ ಸಹಾಯ ವರ್ಗಗಳನ್ನು ಆಯ್ಕೆ ಮಾಡಬಹುದು. ಸಾಮಾನ್ಯ ನಾಗರಿಕರನ್ನು ಆಯ್ಕೆ ಮಾಡಿದರೆ ವಿಶೇಷ ವರ್ಗಗಳು ತೆರವುಗೊಳ್ಳುತ್ತವೆ.'
            )}
          </p>
        </div>

        {loading && categories.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            {tr(lang, 'Loading enabled citizen categories...', 'ಸಕ್ರಿಯ ನಾಗರಿಕ ವರ್ಗಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {categories.map((cat) => {
              const checked = selectedIds.includes(cat.id);
              const existing = existingSelections.find((s) => s.categoryId === cat.id);
              return (
                <label
                  key={cat.id}
                  className={`flex items-start gap-3 p-4 rounded-xl border-2 transition-all cursor-pointer ${
                    checked
                      ? 'border-[#0756C8] bg-[#EAF3FF]/65 dark:bg-blue-950/40 shadow-xs'
                      : 'border-slate-200 dark:border-slate-700 hover:border-blue-300 bg-white dark:bg-slate-900'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCategory(cat)}
                    className="mt-1 w-4 h-4 accent-[#06265B] shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-sm font-extrabold text-[#06265B] dark:text-white">
                        {lang === 'kn' ? cat.nameKn : cat.nameEn}
                      </span>
                      {existing && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            existing.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : existing.status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {translateStatus(lang, existing.status)}
                        </span>
                      )}
                    </div>
                    <p className="text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
                      {lang === 'kn' ? cat.nameEn : cat.nameKn}
                    </p>
                    {(cat.descriptionEn || cat.descriptionKn) && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                        {lang === 'kn' ? cat.descriptionKn || cat.descriptionEn : cat.descriptionEn}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {cat.minAge !== null && (
                        <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-amber-100 text-amber-900">
                          {tr(lang, `Age ${cat.minAge}+ Required`, `ವಯಸ್ಸು ${cat.minAge}+ ಅಗತ್ಯ`)}
                        </span>
                      )}
                      {cat.requiresVerification ? (
                        <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-blue-100 text-blue-800">
                          {tr(lang, 'Officer Verification Required', 'ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಅಗತ್ಯ')}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-emerald-100 text-emerald-800">
                          {tr(lang, 'No Verification Required', 'ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿಲ್ಲ')}
                        </span>
                      )}
                      {cat.requiresDocument && (
                        <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-purple-100 text-purple-800">
                          {tr(lang, 'Supporting Document Required', 'ಪೂರಕ ದಾಖಲೆ ಅಗತ್ಯ')}
                        </span>
                      )}
                    </div>

                    {(cat.eligibilityRequirementsEn || cat.eligibilityRequirementsKn) && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                        <strong>{tr(lang, 'Eligibility:', 'ಅರ್ಹತೆ:')}</strong>{' '}
                        {lang === 'kn'
                          ? cat.eligibilityRequirementsKn || cat.eligibilityRequirementsEn
                          : cat.eligibilityRequirementsEn}
                      </p>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        )}

        {/* Verification & Eligibility Details (shown whenever verification or document or minAge applies) */}
        {(needsVerification || needsDocument || requiredMinAge !== null) && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-start gap-2.5 text-xs text-[#06265B] dark:text-blue-200">
              <FileCheck2 className="w-4 h-4 text-[#0756C8] shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">
                  {tr(lang, 'Verification & Supporting Details (Private)', 'ಪರಿಶೀಲನೆ ಮತ್ತು ಪೂರಕ ವಿವರಗಳು (ಗೌಪ್ಯ)')}
                </p>
                <p className="text-[11.5px] text-slate-600 dark:text-slate-300 mt-0.5">
                  {needsDocument
                    ? tr(
                        lang,
                        'Official verification and supporting document proof are required before special queue priority is activated. Select your Municipal Office and Department so the assigned officer can review your request.',
                        'ವಿಶೇಷ ಸರತಿ ಆದ್ಯತೆ ಸಕ್ರಿಯಗೊಳ್ಳುವ ಮೊದಲು ಅಧಿಕೃತ ಪರಿಶೀಲನೆ ಮತ್ತು ಪೂರಕ ದಾಖಲೆ ಅಗತ್ಯವಿದೆ. ನಿಯೋಜಿತ ಅಧಿಕಾರಿ ಪರಿಶೀಲಿಸಲು ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆ ಮಾಡಿ.'
                      )
                    : tr(
                        lang,
                        'Official officer verification is required before special queue priority is activated.',
                        'ವಿಶೇಷ ಸರತಿ ಆದ್ಯತೆ ಸಕ್ರಿಯಗೊಳ್ಳುವ ಮೊದಲು ಅಧಿಕೃತ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ.'
                      )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {tr(lang, 'Municipal Office for Verification *', 'ಪರಿಶೀಲನೆಗಾಗಿ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ *')}
                </label>
                <select
                  required={needsVerification}
                  value={officeId}
                  onChange={(e) => setOfficeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="">{tr(lang, 'Select Municipal Office...', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಆಯ್ಕೆ ಮಾಡಿ...')}</option>
                  {officesList.map((o) => (
                    <option key={o.id} value={String(o.id)}>
                      {localizedName(lang, o)} ({o.officeCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {tr(lang, 'Department for Verification *', 'ಪರಿಶೀಲನೆಗಾಗಿ ಇಲಾಖೆ *')}
                </label>
                <select
                  required={needsVerification}
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="">{tr(lang, 'Select Department...', 'ಇಲಾಖೆ ಆಯ್ಕೆ ಮಾಡಿ...')}</option>
                  {departmentsList.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {localizedName(lang, d)}
                    </option>
                  ))}
                </select>
              </div>

              {requiredMinAge !== null && (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {tr(
                      lang,
                      `Your Age (Minimum ${requiredMinAge}+ Required) *`,
                      `ನಿಮ್ಮ ವಯಸ್ಸು (ಕನಿಷ್ಠ ${requiredMinAge}+ ಅಗತ್ಯ) *`
                    )}
                  </label>
                  <input
                    type="number"
                    required
                    min={requiredMinAge}
                    max={120}
                    value={declaredAge}
                    onChange={(e) => setDeclaredAge(e.target.value)}
                    placeholder={`e.g. ${Math.max(requiredMinAge, 62)}`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {tr(lang, 'Attach Supporting Document (Private)', 'ಪೂರಕ ದಾಖಲೆ ಲಗತ್ತಿಸಿ (ಗೌಪ್ಯ)')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={supportingDocumentId}
                    onChange={(e) => setSupportingDocumentId(e.target.value)}
                    className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="">
                      {tr(lang, 'Select previously uploaded document...', 'ಈಗಾಗಲೇ ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆ ಆಯ್ಕೆ ಮಾಡಿ...')}
                    </option>
                    {(data?.availableDocuments || []).map((doc) => (
                      <option key={doc.id} value={String(doc.id)}>
                        {doc.originalName} ({translateStatus(lang, doc.verificationStatus)})
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#06265B] hover:bg-[#0B47A1] text-white text-xs font-bold cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingDoc
                        ? tr(lang, 'Uploading...', 'ಅಪ್‌ಲೋಡ್...')
                        : tr(lang, 'Upload New', 'ಹೊಸದು ಅಪ್‌ಲೋಡ್')}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      disabled={uploadingDoc}
                      onChange={handleUploadSupportingDoc}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {tr(lang, 'Private Assistance Note (Optional — Confidential)', 'ಖಾಸಗಿ ಸಹಾಯ ಟಿಪ್ಪಣಿ (ಐಚ್ಛಿಕ — ಗೌಪ್ಯ)')}
                </label>
                <textarea
                  rows={2}
                  value={privateNote}
                  onChange={(e) => setPrivateNote(e.target.value)}
                  placeholder={tr(
                    lang,
                    'Optional note visible only to your verifying municipal officer...',
                    'ನಿಮ್ಮ ಪರಿಶೀಲನಾ ಅಧಿಕಾರಿಗೆ ಮಾತ್ರ ಕಾಣುವ ಐಚ್ಛಿಕ ಟಿಪ್ಪಣಿ...'
                  )}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
          </div>
        )}

        {/* Request Change to Selected Category */}
        {hasExistingSelection && (
          <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2.5 text-xs">
            <label className="flex items-center gap-2 font-bold text-indigo-900 dark:text-indigo-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isChangeRequest}
                onChange={(e) => setIsChangeRequest(e.target.checked)}
                className="w-4 h-4 accent-[#06265B]"
              />
              <span>
                {tr(
                  lang,
                  'Submit as a Category Change / Re-verification Request',
                  'ವರ್ಗ ಬದಲಾವಣೆ / ಮರು-ಪರಿಶೀಲನೆ ವಿನಂತಿಯಾಗಿ ಸಲ್ಲಿಸಿ'
                )}
              </span>
            </label>
            {isChangeRequest && (
              <input
                type="text"
                value={changeRequestReason}
                onChange={(e) => setChangeRequestReason(e.target.value)}
                placeholder={tr(
                  lang,
                  'Briefly explain why you are requesting a category update...',
                  'ನೀವು ವರ್ಗ ನವೀಕರಣವನ್ನು ಏಕೆ ಕೋರುತ್ತಿದ್ದೀರಿ ಎಂಬುದನ್ನು ಸಂಕ್ಷಿಪ್ತವಾಗಿ ವಿವರಿಸಿ...'
                )}
                className="w-full px-3 py-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900"
              />
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500">
            {tr(
              lang,
              'Selected categories are saved securely to your citizen profile.',
              'ಆಯ್ಕೆ ಮಾಡಿದ ವರ್ಗಗಳನ್ನು ನಿಮ್ಮ ನಾಗರಿಕ ಪ್ರೊಫೈಲ್‌ನಲ್ಲಿ ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಲಾಗುತ್ತದೆ.'
            )}
          </p>
          <button
            type="submit"
            disabled={saving || selectedIds.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#06265B] to-[#0756C8] hover:from-[#0B47A1] hover:to-[#0756C8] text-white text-xs sm:text-sm font-extrabold shadow-sm disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 text-[#FFC928]" />
            <span>
              {saving
                ? tr(lang, 'Saving...', 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...')
                : isChangeRequest
                ? tr(lang, 'Submit Category Change Request', 'ವರ್ಗ ಬದಲಾವಣೆ ವಿನಂತಿ ಸಲ್ಲಿಸಿ')
                : tr(lang, 'Save Citizen Category', 'ನಾಗರಿಕರ ವರ್ಗ ಉಳಿಸಿ')}
            </span>
          </button>
        </div>
      </form>

      {/* Citizen Verification History */}
      {(data?.history || []).length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3">
          <h2 className="text-sm font-extrabold text-[#06265B] dark:text-white flex items-center gap-2">
            <History className="w-4 h-4 text-[#0756C8]" />
            <span>{tr(lang, 'Category Verification History', 'ವರ್ಗ ಪರಿಶೀಲನೆ ಇತಿಹಾಸ')}</span>
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {(data?.history || []).slice(0, 10).map((h) => (
              <div key={h.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#06265B] dark:text-white">
                    {lang === 'kn' ? h.categoryNameKn : h.categoryNameEn}
                  </span>{' '}
                  <span className="font-mono text-[11px] text-[#0756C8]">
                    ({h.action} → {translateStatus(lang, h.newStatus)})
                  </span>
                  {h.remarks && <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{h.remarks}</p>}
                </div>
                <span className="text-[11px] font-mono text-slate-400">{formatIstDateTime(h.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
