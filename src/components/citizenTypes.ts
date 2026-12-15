export interface CitizenUploadedDoc {
  id: number;
  serviceDocumentId?: number | null;
  serviceDocumentNameEn?: string | null;
  serviceDocumentNameKn?: string | null;
  isMandatory?: boolean | null;
  originalName: string;
  storedPath: string;
  mimeType?: string;
  sizeBytes?: number;
  imageWidth?: number | null;
  imageHeight?: number | null;
  autoVerificationStatus?: string | null;
  autoVerificationReason?: string | null;
  verificationStatus: string;
  remarks?: string | null;
  createdAt?: string;
  fileAvailable?: boolean;
}

export interface DocUploadFeedbackItem {
  status: 'pending' | 'verified' | 'rejected' | 'duplicate_detected';
  message: string;
  fileName?: string;
}

export type DocUploadFeedbackMap = Record<number, DocUploadFeedbackItem>;

export interface CitizenAppointmentItem {
  id: number;
  appointmentCode: string;
  appointmentDate: string;
  reportingTime: string;
  status: string;
  priorityApplied: boolean;
  token: {
    id: number;
    tokenNumber: string;
    status: string;
    counterNumber: string | null;
    tokenDate: string;
  };
  application: {
    id: number;
    applicationNumber: string;
    status: string;
    priorityLevel?: 'normal' | 'second_priority' | 'first_priority' | string;
    rewardPointsUsed?: number;
    priorityApprovedBy?: number | null;
    priorityApprovedByName?: string | null;
    priorityApprovedRole?: string | null;
    priorityApprovedAt?: string | null;
    priorityReason?: string | null;
    remarks: string | null;
    missingDocumentsNote: string | null;
  } | null;
  office: { id: number; nameEn: string; nameKn: string; address: string };
  department: { id: number; nameEn: string; nameKn: string };
  service: { id: number; nameEn: string; nameKn: string; feeInr: number };
  uploadedDocuments: CitizenUploadedDoc[];
}

export interface CitizenDraftDoc {
  id: number;
  serviceDocumentId: number | null;
  serviceDocumentNameEn: string | null;
  serviceDocumentNameKn: string | null;
  isMandatory: boolean | null;
  originalName: string;
  mimeType: string;
  fileSize?: number;
  sizeBytes?: number;
  imageWidth?: number | null;
  imageHeight?: number | null;
  autoVerificationStatus?: string | null;
  autoVerificationReason?: string | null;
  verificationStatus: string;
  remarks?: string | null;
  createdAt: string;
  fileAvailable?: boolean;
}

export interface CitizenComplaintItem {
  id: number;
  trackingNumber: string;
  category: string;
  description: string;
  locationText: string;
  latitude: number | null;
  longitude: number | null;
  status: string;
  verificationRemarks: string | null;
  rewardPointsAwarded: number;
  rewardStatus?: 'pending' | 'eligible' | 'claimed' | 'not_eligible';
  eligibleRewardPoints?: number;
  districtName: string;
  talukName: string;
  createdAt: string;
  images: Array<{ id: number; storedPath: string; originalName: string; fileAvailable?: boolean }>;
}

export interface CitizenNotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  channel: string;
  deliveryStatus: string;
  deliveryDetail: string | null;
  providerName?: string | null;
  providerMessageId?: string | null;
  recipientMobileMasked?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface CitizenOverviewData {
  today: string;
  profile: {
    districtId: number | null;
    talukId: number | null;
    address: string | null;
    wardNumber: string | null;
    totalRewardPoints: number;
    smsConsent?: boolean;
    districtNameEn: string | null;
    districtNameKn: string | null;
    talukNameEn: string | null;
    talukNameKn: string | null;
  } | null;
  priorityThreshold: number;
  rewardPriorityConfig?: {
    eligibilityThreshold: number;
    secondPriorityPoints: number;
    firstPriorityPoints: number;
  };
  liveQueue: {
    tokenId: number;
    tokenNumber: string;
    status: string;
    officeId: number;
    officeNameEn: string;
    officeNameKn: string;
    departmentNameEn: string;
    serviceNameEn: string;
    currentlyServingToken: string | null;
    nextTokenNumber?: string | null;
    totalWaiting?: number;
    citizenPosition?: number | null;
    tokensAhead: number;
    estimatedWaitMinutes: number;
    hasSufficientWaitData?: boolean;
    assignedCounter: string | null;
    tokenDate: string;
    reportingTime: string;
    priorityApplied: boolean;
  } | null;
  appointments: CitizenAppointmentItem[];
  draftDocuments?: CitizenDraftDoc[];
  complaints: CitizenComplaintItem[];
  rewards: {
    totalPoints: number;
    earnedPoints?: number;
    redeemedPoints?: number;
    pendingRewardsCount?: number;
    eligibleRewardsCount?: number;
    verifiedComplaints: number;
    rejectedComplaints: number;
    priorityEligible: boolean;
    history: Array<{
      id: number;
      pointsDelta: number;
      reason: string;
      createdAt: string;
    }>;
  };
  notifications: CitizenNotificationItem[];
  reminderSummary?: {
    total: number;
    unread: number;
    today: number;
    upcoming: number;
    overdue: number;
    completed: number;
    history: number;
    activeBadge: number;
  };
  categorySummary?: {
    selectedCount: number;
    approvedCount: number;
    pendingCount: number;
    rejectedCount: number;
    effectivePriorityScore: number;
    primaryCategoryCode: string | null;
    primaryCategoryNameEn: string | null;
    primaryCategoryNameKn: string | null;
  };
}

export interface CitizenRewardWalletData {
  summary: {
    availablePoints: number;
    earnedPoints: number;
    redeemedPoints: number;
    pendingRewardsCount: number;
    pendingRewardsPoints: number;
    eligibleRewardsCount: number;
    eligibleRewardsPoints: number;
    claimedRewardsCount: number;
    notEligibleRewardsCount: number;
    priorityEligible: boolean;
    priorityThreshold: number;
    rewardPriorityConfig: {
      eligibilityThreshold: number;
      secondPriorityPoints: number;
      firstPriorityPoints: number;
    };
  };
  complaintRewards: Array<{
    complaintId: number;
    trackingNumber: string;
    category: string;
    locationText: string;
    complaintStatus: string;
    rewardStatus: 'pending' | 'eligible' | 'claimed' | 'not_eligible';
    eligiblePoints: number;
    claimedPoints: number;
    claimCode: string | null;
    claimedAt: string | null;
    verificationRemarks: string | null;
    createdAt: string;
  }>;
  catalog: Array<{
    id: number;
    code: string;
    titleEn: string;
    titleKn: string;
    descriptionEn: string;
    descriptionKn: string;
    category: string;
    requiredPoints: number;
    validityDays: number;
    participatingLocations: string | null;
    termsAndConditions: string | null;
    maxRedemptionsPerCitizen: number | null;
    totalStockLimit: number | null;
    redeemedCount: number;
    stockRemaining: number | null;
    isActive: boolean;
    statusLabel: 'Active' | 'Inactive' | 'Out of Stock';
    citizenRedeemedCount: number;
    canRedeem: boolean;
    ineligibilityReason: string | null;
  }>;
  redemptions: Array<{
    id: number;
    transactionId: string;
    verificationToken: string;
    citizenName: string;
    citizenCode: string;
    rewardId: number;
    rewardCode: string;
    rewardTitle: string;
    rewardDescription?: string;
    pointsDeducted: number;
    balanceBefore: number;
    balanceAfter: number;
    status: string;
    usageStatus: 'valid' | 'used' | 'expired' | 'cancelled';
    validUntil: string | null;
    usedAt: string | null;
    usedByName: string | null;
    usedLocation: string | null;
    participatingLocations: string | null;
    termsAndConditions: string | null;
    notes: string | null;
    createdAt: string;
  }>;
  transactions: Array<{
    id: number;
    description: string;
    pointsDelta: number;
    transactionType: string;
    status: string;
    complaintId: number | null;
    complaintTrackingNumber: string | null;
    applicationId: number | null;
    applicationNumber: string | null;
    redemptionId: number | null;
    referenceCode: string | null;
    createdAt: string;
  }>;
}
