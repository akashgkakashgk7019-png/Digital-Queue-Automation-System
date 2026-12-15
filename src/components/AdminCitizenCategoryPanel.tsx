import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  History,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { tr, translateError, translateStatus } from '../i18n/translations.ts';
import { apiFetch, downloadAuthorizedDocument, formatIstDateTime } from '../lib/api.ts';
import { PortalBackButton } from './PortalBackButton.tsx';

export type AdminCategoryPriorityLevel =
  | 'normal'
  | 'priority_low'
  | 'priority_medium'
  | 'priority_high'
  | 'priority_urgent';

export interface AdminCitizenCategoryItem {
  id: number;
  code: string;
  nameEn: string;
  nameKn: string;
  descriptionEn: string;
  descriptionKn: string;
  eligibilityRequirementsEn: string;
  eligibilityRequirementsKn: string;
  priorityLevel: AdminCategoryPriorityLevel;
  priorityScore: number;
  minAge: number | null;
  requiresDocument: boolean;
  requiresVerification: boolean;
  isEnabled: boolean;
  isSystemDefault: boolean;
  allowMultiple: boolean;
  displayOrder: number;
  citizenCounts: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
  };
}

export interface AdminCategoryRequestItem {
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
  requiresVerification: boolean;
  status: 'pending' | 'approved' | 'rejected';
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

export interface AdminCategoryHistoryItem {
  id: number;
  selectionId: number;
  citizenUserId: number;
  citizenName: string;
  categoryId: number;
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

interface AdminCitizenCategoryOverviewResponse {
  stats: {
    totalCategories: number;
    enabledCategories: number;
    disabledCategories: number;
    totalCitizensCategorized: number;
    totalActiveSelections: number;
    pendingRequests: number;
    approvedRequests: number;
    rejectedRequests: number;
  };
  categories: AdminCitizenCategoryItem[];
  requests: AdminCategoryRequestItem[];
  history: AdminCategoryHistoryItem[];
}

interface CategoryFormState {
  id: number | null;
  code: string;
  nameEn: string;
  nameKn: string;
  descriptionEn: string;
  descriptionKn: string;
  eligibilityRequirementsEn: string;
  eligibilityRequirementsKn: string;
  priorityLevel: AdminCategoryPriorityLevel;
  priorityScore: string;
  minAge: string;
  requiresDocument: boolean;
  requiresVerification: boolean;
  isEnabled: boolean;
  allowMultiple: boolean;
  displayOrder: string;
}

const EMPTY_FORM: CategoryFormState = {
  id: null,
  code: '',
  nameEn: '',
  nameKn: '',
  descriptionEn: '',
  descriptionKn: '',
  eligibilityRequirementsEn: '',
  eligibilityRequirementsKn: '',
  priorityLevel: 'priority_medium',
  priorityScore: '90',
  minAge: '',
  requiresDocument: true,
  requiresVerification: true,
  isEnabled: true,
  allowMultiple: true,
  displayOrder: '10',
};

const LEVEL_DEFAULT_SCORES: Record<AdminCategoryPriorityLevel, number> = {
  normal: 0,
  priority_low: 80,
  priority_medium: 90,
  priority_high: 100,
  priority_urgent: 120,
};

function priorityLevelLabel(lang: 'en' | 'kn', level: string): string {
  switch (level) {
    case 'normal':
      return tr(lang, 'Normal Queue', 'ಸಾಮಾನ್ಯ ಸರತಿ');
    case 'priority_low':
      return tr(lang, 'Priority Level 1 (Standard Special)', 'ಆದ್ಯತೆ ಹಂತ 1');
    case 'priority_medium':
      return tr(lang, 'Priority Level 2 (Medium)', 'ಆದ್ಯತೆ ಹಂತ 2 (ಮಧ್ಯಮ)');
    case 'priority_high':
      return tr(lang, 'Priority Level 3 (High)', 'ಆದ್ಯತೆ ಹಂತ 3 (ಉನ್ನತ)');
    case 'priority_urgent':
      return tr(lang, 'Priority Level 4 (Urgent)', 'ಆದ್ಯತೆ ಹಂತ 4 (ತುರ್ತು)');
    default:
      return level;
  }
}

function priorityBadgeClass(level: string): string {
  switch (level) {
    case 'priority_urgent':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'priority_high':
      return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'priority_medium':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    case 'priority_low':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export const AdminCitizenCategoryPanel: React.FC<{
  lang: 'en' | 'kn';
  token: string | null;
  onNotifyBanner?: (message: string) => void;
}> = ({ lang, token, onNotifyBanner }) => {
  const [data, setData] = useState<AdminCitizenCategoryOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localMsg, setLocalMsg] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'categories' | 'requests' | 'history'>('categories');

  // Request filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<CategoryFormState>(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  // Review state
  const [reviewRemarksMap, setReviewRemarksMap] = useState<Record<number, string>>({});
  const [reviewBusyId, setReviewBusyId] = useState<number | null>(null);

  const loadOverview = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (categoryFilter) qs.set('categoryId', categoryFilter);
      if (searchQuery.trim()) qs.set('search', searchQuery.trim());
      const res = await apiFetch<AdminCitizenCategoryOverviewResponse>(
        `/api/admin/citizen-categories${qs.toString() ? `?${qs.toString()}` : ''}`,
        { token }
      );
      setData(res);
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to load Citizen Queue Category Management data.',
          'ನಾಗರಿಕ ಸರತಿ ವರ್ಗ ನಿರ್ವಹಣೆ ಡೇಟಾವನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, categoryFilter, searchQuery, lang]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const notify = (msg: string) => {
    setLocalMsg(msg);
    onNotifyBanner?.(msg);
  };

  const openCreateForm = () => {
    setForm({
      ...EMPTY_FORM,
      displayOrder: String((data?.categories.length || 6) + 1),
    });
    setFormOpen(true);
    setError(null);
  };

  const openEditForm = (cat: AdminCitizenCategoryItem) => {
    setForm({
      id: cat.id,
      code: cat.code,
      nameEn: cat.nameEn,
      nameKn: cat.nameKn,
      descriptionEn: cat.descriptionEn,
      descriptionKn: cat.descriptionKn,
      eligibilityRequirementsEn: cat.eligibilityRequirementsEn,
      eligibilityRequirementsKn: cat.eligibilityRequirementsKn,
      priorityLevel: cat.priorityLevel,
      priorityScore: String(cat.priorityScore),
      minAge: cat.minAge !== null ? String(cat.minAge) : '',
      requiresDocument: cat.requiresDocument,
      requiresVerification: cat.requiresVerification,
      isEnabled: cat.isEnabled,
      allowMultiple: cat.allowMultiple,
      displayOrder: String(cat.displayOrder),
    });
    setFormOpen(true);
    setError(null);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingForm(true);
    setError(null);
    try {
      const payload = {
        code: form.code || undefined,
        nameEn: form.nameEn.trim(),
        nameKn: form.nameKn.trim(),
        descriptionEn: form.descriptionEn.trim(),
        descriptionKn: form.descriptionKn.trim(),
        eligibilityRequirementsEn: form.eligibilityRequirementsEn.trim(),
        eligibilityRequirementsKn: form.eligibilityRequirementsKn.trim(),
        priorityLevel: form.priorityLevel,
        priorityScore: Number(form.priorityScore),
        minAge: form.minAge.trim() === '' ? null : Number(form.minAge),
        requiresDocument: form.requiresDocument,
        requiresVerification: form.requiresVerification,
        isEnabled: form.isEnabled,
        allowMultiple: form.allowMultiple,
        displayOrder: Number(form.displayOrder) || 10,
      };

      if (form.id) {
        await apiFetch(`/api/admin/citizen-categories/${form.id}`, {
          method: 'PATCH',
          token,
          body: payload,
        });
        notify(
          tr(
            lang,
            `Updated Citizen Queue Category "${form.nameEn.trim()}".`,
            `"${form.nameKn.trim()}" ನಾಗರಿಕ ಸರತಿ ವರ್ಗವನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.`
          )
        );
      } else {
        await apiFetch('/api/admin/citizen-categories', {
          method: 'POST',
          token,
          body: payload,
        });
        notify(
          tr(
            lang,
            `Added new Citizen Queue Category "${form.nameEn.trim()}".`,
            `ಹೊಸ ನಾಗರಿಕ ಸರತಿ ವರ್ಗ "${form.nameKn.trim()}" ಸೇರಿಸಲಾಗಿದೆ.`
          )
        );
      }
      setFormOpen(false);
      await loadOverview();
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to save Citizen Queue Category.',
          'ನಾಗರಿಕ ಸರತಿ ವರ್ಗವನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleEnabled = async (cat: AdminCitizenCategoryItem) => {
    if (!token) return;
    setTogglingId(cat.id);
    setError(null);
    try {
      await apiFetch(`/api/admin/citizen-categories/${cat.id}`, {
        method: 'PATCH',
        token,
        body: { isEnabled: !cat.isEnabled },
      });
      notify(
        !cat.isEnabled
          ? tr(lang, `Enabled "${cat.nameEn}" for Citizens.`, `"${cat.nameKn}" ವರ್ಗವನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.`)
          : tr(lang, `Disabled "${cat.nameEn}".`, `"${cat.nameKn}" ವರ್ಗವನ್ನು ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.`)
      );
      await loadOverview();
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to toggle category status.',
          'ವರ್ಗದ ಸ್ಥಿತಿಯನ್ನು ಬದಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleReviewRequest = async (reqId: number, decision: 'approved' | 'rejected') => {
    if (!token) return;
    const remarks = (reviewRemarksMap[reqId] || '').trim();
    if (decision === 'rejected' && !remarks) {
      setError(
        tr(
          lang,
          'Please enter a clear rejection reason before rejecting the request.',
          'ವಿನಂತಿಯನ್ನು ತಿರಸ್ಕರಿಸುವ ಮೊದಲು ಸ್ಪಷ್ಟ ಕಾರಣವನ್ನು ನಮೂದಿಸಿ.'
        )
      );
      return;
    }
    setReviewBusyId(reqId);
    setError(null);
    try {
      await apiFetch(`/api/admin/citizen-categories/requests/${reqId}/review`, {
        method: 'PATCH',
        token,
        body: {
          decision,
          reviewRemarks:
            remarks ||
            (decision === 'approved'
              ? 'Verified and approved by Administrator.'
              : 'Rejected after verification review.'),
        },
      });
      notify(
        decision === 'approved'
          ? tr(
              lang,
              'Priority category request approved and active queue tokens updated.',
              'ಆದ್ಯತಾ ವರ್ಗದ ವಿನಂತಿಯನ್ನು ಅನುಮೋದಿಸಲಾಗಿದೆ ಮತ್ತು ಸಕ್ರಿಯ ಟೋಕನ್‌ಗಳನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.'
            )
          : tr(
              lang,
              'Priority category request rejected and citizen notified.',
              'ಆದ್ಯತಾ ವರ್ಗದ ವಿನಂತಿಯನ್ನು ತಿರಸ್ಕರಿಸಲಾಗಿದೆ ಮತ್ತು ನಾಗರಿಕರಿಗೆ ತಿಳಿಸಲಾಗಿದೆ.'
            )
      );
      setReviewRemarksMap((prev) => ({ ...prev, [reqId]: '' }));
      await loadOverview();
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to submit verification decision.',
          'ಪರಿಶೀಲನಾ ನಿರ್ಧಾರವನ್ನು ಸಲ್ಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setReviewBusyId(null);
    }
  };

  const isEditingGeneral = form.code === 'general_citizen';
  const stats = data?.stats;
  const categories = useMemo(() => data?.categories || [], [data]);
  const requests = useMemo(() => data?.requests || [], [data]);
  const history = useMemo(() => data?.history || [], [data]);

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="bg-gradient-to-r from-[#06265B] via-[#0B469E] to-[#06265B] text-white rounded-2xl p-5 shadow-md border border-blue-900/40">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#FFC928]">
              <ShieldCheck className="w-4 h-4" />
              <span>{tr(lang, 'Administration · Queue Governance', 'ಆಡಳಿತ · ಸರತಿ ನಿಯಂತ್ರಣ')}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              {tr(lang, 'Citizen Queue Category Management', 'ನಾಗರಿಕ ಸರತಿ ವರ್ಗ ನಿರ್ವಹಣೆ')}
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/95 max-w-3xl">
              {tr(
                lang,
                'Configure citizen queue categories, eligibility rules, Senior Citizen age threshold (default 60+), verification policies, and monitor priority approvals. Reward Points priority (50 & 100 pts) remains separate.',
                'ನಾಗರಿಕ ಸರತಿ ವರ್ಗಗಳು, ಅರ್ಹತಾ ನಿಯಮಗಳು, ಹಿರಿಯ ನಾಗರಿಕರ ವಯಸ್ಸಿನ ಮಿತಿ (60+), ಪರಿಶೀಲನಾ ನೀತಿಗಳನ್ನು ಸಂರಚಿಸಿ ಮತ್ತು ಆದ್ಯತಾ ಅನುಮೋದನೆಗಳನ್ನು ಮೇಲ್ವಿಚಾರಣೆ ಮಾಡಿ. ಬಹುಮಾನ ಅಂಕಗಳ ಆದ್ಯತೆ (50 ಮತ್ತು 100 ಅಂಕಗಳು) ಪ್ರತ್ಯೇಕವಾಗಿ ಉಳಿಯುತ್ತದೆ.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadOverview}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-bold border border-white/20 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{tr(lang, 'Refresh', 'ರಿಫ್ರೆಶ್')}</span>
            </button>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFC928] hover:bg-[#F5B800] text-[#06265B] text-xs font-extrabold shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{tr(lang, 'Add Category', 'ಹೊಸ ವರ್ಗ ಸೇರಿಸಿ')}</span>
            </button>
          </div>
        </div>

        {/* Privacy & Fairness Notice */}
        <div className="mt-4 pt-3 border-t border-white/15 flex flex-wrap items-center gap-4 text-[11.5px] text-blue-100">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Lock className="w-3.5 h-3.5 text-[#FFC928]" />
            {tr(
              lang,
              'Privacy Protected: Medical & disability details are never shown on Waiting-Hall Displays or ESP32 OLED screens.',
              'ಗೌಪ್ಯತೆ ರಕ್ಷಣೆ: ವೈದ್ಯಕೀಯ ಅಥವಾ ಅಂಗವೈಕಲ್ಯ ವಿವರಗಳನ್ನು ಸಾರ್ವಜನಿಕ ಪರದೆಗಳು ಅಥವಾ ESP32 OLED ನಲ್ಲಿ ಎಂದಿಗೂ ಪ್ರದರ್ಶಿಸಲಾಗುವುದಿಲ್ಲ.'
            )}
          </span>
        </div>
      </div>

      {/* Feedback Alerts */}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {localMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {localMsg}
          </span>
          <button type="button" onClick={() => setLocalMsg(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase">
            {tr(lang, 'Total Categories', 'ಒಟ್ಟು ವರ್ಗಗಳು')}
          </p>
          <p className="text-2xl font-extrabold text-[#06265B] mt-1 tabular-nums">
            {stats?.totalCategories ?? 0}
          </p>
          <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
            {stats?.enabledCategories ?? 0} {tr(lang, 'enabled', 'ಸಕ್ರಿಯ')}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase">
            {tr(lang, 'Citizens Assigned', 'ನೋಂದಾಯಿತ ನಾಗರಿಕರು')}
          </p>
          <p className="text-2xl font-extrabold text-[#0756C8] mt-1 tabular-nums">
            {stats?.totalCitizensCategorized ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {stats?.totalActiveSelections ?? 0} {tr(lang, 'selections', 'ಆಯ್ಕೆಗಳು')}
          </p>
        </div>
        <div className="bg-amber-50/70 rounded-xl border border-amber-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-amber-800 uppercase">
            {tr(lang, 'Pending Requests', 'ಬಾಕಿ ವಿನಂತಿಗಳು')}
          </p>
          <p className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">
            {stats?.pendingRequests ?? 0}
          </p>
          <p className="text-[11px] text-amber-700/80 mt-0.5">
            {tr(lang, 'Awaiting verification', 'ಪರಿಶೀಲನೆ ಬಾಕಿ')}
          </p>
        </div>
        <div className="bg-emerald-50/70 rounded-xl border border-emerald-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-emerald-800 uppercase">
            {tr(lang, 'Approved Priority', 'ಅನುಮೋದಿತ ಆದ್ಯತೆ')}
          </p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
            {stats?.approvedRequests ?? 0}
          </p>
          <p className="text-[11px] text-emerald-700/80 mt-0.5">
            {tr(lang, 'Active in queue', 'ಸರತಿಯಲ್ಲಿ ಸಕ್ರಿಯ')}
          </p>
        </div>
        <div className="bg-rose-50/70 rounded-xl border border-rose-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-rose-800 uppercase">
            {tr(lang, 'Rejected', 'ತಿರಸ್ಕೃತ')}
          </p>
          <p className="text-2xl font-extrabold text-rose-700 mt-1 tabular-nums">
            {stats?.rejectedRequests ?? 0}
          </p>
          <p className="text-[11px] text-rose-700/80 mt-0.5">
            {tr(lang, 'With audit reason', 'ಕಾರಣದೊಂದಿಗೆ')}
          </p>
        </div>
        <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-600 uppercase">
            {tr(lang, 'Disabled', 'ನಿಷ್ಕ್ರಿಯ')}
          </p>
          <p className="text-2xl font-extrabold text-slate-700 mt-1 tabular-nums">
            {stats?.disabledCategories ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {tr(lang, 'Hidden from citizens', 'ನಾಗರಿಕರಿಗೆ ಮರೆಮಾಡಲಾಗಿದೆ')}
          </p>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveSubTab('categories')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
            activeSubTab === 'categories'
              ? 'bg-[#06265B] text-[#FFC928] shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{tr(lang, 'Configured Categories', 'ಸಂರಚಿತ ವರ್ಗಗಳು')}</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/15 tabular-nums">
            {categories.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('requests')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
            activeSubTab === 'requests'
              ? 'bg-[#06265B] text-[#FFC928] shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>{tr(lang, 'Priority Verification Requests', 'ಆದ್ಯತೆ ಪರಿಶೀಲನೆ ವಿನಂತಿಗಳು')}</span>
          {(stats?.pendingRequests ?? 0) > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-rose-600 text-white tabular-nums">
              {stats?.pendingRequests}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('history')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
            activeSubTab === 'history'
              ? 'bg-[#06265B] text-[#FFC928] shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <History className="w-4 h-4" />
          <span>{tr(lang, 'Verification History', 'ಪರಿಶೀಲನೆ ಇತಿಹಾಸ')}</span>
        </button>
      </div>

      {/* TAB 1: CONFIGURED CATEGORIES */}
      {activeSubTab === 'categories' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-extrabold">{tr(lang, 'Category (EN / ಕನ್ನಡ)', 'ವರ್ಗ (ಇಂಗ್ಲಿಷ್ / ಕನ್ನಡ)')}</th>
                  <th className="py-3 px-3 font-extrabold">{tr(lang, 'Priority Rule', 'ಆದ್ಯತೆ ನಿಯಮ')}</th>
                  <th className="py-3 px-3 font-extrabold">{tr(lang, 'Eligibility & Verification', 'ಅರ್ಹತೆ ಮತ್ತು ಪರಿಶೀಲನೆ')}</th>
                  <th className="py-3 px-3 font-extrabold text-center">{tr(lang, 'Citizen Counts', 'ನಾಗರಿಕರ ಸಂಖ್ಯೆ')}</th>
                  <th className="py-3 px-3 font-extrabold text-center">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
                  <th className="py-3 px-4 font-extrabold text-right">{tr(lang, 'Actions', 'ಕ್ರಿಯೆಗಳು')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {categories.map((cat) => (
                  <tr key={cat.id} className={!cat.isEnabled ? 'bg-slate-50/75 opacity-75' : 'hover:bg-blue-50/30'}>
                    <td className="py-3.5 px-4 align-top max-w-[270px]">
                      <div className="font-extrabold text-[#06265B] text-[13px]">{cat.nameEn}</div>
                      <div className="font-bold text-slate-700 mt-0.5">{cat.nameKn}</div>
                      <div className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                        {lang === 'kn' ? cat.descriptionKn || cat.descriptionEn : cat.descriptionEn}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {cat.code}
                        </span>
                        {cat.minAge !== null && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                            {tr(lang, `Min Age: ${cat.minAge}+`, `ಕನಿಷ್ಠ ವಯಸ್ಸು: ${cat.minAge}+`)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 align-top whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-1 rounded-lg border text-[11px] font-bold ${priorityBadgeClass(
                          cat.priorityLevel
                        )}`}
                      >
                        {priorityLevelLabel(lang, cat.priorityLevel)}
                      </span>
                      <div className="text-[11px] font-mono text-slate-600 mt-1.5">
                        {tr(lang, 'Queue Weight:', 'ಸರತಿ ತೂಕ:')} <strong>{cat.priorityScore}</strong>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 align-top max-w-[260px]">
                      <div className="flex flex-wrap gap-1.5 mb-1.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${
                            cat.requiresVerification
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {cat.requiresVerification
                            ? tr(lang, 'Officer Verification Required', 'ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಅಗತ್ಯ')
                            : tr(lang, 'No Verification Needed', 'ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿಲ್ಲ')}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${
                            cat.requiresDocument
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {cat.requiresDocument
                            ? tr(lang, 'Document Required', 'ದಾಖಲೆ ಅಗತ್ಯ')
                            : tr(lang, 'No Document', 'ದಾಖಲೆ ಅಗತ್ಯವಿಲ್ಲ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-snug">
                        {lang === 'kn'
                          ? cat.eligibilityRequirementsKn || cat.eligibilityRequirementsEn
                          : cat.eligibilityRequirementsEn}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 align-top text-center whitespace-nowrap">
                      <div className="text-sm font-extrabold text-[#06265B] tabular-nums">
                        {cat.citizenCounts.total}
                      </div>
                      <div className="text-[10.5px] space-x-1.5 mt-1 tabular-nums">
                        <span className="text-emerald-700 font-bold">
                          {cat.citizenCounts.approved} {tr(lang, 'Appr', 'ಅನು')}
                        </span>
                        <span className="text-amber-700 font-bold">
                          {cat.citizenCounts.pending} {tr(lang, 'Pend', 'ಬಾಕಿ')}
                        </span>
                        <span className="text-rose-700 font-bold">
                          {cat.citizenCounts.rejected} {tr(lang, 'Rej', 'ತಿರ')}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 align-top text-center whitespace-nowrap">
                      <button
                        type="button"
                        disabled={togglingId === cat.id || cat.code === 'general_citizen'}
                        onClick={() => handleToggleEnabled(cat)}
                        title={
                          cat.code === 'general_citizen'
                            ? tr(lang, 'Baseline category always enabled', 'ಮೂಲ ವರ್ಗ ಯಾವಾಗಲೂ ಸಕ್ರಿಯವಾಗಿರುತ್ತದೆ')
                            : undefined
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer disabled:opacity-60 ${
                          cat.isEnabled
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                        }`}
                      >
                        {cat.isEnabled ? (
                          <ToggleRight className="w-4 h-4 text-emerald-700" />
                        ) : (
                          <ToggleLeft className="w-4 h-4 text-slate-500" />
                        )}
                        <span>{cat.isEnabled ? tr(lang, 'Enabled', 'ಸಕ್ರಿಯ') : tr(lang, 'Disabled', 'ನಿಷ್ಕ್ರಿಯ')}</span>
                      </button>
                    </td>
                    <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditForm(cat)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#06265B] text-[11.5px] font-bold cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'Edit Rules', 'ನಿಯಮ ತಿದ್ದುಪಡಿ')}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: PRIORITY VERIFICATION REQUESTS */}
      {activeSubTab === 'requests' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr(lang, 'Search citizen, category, office...', 'ನಾಗರಿಕರು, ವರ್ಗ, ಕಚೇರಿ ಹುಡುಕಿ...')}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50 focus:bg-white"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'pending' | 'approved' | 'rejected')}
              className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
            >
              <option value="all">{tr(lang, 'All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು')}</option>
              <option value="pending">{tr(lang, 'Pending Only', 'ಬಾಕಿ ಮಾತ್ರ')}</option>
              <option value="approved">{tr(lang, 'Approved Only', 'ಅನುಮೋದಿತ ಮಾತ್ರ')}</option>
              <option value="rejected">{tr(lang, 'Rejected Only', 'ತಿರಸ್ಕೃತ ಮಾತ್ರ')}</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
            >
              <option value="">{tr(lang, 'All Categories', 'ಎಲ್ಲಾ ವರ್ಗಗಳು')}</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {lang === 'kn' ? c.nameKn : c.nameEn}
                </option>
              ))}
            </select>
          </div>

          {requests.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              {tr(
                lang,
                'No citizen category selections or priority requests match the current filter.',
                'ಪ್ರಸ್ತುತ ಫಿಲ್ಟರ್‌ಗೆ ಯಾವುದೇ ನಾಗರಿಕ ವರ್ಗದ ವಿನಂತಿಗಳು ಕಂಡುಬಂದಿಲ್ಲ.'
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {requests.map((req) => (
                <div key={req.id} className="py-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-sm text-[#06265B]">{req.citizenName}</span>
                      <span className="text-xs text-slate-500">{req.citizenEmail}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                          req.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : req.status === 'rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {translateStatus(lang, req.status)}
                      </span>
                      {req.changeRequested && (
                        <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-indigo-100 text-indigo-800">
                          {tr(lang, 'Change Requested', 'ಬದಲಾವಣೆ ವಿನಂತಿ')}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-800">
                        {lang === 'kn' ? req.categoryNameKn : req.categoryNameEn}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-[11px] text-slate-600">
                        {tr(lang, 'Weight', 'ತೂಕ')}: {req.priorityScore}
                      </span>
                      {req.declaredAge !== null && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-amber-800">
                            {tr(lang, `Age: ${req.declaredAge}`, `ವಯಸ್ಸು: ${req.declaredAge}`)}
                          </span>
                        </>
                      )}
                      {req.officeNameEn && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">
                            {lang === 'kn' ? req.officeNameKn || req.officeNameEn : req.officeNameEn}
                            {req.departmentNameEn
                              ? ` (${lang === 'kn' ? req.departmentNameKn || req.departmentNameEn : req.departmentNameEn})`
                              : ''}
                          </span>
                        </>
                      )}
                    </div>
                    {req.privateNote && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                        <strong className="text-slate-700">{tr(lang, 'Private Note:', 'ಖಾಸಗಿ ಟಿಪ್ಪಣಿ:')}</strong>{' '}
                        {req.privateNote}
                      </p>
                    )}
                    {req.changeRequestReason && (
                      <p className="text-xs text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-1.5">
                        <strong>{tr(lang, 'Change Request Reason:', 'ಬದಲಾವಣೆ ಕಾರಣ:')}</strong> {req.changeRequestReason}
                      </p>
                    )}
                    {req.supportingDocumentId && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            token &&
                            downloadAuthorizedDocument(
                              req.supportingDocumentId!,
                              req.supportingDocumentName || `doc_${req.supportingDocumentId}`,
                              token
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-[#06265B] text-[11px] font-bold hover:bg-blue-100 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            {tr(lang, 'View Supporting Document', 'ಪೂರಕ ದಾಖಲೆ ನೋಡಿ')}: {req.supportingDocumentName}
                          </span>
                        </button>
                      </div>
                    )}
                    {req.reviewRemarks && (
                      <p className="text-[11.5px] text-slate-600">
                        <strong>{tr(lang, 'Review Remarks:', 'ಪರಿಶೀಲನಾ ಟಿಪ್ಪಣಿ:')}</strong> {req.reviewRemarks}{' '}
                        {req.reviewedByName ? `(${req.reviewedByName})` : ''}
                      </p>
                    )}
                    <p className="text-[11px] font-mono text-slate-400">
                      {tr(lang, 'Updated:', 'ನವೀಕರಿಸಲಾಗಿದೆ:')} {formatIstDateTime(req.updatedAt)}
                    </p>
                  </div>

                  {/* Admin Review Actions */}
                  {req.requiresVerification && (
                    <div className="lg:w-80 space-y-2 shrink-0">
                      <input
                        type="text"
                        value={reviewRemarksMap[req.id] || ''}
                        onChange={(e) =>
                          setReviewRemarksMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder={tr(
                          lang,
                          'Verification remarks / rejection reason...',
                          'ಪರಿಶೀಲನಾ ಟಿಪ್ಪಣಿ / ತಿರಸ್ಕಾರ ಕಾರಣ...'
                        )}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={reviewBusyId === req.id}
                          onClick={() => handleReviewRequest(req.id, 'approved')}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'Approve', 'ಅನುಮೋದಿಸಿ')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={reviewBusyId === req.id}
                          onClick={() => handleReviewRequest(req.id, 'rejected')}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'Reject', 'ತಿರಸ್ಕರಿಸಿ')}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: VERIFICATION HISTORY */}
      {activeSubTab === 'history' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-extrabold">{tr(lang, 'Timestamp', 'ಸಮಯ')}</th>
                  <th className="py-3 px-3 font-extrabold">{tr(lang, 'Citizen', 'ನಾಗರಿಕ')}</th>
                  <th className="py-3 px-3 font-extrabold">{tr(lang, 'Category', 'ವರ್ಗ')}</th>
                  <th className="py-3 px-3 font-extrabold">{tr(lang, 'Action / Transition', 'ಕ್ರಿಯೆ / ಬದಲಾವಣೆ')}</th>
                  <th className="py-3 px-3 font-extrabold">{tr(lang, 'Actor', 'ಅಧಿಕಾರಿ / ಬಳಕೆದಾರ')}</th>
                  <th className="py-3 px-4 font-extrabold">{tr(lang, 'Remarks', 'ಟಿಪ್ಪಣಿ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      {tr(lang, 'No verification history recorded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಪರಿಶೀಲನೆ ಇತಿಹಾಸ ದಾಖಲಾಗಿಲ್ಲ.')}
                    </td>
                  </tr>
                ) : (
                  history.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {formatIstDateTime(h.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#06265B]">{h.citizenName}</td>
                      <td className="py-2.5 px-3 font-semibold">
                        {lang === 'kn' ? h.categoryNameKn : h.categoryNameEn}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        <span className="font-bold">{h.action}</span>{' '}
                        {h.previousStatus ? `${h.previousStatus} → ` : ''}
                        <span className="text-[#0756C8] font-bold">{h.newStatus}</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {h.actorName} <span className="text-slate-400">({h.actorRole})</span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{h.remarks || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 z-10 bg-gradient-to-r from-[#06265B] to-[#0B469E] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <PortalBackButton
                  lang={lang}
                  onClick={() => setFormOpen(false)}
                  label={tr(lang, 'Back', 'ಹಿಂದೆ')}
                  variant="dark"
                />
                <h3 className="text-sm sm:text-base font-extrabold">
                  {form.id
                    ? tr(lang, 'Edit Citizen Queue Category', 'ನಾಗರಿಕ ಸರತಿ ವರ್ಗ ತಿದ್ದುಪಡಿ')
                    : tr(lang, 'Add Citizen Queue Category', 'ಹೊಸ ನಾಗರಿಕ ಸರತಿ ವರ್ಗ ಸೇರಿಸಿ')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                aria-label={tr(lang, 'Close', 'ಮುಚ್ಚಿ')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr(lang, 'Category Name (English) *', 'ವರ್ಗದ ಹೆಸರು (ಇಂಗ್ಲಿಷ್) *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.nameEn}
                    onChange={(e) => setForm((p) => ({ ...p, nameEn: e.target.value }))}
                    placeholder="e.g. Senior Citizen (60+)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr(lang, 'Category Name (Kannada) *', 'ವರ್ಗದ ಹೆಸರು (ಕನ್ನಡ) *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.nameKn}
                    onChange={(e) => setForm((p) => ({ ...p, nameKn: e.target.value }))}
                    placeholder="ಉದಾ: ಹಿರಿಯ ನಾಗರಿಕರು"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr(lang, 'Description (English)', 'ವಿವರಣೆ (ಇಂಗ್ಲಿಷ್)')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.descriptionEn}
                    onChange={(e) => setForm((p) => ({ ...p, descriptionEn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr(lang, 'Description (Kannada)', 'ವಿವರಣೆ (ಕನ್ನಡ)')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.descriptionKn}
                    onChange={(e) => setForm((p) => ({ ...p, descriptionKn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr(lang, 'Eligibility Requirements (English)', 'ಅರ್ಹತಾ ನಿಯಮಗಳು (ಇಂಗ್ಲಿಷ್)')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.eligibilityRequirementsEn}
                    onChange={(e) => setForm((p) => ({ ...p, eligibilityRequirementsEn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr(lang, 'Eligibility Requirements (Kannada)', 'ಅರ್ಹತಾ ನಿಯಮಗಳು (ಕನ್ನಡ)')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.eligibilityRequirementsKn}
                    onChange={(e) => setForm((p) => ({ ...p, eligibilityRequirementsKn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr(lang, 'Priority Level', 'ಆದ್ಯತಾ ಹಂತ')}
                  </label>
                  <select
                    disabled={isEditingGeneral}
                    value={form.priorityLevel}
                    onChange={(e) => {
                      const nextLevel = e.target.value as AdminCategoryPriorityLevel;
                      setForm((p) => ({
                        ...p,
                        priorityLevel: nextLevel,
                        priorityScore: String(LEVEL_DEFAULT_SCORES[nextLevel]),
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white disabled:opacity-60"
                  >
                    <option value="normal">{tr(lang, 'Normal Queue (0)', 'ಸಾಮಾನ್ಯ ಸರತಿ (0)')}</option>
                    <option value="priority_low">{tr(lang, 'Level 1 (80)', 'ಹಂತ 1 (80)')}</option>
                    <option value="priority_medium">{tr(lang, 'Level 2 (90)', 'ಹಂತ 2 (90)')}</option>
                    <option value="priority_high">{tr(lang, 'Level 3 (100)', 'ಹಂತ 3 (100)')}</option>
                    <option value="priority_urgent">{tr(lang, 'Level 4 (120+)', 'ಹಂತ 4 (120+)')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr(lang, 'Priority Score (0–200)', 'ಆದ್ಯತಾ ತೂಕ (0–200)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    disabled={isEditingGeneral}
                    value={form.priorityScore}
                    onChange={(e) => setForm((p) => ({ ...p, priorityScore: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr(lang, 'Minimum Age (e.g. 60 for Senior)', 'ಕನಿಷ್ಠ ವಯಸ್ಸು (ಉದಾ: 60)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={form.minAge}
                    onChange={(e) => setForm((p) => ({ ...p, minAge: e.target.value }))}
                    placeholder={tr(lang, 'Optional', 'ಐಚ್ಛಿಕ')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isEditingGeneral}
                    checked={form.requiresVerification}
                    onChange={(e) => setForm((p) => ({ ...p, requiresVerification: e.target.checked }))}
                    className="w-4 h-4 accent-[#06265B]"
                  />
                  <span>{tr(lang, 'Require Officer Verification', 'ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಅಗತ್ಯ')}</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.requiresDocument}
                    onChange={(e) => setForm((p) => ({ ...p, requiresDocument: e.target.checked }))}
                    className="w-4 h-4 accent-[#06265B]"
                  />
                  <span>{tr(lang, 'Require Supporting Document', 'ಪೂರಕ ದಾಖಲೆ ಅಗತ್ಯ')}</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isEditingGeneral}
                    checked={form.isEnabled}
                    onChange={(e) => setForm((p) => ({ ...p, isEnabled: e.target.checked }))}
                    className="w-4 h-4 accent-[#06265B]"
                  />
                  <span>{tr(lang, 'Enabled for Citizens', 'ನಾಗರಿಕರಿಗೆ ಸಕ್ರಿಯ')}</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  {tr(lang, 'Cancel', 'ರದ್ದುಗೊಳಿಸಿ')}
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="px-5 py-2 rounded-xl bg-[#06265B] hover:bg-[#0B469E] text-[#FFC928] font-extrabold disabled:opacity-50 cursor-pointer"
                >
                  {savingForm
                    ? tr(lang, 'Saving...', 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...')
                    : form.id
                    ? tr(lang, 'Save Changes', 'ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ')
                    : tr(lang, 'Create Category', 'ವರ್ಗ ರಚಿಸಿ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
