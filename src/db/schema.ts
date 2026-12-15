import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

// 1. roles
export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // 'admin' | 'citizen' | 'employee'
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. users
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(), // Firebase Auth UID (nullable for email/mobile password accounts)
    roleId: integer('role_id')
      .references(() => roles.id)
      .notNull(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    mobile: text('mobile').unique(),
    passwordHash: text('password_hash'),
    status: text('status').notNull().default('active'), // 'active' | 'pending_email_verification' | 'pending_approval' | 'rejected' | 'suspended'
    emailVerified: boolean('email_verified').notNull().default(false),
    emailVerifiedAt: timestamp('email_verified_at'),
    verificationTokenHash: text('verification_token_hash'),
    verificationTokenExpiry: timestamp('verification_token_expiry'),
    verificationTokenUsedAt: timestamp('verification_token_used_at'),
    languagePref: text('language_pref').notNull().default('en'), // 'en' | 'kn'
    resetTokenHash: text('reset_token_hash'),
    resetTokenExpiresAt: timestamp('reset_token_expires_at'),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_role_id').on(table.roleId),
    index('idx_users_status').on(table.status),
    index('idx_users_email_verified').on(table.emailVerified),
    index('idx_users_verif_token_hash').on(table.verificationTokenHash),
  ]
);

// 5. districts (Karnataka 31 official districts — LGD Government of India / GoK)
export const districts = pgTable('districts', {
  id: serial('id').primaryKey(),
  lgdCode: text('lgd_code').notNull().unique(),
  nameEn: text('name_en').notNull().unique(),
  nameKn: text('name_kn').notNull(),
  division: text('division').notNull(), // Belagavi | Kalaburagi | Mysuru | Central/Davangere region
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
});

// 6. taluks
export const taluks = pgTable(
  'taluks',
  {
    id: serial('id').primaryKey(),
    districtId: integer('district_id')
      .references(() => districts.id)
      .notNull(),
    lgdCode: text('lgd_code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameKn: text('name_kn').notNull(),
  },
  (table) => [index('idx_taluks_district_id').on(table.districtId)]
);

// 7. municipal_offices
export const municipalOffices = pgTable(
  'municipal_offices',
  {
    id: serial('id').primaryKey(),
    districtId: integer('district_id')
      .references(() => districts.id)
      .notNull(),
    talukId: integer('taluk_id')
      .references(() => taluks.id)
      .notNull(),
    officeCode: text('office_code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameKn: text('name_kn').notNull(),
    officeType: text('office_type').notNull().default('City Corporation'),
    address: text('address'),
    contactPhone: text('contact_phone'),
    contactEmail: text('contact_email'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    sourceUrl: text('source_url'),
    verificationStatus: text('verification_status').notNull().default('pending_verification'), // 'verified' | 'pending_verification' | 'needs_review'
    verifiedAt: timestamp('verified_at'),
    verifiedBy: integer('verified_by').references(() => users.id),
    reviewNotes: text('review_notes'),
    locationVerificationStatus: text('location_verification_status')
      .notNull()
      .default('pending_verification'), // 'verified' | 'pending_verification' | 'needs_review'
    locationVerifiedAt: timestamp('location_verified_at'),
    locationVerifiedBy: integer('location_verified_by').references(() => users.id),
    locationSourceUrl: text('location_source_url'),
    locationVerificationNotes: text('location_verification_notes'),
    dailyCapacity: integer('daily_capacity').notNull().default(120),
    isDemoData: boolean('is_demo_data').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_offices_district_id').on(table.districtId),
    index('idx_offices_taluk_id').on(table.talukId),
    index('idx_offices_verification_status').on(table.verificationStatus),
    index('idx_offices_location_verification_status').on(table.locationVerificationStatus),
    index('idx_offices_type').on(table.officeType),
  ]
);

// 8. departments
export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameKn: text('name_kn').notNull(),
  description: text('description').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. citizen_profiles
export const citizenProfiles = pgTable(
  'citizen_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull()
      .unique(),
    districtId: integer('district_id').references(() => districts.id),
    talukId: integer('taluk_id').references(() => taluks.id),
    address: text('address'),
    wardNumber: text('ward_number'),
    smsConsent: boolean('sms_consent').notNull().default(true),
    totalRewardPoints: integer('total_reward_points').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_citizen_profiles_district').on(table.districtId),
    index('idx_citizen_profiles_taluk').on(table.talukId),
  ]
);

// 4. employee_profiles
export const employeeProfiles = pgTable(
  'employee_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull()
      .unique(),
    employeeCode: text('employee_code').notNull().unique(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    counterNumber: text('counter_number').notNull().default('Counter 1'),
    designation: text('designation').notNull().default('Municipal Service Officer'),
    canApproveComplaints: boolean('can_approve_complaints').notNull().default(true),
    canTransferTokens: boolean('can_transfer_tokens').notNull().default(true),
    canVerifyRewardPasses: boolean('can_verify_reward_passes').notNull().default(true),
    workloadLimit: integer('workload_limit').notNull().default(15),
    isActive: boolean('is_active').notNull().default(true),
    approvalStatus: text('approval_status').notNull().default('approved'), // 'pending' | 'approved' | 'rejected'
    approvedBy: integer('approved_by').references(() => users.id),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_employee_office').on(table.officeId),
    index('idx_employee_dept').on(table.departmentId),
  ]
);

// 4b. admin_profiles (Administrator Registration, Admin ID & Approval Governance)
export const adminProfiles = pgTable(
  'admin_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull()
      .unique(),
    adminCode: text('admin_code').notNull().unique(),
    officeId: integer('office_id').references(() => municipalOffices.id),
    departmentId: integer('department_id').references(() => departments.id),
    isSuperAdmin: boolean('is_super_admin').notNull().default(false),
    approvalStatus: text('approval_status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    approvedBy: integer('approved_by').references(() => users.id),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_admin_office').on(table.officeId),
    index('idx_admin_dept').on(table.departmentId),
    index('idx_admin_approval').on(table.approvalStatus),
  ]
);

// 9. services
export const services = pgTable(
  'services',
  {
    id: serial('id').primaryKey(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    code: text('code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameKn: text('name_kn').notNull(),
    descriptionEn: text('description_en').notNull(),
    descriptionKn: text('description_kn').notNull(),
    feeInr: integer('fee_inr').notNull().default(0),
    feeNote: text('fee_note').notNull().default('DEMO DATA — Verify official tariff at municipal office'),
    estimatedMinutes: integer('estimated_minutes').notNull().default(15),
    priorityAllowed: boolean('priority_allowed').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    isDemoData: boolean('is_demo_data').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_services_dept').on(table.departmentId)]
);

// 10. service_documents
export const serviceDocuments = pgTable(
  'service_documents',
  {
    id: serial('id').primaryKey(),
    serviceId: integer('service_id')
      .references(() => services.id)
      .notNull(),
    documentNameEn: text('document_name_en').notNull(),
    documentNameKn: text('document_name_kn').notNull(),
    isMandatory: boolean('is_mandatory').notNull().default(true),
    notes: text('notes'),
  },
  (table) => [index('idx_service_docs_service').on(table.serviceId)]
);

// 11. office_schedules
export const officeSchedules = pgTable(
  'office_schedules',
  {
    id: serial('id').primaryKey(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    dayOfWeek: integer('day_of_week').notNull(), // 0 = Sun, 1 = Mon ... 6 = Sat
    openTime: text('open_time').notNull().default('10:00'),
    closeTime: text('close_time').notNull().default('17:30'),
    isWeeklyHoliday: boolean('is_weekly_holiday').notNull().default(false),
  },
  (table) => [
    uniqueIndex('uq_office_schedule_day').on(table.officeId, table.dayOfWeek),
  ]
);

// 12. office_holidays
export const officeHolidays = pgTable(
  'office_holidays',
  {
    id: serial('id').primaryKey(),
    officeId: integer('office_id').references(() => municipalOffices.id), // null = Karnataka statewide holiday
    holidayDate: text('holiday_date').notNull(), // YYYY-MM-DD
    title: text('title').notNull(),
    titleKn: text('title_kn'),
    descriptionEn: text('description_en'),
    descriptionKn: text('description_kn'),
    isStatewide: boolean('is_statewide').notNull().default(false),
    isOfficeClosed: boolean('is_office_closed').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_holidays_date').on(table.holidayDate)]
);

// 13. appointment_slots
export const appointmentSlots = pgTable(
  'appointment_slots',
  {
    id: serial('id').primaryKey(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    serviceId: integer('service_id').references(() => services.id), // null = shared office slot
    slotLabel: text('slot_label').notNull(), // e.g. '10:00 AM - 11:00 AM'
    startTime: text('start_time').notNull(), // '10:00'
    endTime: text('end_time').notNull(), // '11:00'
    maxCapacity: integer('max_capacity').notNull().default(15),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [index('idx_slots_office').on(table.officeId)]
);

// 14. appointments
export const appointments = pgTable(
  'appointments',
  {
    id: serial('id').primaryKey(),
    appointmentCode: text('appointment_code').notNull().unique(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    serviceId: integer('service_id')
      .references(() => services.id)
      .notNull(),
    slotId: integer('slot_id')
      .references(() => appointmentSlots.id)
      .notNull(),
    appointmentDate: text('appointment_date').notNull(), // YYYY-MM-DD
    reportingTime: text('reporting_time').notNull(),
    documentsConfirmed: boolean('documents_confirmed').notNull().default(false),
    priorityApplied: boolean('priority_applied').notNull().default(false),
    status: text('status').notNull().default('booked'), // 'booked' | 'confirmed' | 'completed' | 'cancelled' | 'rescheduled'
    source: text('source').notNull().default('online'), // 'online' | 'kiosk'
    walkinMobile: text('walkin_mobile'),
    rescheduleCount: integer('reschedule_count').notNull().default(0),
    rescheduledFromDate: text('rescheduled_from_date'),
    reminderSentAt: timestamp('reminder_sent_at'),
    reminderChannel: text('reminder_channel'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_appointments_citizen').on(table.citizenUserId),
    index('idx_appointments_office_date').on(table.officeId, table.appointmentDate),
  ]
);

// 15. tokens
export const tokens = pgTable(
  'tokens',
  {
    id: serial('id').primaryKey(),
    tokenNumber: text('token_number').notNull().unique(),
    appointmentId: integer('appointment_id')
      .references(() => appointments.id)
      .notNull()
      .unique(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    serviceId: integer('service_id')
      .references(() => services.id)
      .notNull(),
    assignedEmployeeId: integer('assigned_employee_id').references(() => users.id),
    counterNumber: text('counter_number'),
    queueOrder: integer('queue_order').notNull(),
    priorityScore: integer('priority_score').notNull().default(0),
    priorityCategory: text('priority_category'),
    source: text('source').notNull().default('online'), // 'online' | 'kiosk'
    arrivalStatus: text('arrival_status').notNull().default('pending'), // 'pending' | 'arrived' | 'verified'
    arrivedAt: timestamp('arrived_at'),
    transferReason: text('transfer_reason'),
    status: text('status').notNull().default('waiting'), // 'booked' | 'confirmed' | 'waiting' | 'serving' | 'completed' | 'cancelled' | 'missed'
    tokenDate: text('token_date').notNull(), // YYYY-MM-DD
    calledAt: timestamp('called_at'),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_tokens_office_date_status').on(table.officeId, table.tokenDate, table.status),
    index('idx_tokens_citizen').on(table.citizenUserId),
    uniqueIndex('uq_tokens_office_service_date_num').on(
      table.officeId,
      table.serviceId,
      table.tokenDate,
      table.tokenNumber
    ),
  ]
);

// 16. queue_transactions
export const queueTransactions = pgTable(
  'queue_transactions',
  {
    id: serial('id').primaryKey(),
    tokenId: integer('token_id')
      .references(() => tokens.id)
      .notNull(),
    actorUserId: integer('actor_user_id')
      .references(() => users.id)
      .notNull(),
    fromStatus: text('from_status').notNull(),
    toStatus: text('to_status').notNull(),
    counterNumber: text('counter_number'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_queue_tx_token').on(table.tokenId)]
);

// 17. applications
export const applications = pgTable(
  'applications',
  {
    id: serial('id').primaryKey(),
    applicationNumber: text('application_number').notNull().unique(),
    appointmentId: integer('appointment_id')
      .references(() => appointments.id)
      .notNull()
      .unique(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    serviceId: integer('service_id')
      .references(() => services.id)
      .notNull(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    assignedEmployeeId: integer('assigned_employee_id').references(() => users.id),
    status: text('status').notNull().default('submitted'), // 'submitted' | 'under_review' | 'missing_documents' | 'approved' | 'rejected'
    priorityLevel: text('priority_level').notNull().default('normal'), // 'normal' | 'second_priority' | 'first_priority'
    rewardPointsUsed: integer('reward_points_used').notNull().default(0),
    priorityApprovedBy: integer('priority_approved_by').references(() => users.id),
    priorityApprovedRole: text('priority_approved_role'), // 'admin' | 'employee'
    priorityApprovedAt: timestamp('priority_approved_at'),
    priorityReason: text('priority_reason'),
    remarks: text('remarks'),
    missingDocumentsNote: text('missing_documents_note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_applications_citizen').on(table.citizenUserId),
    index('idx_applications_office_status').on(table.officeId, table.status),
    index('idx_applications_priority').on(table.officeId, table.priorityLevel),
  ]
);

// 18. uploaded_documents
export const uploadedDocuments = pgTable(
  'uploaded_documents',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id').references(() => applications.id),
    appointmentId: integer('appointment_id').references(() => appointments.id),
    serviceDocumentId: integer('service_document_id').references(() => serviceDocuments.id),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    originalName: text('original_name').notNull(),
    storedPath: text('stored_path').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    documentCategory: text('document_category').notNull().default('application_document'), // 'citizen_registration_photo' | 'application_document'
    fileSha256: text('file_sha256'),
    perceptualHash: text('perceptual_hash'),
    averageHash: text('average_hash'),
    imageWidth: integer('image_width'),
    imageHeight: integer('image_height'),
    autoVerificationStatus: text('auto_verification_status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected' | 'duplicate_detected'
    autoVerificationReason: text('auto_verification_reason'),
    verificationStatus: text('verification_status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected' | 'duplicate_detected'
    verifiedBy: integer('verified_by').references(() => users.id),
    verifiedAt: timestamp('verified_at'),
    remarks: text('remarks'),
    fileUuid: text('file_uuid'),
    isDeleted: boolean('is_deleted').notNull().default(false),
    deletedAt: timestamp('deleted_at'),
    retentionUntil: timestamp('retention_until'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_uploaded_docs_app').on(table.applicationId),
    index('idx_uploaded_docs_citizen').on(table.citizenUserId),
    index('idx_uploaded_docs_phash').on(table.perceptualHash),
    uniqueIndex('uq_uploaded_docs_active_sha256')
      .on(table.fileSha256)
      .where(sql`${table.isDeleted} = false AND ${table.fileSha256} IS NOT NULL`),
  ]
);

// 19. notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    type: text('type').notNull().default('system'), // 'reminder' | 'queue' | 'application' | 'complaint' | 'reward' | 'system'
    channel: text('channel').notNull().default('in_app'), // 'in_app' | 'email' | 'sms'
    deliveryStatus: text('delivery_status').notNull().default('delivered'), // 'pending' | 'submitted' | 'delivered' | 'queued' | 'not_configured' | 'failed'
    deliveryDetail: text('delivery_detail'),
    providerName: text('provider_name'),
    providerMessageId: text('provider_message_id'),
    recipientMobileMasked: text('recipient_mobile_masked'),
    providerResponse: text('provider_response'),
    retryCount: integer('retry_count').notNull().default(0),
    dedupeKey: text('dedupe_key'),
    lastRetryAt: timestamp('last_retry_at'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_notifications_user').on(table.userId),
    index('idx_notifications_status').on(table.deliveryStatus),
    index('idx_notifications_provider_msg_id').on(table.providerMessageId),
  ]
);

// 20. civic_complaints
export const civicComplaints = pgTable(
  'civic_complaints',
  {
    id: serial('id').primaryKey(),
    trackingNumber: text('tracking_number').notNull().unique(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    districtId: integer('district_id')
      .references(() => districts.id)
      .notNull(),
    talukId: integer('taluk_id')
      .references(() => taluks.id)
      .notNull(),
    officeId: integer('office_id').references(() => municipalOffices.id),
    category: text('category').notNull(), // 'garbage_overflow' | 'illegal_dumping' | 'drainage' | 'road_damage' | 'streetlight' | 'water_supply' | 'other'
    description: text('description').notNull(),
    locationText: text('location_text').notNull(),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    status: text('status').notNull().default('submitted'), // 'submitted' | 'assigned' | 'in_progress' | 'verified_approved' | 'rejected' | 'resolved'
    verificationRemarks: text('verification_remarks'),
    rewardPointsAwarded: integer('reward_points_awarded').notNull().default(0),
    rewardStatus: text('reward_status').notNull().default('pending'), // 'pending' | 'eligible' | 'claimed' | 'not_eligible'
    eligibleRewardPoints: integer('eligible_reward_points').notNull().default(0),
    verifiedBy: integer('verified_by').references(() => users.id),
    resolutionDeadline: timestamp('resolution_deadline'),
    escalationLevel: integer('escalation_level').notNull().default(0),
    escalatedAt: timestamp('escalated_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_complaints_citizen').on(table.citizenUserId),
    index('idx_complaints_status').on(table.status),
    index('idx_complaints_reward_status').on(table.rewardStatus),
  ]
);

// 21. complaint_images
export const complaintImages = pgTable(
  'complaint_images',
  {
    id: serial('id').primaryKey(),
    complaintId: integer('complaint_id')
      .references(() => civicComplaints.id)
      .notNull(),
    originalName: text('original_name').notNull(),
    storedPath: text('stored_path').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_complaint_images_cid').on(table.complaintId)]
);

// 22. complaint_assignments
export const complaintAssignments = pgTable(
  'complaint_assignments',
  {
    id: serial('id').primaryKey(),
    complaintId: integer('complaint_id')
      .references(() => civicComplaints.id)
      .notNull(),
    employeeUserId: integer('employee_user_id')
      .references(() => users.id)
      .notNull(),
    assignedBy: integer('assigned_by')
      .references(() => users.id)
      .notNull(),
    notes: text('notes'),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [index('idx_complaint_assign_cid').on(table.complaintId)]
);

// 23. reward_points
export const rewardPoints = pgTable(
  'reward_points',
  {
    id: serial('id').primaryKey(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    complaintId: integer('complaint_id').references(() => civicComplaints.id),
    applicationId: integer('application_id').references(() => applications.id),
    redemptionId: integer('redemption_id'),
    pointsDelta: integer('points_delta').notNull(),
    transactionType: text('transaction_type').notNull().default('credit'), // 'claim_credit' | 'redemption_debit' | 'priority_debit' | 'priority_refund' | 'credit'
    transactionStatus: text('transaction_status').notNull().default('completed'), // 'completed' | 'reversed'
    referenceCode: text('reference_code'),
    reason: text('reason').notNull(),
    awardedBy: integer('awarded_by')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_reward_points_citizen').on(table.citizenUserId),
    index('idx_reward_points_complaint').on(table.complaintId),
    index('idx_reward_points_redemption').on(table.redemptionId),
  ]
);

// 24. iot_devices
export const iotDevices = pgTable(
  'iot_devices',
  {
    id: serial('id').primaryKey(),
    deviceCode: text('device_code').notNull().unique(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    departmentId: integer('department_id').references(() => departments.id),
    name: text('name').notNull(),
    apiKeyHash: text('api_key_hash').notNull(),
    mode: text('mode').notNull().default('simulation'), // 'simulation' | 'hardware'
    status: text('status').notNull().default('simulated'), // 'online' | 'offline' | 'simulated'
    lastTokenDisplayed: text('last_token_displayed'),
    lastCounterDisplayed: text('last_counter_displayed'),
    lastAnnouncementText: text('last_announcement_text'),
    lastHeartbeatAt: timestamp('last_heartbeat_at'),
    firmwareVersion: text('firmware_version').notNull().default('1.2.0-esp32'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_iot_office').on(table.officeId)]
);

// 25. audit_logs (Immutable audit trail)
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id),
    actorRole: text('actor_role').notNull().default('system'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    previousValueJson: text('previous_value_json'),
    newValueJson: text('new_value_json'),
    relatedTokenId: integer('related_token_id').references(() => tokens.id),
    relatedApplicationId: integer('related_application_id').references(() => applications.id),
    detailsJson: text('details_json'),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_created').on(table.createdAt),
    index('idx_audit_actor').on(table.actorUserId),
  ]
);

// Supporting DB-backed portal configuration table
export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  description: text('description').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ================= PART 15 & 16 ADDITIVE TABLES =================

// 26. service_counters (Multiple Counter Management)
export const serviceCounters = pgTable(
  'service_counters',
  {
    id: serial('id').primaryKey(),
    counterCode: text('counter_code').notNull().unique(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    counterNumber: text('counter_number').notNull(),
    assignedEmployeeId: integer('assigned_employee_id').references(() => users.id),
    status: text('status').notNull().default('active'), // 'active' | 'paused' | 'closed'
    isAvailable: boolean('is_available').notNull().default(true),
    currentTokenId: integer('current_token_id').references(() => tokens.id),
    completedCount: integer('completed_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_service_counter_office_num').on(table.officeId, table.counterNumber),
    index('idx_service_counters_office').on(table.officeId),
    index('idx_service_counters_dept').on(table.departmentId),
  ]
);

// 27. application_stage_history (6-stage Application Tracking Timeline)
export const applicationStageHistory = pgTable(
  'application_stage_history',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .references(() => applications.id)
      .notNull(),
    stage: text('stage').notNull(), // 'application_submitted' | 'documents_under_verification' | 'verification_completed' | 'approved' | 'rejected' | 'processing' | 'service_completed'
    remarks: text('remarks'),
    actorUserId: integer('actor_user_id').references(() => users.id),
    actorRole: text('actor_role').notNull().default('system'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_app_stage_history_app').on(table.applicationId)]
);

// 28. citizen_feedback (Post-service ratings & feedback; unique per appointment)
export const citizenFeedback = pgTable(
  'citizen_feedback',
  {
    id: serial('id').primaryKey(),
    appointmentId: integer('appointment_id')
      .references(() => appointments.id)
      .notNull()
      .unique(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    employeeUserId: integer('employee_user_id').references(() => users.id),
    rating: integer('rating').notNull(), // 1..5
    feedbackText: text('feedback_text'),
    problemReport: text('problem_report'),
    suggestions: text('suggestions'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_feedback_dept').on(table.departmentId),
    index('idx_feedback_employee').on(table.employeeUserId),
    index('idx_feedback_office').on(table.officeId),
  ]
);

// 29. priority_approvals (Configurable official/statutory priority queue governance)
export const priorityApprovals = pgTable(
  'priority_approvals',
  {
    id: serial('id').primaryKey(),
    tokenId: integer('token_id')
      .references(() => tokens.id)
      .notNull(),
    appointmentId: integer('appointment_id')
      .references(() => appointments.id)
      .notNull(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    priorityCategory: text('priority_category').notNull(), // 'senior_citizen' | 'person_with_disability' | 'pregnant_woman' | 'medical_emergency' | 'freedom_fighter' | 'official_directive'
    reason: text('reason').notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    requestedByUserId: integer('requested_by_user_id')
      .references(() => users.id)
      .notNull(),
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id),
    reviewRemarks: text('review_remarks'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    reviewedAt: timestamp('reviewed_at'),
  },
  (table) => [
    index('idx_priority_approvals_token').on(table.tokenId),
    index('idx_priority_approvals_status').on(table.status),
  ]
);

// 30. complaint_escalations (SLA Deadline & Escalation Tracking)
export const complaintEscalations = pgTable(
  'complaint_escalations',
  {
    id: serial('id').primaryKey(),
    complaintId: integer('complaint_id')
      .references(() => civicComplaints.id)
      .notNull(),
    escalationLevel: integer('escalation_level').notNull().default(1),
    previousStatus: text('previous_status').notNull(),
    deadlineAt: timestamp('deadline_at').notNull(),
    escalatedByUserId: integer('escalated_by_user_id').references(() => users.id),
    reason: text('reason').notNull(),
    resolutionRemarks: text('resolution_remarks'),
    notifiedAdmin: boolean('notified_admin').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_complaint_escalations_cid').on(table.complaintId)]
);

// 31. office_announcements (Office Digital Display Announcements)
export const officeAnnouncements = pgTable(
  'office_announcements',
  {
    id: serial('id').primaryKey(),
    officeId: integer('office_id').references(() => municipalOffices.id),
    title: text('title').notNull(),
    messageEn: text('message_en').notNull(),
    messageKn: text('message_kn').notNull(),
    priority: text('priority').notNull().default('normal'), // 'normal' | 'urgent'
    isActive: boolean('is_active').notNull().default(true),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at'),
  },
  (table) => [index('idx_office_announcements_office').on(table.officeId)]
);

// 32. document_verification_history (Document & File Security Audit Trail)
export const documentVerificationHistory = pgTable(
  'document_verification_history',
  {
    id: serial('id').primaryKey(),
    documentId: integer('document_id')
      .references(() => uploadedDocuments.id)
      .notNull(),
    previousStatus: text('previous_status').notNull(),
    newStatus: text('new_status').notNull(),
    actorUserId: integer('actor_user_id')
      .references(() => users.id)
      .notNull(),
    remarks: text('remarks'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_doc_verif_hist_doc').on(table.documentId)]
);

// 33. idempotency_keys (Offline / Network Retry Duplicate Request Prevention)
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    key: text('key').primaryKey(),
    scope: text('scope').notNull(),
    userId: integer('user_id').references(() => users.id),
    statusCode: integer('status_code').notNull().default(200),
    responseJson: text('response_json').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_idempotency_created').on(table.createdAt)]
);

// 34. otp_verifications (Hashed Mobile OTP Lifecycle for Citizen Registration & Login)
export const otpVerifications = pgTable(
  'otp_verifications',
  {
    id: serial('id').primaryKey(),
    mobile: text('mobile').notNull(),
    purpose: text('purpose').notNull(), // 'citizen_login' | 'citizen_register'
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    attempts: integer('attempts').default(0).notNull(),
    maxAttempts: integer('max_attempts').default(5).notNull(),
    deliveryStatus: text('delivery_status').default('not_configured').notNull(),
    verifiedAt: timestamp('verified_at'),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_otp_mobile_purpose_created').on(table.mobile, table.purpose, table.createdAt)]
);

// 35. email_verifications (Hashed One-Time Gmail Verification Token Ledger & Rate-Limit Audit)
export const emailVerifications = pgTable(
  'email_verifications',
  {
    id: serial('id').primaryKey(),
    citizenId: integer('citizen_id')
      .references(() => users.id)
      .notNull(),
    email: text('email').notNull(),
    verificationTokenHash: text('verification_token_hash').notNull().unique(),
    verificationTokenExpiry: timestamp('verification_token_expiry').notNull(),
    verificationTokenUsedAt: timestamp('verification_token_used_at'),
    deliveryStatus: text('delivery_status').notNull().default('pending'), // 'delivered' | 'not_configured' | 'failed'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_email_verif_citizen_created').on(table.citizenId, table.createdAt),
    index('idx_email_verif_email_created').on(table.email, table.createdAt),
  ]
);

// 37. application_assignment_history (Audit trail for flexible application assignments, auto-distribution & reassignments)
export const applicationAssignmentHistory = pgTable(
  'application_assignment_history',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .references(() => applications.id)
      .notNull(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    serviceId: integer('service_id')
      .references(() => services.id)
      .notNull(),
    fromEmployeeId: integer('from_employee_id').references(() => users.id),
    toEmployeeId: integer('to_employee_id')
      .references(() => users.id)
      .notNull(),
    assignedByUserId: integer('assigned_by_user_id')
      .references(() => users.id)
      .notNull(),
    assignmentMode: text('assignment_mode').notNull().default('individual'), // 'individual' | 'bulk' | 'count' | 'all_eligible' | 'auto_distribute' | 'category_mapping' | 'reassign'
    isAdminOverride: boolean('is_admin_override').notNull().default(false),
    reason: text('reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_app_assign_hist_app').on(table.applicationId),
    index('idx_app_assign_hist_to_emp').on(table.toEmployeeId),
    index('idx_app_assign_hist_office_dept').on(table.officeId, table.departmentId),
    index('idx_app_assign_hist_created').on(table.createdAt),
  ]
);

// 38. employee_departments (Many-to-Many: One Municipal Officer -> Multiple Assigned Departments)
export const employeeDepartments = pgTable(
  'employee_departments',
  {
    id: serial('id').primaryKey(),
    employeeUserId: integer('employee_user_id')
      .references(() => users.id)
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    isPrimary: boolean('is_primary').notNull().default(false),
    assignedByUserId: integer('assigned_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_employee_dept_user_dept').on(table.employeeUserId, table.departmentId),
    index('idx_employee_depts_user').on(table.employeeUserId),
    index('idx_employee_depts_dept').on(table.departmentId),
  ]
);

// 39. employee_department_history (Audit trail for assigning/removing officer departments)
export const employeeDepartmentHistory = pgTable(
  'employee_department_history',
  {
    id: serial('id').primaryKey(),
    employeeUserId: integer('employee_user_id')
      .references(() => users.id)
      .notNull(),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    action: text('action').notNull(), // 'assigned' | 'removed' | 'set_primary'
    actorUserId: integer('actor_user_id')
      .references(() => users.id)
      .notNull(),
    reason: text('reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_emp_dept_hist_user').on(table.employeeUserId),
    index('idx_emp_dept_hist_dept').on(table.departmentId),
    index('idx_emp_dept_hist_office').on(table.officeId),
    index('idx_emp_dept_hist_created').on(table.createdAt),
  ]
);

// 40. citizen_registration_documents (Pre-registration verified citizen identity photo / ID staging)
export const citizenRegistrationDocuments = pgTable(
  'citizen_registration_documents',
  {
    id: serial('id').primaryKey(),
    uploadToken: text('upload_token').notNull().unique(),
    documentCategory: text('document_category').notNull().default('citizen_identity_photo'),
    originalName: text('original_name').notNull(),
    storedPath: text('stored_path').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    fileSha256: text('file_sha256').notNull(),
    perceptualHash: text('perceptual_hash'),
    averageHash: text('average_hash'),
    imageWidth: integer('image_width'),
    imageHeight: integer('image_height'),
    verificationStatus: text('verification_status').notNull().default('verified'), // 'pending' | 'verified' | 'rejected' | 'duplicate_detected'
    verificationReason: text('verification_reason'),
    linkedUserId: integer('linked_user_id').references(() => users.id),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_reg_docs_phash').on(table.perceptualHash),
    index('idx_reg_docs_linked_user').on(table.linkedUserId),
    uniqueIndex('uq_reg_docs_active_sha256')
      .on(table.fileSha256)
      .where(sql`${table.isDeleted} = false AND ${table.linkedUserId} IS NULL`),
  ]
);

// 41. application_reward_priorities (Reward Points Based Application Priority ledger & audit history)
export const applicationRewardPriorities = pgTable(
  'application_reward_priorities',
  {
    id: serial('id').primaryKey(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    applicationId: integer('application_id')
      .references(() => applications.id)
      .notNull(),
    tokenId: integer('token_id').references(() => tokens.id),
    officeId: integer('office_id')
      .references(() => municipalOffices.id)
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    serviceId: integer('service_id')
      .references(() => services.id)
      .notNull(),
    pointsBefore: integer('points_before').notNull(),
    pointsUsed: integer('points_used').notNull(),
    pointsRemaining: integer('points_remaining').notNull(),
    priorityLevel: text('priority_level').notNull(), // 'first_priority' | 'second_priority'
    status: text('status').notNull().default('approved'), // 'approved' | 'cancelled'
    appliedByUserId: integer('applied_by_user_id')
      .references(() => users.id)
      .notNull(),
    appliedByRole: text('applied_by_role').notNull(), // 'admin' | 'employee'
    reason: text('reason').notNull(),
    cancelledByUserId: integer('cancelled_by_user_id').references(() => users.id),
    cancelledByRole: text('cancelled_by_role'),
    cancelReason: text('cancel_reason'),
    cancelledAt: timestamp('cancelled_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_app_reward_prio_citizen').on(table.citizenUserId),
    index('idx_app_reward_prio_app').on(table.applicationId),
    index('idx_app_reward_prio_office_dept').on(table.officeId, table.departmentId),
    uniqueIndex('uq_app_reward_prio_active_app')
      .on(table.applicationId)
      .where(sql`${table.status} = 'approved'`),
  ]
);

// 34. stored_file_blobs (Persistent Cloud SQL binary storage for uploaded documents, registration photos, and complaint photos)
export const storedFileBlobs = pgTable(
  'stored_file_blobs',
  {
    id: serial('id').primaryKey(),
    storedPath: text('stored_path').notNull().unique(),
    category: text('category').notNull(), // 'documents' | 'complaints'
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256'),
    fileData: bytea('file_data').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_stored_file_blobs_cat_file').on(table.category, table.filename),
  ]
);

// 35. reward_category_rules (Admin-configured points per approved civic complaint category)
export const rewardCategoryRules = pgTable(
  'reward_category_rules',
  {
    id: serial('id').primaryKey(),
    category: text('category').notNull().unique(),
    labelEn: text('label_en').notNull(),
    labelKn: text('label_kn').notNull(),
    points: integer('points').notNull().default(25),
    isActive: boolean('is_active').notNull().default(true),
    updatedBy: integer('updated_by').references(() => users.id),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_reward_category_rules_active').on(table.isActive)]
);

// 36. reward_claims (Strictly one claimed reward per verified civic complaint)
export const rewardClaims = pgTable(
  'reward_claims',
  {
    id: serial('id').primaryKey(),
    claimCode: text('claim_code').notNull().unique(),
    complaintId: integer('complaint_id')
      .references(() => civicComplaints.id)
      .notNull()
      .unique(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    pointsAmount: integer('points_amount').notNull(),
    status: text('status').notNull().default('claimed'), // 'claimed'
    approvedBy: integer('approved_by').references(() => users.id),
    claimedAt: timestamp('claimed_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_reward_claims_citizen').on(table.citizenUserId),
    index('idx_reward_claims_claimed_at').on(table.claimedAt),
  ]
);

// 37. redeemable_rewards (Admin-managed catalog of redeemable rewards for Citizens)
export const redeemableRewards = pgTable(
  'redeemable_rewards',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    titleEn: text('title_en').notNull(),
    titleKn: text('title_kn').notNull(),
    descriptionEn: text('description_en').notNull(),
    descriptionKn: text('description_kn').notNull(),
    category: text('category').notNull().default('municipal_benefit'), // 'municipal_benefit' | 'civic_recognition' | 'eco_voucher' | 'service_waiver' | 'heritage_tourism' | 'eco_sustainability' | 'library_sports' | 'community_event'
    requiredPoints: integer('required_points').notNull(),
    maxRedemptionsPerCitizen: integer('max_redemptions_per_citizen'), // null = unlimited
    totalStockLimit: integer('total_stock_limit'), // null = unlimited
    redeemedCount: integer('redeemed_count').notNull().default(0),
    validityDays: integer('validity_days').notNull().default(90),
    termsAndConditions: text('terms_and_conditions'),
    participatingLocations: text('participating_locations'),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: integer('created_by').references(() => users.id),
    updatedBy: integer('updated_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_redeemable_rewards_active').on(table.isActive),
    index('idx_redeemable_rewards_points').on(table.requiredPoints),
  ]
);

// 38. reward_redemptions (Citizen reward redemption transactions with unique transaction ID, QR verification token & idempotency guard)
export const rewardRedemptions = pgTable(
  'reward_redemptions',
  {
    id: serial('id').primaryKey(),
    transactionId: text('transaction_id').notNull().unique(),
    verificationToken: text('verification_token'),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    rewardId: integer('reward_id')
      .references(() => redeemableRewards.id)
      .notNull(),
    rewardTitleSnapshot: text('reward_title_snapshot').notNull(),
    pointsDeducted: integer('points_deducted').notNull(),
    balanceBefore: integer('balance_before').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    status: text('status').notNull().default('completed'), // 'completed' | 'fulfilled' | 'cancelled'
    usageStatus: text('usage_status').notNull().default('valid'), // 'valid' | 'used' | 'expired' | 'cancelled'
    validUntil: timestamp('valid_until'),
    usedAt: timestamp('used_at'),
    usedBy: integer('used_by').references(() => users.id),
    usedLocation: text('used_location'),
    verificationNotes: text('verification_notes'),
    idempotencyKey: text('idempotency_key'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_reward_redemptions_citizen').on(table.citizenUserId),
    index('idx_reward_redemptions_reward').on(table.rewardId),
    index('idx_reward_redemptions_created').on(table.createdAt),
    index('idx_reward_redemptions_usage').on(table.usageStatus),
    uniqueIndex('uq_reward_redemptions_verification_token')
      .on(table.verificationToken)
      .where(sql`${table.verificationToken} IS NOT NULL`),
    uniqueIndex('uq_reward_redemptions_citizen_idem')
      .on(table.citizenUserId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
  ]
);

// 39. citizen_reminders (Complete Citizen Reminder records with scheduling, snooze, completion & channel status tracking)
export const citizenReminders = pgTable(
  'citizen_reminders',
  {
    id: serial('id').primaryKey(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    category: text('category').notNull(), // 'appointment_upcoming' | 'token_approaching' | 'application_pending' | 'document_deadline' | 'application_status' | 'complaint_update' | 'reward_expiry' | 'appointment_change'
    priority: text('priority').notNull().default('normal'), // 'low' | 'normal' | 'high' | 'urgent'
    titleEn: text('title_en').notNull(),
    titleKn: text('title_kn').notNull(),
    descriptionEn: text('description_en').notNull(),
    descriptionKn: text('description_kn').notNull(),
    requiredActionEn: text('required_action_en').notNull(),
    requiredActionKn: text('required_action_kn').notNull(),
    referenceType: text('reference_type'), // 'appointment' | 'token' | 'application' | 'complaint' | 'reward' | 'redemption'
    referenceId: integer('reference_id'),
    referenceCode: text('reference_code'),
    targetTab: text('target_tab').notNull().default('overview'),
    scheduledFor: timestamp('scheduled_for').notNull(),
    dueAt: timestamp('due_at'),
    status: text('status').notNull().default('pending'), // 'pending' | 'sent' | 'snoozed' | 'completed' | 'expired'
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at'),
    snoozedUntil: timestamp('snoozed_until'),
    snoozeCount: integer('snooze_count').notNull().default(0),
    completedAt: timestamp('completed_at'),
    lastNotifiedAt: timestamp('last_notified_at'),
    channelsAttempted: text('channels_attempted'),
    inAppStatus: text('in_app_status').notNull().default('pending'), // 'pending' | 'delivered' | 'opted_out' | 'failed' | 'skipped'
    emailStatus: text('email_status').notNull().default('pending'), // 'pending' | 'delivered' | 'not_configured' | 'opted_out' | 'failed' | 'skipped'
    smsStatus: text('sms_status').notNull().default('pending'), // 'pending' | 'submitted' | 'delivered' | 'not_configured' | 'opted_out' | 'failed' | 'skipped'
    dedupeKey: text('dedupe_key').notNull().unique(),
    metadataJson: text('metadata_json'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_citizen_reminders_user_status').on(table.citizenUserId, table.status),
    index('idx_citizen_reminders_user_due').on(table.citizenUserId, table.dueAt),
    index('idx_citizen_reminders_cat_status').on(table.category, table.status),
    index('idx_citizen_reminders_scheduled').on(table.scheduledFor),
  ]
);

// 40. citizen_reminder_preferences (Per-citizen reminder channel & category preferences)
export const citizenReminderPreferences = pgTable('citizen_reminder_preferences', {
  id: serial('id').primaryKey(),
  citizenUserId: integer('citizen_user_id')
    .references(() => users.id)
    .notNull()
    .unique(),
  inAppEnabled: boolean('in_app_enabled').notNull().default(true),
  emailEnabled: boolean('email_enabled').notNull().default(true),
  smsEnabled: boolean('sms_enabled').notNull().default(true),
  categoryAppointmentUpcoming: boolean('category_appointment_upcoming').notNull().default(true),
  categoryTokenApproaching: boolean('category_token_approaching').notNull().default(true),
  categoryApplicationPending: boolean('category_application_pending').notNull().default(true),
  categoryDocumentDeadline: boolean('category_document_deadline').notNull().default(true),
  categoryApplicationStatus: boolean('category_application_status').notNull().default(true),
  categoryComplaintUpdate: boolean('category_complaint_update').notNull().default(true),
  categoryRewardExpiry: boolean('category_reward_expiry').notNull().default(true),
  categoryAppointmentChange: boolean('category_appointment_change').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 41. reminder_delivery_logs (Immutable channel-level delivery audit log for every reminder attempt)
export const reminderDeliveryLogs = pgTable(
  'reminder_delivery_logs',
  {
    id: serial('id').primaryKey(),
    reminderId: integer('reminder_id')
      .references(() => citizenReminders.id, { onDelete: 'cascade' })
      .notNull(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    notificationId: integer('notification_id').references(() => notifications.id),
    channel: text('channel').notNull(), // 'in_app' | 'email' | 'sms'
    status: text('status').notNull(), // 'pending' | 'submitted' | 'delivered' | 'not_configured' | 'opted_out' | 'failed' | 'skipped'
    providerName: text('provider_name'),
    providerMessageId: text('provider_message_id'),
    detail: text('detail'),
    attemptNumber: integer('attempt_number').notNull().default(1),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_reminder_deliv_reminder').on(table.reminderId),
    index('idx_reminder_deliv_citizen').on(table.citizenUserId, table.createdAt),
    index('idx_reminder_deliv_channel_status').on(table.channel, table.status),
  ]
);

// 42. citizen_queue_categories (Administrator-configured Citizen Queue Categories & Priority Rules)
export const citizenQueueCategories = pgTable(
  'citizen_queue_categories',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameKn: text('name_kn').notNull(),
    descriptionEn: text('description_en').notNull().default(''),
    descriptionKn: text('description_kn').notNull().default(''),
    eligibilityRequirementsEn: text('eligibility_requirements_en').notNull().default(''),
    eligibilityRequirementsKn: text('eligibility_requirements_kn').notNull().default(''),
    priorityLevel: text('priority_level').notNull().default('normal'), // 'normal' | 'priority_low' | 'priority_medium' | 'priority_high' | 'priority_urgent'
    priorityScore: integer('priority_score').notNull().default(0), // Separate from Reward Points priority (30/60)
    minAge: integer('min_age'), // e.g., 60 for Senior Citizen (60+), configurable by Administrator
    requiresDocument: boolean('requires_document').notNull().default(false),
    requiresVerification: boolean('requires_verification').notNull().default(false),
    isEnabled: boolean('is_enabled').notNull().default(true),
    isSystemDefault: boolean('is_system_default').notNull().default(false),
    allowMultiple: boolean('allow_multiple').notNull().default(true), // false for General Citizen
    displayOrder: integer('display_order').notNull().default(10),
    createdBy: integer('created_by').references(() => users.id),
    updatedBy: integer('updated_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_citizen_queue_cat_enabled_order').on(table.isEnabled, table.displayOrder),
    index('idx_citizen_queue_cat_priority').on(table.priorityScore),
  ]
);

// 43. citizen_category_selections (Citizen profile category selections & officer/admin verification status)
export const citizenCategorySelections = pgTable(
  'citizen_category_selections',
  {
    id: serial('id').primaryKey(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    categoryId: integer('category_id')
      .references(() => citizenQueueCategories.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('pending'), // 'approved' | 'pending' | 'rejected'
    isActive: boolean('is_active').notNull().default(true),
    declaredAge: integer('declared_age'),
    privateNote: text('private_note'), // Strictly private — NEVER shown on public displays or ESP32 OLED
    supportingDocumentId: integer('supporting_document_id').references(() => uploadedDocuments.id),
    officeId: integer('office_id').references(() => municipalOffices.id), // Verification scope office
    departmentId: integer('department_id').references(() => departments.id), // Verification scope department
    changeRequested: boolean('change_requested').notNull().default(false),
    changeRequestReason: text('change_request_reason'),
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id),
    reviewedByRole: text('reviewed_by_role'), // 'admin' | 'employee'
    reviewRemarks: text('review_remarks'),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_citizen_cat_sel_user_cat').on(table.citizenUserId, table.categoryId),
    index('idx_citizen_cat_sel_user_active').on(table.citizenUserId, table.isActive),
    index('idx_citizen_cat_sel_status').on(table.status, table.isActive),
    index('idx_citizen_cat_sel_office_dept').on(table.officeId, table.departmentId),
  ]
);

// 44. citizen_category_verification_history (Immutable verification & change audit trail)
export const citizenCategoryVerificationHistory = pgTable(
  'citizen_category_verification_history',
  {
    id: serial('id').primaryKey(),
    selectionId: integer('selection_id')
      .references(() => citizenCategorySelections.id, { onDelete: 'cascade' })
      .notNull(),
    citizenUserId: integer('citizen_user_id')
      .references(() => users.id)
      .notNull(),
    categoryId: integer('category_id')
      .references(() => citizenQueueCategories.id, { onDelete: 'cascade' })
      .notNull(),
    action: text('action').notNull(), // 'selected' | 'updated' | 'change_requested' | 'approved' | 'rejected' | 'removed'
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    actorUserId: integer('actor_user_id')
      .references(() => users.id)
      .notNull(),
    actorRole: text('actor_role').notNull(),
    officeId: integer('office_id').references(() => municipalOffices.id),
    departmentId: integer('department_id').references(() => departments.id),
    remarks: text('remarks'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_citizen_cat_hist_selection').on(table.selectionId, table.createdAt),
    index('idx_citizen_cat_hist_citizen').on(table.citizenUserId, table.createdAt),
    index('idx_citizen_cat_hist_office').on(table.officeId, table.departmentId),
  ]
);

// Drizzle Relations
export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  role: one(roles, { fields: [users.roleId], references: [roles.id] }),
  citizenProfile: one(citizenProfiles, { fields: [users.id], references: [citizenProfiles.userId] }),
  employeeProfile: one(employeeProfiles, { fields: [users.id], references: [employeeProfiles.userId] }),
  adminProfile: one(adminProfiles, { fields: [users.id], references: [adminProfiles.userId] }),
  appointments: many(appointments),
  notifications: many(notifications),
}));

export const districtsRelations = relations(districts, ({ many }) => ({
  taluks: many(taluks),
  offices: many(municipalOffices),
}));

export const taluksRelations = relations(taluks, ({ one, many }) => ({
  district: one(districts, { fields: [taluks.districtId], references: [districts.id] }),
  offices: many(municipalOffices),
}));

export const municipalOfficesRelations = relations(municipalOffices, ({ one, many }) => ({
  district: one(districts, { fields: [municipalOffices.districtId], references: [districts.id] }),
  taluk: one(taluks, { fields: [municipalOffices.talukId], references: [taluks.id] }),
  schedules: many(officeSchedules),
  holidays: many(officeHolidays),
  slots: many(appointmentSlots),
  iotDevices: many(iotDevices),
}));

export const departmentsRelations = relations(departments, ({ many }) => ({
  services: many(services),
}));

export const servicesRelations = relations(services, ({ one, many }) => ({
  department: one(departments, { fields: [services.departmentId], references: [departments.id] }),
  documents: many(serviceDocuments),
}));
