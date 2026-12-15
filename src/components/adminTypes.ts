export interface AdminNotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface AdminIotDeviceSummary {
  id: number;
  deviceCode: string;
  name: string;
  officeId: number;
  mode: string;
  status: string;
  lastTokenDisplayed: string | null;
  lastCounterDisplayed: string | null;
  lastHeartbeatAt: string | null;
  officeName: string | null;
}

export interface AdminAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  targetTab: string;
  count: number;
}

export interface AdminOfficePerformanceItem {
  officeId: number;
  officeCode: string;
  officeName: string;
  dailyCapacity: number;
  totalTokens: number;
  completedTokens: number;
  activeTokens: number;
  todayTokens: number;
  completionRate: number;
}

export interface AdminDepartmentPerformanceItem {
  departmentId: number;
  label: string;
  total: number;
  completed: number;
  active: number;
  completionRate: number;
}

export interface AdminRecentActivityItem {
  id: number;
  action: string;
  entityType: string;
  actorRole: string;
  createdAt: string;
  actorName: string | null;
}

export interface AdminRecentTransactionItem {
  id: number;
  fromStatus: string | null;
  toStatus: string;
  counterNumber: string | null;
  notes: string | null;
  createdAt: string;
  tokenNumber: string;
  officeName: string;
}

export interface AdminOverviewResponse {
  today: string;
  generatedAt?: string;
  stats: {
    totalCitizens: number;
    totalEmployees: number;
    totalMunicipalOffices: number;
    totalDepartments: number;
    availableServices: number;
    todayAppointments: number;
    activeTokens: number;
    pendingApplications: number;
    completedApplications: number;
    pendingComplaints: number;
  };
  deltas?: {
    citizensToday: number;
    employeesToday: number;
    activeOffices: number;
    activeDepartments: number;
    pendingOfficerApprovals: number;
    servingNow: number;
    pendingAppsToday: number;
    completedAppsToday: number;
    pendingComplaintsToday: number;
  };
  charts: {
    trendDays?: number;
    dailyTrend: Array<{ date: string; count: number; completed?: number }>;
    byDepartment: Array<{ label: string; count: number }>;
    complaintsByCategory: Array<{ categoryKey?: string; label: string; count: number }>;
  };
  iotStatus?: {
    totalDevices: number;
    onlineCount: number;
    simulatedCount: number;
    offlineCount: number;
    lastSyncAt: string | null;
    activeServingCount: number;
    activeCountersCount: number;
    devices: AdminIotDeviceSummary[];
  };
  officePerformance?: AdminOfficePerformanceItem[];
  departmentPerformance?: AdminDepartmentPerformanceItem[];
  recentActivities?: AdminRecentActivityItem[];
  recentTransactions?: AdminRecentTransactionItem[];
  alerts?: AdminAlertItem[];
  adminNotifications?: AdminNotificationItem[];
  unreadNotificationCount?: number;
  messagingConfig: {
    smtpConfigured: boolean;
    smtpHost: string | null;
    smsConfigured: boolean;
    smsProvider?: string | null;
    configuredProvider?: string | null;
    smsSenderId?: string;
    dltEntityId?: string;
    dltTemplateId?: string;
    smsTemplateConfigured?: boolean;
    dltConfigured?: boolean;
    autoSendOnTokenCall?: boolean;
    webhookSecretConfigured?: boolean;
    fast2SmsRoute?: string;
    missingRequirements?: string[];
  };
}

export interface AssignedDepartmentInfo {
  departmentId: number;
  code: string;
  nameEn: string;
  nameKn: string;
  isPrimary: boolean;
}

export interface OfficerCategoryCount {
  serviceId: number;
  departmentId?: number;
  serviceNameEn: string;
  total: number;
  active?: number;
  pending?: number;
  inProgress?: number;
  completed: number;
}

export interface OfficerDepartmentWorkload {
  departmentId: number;
  departmentCode: string;
  departmentNameEn: string;
  departmentNameKn: string;
  isPrimary: boolean;
  totalAssigned: number;
  pendingCount: number;
  inProgressCount: number;
  completedCount: number;
  activeWorkload: number;
  categoryBreakdown: OfficerCategoryCount[];
}

export interface OfficerWorkloadMetrics {
  employeeUserId?: number;
  totalAssigned: number;
  pendingCount: number;
  inProgressCount: number;
  completedCount: number;
  activeWorkload: number;
  workloadLimit: number;
  remainingCapacity: number;
  utilizationPct: number;
  isOverCapacity: boolean;
  categoryBreakdown: OfficerCategoryCount[];
  departmentBreakdown?: OfficerDepartmentWorkload[];
}

export interface AssignmentOfficerRow extends OfficerWorkloadMetrics {
  userId: number;
  fullName: string;
  email: string;
  mobile: string | null;
  employeeCode: string;
  designation: string;
  counterNumber: string;
  officeId: number;
  officeNameEn: string;
  districtId: number;
  districtNameEn: string;
  departmentId: number;
  departmentNameEn: string;
  assignedDepartments?: AssignedDepartmentInfo[];
  userStatus: string;
  approvalStatus: string;
  isActive: boolean;
  isEligibleOfficer: boolean;
}

export interface DepartmentAssignmentHistoryRow {
  id: number;
  employeeUserId: number;
  employeeCode?: string;
  officerName: string;
  officeId: number;
  officeNameEn: string;
  departmentId: number;
  departmentCode: string;
  departmentNameEn: string;
  action: 'assigned' | 'removed' | 'set_primary' | string;
  actorUserId: number;
  actorName: string;
  reason: string | null;
  createdAt: string;
}

export interface AssignmentApplicationRow {
  id: number;
  applicationNumber: string;
  appointmentId: number;
  appointmentCode: string;
  appointmentDate: string;
  reportingTime: string;
  tokenNumber: string;
  tokenStatus: string;
  status: string;
  remarks: string | null;
  createdAt: string;
  updatedAt: string;
  officeId: number;
  officeNameEn: string;
  officeNameKn: string;
  districtId: number;
  districtNameEn: string;
  talukNameEn: string;
  departmentId: number;
  departmentNameEn: string;
  departmentNameKn: string;
  serviceId: number;
  serviceNameEn: string;
  serviceNameKn: string;
  assignedEmployeeId: number | null;
  assignedEmployeeName: string | null;
  assignedEmployeeCode: string | null;
  citizen: {
    id: number;
    fullName: string;
    email: string;
    mobile: string | null;
  };
  documentCount: number;
  isEligibleForAssignment: boolean;
  isCompletedOrClosed: boolean;
}

export interface AssignmentHistoryRow {
  id: number;
  applicationId: number;
  applicationNumber: string;
  officeId: number;
  officeNameEn: string;
  departmentId: number;
  departmentNameEn: string;
  serviceId: number;
  serviceNameEn: string;
  fromEmployeeId: number | null;
  fromEmployeeName: string | null;
  toEmployeeId: number;
  toEmployeeName: string;
  assignedByUserId: number;
  assignedByName: string;
  assignmentMode: string;
  isAdminOverride: boolean;
  reason: string | null;
  createdAt: string;
}

export interface AdminApplicationAssignmentResponse {
  summary: {
    totalApplications: number;
    unassignedEligible: number;
    assignedEligible: number;
    pendingCount: number;
    inProgressCount: number;
    completedCount: number;
    eligibleOfficers: number;
    totalRemainingCapacity: number;
  };
  officers: AssignmentOfficerRow[];
  applications: AssignmentApplicationRow[];
  history: AssignmentHistoryRow[];
  availableServices: Array<{
    id: number;
    departmentId: number;
    nameEn: string;
    nameKn: string;
  }>;
}


