import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  applications,
  appointments,
  citizenCategorySelections,
  citizenCategoryVerificationHistory,
  citizenQueueCategories,
  departments,
  municipalOffices,
  priorityApprovals,
  queueTransactions,
  tokens,
  uploadedDocuments,
  users,
} from '../db/schema.ts';
import {
  type AuthRequest,
  getOfficerAssignedDepartmentIds,
  logAudit,
} from './auth.ts';
import { fetchEmployeeDepartmentMap } from './applicationAssignmentService.ts';
import { createInAppNotification } from './notifications.ts';
import { REWARD_PRIORITY_SCORES, type ApplicationPriorityLevel } from './rewardPriorityService.ts';
import { emitQueueUpdate, emitUserNotification } from './socket.ts';

type AuthUser = NonNullable<AuthRequest['authUser']>;

export type CategoryPriorityLevel =
  | 'normal'
  | 'priority_low'
  | 'priority_medium'
  | 'priority_high'
  | 'priority_urgent';

export const ALLOWED_CATEGORY_PRIORITY_LEVELS: readonly CategoryPriorityLevel[] = [
  'normal',
  'priority_low',
  'priority_medium',
  'priority_high',
  'priority_urgent',
] as const;

export const DEFAULT_PRIORITY_SCORE_BY_LEVEL: Record<CategoryPriorityLevel, number> = {
  normal: 0,
  priority_low: 80,
  priority_medium: 90,
  priority_high: 100,
  priority_urgent: 120,
};

export const DEFAULT_CITIZEN_QUEUE_CATEGORIES = [
  {
    code: 'general_citizen',
    nameEn: 'General Citizen',
    nameKn: 'ಸಾಮಾನ್ಯ ನಾಗರಿಕರು',
    descriptionEn: 'Standard municipal queue category for general citizens following normal first-come, first-served queue order.',
    descriptionKn: 'ಸಾಮಾನ್ಯ ನಾಗರಿಕರಿಗೆ ಮೊದಲು ಬಂದವರಿಗೆ ಮೊದಲ ಆದ್ಯತೆ ಕ್ರಮದಲ್ಲಿ ಸೇವೆ ಒದಗಿಸುವ ಸಾಮಾನ್ಯ ಸರತಿ ವರ್ಗ.',
    eligibilityRequirementsEn: 'Applicable to all citizens not requesting special assistance queue priority. No supporting documents or verification required.',
    eligibilityRequirementsKn: 'ವಿಶೇಷ ಸಹಾಯ ಸರತಿ ಆದ್ಯತೆಯನ್ನು ಕೋರದ ಎಲ್ಲಾ ನಾಗರಿಕರಿಗೆ ಅನ್ವಯಿಸುತ್ತದೆ. ಯಾವುದೇ ಪೂರಕ ದಾಖಲೆ ಅಥವಾ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿಲ್ಲ.',
    priorityLevel: 'normal' as CategoryPriorityLevel,
    priorityScore: 0,
    minAge: null as number | null,
    requiresDocument: false,
    requiresVerification: false,
    isEnabled: true,
    isSystemDefault: true,
    allowMultiple: false,
    displayOrder: 1,
  },
  {
    code: 'senior_citizen',
    nameEn: 'Senior Citizen (60+)',
    nameKn: 'ಹಿರಿಯ ನಾಗರಿಕರು',
    descriptionEn: 'Dedicated priority assistance for senior citizens aged 60 years and above.',
    descriptionKn: '60 ವರ್ಷ ಮತ್ತು ಅದಕ್ಕಿಂತ ಮೇಲ್ಪಟ್ಟ ಹಿರಿಯ ನಾಗರಿಕರಿಗೆ ವಿಶೇಷ ಆದ್ಯತಾ ಸಹಾಯ.',
    eligibilityRequirementsEn: 'Citizen must meet the Administrator-configured minimum age (default 60+ years) with valid government age proof (Aadhaar, Senior Citizen ID, Voter ID, or Passport).',
    eligibilityRequirementsKn: 'ಆಡಳಿತಾಧಿಕಾರಿ ನಿಗದಿಪಡಿಸಿದ ಕನಿಷ್ಠ ವಯಸ್ಸು (ಪೂರ್ವನಿಯೋಜಿತ 60+ ವರ್ಷ) ಮತ್ತು ಮಾನ್ಯ ಸರ್ಕಾರಿ ವಯಸ್ಸಿನ ಪುರಾವೆ (ಆಧಾರ್, ಹಿರಿಯ ನಾಗರಿಕ ಗುರುತಿನ ಚೀಟಿ, ಮತದಾರರ ಚೀಟಿ) ಅಗತ್ಯವಿದೆ.',
    priorityLevel: 'priority_high' as CategoryPriorityLevel,
    priorityScore: 100,
    minAge: 60 as number | null,
    requiresDocument: true,
    requiresVerification: true,
    isEnabled: true,
    isSystemDefault: true,
    allowMultiple: true,
    displayOrder: 2,
  },
  {
    code: 'person_with_disability',
    nameEn: 'Person with Disability',
    nameKn: 'ಅಂಗವೈಕಲ್ಯ ಹೊಂದಿರುವವರು',
    descriptionEn: 'Priority municipal queue assistance for Persons with Disabilities (Divyangjan).',
    descriptionKn: 'ಅಂಗವೈಕಲ್ಯ ಹೊಂದಿರುವ ನಾಗರಿಕರಿಗೆ (ದಿವ್ಯಾಂಗರಿಗೆ) ಆದ್ಯತಾ ನಗರ ಪಾಲಿಕೆ ಸರತಿ ಸಹಾಯ.',
    eligibilityRequirementsEn: 'Valid UDID card or Government-issued Disability Certificate required for official verification. All personal details remain strictly confidential.',
    eligibilityRequirementsKn: 'ಅಧಿಕೃತ ಪರಿಶೀಲನೆಗಾಗಿ ಮಾನ್ಯ UDID ಕಾರ್ಡ್ ಅಥವಾ ಸರ್ಕಾರ ನೀಡಿದ ಅಂಗವೈಕಲ್ಯ ಪ್ರಮಾಣಪತ್ರ ಅಗತ್ಯವಿದೆ. ಎಲ್ಲಾ ವೈಯಕ್ತಿಕ ವಿವರಗಳನ್ನು ಗೌಪ್ಯವಾಗಿ ಇಡಲಾಗುತ್ತದೆ.',
    priorityLevel: 'priority_urgent' as CategoryPriorityLevel,
    priorityScore: 120,
    minAge: null as number | null,
    requiresDocument: true,
    requiresVerification: true,
    isEnabled: true,
    isSystemDefault: true,
    allowMultiple: true,
    displayOrder: 3,
  },
  {
    code: 'pregnant_woman',
    nameEn: 'Pregnant Woman',
    nameKn: 'ಗರ್ಭಿಣಿಯರು',
    descriptionEn: 'Priority queue support for expectant mothers visiting municipal service counters.',
    descriptionKn: 'ನಗರ ಪಾಲಿಕೆ ಸೇವಾ ಕೌಂಟರ್‌ಗಳಿಗೆ ಭೇಟಿ ನೀಡುವ ಗರ್ಭಿಣಿಯರಿಗೆ ಆದ್ಯತಾ ಸರತಿ ಸಹಾಯ.',
    eligibilityRequirementsEn: 'Medical maternity card, hospital prescription, or Thayi Card for private officer verification. Personal details are never displayed publicly.',
    eligibilityRequirementsKn: 'ಖಾಸಗಿ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆಗಾಗಿ ತಾಯಿ ಕಾರ್ಡ್, ಆಸ್ಪತ್ರೆ ಚೀಟಿ ಅಥವಾ ವೈದ್ಯಕೀಯ ದಾಖಲೆ ಅಗತ್ಯವಿದೆ. ವೈಯಕ್ತಿಕ ವಿವರಗಳನ್ನು ಸಾರ್ವಜನಿಕವಾಗಿ ಪ್ರದರ್ಶಿಸಲಾಗುವುದಿಲ್ಲ.',
    priorityLevel: 'priority_high' as CategoryPriorityLevel,
    priorityScore: 110,
    minAge: null as number | null,
    requiresDocument: true,
    requiresVerification: true,
    isEnabled: true,
    isSystemDefault: true,
    allowMultiple: true,
    displayOrder: 4,
  },
  {
    code: 'medical_mobility_assistance',
    nameEn: 'Medical or Mobility Assistance',
    nameKn: 'ವೈದ್ಯಕೀಯ ಅಥವಾ ಚಲನವಲನ ಸಹಾಯ ಅಗತ್ಯವಿರುವವರು',
    descriptionEn: 'Urgent queue accommodation for citizens requiring medical care or mobility support.',
    descriptionKn: 'ವೈದ್ಯಕೀಯ ಅಥವಾ ಚಲನವಲನ ಸಹಾಯ ಅಗತ್ಯವಿರುವ ನಾಗರಿಕರಿಗೆ ತುರ್ತು ಆದ್ಯತಾ ಸರತಿ ಸೌಲಭ್ಯ.',
    eligibilityRequirementsEn: 'Doctor certificate, hospital record, or counter verification confirming medical or mobility assistance need. Medical notes remain strictly confidential.',
    eligibilityRequirementsKn: 'ವೈದ್ಯಕೀಯ ಅಥವಾ ಚಲನವಲನ ಸಹಾಯದ ಅಗತ್ಯವನ್ನು ದೃಢೀಕರಿಸುವ ವೈದ್ಯರ ಪ್ರಮಾಣಪತ್ರ ಅಥವಾ ಆಸ್ಪತ್ರೆ ದಾಖಲೆ ಅಗತ್ಯವಿದೆ. ವೈದ್ಯಕೀಯ ಮಾಹಿತಿ ಸಂಪೂರ್ಣ ಗೌಪ್ಯವಾಗಿರುತ್ತದೆ.',
    priorityLevel: 'priority_urgent' as CategoryPriorityLevel,
    priorityScore: 130,
    minAge: null as number | null,
    requiresDocument: true,
    requiresVerification: true,
    isEnabled: true,
    isSystemDefault: true,
    allowMultiple: true,
    displayOrder: 5,
  },
  {
    code: 'other_special_assistance',
    nameEn: 'Other Special Assistance',
    nameKn: 'ಇತರೆ ವಿಶೇಷ ಸಹಾಯ ಅಗತ್ಯವಿರುವವರು',
    descriptionEn: 'Special queue consideration for other officially eligible assistance categories approved by municipal officers.',
    descriptionKn: 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗಳಿಂದ ಅನುಮೋದಿಸಲ್ಪಟ್ಟ ಇತರೆ ವಿಶೇಷ ಸಹಾಯ ಅಗತ್ಯವಿರುವ ನಾಗರಿಕರಿಗೆ ಸರತಿ ಆದ್ಯತೆ.',
    eligibilityRequirementsEn: 'Valid supporting document or municipal counter verification stating the nature of special assistance required.',
    eligibilityRequirementsKn: 'ಅಗತ್ಯವಿರುವ ವಿಶೇಷ ಸಹಾಯವನ್ನು ದೃಢೀಕರಿಸುವ ಮಾನ್ಯ ಪೂರಕ ದಾಖಲೆ ಅಥವಾ ಕೌಂಟರ್ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ.',
    priorityLevel: 'priority_medium' as CategoryPriorityLevel,
    priorityScore: 90,
    minAge: null as number | null,
    requiresDocument: true,
    requiresVerification: true,
    isEnabled: true,
    isSystemDefault: true,
    allowMultiple: true,
    displayOrder: 6,
  },
] as const;

export class CitizenCategoryError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, message: string, code = 'CITIZEN_CATEGORY_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

let seededPromise: Promise<void> | null = null;

export async function ensureCitizenQueueCategoriesSeeded(): Promise<void> {
  if (!seededPromise) {
    seededPromise = (async () => {
      const existing = await db
        .select({ code: citizenQueueCategories.code })
        .from(citizenQueueCategories);
      const existingCodes = new Set(existing.map((r) => r.code));
      const missing = DEFAULT_CITIZEN_QUEUE_CATEGORIES.filter((c) => !existingCodes.has(c.code));
      if (missing.length > 0) {
        await db
          .insert(citizenQueueCategories)
          .values(missing.map((c) => ({ ...c })))
          .onConflictDoNothing();
      }
    })().catch((err) => {
      seededPromise = null;
      throw err;
    });
  }
  await seededPromise;
}

function normalizeCategoryCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

const DISALLOWED_CATEGORY_PATTERNS = [
  /parents?\s+with\s+infants?/i,
  /parents?\s+with\s+young\s+children/i,
  /parents_with_infants?/i,
  /parents_with_young_children/i,
];

function isDisallowedCategoryLabel(text: string): boolean {
  return DISALLOWED_CATEGORY_PATTERNS.some((rx) => rx.test(text));
}

export interface ApprovedCitizenCategoryPriority {
  effectiveScore: number;
  primaryCategoryCode: string | null;
  primaryCategoryNameEn: string | null;
  primaryCategoryNameKn: string | null;
  approvedCategories: Array<{
    selectionId: number;
    categoryId: number;
    code: string;
    nameEn: string;
    nameKn: string;
    priorityLevel: string;
    priorityScore: number;
  }>;
}

/**
 * Computes a citizen's currently active, Administrator-enabled, officially APPROVED
 * Citizen Queue Category priority score.
 *
 * Strictly enforces:
 * - Only Administrator-enabled categories count (`isEnabled === true`).
 * - Verification-required categories ONLY grant priority after `status === 'approved'`.
 * - General Citizen has score 0 and preserves normal queue fairness.
 */
export async function getCitizenApprovedCategoryPriority(
  citizenUserId: number
): Promise<ApprovedCitizenCategoryPriority> {
  await ensureCitizenQueueCategoriesSeeded();

  const rows = await db
    .select({
      selectionId: citizenCategorySelections.id,
      status: citizenCategorySelections.status,
      categoryId: citizenQueueCategories.id,
      code: citizenQueueCategories.code,
      nameEn: citizenQueueCategories.nameEn,
      nameKn: citizenQueueCategories.nameKn,
      priorityLevel: citizenQueueCategories.priorityLevel,
      priorityScore: citizenQueueCategories.priorityScore,
      requiresVerification: citizenQueueCategories.requiresVerification,
      isEnabled: citizenQueueCategories.isEnabled,
    })
    .from(citizenCategorySelections)
    .innerJoin(citizenQueueCategories, eq(citizenCategorySelections.categoryId, citizenQueueCategories.id))
    .where(
      and(
        eq(citizenCategorySelections.citizenUserId, citizenUserId),
        eq(citizenCategorySelections.isActive, true),
        eq(citizenQueueCategories.isEnabled, true)
      )
    )
    .orderBy(desc(citizenQueueCategories.priorityScore), asc(citizenQueueCategories.displayOrder));

  const approved = rows.filter((r) => {
    if (r.requiresVerification) {
      return r.status === 'approved';
    }
    return r.status === 'approved';
  });

  const prioritized = approved.filter((r) => r.priorityScore > 0);
  const top = prioritized[0] || approved[0] || null;

  return {
    effectiveScore: prioritized.length > 0 ? Math.max(...prioritized.map((p) => p.priorityScore)) : 0,
    primaryCategoryCode: top?.code || null,
    primaryCategoryNameEn: top?.nameEn || null,
    primaryCategoryNameKn: top?.nameKn || null,
    approvedCategories: approved.map((a) => ({
      selectionId: a.selectionId,
      categoryId: a.categoryId,
      code: a.code,
      nameEn: a.nameEn,
      nameKn: a.nameKn,
      priorityLevel: a.priorityLevel,
      priorityScore: a.priorityScore,
    })),
  };
}

/**
 * Recomputes priorityScore on a citizen's active waiting/booked/confirmed tokens while
 * preserving Reward Points priority (30/60) and per-token statutory priority approvals
 * completely separately.
 */
export async function recomputeCitizenActiveTokensPriority(params: {
  citizenUserId: number;
  actorUserId: number;
  reasonNote?: string;
}): Promise<number> {
  const approvedPriority = await getCitizenApprovedCategoryPriority(params.citizenUserId);

  const activeTokens = await db
    .select({
      token: tokens,
      applicationPriorityLevel: applications.priorityLevel,
    })
    .from(tokens)
    .leftJoin(applications, eq(applications.appointmentId, tokens.appointmentId))
    .where(
      and(
        eq(tokens.citizenUserId, params.citizenUserId),
        inArray(tokens.status, ['booked', 'confirmed', 'waiting'])
      )
    );

  if (activeTokens.length === 0) return 0;

  const tokenIds = activeTokens.map((t) => t.token.id);
  const approvedTokenOverrides = await db
    .select({
      tokenId: priorityApprovals.tokenId,
      priorityCategory: priorityApprovals.priorityCategory,
    })
    .from(priorityApprovals)
    .where(and(inArray(priorityApprovals.tokenId, tokenIds), eq(priorityApprovals.status, 'approved')));

  const tokenOverrideMap = new Map<number, { score: number; category: string }>();
  for (const ov of approvedTokenOverrides) {
    const score = ov.priorityCategory === 'medical_emergency' ? 150 : 100;
    const prev = tokenOverrideMap.get(ov.tokenId);
    if (!prev || score > prev.score) {
      tokenOverrideMap.set(ov.tokenId, { score, category: ov.priorityCategory });
    }
  }

  let updatedCount = 0;
  const touchedOffices = new Set<number>();

  for (const row of activeTokens) {
    const rewardLevel = (row.applicationPriorityLevel || 'normal') as ApplicationPriorityLevel;
    const rewardScore = REWARD_PRIORITY_SCORES[rewardLevel] ?? 0;
    const tokenOverride = tokenOverrideMap.get(row.token.id);
    const tokenOverrideScore = tokenOverride?.score ?? 0;
    const categoryScore = approvedPriority.effectiveScore;

    const nextScore = Math.max(rewardScore, tokenOverrideScore, categoryScore);
    let nextCategory: string | null = null;
    if (tokenOverrideScore >= categoryScore && tokenOverrideScore > 0 && tokenOverride) {
      nextCategory = tokenOverride.category;
    } else if (categoryScore > 0 && approvedPriority.primaryCategoryCode) {
      nextCategory = approvedPriority.primaryCategoryCode;
    } else if (rewardScore > 0) {
      nextCategory = rewardLevel === 'first_priority' ? 'reward_first_priority' : 'reward_second_priority';
    }

    if (row.token.priorityScore !== nextScore || row.token.priorityCategory !== nextCategory) {
      await db
        .update(tokens)
        .set({
          priorityScore: nextScore,
          priorityCategory: nextCategory,
        })
        .where(eq(tokens.id, row.token.id));

      await db.insert(queueTransactions).values({
        tokenId: row.token.id,
        actorUserId: params.actorUserId,
        fromStatus: row.token.status,
        toStatus: row.token.status,
        notes:
          params.reasonNote ||
          (nextScore > 0
            ? `Queue priority updated (score ${nextScore}) following verified citizen category status.`
            : 'Queue priority normalized to standard queue fairness.'),
      });

      touchedOffices.add(row.token.officeId);
      updatedCount += 1;
    }
  }

  for (const officeId of touchedOffices) {
    emitQueueUpdate(officeId, {
      action: 'citizen_category_priority_updated',
      citizenUserId: params.citizenUserId,
    });
  }

  return updatedCount;
}

// =========================================================================
// 1. ADMINISTRATOR CATEGORY MANAGEMENT & MONITORING
// =========================================================================

export async function getAdminCitizenCategoriesOverview(params?: {
  statusFilter?: string;
  categoryId?: number | null;
  search?: string;
}) {
  await ensureCitizenQueueCategoriesSeeded();

  const [allCategories, allSelections, allHistory] = await Promise.all([
    db
      .select()
      .from(citizenQueueCategories)
      .orderBy(asc(citizenQueueCategories.displayOrder), asc(citizenQueueCategories.id)),
    db
      .select({
        sel: citizenCategorySelections,
        categoryCode: citizenQueueCategories.code,
        categoryNameEn: citizenQueueCategories.nameEn,
        categoryNameKn: citizenQueueCategories.nameKn,
        categoryPriorityLevel: citizenQueueCategories.priorityLevel,
        categoryPriorityScore: citizenQueueCategories.priorityScore,
        categoryMinAge: citizenQueueCategories.minAge,
        categoryRequiresDocument: citizenQueueCategories.requiresDocument,
        categoryRequiresVerification: citizenQueueCategories.requiresVerification,
        citizenName: users.fullName,
        citizenEmail: users.email,
        citizenMobile: users.mobile,
        officeNameEn: municipalOffices.nameEn,
        officeNameKn: municipalOffices.nameKn,
        departmentNameEn: departments.nameEn,
        departmentNameKn: departments.nameKn,
        docOriginalName: uploadedDocuments.originalName,
        docVerificationStatus: uploadedDocuments.verificationStatus,
      })
      .from(citizenCategorySelections)
      .innerJoin(citizenQueueCategories, eq(citizenCategorySelections.categoryId, citizenQueueCategories.id))
      .innerJoin(users, eq(citizenCategorySelections.citizenUserId, users.id))
      .leftJoin(municipalOffices, eq(citizenCategorySelections.officeId, municipalOffices.id))
      .leftJoin(departments, eq(citizenCategorySelections.departmentId, departments.id))
      .leftJoin(uploadedDocuments, eq(citizenCategorySelections.supportingDocumentId, uploadedDocuments.id))
      .where(eq(citizenCategorySelections.isActive, true))
      .orderBy(desc(citizenCategorySelections.updatedAt))
      .limit(400),
    db
      .select({
        hist: citizenCategoryVerificationHistory,
        categoryNameEn: citizenQueueCategories.nameEn,
        categoryNameKn: citizenQueueCategories.nameKn,
        citizenName: users.fullName,
      })
      .from(citizenCategoryVerificationHistory)
      .innerJoin(
        citizenQueueCategories,
        eq(citizenCategoryVerificationHistory.categoryId, citizenQueueCategories.id)
      )
      .innerJoin(users, eq(citizenCategoryVerificationHistory.citizenUserId, users.id))
      .orderBy(desc(citizenCategoryVerificationHistory.createdAt))
      .limit(100),
  ]);

  // Resolve reviewer & actor display names
  const userIdsToResolve = new Set<number>();
  for (const row of allSelections) {
    if (row.sel.reviewedByUserId) userIdsToResolve.add(row.sel.reviewedByUserId);
  }
  for (const row of allHistory) {
    userIdsToResolve.add(row.hist.actorUserId);
  }
  const actorNameMap = new Map<number, string>();
  if (userIdsToResolve.size > 0) {
    const actorRows = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(inArray(users.id, Array.from(userIdsToResolve)));
    for (const a of actorRows) actorNameMap.set(a.id, a.fullName);
  }

  // Category-wise citizen counts
  const countsByCategory = new Map<
    number,
    { total: number; approved: number; pending: number; rejected: number }
  >();
  const distinctCitizens = new Set<number>();

  let pendingRequests = 0;
  let approvedRequests = 0;
  let rejectedRequests = 0;

  for (const row of allSelections) {
    distinctCitizens.add(row.sel.citizenUserId);
    const bucket = countsByCategory.get(row.sel.categoryId) || {
      total: 0,
      approved: 0,
      pending: 0,
      rejected: 0,
    };
    bucket.total += 1;
    if (row.sel.status === 'approved') bucket.approved += 1;
    else if (row.sel.status === 'pending') bucket.pending += 1;
    else if (row.sel.status === 'rejected') bucket.rejected += 1;
    countsByCategory.set(row.sel.categoryId, bucket);

    if (row.categoryRequiresVerification || row.categoryCode !== 'general_citizen') {
      if (row.sel.status === 'pending') pendingRequests += 1;
      else if (row.sel.status === 'approved') approvedRequests += 1;
      else if (row.sel.status === 'rejected') rejectedRequests += 1;
    }
  }

  const enrichedCategories = allCategories.map((cat) => {
    const c = countsByCategory.get(cat.id) || { total: 0, approved: 0, pending: 0, rejected: 0 };
    return {
      ...cat,
      citizenCounts: c,
    };
  });

  // Filter selections for the Requests table
  let filteredRequests = allSelections.map((row) => ({
    id: row.sel.id,
    citizenUserId: row.sel.citizenUserId,
    citizenName: row.citizenName,
    citizenEmail: row.citizenEmail,
    categoryId: row.sel.categoryId,
    categoryCode: row.categoryCode,
    categoryNameEn: row.categoryNameEn,
    categoryNameKn: row.categoryNameKn,
    priorityLevel: row.categoryPriorityLevel,
    priorityScore: row.categoryPriorityScore,
    minAge: row.categoryMinAge,
    requiresDocument: row.categoryRequiresDocument,
    requiresVerification: row.categoryRequiresVerification,
    status: row.sel.status,
    declaredAge: row.sel.declaredAge,
    privateNote: row.sel.privateNote,
    supportingDocumentId: row.sel.supportingDocumentId,
    supportingDocumentName: row.docOriginalName || null,
    supportingDocumentStatus: row.docVerificationStatus || null,
    officeId: row.sel.officeId,
    officeNameEn: row.officeNameEn || null,
    officeNameKn: row.officeNameKn || null,
    departmentId: row.sel.departmentId,
    departmentNameEn: row.departmentNameEn || null,
    departmentNameKn: row.departmentNameKn || null,
    changeRequested: row.sel.changeRequested,
    changeRequestReason: row.sel.changeRequestReason,
    reviewedByUserId: row.sel.reviewedByUserId,
    reviewedByName: row.sel.reviewedByUserId ? actorNameMap.get(row.sel.reviewedByUserId) || null : null,
    reviewedByRole: row.sel.reviewedByRole,
    reviewRemarks: row.sel.reviewRemarks,
    reviewedAt: row.sel.reviewedAt,
    createdAt: row.sel.createdAt,
    updatedAt: row.sel.updatedAt,
  }));

  if (params?.statusFilter && params.statusFilter !== 'all') {
    filteredRequests = filteredRequests.filter((r) => r.status === params.statusFilter);
  }
  if (params?.categoryId) {
    filteredRequests = filteredRequests.filter((r) => r.categoryId === params.categoryId);
  }
  if (params?.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    filteredRequests = filteredRequests.filter((r) =>
      [
        r.citizenName,
        r.citizenEmail,
        r.categoryNameEn,
        r.categoryNameKn,
        r.officeNameEn || '',
        r.departmentNameEn || '',
        r.reviewRemarks || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  return {
    stats: {
      totalCategories: allCategories.length,
      enabledCategories: allCategories.filter((c) => c.isEnabled).length,
      disabledCategories: allCategories.filter((c) => !c.isEnabled).length,
      totalCitizensCategorized: distinctCitizens.size,
      totalActiveSelections: allSelections.length,
      pendingRequests,
      approvedRequests,
      rejectedRequests,
    },
    categories: enrichedCategories,
    requests: filteredRequests,
    history: allHistory.map((h) => ({
      id: h.hist.id,
      selectionId: h.hist.selectionId,
      citizenUserId: h.hist.citizenUserId,
      citizenName: h.citizenName,
      categoryId: h.hist.categoryId,
      categoryNameEn: h.categoryNameEn,
      categoryNameKn: h.categoryNameKn,
      action: h.hist.action,
      previousStatus: h.hist.previousStatus,
      newStatus: h.hist.newStatus,
      actorUserId: h.hist.actorUserId,
      actorName: actorNameMap.get(h.hist.actorUserId) || `User #${h.hist.actorUserId}`,
      actorRole: h.hist.actorRole,
      remarks: h.hist.remarks,
      createdAt: h.hist.createdAt,
    })),
  };
}

export interface UpsertCitizenCategoryPayload {
  code?: string;
  nameEn?: string;
  nameKn?: string;
  descriptionEn?: string;
  descriptionKn?: string;
  eligibilityRequirementsEn?: string;
  eligibilityRequirementsKn?: string;
  priorityLevel?: CategoryPriorityLevel;
  priorityScore?: number;
  minAge?: number | null;
  requiresDocument?: boolean;
  requiresVerification?: boolean;
  isEnabled?: boolean;
  allowMultiple?: boolean;
  displayOrder?: number;
}

export async function createAdminCitizenCategory(params: {
  actor: AuthUser;
  payload: UpsertCitizenCategoryPayload;
  ipAddress?: string;
}) {
  await ensureCitizenQueueCategoriesSeeded();

  const nameEn = String(params.payload.nameEn || '').trim();
  const nameKn = String(params.payload.nameKn || '').trim();
  if (!nameEn || nameEn.length < 2 || nameEn.length > 120) {
    throw new CitizenCategoryError(400, 'Category English name is required (2–120 characters).');
  }
  if (!nameKn || nameKn.length < 2 || nameKn.length > 160) {
    throw new CitizenCategoryError(400, 'Category Kannada name is required (2–160 characters).');
  }
  if (isDisallowedCategoryLabel(nameEn) || isDisallowedCategoryLabel(String(params.payload.code || ''))) {
    throw new CitizenCategoryError(
      400,
      'This category is excluded by KA Municipal Queue policy (Parents with Infants / Young Children are not permitted).'
    );
  }

  const code = normalizeCategoryCode(params.payload.code || nameEn);
  if (!code || code.length < 2) {
    throw new CitizenCategoryError(400, 'A valid category code is required.');
  }

  const [dup] = await db
    .select({ id: citizenQueueCategories.id })
    .from(citizenQueueCategories)
    .where(eq(citizenQueueCategories.code, code))
    .limit(1);
  if (dup) {
    throw new CitizenCategoryError(409, `A category with code "${code}" already exists.`);
  }

  const priorityLevel: CategoryPriorityLevel = ALLOWED_CATEGORY_PRIORITY_LEVELS.includes(
    params.payload.priorityLevel as CategoryPriorityLevel
  )
    ? (params.payload.priorityLevel as CategoryPriorityLevel)
    : 'priority_medium';

  const rawScore =
    params.payload.priorityScore !== undefined
      ? Math.floor(Number(params.payload.priorityScore))
      : DEFAULT_PRIORITY_SCORE_BY_LEVEL[priorityLevel];

  if (!Number.isInteger(rawScore) || rawScore < 0 || rawScore > 200) {
    throw new CitizenCategoryError(400, 'Priority score must be an integer between 0 and 200.');
  }

  let minAge: number | null = null;
  if (params.payload.minAge !== undefined && params.payload.minAge !== null && String(params.payload.minAge) !== '') {
    const parsedAge = Math.floor(Number(params.payload.minAge));
    if (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      throw new CitizenCategoryError(400, 'Minimum age eligibility must be between 1 and 120.');
    }
    minAge = parsedAge;
  }

  const displayOrder =
    params.payload.displayOrder !== undefined && Number.isFinite(Number(params.payload.displayOrder))
      ? Math.max(1, Math.min(999, Math.floor(Number(params.payload.displayOrder))))
      : 20;

  const [created] = await db
    .insert(citizenQueueCategories)
    .values({
      code,
      nameEn,
      nameKn,
      descriptionEn: String(params.payload.descriptionEn || '').trim().slice(0, 500),
      descriptionKn: String(params.payload.descriptionKn || '').trim().slice(0, 500),
      eligibilityRequirementsEn: String(params.payload.eligibilityRequirementsEn || '').trim().slice(0, 800),
      eligibilityRequirementsKn: String(params.payload.eligibilityRequirementsKn || '').trim().slice(0, 800),
      priorityLevel,
      priorityScore: priorityLevel === 'normal' ? 0 : rawScore,
      minAge,
      requiresDocument: Boolean(params.payload.requiresDocument),
      requiresVerification:
        params.payload.requiresVerification !== undefined
          ? Boolean(params.payload.requiresVerification)
          : priorityLevel !== 'normal',
      isEnabled: params.payload.isEnabled !== undefined ? Boolean(params.payload.isEnabled) : true,
      isSystemDefault: false,
      allowMultiple: params.payload.allowMultiple !== undefined ? Boolean(params.payload.allowMultiple) : true,
      displayOrder,
      createdBy: params.actor.id,
      updatedBy: params.actor.id,
    })
    .returning();

  await logAudit({
    actorUserId: params.actor.id,
    actorRole: params.actor.role,
    action: 'CITIZEN_QUEUE_CATEGORY_CREATED',
    entityType: 'citizen_queue_categories',
    entityId: created.id,
    newValue: {
      code: created.code,
      nameEn: created.nameEn,
      nameKn: created.nameKn,
      priorityLevel: created.priorityLevel,
      priorityScore: created.priorityScore,
      minAge: created.minAge,
      requiresDocument: created.requiresDocument,
      requiresVerification: created.requiresVerification,
      isEnabled: created.isEnabled,
    },
    ipAddress: params.ipAddress,
  });

  return created;
}

export async function updateAdminCitizenCategory(params: {
  actor: AuthUser;
  categoryId: number;
  payload: UpsertCitizenCategoryPayload;
  ipAddress?: string;
}) {
  await ensureCitizenQueueCategoriesSeeded();

  const [existing] = await db
    .select()
    .from(citizenQueueCategories)
    .where(eq(citizenQueueCategories.id, params.categoryId))
    .limit(1);

  if (!existing) {
    throw new CitizenCategoryError(404, 'Citizen Queue Category not found.');
  }

  const nameEn =
    params.payload.nameEn !== undefined ? String(params.payload.nameEn).trim() : existing.nameEn;
  const nameKn =
    params.payload.nameKn !== undefined ? String(params.payload.nameKn).trim() : existing.nameKn;

  if (!nameEn || nameEn.length < 2 || nameEn.length > 120) {
    throw new CitizenCategoryError(400, 'Category English name must be 2–120 characters.');
  }
  if (!nameKn || nameKn.length < 2 || nameKn.length > 160) {
    throw new CitizenCategoryError(400, 'Category Kannada name must be 2–160 characters.');
  }
  if (isDisallowedCategoryLabel(nameEn)) {
    throw new CitizenCategoryError(
      400,
      'This category is excluded by KA Municipal Queue policy (Parents with Infants / Young Children are not permitted).'
    );
  }

  const priorityLevel: CategoryPriorityLevel =
    params.payload.priorityLevel !== undefined
      ? ALLOWED_CATEGORY_PRIORITY_LEVELS.includes(params.payload.priorityLevel)
        ? params.payload.priorityLevel
        : (() => {
            throw new CitizenCategoryError(400, 'Invalid priority level.');
          })()
      : (existing.priorityLevel as CategoryPriorityLevel);

  let priorityScore =
    params.payload.priorityScore !== undefined
      ? Math.floor(Number(params.payload.priorityScore))
      : existing.priorityScore;

  if (!Number.isInteger(priorityScore) || priorityScore < 0 || priorityScore > 200) {
    throw new CitizenCategoryError(400, 'Priority score must be an integer between 0 and 200.');
  }
  if (existing.code === 'general_citizen') {
    priorityScore = 0;
  }

  let minAge = existing.minAge;
  if (params.payload.minAge !== undefined) {
    if (params.payload.minAge === null || String(params.payload.minAge) === '') {
      minAge = null;
    } else {
      const parsedAge = Math.floor(Number(params.payload.minAge));
      if (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120) {
        throw new CitizenCategoryError(400, 'Minimum age eligibility must be between 1 and 120.');
      }
      minAge = parsedAge;
    }
  }

  const displayOrder =
    params.payload.displayOrder !== undefined && Number.isFinite(Number(params.payload.displayOrder))
      ? Math.max(1, Math.min(999, Math.floor(Number(params.payload.displayOrder))))
      : existing.displayOrder;

  const nextIsEnabled =
    params.payload.isEnabled !== undefined ? Boolean(params.payload.isEnabled) : existing.isEnabled;

  // Prevent disabling General Citizen so citizens always have a fallback standard category
  if (existing.code === 'general_citizen' && !nextIsEnabled) {
    throw new CitizenCategoryError(
      400,
      'General Citizen is the baseline queue category and must remain enabled.'
    );
  }

  const [updated] = await db
    .update(citizenQueueCategories)
    .set({
      nameEn,
      nameKn,
      descriptionEn:
        params.payload.descriptionEn !== undefined
          ? String(params.payload.descriptionEn).trim().slice(0, 500)
          : existing.descriptionEn,
      descriptionKn:
        params.payload.descriptionKn !== undefined
          ? String(params.payload.descriptionKn).trim().slice(0, 500)
          : existing.descriptionKn,
      eligibilityRequirementsEn:
        params.payload.eligibilityRequirementsEn !== undefined
          ? String(params.payload.eligibilityRequirementsEn).trim().slice(0, 800)
          : existing.eligibilityRequirementsEn,
      eligibilityRequirementsKn:
        params.payload.eligibilityRequirementsKn !== undefined
          ? String(params.payload.eligibilityRequirementsKn).trim().slice(0, 800)
          : existing.eligibilityRequirementsKn,
      priorityLevel: existing.code === 'general_citizen' ? 'normal' : priorityLevel,
      priorityScore,
      minAge,
      requiresDocument:
        params.payload.requiresDocument !== undefined
          ? Boolean(params.payload.requiresDocument)
          : existing.requiresDocument,
      requiresVerification:
        existing.code === 'general_citizen'
          ? false
          : params.payload.requiresVerification !== undefined
          ? Boolean(params.payload.requiresVerification)
          : existing.requiresVerification,
      isEnabled: nextIsEnabled,
      allowMultiple:
        existing.code === 'general_citizen'
          ? false
          : params.payload.allowMultiple !== undefined
          ? Boolean(params.payload.allowMultiple)
          : existing.allowMultiple,
      displayOrder,
      updatedBy: params.actor.id,
      updatedAt: new Date(),
    })
    .where(eq(citizenQueueCategories.id, existing.id))
    .returning();

  await logAudit({
    actorUserId: params.actor.id,
    actorRole: params.actor.role,
    action: 'CITIZEN_QUEUE_CATEGORY_UPDATED',
    entityType: 'citizen_queue_categories',
    entityId: updated.id,
    previousValue: {
      nameEn: existing.nameEn,
      nameKn: existing.nameKn,
      priorityLevel: existing.priorityLevel,
      priorityScore: existing.priorityScore,
      minAge: existing.minAge,
      requiresDocument: existing.requiresDocument,
      requiresVerification: existing.requiresVerification,
      isEnabled: existing.isEnabled,
    },
    newValue: {
      nameEn: updated.nameEn,
      nameKn: updated.nameKn,
      priorityLevel: updated.priorityLevel,
      priorityScore: updated.priorityScore,
      minAge: updated.minAge,
      requiresDocument: updated.requiresDocument,
      requiresVerification: updated.requiresVerification,
      isEnabled: updated.isEnabled,
    },
    ipAddress: params.ipAddress,
  });

  // If priority score or enabled status changed, recompute active tokens for affected approved citizens
  if (existing.priorityScore !== updated.priorityScore || existing.isEnabled !== updated.isEnabled) {
    const affectedCitizens = await db
      .select({ citizenUserId: citizenCategorySelections.citizenUserId })
      .from(citizenCategorySelections)
      .where(
        and(
          eq(citizenCategorySelections.categoryId, updated.id),
          eq(citizenCategorySelections.isActive, true),
          eq(citizenCategorySelections.status, 'approved')
        )
      );

    for (const row of affectedCitizens) {
      await recomputeCitizenActiveTokensPriority({
        citizenUserId: row.citizenUserId,
        actorUserId: params.actor.id,
        reasonNote: `Queue priority recalculated after Administrator updated category "${updated.nameEn}".`,
      });
    }
  }

  return updated;
}

// =========================================================================
// 2. CITIZEN CATEGORY SELECTION & PROFILE INTEGRATION
// =========================================================================

export async function getCitizenCategoryPortalState(citizenUserId: number) {
  await ensureCitizenQueueCategoriesSeeded();

  const [enabledCategories, mySelections, myHistory, myDocs, latestAppt] = await Promise.all([
    db
      .select()
      .from(citizenQueueCategories)
      .where(eq(citizenQueueCategories.isEnabled, true))
      .orderBy(asc(citizenQueueCategories.displayOrder), asc(citizenQueueCategories.id)),
    db
      .select({
        sel: citizenCategorySelections,
        categoryCode: citizenQueueCategories.code,
        categoryNameEn: citizenQueueCategories.nameEn,
        categoryNameKn: citizenQueueCategories.nameKn,
        categoryPriorityLevel: citizenQueueCategories.priorityLevel,
        categoryPriorityScore: citizenQueueCategories.priorityScore,
        categoryMinAge: citizenQueueCategories.minAge,
        categoryRequiresDocument: citizenQueueCategories.requiresDocument,
        categoryRequiresVerification: citizenQueueCategories.requiresVerification,
        categoryIsEnabled: citizenQueueCategories.isEnabled,
        officeNameEn: municipalOffices.nameEn,
        officeNameKn: municipalOffices.nameKn,
        departmentNameEn: departments.nameEn,
        departmentNameKn: departments.nameKn,
        docOriginalName: uploadedDocuments.originalName,
        docVerificationStatus: uploadedDocuments.verificationStatus,
      })
      .from(citizenCategorySelections)
      .innerJoin(citizenQueueCategories, eq(citizenCategorySelections.categoryId, citizenQueueCategories.id))
      .leftJoin(municipalOffices, eq(citizenCategorySelections.officeId, municipalOffices.id))
      .leftJoin(departments, eq(citizenCategorySelections.departmentId, departments.id))
      .leftJoin(uploadedDocuments, eq(citizenCategorySelections.supportingDocumentId, uploadedDocuments.id))
      .where(
        and(
          eq(citizenCategorySelections.citizenUserId, citizenUserId),
          eq(citizenCategorySelections.isActive, true)
        )
      )
      .orderBy(asc(citizenQueueCategories.displayOrder)),
    db
      .select({
        hist: citizenCategoryVerificationHistory,
        categoryNameEn: citizenQueueCategories.nameEn,
        categoryNameKn: citizenQueueCategories.nameKn,
      })
      .from(citizenCategoryVerificationHistory)
      .innerJoin(
        citizenQueueCategories,
        eq(citizenCategoryVerificationHistory.categoryId, citizenQueueCategories.id)
      )
      .where(eq(citizenCategoryVerificationHistory.citizenUserId, citizenUserId))
      .orderBy(desc(citizenCategoryVerificationHistory.createdAt))
      .limit(30),
    db
      .select({
        id: uploadedDocuments.id,
        originalName: uploadedDocuments.originalName,
        verificationStatus: uploadedDocuments.verificationStatus,
        createdAt: uploadedDocuments.createdAt,
      })
      .from(uploadedDocuments)
      .where(
        and(
          eq(uploadedDocuments.citizenUserId, citizenUserId),
          eq(uploadedDocuments.isDeleted, false)
        )
      )
      .orderBy(desc(uploadedDocuments.createdAt))
      .limit(30),
    db
      .select({
        officeId: appointments.officeId,
        departmentId: appointments.departmentId,
      })
      .from(appointments)
      .where(eq(appointments.citizenUserId, citizenUserId))
      .orderBy(desc(appointments.createdAt))
      .limit(1),
  ]);

  const approvedPriority = await getCitizenApprovedCategoryPriority(citizenUserId);

  const reviewerIds = Array.from(
    new Set(
      mySelections
        .map((s) => s.sel.reviewedByUserId)
        .filter((id): id is number => typeof id === 'number')
    )
  );
  const reviewerNameMap = new Map<number, string>();
  if (reviewerIds.length > 0) {
    const revRows = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(inArray(users.id, reviewerIds));
    for (const r of revRows) reviewerNameMap.set(r.id, r.fullName);
  }

  return {
    categories: enabledCategories,
    selections: mySelections.map((s) => ({
      id: s.sel.id,
      categoryId: s.sel.categoryId,
      categoryCode: s.categoryCode,
      categoryNameEn: s.categoryNameEn,
      categoryNameKn: s.categoryNameKn,
      priorityLevel: s.categoryPriorityLevel,
      priorityScore: s.categoryPriorityScore,
      minAge: s.categoryMinAge,
      requiresDocument: s.categoryRequiresDocument,
      requiresVerification: s.categoryRequiresVerification,
      isEnabled: s.categoryIsEnabled,
      status: s.sel.status,
      declaredAge: s.sel.declaredAge,
      privateNote: s.sel.privateNote,
      supportingDocumentId: s.sel.supportingDocumentId,
      supportingDocumentName: s.docOriginalName || null,
      supportingDocumentStatus: s.docVerificationStatus || null,
      officeId: s.sel.officeId,
      officeNameEn: s.officeNameEn || null,
      officeNameKn: s.officeNameKn || null,
      departmentId: s.sel.departmentId,
      departmentNameEn: s.departmentNameEn || null,
      departmentNameKn: s.departmentNameKn || null,
      changeRequested: s.sel.changeRequested,
      changeRequestReason: s.sel.changeRequestReason,
      reviewedByName: s.sel.reviewedByUserId ? reviewerNameMap.get(s.sel.reviewedByUserId) || null : null,
      reviewedByRole: s.sel.reviewedByRole,
      reviewRemarks: s.sel.reviewRemarks,
      reviewedAt: s.sel.reviewedAt,
      createdAt: s.sel.createdAt,
      updatedAt: s.sel.updatedAt,
    })),
    approvedPriority,
    suggestedScope: latestAppt[0] || null,
    availableDocuments: myDocs,
    history: myHistory.map((h) => ({
      id: h.hist.id,
      selectionId: h.hist.selectionId,
      categoryId: h.hist.categoryId,
      categoryNameEn: h.categoryNameEn,
      categoryNameKn: h.categoryNameKn,
      action: h.hist.action,
      previousStatus: h.hist.previousStatus,
      newStatus: h.hist.newStatus,
      actorRole: h.hist.actorRole,
      remarks: h.hist.remarks,
      createdAt: h.hist.createdAt,
    })),
  };
}

export async function saveCitizenCategorySelections(params: {
  citizenUserId: number;
  categoryIds: number[];
  declaredAge?: number | null;
  privateNote?: string | null;
  supportingDocumentId?: number | null;
  officeId?: number | null;
  departmentId?: number | null;
  isChangeRequest?: boolean;
  changeRequestReason?: string | null;
  ipAddress?: string;
}) {
  await ensureCitizenQueueCategoriesSeeded();

  const cleanIds = Array.from(
    new Set(
      (Array.isArray(params.categoryIds) ? params.categoryIds : [])
        .map((id) => Math.floor(Number(id)))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );

  if (cleanIds.length === 0) {
    throw new CitizenCategoryError(400, 'Please select at least one Citizen Queue Category.');
  }

  const chosenCategories = await db
    .select()
    .from(citizenQueueCategories)
    .where(and(inArray(citizenQueueCategories.id, cleanIds), eq(citizenQueueCategories.isEnabled, true)));

  if (chosenCategories.length !== cleanIds.length) {
    throw new CitizenCategoryError(
      400,
      'One or more selected categories are disabled or unavailable. Please refresh and try again.'
    );
  }

  // If General Citizen is mixed with special categories, drop General Citizen automatically
  const hasSpecial = chosenCategories.some((c) => c.allowMultiple !== false && c.code !== 'general_citizen');
  const finalCategories = hasSpecial
    ? chosenCategories.filter((c) => c.code !== 'general_citizen')
    : chosenCategories;

  const needsVerificationAny = finalCategories.some((c) => c.requiresVerification);

  // Validate declared age against minAge (e.g., Senior Citizen 60+)
  let declaredAge: number | null = null;
  if (params.declaredAge !== undefined && params.declaredAge !== null && String(params.declaredAge) !== '') {
    const parsedAge = Math.floor(Number(params.declaredAge));
    if (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      throw new CitizenCategoryError(400, 'Please enter a valid age between 1 and 120.');
    }
    declaredAge = parsedAge;
  }

  for (const cat of finalCategories) {
    if (cat.minAge !== null && cat.minAge > 0) {
      if (declaredAge === null) {
        throw new CitizenCategoryError(
          400,
          `Please enter your age to apply for "${cat.nameEn}" (minimum age ${cat.minAge}+ required).`
        );
      }
      if (declaredAge < cat.minAge) {
        throw new CitizenCategoryError(
          400,
          `"${cat.nameEn}" requires minimum age ${cat.minAge}+ years. Entered age (${declaredAge}) does not meet eligibility.`
        );
      }
    }
  }

  // Validate supporting document ownership if supplied
  let verifiedSupportingDocId: number | null = null;
  if (params.supportingDocumentId) {
    const docId = Math.floor(Number(params.supportingDocumentId));
    if (!Number.isInteger(docId) || docId <= 0) {
      throw new CitizenCategoryError(400, 'Invalid supporting document selection.');
    }
    const [docRow] = await db
      .select({ id: uploadedDocuments.id })
      .from(uploadedDocuments)
      .where(
        and(
          eq(uploadedDocuments.id, docId),
          eq(uploadedDocuments.citizenUserId, params.citizenUserId),
          eq(uploadedDocuments.isDeleted, false)
        )
      )
      .limit(1);
    if (!docRow) {
      throw new CitizenCategoryError(403, 'Selected supporting document does not belong to your account.');
    }
    verifiedSupportingDocId = docRow.id;
  }

  // Determine office & department scope for Officer verification
  let scopedOfficeId: number | null = params.officeId ? Math.floor(Number(params.officeId)) : null;
  let scopedDeptId: number | null = params.departmentId ? Math.floor(Number(params.departmentId)) : null;

  if (!scopedOfficeId || !scopedDeptId) {
    const [latestAppt] = await db
      .select({ officeId: appointments.officeId, departmentId: appointments.departmentId })
      .from(appointments)
      .where(eq(appointments.citizenUserId, params.citizenUserId))
      .orderBy(desc(appointments.createdAt))
      .limit(1);
    if (latestAppt) {
      scopedOfficeId = scopedOfficeId || latestAppt.officeId;
      scopedDeptId = scopedDeptId || latestAppt.departmentId;
    }
  }

  if (scopedOfficeId) {
    const [off] = await db
      .select({ id: municipalOffices.id })
      .from(municipalOffices)
      .where(and(eq(municipalOffices.id, scopedOfficeId), eq(municipalOffices.isActive, true)))
      .limit(1);
    if (!off) throw new CitizenCategoryError(400, 'Selected municipal office is invalid.');
  }
  if (scopedDeptId) {
    const [dep] = await db
      .select({ id: departments.id })
      .from(departments)
      .where(and(eq(departments.id, scopedDeptId), eq(departments.isActive, true)))
      .limit(1);
    if (!dep) throw new CitizenCategoryError(400, 'Selected municipal department is invalid.');
  }

  if (needsVerificationAny && (!scopedOfficeId || !scopedDeptId)) {
    throw new CitizenCategoryError(
      400,
      'Please select your Municipal Office and Department so the assigned Municipal Officer can verify your priority category.'
    );
  }

  const privateNote = params.privateNote ? String(params.privateNote).trim().slice(0, 500) : null;
  const changeReason = params.changeRequestReason
    ? String(params.changeRequestReason).trim().slice(0, 400)
    : null;

  const existingRows = await db
    .select()
    .from(citizenCategorySelections)
    .where(eq(citizenCategorySelections.citizenUserId, params.citizenUserId));

  const existingByCatId = new Map(existingRows.map((r) => [r.categoryId, r]));
  const finalCatIdSet = new Set(finalCategories.map((c) => c.id));
  const now = new Date();

  await db.transaction(async (tx) => {
    // 1. Deactivate categories no longer selected
    for (const prev of existingRows) {
      if (prev.isActive && !finalCatIdSet.has(prev.categoryId)) {
        await tx
          .update(citizenCategorySelections)
          .set({
            isActive: false,
            changeRequested: false,
            updatedAt: now,
          })
          .where(eq(citizenCategorySelections.id, prev.id));

        await tx.insert(citizenCategoryVerificationHistory).values({
          selectionId: prev.id,
          citizenUserId: params.citizenUserId,
          categoryId: prev.categoryId,
          action: 'removed',
          previousStatus: prev.status,
          newStatus: prev.status,
          actorUserId: params.citizenUserId,
          actorRole: 'citizen',
          officeId: prev.officeId,
          departmentId: prev.departmentId,
          remarks: changeReason || 'Citizen updated their category selection.',
        });
      }
    }

    // 2. Upsert each selected category — NEVER auto-approving verification-required categories
    for (const cat of finalCategories) {
      const prev = existingByCatId.get(cat.id);
      const keepApproved =
        Boolean(prev) &&
        prev!.isActive &&
        prev!.status === 'approved' &&
        !params.isChangeRequest &&
        (prev!.declaredAge ?? null) === (cat.minAge ? declaredAge : prev!.declaredAge ?? null) &&
        (verifiedSupportingDocId === null || verifiedSupportingDocId === prev!.supportingDocumentId);

      const nextStatus = !cat.requiresVerification
        ? 'approved'
        : keepApproved
        ? 'approved'
        : 'pending';

      const docToStore = verifiedSupportingDocId ?? prev?.supportingDocumentId ?? null;
      const ageToStore = cat.minAge !== null ? declaredAge : null;

      if (prev) {
        const [updatedSel] = await tx
          .update(citizenCategorySelections)
          .set({
            status: nextStatus,
            isActive: true,
            declaredAge: ageToStore,
            privateNote: privateNote !== null ? privateNote : prev.privateNote,
            supportingDocumentId: docToStore,
            officeId: scopedOfficeId ?? prev.officeId,
            departmentId: scopedDeptId ?? prev.departmentId,
            changeRequested: Boolean(params.isChangeRequest && cat.requiresVerification),
            changeRequestReason: params.isChangeRequest ? changeReason : prev.changeRequestReason,
            ...(nextStatus === 'pending'
              ? { reviewedByUserId: null, reviewedByRole: null, reviewRemarks: null, reviewedAt: null }
              : {}),
            updatedAt: now,
          })
          .where(eq(citizenCategorySelections.id, prev.id))
          .returning();

        const changed =
          !prev.isActive ||
          prev.status !== nextStatus ||
          Boolean(params.isChangeRequest) ||
          prev.supportingDocumentId !== docToStore ||
          prev.declaredAge !== ageToStore;

        if (changed) {
          await tx.insert(citizenCategoryVerificationHistory).values({
            selectionId: updatedSel.id,
            citizenUserId: params.citizenUserId,
            categoryId: cat.id,
            action: params.isChangeRequest ? 'change_requested' : 'updated',
            previousStatus: prev.status,
            newStatus: nextStatus,
            actorUserId: params.citizenUserId,
            actorRole: 'citizen',
            officeId: updatedSel.officeId,
            departmentId: updatedSel.departmentId,
            remarks:
              changeReason ||
              (nextStatus === 'pending'
                ? 'Submitted for official Municipal Officer verification.'
                : 'Category active on citizen profile.'),
          });
        }
      } else {
        const [insertedSel] = await tx
          .insert(citizenCategorySelections)
          .values({
            citizenUserId: params.citizenUserId,
            categoryId: cat.id,
            status: nextStatus,
            isActive: true,
            declaredAge: ageToStore,
            privateNote,
            supportingDocumentId: docToStore,
            officeId: scopedOfficeId,
            departmentId: scopedDeptId,
            changeRequested: Boolean(params.isChangeRequest && cat.requiresVerification),
            changeRequestReason: params.isChangeRequest ? changeReason : null,
            reviewedAt: nextStatus === 'approved' ? now : null,
            reviewRemarks:
              nextStatus === 'approved' ? 'No verification required for this category.' : null,
          })
          .returning();

        await tx.insert(citizenCategoryVerificationHistory).values({
          selectionId: insertedSel.id,
          citizenUserId: params.citizenUserId,
          categoryId: cat.id,
          action: params.isChangeRequest ? 'change_requested' : 'selected',
          previousStatus: null,
          newStatus: nextStatus,
          actorUserId: params.citizenUserId,
          actorRole: 'citizen',
          officeId: insertedSel.officeId,
          departmentId: insertedSel.departmentId,
          remarks:
            changeReason ||
            (nextStatus === 'pending'
              ? 'Selected by citizen; pending Municipal Officer verification before priority applies.'
              : 'Selected by citizen.'),
        });
      }
    }
  });

  await logAudit({
    actorUserId: params.citizenUserId,
    actorRole: 'citizen',
    action: params.isChangeRequest ? 'CITIZEN_CATEGORY_CHANGE_REQUESTED' : 'CITIZEN_CATEGORY_SELECTED',
    entityType: 'citizen_category_selections',
    entityId: params.citizenUserId,
    newValue: {
      categoryCodes: finalCategories.map((c) => c.code),
      officeId: scopedOfficeId,
      departmentId: scopedDeptId,
      hasSupportingDocument: Boolean(verifiedSupportingDocId),
    },
    ipAddress: params.ipAddress,
  });

  // Recompute citizen's active waiting tokens (will ONLY grant priority for approved categories)
  await recomputeCitizenActiveTokensPriority({
    citizenUserId: params.citizenUserId,
    actorUserId: params.citizenUserId,
    reasonNote: 'Queue priority synchronized with citizen profile category verification status.',
  });

  return getCitizenCategoryPortalState(params.citizenUserId);
}

// =========================================================================
// 3. MUNICIPAL OFFICER & ADMIN PRIORITY VERIFICATION (STRICTLY SCOPED)
// =========================================================================

async function resolveOfficerScope(actor: AuthUser): Promise<{
  isAdmin: boolean;
  officeId: number | null;
  departmentIds: number[];
}> {
  if (actor.role === 'admin') {
    return { isAdmin: true, officeId: null, departmentIds: [] };
  }
  if (!actor.employeeProfile) {
    throw new CitizenCategoryError(403, 'Municipal Officer profile assignment is required.');
  }
  const deptMap = await fetchEmployeeDepartmentMap([actor.id]);
  let departmentIds = (deptMap.get(actor.id) || []).map((d) => d.departmentId);
  if (departmentIds.length === 0) {
    departmentIds = getOfficerAssignedDepartmentIds(actor);
  }
  return {
    isAdmin: false,
    officeId: actor.employeeProfile.officeId,
    departmentIds,
  };
}

async function officerCanAccessSelection(
  scope: { isAdmin: boolean; officeId: number | null; departmentIds: number[] },
  selection: typeof citizenCategorySelections.$inferSelect
): Promise<boolean> {
  if (scope.isAdmin) return true;
  if (!scope.officeId || scope.departmentIds.length === 0) return false;

  // Direct office & department scope match on the selection request
  if (
    selection.officeId === scope.officeId &&
    selection.departmentId !== null &&
    scope.departmentIds.includes(selection.departmentId)
  ) {
    return true;
  }

  // Otherwise check if the citizen has an appointment/token in this officer's exact office & assigned departments
  // (and selection isn't explicitly scoped to a different office)
  if (selection.officeId !== null && selection.officeId !== scope.officeId) {
    return false;
  }

  const [matchingToken] = await db
    .select({ id: tokens.id })
    .from(tokens)
    .where(
      and(
        eq(tokens.citizenUserId, selection.citizenUserId),
        eq(tokens.officeId, scope.officeId),
        inArray(tokens.departmentId, scope.departmentIds)
      )
    )
    .limit(1);

  if (matchingToken) return true;

  const [matchingAppt] = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.citizenUserId, selection.citizenUserId),
        eq(appointments.officeId, scope.officeId),
        inArray(appointments.departmentId, scope.departmentIds)
      )
    )
    .limit(1);

  return Boolean(matchingAppt);
}

export async function getOfficerCitizenCategoryRequests(params: {
  actor: AuthUser;
  statusFilter?: string;
  search?: string;
}) {
  await ensureCitizenQueueCategoriesSeeded();
  const scope = await resolveOfficerScope(params.actor);

  const allRows = await db
    .select({
      sel: citizenCategorySelections,
      categoryCode: citizenQueueCategories.code,
      categoryNameEn: citizenQueueCategories.nameEn,
      categoryNameKn: citizenQueueCategories.nameKn,
      categoryPriorityLevel: citizenQueueCategories.priorityLevel,
      categoryPriorityScore: citizenQueueCategories.priorityScore,
      categoryMinAge: citizenQueueCategories.minAge,
      categoryRequiresDocument: citizenQueueCategories.requiresDocument,
      categoryRequiresVerification: citizenQueueCategories.requiresVerification,
      citizenName: users.fullName,
      citizenEmail: users.email,
      officeNameEn: municipalOffices.nameEn,
      officeNameKn: municipalOffices.nameKn,
      departmentNameEn: departments.nameEn,
      departmentNameKn: departments.nameKn,
      docOriginalName: uploadedDocuments.originalName,
      docVerificationStatus: uploadedDocuments.verificationStatus,
    })
    .from(citizenCategorySelections)
    .innerJoin(citizenQueueCategories, eq(citizenCategorySelections.categoryId, citizenQueueCategories.id))
    .innerJoin(users, eq(citizenCategorySelections.citizenUserId, users.id))
    .leftJoin(municipalOffices, eq(citizenCategorySelections.officeId, municipalOffices.id))
    .leftJoin(departments, eq(citizenCategorySelections.departmentId, departments.id))
    .leftJoin(uploadedDocuments, eq(citizenCategorySelections.supportingDocumentId, uploadedDocuments.id))
    .where(
      and(
        eq(citizenCategorySelections.isActive, true),
        or(
          eq(citizenQueueCategories.requiresVerification, true),
          sql`${citizenQueueCategories.code} <> 'general_citizen'`
        )
      )
    )
    .orderBy(desc(citizenCategorySelections.updatedAt))
    .limit(250);

  // Enforce strict office & department scope for Municipal Officers
  const scopedRows: typeof allRows = [];
  if (scope.isAdmin) {
    scopedRows.push(...allRows);
  } else if (scope.officeId && scope.departmentIds.length > 0) {
    // Batch-fetch citizen IDs with appointments/tokens in this officer's office & departments
    const [tokCitizens, apptCitizens] = await Promise.all([
      db
        .select({ citizenUserId: tokens.citizenUserId })
        .from(tokens)
        .where(and(eq(tokens.officeId, scope.officeId), inArray(tokens.departmentId, scope.departmentIds))),
      db
        .select({ citizenUserId: appointments.citizenUserId })
        .from(appointments)
        .where(
          and(
            eq(appointments.officeId, scope.officeId),
            inArray(appointments.departmentId, scope.departmentIds)
          )
        ),
    ]);
    const scopedCitizenIds = new Set<number>([
      ...tokCitizens.map((r) => r.citizenUserId),
      ...apptCitizens.map((r) => r.citizenUserId),
    ]);

    for (const r of allRows) {
      const directMatch =
        r.sel.officeId === scope.officeId &&
        r.sel.departmentId !== null &&
        scope.departmentIds.includes(r.sel.departmentId);
      const citizenActivityMatch =
        (r.sel.officeId === null || r.sel.officeId === scope.officeId) &&
        scopedCitizenIds.has(r.sel.citizenUserId);
      if (directMatch || citizenActivityMatch) {
        scopedRows.push(r);
      }
    }
  }

  const selectionIds = scopedRows.map((r) => r.sel.id);
  const historyRows =
    selectionIds.length > 0
      ? await db
          .select({
            hist: citizenCategoryVerificationHistory,
            categoryNameEn: citizenQueueCategories.nameEn,
            categoryNameKn: citizenQueueCategories.nameKn,
            citizenName: users.fullName,
          })
          .from(citizenCategoryVerificationHistory)
          .innerJoin(
            citizenQueueCategories,
            eq(citizenCategoryVerificationHistory.categoryId, citizenQueueCategories.id)
          )
          .innerJoin(users, eq(citizenCategoryVerificationHistory.citizenUserId, users.id))
          .where(inArray(citizenCategoryVerificationHistory.selectionId, selectionIds))
          .orderBy(desc(citizenCategoryVerificationHistory.createdAt))
          .limit(80)
      : [];

  const actorIds = new Set<number>();
  for (const r of scopedRows) if (r.sel.reviewedByUserId) actorIds.add(r.sel.reviewedByUserId);
  for (const h of historyRows) actorIds.add(h.hist.actorUserId);

  const actorMap = new Map<number, string>();
  if (actorIds.size > 0) {
    const actorUsers = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(inArray(users.id, Array.from(actorIds)));
    for (const a of actorUsers) actorMap.set(a.id, a.fullName);
  }

  const counts = {
    total: scopedRows.length,
    pending: scopedRows.filter((r) => r.sel.status === 'pending').length,
    approved: scopedRows.filter((r) => r.sel.status === 'approved').length,
    rejected: scopedRows.filter((r) => r.sel.status === 'rejected').length,
  };

  let filtered = scopedRows.map((row) => ({
    id: row.sel.id,
    citizenUserId: row.sel.citizenUserId,
    citizenName: row.citizenName,
    citizenEmail: row.citizenEmail,
    categoryId: row.sel.categoryId,
    categoryCode: row.categoryCode,
    categoryNameEn: row.categoryNameEn,
    categoryNameKn: row.categoryNameKn,
    priorityLevel: row.categoryPriorityLevel,
    priorityScore: row.categoryPriorityScore,
    minAge: row.categoryMinAge,
    requiresDocument: row.categoryRequiresDocument,
    status: row.sel.status,
    declaredAge: row.sel.declaredAge,
    privateNote: row.sel.privateNote,
    supportingDocumentId: row.sel.supportingDocumentId,
    supportingDocumentName: row.docOriginalName || null,
    supportingDocumentStatus: row.docVerificationStatus || null,
    officeId: row.sel.officeId,
    officeNameEn: row.officeNameEn || null,
    officeNameKn: row.officeNameKn || null,
    departmentId: row.sel.departmentId,
    departmentNameEn: row.departmentNameEn || null,
    departmentNameKn: row.departmentNameKn || null,
    changeRequested: row.sel.changeRequested,
    changeRequestReason: row.sel.changeRequestReason,
    reviewedByName: row.sel.reviewedByUserId ? actorMap.get(row.sel.reviewedByUserId) || null : null,
    reviewedByRole: row.sel.reviewedByRole,
    reviewRemarks: row.sel.reviewRemarks,
    reviewedAt: row.sel.reviewedAt,
    createdAt: row.sel.createdAt,
    updatedAt: row.sel.updatedAt,
  }));

  if (params.statusFilter && params.statusFilter !== 'all') {
    filtered = filtered.filter((r) => r.status === params.statusFilter);
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter((r) =>
      [r.citizenName, r.citizenEmail, r.categoryNameEn, r.categoryNameKn, r.reviewRemarks || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  return {
    counts,
    requests: filtered,
    history: historyRows.map((h) => ({
      id: h.hist.id,
      selectionId: h.hist.selectionId,
      citizenName: h.citizenName,
      categoryNameEn: h.categoryNameEn,
      categoryNameKn: h.categoryNameKn,
      action: h.hist.action,
      previousStatus: h.hist.previousStatus,
      newStatus: h.hist.newStatus,
      actorName: actorMap.get(h.hist.actorUserId) || `User #${h.hist.actorUserId}`,
      actorRole: h.hist.actorRole,
      remarks: h.hist.remarks,
      createdAt: h.hist.createdAt,
    })),
  };
}

export async function reviewCitizenCategorySelection(params: {
  actor: AuthUser;
  selectionId: number;
  decision: 'approved' | 'rejected';
  reviewRemarks?: string;
  ipAddress?: string;
}) {
  await ensureCitizenQueueCategoriesSeeded();

  if (params.decision !== 'approved' && params.decision !== 'rejected') {
    throw new CitizenCategoryError(400, 'Decision must be "approved" or "rejected".');
  }

  const cleanRemarks = String(params.reviewRemarks || '').trim().slice(0, 500);
  if (params.decision === 'rejected' && !cleanRemarks) {
    throw new CitizenCategoryError(400, 'Please provide a clear reason when rejecting a priority category request.');
  }

  const [row] = await db
    .select({
      sel: citizenCategorySelections,
      cat: citizenQueueCategories,
    })
    .from(citizenCategorySelections)
    .innerJoin(citizenQueueCategories, eq(citizenCategorySelections.categoryId, citizenQueueCategories.id))
    .where(eq(citizenCategorySelections.id, params.selectionId))
    .limit(1);

  if (!row || !row.sel.isActive) {
    throw new CitizenCategoryError(404, 'Citizen category verification request not found.');
  }

  const scope = await resolveOfficerScope(params.actor);
  const allowed = await officerCanAccessSelection(scope, row.sel);
  if (!allowed) {
    throw new CitizenCategoryError(
      403,
      'Access denied. Municipal Officers can only verify citizen category requests within their assigned municipal office and departments.'
    );
  }

  const now = new Date();
  const prevStatus = row.sel.status;

  const [updated] = await db.transaction(async (tx) => {
    const upd = await tx
      .update(citizenCategorySelections)
      .set({
        status: params.decision,
        changeRequested: false,
        reviewedByUserId: params.actor.id,
        reviewedByRole: params.actor.role,
        reviewRemarks:
          cleanRemarks ||
          (params.decision === 'approved'
            ? 'Verified and approved by municipal authority.'
            : 'Rejected after verification review.'),
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(citizenCategorySelections.id, row.sel.id))
      .returning();

    await tx.insert(citizenCategoryVerificationHistory).values({
      selectionId: row.sel.id,
      citizenUserId: row.sel.citizenUserId,
      categoryId: row.sel.categoryId,
      action: params.decision,
      previousStatus: prevStatus,
      newStatus: params.decision,
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      officeId: row.sel.officeId ?? scope.officeId,
      departmentId: row.sel.departmentId ?? scope.departmentIds[0] ?? null,
      remarks:
        cleanRemarks ||
        (params.decision === 'approved'
          ? 'Verified and approved.'
          : 'Verification request rejected.'),
    });

    return upd;
  });

  // Synchronize active waiting tokens with newly approved/rejected priority status
  const tokensUpdated = await recomputeCitizenActiveTokensPriority({
    citizenUserId: row.sel.citizenUserId,
    actorUserId: params.actor.id,
    reasonNote:
      params.decision === 'approved'
        ? `Citizen Queue Category approved (${row.cat.nameEn}) by ${params.actor.role}.`
        : `Citizen Queue Category rejected (${row.cat.nameEn}) by ${params.actor.role}.`,
  });

  await logAudit({
    actorUserId: params.actor.id,
    actorRole: params.actor.role,
    action:
      params.decision === 'approved'
        ? 'CITIZEN_CATEGORY_VERIFICATION_APPROVED'
        : 'CITIZEN_CATEGORY_VERIFICATION_REJECTED',
    entityType: 'citizen_category_selections',
    entityId: row.sel.id,
    previousValue: { status: prevStatus, categoryCode: row.cat.code },
    newValue: {
      status: params.decision,
      categoryCode: row.cat.code,
      reviewRemarks: updated.reviewRemarks,
      tokensUpdated,
    },
    ipAddress: params.ipAddress,
  });

  // Notify citizen privately in-app (never broadcast sensitive category info publicly)
  const notif = await createInAppNotification({
    userId: row.sel.citizenUserId,
    title:
      params.decision === 'approved'
        ? `Citizen Queue Category Approved: ${row.cat.nameEn}`
        : `Citizen Queue Category Update: ${row.cat.nameEn}`,
    message:
      params.decision === 'approved'
        ? `Your "${row.cat.nameEn}" category has been verified and approved. Queue priority rules now apply automatically to your active municipal tokens.`
        : `Your "${row.cat.nameEn}" verification request was not approved. Reason: ${updated.reviewRemarks || 'Please review eligibility requirements.'}`,
    type: 'queue',
  });
  emitUserNotification(row.sel.citizenUserId, {
    id: notif.id,
    title: notif.title,
    message: notif.message,
    type: 'queue',
    createdAt: notif.createdAt,
  });

  return { selection: updated, tokensUpdated };
}
