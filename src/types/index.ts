export type UserRole = 'admin' | 'employee' | 'citizen';
export type LangCode = 'en' | 'kn';

export interface AuthUser {
  id: number;
  uid: string | null;
  role: UserRole;
  roleId: number;
  fullName: string;
  email: string;
  mobile: string | null;
  status: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  languagePref: string;
  adminProfile: {
    id: number;
    adminCode: string;
    officeId: number | null;
    departmentId: number | null;
    isSuperAdmin: boolean;
    approvalStatus: string;
  } | null;
  citizenProfile: {
    id: number;
    districtId: number | null;
    talukId: number | null;
    address: string | null;
    wardNumber: string | null;
    totalRewardPoints: number;
  } | null;
  employeeProfile: {
    id: number;
    employeeCode: string;
    officeId: number;
    departmentId: number;
    departmentIds?: number[];
    counterNumber: string;
    designation: string;
    canApproveComplaints: boolean;
    canTransferTokens: boolean;
    canVerifyRewardPasses?: boolean;
    approvalStatus: string;
    isActive: boolean;
  } | null;
}

export interface District {
  id: number;
  lgdCode: string;
  nameEn: string;
  nameKn: string;
  division: string;
  latitude: number;
  longitude: number;
}

export interface Taluk {
  id: number;
  districtId: number;
  lgdCode: string;
  nameEn: string;
  nameKn: string;
}

export interface MunicipalOffice {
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
  sourceUrl?: string | null;
  verificationStatus?: 'verified' | 'pending_verification' | 'needs_review' | string;
  verifiedAt?: string | null;
  reviewNotes?: string | null;
  locationVerificationStatus?: 'verified' | 'pending_verification' | 'needs_review' | string;
  locationVerifiedAt?: string | null;
  locationVerifiedBy?: number | null;
  locationSourceUrl?: string | null;
  locationVerificationNotes?: string | null;
  dailyCapacity: number;
  isDemoData: boolean;
  isActive: boolean;
}

export interface Department {
  id: number;
  code: string;
  nameEn: string;
  nameKn: string;
  description: string;
  isActive: boolean;
}

export interface ServiceDocument {
  id: number;
  serviceId: number;
  documentNameEn: string;
  documentNameKn: string;
  isMandatory: boolean;
  notes: string | null;
}

export interface MunicipalService {
  id: number;
  departmentId: number;
  code: string;
  nameEn: string;
  nameKn: string;
  descriptionEn: string;
  descriptionKn: string;
  feeInr: number;
  feeNote: string;
  estimatedMinutes: number;
  priorityAllowed: boolean;
  isActive: boolean;
  isDemoData: boolean;
  documents: ServiceDocument[];
}

export interface OfficeHoliday {
  id: number;
  officeId: number | null;
  holidayDate: string;
  title: string;
  titleKn?: string | null;
  descriptionEn?: string | null;
  descriptionKn?: string | null;
  isStatewide: boolean;
  isOfficeClosed?: boolean;
  officeNameEn?: string | null;
  officeNameKn?: string | null;
}

export interface ReferenceData {
  districts: District[];
  taluks: Taluk[];
  offices: MunicipalOffice[];
  departments: Department[];
  services: MunicipalService[];
  holidays: OfficeHoliday[];
  datasetAttribution: {
    source: string;
    lastUpdated: string;
    demoNotice: string;
  };
  rules: {
    priorityRewardThreshold: number;
    rewardPointsPerComplaint: number;
    enforceHolidayRestrictions: boolean;
  };
}

export interface AppointmentSlotInfo {
  id: number;
  officeId: number;
  slotLabel: string;
  startTime: string;
  endTime: string;
  maxCapacity: number;
  bookedCount: number;
  available: number;
  isFull: boolean;
}

export interface IotDeviceInfo {
  id: number;
  deviceCode: string;
  officeId?: number;
  officeName?: string;
  name: string;
  mode: 'simulation' | 'hardware';
  status: 'online' | 'offline' | 'simulated';
  lastTokenDisplayed: string | null;
  lastCounterDisplayed: string | null;
  lastAnnouncementText: string | null;
  lastHeartbeatAt: string | null;
  firmwareVersion?: string;
}

export interface TokenCallEvent {
  officeId: number;
  tokenId?: number;
  tokenNumber: string;
  displayText?: string;
  counterNumber: string;
  departmentNameEn?: string;
  departmentNameKn?: string;
  serviceNameEn?: string;
  serviceNameKn?: string;
  isRecall?: boolean;
  isTest?: boolean;
  active?: boolean;
  shouldAnnounce?: boolean;
  autoCalledAfterComplete?: boolean;
  announcementEn: string;
  announcementKn: string;
  calledAt?: string;
}
