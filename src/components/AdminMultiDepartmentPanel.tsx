import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  History,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { localizedName, tr, translateError } from '../i18n/translations.ts';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';
import type { Department } from '../types/index.ts';
import type {
  AssignedDepartmentInfo,
  AssignmentHistoryRow,
  DepartmentAssignmentHistoryRow,
  OfficerWorkloadMetrics,
} from './adminTypes.ts';

export interface MultiDeptOfficerOption {
  user: {
    id: number;
    fullName: string;
    email: string;
    status: string;
  };
  profile: {
    employeeCode: string;
    officeId: number;
    departmentId: number;
    counterNumber: string;
    designation: string;
    workloadLimit?: number;
    isActive: boolean;
    approvalStatus: string;
  };
  officeName: string | null;
  departmentName: string | null;
  assignedDepartments?: AssignedDepartmentInfo[];
  workload?: OfficerWorkloadMetrics;
}

interface AdminMultiDepartmentPanelProps {
  token: string;
  lang: 'en' | 'kn';
  officers: MultiDeptOfficerOption[];
  departments: Department[];
  selectedOfficerId: number | null;
  onSelectOfficer: (userId: number | null) => void;
  onUpdated: () => void;
  initialHistoryDepartmentId?: number | null;
}

export const AdminMultiDepartmentPanel: React.FC<AdminMultiDepartmentPanelProps> = ({
  token,
  lang,
  officers,
  departments,
  selectedOfficerId,
  onSelectOfficer,
  onUpdated,
  initialHistoryDepartmentId,
}) => {
  const [checkedDeptIds, setCheckedDeptIds] = useState<number[]>([]);
  const [primaryDeptId, setPrimaryDeptId] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [removingDeptId, setRemovingDeptId] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // History filters & data
  const [historyTab, setHistoryTab] = useState<'departments' | 'applications'>('departments');
  const [historyOfficerId, setHistoryOfficerId] = useState<string>(
    selectedOfficerId ? String(selectedOfficerId) : ''
  );
  const [historyDeptId, setHistoryDeptId] = useState<string>(
    initialHistoryDepartmentId ? String(initialHistoryDepartmentId) : ''
  );
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deptHistory, setDeptHistory] = useState<DepartmentAssignmentHistoryRow[]>([]);
  const [appHistory, setAppHistory] = useState<AssignmentHistoryRow[]>([]);

  const activeOfficer = useMemo(
    () => officers.find((o) => o.user.id === selectedOfficerId) || null,
    [officers, selectedOfficerId]
  );

  // Auto-select first officer if none selected
  useEffect(() => {
    if (!selectedOfficerId && officers.length > 0) {
      onSelectOfficer(officers[0].user.id);
    }
  }, [officers, selectedOfficerId, onSelectOfficer]);

  // Sync checkboxes when selected officer changes
  useEffect(() => {
    if (!activeOfficer) {
      setCheckedDeptIds([]);
      setPrimaryDeptId(null);
      return;
    }
    const assigned = activeOfficer.assignedDepartments || [];
    const ids =
      assigned.length > 0
        ? assigned.map((d) => d.departmentId)
        : [activeOfficer.profile.departmentId];
    const prim =
      assigned.find((d) => d.isPrimary)?.departmentId ||
      activeOfficer.profile.departmentId ||
      ids[0] ||
      null;
    setCheckedDeptIds(ids);
    setPrimaryDeptId(prim);
    setStatusMessage(null);
  }, [activeOfficer]);

  useEffect(() => {
    if (initialHistoryDepartmentId) {
      setHistoryDeptId(String(initialHistoryDepartmentId));
    }
  }, [initialHistoryDepartmentId]);

  const loadHistory = useCallback(async () => {
    if (!token) return;
    setHistoryLoading(true);
    try {
      const qs = new URLSearchParams();
      if (historyOfficerId) qs.set('officerUserId', historyOfficerId);
      if (historyDeptId) qs.set('departmentId', historyDeptId);
      qs.set('limit', '50');
      const res = await apiFetch<{
        departmentHistory: DepartmentAssignmentHistoryRow[];
        applicationHistory: AssignmentHistoryRow[];
      }>(`/api/admin/department-assignment-history?${qs.toString()}`, { token });
      setDeptHistory(res.departmentHistory || []);
      setAppHistory(res.applicationHistory || []);
    } catch {
      // keep existing history visible
    } finally {
      setHistoryLoading(false);
    }
  }, [token, historyOfficerId, historyDeptId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const toggleDepartment = (deptId: number) => {
    setCheckedDeptIds((prev) => {
      const exists = prev.includes(deptId);
      if (exists) {
        const next = prev.filter((id) => id !== deptId);
        if (primaryDeptId === deptId) {
          setPrimaryDeptId(next[0] ?? null);
        }
        return next;
      }
      const next = [...prev, deptId];
      if (!primaryDeptId) setPrimaryDeptId(deptId);
      return next;
    });
  };

  const handleSaveDepartments = async () => {
    if (!activeOfficer) return;
    if (checkedDeptIds.length === 0) {
      setStatusMessage({
        type: 'error',
        text: tr(
          lang,
          'Select at least one department for this Municipal Officer.',
          'ಈ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗೆ ಕನಿಷ್ಠ ಒಂದು ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
        ),
      });
      return;
    }
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        assignedDepartments: AssignedDepartmentInfo[];
        addedDepartmentIds: number[];
        removedDepartmentIds: number[];
      }>(`/api/admin/employees/${activeOfficer.user.id}/departments`, {
        method: 'PUT',
        token,
        body: {
          departmentIds: checkedDeptIds,
          primaryDepartmentId: primaryDeptId || checkedDeptIds[0],
          reason: reason.trim() || undefined,
        },
      });
      setReason('');
      setStatusMessage({
        type: 'success',
        text: tr(
          lang,
          `Updated ${activeOfficer.user.fullName}: ${res.assignedDepartments.length} department(s) assigned (+${res.addedDepartmentIds.length} added, -${res.removedDepartmentIds.length} removed).`,
          `${activeOfficer.user.fullName} ಅವರ ಇಲಾಖೆಗಳನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ: ${res.assignedDepartments.length} ಇಲಾಖೆ(ಗಳು) ನಿಯೋಜಿಸಲಾಗಿದೆ.`
        ),
      });
      onUpdated();
      loadHistory();
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: translateError(lang, err, 'Failed to update officer departments.', 'ಅಧಿಕಾರಿಯ ಇಲಾಖೆಗಳನ್ನು ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickRemoveDepartment = async (deptId: number, deptName: string) => {
    if (!activeOfficer) return;
    setRemovingDeptId(deptId);
    setStatusMessage(null);
    try {
      await apiFetch(`/api/admin/employees/${activeOfficer.user.id}/departments/${deptId}`, {
        method: 'DELETE',
        token,
        body: { reason: reason.trim() || `Removed ${deptName} via Admin Dashboard` },
      });
      setStatusMessage({
        type: 'success',
        text: tr(
          lang,
          `Removed ${deptName} from ${activeOfficer.user.fullName}.`,
          `${activeOfficer.user.fullName} ಅವರಿಂದ ${deptName} ತೆಗೆದುಹಾಕಲಾಗಿದೆ.`
        ),
      });
      onUpdated();
      loadHistory();
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: translateError(lang, err, 'Unable to remove department assignment.', 'ಇಲಾಖಾ ನಿಯೋಜನೆಯನ್ನು ತೆಗೆದುಹಾಕಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'),
      });
    } finally {
      setRemovingDeptId(null);
    }
  };

  const currentAssignedDepts: AssignedDepartmentInfo[] = useMemo(() => {
    if (!activeOfficer) return [];
    if (activeOfficer.assignedDepartments && activeOfficer.assignedDepartments.length > 0) {
      return activeOfficer.assignedDepartments;
    }
    const fallbackDept = departments.find((d) => d.id === activeOfficer.profile.departmentId);
    return fallbackDept
      ? [
          {
            departmentId: fallbackDept.id,
            code: fallbackDept.code,
            nameEn: fallbackDept.nameEn,
            nameKn: fallbackDept.nameKn,
            isPrimary: true,
          },
        ]
      : [];
  }, [activeOfficer, departments]);

  return (
    <div className="space-y-6">
      {/* Multi-Department Officer Assignment Workbench */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-[#07265E] via-[#0F3F91] to-[#1755BE] text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-300" />
              <span>
                {tr(
                  lang,
                  'Multi-Department Assignment (One Municipal Officer → Multiple Departments)',
                  'ಬಹು-ಇಲಾಖೆ ನಿಯೋಜನೆ (ಒಬ್ಬ ಅಧಿಕಾರಿ → ಹಲವು ಇಲಾಖೆಗಳು)'
                )}
              </span>
            </h3>
            <p className="text-[11px] text-blue-100 mt-0.5">
              {tr(
                lang,
                'Select a Municipal Officer to assign multiple municipal departments, designate their primary department, remove unnecessary assignments, and inspect per-department workload.',
                'ಒಬ್ಬ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ ಹಲವು ಇಲಾಖೆಗಳನ್ನು ನಿಯೋಜಿಸಿ, ಅನಗತ್ಯ ಇಲಾಖೆಗಳನ್ನು ತೆಗೆದುಹಾಕಿ ಮತ್ತು ಪ್ರತಿ ಇಲಾಖೆಯ ಕಾರ್ಯಭಾರವನ್ನು ವೀಕ್ಷಿಸಿ.'
              )}
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 border border-white/20 text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            <span>{tr(lang, 'Office Boundary & RBAC Preserved', 'ಕಚೇರಿ ಮಿತಿ ಮತ್ತು RBAC ಸುರಕ್ಷಿತ')}</span>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {statusMessage && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold flex items-start justify-between gap-3 ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-start gap-2">
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span>{statusMessage.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="text-current opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Step 1: Select Municipal Officer */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-end">
            <div className="lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {tr(lang, '1. Select Municipal Officer', '1. ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ')}
              </label>
              <select
                value={selectedOfficerId ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value ? Number(e.target.value) : null;
                  onSelectOfficer(nextId);
                  if (nextId) setHistoryOfficerId(String(nextId));
                }}
                className="w-full px-3.5 py-2.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">{tr(lang, '-- Choose Municipal Officer --', '-- ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ --')}</option>
                {officers.map((o) => {
                  const deptCount = o.assignedDepartments?.length || 1;
                  return (
                    <option key={o.user.id} value={o.user.id}>
                      {o.user.fullName} ({o.profile.employeeCode}) — {o.officeName || 'Office'} · {deptCount}{' '}
                      {deptCount === 1 ? 'Dept' : 'Depts'}
                    </option>
                  );
                })}
              </select>
            </div>

            {activeOfficer && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#07265E] dark:text-blue-300">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'Assigned Municipal Office (Strict Scope)', 'ನಿಯೋಜಿತ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')}</span>
                </div>
                <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5 truncate">
                  {activeOfficer.officeName || '—'}
                </p>
                <p className="text-[11px] text-slate-500 font-mono">
                  {activeOfficer.profile.employeeCode} · {activeOfficer.profile.counterNumber} · Limit:{' '}
                  {activeOfficer.workload?.workloadLimit ?? activeOfficer.profile.workloadLimit ?? 15}
                </p>
              </div>
            )}
          </div>

          {activeOfficer && (
            <>
              {/* Currently Assigned Departments Chips with Quick Remove */}
              <div className="p-4 rounded-xl bg-blue-50/60 dark:bg-slate-950 border border-blue-200/80 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#07265E] dark:text-blue-300">
                    {tr(
                      lang,
                      `Currently Assigned Departments (${currentAssignedDepts.length})`,
                      `ಪ್ರಸ್ತುತ ನಿಯೋಜಿಸಲಾದ ಇಲಾಖೆಗಳು (${currentAssignedDepts.length})`
                    )}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {tr(
                      lang,
                      'Click × on any secondary/additional department to remove immediately',
                      'ತಕ್ಷಣ ತೆಗೆದುಹಾಕಲು ಯಾವುದೇ ಇಲಾಖೆಯ × ಮೇಲೆ ಕ್ಲಿಕ್ ಮಾಡಿ'
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {currentAssignedDepts.map((d) => {
                    const canRemove = currentAssignedDepts.length > 1;
                    return (
                      <span
                        key={d.departmentId}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border ${
                          d.isPrimary
                            ? 'bg-[#07265E] text-white border-[#07265E]'
                            : 'bg-white dark:bg-slate-900 text-[#07265E] dark:text-blue-200 border-blue-300 dark:border-slate-700'
                        }`}
                      >
                        {d.isPrimary && <Star className="w-3 h-3 text-amber-300 fill-amber-300" />}
                        <span>{lang === 'kn' ? d.nameKn : d.nameEn}</span>
                        {d.isPrimary && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/20 text-amber-200 font-semibold">
                            {tr(lang, 'Primary', 'ಪ್ರಾಥಮಿಕ')}
                          </span>
                        )}
                        {canRemove && (
                          <button
                            type="button"
                            disabled={removingDeptId === d.departmentId}
                            onClick={() => handleQuickRemoveDepartment(d.departmentId, d.nameEn)}
                            title={tr(lang, `Remove ${d.nameEn}`, `${d.nameEn} ತೆಗೆದುಹಾಕಿ`)}
                            className={`ml-0.5 p-0.5 rounded hover:bg-rose-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50 ${
                              d.isPrimary ? 'text-blue-200' : 'text-slate-400'
                            }`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Working Multi-Select Department Control */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {tr(
                      lang,
                      `2. Select Multiple Departments (${checkedDeptIds.length} selected)`,
                      `2. ಹಲವು ಇಲಾಖೆಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ (${checkedDeptIds.length} ಆಯ್ಕೆಯಾಗಿದೆ)`
                    )}
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        const allIds = departments.filter((d) => d.isActive !== false).map((d) => d.id);
                        setCheckedDeptIds(allIds);
                        if (!primaryDeptId && allIds.length > 0) setPrimaryDeptId(allIds[0]);
                      }}
                      className="text-blue-700 hover:underline font-semibold cursor-pointer"
                    >
                      {tr(lang, 'Select All', 'ಎಲ್ಲಾ ಆಯ್ಕೆಮಾಡಿ')}
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => {
                        const primary = activeOfficer.profile.departmentId;
                        setCheckedDeptIds([primary]);
                        setPrimaryDeptId(primary);
                      }}
                      className="text-slate-600 hover:underline font-semibold cursor-pointer"
                    >
                      {tr(lang, 'Primary Only', 'ಪ್ರಾಥಮಿಕ ಮಾತ್ರ')}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {departments.map((dept) => {
                    const isSelected = checkedDeptIds.includes(dept.id);
                    const isPrimary = primaryDeptId === dept.id && isSelected;
                    const deptLoad = activeOfficer.workload?.departmentBreakdown?.find(
                      (b) => b.departmentId === dept.id
                    );
                    return (
                      <div
                        key={dept.id}
                        className={`rounded-xl border p-3 transition-all ${
                          isSelected
                            ? 'bg-blue-50/80 dark:bg-blue-950/30 border-[#0F3F91] ring-1 ring-[#0F3F91]/20'
                            : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-blue-300'
                        }`}
                      >
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleDepartment(dept.id)}
                            className="mt-0.5 rounded border-slate-400 text-[#0F3F91]"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                              {localizedName(lang, dept)}
                            </p>
                            <p className="text-[10px] font-mono text-slate-500 mt-0.5">{dept.code}</p>
                            {deptLoad && (
                              <p className="text-[10px] text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                                {tr(lang, 'Load:', 'ಭಾರ:')} {deptLoad.activeWorkload} {tr(lang, 'active', 'ಸಕ್ರಿಯ')} ·{' '}
                                {deptLoad.completedCount} {tr(lang, 'done', 'ಪೂರ್ಣ')}
                              </p>
                            )}
                          </div>
                        </label>
                        {isSelected && (
                          <div className="mt-2 pt-2 border-t border-blue-200/70 dark:border-slate-800 flex items-center justify-between">
                            {isPrimary ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#07265E] dark:text-amber-300">
                                <Star className="w-3 h-3 text-amber-500 fill-amber-400" />
                                {tr(lang, 'Primary Dept', 'ಪ್ರಾಥಮಿಕ ಇಲಾಖೆ')}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPrimaryDeptId(dept.id)}
                                className="text-[10px] font-semibold text-blue-700 hover:underline cursor-pointer"
                              >
                                {tr(lang, 'Set as Primary', 'ಪ್ರಾಥಮಿಕವಾಗಿಸಿ')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Reason + Save Bar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={tr(
                      lang,
                      'Optional reason for audit history (e.g. Cross-department coverage for Trade License & Building Permission)...',
                      'ಆಡಿಟ್ ಇತಿಹಾಸಕ್ಕಾಗಿ ಐಚ್ಛಿಕ ಕಾರಣ...'
                    )}
                    className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    disabled={saving || checkedDeptIds.length === 0}
                    onClick={handleSaveDepartments}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0F3F91] to-[#1755BE] hover:from-[#0A2F73] hover:to-[#12459C] text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {saving
                        ? tr(lang, 'Saving Assignments...', 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...')
                        : tr(
                            lang,
                            `Save ${checkedDeptIds.length} Department Assignment${checkedDeptIds.length === 1 ? '' : 's'}`,
                            `${checkedDeptIds.length} ಇಲಾಖೆ ನಿಯೋಜನೆ ಉಳಿಸಿ`
                          )}
                    </span>
                  </button>
                </div>
              </div>

              {/* Per-Department Workload Breakdown Table for Selected Officer */}
              {activeOfficer.workload?.departmentBreakdown &&
                activeOfficer.workload.departmentBreakdown.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-bold text-[#07265E] dark:text-blue-300 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                        {tr(
                          lang,
                          `Department-wise Workload Breakdown — ${activeOfficer.user.fullName}`,
                          `ಇಲಾಖಾವಾರು ಕಾರ್ಯಭಾರ ವಿವರ — ${activeOfficer.user.fullName}`
                        )}
                      </span>
                      <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                        {tr(lang, 'Overall Active:', 'ಒಟ್ಟು ಸಕ್ರಿಯ:')}{' '}
                        <strong>
                          {activeOfficer.workload.activeWorkload} / {activeOfficer.workload.workloadLimit}
                        </strong>{' '}
                        ({activeOfficer.workload.remainingCapacity} {tr(lang, 'remaining', 'ಉಳಿದಿದೆ')})
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50/70 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-2 px-4">{tr(lang, 'Assigned Department', 'ನಿಯೋಜಿತ ಇಲಾಖೆ')}</th>
                            <th className="py-2 px-3 text-center">{tr(lang, 'Total Assigned', 'ಒಟ್ಟು')}</th>
                            <th className="py-2 px-3 text-center">{tr(lang, 'Pending', 'ಬಾಕಿ')}</th>
                            <th className="py-2 px-3 text-center">{tr(lang, 'In Progress', 'ಪ್ರಗತಿಯಲ್ಲಿ')}</th>
                            <th className="py-2 px-3 text-center">{tr(lang, 'Completed', 'ಪೂರ್ಣ')}</th>
                            <th className="py-2 px-4 text-right">{tr(lang, 'Active Load', 'ಸಕ್ರಿಯ ಭಾರ')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {activeOfficer.workload.departmentBreakdown.map((d) => (
                            <tr key={d.departmentId}>
                              <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                                <div className="flex items-center gap-1.5">
                                  <span>{lang === 'kn' ? d.departmentNameKn : d.departmentNameEn}</span>
                                  {d.isPrimary && (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-100 text-[#07265E] text-[10px] font-bold">
                                      {tr(lang, 'Primary', 'ಪ್ರಾಥಮಿಕ')}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono font-bold">{d.totalAssigned}</td>
                              <td className="py-2.5 px-3 text-center font-mono font-bold text-amber-700">
                                {d.pendingCount}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono font-bold text-blue-700">
                                {d.inProgressCount}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-700">
                                {d.completedCount}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono font-bold text-[#07265E] dark:text-blue-300">
                                {d.activeWorkload}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
            </>
          )}
        </div>
      </div>

      {/* Department-wise & Officer-wise Assignment History */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#07265E] dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              <span>
                {tr(
                  lang,
                  'Department-wise & Officer-wise Assignment History',
                  'ಇಲಾಖಾವಾರು ಮತ್ತು ಅಧಿಕಾರಿವಾರು ನಿಯೋಜನೆ ಇತಿಹಾಸ'
                )}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500">
              {tr(
                lang,
                'Audit trail of department assignments/removals and department-scoped application allocations.',
                'ಇಲಾಖೆ ನಿಯೋಜನೆ/ತೆಗೆದುಹಾಕುವಿಕೆ ಮತ್ತು ಅರ್ಜಿ ನಿಯೋಜನೆಗಳ ಸಂಪೂರ್ಣ ಆಡಿಟ್ ಇತಿಹಾಸ.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={historyOfficerId}
              onChange={(e) => setHistoryOfficerId(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">{tr(lang, 'All Officers', 'ಎಲ್ಲಾ ಅಧಿಕಾರಿಗಳು')}</option>
              {officers.map((o) => (
                <option key={o.user.id} value={o.user.id}>
                  {o.user.fullName} ({o.profile.employeeCode})
                </option>
              ))}
            </select>
            <select
              value={historyDeptId}
              onChange={(e) => setHistoryDeptId(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">{tr(lang, 'All Departments', 'ಎಲ್ಲಾ ಇಲಾಖೆಗಳು')}</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {localizedName(lang, d)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => loadHistory()}
              disabled={historyLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
              <span>{tr(lang, 'Refresh', 'ನವೀಕರಿಸಿ')}</span>
            </button>
          </div>
        </div>

        {/* Sub-tabs for Dept Assignment History vs App Assignment History */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryTab('departments')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              historyTab === 'departments'
                ? 'bg-[#07265E] text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {tr(lang, `Department Assignments (${deptHistory.length})`, `ಇಲಾಖೆ ನಿಯೋಜನೆಗಳು (${deptHistory.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setHistoryTab('applications')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              historyTab === 'applications'
                ? 'bg-[#07265E] text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {tr(lang, `Application Assignments (${appHistory.length})`, `ಅರ್ಜಿ ನಿಯೋಜನೆಗಳು (${appHistory.length})`)}
          </button>
        </div>

        {historyTab === 'departments' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4">{tr(lang, 'Timestamp (IST)', 'ಸಮಯ (IST)')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Municipal Officer', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Department', 'ಇಲಾಖೆ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Action', 'ಕ್ರಿಯೆ')}</th>
                  <th className="py-2.5 px-4">{tr(lang, 'Updated By & Reason', 'ನವೀಕರಿಸಿದವರು ಮತ್ತು ಕಾರಣ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {deptHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      {tr(
                        lang,
                        'No department assignment history recorded for this filter yet.',
                        'ಈ ಫಿಲ್ಟರ್‌ಗೆ ಇನ್ನೂ ಇಲಾಖೆ ನಿಯೋಜನೆ ಇತಿಹಾಸ ದಾಖಲಾಗಿಲ್ಲ.'
                      )}
                    </td>
                  </tr>
                ) : (
                  deptHistory.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-950/60">
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {formatIstDateTime(h.createdAt)}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{h.officerName}</p>
                        <p className="text-[11px] text-slate-500">
                          {h.employeeCode} · {h.officeNameEn}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#07265E] font-semibold text-[11px]">
                          {h.departmentNameEn}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {h.action === 'assigned' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                            <Plus className="w-3 h-3" />
                            {tr(lang, 'Assigned', 'ನಿಯೋಜಿಸಲಾಗಿದೆ')}
                          </span>
                        ) : h.action === 'removed' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[11px]">
                            <Trash2 className="w-3 h-3" />
                            {tr(lang, 'Removed', 'ತೆಗೆದುಹಾಕಲಾಗಿದೆ')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[11px]">
                            <Star className="w-3 h-3" />
                            {tr(lang, 'Primary Updated', 'ಪ್ರಾಥಮಿಕ ಬದಲಾಗಿದೆ')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{h.actorName}</p>
                        {h.reason && <p className="text-[11px] text-slate-500">{h.reason}</p>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4">{tr(lang, 'Timestamp (IST)', 'ಸಮಯ (IST)')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Application & Department', 'ಅರ್ಜಿ ಮತ್ತು ಇಲಾಖೆ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'From → To Officer', 'ಮೂಲ → ಗುರಿ ಅಧಿಕಾರಿ')}</th>
                  <th className="py-2.5 px-4">{tr(lang, 'Assigned By & Reason', 'ನಿಯೋಜಿಸಿದವರು ಮತ್ತು ಕಾರಣ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {appHistory.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      {tr(
                        lang,
                        'No application assignment history recorded for this filter yet.',
                        'ಈ ಫಿಲ್ಟರ್‌ಗೆ ಇನ್ನೂ ಅರ್ಜಿ ನಿಯೋಜನೆ ಇತಿಹಾಸ ದಾಖಲಾಗಿಲ್ಲ.'
                      )}
                    </td>
                  </tr>
                ) : (
                  appHistory.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-950/60">
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {formatIstDateTime(h.createdAt)}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-mono font-bold text-[#07265E] dark:text-blue-300">
                          {h.applicationNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {h.departmentNameEn} · {h.serviceNameEn}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="text-slate-500">{h.fromEmployeeName || tr(lang, 'Unassigned', 'ನಿಯೋಜಿಸಿಲ್ಲ')}</span>{' '}
                        <span className="font-bold text-blue-600">→</span>{' '}
                        <span className="font-bold text-slate-900 dark:text-white">{h.toEmployeeName}</span>
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{h.assignedByName}</p>
                        {h.reason && <p className="text-[11px] text-slate-500">{h.reason}</p>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
