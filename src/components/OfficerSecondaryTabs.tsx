import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Download,
  Eye,
  FileCheck2,
  History,
  Layers,
  Lock,
  MapPin,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { t, tr, translateCategory, translateStatus } from '../i18n/translations.ts';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';
import { AnimatedCounter } from './AnimatedCounter.tsx';
import { OfficerServiceTrendChart } from './OfficerServiceTrendChart.tsx';
import { PortalBackButton } from './PortalBackButton.tsx';
import {
  PriorityLevelBadge,
  RewardPriorityActionModal,
  RewardPriorityManagementPanel,
  type RewardPriorityConfigDto,
  type RewardPriorityModalTarget,
} from './RewardPriorityManagementPanel.tsx';
import { OfficerCitizenCategoryVerificationPanel } from './OfficerCitizenCategoryVerificationPanel.tsx';
import type {
  EmployeeOverviewData,
  OfficerApplicationItem,
  OfficerAssignedDepartmentPortfolio,
  OfficerAssignmentHistoryItem,
  OfficerComplaintItem,
  OfficerQrResult,
  OfficerWorkloadSummary,
} from './officerTypes.ts';

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'approved':
    case 'resolved':
    case 'verified_approved':
    case 'completed':
    case 'verified':
      return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
    case 'rejected':
    case 'missed':
      return 'bg-rose-100 text-rose-800 border border-rose-200';
    case 'missing_documents':
    case 'under_review':
    case 'submitted':
    case 'in_progress':
    case 'skipped':
      return 'bg-amber-100 text-amber-800 border border-amber-200';
    default:
      return 'bg-blue-100 text-blue-800 border border-blue-200';
  }
}

function getEffectiveOfficerDocStatus(doc: {
  verificationStatus: string;
  verifiedBy?: number | null;
}): string {
  if (doc.verificationStatus === 'verified' && !doc.verifiedBy) {
    return 'pending';
  }
  return doc.verificationStatus;
}

function formatOfficerDocStatus(lang: 'en' | 'kn', status: string): string {
  if (status === 'pending') {
    return tr(lang, 'Pending Officer Verification', 'ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ');
  }
  return translateStatus(lang, status);
}

function sanitizeOfficerDocRemarks(remarks?: string | null): string | null {
  if (!remarks) return null;
  const trimmed = remarks.trim();
  if (!trimmed || /automated verification/i.test(trimmed)) return null;
  return trimmed;
}

export const OfficerApplicationsTab: React.FC<{
  lang: 'en' | 'kn';
  token?: string | null;
  currentEmployeeId?: number;
  applications: OfficerApplicationItem[];
  rewardPriorityConfig?: RewardPriorityConfigDto;
  assignedDepartments?: OfficerAssignedDepartmentPortfolio[];
  workloadSummary?: OfficerWorkloadSummary;
  assignmentHistory?: OfficerAssignmentHistoryItem[];
  remarksMap: Record<string, string>;
  setRemarksMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onApplicationDecision: (
    appId: number,
    status: 'approved' | 'rejected' | 'missing_documents' | 'under_review'
  ) => void;
  onDocVerify: (
    docId: number,
    verificationStatus: 'verified' | 'rejected',
    remarks?: string
  ) => Promise<void> | void;
  onDownloadDocument: (docId: number, originalName: string) => void;
  onPreviewDocument: (docId: number, originalName: string) => void;
  onRefresh?: () => void;
}> = ({
  lang,
  token,
  currentEmployeeId,
  applications,
  rewardPriorityConfig,
  assignedDepartments = [],
  workloadSummary,
  assignmentHistory = [],
  remarksMap,
  setRemarksMap,
  onApplicationDecision,
  onDocVerify,
  onDownloadDocument,
  onPreviewDocument,
  onRefresh,
}) => {
  const [selectedDeptId, setSelectedDeptId] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [assignmentFilter, setAssignmentFilter] = useState<'all' | 'mine' | 'unassigned'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [rejectingDocId, setRejectingDocId] = useState<number | null>(null);
  const [docRejectReason, setDocRejectReason] = useState('');
  const [openDocHistoryId, setOpenDocHistoryId] = useState<number | null>(null);
  const [inspectedDocIds, setInspectedDocIds] = useState<Record<number, true>>({});
  const [inspectPromptDocId, setInspectPromptDocId] = useState<number | null>(null);
  const [priorityModalTarget, setPriorityModalTarget] = useState<RewardPriorityModalTarget | null>(null);
  const [priorityNotice, setPriorityNotice] = useState<string | null>(null);
  const effectiveRewardConfig: RewardPriorityConfigDto = rewardPriorityConfig || {
    eligibilityThreshold: 50,
    secondPriorityPoints: 50,
    firstPriorityPoints: 100,
  };
  const [docHistoryMap, setDocHistoryMap] = useState<
    Record<
      number,
      Array<{
        id: number;
        previousStatus: string;
        newStatus: string;
        actorUserId?: number;
        actorName: string;
        actorEmployeeCode?: string | null;
        remarks: string | null;
        createdAt: string;
      }>
    >
  >({});

  const markDocInspected = (docId: number) => {
    setInspectedDocIds((prev) => (prev[docId] ? prev : { ...prev, [docId]: true }));
    setInspectPromptDocId((prev) => (prev === docId ? null : prev));
  };

  const loadDocHistory = async (docId: number) => {
    if (!token) return;
    try {
      const res = await apiFetch<{
        history: Array<{
          id: number;
          previousStatus: string;
          newStatus: string;
          actorUserId?: number;
          actorName: string;
          actorEmployeeCode?: string | null;
          remarks: string | null;
          createdAt: string;
        }>;
      }>(`/api/smart/documents/${docId}/history`, { token });
      setDocHistoryMap((prev) => ({ ...prev, [docId]: res.history || [] }));
    } catch {
      setDocHistoryMap((prev) => ({ ...prev, [docId]: [] }));
    }
  };

  const toggleDocHistory = async (docId: number) => {
    if (openDocHistoryId === docId) {
      setOpenDocHistoryId(null);
      return;
    }
    setOpenDocHistoryId(docId);
    await loadDocHistory(docId);
  };

  const selectedDepartmentPortfolio = useMemo(() => {
    if (selectedDeptId === 'all') return null;
    return assignedDepartments.find((d) => d.departmentId === selectedDeptId) || null;
  }, [assignedDepartments, selectedDeptId]);

  const deptScopedApplications = useMemo(() => {
    if (selectedDeptId === 'all') return applications;
    return applications.filter((app) => app.departmentId === selectedDeptId);
  }, [applications, selectedDeptId]);

  const categoryOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const app of deptScopedApplications) {
      map.set(app.serviceNameEn, lang === 'kn' && app.serviceNameKn ? app.serviceNameKn : app.serviceNameEn);
    }
    return Array.from(map.entries());
  }, [deptScopedApplications, lang]);

  const filtered = useMemo(() => {
    return deptScopedApplications.filter((app) => {
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && app.serviceNameEn !== categoryFilter) return false;
      if (assignmentFilter === 'mine' && currentEmployeeId) {
        if (app.assignedEmployeeId !== currentEmployeeId) return false;
      } else if (assignmentFilter === 'unassigned') {
        if (app.assignedEmployeeId !== null && app.assignedEmployeeId !== undefined) return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${app.applicationNumber} ${app.serviceNameEn} ${app.departmentNameEn || ''} ${app.citizen.fullName} ${app.tokenNumber} ${app.assignedEmployeeName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [deptScopedApplications, search, statusFilter, categoryFilter, assignmentFilter, currentEmployeeId]);

  const handleSelectDepartment = (deptId: number | 'all') => {
    setSelectedDeptId(deptId);
    setCategoryFilter('all');
  };

  const pct = Math.min(100, workloadSummary?.utilizationPct ?? 0);

  return (
    <div className="space-y-5">
      {/* Assigned Departments Switcher (One Officer -> Multiple Departments) */}
      {assignedDepartments.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_14px_rgba(12,42,99,0.07)] overflow-hidden">
          <div className="bg-gradient-to-r from-[#0B2D6D] to-[#1552B8] px-5 py-3 text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-300" />
              <h3 className="text-sm font-bold">
                {tr(
                  lang,
                  `My Assigned Departments (${assignedDepartments.length})`,
                  `ನನಗೆ ನಿಯೋಜಿತ ಇಲಾಖೆಗಳು (${assignedDepartments.length})`
                )}
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-blue-100">
              {tr(
                lang,
                'Select a department to view its services, separate workload, and applications',
                'ಆ ಇಲಾಖೆಯ ಸೇವೆಗಳು, ಪ್ರತ್ಯೇಕ ಕಾರ್ಯಭಾರ ಮತ್ತು ಅರ್ಜಿಗಳನ್ನು ನೋಡಲು ಇಲಾಖೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ'
              )}
            </span>
          </div>

          <div className="p-3.5 sm:p-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelectDepartment('all')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                selectedDeptId === 'all'
                  ? 'bg-[#0F3F91] text-white border-[#0F3F91] shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:text-[#0F3F91]'
              }`}
            >
              <span>{tr(lang, 'All Assigned Departments', 'ಎಲ್ಲಾ ನಿಯೋಜಿತ ಇಲಾಖೆಗಳು')}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                  selectedDeptId === 'all' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {applications.length}
              </span>
            </button>

            {assignedDepartments.map((dept) => {
              const active = selectedDeptId === dept.departmentId;
              const deptName = lang === 'kn' && dept.nameKn ? dept.nameKn : dept.nameEn;
              return (
                <button
                  key={dept.departmentId}
                  type="button"
                  onClick={() => handleSelectDepartment(dept.departmentId)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#0F3F91] text-white border-[#0F3F91] shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:text-[#0F3F91]'
                  }`}
                >
                  <span>{deptName}</span>
                  {dept.isPrimary && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] uppercase tracking-wider font-extrabold ${
                        active ? 'bg-amber-300 text-[#07265E]' : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {tr(lang, 'Primary', 'ಪ್ರಾಥಮಿಕ')}
                    </span>
                  )}
                  <span
                    className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-blue-50 text-[#0A2F73]'
                    }`}
                  >
                    {dept.workload.activeWorkload} {tr(lang, 'active', 'ಸಕ್ರಿಯ')} · {dept.workload.totalDepartmentApplications}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Dedicated Department Services & Separate Workload Panel when a department is selected */}
          {selectedDepartmentPortfolio && (
            <div className="p-4 sm:p-5 space-y-4 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-extrabold text-[#0A2F73] flex items-center gap-2">
                    <span>
                      {lang === 'kn' && selectedDepartmentPortfolio.nameKn
                        ? selectedDepartmentPortfolio.nameKn
                        : selectedDepartmentPortfolio.nameEn}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 font-mono text-[11px] text-blue-800">
                      {selectedDepartmentPortfolio.code}
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {tr(
                      lang,
                      'Department-specific workload counts and municipal services under your assignment.',
                      'ನಿಮ್ಮ ನಿಯೋಜನೆಯಡಿಯಲ್ಲಿರುವ ಇಲಾಖೆ-ನಿರ್ದಿಷ್ಟ ಕಾರ್ಯಭಾರ ಮತ್ತು ಪೌರಸೇವೆಗಳು.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectDepartment('all')}
                  className="text-xs font-bold text-[#0F3F91] hover:underline cursor-pointer"
                >
                  {tr(lang, '← Back to All Departments', '← ಎಲ್ಲಾ ಇಲಾಖೆಗಳಿಗೆ ಹಿಂತಿರುಗಿ')}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-500">
                    {tr(lang, 'Dept Assigned', 'ಇಲಾಖೆ ನಿಯೋಜಿತ')}
                  </p>
                  <p className="text-xl font-extrabold text-[#0A2F73] tabular-nums">
                    {selectedDepartmentPortfolio.workload.totalAssigned}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
                  <p className="text-[11px] font-semibold text-amber-800">
                    {tr(lang, 'Pending', 'ಬಾಕಿ')}
                  </p>
                  <p className="text-xl font-extrabold text-amber-800 tabular-nums">
                    {selectedDepartmentPortfolio.workload.pendingCount}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200">
                  <p className="text-[11px] font-semibold text-blue-800">
                    {tr(lang, 'In Progress', 'ಪ್ರಗತಿಯಲ್ಲಿ')}
                  </p>
                  <p className="text-xl font-extrabold text-blue-800 tabular-nums">
                    {selectedDepartmentPortfolio.workload.inProgressCount}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <p className="text-[11px] font-semibold text-emerald-800">
                    {tr(lang, 'Completed', 'ಪೂರ್ಣಗೊಂಡ')}
                  </p>
                  <p className="text-xl font-extrabold text-emerald-800 tabular-nums">
                    {selectedDepartmentPortfolio.workload.completedCount}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                  <p className="text-[11px] font-semibold text-indigo-800">
                    {tr(lang, 'Active Load', 'ಸಕ್ರಿಯ ಹೊರೆ')}
                  </p>
                  <p className="text-xl font-extrabold text-indigo-900 tabular-nums">
                    {selectedDepartmentPortfolio.workload.activeWorkload}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-600">
                    {tr(lang, 'Unassigned Pool', 'ನಿಯೋಜಿಸದ ಪೂಲ್')}
                  </p>
                  <p className="text-xl font-extrabold text-slate-800 tabular-nums">
                    {selectedDepartmentPortfolio.workload.unassignedEligibleCount}
                  </p>
                </div>
              </div>

              {/* Department Services Grid */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-[#0F3F91]" />
                  {tr(
                    lang,
                    `Department Services (${selectedDepartmentPortfolio.services.length}) — click to filter applications`,
                    `ಇಲಾಖೆ ಸೇವೆಗಳು (${selectedDepartmentPortfolio.services.length}) — ಅರ್ಜಿಗಳನ್ನು ಫಿಲ್ಟರ್ ಮಾಡಲು ಕ್ಲಿಕ್ ಮಾಡಿ`
                  )}
                </p>
                {selectedDepartmentPortfolio.services.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {tr(lang, 'No active services configured for this department.', 'ಈ ಇಲಾಖೆಗೆ ಯಾವುದೇ ಸಕ್ರಿಯ ಸೇವೆಗಳಿಲ್ಲ.')}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {selectedDepartmentPortfolio.services.map((svc) => {
                      const isSvcSelected = categoryFilter === svc.nameEn;
                      return (
                        <button
                          key={svc.id}
                          type="button"
                          onClick={() => setCategoryFilter(isSvcSelected ? 'all' : svc.nameEn)}
                          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                            isSvcSelected
                              ? 'bg-blue-50 border-[#1665E0] ring-2 ring-blue-500/20'
                              : 'bg-slate-50/70 border-slate-200 hover:border-blue-300 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-[#0A2F73] leading-snug">
                              {lang === 'kn' && svc.nameKn ? svc.nameKn : svc.nameEn}
                            </p>
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 shrink-0">
                              ₹{svc.feeInr}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                            <span className="text-slate-600">
                              {tr(lang, 'Total:', 'ಒಟ್ಟು:')} <strong className="font-mono text-[#0A2F73]">{svc.totalApplications}</strong>
                            </span>
                            <span className="text-emerald-700">
                              {tr(lang, 'Mine:', 'ನನ್ನವು:')} <strong className="font-mono">{svc.myAssignedApplications}</strong>
                            </span>
                            <span className="text-amber-700">
                              {tr(lang, 'Pending:', 'ಬಾಕಿ:')} <strong className="font-mono">{svc.pendingApplications}</strong>
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Officer Overall Workload & Department-wise Breakdown Summary (shown in All Departments view) */}
      {workloadSummary && selectedDeptId === 'all' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_14px_rgba(12,42,99,0.07)] overflow-hidden">
          <div className="bg-gradient-to-r from-[#07265E] to-[#124BA8] px-5 py-3 text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-amber-300" />
              <h3 className="text-sm font-bold">
                {tr(lang, 'My Application Workload & Department Breakdown', 'ನನ್ನ ಅರ್ಜಿ ಕಾರ್ಯಭಾರ ಮತ್ತು ಇಲಾಖಾವಾರು ವಿವರ')}
              </h3>
            </div>
            <span className="text-xs font-mono font-bold text-blue-100">
              {tr(lang, 'Capacity:', 'ಸಾಮರ್ಥ್ಯ:')} {workloadSummary.activeWorkload} / {workloadSummary.workloadLimit}{' '}
              ({workloadSummary.remainingCapacity} {tr(lang, 'remaining', 'ಬಾಕಿ')})
            </span>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-500">
                  {tr(lang, 'Total Assigned', 'ಒಟ್ಟು ನಿಯೋಜಿತ')}
                </p>
                <p className="text-2xl font-extrabold text-[#0A2F73] tabular-nums mt-0.5">
                  {workloadSummary.totalAssigned}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                <p className="text-[11px] font-semibold text-amber-800">
                  {tr(lang, 'Pending', 'ಬಾಕಿ')}
                </p>
                <p className="text-2xl font-extrabold text-amber-800 tabular-nums mt-0.5">
                  {workloadSummary.pendingCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
                <p className="text-[11px] font-semibold text-blue-800">
                  {tr(lang, 'In Progress', 'ಪ್ರಗತಿಯಲ್ಲಿ')}
                </p>
                <p className="text-2xl font-extrabold text-blue-800 tabular-nums mt-0.5">
                  {workloadSummary.inProgressCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <p className="text-[11px] font-semibold text-emerald-800">
                  {tr(lang, 'Completed', 'ಪೂರ್ಣಗೊಂಡ')}
                </p>
                <p className="text-2xl font-extrabold text-emerald-800 tabular-nums mt-0.5">
                  {workloadSummary.completedCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <p className="text-[11px] font-semibold text-indigo-800">
                  {tr(lang, 'Remaining Cap.', 'ಉಳಿದ ಸಾಮರ್ಥ್ಯ')}
                </p>
                <p
                  className={`text-2xl font-extrabold tabular-nums mt-0.5 ${
                    workloadSummary.remainingCapacity === 0 ? 'text-rose-700' : 'text-indigo-900'
                  }`}
                >
                  {workloadSummary.remainingCapacity}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-600">
                  {tr(lang, 'Unassigned Pool', 'ನಿಯೋಜಿಸದ ಪೂಲ್')}
                </p>
                <p className="text-2xl font-extrabold text-slate-800 tabular-nums mt-0.5">
                  {workloadSummary.unassignedDepartmentEligibleCount ?? 0}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-600">
                  {tr(lang, 'Active Workload Utilization', 'ಸಕ್ರಿಯ ಕಾರ್ಯಭಾರ ಬಳಕೆ')} ({workloadSummary.activeWorkload}/{workloadSummary.workloadLimit})
                </span>
                <span className="font-mono font-bold text-[#0A2F73]">{workloadSummary.utilizationPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    workloadSummary.isOverCapacity || workloadSummary.remainingCapacity === 0
                      ? 'bg-rose-600'
                      : pct >= 75
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            {/* Separate Per-Department Workload Cards */}
            {assignedDepartments.length > 0 && (
              <div className="space-y-2 pt-1">
                <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#0F3F91]" />
                  {tr(
                    lang,
                    'Separate Workload by Assigned Department (click a department to inspect)',
                    'ನಿಯೋಜಿತ ಇಲಾಖಾವಾರು ಪ್ರತ್ಯೇಕ ಕಾರ್ಯಭಾರ (ವಿವರ ನೋಡಲು ಕ್ಲಿಕ್ ಮಾಡಿ)'
                  )}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {assignedDepartments.map((dept) => (
                    <button
                      key={dept.departmentId}
                      type="button"
                      onClick={() => handleSelectDepartment(dept.departmentId)}
                      className="text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-blue-50/40 hover:border-blue-300 transition-all cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#0A2F73]">
                          {lang === 'kn' && dept.nameKn ? dept.nameKn : dept.nameEn}
                        </span>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                          {dept.services.length} {tr(lang, 'services', 'ಸೇವೆಗಳು')}
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
                        <div className="rounded-lg bg-white border border-slate-200 py-1.5 px-1">
                          <p className="text-[10px] text-slate-500 font-semibold">{tr(lang, 'Mine', 'ನನ್ನ')}</p>
                          <p className="text-sm font-extrabold font-mono text-[#0A2F73]">{dept.workload.totalAssigned}</p>
                        </div>
                        <div className="rounded-lg bg-amber-50 border border-amber-200 py-1.5 px-1">
                          <p className="text-[10px] text-amber-800 font-semibold">{tr(lang, 'Pend', 'ಬಾಕಿ')}</p>
                          <p className="text-sm font-extrabold font-mono text-amber-800">{dept.workload.pendingCount}</p>
                        </div>
                        <div className="rounded-lg bg-blue-50 border border-blue-200 py-1.5 px-1">
                          <p className="text-[10px] text-blue-800 font-semibold">{tr(lang, 'Prog', 'ಪ್ರಗತಿ')}</p>
                          <p className="text-sm font-extrabold font-mono text-blue-800">{dept.workload.inProgressCount}</p>
                        </div>
                        <div className="rounded-lg bg-emerald-50 border border-emerald-200 py-1.5 px-1">
                          <p className="text-[10px] text-emerald-800 font-semibold">{tr(lang, 'Done', 'ಪೂರ್ಣ')}</p>
                          <p className="text-sm font-extrabold font-mono text-emerald-800">{dept.workload.completedCount}</p>
                        </div>
                      </div>
                      <p className="mt-2 text-[11px] text-slate-500 flex items-center justify-between">
                        <span>
                          {tr(lang, 'Unassigned Pool:', 'ನಿಯೋಜಿಸದ:')}{' '}
                          <strong className="font-mono text-slate-700">{dept.workload.unassignedEligibleCount}</strong>
                        </span>
                        <span className="font-bold text-[#0F3F91]">
                          {tr(lang, 'Open Dept →', 'ಇಲಾಖೆ ತೆರೆಯಿರಿ →')}
                        </span>
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {workloadSummary.categoryBreakdown.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  {tr(lang, 'Assigned Application Categories', 'ನಿಯೋಜಿತ ಅರ್ಜಿ ವರ್ಗಗಳು')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {workloadSummary.categoryBreakdown.map((cat) => (
                    <span
                      key={cat.serviceId}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-[#0A2F73]"
                    >
                      <span>{cat.serviceNameEn}</span>
                      <span className="font-mono text-[11px] text-blue-700">
                        ({cat.total}: {cat.active ?? (cat.pending ?? 0) + (cat.inProgress ?? 0)}A · {cat.completed}C)
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Application & Document Verification Queue */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_14px_rgba(12,42,99,0.07)] overflow-hidden">
        <div className="bg-gradient-to-r from-[#0F3F91] to-[#1755BE] px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileCheck2 className="w-5 h-5 text-blue-100" />
            <div>
              <h2 className="text-base font-bold">
                {selectedDepartmentPortfolio
                  ? `${lang === 'kn' && selectedDepartmentPortfolio.nameKn ? selectedDepartmentPortfolio.nameKn : selectedDepartmentPortfolio.nameEn} — ${tr(lang, 'Applications', 'ಅರ್ಜಿಗಳು')}`
                  : tr(lang, 'Application & Document Verification', 'ಅರ್ಜಿ ಮತ್ತು ದಾಖಲೆ ಪರಿಶೀಲನೆ')}
              </h2>
              <p className="text-[11px] text-blue-100">
                {tr(
                  lang,
                  'Showing only applications belonging to your assigned municipal office and assigned departments.',
                  'ನಿಮ್ಮ ನಿಯೋಜಿತ ಪೌರ ಕಚೇರಿ ಮತ್ತು ನಿಯೋಜಿತ ಇಲಾಖೆಗಳಿಗೆ ಸೇರಿದ ಅರ್ಜಿಗಳನ್ನು ಮಾತ್ರ ತೋರಿಸಲಾಗುತ್ತಿದೆ.'
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-blue-200 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(lang, 'Search APP / Citizen...', 'ಅರ್ಜಿ / ನಾಗರಿಕ ಹುಡುಕಿ...')}
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white/15 border border-white/25 text-white placeholder:text-blue-200 focus:outline-none focus:bg-white/20"
              />
            </div>
            <select
              value={assignmentFilter}
              onChange={(e) => setAssignmentFilter(e.target.value as 'all' | 'mine' | 'unassigned')}
              className="px-2.5 py-1.5 text-xs rounded-lg bg-white text-[#0A2F73] font-semibold"
            >
              <option value="all">{tr(lang, 'All Department', 'ಎಲ್ಲಾ ಇಲಾಖೆ')}</option>
              <option value="mine">{tr(lang, 'Assigned to Me', 'ನನಗೆ ನಿಯೋಜಿತ')}</option>
              <option value="unassigned">{tr(lang, 'Unassigned', 'ನಿಯೋಜಿಸಿಲ್ಲ')}</option>
            </select>
            {categoryOptions.length > 1 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-white text-[#0A2F73] font-semibold"
              >
                <option value="all">{tr(lang, 'All Categories', 'ಎಲ್ಲಾ ವರ್ಗಗಳು')}</option>
                {categoryOptions.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            )}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg bg-white text-[#0A2F73] font-semibold"
            >
              <option value="all">{tr(lang, 'All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿ')}</option>
              <option value="submitted">{tr(lang, 'Submitted', 'ಸಲ್ಲಿಸಲಾಗಿದೆ')}</option>
              <option value="under_review">{tr(lang, 'Under Review', 'ಪರಿಶೀಲನೆಯಲ್ಲಿ')}</option>
              <option value="missing_documents">{tr(lang, 'Missing Docs', 'ದಾಖಲೆ ಕೊರತೆ')}</option>
              <option value="approved">{tr(lang, 'Approved', 'ಅನುಮೋದಿತ')}</option>
              <option value="rejected">{tr(lang, 'Rejected', 'ತಿರಸ್ಕೃತ')}</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="p-10 text-center text-xs text-slate-500">
            {tr(lang, 'No matching applications in your assigned department scope.', 'ನಿಮ್ಮ ನಿಯೋಜಿತ ಇಲಾಖಾ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ಯಾವುದೇ ಹೊಂದಾಣಿಕೆಯ ಅರ್ಜಿಗಳಿಲ್ಲ.')}
          </p>
        ) : (
          <div className="divide-y divide-slate-200">
            {filtered.map((app) => {
              const isAssignedToMe = Boolean(
                currentEmployeeId && app.assignedEmployeeId === currentEmployeeId
              );
              const isAssignedToOther = Boolean(
                app.assignedEmployeeId &&
                  currentEmployeeId &&
                  app.assignedEmployeeId !== currentEmployeeId
              );
              const deptLabel =
                lang === 'kn' && app.departmentNameKn ? app.departmentNameKn : app.departmentNameEn;
              return (
                <div key={app.id} className="p-5 space-y-3.5 hover:bg-slate-50/60 transition-colors">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-mono font-extrabold text-[#0A2F73]">
                          {app.applicationNumber}
                        </span>
                        <PriorityLevelBadge level={app.priorityLevel} lang={lang} size="xs" />
                        {deptLabel && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[11px] font-bold text-[#0F3F91]">
                            {deptLabel}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-900">
                          {lang === 'kn' && app.serviceNameKn ? app.serviceNameKn : app.serviceNameEn}
                        </span>
                        {isAssignedToMe ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                            {tr(lang, 'Assigned to You', 'ನಿಮಗೆ ನಿಯೋಜಿತ')}
                          </span>
                        ) : isAssignedToOther ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-700">
                            <Lock className="w-3 h-3" />
                            {tr(lang, 'Assigned to', 'ನಿಯೋಜಿತರು:')} {app.assignedEmployeeName || `#${app.assignedEmployeeId}`}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                            {tr(lang, 'Unassigned Dept. Pool', 'ನಿಯೋಜಿಸದ ಇಲಾಖೆ')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          {app.citizen.fullName} ({app.citizen.mobile || app.citizen.email})
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                            (app.citizenRewardPoints ?? 0) >= effectiveRewardConfig.eligibilityThreshold
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          <Coins className="w-3 h-3" />
                          {app.citizenRewardPoints ?? 0} {tr(lang, 'pts', 'ಅಂಕ')}
                        </span>
                        <span>
                          {tr(lang, 'Token:', 'ಟೋಕನ್:')}{' '}
                          <strong className="font-mono text-[#0A2F73]">{app.tokenNumber}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {app.appointmentDate}
                        </span>
                      </p>
                      {app.priorityLevel && app.priorityLevel !== 'normal' && (
                        <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1 mt-1.5">
                          <strong>{tr(lang, 'Reward Priority:', 'ಬಹುಮಾನ ಆದ್ಯತೆ:')}</strong>{' '}
                          {app.rewardPointsUsed || 0} {tr(lang, 'pts redeemed', 'ಅಂಕ ಬಳಸಲಾಗಿದೆ')}
                          {app.priorityApprovedByName
                            ? ` · ${tr(lang, 'Approved by', 'ಅನುಮೋದಿಸಿದವರು:')} ${app.priorityApprovedByName}`
                            : ''}
                          {app.priorityReason ? ` · ${app.priorityReason}` : ''}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {token &&
                        ['submitted', 'under_review', 'missing_documents'].includes(app.status) &&
                        !['completed', 'cancelled'].includes(app.tokenStatus || '') &&
                        (!app.priorityLevel || app.priorityLevel === 'normal') &&
                        (app.citizenRewardPoints ?? 0) >= effectiveRewardConfig.eligibilityThreshold &&
                        (app.citizenRewardPoints ?? 0) >= effectiveRewardConfig.secondPriorityPoints && (
                          <button
                            type="button"
                            onClick={() =>
                              setPriorityModalTarget({
                                mode: 'apply',
                                applicationId: app.id,
                                applicationNumber: app.applicationNumber,
                                serviceNameEn: app.serviceNameEn,
                                departmentNameEn: app.departmentNameEn,
                                tokenNumber: app.tokenNumber,
                                citizenName: app.citizen.fullName,
                                availablePoints: app.citizenRewardPoints ?? 0,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                          >
                            <Award className="w-3.5 h-3.5" />
                            {tr(lang, 'Apply Reward Priority', 'ಬಹುಮಾನ ಆದ್ಯತೆ')}
                          </button>
                        )}
                      {token &&
                        ['submitted', 'under_review', 'missing_documents'].includes(app.status) &&
                        !['completed', 'cancelled'].includes(app.tokenStatus || '') &&
                        app.priorityLevel &&
                        app.priorityLevel !== 'normal' && (
                          <button
                            type="button"
                            onClick={() =>
                              setPriorityModalTarget({
                                mode: 'cancel',
                                applicationId: app.id,
                                applicationNumber: app.applicationNumber,
                                serviceNameEn: app.serviceNameEn,
                                departmentNameEn: app.departmentNameEn,
                                tokenNumber: app.tokenNumber,
                                citizenName: app.citizen.fullName,
                                availablePoints: app.citizenRewardPoints ?? 0,
                                currentPriorityLevel: app.priorityLevel,
                                currentPointsUsed: app.rewardPointsUsed,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg border border-red-300 text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            {tr(lang, 'Cancel Priority', 'ಆದ್ಯತೆ ರದ್ದು')}
                          </button>
                        )}
                      <span className={`px-3 py-1 rounded-full text-xs font-bold ${statusBadgeClass(app.status)}`}>
                        {translateStatus(lang, app.status)}
                      </span>
                    </div>
                  </div>

                  {app.documents.length > 0 && (
                    <div className="rounded-xl bg-[#F4F8FF] border border-[#D8E5FA] p-3 space-y-2">
                      <p className="text-xs font-bold text-[#0A2F73]">
                        {tr(lang, 'Uploaded Documents', 'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆಗಳು')} ({app.documents.length})
                      </p>
                      {app.documents.map((doc) => {
                        const effectiveStatus = getEffectiveOfficerDocStatus(doc);
                        const safeRemarks = sanitizeOfficerDocRemarks(doc.remarks);
                        const isRejectingThis = rejectingDocId === doc.id;
                        const isHistoryOpen = openDocHistoryId === doc.id;
                        const isInspected = Boolean(inspectedDocIds[doc.id]);
                        const showInspectPrompt = inspectPromptDocId === doc.id && !isInspected;
                        const historyEntries = docHistoryMap[doc.id] || [];
                        return (
                          <div
                            key={doc.id}
                            className="bg-white px-3 py-2 rounded-lg border border-slate-200 text-xs space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="font-medium text-slate-800 truncate">{doc.originalName}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadgeClass(effectiveStatus)}`}>
                                  {formatOfficerDocStatus(lang, effectiveStatus)}
                                </span>
                                {safeRemarks && (
                                  <span className="text-[11px] text-slate-500 truncate max-w-[220px]" title={safeRemarks}>
                                    · {safeRemarks}
                                  </span>
                                )}
                                {effectiveStatus === 'verified' && doc.verifiedByName && (
                                  <span className="text-[11px] text-emerald-700 font-medium truncate max-w-[180px]">
                                    · {tr(lang, 'Verified by', 'ಪರಿಶೀಲಿಸಿದವರು')} {doc.verifiedByName}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {doc.fileAvailable !== false && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        markDocInspected(doc.id);
                                        onPreviewDocument(doc.id, doc.originalName);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-[#0E4CA8] font-semibold text-[11px] hover:bg-blue-100 cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>{tr(lang, 'Preview', 'ನೋಡಿ')}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        markDocInspected(doc.id);
                                        onDownloadDocument(doc.id, doc.originalName);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-slate-700 font-semibold text-[11px] hover:bg-slate-50 cursor-pointer"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>{tr(lang, 'Download', 'ಡೌನ್‌ಲೋಡ್')}</span>
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => toggleDocHistory(doc.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-slate-700 font-semibold text-[11px] hover:bg-slate-50 cursor-pointer"
                                >
                                  <History className="w-3 h-3" />
                                  <span>{tr(lang, 'History', 'ಇತಿಹಾಸ')}</span>
                                </button>
                                {!isAssignedToOther && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (doc.fileAvailable !== false && !isInspected) {
                                          setInspectPromptDocId(doc.id);
                                          return;
                                        }
                                        setInspectPromptDocId(null);
                                        setRejectingDocId((prev) => (prev === doc.id ? null : prev));
                                        await onDocVerify(doc.id, 'verified', 'Verified after manual inspection');
                                        if (openDocHistoryId === doc.id) {
                                          await loadDocHistory(doc.id);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                                    >
                                      {tr(lang, 'Verify', 'ಪರಿಶೀಲಿಸಿ')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setInspectPromptDocId(null);
                                        setRejectingDocId(isRejectingThis ? null : doc.id);
                                        setDocRejectReason(safeRemarks || '');
                                      }}
                                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                                    >
                                      {t(lang, 'reject')}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {showInspectPrompt && !isAssignedToOther && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-[11px] text-[#0A2F73]">
                                <span>
                                  {tr(
                                    lang,
                                    'Open and inspect this document before manual approval.',
                                    'ದಾಖಲೆಯನ್ನು ಅನುಮೋದಿಸುವ ಮೊದಲು ತೆರೆದು ಪರಿಶೀಲಿಸಿ.'
                                  )}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    markDocInspected(doc.id);
                                    onPreviewDocument(doc.id, doc.originalName);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0E4CA8] hover:bg-[#0A3A82] text-white font-bold text-[11px] cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>{tr(lang, 'Open & Inspect', 'ತೆರೆದು ಪರಿಶೀಲಿಸಿ')}</span>
                                </button>
                              </div>
                            )}

                            {isRejectingThis && !isAssignedToOther && (
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-200">
                                <input
                                  type="text"
                                  value={docRejectReason}
                                  onChange={(e) => setDocRejectReason(e.target.value)}
                                  placeholder={tr(
                                    lang,
                                    'Enter rejection reason (required)...',
                                    'ತಿರಸ್ಕರಣೆಯ ಕಾರಣ ನಮೂದಿಸಿ (ಕಡ್ಡಾಯ)...'
                                  )}
                                  className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-rose-300 bg-white"
                                />
                                <button
                                  type="button"
                                  disabled={!docRejectReason.trim()}
                                  onClick={async () => {
                                    const reason = docRejectReason.trim();
                                    if (!reason) return;
                                    await onDocVerify(doc.id, 'rejected', reason);
                                    setRejectingDocId(null);
                                    setDocRejectReason('');
                                    if (openDocHistoryId === doc.id) {
                                      await loadDocHistory(doc.id);
                                    }
                                  }}
                                  className="px-3 py-1.5 rounded-md bg-rose-700 hover:bg-rose-800 text-white font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                                >
                                  {tr(lang, 'Confirm Reject', 'ತಿರಸ್ಕರಣೆ ದೃಢೀಕರಿಸಿ')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectingDocId(null);
                                    setDocRejectReason('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] font-semibold cursor-pointer"
                                >
                                  {tr(lang, 'Cancel', 'ರದ್ದು')}
                                </button>
                              </div>
                            )}

                            {isHistoryOpen && (
                              <div className="pt-2 border-t border-slate-200 space-y-1">
                                <p className="text-[10.5px] font-bold text-[#0A2F73]">
                                  {tr(lang, 'Document Verification History', 'ದಾಖಲೆ ಪರಿಶೀಲನಾ ಇತಿಹಾಸ')}
                                </p>
                                {historyEntries.length === 0 ? (
                                  <p className="text-[11px] text-slate-500">
                                    {tr(lang, 'No verification history entries found.', 'ಯಾವುದೇ ಪರಿಶೀಲನಾ ಇತಿಹಾಸ ಕಂಡುಬಂದಿಲ್ಲ.')}
                                  </p>
                                ) : (
                                  <ul className="space-y-1">
                                    {historyEntries.map((h) => {
                                      const officerIdLabel = h.actorEmployeeCode
                                        ? h.actorEmployeeCode
                                        : h.actorUserId
                                        ? `ID #${h.actorUserId}`
                                        : null;
                                      return (
                                        <li
                                          key={h.id}
                                          className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 px-2 py-1 rounded border border-slate-200"
                                        >
                                          <span>
                                            <strong>{h.actorName}</strong>
                                            {officerIdLabel ? (
                                              <span className="text-slate-500 font-mono"> ({officerIdLabel})</span>
                                            ) : null}{' '}
                                            · {formatOfficerDocStatus(lang, h.previousStatus)} →{' '}
                                            <strong>{formatOfficerDocStatus(lang, h.newStatus)}</strong>
                                            {h.remarks ? ` — ${h.remarks}` : ''}
                                          </span>
                                          <span className="font-mono text-[10px] text-slate-500">
                                            {formatIstDateTime(h.createdAt)}
                                          </span>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isAssignedToOther ? (
                    <div className="px-3.5 py-2.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                      <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>
                        {tr(
                          lang,
                          `Assigned to ${app.assignedEmployeeName || 'another Municipal Officer'}. Contact your Administrator if reassignment is required.`,
                          `ಈ ಅರ್ಜಿಯನ್ನು ${app.assignedEmployeeName || 'ಬೇರೆ ಅಧಿಕಾರಿ'} ಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ. ಮರುನಿಯೋಜನೆಗೆ ಆಡಳಿತಾಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.`
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={remarksMap[`app-${app.id}`] || ''}
                        onChange={(e) =>
                          setRemarksMap((prev) => ({ ...prev, [`app-${app.id}`]: e.target.value }))
                        }
                        placeholder={tr(
                          lang,
                          'Officer remarks / missing document note / rejection reason...',
                          'ಅಧಿಕಾರಿಯ ಟಿಪ್ಪಣಿ / ಕೊರತೆ ದಾಖಲೆ ಸೂಚನೆ / ತಿರಸ್ಕಾರದ ಕಾರಣ...'
                        )}
                        className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onApplicationDecision(app.id, 'approved')}
                          className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#1665E0] hover:bg-[#1053BD] text-white cursor-pointer"
                        >
                          {t(lang, 'approve')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onApplicationDecision(app.id, 'missing_documents')}
                          className="px-3.5 py-2 text-xs font-bold rounded-lg bg-amber-500 hover:bg-amber-600 text-white cursor-pointer"
                        >
                          {tr(lang, 'Request Docs', 'ದಾಖಲೆ ಕೋರಿ')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onApplicationDecision(app.id, 'rejected')}
                          className="px-3.5 py-2 text-xs font-bold rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                        >
                          {t(lang, 'reject')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {priorityNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {priorityNotice}
          </span>
          <button type="button" onClick={() => setPriorityNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Office & Department-Scoped Citizen Queue Category Verification (Separate from Reward Points) */}
      {token && (
        <OfficerCitizenCategoryVerificationPanel
          token={token}
          lang={lang}
          onPreviewDocument={onPreviewDocument}
          onChanged={onRefresh}
        />
      )}

      {/* Department-Scoped Citizen Reward Priority Panel */}
      {token && (
        <RewardPriorityManagementPanel
          token={token}
          lang={lang}
          role="employee"
          onChanged={onRefresh}
        />
      )}

      {token && priorityModalTarget && (
        <RewardPriorityActionModal
          token={token}
          lang={lang}
          config={effectiveRewardConfig}
          target={priorityModalTarget}
          onClose={() => setPriorityModalTarget(null)}
          onSuccess={(msg) => {
            setPriorityNotice(msg);
            onRefresh?.();
          }}
        />
      )}

      {/* Officer Application Assignment History */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_14px_rgba(12,42,99,0.07)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#0A2F73] flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            {tr(
              lang,
              `Recent Application Assignment History (${assignmentHistory.length})`,
              `ಇತ್ತೀಚಿನ ಅರ್ಜಿ ನಿಯೋಜನೆ ಇತಿಹಾಸ (${assignmentHistory.length})`
            )}
          </h3>
        </div>
        {assignmentHistory.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">
            {tr(
              lang,
              'No assignment or reassignment records involving your account yet.',
              'ನಿಮ್ಮ ಖಾತೆಗೆ ಸಂಬಂಧಿಸಿದ ಯಾವುದೇ ನಿಯೋಜನೆ ಇತಿಹಾಸ ಇನ್ನೂ ದಾಖಲಾಗಿಲ್ಲ.'
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4">{tr(lang, 'Time (IST)', 'ಸಮಯ (IST)')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Application & Category', 'ಅರ್ಜಿ ಮತ್ತು ವರ್ಗ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Transfer', 'ವರ್ಗಾವಣೆ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Mode', 'ವಿಧಾನ')}</th>
                  <th className="py-2.5 px-4">{tr(lang, 'Assigned By & Reason', 'ನಿಯೋಜಿಸಿದವರು ಮತ್ತು ಕಾರಣ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {assignmentHistory.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {formatIstDateTime(h.createdAt)}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-mono font-bold text-[#0A2F73]">{h.applicationNumber}</p>
                      <p className="text-[11px] text-slate-500">
                        {lang === 'kn' && h.serviceNameKn ? h.serviceNameKn : h.serviceNameEn}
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
                      <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-semibold">
                        {h.assignmentMode.replace(/_/g, ' ')}
                      </span>
                      {h.isAdminOverride && (
                        <span className="ml-1.5 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-900">
                          {tr(lang, 'Override', 'ಓವರ್‌ರೈಡ್')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-slate-800">{h.assignedByName}</p>
                      {h.reason && <p className="text-[11px] text-slate-500">{h.reason}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export const OfficerComplaintsTab: React.FC<{
  lang: 'en' | 'kn';
  complaints: OfficerComplaintItem[];
  canApproveComplaints: boolean;
  remarksMap: Record<string, string>;
  setRemarksMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  pointsMap: Record<number, number>;
  setPointsMap: React.Dispatch<React.SetStateAction<Record<number, number>>>;
  onComplaintDecision: (
    complaintId: number,
    decision: 'verified_approved' | 'rejected' | 'resolved'
  ) => void;
}> = ({
  lang,
  complaints,
  canApproveComplaints,
  remarksMap,
  setRemarksMap,
  pointsMap,
  setPointsMap,
  onComplaintDecision,
}) => {
  const [statusFilter, setStatusFilter] = useState('all');
  const filtered = useMemo(
    () => complaints.filter((c) => statusFilter === 'all' || c.status === statusFilter),
    [complaints, statusFilter]
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_14px_rgba(12,42,99,0.07)] overflow-hidden">
      <div className="bg-gradient-to-r from-[#0F3F91] to-[#1755BE] px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-blue-100" />
          <div>
            <h2 className="text-base font-bold">
              {tr(lang, 'Civic Complaint Verification & Reward Points', 'ನಾಗರಿಕ ದೂರು ಪರಿಶೀಲನೆ ಮತ್ತು ಬಹುಮಾನ ಅಂಕಗಳು')}
            </h2>
            <p className="text-[11px] text-blue-100">
              {canApproveComplaints
                ? tr(lang, 'Verify field reports, award citizen reward points, and resolve issues.', 'ದೂರುಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ಬಹುಮಾನ ಅಂಕ ನೀಡಿ ಮತ್ತು ಪರಿಹರಿಸಿ.')
                : tr(lang, 'Read-only view: complaint approval permission is managed by your Municipal Admin.', 'ಓದುವ-ಮಾತ್ರ ವೀಕ್ಷಣೆ: ದೂರು ಅನುಮೋದನೆ ಅನುಮತಿಯನ್ನು ಆಡಳಿತಾಧಿಕಾರಿ ನಿರ್ವಹಿಸುತ್ತಾರೆ.')}
            </p>
          </div>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 text-xs rounded-lg bg-white text-[#0A2F73] font-semibold"
        >
          <option value="all">{tr(lang, 'All Complaints', 'ಎಲ್ಲಾ ದೂರುಗಳು')}</option>
          <option value="submitted">{tr(lang, 'Submitted', 'ಸಲ್ಲಿಸಲಾಗಿದೆ')}</option>
          <option value="assigned">{tr(lang, 'Assigned', 'ನಿಯೋಜಿಸಲಾಗಿದೆ')}</option>
          <option value="verified_approved">{tr(lang, 'Verified', 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ')}</option>
          <option value="resolved">{tr(lang, 'Resolved', 'ಪರಿಹರಿಸಲಾಗಿದೆ')}</option>
          <option value="rejected">{tr(lang, 'Rejected', 'ತಿರಸ್ಕೃತ')}</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="p-10 text-center text-xs text-slate-500">
          {tr(lang, 'No civic complaints in your office jurisdiction.', 'ನಿಮ್ಮ ಕಚೇರಿ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ಯಾವುದೇ ನಾಗರಿಕ ದೂರುಗಳಿಲ್ಲ.')}
        </p>
      ) : (
        <div className="divide-y divide-slate-200">
          {filtered.map((c) => (
            <div key={c.id} className="p-5 space-y-3 hover:bg-slate-50/60 transition-colors">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-mono font-extrabold text-[#0A2F73]">
                      {c.trackingNumber}
                    </span>
                    <span className="text-sm font-bold text-[#1458C8]">
                      · {translateCategory(lang, c.category)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{c.description}</p>
                  <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      {c.locationText} · {c.districtName} ({c.talukName})
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      {c.citizen.fullName}
                    </span>
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${statusBadgeClass(c.status)}`}>
                    {translateStatus(lang, c.status)}
                  </span>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {tr(lang, 'Reward:', 'ಬಹುಮಾನ:')}{' '}
                    {c.rewardStatus === 'claimed'
                      ? tr(lang, `Claimed (+${c.rewardPointsAwarded} pts)`, `ಪಡೆದಿದೆ (+${c.rewardPointsAwarded} ಅಂಕ)`)
                      : c.rewardStatus === 'eligible'
                        ? tr(lang, `Eligible to Claim (+${c.eligibleRewardPoints || 0} pts)`, `ಪಡೆಯಲು ಅರ್ಹ (+${c.eligibleRewardPoints || 0} ಅಂಕ)`)
                        : c.rewardStatus === 'not_eligible'
                          ? tr(lang, 'Not Eligible', 'ಅರ್ಹವಲ್ಲ')
                          : tr(lang, 'Pending', 'ಬಾಕಿ ಇದೆ')}
                  </p>
                </div>
              </div>

              {c.images.some((img) => img.fileAvailable !== false) && (
                <div className="flex flex-wrap gap-3">
                  {c.images
                    .filter((img) => img.fileAvailable !== false)
                    .map((img) => (
                      <a key={img.id} href={img.storedPath} target="_blank" rel="noreferrer">
                        <img
                          src={img.storedPath}
                          alt={tr(lang, 'Complaint evidence', 'ದೂರಿನ ಸಾಕ್ಷ್ಯ')}
                          className="w-24 h-20 object-cover rounded-lg border border-slate-200 hover:ring-2 hover:ring-blue-400 transition-all"
                        />
                      </a>
                    ))}
                </div>
              )}

              {canApproveComplaints && (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={remarksMap[`cmp-${c.id}`] || ''}
                    onChange={(e) =>
                      setRemarksMap((prev) => ({ ...prev, [`cmp-${c.id}`]: e.target.value }))
                    }
                    placeholder={tr(
                      lang,
                      'Field verification remarks / rejection reason...',
                      'ಕ್ಷೇತ್ರ ಪರಿಶೀಲನೆ ಟಿಪ್ಪಣಿ / ತಿರಸ್ಕಾರದ ಕಾರಣ...'
                    )}
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => onComplaintDecision(c.id, 'verified_approved')}
                    className="px-3.5 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  >
                    {tr(lang, 'Verify & Approve', 'ಪರಿಶೀಲಿಸಿ & ಅನುಮೋದಿಸಿ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onComplaintDecision(c.id, 'resolved')}
                    className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#1458C8] hover:bg-[#0E4399] text-white cursor-pointer"
                  >
                    {tr(lang, 'Mark Resolved', 'ಪರಿಹರಿಸಿ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onComplaintDecision(c.id, 'rejected')}
                    className="px-3.5 py-2 text-xs font-bold rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                  >
                    {t(lang, 'reject')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const OfficerDailyReportsTab: React.FC<{
  lang: 'en' | 'kn';
  data: EmployeeOverviewData | null;
}> = ({ lang, data }) => {
  const totalMinutes = data?.stats.totalServiceMinutes ?? 0;
  const formattedTime =
    totalMinutes >= 60 ? `${(totalMinutes / 60).toFixed(1)} hrs` : `${totalMinutes} mins`;

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_14px_rgba(12,42,99,0.07)] overflow-hidden">
        <div className="bg-gradient-to-r from-[#0F3F91] to-[#1755BE] px-5 py-3.5 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-blue-100" />
            <div>
              <h2 className="text-base font-bold">
                {tr(lang, `Daily Counter Productivity Report (${data?.today || ''})`, `ದೈನಂದಿನ ಕೌಂಟರ್ ಕಾರ್ಯಕ್ಷಮತೆ ವರದಿ (${data?.today || ''})`)}
              </h2>
              <p className="text-[11px] text-blue-100">
                {data?.employee.fullName} · {data?.employee.employeeCode} · {data?.employee.counterNumber}
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-[#F4F8FF] border border-[#D4E3FA]">
            <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {tr(lang, 'Tokens Served Today', 'ಇಂದು ಸೇವೆ ನೀಡಿದ ಟೋಕನ್')}
            </p>
            <p className="text-3xl font-extrabold text-[#0A2F73] mt-1.5 tabular-nums">
              <AnimatedCounter value={data?.stats.completedServices ?? 0} />
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#F4F8FF] border border-[#D4E3FA]">
            <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#1565D8]" />
              {tr(lang, 'Total / Avg Service Time', 'ಒಟ್ಟು / ಸರಾಸರಿ ಸೇವಾ ಸಮಯ')}
            </p>
            <p className="text-2xl font-extrabold text-[#0A2F73] mt-1.5 tabular-nums">
              {formattedTime}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {tr(lang, 'Avg:', 'ಸರಾಸರಿ:')} {data?.stats.avgServiceMinutes ?? 0} mins / token
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#F4F8FF] border border-[#D4E3FA]">
            <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-[#7A56EC]" />
              {tr(lang, 'Service Efficiency', 'ಸೇವಾ ದಕ್ಷತೆ')}
            </p>
            <p className="text-3xl font-extrabold text-[#0A2F73] mt-1.5 tabular-nums">
              {data?.stats.serviceEfficiency !== null && data?.stats.serviceEfficiency !== undefined
                ? `${data.stats.serviceEfficiency}%`
                : '—'}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#F4F8FF] border border-[#D4E3FA]">
            <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              {tr(lang, 'Pending Applications', 'ಬಾಕಿ ಅರ್ಜಿಗಳು')}
            </p>
            <p className="text-3xl font-extrabold text-[#0A2F73] mt-1.5 tabular-nums">
              <AnimatedCounter value={data?.stats.pendingApplications ?? 0} />
            </p>
          </div>
        </div>
      </div>

      <OfficerServiceTrendChart
        lang={lang}
        daily={data?.serviceTrend?.daily || []}
        hourly={data?.serviceTrend?.hourly || []}
        heightClass="h-[260px]"
      />
    </div>
  );
};

export const OfficerQrVerifyModal: React.FC<{
  lang: 'en' | 'kn';
  open: boolean;
  onClose: () => void;
  qrInput: string;
  setQrInput: (v: string) => void;
  qrResult: OfficerQrResult | null;
  onSubmitVerify: (e: React.FormEvent) => void;
}> = ({ lang, open, onClose, qrInput, setQrInput, qrResult, onSubmitVerify }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="bg-gradient-to-r from-[#0F3F91] to-[#1755BE] px-5 py-3.5 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5" />
            <h3 className="text-sm font-bold">
              {tr(lang, 'QR Code / Token Verification', 'QR ಕೋಡ್ / ಟೋಕನ್ ಪರಿಶೀಲನೆ')}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <PortalBackButton lang={lang} onClick={onClose} variant="dark" size="sm" />
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
              aria-label={tr(lang, 'Close', 'ಮುಚ್ಚಿ')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={onSubmitVerify} className="p-5 space-y-4">
          <p className="text-xs text-slate-600">
            {tr(
              lang,
              'Scan a citizen appointment QR payload or enter the Token Number / Appointment ID to verify live booking authenticity.',
              'ನೇರ ಬುಕಿಂಗ್ ದೃಢೀಕರಿಸಲು ನಾಗರಿಕರ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಅಥವಾ ಟೋಕನ್ ಸಂಖ್ಯೆ / ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಐಡಿ ನಮೂದಿಸಿ.'
            )}
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              autoFocus
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder={tr(lang, 'Scan QR JSON or enter Token / APT ID...', 'QR JSON ಅಥವಾ ಟೋಕನ್ / APT ಐಡಿ ನಮೂದಿಸಿ...')}
              className="flex-1 px-3 py-2.5 text-xs font-mono rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-[#1362D6] hover:bg-[#0D4DB2] text-white text-xs font-bold cursor-pointer"
            >
              {tr(lang, 'Verify', 'ಪರಿಶೀಲಿಸಿ')}
            </button>
          </div>

          {qrResult && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1.5">
              <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>
                  {tr(lang, 'Verified Token:', 'ಪರಿಶೀಲಿತ ಟೋಕನ್:')} {qrResult.token.tokenNumber} (
                  {translateStatus(lang, qrResult.token.status)})
                </span>
              </p>
              <p className="text-emerald-900 font-semibold">
                {qrResult.citizen.fullName} · {qrResult.service.nameEn}
              </p>
              <p className="font-mono text-[11px] text-emerald-800">
                {qrResult.appointment.appointmentCode} · {qrResult.token.tokenDate} ·{' '}
                {qrResult.appointment.reportingTime}
              </p>
              <p className="text-[11px] text-emerald-700">{qrResult.office.nameEn}</p>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
