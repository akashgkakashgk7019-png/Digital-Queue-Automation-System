import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  applications,
  appointments,
  auditLogs,
  citizenProfiles,
  civicComplaints,
  complaintAssignments,
  departments,
  employeeProfiles,
  municipalOffices,
  redeemableRewards,
  rewardCategoryRules,
  rewardClaims,
  rewardPoints,
  rewardRedemptions,
  services,
  systemSettings,
  users,
} from '../db/schema.ts';
import { type AuthenticatedUser as AuthUser, logAudit } from './auth.ts';
import { createInAppNotification } from './notifications.ts';
import { getRewardPriorityConfig } from './rewardPriorityService.ts';

export type ComplaintRewardStatus = 'pending' | 'eligible' | 'claimed' | 'not_eligible';

export class RewardWalletError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, message: string, code = 'REWARD_WALLET_ERROR') {
    super(message);
    this.name = 'RewardWalletError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const DEFAULT_CATEGORY_REWARD_RULES: Array<{
  category: string;
  labelEn: string;
  labelKn: string;
  points: number;
}> = [
  { category: 'garbage_overflow', labelEn: 'Garbage Overflow', labelKn: 'ಕಸ ತುಂಬಿರುವಿಕೆ', points: 25 },
  { category: 'illegal_dumping', labelEn: 'Illegal Dumping', labelKn: 'ಅಕ್ರಮ ಕಸ ವಿಲೇವಾರಿ', points: 30 },
  { category: 'drainage', labelEn: 'Drainage / UGD Problem', labelKn: 'ಒಳಚರಂಡಿ / ಯುಜಿಡಿ ಸಮಸ್ಯೆ', points: 25 },
  { category: 'road_damage', labelEn: 'Road Damage / Pothole', labelKn: 'ರಸ್ತೆ ಹಾನಿ / ಗುಂಡಿ', points: 30 },
  { category: 'streetlight', labelEn: 'Streetlight Failure', labelKn: 'ಬೀದಿ ದೀಪ ಸಮಸ್ಯೆ', points: 20 },
  { category: 'water_supply', labelEn: 'Water Supply / Leakage', labelKn: 'ನೀರು ಸರಬರಾಜು / ಸೋರಿಕೆ', points: 25 },
  { category: 'illegal_construction', labelEn: 'Illegal Construction', labelKn: 'ಅಕ್ರಮ ನಿರ್ಮಾಣ', points: 35 },
  { category: 'other', labelEn: 'Other Civic Issue', labelKn: 'ಇತರ ನಾಗರಿಕ ಸಮಸ್ಯೆ', points: 20 },
];

const ALLOWED_REWARD_CATEGORIES = new Set([
  'municipal_benefit',
  'civic_recognition',
  'eco_voucher',
  'service_waiver',
  'heritage_tourism',
  'eco_sustainability',
  'library_sports',
  'community_event',
]);

const DEFAULT_REDEEMABLE_REWARDS: Array<{
  code: string;
  titleEn: string;
  titleKn: string;
  descriptionEn: string;
  descriptionKn: string;
  category: string;
  requiredPoints: number;
  maxRedemptionsPerCitizen: number | null;
  totalStockLimit: number | null;
  validityDays: number;
  participatingLocations: string;
  termsAndConditions: string;
}> = [
  // ---- 4 Existing Default Rewards (Preserved) ----
  {
    code: 'KA-RWD-CERT-01',
    titleEn: 'Karnataka Civic Champion Digital Certificate',
    titleKn: 'ಕರ್ನಾಟಕ ನಾಗರಿಕ ಚಾಂಪಿಯನ್ ಡಿಜಿಟಲ್ ಪ್ರಮಾಣಪತ್ರ',
    descriptionEn: 'Official DMA digital recognition certificate honoring verified civic contributions.',
    descriptionKn: 'ಪರಿಶೀಲಿತ ನಾಗರಿಕ ಕೊಡುಗೆಗಳನ್ನು ಗೌರವಿಸುವ ಅಧಿಕೃತ ಡಿಎಂಎ ಡಿಜಿಟಲ್ ಪ್ರಮಾಣಪತ್ರ.',
    category: 'civic_recognition',
    requiredPoints: 25,
    maxRedemptionsPerCitizen: 3,
    totalStockLimit: null,
    validityDays: 365,
    participatingLocations: 'Karnataka Municipal Digital Portal & Authorized Municipal Offices',
    termsAndConditions: 'Non-transferable digital certificate issued to the redeeming Citizen. Verifiable via QR code.',
  },
  {
    code: 'KA-RWD-PARK-02',
    titleEn: 'Municipal Park & Public Library Annual Pass',
    titleKn: 'ನಗರ ಪಾಲಿಕೆ ಉದ್ಯಾನ ಮತ್ತು ಸಾರ್ವಜನಿಕ ಗ್ರಂಥಾಲಯ ವಾರ್ಷಿಕ ಪಾಸ್',
    descriptionEn: 'Access pass for participating municipal parks and digital reading rooms authorized by Municipal Administration.',
    descriptionKn: 'ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತದಿಂದ ಅನುಮೋದಿತ ಉದ್ಯಾನಗಳು ಮತ್ತು ಸಾರ್ವಜನಿಕ ಗ್ರಂಥಾಲಯಗಳಿಗೆ ವಾರ್ಷಿಕ ಪ್ರವೇಶ ಪಾಸ್.',
    category: 'municipal_benefit',
    requiredPoints: 40,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 500,
    validityDays: 365,
    participatingLocations: 'Participating Municipal Parks & Public Reading Rooms (Admin-Authorized List)',
    termsAndConditions: 'Valid only at participating municipal locations authorized by the Municipal Administrator. Present QR pass with valid ID.',
  },
  {
    code: 'KA-RWD-ECO-03',
    titleEn: 'Clean City Green Karnataka Compost & Sapling Kit',
    titleKn: 'ಸ್ವಚ್ಛ ನಗರ ಹಸಿರು ಕರ್ನಾಟಕ ಗೊಬ್ಬರ ಮತ್ತು ಸಸಿ ಕಿಟ್',
    descriptionEn: 'Municipal nursery voucher for native tree saplings and home composting bins at participating municipal nurseries.',
    descriptionKn: 'ಸ್ಥಳೀಯ ಸಸಿಗಳು ಮತ್ತು ಮನೆ ಕಾಂಪೋಸ್ಟ್ ಬಿನ್‌ಗಳಿಗಾಗಿ ಅನುಮೋದಿತ ನಗರ ಪಾಲಿಕೆ ನರ್ಸರಿ ವೋಚರ್.',
    category: 'eco_voucher',
    requiredPoints: 60,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 300,
    validityDays: 90,
    participatingLocations: 'Participating Municipal Horticulture Nurseries & Ward Eco-Desks',
    termsAndConditions: 'Single-use voucher redeemable once before expiry at participating municipal nurseries subject to seasonal sapling availability.',
  },
  {
    code: 'KA-RWD-FEE-04',
    titleEn: 'Municipal Service Fee Concession Voucher (₹100)',
    titleKn: 'ನಗರ ಪಾಲಿಕೆ ಸೇವಾ ಶುಲ್ಕ ರಿಯಾಯಿತಿ ವೋಚರ್ (₹100)',
    descriptionEn: 'One-time ₹100 concession voucher toward eligible municipal certificate or utility fees at authorized counters.',
    descriptionKn: 'ಅರ್ಹ ನಗರ ಪಾಲಿಕೆ ಪ್ರಮಾಣಪತ್ರ ಅಥವಾ ಸೇವಾ ಶುಲ್ಕಗಳಿಗೆ ಒಂದು ಬಾರಿ ₹100 ರಿಯಾಯಿತಿ ವೋಚರ್.',
    category: 'service_waiver',
    requiredPoints: 100,
    maxRedemptionsPerCitizen: 1,
    totalStockLimit: 200,
    validityDays: 180,
    participatingLocations: 'Authorized Municipal Service Counters (Karnataka Municipal Queue Offices)',
    termsAndConditions: 'Single-use ₹100 concession on eligible municipal service fees only. Cannot be exchanged for cash. Valid until expiry date.',
  },

  // ---- 12 New Admin-Configurable Redeemable Rewards ----
  {
    code: 'KA-RWD-HERIT-05',
    titleEn: 'Historical Heritage Entry Pass',
    titleKn: 'ಐತಿಹಾಸಿಕ ಪರಂಪರೆ ತಾಣ ಪ್ರವೇಶ ಪಾಸ್',
    descriptionEn: 'Free or discounted entry to participating historical places officially authorized by Municipal Administration.',
    descriptionKn: 'ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತದಿಂದ ಅನುಮೋದಿತ ಭಾಗವಹಿಸುವ ಐತಿಹಾಸಿಕ ಸ್ಥಳಗಳಿಗೆ ಉಚಿತ ಅಥವಾ ರಿಯಾಯಿತಿ ಪ್ರವೇಶ.',
    category: 'heritage_tourism',
    requiredPoints: 60,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 250,
    validityDays: 90,
    participatingLocations: 'Admin-Configured Participating Historical Heritage Sites (Subject to Official Authorization)',
    termsAndConditions: 'Valid only at participating historical heritage locations with an active municipal partnership/authorization. Single-use QR verification required at entry.',
  },
  {
    code: 'KA-RWD-MUSEUM-06',
    titleEn: 'Museum Entry Pass',
    titleKn: 'ವಸ್ತುಸಂಗ್ರಹಾಲಯ ಪ್ರವೇಶ ಪಾಸ್',
    descriptionEn: 'Free or discounted entry at participating museums officially authorized under the Citizen Rewards program.',
    descriptionKn: 'ನಾಗರಿಕ ಬಹುಮಾನ ಯೋಜನೆಯಡಿ ಅನುಮೋದಿತ ಭಾಗವಹಿಸುವ ವಸ್ತುಸಂಗ್ರಹಾಲಯಗಳಿಗೆ ಉಚಿತ ಅಥವಾ ರಿಯಾಯಿತಿ ಪ್ರವೇಶ.',
    category: 'heritage_tourism',
    requiredPoints: 50,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 300,
    validityDays: 90,
    participatingLocations: 'Admin-Configured Participating Municipal & Partner Museums',
    termsAndConditions: 'Valid only at participating museums officially listed by the Administrator. Present digital QR pass for single-use entry verification.',
  },
  {
    code: 'KA-RWD-ZOO-07',
    titleEn: 'Zoo Entry Pass',
    titleKn: 'ಮೃಗಾಲಯ ಪ್ರವೇಶ ಪಾಸ್',
    descriptionEn: 'Discounted entry to participating zoos with official municipal authorization.',
    descriptionKn: 'ಅಧಿಕೃತ ನಗರ ಪಾಲಿಕೆ ಸಹಭಾಗಿತ್ವವಿರುವ ಭಾಗವಹಿಸುವ ಮೃಗಾಲಯಗಳಿಗೆ ರಿಯಾಯಿತಿ ಪ್ರವೇಶ ಪಾಸ್.',
    category: 'heritage_tourism',
    requiredPoints: 55,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 250,
    validityDays: 90,
    participatingLocations: 'Admin-Configured Participating Zoos (Official Authorization Required)',
    termsAndConditions: 'Applicable exclusively at participating zoos authorized by the Administrator. Non-transferable and valid for single-use QR validation before expiry.',
  },
  {
    code: 'KA-RWD-TOUR-08',
    titleEn: 'Tourist Place Discount Voucher',
    titleKn: 'ಪ್ರವಾಸಿ ತಾಣ ರಿಯಾಯಿತಿ ವೋಚರ್',
    descriptionEn: 'Special discounts at participating tourist destinations officially authorized by Municipal Administration.',
    descriptionKn: 'ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತದಿಂದ ಅನುಮೋದಿತ ಭಾಗವಹಿಸುವ ಪ್ರವಾಸಿ ತಾಣಗಳಲ್ಲಿ ವಿಶೇಷ ರಿಯಾಯಿತಿ ವೋಚರ್.',
    category: 'heritage_tourism',
    requiredPoints: 70,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 200,
    validityDays: 90,
    participatingLocations: 'Admin-Configured Participating Tourist Destinations',
    termsAndConditions: 'Redeemable only at officially authorized participating tourist destinations listed by the Administrator. Single-use QR scan required.',
  },
  {
    code: 'KA-RWD-PLANT-09',
    titleEn: 'Green Karnataka Plant Kit',
    titleKn: 'ಹಸಿರು ಕರ್ನಾಟಕ ಸಸಿ ಕಿಟ್',
    descriptionEn: 'Free native saplings and starter gardening kit redeemable at participating municipal horticulture counters.',
    descriptionKn: 'ಭಾಗವಹಿಸುವ ನಗರ ಪಾಲಿಕೆ ತೋಟಗಾರಿಕೆ ಕೇಂದ್ರಗಳಲ್ಲಿ ಉಚಿತ ಸಸಿಗಳು ಮತ್ತು ತೋಟಗಾರಿಕೆ ಕಿಟ್.',
    category: 'eco_sustainability',
    requiredPoints: 35,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 400,
    validityDays: 60,
    participatingLocations: 'Participating Municipal Nurseries & Green Karnataka Distribution Counters',
    termsAndConditions: 'Collect in person at a participating municipal nursery counter before the expiry date by presenting your digital QR pass.',
  },
  {
    code: 'KA-RWD-ECOKIT-10',
    titleEn: 'Eco-Friendly Gift Kit',
    titleKn: 'ಪರಿಸರ ಸ್ನೇಹಿ ಉಡುಗೊರೆ ಕಿಟ್',
    descriptionEn: 'Reusable cloth bags, steel/reusable bottles, and eco-friendly utility kit from participating municipal counters.',
    descriptionKn: 'ಮರುಬಳಕೆ ಚೀಲಗಳು, ಬಾಟಲಿಗಳು ಮತ್ತು ಪರಿಸರ ಸ್ನೇಹಿ ಉತ್ಪನ್ನಗಳ ಕಿಟ್.',
    category: 'eco_sustainability',
    requiredPoints: 45,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 300,
    validityDays: 60,
    participatingLocations: 'Participating Municipal Civic Help Desks & Eco-Counters',
    termsAndConditions: 'Subject to participating municipal office stock. Single-use QR validation required at pickup counter.',
  },
  {
    code: 'KA-RWD-LIB-11',
    titleEn: 'Public Library Membership',
    titleKn: 'ಸಾರ್ವಜನಿಕ ಗ್ರಂಥಾಲಯ ಸದಸ್ಯತ್ವ',
    descriptionEn: 'Free or discounted annual membership at participating municipal public libraries.',
    descriptionKn: 'ಭಾಗವಹಿಸುವ ನಗರ ಪಾಲಿಕೆ ಸಾರ್ವಜನಿಕ ಗ್ರಂಥಾಲಯಗಳಲ್ಲಿ ಉಚಿತ ಅಥವಾ ರಿಯಾಯಿತಿ ವಾರ್ಷಿಕ ಸದಸ್ಯತ್ವ.',
    category: 'library_sports',
    requiredPoints: 40,
    maxRedemptionsPerCitizen: 1,
    totalStockLimit: 500,
    validityDays: 365,
    participatingLocations: 'Participating Municipal Public Libraries (Admin-Configured List)',
    termsAndConditions: 'Activate annual membership at any participating public library desk before validity ends. Single-use QR pass.',
  },
  {
    code: 'KA-RWD-SWIM-12',
    titleEn: 'Municipal Swimming Pool Pass',
    titleKn: 'ನಗರ ಪಾಲಿಕೆ ಈಜುಕೊಳ ಪ್ರವೇಶ ಪಾಸ್',
    descriptionEn: 'Discounted entry access to participating municipal swimming pools.',
    descriptionKn: 'ಭಾಗವಹಿಸುವ ನಗರ ಪಾಲಿಕೆ ಈಜುಕೊಳಗಳಿಗೆ ರಿಯಾಯಿತಿ ಪ್ರವೇಶ ಪಾಸ್.',
    category: 'library_sports',
    requiredPoints: 50,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 250,
    validityDays: 90,
    participatingLocations: 'Participating Municipal Swimming Pools & Aquatic Centres',
    termsAndConditions: 'Valid at participating municipal swimming pools subject to facility safety and slot rules. Single-use QR check-in required.',
  },
  {
    code: 'KA-RWD-SPORT-13',
    titleEn: 'Sports and Recreation Pass',
    titleKn: 'ಕ್ರೀಡೆ ಮತ್ತು ಮನರಂಜನೆ ಪಾಸ್',
    descriptionEn: 'Special access or discounts at participating municipal sports complexes and recreation facilities.',
    descriptionKn: 'ಭಾಗವಹಿಸುವ ನಗರ ಪಾಲಿಕೆ ಕ್ರೀಡಾ ಸಂಕೀರ್ಣಗಳು ಮತ್ತು ಮನರಂಜನಾ ಸೌಲಭ್ಯಗಳಲ್ಲಿ ವಿಶೇಷ ಪ್ರವೇಶ ಅಥವಾ ರಿಯಾಯಿತಿ.',
    category: 'library_sports',
    requiredPoints: 45,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 300,
    validityDays: 90,
    participatingLocations: 'Participating Municipal Stadiums, Indoor Courts & Recreation Centres',
    termsAndConditions: 'Valid only at participating municipal sports facilities configured by the Administrator. Non-transferable single-use QR pass.',
  },
  {
    code: 'KA-RWD-CHAMP-14',
    titleEn: 'Civic Champion Certificate',
    titleKn: 'ನಾಗರಿಕ ಚಾಂಪಿಯನ್ ಪ್ರಮಾಣಪತ್ರ',
    descriptionEn: 'Official digital certificate recognizing verified civic contributions to cleaner, smarter Karnataka cities.',
    descriptionKn: 'ಪರಿಶೀಲಿತ ನಾಗರಿಕ ಕೊಡುಗೆಗಳನ್ನು ಗುರುತಿಸುವ ಅಧಿಕೃತ ಡಿಜಿಟಲ್ ಪ್ರಮಾಣಪತ್ರ.',
    category: 'civic_recognition',
    requiredPoints: 25,
    maxRedemptionsPerCitizen: 3,
    totalStockLimit: null,
    validityDays: 365,
    participatingLocations: 'Karnataka Municipal Queue Digital Portal & Municipal Civic Honours Desk',
    termsAndConditions: 'Official verifiable digital recognition certificate linked to your Citizen ID and QR verification record.',
  },
  {
    code: 'KA-RWD-SERV-15',
    titleEn: 'Municipal Service Discount Voucher',
    titleKn: 'ನಗರ ಪಾಲಿಕೆ ಸೇವಾ ರಿಯಾಯಿತಿ ವೋಚರ್',
    descriptionEn: 'Discount voucher applicable toward eligible municipal services at participating municipal counters.',
    descriptionKn: 'ಭಾಗವಹಿಸುವ ನಗರ ಪಾಲಿಕೆ ಕೌಂಟರ್‌ಗಳಲ್ಲಿ ಅರ್ಹ ನಗರ ಪಾಲಿಕೆ ಸೇವೆಗಳಿಗೆ ರಿಯಾಯಿತಿ ವೋಚರ್.',
    category: 'service_waiver',
    requiredPoints: 80,
    maxRedemptionsPerCitizen: 1,
    totalStockLimit: 200,
    validityDays: 180,
    participatingLocations: 'Participating Municipal Corporation Service Counters',
    termsAndConditions: 'Applies only to eligible municipal service fees configured by the Administrator. Single-use QR validation required at counter; no cash value.',
  },
  {
    code: 'KA-RWD-EVENT-16',
    titleEn: 'Community Event Pass',
    titleKn: 'ಸಮುದಾಯ ಕಾರ್ಯಕ್ರಮ ಪ್ರವೇಶ ಪಾಸ್',
    descriptionEn: 'Free or discounted entry to participating municipal community, cultural, and civic awareness events.',
    descriptionKn: 'ಭಾಗವಹಿಸುವ ನಗರ ಪಾಲಿಕೆ ಸಮುದಾಯ ಮತ್ತು ಸಾಂಸ್ಕೃತಿಕ ಕಾರ್ಯಕ್ರಮಗಳಿಗೆ ಉಚಿತ ಅಥವಾ ರಿಯಾಯಿತಿ ಪ್ರವೇಶ.',
    category: 'community_event',
    requiredPoints: 30,
    maxRedemptionsPerCitizen: 2,
    totalStockLimit: 400,
    validityDays: 60,
    participatingLocations: 'Participating Municipal Auditorium, Town Hall & Community Event Venues',
    termsAndConditions: 'Valid for participating municipal events announced by the Administrator. Subject to venue capacity and single-use QR entry scan.',
  },
];

let initializedCatalogPromise: Promise<void> | null = null;

function generateVerificationToken(): string {
  return `KAV-${crypto.randomBytes(16).toString('hex').toUpperCase()}`;
}

export type PassUsageStatus = 'valid' | 'used' | 'expired' | 'cancelled';

export function computeEffectivePassUsageStatus(rec: {
  status: string;
  usageStatus?: string | null;
  validUntil?: Date | null;
}): PassUsageStatus {
  if (rec.status === 'cancelled' || rec.usageStatus === 'cancelled') return 'cancelled';
  if (rec.usageStatus === 'used') return 'used';
  if (rec.validUntil && rec.validUntil.getTime() < Date.now()) return 'expired';
  if (rec.usageStatus === 'expired') return 'expired';
  return 'valid';
}

export function canActorVerifyRewardPass(actor?: AuthUser | null): boolean {
  if (!actor) return false;
  if (actor.role === 'admin') return true;
  if (actor.role === 'employee') {
    const ep = actor.employeeProfile;
    return Boolean(ep && ep.isActive && ep.approvalStatus === 'approved' && ep.canVerifyRewardPasses);
  }
  return false;
}

export async function ensureDefaultRewardCatalogAndRules(): Promise<void> {
  if (initializedCatalogPromise) return initializedCatalogPromise;
  initializedCatalogPromise = (async () => {
    try {
      for (const rule of DEFAULT_CATEGORY_REWARD_RULES) {
        await db
          .insert(rewardCategoryRules)
          .values({
            category: rule.category,
            labelEn: rule.labelEn,
            labelKn: rule.labelKn,
            points: rule.points,
            isActive: true,
          })
          .onConflictDoNothing({ target: rewardCategoryRules.category });
      }

      // Ensure all 4 existing + 12 new default rewards exist without altering existing rows
      for (const item of DEFAULT_REDEEMABLE_REWARDS) {
        await db
          .insert(redeemableRewards)
          .values({
            code: item.code,
            titleEn: item.titleEn,
            titleKn: item.titleKn,
            descriptionEn: item.descriptionEn,
            descriptionKn: item.descriptionKn,
            category: item.category,
            requiredPoints: item.requiredPoints,
            maxRedemptionsPerCitizen: item.maxRedemptionsPerCitizen,
            totalStockLimit: item.totalStockLimit,
            validityDays: item.validityDays,
            participatingLocations: item.participatingLocations,
            termsAndConditions: item.termsAndConditions,
            redeemedCount: 0,
            isActive: true,
          })
          .onConflictDoNothing({ target: redeemableRewards.code });

        // Backfill missing metadata on pre-existing default rewards without overwriting Admin edits
        await db
          .update(redeemableRewards)
          .set({
            participatingLocations: sql`COALESCE(${redeemableRewards.participatingLocations}, ${item.participatingLocations})`,
            termsAndConditions: sql`COALESCE(${redeemableRewards.termsAndConditions}, ${item.termsAndConditions})`,
          })
          .where(
            and(
              eq(redeemableRewards.code, item.code),
              or(
                isNull(redeemableRewards.participatingLocations),
                isNull(redeemableRewards.termsAndConditions)
              )
            )
          );
      }

      // Backfill secure QR verificationToken & validUntil for any pre-existing reward_redemptions rows
      const missingTokenRows = await db
        .select({
          id: rewardRedemptions.id,
          createdAt: rewardRedemptions.createdAt,
          rewardId: rewardRedemptions.rewardId,
          validUntil: rewardRedemptions.validUntil,
        })
        .from(rewardRedemptions)
        .where(
          or(
            isNull(rewardRedemptions.verificationToken),
            isNull(rewardRedemptions.validUntil)
          )
        );

      if (missingTokenRows.length > 0) {
        const rewardValidityRows = await db
          .select({ id: redeemableRewards.id, validityDays: redeemableRewards.validityDays })
          .from(redeemableRewards);
        const validityMap = new Map(rewardValidityRows.map((r) => [r.id, r.validityDays || 90]));

        for (const row of missingTokenRows) {
          const days = validityMap.get(row.rewardId) ?? 90;
          const computedValidUntil =
            row.validUntil ?? new Date(row.createdAt.getTime() + days * 24 * 60 * 60 * 1000);
          await db
            .update(rewardRedemptions)
            .set({
              verificationToken: sql`COALESCE(${rewardRedemptions.verificationToken}, ${generateVerificationToken()})`,
              validUntil: computedValidUntil,
            })
            .where(eq(rewardRedemptions.id, row.id));
        }
      }
    } catch (err) {
      initializedCatalogPromise = null;
      throw err;
    }
  })();
  return initializedCatalogPromise;
}

export async function getConfiguredPointsForCategory(
  category: string,
  txOrDb: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db
): Promise<number> {
  await ensureDefaultRewardCatalogAndRules();
  const [rule] = await txOrDb
    .select()
    .from(rewardCategoryRules)
    .where(eq(rewardCategoryRules.category, category))
    .limit(1);

  if (rule) {
    if (!rule.isActive) return 0;
    return Math.max(0, Math.min(500, rule.points));
  }

  const [fallbackSetting] = await txOrDb
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, 'reward_points_per_verified_complaint'))
    .limit(1);
  return Math.max(0, Math.min(500, Number(fallbackSetting?.value || 25)));
}

export function resolveComplaintRewardStatus(complaint: {
  status: string;
  rewardStatus?: string | null;
  rewardPointsAwarded: number;
  eligibleRewardPoints?: number | null;
}, hasClaimRow = false): ComplaintRewardStatus {
  if (hasClaimRow || complaint.rewardStatus === 'claimed' || complaint.rewardPointsAwarded > 0) {
    return 'claimed';
  }
  if (complaint.status === 'rejected' || complaint.rewardStatus === 'not_eligible') {
    return 'not_eligible';
  }
  if (
    (complaint.status === 'verified_approved' || complaint.status === 'resolved') &&
    (complaint.rewardStatus === 'eligible' || (complaint.eligibleRewardPoints ?? 0) > 0)
  ) {
    return 'eligible';
  }
  return 'pending';
}

function generateUniqueCode(prefix: string): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${randPart}`;
}

export async function getCitizenRewardWallet(citizenUserId: number) {
  await ensureDefaultRewardCatalogAndRules();

  const [[profile], [citizenUser], complaintsRows, claimsRows, ledgerRows, catalogRows, redemptionRows, categoryRuleRows, priorityConfig] =
    await Promise.all([
      db
        .select()
        .from(citizenProfiles)
        .where(eq(citizenProfiles.userId, citizenUserId))
        .limit(1),
      db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(eq(users.id, citizenUserId))
        .limit(1),
      db
        .select()
        .from(civicComplaints)
        .where(eq(civicComplaints.citizenUserId, citizenUserId))
        .orderBy(desc(civicComplaints.createdAt)),
      db
        .select()
        .from(rewardClaims)
        .where(eq(rewardClaims.citizenUserId, citizenUserId))
        .orderBy(desc(rewardClaims.claimedAt)),
      db
        .select()
        .from(rewardPoints)
        .where(eq(rewardPoints.citizenUserId, citizenUserId))
        .orderBy(desc(rewardPoints.createdAt)),
      db
        .select()
        .from(redeemableRewards)
        .orderBy(desc(redeemableRewards.isActive), asc(redeemableRewards.requiredPoints), asc(redeemableRewards.id)),
      db
        .select({
          redemption: rewardRedemptions,
          rewardCode: redeemableRewards.code,
          rewardDescriptionEn: redeemableRewards.descriptionEn,
          rewardDescriptionKn: redeemableRewards.descriptionKn,
          participatingLocations: redeemableRewards.participatingLocations,
          termsAndConditions: redeemableRewards.termsAndConditions,
        })
        .from(rewardRedemptions)
        .leftJoin(redeemableRewards, eq(rewardRedemptions.rewardId, redeemableRewards.id))
        .where(eq(rewardRedemptions.citizenUserId, citizenUserId))
        .orderBy(desc(rewardRedemptions.createdAt)),
      db.select().from(rewardCategoryRules),
      getRewardPriorityConfig(),
    ]);

  const claimByComplaintId = new Map(claimsRows.map((c) => [c.complaintId, c]));
  const rulePointsByCategory = new Map(
    categoryRuleRows.map((r) => [r.category, r.isActive ? r.points : 0])
  );

  // Lookup tracking numbers & application numbers for rich ledger history
  const complaintIdsInLedger = Array.from(
    new Set(ledgerRows.map((r) => r.complaintId).filter((id): id is number => typeof id === 'number'))
  );
  const appIdsInLedger = Array.from(
    new Set(ledgerRows.map((r) => r.applicationId).filter((id): id is number => typeof id === 'number'))
  );

  const complaintTrackingMap = new Map<number, string>();
  for (const c of complaintsRows) complaintTrackingMap.set(c.id, c.trackingNumber);
  if (complaintIdsInLedger.some((id) => !complaintTrackingMap.has(id))) {
    const extraComps = await db
      .select({ id: civicComplaints.id, trackingNumber: civicComplaints.trackingNumber })
      .from(civicComplaints)
      .where(inArray(civicComplaints.id, complaintIdsInLedger));
    for (const c of extraComps) complaintTrackingMap.set(c.id, c.trackingNumber);
  }

  const appNumberMap = new Map<number, string>();
  if (appIdsInLedger.length > 0) {
    const appRows = await db
      .select({ id: applications.id, applicationNumber: applications.applicationNumber })
      .from(applications)
      .where(inArray(applications.id, appIdsInLedger));
    for (const a of appRows) appNumberMap.set(a.id, a.applicationNumber);
  }

  const availablePoints = Math.max(0, profile?.totalRewardPoints ?? 0);
  const earnedPoints = ledgerRows.reduce((sum, r) => (r.pointsDelta > 0 ? sum + r.pointsDelta : sum), 0);
  const redeemedPoints = ledgerRows.reduce(
    (sum, r) => (r.pointsDelta < 0 ? sum + Math.abs(r.pointsDelta) : sum),
    0
  );

  const complaintRewards = complaintsRows.map((c) => {
    const claim = claimByComplaintId.get(c.id);
    const rewardStatus = resolveComplaintRewardStatus(c, Boolean(claim));
    const configuredPoints =
      c.eligibleRewardPoints > 0
        ? c.eligibleRewardPoints
        : (rulePointsByCategory.get(c.category) ?? 25);
    return {
      complaintId: c.id,
      trackingNumber: c.trackingNumber,
      category: c.category,
      locationText: c.locationText,
      complaintStatus: c.status,
      rewardStatus,
      eligiblePoints:
        rewardStatus === 'eligible'
          ? configuredPoints
          : rewardStatus === 'pending'
            ? configuredPoints
            : 0,
      claimedPoints:
        rewardStatus === 'claimed'
          ? claim?.pointsAmount ?? c.rewardPointsAwarded
          : 0,
      claimCode: claim?.claimCode ?? null,
      claimedAt: claim?.claimedAt ? claim.claimedAt.toISOString() : null,
      verificationRemarks: c.verificationRemarks,
      createdAt: c.createdAt.toISOString(),
    };
  });

  const pendingRewards = complaintRewards.filter((c) => c.rewardStatus === 'pending');
  const eligibleRewards = complaintRewards.filter((c) => c.rewardStatus === 'eligible');
  const claimedRewards = complaintRewards.filter((c) => c.rewardStatus === 'claimed');
  const notEligibleRewards = complaintRewards.filter((c) => c.rewardStatus === 'not_eligible');

  // Count citizen redemptions per reward item
  const citizenRedemptionCountMap = new Map<number, number>();
  for (const row of redemptionRows) {
    if (row.redemption.status !== 'cancelled') {
      citizenRedemptionCountMap.set(
        row.redemption.rewardId,
        (citizenRedemptionCountMap.get(row.redemption.rewardId) ?? 0) + 1
      );
    }
  }

  const catalog = catalogRows.map((item) => {
    const citizenRedeemed = citizenRedemptionCountMap.get(item.id) ?? 0;
    const stockRemaining =
      item.totalStockLimit != null ? Math.max(0, item.totalStockLimit - item.redeemedCount) : null;
    const reachedCitizenLimit =
      item.maxRedemptionsPerCitizen != null && citizenRedeemed >= item.maxRedemptionsPerCitizen;
    const outOfStock = stockRemaining !== null && stockRemaining <= 0;
    const hasEnoughPoints = availablePoints >= item.requiredPoints;
    const statusLabel: 'Active' | 'Inactive' | 'Out of Stock' = !item.isActive
      ? 'Inactive'
      : outOfStock
        ? 'Out of Stock'
        : 'Active';

    let ineligibilityReason: string | null = null;
    if (!item.isActive) {
      ineligibilityReason = 'This reward is currently inactive.';
    } else if (outOfStock) {
      ineligibilityReason = 'Out of stock — municipal stock limit reached.';
    } else if (reachedCitizenLimit) {
      ineligibilityReason = `Personal redemption limit reached (${item.maxRedemptionsPerCitizen} per citizen).`;
    } else if (!hasEnoughPoints) {
      ineligibilityReason = `Insufficient points — requires ${item.requiredPoints - availablePoints} more pts.`;
    }

    return {
      id: item.id,
      code: item.code,
      titleEn: item.titleEn,
      titleKn: item.titleKn,
      descriptionEn: item.descriptionEn,
      descriptionKn: item.descriptionKn,
      category: item.category,
      requiredPoints: item.requiredPoints,
      maxRedemptionsPerCitizen: item.maxRedemptionsPerCitizen,
      totalStockLimit: item.totalStockLimit,
      redeemedCount: item.redeemedCount,
      stockRemaining,
      validityDays: item.validityDays ?? 90,
      participatingLocations: item.participatingLocations ?? null,
      termsAndConditions: item.termsAndConditions ?? null,
      isActive: item.isActive,
      statusLabel,
      citizenRedeemedCount: citizenRedeemed,
      canRedeem: item.isActive && !outOfStock && !reachedCitizenLimit && hasEnoughPoints,
      ineligibilityReason,
    };
  });

  const transactions = ledgerRows.map((r) => {
    const inferredType =
      r.transactionType && r.transactionType !== 'credit'
        ? r.transactionType
        : r.pointsDelta >= 0
          ? 'claim_credit'
          : r.redemptionId
            ? 'redemption_debit'
            : 'priority_debit';
    return {
      id: r.id,
      description: r.reason,
      pointsDelta: r.pointsDelta,
      transactionType: inferredType,
      status: r.transactionStatus || 'completed',
      complaintId: r.complaintId,
      complaintTrackingNumber: r.complaintId ? complaintTrackingMap.get(r.complaintId) ?? null : null,
      applicationId: r.applicationId,
      applicationNumber: r.applicationId ? appNumberMap.get(r.applicationId) ?? null : null,
      redemptionId: r.redemptionId,
      referenceCode: r.referenceCode,
      createdAt: r.createdAt.toISOString(),
    };
  });

  // Lookup verifier staff names for any used passes
  const usedByIds = Array.from(
    new Set(
      redemptionRows
        .map((r) => r.redemption.usedBy)
        .filter((id): id is number => typeof id === 'number')
    )
  );
  const usedByNameMap = new Map<number, string>();
  if (usedByIds.length > 0) {
    const verifierUsers = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(inArray(users.id, usedByIds));
    for (const u of verifierUsers) usedByNameMap.set(u.id, u.fullName);
  }

  const citizenDisplayName = citizenUser?.fullName || 'Citizen';
  const citizenDisplayCode = formatCitizenDisplayCode(citizenUserId);

  const redemptions = redemptionRows.map((row) => {
    const effectiveUsageStatus = computeEffectivePassUsageStatus(row.redemption);
    return {
      id: row.redemption.id,
      transactionId: row.redemption.transactionId,
      verificationToken: row.redemption.verificationToken || '',
      citizenName: citizenDisplayName,
      citizenCode: citizenDisplayCode,
      rewardId: row.redemption.rewardId,
      rewardCode: row.rewardCode || `RW-${String(row.redemption.rewardId).padStart(3, '0')}`,
      rewardTitle: row.redemption.rewardTitleSnapshot,
      rewardDescription: row.rewardDescriptionEn || '',
      pointsDeducted: row.redemption.pointsDeducted,
      balanceBefore: row.redemption.balanceBefore,
      balanceAfter: row.redemption.balanceAfter,
      status: row.redemption.status,
      usageStatus: effectiveUsageStatus,
      validUntil: row.redemption.validUntil ? row.redemption.validUntil.toISOString() : null,
      usedAt: row.redemption.usedAt ? row.redemption.usedAt.toISOString() : null,
      usedByName: row.redemption.usedBy ? usedByNameMap.get(row.redemption.usedBy) ?? null : null,
      usedLocation: row.redemption.usedLocation ?? null,
      participatingLocations: row.participatingLocations ?? null,
      termsAndConditions: row.termsAndConditions ?? null,
      notes: row.redemption.notes,
      createdAt: row.redemption.createdAt.toISOString(),
    };
  });

  return {
    summary: {
      availablePoints,
      earnedPoints,
      redeemedPoints,
      pendingRewardsCount: pendingRewards.length,
      pendingRewardsPoints: pendingRewards.reduce((s, c) => s + c.eligiblePoints, 0),
      eligibleRewardsCount: eligibleRewards.length,
      eligibleRewardsPoints: eligibleRewards.reduce((s, c) => s + c.eligiblePoints, 0),
      claimedRewardsCount: claimedRewards.length,
      notEligibleRewardsCount: notEligibleRewards.length,
      priorityEligible: availablePoints >= priorityConfig.eligibilityThreshold,
      priorityThreshold: priorityConfig.eligibilityThreshold,
      rewardPriorityConfig: priorityConfig,
    },
    complaintRewards,
    catalog,
    redemptions,
    transactions,
  };
}

export async function claimComplaintReward(params: {
  actor: AuthUser;
  complaintId: number;
  ipAddress?: string;
}) {
  const { actor, complaintId, ipAddress } = params;
  if (actor.role !== 'citizen') {
    throw new RewardWalletError(
      403,
      'Only the Citizen who submitted the complaint can claim its reward.',
      'FORBIDDEN_CITIZEN_ONLY'
    );
  }
  if (!Number.isInteger(complaintId) || complaintId <= 0) {
    throw new RewardWalletError(400, 'Invalid complaint ID.', 'INVALID_COMPLAINT_ID');
  }

  await ensureDefaultRewardCatalogAndRules();

  const txResult = await db.transaction(async (tx) => {
    // 1. Lock the complaint row first
    const [complaint] = await tx
      .select()
      .from(civicComplaints)
      .where(eq(civicComplaints.id, complaintId))
      .limit(1)
      .for('update');

    if (!complaint) {
      throw new RewardWalletError(404, 'Civic complaint not found.', 'COMPLAINT_NOT_FOUND');
    }

    // 2. Strict ownership check
    if (complaint.citizenUserId !== actor.id) {
      throw new RewardWalletError(
        403,
        'Access denied. You can only claim rewards for your own civic complaints.',
        'FORBIDDEN_OWNERSHIP'
      );
    }

    // 3. Check existing claim row inside lock
    const [existingClaim] = await tx
      .select()
      .from(rewardClaims)
      .where(eq(rewardClaims.complaintId, complaint.id))
      .limit(1);

    const currentStatus = resolveComplaintRewardStatus(complaint, Boolean(existingClaim));

    if (currentStatus === 'claimed') {
      throw new RewardWalletError(
        409,
        `Reward for complaint ${complaint.trackingNumber} has already been claimed.`,
        'ALREADY_CLAIMED'
      );
    }
    if (currentStatus === 'not_eligible') {
      throw new RewardWalletError(
        400,
        `Complaint ${complaint.trackingNumber} was rejected and is not eligible for reward points.`,
        'REWARD_NOT_ELIGIBLE'
      );
    }
    if (currentStatus !== 'eligible') {
      throw new RewardWalletError(
        400,
        `Complaint ${complaint.trackingNumber} is still pending Municipal Officer verification before reward points can be claimed.`,
        'REWARD_PENDING_VERIFICATION'
      );
    }

    // 4. Server-authoritative points calculation (never trust frontend)
    const pointsToCredit =
      complaint.eligibleRewardPoints > 0
        ? complaint.eligibleRewardPoints
        : await getConfiguredPointsForCategory(complaint.category, tx);

    if (pointsToCredit <= 0) {
      throw new RewardWalletError(
        400,
        'No active reward points are configured for this complaint category.',
        'ZERO_REWARD_CONFIGURED'
      );
    }

    // 5. Lock citizen profile row for atomic wallet balance increment
    const [profile] = await tx
      .select()
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, actor.id))
      .limit(1)
      .for('update');

    const balanceBefore = Math.max(0, profile?.totalRewardPoints ?? 0);
    const balanceAfter = balanceBefore + pointsToCredit;
    const claimCode = generateUniqueCode('CLM-KA');

    // 6. Insert unique claim record (DB unique constraint on complaint_id also prevents races)
    const [claim] = await tx
      .insert(rewardClaims)
      .values({
        claimCode,
        complaintId: complaint.id,
        citizenUserId: actor.id,
        pointsAmount: pointsToCredit,
        status: 'claimed',
        approvedBy: complaint.verifiedBy ?? null,
        claimedAt: new Date(),
      })
      .returning();

    // 7. Update complaint reward state
    await tx
      .update(civicComplaints)
      .set({
        rewardStatus: 'claimed',
        rewardPointsAwarded: pointsToCredit,
        updatedAt: new Date(),
      })
      .where(eq(civicComplaints.id, complaint.id));

    // 8. Append ledger transaction & update wallet balance
    await tx.insert(rewardPoints).values({
      citizenUserId: actor.id,
      complaintId: complaint.id,
      pointsDelta: pointsToCredit,
      transactionType: 'claim_credit',
      transactionStatus: 'completed',
      referenceCode: claimCode,
      reason: `Claimed civic reward for verified report ${complaint.trackingNumber} (${claimCode})`,
      awardedBy: complaint.verifiedBy ?? actor.id,
    });

    if (profile) {
      await tx
        .update(citizenProfiles)
        .set({ totalRewardPoints: balanceAfter })
        .where(eq(citizenProfiles.userId, actor.id));
    } else {
      await tx.insert(citizenProfiles).values({
        userId: actor.id,
        totalRewardPoints: balanceAfter,
      });
    }

    return {
      claim,
      complaint,
      pointsCredited: pointsToCredit,
      balanceBefore,
      balanceAfter,
    };
  });

  await createInAppNotification({
    userId: actor.id,
    title: `Reward Claimed (${txResult.claim.claimCode})`,
    message: `+${txResult.pointsCredited} reward points from verified report ${txResult.complaint.trackingNumber} have been credited to your Reward Wallet. New balance: ${txResult.balanceAfter} pts.`,
    type: 'reward',
  });

  await logAudit({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'REWARD_CLAIMED',
    entityType: 'reward_claims',
    entityId: txResult.claim.id,
    previousValue: {
      complaintId: txResult.complaint.id,
      rewardStatus: 'eligible',
      walletBalance: txResult.balanceBefore,
    },
    newValue: {
      claimCode: txResult.claim.claimCode,
      rewardStatus: 'claimed',
      pointsCredited: txResult.pointsCredited,
      walletBalance: txResult.balanceAfter,
    },
    details: {
      complaintId: txResult.complaint.id,
      trackingNumber: txResult.complaint.trackingNumber,
      claimCode: txResult.claim.claimCode,
      pointsCredited: txResult.pointsCredited,
    },
    ipAddress,
  });

  return {
    claimCode: txResult.claim.claimCode,
    complaintId: txResult.complaint.id,
    trackingNumber: txResult.complaint.trackingNumber,
    pointsCredited: txResult.pointsCredited,
    balanceBefore: txResult.balanceBefore,
    balanceAfter: txResult.balanceAfter,
    claimedAt: txResult.claim.claimedAt.toISOString(),
  };
}

export async function redeemCitizenReward(params: {
  actor: AuthUser;
  rewardId: number;
  confirmed: boolean;
  idempotencyKey?: string;
  ipAddress?: string;
}) {
  const { actor, rewardId, confirmed, ipAddress } = params;
  const cleanIdemKey = params.idempotencyKey?.trim().slice(0, 128) || null;

  const recordFailedAttempt = async (code: string, reason: string) => {
    try {
      await logAudit({
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'REWARD_REDEMPTION_FAILED',
        entityType: 'reward_redemptions',
        entityId: Number.isInteger(rewardId) && rewardId > 0 ? rewardId : null,
        details: {
          rewardId,
          errorCode: code,
          reason,
          idempotencyKey: cleanIdemKey,
        },
        ipAddress,
      });
    } catch {
      // Never mask original validation error if audit logging fails
    }
  };

  if (actor.role !== 'citizen') {
    await recordFailedAttempt('FORBIDDEN_CITIZEN_ONLY', 'Non-citizen attempted reward redemption.');
    throw new RewardWalletError(
      403,
      'Only Citizens can redeem rewards from their own Reward Wallet.',
      'FORBIDDEN_CITIZEN_ONLY'
    );
  }
  if (!Number.isInteger(rewardId) || rewardId <= 0) {
    await recordFailedAttempt('INVALID_REWARD_ID', 'Invalid reward ID submitted.');
    throw new RewardWalletError(400, 'Invalid reward item selected.', 'INVALID_REWARD_ID');
  }
  if (confirmed !== true) {
    await recordFailedAttempt('CONFIRMATION_REQUIRED', 'Redemption attempted without explicit confirmation.');
    throw new RewardWalletError(
      400,
      'Explicit confirmation is required before completing reward redemption.',
      'CONFIRMATION_REQUIRED'
    );
  }

  await ensureDefaultRewardCatalogAndRules();

  let txResult: {
    redemption: typeof rewardRedemptions.$inferSelect;
    reward: typeof redeemableRewards.$inferSelect;
    balanceBefore: number;
    balanceAfter: number;
    remainingStockAfter: number | null;
  };

  try {
    txResult = await db.transaction(async (tx) => {
    // 1. Lock citizen profile row FIRST (deterministic lock order across all wallet debits)
    const [profile] = await tx
      .select()
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, actor.id))
      .limit(1)
      .for('update');

    if (!profile) {
      throw new RewardWalletError(
        400,
        'Citizen reward wallet not found or has 0 available points.',
        'INSUFFICIENT_POINTS'
      );
    }

    // 2. Duplicate / replay idempotency guard inside citizen lock
    if (cleanIdemKey) {
      const [existingByKey] = await tx
        .select()
        .from(rewardRedemptions)
        .where(
          and(
            eq(rewardRedemptions.citizenUserId, actor.id),
            eq(rewardRedemptions.idempotencyKey, cleanIdemKey)
          )
        )
        .limit(1);
      if (existingByKey) {
        throw new RewardWalletError(
          409,
          `This reward redemption was already processed (Transaction ID: ${existingByKey.transactionId}). Duplicate redemptions are prevented.`,
          'DUPLICATE_REDEMPTION'
        );
      }
    }

    // 3. Lock the redeemable reward catalog row
    const [reward] = await tx
      .select()
      .from(redeemableRewards)
      .where(eq(redeemableRewards.id, rewardId))
      .limit(1)
      .for('update');

    if (!reward) {
      throw new RewardWalletError(404, 'Selected reward was not found.', 'REWARD_NOT_FOUND');
    }
    if (!reward.isActive) {
      throw new RewardWalletError(
        400,
        'This reward is currently inactive and cannot be redeemed.',
        'REWARD_INACTIVE'
      );
    }
    if (reward.requiredPoints <= 0) {
      throw new RewardWalletError(400, 'Invalid reward point cost configuration.', 'INVALID_REWARD_COST');
    }

    // 4. Enforce global stock limit
    if (reward.totalStockLimit != null && reward.redeemedCount >= reward.totalStockLimit) {
      throw new RewardWalletError(
        409,
        'This reward has reached its total municipal stock limit.',
        'STOCK_LIMIT_REACHED'
      );
    }

    // 5. Enforce per-citizen redemption limit
    const [{ count: priorCitizenCount }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(rewardRedemptions)
      .where(
        and(
          eq(rewardRedemptions.citizenUserId, actor.id),
          eq(rewardRedemptions.rewardId, reward.id),
          sql`${rewardRedemptions.status} != 'cancelled'`
        )
      );

    if (
      reward.maxRedemptionsPerCitizen != null &&
      Number(priorCitizenCount) >= reward.maxRedemptionsPerCitizen
    ) {
      throw new RewardWalletError(
        409,
        `You have already reached the maximum redemption limit (${reward.maxRedemptionsPerCitizen}) for "${reward.titleEn}".`,
        'CITIZEN_REDEMPTION_LIMIT_REACHED'
      );
    }

    // 6. Strict server-side balance check (prevent negative balances!)
    const balanceBefore = Math.max(0, profile.totalRewardPoints);
    const pointsToDeduct = reward.requiredPoints;
    if (balanceBefore < pointsToDeduct) {
      throw new RewardWalletError(
        400,
        `Insufficient reward points. Required: ${pointsToDeduct} pts, Available: ${balanceBefore} pts.`,
        'INSUFFICIENT_POINTS'
      );
    }
    const balanceAfter = balanceBefore - pointsToDeduct;
    if (balanceAfter < 0) {
      throw new RewardWalletError(400, 'Negative wallet balance is not permitted.', 'NEGATIVE_BALANCE_BLOCKED');
    }

    const transactionId = generateUniqueCode('RDM-KA');
    const verificationToken = generateVerificationToken();
    const validityDays = Math.max(1, Number(reward.validityDays || 90));
    const validUntil = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000);

    // 7. Insert redemption record with unique cryptographic QR verification token & validity date
    const [redemption] = await tx
      .insert(rewardRedemptions)
      .values({
        transactionId,
        verificationToken,
        citizenUserId: actor.id,
        rewardId: reward.id,
        rewardTitleSnapshot: reward.titleEn,
        pointsDeducted: pointsToDeduct,
        balanceBefore,
        balanceAfter,
        status: 'completed',
        usageStatus: 'valid',
        validUntil,
        idempotencyKey: cleanIdemKey,
        notes: `Redeemed via Citizen Reward Wallet (${reward.code})`,
      })
      .returning();

    // 8. Deduct points from citizen wallet & record ledger transaction
    await tx
      .update(citizenProfiles)
      .set({ totalRewardPoints: balanceAfter })
      .where(eq(citizenProfiles.userId, actor.id));

    await tx
      .update(redeemableRewards)
      .set({
        redeemedCount: sql`${redeemableRewards.redeemedCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(redeemableRewards.id, reward.id));

    await tx.insert(rewardPoints).values({
      citizenUserId: actor.id,
      redemptionId: redemption.id,
      pointsDelta: -pointsToDeduct,
      transactionType: 'redemption_debit',
      transactionStatus: 'completed',
      referenceCode: transactionId,
      reason: `Redeemed reward: ${reward.titleEn} (${transactionId})`,
      awardedBy: actor.id,
    });

      const nextRedeemedCount = reward.redeemedCount + 1;
      const remainingStockAfter =
        reward.totalStockLimit != null ? Math.max(0, reward.totalStockLimit - nextRedeemedCount) : null;

      return {
        redemption,
        reward,
        balanceBefore,
        balanceAfter,
        remainingStockAfter,
      };
    });
  } catch (err) {
    if (err instanceof RewardWalletError) {
      await recordFailedAttempt(err.code, err.message);
    } else {
      await recordFailedAttempt('REDEMPTION_TX_ERROR', err instanceof Error ? err.message : 'Transaction failed');
    }
    throw err;
  }

  await createInAppNotification({
    userId: actor.id,
    title: `Reward Redeemed (${txResult.redemption.transactionId})`,
    message: `You redeemed "${txResult.reward.titleEn}" for ${txResult.redemption.pointsDeducted} pts. Digital Reward Receipt & QR Pass ready (${txResult.redemption.transactionId}). Remaining balance: ${txResult.balanceAfter} pts.`,
    type: 'reward',
  });

  await logAudit({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'REWARD_REDEEMED',
    entityType: 'reward_redemptions',
    entityId: txResult.redemption.id,
    previousValue: {
      walletBalance: txResult.balanceBefore,
      rewardRedeemedCount: txResult.reward.redeemedCount,
    },
    newValue: {
      transactionId: txResult.redemption.transactionId,
      rewardId: txResult.reward.id,
      pointsDeducted: txResult.redemption.pointsDeducted,
      walletBalance: txResult.balanceAfter,
      remainingStockAfter: txResult.remainingStockAfter,
      validUntil: txResult.redemption.validUntil?.toISOString() ?? null,
    },
    details: {
      transactionId: txResult.redemption.transactionId,
      rewardCode: txResult.reward.code,
      rewardTitle: txResult.reward.titleEn,
      pointsDeducted: txResult.redemption.pointsDeducted,
    },
    ipAddress,
  });

  return {
    id: txResult.redemption.id,
    transactionId: txResult.redemption.transactionId,
    verificationToken: txResult.redemption.verificationToken || '',
    citizenName: actor.fullName,
    citizenCode: formatCitizenDisplayCode(actor.id),
    rewardId: txResult.reward.id,
    rewardCode: txResult.reward.code,
    rewardTitle: txResult.reward.titleEn,
    rewardDescription: txResult.reward.descriptionEn,
    pointsDeducted: txResult.redemption.pointsDeducted,
    balanceBefore: txResult.balanceBefore,
    balanceAfter: txResult.balanceAfter,
    remainingStockAfter: txResult.remainingStockAfter,
    status: txResult.redemption.status,
    usageStatus: computeEffectivePassUsageStatus(txResult.redemption),
    validUntil: txResult.redemption.validUntil ? txResult.redemption.validUntil.toISOString() : null,
    usedAt: null,
    usedByName: null,
    usedLocation: null,
    participatingLocations: txResult.reward.participatingLocations ?? null,
    termsAndConditions: txResult.reward.termsAndConditions ?? null,
    createdAt: txResult.redemption.createdAt.toISOString(),
  };
}

// ==================== ADMIN REWARD MANAGEMENT ====================

export async function getAdminRewardsOverview() {
  await ensureDefaultRewardCatalogAndRules();

  const [categoryRules, catalog, recentClaims, recentRedemptions, recentTransactions, recentAudit] =
    await Promise.all([
      db.select().from(rewardCategoryRules).orderBy(asc(rewardCategoryRules.id)),
      db.select().from(redeemableRewards).orderBy(asc(redeemableRewards.requiredPoints), asc(redeemableRewards.id)),
      db
        .select({
          claim: rewardClaims,
          citizenName: users.fullName,
          citizenEmail: users.email,
          trackingNumber: civicComplaints.trackingNumber,
          complaintCategory: civicComplaints.category,
        })
        .from(rewardClaims)
        .innerJoin(users, eq(rewardClaims.citizenUserId, users.id))
        .innerJoin(civicComplaints, eq(rewardClaims.complaintId, civicComplaints.id))
        .orderBy(desc(rewardClaims.claimedAt))
        .limit(50),
      db
        .select({
          redemption: rewardRedemptions,
          citizenName: users.fullName,
          citizenEmail: users.email,
          rewardCode: redeemableRewards.code,
        })
        .from(rewardRedemptions)
        .innerJoin(users, eq(rewardRedemptions.citizenUserId, users.id))
        .innerJoin(redeemableRewards, eq(rewardRedemptions.rewardId, redeemableRewards.id))
        .orderBy(desc(rewardRedemptions.createdAt))
        .limit(50),
      db
        .select({
          tx: rewardPoints,
          citizenName: users.fullName,
          citizenEmail: users.email,
        })
        .from(rewardPoints)
        .innerJoin(users, eq(rewardPoints.citizenUserId, users.id))
        .orderBy(desc(rewardPoints.createdAt))
        .limit(60),
      db
        .select({
          log: auditLogs,
          actorName: users.fullName,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(
          inArray(auditLogs.action, [
            'REWARD_CLAIMED',
            'REWARD_REDEEMED',
            'REWARD_REDEMPTION_FAILED',
            'REWARD_PASS_MARKED_USED',
            'REWARD_PASS_VERIFY_REJECTED',
            'REWARD_CATEGORY_RULES_UPDATED',
            'REDEEMABLE_REWARD_CREATED',
            'REDEEMABLE_REWARD_UPDATED',
            'REWARD_PRIORITY_APPLIED',
            'REWARD_PRIORITY_CANCELLED',
            'REWARD_PRIORITY_CONFIG_UPDATED',
          ])
        )
        .orderBy(desc(auditLogs.createdAt))
        .limit(80),
    ]);

  const verifierIds = Array.from(
    new Set(
      recentRedemptions
        .map((r) => r.redemption.usedBy)
        .filter((id): id is number => typeof id === 'number')
    )
  );
  const verifierNameMap = new Map<number, string>();
  if (verifierIds.length > 0) {
    const vRows = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(inArray(users.id, verifierIds));
    for (const u of vRows) verifierNameMap.set(u.id, u.fullName);
  }

  return {
    categoryRules,
    catalog,
    claims: recentClaims.map((r) => ({
      id: r.claim.id,
      claimCode: r.claim.claimCode,
      complaintId: r.claim.complaintId,
      trackingNumber: r.trackingNumber,
      category: r.complaintCategory,
      citizenUserId: r.claim.citizenUserId,
      citizenName: r.citizenName,
      citizenEmail: r.citizenEmail,
      pointsAmount: r.claim.pointsAmount,
      status: r.claim.status,
      claimedAt: r.claim.claimedAt.toISOString(),
    })),
    redemptions: recentRedemptions.map((r) => ({
      id: r.redemption.id,
      transactionId: r.redemption.transactionId,
      verificationToken: r.redemption.verificationToken || '',
      citizenUserId: r.redemption.citizenUserId,
      citizenCode: formatCitizenDisplayCode(r.redemption.citizenUserId),
      citizenName: r.citizenName,
      citizenEmail: r.citizenEmail,
      rewardId: r.redemption.rewardId,
      rewardCode: r.rewardCode,
      rewardTitle: r.redemption.rewardTitleSnapshot,
      pointsDeducted: r.redemption.pointsDeducted,
      balanceBefore: r.redemption.balanceBefore,
      balanceAfter: r.redemption.balanceAfter,
      status: r.redemption.status,
      usageStatus: computeEffectivePassUsageStatus(r.redemption),
      validUntil: r.redemption.validUntil ? r.redemption.validUntil.toISOString() : null,
      usedAt: r.redemption.usedAt ? r.redemption.usedAt.toISOString() : null,
      usedByName: r.redemption.usedBy ? verifierNameMap.get(r.redemption.usedBy) ?? null : null,
      usedLocation: r.redemption.usedLocation ?? null,
      createdAt: r.redemption.createdAt.toISOString(),
    })),
    transactions: recentTransactions.map((r) => ({
      id: r.tx.id,
      citizenUserId: r.tx.citizenUserId,
      citizenName: r.citizenName,
      citizenEmail: r.citizenEmail,
      pointsDelta: r.tx.pointsDelta,
      transactionType: r.tx.transactionType,
      status: r.tx.transactionStatus,
      referenceCode: r.tx.referenceCode,
      reason: r.tx.reason,
      createdAt: r.tx.createdAt.toISOString(),
    })),
    auditLogs: recentAudit.map((r) => ({
      id: r.log.id,
      action: r.log.action,
      actorRole: r.log.actorRole,
      actorName: r.actorName || 'System',
      entityType: r.log.entityType,
      entityId: r.log.entityId,
      detailsJson: r.log.detailsJson,
      createdAt: r.log.createdAt.toISOString(),
    })),
  };
}

export async function updateAdminCategoryRewardRules(params: {
  actor: AuthUser;
  rules: Array<{ category: string; points: number; isActive?: boolean }>;
  ipAddress?: string;
}) {
  const { actor, rules, ipAddress } = params;
  if (actor.role !== 'admin') {
    throw new RewardWalletError(403, 'Only Administrators can configure complaint category reward points.', 'FORBIDDEN_ADMIN_ONLY');
  }
  if (!Array.isArray(rules) || rules.length === 0) {
    throw new RewardWalletError(400, 'Provide at least one category reward rule to update.', 'INVALID_RULES');
  }

  await ensureDefaultRewardCatalogAndRules();
  const allowedCategories = new Set(DEFAULT_CATEGORY_REWARD_RULES.map((r) => r.category));

  const updated = await db.transaction(async (tx) => {
    const out = [];
    for (const item of rules) {
      const cat = String(item.category || '').trim();
      if (!allowedCategories.has(cat)) {
        throw new RewardWalletError(400, `Unsupported complaint category: ${cat}`, 'INVALID_CATEGORY');
      }
      const pts = Math.round(Number(item.points));
      if (!Number.isFinite(pts) || pts < 0 || pts > 500) {
        throw new RewardWalletError(400, `Points for ${cat} must be between 0 and 500.`, 'INVALID_POINTS');
      }
      const [row] = await tx
        .update(rewardCategoryRules)
        .set({
          points: pts,
          isActive: item.isActive === undefined ? true : Boolean(item.isActive),
          updatedBy: actor.id,
          updatedAt: new Date(),
        })
        .where(eq(rewardCategoryRules.category, cat))
        .returning();
      if (row) out.push(row);
    }
    return out;
  });

  await logAudit({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'REWARD_CATEGORY_RULES_UPDATED',
    entityType: 'reward_category_rules',
    details: { updatedCount: updated.length, rules: updated.map((u) => ({ category: u.category, points: u.points, isActive: u.isActive })) },
    ipAddress,
  });

  return updated;
}

export async function createAdminRedeemableReward(params: {
  actor: AuthUser;
  code?: string;
  titleEn: string;
  titleKn?: string;
  descriptionEn: string;
  descriptionKn?: string;
  category?: string;
  requiredPoints: number;
  maxRedemptionsPerCitizen?: number | null;
  totalStockLimit?: number | null;
  validityDays?: number | null;
  participatingLocations?: string | null;
  termsAndConditions?: string | null;
  isActive?: boolean;
  ipAddress?: string;
}) {
  const { actor, ipAddress } = params;
  if (actor.role !== 'admin') {
    throw new RewardWalletError(403, 'Only Administrators can create redeemable rewards.', 'FORBIDDEN_ADMIN_ONLY');
  }

  const titleEn = String(params.titleEn || '').trim();
  const descriptionEn = String(params.descriptionEn || '').trim();
  const requiredPoints = Math.round(Number(params.requiredPoints));

  if (titleEn.length < 3 || titleEn.length > 140) {
    throw new RewardWalletError(400, 'Reward title must be between 3 and 140 characters.', 'INVALID_TITLE');
  }
  if (descriptionEn.length < 5 || descriptionEn.length > 500) {
    throw new RewardWalletError(400, 'Reward description must be between 5 and 500 characters.', 'INVALID_DESCRIPTION');
  }
  if (!Number.isFinite(requiredPoints) || requiredPoints < 1 || requiredPoints > 10000) {
    throw new RewardWalletError(400, 'Required points must be between 1 and 10,000.', 'INVALID_REQUIRED_POINTS');
  }

  const category = ALLOWED_REWARD_CATEGORIES.has(String(params.category || ''))
    ? String(params.category)
    : 'municipal_benefit';

  const maxPerCitizen =
    params.maxRedemptionsPerCitizen != null && String(params.maxRedemptionsPerCitizen) !== ''
      ? Math.max(1, Math.round(Number(params.maxRedemptionsPerCitizen)))
      : null;
  const stockLimit =
    params.totalStockLimit != null && String(params.totalStockLimit) !== ''
      ? Math.max(1, Math.round(Number(params.totalStockLimit)))
      : null;

  const validityDays =
    params.validityDays != null && String(params.validityDays) !== ''
      ? Math.min(1825, Math.max(1, Math.round(Number(params.validityDays))))
      : 90;

  const participatingLocations =
    params.participatingLocations && String(params.participatingLocations).trim()
      ? String(params.participatingLocations).trim().slice(0, 400)
      : 'Admin-Configured Participating Municipal Locations';

  const termsAndConditions =
    params.termsAndConditions && String(params.termsAndConditions).trim()
      ? String(params.termsAndConditions).trim().slice(0, 600)
      : 'Valid only at participating locations officially authorized by the Municipal Administrator. Single-use QR verification required.';

  const rawCode = params.code ? String(params.code).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') : '';
  const code = rawCode.length >= 4 && rawCode.length <= 40 ? rawCode : generateUniqueCode('KA-RWD');

  const [created] = await db
    .insert(redeemableRewards)
    .values({
      code,
      titleEn,
      titleKn: String(params.titleKn || titleEn).trim(),
      descriptionEn,
      descriptionKn: String(params.descriptionKn || descriptionEn).trim(),
      category,
      requiredPoints,
      maxRedemptionsPerCitizen: maxPerCitizen,
      totalStockLimit: stockLimit,
      validityDays,
      participatingLocations,
      termsAndConditions,
      redeemedCount: 0,
      isActive: params.isActive !== false,
      createdBy: actor.id,
      updatedBy: actor.id,
    })
    .returning();

  await logAudit({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'REDEEMABLE_REWARD_CREATED',
    entityType: 'redeemable_rewards',
    entityId: created.id,
    newValue: {
      code: created.code,
      titleEn: created.titleEn,
      requiredPoints: created.requiredPoints,
      maxRedemptionsPerCitizen: created.maxRedemptionsPerCitizen,
      totalStockLimit: created.totalStockLimit,
      validityDays: created.validityDays,
      participatingLocations: created.participatingLocations,
      isActive: created.isActive,
    },
    ipAddress,
  });

  return created;
}

export async function updateAdminRedeemableReward(params: {
  actor: AuthUser;
  rewardId: number;
  titleEn?: string;
  titleKn?: string;
  descriptionEn?: string;
  descriptionKn?: string;
  category?: string;
  requiredPoints?: number;
  maxRedemptionsPerCitizen?: number | null;
  totalStockLimit?: number | null;
  validityDays?: number | null;
  participatingLocations?: string | null;
  termsAndConditions?: string | null;
  isActive?: boolean;
  ipAddress?: string;
}) {
  const { actor, rewardId, ipAddress } = params;
  if (actor.role !== 'admin') {
    throw new RewardWalletError(403, 'Only Administrators can update redeemable rewards.', 'FORBIDDEN_ADMIN_ONLY');
  }
  if (!Number.isInteger(rewardId) || rewardId <= 0) {
    throw new RewardWalletError(400, 'Invalid reward ID.', 'INVALID_REWARD_ID');
  }

  const [existing] = await db
    .select()
    .from(redeemableRewards)
    .where(eq(redeemableRewards.id, rewardId))
    .limit(1);
  if (!existing) {
    throw new RewardWalletError(404, 'Redeemable reward not found.', 'REWARD_NOT_FOUND');
  }

  const nextTitleEn = params.titleEn !== undefined ? String(params.titleEn).trim() : existing.titleEn;
  const nextDescEn = params.descriptionEn !== undefined ? String(params.descriptionEn).trim() : existing.descriptionEn;
  const nextPoints =
    params.requiredPoints !== undefined ? Math.round(Number(params.requiredPoints)) : existing.requiredPoints;

  if (nextTitleEn.length < 3 || nextTitleEn.length > 140) {
    throw new RewardWalletError(400, 'Reward title must be between 3 and 140 characters.', 'INVALID_TITLE');
  }
  if (nextDescEn.length < 5 || nextDescEn.length > 500) {
    throw new RewardWalletError(400, 'Reward description must be between 5 and 500 characters.', 'INVALID_DESCRIPTION');
  }
  if (!Number.isFinite(nextPoints) || nextPoints < 1 || nextPoints > 10000) {
    throw new RewardWalletError(400, 'Required points must be between 1 and 10,000.', 'INVALID_REQUIRED_POINTS');
  }

  const nextCategory =
    params.category && ALLOWED_REWARD_CATEGORIES.has(params.category) ? params.category : existing.category;

  const nextMaxPerCitizen =
    params.maxRedemptionsPerCitizen === undefined
      ? existing.maxRedemptionsPerCitizen
      : params.maxRedemptionsPerCitizen === null || String(params.maxRedemptionsPerCitizen) === ''
        ? null
        : Math.max(1, Math.round(Number(params.maxRedemptionsPerCitizen)));

  const nextStockLimit =
    params.totalStockLimit === undefined
      ? existing.totalStockLimit
      : params.totalStockLimit === null || String(params.totalStockLimit) === ''
        ? null
        : Math.max(existing.redeemedCount, Math.round(Number(params.totalStockLimit)));

  const nextValidityDays =
    params.validityDays === undefined || params.validityDays === null || String(params.validityDays) === ''
      ? existing.validityDays
      : Math.min(1825, Math.max(1, Math.round(Number(params.validityDays))));

  const nextParticipatingLocations =
    params.participatingLocations === undefined
      ? existing.participatingLocations
      : params.participatingLocations
        ? String(params.participatingLocations).trim().slice(0, 400)
        : null;

  const nextTerms =
    params.termsAndConditions === undefined
      ? existing.termsAndConditions
      : params.termsAndConditions
        ? String(params.termsAndConditions).trim().slice(0, 600)
        : null;

  const [updated] = await db
    .update(redeemableRewards)
    .set({
      titleEn: nextTitleEn,
      titleKn: params.titleKn !== undefined ? String(params.titleKn).trim() || nextTitleEn : existing.titleKn,
      descriptionEn: nextDescEn,
      descriptionKn: params.descriptionKn !== undefined ? String(params.descriptionKn).trim() || nextDescEn : existing.descriptionKn,
      category: nextCategory,
      requiredPoints: nextPoints,
      maxRedemptionsPerCitizen: nextMaxPerCitizen,
      totalStockLimit: nextStockLimit,
      validityDays: nextValidityDays,
      participatingLocations: nextParticipatingLocations,
      termsAndConditions: nextTerms,
      isActive: params.isActive !== undefined ? Boolean(params.isActive) : existing.isActive,
      updatedBy: actor.id,
      updatedAt: new Date(),
    })
    .where(eq(redeemableRewards.id, rewardId))
    .returning();

  await logAudit({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'REDEEMABLE_REWARD_UPDATED',
    entityType: 'redeemable_rewards',
    entityId: updated.id,
    previousValue: {
      titleEn: existing.titleEn,
      requiredPoints: existing.requiredPoints,
      isActive: existing.isActive,
      maxRedemptionsPerCitizen: existing.maxRedemptionsPerCitizen,
      totalStockLimit: existing.totalStockLimit,
      validityDays: existing.validityDays,
      participatingLocations: existing.participatingLocations,
    },
    newValue: {
      titleEn: updated.titleEn,
      requiredPoints: updated.requiredPoints,
      isActive: updated.isActive,
      maxRedemptionsPerCitizen: updated.maxRedemptionsPerCitizen,
      totalStockLimit: updated.totalStockLimit,
      validityDays: updated.validityDays,
      participatingLocations: updated.participatingLocations,
    },
    ipAddress,
  });

  return updated;
}

// ==================== MUNICIPAL OFFICER-ONLY REWARDS DASHBOARD ====================

function formatCitizenDisplayCode(userId: number): string {
  return `CIT-${String(userId).padStart(5, '0')}`;
}

function mapComplaintApprovalLabel(status: string): 'Approved' | 'Rejected' | 'In Progress' | 'Pending' {
  if (status === 'verified_approved' || status === 'resolved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  if (status === 'in_progress') return 'In Progress';
  return 'Pending';
}

export async function getOfficerRewardsDashboard(params: {
  actor: AuthUser;
  assignedDepartmentIds: number[];
  assignedDepartments: Array<{ departmentId: number; code: string; nameEn: string; nameKn: string; isPrimary: boolean }>;
  search?: string;
  departmentId?: number | null;
  claimStatus?: string;
}) {
  const { actor, assignedDepartmentIds, assignedDepartments } = params;

  // STRICT ROLE ENFORCEMENT: Exclusively Municipal Officer ('employee'), never Citizen or Admin
  if (actor.role !== 'employee') {
    throw new RewardWalletError(
      403,
      'Access denied. The Rewards Dashboard inside the Municipal Officer Portal is exclusively for Municipal Officers.',
      'FORBIDDEN_OFFICER_ONLY'
    );
  }
  if (!actor.employeeProfile || !actor.employeeProfile.officeId) {
    throw new RewardWalletError(
      403,
      'Municipal Officer office assignment is required to access the Rewards Dashboard.',
      'OFFICER_OFFICE_REQUIRED'
    );
  }

  const officeId = actor.employeeProfile.officeId;
  const [office] = await db
    .select({
      id: municipalOffices.id,
      officeCode: municipalOffices.officeCode,
      nameEn: municipalOffices.nameEn,
      nameKn: municipalOffices.nameKn,
      districtId: municipalOffices.districtId,
    })
    .from(municipalOffices)
    .where(eq(municipalOffices.id, officeId))
    .limit(1);

  if (!office) {
    throw new RewardWalletError(403, 'Assigned Municipal Office not found.', 'OFFICE_NOT_FOUND');
  }

  const filterDeptId =
    params.departmentId !== undefined && params.departmentId !== null ? Number(params.departmentId) : null;
  if (filterDeptId !== null) {
    if (!Number.isInteger(filterDeptId) || filterDeptId <= 0 || !assignedDepartmentIds.includes(filterDeptId)) {
      throw new RewardWalletError(
        403,
        'Access denied. Municipal Officers can only filter by their authorized departments.',
        'FORBIDDEN_DEPARTMENT_SCOPE'
      );
    }
  }

  await ensureDefaultRewardCatalogAndRules();

  const [categoryRulesRows, catalogRows, priorityConfig, directAssignments] = await Promise.all([
    db.select().from(rewardCategoryRules).orderBy(asc(rewardCategoryRules.id)),
    db.select().from(redeemableRewards).orderBy(asc(redeemableRewards.requiredPoints), asc(redeemableRewards.id)),
    getRewardPriorityConfig(),
    db
      .select({ complaintId: complaintAssignments.complaintId })
      .from(complaintAssignments)
      .where(eq(complaintAssignments.employeeUserId, actor.id)),
  ]);

  const ruleMap = new Map(categoryRulesRows.map((r) => [r.category, r]));
  const directComplaintIds = directAssignments.map((a) => a.complaintId);

  // 1. Scoped Civic Complaints: Assigned Municipal Office, directly assigned to this officer, or unassigned-office within same district
  const complaintScopeConditions = [
    eq(civicComplaints.officeId, office.id),
    and(isNull(civicComplaints.officeId), eq(civicComplaints.districtId, office.districtId)),
  ];
  if (directComplaintIds.length > 0) {
    complaintScopeConditions.push(inArray(civicComplaints.id, directComplaintIds));
  }

  const scopedComplaints = await db
    .select({
      complaint: civicComplaints,
      citizenName: users.fullName,
      citizenEmail: users.email,
      citizenMobile: users.mobile,
    })
    .from(civicComplaints)
    .innerJoin(users, eq(civicComplaints.citizenUserId, users.id))
    .where(or(...complaintScopeConditions))
    .orderBy(desc(civicComplaints.createdAt))
    .limit(200);

  // 2. Scoped Applications in this officer's assigned Municipal Office & authorized Departments
  const activeDeptIds = filterDeptId !== null ? [filterDeptId] : assignedDepartmentIds;
  const appConditions = [eq(appointments.officeId, office.id)];
  if (activeDeptIds.length > 0) {
    appConditions.push(inArray(appointments.departmentId, activeDeptIds));
  }

  const scopedApplications = await db
    .select({
      application: applications,
      appointment: appointments,
      departmentNameEn: departments.nameEn,
      departmentNameKn: departments.nameKn,
      serviceNameEn: services.nameEn,
      serviceNameKn: services.nameKn,
      citizenName: users.fullName,
      citizenEmail: users.email,
      citizenMobile: users.mobile,
    })
    .from(applications)
    .innerJoin(appointments, eq(applications.appointmentId, appointments.id))
    .innerJoin(departments, eq(appointments.departmentId, departments.id))
    .innerJoin(services, eq(appointments.serviceId, services.id))
    .innerJoin(users, eq(applications.citizenUserId, users.id))
    .where(and(...appConditions))
    .orderBy(desc(applications.createdAt))
    .limit(250);

  // Build map of citizen -> authorized department IDs/names within this office
  const citizenDeptIdsMap = new Map<number, Set<number>>();
  const citizenPrimaryDeptNameMap = new Map<number, string>();
  for (const row of scopedApplications) {
    const cid = row.application.citizenUserId;
    if (!citizenDeptIdsMap.has(cid)) {
      citizenDeptIdsMap.set(cid, new Set());
    }
    citizenDeptIdsMap.get(cid)!.add(row.appointment.departmentId);
    if (!citizenPrimaryDeptNameMap.has(cid)) {
      citizenPrimaryDeptNameMap.set(cid, row.departmentNameEn);
    }
  }

  // If a specific department filter is active, narrow complaints to citizens linked to that department
  const filteredScopedComplaints =
    filterDeptId !== null
      ? scopedComplaints.filter((c) => citizenDeptIdsMap.get(c.complaint.citizenUserId)?.has(filterDeptId))
      : scopedComplaints;

  // All citizens strictly within this Officer's assigned Office + authorized Department scope
  const scopedCitizenIdSet = new Set<number>();
  for (const row of scopedApplications) {
    scopedCitizenIdSet.add(row.application.citizenUserId);
  }
  for (const row of filteredScopedComplaints) {
    scopedCitizenIdSet.add(row.complaint.citizenUserId);
  }
  const scopedCitizenIds = Array.from(scopedCitizenIdSet);
  const scopedComplaintIds = filteredScopedComplaints.map((c) => c.complaint.id);

  // Fetch citizen profiles, claims, redemptions, and reward ledger for scoped citizens ONLY
  const [citizenUserRows, claimRows, redemptionRows, ledgerRows] = await Promise.all([
    scopedCitizenIds.length > 0
      ? db
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            mobile: users.mobile,
            totalRewardPoints: citizenProfiles.totalRewardPoints,
          })
          .from(users)
          .leftJoin(citizenProfiles, eq(citizenProfiles.userId, users.id))
          .where(inArray(users.id, scopedCitizenIds))
      : Promise.resolve([]),
    scopedComplaintIds.length > 0
      ? db
          .select()
          .from(rewardClaims)
          .where(inArray(rewardClaims.complaintId, scopedComplaintIds))
          .orderBy(desc(rewardClaims.claimedAt))
      : Promise.resolve([]),
    scopedCitizenIds.length > 0
      ? db
          .select({
            redemption: rewardRedemptions,
            citizenName: users.fullName,
            citizenEmail: users.email,
            rewardCode: redeemableRewards.code,
            rewardTitleEn: redeemableRewards.titleEn,
            rewardTitleKn: redeemableRewards.titleKn,
          })
          .from(rewardRedemptions)
          .innerJoin(users, eq(rewardRedemptions.citizenUserId, users.id))
          .innerJoin(redeemableRewards, eq(rewardRedemptions.rewardId, redeemableRewards.id))
          .where(inArray(rewardRedemptions.citizenUserId, scopedCitizenIds))
          .orderBy(desc(rewardRedemptions.createdAt))
          .limit(150)
      : Promise.resolve([]),
    scopedCitizenIds.length > 0
      ? db
          .select({
            tx: rewardPoints,
            citizenName: users.fullName,
            citizenEmail: users.email,
          })
          .from(rewardPoints)
          .innerJoin(users, eq(rewardPoints.citizenUserId, users.id))
          .where(inArray(rewardPoints.citizenUserId, scopedCitizenIds))
          .orderBy(desc(rewardPoints.createdAt))
          .limit(150)
      : Promise.resolve([]),
  ]);

  const citizenMap = new Map(
    citizenUserRows.map((u) => [
      u.id,
      {
        id: u.id,
        citizenCode: formatCitizenDisplayCode(u.id),
        fullName: u.fullName,
        email: u.email,
        mobile: u.mobile,
        availablePoints: Number(u.totalRewardPoints ?? 0),
      },
    ])
  );
  const claimByComplaintId = new Map(claimRows.map((c) => [c.complaintId, c]));

  // Normalize search & claimStatus filters
  const cleanSearch = (params.search || '').trim().toLowerCase();
  const cleanClaimStatus = (params.claimStatus || 'all').trim().toLowerCase();

  // Build complaint-level monitoring records
  const allClaimMonitoring = filteredScopedComplaints.map((row) => {
    const c = row.complaint;
    const rewardStatus = resolveComplaintRewardStatus(c);
    const rule = ruleMap.get(c.category);
    const claim = claimByComplaintId.get(c.id);
    const configuredPoints = rule && rule.isActive ? rule.points : 0;

    let displayPoints = 0;
    if (rewardStatus === 'claimed') {
      displayPoints = claim?.pointsAmount || c.rewardPointsAwarded || c.eligibleRewardPoints || configuredPoints;
    } else if (rewardStatus === 'eligible') {
      displayPoints = c.eligibleRewardPoints > 0 ? c.eligibleRewardPoints : configuredPoints;
    } else if (rewardStatus === 'pending') {
      displayPoints = configuredPoints;
    }

    const citInfo = citizenMap.get(c.citizenUserId);
    const citDepts = Array.from(citizenDeptIdsMap.get(c.citizenUserId) || []);

    return {
      complaintId: c.id,
      trackingNumber: c.trackingNumber,
      citizenUserId: c.citizenUserId,
      citizenCode: citInfo?.citizenCode || formatCitizenDisplayCode(c.citizenUserId),
      citizenName: row.citizenName,
      citizenEmail: row.citizenEmail,
      citizenMobile: row.citizenMobile,
      availablePoints: citInfo?.availablePoints ?? 0,
      category: c.category,
      categoryLabelEn: rule?.labelEn || c.category.replace(/_/g, ' '),
      categoryLabelKn: rule?.labelKn || c.category.replace(/_/g, ' '),
      departmentNameEn: citizenPrimaryDeptNameMap.get(c.citizenUserId) || null,
      departmentIds: citDepts,
      complaintStatus: c.status,
      approvalStatus: mapComplaintApprovalLabel(c.status),
      rewardStatus,
      claimed: rewardStatus === 'claimed',
      eligiblePoints: displayPoints,
      claimCode: claim?.claimCode || null,
      claimDateTime:
        claim?.claimedAt?.toISOString() ||
        (rewardStatus === 'claimed' ? c.updatedAt.toISOString() : null),
      createdAt: c.createdAt.toISOString(),
    };
  });

  // Section 2: Citizen Reward Details (every scoped complaint + scoped citizens without complaints who hold points/apps)
  const citizensWithComplaintRows = new Set(allClaimMonitoring.map((r) => r.citizenUserId));
  const citizenOnlyRows = citizenUserRows
    .filter((u) => !citizensWithComplaintRows.has(u.id))
    .map((u) => ({
      complaintId: null as number | null,
      trackingNumber: '—',
      citizenUserId: u.id,
      citizenCode: formatCitizenDisplayCode(u.id),
      citizenName: u.fullName,
      citizenEmail: u.email,
      citizenMobile: u.mobile,
      availablePoints: Number(u.totalRewardPoints ?? 0),
      category: 'general',
      categoryLabelEn: citizenPrimaryDeptNameMap.get(u.id) || 'Municipal Services',
      categoryLabelKn: citizenPrimaryDeptNameMap.get(u.id) || 'ನಗರ ಸೇವೆಗಳು',
      departmentNameEn: citizenPrimaryDeptNameMap.get(u.id) || null,
      departmentIds: Array.from(citizenDeptIdsMap.get(u.id) || []),
      complaintStatus: 'no_complaint',
      approvalStatus: 'Pending' as const,
      rewardStatus: (Number(u.totalRewardPoints ?? 0) > 0 ? 'claimed' : 'pending') as ComplaintRewardStatus,
      claimed: Number(u.totalRewardPoints ?? 0) > 0,
      eligiblePoints: 0,
      claimCode: null as string | null,
      claimDateTime: null as string | null,
      createdAt: new Date().toISOString(),
    }));

  const allCitizenRewardDetails = [...allClaimMonitoring, ...citizenOnlyRows];

  const citizenRewardDetails = cleanSearch
    ? allCitizenRewardDetails.filter((r) => {
        const hay = `${r.citizenName} ${r.citizenEmail} ${r.citizenMobile || ''} ${r.citizenCode} ${r.trackingNumber} ${r.categoryLabelEn}`.toLowerCase();
        return hay.includes(cleanSearch);
      })
    : allCitizenRewardDetails;

  const rewardClaimMonitoring = allClaimMonitoring.filter((r) => {
    if (cleanClaimStatus && cleanClaimStatus !== 'all' && r.rewardStatus !== cleanClaimStatus) {
      return false;
    }
    if (cleanSearch) {
      const hay = `${r.citizenName} ${r.citizenEmail} ${r.citizenCode} ${r.trackingNumber} ${r.categoryLabelEn}`.toLowerCase();
      if (!hay.includes(cleanSearch)) return false;
    }
    return true;
  });

  // Compute Section 1 KPI Overview from real PostgreSQL scoped data
  const totalCitizensWithPoints = citizenUserRows.filter((u) => Number(u.totalRewardPoints ?? 0) > 0).length;
  const totalEligibleClaims = allClaimMonitoring.filter((r) => r.rewardStatus === 'eligible').length;
  const pendingClaims = allClaimMonitoring.filter((r) => r.rewardStatus === 'pending').length;
  const successfullyClaimed = allClaimMonitoring.filter((r) => r.rewardStatus === 'claimed').length;

  const totalEarnedFromLedger = ledgerRows
    .filter((l) => l.tx.pointsDelta > 0)
    .reduce((sum, l) => sum + l.tx.pointsDelta, 0);
  const totalRedeemedFromLedger = ledgerRows
    .filter((l) => l.tx.pointsDelta < 0)
    .reduce((sum, l) => sum + Math.abs(l.tx.pointsDelta), 0);
  const totalAvailablePoints = citizenUserRows.reduce((sum, u) => sum + Number(u.totalRewardPoints ?? 0), 0);
  const totalRewardPointsEarned = Math.max(totalEarnedFromLedger, totalAvailablePoints);

  // Count office-scoped redemptions per catalog reward
  const officeRedemptionsByRewardId = new Map<number, number>();
  for (const rd of redemptionRows) {
    officeRedemptionsByRewardId.set(
      rd.redemption.rewardId,
      (officeRedemptionsByRewardId.get(rd.redemption.rewardId) || 0) + 1
    );
  }

  const catalogue = catalogRows.map((item) => {
    const remainingStock =
      item.totalStockLimit === null ? null : Math.max(0, item.totalStockLimit - item.redeemedCount);
    const outOfStock = remainingStock !== null && remainingStock <= 0;
    return {
      id: item.id,
      code: item.code,
      titleEn: item.titleEn,
      titleKn: item.titleKn,
      descriptionEn: item.descriptionEn,
      descriptionKn: item.descriptionKn,
      category: item.category,
      requiredPoints: item.requiredPoints,
      totalStockLimit: item.totalStockLimit,
      maxRedemptionsPerCitizen: item.maxRedemptionsPerCitizen,
      redeemedCount: item.redeemedCount,
      remainingStock,
      validityDays: item.validityDays ?? 90,
      participatingLocations: item.participatingLocations ?? null,
      termsAndConditions: item.termsAndConditions ?? null,
      isActive: item.isActive,
      statusLabel: !item.isActive ? 'Inactive' : outOfStock ? 'Out of Stock' : 'Active',
      officeRedemptionsCount: officeRedemptionsByRewardId.get(item.id) || 0,
    };
  });

  const usedByIds = Array.from(
    new Set(
      redemptionRows
        .map((r) => r.redemption.usedBy)
        .filter((id): id is number => typeof id === 'number')
    )
  );
  const usedByMap = new Map<number, string>();
  if (usedByIds.length > 0) {
    const verifiers = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(inArray(users.id, usedByIds));
    for (const v of verifiers) usedByMap.set(v.id, v.fullName);
  }

  const redemptionHistory = redemptionRows.map((r) => ({
    id: r.redemption.id,
    citizenUserId: r.redemption.citizenUserId,
    citizenCode: formatCitizenDisplayCode(r.redemption.citizenUserId),
    citizenName: r.citizenName,
    citizenEmail: r.citizenEmail,
    rewardId: r.redemption.rewardId,
    rewardCode: r.rewardCode,
    rewardTitleEn: r.rewardTitleEn,
    rewardTitleKn: r.rewardTitleKn,
    pointsDeducted: r.redemption.pointsDeducted,
    transactionId: r.redemption.transactionId,
    status: r.redemption.status,
    usageStatus: computeEffectivePassUsageStatus(r.redemption),
    validUntil: r.redemption.validUntil ? r.redemption.validUntil.toISOString() : null,
    usedAt: r.redemption.usedAt ? r.redemption.usedAt.toISOString() : null,
    usedByName: r.redemption.usedBy ? usedByMap.get(r.redemption.usedBy) ?? null : null,
    usedLocation: r.redemption.usedLocation ?? null,
    createdAt: r.redemption.createdAt.toISOString(),
  }));

  const priorityApplications = scopedApplications
    .filter((a) => a.application.priorityLevel && a.application.priorityLevel !== 'normal')
    .slice(0, 30)
    .map((a) => ({
      applicationId: a.application.id,
      applicationNumber: a.application.applicationNumber,
      citizenUserId: a.application.citizenUserId,
      citizenCode: formatCitizenDisplayCode(a.application.citizenUserId),
      citizenName: a.citizenName,
      serviceNameEn: a.serviceNameEn,
      departmentNameEn: a.departmentNameEn,
      priorityLevel: a.application.priorityLevel,
      rewardPointsUsed: a.application.rewardPointsUsed,
      priorityApprovedAt: a.application.priorityApprovedAt?.toISOString() || null,
      status: a.application.status,
    }));

  const recentTransactions = ledgerRows.slice(0, 50).map((l) => ({
    id: l.tx.id,
    citizenUserId: l.tx.citizenUserId,
    citizenCode: formatCitizenDisplayCode(l.tx.citizenUserId),
    citizenName: l.citizenName,
    points: l.tx.pointsDelta,
    reason: l.tx.reason,
    transactionType: l.tx.transactionType,
    transactionStatus: l.tx.transactionStatus,
    referenceCode: l.tx.referenceCode,
    complaintId: l.tx.complaintId,
    applicationId: l.tx.applicationId,
    redemptionId: l.tx.redemptionId,
    createdAt: l.tx.createdAt.toISOString(),
  }));

  return {
    scope: {
      officeId: office.id,
      officeCode: office.officeCode,
      officeNameEn: office.nameEn,
      officeNameKn: office.nameKn,
      assignedDepartments,
      readOnlyMonitoring: true,
      canVerifyRewardPasses: canActorVerifyRewardPass(actor),
    },
    overview: {
      totalCitizensWithPoints,
      totalEligibleClaims,
      pendingClaims,
      successfullyClaimed,
      totalRewardPointsEarned,
      totalAvailablePoints,
      totalRedeemedPoints: totalRedeemedFromLedger,
      scopedCitizensCount: citizenUserRows.length,
    },
    citizenRewardDetails,
    catalogue,
    rewardClaimMonitoring,
    redemptionHistory,
    applicationPriority: {
      priorityConfig,
      priorityApplications,
      recentTransactions,
    },
  };
}

// ==================== DIGITAL REWARD RECEIPT & QR PASS VERIFICATION ====================

export async function getCitizenRedemptionReceipt(citizenUserId: number, transactionId: string) {
  await ensureDefaultRewardCatalogAndRules();
  const cleanTxId = String(transactionId || '').trim();
  if (!cleanTxId || cleanTxId.length > 80) {
    throw new RewardWalletError(400, 'Invalid redemption transaction ID.', 'INVALID_TRANSACTION_ID');
  }

  const [row] = await db
    .select({
      redemption: rewardRedemptions,
      citizenName: users.fullName,
      rewardCode: redeemableRewards.code,
      rewardDescriptionEn: redeemableRewards.descriptionEn,
      participatingLocations: redeemableRewards.participatingLocations,
      termsAndConditions: redeemableRewards.termsAndConditions,
    })
    .from(rewardRedemptions)
    .innerJoin(users, eq(rewardRedemptions.citizenUserId, users.id))
    .leftJoin(redeemableRewards, eq(rewardRedemptions.rewardId, redeemableRewards.id))
    .where(
      and(
        eq(rewardRedemptions.transactionId, cleanTxId),
        eq(rewardRedemptions.citizenUserId, citizenUserId)
      )
    )
    .limit(1);

  if (!row) {
    throw new RewardWalletError(404, 'Digital reward receipt not found.', 'RECEIPT_NOT_FOUND');
  }

  let usedByName: string | null = null;
  if (row.redemption.usedBy) {
    const [verifier] = await db
      .select({ fullName: users.fullName })
      .from(users)
      .where(eq(users.id, row.redemption.usedBy))
      .limit(1);
    usedByName = verifier?.fullName ?? null;
  }

  return {
    id: row.redemption.id,
    transactionId: row.redemption.transactionId,
    verificationToken: row.redemption.verificationToken || '',
    citizenName: row.citizenName,
    citizenCode: formatCitizenDisplayCode(row.redemption.citizenUserId),
    rewardId: row.redemption.rewardId,
    rewardCode: row.rewardCode || `RW-${String(row.redemption.rewardId).padStart(3, '0')}`,
    rewardTitle: row.redemption.rewardTitleSnapshot,
    rewardDescription: row.rewardDescriptionEn || '',
    pointsDeducted: row.redemption.pointsDeducted,
    balanceBefore: row.redemption.balanceBefore,
    balanceAfter: row.redemption.balanceAfter,
    status: row.redemption.status,
    usageStatus: computeEffectivePassUsageStatus(row.redemption),
    validUntil: row.redemption.validUntil ? row.redemption.validUntil.toISOString() : null,
    usedAt: row.redemption.usedAt ? row.redemption.usedAt.toISOString() : null,
    usedByName,
    usedLocation: row.redemption.usedLocation ?? null,
    participatingLocations: row.participatingLocations ?? null,
    termsAndConditions: row.termsAndConditions ?? null,
    createdAt: row.redemption.createdAt.toISOString(),
  };
}

function extractRawTokenFromScanInput(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  // Allow staff to paste either raw KAV-... token, RDM-KA-... (for authenticated staff), or full QR URL
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      const tokenParam = parsed.searchParams.get('token');
      if (tokenParam) return tokenParam.trim();
    }
  } catch {
    // Fall through to raw string
  }
  const match = trimmed.match(/[?&]token=([A-Za-z0-9_-]+)/i);
  if (match && match[1]) return match[1].trim();
  return trimmed;
}

export async function verifyRewardPassByToken(params: {
  rawToken: string;
  actor?: AuthUser | null;
  ipAddress?: string;
}) {
  await ensureDefaultRewardCatalogAndRules();
  const cleanToken = extractRawTokenFromScanInput(params.rawToken);
  const canMarkAsUsed = canActorVerifyRewardPass(params.actor);

  if (!cleanToken || cleanToken.length < 8 || cleanToken.length > 120) {
    return {
      found: false,
      verificationStatus: 'INVALID' as const,
      message: 'Invalid or unrecognized QR reward pass token.',
      canMarkAsUsed,
      pass: null,
    };
  }

  // Public verification accepts ONLY the opaque cryptographic verificationToken (never sequential IDs).
  // Authenticated authorized staff may also look up by transactionId (RDM-KA-...) on their desk.
  const isStaff = canMarkAsUsed;
  const whereClause = isStaff
    ? or(
        eq(rewardRedemptions.verificationToken, cleanToken),
        eq(rewardRedemptions.transactionId, cleanToken)
      )
    : eq(rewardRedemptions.verificationToken, cleanToken);

  const [row] = await db
    .select({
      redemption: rewardRedemptions,
      citizenName: users.fullName,
      rewardCode: redeemableRewards.code,
      rewardTitleKn: redeemableRewards.titleKn,
      rewardDescriptionEn: redeemableRewards.descriptionEn,
      participatingLocations: redeemableRewards.participatingLocations,
      termsAndConditions: redeemableRewards.termsAndConditions,
    })
    .from(rewardRedemptions)
    .innerJoin(users, eq(rewardRedemptions.citizenUserId, users.id))
    .leftJoin(redeemableRewards, eq(rewardRedemptions.rewardId, redeemableRewards.id))
    .where(whereClause)
    .limit(1);

  if (!row) {
    await logAudit({
      actorUserId: params.actor?.id ?? null,
      actorRole: params.actor?.role ?? 'public_scanner',
      action: 'REWARD_PASS_VERIFY_REJECTED',
      entityType: 'reward_redemptions',
      details: {
        reason: 'INVALID_QR_TOKEN',
        tokenPreview: `${cleanToken.slice(0, 8)}...`,
      },
      ipAddress: params.ipAddress,
    });
    return {
      found: false,
      verificationStatus: 'INVALID' as const,
      message: 'No matching Digital Reward Pass was found for this QR code.',
      canMarkAsUsed,
      pass: null,
    };
  }

  const effectiveUsage = computeEffectivePassUsageStatus(row.redemption);
  let usedByName: string | null = null;
  if (row.redemption.usedBy) {
    const [verifier] = await db
      .select({ fullName: users.fullName })
      .from(users)
      .where(eq(users.id, row.redemption.usedBy))
      .limit(1);
    usedByName = verifier?.fullName ?? null;
  }

  const verificationStatus =
    effectiveUsage === 'valid'
      ? ('VALID' as const)
      : effectiveUsage === 'used'
        ? ('ALREADY_USED' as const)
        : effectiveUsage === 'expired'
          ? ('EXPIRED' as const)
          : ('CANCELLED' as const);

  const statusMessage =
    verificationStatus === 'VALID'
      ? 'Digital Reward Pass is VALID and eligible for one-time use at an authorized participating location.'
      : verificationStatus === 'ALREADY_USED'
        ? 'This Digital Reward Pass has ALREADY BEEN USED and cannot be redeemed again.'
        : verificationStatus === 'EXPIRED'
          ? 'This Digital Reward Pass has EXPIRED and is no longer valid.'
          : 'This Digital Reward Pass has been cancelled.';

  // Privacy-safe projection: NEVER expose citizen email, mobile, address, or internal DB userId
  return {
    found: true,
    verificationStatus,
    message: statusMessage,
    canMarkAsUsed: canMarkAsUsed && verificationStatus === 'VALID',
    staffAuthorized: canMarkAsUsed,
    pass: {
      transactionId: row.redemption.transactionId,
      verificationToken: row.redemption.verificationToken || '',
      rewardCode: row.rewardCode || `RW-${String(row.redemption.rewardId).padStart(3, '0')}`,
      rewardTitle: row.redemption.rewardTitleSnapshot,
      rewardTitleKn: row.rewardTitleKn || row.redemption.rewardTitleSnapshot,
      rewardDescription: row.rewardDescriptionEn || '',
      citizenName: row.citizenName,
      citizenCode: formatCitizenDisplayCode(row.redemption.citizenUserId),
      pointsDeducted: row.redemption.pointsDeducted,
      redemptionStatus: 'SUCCESSFULLY REDEEMED',
      usageStatus: effectiveUsage,
      redeemedAt: row.redemption.createdAt.toISOString(),
      validUntil: row.redemption.validUntil ? row.redemption.validUntil.toISOString() : null,
      usedAt: row.redemption.usedAt ? row.redemption.usedAt.toISOString() : null,
      usedByName,
      usedLocation: row.redemption.usedLocation ?? null,
      verificationNotes: row.redemption.verificationNotes ?? null,
      participatingLocations: row.participatingLocations ?? null,
      termsAndConditions: row.termsAndConditions ?? null,
    },
  };
}

export async function markRewardPassAsUsed(params: {
  actor: AuthUser;
  rawToken: string;
  usedLocation?: string;
  verificationNotes?: string;
  ipAddress?: string;
}) {
  const { actor, ipAddress } = params;
  await ensureDefaultRewardCatalogAndRules();

  if (!canActorVerifyRewardPass(actor)) {
    throw new RewardWalletError(
      403,
      'Access denied. Only authorized Municipal Verification Staff or Administrators can mark a reward pass as USED.',
      'FORBIDDEN_VERIFIER_ONLY'
    );
  }

  const cleanToken = extractRawTokenFromScanInput(params.rawToken);
  if (!cleanToken || cleanToken.length < 8 || cleanToken.length > 120) {
    throw new RewardWalletError(400, 'A valid QR verification token or Redemption ID is required.', 'INVALID_QR_TOKEN');
  }

  const cleanLocation = String(params.usedLocation || '').trim().slice(0, 200) || 'Authorized Verification Counter';
  const cleanNotes = params.verificationNotes ? String(params.verificationNotes).trim().slice(0, 300) : null;

  const logRejected = async (code: string, reason: string, redemptionId?: number | null) => {
    try {
      await logAudit({
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'REWARD_PASS_VERIFY_REJECTED',
        entityType: 'reward_redemptions',
        entityId: redemptionId ?? undefined,
        details: {
          code,
          reason,
          tokenPreview: `${cleanToken.slice(0, 12)}...`,
          usedLocation: cleanLocation,
        },
        ipAddress,
      });
    } catch {
      // Never mask primary error
    }
  };

  let txResult: {
    redemption: typeof rewardRedemptions.$inferSelect;
    rewardCode: string;
    citizenName: string;
  };

  try {
    txResult = await db.transaction(async (tx) => {
      // Lock redemption row FOR UPDATE to prevent duplicate/concurrent pass scans
      const lockedRows = await tx
        .select()
        .from(rewardRedemptions)
        .where(
          or(
            eq(rewardRedemptions.verificationToken, cleanToken),
            eq(rewardRedemptions.transactionId, cleanToken)
          )
        )
        .for('update')
        .limit(1);

      const rec = lockedRows[0];
      if (!rec) {
        throw new RewardWalletError(404, 'Invalid QR code — no matching reward pass found.', 'INVALID_QR_TOKEN');
      }

      if (rec.status === 'cancelled' || rec.usageStatus === 'cancelled') {
        throw new RewardWalletError(400, 'This reward pass has been cancelled and cannot be used.', 'PASS_CANCELLED');
      }

      if (rec.usageStatus === 'used') {
        throw new RewardWalletError(
          409,
          `This reward pass has already been marked as USED${rec.usedAt ? ` on ${rec.usedAt.toISOString()}` : ''}. Duplicate use is blocked.`,
          'PASS_ALREADY_USED'
        );
      }

      if (rec.validUntil && rec.validUntil.getTime() < Date.now()) {
        await tx
          .update(rewardRedemptions)
          .set({ usageStatus: 'expired', updatedAt: new Date() })
          .where(eq(rewardRedemptions.id, rec.id));
        throw new RewardWalletError(
          410,
          'This Digital Reward Pass has expired and can no longer be used.',
          'PASS_EXPIRED'
        );
      }

      const now = new Date();
      const [updated] = await tx
        .update(rewardRedemptions)
        .set({
          usageStatus: 'used',
          status: 'fulfilled',
          usedAt: now,
          usedBy: actor.id,
          usedLocation: cleanLocation,
          verificationNotes: cleanNotes,
          updatedAt: now,
        })
        .where(eq(rewardRedemptions.id, rec.id))
        .returning();

      const [[rw], [cit]] = await Promise.all([
        tx
          .select({ code: redeemableRewards.code })
          .from(redeemableRewards)
          .where(eq(redeemableRewards.id, rec.rewardId))
          .limit(1),
        tx
          .select({ fullName: users.fullName })
          .from(users)
          .where(eq(users.id, rec.citizenUserId))
          .limit(1),
      ]);

      return {
        redemption: updated,
        rewardCode: rw?.code || `RW-${String(rec.rewardId).padStart(3, '0')}`,
        citizenName: cit?.fullName || 'Citizen',
      };
    });
  } catch (err) {
    if (err instanceof RewardWalletError) {
      await logRejected(err.code, err.message);
    } else {
      await logRejected('VERIFY_TX_ERROR', err instanceof Error ? err.message : 'Verification error');
    }
    throw err;
  }

  await createInAppNotification({
    userId: txResult.redemption.citizenUserId,
    title: `Reward Pass Used (${txResult.redemption.transactionId})`,
    message: `Your Digital Reward Pass for "${txResult.redemption.rewardTitleSnapshot}" (${txResult.redemption.transactionId}) was verified and marked as USED at ${cleanLocation}.`,
    type: 'reward',
  });

  await logAudit({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'REWARD_PASS_MARKED_USED',
    entityType: 'reward_redemptions',
    entityId: txResult.redemption.id,
    previousValue: { usageStatus: 'valid' },
    newValue: {
      usageStatus: 'used',
      usedAt: txResult.redemption.usedAt?.toISOString() ?? null,
      usedLocation: cleanLocation,
      verifiedBy: actor.fullName,
    },
    details: {
      transactionId: txResult.redemption.transactionId,
      rewardCode: txResult.rewardCode,
      rewardTitle: txResult.redemption.rewardTitleSnapshot,
      usedLocation: cleanLocation,
      verificationNotes: cleanNotes,
    },
    ipAddress,
  });

  return {
    ok: true,
    verificationStatus: 'ALREADY_USED' as const,
    message: `Reward pass ${txResult.redemption.transactionId} verified and marked as USED at ${cleanLocation}.`,
    pass: {
      transactionId: txResult.redemption.transactionId,
      verificationToken: txResult.redemption.verificationToken || '',
      rewardCode: txResult.rewardCode,
      rewardTitle: txResult.redemption.rewardTitleSnapshot,
      citizenName: txResult.citizenName,
      citizenCode: formatCitizenDisplayCode(txResult.redemption.citizenUserId),
      pointsDeducted: txResult.redemption.pointsDeducted,
      usageStatus: 'used' as const,
      redeemedAt: txResult.redemption.createdAt.toISOString(),
      validUntil: txResult.redemption.validUntil ? txResult.redemption.validUntil.toISOString() : null,
      usedAt: txResult.redemption.usedAt ? txResult.redemption.usedAt.toISOString() : null,
      usedByName: actor.fullName,
      usedLocation: txResult.redemption.usedLocation ?? cleanLocation,
      verificationNotes: txResult.redemption.verificationNotes ?? null,
    },
  };
}

export async function updateOfficerQrPermission(params: {
  actor: AuthUser;
  employeeUserId: number;
  canVerifyRewardPasses: boolean;
  ipAddress?: string;
}) {
  if (params.actor.role !== 'admin') {
    throw new RewardWalletError(403, 'Only Administrators can manage QR pass verification permissions.', 'FORBIDDEN_ADMIN_ONLY');
  }
  const [updated] = await db
    .update(employeeProfiles)
    .set({ canVerifyRewardPasses: Boolean(params.canVerifyRewardPasses) })
    .where(eq(employeeProfiles.userId, params.employeeUserId))
    .returning();
  if (!updated) {
    throw new RewardWalletError(404, 'Municipal Officer profile not found.', 'OFFICER_NOT_FOUND');
  }
  await logAudit({
    actorUserId: params.actor.id,
    actorRole: params.actor.role,
    action: 'OFFICER_QR_PERMISSION_UPDATED',
    entityType: 'employee_profiles',
    entityId: updated.id,
    newValue: { employeeUserId: params.employeeUserId, canVerifyRewardPasses: updated.canVerifyRewardPasses },
    ipAddress: params.ipAddress,
  });
  return updated;
}

