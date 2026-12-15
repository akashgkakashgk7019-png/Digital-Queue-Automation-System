import type { LangCode } from '../types/index.ts';
import { stripDemoText } from '../lib/api.ts';

const dict = {
  en: {
    govHeader: 'Government of Karnataka · Directorate of Municipal Administration',
    portalTitle: 'Digital Queue Automation System',
    portalSubtitle: 'Smart Municipal Corporation Citizen Service & Civic Redressal Portal',
    signIn: 'Sign In',
    register: 'Register',
    registerCitizen: 'Citizen Registration',
    registerEmployee: 'Municipal Officer Registration',
    registerAdmin: 'Admin Registration',
    resetPassword: 'Reset Password',
    initialSetup: 'Initial Admin Setup',
    emailOrMobile: 'Email or Mobile Number',
    adminEmailOrId: 'Admin Email or Admin ID',
    employeeEmailOrId: 'Officer Email or Officer ID',
    password: 'Password',
    confirmPassword: 'Confirm Password',
    rememberMe: 'Remember my ID / email on this device',
    forgotPassword: 'Forgot Password?',
    signInButton: 'Sign In to Portal',
    signInAsCitizen: 'Sign In as Citizen',
    signInAsEmployee: 'Sign In as Municipal Officer',
    signInAsAdmin: 'Sign In as Administrator',
    createCitizenAccount: 'Create Citizen Account',
    submitEmployeeReg: 'Submit Municipal Officer Registration',
    submitAdminReg: 'Submit Admin Registration',
    logout: 'Sign Out',
    liveHallDisplay: 'Waiting-Hall Display',
    tokenKiosk: 'Get Token at Office',
    helpdeskTitle: 'Municipal Helpline & Support',
    helpdeskText: 'Toll-Free: 1800-425-0000 · Mon–Sat 10:00 AM to 5:30 PM',
    demoDataTag: '',
    // Roles
    roleAdmin: 'Administrator',
    roleCitizen: 'Citizen',
    roleEmployee: 'Municipal Officer',
    selectRoleLogin: 'Select Account Role',
    selectRoleRegister: 'Select Registration Type',
    // Common Form Fields
    fullName: 'Full Name',
    adminId: 'Official Admin ID',
    employeeId: 'Official Officer ID',
    emailAddress: 'Email Address',
    officialEmail: 'Official Email Address',
    mobileNumber: 'Mobile Number (10 digits)',
    district: 'District',
    taluk: 'Taluk',
    department: 'Department',
    municipalOffice: 'Assigned Municipal Office',
    assignedCounter: 'Assigned Counter',
    designation: 'Designation',
    wardNo: 'Ward No.',
    residentialAddress: 'Residential Address',
    selectDistrict: 'Select district',
    selectTaluk: 'Select taluk',
    selectDepartment: 'Select department',
    selectOffice: 'Select municipal office',
    approvalNoticeEmployee:
      'Municipal Officer accounts work under Admin supervision and require verification and approval by the Municipal Administrator before portal access is activated.',
    // Citizen Navigation
    navOverview: 'Overview',
    navBookService: 'Book Service Token',
    navLiveQueue: 'Real-Time Queue',
    navComplaints: 'Civic Reporting',
    navRewards: 'Reward Points',
    navNotifications: 'Notifications',
    navOfficeMap: 'Office Locator',
    navSmartTools: 'Timeline, Feedback & Docs',
    // Employee Navigation
    navQueueDesk: 'Counter Queue Desk',
    navApplications: 'Application Verification',
    navComplaintVerify: 'Complaint Verification',
    navEmpReports: 'Daily Reports',
    navIotMonitor: 'ESP32 OLED & Speaker',
    navSmartDesk: 'Timeline, Counters & Docs',
    // Admin Navigation
    navAdminOverview: 'Overview & Live Stats',
    navCitizens: 'Citizens',
    navEmployees: 'Officers & Admins',
    navOffices: 'Municipal Offices',
    navDepartments: 'Departments',
    navServices: 'Services & Checklists',
    navTokens: 'Token Management',
    navAdminComplaints: 'Civic Complaints',
    navReports: 'Reports & Analytics',
    navIotDevices: 'ESP32 IoT Hardware',
    navSettings: 'Settings & Audit Logs',
    navSmartGov: 'Smart Gov Hub',
    // Actions
    callNextToken: 'Call Next Token',
    recallToken: 'Recall Token',
    startService: 'Start Service',
    completeService: 'Complete Service',
    skipToken: 'Skip Token',
    transferToken: 'Transfer Token',
    printReceipt: 'Print / PDF Receipt',
    exportPdf: 'Export PDF',
    exportExcel: 'Export Excel',
    refresh: 'Refresh',
    save: 'Save',
    cancel: 'Cancel',
    submit: 'Submit',
    approve: 'Approve',
    reject: 'Reject',
    activate: 'Activate',
    deactivate: 'Deactivate',
    suspend: 'Suspend',
    close: 'Close',
    search: 'Search',
    backToLogin: 'Back to Sign In',
    noData: 'No Data',
    loading: 'Loading...',
    liveConnected: 'Live',
    reconnecting: 'Reconnecting',
    switchToLight: 'Switch to light mode',
    switchToDark: 'Switch to dark mode',
    toggleMenu: 'Toggle Menu',
  },
  kn: {
    govHeader: 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ · ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ',
    portalTitle: 'ಡಿಜಿಟಲ್ ಕ್ಯೂ ಆಟೋಮೇಷನ್ ವ್ಯವಸ್ಥೆ',
    portalSubtitle: 'ನಗರ ಪಾಲಿಕೆ ಸ್ಮಾರ್ಟ್ ನಾಗರಿಕ ಸೇವೆ ಮತ್ತು ಕುಂದುಕೊರತೆ ಪೋರ್ಟಲ್',
    signIn: 'ಲಾಗಿನ್ ಮಾಡಿ',
    register: 'ನೋಂದಣಿ',
    registerCitizen: 'ನಾಗರಿಕ ನೋಂದಣಿ',
    registerEmployee: 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನೋಂದಣಿ',
    registerAdmin: 'ಆಡಳಿತಾಧಿಕಾರಿ ನೋಂದಣಿ',
    resetPassword: 'ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸಿ',
    initialSetup: 'ಪ್ರಾರಂಭಿಕ ಆಡಳಿತ ಸೆಟಪ್',
    emailOrMobile: 'ಇಮೇಲ್ ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    adminEmailOrId: 'ಆಡಳಿತಾಧಿಕಾರಿ ಇಮೇಲ್ ಅಥವಾ ಐಡಿ',
    employeeEmailOrId: 'ಅಧಿಕಾರಿ ಇಮೇಲ್ ಅಥವಾ ಅಧಿಕಾರಿ ಐಡಿ',
    password: 'ಪಾಸ್‌ವರ್ಡ್',
    confirmPassword: 'ಪಾಸ್‌ವರ್ಡ್ ದೃಢೀಕರಿಸಿ',
    rememberMe: 'ಈ ಸಾಧನದಲ್ಲಿ ನನ್ನ ಐಡಿ / ಇಮೇಲ್ ನೆನಪಿಡಿ',
    forgotPassword: 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?',
    signInButton: 'ಪೋರ್ಟಲ್‌ಗೆ ಲಾಗಿನ್ ಮಾಡಿ',
    signInAsCitizen: 'ನಾಗರಿಕರಾಗಿ ಲಾಗಿನ್ ಮಾಡಿ',
    signInAsEmployee: 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಯಾಗಿ ಲಾಗಿನ್ ಮಾಡಿ',
    signInAsAdmin: 'ಆಡಳಿತಾಧಿಕಾರಿಯಾಗಿ ಲಾಗಿನ್ ಮಾಡಿ',
    createCitizenAccount: 'ನಾಗರಿಕ ಖಾತೆ ರಚಿಸಿ',
    submitEmployeeReg: 'ಅಧಿಕಾರಿ ನೋಂದಣಿ ಸಲ್ಲಿಸಿ',
    submitAdminReg: 'ಆಡಳಿತಾಧಿಕಾರಿ ನೋಂದಣಿ ಸಲ್ಲಿಸಿ',
    logout: 'ಲಾಗ್ ಔಟ್',
    liveHallDisplay: 'ಲೈವ್ ಟೋಕನ್ ಪರದೆ',
    tokenKiosk: 'ಕಚೇರಿಯಲ್ಲಿ ಟೋಕನ್ ಪಡೆಯಿರಿ',
    helpdeskTitle: 'ನಗರ ಪಾಲಿಕೆ ಸಹಾಯವಾಣಿ',
    helpdeskText: 'ಸಹಾಯವಾಣಿ: 1800-425-0000 · ಸೋಮ–ಶನಿ ಬೆಳಿಗ್ಗೆ 10:00 ರಿಂದ ಸಂಜೆ 5:30',
    demoDataTag: '',
    // Roles
    roleAdmin: 'ಆಡಳಿತಾಧಿಕಾರಿ',
    roleCitizen: 'ನಾಗರಿಕರು',
    roleEmployee: 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ',
    selectRoleLogin: 'ಖಾತೆಯ ಪಾತ್ರ ಆಯ್ಕೆಮಾಡಿ',
    selectRoleRegister: 'ನೋಂದಣಿ ವಿಧ ಆಯ್ಕೆಮಾಡಿ',
    // Common Form Fields
    fullName: 'ಪೂರ್ಣ ಹೆಸರು',
    adminId: 'ಅಧಿಕೃತ ಆಡಳಿತಾಧಿಕಾರಿ ಐಡಿ',
    employeeId: 'ಅಧಿಕೃತ ಅಧಿಕಾರಿ ಐಡಿ',
    emailAddress: 'ಇಮೇಲ್ ವಿಳಾಸ',
    officialEmail: 'ಅಧಿಕೃತ ಇಮೇಲ್ ವಿಳಾಸ',
    mobileNumber: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (10 ಅಂಕಿಗಳು)',
    district: 'ಜಿಲ್ಲೆ',
    taluk: 'ತಾಲೂಕು',
    department: 'ಇಲಾಖೆ',
    municipalOffice: 'ನಿಯೋಜಿತ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ',
    assignedCounter: 'ನಿಯೋಜಿತ ಕೌಂಟರ್',
    designation: 'ಹುದ್ದೆ',
    wardNo: 'ವಾರ್ಡ್ ಸಂಖ್ಯೆ',
    residentialAddress: 'ವಾಸದ ವಿಳಾಸ',
    selectDistrict: 'ಜಿಲ್ಲೆ ಆಯ್ಕೆಮಾಡಿ',
    selectTaluk: 'ತಾಲೂಕು ಆಯ್ಕೆಮಾಡಿ',
    selectDepartment: 'ಇಲಾಖೆ ಆಯ್ಕೆಮಾಡಿ',
    selectOffice: 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಆಯ್ಕೆಮಾಡಿ',
    approvalNoticeEmployee:
      'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಲು ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತಾಧಿಕಾರಿಯ ಪರಿಶೀಲನೆ ಮತ್ತು ಅನುಮೋದನೆ ಅಗತ್ಯ.',
    // Citizen Navigation
    navOverview: 'ಮುಖಪುಟ',
    navBookService: 'ಸೇವಾ ಟೋಕನ್ ಬುಕಿಂಗ್',
    navLiveQueue: 'ಲೈವ್ ಕ್ಯೂ ಟ್ರ್ಯಾಕಿಂಗ್',
    navComplaints: 'ನಾಗರಿಕ ದೂರು ದಾಖಲು',
    navRewards: 'ಬಹುಮಾನ ಅಂಕಗಳು',
    navNotifications: 'ಸೂಚನೆಗಳು',
    navOfficeMap: 'ಕಚೇರಿ ನಕ್ಷೆ',
    navSmartTools: 'ಟೈಮ್‌ಲೈನ್, ಪ್ರತಿಕ್ರಿಯೆ ಮತ್ತು ದಾಖಲೆಗಳು',
    // Employee Navigation
    navQueueDesk: 'ಕೌಂಟರ್ ಕ್ಯೂ ನಿರ್ವಹಣೆ',
    navApplications: 'ಅರ್ಜಿ ಪರಿಶೀಲನೆ',
    navComplaintVerify: 'ದೂರು ಪರಿಶೀಲನೆ',
    navEmpReports: 'ದೈನಂದಿನ ವರದಿಗಳು',
    navIotMonitor: 'ESP32 OLED ಮತ್ತು ಸ್ಪೀಕರ್',
    navSmartDesk: 'ಟೈಮ್‌ಲೈನ್, ಕೌಂಟರ್ ಮತ್ತು ದಾಖಲೆಗಳು',
    // Admin Navigation
    navAdminOverview: 'ಮುಖ್ಯ ಅವಲೋಕನ',
    navCitizens: 'ನಾಗರಿಕರು',
    navEmployees: 'ಅಧಿಕಾರಿಗಳು ಮತ್ತು ಆಡಳಿತಾಧಿಕಾರಿಗಳು',
    navOffices: 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳು',
    navDepartments: 'ಇಲಾಖೆಗಳು',
    navServices: 'ಸೇವೆಗಳು ಮತ್ತು ದಾಖಲೆಗಳು',
    navTokens: 'ಟೋಕನ್ ನಿರ್ವಹಣೆ',
    navAdminComplaints: 'ನಾಗರಿಕ ದೂರುಗಳು',
    navReports: 'ವರದಿಗಳು ಮತ್ತು ವಿಶ್ಲೇಷಣೆ',
    navIotDevices: 'ESP32 IoT ಸಾಧನಗಳು',
    navSettings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಮತ್ತು ಲಾಗ್',
    navSmartGov: 'ಸ್ಮಾರ್ಟ್ ಆಡಳಿತ ಕೇಂದ್ರ',
    // Actions
    callNextToken: 'ಮುಂದಿನ ಟೋಕನ್ ಕರೆಯಿರಿ',
    recallToken: 'ಮರು ಕರೆ ಮಾಡಿ',
    startService: 'ಸೇವೆ ಪ್ರಾರಂಭಿಸಿ',
    completeService: 'ಸೇವೆ ಪೂರ್ಣಗೊಳಿಸಿ',
    skipToken: 'ಟೋಕನ್ ಬಿಟ್ಟುಬಿಡಿ',
    transferToken: 'ಟೋಕನ್ ವರ್ಗಾಯಿಸಿ',
    printReceipt: 'ರಶೀದಿ ಮುದ್ರಿಸಿ / PDF',
    exportPdf: 'PDF ಡೌನ್‌ಲೋಡ್',
    exportExcel: 'Excel ಡೌನ್‌ಲೋಡ್',
    refresh: 'ನವೀಕರಿಸಿ',
    save: 'ಉಳಿಸಿ',
    cancel: 'ರದ್ದುಮಾಡಿ',
    submit: 'ಸಲ್ಲಿಸಿ',
    approve: 'ಅನುಮೋದಿಸಿ',
    reject: 'ತಿರಸ್ಕರಿಸಿ',
    activate: 'ಸಕ್ರಿಯಗೊಳಿಸಿ',
    deactivate: 'ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿ',
    suspend: 'ಅಮಾನತುಗೊಳಿಸಿ',
    close: 'ಮುಚ್ಚಿ',
    search: 'ಹುಡುಕಿ',
    backToLogin: 'ಲಾಗಿನ್‌ಗೆ ಹಿಂತಿರುಗಿ',
    noData: 'ಡೇಟಾ ಇಲ್ಲ',
    loading: 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
    liveConnected: 'ಲೈವ್',
    reconnecting: 'ಮರುಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ',
    switchToLight: 'ಬೆಳಕಿನ ಮೋಡ್‌ಗೆ ಬದಲಾಯಿಸಿ',
    switchToDark: 'ಕತ್ತಲೆ ಮೋಡ್‌ಗೆ ಬದಲಾಯಿಸಿ',
    toggleMenu: 'ಮೆನು ತೆರೆಯಿರಿ',
  },
} as const;

export type TranslationKey = keyof typeof dict.en;

export function t(lang: LangCode, key: TranslationKey): string {
  return dict[lang][key] || dict.en[key];
}

/**
 * Concise bilingual helper for inline UI strings so every UI element stays
 * strictly in the active language (zero mixed Kannada/English text).
 */
export function tr(lang: LangCode, en: string, kn: string): string {
  return lang === 'kn' ? kn : en;
}

/**
 * Return strictly localized entity name (District / Taluk / Office / Department / Service).
 * Never concatenates English and Kannada together in a single label.
 */
export function localizedName(
  lang: LangCode,
  entity: { nameEn: string; nameKn?: string | null }
): string {
  if (lang === 'kn' && entity.nameKn && entity.nameKn.trim()) {
    return stripDemoText(entity.nameKn);
  }
  return stripDemoText(entity.nameEn);
}

const STATUS_MAP_EN: Record<string, string> = {
  active: 'Active',
  inactive: 'Inactive',
  suspended: 'Suspended',
  pending: 'Pending',
  pending_approval: 'Pending Approval',
  approved: 'Approved',
  rejected: 'Rejected',
  booked: 'Booked',
  confirmed: 'Confirmed',
  waiting: 'Waiting',
  next: 'Next',
  called: 'Called',
  recalled: 'Recalled',
  serving: 'Serving',
  completed: 'Completed',
  missed: 'Missed',
  skipped: 'Skipped',
  cancelled: 'Cancelled',
  transferred: 'Transferred',
  submitted: 'Submitted',
  under_review: 'Under Review',
  missing_documents: 'Missing Documents',
  assigned: 'Assigned',
  in_progress: 'In Progress',
  verified_approved: 'Verified & Approved',
  resolved: 'Resolved',
  online: 'Online',
  offline: 'Offline',
  simulated: 'Simulated',
  simulation: 'Simulation',
  hardware: 'Hardware',
  paused: 'Paused',
  closed: 'Closed',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
  overdue: 'Overdue',
  on_track: 'On Track',
  escalated: 'Escalated',
  verified: 'Verified',
  duplicate_detected: 'Duplicate Detected',
  delivered: 'Delivered',
  failed: 'Failed',
  not_configured: 'Not Configured',
  opted_out: 'Opted Out',
  eligible: 'Eligible to Claim',
  eligible_to_claim: 'Eligible to Claim',
  claimed: 'Claimed',
  not_eligible: 'Not Eligible',
  redeemed: 'Redeemed',
  used: 'Used',
  expired: 'Expired',
  revoked: 'Revoked',
  refunded: 'Refunded',
  sent: 'Sent',
  queued: 'Queued',
  open: 'Open',
  valid: 'Valid',
  invalid: 'Invalid',
  available: 'Available',
  out_of_stock: 'Out of Stock',
  low_stock: 'Low Stock',
  limit_reached: 'Limit Reached',
};

const STATUS_MAP_KN: Record<string, string> = {
  active: 'ಸಕ್ರಿಯ',
  inactive: 'ನಿಷ್ಕ್ರಿಯ',
  suspended: 'ಅಮಾನತು',
  pending: 'ಬಾಕಿ ಇದೆ',
  pending_approval: 'ಅನುಮೋದನೆಗೆ ಬಾಕಿ',
  approved: 'ಅನುಮೋದಿಸಲಾಗಿದೆ',
  rejected: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ',
  booked: 'ಬುಕ್ ಆಗಿದೆ',
  confirmed: 'ದೃಢೀಕರಿಸಲಾಗಿದೆ',
  waiting: 'ಕಾಯುತ್ತಿದೆ',
  next: 'ಮುಂದಿನದು',
  called: 'ಕರೆಯಲಾಗಿದೆ',
  recalled: 'ಮರುಕರೆಯಲಾಗಿದೆ',
  serving: 'ಸೇವೆಯಲ್ಲಿದೆ',
  completed: 'ಪೂರ್ಣಗೊಂಡಿದೆ',
  missed: 'ತಪ್ಪಿದ ಟೋಕನ್',
  skipped: 'ಬಿಟ್ಟುಬಿಡಲಾಗಿದೆ',
  cancelled: 'ರದ್ದುಗೊಂಡಿದೆ',
  transferred: 'ವರ್ಗಾವಣೆಗೊಂಡಿದೆ',
  submitted: 'ಸಲ್ಲಿಸಲಾಗಿದೆ',
  under_review: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ',
  missing_documents: 'ದಾಖಲೆಗಳು ಕೊರತೆಯಿವೆ',
  assigned: 'ನಿಯೋಜಿಸಲಾಗಿದೆ',
  in_progress: 'ಪ್ರಗತಿಯಲ್ಲಿದೆ',
  verified_approved: 'ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸಲಾಗಿದೆ',
  resolved: 'ಪರಿಹರಿಸಲಾಗಿದೆ',
  online: 'ಆನ್‌ಲೈನ್',
  offline: 'ಆಫ್‌ಲೈನ್',
  simulated: 'ಸಿಮ್ಯುಲೇಟೆಡ್',
  simulation: 'ಸಿಮ್ಯುಲೇಷನ್',
  hardware: 'ಹಾರ್ಡ್‌ವೇರ್',
  paused: 'ವಿರಾಮ',
  closed: 'ಮುಚ್ಚಲಾಗಿದೆ',
  normal: 'ಸಾಮಾನ್ಯ',
  high: 'ಹೆಚ್ಚಿನ',
  urgent: 'ತುರ್ತು',
  overdue: 'ಅವಧಿ ಮೀರಿದೆ',
  on_track: 'ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿದೆ',
  escalated: 'ಮೇಲ್ದರ್ಜೆಗೆ ಏರಿಸಲಾಗಿದೆ',
  verified: 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ',
  duplicate_detected: 'ನಕಲಿ ಪತ್ತೆಯಾಗಿದೆ',
  delivered: 'ತಲುಪಿಸಲಾಗಿದೆ',
  failed: 'ವಿಫಲವಾಗಿದೆ',
  not_configured: 'ಸಂರಚಿಸಲಾಗಿಲ್ಲ',
  opted_out: 'ಆಯ್ಕೆ ರದ್ದುಗೊಂಡಿದೆ',
  eligible: 'ಪಡೆಯಲು ಅರ್ಹ',
  eligible_to_claim: 'ಪಡೆಯಲು ಅರ್ಹ',
  claimed: 'ಪಡೆಯಲಾಗಿದೆ',
  not_eligible: 'ಅರ್ಹವಲ್ಲ',
  redeemed: 'ರಿಡೀಮ್ ಮಾಡಲಾಗಿದೆ',
  used: 'ಬಳಸಲಾಗಿದೆ',
  expired: 'ಅವಧಿ ಮುಗಿದಿದೆ',
  revoked: 'ರದ್ದುಪಡಿಸಲಾಗಿದೆ',
  refunded: 'ಮರುಪಾವತಿಸಲಾಗಿದೆ',
  sent: 'ಕಳುಹಿಸಲಾಗಿದೆ',
  queued: 'ಸರತಿಯಲ್ಲಿದೆ',
  open: 'ತೆರೆದಿದೆ',
  valid: 'ಮಾನ್ಯವಾಗಿದೆ',
  invalid: 'ಅಮಾನ್ಯವಾಗಿದೆ',
  available: 'ಲಭ್ಯವಿದೆ',
  out_of_stock: 'ದಾಸ್ತಾನು ಮುಗಿದಿದೆ',
  low_stock: 'ಕಡಿಮೆ ದಾಸ್ತಾನು',
  limit_reached: 'ಮಿತಿ ತಲುಪಿದೆ',
};

export function translateStatus(lang: LangCode, status: string | null | undefined): string {
  if (!status) return '—';
  const key = status.toLowerCase().trim().replace(/\s+/g, '_');
  if (lang === 'kn') {
    return STATUS_MAP_KN[key] || status.replace(/_/g, ' ');
  }
  return STATUS_MAP_EN[key] || status.replace(/_/g, ' ');
}

const REWARD_CATEGORY_MAP_KN: Record<string, string> = {
  'municipal benefit': 'ನಗರ ಪಾಲಿಕೆ ಸೌಲಭ್ಯ',
  'heritage & tourism': 'ಪಾರಂಪರಿಕ ಮತ್ತು ಪ್ರವಾಸೋದ್ಯಮ',
  'eco & green': 'ಪರಿಸರ ಮತ್ತು ಹಸಿರು',
  'library & sports': 'ಗ್ರಂಥಾಲಯ ಮತ್ತು ಕ್ರೀಡೆ',
  'civic recognition': 'ನಾಗರಿಕ ಗೌರವ',
  'community events': 'ಸಮುದಾಯ ಕಾರ್ಯಕ್ರಮಗಳು',
};

export function translateRewardCategory(lang: LangCode, category: string | null | undefined): string {
  if (!category) return '—';
  if (lang === 'kn') {
    return REWARD_CATEGORY_MAP_KN[category.toLowerCase().trim()] || category;
  }
  return category;
}

const CATEGORY_MAP_EN: Record<string, string> = {
  garbage: 'Garbage & Sanitation',
  garbage_overflow: 'Garbage Overflow',
  illegal_dumping: 'Illegal Garbage Dumping',
  pothole: 'Road Damage / Pothole',
  road_damage: 'Road Damage / Pothole',
  streetlight: 'Streetlight Not Working',
  drainage: 'Drainage / UGD Problem',
  water_leakage: 'Water Leakage',
  water_supply: 'Water Supply Leakage / Issue',
  public_toilet_sanitation: 'Public Toilet / Sanitation',
  park_public_space: 'Park / Footpath Maintenance',
  stray_animals: 'Stray Animals / Public Safety',
  noise_air_pollution: 'Noise / Air Pollution',
  illegal_construction: 'Encroachment / Illegal Construction',
  other: 'Other Civic Issue',
};

const CATEGORY_MAP_KN: Record<string, string> = {
  garbage: 'ಕಸ ಮತ್ತು ಸ್ವಚ್ಛತೆ',
  garbage_overflow: 'ಕಸ ತುಂಬಿ ಹರಿಯುವ ಸಮಸ್ಯೆ',
  illegal_dumping: 'ಅಕ್ರಮ ಕಸ ವಿಲೇವಾರಿ',
  pothole: 'ರಸ್ತೆ ಹಾನಿ / ಗುಂಡಿಗಳು',
  road_damage: 'ರಸ್ತೆ ಹಾನಿ / ಗುಂಡಿಗಳು',
  streetlight: 'ಬೀದಿ ದೀಪ ಸಮಸ್ಯೆ',
  drainage: 'ಒಳಚರಂಡಿ / ಯುಜಿಡಿ ಸಮಸ್ಯೆ',
  water_leakage: 'ನೀರಿನ ಸೋರಿಕೆ',
  water_supply: 'ನೀರು ಸರಬರಾಜು / ಸೋರಿಕೆ ಸಮಸ್ಯೆ',
  public_toilet_sanitation: 'ಸಾರ್ವಜನಿಕ ಶೌಚಾಲಯ / ನೈರ್ಮಲ್ಯ',
  park_public_space: 'ಉದ್ಯಾನವನ / ಪಾದಚಾರಿ ಮಾರ್ಗ ನಿರ್ವಹಣೆ',
  stray_animals: 'ಬೀದಿ ನಾಯಿಗಳು / ಸಾರ್ವಜನಿಕ ಸುರಕ್ಷತೆ',
  noise_air_pollution: 'ಶಬ್ದ / ವಾಯು ಮಾಲಿನ್ಯ',
  illegal_construction: 'ಒತ್ತುವರಿ / ಅಕ್ರಮ ನಿರ್ಮಾಣ',
  other: 'ಇತರೆ ನಾಗರಿಕ ಸಮಸ್ಯೆ',
};

export function translateCategory(lang: LangCode, category: string): string {
  const key = category.toLowerCase();
  if (lang === 'kn') return CATEGORY_MAP_KN[key] || category.replace(/_/g, ' ');
  return CATEGORY_MAP_EN[key] || category.replace(/_/g, ' ');
}

const STAGE_MAP_EN: Record<string, string> = {
  application_submitted: 'Application Submitted',
  documents_under_verification: 'Documents Under Verification',
  verification_completed: 'Verification Completed',
  approved: 'Approved',
  rejected: 'Rejected',
  processing: 'Processing',
  service_completed: 'Service Completed',
};

const STAGE_MAP_KN: Record<string, string> = {
  application_submitted: 'ಅರ್ಜಿ ಸಲ್ಲಿಸಲಾಗಿದೆ',
  documents_under_verification: 'ದಾಖಲೆಗಳ ಪರಿಶೀಲನೆ ನಡೆಯುತ್ತಿದೆ',
  verification_completed: 'ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಂಡಿದೆ',
  approved: 'ಅನುಮೋದಿಸಲಾಗಿದೆ',
  rejected: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ',
  processing: 'ಪ್ರಕ್ರಿಯೆಯಲ್ಲಿದೆ',
  service_completed: 'ಸೇವೆ ಪೂರ್ಣಗೊಂಡಿದೆ',
};

export function translateStage(lang: LangCode, stage: string): string {
  const key = stage.toLowerCase();
  if (lang === 'kn') return STAGE_MAP_KN[key] || stage.replace(/_/g, ' ');
  return STAGE_MAP_EN[key] || stage.replace(/_/g, ' ');
}

const PRIORITY_MAP_EN: Record<string, string> = {
  general: 'General Queue',
  senior_citizen: 'Senior Citizen (60+ years)',
  disability: 'Person with Disability (PwD)',
  person_with_disability: 'Person with Disability (PwD)',
  pregnant_woman: 'Pregnant Woman / Expectant Mother',
  medical_emergency: 'Medical Emergency',
  freedom_fighter: 'Freedom Fighter / Ex-Serviceman',
  official_directive: 'Official Statutory Directive',
  civic_reward: 'Verified Civic Reward Priority',
};

const PRIORITY_MAP_KN: Record<string, string> = {
  general: 'ಸಾಮಾನ್ಯ ಸರತಿ',
  senior_citizen: 'ಹಿರಿಯ ನಾಗರಿಕರು (60+ ವರ್ಷ)',
  disability: 'ದಿವ್ಯಾಂಗ ನಾಗರಿಕರು (PwD)',
  person_with_disability: 'ದಿವ್ಯಾಂಗ ನಾಗರಿಕರು (PwD)',
  pregnant_woman: 'ಗರ್ಭಿಣಿ / ಬಾಣಂತಿ ಮಹಿಳೆಯರು',
  medical_emergency: 'ವೈದ್ಯಕೀಯ ತುರ್ತುಸ್ಥಿತಿ',
  freedom_fighter: 'ಸ್ವಾತಂತ್ರ್ಯ ಹೋರಾಟಗಾರರು / ಮಾಜಿ ಸೈನಿಕರು',
  official_directive: 'ಅಧಿಕೃತ ಶಾಸನಬದ್ಧ ಆದ್ಯತೆ',
  civic_reward: 'ಪರಿಶೀಲಿತ ನಾಗರಿಕ ಬಹುಮಾನ ಆದ್ಯತೆ',
};

export function translatePriorityCategory(lang: LangCode, cat: string | null | undefined): string {
  const key = (cat || 'general').toLowerCase();
  if (lang === 'kn') return PRIORITY_MAP_KN[key] || key.replace(/_/g, ' ');
  return PRIORITY_MAP_EN[key] || key.replace(/_/g, ' ');
}

/**
 * Localizes backend auth, validation, queue, reward, IoT, and network error/status messages
 * when Kannada is active so dynamic API responses cleanly follow the selected language
 * without altering database records or technical identifiers.
 */
export function translateServerMessage(lang: LangCode, msg: string): string {
  if (lang !== 'kn' || !msg) return msg;
  const lower = msg.toLowerCase();

  // Auth & account messages
  if (lower.includes('invalid credentials')) {
    return 'ತಪ್ಪಾದ ಲಾಗಿನ್ ವಿವರಗಳು. ನಿಮ್ಮ ಐಡಿ/ಇಮೇಲ್/ಮೊಬೈಲ್ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಪರಿಶೀಲಿಸಿ.';
  }
  if (lower.includes('pending approval') && (lower.includes('employee') || lower.includes('officer'))) {
    return 'ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನೋಂದಣಿಯು ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತಾಧಿಕಾರಿಯ ಅನುಮೋದನೆಗೆ ಬಾಕಿ ಇದೆ.';
  }
  if (lower.includes('admin account created and activated')) {
    return 'ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆ ಯಶಸ್ವಿಯಾಗಿ ರಚಿಸಲಾಗಿದೆ ಮತ್ತು ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.';
  }
  if (lower.includes('employee registration submitted successfully') || lower.includes('officer registration submitted successfully')) {
    return 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನೋಂದಣಿ ಯಶಸ್ವಿಯಾಗಿ ಸಲ್ಲಿಸಲಾಗಿದೆ. ಖಾತೆ ಸಕ್ರಿಯಗೊಳ್ಳಲು ಆಡಳಿತಾಧಿಕಾರಿಯ ಅನುಮೋದನೆಗಾಗಿ ಕಾಯಿರಿ.';
  }
  if (lower.includes('registered under the') && lower.includes('role')) {
    return 'ಈ ಖಾತೆಯು ಬೇರೆ ಪಾತ್ರದಲ್ಲಿ ನೋಂದಾಯಿತವಾಗಿದೆ. ದಯವಿಟ್ಟು ಸರಿಯಾದ ಲಾಗಿನ್ ಟ್ಯಾಬ್ ಆಯ್ಕೆಮಾಡಿ.';
  }
  if (lower.includes('already exists') || lower.includes('already registered')) {
    return 'ಈ ಇಮೇಲ್, ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಅಥವಾ ಅಧಿಕೃತ ಐಡಿ ಈಗಾಗಲೇ ನೋಂದಾಯಿತವಾಗಿದೆ.';
  }
  if (lower.includes('do not match')) {
    return 'ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತು ದೃಢೀಕರಣ ಪಾಸ್‌ವರ್ಡ್ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.';
  }
  if (lower.includes('at least 8 characters')) {
    return 'ಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳನ್ನು ಹೊಂದಿರಬೇಕು.';
  }
  if (lower.includes('at least 12 characters') || lower.includes('password must contain')) {
    return 'ಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ 12 ಅಕ್ಷರಗಳು, ದೊಡ್ಡಕ್ಷರ, ಸಣ್ಣಕ್ಷರ, ಸಂಖ್ಯೆ ಮತ್ತು ವಿಶೇಷ ಚಿಹ್ನೆಯನ್ನು ಹೊಂದಿರಬೇಕು.';
  }
  if (lower.includes('10-digit indian mobile')) {
    return 'ಮಾನ್ಯವಾದ 10 ಅಂಕಿಗಳ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.';
  }
  if (lower.includes('valid email')) {
    return 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.';
  }
  if (lower.includes('suspended') || lower.includes('deactivated')) {
    return 'ಈ ಖಾತೆಯನ್ನು ಅಮಾನತುಗೊಳಿಸಲಾಗಿದೆ ಅಥವಾ ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ. ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತಾಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.';
  }
  if (lower.includes('password updated successfully')) {
    return 'ಪಾಸ್‌ವರ್ಡ್ ಯಶಸ್ವಿಯಾಗಿ ನವೀಕರಿಸಲಾಗಿದೆ. ಈಗ ನೀವು ಲಾಗಿನ್ ಮಾಡಬಹುದು.';
  }
  if (lower.includes('unauthorized') || lower.includes('authentication required') || lower.includes('session expired')) {
    return 'ನಿಮ್ಮ ಸೆಷನ್ ಅವಧಿ ಮುಗಿದಿದೆ ಅಥವಾ ದೃಢೀಕರಣ ಅಗತ್ಯವಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಿ.';
  }
  if (lower.includes('access denied') || lower.includes('not authorized') || lower.includes('forbidden')) {
    return 'ಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಈ ಕ್ರಿಯೆಯನ್ನು ನಿರ್ವಹಿಸಲು ನಿಮಗೆ ಅನುಮತಿ ಇಲ್ಲ.';
  }

  // Queue, tokens & appointments
  if (lower.includes('no waiting tokens') || lower.includes('no tokens waiting')) {
    return 'ಈ ಕೌಂಟರ್‌ಗೆ ಪ್ರಸ್ತುತ ಯಾವುದೇ ಕಾಯುತ್ತಿರುವ ಟೋಕನ್‌ಗಳಿಲ್ಲ.';
  }
  if (lower.includes('token not found') || lower.includes('no matching municipal appointment')) {
    return 'ಹೊಂದಾಣಿಕೆಯಾಗುವ ನಗರ ಪಾಲಿಕೆ ಟೋಕನ್ ಅಥವಾ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಕಂಡುಬಂದಿಲ್ಲ.';
  }
  if (lower.includes('appointment not found')) {
    return 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದಾಖಲೆ ಕಂಡುಬಂದಿಲ್ಲ.';
  }
  if (lower.includes('counter') && lower.includes('paused')) {
    return 'ಈ ಕೌಂಟರ್ ಪ್ರಸ್ತುತ ವಿರಾಮದಲ್ಲಿದೆ.';
  }
  if (lower.includes('assigned to another municipal officer')) {
    return 'ಈ ಅರ್ಜಿಯನ್ನು ಪ್ರಸ್ತುತ ಮತ್ತೊಬ್ಬ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ.';
  }
  if (lower.includes('quota for this office is full')) {
    return 'ಈ ಕಚೇರಿಯ ಇಂದಿನ ಟೋಕನ್ ಮಿತಿ ಪೂರ್ಣಗೊಂಡಿದೆ. ದಯವಿಟ್ಟು ಆನ್‌ಲೈನ್ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಿ.';
  }

  // Rewards & redemptions
  if (lower.includes('insufficient reward points') || lower.includes('not enough points') || lower.includes('insufficient points')) {
    return 'ಈ ಬಹುಮಾನವನ್ನು ಪಡೆಯಲು ಸಾಕಷ್ಟು ಬಹುಮಾನ ಅಂಕಗಳಿಲ್ಲ.';
  }
  if (lower.includes('already claimed')) {
    return 'ಈ ದೂರಿನ ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಈಗಾಗಲೇ ಪಡೆಯಲಾಗಿದೆ.';
  }
  if (lower.includes('out of stock') || lower.includes('no remaining stock') || lower.includes('stock exhausted')) {
    return 'ಈ ಬಹುಮಾನದ ದಾಸ್ತಾನು ಪ್ರಸ್ತುತ ಮುಗಿದಿದೆ.';
  }
  if (lower.includes('redemption limit') || lower.includes('per-citizen limit')) {
    return 'ಈ ಬಹುಮಾನಕ್ಕೆ ಪ್ರತಿ ನಾಗರಿಕರ ರಿಡೆಂಪ್ಷನ್ ಮಿತಿಯನ್ನು ಈಗಾಗಲೇ ತಲುಪಲಾಗಿದೆ.';
  }
  if (lower.includes('reward') && lower.includes('inactive')) {
    return 'ಈ ಬಹುಮಾನವು ಪ್ರಸ್ತುತ ನಿಷ್ಕ್ರಿಯವಾಗಿದೆ.';
  }
  if (lower.includes('already used') || lower.includes('marked as used')) {
    return 'ಈ ಬಹುಮಾನ ಪಾಸ್ ಅನ್ನು ಈಗಾಗಲೇ ಬಳಸಲಾಗಿದೆ.';
  }
  if (lower.includes('reward') && lower.includes('expired')) {
    return 'ಈ ಬಹುಮಾನ ಪಾಸ್‌ನ ಮಾನ್ಯತಾ ಅವಧಿ ಮುಗಿದಿದೆ.';
  }
  if (lower.includes('not eligible')) {
    return 'ಈ ದೂರು ಅಥವಾ ಅರ್ಜಿಯು ಬಹುಮಾನಕ್ಕೆ ಅರ್ಹವಾಗಿಲ್ಲ.';
  }
  if (lower.includes('priority') && lower.includes('already')) {
    return 'ಈ ಅರ್ಜಿಗೆ ಈಗಾಗಲೇ ಆದ್ಯತೆ ಅನ್ವಯಿಸಲಾಗಿದೆ.';
  }

  // Complaints, documents & feedback
  if (lower.includes('complaint not found')) {
    return 'ದೂರು ದಾಖಲೆ ಕಂಡುಬಂದಿಲ್ಲ.';
  }
  if (lower.includes('document not found') || lower.includes('document record not found')) {
    return 'ದಾಖಲೆ ಕಂಡುಬಂದಿಲ್ಲ ಅಥವಾ ಉಳಿಸಿಕೊಳ್ಳುವ ನೀತಿಯಡಿ ತೆಗೆದುಹಾಕಲಾಗಿದೆ.';
  }
  if (lower.includes('file is no longer available')) {
    return 'ಹಿಂದೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಫೈಲ್ ಸರ್ವರ್‌ನಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಮಾನ್ಯ ದಾಖಲೆಯನ್ನು ಮರು-ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.';
  }
  if (lower.includes('valid pdf, jpg, png')) {
    return 'ಮಾನ್ಯವಾದ PDF, JPG, PNG ಅಥವಾ WebP ಫೈಲ್ (ಗರಿಷ್ಠ 5 MB) ಆಯ್ಕೆಮಾಡಿ.';
  }
  if (lower.includes('feedback has already been submitted')) {
    return 'ಈ ಪೂರ್ಣಗೊಂಡ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗೆ ಈಗಾಗಲೇ ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಲಾಗಿದೆ.';
  }
  if (lower.includes('feedback can only be submitted after')) {
    return 'ನಿಮ್ಮ ಸೇವೆ ಪೂರ್ಣಗೊಂಡ ನಂತರ ಮಾತ್ರ ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಬಹುದು.';
  }
  if (lower.includes('rejection reason')) {
    return 'ತಿರಸ್ಕರಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟವಾದ ತಿರಸ್ಕರಣಾ ಕಾರಣವನ್ನು ನಮೂದಿಸಿ.';
  }
  if (lower.includes('rejected')) {
    return 'ನಿಮ್ಮ ವಿನಂತಿ ಅಥವಾ ನೋಂದಣಿಯನ್ನು ತಿರಸ್ಕರಿಸಲಾಗಿದೆ.';
  }

  // Network / API connectivity
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network error') ||
    lower.includes('cannot reach server') ||
    lower.includes('unable to connect')
  ) {
    return 'ಸರ್ವರ್‌ನೊಂದಿಗೆ ಸಂಪರ್ಕಿಸಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. ನಿಮ್ಮ ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕವನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.';
  }
  if (lower.includes('timed out') || lower.includes('timeout') || lower.includes('aborted')) {
    return 'ಸರ್ವರ್ ಪ್ರತಿಕ್ರಿಯೆ ಸಮಯ ಮೀರಿದೆ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.';
  }
  if (lower.includes('required') && msg.length < 100) {
    return 'ದಯವಿಟ್ಟು ಎಲ್ಲಾ ಅಗತ್ಯ ವಿವರಗಳನ್ನು ಸರಿಯಾಗಿ ಭರ್ತಿ ಮಾಡಿ.';
  }

  return msg;
}

/**
 * Safely extracts and localizes any thrown Error (API, network, validation, or fallback)
 * according to the active portal language.
 */
export function translateError(
  lang: LangCode,
  err: unknown,
  fallbackEn: string,
  fallbackKn: string
): string {
  if (err instanceof Error && err.message && err.message.trim()) {
    const translated = translateServerMessage(lang, err.message.trim());
    // If Kannada is active and message remained completely untranslated generic English, prefer Kannada fallback only for generic HTTP errors
    if (lang === 'kn' && /^request failed|^http \d+/i.test(translated)) {
      return fallbackKn;
    }
    return translated;
  }
  return lang === 'kn' ? fallbackKn : fallbackEn;
}

