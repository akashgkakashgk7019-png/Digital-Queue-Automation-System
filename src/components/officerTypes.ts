import type { IotDeviceInfo } from '../types/index.ts';

export interface OfficerQueueItem {
  id: number;
  tokenNumber: string;
  appointmentCode: string;
  reportingTime: string;
  status: string;
  counterNumber: string | null;
  assignedEmployeeId?: number | null;
  priorityApplied: boolean;
  priorityScore: number;
  calledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  citizen: { id: number; fullName: string; email: string; mobile: string | null };
  service: { id: number; nameEn: string; nameKn: string; estimatedMinutes: number };
  department: { id: number; nameEn: string };
}

export interface OfficerApplicationItem {
  id: number;
  applicationNumber: string;
  appointmentCode: string;
  appointmentDate: string;
  tokenNumber: string;
  tokenStatus?: string;
  serviceId?: number;
  serviceNameEn: string;
  serviceNameKn?: string;
  departmentId?: number;
  departmentCode?: string;
  departmentNameEn?: string;
  departmentNameKn?: string;
  assignedEmployeeId?: number | null;
  assignedEmployeeName?: string | null;
  status: string;
  priorityLevel?: 'normal' | 'second_priority' | 'first_priority' | string;
  rewardPointsUsed?: number;
  priorityApprovedBy?: number | null;
  priorityApprovedByName?: string | null;
  priorityApprovedRole?: string | null;
  priorityApprovedAt?: string | null;
  priorityReason?: string | null;
  citizenRewardPoints?: number;
  remarks: string | null;
  missingDocumentsNote: string | null;
  createdAt?: string;
  citizen: { id: number; fullName: string; email: string; mobile: string | null };
  documents: Array<{
    id: number;
    originalName: string;
    storedPath: string;
    verificationStatus: string;
    verifiedBy?: number | null;
    verifiedByName?: string | null;
    verifiedAt?: string | null;
    remarks?: string | null;
    fileAvailable?: boolean;
  }>;
}

export interface OfficerDepartmentServiceItem {
  id: number;
  departmentId: number;
  code: string;
  nameEn: string;
  nameKn: string;
  estimatedMinutes: number;
  feeInr: number;
  totalApplications: number;
  myAssignedApplications: number;
  pendingApplications: number;
}

export interface OfficerAssignedDepartmentPortfolio {
  departmentId: number;
  code: string;
  nameEn: string;
  nameKn: string;
  isPrimary: boolean;
  services: OfficerDepartmentServiceItem[];
  workload: {
    totalAssigned: number;
    pendingCount: number;
    inProgressCount: number;
    completedCount: number;
    activeWorkload: number;
    unassignedEligibleCount: number;
    totalDepartmentApplications: number;
  };
}

export interface OfficerDepartmentWorkloadItem {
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
}

export interface OfficerWorkloadSummary {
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
  unassignedDepartmentEligibleCount?: number;
  categoryBreakdown: Array<{
    serviceId: number;
    departmentId?: number;
    serviceNameEn: string;
    total: number;
    active?: number;
    pending?: number;
    inProgress?: number;
    completed: number;
  }>;
  departmentBreakdown?: OfficerDepartmentWorkloadItem[];
}

export interface OfficerAssignmentHistoryItem {
  id: number;
  applicationId: number;
  applicationNumber: string;
  serviceNameEn: string;
  serviceNameKn?: string;
  departmentNameEn?: string;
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

export interface OfficerDepartmentHistoryItem {
  id: number;
  departmentId: number;
  departmentNameEn: string;
  departmentCode: string;
  action: string;
  reason: string | null;
  actorUserId: number;
  createdAt: string;
}

export interface OfficerComplaintItem {
  id: number;
  trackingNumber: string;
  category: string;
  description: string;
  locationText: string;
  districtName: string;
  talukName: string;
  status: string;
  verificationRemarks: string | null;
  rewardPointsAwarded: number;
  rewardStatus?: 'pending' | 'eligible' | 'claimed' | 'not_eligible';
  eligibleRewardPoints?: number;
  createdAt?: string;
  citizen: { id: number; fullName: string; email: string; mobile: string | null };
  images: Array<{ id: number; storedPath: string; originalName: string; fileAvailable?: boolean }>;
}

export interface OfficerNotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface OfficerTrendPoint {
  label: string;
  appointments: number;
  served: number;
  date?: string;
}

export interface EmployeeOverviewData {
  today: string;
  employee: {
    id: number;
    fullName: string;
    employeeCode: string;
    designation: string;
    counterNumber: string;
    canApproveComplaints: boolean;
    canTransferTokens: boolean;
    workloadLimit?: number;
    assignedDepartmentIds?: number[];
  };
  office: { id: number; nameEn: string; nameKn: string; officeCode: string } | null;
  department: { id: number; nameEn: string; nameKn: string } | null;
  assignedDepartments?: OfficerAssignedDepartmentPortfolio[];
  departmentAssignmentHistory?: OfficerDepartmentHistoryItem[];
  stats: {
    todayAppointments: number;
    activeTokens: number;
    pendingApplications: number;
    completedServices: number;
    avgServiceMinutes: number;
    totalServiceMinutes?: number;
    serviceEfficiency?: number | null;
  };
  workloadSummary?: OfficerWorkloadSummary;
  assignmentHistory?: OfficerAssignmentHistoryItem[];
  serviceTrend?: {
    daily: OfficerTrendPoint[];
    hourly: OfficerTrendPoint[];
  };
  notifications?: OfficerNotificationItem[];
  unreadNotificationCount?: number;
  queue: OfficerQueueItem[];
  applications: OfficerApplicationItem[];
  rewardPriorityConfig?: {
    eligibilityThreshold: number;
    secondPriorityPoints: number;
    firstPriorityPoints: number;
  };
  complaints: OfficerComplaintItem[];
  iotDevices: IotDeviceInfo[];
  messagingConfig?: {
    smsConfigured: boolean;
    smtpConfigured: boolean;
    smsProvider?: string | null;
    configuredProvider?: string | null;
    smsSenderId?: string;
    dltEntityId?: string;
    dltTemplateId?: string;
    dltConfigured?: boolean;
    autoSendOnTokenCall?: boolean;
    missingRequirements?: string[];
  };
}

export interface OfficerQrResult {
  token: { tokenNumber: string; status: string; tokenDate: string };
  appointment: { appointmentCode: string; reportingTime: string };
  citizen: { fullName: string; mobile: string | null };
  service: { nameEn: string };
  office: { nameEn: string };
}

export interface OfficerCitizenRewardRow {
  complaintId: number | null;
  trackingNumber: string;
  citizenUserId: number;
  citizenCode: string;
  citizenName: string;
  citizenEmail: string;
  citizenMobile: string | null;
  availablePoints: number;
  category: string;
  categoryLabelEn: string;
  categoryLabelKn: string;
  departmentNameEn: string | null;
  departmentIds: number[];
  complaintStatus: string;
  approvalStatus: 'Approved' | 'Rejected' | 'In Progress' | 'Pending';
  rewardStatus: 'pending' | 'eligible' | 'claimed' | 'not_eligible';
  claimed: boolean;
  eligiblePoints: number;
  claimCode: string | null;
  claimDateTime: string | null;
  createdAt: string;
}

export interface OfficerRewardCatalogueItem {
  id: number;
  code: string;
  titleEn: string;
  titleKn: string;
  descriptionEn: string;
  descriptionKn: string;
  category: string;
  requiredPoints: number;
  validityDays?: number;
  participatingLocations?: string | null;
  termsAndConditions?: string | null;
  totalStockLimit: number | null;
  maxRedemptionsPerCitizen: number | null;
  redeemedCount: number;
  remainingStock: number | null;
  isActive: boolean;
  statusLabel: 'Active' | 'Inactive' | 'Out of Stock';
  officeRedemptionsCount: number;
}

export interface OfficerRedemptionHistoryRow {
  id: number;
  citizenUserId: number;
  citizenCode: string;
  citizenName: string;
  citizenEmail: string;
  rewardId: number;
  rewardCode: string;
  rewardTitleEn: string;
  rewardTitleKn: string;
  pointsDeducted: number;
  transactionId: string;
  status: string;
  usageStatus?: 'valid' | 'used' | 'expired' | 'cancelled';
  validUntil?: string | null;
  usedAt?: string | null;
  usedByName?: string | null;
  usedLocation?: string | null;
  createdAt: string;
}

export interface OfficerPriorityApplicationRow {
  applicationId: number;
  applicationNumber: string;
  citizenUserId: number;
  citizenCode: string;
  citizenName: string;
  serviceNameEn: string;
  departmentNameEn: string;
  priorityLevel: string;
  rewardPointsUsed: number;
  priorityApprovedAt: string | null;
  status: string;
}

export interface OfficerRewardTransactionRow {
  id: number;
  citizenUserId: number;
  citizenCode: string;
  citizenName: string;
  points: number;
  reason: string;
  transactionType: string;
  transactionStatus: string;
  referenceCode: string | null;
  complaintId: number | null;
  applicationId: number | null;
  redemptionId: number | null;
  createdAt: string;
}

export interface OfficerRewardsDashboardData {
  scope: {
    officeId: number;
    officeCode: string;
    officeNameEn: string;
    officeNameKn: string;
    assignedDepartments: Array<{
      departmentId: number;
      code: string;
      nameEn: string;
      nameKn: string;
      isPrimary: boolean;
    }>;
    readOnlyMonitoring: boolean;
    canVerifyRewardPasses?: boolean;
  };
  overview: {
    totalCitizensWithPoints: number;
    totalEligibleClaims: number;
    pendingClaims: number;
    successfullyClaimed: number;
    totalRewardPointsEarned: number;
    totalAvailablePoints: number;
    totalRedeemedPoints: number;
    scopedCitizensCount: number;
  };
  citizenRewardDetails: OfficerCitizenRewardRow[];
  catalogue: OfficerRewardCatalogueItem[];
  rewardClaimMonitoring: OfficerCitizenRewardRow[];
  redemptionHistory: OfficerRedemptionHistoryRow[];
  applicationPriority: {
    priorityConfig: {
      eligibilityThreshold: number;
      secondPriorityPoints: number;
      firstPriorityPoints: number;
    };
    priorityApplications: OfficerPriorityApplicationRow[];
    recentTransactions: OfficerRewardTransactionRow[];
  };
}

