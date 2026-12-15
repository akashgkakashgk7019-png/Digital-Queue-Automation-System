import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardCheck,
  History,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { localizedName, tr, translateError, translateStatus } from '../i18n/translations.ts';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';
import type { ReferenceData } from '../types/index.ts';
import type {
  AdminApplicationAssignmentResponse,
  AssignmentApplicationRow,
  AssignmentOfficerRow,
} from './adminTypes.ts';
import {
  SearchableLocationSelect,
  buildLocationSearchText,
} from './SearchableLocationSelect.tsx';

type AssignmentMode =
  | 'count'
  | 'all_eligible'
  | 'selected'
  | 'auto_distribute'
  | 'category_mapping'
  | 'reassign';

interface CategoryMappingDraft {
  id: string;
  serviceId: string;
  employeeId: string;
  count: string; // '' or 'all' means all
}

interface AssignmentResultSummary {
  message: string;
  assignedCount: number;
  isAdminOverride: boolean;
  perOfficerSummary: Array<{
    officerUserId: number;
    officerName: string;
    employeeCode: string;
    assignedCount: number;
    newActiveWorkload: number;
    workloadLimit: number;
    newRemainingCapacity: number;
  }>;
  skippedDuplicateIds: number[];
  skippedCompletedIds: number[];
  skippedIneligibleIds: number[];
}

interface AdminApplicationAssignmentPanelProps {
  token: string;
  lang: 'en' | 'kn';
  referenceData: ReferenceData | null;
  initialFocusOfficerId?: number | null;
  onDataChanged?: () => void;
}

function appStatusBadge(status: string): string {
  switch (status) {
    case 'approved':
    case 'completed':
      return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
    case 'rejected':
      return 'bg-rose-100 text-rose-800 border border-rose-200';
    case 'under_review':
      return 'bg-blue-100 text-blue-800 border border-blue-200';
    case 'missing_documents':
      return 'bg-orange-100 text-orange-800 border border-orange-200';
    case 'submitted':
      return 'bg-amber-100 text-amber-800 border border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border border-slate-200';
  }
}

function modeLabel(mode: string, lang: 'en' | 'kn'): string {
  switch (mode) {
    case 'count':
      return tr(lang, 'Fixed / Custom Count', 'ನಿಗದಿತ / ಕಸ್ಟಮ್ ಸಂಖ್ಯೆ');
    case 'all_eligible':
      return tr(lang, 'All Eligible', 'ಎಲ್ಲಾ ಅರ್ಹ ಅರ್ಜಿಗಳು');
    case 'individual':
      return tr(lang, 'Individual Selection', 'ವೈಯಕ್ತಿಕ ಆಯ್ಕೆ');
    case 'bulk':
    case 'selected':
      return tr(lang, 'Bulk Selection', 'ಸಮೂಹ ಆಯ್ಕೆ');
    case 'auto_distribute':
      return tr(lang, 'Auto-Distribute', 'ಸ್ವಯಂಚಾಲಿತ ಹಂಚಿಕೆ');
    case 'category_mapping':
      return tr(lang, 'Category Mapping', 'ವರ್ಗ ಆಧಾರಿತ ನಿಯೋಜನೆ');
    case 'reassign':
      return tr(lang, 'Reassign Pending', 'ಬಾಕಿ ಮರುನಿಯೋಜನೆ');
    default:
      return mode;
  }
}

export const AdminApplicationAssignmentPanel: React.FC<AdminApplicationAssignmentPanelProps> = ({
  token,
  lang,
  referenceData,
  initialFocusOfficerId,
  onDataChanged,
}) => {
  // Scope filters
  const [districtId, setDistrictId] = useState('');
  const [officeId, setOfficeId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [assignmentState, setAssignmentState] = useState<'all' | 'unassigned' | 'assigned'>('all');
  const [filterOfficerId, setFilterOfficerId] = useState(
    initialFocusOfficerId ? String(initialFocusOfficerId) : ''
  );
  const [search, setSearch] = useState('');

  // Server data
  const [workspace, setWorkspace] = useState<AdminApplicationAssignmentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultSummary, setResultSummary] = useState<AssignmentResultSummary | null>(null);

  // Workload limit inline editing per officer
  const [limitDrafts, setLimitDrafts] = useState<Record<number, string>>({});
  const [savingLimitUserId, setSavingLimitUserId] = useState<number | null>(null);

  // Assignment workbench state
  const [mode, setMode] = useState<AssignmentMode>('count');
  const [countValue, setCountValue] = useState<string>('3');
  const [targetEmployeeId, setTargetEmployeeId] = useState('');
  const [fromEmployeeId, setFromEmployeeId] = useState('');
  const [reassignCount, setReassignCount] = useState('');
  const [autoDistributeCount, setAutoDistributeCount] = useState('');
  const [autoDistributeSelectedOfficers, setAutoDistributeSelectedOfficers] = useState<number[]>([]);
  const [autoDistributeReassign, setAutoDistributeReassign] = useState(false);
  const [selectedAppIds, setSelectedAppIds] = useState<number[]>([]);
  const [categoryMappings, setCategoryMappings] = useState<CategoryMappingDraft[]>([
    { id: 'cat-1', serviceId: '', employeeId: '', count: 'all' },
  ]);
  const [adminOverride, setAdminOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');

  // Update focus officer when passed from Officers directory
  useEffect(() => {
    if (initialFocusOfficerId) {
      setFilterOfficerId(String(initialFocusOfficerId));
    }
  }, [initialFocusOfficerId]);

  const officesForDistrict = useMemo(() => {
    const allOffices = referenceData?.offices || [];
    if (!districtId) return allOffices;
    return allOffices.filter((o) => String(o.districtId) === districtId);
  }, [referenceData?.offices, districtId]);

  const servicesForDepartment = useMemo(() => {
    const src = workspace?.availableServices || referenceData?.services || [];
    if (!departmentId) return src;
    return src.filter((s) => String(s.departmentId) === departmentId);
  }, [workspace?.availableServices, referenceData?.services, departmentId]);

  const loadWorkspace = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (districtId) qs.set('districtId', districtId);
      if (officeId) qs.set('officeId', officeId);
      if (departmentId) qs.set('departmentId', departmentId);
      if (serviceId) qs.set('serviceId', serviceId);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (assignmentState !== 'all') qs.set('assignmentState', assignmentState);
      if (filterOfficerId) qs.set('assignedEmployeeId', filterOfficerId);
      if (search.trim()) qs.set('search', search.trim());

      const res = await apiFetch<AdminApplicationAssignmentResponse>(
        `/api/admin/application-assignments?${qs.toString()}`,
        { token }
      );
      setWorkspace(res);
      setLimitDrafts((prev) => {
        const next: Record<number, string> = { ...prev };
        for (const o of res.officers) {
          if (next[o.userId] === undefined) {
            next[o.userId] = String(o.workloadLimit);
          }
        }
        return next;
      });
      // Remove any selected IDs that are no longer visible
      const visibleIds = new Set(res.applications.map((a) => a.id));
      setSelectedAppIds((prev) => prev.filter((id) => visibleIds.has(id)));
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Unable to load application assignment workspace.', 'ಅರ್ಜಿ ನಿಯೋಜನಾ ಕಾರ್ಯಕ್ಷೇತ್ರವನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'));
    } finally {
      setLoading(false);
    }
  }, [
    token,
    districtId,
    officeId,
    departmentId,
    serviceId,
    statusFilter,
    assignmentState,
    filterOfficerId,
    search,
  ]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const eligibleOfficers = useMemo(
    () => (workspace?.officers || []).filter((o) => o.isEligibleOfficer),
    [workspace?.officers]
  );

  // Officers matching chosen office & department (supports multi-department assignments)
  const scopedTargetOfficers = useMemo(() => {
    return eligibleOfficers.filter((o) => {
      if (officeId && String(o.officeId) !== officeId) return false;
      if (departmentId && !adminOverride) {
        const hasDept =
          (o.assignedDepartments &&
            o.assignedDepartments.some((d) => String(d.departmentId) === departmentId)) ||
          String(o.departmentId) === departmentId;
        if (!hasDept) return false;
      }
      return true;
    });
  }, [eligibleOfficers, officeId, departmentId, adminOverride]);

  const eligibleApplicationsInTable = useMemo(
    () => (workspace?.applications || []).filter((a) => a.isEligibleForAssignment),
    [workspace?.applications]
  );

  const unassignedEligibleInTable = useMemo(
    () => eligibleApplicationsInTable.filter((a) => a.assignedEmployeeId === null),
    [eligibleApplicationsInTable]
  );

  const handleSaveWorkloadLimit = async (officer: AssignmentOfficerRow) => {
    const rawVal = limitDrafts[officer.userId] ?? String(officer.workloadLimit);
    const parsed = Number(rawVal);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
      setError(
        tr(
          lang,
          'Workload limit must be a whole number between 1 and 500.',
          'ಕಾರ್ಯಭಾರ ಮಿತಿ 1 ಮತ್ತು 500 ರ ನಡುವಿನ ಪೂರ್ಣ ಸಂಖ್ಯೆಯಾಗಿರಬೇಕು.'
        )
      );
      return;
    }
    setSavingLimitUserId(officer.userId);
    setError(null);
    try {
      await apiFetch(`/api/admin/employees/${officer.userId}/workload-limit`, {
        method: 'PATCH',
        token,
        body: { workloadLimit: parsed },
      });
      setResultSummary({
        message: tr(
          lang,
          `Updated workload limit for ${officer.fullName} (${officer.employeeCode}) to ${parsed} active applications.`,
          `${officer.fullName} (${officer.employeeCode}) ಅವರ ಕಾರ್ಯಭಾರ ಮಿತಿಯನ್ನು ${parsed} ಸಕ್ರಿಯ ಅರ್ಜಿಗಳಿಗೆ ನವೀಕರಿಸಲಾಗಿದೆ.`
        ),
        assignedCount: 0,
        isAdminOverride: false,
        perOfficerSummary: [],
        skippedDuplicateIds: [],
        skippedCompletedIds: [],
        skippedIneligibleIds: [],
      });
      await loadWorkspace();
      onDataChanged?.();
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to update officer workload limit.', 'ಅಧಿಕಾರಿಯ ಕಾರ್ಯಭಾರ ಮಿತಿಯನ್ನು ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    } finally {
      setSavingLimitUserId(null);
    }
  };

  const toggleSelectApp = (appId: number) => {
    setSelectedAppIds((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId]
    );
  };

  const selectQuickBatch = (count: number | 'all') => {
    const pool =
      mode === 'reassign'
        ? eligibleApplicationsInTable.filter((a) => a.assignedEmployeeId !== null)
        : unassignedEligibleInTable.length > 0
          ? unassignedEligibleInTable
          : eligibleApplicationsInTable;
    const ids = count === 'all' ? pool.map((a) => a.id) : pool.slice(0, count).map((a) => a.id);
    setSelectedAppIds(ids);
    if (mode !== 'selected' && mode !== 'reassign' && mode !== 'auto_distribute') {
      setMode('selected');
    }
  };

  const handleQuickSingleAssign = (app: AssignmentApplicationRow) => {
    setSelectedAppIds([app.id]);
    if (app.assignedEmployeeId) {
      setMode('reassign');
      setFromEmployeeId(String(app.assignedEmployeeId));
    } else {
      setMode('selected');
    }
    if (!officeId) setOfficeId(String(app.officeId));
    if (!departmentId) setDepartmentId(String(app.departmentId));
  };

  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResultSummary(null);

    if (adminOverride && overrideReason.trim().length < 5) {
      setError(
        tr(
          lang,
          'Authorised Admin Override requires a clear reason (at least 5 characters).',
          'ಅಧಿಕೃತ ಆಡಳಿತ ಓವರ್‌ರೈಡ್‌ಗೆ ಸ್ಪಷ್ಟ ಕಾರಣ (ಕನಿಷ್ಠ 5 ಅಕ್ಷರ) ಅಗತ್ಯವಿದೆ.'
        )
      );
      return;
    }

    const payload: Record<string, unknown> = {
      mode,
      adminOverride,
      ...(adminOverride ? { overrideReason: overrideReason.trim() } : {}),
    };

    if (officeId) payload.officeId = Number(officeId);
    if (departmentId) payload.departmentId = Number(departmentId);
    if (serviceId) payload.serviceId = Number(serviceId);

    if (mode === 'count') {
      const parsedCount = Number(countValue);
      if (!officeId || !departmentId || !targetEmployeeId || !Number.isInteger(parsedCount) || parsedCount < 1) {
        setError(
          tr(
            lang,
            'Select Municipal Office, Department, Target Officer, and a valid count (e.g. 3, 5, 10, 20, or custom).',
            'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ, ಇಲಾಖೆ, ಗುರಿ ಅಧಿಕಾರಿ ಮತ್ತು ಮಾನ್ಯ ಸಂಖ್ಯೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
          )
        );
        return;
      }
      payload.targetEmployeeId = Number(targetEmployeeId);
      payload.count = parsedCount;
    } else if (mode === 'all_eligible') {
      if (!officeId || !departmentId || !targetEmployeeId) {
        setError(
          tr(
            lang,
            'Select Municipal Office, Department, and Target Officer to assign all eligible applications.',
            'ಎಲ್ಲಾ ಅರ್ಹ ಅರ್ಜಿಗಳನ್ನು ನಿಯೋಜಿಸಲು ಕಚೇರಿ, ಇಲಾಖೆ ಮತ್ತು ಗುರಿ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
          )
        );
        return;
      }
      payload.targetEmployeeId = Number(targetEmployeeId);
    } else if (mode === 'selected') {
      if (!targetEmployeeId || selectedAppIds.length === 0) {
        setError(
          tr(
            lang,
            'Select at least one eligible application from the table and choose a Target Officer.',
            'ಕನಿಷ್ಠ ಒಂದು ಅರ್ಹ ಅರ್ಜಿಯನ್ನು ಮತ್ತು ಗುರಿ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
          )
        );
        return;
      }
      payload.targetEmployeeId = Number(targetEmployeeId);
      payload.applicationIds = selectedAppIds;
    } else if (mode === 'auto_distribute') {
      if (!officeId || !departmentId) {
        setError(
          tr(
            lang,
            'Select Municipal Office and Department for automatic workload-based distribution.',
            'ಸ್ವಯಂಚಾಲಿತ ಕಾರ್ಯಭಾರ ಹಂಚಿಕೆಗೆ ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
          )
        );
        return;
      }
      if (autoDistributeCount.trim()) {
        const parsed = Number(autoDistributeCount);
        if (!Number.isInteger(parsed) || parsed < 1) {
          setError(tr(lang, 'Enter a valid positive count or leave blank for all eligible.', 'ಮಾನ್ಯ ಧನಾತ್ಮಕ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'));
          return;
        }
        payload.count = parsed;
      }
      if (autoDistributeSelectedOfficers.length > 0) {
        payload.autoDistributeTargetIds = autoDistributeSelectedOfficers;
      }
      if (selectedAppIds.length > 0) {
        payload.applicationIds = selectedAppIds;
      }
    } else if (mode === 'category_mapping') {
      if (!officeId || !departmentId) {
        setError(
          tr(
            lang,
            'Select Municipal Office and Department before configuring category-to-officer assignments.',
            'ವರ್ಗ-ಆಧಾರಿತ ನಿಯೋಜನೆಗೆ ಮೊದಲು ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
          )
        );
        return;
      }
      const validMappings = categoryMappings
        .filter((m) => m.serviceId && m.employeeId)
        .map((m) => ({
          serviceId: Number(m.serviceId),
          employeeId: Number(m.employeeId),
          count:
            !m.count.trim() || m.count.trim().toLowerCase() === 'all'
              ? 'all'
              : Number(m.count),
        }));
      if (validMappings.length === 0) {
        setError(
          tr(
            lang,
            'Add at least one complete Category → Officer mapping row.',
            'ಕನಿಷ್ಠ ಒಂದು ವರ್ಗ → ಅಧಿಕಾರಿ ಮ್ಯಾಪಿಂಗ್ ಸೇರಿಸಿ.'
          )
        );
        return;
      }
      payload.categoryAssignments = validMappings;
    } else if (mode === 'reassign') {
      if (!fromEmployeeId && selectedAppIds.length === 0) {
        setError(
          tr(
            lang,
            'Choose a Source Officer or select pending applications in the table to reassign.',
            'ಮರುನಿಯೋಜನೆಗೆ ಮೂಲ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಪಟ್ಟಿಯಿಂದ ಬಾಕಿ ಅರ್ಜಿಗಳನ್ನು ಆರಿಸಿ.'
          )
        );
        return;
      }
      if (!autoDistributeReassign && !targetEmployeeId) {
        setError(
          tr(
            lang,
            'Choose a Target Officer or enable Automatic Workload Redistribution.',
            'ಗುರಿ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಸ್ವಯಂಚಾಲಿತ ಮರುಹಂಚಿಕೆಯನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿ.'
          )
        );
        return;
      }
      if (fromEmployeeId) payload.fromEmployeeId = Number(fromEmployeeId);
      if (selectedAppIds.length > 0) payload.applicationIds = selectedAppIds;
      if (autoDistributeReassign) {
        payload.autoDistributeReassign = true;
      } else {
        payload.targetEmployeeId = Number(targetEmployeeId);
      }
      if (reassignCount.trim()) {
        const parsed = Number(reassignCount);
        if (!Number.isInteger(parsed) || parsed < 1) {
          setError(tr(lang, 'Enter a valid positive number to reassign.', 'ಮಾನ್ಯ ಧನಾತ್ಮಕ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'));
          return;
        }
        payload.count = parsed;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<AssignmentResultSummary>('/api/admin/applications/assign', {
        method: 'POST',
        token,
        body: payload,
      });
      setResultSummary(res);
      setSelectedAppIds([]);
      setOverrideReason('');
      setAdminOverride(false);
      await loadWorkspace();
      onDataChanged?.();
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Application assignment failed.', 'ಅರ್ಜಿ ನಿಯೋಜನೆ ವಿಫಲವಾಗಿದೆ.'));
    } finally {
      setSubmitting(false);
    }
  };

  const addCategoryMappingRow = () => {
    setCategoryMappings((prev) => [
      ...prev,
      { id: `cat-${Date.now()}-${prev.length}`, serviceId: '', employeeId: '', count: 'all' },
    ]);
  };

  const updateCategoryMappingRow = (
    id: string,
    field: 'serviceId' | 'employeeId' | 'count',
    value: string
  ) => {
    setCategoryMappings((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const removeCategoryMappingRow = (id: string) => {
    setCategoryMappings((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const toggleAutoDistOfficer = (uid: number) => {
    setAutoDistributeSelectedOfficers((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Refresh */}
      <div className="bg-gradient-to-r from-[#07265E] via-[#0F3F91] to-[#1755BE] rounded-2xl p-5 text-white shadow-[0_6px_22px_rgba(7,38,94,0.22)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-amber-300" />
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight">
                {tr(
                  lang,
                  'Application Assignment & Officer Workload Management',
                  'ಅರ್ಜಿ ನಿಯೋಜನೆ ಮತ್ತು ಅಧಿಕಾರಿ ಕಾರ್ಯಭಾರ ನಿರ್ವಹಣೆ'
                )}
              </h1>
            </div>
            <p className="text-xs text-blue-100 max-w-3xl">
              {tr(
                lang,
                'Assign fixed batches (3, 5, 10, 20, custom), all eligible, selected items, category mappings, or workload-balanced distributions across Municipal Officers with per-officer capacity limits and audit trails.',
                'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗಳಿಗೆ ನಿಗದಿತ ಸಂಖ್ಯೆ (3, 5, 10, 20, ಕಸ್ಟಮ್), ಎಲ್ಲಾ ಅರ್ಹ, ಆಯ್ಕೆಮಾಡಿದ, ವರ್ಗ-ಆಧಾರಿತ ಅಥವಾ ಕಾರ್ಯಭಾರ-ಸಮತೋಲಿತ ಅರ್ಜಿಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ನಿಯೋಜಿಸಿ.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadWorkspace()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Refresh Live Data', 'ನೇರ ದತ್ತಾಂಶ ನವೀಕರಿಸಿ')}</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mt-4">
          <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5">
            <p className="text-[11px] text-blue-200 font-medium">
              {tr(lang, 'Unassigned Eligible', 'ನಿಯೋಜಿಸದ ಅರ್ಹ ಅರ್ಜಿಗಳು')}
            </p>
            <p className="text-2xl font-extrabold tabular-nums mt-0.5 text-amber-300">
              {workspace?.summary.unassignedEligible ?? 0}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5">
            <p className="text-[11px] text-blue-200 font-medium">
              {tr(lang, 'Assigned Active', 'ನಿಯೋಜಿತ ಸಕ್ರಿಯ ಅರ್ಜಿಗಳು')}
            </p>
            <p className="text-2xl font-extrabold tabular-nums mt-0.5 text-white">
              {workspace?.summary.assignedEligible ?? 0}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5">
            <p className="text-[11px] text-blue-200 font-medium">
              {tr(lang, 'Pending / In Progress', 'ಬಾಕಿ / ಪ್ರಗತಿಯಲ್ಲಿ')}
            </p>
            <p className="text-2xl font-extrabold tabular-nums mt-0.5 text-sky-200">
              {workspace?.summary.pendingCount ?? 0} / {workspace?.summary.inProgressCount ?? 0}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5">
            <p className="text-[11px] text-blue-200 font-medium">
              {tr(lang, 'Completed (Protected)', 'ಪೂರ್ಣಗೊಂಡ (ಸುರಕ್ಷಿತ)')}
            </p>
            <p className="text-2xl font-extrabold tabular-nums mt-0.5 text-emerald-300">
              {workspace?.summary.completedCount ?? 0}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 col-span-2 lg:col-span-1">
            <p className="text-[11px] text-blue-200 font-medium">
              {tr(lang, 'Officers · Remaining Cap.', 'ಅಧಿಕಾರಿಗಳು · ಉಳಿದ ಸಾಮರ್ಥ್ಯ')}
            </p>
            <p className="text-2xl font-extrabold tabular-nums mt-0.5 text-white">
              {workspace?.summary.eligibleOfficers ?? 0} ·{' '}
              <span className="text-emerald-300">{workspace?.summary.totalRemainingCapacity ?? 0}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Feedback & Errors */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-700 underline font-bold shrink-0 cursor-pointer"
          >
            {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
          </button>
        </div>
      )}

      {resultSummary && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{resultSummary.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setResultSummary(null)}
              className="text-emerald-800 underline font-bold shrink-0 cursor-pointer"
            >
              {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
            </button>
          </div>
          {resultSummary.perOfficerSummary.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {resultSummary.perOfficerSummary.map((s) => (
                <span
                  key={s.officerUserId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-semibold text-emerald-900"
                >
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                  {s.officerName} (+{s.assignedCount}) · {s.newActiveWorkload}/{s.workloadLimit}{' '}
                  {tr(lang, 'active', 'ಸಕ್ರಿಯ')}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 1. Scope Filters Bar: District -> Municipal Office -> Department -> Category */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[#07265E] flex items-center gap-1.5">
            <SlidersHorizontal className="w-4 h-4 text-blue-600" />
            {tr(
              lang,
              'Scope & Eligibility Filters (District · Municipal Office · Department · Category)',
              'ವ್ಯಾಪ್ತಿ ಮತ್ತು ಅರ್ಹತೆ ಫಿಲ್ಟರ್‌ಗಳು (ಜಿಲ್ಲೆ · ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ · ಇಲಾಖೆ · ವರ್ಗ)'
            )}
          </h2>
          {(districtId || officeId || departmentId || serviceId || statusFilter !== 'all' || assignmentState !== 'all' || filterOfficerId || search) && (
            <button
              type="button"
              onClick={() => {
                setDistrictId('');
                setOfficeId('');
                setDepartmentId('');
                setServiceId('');
                setStatusFilter('all');
                setAssignmentState('all');
                setFilterOfficerId('');
                setSearch('');
              }}
              className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              {tr(lang, 'Reset All Filters', 'ಎಲ್ಲಾ ಫಿಲ್ಟರ್ ಮರುಹೊಂದಿಸಿ')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {tr(lang, 'District', 'ಜಿಲ್ಲೆ')}
            </label>
            <SearchableLocationSelect
              kind="district"
              lang={lang}
              value={districtId}
              onChange={(nextDist) => {
                setDistrictId(nextDist);
                if (
                  officeId &&
                  nextDist &&
                  !referenceData?.offices.some(
                    (o) => String(o.id) === officeId && String(o.districtId) === nextDist
                  )
                ) {
                  setOfficeId('');
                }
              }}
              emptyOption={{ value: '', label: tr(lang, 'All 31 Districts', 'ಎಲ್ಲಾ 31 ಜಿಲ್ಲೆಗಳು') }}
              options={(referenceData?.districts || []).map((d) => ({
                value: String(d.id),
                label: localizedName(lang, d),
                searchText: buildLocationSearchText(d),
              }))}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {tr(lang, 'Municipal Office', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')}
            </label>
            <select
              value={officeId}
              onChange={(e) => {
                setOfficeId(e.target.value);
                setTargetEmployeeId('');
                setFromEmployeeId('');
              }}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
            >
              <option value="">{tr(lang, 'All Municipal Offices', 'ಎಲ್ಲಾ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳು')}</option>
              {officesForDistrict.map((o) => (
                <option key={o.id} value={o.id}>
                  {localizedName(lang, o)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {tr(lang, 'Department', 'ಇಲಾಖೆ')}
            </label>
            <select
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setServiceId('');
                setTargetEmployeeId('');
                setFromEmployeeId('');
              }}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
            >
              <option value="">{tr(lang, 'All Departments', 'ಎಲ್ಲಾ ಇಲಾಖೆಗಳು')}</option>
              {(referenceData?.departments || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {localizedName(lang, d)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {tr(lang, 'Application Category (Service)', 'ಅರ್ಜಿ ವರ್ಗ (ಸೇವೆ)')}
            </label>
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
            >
              <option value="">{tr(lang, 'All Service Categories', 'ಎಲ್ಲಾ ಸೇವಾ ವರ್ಗಗಳು')}</option>
              {servicesForDepartment.map((s) => (
                <option key={s.id} value={s.id}>
                  {localizedName(lang, s)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {tr(lang, 'Assignment State', 'ನಿಯೋಜನೆ ಸ್ಥಿತಿ')}
            </label>
            <select
              value={assignmentState}
              onChange={(e) =>
                setAssignmentState(e.target.value as 'all' | 'unassigned' | 'assigned')
              }
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
            >
              <option value="all">{tr(lang, 'All Applications', 'ಎಲ್ಲಾ ಅರ್ಜಿಗಳು')}</option>
              <option value="unassigned">{tr(lang, 'Unassigned Only', 'ನಿಯೋಜಿಸದವು ಮಾತ್ರ')}</option>
              <option value="assigned">{tr(lang, 'Assigned Only', 'ನಿಯೋಜಿತವು ಮಾತ್ರ')}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {tr(lang, 'Application Status', 'ಅರ್ಜಿ ಸ್ಥಿತಿ')}
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
            >
              <option value="all">{tr(lang, 'All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು')}</option>
              <option value="eligible">{tr(lang, 'Eligible Only (Pending / In Progress)', 'ಅರ್ಹ ಮಾತ್ರ (ಬಾಕಿ / ಪ್ರಗತಿ)')}</option>
              <option value="submitted">{translateStatus(lang, 'submitted')}</option>
              <option value="under_review">{translateStatus(lang, 'under_review')}</option>
              <option value="missing_documents">{translateStatus(lang, 'missing_documents')}</option>
              <option value="completed_closed">{tr(lang, 'Completed / Approved / Rejected', 'ಪೂರ್ಣಗೊಂಡ / ಅನುಮೋದಿತ / ತಿರಸ್ಕೃತ')}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {tr(lang, 'Assigned Officer Filter', 'ನಿಯೋಜಿತ ಅಧಿಕಾರಿ ಫಿಲ್ಟರ್')}
            </label>
            <select
              value={filterOfficerId}
              onChange={(e) => setFilterOfficerId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
            >
              <option value="">{tr(lang, 'Any Officer', 'ಯಾವುದೇ ಅಧಿಕಾರಿ')}</option>
              {(workspace?.officers || []).map((o) => (
                <option key={o.userId} value={o.userId}>
                  {o.fullName} ({o.employeeCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {tr(lang, 'Search Application / Citizen', 'ಅರ್ಜಿ / ನಾಗರಿಕ ಹುಡುಕಿ')}
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(lang, 'APP #, Token, Citizen...', 'ಅರ್ಜಿ ಸಂಖ್ಯೆ, ಟೋಕನ್, ನಾಗರಿಕ...')}
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 2. Officer Workload Management & Per-Officer Workload Limits */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#07265E] flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              {tr(
                lang,
                `Municipal Officer Workload & Capacity Limits (${workspace?.officers.length ?? 0})`,
                `ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಕಾರ್ಯಭಾರ ಮತ್ತು ಸಾಮರ್ಥ್ಯ ಮಿತಿಗಳು (${workspace?.officers.length ?? 0})`
              )}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {tr(
                lang,
                'Live counts of Total Assigned, Pending, In Progress, Completed, and Remaining Capacity. Configure an individual workload limit for each officer.',
                'ಪ್ರತಿ ಅಧಿಕಾರಿಯ ಒಟ್ಟು, ಬಾಕಿ, ಪ್ರಗತಿಯಲ್ಲಿರುವ, ಪೂರ್ಣಗೊಂಡ ಮತ್ತು ಉಳಿದ ಸಾಮರ್ಥ್ಯ. ಪ್ರತಿ ಅಧಿಕಾರಿಗೆ ಪ್ರತ್ಯೇಕ ಕಾರ್ಯಭಾರ ಮಿತಿಯನ್ನು ನಿಗದಿಪಡಿಸಿ.'
              )}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4">{tr(lang, 'Municipal Officer', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Office & Department', 'ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆ')}</th>
                <th className="py-2.5 px-3 text-center">{tr(lang, 'Total', 'ಒಟ್ಟು')}</th>
                <th className="py-2.5 px-3 text-center">{tr(lang, 'Pending', 'ಬಾಕಿ')}</th>
                <th className="py-2.5 px-3 text-center">{tr(lang, 'In Progress', 'ಪ್ರಗತಿಯಲ್ಲಿ')}</th>
                <th className="py-2.5 px-3 text-center">{tr(lang, 'Completed', 'ಪೂರ್ಣ')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Capacity & Remaining', 'ಸಾಮರ್ಥ್ಯ ಮತ್ತು ಉಳಿದದ್ದು')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Categories Handled', 'ನಿರ್ವಹಿಸುವ ವರ್ಗಗಳು')}</th>
                <th className="py-2.5 px-4 text-right">{tr(lang, 'Workload Limit', 'ಕಾರ್ಯಭಾರ ಮಿತಿ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(workspace?.officers || []).length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    {tr(
                      lang,
                      'No Municipal Officers match the selected District, Office, and Department.',
                      'ಆಯ್ಕೆಮಾಡಿದ ಜಿಲ್ಲೆ, ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಗೆ ಯಾವುದೇ ಅಧಿಕಾರಿಗಳು ಕಂಡುಬಂದಿಲ್ಲ.'
                    )}
                  </td>
                </tr>
              ) : (
                (workspace?.officers || []).map((o) => {
                  const pct = Math.min(100, o.utilizationPct);
                  const barColor = o.isOverCapacity
                    ? 'bg-rose-600'
                    : o.remainingCapacity === 0
                      ? 'bg-rose-500'
                      : pct >= 75
                        ? 'bg-amber-500'
                        : 'bg-emerald-600';
                  return (
                    <tr key={o.userId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{o.fullName}</span>
                          {!o.isEligibleOfficer && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                              {tr(lang, 'Inactive', 'ನಿಷ್ಕ್ರಿಯ')}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {o.employeeCode} · {o.counterNumber}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-slate-800">{o.officeNameEn}</p>
                        <p className="text-[10px] text-slate-500">{o.districtNameEn}</p>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {(o.assignedDepartments && o.assignedDepartments.length > 0
                            ? o.assignedDepartments
                            : [
                                {
                                  departmentId: o.departmentId,
                                  code: '',
                                  nameEn: o.departmentNameEn,
                                  nameKn: o.departmentNameEn,
                                  isPrimary: true,
                                },
                              ]
                          ).map((d) => (
                            <span
                              key={d.departmentId}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                d.isPrimary
                                  ? 'bg-[#07265E] text-white'
                                  : 'bg-indigo-50 border border-indigo-200 text-indigo-900'
                              }`}
                            >
                              {lang === 'kn' ? d.nameKn : d.nameEn}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">
                        {o.totalAssigned}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-amber-700">
                        {o.pendingCount}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-blue-700">
                        {o.inProgressCount}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-emerald-700">
                        {o.completedCount}
                      </td>
                      <td className="py-3 px-3 min-w-[165px]">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-slate-700 tabular-nums">
                            {o.activeWorkload} / {o.workloadLimit} {tr(lang, 'active', 'ಸಕ್ರಿಯ')}
                          </span>
                          <span
                            className={`tabular-nums font-bold ${
                              o.remainingCapacity === 0 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {o.remainingCapacity} {tr(lang, 'left', 'ಬಾಕಿ')}
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mt-1">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3 max-w-[240px]">
                        {o.departmentBreakdown && o.departmentBreakdown.length > 0 ? (
                          <div className="space-y-1">
                            {o.departmentBreakdown.map((deptLoad) => (
                              <div
                                key={deptLoad.departmentId}
                                className="flex items-center justify-between gap-2 px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[10px]"
                                title={`${deptLoad.departmentNameEn}: ${deptLoad.pendingCount} pending, ${deptLoad.inProgressCount} in progress, ${deptLoad.completedCount} completed`}
                              >
                                <span className="font-semibold text-[#07265E] truncate">
                                  {lang === 'kn' ? deptLoad.departmentNameKn : deptLoad.departmentNameEn}
                                </span>
                                <span className="font-mono font-bold text-slate-700 shrink-0 tabular-nums">
                                  {deptLoad.activeWorkload}A / {deptLoad.completedCount}C
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : o.categoryBreakdown.length === 0 ? (
                          <span className="text-[11px] text-slate-400">
                            {tr(lang, 'No assigned apps', 'ಅರ್ಜಿಗಳಿಲ್ಲ')}
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {o.categoryBreakdown.slice(0, 3).map((cat) => (
                              <span
                                key={cat.serviceId}
                                className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-semibold text-[#07265E]"
                                title={`${cat.serviceNameEn}: ${cat.active ?? cat.pending ?? 0} active, ${cat.completed} completed`}
                              >
                                {cat.serviceNameEn} ({cat.total})
                              </span>
                            ))}
                            {o.categoryBreakdown.length > 3 && (
                              <span className="text-[10px] text-slate-500 font-semibold">
                                +{o.categoryBreakdown.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={500}
                            aria-label={`Workload limit for ${o.fullName}`}
                            value={limitDrafts[o.userId] ?? String(o.workloadLimit)}
                            onChange={(e) =>
                              setLimitDrafts((prev) => ({ ...prev, [o.userId]: e.target.value }))
                            }
                            className="w-16 px-2 py-1 text-xs font-mono font-bold text-center rounded-lg border border-slate-300 bg-white"
                          />
                          <button
                            type="button"
                            disabled={savingLimitUserId === o.userId}
                            onClick={() => handleSaveWorkloadLimit(o)}
                            className="px-2.5 py-1 rounded-lg bg-[#07265E] hover:bg-[#0F3F91] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {savingLimitUserId === o.userId
                              ? tr(lang, 'Saving...', 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...')
                              : tr(lang, 'Set Limit', 'ಮಿತಿ ನಿಗದಿ')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Flexible Assignment Controls Workbench */}
      <form
        onSubmit={handleSubmitAssignment}
        className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <h2 className="text-sm font-bold text-[#07265E] flex items-center gap-2">
            <Scale className="w-4 h-4 text-blue-600" />
            {tr(lang, 'Flexible Application Assignment Controls', 'ಹೊಂದಿಕೊಳ್ಳುವ ಅರ್ಜಿ ನಿಯೋಜನೆ ನಿಯಂತ್ರಣಗಳು')}
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {tr(
              lang,
              'Choose an assignment mode below. Duplicate assignments and transferring completed/rejected applications are automatically prevented.',
              'ಕೆಳಗಿನ ನಿಯೋಜನೆ ವಿಧಾನವನ್ನು ಆರಿಸಿ. ನಕಲು ನಿಯೋಜನೆ ಮತ್ತು ಪೂರ್ಣಗೊಂಡ/ತಿರಸ್ಕೃತ ಅರ್ಜಿಗಳ ವರ್ಗಾವಣೆಯನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತಡೆಯಲಾಗುತ್ತದೆ.'
            )}
          </p>
        </div>

        {/* Mode Selector Tabs */}
        <div className="px-5 pt-4 flex flex-wrap gap-2">
          {(
            [
              { id: 'count', label: tr(lang, 'Assign Exact Count (3, 5, 10, 20, Custom)', 'ನಿಗದಿತ ಸಂಖ್ಯೆ (3, 5, 10, 20, ಕಸ್ಟಮ್)') },
              { id: 'all_eligible', label: tr(lang, 'Assign All Eligible', 'ಎಲ್ಲಾ ಅರ್ಹ ಅರ್ಜಿಗಳು') },
              {
                id: 'selected',
                label: tr(
                  lang,
                  `Assign Selected (${selectedAppIds.length})`,
                  `ಆಯ್ಕೆಮಾಡಿದವು (${selectedAppIds.length})`
                ),
              },
              { id: 'auto_distribute', label: tr(lang, 'Auto-Distribute by Workload', 'ಸ್ವಯಂಚಾಲಿತ ಕಾರ್ಯಭಾರ ಹಂಚಿಕೆ') },
              { id: 'category_mapping', label: tr(lang, 'Assign by Category', 'ವರ್ಗ ಆಧಾರಿತ ನಿಯೋಜನೆ') },
              { id: 'reassign', label: tr(lang, 'Reassign Pending', 'ಬಾಕಿ ಮರುನಿಯೋಜನೆ') },
            ] as const
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#07265E] text-white border-[#07265E] shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50 hover:border-blue-300'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="p-5 space-y-4">
          {/* Scope reminder when Office or Dept needed */}
          {(mode === 'count' ||
            mode === 'all_eligible' ||
            mode === 'auto_distribute' ||
            mode === 'category_mapping') &&
            (!officeId || !departmentId) && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {tr(
                    lang,
                    'Select both a Municipal Office and a Department in the Scope Filters above so only eligible applications and officers for that office & department are matched.',
                    'ಅರ್ಹ ಅರ್ಜಿಗಳು ಮತ್ತು ಅಧಿಕಾರಿಗಳನ್ನು ಹೊಂದಿಸಲು ಮೇಲಿನ ಫಿಲ್ಟರ್‌ಗಳಲ್ಲಿ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
                  )}
                </span>
              </div>
            )}

          {/* MODE 1: EXACT / CUSTOM COUNT */}
          {mode === 'count' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  {tr(lang, 'Number of Eligible Applications to Assign', 'ನಿಯೋಜಿಸಬೇಕಾದ ಅರ್ಹ ಅರ್ಜಿಗಳ ಸಂಖ್ಯೆ')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {[3, 5, 10, 20].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCountValue(String(preset))}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold border cursor-pointer ${
                        countValue === String(preset)
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-blue-50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">
                      {tr(lang, 'Custom:', 'ಕಸ್ಟಮ್:')}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={countValue}
                      onChange={(e) => setCountValue(e.target.value)}
                      className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-300 bg-white"
                      placeholder="e.g. 7"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  {tr(
                    lang,
                    `Currently ${unassignedEligibleInTable.length} unassigned eligible application(s) match your active scope filters.`,
                    `ಪ್ರಸ್ತುತ ${unassignedEligibleInTable.length} ನಿಯೋಜಿಸದ ಅರ್ಹ ಅರ್ಜಿಗಳು ಲಭ್ಯವಿವೆ.`
                  )}
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  {tr(lang, 'Target Municipal Officer', 'ಗುರಿ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ')}
                </label>
                <select
                  value={targetEmployeeId}
                  onChange={(e) => setTargetEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">{tr(lang, 'Select eligible Municipal Officer...', 'ಅರ್ಹ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ...')}</option>
                  {scopedTargetOfficers.map((o) => (
                    <option key={o.userId} value={o.userId}>
                      {o.fullName} ({o.employeeCode}) — {o.activeWorkload}/{o.workloadLimit} active ({o.remainingCapacity} left)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* MODE 2: ASSIGN ALL ELIGIBLE */}
          {mode === 'all_eligible' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-end">
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#07265E]">
                <p className="font-bold">
                  {tr(lang, 'Assign All Unassigned Eligible Applications', 'ಎಲ್ಲಾ ನಿಯೋಜಿಸದ ಅರ್ಹ ಅರ್ಜಿಗಳನ್ನು ನಿಯೋಜಿಸಿ')}
                </p>
                <p className="text-[11px] text-slate-600 mt-1">
                  {tr(
                    lang,
                    `${unassignedEligibleInTable.length} unassigned eligible application(s) in the selected Office, Department${serviceId ? ', and Category' : ''} will be assigned to the chosen officer (respecting workload limit unless Override is enabled).`,
                    `ಆಯ್ಕೆಮಾಡಿದ ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಯಲ್ಲಿನ ${unassignedEligibleInTable.length} ನಿಯೋಜಿಸದ ಅರ್ಹ ಅರ್ಜಿಗಳನ್ನು ನಿಯೋಜಿಸಲಾಗುತ್ತದೆ.`
                  )}
                </p>
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  {tr(lang, 'Target Municipal Officer', 'ಗುರಿ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ')}
                </label>
                <select
                  value={targetEmployeeId}
                  onChange={(e) => setTargetEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">{tr(lang, 'Select eligible Municipal Officer...', 'ಅರ್ಹ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ...')}</option>
                  {scopedTargetOfficers.map((o) => (
                    <option key={o.userId} value={o.userId}>
                      {o.fullName} ({o.employeeCode}) — {o.activeWorkload}/{o.workloadLimit} active ({o.remainingCapacity} left)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* MODE 3: ASSIGN SELECTED (INDIVIDUAL OR BULK) */}
          {mode === 'selected' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-end">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                <p className="font-bold text-slate-800">
                  {tr(
                    lang,
                    `Selected Applications: ${selectedAppIds.length}`,
                    `ಆಯ್ಕೆಮಾಡಿದ ಅರ್ಜಿಗಳು: ${selectedAppIds.length}`
                  )}
                </p>
                <p className="text-[11px] text-slate-600">
                  {tr(
                    lang,
                    'Use checkboxes in the Applications table below to select 1 application (individual) or multiple applications (bulk), or use quick-select presets:',
                    'ಕೆಳಗಿನ ಪಟ್ಟಿಯಲ್ಲಿ ಒಂದೇ ಅಥವಾ ಅನೇಕ ಅರ್ಜಿಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ:'
                  )}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[3, 5, 10, 20].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => selectQuickBatch(n)}
                      className="px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:bg-blue-50 text-[11px] font-bold text-[#07265E] cursor-pointer"
                    >
                      {tr(lang, `Select ${n}`, `${n} ಆಯ್ಕೆ`)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => selectQuickBatch('all')}
                    className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 hover:bg-blue-100 text-[11px] font-bold text-[#07265E] cursor-pointer"
                  >
                    {tr(lang, 'Select All Eligible', 'ಎಲ್ಲಾ ಅರ್ಹ ಆಯ್ಕೆ')}
                  </button>
                  {selectedAppIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedAppIds([])}
                      className="px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700 cursor-pointer"
                    >
                      {tr(lang, 'Clear', 'ತೆರವು')}
                    </button>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  {tr(lang, 'Target Municipal Officer', 'ಗುರಿ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ')}
                </label>
                <select
                  value={targetEmployeeId}
                  onChange={(e) => setTargetEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">{tr(lang, 'Select eligible Municipal Officer...', 'ಅರ್ಹ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ...')}</option>
                  {scopedTargetOfficers.map((o) => (
                    <option key={o.userId} value={o.userId}>
                      {o.fullName} ({o.employeeCode}) — {o.officeNameEn} · {o.departmentNameEn} ({o.remainingCapacity} left)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* MODE 4: AUTO-DISTRIBUTE BY CURRENT WORKLOAD */}
          {mode === 'auto_distribute' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {tr(
                      lang,
                      'Max Applications to Distribute (Optional — leave blank for all eligible)',
                      'ಹಂಚಬೇಕಾದ ಗರಿಷ್ಠ ಅರ್ಜಿಗಳು (ಖಾಲಿ ಬಿಟ್ಟರೆ ಎಲ್ಲಾ ಅರ್ಹ)'
                    )}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAutoDistributeCount('')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        autoDistributeCount === ''
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {tr(lang, 'All', 'ಎಲ್ಲಾ')}
                    </button>
                    {[3, 5, 10, 20].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setAutoDistributeCount(String(n))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                          autoDistributeCount === String(n)
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={autoDistributeCount}
                      onChange={(e) => setAutoDistributeCount(e.target.value)}
                      placeholder={tr(lang, 'Custom', 'ಕಸ್ಟಮ್')}
                      className="w-24 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-[#07265E]">
                  <p className="font-bold">
                    {tr(lang, 'Balanced Workload Algorithm', 'ಸಮತೋಲಿತ ಕಾರ್ಯಭಾರ ವಿತರಣೆ')}
                  </p>
                  <p className="mt-1 text-slate-700">
                    {tr(
                      lang,
                      'Automatically assigns each eligible application to the officer with the highest remaining capacity and lowest active load without exceeding any officer limit.',
                      'ಪ್ರತಿ ಅರ್ಹ ಅರ್ಜಿಯನ್ನು ಅತಿ ಹೆಚ್ಚು ಉಳಿದ ಸಾಮರ್ಥ್ಯ ಮತ್ತು ಕಡಿಮೆ ಸಕ್ರಿಯ ಕಾರ್ಯಭಾರ ಹೊಂದಿರುವ ಅಧಿಕಾರಿಗೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಹಂಚುತ್ತದೆ.'
                    )}
                  </p>
                </div>
              </div>

              {scopedTargetOfficers.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-700">
                    {tr(
                      lang,
                      'Eligible Officers in Pool (leave unchecked to include all eligible officers in this office & department):',
                      'ಅರ್ಹ ಅಧಿಕಾರಿಗಳು (ಎಲ್ಲರನ್ನೂ ಸೇರಿಸಲು ಆಯ್ಕೆ ಮಾಡದೆ ಬಿಡಿ):'
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {scopedTargetOfficers.map((o) => {
                      const checked = autoDistributeSelectedOfficers.includes(o.userId);
                      return (
                        <label
                          key={o.userId}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                            checked
                              ? 'bg-blue-50 border-blue-400 text-[#07265E] font-bold'
                              : 'bg-white border-slate-300 text-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAutoDistOfficer(o.userId)}
                          />
                          <span>
                            {o.fullName} ({o.remainingCapacity} {tr(lang, 'cap left', 'ಉಳಿದಿದೆ')})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MODE 5: ASSIGN DIFFERENT CATEGORIES TO DIFFERENT OFFICERS */}
          {mode === 'category_mapping' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-blue-600" />
                  {tr(
                    lang,
                    'Map Application Categories (Services) to Specific Municipal Officers',
                    'ವಿವಿಧ ಅರ್ಜಿ ವರ್ಗಗಳನ್ನು (ಸೇವೆಗಳನ್ನು) ವಿವಿಧ ಅಧಿಕಾರಿಗಳಿಗೆ ನಿಯೋಜಿಸಿ'
                  )}
                </p>
                <button
                  type="button"
                  onClick={addCategoryMappingRow}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-[#07265E] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {tr(lang, 'Add Category Row', 'ವರ್ಗ ಸಾಲು ಸೇರಿಸಿ')}
                </button>
              </div>

              <div className="space-y-2">
                {categoryMappings.map((row) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center p-3 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <div className="md:col-span-5">
                      <select
                        value={row.serviceId}
                        onChange={(e) =>
                          updateCategoryMappingRow(row.id, 'serviceId', e.target.value)
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="">{tr(lang, 'Select Application Category...', 'ಅರ್ಜಿ ವರ್ಗ ಆಯ್ಕೆಮಾಡಿ...')}</option>
                        {servicesForDepartment.map((s) => (
                          <option key={s.id} value={s.id}>
                            {localizedName(lang, s)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-4">
                      <select
                        value={row.employeeId}
                        onChange={(e) =>
                          updateCategoryMappingRow(row.id, 'employeeId', e.target.value)
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="">{tr(lang, 'Assign to Officer...', 'ಅಧಿಕಾರಿ ಆಯ್ಕೆಮಾಡಿ...')}</option>
                        {scopedTargetOfficers.map((o) => (
                          <option key={o.userId} value={o.userId}>
                            {o.fullName} ({o.remainingCapacity} left)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <input
                        type="text"
                        value={row.count}
                        onChange={(e) => updateCategoryMappingRow(row.id, 'count', e.target.value)}
                        placeholder={tr(lang, 'all or 3, 5...', 'ಎಲ್ಲಾ ಅಥವಾ 3, 5...')}
                        title={tr(lang, 'Enter "all" or a number like 3, 5, 10', '"all" ಅಥವಾ 3, 5, 10 ನಮೂದಿಸಿ')}
                        className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div className="md:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeCategoryMappingRow(row.id)}
                        disabled={categoryMappings.length <= 1}
                        className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                        aria-label={tr(lang, 'Remove category mapping row', 'ವರ್ಗ ಮ್ಯಾಪಿಂಗ್ ಸಾಲನ್ನು ತೆಗೆದುಹಾಕಿ')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MODE 6: REASSIGN PENDING APPLICATIONS */}
          {mode === 'reassign' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  {tr(
                    lang,
                    'Protection Active: Only pending and in-progress applications (Submitted, Under Review, Missing Documents) are transferred. Approved, Rejected, and Completed applications are strictly preserved with their original officer.',
                    'ರಕ್ಷಣೆ ಸಕ್ರಿಯವಾಗಿದೆ: ಬಾಕಿ ಮತ್ತು ಪ್ರಗತಿಯಲ್ಲಿರುವ ಅರ್ಜಿಗಳನ್ನು ಮಾತ್ರ ವರ್ಗಾಯಿಸಲಾಗುತ್ತದೆ. ಅನುಮೋದಿತ, ತಿರಸ್ಕೃತ ಮತ್ತು ಪೂರ್ಣಗೊಂಡ ಅರ್ಜಿಗಳನ್ನು ವರ್ಗಾಯಿಸಲಾಗುವುದಿಲ್ಲ.'
                  )}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {tr(lang, 'From Municipal Officer (or select rows below)', 'ಮೂಲ ಅಧಿಕಾರಿ (ಅಥವಾ ಕೆಳಗೆ ಆಯ್ಕೆಮಾಡಿ)')}
                  </label>
                  <select
                    value={fromEmployeeId}
                    onChange={(e) => setFromEmployeeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="">{tr(lang, 'Use Selected Rows / Any Officer', 'ಆಯ್ಕೆಮಾಡಿದ ಸಾಲುಗಳು / ಯಾವುದೇ ಅಧಿಕಾರಿ')}</option>
                    {(workspace?.officers || []).map((o) => (
                      <option key={o.userId} value={o.userId}>
                        {o.fullName} ({o.employeeCode}) — {o.activeWorkload} active
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {tr(lang, 'Target Municipal Officer', 'ಗುರಿ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ')}
                  </label>
                  <select
                    value={targetEmployeeId}
                    disabled={autoDistributeReassign}
                    onChange={(e) => setTargetEmployeeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                  >
                    <option value="">{tr(lang, 'Select Target Officer...', 'ಗುರಿ ಅಧಿಕಾರಿ ಆಯ್ಕೆಮಾಡಿ...')}</option>
                    {scopedTargetOfficers
                      .filter((o) => String(o.userId) !== fromEmployeeId)
                      .map((o) => (
                        <option key={o.userId} value={o.userId}>
                          {o.fullName} ({o.employeeCode}) — {o.remainingCapacity} left
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {tr(lang, 'Count to Reassign (blank = all pending)', 'ಮರುನಿಯೋಜನೆ ಸಂಖ್ಯೆ (ಖಾಲಿ = ಎಲ್ಲಾ ಬಾಕಿ)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={reassignCount}
                    onChange={(e) => setReassignCount(e.target.value)}
                    placeholder={tr(lang, 'e.g. 3, 5 or blank', 'ಉದಾ. 3, 5 ಅಥವಾ ಖಾಲಿ')}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDistributeReassign}
                  onChange={(e) => setAutoDistributeReassign(e.target.checked)}
                />
                <span>
                  {tr(
                    lang,
                    'Automatically redistribute pending applications evenly across other eligible officers in the same office & department',
                    'ಅದೇ ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆಯ ಇತರ ಅರ್ಹ ಅಧಿಕಾರಿಗಳಿಗೆ ಬಾಕಿ ಅರ್ಜಿಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಹಂಚಿ'
                  )}
                </span>
              </label>
            </div>
          )}

          {/* Authorised Admin Override + Submit Bar */}
          <div className="pt-3 border-t border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="flex-1 space-y-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adminOverride}
                  onChange={(e) => setAdminOverride(e.target.checked)}
                  className="rounded border-slate-400"
                />
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                <span>
                  {tr(
                    lang,
                    'Enable Authorised Admin Override (bypass workload limit / cross-department lock with audit reason)',
                    'ಅಧಿಕೃತ ಆಡಳಿತ ಓವರ್‌ರೈಡ್ ಸಕ್ರಿಯಗೊಳಿಸಿ (ಕಾರಣದೊಂದಿಗೆ ಆಡಿಟ್ ಲಾಗ್)'
                  )}
                </span>
              </label>
              {adminOverride && (
                <input
                  type="text"
                  required
                  minLength={5}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder={tr(
                    lang,
                    'Mandatory Admin Override justification (e.g. Urgent SLA deadline / officer on emergency leave)...',
                    'ಕಡ್ಡಾಯ ಆಡಳಿತ ಓವರ್‌ರೈಡ್ ಕಾರಣ (ಉದಾ. ತುರ್ತು SLA ಗಡುವು)...'
                  )}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-amber-400 bg-amber-50/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0F3F91] to-[#1755BE] hover:from-[#0B3275] hover:to-[#12459C] text-white text-xs font-extrabold shadow-sm transition-all cursor-pointer disabled:opacity-60 shrink-0"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>
                {submitting
                  ? tr(lang, 'Processing Assignment...', 'ನಿಯೋಜನೆ ಪ್ರಕ್ರಿಯೆಯಲ್ಲಿದೆ...')
                  : mode === 'reassign'
                    ? tr(lang, 'Execute Pending Reassignment', 'ಬಾಕಿ ಮರುನಿಯೋಜನೆ ಕಾರ್ಯಗತಗೊಳಿಸಿ')
                    : mode === 'auto_distribute'
                      ? tr(lang, 'Run Workload Auto-Distribution', 'ಕಾರ್ಯಭಾರ ಸ್ವಯಂ-ಹಂಚಿಕೆ ಚಾಲನೆ')
                      : tr(lang, 'Execute Application Assignment', 'ಅರ್ಜಿ ನಿಯೋಜನೆ ಕಾರ್ಯಗತಗೊಳಿಸಿ')}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* 4. Eligible & Existing Applications Selection Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#07265E]">
              {tr(
                lang,
                `Applications Queue (${workspace?.applications.length ?? 0})`,
                `ಅರ್ಜಿಗಳ ಪಟ್ಟಿ (${workspace?.applications.length ?? 0})`
              )}
            </h2>
            <p className="text-[11px] text-slate-500">
              {tr(
                lang,
                'Select individual or bulk eligible applications for assignment, or inspect current officer allocation.',
                'ನಿಯೋಜನೆಗಾಗಿ ವೈಯಕ್ತಿಕ ಅಥವಾ ಸಮೂಹ ಅರ್ಹ ಅರ್ಜಿಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[3, 5, 10, 20].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => selectQuickBatch(n)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-blue-50 text-[11px] font-bold text-[#07265E] cursor-pointer"
              >
                {tr(lang, `Pick ${n}`, `${n} ಆರಿಸಿ`)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => selectQuickBatch('all')}
              className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 text-[11px] font-bold text-[#07265E] cursor-pointer"
            >
              {tr(lang, 'Pick All Eligible', 'ಎಲ್ಲಾ ಅರ್ಹ ಆರಿಸಿ')}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label={tr(lang, 'Select all eligible applications', 'ಎಲ್ಲಾ ಅರ್ಹ ಅರ್ಜಿಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ')}
                    checked={
                      eligibleApplicationsInTable.length > 0 &&
                      eligibleApplicationsInTable.every((a) => selectedAppIds.includes(a.id))
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedAppIds(eligibleApplicationsInTable.map((a) => a.id));
                      } else {
                        setSelectedAppIds([]);
                      }
                    }}
                  />
                </th>
                <th className="py-2.5 px-3">{tr(lang, 'Application & Token', 'ಅರ್ಜಿ ಮತ್ತು ಟೋಕನ್')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Citizen', 'ನಾಗರಿಕ')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Category (Service)', 'ವರ್ಗ (ಸೇವೆ)')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Office & Department', 'ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆ')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Assigned Officer', 'ನಿಯೋಜಿತ ಅಧಿಕಾರಿ')}</th>
                <th className="py-2.5 px-4 text-right">{tr(lang, 'Quick Action', 'ತ್ವರಿತ ಕ್ರಿಯೆ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(workspace?.applications || []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    {tr(lang, 'No applications match the active filters.', 'ಸಕ್ರಿಯ ಫಿಲ್ಟರ್‌ಗಳಿಗೆ ಯಾವುದೇ ಅರ್ಜಿಗಳಿಲ್ಲ.')}
                  </td>
                </tr>
              ) : (
                (workspace?.applications || []).map((app) => {
                  const isChecked = selectedAppIds.includes(app.id);
                  return (
                    <tr
                      key={app.id}
                      className={`${
                        isChecked ? 'bg-blue-50/70' : 'hover:bg-slate-50/70'
                      } transition-colors`}
                    >
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          disabled={!app.isEligibleForAssignment}
                          checked={isChecked}
                          onChange={() => toggleSelectApp(app.id)}
                          title={
                            app.isEligibleForAssignment
                              ? tr(lang, 'Select application', 'ಅರ್ಜಿ ಆಯ್ಕೆಮಾಡಿ')
                              : tr(
                                  lang,
                                  'Completed/rejected applications are protected from reassignment',
                                  'ಪೂರ್ಣಗೊಂಡ/ತಿರಸ್ಕೃತ ಅರ್ಜಿಗಳನ್ನು ಮರುನಿಯೋಜಿಸಲಾಗುವುದಿಲ್ಲ'
                                )
                          }
                        />
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-mono font-bold text-[#07265E]">{app.applicationNumber}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {app.tokenNumber} · {app.appointmentDate} · {app.documentCount}{' '}
                          {tr(lang, 'doc(s)', 'ದಾಖಲೆ')}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-900">{app.citizen.fullName}</p>
                        <p className="text-[11px] text-slate-500">
                          {app.citizen.mobile || app.citizen.email}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-900">
                          {lang === 'kn' ? app.serviceNameKn : app.serviceNameEn}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-slate-800">{app.officeNameEn}</p>
                        <p className="text-[11px] text-slate-500">
                          {app.departmentNameEn} · {app.districtNameEn}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${appStatusBadge(app.status)}`}
                        >
                          {translateStatus(lang, app.status)}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {app.assignedEmployeeName ? (
                          <div>
                            <p className="font-semibold text-slate-900">
                              {app.assignedEmployeeName}
                            </p>
                            {app.assignedEmployeeCode && (
                              <p className="text-[10px] font-mono text-slate-500">
                                {app.assignedEmployeeCode}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                            {tr(lang, 'Unassigned', 'ನಿಯೋಜಿಸಿಲ್ಲ')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {app.isEligibleForAssignment ? (
                          <button
                            type="button"
                            onClick={() => handleQuickSingleAssign(app)}
                            className="px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#07265E] text-[11px] font-bold cursor-pointer"
                          >
                            {app.assignedEmployeeId
                              ? tr(lang, 'Reassign', 'ಮರುನಿಯೋಜಿಸಿ')
                              : tr(lang, 'Assign', 'ನಿಯೋಜಿಸಿ')}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-semibold">
                            <Lock className="w-3 h-3" />
                            {tr(lang, 'Protected', 'ಸುರಕ್ಷಿತ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Assignment History Audit Trail */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <h2 className="text-sm font-bold text-[#07265E] flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            {tr(
              lang,
              `Application Assignment History (${workspace?.history.length ?? 0})`,
              `ಅರ್ಜಿ ನಿಯೋಜನೆ ಇತಿಹಾಸ (${workspace?.history.length ?? 0})`
            )}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4">{tr(lang, 'Timestamp (IST)', 'ಸಮಯ (IST)')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Application & Category', 'ಅರ್ಜಿ ಮತ್ತು ವರ್ಗ')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'From → To Officer', 'ಮೂಲ → ಗುರಿ ಅಧಿಕಾರಿ')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Mode', 'ವಿಧಾನ')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Assigned By & Reason', 'ನಿಯೋಜಿಸಿದವರು ಮತ್ತು ಕಾರಣ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(workspace?.history || []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    {tr(lang, 'No assignment history recorded for this scope yet.', 'ಈ ವ್ಯಾಪ್ತಿಗೆ ಇನ್ನೂ ನಿಯೋಜನೆ ಇತಿಹಾಸ ದಾಖಲಾಗಿಲ್ಲ.')}
                  </td>
                </tr>
              ) : (
                (workspace?.history || []).map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {formatIstDateTime(h.createdAt)}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-mono font-bold text-[#07265E]">{h.applicationNumber}</p>
                      <p className="text-[11px] text-slate-500">
                        {h.serviceNameEn} · {h.officeNameEn}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="text-slate-500">
                        {h.fromEmployeeName || tr(lang, 'Unassigned', 'ನಿಯೋಜಿಸಿಲ್ಲ')}
                      </span>{' '}
                      <span className="font-bold text-blue-600">→</span>{' '}
                      <span className="font-bold text-slate-900">{h.toEmployeeName}</span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-800">
                        {modeLabel(h.assignmentMode, lang)}
                      </span>
                      {h.isAdminOverride && (
                        <span className="ml-1.5 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-900">
                          {tr(lang, 'Override', 'ಓವರ್‌ರೈಡ್')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-800">{h.assignedByName}</p>
                      {h.reason && <p className="text-[11px] text-slate-500">{h.reason}</p>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
