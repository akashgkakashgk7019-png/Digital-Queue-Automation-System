import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Download,
  Edit3,
  FileSpreadsheet,
  Flag,
  FolderKanban,
  Globe,
  LayoutDashboard,
  ListChecks,
  MapPin,
  MessageSquare,
  Search,
  Send,
  Settings,
  Ticket,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  localizedName,
  t,
  tr,
  translateCategory,
  translateError,
  translateServerMessage,
  translateStatus,
} from '../i18n/translations.ts';
import { apiFetch } from '../lib/api.ts';
import {
  exportAdminReportExcel,
  exportAdminReportPdf,
  type AdminReportExportData,
} from '../lib/exportReports.ts';
import { sanitizeHttpUrl } from '../lib/officeLocator.ts';
import { useNavigationHistory } from '../lib/useNavigationHistory.ts';
import type { NavItem } from '../components/DashboardShell.tsx';
import { AdminPortalShell } from '../components/AdminPortalShell.tsx';
import type {
  AdminOverviewResponse,
  AssignedDepartmentInfo,
  OfficerWorkloadMetrics,
} from '../components/adminTypes.ts';
import type { SmartAdminView } from '../components/SmartAdminModules.tsx';
import {
  SearchableLocationSelect,
  buildLocationSearchText,
} from '../components/SearchableLocationSelect.tsx';
import type { IotDeviceInfo } from '../types/index.ts';

const AdminOverviewView = React.lazy(() =>
  import('../components/AdminOverviewView.tsx').then((module) => ({
    default: module.AdminOverviewView,
  }))
);
const AdminApplicationAssignmentPanel = React.lazy(() =>
  import('../components/AdminApplicationAssignmentPanel.tsx').then((module) => ({
    default: module.AdminApplicationAssignmentPanel,
  }))
);
const AdminDocumentVerificationSection = React.lazy(() =>
  import('../components/AdminDocumentVerificationSection.tsx').then((module) => ({
    default: module.AdminDocumentVerificationSection,
  }))
);
const AdminMultiDepartmentPanel = React.lazy(() =>
  import('../components/AdminMultiDepartmentPanel.tsx').then((module) => ({
    default: module.AdminMultiDepartmentPanel,
  }))
);
const AdminReminderManagementPanel = React.lazy(() =>
  import('../components/AdminReminderManagementPanel.tsx').then((module) => ({
    default: module.AdminReminderManagementPanel,
  }))
);
const AdminCitizenCategoryPanel = React.lazy(() =>
  import('../components/AdminCitizenCategoryPanel.tsx').then((module) => ({
    default: module.AdminCitizenCategoryPanel,
  }))
);
const Esp32Simulator = React.lazy(() =>
  import('../components/Esp32Simulator.tsx').then((module) => ({
    default: module.Esp32Simulator,
  }))
);
const SmartAdminModules = React.lazy(() =>
  import('../components/SmartAdminModules.tsx').then((module) => ({
    default: module.SmartAdminModules,
  }))
);

const ADMIN_ULB_TYPES = [
  'City Corporation',
  'City Municipal Council (CMC)',
  'Town Municipal Council (TMC)',
  'Town Panchayat',
] as const;

export const AdminDashboard: React.FC<{ onOpenLiveDisplay: () => void }> = ({
  onOpenLiveDisplay,
}) => {
  const {
    user,
    token,
    lang,
    referenceData,
    refreshReferenceData,
    socket,
    socketConnected,
    lastTokenCall,
  } = useAuth();
  const tabHistory = useNavigationHistory<string>('overview');
  const activeTab = tabHistory.current;
  const setActiveTab = tabHistory.navigate;
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [trendDays, setTrendDays] = useState<7 | 14 | 30>(7);
  const [deptOfficeFilter, setDeptOfficeFilter] = useState('');
  const [deptRangeFilter, setDeptRangeFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Module datasets
  const [citizens, setCitizens] = useState<
    Array<{
      user: { id: number; fullName: string; email: string; mobile: string | null; status: string };
      profile: { totalRewardPoints: number; districtId: number | null; talukId: number | null } | null;
      districtName: string | null;
      talukName: string | null;
    }>
  >([]);
  const [citizenSearch, setCitizenSearch] = useState('');
  const [citizenDistrictFilter, setCitizenDistrictFilter] = useState('');

  const [focusAssignmentOfficerId, setFocusAssignmentOfficerId] = useState<number | null>(null);
  const [multiDeptOfficerId, setMultiDeptOfficerId] = useState<number | null>(null);
  const [multiDeptHistoryDeptId, setMultiDeptHistoryDeptId] = useState<number | null>(null);

  const [employees, setEmployees] = useState<
    Array<{
      user: { id: number; fullName: string; email: string; mobile: string | null; status: string };
      profile: {
        employeeCode: string;
        officeId: number;
        departmentId: number;
        counterNumber: string;
        designation: string;
        canApproveComplaints: boolean;
        canTransferTokens: boolean;
        workloadLimit?: number;
        approvalStatus: string;
        isActive: boolean;
      };
      officeName: string | null;
      departmentName: string | null;
      assignedDepartments?: AssignedDepartmentInfo[];
      workload?: OfficerWorkloadMetrics;
    }>
  >([]);

  const [adminsList, setAdminsList] = useState<
    Array<{
      user: { id: number; fullName: string; email: string; mobile: string | null; status: string };
      profile: {
        id: number;
        adminCode: string;
        officeId: number | null;
        departmentId: number | null;
        isSuperAdmin: boolean;
        approvalStatus: string;
      } | null;
      officeName: string | null;
      departmentName: string | null;
    }>
  >([]);

  const [officesData, setOfficesData] = useState<{
    offices: Array<{
      id: number;
      districtId: number;
      talukId: number;
      officeCode: string;
      nameEn: string;
      nameKn: string;
      officeType: string;
      address: string | null;
      contactPhone: string | null;
      contactEmail: string | null;
      latitude: number | null;
      longitude: number | null;
      sourceUrl: string | null;
      verificationStatus: 'verified' | 'pending_verification' | 'needs_review';
      verifiedAt: string | null;
      reviewNotes: string | null;
      locationVerificationStatus?: 'verified' | 'pending_verification' | 'needs_review';
      locationVerifiedAt?: string | null;
      locationSourceUrl?: string | null;
      locationVerificationNotes?: string | null;
      districtName: string;
      talukName: string;
      dailyCapacity: number;
      isDemoData: boolean;
      isActive: boolean;
    }>;
    holidays: Array<{
      id: number;
      officeId: number | null;
      officeNameEn?: string | null;
      officeNameKn?: string | null;
      holidayDate: string;
      dayOfWeekEn?: string;
      dayOfWeekKn?: string;
      title: string;
      titleKn?: string | null;
      descriptionEn?: string | null;
      descriptionKn?: string | null;
      isStatewide: boolean;
      isOfficeClosed?: boolean;
      isUpcoming?: boolean;
    }>;
    summary?: {
      total: number;
      verified: number;
      pendingVerification: number;
      needsReview: number;
      gpsVerified?: number;
      gpsPending?: number;
      gpsNeedsReview?: number;
    };
  }>({ offices: [], holidays: [] });

  const [departmentsList, setDepartmentsList] = useState<
    Array<{
      id: number;
      code: string;
      nameEn: string;
      nameKn: string;
      description: string;
      isActive: boolean;
      assignedOfficerCount?: number;
      assignedOfficers?: Array<{
        userId: number;
        fullName: string;
        employeeCode: string;
        officeNameEn: string;
        isPrimary: boolean;
      }>;
    }>
  >([]);

  const [servicesList, setServicesList] = useState<
    Array<{
      id: number;
      nameEn: string;
      nameKn: string;
      departmentName: string;
      feeInr: number;
      estimatedMinutes: number;
      isActive: boolean;
      documents: Array<{ id: number; documentNameEn: string; isMandatory: boolean }>;
    }>
  >([]);

  const [tokensList, setTokensList] = useState<
    Array<{
      token: { id: number; tokenNumber: string; status: string; tokenDate: string; counterNumber: string | null };
      appointment: { appointmentCode: string; reportingTime: string };
      citizenName: string;
      officeName: string;
      serviceName: string;
    }>
  >([]);
  const [tokenSearch, setTokenSearch] = useState('');
  const [tokenStatusFilter, setTokenStatusFilter] = useState('all');

  const [complaintsList, setComplaintsList] = useState<
    Array<{
      id: number;
      trackingNumber: string;
      category: string;
      description: string;
      locationText: string;
      districtName: string;
      talukName: string;
      citizenName: string;
      status: string;
      rewardPointsAwarded: number;
      images: Array<{ id: number; storedPath: string }>;
    }>
  >([]);

  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [reportData, setReportData] = useState<AdminReportExportData | null>(null);

  const [iotDevicesList, setIotDevicesList] = useState<IotDeviceInfo[]>([]);
  const [createdIotKey, setCreatedIotKey] = useState<string | null>(null);

  const [settingsList, setSettingsList] = useState<Array<{ key: string; value: string; description: string }>>([]);
  const [auditLogsList, setAuditLogsList] = useState<
    Array<{
      log: { id: number; action: string; entityType: string; actorRole: string; createdAt: string; detailsJson: string | null };
      actorName: string | null;
    }>
  >([]);

  // Forms state
  const [newEmp, setNewEmp] = useState({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    officeId: '',
    departmentId: '',
    departmentIds: [] as number[],
    counterNumber: 'Counter 2',
    designation: 'Municipal Officer',
  });
  const [editingOfficerId, setEditingOfficerId] = useState<number | null>(null);
  const [officerAssignDraft, setOfficerAssignDraft] = useState({
    officeId: '',
    departmentId: '',
    counterNumber: '',
    designation: '',
  });
  const [newOffice, setNewOffice] = useState({
    districtId: '',
    talukId: '',
    nameEn: '',
    nameKn: '',
    officeType: 'Town Municipal Council (TMC)',
    address: '',
    contactPhone: '',
    contactEmail: '',
    latitude: '',
    longitude: '',
    sourceUrl: '',
    verificationStatus: 'pending_verification' as 'verified' | 'pending_verification' | 'needs_review',
    dailyCapacity: 150,
  });
  const [officeMgmtSearch, setOfficeMgmtSearch] = useState('');
  const [officeMgmtDistrictId, setOfficeMgmtDistrictId] = useState('');
  const [officeMgmtTalukId, setOfficeMgmtTalukId] = useState('');
  const [officeMgmtType, setOfficeMgmtType] = useState('');
  const [officeMgmtStatus, setOfficeMgmtStatus] = useState('');
  const [officeMgmtLocationStatus, setOfficeMgmtLocationStatus] = useState('');
  const [editingOfficeId, setEditingOfficeId] = useState<number | null>(null);
  const [editOfficeDraft, setEditOfficeDraft] = useState({
    districtId: '',
    talukId: '',
    nameEn: '',
    nameKn: '',
    officeType: 'Town Municipal Council (TMC)',
    address: '',
    contactPhone: '',
    contactEmail: '',
    latitude: '',
    longitude: '',
    sourceUrl: '',
    verificationStatus: 'pending_verification' as 'verified' | 'pending_verification' | 'needs_review',
    reviewNotes: '',
    locationVerificationStatus: 'pending_verification' as
      | 'verified'
      | 'pending_verification'
      | 'needs_review',
    locationSourceUrl: '',
    locationVerificationNotes: '',
    dailyCapacity: 150,
    isActive: true,
  });
  const [verifyingOfficeId, setVerifyingOfficeId] = useState<number | null>(null);
  const [verifySourceInput, setVerifySourceInput] = useState('');
  const [verifyingLocationOfficeId, setVerifyingLocationOfficeId] = useState<number | null>(null);
  const [locationVerifyDraft, setLocationVerifyDraft] = useState({
    address: '',
    latitude: '',
    longitude: '',
    locationSourceUrl: '',
    locationVerificationNotes: '',
  });
  const [reviewingOfficeId, setReviewingOfficeId] = useState<number | null>(null);
  const [reviewNotesInput, setReviewNotesInput] = useState('');
  const [editingHolidayId, setEditingHolidayId] = useState<number | null>(null);
  const [newHoliday, setNewHoliday] = useState({
    holidayDate: '',
    title: '',
    titleKn: '',
    descriptionEn: '',
    descriptionKn: '',
    isStatewide: true,
    officeId: '',
    isOfficeClosed: true,
  });
  const [newDept, setNewDept] = useState({ nameEn: '', nameKn: '', description: '' });
  const [newSvc, setNewSvc] = useState({
    departmentId: '',
    nameEn: '',
    nameKn: '',
    feeInr: 50,
    estimatedMinutes: 15,
    docName: '',
  });
  const [newIot, setNewIot] = useState({ officeId: '', name: '', deviceCode: '' });
  const [adminSms, setAdminSms] = useState({
    citizenUserId: '',
    tokenNumber: '',
    title: 'Municipal Queue & Service Update',
    message: '',
  });
  const [sendingAdminSms, setSendingAdminSms] = useState(false);
  const [adminSmsResult, setAdminSmsResult] = useState<{
    citizenName: string;
    smsStatus: string;
    smsDetail: string;
    smsProvider?: string | null;
    smsRequestId?: string | null;
    composedMessage: string;
  } | null>(null);
  const [smsConfigDraft, setSmsConfigDraft] = useState({
    smsProvider: '',
    smsSenderId: 'KMUNIC',
    dltEntityId: '',
    dltTemplateId: '',
    autoSendOnTokenCall: true,
  });
  const [savingSmsConfig, setSavingSmsConfig] = useState(false);
  const [testSmsForm, setTestSmsForm] = useState({
    mobile: '',
    message: '',
  });
  const [sendingTestSms, setSendingTestSms] = useState(false);
  const [testSmsResult, setTestSmsResult] = useState<{
    status: string;
    provider: string | null;
    requestId: string | null;
    detail: string;
    mobileMasked: string;
    message: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    if (!token) return;
    setOverviewLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('days', String(trendDays));
      qs.set('deptRange', deptRangeFilter);
      if (deptOfficeFilter) qs.set('officeId', deptOfficeFilter);
      const res = await apiFetch<AdminOverviewResponse>(`/api/admin/overview?${qs.toString()}`, {
        token,
      });
      setOverview(res);
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Unable to load admin overview.', 'ಆಡಳಿತ ಅವಲೋಕನ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'));
    } finally {
      setOverviewLoading(false);
    }
  }, [token, trendDays, deptOfficeFilter, deptRangeFilter]);

  const handleMarkAllAdminNotificationsRead = useCallback(async () => {
    if (!token) return;
    try {
      await apiFetch('/api/admin/notifications/read-all', { method: 'PATCH', token });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              unreadNotificationCount: 0,
              adminNotifications: (prev.adminNotifications || []).map((n) => ({ ...n, isRead: true })),
            }
          : prev
      );
      setBanner(
        tr(
          lang,
          'All administrator notifications marked as read.',
          'ಎಲ್ಲಾ ಆಡಳಿತಾಧಿಕಾರಿ ಅಧಿಸೂಚನೆಗಳನ್ನು ಓದಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.'
        )
      );
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to update administrator notifications.',
          'ಆಡಳಿತಾಧಿಕಾರಿ ಅಧಿಸೂಚನೆಗಳನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    }
  }, [token, lang]);

  const loadTabData = useCallback(
    async (tab: string) => {
      if (!token) return;
      setError(null);
      try {
        if (tab === 'overview') await loadOverview();
        else if (tab === 'citizens') {
          const qs = new URLSearchParams();
          if (citizenSearch) qs.set('search', citizenSearch);
          if (citizenDistrictFilter) qs.set('districtId', citizenDistrictFilter);
          const res = await apiFetch<{ citizens: typeof citizens }>(`/api/admin/citizens?${qs}`, { token });
          setCitizens(res.citizens);
        } else if (tab === 'employees') {
          const [empRes, admRes] = await Promise.all([
            apiFetch<{ employees: typeof employees }>('/api/admin/employees', { token }),
            apiFetch<{ admins: typeof adminsList }>('/api/admin/admins', { token }),
          ]);
          setEmployees(empRes.employees);
          setAdminsList(admRes.admins);
        } else if (tab === 'offices') {
          const res = await apiFetch<typeof officesData>('/api/admin/offices', { token });
          setOfficesData(res);
        } else if (tab === 'departments') {
          const [deptRes, empRes] = await Promise.all([
            apiFetch<{ departments: typeof departmentsList }>('/api/admin/departments', { token }),
            apiFetch<{ employees: typeof employees }>('/api/admin/employees', { token }),
          ]);
          setDepartmentsList(deptRes.departments);
          setEmployees(empRes.employees);
        } else if (tab === 'services') {
          const res = await apiFetch<{ services: typeof servicesList }>('/api/admin/services', { token });
          setServicesList(res.services);
        } else if (tab === 'tokens') {
          const qs = new URLSearchParams();
          if (tokenSearch) qs.set('search', tokenSearch);
          if (tokenStatusFilter !== 'all') qs.set('status', tokenStatusFilter);
          const res = await apiFetch<{ tokens: typeof tokensList }>(`/api/admin/tokens?${qs}`, { token });
          setTokensList(res.tokens);
        } else if (tab === 'complaints') {
          const [compRes, empRes] = await Promise.all([
            apiFetch<{ complaints: typeof complaintsList }>('/api/admin/complaints', { token }),
            apiFetch<{ employees: typeof employees }>('/api/admin/employees', { token }),
          ]);
          setComplaintsList(compRes.complaints);
          setEmployees(empRes.employees);
        } else if (tab === 'reports') {
          const res = await apiFetch<AdminReportExportData>(`/api/admin/reports?period=${reportPeriod}`, { token });
          setReportData(res);
        } else if (tab === 'iot') {
          const res = await apiFetch<{ devices: IotDeviceInfo[] }>('/api/admin/iot-devices', { token });
          setIotDevicesList(res.devices);
        } else if (tab === 'settings') {
          const [setRes, logRes, citRes] = await Promise.all([
            apiFetch<{
              settings: typeof settingsList;
              messagingConfig?: AdminOverviewResponse['messagingConfig'];
            }>('/api/admin/settings', { token }),
            apiFetch<{ logs: typeof auditLogsList }>('/api/admin/audit-logs', { token }),
            apiFetch<{ citizens: typeof citizens }>('/api/admin/citizens', { token }),
          ]);
          setSettingsList(setRes.settings);
          setAuditLogsList(logRes.logs);
          setCitizens(citRes.citizens);
          if (setRes.messagingConfig) {
            const mc = setRes.messagingConfig;
            setOverview((prev) => (prev ? { ...prev, messagingConfig: mc } : prev));
            setSmsConfigDraft({
              smsProvider: mc.configuredProvider && mc.configuredProvider !== 'auto' ? mc.configuredProvider : '',
              smsSenderId: mc.smsSenderId || 'KMUNIC',
              dltEntityId: mc.dltEntityId || '',
              dltTemplateId: mc.dltTemplateId || '',
              autoSendOnTokenCall: mc.autoSendOnTokenCall !== false,
            });
          }
        }
      } catch (err: unknown) {
        setError(translateError(lang, err, 'Failed to load module data.', 'ಮಾಡ್ಯೂಲ್ ಡೇಟಾ ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ.'));
      }
    },
    [token, loadOverview, citizenSearch, citizenDistrictFilter, tokenSearch, tokenStatusFilter, reportPeriod]
  );

  useEffect(() => {
    loadTabData(activeTab);
  }, [activeTab, loadTabData]);

  useEffect(() => {
    if (!socket) return;
    const onQueue = () => {
      if (activeTab === 'overview' || activeTab === 'tokens') loadTabData(activeTab);
    };
    const onIot = () => {
      if (activeTab === 'overview' || activeTab === 'iot') loadTabData(activeTab);
    };
    socket.on('queue:updated', onQueue);
    socket.on('iot:display_update', onIot);
    return () => {
      socket.off('queue:updated', onQueue);
      socket.off('iot:display_update', onIot);
    };
  }, [socket, activeTab, loadTabData]);

  const handleSendAdminSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!adminSms.citizenUserId && !adminSms.tokenNumber.trim()) {
      setError(
        tr(
          lang,
          'Select a citizen or enter a token number before sending an SMS notification.',
          'SMS ಅಧಿಸೂಚನೆ ಕಳುಹಿಸುವ ಮೊದಲು ನಾಗರಿಕರನ್ನು ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಟೋಕನ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
        )
      );
      return;
    }
    setSendingAdminSms(true);
    setError(null);
    setAdminSmsResult(null);
    try {
      const res = await apiFetch<{
        citizenName: string;
        smsStatus: string;
        smsDetail: string;
        smsProvider?: string | null;
        smsRequestId?: string | null;
        composedMessage: string;
      }>('/api/admin/sms/send', {
        method: 'POST',
        token,
        body: {
          citizenUserId: adminSms.citizenUserId ? Number(adminSms.citizenUserId) : undefined,
          tokenNumber: adminSms.tokenNumber.trim() || undefined,
          title: adminSms.title.trim() || 'Municipal Service Notification',
          message: adminSms.message.trim(),
        },
      });
      setAdminSmsResult(res);
      setBanner(
        res.smsStatus === 'delivered'
          ? tr(lang, `SMS & in-app notification delivered to ${res.citizenName}.`, `${res.citizenName} ಅವರಿಗೆ SMS ಮತ್ತು ಆ್ಯಪ್ ಅಧಿಸೂಚನೆ ತಲುಪಿಸಲಾಗಿದೆ.`)
          : res.smsStatus === 'submitted'
            ? tr(
                lang,
                `SMS submitted to gateway${res.smsProvider ? ` (${res.smsProvider})` : ''} & in-app alert sent to ${res.citizenName}.`,
                `${res.citizenName} ಅವರಿಗೆ SMS ಗೇಟ್‌ವೇಗೆ ಕಳುಹಿಸಲಾಗಿದೆ ಮತ್ತು ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ತಲುಪಿದೆ.`
              )
            : tr(
                lang,
                `In-app notification delivered to ${res.citizenName}. External SMS status: ${res.smsStatus}.`,
                `${res.citizenName} ಅವರಿಗೆ ಆ್ಯಪ್ ಅಧಿಸೂಚನೆ ತಲುಪಿದೆ. ಬಾಹ್ಯ SMS ಸ್ಥಿತಿ: ${res.smsStatus}.`
              )
      );
      setAdminSms((prev) => ({ ...prev, message: '' }));
      loadTabData('settings');
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Failed to send SMS notification.', 'SMS ಅಧಿಸೂಚನೆ ಕಳುಹಿಸಲು ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setSendingAdminSms(false);
    }
  };

  const handleSaveSmsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingSmsConfig(true);
    setError(null);
    try {
      const res = await apiFetch<{
        messagingConfig: AdminOverviewResponse['messagingConfig'];
      }>('/api/admin/sms-config', {
        method: 'PUT',
        token,
        body: {
          provider: smsConfigDraft.smsProvider || 'auto',
          senderId: smsConfigDraft.smsSenderId,
          dltEntityId: smsConfigDraft.dltEntityId,
          dltTemplateId: smsConfigDraft.dltTemplateId,
          autoSendOnTokenCall: smsConfigDraft.autoSendOnTokenCall,
        },
      });
      setOverview((prev) => (prev ? { ...prev, messagingConfig: res.messagingConfig } : prev));
      setBanner(
        tr(
          lang,
          'SMS gateway and TRAI DLT settings saved securely. Secret API keys remain managed strictly via server environment variables.',
          'SMS ಗೇಟ್‌ವೇ ಮತ್ತು TRAI DLT ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಲಾಗಿದೆ.'
        )
      );
      loadTabData('settings');
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Failed to save SMS configuration.', 'SMS ಸಂರಚನೆ ಉಳಿಸಲು ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setSavingSmsConfig(false);
    }
  };

  const handleSendTestSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !testSmsForm.mobile.trim()) return;
    setSendingTestSms(true);
    setError(null);
    setTestSmsResult(null);
    try {
      const res = await apiFetch<{
        status: string;
        provider: string | null;
        requestId: string | null;
        detail: string;
        mobileMasked: string;
        message: string;
      }>('/api/admin/sms/test', {
        method: 'POST',
        token,
        body: {
          mobile: testSmsForm.mobile.trim(),
          message: testSmsForm.message.trim() || undefined,
        },
      });
      setTestSmsResult(res);
      setBanner(
        res.status === 'delivered'
          ? tr(lang, `Test SMS delivered to ${res.mobileMasked}.`, `ಪರೀಕ್ಷಾ SMS ${res.mobileMasked} ಗೆ ತಲುಪಿಸಲಾಗಿದೆ.`)
          : res.status === 'submitted'
            ? tr(
                lang,
                `Test SMS submitted to ${res.provider || 'SMS gateway'} for ${res.mobileMasked}.`,
                `ಪರೀಕ್ಷಾ SMS ಅನ್ನು ${res.mobileMasked} ಗಾಗಿ ಗೇಟ್‌ವೇಗೆ ಕಳುಹಿಸಲಾಗಿದೆ.`
              )
            : tr(
                lang,
                `Test SMS result: ${res.status} (${res.detail}).`,
                `ಪರೀಕ್ಷಾ SMS ಫಲಿತಾಂಶ: ${res.status}.`
              )
      );
      loadTabData('settings');
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Test SMS dispatch failed.', 'ಪರೀಕ್ಷಾ SMS ಕಳುಹಿಸಲು ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setSendingTestSms(false);
    }
  };

  const handleToggleCitizenStatus = async (userId: number, current: string) => {
    if (!token) return;
    const next = current === 'active' ? 'suspended' : 'active';
    await apiFetch(`/api/admin/citizens/${userId}/status`, { method: 'PATCH', token, body: { status: next } });
    setBanner(
      tr(
        lang,
        `Citizen account updated to ${translateStatus('en', next)}.`,
        `ನಾಗರಿಕ ಖಾತೆಯನ್ನು ${translateStatus('kn', next)} ಸ್ಥಿತಿಗೆ ನವೀಕರಿಸಲಾಗಿದೆ.`
      )
    );
    loadTabData('citizens');
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      const mergedDeptIds = Array.from(
        new Set([
          ...newEmp.departmentIds,
          ...(newEmp.departmentId ? [Number(newEmp.departmentId)] : []),
        ])
      ).filter((id) => Number.isInteger(id) && id > 0);
      await apiFetch('/api/admin/employees', {
        method: 'POST',
        token,
        body: {
          ...newEmp,
          officeId: Number(newEmp.officeId),
          departmentId: Number(newEmp.departmentId) || mergedDeptIds[0],
          departmentIds: mergedDeptIds,
        },
      });
      setBanner(
        tr(
          lang,
          `Municipal Officer ${newEmp.fullName} added and assigned to ${mergedDeptIds.length} department(s) (${newEmp.counterNumber}).`,
          `ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ${newEmp.fullName} ಅವರನ್ನು ಸೇರಿಸಲಾಗಿದೆ ಮತ್ತು ${mergedDeptIds.length} ಇಲಾಖೆ(ಗಳಿಗೆ) ನಿಯೋಜಿಸಲಾಗಿದೆ (${newEmp.counterNumber}).`
        )
      );
      setNewEmp({
        fullName: '',
        email: '',
        mobile: '',
        password: '',
        officeId: '',
        departmentId: '',
        departmentIds: [],
        counterNumber: 'Counter 2',
        designation: 'Municipal Officer',
      });
      loadTabData('employees');
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to add Municipal Officer.', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಯನ್ನು ಸೇರಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleReviewEmployee = async (
    empUserId: number,
    decision: 'approve' | 'reject' | 'activate' | 'suspend'
  ) => {
    if (!token) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/employees/${empUserId}/review`, {
        method: 'PATCH',
        token,
        body: { decision },
      });
      setBanner(
        tr(
          lang,
          `Municipal Officer account updated (${translateStatus('en', decision === 'approve' || decision === 'activate' ? 'active' : decision)}).`,
          `ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಖಾತೆ ನವೀಕರಿಸಲಾಗಿದೆ (${translateStatus('kn', decision === 'approve' || decision === 'activate' ? 'active' : decision)}).`
        )
      );
      loadTabData('employees');
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to review Municipal Officer account.', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಪರಿಶೀಲಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleToggleEmployeePerm = async (
    empUserId: number,
    field: 'canApproveComplaints' | 'canTransferTokens',
    nextVal: boolean
  ) => {
    if (!token) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/employees/${empUserId}`, {
        method: 'PATCH',
        token,
        body: { [field]: nextVal },
      });
      setBanner(tr(lang, 'Municipal Officer permissions updated.', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಅನುಮತಿಗಳನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.'));
      loadTabData('employees');
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to update Municipal Officer permissions.', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಅನುಮತಿಗಳನ್ನು ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleSaveOfficerAssignment = async (empUserId: number) => {
    if (!token) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/employees/${empUserId}`, {
        method: 'PATCH',
        token,
        body: {
          ...(officerAssignDraft.officeId ? { officeId: Number(officerAssignDraft.officeId) } : {}),
          ...(officerAssignDraft.departmentId ? { departmentId: Number(officerAssignDraft.departmentId) } : {}),
          ...(officerAssignDraft.counterNumber.trim()
            ? { counterNumber: officerAssignDraft.counterNumber.trim() }
            : {}),
          ...(officerAssignDraft.designation.trim()
            ? { designation: officerAssignDraft.designation.trim() }
            : {}),
        },
      });
      setBanner(
        tr(
          lang,
          'Municipal Officer counter and office assignment updated.',
          'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಯ ಕೌಂಟರ್ ಮತ್ತು ಕಚೇರಿ ನಿಯೋಜನೆಯನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.'
        )
      );
      setEditingOfficerId(null);
      loadTabData('employees');
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to update Municipal Officer assignment.', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನಿಯೋಜನೆಯನ್ನು ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleReviewAdmin = async (
    adminUserId: number,
    decision: 'approve' | 'reject' | 'activate' | 'suspend'
  ) => {
    if (!token) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/admins/${adminUserId}/review`, {
        method: 'PATCH',
        token,
        body: { decision },
      });
      setBanner(
        tr(
          lang,
          `Administrator account updated (${decision}).`,
          `ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆ ನವೀಕರಿಸಲಾಗಿದೆ (${translateStatus('kn', decision === 'approve' || decision === 'activate' ? 'active' : decision)}).`
        )
      );
      loadTabData('employees');
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to update administrator status.', 'ಆಡಳಿತಾಧಿಕಾರಿ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleCreateOffice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setBanner(null);
    try {
      await apiFetch('/api/admin/offices', {
        method: 'POST',
        token,
        body: {
          districtId: Number(newOffice.districtId),
          talukId: Number(newOffice.talukId),
          nameEn: newOffice.nameEn.trim(),
          nameKn: newOffice.nameKn.trim() || newOffice.nameEn.trim(),
          officeType: newOffice.officeType,
          address: newOffice.address.trim() || null,
          contactPhone: newOffice.contactPhone.trim() || null,
          contactEmail: newOffice.contactEmail.trim() || null,
          latitude: newOffice.latitude.trim() || null,
          longitude: newOffice.longitude.trim() || null,
          sourceUrl: newOffice.sourceUrl.trim() || null,
          verificationStatus: newOffice.verificationStatus,
          dailyCapacity: Number(newOffice.dailyCapacity || 150),
        },
      });
      setBanner(
        tr(
          lang,
          `Municipal office "${newOffice.nameEn.trim()}" added with default working hours and appointment slots.`,
          `ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ "${newOffice.nameEn.trim()}" ಅನ್ನು ಡೀಫಾಲ್ಟ್ ಸಮಯ ಮತ್ತು ಸ್ಲಾಟ್‌ಗಳೊಂದಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.`
        )
      );
      setNewOffice({
        districtId: '',
        talukId: '',
        nameEn: '',
        nameKn: '',
        officeType: 'Town Municipal Council (TMC)',
        address: '',
        contactPhone: '',
        contactEmail: '',
        latitude: '',
        longitude: '',
        sourceUrl: '',
        verificationStatus: 'pending_verification',
        dailyCapacity: 150,
      });
      await Promise.all([loadTabData('offices'), refreshReferenceData()]);
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to create office.', 'ಕಚೇರಿಯನ್ನು ರಚಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleStartEditOffice = (o: (typeof officesData.offices)[number]) => {
    setVerifyingOfficeId(null);
    setVerifyingLocationOfficeId(null);
    setReviewingOfficeId(null);
    setEditingOfficeId(o.id);
    setEditOfficeDraft({
      districtId: String(o.districtId),
      talukId: String(o.talukId),
      nameEn: o.nameEn,
      nameKn: o.nameKn || '',
      officeType: o.officeType || 'Town Municipal Council (TMC)',
      address: o.address || '',
      contactPhone: o.contactPhone || '',
      contactEmail: o.contactEmail || '',
      latitude: o.latitude != null ? String(o.latitude) : '',
      longitude: o.longitude != null ? String(o.longitude) : '',
      sourceUrl: o.sourceUrl || '',
      verificationStatus: o.verificationStatus || 'pending_verification',
      reviewNotes: o.reviewNotes || '',
      locationVerificationStatus: o.locationVerificationStatus || 'pending_verification',
      locationSourceUrl: o.locationSourceUrl || '',
      locationVerificationNotes: o.locationVerificationNotes || '',
      dailyCapacity: o.dailyCapacity || 120,
      isActive: o.isActive,
    });
  };

  const handleSaveEditOffice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingOfficeId) return;
    setError(null);
    setBanner(null);
    try {
      await apiFetch(`/api/admin/offices/${editingOfficeId}`, {
        method: 'PATCH',
        token,
        body: {
          districtId: Number(editOfficeDraft.districtId),
          talukId: Number(editOfficeDraft.talukId),
          nameEn: editOfficeDraft.nameEn.trim(),
          nameKn: editOfficeDraft.nameKn.trim() || editOfficeDraft.nameEn.trim(),
          officeType: editOfficeDraft.officeType,
          address: editOfficeDraft.address.trim() || null,
          contactPhone: editOfficeDraft.contactPhone.trim() || null,
          contactEmail: editOfficeDraft.contactEmail.trim() || null,
          latitude: editOfficeDraft.latitude.trim() || null,
          longitude: editOfficeDraft.longitude.trim() || null,
          sourceUrl: editOfficeDraft.sourceUrl.trim() || null,
          verificationStatus: editOfficeDraft.verificationStatus,
          reviewNotes: editOfficeDraft.reviewNotes.trim() || null,
          locationVerificationStatus: editOfficeDraft.locationVerificationStatus,
          locationSourceUrl: editOfficeDraft.locationSourceUrl.trim() || null,
          locationVerificationNotes: editOfficeDraft.locationVerificationNotes.trim() || null,
          dailyCapacity: Number(editOfficeDraft.dailyCapacity || 120),
          isActive: editOfficeDraft.isActive,
        },
      });
      setBanner(
        tr(
          lang,
          `Updated municipal office "${editOfficeDraft.nameEn.trim()}".`,
          `"${editOfficeDraft.nameEn.trim()}" ಕಚೇರಿ ಮಾಹಿತಿಯನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.`
        )
      );
      setEditingOfficeId(null);
      await Promise.all([loadTabData('offices'), refreshReferenceData()]);
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to update municipal office.', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಯನ್ನು ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleVerifyOffice = async (officeId: number, officeName: string) => {
    if (!token) return;
    setError(null);
    setBanner(null);
    try {
      await apiFetch(`/api/admin/offices/${officeId}`, {
        method: 'PATCH',
        token,
        body: {
          verificationStatus: 'verified',
          sourceUrl: verifySourceInput.trim(),
          reviewNotes: null,
        },
      });
      setBanner(
        tr(
          lang,
          `Verified "${officeName}" using official source URL.`,
          `ಅಧಿಕೃತ ಮೂಲ URL ಬಳಸಿ "${officeName}" ಅನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ.`
        )
      );
      setVerifyingOfficeId(null);
      setVerifySourceInput('');
      await Promise.all([loadTabData('offices'), refreshReferenceData()]);
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to verify office.', 'ಕಚೇರಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleVerifyOfficeLocation = async (officeId: number, officeName: string) => {
    if (!token) return;
    setError(null);
    setBanner(null);
    try {
      await apiFetch(`/api/admin/offices/${officeId}`, {
        method: 'PATCH',
        token,
        body: {
          address: locationVerifyDraft.address.trim() || undefined,
          latitude: locationVerifyDraft.latitude.trim(),
          longitude: locationVerifyDraft.longitude.trim(),
          locationSourceUrl: locationVerifyDraft.locationSourceUrl.trim(),
          locationVerificationNotes: locationVerifyDraft.locationVerificationNotes.trim() || null,
          locationVerificationStatus: 'verified',
        },
      });
      setBanner(
        tr(
          lang,
          `Verified exact GPS coordinates for "${officeName}". Map marker is now live.`,
          `"${officeName}" ಗಾಗಿ ನಿಖರ GPS ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ.`
        )
      );
      setVerifyingLocationOfficeId(null);
      await Promise.all([loadTabData('offices'), refreshReferenceData()]);
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to verify office GPS location.', 'ಕಚೇರಿಯ GPS ಸ್ಥಳವನ್ನು ಪರಿಶೀಲಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleMarkOfficeForReview = async (officeId: number, officeName: string) => {
    if (!token) return;
    setError(null);
    setBanner(null);
    try {
      await apiFetch(`/api/admin/offices/${officeId}`, {
        method: 'PATCH',
        token,
        body: {
          verificationStatus: 'needs_review',
          reviewNotes:
            reviewNotesInput.trim() || 'Marked outdated for verification review by administrator.',
        },
      });
      setBanner(
        tr(
          lang,
          `Marked "${officeName}" as outdated for verification review.`,
          `"${officeName}" ಅನ್ನು ಪರಿಶೀಲನೆಗೆ ಗುರುತಿಸಲಾಗಿದೆ.`
        )
      );
      setReviewingOfficeId(null);
      setReviewNotesInput('');
      await Promise.all([loadTabData('offices'), refreshReferenceData()]);
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to mark office for review.', 'ಕಚೇರಿಯನ್ನು ಪರಿಶೀಲನೆಗೆ ಗುರುತಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const resetHolidayForm = () => {
    setEditingHolidayId(null);
    setNewHoliday({
      holidayDate: '',
      title: '',
      titleKn: '',
      descriptionEn: '',
      descriptionKn: '',
      isStatewide: true,
      officeId: '',
      isOfficeClosed: true,
    });
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setBanner(null);
    try {
      const payload = {
        holidayDate: newHoliday.holidayDate,
        title: newHoliday.title,
        titleKn: newHoliday.titleKn || null,
        descriptionEn: newHoliday.descriptionEn || null,
        descriptionKn: newHoliday.descriptionKn || null,
        isStatewide: newHoliday.isStatewide,
        officeId: newHoliday.isStatewide ? null : newHoliday.officeId ? Number(newHoliday.officeId) : null,
        isOfficeClosed: newHoliday.isOfficeClosed,
      };
      if (editingHolidayId) {
        await apiFetch(`/api/admin/holidays/${editingHolidayId}`, {
          method: 'PATCH',
          token,
          body: payload,
        });
        setBanner(
          tr(
            lang,
            'Public holiday updated. Citizens and Municipal Officers have been notified automatically.',
            'ಸಾರ್ವಜನಿಕ ರಜಾದಿನವನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ. ನಾಗರಿಕರು ಮತ್ತು ಅಧಿಕಾರಿಗಳಿಗೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತಿಳಿಸಲಾಗಿದೆ.'
          )
        );
      } else {
        await apiFetch('/api/admin/holidays', {
          method: 'POST',
          token,
          body: payload,
        });
        setBanner(
          tr(
            lang,
            'Public holiday added. Citizens and Municipal Officers have been synced automatically.',
            'ಸಾರ್ವಜನಿಕ ರಜಾದಿನವನ್ನು ಸೇರಿಸಲಾಗಿದೆ. ನಾಗರಿಕರು ಮತ್ತು ಅಧಿಕಾರಿಗಳ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗಳಿಗೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನವೀಕರಿಸಲಾಗಿದೆ.'
          )
        );
      }
      resetHolidayForm();
      await Promise.all([loadTabData('offices'), refreshReferenceData()]);
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Failed to save public holiday.',
          'ಸಾರ್ವಜನಿಕ ರಜಾದಿನವನ್ನು ಉಳಿಸಲು ವಿಫಲವಾಗಿದೆ.'
        )
      );
    }
  };

  const handleDeleteHoliday = async (holidayId: number) => {
    if (!token) return;
    setError(null);
    setBanner(null);
    try {
      await apiFetch(`/api/admin/holidays/${holidayId}`, { method: 'DELETE', token });
      if (editingHolidayId === holidayId) {
        resetHolidayForm();
      }
      setBanner(
        tr(
          lang,
          'Public holiday removed and synced across Citizen and Officer portals.',
          'ಸಾರ್ವಜನಿಕ ರಜಾದಿನವನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ ಮತ್ತು ನಾಗರಿಕ ಹಾಗೂ ಅಧಿಕಾರಿ ಪೋರ್ಟಲ್‌ಗಳಲ್ಲಿ ನವೀಕರಿಸಲಾಗಿದೆ.'
        )
      );
      await Promise.all([loadTabData('offices'), refreshReferenceData()]);
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Failed to remove public holiday.',
          'ಸಾರ್ವಜನಿಕ ರಜಾದಿನವನ್ನು ತೆಗೆದುಹಾಕಲು ವಿಫಲವಾಗಿದೆ.'
        )
      );
    }
  };

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    await apiFetch('/api/admin/departments', { method: 'POST', token, body: newDept });
    setNewDept({ nameEn: '', nameKn: '', description: '' });
    setBanner(tr(lang, 'Department added.', 'ಇಲಾಖೆಯನ್ನು ಸೇರಿಸಲಾಗಿದೆ.'));
    await Promise.all([loadTabData('departments'), refreshReferenceData()]);
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    await apiFetch('/api/admin/services', {
      method: 'POST',
      token,
      body: {
        departmentId: Number(newSvc.departmentId),
        nameEn: newSvc.nameEn,
        nameKn: newSvc.nameKn || newSvc.nameEn,
        feeInr: Number(newSvc.feeInr),
        estimatedMinutes: Number(newSvc.estimatedMinutes),
        documents: newSvc.docName ? [{ en: newSvc.docName, mandatory: true }] : [],
      },
    });
    setNewSvc({ departmentId: '', nameEn: '', nameKn: '', feeInr: 50, estimatedMinutes: 15, docName: '' });
    setBanner(tr(lang, 'Municipal service created.', 'ನಗರ ಪಾಲಿಕೆ ಸೇವೆಯನ್ನು ರಚಿಸಲಾಗಿದೆ.'));
    await Promise.all([loadTabData('services'), refreshReferenceData()]);
  };

  const handleTokenAction = async (tokenId: number, action: 'cancel' | 'restore') => {
    if (!token) return;
    await apiFetch(`/api/admin/tokens/${tokenId}`, { method: 'PATCH', token, body: { action } });
    setBanner(
      action === 'cancel'
        ? tr(lang, `Token #${tokenId} cancelled.`, `ಟೋಕನ್ #${tokenId} ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.`)
        : tr(lang, `Token #${tokenId} restored.`, `ಟೋಕನ್ #${tokenId} ಮರುಸ್ಥಾಪಿಸಲಾಗಿದೆ.`)
    );
    loadTabData('tokens');
  };

  const handleAssignComplaint = async (complaintId: number, employeeUserId: number) => {
    if (!token || !employeeUserId) return;
    await apiFetch(`/api/admin/complaints/${complaintId}/assign`, {
      method: 'POST',
      token,
      body: { employeeUserId },
    });
    setBanner(
      tr(
        lang,
        `Complaint #${complaintId} assigned to municipal officer.`,
        `ದೂರು #${complaintId} ಅನ್ನು ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ.`
      )
    );
    loadTabData('complaints');
  };

  const handleReviewComplaint = async (complaintId: number, decision: 'verified_approved' | 'rejected') => {
    if (!token) return;
    await apiFetch(`/api/admin/complaints/${complaintId}/review`, {
      method: 'PATCH',
      token,
      body: { decision, awardPoints: 25, remarks: `Reviewed by Administrator (${decision})` },
    });
    setBanner(
      tr(
        lang,
        `Complaint #${complaintId} marked ${translateStatus('en', decision)}.`,
        `ದೂರು #${complaintId} ಅನ್ನು ${translateStatus('kn', decision)} ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.`
      )
    );
    loadTabData('complaints');
  };

  const handleRegisterIot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const res = await apiFetch<{ oneTimeApiKey: string }>('/api/admin/iot-devices', {
      method: 'POST',
      token,
      body: { officeId: Number(newIot.officeId), name: newIot.name, deviceCode: newIot.deviceCode },
    });
    setCreatedIotKey(res.oneTimeApiKey);
    setNewIot({ officeId: '', name: '', deviceCode: '' });
    loadTabData('iot');
  };

  const handleTriggerReminders = async () => {
    if (!token) return;
    const res = await apiFetch<{ checkedDate: string; processedCount: number }>(
      '/api/admin/reminders/trigger',
      { method: 'POST', token }
    );
    setBanner(
      tr(
        lang,
        `Checked appointments for ${res.checkedDate}. Processed ${res.processedCount} reminder(s).`,
        `${res.checkedDate} ದಿನಾಂಕದ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ. ${res.processedCount} ಜ್ಞಾಪನೆ(ಗಳನ್ನು) ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲಾಗಿದೆ.`
      )
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    await apiFetch('/api/admin/settings', {
      method: 'PUT',
      token,
      body: { updates: settingsList.map((s) => ({ key: s.key, value: s.value })) },
    });
    setBanner(tr(lang, 'System settings saved to Cloud SQL.', 'ವ್ಯವಸ್ಥೆಯ ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.'));
    refreshReferenceData();
  };

  const pendingStaffCount = Math.max(
    employees.filter(
      (e) => e.user.status === 'pending_approval' || e.profile.approvalStatus === 'pending'
    ).length,
    overview?.deltas?.pendingOfficerApprovals ?? 0
  );

  const navItems: NavItem[] = [
    { id: 'overview', label: t(lang, 'navAdminOverview'), icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'citizens', label: t(lang, 'navCitizens'), icon: <Users className="w-4 h-4" /> },
    {
      id: 'employees',
      label: t(lang, 'navEmployees'),
      icon: <UserCheck className="w-4 h-4" />,
      badge: pendingStaffCount || undefined,
    },
    {
      id: 'application_assignments',
      label: tr(lang, 'Application Assignments', 'ಅರ್ಜಿ ನಿಯೋಜನೆಗಳು'),
      icon: <ClipboardCheck className="w-4 h-4" />,
      badge: overview?.stats.pendingApplications || undefined,
    },
    { id: 'offices', label: t(lang, 'navOffices'), icon: <Building2 className="w-4 h-4" /> },
    { id: 'departments', label: t(lang, 'navDepartments'), icon: <FolderKanban className="w-4 h-4" /> },
    { id: 'services', label: t(lang, 'navServices'), icon: <ListChecks className="w-4 h-4" /> },
    { id: 'tokens', label: t(lang, 'navTokens'), icon: <Ticket className="w-4 h-4" /> },
    { id: 'complaints', label: t(lang, 'navAdminComplaints'), icon: <AlertTriangle className="w-4 h-4" /> },
    { id: 'reports', label: t(lang, 'navReports'), icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'iot', label: t(lang, 'navIotDevices'), icon: <Cpu className="w-4 h-4" /> },
    {
      id: 'citizen_categories',
      label: tr(lang, 'Citizen Queue Categories', 'ನಾಗರಿಕ ಸರತಿ ವರ್ಗಗಳು'),
      icon: <Users className="w-4 h-4" />,
    },
    { id: 'settings', label: t(lang, 'navSettings'), icon: <Settings className="w-4 h-4" /> },
    { id: 'smart_counters', label: tr(lang, 'Counters', 'ಕೌಂಟರ್ ನಿರ್ವಹಣೆ'), icon: <Building2 className="w-4 h-4" /> },
    { id: 'smart_governance', label: tr(lang, 'Priority & SLA', 'ಆದ್ಯತೆ ಮತ್ತು SLA'), icon: <AlertTriangle className="w-4 h-4" /> },
    { id: 'smart_analytics', label: tr(lang, 'Feedback & KPIs', 'ಪ್ರತಿಕ್ರಿಯೆ ಮತ್ತು ವಿಶ್ಲೇಷಣೆ'), icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'smart_ops_security', label: tr(lang, 'Logs & Backup', 'ಸೂಚನೆ ಮತ್ತು ಆಡಿಟ್'), icon: <Bell className="w-4 h-4" /> },
  ];

  const officeTaluks = (referenceData?.taluks || []).filter(
    (tk) => tk.districtId === Number(newOffice.districtId)
  );
  const editOfficeTaluks = (referenceData?.taluks || []).filter(
    (tk) => tk.districtId === Number(editOfficeDraft.districtId)
  );
  const filterOfficeTaluks = (referenceData?.taluks || []).filter(
    (tk) => !officeMgmtDistrictId || tk.districtId === Number(officeMgmtDistrictId)
  );
  const isAdminOfficeGpsVerified = (o: (typeof officesData.offices)[number]) =>
    o.locationVerificationStatus === 'verified' &&
    o.latitude !== null &&
    o.longitude !== null &&
    (o.latitude !== 0 || o.longitude !== 0);

  const filteredAdminOffices = officesData.offices.filter((o) => {
    if (officeMgmtDistrictId && o.districtId !== Number(officeMgmtDistrictId)) return false;
    if (officeMgmtTalukId && o.talukId !== Number(officeMgmtTalukId)) return false;
    if (officeMgmtType && o.officeType !== officeMgmtType) return false;
    if (officeMgmtStatus) {
      if (officeMgmtStatus === 'pending_all') {
        if (o.verificationStatus === 'verified') return false;
      } else if (o.verificationStatus !== officeMgmtStatus) {
        return false;
      }
    }
    if (officeMgmtLocationStatus) {
      const gpsOk = isAdminOfficeGpsVerified(o);
      if (officeMgmtLocationStatus === 'verified' && !gpsOk) return false;
      if (officeMgmtLocationStatus === 'pending' && gpsOk) return false;
      if (
        officeMgmtLocationStatus === 'needs_review' &&
        o.locationVerificationStatus !== 'needs_review'
      ) {
        return false;
      }
    }
    if (officeMgmtSearch.trim()) {
      const q = officeMgmtSearch.trim().toLowerCase();
      const hay = [
        o.nameEn,
        o.nameKn,
        o.officeCode,
        o.officeType,
        o.address || '',
        o.districtName,
        o.talukName,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const officeSummaryCounts = {
    total: officesData.summary?.total ?? officesData.offices.length,
    verified:
      officesData.summary?.verified ??
      officesData.offices.filter((o) => o.verificationStatus === 'verified').length,
    pendingVerification:
      officesData.summary?.pendingVerification ??
      officesData.offices.filter((o) => o.verificationStatus === 'pending_verification').length,
    needsReview:
      officesData.summary?.needsReview ??
      officesData.offices.filter((o) => o.verificationStatus === 'needs_review').length,
    gpsVerified:
      officesData.summary?.gpsVerified ??
      officesData.offices.filter((o) => isAdminOfficeGpsVerified(o)).length,
    gpsPending:
      officesData.summary?.gpsPending ??
      officesData.offices.filter((o) => !isAdminOfficeGpsVerified(o)).length,
  };

  const adminTabLabel = (tabId: string | null): string | null => {
    if (!tabId) return null;
    const found = navItems.find((item) => item.id === tabId);
    return found ? found.label : tabId;
  };

  const canGoBack = tabHistory.canGoBack || activeTab !== 'overview';
  const handleAdminBack = () => {
    if (tabHistory.canGoBack) {
      tabHistory.goBack();
    } else if (activeTab !== 'overview') {
      tabHistory.goBack('overview');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <AdminPortalShell
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onOpenLiveDisplay={onOpenLiveDisplay}
      adminName={user?.fullName || tr(lang, 'Administrator', 'ಆಡಳಿತಾಧಿಕಾರಿ')}
      adminCode={user?.adminProfile?.adminCode || 'KA-ADMIN'}
      adminEmail={user?.email || ''}
      isOnline={socketConnected}
      notifications={overview?.adminNotifications || []}
      unreadCount={overview?.unreadNotificationCount ?? 0}
      alerts={overview?.alerts || []}
      onMarkAllNotificationsRead={handleMarkAllAdminNotificationsRead}
      canGoBack={canGoBack}
      onGoBack={handleAdminBack}
      currentPageLabel={adminTabLabel(activeTab) || undefined}
      previousPageLabel={
        adminTabLabel(tabHistory.previous) || (activeTab !== 'overview' ? adminTabLabel('overview') : null)
      }
    >
      <React.Suspense
        fallback={
          <div className="flex min-h-[240px] items-center justify-center" role="status" aria-live="polite">
            <div className="w-7 h-7 border-2 border-[#0B2545] border-t-transparent rounded-full animate-spin mr-3" />
            <span className="text-sm text-slate-600 dark:text-slate-300">
              {tr(lang, 'Loading this section...', 'ಈ ವಿಭಾಗ ಲೋಡ್ ಆಗುತ್ತಿದೆ...')}
            </span>
          </div>
        }
      >
      {error && (
        <div className="portal-alert mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}
      {banner && (
        <div className="portal-alert mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-3">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-semibold underline cursor-pointer">
            {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
          </button>
        </div>
      )}

      {/* 1. OVERVIEW & LIVE DATABASE METRICS */}
      {activeTab === 'overview' && (
        <AdminOverviewView
          lang={lang}
          overview={overview}
          referenceData={referenceData}
          loading={overviewLoading}
          socketConnected={socketConnected}
          trendDays={trendDays}
          onChangeTrendDays={setTrendDays}
          deptOfficeFilter={deptOfficeFilter}
          onChangeDeptOfficeFilter={setDeptOfficeFilter}
          deptRangeFilter={deptRangeFilter}
          onChangeDeptRangeFilter={setDeptRangeFilter}
          onRefresh={() => loadTabData('overview')}
          onNavigateTab={setActiveTab}
          onOpenLiveDisplay={onOpenLiveDisplay}
        />
      )}

      {/* 2. CITIZEN MANAGEMENT */}
      {activeTab === 'citizens' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold">
              {tr(lang, `Registered Citizens (${citizens.length})`, `ನೋಂದಾಯಿತ ನಾಗರಿಕರು (${citizens.length})`)}
            </h1>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={citizenSearch}
                onChange={(e) => setCitizenSearch(e.target.value)}
                placeholder={tr(lang, 'Search name, email, mobile...', 'ಹೆಸರು, ಇಮೇಲ್, ಮೊಬೈಲ್ ಹುಡುಕಿ...')}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <SearchableLocationSelect
                kind="district"
                lang={lang}
                value={citizenDistrictFilter}
                onChange={(nextVal) => setCitizenDistrictFilter(nextVal)}
                emptyOption={{
                  value: '',
                  label: tr(lang, 'All 31 Karnataka Districts', 'ಎಲ್ಲಾ 31 ಕರ್ನಾಟಕ ಜಿಲ್ಲೆಗಳು'),
                }}
                options={(referenceData?.districts || []).map((d) => ({
                  value: String(d.id),
                  label: localizedName(lang, d),
                  searchText: buildLocationSearchText(d),
                }))}
                wrapperClassName="relative inline-block min-w-[200px]"
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => loadTabData('citizens')}
                className="portal-btn px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white cursor-pointer"
              >
                {tr(lang, 'Filter', 'ಶೋಧಿಸಿ')}
              </button>
            </div>
          </div>

          {/* Admin Citizen SMS & Queue Notification Panel */}
          <form
            onSubmit={handleSendAdminSms}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#0B2545] dark:text-sky-400" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {tr(lang, 'Send SMS & In-App Notification to Citizen', 'ನಾಗರಿಕರಿಗೆ SMS ಮತ್ತು ಆ್ಯಪ್ ಅಧಿಸೂಚನೆ ಕಳುಹಿಸಿ')}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {tr(
                      lang,
                      'Target a citizen account or active token number. Token number, municipal office, and queue status are attached automatically with duplicate prevention.',
                      'ನಾಗರಿಕ ಖಾತೆ ಅಥವಾ ಸಕ್ರಿಯ ಟೋಕನ್ ಸಂಖ್ಯೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ. ಟೋಕನ್ ಸಂಖ್ಯೆ, ಕಚೇರಿ ವಿವರ ಮತ್ತು ಸರತಿ ಸ್ಥಿತಿಯನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸೇರಿಸಲಾಗುತ್ತದೆ.'
                    )}
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-mono font-semibold ${
                  overview?.messagingConfig.smsConfigured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {overview?.messagingConfig.smsConfigured
                  ? tr(lang, 'SMS Gateway Ready', 'SMS ಗೇಟ್‌ವೇ ಸಿದ್ಧವಾಗಿದೆ')
                  : tr(lang, 'SMS Gateway Not Configured (In-App Active)', 'SMS ಗೇಟ್‌ವೇ ಸಂರಚಿಸಿಲ್ಲ (ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ಸಕ್ರಿಯ)')}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr(lang, 'Select Citizen (Optional if Token Entered)', 'ನಾಗರಿಕರನ್ನು ಆಯ್ಕೆಮಾಡಿ')}
                </label>
                <select
                  value={adminSms.citizenUserId}
                  onChange={(e) => setAdminSms((prev) => ({ ...prev, citizenUserId: e.target.value }))}
                  className="portal-input w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">{tr(lang, '-- Select Citizen --', '-- ನಾಗರಿಕರನ್ನು ಆಯ್ಕೆಮಾಡಿ --')}</option>
                  {citizens.map((c) => (
                    <option key={c.user.id} value={c.user.id}>
                      {c.user.fullName} ({c.user.mobile || c.user.email})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr(lang, 'Or Enter Token Number', 'ಅಥವಾ ಟೋಕನ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ')}
                </label>
                <input
                  type="text"
                  value={adminSms.tokenNumber}
                  onChange={(e) => setAdminSms((prev) => ({ ...prev, tokenNumber: e.target.value }))}
                  placeholder={tr(lang, 'e.g., KMB-001', 'ಉದಾ., KMB-001')}
                  className="portal-input w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr(lang, 'Notification Subject / Title', 'ಅಧಿಸೂಚನೆ ಶೀರ್ಷಿಕೆ')}
                </label>
                <input
                  type="text"
                  value={adminSms.title}
                  onChange={(e) => setAdminSms((prev) => ({ ...prev, title: e.target.value }))}
                  className="portal-input w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                minLength={5}
                value={adminSms.message}
                onChange={(e) => setAdminSms((prev) => ({ ...prev, message: e.target.value }))}
                placeholder={tr(
                  lang,
                  'Write message to send via SMS & in-app alert (e.g., Your municipal token is approaching; please keep documents ready.)',
                  'SMS ಮತ್ತು ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ಮೂಲಕ ಕಳುಹಿಸಲು ಸಂದೇಶವನ್ನು ಬರೆಯಿರಿ...'
                )}
                className="portal-input flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={sendingAdminSms}
                className="portal-btn inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingAdminSms ? tr(lang, 'Sending...', 'ಕಳುಹಿಸುತ್ತಿದೆ...') : tr(lang, 'Send Citizen SMS', 'ನಾಗರಿಕರಿಗೆ SMS ಕಳುಹಿಸಿ')}</span>
              </button>
            </div>

            {adminSmsResult && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'Recipient:', 'ಸ್ವೀಕರಿಸುವವರು:')} {adminSmsResult.citizenName} ·{' '}
                  {tr(lang, 'SMS Status:', 'SMS ಸ್ಥಿತಿ:')} {translateStatus(lang, adminSmsResult.smsStatus)}
                  {adminSmsResult.smsProvider ? ` (${adminSmsResult.smsProvider.toUpperCase()})` : ''}
                  {adminSmsResult.smsRequestId ? ` · ID: ${adminSmsResult.smsRequestId}` : ''}
                </p>
                <p className="text-slate-600 dark:text-slate-300">{adminSmsResult.composedMessage}</p>
                <p className="text-[11px] text-slate-500">{adminSmsResult.smsDetail}</p>
              </div>
            )}
          </form>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-3 px-4">{t(lang, 'roleCitizen')}</th>
                  <th className="py-3 px-4">{tr(lang, 'District / Taluk', 'ಜಿಲ್ಲೆ / ತಾಲೂಕು')}</th>
                  <th className="py-3 px-4 text-right">{t(lang, 'navRewards')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Action', 'ಕ್ರಿಯೆ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {citizens.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      {tr(lang, 'No registered citizens match your filter.', 'ನಿಮ್ಮ ಶೋಧನೆಗೆ ಹೊಂದಿಕೆಯಾಗುವ ನಾಗರಿಕರಿಲ್ಲ.')}
                    </td>
                  </tr>
                ) : (
                  citizens.map((c) => (
                    <tr key={c.user.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{c.user.fullName}</p>
                        <p className="text-slate-500 font-mono">
                          {c.user.email} {c.user.mobile ? `· ${c.user.mobile}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {c.districtName || tr(lang, 'Not set', 'ನಮೂದಿಸಿಲ್ಲ')} {c.talukName ? `/ ${c.talukName}` : ''}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {c.profile?.totalRewardPoints ?? 0}
                      </td>
                      <td className="py-3 px-4 font-medium">{translateStatus(lang, c.user.status)}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleCitizenStatus(c.user.id, c.user.status)}
                          className="portal-btn px-3 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {c.user.status === 'active' ? t(lang, 'suspend') : t(lang, 'activate')}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <AdminDocumentVerificationSection lang={lang} token={token} />
        </div>
      )}

      {/* 3. EMPLOYEE & ADMINISTRATOR MANAGEMENT + APPROVALS */}
      {activeTab === 'employees' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateEmployee}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h2 className="text-sm font-semibold">
              {tr(lang, 'Add Municipal Officer & Assign Counter', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಯನ್ನು ಸೇರಿಸಿ ಮತ್ತು ಕೌಂಟರ್ ನಿಯೋಜಿಸಿ')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                required
                placeholder={t(lang, 'fullName')}
                value={newEmp.fullName}
                onChange={(e) => setNewEmp({ ...newEmp, fullName: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                required
                type="email"
                placeholder={t(lang, 'officialEmail')}
                value={newEmp.email}
                onChange={(e) => setNewEmp({ ...newEmp, email: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder={t(lang, 'mobileNumber')}
                value={newEmp.mobile}
                onChange={(e) => setNewEmp({ ...newEmp, mobile: e.target.value })}
                className="portal-input px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                required
                type="password"
                minLength={8}
                placeholder={tr(lang, 'Initial Password (8+ chars)', 'ಪ್ರಾರಂಭಿಕ ಪಾಸ್‌ವರ್ಡ್ (8+ ಅಕ್ಷರ)')}
                value={newEmp.password}
                onChange={(e) => setNewEmp({ ...newEmp, password: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                required
                value={newEmp.officeId}
                onChange={(e) => setNewEmp({ ...newEmp, officeId: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">{t(lang, 'selectOffice')}</option>
                {(referenceData?.offices || []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {localizedName(lang, o)}
                  </option>
                ))}
              </select>
              <select
                required
                value={newEmp.departmentId}
                onChange={(e) => {
                  const val = e.target.value;
                  const num = Number(val);
                  setNewEmp((prev) => ({
                    ...prev,
                    departmentId: val,
                    departmentIds:
                      num && !prev.departmentIds.includes(num)
                        ? [num, ...prev.departmentIds]
                        : prev.departmentIds,
                  }));
                }}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">{tr(lang, 'Primary Department', 'ಪ್ರಾಥಮಿಕ ಇಲಾಖೆ')}</option>
                {(referenceData?.departments || []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {localizedName(lang, d)}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder={tr(lang, 'Counter (e.g. Counter 1)', 'ಕೌಂಟರ್ (ಉದಾ. ಕೌಂಟರ್ 1)')}
                value={newEmp.counterNumber}
                onChange={(e) => setNewEmp({ ...newEmp, counterNumber: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                className="portal-btn px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white hover:bg-[#13315C] cursor-pointer"
              >
                {tr(lang, 'Create Officer Account', 'ಅಧಿಕಾರಿ ಖಾತೆ ರಚಿಸಿ')}
              </button>
            </div>
            {(referenceData?.departments || []).length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
                  {tr(
                    lang,
                    'Additional Departments (optional — assign multiple departments to this officer):',
                    'ಹೆಚ್ಚುವರಿ ಇಲಾಖೆಗಳು (ಐಚ್ಛಿಕ — ಈ ಅಧಿಕಾರಿಗೆ ಹಲವು ಇಲಾಖೆಗಳನ್ನು ನಿಯೋಜಿಸಿ):'
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(referenceData?.departments || []).map((d) => {
                    const isPrimary = String(d.id) === newEmp.departmentId;
                    const checked = isPrimary || newEmp.departmentIds.includes(d.id);
                    return (
                      <label
                        key={d.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          checked
                            ? 'bg-blue-50 border-[#0F3F91] text-[#07265E]'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isPrimary}
                          onChange={() =>
                            setNewEmp((prev) => ({
                              ...prev,
                              departmentIds: prev.departmentIds.includes(d.id)
                                ? prev.departmentIds.filter((id) => id !== d.id)
                                : [...prev.departmentIds, d.id],
                            }))
                          }
                        />
                        <span>{localizedName(lang, d)}</span>
                        {isPrimary && (
                          <span className="text-[9px] px-1 rounded bg-[#07265E] text-white">
                            {tr(lang, 'Primary', 'ಪ್ರಾಥಮಿಕ')}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </form>

          {/* Municipal Officer Directory & Pending Approval Controls */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                {tr(lang, `Municipal Officers & Registration Approvals (${employees.length})`, `ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗಳು ಮತ್ತು ನೋಂದಣಿ ಅನುಮೋದನೆಗಳು (${employees.length})`)}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setFocusAssignmentOfficerId(null);
                  setActiveTab('application_assignments');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F3F91] hover:bg-[#0A2F73] text-white text-xs font-semibold cursor-pointer"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Manage Application Assignments & Limits', 'ಅರ್ಜಿ ನಿಯೋಜನೆ ಮತ್ತು ಕಾರ್ಯಭಾರ ಮಿತಿ ನಿರ್ವಹಿಸಿ')}</span>
              </button>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-3 px-4">{t(lang, 'roleEmployee')}</th>
                  <th className="py-3 px-4">{t(lang, 'employeeId')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Office & Department', 'ಕಚೇರಿ ಮತ್ತು ಇಲಾಖೆ')}</th>
                  <th className="py-3 px-4">{t(lang, 'assignedCounter')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Workload & Capacity', 'ಕಾರ್ಯಭಾರ ಮತ್ತು ಸಾಮರ್ಥ್ಯ')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Permissions', 'ಅನುಮತಿಗಳು')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Actions', 'ಕ್ರಿಯೆಗಳು')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {employees.map((e) => {
                  const isPending = e.user.status === 'pending_approval' || e.profile.approvalStatus === 'pending';
                  const isEditing = editingOfficerId === e.user.id;
                  return (
                    <tr key={e.user.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{e.user.fullName}</p>
                        <p className="text-slate-500 font-mono">{e.user.email}</p>
                        {isEditing ? (
                          <input
                            value={officerAssignDraft.designation}
                            onChange={(ev) =>
                              setOfficerAssignDraft({ ...officerAssignDraft, designation: ev.target.value })
                            }
                            placeholder={t(lang, 'designation')}
                            className="mt-1 w-full px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        ) : (
                          <p className="text-[11px] text-slate-400">{e.profile.designation}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono">{e.profile.employeeCode}</td>
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <div className="space-y-1">
                            <select
                              value={officerAssignDraft.officeId}
                              onChange={(ev) =>
                                setOfficerAssignDraft({ ...officerAssignDraft, officeId: ev.target.value })
                              }
                              className="w-full px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              {(referenceData?.offices || []).map((o) => (
                                <option key={o.id} value={o.id}>
                                  {localizedName(lang, o)}
                                </option>
                              ))}
                            </select>
                            <select
                              value={officerAssignDraft.departmentId}
                              onChange={(ev) =>
                                setOfficerAssignDraft({ ...officerAssignDraft, departmentId: ev.target.value })
                              }
                              className="w-full px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              {(referenceData?.departments || []).map((d) => (
                                <option key={d.id} value={d.id}>
                                  {localizedName(lang, d)}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <p className="font-medium text-slate-900 dark:text-white">{e.officeName || '—'}</p>
                            <div className="flex flex-wrap gap-1">
                              {(e.assignedDepartments && e.assignedDepartments.length > 0
                                ? e.assignedDepartments
                                : e.departmentName
                                  ? [
                                      {
                                        departmentId: e.profile.departmentId,
                                        code: '',
                                        nameEn: e.departmentName,
                                        nameKn: e.departmentName,
                                        isPrimary: true,
                                      },
                                    ]
                                  : []
                              ).map((d) => (
                                <span
                                  key={d.departmentId}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                                    d.isPrimary
                                      ? 'bg-[#07265E] text-white'
                                      : 'bg-blue-50 border border-blue-200 text-[#07265E]'
                                  }`}
                                >
                                  {lang === 'kn' ? d.nameKn : d.nameEn}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        {isEditing ? (
                          <input
                            value={officerAssignDraft.counterNumber}
                            onChange={(ev) =>
                              setOfficerAssignDraft({ ...officerAssignDraft, counterNumber: ev.target.value })
                            }
                            placeholder={tr(lang, 'Counter 1', 'ಕೌಂಟರ್ 1')}
                            className="w-28 px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        ) : (
                          e.profile.counterNumber
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {e.workload ? (
                          <div className="space-y-1 min-w-[140px]">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                              <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                                {e.workload.activeWorkload}/{e.workload.workloadLimit}{' '}
                                {tr(lang, 'active', 'ಸಕ್ರಿಯ')}
                              </span>
                              <span
                                className={`tabular-nums font-bold ${
                                  e.workload.remainingCapacity === 0 ? 'text-rose-600' : 'text-emerald-700'
                                }`}
                              >
                                {e.workload.remainingCapacity} {tr(lang, 'left', 'ಬಾಕಿ')}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 tabular-nums">
                              {tr(lang, 'Tot:', 'ಒಟ್ಟು:')} {e.workload.totalAssigned} ·{' '}
                              {tr(lang, 'Pend:', 'ಬಾಕಿ:')} {e.workload.pendingCount} ·{' '}
                              {tr(lang, 'Prog:', 'ಪ್ರಗತಿ:')} {e.workload.inProgressCount} ·{' '}
                              {tr(lang, 'Done:', 'ಪೂರ್ಣ:')} {e.workload.completedCount}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {tr(lang, 'Limit:', 'ಮಿತಿ:')} {e.profile.workloadLimit ?? 15}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={e.profile.canApproveComplaints}
                            onChange={(ev) =>
                              handleToggleEmployeePerm(e.user.id, 'canApproveComplaints', ev.target.checked)
                            }
                          />
                          <span>{tr(lang, 'Verify Complaints', 'ದೂರು ಪರಿಶೀಲನೆ')}</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={e.profile.canTransferTokens}
                            onChange={(ev) =>
                              handleToggleEmployeePerm(e.user.id, 'canTransferTokens', ev.target.checked)
                            }
                          />
                          <span>{tr(lang, 'Transfer Tokens', 'ಟೋಕನ್ ವರ್ಗಾವಣೆ')}</span>
                        </label>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-medium ${
                            isPending
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                              : e.user.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                          }`}
                        >
                          {translateStatus(lang, e.user.status)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSaveOfficerAssignment(e.user.id)}
                              className="portal-btn px-2.5 py-1 rounded bg-[#0B2545] hover:bg-[#13315C] text-white font-semibold cursor-pointer"
                            >
                              {t(lang, 'save')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingOfficerId(null)}
                              className="portal-btn px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {t(lang, 'cancel')}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingOfficerId(e.user.id);
                                setOfficerAssignDraft({
                                  officeId: String(e.profile.officeId),
                                  departmentId: String(e.profile.departmentId),
                                  counterNumber: e.profile.counterNumber,
                                  designation: e.profile.designation,
                                });
                              }}
                              className="portal-btn px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {tr(lang, 'Counter', 'ಕೌಂಟರ್')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMultiDeptOfficerId(e.user.id);
                                document
                                  .getElementById('admin-multi-dept-panel')
                                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                              }}
                              className="portal-btn px-2.5 py-1 rounded border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 font-semibold cursor-pointer"
                            >
                              {tr(lang, 'Depts', 'ಇಲಾಖೆಗಳು')} ({e.assignedDepartments?.length || 1})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFocusAssignmentOfficerId(e.user.id);
                                setActiveTab('application_assignments');
                              }}
                              className="portal-btn px-2.5 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#07265E] font-semibold cursor-pointer"
                            >
                              {tr(lang, 'Apps', 'ಅರ್ಜಿಗಳು')}
                            </button>
                            {isPending ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleReviewEmployee(e.user.id, 'approve')}
                                  className="portal-btn px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                                >
                                  {t(lang, 'approve')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReviewEmployee(e.user.id, 'reject')}
                                  className="portal-btn px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
                                >
                                  {t(lang, 'reject')}
                                </button>
                              </>
                            ) : e.user.status === 'active' ? (
                              <button
                                type="button"
                                onClick={() => handleReviewEmployee(e.user.id, 'suspend')}
                                className="portal-btn px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                {t(lang, 'suspend')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleReviewEmployee(e.user.id, 'activate')}
                                className="portal-btn px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                              >
                                {t(lang, 'activate')}
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Multi-Department Officer Assignment & Assignment History */}
          {token && (
            <div id="admin-multi-dept-panel">
              <AdminMultiDepartmentPanel
                token={token}
                lang={lang}
                officers={employees}
                departments={referenceData?.departments || []}
                selectedOfficerId={multiDeptOfficerId}
                onSelectOfficer={setMultiDeptOfficerId}
                onUpdated={() => {
                  loadTabData('employees');
                  loadOverview();
                }}
              />
            </div>
          )}

          {/* Administrator Accounts */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">
                {tr(
                  lang,
                  `Administrator Accounts (${adminsList.length})`,
                  `ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆಗಳು (${adminsList.length})`
                )}
              </h3>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-3 px-4">{t(lang, 'roleAdmin')}</th>
                  <th className="py-3 px-4">{t(lang, 'adminId')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Assigned Office & Scope', 'ನಿಯೋಜಿತ ಕಚೇರಿ ಮತ್ತು ವ್ಯಾಪ್ತಿ')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Actions', 'ಕ್ರಿಯೆಗಳು')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {adminsList.map((a) => (
                    <tr key={a.user.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {a.user.fullName}
                        </p>
                        <p className="text-slate-500 font-mono">
                          {a.user.email} {a.user.mobile ? `· ${a.user.mobile}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono">{a.profile?.adminCode || '—'}</td>
                      <td className="py-3 px-4">
                        <p>{a.officeName || tr(lang, 'Statewide Directorate', 'ರಾಜ್ಯ ನಿರ್ದೇಶನಾಲಯ')}</p>
                        <p className="text-slate-500">{tr(lang, 'All Departments', 'ಎಲ್ಲಾ ಇಲಾಖೆಗಳು')}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-medium ${
                            a.user.status === 'active'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                          }`}
                        >
                          {translateStatus(lang, a.user.status)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {a.user.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() => handleReviewAdmin(a.user.id, 'suspend')}
                            className="portal-btn px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {t(lang, 'suspend')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleReviewAdmin(a.user.id, 'activate')}
                            className="portal-btn px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                          >
                            {t(lang, 'activate')}
                          </button>
                        )}
                      </td>
                    </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3B. APPLICATION ASSIGNMENT & OFFICER WORKLOAD MANAGEMENT */}
      {activeTab === 'application_assignments' && token && (
        <AdminApplicationAssignmentPanel
          token={token}
          lang={lang}
          referenceData={referenceData}
          initialFocusOfficerId={focusAssignmentOfficerId}
          onDataChanged={() => {
            loadOverview();
          }}
        />
      )}

      {/* 4. MUNICIPAL OFFICES & HOLIDAYS */}
      {activeTab === 'offices' && (
        <div className="space-y-6">
          {/* Separate Office & GPS Verification Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {tr(lang, 'Total ULB Offices', 'ಒಟ್ಟು ನಗರ ಸ್ಥಳೀಯ ಸಂಸ್ಥೆಗಳು')}
              </p>
              <p className="text-2xl font-bold text-[#0B2D6B] dark:text-white mt-1 tabular-nums">
                {officeSummaryCounts.total}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-900/60 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                {tr(lang, 'Office Verified', 'ಕಚೇರಿ ಪರಿಶೀಲಿತ')}
              </p>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                {officeSummaryCounts.verified}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-900/60 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                {tr(lang, 'Office Pending', 'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ')}
              </p>
              <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
                {officeSummaryCounts.pendingVerification + officeSummaryCounts.needsReview}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-blue-200 dark:border-blue-900/60 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1557B0] dark:text-sky-400">
                {tr(lang, 'GPS Verified', 'GPS ಪರಿಶೀಲಿತ')}
              </p>
              <p className="text-2xl font-bold text-[#1557B0] dark:text-sky-400 mt-1 tabular-nums">
                {officeSummaryCounts.gpsVerified}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                {tr(lang, 'GPS Pending', 'GPS ಪರಿಶೀಲನೆ ಬಾಕಿ')}
              </p>
              <p className="text-2xl font-bold text-slate-800 dark:text-slate-200 mt-1 tabular-nums">
                {officeSummaryCounts.gpsPending}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleCreateOffice}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'Add Karnataka Municipal Office (Duplicate Protected)', 'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಸೇರಿಸಿ')}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {tr(
                  lang,
                  'Leave address, phone, email, or GPS coordinates blank if unverified — never enter guessed values. An official https:// source URL is required to mark an office as Verified.',
                  'ಪರಿಶೀಲಿಸದ ವಿಳಾಸ, ದೂರವಾಣಿ, ಇಮೇಲ್ ಅಥವಾ GPS ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ಖಾಲಿ ಬಿಡಿ. ಪರಿಶೀಲಿತ ಎಂದು ಗುರುತಿಸಲು ಅಧಿಕೃತ https:// ಮೂಲ URL ಅಗತ್ಯವಿದೆ.'
                )}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <SearchableLocationSelect
                kind="district"
                lang={lang}
                required
                value={newOffice.districtId}
                onChange={(nextVal) => setNewOffice({ ...newOffice, districtId: nextVal, talukId: '' })}
                emptyOption={{ value: '', label: t(lang, 'district') }}
                options={(referenceData?.districts || []).map((d) => ({
                  value: String(d.id),
                  label: localizedName(lang, d),
                  searchText: buildLocationSearchText(d),
                }))}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <SearchableLocationSelect
                kind="taluk"
                lang={lang}
                required
                value={newOffice.talukId}
                onChange={(nextVal) => setNewOffice({ ...newOffice, talukId: nextVal })}
                disabled={!newOffice.districtId}
                emptyOption={{ value: '', label: t(lang, 'taluk') }}
                options={officeTaluks.map((tk) => ({
                  value: String(tk.id),
                  label: localizedName(lang, tk),
                  searchText: buildLocationSearchText(tk),
                }))}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
              />
              <select
                required
                value={newOffice.officeType}
                onChange={(e) => setNewOffice({ ...newOffice, officeType: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {ADMIN_ULB_TYPES.map((typeName) => (
                  <option key={typeName} value={typeName}>
                    {typeName}
                  </option>
                ))}
              </select>
              <select
                value={newOffice.verificationStatus}
                onChange={(e) =>
                  setNewOffice({
                    ...newOffice,
                    verificationStatus: e.target.value as 'verified' | 'pending_verification' | 'needs_review',
                  })
                }
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="pending_verification">
                  {tr(lang, 'Status: Pending Verification', 'ಸ್ಥಿತಿ: ಪರಿಶೀಲನೆ ಬಾಕಿ')}
                </option>
                <option value="verified">
                  {tr(lang, 'Status: Verified (Requires Source URL)', 'ಸ್ಥಿತಿ: ಪರಿಶೀಲಿತ')}
                </option>
              </select>
              <input
                required
                placeholder={tr(lang, 'Official Office Name (English)*', 'ಅಧಿಕೃತ ಕಚೇರಿ ಹೆಸರು (ಇಂಗ್ಲಿಷ್)*')}
                value={newOffice.nameEn}
                onChange={(e) => setNewOffice({ ...newOffice, nameEn: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder={tr(lang, 'Office Name (Kannada)', 'ಕಚೇರಿ ಹೆಸರು (ಕನ್ನಡ)')}
                value={newOffice.nameKn}
                onChange={(e) => setNewOffice({ ...newOffice, nameKn: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="url"
                required={newOffice.verificationStatus === 'verified'}
                placeholder={tr(
                  lang,
                  'Official Source URL (https://*.nic.in / mrc.gov.in)',
                  'ಅಧಿಕೃತ ಮೂಲ URL (https://...)'
                )}
                value={newOffice.sourceUrl}
                onChange={(e) => setNewOffice({ ...newOffice, sourceUrl: e.target.value })}
                className="portal-input sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder={tr(lang, 'Verified Street Address (optional)', 'ಪರಿಶೀಲಿತ ವಿಳಾಸ (ಐಚ್ಛಿಕ)')}
                value={newOffice.address}
                onChange={(e) => setNewOffice({ ...newOffice, address: e.target.value })}
                className="portal-input sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder={tr(lang, 'Contact Phone (optional)', 'ದೂರವಾಣಿ (ಐಚ್ಛಿಕ)')}
                value={newOffice.contactPhone}
                onChange={(e) => setNewOffice({ ...newOffice, contactPhone: e.target.value })}
                className="portal-input px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="email"
                placeholder={tr(lang, 'Official Email (optional)', 'ಅಧಿಕೃತ ಇಮೇಲ್ (ಐಚ್ಛಿಕ)')}
                value={newOffice.contactEmail}
                onChange={(e) => setNewOffice({ ...newOffice, contactEmail: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder={tr(lang, 'Latitude (optional, verified only)', 'ಅಕ್ಷಾಂಶ (ಐಚ್ಛಿಕ)')}
                value={newOffice.latitude}
                onChange={(e) => setNewOffice({ ...newOffice, latitude: e.target.value })}
                className="portal-input px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder={tr(lang, 'Longitude (optional, verified only)', 'ರೇಖಾಂಶ (ಐಚ್ಛಿಕ)')}
                value={newOffice.longitude}
                onChange={(e) => setNewOffice({ ...newOffice, longitude: e.target.value })}
                className="portal-input px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="number"
                min={1}
                max={5000}
                placeholder={tr(lang, 'Daily Capacity', 'ದೈನಂದಿನ ಸಾಮರ್ಥ್ಯ')}
                value={newOffice.dailyCapacity}
                onChange={(e) => setNewOffice({ ...newOffice, dailyCapacity: Number(e.target.value) })}
                className="portal-input px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                className="portal-btn px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white cursor-pointer"
              >
                {tr(lang, 'Add Office', 'ಕಚೇರಿ ಸೇರಿಸಿ')}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {tr(
                      lang,
                      `Registered Municipal Offices (${filteredAdminOffices.length} of ${officesData.offices.length})`,
                      `ನೋಂದಾಯಿತ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳು (${filteredAdminOffices.length} / ${officesData.offices.length})`
                    )}
                  </h3>
                  {(officeMgmtSearch ||
                    officeMgmtDistrictId ||
                    officeMgmtTalukId ||
                    officeMgmtType ||
                    officeMgmtStatus ||
                    officeMgmtLocationStatus) && (
                    <button
                      type="button"
                      onClick={() => {
                        setOfficeMgmtSearch('');
                        setOfficeMgmtDistrictId('');
                        setOfficeMgmtTalukId('');
                        setOfficeMgmtType('');
                        setOfficeMgmtStatus('');
                        setOfficeMgmtLocationStatus('');
                      }}
                      className="text-xs font-semibold text-[#1557B0] hover:underline cursor-pointer"
                    >
                      {tr(lang, 'Reset Filters', 'ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ')}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                  <div className="relative sm:col-span-2 lg:col-span-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={officeMgmtSearch}
                      onChange={(e) => setOfficeMgmtSearch(e.target.value)}
                      placeholder={tr(lang, 'Search name/code...', 'ಹುಡುಕಿ...')}
                      className="portal-input w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <SearchableLocationSelect
                    kind="district"
                    lang={lang}
                    ariaLabel={tr(lang, 'Filter offices by district', 'ಜಿಲ್ಲೆ ಫಿಲ್ಟರ್')}
                    value={officeMgmtDistrictId}
                    onChange={(nextVal) => {
                      setOfficeMgmtDistrictId(nextVal);
                      setOfficeMgmtTalukId('');
                    }}
                    emptyOption={{ value: '', label: tr(lang, 'All 31 Districts', 'ಎಲ್ಲಾ 31 ಜಿಲ್ಲೆಗಳು') }}
                    options={(referenceData?.districts || []).map((d) => ({
                      value: String(d.id),
                      label: localizedName(lang, d),
                      searchText: buildLocationSearchText(d),
                    }))}
                    className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <SearchableLocationSelect
                    kind="taluk"
                    lang={lang}
                    ariaLabel={tr(lang, 'Filter offices by taluk', 'ತಾಲೂಕು ಫಿಲ್ಟರ್')}
                    value={officeMgmtTalukId}
                    onChange={(nextVal) => setOfficeMgmtTalukId(nextVal)}
                    disabled={!officeMgmtDistrictId}
                    emptyOption={{ value: '', label: tr(lang, 'All Taluks', 'ಎಲ್ಲಾ ತಾಲೂಕುಗಳು') }}
                    options={filterOfficeTaluks.map((tk) => ({
                      value: String(tk.id),
                      label: localizedName(lang, tk),
                      searchText: buildLocationSearchText(tk),
                    }))}
                    className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                  />
                  <select
                    aria-label={tr(lang, 'Filter offices by body type', 'ಸಂಸ್ಥೆಯ ವಿಧ ಫಿಲ್ಟರ್')}
                    value={officeMgmtType}
                    onChange={(e) => setOfficeMgmtType(e.target.value)}
                    className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">{tr(lang, 'All Body Types', 'ಎಲ್ಲಾ ವಿಧಗಳು')}</option>
                    {ADMIN_ULB_TYPES.map((typeName) => (
                      <option key={typeName} value={typeName}>
                        {typeName}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={tr(lang, 'Filter offices by office verification status', 'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಸ್ಥಿತಿ')}
                    value={officeMgmtStatus}
                    onChange={(e) => setOfficeMgmtStatus(e.target.value)}
                    className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">{tr(lang, 'All Office Status', 'ಎಲ್ಲಾ ಕಚೇರಿ ಸ್ಥಿತಿ')}</option>
                    <option value="verified">{tr(lang, 'Office Verified', 'ಕಚೇರಿ ಪರಿಶೀಲಿತ')}</option>
                    <option value="pending_all">
                      {tr(lang, 'Office Pending Verification', 'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ')}
                    </option>
                    <option value="needs_review">{tr(lang, 'Office Needs Review', 'ಪರಿಶೀಲನೆ ಅಗತ್ಯ')}</option>
                  </select>
                  <select
                    aria-label={tr(lang, 'Filter offices by GPS verification status', 'GPS ಪರಿಶೀಲನೆ ಸ್ಥಿತಿ')}
                    value={officeMgmtLocationStatus}
                    onChange={(e) => setOfficeMgmtLocationStatus(e.target.value)}
                    className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">{tr(lang, 'All GPS Status', 'ಎಲ್ಲಾ GPS ಸ್ಥಿತಿ')}</option>
                    <option value="verified">{tr(lang, 'GPS Verified', 'GPS ಪರಿಶೀಲಿತ')}</option>
                    <option value="pending">{tr(lang, 'GPS Pending', 'GPS ಪರಿಶೀಲನೆ ಬಾಕಿ')}</option>
                    <option value="needs_review">{tr(lang, 'GPS Needs Review', 'GPS ಪರಿಶೀಲನೆ ಅಗತ್ಯ')}</option>
                  </select>
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
                {filteredAdminOffices.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 text-center">
                    {tr(lang, 'No municipal offices match your current filters.', 'ನಿಮ್ಮ ಫಿಲ್ಟರ್‌ಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಕಚೇರಿಗಳಿಲ್ಲ.')}
                  </p>
                ) : (
                  filteredAdminOffices.map((o) => {
                    const safeUrl = sanitizeHttpUrl(o.sourceUrl);
                    const safeLocationUrl = sanitizeHttpUrl(o.locationSourceUrl);
                    const isGpsVerified = isAdminOfficeGpsVerified(o);
                    const isEditing = editingOfficeId === o.id;
                    const isVerifying = verifyingOfficeId === o.id;
                    const isVerifyingLocation = verifyingLocationOfficeId === o.id;
                    const isReviewing = reviewingOfficeId === o.id;

                    return (
                      <div key={o.id} className="p-4 space-y-3 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-[#0B2D6B] dark:text-sky-300">
                                {o.officeType}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500">{o.officeCode}</span>
                              {o.verificationStatus === 'verified' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                  <span>{tr(lang, 'Office Verified', 'ಕಚೇರಿ ಪರಿಶೀಲಿತ')}</span>
                                </span>
                              ) : o.verificationStatus === 'needs_review' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                                  <Flag className="w-2.5 h-2.5" />
                                  <span>{tr(lang, 'Office Needs Review', 'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಅಗತ್ಯ')}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  <span>{tr(lang, 'Office Pending', 'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ')}</span>
                                </span>
                              )}
                              {isGpsVerified ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-[10px] font-semibold text-[#1557B0] dark:text-sky-300">
                                  <MapPin className="w-2.5 h-2.5" />
                                  <span>{tr(lang, 'GPS Verified', 'GPS ಪರಿಶೀಲಿತ')}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                                  <MapPin className="w-2.5 h-2.5" />
                                  <span>{tr(lang, 'GPS Pending', 'GPS ಬಾಕಿ')}</span>
                                </span>
                              )}
                              {!o.isActive && (
                                <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-semibold">
                                  {tr(lang, 'Inactive', 'ನಿಷ್ಕ್ರಿಯ')}
                                </span>
                              )}
                            </div>
                            <p className="font-semibold text-slate-900 dark:text-white">{o.nameEn}</p>
                            <p className="text-slate-500 mt-0.5">
                              {o.districtName} / {o.talukName} ·{' '}
                              {o.address || tr(lang, 'Address pending verification', 'ವಿಳಾಸ ಪರಿಶೀಲನೆ ಬಾಕಿ')}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-slate-500">
                              <span className="font-mono tabular-nums">
                                {tr(lang, `Cap: ${o.dailyCapacity}/day`, `ಸಾಮರ್ಥ್ಯ: ${o.dailyCapacity}/ದಿನ`)}
                              </span>
                              {o.contactPhone && <span className="font-mono">Tel: {o.contactPhone}</span>}
                              {o.latitude != null && o.longitude != null ? (
                                <span className="font-mono text-[#1557B0] dark:text-sky-400">
                                  GPS: {o.latitude.toFixed(5)}, {o.longitude.toFixed(5)}
                                </span>
                              ) : (
                                <span className="font-mono text-slate-400">
                                  {tr(lang, 'GPS: Not Set', 'GPS: ನಿಗದಿಪಡಿಸಿಲ್ಲ')}
                                </span>
                              )}
                              {safeUrl && (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#1557B0] dark:text-sky-400 hover:underline"
                                >
                                  <Globe className="w-3 h-3" />
                                  <span>{safeUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
                                </a>
                              )}
                              {safeLocationUrl && safeLocationUrl !== safeUrl && (
                                <a
                                  href={safeLocationUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline"
                                >
                                  <MapPin className="w-3 h-3" />
                                  <span>{tr(lang, 'GPS Evidence', 'GPS ಪುರಾವೆ')}</span>
                                </a>
                              )}
                            </div>
                            {o.reviewNotes && (
                              <p className="mt-1.5 text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 rounded border border-rose-200 dark:border-rose-900">
                                {tr(lang, 'Review Note:', 'ಪರಿಶೀಲನೆ ಟಿಪ್ಪಣಿ:')} {o.reviewNotes}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => (isEditing ? setEditingOfficeId(null) : handleStartEditOffice(o))}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>{isEditing ? tr(lang, 'Close', 'ಮುಚ್ಚಿ') : tr(lang, 'Edit', 'ತಿದ್ದುಪಡಿ')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingOfficeId(null);
                                setVerifyingOfficeId(null);
                                setReviewingOfficeId(null);
                                if (isVerifyingLocation) {
                                  setVerifyingLocationOfficeId(null);
                                } else {
                                  setVerifyingLocationOfficeId(o.id);
                                  setLocationVerifyDraft({
                                    address: o.address || '',
                                    latitude: o.latitude != null ? String(o.latitude) : '',
                                    longitude: o.longitude != null ? String(o.longitude) : '',
                                    locationSourceUrl: o.locationSourceUrl || '',
                                    locationVerificationNotes: o.locationVerificationNotes || '',
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1557B0] hover:bg-[#0B2D6B] text-white font-semibold cursor-pointer"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>
                                {isGpsVerified
                                  ? tr(lang, 'Update GPS', 'GPS ನವೀಕರಿಸಿ')
                                  : tr(lang, 'Verify GPS', 'GPS ಪರಿಶೀಲಿಸಿ')}
                              </span>
                            </button>
                            {o.verificationStatus !== 'verified' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOfficeId(null);
                                  setVerifyingLocationOfficeId(null);
                                  setReviewingOfficeId(null);
                                  setVerifyingOfficeId(isVerifying ? null : o.id);
                                  setVerifySourceInput(o.sourceUrl || '');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{tr(lang, 'Verify Office', 'ಕಚೇರಿ ಪರಿಶೀಲಿಸಿ')}</span>
                              </button>
                            )}
                            {o.verificationStatus !== 'needs_review' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOfficeId(null);
                                  setVerifyingOfficeId(null);
                                  setVerifyingLocationOfficeId(null);
                                  setReviewingOfficeId(isReviewing ? null : o.id);
                                  setReviewNotesInput(o.reviewNotes || '');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-semibold cursor-pointer"
                              >
                                <Flag className="w-3 h-3" />
                                <span>{tr(lang, 'Mark Outdated', 'ಪರಿಶೀಲನೆಗೆ ಗುರುತಿಸಿ')}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Inline Verify GPS Location Panel */}
                        {isVerifyingLocation && (
                          <div className="p-3.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 space-y-2.5">
                            <p className="font-semibold text-[#0B2D6B] dark:text-sky-200">
                              {tr(
                                lang,
                                'Verify Exact Municipal Office Building GPS Coordinates',
                                'ನಿಖರ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಕಟ್ಟಡದ GPS ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ಪರಿಶೀಲಿಸಿ'
                              )}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                              <input
                                type="text"
                                value={locationVerifyDraft.latitude}
                                onChange={(e) =>
                                  setLocationVerifyDraft({
                                    ...locationVerifyDraft,
                                    latitude: e.target.value,
                                  })
                                }
                                placeholder={tr(lang, 'Exact Latitude (e.g., 17.91396)', 'ನಿಖರ ಅಕ್ಷಾಂಶ')}
                                className="portal-input px-2.5 py-1.5 text-xs font-mono rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-950"
                              />
                              <input
                                type="text"
                                value={locationVerifyDraft.longitude}
                                onChange={(e) =>
                                  setLocationVerifyDraft({
                                    ...locationVerifyDraft,
                                    longitude: e.target.value,
                                  })
                                }
                                placeholder={tr(lang, 'Exact Longitude (e.g., 77.51605)', 'ನಿಖರ ರೇಖಾಂಶ')}
                                className="portal-input px-2.5 py-1.5 text-xs font-mono rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-950"
                              />
                              <input
                                type="url"
                                value={locationVerifyDraft.locationSourceUrl}
                                onChange={(e) =>
                                  setLocationVerifyDraft({
                                    ...locationVerifyDraft,
                                    locationSourceUrl: e.target.value,
                                  })
                                }
                                placeholder={tr(
                                  lang,
                                  'Official / OSM Building Evidence URL (https://...)',
                                  'ಅಧಿಕೃತ GPS ಪುರಾವೆ URL (https://...)'
                                )}
                                className="portal-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-950"
                              />
                              <input
                                type="text"
                                value={locationVerifyDraft.address}
                                onChange={(e) =>
                                  setLocationVerifyDraft({
                                    ...locationVerifyDraft,
                                    address: e.target.value,
                                  })
                                }
                                placeholder={tr(
                                  lang,
                                  'Verified Street Address (optional)',
                                  'ಪರಿಶೀಲಿತ ರಸ್ತೆ ವಿಳಾಸ (ಐಚ್ಛಿಕ)'
                                )}
                                className="portal-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-950"
                              />
                              <input
                                type="text"
                                value={locationVerifyDraft.locationVerificationNotes}
                                onChange={(e) =>
                                  setLocationVerifyDraft({
                                    ...locationVerifyDraft,
                                    locationVerificationNotes: e.target.value,
                                  })
                                }
                                placeholder={tr(
                                  lang,
                                  'Verification Notes (e.g., Verified main municipal building entrance)',
                                  'ಪರಿಶೀಲನೆ ಟಿಪ್ಪಣಿಗಳು'
                                )}
                                className="portal-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-950"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleVerifyOfficeLocation(o.id, o.nameEn)}
                                className="px-3 py-1.5 rounded-lg bg-[#1557B0] hover:bg-[#0B2D6B] text-white font-semibold cursor-pointer"
                              >
                                {tr(lang, 'Save & Verify GPS Location', 'GPS ಸ್ಥಳ ಉಳಿಸಿ ಮತ್ತು ಪರಿಶೀಲಿಸಿ')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setVerifyingLocationOfficeId(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Inline Verify Office Panel */}
                        {isVerifying && (
                          <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
                            <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                              {tr(lang, 'Verify Office Using Official Source URL', 'ಅಧಿಕೃತ ಮೂಲ URL ಬಳಸಿ ಕಚೇರಿ ಪರಿಶೀಲಿಸಿ')}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="url"
                                required
                                value={verifySourceInput}
                                onChange={(e) => setVerifySourceInput(e.target.value)}
                                placeholder="https://district.nic.in/..."
                                className="portal-input flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-950"
                              />
                              <button
                                type="button"
                                onClick={() => handleVerifyOffice(o.id, o.nameEn)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                              >
                                {tr(lang, 'Confirm Verification', 'ಪರಿಶೀಲನೆ ದೃಢೀಕರಿಸಿ')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setVerifyingOfficeId(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Inline Mark for Review Panel */}
                        {isReviewing && (
                          <div className="p-3 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2">
                            <p className="font-semibold text-rose-900 dark:text-rose-200">
                              {tr(lang, 'Mark Outdated Record for Review', 'ಹಳೆಯ ದಾಖಲೆಯನ್ನು ಪರಿಶೀಲನೆಗೆ ಗುರುತಿಸಿ')}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                value={reviewNotesInput}
                                onChange={(e) => setReviewNotesInput(e.target.value)}
                                placeholder={tr(
                                  lang,
                                  'Reason (e.g., upgraded from TP to TMC, verify address/phone)...',
                                  'ಕಾರಣವನ್ನು ನಮೂದಿಸಿ...'
                                )}
                                className="portal-input flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-950"
                              />
                              <button
                                type="button"
                                onClick={() => handleMarkOfficeForReview(o.id, o.nameEn)}
                                className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold cursor-pointer"
                              >
                                {tr(lang, 'Flag for Review', 'ಪರಿಶೀಲನೆಗೆ ಗುರುತಿಸಿ')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setReviewingOfficeId(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Inline Edit Office Form */}
                        {isEditing && (
                          <form
                            onSubmit={handleSaveEditOffice}
                            className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 space-y-3"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                              <SearchableLocationSelect
                                kind="district"
                                lang={lang}
                                required
                                value={editOfficeDraft.districtId}
                                onChange={(nextVal) =>
                                  setEditOfficeDraft({
                                    ...editOfficeDraft,
                                    districtId: nextVal,
                                    talukId: '',
                                  })
                                }
                                options={(referenceData?.districts || []).map((d) => ({
                                  value: String(d.id),
                                  label: localizedName(lang, d),
                                  searchText: buildLocationSearchText(d),
                                }))}
                                className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <SearchableLocationSelect
                                kind="taluk"
                                lang={lang}
                                required
                                value={editOfficeDraft.talukId}
                                onChange={(nextVal) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, talukId: nextVal })
                                }
                                emptyOption={{ value: '', label: t(lang, 'taluk') }}
                                options={editOfficeTaluks.map((tk) => ({
                                  value: String(tk.id),
                                  label: localizedName(lang, tk),
                                  searchText: buildLocationSearchText(tk),
                                }))}
                                className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <select
                                required
                                value={editOfficeDraft.officeType}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, officeType: e.target.value })
                                }
                                className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                {ADMIN_ULB_TYPES.map((typeName) => (
                                  <option key={typeName} value={typeName}>
                                    {typeName}
                                  </option>
                                ))}
                              </select>
                              <input
                                required
                                value={editOfficeDraft.nameEn}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, nameEn: e.target.value })
                                }
                                placeholder={tr(lang, 'Name (English)', 'ಹೆಸರು (ಇಂಗ್ಲಿಷ್)')}
                                className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                value={editOfficeDraft.nameKn}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, nameKn: e.target.value })
                                }
                                placeholder={tr(lang, 'Name (Kannada)', 'ಹೆಸರು (ಕನ್ನಡ)')}
                                className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <select
                                value={editOfficeDraft.verificationStatus}
                                onChange={(e) =>
                                  setEditOfficeDraft({
                                    ...editOfficeDraft,
                                    verificationStatus: e.target.value as
                                      | 'verified'
                                      | 'pending_verification'
                                      | 'needs_review',
                                  })
                                }
                                className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                <option value="verified">{tr(lang, 'Verified', 'ಪರಿಶೀಲಿತ')}</option>
                                <option value="pending_verification">
                                  {tr(lang, 'Pending Verification', 'ಪರಿಶೀಲನೆ ಬಾಕಿ')}
                                </option>
                                <option value="needs_review">{tr(lang, 'Needs Review', 'ಪರಿಶೀಲನೆ ಅಗತ್ಯ')}</option>
                              </select>
                              <input
                                type="url"
                                value={editOfficeDraft.sourceUrl}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, sourceUrl: e.target.value })
                                }
                                placeholder={tr(lang, 'Official Source URL (https://...)', 'ಅಧಿಕೃತ ಮೂಲ URL')}
                                className="portal-input sm:col-span-2 lg:col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                value={editOfficeDraft.address}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, address: e.target.value })
                                }
                                placeholder={tr(lang, 'Verified Address (leave blank if unverified)', 'ವಿಳಾಸ')}
                                className="portal-input sm:col-span-2 lg:col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                value={editOfficeDraft.contactPhone}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, contactPhone: e.target.value })
                                }
                                placeholder={tr(lang, 'Phone (optional)', 'ದೂರವಾಣಿ')}
                                className="portal-input px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                type="email"
                                value={editOfficeDraft.contactEmail}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, contactEmail: e.target.value })
                                }
                                placeholder={tr(lang, 'Email (optional)', 'ಇಮೇಲ್')}
                                className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                type="number"
                                min={1}
                                max={5000}
                                value={editOfficeDraft.dailyCapacity}
                                onChange={(e) =>
                                  setEditOfficeDraft({
                                    ...editOfficeDraft,
                                    dailyCapacity: Number(e.target.value),
                                  })
                                }
                                placeholder={tr(lang, 'Daily Capacity', 'ಸಾಮರ್ಥ್ಯ')}
                                className="portal-input px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                value={editOfficeDraft.latitude}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, latitude: e.target.value })
                                }
                                placeholder={tr(lang, 'Exact Latitude (optional)', 'ಅಕ್ಷಾಂಶ')}
                                className="portal-input px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                value={editOfficeDraft.longitude}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, longitude: e.target.value })
                                }
                                placeholder={tr(lang, 'Exact Longitude (optional)', 'ರೇಖಾಂಶ')}
                                className="portal-input px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <select
                                value={editOfficeDraft.locationVerificationStatus}
                                onChange={(e) =>
                                  setEditOfficeDraft({
                                    ...editOfficeDraft,
                                    locationVerificationStatus: e.target.value as
                                      | 'verified'
                                      | 'pending_verification'
                                      | 'needs_review',
                                  })
                                }
                                className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                <option value="verified">{tr(lang, 'GPS: Verified', 'GPS: ಪರಿಶೀಲಿತ')}</option>
                                <option value="pending_verification">
                                  {tr(lang, 'GPS: Pending Verification', 'GPS: ಪರಿಶೀಲನೆ ಬಾಕಿ')}
                                </option>
                                <option value="needs_review">
                                  {tr(lang, 'GPS: Needs Review', 'GPS: ಪರಿಶೀಲನೆ ಅಗತ್ಯ')}
                                </option>
                              </select>
                              <input
                                type="url"
                                value={editOfficeDraft.locationSourceUrl}
                                onChange={(e) =>
                                  setEditOfficeDraft({
                                    ...editOfficeDraft,
                                    locationSourceUrl: e.target.value,
                                  })
                                }
                                placeholder={tr(
                                  lang,
                                  'GPS Evidence URL (https://...)',
                                  'GPS ಪುರಾವೆ URL (https://...)'
                                )}
                                className="portal-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                value={editOfficeDraft.reviewNotes}
                                onChange={(e) =>
                                  setEditOfficeDraft({ ...editOfficeDraft, reviewNotes: e.target.value })
                                }
                                placeholder={tr(lang, 'Office Review Notes (optional)', 'ಪರಿಶೀಲನೆ ಟಿಪ್ಪಣಿ')}
                                className="portal-input px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={editOfficeDraft.isActive}
                                  onChange={(e) =>
                                    setEditOfficeDraft({ ...editOfficeDraft, isActive: e.target.checked })
                                  }
                                />
                                <span>{tr(lang, 'Office Active in Portal', 'ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಸಕ್ರಿಯ')}</span>
                              </label>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingOfficeId(null)}
                                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                                >
                                  {tr(lang, 'Cancel', 'ರದ್ದು')}
                                </button>
                                <button
                                  type="submit"
                                  className="px-3.5 py-1.5 rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white font-semibold cursor-pointer"
                                >
                                  {tr(lang, 'Save Changes', 'ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ')}
                                </button>
                              </div>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#082B60] dark:text-white">
                    {tr(lang, 'Public Holiday Management', 'ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳ ನಿರ್ವಹಣೆ')}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {tr(
                      lang,
                      'Administrator-only controls. Changes sync automatically to Citizen & Municipal Officer Dashboards.',
                      'ಆಡಳಿತಾಧಿಕಾರಿಗಳಿಗೆ ಮಾತ್ರ ನಿಯಂತ್ರಣ. ಬದಲಾವಣೆಗಳು ನಾಗರಿಕ ಮತ್ತು ಅಧಿಕಾರಿ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗಳಿಗೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅನ್ವಯವಾಗುತ್ತವೆ.'
                    )}
                  </p>
                </div>
                {editingHolidayId && (
                  <button
                    type="button"
                    onClick={resetHolidayForm}
                    className="text-[11px] font-semibold text-slate-600 hover:underline cursor-pointer shrink-0"
                  >
                    {tr(lang, 'Cancel Edit', 'ಸಂಪಾದನೆ ರದ್ದು')}
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveHoliday} className="space-y-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#082B60] dark:text-sky-300">
                  {editingHolidayId
                    ? tr(lang, 'Edit Public Holiday', 'ಸಾರ್ವಜನಿಕ ರಜಾದಿನ ಸಂಪಾದಿಸಿ')
                    : tr(lang, 'Add Public Holiday', 'ಹೊಸ ಸಾರ್ವಜನಿಕ ರಜಾದಿನ ಸೇರಿಸಿ')}
                </p>
                <input
                  type="date"
                  required
                  value={newHoliday.holidayDate}
                  onChange={(e) => setNewHoliday({ ...newHoliday, holidayDate: e.target.value })}
                  className="portal-input w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="text"
                  required
                  placeholder={tr(lang, 'Holiday Name (English)', 'ರಜೆಯ ಹೆಸರು (ಇಂಗ್ಲಿಷ್)')}
                  value={newHoliday.title}
                  onChange={(e) => setNewHoliday({ ...newHoliday, title: e.target.value })}
                  className="portal-input w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="text"
                  placeholder={tr(lang, 'Holiday Name in Kannada (Optional)', 'ಕನ್ನಡದಲ್ಲಿ ರಜೆಯ ಹೆಸರು (ಐಚ್ಛಿಕ)')}
                  value={newHoliday.titleKn}
                  onChange={(e) => setNewHoliday({ ...newHoliday, titleKn: e.target.value })}
                  className="portal-input w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <textarea
                  rows={2}
                  placeholder={tr(lang, 'Description in English (optional)', 'ಇಂಗ್ಲಿಷ್ ವಿವರಣೆ (ಐಚ್ಛಿಕ)')}
                  value={newHoliday.descriptionEn}
                  onChange={(e) => setNewHoliday({ ...newHoliday, descriptionEn: e.target.value })}
                  className="portal-input w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <textarea
                  rows={2}
                  placeholder={tr(lang, 'Description in Kannada (optional)', 'ಕನ್ನಡದಲ್ಲಿ ವಿವರಣೆ (ಐಚ್ಛಿಕ)')}
                  value={newHoliday.descriptionKn}
                  onChange={(e) => setNewHoliday({ ...newHoliday, descriptionKn: e.target.value })}
                  className="portal-input w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newHoliday.isStatewide}
                      onChange={(e) =>
                        setNewHoliday({
                          ...newHoliday,
                          isStatewide: e.target.checked,
                          officeId: e.target.checked ? '' : newHoliday.officeId,
                        })
                      }
                    />
                    <span>{tr(lang, 'Karnataka Statewide Holiday (All Municipal Offices)', 'ಕರ್ನಾಟಕ ರಾಜ್ಯವ್ಯಾಪಿ ರಜೆ (ಎಲ್ಲಾ ಪೌರ ಕಚೇರಿಗಳು)')}</span>
                  </label>
                  {!newHoliday.isStatewide && (
                    <select
                      required
                      value={newHoliday.officeId}
                      onChange={(e) => setNewHoliday({ ...newHoliday, officeId: e.target.value })}
                      className="portal-input w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{tr(lang, 'Select Applicable Municipal Office', 'ಅನ್ವಯಿಸುವ ಪೌರ ಕಚೇರಿ ಆಯ್ಕೆಮಾಡಿ')}</option>
                      {(referenceData?.offices || []).map((o) => (
                        <option key={o.id} value={o.id}>
                          {localizedName(lang, o)}
                        </option>
                      ))}
                    </select>
                  )}
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newHoliday.isOfficeClosed}
                      onChange={(e) => setNewHoliday({ ...newHoliday, isOfficeClosed: e.target.checked })}
                    />
                    <span>{tr(lang, 'Municipal Offices & Counter Services Closed', 'ಪೌರ ಕಚೇರಿ ಮತ್ತು ಕೌಂಟರ್ ಸೇವೆಗಳು ಮುಚ್ಚಿರುತ್ತವೆ')}</span>
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="portal-btn flex-1 py-1.5 text-xs font-semibold rounded-lg bg-[#0B2545] hover:bg-[#1355B8] text-white cursor-pointer"
                  >
                    {editingHolidayId
                      ? tr(lang, 'Save Changes', 'ಬದಲಾವಣೆ ಉಳಿಸಿ')
                      : tr(lang, 'Add Holiday', 'ರಜೆ ಸೇರಿಸಿ')}
                  </button>
                  {editingHolidayId && (
                    <button
                      type="button"
                      onClick={resetHolidayForm}
                      className="portal-btn px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                    >
                      {tr(lang, 'Cancel', 'ರದ್ದು')}
                    </button>
                  )}
                </div>
              </form>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs max-h-[420px] overflow-y-auto pr-1">
                {officesData.holidays.length === 0 ? (
                  <p className="py-4 text-center text-slate-500">
                    {tr(lang, 'No public holidays configured yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳನ್ನು ಸೇರಿಸಲಾಗಿಲ್ಲ.')}
                  </p>
                ) : (
                  officesData.holidays.map((h) => (
                    <div key={h.id} className="py-2.5 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white">
                            {lang === 'kn' && h.titleKn ? h.titleKn : h.title}
                          </p>
                          {h.titleKn && h.titleKn !== h.title && (
                            <p className="text-[11px] text-slate-500">
                              {lang === 'kn' ? h.title : h.titleKn}
                            </p>
                          )}
                          <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {h.holidayDate}
                            {h.dayOfWeekEn
                              ? ` · ${lang === 'kn' ? h.dayOfWeekKn || h.dayOfWeekEn : h.dayOfWeekEn}`
                              : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingHolidayId(h.id);
                              setNewHoliday({
                                holidayDate: h.holidayDate,
                                title: h.title,
                                titleKn: h.titleKn || '',
                                descriptionEn: h.descriptionEn || '',
                                descriptionKn: h.descriptionKn || '',
                                isStatewide: Boolean(h.isStatewide),
                                officeId: h.officeId ? String(h.officeId) : '',
                                isOfficeClosed: h.isOfficeClosed !== false,
                              });
                            }}
                            className="text-blue-700 dark:text-sky-400 font-semibold hover:underline cursor-pointer"
                          >
                            {tr(lang, 'Edit', 'ಸಂಪಾದಿಸಿ')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteHoliday(h.id)}
                            className="text-red-600 font-semibold hover:underline cursor-pointer"
                          >
                            {tr(lang, 'Delete', 'ಅಳಿಸಿ')}
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 text-[10px] font-semibold">
                          {h.isStatewide
                            ? tr(lang, 'Statewide', 'ರಾಜ್ಯವ್ಯಾಪಿ')
                            : lang === 'kn' && h.officeNameKn
                              ? h.officeNameKn
                              : h.officeNameEn || tr(lang, 'Office Holiday', 'ಕಚೇರಿ ರಜೆ')}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            h.isOfficeClosed !== false
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {h.isOfficeClosed !== false
                            ? tr(lang, 'Offices Closed', 'ಕಚೇರಿ ಮುಚ್ಚಿದೆ')
                            : tr(lang, 'Special Schedule', 'ವಿಶೇಷ ವೇಳಾಪಟ್ಟಿ')}
                        </span>
                      </div>
                      {(h.descriptionEn || h.descriptionKn) && (
                        <p className="text-[11px] text-slate-500 leading-snug">
                          {lang === 'kn' && h.descriptionKn ? h.descriptionKn : h.descriptionEn}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. DEPARTMENTS */}
      {activeTab === 'departments' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateDept}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3"
          >
            <input
              required
              placeholder={tr(lang, 'Department Name (English)', 'ಇಲಾಖೆಯ ಹೆಸರು (ಇಂಗ್ಲಿಷ್)')}
              value={newDept.nameEn}
              onChange={(e) => setNewDept({ ...newDept, nameEn: e.target.value })}
              className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder={tr(lang, 'Department Name (Kannada)', 'ಇಲಾಖೆಯ ಹೆಸರು (ಕನ್ನಡ)')}
              value={newDept.nameKn}
              onChange={(e) => setNewDept({ ...newDept, nameKn: e.target.value })}
              className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder={tr(lang, 'Description', 'ವಿವರಣೆ')}
              value={newDept.description}
              onChange={(e) => setNewDept({ ...newDept, description: e.target.value })}
              className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="submit"
              className="portal-btn px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white cursor-pointer"
            >
              {tr(lang, 'Add Department', 'ಇಲಾಖೆ ಸೇರಿಸಿ')}
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {departmentsList.map((d) => (
              <div
                key={d.id}
                className="portal-card bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {localizedName(lang, d)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">{d.description}</p>
                  </div>
                  <span className="shrink-0 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[#07265E] text-[11px] font-bold">
                    {d.assignedOfficerCount ?? 0} {tr(lang, 'Officer(s)', 'ಅಧಿಕಾರಿ(ಗಳು)')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                  <span>
                    {tr(lang, 'Code', 'ಕೋಡ್')}: {d.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMultiDeptHistoryDeptId(d.id);
                      document
                        .getElementById('dept-tab-multi-dept-panel')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="font-sans font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    {tr(lang, 'View Dept History & Officers →', 'ಇಲಾಖೆ ಇತಿಹಾಸ ಮತ್ತು ಅಧಿಕಾರಿಗಳು →')}
                  </button>
                </div>
                {d.assignedOfficers && d.assignedOfficers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {d.assignedOfficers.map((off) => (
                      <button
                        key={off.userId}
                        type="button"
                        onClick={() => {
                          setMultiDeptOfficerId(off.userId);
                          document
                            .getElementById('dept-tab-multi-dept-panel')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-slate-800 text-[11px] font-semibold cursor-pointer"
                        title={`${off.employeeCode} · ${off.officeNameEn}`}
                      >
                        {off.fullName}
                        {off.isPrimary ? ' ★' : ''}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {token && (
            <div id="dept-tab-multi-dept-panel">
              <AdminMultiDepartmentPanel
                token={token}
                lang={lang}
                officers={employees}
                departments={departmentsList.length > 0 ? departmentsList : referenceData?.departments || []}
                selectedOfficerId={multiDeptOfficerId}
                onSelectOfficer={setMultiDeptOfficerId}
                initialHistoryDepartmentId={multiDeptHistoryDeptId}
                onUpdated={() => {
                  loadTabData('departments');
                  loadOverview();
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* 6. SERVICES & DOCUMENT CHECKLISTS */}
      {activeTab === 'services' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateService}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3"
          >
            <select
              required
              value={newSvc.departmentId}
              onChange={(e) => setNewSvc({ ...newSvc, departmentId: e.target.value })}
              className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">{t(lang, 'department')}</option>
              {(referenceData?.departments || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {localizedName(lang, d)}
                </option>
              ))}
            </select>
            <input
              required
              placeholder={tr(lang, 'Service Name (English)', 'ಸೇವೆಯ ಹೆಸರು (ಇಂಗ್ಲಿಷ್)')}
              value={newSvc.nameEn}
              onChange={(e) => setNewSvc({ ...newSvc, nameEn: e.target.value })}
              className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder={tr(lang, 'Service Name (Kannada)', 'ಸೇವೆಯ ಹೆಸರು (ಕನ್ನಡ)')}
              value={newSvc.nameKn}
              onChange={(e) => setNewSvc({ ...newSvc, nameKn: e.target.value })}
              className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="number"
              placeholder={tr(lang, 'Fee (INR)', 'ಶುಲ್ಕ (ರೂ.)')}
              value={newSvc.feeInr}
              onChange={(e) => setNewSvc({ ...newSvc, feeInr: Number(e.target.value) })}
              className="portal-input px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder={tr(lang, 'First Required Document', 'ಮೊದಲ ಅಗತ್ಯ ದಾಖಲೆ')}
              value={newSvc.docName}
              onChange={(e) => setNewSvc({ ...newSvc, docName: e.target.value })}
              className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="submit"
              className="portal-btn px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white cursor-pointer"
            >
              {tr(lang, 'Add Service', 'ಸೇವೆ ಸೇರಿಸಿ')}
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
            {servicesList.map((s) => (
              <div key={s.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {localizedName(lang, s)} · <span className="text-slate-500 font-normal">{s.departmentName}</span>
                  </p>
                  <p className="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                    {tr(
                      lang,
                      `Fee: INR ${s.feeInr} · Est: ${s.estimatedMinutes} mins · ${s.documents.length} required documents`,
                      `ಶುಲ್ಕ: ₹${s.feeInr} · ಅಂದಾಜು: ${s.estimatedMinutes} ನಿಮಿಷ · ${s.documents.length} ಅಗತ್ಯ ದಾಖಲೆಗಳು`
                    )}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">
                    {tr(lang, 'Checklist', 'ದಾಖಲೆ ಪಟ್ಟಿ')}:{' '}
                    {s.documents.map((d) => d.documentNameEn).join(' · ') || tr(lang, 'None configured', 'ಯಾವುದೂ ಇಲ್ಲ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/services/${s.id}`, {
                      method: 'PATCH',
                      token,
                      body: { isActive: !s.isActive },
                    });
                    loadTabData('services');
                  }}
                  className="portal-btn px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 self-start cursor-pointer"
                >
                  {s.isActive ? tr(lang, 'Disable', 'ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿ') : tr(lang, 'Enable', 'ಸಕ್ರಿಯಗೊಳಿಸಿ')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. TOKEN MANAGEMENT */}
      {activeTab === 'tokens' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold">
              {tr(lang, `All Municipal Queue Tokens (${tokensList.length})`, `ಎಲ್ಲಾ ನಗರ ಪಾಲಿಕೆ ಟೋಕನ್‌ಗಳು (${tokensList.length})`)}
            </h1>
            <div className="flex gap-2">
              <input
                value={tokenSearch}
                onChange={(e) => setTokenSearch(e.target.value)}
                placeholder={tr(lang, 'Search token, citizen, office...', 'ಟೋಕನ್, ನಾಗರಿಕ, ಕಚೇರಿ ಹುಡುಕಿ...')}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                value={tokenStatusFilter}
                onChange={(e) => setTokenStatusFilter(e.target.value)}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">{tr(lang, 'All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು')}</option>
                <option value="waiting">{translateStatus(lang, 'waiting')}</option>
                <option value="serving">{translateStatus(lang, 'serving')}</option>
                <option value="completed">{translateStatus(lang, 'completed')}</option>
                <option value="missed">{translateStatus(lang, 'missed')}</option>
                <option value="cancelled">{translateStatus(lang, 'cancelled')}</option>
              </select>
              <button
                type="button"
                onClick={() => loadTabData('tokens')}
                className="portal-btn px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white cursor-pointer"
              >
                {t(lang, 'search')}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-3 px-4">{tr(lang, 'Token', 'ಟೋಕನ್')}</th>
                  <th className="py-3 px-4">{t(lang, 'roleCitizen')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Service & Office', 'ಸೇವೆ ಮತ್ತು ಕಚೇರಿ')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Date & Slot', 'ದಿನಾಂಕ ಮತ್ತು ಸಮಯ')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Actions', 'ಕ್ರಿಯೆಗಳು')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {tokensList.map((row) => (
                  <tr key={row.token.id}>
                    <td className="py-3 px-4 font-mono font-bold text-[#0B2545] dark:text-sky-300">
                      {row.token.tokenNumber}
                    </td>
                    <td className="py-3 px-4">{row.citizenName}</td>
                    <td className="py-3 px-4">
                      <p className="font-medium">{row.serviceName}</p>
                      <p className="text-slate-500">{row.officeName}</p>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">
                      {row.token.tokenDate} · {row.appointment.reportingTime}
                    </td>
                    <td className="py-3 px-4 font-medium">{translateStatus(lang, row.token.status)}</td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {row.token.status !== 'cancelled' && row.token.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => handleTokenAction(row.token.id, 'cancel')}
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          {t(lang, 'cancel')}
                        </button>
                      )}
                      {(row.token.status === 'missed' || row.token.status === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => handleTokenAction(row.token.id, 'restore')}
                          className="text-emerald-700 hover:underline cursor-pointer"
                        >
                          {tr(lang, 'Restore', 'ಮರುಸ್ಥಾಪಿಸಿ')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. CIVIC COMPLAINT MANAGEMENT */}
      {activeTab === 'complaints' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
          <div className="px-6 py-4 text-sm font-semibold">
            {tr(lang, `Civic Complaints Queue (${complaintsList.length})`, `ನಾಗರಿಕ ದೂರುಗಳ ಪಟ್ಟಿ (${complaintsList.length})`)}
          </div>
          {complaintsList.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">
              {tr(lang, 'No civic complaints submitted yet.', 'ಇನ್ನೂ ಯಾವುದೇ ನಾಗರಿಕ ದೂರು ದಾಖಲಾಗಿಲ್ಲ.')}
            </p>
          ) : (
            complaintsList.map((c) => (
              <div key={c.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold">
                    {c.trackingNumber} · {translateCategory(lang, c.category)} ·{' '}
                    <span className="font-mono text-xs">{translateStatus(lang, c.status)}</span>
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-300">{c.description}</p>
                  <p className="text-xs text-slate-500">
                    {c.locationText} · {c.districtName} ({c.talukName}) · {t(lang, 'roleCitizen')}: {c.citizenName}
                  </p>
                  {c.images[0] && (
                    <a
                      href={c.images[0].storedPath}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-xs text-[#0B2545] dark:text-sky-400 underline mt-1"
                    >
                      {tr(lang, 'Inspect Complaint Photograph', 'ದೂರಿನ ಫೋಟೋ ವೀಕ್ಷಿಸಿ')}
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleAssignComplaint(c.id, Number(e.target.value));
                    }}
                    className="portal-input px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">{tr(lang, 'Assign Officer...', 'ಅಧಿಕಾರಿ ನಿಯೋಜಿಸಿ...')}</option>
                    {employees.map((emp) => (
                      <option key={emp.user.id} value={emp.user.id}>
                        {emp.user.fullName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleReviewComplaint(c.id, 'verified_approved')}
                    className="portal-btn px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 text-white cursor-pointer"
                  >
                    {tr(lang, 'Approve (+25 pts)', 'ಅನುಮೋದಿಸಿ (+25 ಅಂಕ)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReviewComplaint(c.id, 'rejected')}
                    className="portal-btn px-3 py-1.5 text-xs font-semibold rounded-md bg-red-600 text-white cursor-pointer"
                  >
                    {t(lang, 'reject')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 9. REPORTS & ANALYTICS (PDF + EXCEL EXPORT) */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setReportPeriod(p)}
                  className={`portal-btn px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    reportPeriod === p
                      ? 'bg-white dark:bg-slate-700 text-[#0B2545] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {p === 'daily'
                    ? tr(lang, 'Daily', 'ದೈನಂದಿನ')
                    : p === 'weekly'
                      ? tr(lang, 'Weekly', 'ವಾರದ')
                      : tr(lang, 'Monthly', 'ಮಾಸಿಕ')}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!reportData}
                onClick={() => reportData && exportAdminReportPdf(reportData, lang)}
                className="portal-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white hover:bg-[#13315C] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t(lang, 'exportPdf')}</span>
              </button>
              <button
                type="button"
                disabled={!reportData}
                onClick={() => reportData && exportAdminReportExcel(reportData, lang)}
                className="portal-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{t(lang, 'exportExcel')}</span>
              </button>
            </div>
          </div>

          {reportData && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
                  {tr(lang, 'Service-Wise & Queue Waiting-Time Report', 'ಸೇವಾವಾರು ಮತ್ತು ನಿರೀಕ್ಷಣಾ ಸಮಯ ವರದಿ')}
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">{tr(lang, 'Service', 'ಸೇವೆ')}</th>
                      <th className="py-2.5 px-4 text-right">{tr(lang, 'Total', 'ಒಟ್ಟು')}</th>
                      <th className="py-2.5 px-4 text-right">{tr(lang, 'Done', 'ಪೂರ್ಣ')}</th>
                      <th className="py-2.5 px-4 text-right">{tr(lang, 'Avg Wait', 'ಸರಾಸರಿ ಕಾಯುವಿಕೆ')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {reportData.serviceWise.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-500">
                          {tr(lang, 'No token activity recorded in this period.', 'ಈ ಅವಧಿಯಲ್ಲಿ ಯಾವುದೇ ಟೋಕನ್ ಚಟುವಟಿಕೆ ದಾಖಲಾಗಿಲ್ಲ.')}
                        </td>
                      </tr>
                    ) : (
                      reportData.serviceWise.map((s) => (
                        <tr key={s.service}>
                          <td className="py-2.5 px-4 font-medium">{s.service}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{s.total}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{s.completed}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{s.avgWaitMins}m</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
                  {tr(lang, 'Municipal Officer Counter Performance', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಕೌಂಟರ್ ಕಾರ್ಯಕ್ಷಮತೆ')}
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">{t(lang, 'roleEmployee')}</th>
                      <th className="py-2.5 px-4 text-right">{tr(lang, 'Processed', 'ಸಂಸ್ಕರಿಸಿದ')}</th>
                      <th className="py-2.5 px-4 text-right">{tr(lang, 'Completed', 'ಪೂರ್ಣಗೊಂಡ')}</th>
                      <th className="py-2.5 px-4 text-right">{tr(lang, 'Avg Time', 'ಸರಾಸರಿ ಸಮಯ')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {reportData.employeePerformance.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-500">
                          {tr(lang, 'No Municipal Officer counter activity yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಅಧಿಕಾರಿ ಕೌಂಟರ್ ಚಟುವಟಿಕೆ ಇಲ್ಲ.')}
                        </td>
                      </tr>
                    ) : (
                      reportData.employeePerformance.map((e) => (
                        <tr key={e.employee}>
                          <td className="py-2.5 px-4 font-medium">{e.employee}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{e.processed}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{e.completed}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{e.avgServiceMins}m</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 10. ESP32 IoT HARDWARE & SIMULATION */}
      {activeTab === 'iot' && (
        <div className="space-y-6">
          <Esp32Simulator
            devices={iotDevicesList}
            lastCall={lastTokenCall}
            onTriggerTest={async (deviceId, tok, ctr) => {
              await apiFetch(`/api/admin/iot-devices/${deviceId}/test`, {
                method: 'POST',
                token,
                body: { tokenNumber: tok, counterNumber: ctr },
              });
              loadTabData('iot');
            }}
            onToggleMode={async (deviceId, mode) => {
              await apiFetch(`/api/admin/iot-devices/${deviceId}/mode`, {
                method: 'PATCH',
                token,
                body: { mode },
              });
              loadTabData('iot');
            }}
          />

          <form
            onSubmit={handleRegisterIot}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold">
              {tr(lang, 'Register New ESP32 OLED & Speaker Hardware Unit', 'ಹೊಸ ESP32 OLED ಮತ್ತು ಸ್ಪೀಕರ್ ಸಾಧನ ನೋಂದಾಯಿಸಿ')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <select
                required
                value={newIot.officeId}
                onChange={(e) => setNewIot({ ...newIot, officeId: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">{t(lang, 'selectOffice')}</option>
                {(referenceData?.offices || []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {localizedName(lang, o)}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder={tr(lang, 'Device Name (e.g., Hall-2 OLED)', 'ಸಾಧನದ ಹೆಸರು (ಉದಾ., ಹಾಲ್-2 OLED)')}
                value={newIot.name}
                onChange={(e) => setNewIot({ ...newIot, name: e.target.value })}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder={tr(lang, 'Device Code (optional)', 'ಸಾಧನ ಕೋಡ್ (ಐಚ್ಛಿಕ)')}
                value={newIot.deviceCode}
                onChange={(e) => setNewIot({ ...newIot, deviceCode: e.target.value })}
                className="portal-input px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                className="portal-btn px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white cursor-pointer"
              >
                {tr(lang, 'Register & Issue API Key', 'ನೋಂದಾಯಿಸಿ ಮತ್ತು API ಕೀ ನೀಡಿ')}
              </button>
            </div>
            {createdIotKey && (
              <div className="portal-alert p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-mono break-all">
                {tr(lang, 'One-time ESP32 X-Device-Key', 'ಒಮ್ಮೆ ಮಾತ್ರ ಕಾಣುವ ESP32 ಕೀ')}:{' '}
                <strong>{createdIotKey}</strong>
              </div>
            )}
          </form>
        </div>
      )}

      {/* 11. SYSTEM SETTINGS, REMINDERS & AUDIT LOGS */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveSettings}
              className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
            >
              <h2 className="text-sm font-semibold">
                {tr(lang, 'Database-Backed Portal Configuration', 'ಡೇಟಾಬೇಸ್ ಆಧಾರಿತ ಪೋರ್ಟಲ್ ಸಂರಚನೆ')}
              </h2>
              {settingsList.map((s, idx) => (
                <div key={s.key} className="space-y-1">
                  <label className="block text-xs font-mono font-medium text-slate-700 dark:text-slate-300">
                    {s.key}
                  </label>
                  <p className="text-[11px] text-slate-500">{s.description}</p>
                  <input
                    type="text"
                    value={s.value}
                    onChange={(e) => {
                      const next = [...settingsList];
                      next[idx] = { ...s, value: e.target.value };
                      setSettingsList(next);
                    }}
                    className="portal-input w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ))}
              <button
                type="submit"
                className="portal-btn px-5 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white cursor-pointer"
              >
                {tr(lang, 'Save Configuration', 'ಸಂರಚನೆ ಉಳಿಸಿ')}
              </button>
            </form>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">
                    {tr(lang, 'SMS Gateway, TRAI DLT & Email Reminders', 'SMS ಗೇಟ್‌ವೇ, TRAI DLT ಮತ್ತು ಇಮೇಲ್ ಜ್ಞಾಪನೆ')}
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {tr(
                      lang,
                      'Server API keys stay protected in backend environment variables. Never simulated.',
                      'ಸರ್ವರ್ API ಕೀಗಳು ಬ್ಯಾಕೆಂಡ್ ಪರಿಸರದಲ್ಲಿ ಸುರಕ್ಷಿತವಾಗಿರುತ್ತವೆ. ನಕಲಿ ವಿತರಣೆ ಇಲ್ಲ.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('smart_ops_security')}
                  className="text-[11px] font-semibold text-[#1557B0] hover:underline cursor-pointer shrink-0"
                >
                  {tr(lang, 'SMS Logs & Retry →', 'SMS ಲಾಗ್‌ಗಳು →')}
                </button>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                <p className="flex items-center justify-between gap-2">
                  <span>{tr(lang, 'SMS Gateway API', 'SMS ಗೇಟ್‌ವೇ API')}</span>
                  <strong className={overview?.messagingConfig.smsConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                    {overview?.messagingConfig.smsConfigured
                      ? tr(
                          lang,
                          `Configured (${(overview.messagingConfig.smsProvider || 'Active').toUpperCase()})`,
                          `ಸಂರಚಿಸಲಾಗಿದೆ (${(overview.messagingConfig.smsProvider || 'ಸಕ್ರಿಯ').toUpperCase()})`
                        )
                      : tr(lang, 'Not Configured', 'ಸಂರಚಿಸಿಲ್ಲ')}
                  </strong>
                </p>
                <p className="flex items-center justify-between gap-2">
                  <span>{tr(lang, 'TRAI DLT Compliance', 'TRAI DLT ಅನುಸರಣೆ')}</span>
                  <strong className={overview?.messagingConfig.dltConfigured ? 'text-emerald-700' : 'text-slate-600'}>
                    {overview?.messagingConfig.dltConfigured
                      ? tr(lang, 'Sender & Template ID Set', 'ಸೆಂಡರ್ ಮತ್ತು ಟೆಂಪ್ಲೇಟ್ ಸಿದ್ಧ')
                      : tr(lang, 'Optional / Pending DLT IDs', 'DLT ಐಡಿಗಳು ಬಾಕಿ ಇವೆ')}
                  </strong>
                </p>
                <p className="flex items-center justify-between gap-2">
                  <span>{tr(lang, 'Carrier DLR Webhook', 'ಕ್ಯಾರಿಯರ್ DLR ವೆಬ್‌ಹುಕ್')}</span>
                  <strong className={overview?.messagingConfig.webhookSecretConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                    {overview?.messagingConfig.webhookSecretConfigured
                      ? tr(lang, 'Secured (/api/public/sms/dlr)', 'ಸುರಕ್ಷಿತ (/api/public/sms/dlr)')
                      : tr(lang, 'Set SMS_WEBHOOK_SECRET', 'SMS_WEBHOOK_SECRET ಹೊಂದಿಸಿ')}
                  </strong>
                </p>
                <p className="flex items-center justify-between gap-2">
                  <span>{tr(lang, 'Email Delivery', 'ಇಮೇಲ್ ವಿತರಣೆ')}</span>
                  <strong className={overview?.messagingConfig.smtpConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                    {overview?.messagingConfig.smtpConfigured
                      ? tr(lang, 'Active', 'ಸಕ್ರಿಯ')
                      : tr(lang, 'Unavailable', 'ಲಭ್ಯವಿಲ್ಲ')}
                  </strong>
                </p>
                {overview?.messagingConfig.missingRequirements &&
                  overview.messagingConfig.missingRequirements.length > 0 && (
                    <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700 text-[11px] text-amber-800 dark:text-amber-300 space-y-0.5">
                      <p className="font-semibold">
                        {tr(lang, 'Required Server Secrets to Enable Live Carrier SMS:', 'ಲೈವ್ SMS ಗಾಗಿ ಅಗತ್ಯವಿರುವ ಸರ್ವರ್ ರಹಸ್ಯಗಳು:')}
                      </p>
                      {overview.messagingConfig.missingRequirements.map((reqText, idx) => (
                        <p key={idx}>• {reqText}</p>
                      ))}
                    </div>
                  )}
              </div>

              {/* Non-Secret SMS Gateway & DLT Settings Form */}
              <form onSubmit={handleSaveSmsConfig} className="space-y-2.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {tr(lang, 'SMS Provider & TRAI DLT Metadata (Non-Secret)', 'SMS ಪೂರೈಕೆದಾರ ಮತ್ತು TRAI DLT ವಿವರಗಳು')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      {tr(lang, 'SMS Provider', 'SMS ಪೂರೈಕೆದಾರ')}
                    </label>
                    <select
                      value={smsConfigDraft.smsProvider}
                      onChange={(e) => setSmsConfigDraft((p) => ({ ...p, smsProvider: e.target.value }))}
                      className="portal-input w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{tr(lang, 'Auto-detect from Server Env', 'ಸ್ವಯಂ ಪತ್ತೆ')}</option>
                      <option value="fast2sms">{tr(lang, 'Fast2SMS (India DLT)', 'Fast2SMS (ಭಾರತ DLT)')}</option>
                      <option value="msg91">{tr(lang, 'MSG91 (India DLT)', 'MSG91 (ಭಾರತ DLT)')}</option>
                      <option value="twilio">{tr(lang, 'Twilio (Global/India)', 'Twilio (ಜಾಗತಿಕ/ಭಾರತ)')}</option>
                      <option value="generic">{tr(lang, 'Generic HTTP Gateway', 'ಸಾಮಾನ್ಯ HTTP ಗೇಟ್‌ವೇ')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      {tr(lang, 'Sender ID (6 chars)', 'ಸೆಂಡರ್ ಐಡಿ')}
                    </label>
                    <input
                      type="text"
                      maxLength={15}
                      value={smsConfigDraft.smsSenderId}
                      onChange={(e) => setSmsConfigDraft((p) => ({ ...p, smsSenderId: e.target.value.toUpperCase() }))}
                      placeholder="KMUNIC"
                      className="portal-input w-full px-2.5 py-1.5 text-xs font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      {tr(lang, 'TRAI DLT Entity ID', 'TRAI DLT ಎಂಟಿಟಿ ಐಡಿ')}
                    </label>
                    <input
                      type="text"
                      value={smsConfigDraft.dltEntityId}
                      onChange={(e) => setSmsConfigDraft((p) => ({ ...p, dltEntityId: e.target.value }))}
                      placeholder={tr(lang, 'Principal Entity ID', 'ಎಂಟಿಟಿ ಐಡಿ')}
                      className="portal-input w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      {tr(lang, 'Approved DLT Template ID', 'ಅನುಮೋದಿತ DLT ಟೆಂಪ್ಲೇಟ್ ಐಡಿ')}
                    </label>
                    <input
                      type="text"
                      value={smsConfigDraft.dltTemplateId}
                      onChange={(e) => setSmsConfigDraft((p) => ({ ...p, dltTemplateId: e.target.value }))}
                      placeholder={tr(lang, 'DLT Template / Flow ID', 'ಟೆಂಪ್ಲೇಟ್ ಐಡಿ')}
                      className="portal-input w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={smsConfigDraft.autoSendOnTokenCall}
                    onChange={(e) => setSmsConfigDraft((p) => ({ ...p, autoSendOnTokenCall: e.target.checked }))}
                    className="rounded border-slate-300 cursor-pointer"
                  />
                  <span>{tr(lang, 'Auto-send SMS when Municipal Officer calls next token', 'ಅಧಿಕಾರಿ ಮುಂದಿನ ಟೋಕನ್ ಕರೆದಾಗ ಸ್ವಯಂ SMS ಕಳುಹಿಸಿ')}</span>
                </label>
                <button
                  type="submit"
                  disabled={savingSmsConfig}
                  className="portal-btn px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white disabled:opacity-50 cursor-pointer"
                >
                  {savingSmsConfig
                    ? tr(lang, 'Saving SMS Settings...', 'ಉಳಿಸುತ್ತಿದೆ...')
                    : tr(lang, 'Save SMS Gateway Settings', 'SMS ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಉಳಿಸಿ')}
                </button>
              </form>

              {/* Real Test SMS Tool */}
              <form onSubmit={handleSendTestSms} className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {tr(lang, 'Send Test SMS (Real Gateway Check)', 'ಪರೀಕ್ಷಾ SMS ಕಳುಹಿಸಿ (ನೈಜ ಗೇಟ್‌ವೇ ಪರಿಶೀಲನೆ)')}
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="tel"
                    required
                    value={testSmsForm.mobile}
                    onChange={(e) => setTestSmsForm((p) => ({ ...p, mobile: e.target.value }))}
                    placeholder={tr(lang, '10-digit mobile (e.g., 9876543210)', '10 ಅಂಕಿಯ ಮೊಬೈಲ್')}
                    className="portal-input flex-1 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    disabled={sendingTestSms}
                    className="portal-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1557B0] hover:bg-[#0E438E] text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingTestSms ? tr(lang, 'Testing...', 'ಪರೀಕ್ಷಿಸಲಾಗುತ್ತಿದೆ...') : tr(lang, 'Send Test SMS', 'ಪರೀಕ್ಷಾ SMS')}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={testSmsForm.message}
                  onChange={(e) => setTestSmsForm((p) => ({ ...p, message: e.target.value }))}
                  placeholder={tr(lang, 'Optional custom test text (defaults to official token arrival format)', 'ಐಚ್ಛಿಕ ಪರೀಕ್ಷಾ ಸಂದೇಶ...')}
                  className="portal-input w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                {testSmsResult && (
                  <div
                    className={`p-2.5 rounded-lg border text-[11px] space-y-0.5 ${
                      testSmsResult.status === 'delivered'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : testSmsResult.status === 'submitted'
                          ? 'bg-blue-50 border-blue-200 text-blue-900'
                          : testSmsResult.status === 'failed'
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    <p className="font-bold">
                      {tr(lang, 'Status:', 'ಸ್ಥಿತಿ:')} {translateStatus(lang, testSmsResult.status)} · {testSmsResult.mobileMasked}
                      {testSmsResult.provider ? ` · ${testSmsResult.provider.toUpperCase()}` : ''}
                      {testSmsResult.requestId ? ` · ID: ${testSmsResult.requestId}` : ''}
                    </p>
                    <p>{testSmsResult.detail}</p>
                  </div>
                )}
              </form>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleTriggerReminders}
                  className="portal-btn inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'Run 1-Day-Before Reminder Check Now', '1 ದಿನ ಮುಂಚಿನ ಜ್ಞಾಪನೆ ಪರಿಶೀಲನೆ ನಡೆಸಿ')}</span>
                </button>
              </div>
            </div>
          </div>

          <AdminReminderManagementPanel
            lang={lang}
            token={token}
            onNotifyBanner={(msg) => setBanner(msg)}
          />

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
              {tr(lang, 'Security & Administrative Audit Logs (Latest 100)', 'ಭದ್ರತೆ ಮತ್ತು ಆಡಳಿತಾತ್ಮಕ ಆಡಿಟ್ ಲಾಗ್‌ಗಳು (ಇತ್ತೀಚಿನ 100)')}
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">{tr(lang, 'Timestamp', 'ಸಮಯ')}</th>
                  <th className="py-2.5 px-4">{tr(lang, 'Actor', 'ಬಳಕೆದಾರ')}</th>
                  <th className="py-2.5 px-4">{tr(lang, 'Action', 'ಕ್ರಿಯೆ')}</th>
                  <th className="py-2.5 px-4">{tr(lang, 'Entity', 'ಘಟಕ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {auditLogsList.map((row) => (
                  <tr key={row.log.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                      {new Date(row.log.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4">
                      {row.actorName || tr(lang, 'System', 'ವ್ಯವಸ್ಥೆ')} ({row.log.actorRole})
                    </td>
                    <td className="py-2.5 px-4 font-mono font-medium">{row.log.action}</td>
                    <td className="py-2.5 px-4 text-slate-500">{row.log.entityType}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'citizen_categories' && (
        <AdminCitizenCategoryPanel
          lang={lang}
          token={token}
          onNotifyBanner={(msg) => setBanner(msg)}
        />
      )}

      {(activeTab === 'smart_counters' ||
        activeTab === 'smart_governance' ||
        activeTab === 'smart_analytics' ||
        activeTab === 'smart_ops_security') && (
        <SmartAdminModules view={activeTab as SmartAdminView} />
      )}
      </React.Suspense>
    </AdminPortalShell>
  );
};
