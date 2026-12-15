import type { LangCode, ReferenceData } from '../types/index.ts';
import { translateCategory, translateStage, translateStatus } from './translations.ts';

/**
 * Bidirectional (English <-> Kannada) Notification Localization Engine.
 *
 * Ensures 100% single-language consistency across Administrator, Municipal Officer,
 * and Citizen notification panels (titles, messages, categories, channels, delivery
 * statuses/details, and dynamic admin alerts) regardless of which language a stored
 * database notification was originally written in — while preserving citizen/officer
 * names, token numbers, application IDs, appointment codes, complaint IDs, and dates.
 */

export interface LocalizableNotification {
  title: string;
  message: string;
  type?: string | null;
  channel?: string | null;
  deliveryStatus?: string | null;
  deliveryDetail?: string | null;
}

export interface LocalizedNotificationResult {
  title: string;
  message: string;
  typeLabel: string;
  channelLabel: string;
  statusLabel: string;
  deliveryDetail: string | null;
}

export interface LocalizableAdminAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  targetTab: string;
  count: number;
}

// --- Bidirectional Weekday Maps ---
const WEEKDAY_PAIRS: ReadonlyArray<[string, string]> = [
  ['Monday', 'ಸೋಮವಾರ'],
  ['Tuesday', 'ಮಂಗಳವಾರ'],
  ['Wednesday', 'ಬುಧವಾರ'],
  ['Thursday', 'ಗುರುವಾರ'],
  ['Friday', 'ಶುಕ್ರವಾರ'],
  ['Saturday', 'ಶನಿವಾರ'],
  ['Sunday', 'ಭಾನುವಾರ'],
];

// --- Bidirectional Common Karnataka Public Holiday Names ---
const HOLIDAY_NAME_PAIRS: ReadonlyArray<[string, string]> = [
  ['Republic Day', 'ಗಣರಾಜ್ಯೋತ್ಸವ'],
  ['Independence Day', 'ಸ್ವಾತಂತ್ರ್ಯ ದಿನಾಚರಣೆ'],
  ['Kannada Rajyotsava', 'ಕನ್ನಡ ರಾಜ್ಯೋತ್ಸವ'],
  ['Gandhi Jayanti', 'ಗಾಂಧಿ ಜಯಂತಿ'],
  ['Mahatma Gandhi Jayanti', 'ಮಹಾತ್ಮ ಗಾಂಧಿ ಜಯಂತಿ'],
  ['Ugadi', 'ಯುಗಾದಿ'],
  ['Ugadi Festival', 'ಯುಗಾದಿ ಹಬ್ಬ'],
  ['Makar Sankranti', 'ಮಕರ ಸಂಕ್ರಾಂತಿ'],
  ['Uttarayana Punyakala / Makar Sankranti', 'ಉತ್ತರಾಯಣ ಪುಣ್ಯಕಾಲ / ಮಕರ ಸಂಕ್ರಾಂತಿ'],
  ['Maha Shivaratri', 'ಮಹಾ ಶಿವರಾತ್ರಿ'],
  ['Good Friday', 'ಗುಡ್ ಫ್ರೈಡೇ'],
  ['Dr. B. R. Ambedkar Jayanti', 'ಡಾ. ಬಿ. ಆರ್. ಅಂಬೇಡ್ಕರ್ ಜಯಂತಿ'],
  ['Dr. B.R. Ambedkar Jayanti', 'ಡಾ. ಬಿ.ಆರ್. ಅಂಬೇಡ್ಕರ್ ಜಯಂತಿ'],
  ['Ambedkar Jayanti', 'ಅಂಬೇಡ್ಕರ್ ಜಯಂತಿ'],
  ['May Day', 'ಕಾರ್ಮಿಕ ದಿನಾಚರಣೆ'],
  ['Labour Day', 'ಕಾರ್ಮಿಕ ದಿನಾಚರಣೆ'],
  ['Basava Jayanti', 'ಬಸವ ಜಯಂತಿ'],
  ['Basava Jayanti / Akshaya Tritiya', 'ಬಸವ ಜಯಂತಿ / ಅಕ್ಷಯ ತೃತೀಯ'],
  ['Eid-ul-Fitr', 'ಈದ್-ಉಲ್-ಫಿತರ್'],
  ['Khutub-e-Ramzan', 'ಖುತುಬ್-ಎ-ರಂಜಾನ್'],
  ['Ramzan', 'ರಂಜಾನ್'],
  ['Bakrid', 'ಬಕ್ರೀದ್'],
  ['Eid-ul-Adha', 'ಈದ್-ಉಲ್-ಅಧಾ'],
  ['Last Day of Muharram', 'ಮೊಹರಂ ಕೊನೆಯ ದಿನ'],
  ['Muharram', 'ಮೊಹರಂ'],
  ['Varasiddhi Vinayaka Vrata', 'ವರಸಿದ್ಧಿ ವಿನಾಯಕ ವ್ರತ'],
  ['Ganesh Chaturthi', 'ಗಣೇಶ ಚತುರ್ಥಿ'],
  ['Mahalaya Amavasya', 'ಮಹಾಲಯ ಅಮಾವಾಸ್ಯೆ'],
  ['Mahanavami / Ayudha Puja', 'ಮಹಾನವಮಿ / ಆಯುಧ ಪೂಜೆ'],
  ['Mahanavami', 'ಮಹಾನವಮಿ'],
  ['Ayudha Puja', 'ಆಯುಧ ಪೂಜೆ'],
  ['Vijayadashami', 'ವಿಜಯದಶಮಿ'],
  ['Dussehra', 'ದಸರಾ'],
  ['Maharshi Valmiki Jayanti', 'ಮಹರ್ಷಿ ವಾಲ್ಮೀಕಿ ಜಯಂತಿ'],
  ['Valmiki Jayanti', 'ವಾಲ್ಮೀಕಿ ಜಯಂತಿ'],
  ['Naraka Chaturdashi', 'ನರಕ ಚತುರ್ದಶಿ'],
  ['Deepavali', 'ದೀಪಾವಳಿ'],
  ['Diwali', 'ದೀಪಾವಳಿ'],
  ['Balipadyami / Deepavali', 'ಬಲಿಪಾಡ್ಯಮಿ / ದೀಪಾವಳಿ'],
  ['Balipadyami', 'ಬಲಿಪಾಡ್ಯಮಿ'],
  ['Kanakadasa Jayanti', 'ಕನಕದಾಸ ಜಯಂತಿ'],
  ['Christmas', 'ಕ್ರಿಸ್‌ಮಸ್'],
  ['Christmas Day', 'ಕ್ರಿಸ್‌ಮಸ್ ದಿನ'],
  ["New Year's Day", 'ಹೊಸ ವರ್ಷದ ದಿನ'],
  ['Holi', 'ಹೋಳಿ'],
  ['Mahavir Jayanti', 'ಮಹಾವೀರ ಜಯಂತಿ'],
  ['Buddha Purnima', 'ಬುದ್ಧ ಪೂರ್ಣಿಮಾ'],
  ['Eid-e-Milad', 'ಈದ್-ಎ-ಮಿಲಾದ್'],
  ['Weekly Holiday (Sunday)', 'ವಾರದ ರಜೆ (ಭಾನುವಾರ)'],
  ['Public Holiday', 'ಸಾರ್ವಜನಿಕ ರಜೆ'],
];

// --- Bidirectional Citizen Queue Category Names ---
const QUEUE_CATEGORY_PAIRS: ReadonlyArray<[string, string]> = [
  ['General Citizen', 'ಸಾಮಾನ್ಯ ನಾಗರಿಕರು'],
  ['Senior Citizen (60+)', 'ಹಿರಿಯ ನಾಗರಿಕರು'],
  ['Person with Disability', 'ಅಂಗವೈಕಲ್ಯ ಹೊಂದಿರುವವರು'],
  ['Pregnant Woman', 'ಗರ್ಭಿಣಿಯರು'],
  ['Medical or Mobility Assistance', 'ವೈದ್ಯಕೀಯ ಅಥವಾ ಚಲನವಲನ ಸಹಾಯ ಅಗತ್ಯವಿರುವವರು'],
  ['Other Special Assistance', 'ಇತರೆ ವಿಶೇಷ ಸಹಾಯ ಅಗತ್ಯವಿರುವವರು'],
];

// --- Bidirectional Common Holiday / General Descriptions ---
const HOLIDAY_DESC_PAIRS: ReadonlyArray<[string, string]> = [
  [
    'All Karnataka municipal offices remain closed for this declared government holiday.',
    'ಈ ಘೋಷಿತ ಸರ್ಕಾರಿ ರಜಾದಿನದಂದು ಕರ್ನಾಟಕದ ಎಲ್ಲಾ ಪೌರ ಕಚೇರಿಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  ],
  [
    'Municipal offices are closed for this public holiday.',
    'ಈ ಸಾರ್ವಜನಿಕ ರಜಾದಿನದಂದು ಪೌರ ಕಚೇರಿಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  ],
  [
    'Declared Karnataka Government public holiday.',
    'ಘೋಷಿತ ಕರ್ನಾಟಕ ಸರ್ಕಾರದ ಸಾರ್ವಜನಿಕ ರಜೆ.',
  ],
  [
    'Karnataka Government public holiday. Municipal office counters remain closed.',
    'ಕರ್ನಾಟಕ ಸರ್ಕಾರದ ಸಾರ್ವಜನಿಕ ರಜೆ. ಪೌರ ಕಚೇರಿ ಕೌಂಟರ್‌ಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  ],
  [
    'Weekly municipal holiday. In-person counters remain closed.',
    'ವಾರದ ಪೌರ ರಜಾದಿನ. ನೇರ ಕೌಂಟರ್ ಸೇವೆಗಳು ಮುಚ್ಚಿರುತ್ತವೆ.',
  ],
];

function translateCounterLabel(lang: LangCode, raw: string): string {
  const trimmed = raw.trim();
  const m = trimmed.match(/^(?:Counter|ಕೌಂಟರ್)\s+(.+)$/i);
  if (m) {
    return lang === 'kn' ? `ಕೌಂಟರ್ ${m[1]}` : `Counter ${m[1]}`;
  }
  return trimmed;
}

function translateOfficerRemarkPhrase(lang: LangCode, raw: string): string {
  const trimmed = raw.trim();
  const m = trimmed.match(/^Reviewed by Administrator \((.+?)\)$/i);
  if (m) {
    const st = translateDecisionWord(lang, m[1]);
    return lang === 'kn' ? `ಆಡಳಿತಾಧಿಕಾರಿಯಿಂದ ಪರಿಶೀಲಿಸಲಾಗಿದೆ (${st})` : `Reviewed by Administrator (${st})`;
  }
  if (/^Verified at municipal counter desk\.?$/i.test(trimmed)) {
    return lang === 'kn' ? 'ಪೌರ ಕೌಂಟರ್ ಡೆಸ್ಕ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಲಾಗಿದೆ.' : 'Verified at municipal counter desk.';
  }
  if (/^(?:Please )?upload missing mandatory documents\.?$/i.test(trimmed)) {
    return lang === 'kn'
      ? 'ದಯವಿಟ್ಟು ಬಾಕಿ ಇರುವ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.'
      : 'Please upload missing mandatory documents.';
  }
  if (/^Verified and marked resolved by Municipal Officer\.?$/i.test(trimmed)) {
    return lang === 'kn'
      ? 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಯಿಂದ ಪರಿಶೀಲಿಸಿ ಪರಿಹರಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.'
      : 'Verified and marked resolved by Municipal Officer.';
  }
  return trimmed;
}

function translateReminderAction(lang: LangCode, raw: string): string {
  const trimmed = raw.trim();
  const pairs: ReadonlyArray<[RegExp, string, string]> = [
    [
      /^Arrive 15 minutes early with your Token QR receipt and required original documents\.?$/i,
      'Arrive 15 minutes early with your Token QR receipt and required original documents.',
      'ನಿಮ್ಮ ಟೋಕನ್ QR ರಸೀದಿ ಮತ್ತು ಅಗತ್ಯ ಮೂಲ ದಾಖಲೆಗಳೊಂದಿಗೆ 15 ನಿಮಿಷ ಮುಂಚಿತವಾಗಿ ಆಗಮಿಸಿ.',
    ],
    [
      /^Upload or verify all mandatory documents before your appointment\/deadline\.?$/i,
      'Upload or verify all mandatory documents before your appointment/deadline.',
      'ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಅಥವಾ ಅಂತಿಮ ದಿನಾಂಕದ ಮೊದಲು ಎಲ್ಲಾ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಪರಿಶೀಲಿಸಿ.',
    ],
    [
      /^Verify application stage and keep your Token QR & original documents ready\.?$/i,
      'Verify application stage and keep your Token QR & original documents ready.',
      'ಅರ್ಜಿಯ ಹಂತವನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ನಿಮ್ಮ ಟೋಕನ್ QR ಹಾಗೂ ಮೂಲ ದಾಖಲೆಗಳನ್ನು ಸಿದ್ಧವಾಗಿಡಿ.',
    ],
    [
      /^Review your approval details and download any issued receipts\/documents in My Appointments\.?$/i,
      'Review your approval details and download any issued receipts/documents in My Appointments.',
      'ನಿಮ್ಮ ಅನುಮೋದನೆ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳಲ್ಲಿ ರಸೀದಿ/ದಾಖಲೆಗಳನ್ನು ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ.',
    ],
    [
      /^Open Reward Points to claim your verified civic reward points\.?$/i,
      'Open Reward Points to claim your verified civic reward points.',
      'ನಿಮ್ಮ ಪರಿಶೀಲಿತ ನಾಗರಿಕ ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಪಡೆಯಲು ಬಹುಮಾನ ಅಂಕಗಳ ವಿಭಾಗವನ್ನು ತೆರೆಯಿರಿ.',
    ],
    [
      /^Open Reward Points and click Claim Reward to add points to your wallet\.?$/i,
      'Open Reward Points and click Claim Reward to add points to your wallet.',
      'ನಿಮ್ಮ ವಾಲೆಟ್‌ಗೆ ಅಂಕಗಳನ್ನು ಸೇರಿಸಲು ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ತೆರೆದು ಬಹುಮಾನ ಪಡೆಯಿರಿ ಕ್ಲಿಕ್ ಮಾಡಿ.',
    ],
    [
      /^Open My Complaints to review the officer response and current resolution status\.?$/i,
      'Open My Complaints to review the officer response and current resolution status.',
      'ಅಧಿಕಾರಿಯ ಪ್ರತಿಕ್ರಿಯೆ ಮತ್ತು ಪ್ರಸ್ತುತ ಪರಿಹಾರ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ನನ್ನ ದೂರುಗಳನ್ನು ತೆರೆಯಿರಿ.',
    ],
  ];
  for (const [re, en, kn] of pairs) {
    if (re.test(trimmed)) return lang === 'kn' ? kn : en;
  }
  return trimmed;
}

// --- Notification Category Labels ---
const NOTIFICATION_TYPE_LABELS: Record<string, { en: string; kn: string }> = {
  reminder: { en: 'Reminder', kn: 'ಜ್ಞಾಪನೆ' },
  queue: { en: 'Queue Alert', kn: 'ಸರತಿ ಎಚ್ಚರಿಕೆ' },
  application: { en: 'Application', kn: 'ಅರ್ಜಿ' },
  complaint: { en: 'Civic Complaint', kn: 'ನಾಗರಿಕ ದೂರು' },
  reward: { en: 'Reward', kn: 'ಬಹುಮಾನ' },
  system: { en: 'System Alert', kn: 'ವ್ಯವಸ್ಥೆ ಎಚ್ಚರಿಕೆ' },
};

// --- Notification Channel Labels ---
const NOTIFICATION_CHANNEL_LABELS: Record<string, { en: string; kn: string }> = {
  in_app: { en: 'In-App', kn: 'ಆ್ಯಪ್ ಅಧಿಸೂಚನೆ' },
  email: { en: 'Email', kn: 'ಇಮೇಲ್' },
  sms: { en: 'SMS', kn: 'ಎಸ್‌ಎಂಎಸ್' },
};

function hasKannada(text: string): boolean {
  return /[\u0C80-\u0CFF]/.test(text);
}

function translateWeekday(lang: LangCode, raw: string): string {
  const trimmed = raw.trim();
  for (const [en, kn] of WEEKDAY_PAIRS) {
    if (trimmed.toLowerCase() === en.toLowerCase() || trimmed === kn) {
      return lang === 'kn' ? kn : en;
    }
  }
  return trimmed;
}

function translateHolidayName(lang: LangCode, raw: string): string {
  const trimmed = raw.trim();
  for (const [en, kn] of HOLIDAY_NAME_PAIRS) {
    if (trimmed.toLowerCase() === en.toLowerCase() || trimmed === kn) {
      return lang === 'kn' ? kn : en;
    }
  }
  return trimmed;
}

function translateQueueCategory(lang: LangCode, raw: string): string {
  const trimmed = raw.trim();
  for (const [en, kn] of QUEUE_CATEGORY_PAIRS) {
    if (trimmed.toLowerCase() === en.toLowerCase() || trimmed === kn) {
      return lang === 'kn' ? kn : en;
    }
  }
  return trimmed;
}

function translateHolidayDescription(lang: LangCode, raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  for (const [en, kn] of HOLIDAY_DESC_PAIRS) {
    if (trimmed.toLowerCase() === en.toLowerCase() || trimmed === kn) {
      return lang === 'kn' ? kn : en;
    }
  }
  // If switching to EN and raw description is Kannada (unmapped custom holiday note), give clean EN summary
  if (lang === 'en' && hasKannada(trimmed)) {
    return 'Please plan municipal visits on working days.';
  }
  return trimmed;
}

function localizeRefEntityName(
  lang: LangCode,
  rawName: string,
  refData?: ReferenceData | null
): string {
  const trimmed = rawName.trim();
  if (!trimmed || !refData) return trimmed;

  const lookupList = [
    ...(refData.offices || []),
    ...(refData.departments || []),
    ...(refData.services || []),
  ];
  const lower = trimmed.toLowerCase();
  for (const item of lookupList) {
    if (item.nameEn.toLowerCase() === lower || item.nameKn === trimmed) {
      return lang === 'kn' ? item.nameKn || item.nameEn : item.nameEn;
    }
  }
  return trimmed;
}

function localizeDepartmentList(
  lang: LangCode,
  rawList: string,
  refData?: ReferenceData | null
): string {
  if (!rawList.trim()) return rawList;
  return rawList
    .split(',')
    .map((part) => localizeRefEntityName(lang, part, refData))
    .join(', ');
}

function translateDecisionWord(lang: LangCode, decisionRaw: string): string {
  const key = decisionRaw.trim().toLowerCase().replace(/\s+/g, '_');
  const map: Record<string, { en: string; kn: string }> = {
    approve: { en: 'Approved', kn: 'ಅನುಮೋದಿಸಲಾಗಿದೆ' },
    approved: { en: 'Approved', kn: 'ಅನುಮೋದಿಸಲಾಗಿದೆ' },
    activate: { en: 'Activated', kn: 'ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ' },
    activated: { en: 'Activated', kn: 'ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ' },
    reject: { en: 'Rejected', kn: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ' },
    rejected: { en: 'Rejected', kn: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ' },
    suspend: { en: 'Suspended', kn: 'ಅಮಾನತುಗೊಳಿಸಲಾಗಿದೆ' },
    suspended: { en: 'Suspended', kn: 'ಅಮಾನತುಗೊಳಿಸಲಾಗಿದೆ' },
    deactivate: { en: 'Deactivated', kn: 'ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ' },
    deactivated: { en: 'Deactivated', kn: 'ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ' },
    verified: { en: 'Verified', kn: 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ' },
    verified_approved: { en: 'Verified & Approved', kn: 'ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸಲಾಗಿದೆ' },
    resolved: { en: 'Resolved', kn: 'ಪರಿಹರಿಸಲಾಗಿದೆ' },
    in_progress: { en: 'In Progress', kn: 'ಪ್ರಗತಿಯಲ್ಲಿದೆ' },
    under_review: { en: 'Under Review', kn: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ' },
    missing_documents: { en: 'Missing Documents', kn: 'ದಾಖಲೆಗಳು ಬಾಕಿ ಇವೆ' },
    completed: { en: 'Completed', kn: 'ಪೂರ್ಣಗೊಂಡಿದೆ' },
    pending: { en: 'Pending', kn: 'ಬಾಕಿ ಇದೆ' },
    waiting: { en: 'Waiting', kn: 'ಕಾಯುತ್ತಿದೆ' },
    serving: { en: 'Serving', kn: 'ಸೇವೆ ನಡೆಯುತ್ತಿದೆ' },
    missed: { en: 'Missed', kn: 'ತಪ್ಪಿದೆ' },
  };
  if (map[key]) return lang === 'kn' ? map[key].kn : map[key].en;
  return translateStatus(lang, key);
}

export function translateNotificationType(lang: LangCode, type?: string | null): string {
  const key = (type || 'system').toLowerCase().trim();
  const entry = NOTIFICATION_TYPE_LABELS[key];
  if (entry) return lang === 'kn' ? entry.kn : entry.en;
  return lang === 'kn' ? 'ಅಧಿಸೂಚನೆ' : 'Notification';
}

export function translateNotificationChannel(lang: LangCode, channel?: string | null): string {
  const key = (channel || 'in_app').toLowerCase().trim();
  const entry = NOTIFICATION_CHANNEL_LABELS[key];
  if (entry) return lang === 'kn' ? entry.kn : entry.en;
  return (channel || 'in_app').toUpperCase();
}

export function translateDeliveryDetail(
  lang: LangCode,
  detail?: string | null
): string | null {
  if (!detail || !detail.trim()) return null;
  const trimmed = detail.trim();
  const lower = trimmed.toLowerCase();

  if (lang === 'en') {
    if (!hasKannada(trimmed)) return trimmed;
    if (trimmed.includes('ಪೋರ್ಟಲ್ ಅಧಿಸೂಚನೆ ಕೇಂದ್ರಕ್ಕೆ')) {
      return 'Delivered to portal notification centre';
    }
    if (trimmed.includes('SMS') && trimmed.includes('ಆಯ್ಕೆ')) {
      return 'Citizen has opted out of SMS notifications.';
    }
    return 'Notification delivery recorded.';
  }

  // Kannada translations for standard backend delivery details
  if (lower.includes('delivered to citizen portal notification centre')) {
    return 'ಪೋರ್ಟಲ್ ಅಧಿಸೂಚನೆ ಕೇಂದ್ರಕ್ಕೆ ತಲುಪಿಸಲಾಗಿದೆ';
  }
  if (lower.includes('re-delivered to citizen dashboard notification centre')) {
    return 'ನಾಗರಿಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಅಧಿಸೂಚನೆ ಕೇಂದ್ರಕ್ಕೆ ಮರು-ತಲುಪಿಸಲಾಗಿದೆ';
  }
  if (lower.includes('citizen has opted out of sms notifications; in-app portal alert delivered')) {
    return 'ನಾಗರಿಕರು ಎಸ್‌ಎಂಎಸ್ ಅಧಿಸೂಚನೆಗಳನ್ನು ನಿಲ್ಲಿಸಿದ್ದಾರೆ; ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ತಲುಪಿಸಲಾಗಿದೆ.';
  }
  if (
    lower.includes('citizen has opted out of sms notifications') ||
    lower.includes('citizen has disabled sms notifications')
  ) {
    return 'ನಾಗರಿಕರು ಎಸ್‌ಎಂಎಸ್ ಅಧಿಸೂಚನೆಗಳನ್ನು ನಿಲ್ಲಿಸಿದ್ದಾರೆ.';
  }
  if (lower.includes('automatic sms on token call is paused')) {
    return 'ಆಡಳಿತ ಎಸ್‌ಎಂಎಸ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಸ್ವಯಂಚಾಲಿತ ಎಸ್‌ಎಂಎಸ್ ವಿರಾಮದಲ್ಲಿದೆ.';
  }
  if (lower.includes('submitting sms to gateway')) {
    return 'ಎಸ್‌ಎಂಎಸ್ ಗೇಟ್‌ವೇಗೆ ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...';
  }
  if (lower.includes('duplicate notification skipped')) {
    return 'ನಕಲಿ ಅಧಿಸೂಚನೆಯನ್ನು ತಪ್ಪಿಸಲಾಗಿದೆ.';
  }
  if (
    !lower.includes('sms') &&
    (lower.includes('unavailable') || lower.includes('not configured') || lower.includes('unconfigured'))
  ) {
    return 'ಇಮೇಲ್ ಸೇವೆ ಲಭ್ಯವಿಲ್ಲ; ಆ್ಯಪ್ ಅಧಿಸೂಚನೆ ಸಕ್ರಿಯವಾಗಿದೆ.';
  }
  if (lower.includes('sms') && (lower.includes('not configured') || lower.includes('unconfigured'))) {
    return 'ಎಸ್‌ಎಂಎಸ್ ಗೇಟ್‌ವೇ ಕಾನ್ಫಿಗರ್ ಆಗಿಲ್ಲ; ಆ್ಯಪ್ ಅಧಿಸೂಚನೆ ತಲುಪಿಸಲಾಗಿದೆ.';
  }
  if (lower.includes('delivered') || lower.includes('sent successfully')) {
    return 'ಯಶಸ್ವಿಯಾಗಿ ತಲುಪಿಸಲಾಗಿದೆ.';
  }
  if (lower.includes('disabled email')) {
    return 'ನಾಗರಿಕರು ಇಮೇಲ್ ಅಧಿಸೂಚನೆಗಳನ್ನು ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿದ್ದಾರೆ.';
  }
  return trimmed;
}

/**
 * Localizes dynamic Administrator Command Alerts (shown in Admin Notification Dropdown).
 */
export function localizeAdminAlert(
  lang: LangCode,
  alert: LocalizableAdminAlert
): { title: string; detail: string } {
  const n = alert.count;
  if (alert.id === 'pending-officers') {
    return lang === 'kn'
      ? {
          title: `${n} ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಅನುಮೋದನೆಗಳು ಪರಿಶೀಲನೆಗೆ ಬಾಕಿ ಇವೆ`,
          detail: 'ಅಧಿಕಾರಿಗಳ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಕೌಂಟರ್ ಕರ್ತವ್ಯಗಳನ್ನು ನಿಯೋಜಿಸಿ.',
        }
      : {
          title: `${n} Municipal Officer approval${n > 1 ? 's' : ''} awaiting review`,
          detail: 'Review officer credentials and assign counter duties.',
        };
  }
  if (alert.id === 'offline-iot') {
    return lang === 'kn'
      ? {
          title: `${n} ESP32 ಪ್ರದರ್ಶನ ಘಟಕಗಳು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿವೆ`,
          detail: 'ESP32 IoT ಹಾರ್ಡ್‌ವೇರ್ ವಿಭಾಗದಲ್ಲಿ ಸಾಧನದ ಸಂಪರ್ಕ ಮತ್ತು Wi-Fi ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.',
        }
      : {
          title: `${n} ESP32 display unit${n > 1 ? 's' : ''} reporting offline`,
          detail: 'Inspect hardware heartbeats or verify Wi-Fi connectivity in ESP32 IoT Hardware.',
        };
  }
  if (alert.id === 'pending-complaints') {
    return lang === 'kn'
      ? {
          title: `${n} ತೆರೆದ ನಾಗರಿಕ ದೂರುಗಳಿಗೆ ಕ್ರಮ ಅಗತ್ಯವಿದೆ`,
          detail: 'ಪೌರ SLA ಕಾಲಮಿತಿಯೊಳಗೆ ನಾಗರಿಕರ ದೂರುಗಳನ್ನು ನಿಯೋಜಿಸಿ ಅಥವಾ ಪರಿಶೀಲಿಸಿ.',
        }
      : {
          title: `${n} open civic complaint${n > 1 ? 's' : ''} requiring action`,
          detail: 'Assign or verify citizen reports within municipal SLA timelines.',
        };
  }
  if (alert.id === 'pending-applications') {
    return lang === 'kn'
      ? {
          title: `${n} ಬಾಕಿ ಇರುವ ಸೇವಾ ಅರ್ಜಿಗಳು ಪರಿಶೀಲನೆಯಲ್ಲಿವೆ`,
          detail: 'ಇಲಾಖೆಗಳಾದ್ಯಂತ ಅರ್ಜಿ ಪರಿಶೀಲನೆಯ ಪ್ರಗತಿಯನ್ನು ಮೇಲ್ವಿಚಾರಣೆ ಮಾಡಿ.',
        }
      : {
          title: `${n} pending service application${n > 1 ? 's' : ''} in review`,
          detail: 'Monitor verification turnaround across departments.',
        };
  }
  return { title: alert.title, detail: alert.detail };
}

/**
 * Strips trailing channel suffix like " (SMS)" / " (Email)" / " (ಎಸ್‌ಎಂಎಸ್)" / " (ಇಮೇಲ್)"
 * so base titles can be matched cleanly and re-suffixed in the active language.
 */
function stripChannelSuffix(title: string): { base: string; suffixKind: 'sms' | 'email' | null } {
  if (/\s*\((SMS|ಎಸ್‌ಎಂಎಸ್)\)\s*$/i.test(title)) {
    return { base: title.replace(/\s*\((SMS|ಎಸ್‌ಎಂಎಸ್)\)\s*$/i, '').trim(), suffixKind: 'sms' };
  }
  if (/\s*\((Email|ಇಮೇಲ್)\)\s*$/i.test(title)) {
    return { base: title.replace(/\s*\((Email|ಇಮೇಲ್)\)\s*$/i, '').trim(), suffixKind: 'email' };
  }
  return { base: title.trim(), suffixKind: null };
}

function appendChannelSuffix(title: string, suffixKind: 'sms' | 'email' | null, lang: LangCode): string {
  if (!suffixKind) return title;
  if (suffixKind === 'sms') return `${title} (${lang === 'kn' ? 'ಎಸ್‌ಎಂಎಸ್' : 'SMS'})`;
  return `${title} (${lang === 'kn' ? 'ಇಮೇಲ್' : 'Email'})`;
}

/**
 * Localizes any notification title cleanly into 100% English or 100% Kannada.
 * Handles BOTH EN -> KN and KN -> EN (including existing DB records stored in either language).
 */
export function localizeNotificationTitle(
  lang: LangCode,
  rawTitle: string,
  refData?: ReferenceData | null
): string {
  if (!rawTitle) return '';
  const { base, suffixKind } = stripChannelSuffix(rawTitle);
  const done = (translated: string) => appendChannelSuffix(translated, suffixKind, lang);

  let m: RegExpMatchArray | null;

  // 1. Public Holiday titles (Officer & Citizen — EN & KN)
  if ((m = base.match(/^(?:New Public Holiday Declared|ಹೊಸ ಸಾರ್ವಜನಿಕ ರಜೆ ಘೋಷಿಸಲಾಗಿದೆ):\s*(.+)$/i))) {
    const hName = translateHolidayName(lang, m[1]);
    return done(lang === 'kn' ? `ಹೊಸ ಸಾರ್ವಜನಿಕ ರಜೆ ಘೋಷಿಸಲಾಗಿದೆ: ${hName}` : `New Public Holiday Declared: ${hName}`);
  }
  if ((m = base.match(/^(?:Public Holiday Updated|ಸಾರ್ವಜನಿಕ ರಜೆ ನವೀಕರಿಸಲಾಗಿದೆ):\s*(.+)$/i))) {
    const hName = translateHolidayName(lang, m[1]);
    return done(lang === 'kn' ? `ಸಾರ್ವಜನಿಕ ರಜೆ ನವೀಕರಿಸಲಾಗಿದೆ: ${hName}` : `Public Holiday Updated: ${hName}`);
  }
  if ((m = base.match(/^(?:Public Holiday Removed|ಸಾರ್ವಜನಿಕ ರಜೆ ತೆಗೆದುಹಾಕಲಾಗಿದೆ):\s*(.+)$/i))) {
    const hName = translateHolidayName(lang, m[1]);
    return done(lang === 'kn' ? `ಸಾರ್ವಜನಿಕ ರಜೆ ತೆಗೆದುಹಾಕಲಾಗಿದೆ: ${hName}` : `Public Holiday Removed: ${hName}`);
  }
  if ((m = base.match(/^(?:Upcoming Public Holiday|ಮುಂಬರುವ ಸಾರ್ವಜನಿಕ ರಜೆ):\s*(.+?)\s*\((\d{4}-\d{2}-\d{2})\)$/i))) {
    const hName = translateHolidayName(lang, m[1]);
    return done(
      lang === 'kn'
        ? `ಮುಂಬರುವ ಸಾರ್ವಜನಿಕ ರಜೆ: ${hName} (${m[2]})`
        : `Upcoming Public Holiday: ${hName} (${m[2]})`
    );
  }
  if (
    (m = base.match(
      /^(?:Appointment Affected by Public Holiday|ಸಾರ್ವಜನಿಕ ರಜಾದಿನದಿಂದ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಪ್ರಭಾವಿತವಾಗಿದೆ):\s*(.+)$/i
    ))
  ) {
    const hName = translateHolidayName(lang, m[1]);
    return done(
      lang === 'kn'
        ? `ಸಾರ್ವಜನಿಕ ರಜಾದಿನದಿಂದ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಪ್ರಭಾವಿತವಾಗಿದೆ: ${hName}`
        : `Appointment Affected by Public Holiday: ${hName}`
    );
  }
  if ((m = base.match(/^Public Holiday Removed on (\d{4}-\d{2}-\d{2})$/i)) || (m = base.match(/^(\d{4}-\d{2}-\d{2}) ರಂದು ಸಾರ್ವಜನಿಕ ರಜೆ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ$/))) {
    return done(
      lang === 'kn'
        ? `${m[1]} ರಂದು ಸಾರ್ವಜನಿಕ ರಜೆ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ`
        : `Public Holiday Removed on ${m[1]}`
    );
  }

  // 2. Officer & Admin account / department / workload notifications
  if (
    /^(?:New Employee Registration Pending Approval|New Municipal Officer Registration Pending Approval|ಹೊಸ ಅಧಿಕಾರಿ ನೋಂದಣಿ ಅನುಮೋದನೆಗೆ ಬಾಕಿ ಇದೆ|ಹೊಸ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನೋಂದಣಿ ಅನುಮೋದನೆಗೆ ಬಾಕಿ ಇದೆ)$/i.test(
      base
    )
  ) {
    return done(
      lang === 'kn'
        ? 'ಹೊಸ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನೋಂದಣಿ ಅನುಮೋದನೆಗೆ ಬಾಕಿ ಇದೆ'
        : 'New Municipal Officer Registration Pending Approval'
    );
  }
  if (/^(?:New Admin Account Approval Request|ಹೊಸ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆ ಅನುಮೋದನೆ ವಿನಂತಿ)$/i.test(base)) {
    return done(
      lang === 'kn'
        ? 'ಹೊಸ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆ ಅನುಮೋದನೆ ವಿನಂತಿ'
        : 'New Admin Account Approval Request'
    );
  }
  if (
    (m = base.match(/^(?:Municipal Officer|Employee) Account\s+(.+)$/i)) ||
    (m = base.match(/^ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಖಾತೆ\s+(.+)$/))
  ) {
    const dec = translateDecisionWord(lang, m[1]);
    return done(lang === 'kn' ? `ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಖಾತೆ ${dec}` : `Municipal Officer Account ${dec}`);
  }
  if ((m = base.match(/^Administrator Account\s+(.+)$/i)) || (m = base.match(/^ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆ\s+(.+)$/))) {
    const dec = translateDecisionWord(lang, m[1]);
    return done(lang === 'kn' ? `ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆ ${dec}` : `Administrator Account ${dec}`);
  }
  if (/^(?:Civic Complaint Assigned|ನಾಗರಿಕ ದೂರು ನಿಯೋಜಿಸಲಾಗಿದೆ)$/i.test(base)) {
    return done(lang === 'kn' ? 'ನಾಗರಿಕ ದೂರು ನಿಯೋಜಿಸಲಾಗಿದೆ' : 'Civic Complaint Assigned');
  }
  if (/^(?:Assigned Municipal Departments Updated|ನಿಯೋಜಿತ ನಗರ ಪಾಲಿಕೆ ಇಲಾಖೆಗಳನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ)$/i.test(base)) {
    return done(
      lang === 'kn'
        ? 'ನಿಯೋಜಿತ ನಗರ ಪಾಲಿಕೆ ಇಲಾಖೆಗಳನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ'
        : 'Assigned Municipal Departments Updated'
    );
  }
  if (/^(?:New Municipal Department\(s\) Assigned|ಹೊಸ ನಗರ ಪಾಲಿಕೆ ಇಲಾಖೆ ನಿಯೋಜಿಸಲಾಗಿದೆ)$/i.test(base)) {
    return done(
      lang === 'kn'
        ? 'ಹೊಸ ನಗರ ಪಾಲಿಕೆ ಇಲಾಖೆ ನಿಯೋಜಿಸಲಾಗಿದೆ'
        : 'New Municipal Department(s) Assigned'
    );
  }
  if (/^(?:Department Assignment Removed|ಇಲಾಖೆ ನಿಯೋಜನೆ ತೆಗೆದುಹಾಕಲಾಗಿದೆ)$/i.test(base)) {
    return done(lang === 'kn' ? 'ಇಲಾಖೆ ನಿಯೋಜನೆ ತೆಗೆದುಹಾಕಲಾಗಿದೆ' : 'Department Assignment Removed');
  }
  if ((m = base.match(/^(\d+)\s+New Application\(s\) Assigned$/i)) || (m = base.match(/^(\d+)\s+ಹೊಸ ಅರ್ಜಿ\(ಗಳನ್ನು\) ನಿಯೋಜಿಸಲಾಗಿದೆ$/))) {
    return done(
      lang === 'kn' ? `${m[1]} ಹೊಸ ಅರ್ಜಿ(ಗಳನ್ನು) ನಿಯೋಜಿಸಲಾಗಿದೆ` : `${m[1]} New Application(s) Assigned`
    );
  }
  if ((m = base.match(/^(\d+)\s+Application\(s\) Reassigned to You$/i)) || (m = base.match(/^(\d+)\s+ಅರ್ಜಿ\(ಗಳನ್ನು\) ನಿಮಗೆ ಮರುನಿಯೋಜಿಸಲಾಗಿದೆ$/))) {
    return done(
      lang === 'kn'
        ? `${m[1]} ಅರ್ಜಿ(ಗಳನ್ನು) ನಿಮಗೆ ಮರುನಿಯೋಜಿಸಲಾಗಿದೆ`
        : `${m[1]} Application(s) Reassigned to You`
    );
  }
  if ((m = base.match(/^(\d+)\s+Pending Application\(s\) Reassigned$/i)) || (m = base.match(/^(\d+)\s+ಬಾಕಿ ಅರ್ಜಿ\(ಗಳನ್ನು\) ಮರುನಿಯೋಜಿಸಲಾಗಿದೆ$/))) {
    return done(
      lang === 'kn'
        ? `${m[1]} ಬಾಕಿ ಅರ್ಜಿ(ಗಳನ್ನು) ಮರುನಿಯೋಜಿಸಲಾಗಿದೆ`
        : `${m[1]} Pending Application(s) Reassigned`
    );
  }

  // 3. Queue & Token notifications
  if ((m = base.match(/^Now Serving Your Token:\s*(.+)$/i)) || (m = base.match(/^ನಿಮ್ಮ ಟೋಕನ್ ಈಗ ಕರೆಯಲಾಗಿದೆ:\s*(.+)$/))) {
    return done(lang === 'kn' ? `ನಿಮ್ಮ ಟೋಕನ್ ಈಗ ಕರೆಯಲಾಗಿದೆ: ${m[1]}` : `Now Serving Your Token: ${m[1]}`);
  }
  if ((m = base.match(/^Token\s+(\S+)\s+Recalled$/i)) || (m = base.match(/^ಟೋಕನ್\s+(\S+)\s+ಮರುಕರೆ ಮಾಡಲಾಗಿದೆ$/))) {
    return done(lang === 'kn' ? `ಟೋಕನ್ ${m[1]} ಮರುಕರೆ ಮಾಡಲಾಗಿದೆ` : `Token ${m[1]} Recalled`);
  }
  if ((m = base.match(/^Token\s+(\S+)\s+Skipped$/i)) || (m = base.match(/^ಟೋಕನ್\s+(\S+)\s+ಬಿಟ್ಟುಹೋಗಲಾಗಿದೆ$/))) {
    return done(lang === 'kn' ? `ಟೋಕನ್ ${m[1]} ಬಿಟ್ಟುಹೋಗಲಾಗಿದೆ` : `Token ${m[1]} Skipped`);
  }
  if ((m = base.match(/^Token\s+(\S+)\s+Transferred$/i)) || (m = base.match(/^ಟೋಕನ್\s+(\S+)\s+ವರ್ಗಾಯಿಸಲಾಗಿದೆ$/))) {
    return done(lang === 'kn' ? `ಟೋಕನ್ ${m[1]} ವರ್ಗಾಯಿಸಲಾಗಿದೆ` : `Token ${m[1]} Transferred`);
  }
  if ((m = base.match(/^Service Completed\s*[—-]\s*Token\s+(\S+)$/i)) || (m = base.match(/^ಸೇವೆ ಪೂರ್ಣಗೊಂಡಿದೆ\s*[—-]\s*ಟೋಕನ್\s+(\S+)$/))) {
    return done(lang === 'kn' ? `ಸೇವೆ ಪೂರ್ಣಗೊಂಡಿದೆ — ಟೋಕನ್ ${m[1]}` : `Service Completed — Token ${m[1]}`);
  }
  if ((m = base.match(/^Queue Moving\s*[—-]\s*Token\s+(\S+)$/i)) || (m = base.match(/^ಸರತಿ ಮುಂದುವರಿಯುತ್ತಿದೆ\s*[—-]\s*ಟೋಕನ್\s+(\S+)$/))) {
    return done(lang === 'kn' ? `ಸರತಿ ಮುಂದುವರಿಯುತ್ತಿದೆ — ಟೋಕನ್ ${m[1]}` : `Queue Moving — Token ${m[1]}`);
  }
  if ((m = base.match(/^You Are Next!\s*Token\s+(\S+)$/i)) || (m = base.match(/^ಮುಂದಿನ ಸರತಿ ನಿಮ್ಮದು!\s*ಟೋಕನ್\s+(\S+)$/))) {
    return done(lang === 'kn' ? `ಮುಂದಿನ ಸರತಿ ನಿಮ್ಮದು! ಟೋಕನ್ ${m[1]}` : `You Are Next! Token ${m[1]}`);
  }
  if ((m = base.match(/^Token Approaching\s*[—-]\s*(\S+)$/i)) || (m = base.match(/^ನಿಮ್ಮ ಟೋಕನ್ ಹತ್ತಿರವಾಗುತ್ತಿದೆ\s*[—-]\s*(\S+)$/))) {
    return done(lang === 'kn' ? `ನಿಮ್ಮ ಟೋಕನ್ ಹತ್ತಿರವಾಗುತ್ತಿದೆ — ${m[1]}` : `Token Approaching — ${m[1]}`);
  }
  if ((m = base.match(/^Municipal Officer Alert\s*[—-]\s*Token\s+(\S+)$/i)) || (m = base.match(/^ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಎಚ್ಚರಿಕೆ\s*[—-]\s*ಟೋಕನ್\s+(\S+)$/))) {
    return done(lang === 'kn' ? `ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಎಚ್ಚರಿಕೆ — ಟೋಕನ್ ${m[1]}` : `Municipal Officer Alert — Token ${m[1]}`);
  }
  if ((m = base.match(/^Municipal Admin Alert\s*[—-]\s*Token\s+(\S+)$/i)) || (m = base.match(/^ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತ ಎಚ್ಚರಿಕೆ\s*[—-]\s*ಟೋಕನ್\s+(\S+)$/))) {
    return done(lang === 'kn' ? `ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತ ಎಚ್ಚರಿಕೆ — ಟೋಕನ್ ${m[1]}` : `Municipal Admin Alert — Token ${m[1]}`);
  }
  if (/^(?:Municipal Administration Notification|ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತ ಅಧಿಸೂಚನೆ)$/i.test(base)) {
    return done(lang === 'kn' ? 'ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತ ಅಧಿಸೂಚನೆ' : 'Municipal Administration Notification');
  }
  if ((m = base.match(/^Appointment Reminder:\s*Token\s+(\S+)$/i)) || (m = base.match(/^ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಜ್ಞಾಪನೆ:\s*ಟೋಕನ್\s+(\S+)$/))) {
    return done(lang === 'kn' ? `ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಜ್ಞಾಪನೆ: ಟೋಕನ್ ${m[1]}` : `Appointment Reminder: Token ${m[1]}`);
  }
  if ((m = base.match(/^Appointment Confirmed\s*[—-]\s*Token\s+(\S+)$/i)) || (m = base.match(/^ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದೃಢೀಕರಿಸಲಾಗಿದೆ\s*[—-]\s*ಟೋಕನ್\s+(\S+)$/))) {
    return done(lang === 'kn' ? `ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದೃಢೀಕರಿಸಲಾಗಿದೆ — ಟೋಕನ್ ${m[1]}` : `Appointment Confirmed — Token ${m[1]}`);
  }
  if ((m = base.match(/^Appointment Rescheduled\s*\(([^)]+)\)$/i)) || (m = base.match(/^ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮರುನಿಗದಿಪಡಿಸಲಾಗಿದೆ\s*\(([^)]+)\)$/))) {
    return done(lang === 'kn' ? `ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮರುನಿಗದಿಪಡಿಸಲಾಗಿದೆ (${m[1]})` : `Appointment Rescheduled (${m[1]})`);
  }
  if ((m = base.match(/^Application Confirmation Email\s*\(([^)]+)\)$/i)) || (m = base.match(/^ಅರ್ಜಿ ದೃಢೀಕರಣ ಇಮೇಲ್\s*\(([^)]+)\)$/))) {
    return done(lang === 'kn' ? `ಅರ್ಜಿ ದೃಢೀಕರಣ ಇಮೇಲ್ (${m[1]})` : `Application Confirmation Email (${m[1]})`);
  }
  if ((m = base.match(/^Priority Request\s+(Approved|Rejected)\s*\(([^)]+)\)$/i))) {
    const dec = translateDecisionWord(lang, m[1]);
    return done(lang === 'kn' ? `ಆದ್ಯತೆ ವಿನಂತಿ ${dec} (${m[2]})` : `Priority Request ${dec} (${m[2]})`);
  }
  if ((m = base.match(/^ಆದ್ಯತೆ ವಿನಂತಿ\s+(.+?)\s*\(([^)]+)\)$/))) {
    const dec = translateDecisionWord(lang, m[1]);
    return done(lang === 'kn' ? `ಆದ್ಯತೆ ವಿನಂತಿ ${dec} (${m[2]})` : `Priority Request ${dec} (${m[2]})`);
  }
  if ((m = base.match(/^(?:Citizen Queue Category Approved|ನಾಗರಿಕರ ಸರತಿ ವರ್ಗ ಅನುಮೋದಿಸಲಾಗಿದೆ):\s*(.+)$/i))) {
    const cat = translateQueueCategory(lang, m[1]);
    return done(lang === 'kn' ? `ನಾಗರಿಕರ ಸರತಿ ವರ್ಗ ಅನುಮೋದಿಸಲಾಗಿದೆ: ${cat}` : `Citizen Queue Category Approved: ${cat}`);
  }
  if ((m = base.match(/^(?:Citizen Queue Category Update|ನಾಗರಿಕರ ಸರತಿ ವರ್ಗ ನವೀಕರಣ):\s*(.+)$/i))) {
    const cat = translateQueueCategory(lang, m[1]);
    return done(lang === 'kn' ? `ನಾಗರಿಕರ ಸರತಿ ವರ್ಗ ನವೀಕರಣ: ${cat}` : `Citizen Queue Category Update: ${cat}`);
  }

  // 4. Application & Document verification notifications
  if (/^(?:Uploaded Document Rejected\s*[—-]\s*Replacement Required|ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ\s*[—-]\s*ಮರು-ಅಪ್‌ಲೋಡ್ ಅಗತ್ಯವಿದೆ)$/i.test(base)) {
    return done(
      lang === 'kn'
        ? 'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ — ಮರು-ಅಪ್‌ಲೋಡ್ ಅಗತ್ಯವಿದೆ'
        : 'Uploaded Document Rejected — Replacement Required'
    );
  }
  if ((m = base.match(/^Application\s+([A-Z0-9-]+)\s+Submitted$/i)) || (m = base.match(/^ಅರ್ಜಿ\s+([A-Z0-9-]+)\s+ಸಲ್ಲಿಸಲಾಗಿದೆ$/))) {
    return done(lang === 'kn' ? `ಅರ್ಜಿ ${m[1]} ಸಲ್ಲಿಸಲಾಗಿದೆ` : `Application ${m[1]} Submitted`);
  }
  if ((m = base.match(/^Booking Confirmation Email\s*\(([^)]+)\)$/i)) || (m = base.match(/^ಬುಕಿಂಗ್ ದೃಢೀಕರಣ ಇಮೇಲ್\s*\(([^)]+)\)$/))) {
    return done(lang === 'kn' ? `ಬುಕಿಂಗ್ ದೃಢೀಕರಣ ಇಮೇಲ್ (${m[1]})` : `Booking Confirmation Email (${m[1]})`);
  }
  if ((m = base.match(/^Token\s+(\S+)\s+Confirmed$/i)) || (m = base.match(/^ಟೋಕನ್\s+(\S+)\s+ದೃಢೀಕರಿಸಲಾಗಿದೆ$/))) {
    return done(lang === 'kn' ? `ಟೋಕನ್ ${m[1]} ದೃಢೀಕರಿಸಲಾಗಿದೆ` : `Token ${m[1]} Confirmed`);
  }
  if ((m = base.match(/^Token\s+(\S+)\s+Marked Missed$/i)) || (m = base.match(/^ಟೋಕನ್\s+(\S+)\s+ತಪ್ಪಿದಂತೆ ಗುರುತಿಸಲಾಗಿದೆ$/))) {
    return done(lang === 'kn' ? `ಟೋಕನ್ ${m[1]} ತಪ್ಪಿದಂತೆ ಗುರುತಿಸಲಾಗಿದೆ` : `Token ${m[1]} Marked Missed`);
  }
  if ((m = base.match(/^(?:Application|ಅರ್ಜಿ)\s+([A-Z0-9-]+):\s*(.+)$/i))) {
    const appNo = m[1];
    const rawStage = m[2].trim();
    const stageKey = rawStage.toLowerCase().replace(/\s+/g, '_');
    const translatedStage =
      translateStage(lang, stageKey) !== stageKey.replace(/_/g, ' ')
        ? translateStage(lang, stageKey)
        : translateDecisionWord(lang, rawStage);
    return done(lang === 'kn' ? `ಅರ್ಜಿ ${appNo}: ${translatedStage}` : `Application ${appNo}: ${translatedStage}`);
  }

  // 5. Civic Complaints & Escalations
  if (
    (m = base.match(/^Civic Complaint Update\s*\(([^)]+)\):\s*(.+)$/i)) ||
    (m = base.match(/^ನಾಗರಿಕ ದೂರು ನವೀಕರಣ\s*\(([^)]+)\):\s*(.+)$/))
  ) {
    const dec = translateDecisionWord(lang, m[2]);
    return done(lang === 'kn' ? `ನಾಗರಿಕ ದೂರು ನವೀಕರಣ (${m[1]}): ${dec}` : `Civic Complaint Update (${m[1]}): ${dec}`);
  }
  if (
    (m = base.match(/^Unclaimed Civic Reward\s*\(\+(\d+)\s*pts\):\s*(\S+)$/i)) ||
    (m = base.match(/^ಪಡೆಯದ ನಾಗರಿಕ ಬಹುಮಾನ\s*\(\+(\d+)\s*ಅಂಕಗಳು\):\s*(\S+)$/))
  ) {
    return done(
      lang === 'kn'
        ? `ಪಡೆಯದ ನಾಗರಿಕ ಬಹುಮಾನ (+${m[1]} ಅಂಕಗಳು): ${m[2]}`
        : `Unclaimed Civic Reward (+${m[1]} pts): ${m[2]}`
    );
  }
  if ((m = base.match(/^Civic Issue Reported\s*\(([^)]+)\)$/i)) || (m = base.match(/^ನಾಗರಿಕ ದೂರು ದಾಖಲಾಗಿದೆ\s*\(([^)]+)\)$/))) {
    return done(lang === 'kn' ? `ನಾಗರಿಕ ದೂರು ದಾಖಲಾಗಿದೆ (${m[1]})` : `Civic Issue Reported (${m[1]})`);
  }
  if ((m = base.match(/^Complaint\s+([A-Z0-9-]+)\s*[—-]\s*(.+)$/i)) || (m = base.match(/^ದೂರು\s+([A-Z0-9-]+)\s*[—-]\s*(.+)$/))) {
    const dec = translateDecisionWord(lang, m[2]);
    return done(lang === 'kn' ? `ದೂರು ${m[1]} — ${dec}` : `Complaint ${m[1]} — ${dec}`);
  }
  if ((m = base.match(/^Complaint\s+([A-Z0-9-]+)\s+Updated$/i)) || (m = base.match(/^ದೂರು\s+([A-Z0-9-]+)\s+ನವೀಕರಿಸಲಾಗಿದೆ$/))) {
    return done(lang === 'kn' ? `ದೂರು ${m[1]} ನವೀಕರಿಸಲಾಗಿದೆ` : `Complaint ${m[1]} Updated`);
  }
  if ((m = base.match(/^Escalation Level\s+(\d+):\s*Complaint\s+([A-Z0-9-]+)$/i)) || (m = base.match(/^ಮೇಲ್ಮನವಿ ಹಂತ\s+(\d+):\s*ದೂರು\s+([A-Z0-9-]+)$/))) {
    return done(lang === 'kn' ? `ಮೇಲ್ಮನವಿ ಹಂತ ${m[1]}: ದೂರು ${m[2]}` : `Escalation Level ${m[1]}: Complaint ${m[2]}`);
  }
  if ((m = base.match(/^Complaint\s+([A-Z0-9-]+)\s+Escalated\s*\(Level\s+(\d+)\)$/i)) || (m = base.match(/^ದೂರು\s+([A-Z0-9-]+)\s+ಮೇಲ್ಮನವಿ ಮಾಡಲಾಗಿದೆ\s*\(ಹಂತ\s+(\d+)\)$/))) {
    return done(lang === 'kn' ? `ದೂರು ${m[1]} ಮೇಲ್ಮನವಿ ಮಾಡಲಾಗಿದೆ (ಹಂತ ${m[2]})` : `Complaint ${m[1]} Escalated (Level ${m[2]})`);
  }

  // 6. Rewards & Reward Priority notifications
  if ((m = base.match(/^Reward Claimed\s*\(([^)]+)\)$/i)) || (m = base.match(/^ಬಹುಮಾನ ಪಡೆಯಲಾಗಿದೆ\s*\(([^)]+)\)$/))) {
    return done(lang === 'kn' ? `ಬಹುಮಾನ ಪಡೆಯಲಾಗಿದೆ (${m[1]})` : `Reward Claimed (${m[1]})`);
  }
  if ((m = base.match(/^Reward Redeemed\s*\(([^)]+)\)$/i)) || (m = base.match(/^ಬಹುಮಾನ ವಿನಿಮಯವಾಗಿದೆ\s*\(([^)]+)\)$/))) {
    return done(lang === 'kn' ? `ಬಹುಮಾನ ವಿನಿಮಯವಾಗಿದೆ (${m[1]})` : `Reward Redeemed (${m[1]})`);
  }
  if ((m = base.match(/^Reward Pass Used\s*\(([^)]+)\)$/i)) || (m = base.match(/^ಬಹುಮಾನ ಪಾಸ್ ಬಳಸಲಾಗಿದೆ\s*\(([^)]+)\)$/))) {
    return done(lang === 'kn' ? `ಬಹುಮಾನ ಪಾಸ್ ಬಳಸಲಾಗಿದೆ (${m[1]})` : `Reward Pass Used (${m[1]})`);
  }
  if ((m = base.match(/^(.+?)\s+Approved\s*[—-]\s*([A-Z0-9-]+)$/i)) || (m = base.match(/^(.+?)\s+ಅನುಮೋದಿಸಲಾಗಿದೆ\s*[—-]\s*([A-Z0-9-]+)$/))) {
    const label = /urgent|ತುರ್ತು/i.test(m[1])
      ? lang === 'kn'
        ? 'ತುರ್ತು ಆದ್ಯತೆ'
        : 'Urgent Priority'
      : /priority|ಆದ್ಯತೆ/i.test(m[1])
        ? lang === 'kn'
          ? 'ಆದ್ಯತಾ ಸೇವೆ'
          : 'Priority Service'
        : m[1];
    return done(lang === 'kn' ? `${label} ಅನುಮೋದಿಸಲಾಗಿದೆ — ${m[2]}` : `${label} Approved — ${m[2]}`);
  }
  if ((m = base.match(/^Reward Priority Cancelled\s*[—-]\s*([A-Z0-9-]+)$/i)) || (m = base.match(/^ಬಹುಮಾನ ಆದ್ಯತೆ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ\s*[—-]\s*([A-Z0-9-]+)$/))) {
    return done(lang === 'kn' ? `ಬಹುಮಾನ ಆದ್ಯತೆ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ — ${m[1]}` : `Reward Priority Cancelled — ${m[1]}`);
  }

  // 7. Generic reminder titles
  if (
    (m = base.match(/^Upcoming Appointment:\s*(.+?)\s*\((?:Token|ಟೋಕನ್)\s+(\S+)\)$/i)) ||
    (m = base.match(/^ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್:\s*(.+?)\s*\((?:Token|ಟೋಕನ್)\s+(\S+)\)$/))
  ) {
    const svc = localizeRefEntityName(lang, m[1], refData);
    return done(
      lang === 'kn'
        ? `ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್: ${svc} (ಟೋಕನ್ ${m[2]})`
        : `Upcoming Appointment: ${svc} (Token ${m[2]})`
    );
  }
  if ((m = base.match(/^Upcoming Appointment:\s*(.+)$/i)) || (m = base.match(/^ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್:\s*(.+)$/))) {
    const svc = localizeRefEntityName(lang, m[1], refData);
    return done(lang === 'kn' ? `ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್: ${svc}` : `Upcoming Appointment: ${svc}`);
  }
  if ((m = base.match(/^Document Submission Deadline:\s*(.+)$/i)) || (m = base.match(/^ದಾಖಲೆ ಸಲ್ಲಿಕೆ ಅಂತಿಮ ದಿನಾಂಕ:\s*(.+)$/))) {
    return done(lang === 'kn' ? `ದಾಖಲೆ ಸಲ್ಲಿಕೆ ಅಂತಿಮ ದಿನಾಂಕ: ${m[1]}` : `Document Submission Deadline: ${m[1]}`);
  }
  if ((m = base.match(/^Pending Application Check:\s*(.+)$/i)) || (m = base.match(/^ಬಾಕಿ ಅರ್ಜಿ ಪರಿಶೀಲನೆ:\s*(.+)$/))) {
    return done(lang === 'kn' ? `ಬಾಕಿ ಅರ್ಜಿ ಪರಿಶೀಲನೆ: ${m[1]}` : `Pending Application Check: ${m[1]}`);
  }
  if ((m = base.match(/^Document Submission Required:\s*(.+)$/i)) || (m = base.match(/^ದಾಖಲೆ ಸಲ್ಲಿಕೆ ಅಗತ್ಯವಿದೆ:\s*(.+)$/))) {
    return done(lang === 'kn' ? `ದಾಖಲೆ ಸಲ್ಲಿಕೆ ಅಗತ್ಯವಿದೆ: ${m[1]}` : `Document Submission Required: ${m[1]}`);
  }

  // Fallback: if switching to EN and title still contains Kannada text not matched above
  if (lang === 'en' && hasKannada(base)) {
    return done('Municipal Portal Notification');
  }
  return done(base);
}

/**
 * Localizes any notification message cleanly into 100% English or 100% Kannada.
 * Handles BOTH EN -> KN and KN -> EN (including existing DB records stored in either language).
 */
export function localizeNotificationMessage(
  lang: LangCode,
  rawMessage: string,
  refData?: ReferenceData | null
): string {
  if (!rawMessage) return '';
  const text = rawMessage.trim();
  let m: RegExpMatchArray | null;

  // --- 1. Public Holiday Officer Messages (EN <-> KN) ---
  if (
    (m = text.match(
      /^(\d{4}-\d{2}-\d{2})\s*\(([^)]+)\)\s*[—-]\s*(.+?)\.\s*(Municipal office closed\.|Special holiday schedule applies\.)(?:\s*(\d+)\s+booked appointment\(s\) at your office are impacted\.)?$/i
    ))
  ) {
    const [, date, dayRaw, hTitleRaw, closedClause, affectedCount] = m;
    const day = translateWeekday(lang, dayRaw);
    const hTitle = translateHolidayName(lang, hTitleRaw);
    const isClosed = /closed/i.test(closedClause);
    if (lang === 'kn') {
      const affected = affectedCount
        ? ` ನಿಮ್ಮ ಕಚೇರಿಯಲ್ಲಿ ${affectedCount} ಬುಕ್ ಮಾಡಿದ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಪ್ರಭಾವಿತವಾಗಿವೆ.`
        : '';
      return `${date} (${day}) — ${hTitle}. ${
        isClosed ? 'ಪೌರ ಕಚೇರಿ ಮುಚ್ಚಿರುತ್ತದೆ.' : 'ವಿಶೇಷ ರಜಾ ವೇಳಾಪಟ್ಟಿ ಅನ್ವಯಿಸುತ್ತದೆ.'
      }${affected}`;
    }
    const affected = affectedCount
      ? ` ${affectedCount} booked appointment(s) at your office are impacted.`
      : '';
    return `${date} (${day}) — ${hTitle}. ${
      isClosed ? 'Municipal office closed.' : 'Special holiday schedule applies.'
    }${affected}`;
  }

  if (
    (m = text.match(
      /^(\d{4}-\d{2}-\d{2})\s*\(([^)]+)\)\s*[—-]\s*(.+?)\.\s*(ಪೌರ ಕಚೇರಿ ಮುಚ್ಚಿರುತ್ತದೆ\.|ವಿಶೇಷ ರಜಾ ವೇಳಾಪಟ್ಟಿ ಅನ್ವಯಿಸುತ್ತದೆ\.)(?:\s*ನಿಮ್ಮ ಕಚೇರಿಯಲ್ಲಿ\s*(\d+)\s*ಬುಕ್ ಮಾಡಿದ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಪ್ರಭಾವಿತವಾಗಿವೆ\.)?$/
    ))
  ) {
    const [, date, dayRaw, hTitleRaw, closedClause, affectedCount] = m;
    const day = translateWeekday(lang, dayRaw);
    const hTitle = translateHolidayName(lang, hTitleRaw);
    const isClosed = closedClause.includes('ಮುಚ್ಚಿರುತ್ತದೆ');
    if (lang === 'kn') {
      const affected = affectedCount
        ? ` ನಿಮ್ಮ ಕಚೇರಿಯಲ್ಲಿ ${affectedCount} ಬುಕ್ ಮಾಡಿದ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಪ್ರಭಾವಿತವಾಗಿವೆ.`
        : '';
      return `${date} (${day}) — ${hTitle}. ${
        isClosed ? 'ಪೌರ ಕಚೇರಿ ಮುಚ್ಚಿರುತ್ತದೆ.' : 'ವಿಶೇಷ ರಜಾ ವೇಳಾಪಟ್ಟಿ ಅನ್ವಯಿಸುತ್ತದೆ.'
      }${affected}`;
    }
    const affected = affectedCount
      ? ` ${affectedCount} booked appointment(s) at your office are impacted.`
      : '';
    return `${date} (${day}) — ${hTitle}. ${
      isClosed ? 'Municipal office closed.' : 'Special holiday schedule applies.'
    }${affected}`;
  }

  if (
    (m = text.match(
      /^Administrator removed the holiday "(.+?)" \((\d{4}-\d{2}-\d{2})\)\. Office schedule restored\.$/i
    )) ||
    (m = text.match(
      /^ಆಡಳಿತಾಧಿಕಾರಿಗಳು "(.+?)" \((\d{4}-\d{2}-\d{2})\) ರಜೆಯನ್ನು ತೆಗೆದುಹಾಕಿದ್ದಾರೆ\. ಕಚೇರಿ ವೇಳಾಪಟ್ಟಿ ಮರುಸ್ಥಾಪಿಸಲಾಗಿದೆ\.$/
    ))
  ) {
    const hTitle = translateHolidayName(lang, m[1]);
    return lang === 'kn'
      ? `ಆಡಳಿತಾಧಿಕಾರಿಗಳು "${hTitle}" (${m[2]}) ರಜೆಯನ್ನು ತೆಗೆದುಹಾಕಿದ್ದಾರೆ. ಕಚೇರಿ ವೇಳಾಪಟ್ಟಿ ಮರುಸ್ಥಾಪಿಸಲಾಗಿದೆ.`
      : `Administrator removed the holiday "${hTitle}" (${m[2]}). Office schedule restored.`;
  }

  // --- 2. Public Holiday Citizen Messages (EN <-> KN) ---
  if (
    (m = text.match(
      /^(.+?)\s+will be\s+(closed|operating on holiday schedule)\s+on\s+(\d{4}-\d{2}-\d{2})\s*\(([^)]+)\)\.\s*(.*)$/i
    ))
  ) {
    const [, scopeRaw, stateRaw, date, dayRaw, descRaw] = m;
    const isStatewide = /all karnataka municipal offices/i.test(scopeRaw);
    const scope = isStatewide
      ? lang === 'kn'
        ? 'ಕರ್ನಾಟಕದ ಎಲ್ಲಾ ಪೌರ ಕಚೇರಿಗಳು'
        : 'All Karnataka municipal offices'
      : localizeRefEntityName(lang, scopeRaw, refData);
    const day = translateWeekday(lang, dayRaw);
    const isClosed = /closed/i.test(stateRaw);
    const desc = translateHolidayDescription(lang, descRaw);
    return lang === 'kn'
      ? `${date} (${day}) ರಂದು ${scope} ${
          isClosed ? 'ಮುಚ್ಚಿರುತ್ತದೆ' : 'ವಿಶೇಷ ವೇಳಾಪಟ್ಟಿಯಲ್ಲಿ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ'
        }.${desc ? ` ${desc}` : ''}`
      : `${scope} will be ${
          isClosed ? 'closed' : 'operating on holiday schedule'
        } on ${date} (${day}).${desc ? ` ${desc}` : ''}`;
  }

  if (
    (m = text.match(
      /^(\d{4}-\d{2}-\d{2})\s*\(([^)]+)\)\s*ರಂದು\s+(.+?)\s+(ಮುಚ್ಚಿರುತ್ತದೆ|ವಿಶೇಷ ವೇಳಾಪಟ್ಟಿಯಲ್ಲಿ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ)\.\s*(.*)$/
    ))
  ) {
    const [, date, dayRaw, scopeRaw, stateRaw, descRaw] = m;
    const isStatewide = scopeRaw.includes('ಕರ್ನಾಟಕದ ಎಲ್ಲಾ ಪೌರ ಕಚೇರಿಗಳು');
    const scope = isStatewide
      ? lang === 'kn'
        ? 'ಕರ್ನಾಟಕದ ಎಲ್ಲಾ ಪೌರ ಕಚೇರಿಗಳು'
        : 'All Karnataka municipal offices'
      : localizeRefEntityName(lang, scopeRaw, refData);
    const day = translateWeekday(lang, dayRaw);
    const isClosed = stateRaw.includes('ಮುಚ್ಚಿರುತ್ತದೆ');
    const desc = translateHolidayDescription(lang, descRaw);
    return lang === 'kn'
      ? `${date} (${day}) ರಂದು ${scope} ${
          isClosed ? 'ಮುಚ್ಚಿರುತ್ತದೆ' : 'ವಿಶೇಷ ವೇಳಾಪಟ್ಟಿಯಲ್ಲಿ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ'
        }.${desc ? ` ${desc}` : ''}`
      : `${scope} will be ${
          isClosed ? 'closed' : 'operating on holiday schedule'
        } on ${date} (${day}).${desc ? ` ${desc}` : ''}`;
  }

  if (
    (m = text.match(
      /^(.+?)\s+is closed on\s+(\d{4}-\d{2}-\d{2})\s*\(([^)]+)\)\s+for\s+(.+?)\.\s*Your appointment\s+(\S+)\s*\(([^)]+)\)\s+has not been cancelled\s*[—-]\s*please reschedule to a working day\.$/i
    ))
  ) {
    const [, officeRaw, date, dayRaw, hTitleRaw, apptCode, svcRaw] = m;
    const office = localizeRefEntityName(lang, officeRaw, refData);
    const day = translateWeekday(lang, dayRaw);
    const hTitle = translateHolidayName(lang, hTitleRaw);
    const svc = localizeRefEntityName(lang, svcRaw, refData);
    return lang === 'kn'
      ? `${hTitle} ಪ್ರಯುಕ್ತ ${date} (${day}) ರಂದು ${office} ಮುಚ್ಚಿರುತ್ತದೆ. ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ${apptCode} (${svc}) ರದ್ದುಗೊಂಡಿಲ್ಲ — ದಯವಿಟ್ಟು ಕಾರ್ಯದಿನಕ್ಕೆ ಮರುನಿಗದಿಪಡಿಸಿ.`
      : `${office} is closed on ${date} (${day}) for ${hTitle}. Your appointment ${apptCode} (${svc}) has not been cancelled — please reschedule to a working day.`;
  }

  if (
    (m = text.match(
      /^(.+?)\s+ಪ್ರಯುಕ್ತ\s+(\d{4}-\d{2}-\d{2})\s*\(([^)]+)\)\s*ರಂದು\s+(.+?)\s+ಮುಚ್ಚಿರುತ್ತದೆ\.\s*ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್\s+(\S+)\s*\(([^)]+)\)\s*ರದ್ದುಗೊಂಡಿಲ್ಲ\s*[—-]\s*ದಯವಿಟ್ಟು ಕಾರ್ಯದಿನಕ್ಕೆ ಮರುನಿಗದಿಪಡಿಸಿ\.$/
    ))
  ) {
    const [, hTitleRaw, date, dayRaw, officeRaw, apptCode, svcRaw] = m;
    const office = localizeRefEntityName(lang, officeRaw, refData);
    const day = translateWeekday(lang, dayRaw);
    const hTitle = translateHolidayName(lang, hTitleRaw);
    const svc = localizeRefEntityName(lang, svcRaw, refData);
    return lang === 'kn'
      ? `${hTitle} ಪ್ರಯುಕ್ತ ${date} (${day}) ರಂದು ${office} ಮುಚ್ಚಿರುತ್ತದೆ. ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ${apptCode} (${svc}) ರದ್ದುಗೊಂಡಿಲ್ಲ — ದಯವಿಟ್ಟು ಕಾರ್ಯದಿನಕ್ಕೆ ಮರುನಿಗದಿಪಡಿಸಿ.`
      : `${office} is closed on ${date} (${day}) for ${hTitle}. Your appointment ${apptCode} (${svc}) has not been cancelled — please reschedule to a working day.`;
  }

  if (
    (m = text.match(
      /^The holiday "(.+?)" on (\d{4}-\d{2}-\d{2}) has been removed\. Your appointment (\S+) at (.+?) remains active\.$/i
    ))
  ) {
    const hTitle = translateHolidayName(lang, m[1]);
    const office = localizeRefEntityName(lang, m[4], refData);
    return lang === 'kn'
      ? `${m[2]} ರಂದು "${hTitle}" ರಜೆಯನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ. ${office} ನಲ್ಲಿ ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ${m[3]} ಸಕ್ರಿಯವಾಗಿದೆ.`
      : `The holiday "${hTitle}" on ${m[2]} has been removed. Your appointment ${m[3]} at ${office} remains active.`;
  }

  if (
    (m = text.match(
      /^(\d{4}-\d{2}-\d{2})\s*ರಂದು\s+"(.+?)"\s*ರಜೆಯನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ\.\s+(.+?)\s*ನಲ್ಲಿ ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್\s+(\S+)\s*ಸಕ್ರಿಯವಾಗಿದೆ\.$/
    ))
  ) {
    const hTitle = translateHolidayName(lang, m[2]);
    const office = localizeRefEntityName(lang, m[3], refData);
    return lang === 'kn'
      ? `${m[1]} ರಂದು "${hTitle}" ರಜೆಯನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ. ${office} ನಲ್ಲಿ ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ${m[4]} ಸಕ್ರಿಯವಾಗಿದೆ.`
      : `The holiday "${hTitle}" on ${m[1]} has been removed. Your appointment ${m[4]} at ${office} remains active.`;
  }

  // --- 3. Officer & Admin Account / Department / Assignment Messages ---
  if (
    (m = text.match(
      /^(.+?)\s*\(([^,]+),\s*([^)]+)\)\s+requested\s+(?:Employee|Municipal Officer|staff)\s+portal activation\.$/i
    )) ||
    (m = text.match(
      /^(.+?)\s*\(([^,]+),\s*([^)]+)\)\s+ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಪೋರ್ಟಲ್ ಸಕ್ರಿಯಗೊಳಿಸಲು ವಿನಂತಿಸಿದ್ದಾರೆ\.$/
    ))
  ) {
    return lang === 'kn'
      ? `${m[1]} (${m[2]}, ${m[3]}) ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಪೋರ್ಟಲ್ ಸಕ್ರಿಯಗೊಳಿಸಲು ವಿನಂತಿಸಿದ್ದಾರೆ.`
      : `${m[1]} (${m[2]}, ${m[3]}) requested Municipal Officer portal activation.`;
  }

  if (
    (m = text.match(/^(.+?)\s*\(([^)]+)\)\s+has submitted an Administrator registration request for approval\.$/i)) ||
    (m = text.match(/^(.+?)\s*\(([^)]+)\)\s+ಅನುಮೋದನೆಗಾಗಿ ಆಡಳಿತಾಧಿಕಾರಿ ನೋಂದಣಿ ವಿನಂತಿಯನ್ನು ಸಲ್ಲಿಸಿದ್ದಾರೆ\.$/))
  ) {
    return lang === 'kn'
      ? `${m[1]} (${m[2]}) ಅನುಮೋದನೆಗಾಗಿ ಆಡಳಿತಾಧಿಕಾರಿ ನೋಂದಣಿ ವಿನಂತಿಯನ್ನು ಸಲ್ಲಿಸಿದ್ದಾರೆ.`
      : `${m[1]} (${m[2]}) has submitted an Administrator registration request for approval.`;
  }

  if (
    /^Your (?:Municipal Officer|Employee) account has been approved and activated by the Municipal Administrator\.$/i.test(text) ||
    /^ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಖಾತೆಯನ್ನು ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತಾಧಿಕಾರಿಯವರು ಅನುಮೋದಿಸಿ ಸಕ್ರಿಯಗೊಳಿಸಿದ್ದಾರೆ\.$/.test(text)
  ) {
    return lang === 'kn'
      ? 'ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಖಾತೆಯನ್ನು ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತಾಧಿಕಾರಿಯವರು ಅನುಮೋದಿಸಿ ಸಕ್ರಿಯಗೊಳಿಸಿದ್ದಾರೆ.'
      : 'Your Municipal Officer account has been approved and activated by the Municipal Administrator.';
  }

  if (
    /^Your (?:Municipal Officer|Employee) registration request was declined by the Municipal Administrator\.$/i.test(text) ||
    /^ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನೋಂದಣಿ ವಿನಂತಿಯನ್ನು ಆಡಳಿತಾಧಿಕಾರಿಯವರು ತಿರಸ್ಕರಿಸಿದ್ದಾರೆ\.$/.test(text)
  ) {
    return lang === 'kn'
      ? 'ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನೋಂದಣಿ ವಿನಂತಿಯನ್ನು ಆಡಳಿತಾಧಿಕಾರಿಯವರು ತಿರಸ್ಕರಿಸಿದ್ದಾರೆ.'
      : 'Your Municipal Officer registration request was declined by the Municipal Administrator.';
  }

  if (
    /^Your (?:Municipal Officer|Employee) account has been suspended by the Municipal Administrator\.$/i.test(text) ||
    /^ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಆಡಳಿತಾಧಿಕಾರಿಯವರು ಅಮಾನತುಗೊಳಿಸಿದ್ದಾರೆ\.$/.test(text)
  ) {
    return lang === 'kn'
      ? 'ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಆಡಳಿತಾಧಿಕಾರಿಯವರು ಅಮಾನತುಗೊಳಿಸಿದ್ದಾರೆ.'
      : 'Your Municipal Officer account has been suspended by the Municipal Administrator.';
  }

  if (
    /^Your Administrator account has been approved by (?:an authorized |the )?Super Admin\. You may now sign in to the Admin Dashboard\.$/i.test(
      text
    ) ||
    /^ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಸೂಪರ್ ಅಡ್ಮಿನ್ ಅನುಮೋದಿಸಿದ್ದಾರೆ\. ನೀವು ಈಗ ಆಡಳಿತ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಸೈನ್ ಇನ್ ಮಾಡಬಹುದು\.$/.test(text)
  ) {
    return lang === 'kn'
      ? 'ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಸೂಪರ್ ಅಡ್ಮಿನ್ ಅನುಮೋದಿಸಿದ್ದಾರೆ. ನೀವು ಈಗ ಆಡಳಿತ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಸೈನ್ ಇನ್ ಮಾಡಬಹುದು.'
      : 'Your Administrator account has been approved by the Super Admin. You may now sign in to the Admin Dashboard.';
  }

  if (
    /^Your Administrator account has been approved by (?:an authorized |the )?Super Admin\.$/i.test(text) ||
    /^ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಅಧಿಕೃತ ಸೂಪರ್ ಅಡ್ಮಿನ್ ಅನುಮೋದಿಸಿದ್ದಾರೆ\.$/.test(text)
  ) {
    return lang === 'kn'
      ? 'ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಅಧಿಕೃತ ಸೂಪರ್ ಅಡ್ಮಿನ್ ಅನುಮೋದಿಸಿದ್ದಾರೆ.'
      : 'Your Administrator account has been approved by an authorized Super Admin.';
  }

  if (
    /^Your Administrator registration request was rejected by the Super Admin\.$/i.test(text) ||
    /^ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ನೋಂದಣಿ ವಿನಂತಿಯನ್ನು ಸೂಪರ್ ಅಡ್ಮಿನ್ ತಿರಸ್ಕರಿಸಿದ್ದಾರೆ\.$/.test(text)
  ) {
    return lang === 'kn'
      ? 'ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ನೋಂದಣಿ ವಿನಂತಿಯನ್ನು ಸೂಪರ್ ಅಡ್ಮಿನ್ ತಿರಸ್ಕರಿಸಿದ್ದಾರೆ.'
      : 'Your Administrator registration request was rejected by the Super Admin.';
  }

  if (/^Your Administrator account is now active\.$/i.test(text) || /^ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆ ಈಗ ಸಕ್ರಿಯವಾಗಿದೆ\.$/.test(text)) {
    return lang === 'kn'
      ? 'ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆ ಈಗ ಸಕ್ರಿಯವಾಗಿದೆ.'
      : 'Your Administrator account is now active.';
  }

  if (/^Your Administrator account status was updated\.$/i.test(text) || /^ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆಯ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ\.$/.test(text)) {
    return lang === 'kn'
      ? 'ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆಯ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.'
      : 'Your Administrator account status was updated.';
  }

  if (
    /^Your Administrator account has been suspended(?: by the Super Admin)?\.$/i.test(text) ||
    /^ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಅಮಾನತುಗೊಳಿಸಲಾಗಿದೆ\.$/.test(text)
  ) {
    return lang === 'kn'
      ? 'ನಿಮ್ಮ ಆಡಳಿತಾಧಿಕಾರಿ ಖಾತೆಯನ್ನು ಅಮಾನತುಗೊಳಿಸಲಾಗಿದೆ.'
      : 'Your Administrator account has been suspended by the Super Admin.';
  }

  if ((m = text.match(/^Complaint #(\d+) has been assigned to you for field verification\.$/i)) || (m = text.match(/^ದೂರು #(\d+) ಅನ್ನು ಕ್ಷೇತ್ರ ಪರಿಶೀಲನೆಗಾಗಿ ನಿಮಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ\.$/))) {
    return lang === 'kn'
      ? `ದೂರು #${m[1]} ಅನ್ನು ಕ್ಷೇತ್ರ ಪರಿಶೀಲನೆಗಾಗಿ ನಿಮಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ.`
      : `Complaint #${m[1]} has been assigned to you for field verification.`;
  }

  if (
    (m = text.match(/^Your assigned departments \((\d+)\) have been updated by (.+?):\s*(.+?)\.?$/i))
  ) {
    const depts = localizeDepartmentList(lang, m[3], refData);
    return lang === 'kn'
      ? `ನಿಮಗೆ ನಿಯೋಜಿತ ಇಲಾಖೆಗಳನ್ನು (${m[1]}) ${m[2]} ಅವರು ನವೀಕರಿಸಿದ್ದಾರೆ: ${depts}.`
      : `Your assigned departments (${m[1]}) have been updated by ${m[2]}: ${depts}.`;
  }

  if (
    (m = text.match(/^ನಿಮಗೆ ನಿಯೋಜಿತ ಇಲಾಖೆಗಳನ್ನು \((\d+)\) (.+?) ಅವರು ನವೀಕರಿಸಿದ್ದಾರೆ:\s*(.+?)\.?$/))
  ) {
    const depts = localizeDepartmentList(lang, m[3], refData);
    return lang === 'kn'
      ? `ನಿಮಗೆ ನಿಯೋಜಿತ ಇಲಾಖೆಗಳನ್ನು (${m[1]}) ${m[2]} ಅವರು ನವೀಕರಿಸಿದ್ದಾರೆ: ${depts}.`
      : `Your assigned departments (${m[1]}) have been updated by ${m[2]}: ${depts}.`;
  }

  if ((m = text.match(/^You have been assigned to (.+?) by (.+?)\.?$/i))) {
    const depts = localizeDepartmentList(lang, m[1], refData);
    return lang === 'kn'
      ? `${m[2]} ಅವರು ನಿಮ್ಮನ್ನು ${depts} ಇಲಾಖೆಗೆ ನಿಯೋಜಿಸಿದ್ದಾರೆ.`
      : `You have been assigned to ${depts} by ${m[2]}.`;
  }

  if ((m = text.match(/^(.+?) ಅವರು ನಿಮ್ಮನ್ನು (.+?) ಇಲಾಖೆಗೆ ನಿಯೋಜಿಸಿದ್ದಾರೆ\.?$/))) {
    const depts = localizeDepartmentList(lang, m[2], refData);
    return lang === 'kn'
      ? `${m[1]} ಅವರು ನಿಮ್ಮನ್ನು ${depts} ಇಲಾಖೆಗೆ ನಿಯೋಜಿಸಿದ್ದಾರೆ.`
      : `You have been assigned to ${depts} by ${m[1]}.`;
  }

  if ((m = text.match(/^(.+?) has been removed from your assigned departments by (.+?)\.?$/i))) {
    const dept = localizeRefEntityName(lang, m[1], refData);
    return lang === 'kn'
      ? `${m[2]} ಅವರು ನಿಮ್ಮ ನಿಯೋಜಿತ ಇಲಾಖೆಗಳಿಂದ ${dept} ಅನ್ನು ತೆಗೆದುಹಾಕಿದ್ದಾರೆ.`
      : `${dept} has been removed from your assigned departments by ${m[2]}.`;
  }

  if ((m = text.match(/^(.+?) ಅವರು ನಿಮ್ಮ ನಿಯೋಜಿತ ಇಲಾಖೆಗಳಿಂದ (.+?) ಅನ್ನು ತೆಗೆದುಹಾಕಿದ್ದಾರೆ\.?$/))) {
    const dept = localizeRefEntityName(lang, m[2], refData);
    return lang === 'kn'
      ? `${m[1]} ಅವರು ನಿಮ್ಮ ನಿಯೋಜಿತ ಇಲಾಖೆಗಳಿಂದ ${dept} ಅನ್ನು ತೆಗೆದುಹಾಕಿದ್ದಾರೆ.`
      : `${dept} has been removed from your assigned departments by ${m[1]}.`;
  }

  if (
    (m = text.match(
      /^(\d+)\s+municipal application\(s\)\s*\(([^)]+)\)\s+have been assigned to you by\s+(.+?)\.(?:\s*\[Admin Override:\s*(.+?)\])?$/i
    ))
  ) {
    const override = m[4]
      ? lang === 'kn'
        ? ` [ಆಡಳಿತ ಆದೇಶ: ${m[4]}]`
        : ` [Admin Override: ${m[4]}]`
      : '';
    return lang === 'kn'
      ? `${m[1]} ಪೌರ ಅರ್ಜಿ(ಗಳನ್ನು) (${m[2]}) ${m[3]} ಅವರು ನಿಮಗೆ ನಿಯೋಜಿಸಿದ್ದಾರೆ.${override}`
      : `${m[1]} municipal application(s) (${m[2]}) have been assigned to you by ${m[3]}.${override}`;
  }

  if (
    (m = text.match(
      /^(\d+)\s+ಪೌರ ಅರ್ಜಿ\(ಗಳನ್ನು\)\s*\(([^)]+)\)\s+(.+?)\s+ಅವರು ನಿಮಗೆ ನಿಯೋಜಿಸಿದ್ದಾರೆ\.(?:\s*\[ಆಡಳಿತ ಆದೇಶ:\s*(.+?)\])?$/
    ))
  ) {
    const override = m[4]
      ? lang === 'kn'
        ? ` [ಆಡಳಿತ ಆದೇಶ: ${m[4]}]`
        : ` [Admin Override: ${m[4]}]`
      : '';
    return lang === 'kn'
      ? `${m[1]} ಪೌರ ಅರ್ಜಿ(ಗಳನ್ನು) (${m[2]}) ${m[3]} ಅವರು ನಿಮಗೆ ನಿಯೋಜಿಸಿದ್ದಾರೆ.${override}`
      : `${m[1]} municipal application(s) (${m[2]}) have been assigned to you by ${m[3]}.${override}`;
  }

  if (
    (m = text.match(
      /^(\d+)\s+pending application\(s\) previously in your queue were reassigned by Administrator (.+?)\. Completed and rejected applications remain untouched\.$/i
    )) ||
    (m = text.match(
      /^ನಿಮ್ಮ ಸರತಿಯಲ್ಲಿದ್ದ (\d+) ಬಾಕಿ ಅರ್ಜಿ\(ಗಳನ್ನು\) ಆಡಳಿತಾಧಿಕಾರಿ (.+?) ಅವರು ಮರುನಿಯೋಜಿಸಿದ್ದಾರೆ\. ಪೂರ್ಣಗೊಂಡ ಮತ್ತು ತಿರಸ್ಕೃತ ಅರ್ಜಿಗಳು ಬದಲಾಗದೆ ಉಳಿದಿವೆ\.$/
    ))
  ) {
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಸರತಿಯಲ್ಲಿದ್ದ ${m[1]} ಬಾಕಿ ಅರ್ಜಿ(ಗಳನ್ನು) ಆಡಳಿತಾಧಿಕಾರಿ ${m[2]} ಅವರು ಮರುನಿಯೋಜಿಸಿದ್ದಾರೆ. ಪೂರ್ಣಗೊಂಡ ಮತ್ತು ತಿರಸ್ಕೃತ ಅರ್ಜಿಗಳು ಬದಲಾಗದೆ ಉಳಿದಿವೆ.`
      : `${m[1]} pending application(s) previously in your queue were reassigned by Administrator ${m[2]}. Completed and rejected applications remain untouched.`;
  }

  // --- 4. Queue, Token & Appointment Messages ---
  if (
    (m = text.match(/^Your counter service for Token (\S+) has been marked completed\.$/i)) ||
    (m = text.match(/^ಟೋಕನ್ (\S+) ಗಾಗಿ ನಿಮ್ಮ ಕೌಂಟರ್ ಸೇವೆಯನ್ನು ಪೂರ್ಣಗೊಂಡಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ\.$/))
  ) {
    return lang === 'kn'
      ? `ಟೋಕನ್ ${m[1]} ಗಾಗಿ ನಿಮ್ಮ ಕೌಂಟರ್ ಸೇವೆಯನ್ನು ಪೂರ್ಣಗೊಂಡಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.`
      : `Your counter service for Token ${m[1]} has been marked completed.`;
  }

  if (
    (m = text.match(
      /^Your token was skipped at (.+?)\. Please check with the counter officer for recall eligibility\.$/i
    )) ||
    (m = text.match(
      /^(.+?) ನಲ್ಲಿ ನಿಮ್ಮ ಟೋಕನ್ ಬಿಟ್ಟುಹೋಗಲಾಗಿದೆ\. ಮರುಕರೆ ಅರ್ಹತೆಗಾಗಿ ದಯವಿಟ್ಟು ಕೌಂಟರ್ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ\.$/
    ))
  ) {
    const ctr = translateCounterLabel(lang, m[1]);
    return lang === 'kn'
      ? `${ctr} ನಲ್ಲಿ ನಿಮ್ಮ ಟೋಕನ್ ಬಿಟ್ಟುಹೋಗಲಾಗಿದೆ. ಮರುಕರೆ ಅರ್ಹತೆಗಾಗಿ ದಯವಿಟ್ಟು ಕೌಂಟರ್ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.`
      : `Your token was skipped at ${ctr}. Please check with the counter officer for recall eligibility.`;
  }

  if (
    (m = text.match(/^Your token was skipped at (.+?)\. Contact the municipal helpdesk to reschedule\.$/i)) ||
    (m = text.match(/^(.+?) ನಲ್ಲಿ ನಿಮ್ಮ ಟೋಕನ್ ಬಿಟ್ಟುಹೋಗಲಾಗಿದೆ\. ಮರುನಿಗದಿಪಡಿಸಲು ಪೌರ ಸಹಾಯ ಕೇಂದ್ರವನ್ನು ಸಂಪರ್ಕಿಸಿ\.$/))
  ) {
    const ctr = translateCounterLabel(lang, m[1]);
    return lang === 'kn'
      ? `${ctr} ನಲ್ಲಿ ನಿಮ್ಮ ಟೋಕನ್ ಬಿಟ್ಟುಹೋಗಲಾಗಿದೆ. ಮರುನಿಗದಿಪಡಿಸಲು ಪೌರ ಸಹಾಯ ಕೇಂದ್ರವನ್ನು ಸಂಪರ್ಕಿಸಿ.`
      : `Your token was skipped at ${ctr}. Contact the municipal helpdesk to reschedule.`;
  }

  if (
    (m = text.match(/^Your skipped token (\S+) has been recalled to (.+?)\. Please proceed immediately\.$/i)) ||
    (m = text.match(/^ನಿಮ್ಮ ಬಿಟ್ಟುಹೋಗಿದ್ದ ಟೋಕನ್ (\S+) ಅನ್ನು (.+?) ಗೆ ಮರುಕರೆ ಮಾಡಲಾಗಿದೆ\. ದಯವಿಟ್ಟು ತಕ್ಷಣ ಆಗಮಿಸಿ\.$/))
  ) {
    const ctr = translateCounterLabel(lang, m[2]);
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಬಿಟ್ಟುಹೋಗಿದ್ದ ಟೋಕನ್ ${m[1]} ಅನ್ನು ${ctr} ಗೆ ಮರುಕರೆ ಮಾಡಲಾಗಿದೆ. ದಯವಿಟ್ಟು ತಕ್ಷಣ ಆಗಮಿಸಿ.`
      : `Your skipped token ${m[1]} has been recalled to ${ctr}. Please proceed immediately.`;
  }

  if (
    (m = text.match(/^Your token has been transferred to (.+?)\. Please wait for your call\.$/i)) ||
    (m = text.match(/^ನಿಮ್ಮ ಟೋಕನ್ ಅನ್ನು (.+?) ಗೆ ವರ್ಗಾಯಿಸಲಾಗಿದೆ\. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕರೆಗಾಗಿ ಕಾಯಿರಿ\.$/))
  ) {
    const ctr = translateCounterLabel(lang, m[1]);
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಟೋಕನ್ ಅನ್ನು ${ctr} ಗೆ ವರ್ಗಾಯಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕರೆಗಾಗಿ ಕಾಯಿರಿ.`
      : `Your token has been transferred to ${ctr}. Please wait for your call.`;
  }

  if (
    (m = text.match(/^Your token has been transferred to (.+?)\. Reason:\s*(.+?)\.?$/i)) ||
    (m = text.match(/^ನಿಮ್ಮ ಟೋಕನ್ ಅನ್ನು (.+?) ಗೆ ವರ್ಗಾಯಿಸಲಾಗಿದೆ\. ಕಾರಣ:\s*(.+?)\.?$/))
  ) {
    const ctr = translateCounterLabel(lang, m[1]);
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಟೋಕನ್ ಅನ್ನು ${ctr} ಗೆ ವರ್ಗಾಯಿಸಲಾಗಿದೆ. ಕಾರಣ: ${m[2]}.`
      : `Your token has been transferred to ${ctr}. Reason: ${m[2]}.`;
  }

  if (
    (m = text.match(
      /^The counter queue at (.+?) is now moving\.\s*(?:Currently serving:\s*(\S+)\.\s*)?Your position:\s*#(\d+)\s*\(~(\d+)\s*mins estimated wait\)\.$/i
    ))
  ) {
    const office = localizeRefEntityName(lang, m[1], refData);
    const serving = m[2]
      ? lang === 'kn'
        ? `ಪ್ರಸ್ತುತ ಸೇವೆ: ${m[2]}. `
        : `Currently serving: ${m[2]}. `
      : '';
    return lang === 'kn'
      ? `${office} ನಲ್ಲಿ ಕೌಂಟರ್ ಸರತಿ ಈಗ ಮುಂದುವರಿಯುತ್ತಿದೆ. ${serving}ನಿಮ್ಮ ಸ್ಥಾನ: #${m[3]} (~${m[4]} ನಿಮಿಷ ಅಂದಾಜು ಕಾಯುವಿಕೆ).`
      : `The counter queue at ${office} is now moving. ${serving}Your position: #${m[3]} (~${m[4]} mins estimated wait).`;
  }

  if (
    (m = text.match(
      /^Alert:\s*Your token (\S+) is NEXT in line at (.+?)(?:\s*\(([^)]*)\))?\.\s*(?:Currently serving:\s*(\S+)\.\s*)?Please stay near the counter with your documents ready\.$/i
    ))
  ) {
    const office = localizeRefEntityName(lang, m[2], refData);
    const addr = m[3] ? ` (${m[3]})` : '';
    const serving = m[4]
      ? lang === 'kn'
        ? `ಪ್ರಸ್ತುತ ಸೇವೆ: ${m[4]}. `
        : `Currently serving: ${m[4]}. `
      : '';
    return lang === 'kn'
      ? `ಎಚ್ಚರಿಕೆ: ${office}${addr} ನಲ್ಲಿ ನಿಮ್ಮ ಟೋಕನ್ ${m[1]} ಮುಂದಿನ ಸಾಲಿನಲ್ಲಿದೆ. ${serving}ದಯವಿಟ್ಟು ನಿಮ್ಮ ದಾಖಲೆಗಳೊಂದಿಗೆ ಕೌಂಟರ್ ಹತ್ತಿರ ಇರಿ.`
      : `Alert: Your token ${m[1]} is NEXT in line at ${office}${addr}. ${serving}Please stay near the counter with your documents ready.`;
  }

  if (
    (m = text.match(
      /^Your token (\S+) is approaching \(position #(\d+), ~(\d+) mins wait\) at (.+?)(?:\s*\(([^)]*)\))?\.\s*(?:Currently serving:\s*(\S+)\.\s*)?Please arrive at the waiting hall\.$/i
    ))
  ) {
    const office = localizeRefEntityName(lang, m[4], refData);
    const addr = m[5] ? ` (${m[5]})` : '';
    const serving = m[6]
      ? lang === 'kn'
        ? `ಪ್ರಸ್ತುತ ಸೇವೆ: ${m[6]}. `
        : `Currently serving: ${m[6]}. `
      : '';
    return lang === 'kn'
      ? `${office}${addr} ನಲ್ಲಿ ನಿಮ್ಮ ಟೋಕನ್ ${m[1]} ಹತ್ತಿರವಾಗುತ್ತಿದೆ (ಸ್ಥಾನ #${m[2]}, ~${m[3]} ನಿಮಿಷ ಕಾಯುವಿಕೆ). ${serving}ದಯವಿಟ್ಟು ಕಾಯುವ ಕೊಠಡಿಗೆ ಆಗಮಿಸಿ.`
      : `Your token ${m[1]} is approaching (position #${m[2]}, ~${m[3]} mins wait) at ${office}${addr}. ${serving}Please arrive at the waiting hall.`;
  }

  if (
    (m = text.match(
      /^Registered (.+?) at (.+?) on (\d{4}-\d{2}-\d{2}) \(([^)]+)\)\. Token:\s*(\S+)\s*·\s*Application Ref:\s*(\S+)\.?$/i
    ))
  ) {
    const svc = localizeRefEntityName(lang, m[1], refData);
    const office = localizeRefEntityName(lang, m[2], refData);
    return lang === 'kn'
      ? `${m[3]} (${m[4]}) ರಂದು ${office} ನಲ್ಲಿ ${svc} ನೋಂದಾಯಿಸಲಾಗಿದೆ. ಟೋಕನ್: ${m[5]} · ಅರ್ಜಿ ಸಂಖ್ಯೆ: ${m[6]}.`
      : `Registered ${svc} at ${office} on ${m[3]} (${m[4]}). Token: ${m[5]} · Application Ref: ${m[6]}.`;
  }

  if ((m = text.match(/^Application confirmation for (.+?) on (\d{4}-\d{2}-\d{2})\.?$/i))) {
    const svc = localizeRefEntityName(lang, m[1], refData);
    return lang === 'kn'
      ? `${m[2]} ರಂದು ${svc} ಗಾಗಿ ಅರ್ಜಿ ದೃಢೀಕರಣ.`
      : `Application confirmation for ${svc} on ${m[2]}.`;
  }

  if (
    (m = text.match(
      /^Tomorrow \((\d{4}-\d{2}-\d{2}) at ([^)]+)\):\s*(.+?) at (.+?)\. Token:\s*(\S+)\.?$/i
    ))
  ) {
    const svc = localizeRefEntityName(lang, m[3], refData);
    const office = localizeRefEntityName(lang, m[4], refData);
    return lang === 'kn'
      ? `ನಾಳೆ (${m[1]}, ${m[2]}): ${office} ನಲ್ಲಿ ${svc}. ಟೋಕನ್: ${m[5]}.`
      : `Tomorrow (${m[1]} at ${m[2]}): ${svc} at ${office}. Token: ${m[5]}.`;
  }

  if (
    (m = text.match(/^Your appointment has been rescheduled to (\d{4}-\d{2}-\d{2}) \(([^)]+)\)\.?$/i)) ||
    (m = text.match(/^ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಅನ್ನು (\d{4}-\d{2}-\d{2}) \(([^)]+)\) ಗೆ ಮರುನಿಗದಿಪಡಿಸಲಾಗಿದೆ\.?$/))
  ) {
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಅನ್ನು ${m[1]} (${m[2]}) ಗೆ ಮರುನಿಗದಿಪಡಿಸಲಾಗಿದೆ.`
      : `Your appointment has been rescheduled to ${m[1]} (${m[2]}).`;
  }

  if (
    (m = text.match(
      /^Your official priority request \((.+?)\) has been verified and applied to Token (\S+)\.$/i
    ))
  ) {
    const cat = translateQueueCategory(lang, m[1]);
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಅಧಿಕೃತ ಆದ್ಯತೆ ವಿನಂತಿಯನ್ನು (${cat}) ಪರಿಶೀಲಿಸಿ ಟೋಕನ್ ${m[2]} ಗೆ ಅನ್ವಯಿಸಲಾಗಿದೆ.`
      : `Your official priority request (${cat}) has been verified and applied to Token ${m[2]}.`;
  }

  if ((m = text.match(/^Your priority request for Token (\S+) was not approved\.\s*(.*)$/i))) {
    return lang === 'kn'
      ? `ಟೋಕನ್ ${m[1]} ಗಾಗಿ ನಿಮ್ಮ ಆದ್ಯತೆ ವಿನಂತಿಯನ್ನು ಅನುಮೋದಿಸಲಾಗಿಲ್ಲ.${m[2] ? ` ${m[2]}` : ''}`
      : `Your priority request for Token ${m[1]} was not approved.${m[2] ? ` ${m[2]}` : ''}`;
  }

  if (
    (m = text.match(
      /^Your "(.+?)" category has been verified and approved\. Queue priority rules now apply automatically to your active municipal tokens\.$/i
    ))
  ) {
    const cat = translateQueueCategory(lang, m[1]);
    return lang === 'kn'
      ? `ನಿಮ್ಮ "${cat}" ವರ್ಗವನ್ನು ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸಲಾಗಿದೆ. ನಿಮ್ಮ ಸಕ್ರಿಯ ಪೌರ ಟೋಕನ್‌ಗಳಿಗೆ ಸರತಿ ಆದ್ಯತೆ ನಿಯಮಗಳು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅನ್ವಯವಾಗುತ್ತವೆ.`
      : `Your "${cat}" category has been verified and approved. Queue priority rules now apply automatically to your active municipal tokens.`;
  }

  if (
    (m = text.match(
      /^Your "(.+?)" verification request was not approved\. Reason:\s*(.+)$/i
    ))
  ) {
    const cat = translateQueueCategory(lang, m[1]);
    const reason =
      m[2].trim().toLowerCase() === 'please review eligibility requirements.'
        ? lang === 'kn'
          ? 'ದಯವಿಟ್ಟು ಅರ್ಹತಾ ನಿಯಮಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
          : 'Please review eligibility requirements.'
        : m[2].trim();
    return lang === 'kn'
      ? `ನಿಮ್ಮ "${cat}" ಪರಿಶೀಲನಾ ವಿನಂತಿಯನ್ನು ಅನುಮೋದಿಸಲಾಗಿಲ್ಲ. ಕಾರಣ: ${reason}`
      : `Your "${cat}" verification request was not approved. Reason: ${reason}`;
  }

  // --- 5. Application & Document Messages ---
  if ((m = text.match(/^Additional documents required:\s*(.+)$/i))) {
    const rawNote = m[1].trim();
    const note =
      rawNote.toLowerCase() === 'check portal checklist.'
        ? lang === 'kn'
          ? 'ಪೋರ್ಟಲ್ ದಾಖಲೆ ಪಟ್ಟಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.'
          : 'Check portal checklist.'
        : translateOfficerRemarkPhrase(lang, rawNote);
    return lang === 'kn' ? `ಹೆಚ್ಚುವರಿ ದಾಖಲೆಗಳು ಅಗತ್ಯವಿದೆ: ${note}` : `Additional documents required: ${note}`;
  }

  if ((m = text.match(/^Your application status has been updated to (.+?)\.?$/i))) {
    const st = translateDecisionWord(lang, m[1]);
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಅರ್ಜಿಯ ಸ್ಥಿತಿಯನ್ನು "${st}" ಎಂದು ನವೀಕರಿಸಲಾಗಿದೆ.`
      : `Your application status has been updated to ${st}.`;
  }

  if ((m = text.match(/^Stage updated to (.+?)\. Remarks:\s*(.+)$/i))) {
    const stageKey = m[1].trim().toLowerCase().replace(/\s+/g, '_');
    const st = translateStage(lang, stageKey);
    return lang === 'kn'
      ? `ಹಂತವನ್ನು "${st}" ಗೆ ನವೀಕರಿಸಲಾಗಿದೆ. ಟಿಪ್ಪಣಿ: ${m[2]}`
      : `Stage updated to ${st}. Remarks: ${m[2]}`;
  }

  if ((m = text.match(/^Your municipal application has progressed to (.+?)\.?$/i))) {
    const stageKey = m[1].trim().toLowerCase().replace(/\s+/g, '_');
    const st = translateStage(lang, stageKey);
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಪೌರ ಅರ್ಜಿಯು "${st}" ಹಂತಕ್ಕೆ ಮುಂದುವರಿದಿದೆ.`
      : `Your municipal application has progressed to ${st}.`;
  }

  if (
    (m = text.match(
      /^Your uploaded document "(.+?)" was rejected \((.+?)\)\. Please upload a valid replacement document\.$/i
    ))
  ) {
    return lang === 'kn'
      ? `ನೀವು ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆ "${m[1]}" ತಿರಸ್ಕರಿಸಲಾಗಿದೆ (${m[2]}). ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಬದಲಿ ದಾಖಲೆಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`
      : `Your uploaded document "${m[1]}" was rejected (${m[2]}). Please upload a valid replacement document.`;
  }

  // --- 6. Civic Complaint & Escalation Messages ---
  if (
    (m = text.match(
      /^Your report for (.+?) at (.+?) has been registered\. Reward status is Pending until a Municipal Officer verifies and approves your report\.$/i
    ))
  ) {
    const cat = translateCategory(lang, m[1].trim().replace(/\s+/g, '_'));
    return lang === 'kn'
      ? `${m[2]} ನಲ್ಲಿನ ${cat} ಕುರಿತ ನಿಮ್ಮ ದೂರು ದಾಖಲಾಗಿದೆ. ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸುವವರೆಗೆ ಬಹುಮಾನ ಸ್ಥಿತಿ ಬಾಕಿ ಇರುತ್ತದೆ.`
      : `Your report for ${cat} at ${m[2]} has been registered. Reward status is Pending until a Municipal Officer verifies and approves your report.`;
  }

  if (
    (m = text.match(
      /^(?:Your civic report has been verified and approved|Approved)! You are now eligible to claim \+(\d+) (?:civic )?reward points in your Reward Wallet\.$/i
    ))
  ) {
    return lang === 'kn'
      ? `ನಿಮ್ಮ ನಾಗರಿಕ ದೂರನ್ನು ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸಲಾಗಿದೆ! ನಿಮ್ಮ ಬಹುಮಾನ ವಾಲೆಟ್‌ನಲ್ಲಿ +${m[1]} ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಪಡೆಯಲು ನೀವು ಈಗ ಅರ್ಹರಾಗಿದ್ದೀರಿ.`
      : `Your civic report has been verified and approved! You are now eligible to claim +${m[1]} reward points in your Reward Wallet.`;
  }

  if (
    (m = text.match(
      /^Your civic report was rejected \((.+?)\) and is not eligible for reward points\.$/i
    ))
  ) {
    const reason =
      m[1].toLowerCase() === 'not verified'
        ? lang === 'kn'
          ? 'ಪರಿಶೀಲಿಸಲಾಗಿಲ್ಲ'
          : 'not verified'
        : translateOfficerRemarkPhrase(lang, m[1]);
    return lang === 'kn'
      ? `ನಿಮ್ಮ ನಾಗರಿಕ ದೂರನ್ನು ತಿರಸ್ಕರಿಸಲಾಗಿದೆ (${reason}) ಮತ್ತು ಇದು ಬಹುಮಾನ ಅಂಕಗಳಿಗೆ ಅರ್ಹವಾಗಿಲ್ಲ.`
      : `Your civic report was rejected (${reason}) and is not eligible for reward points.`;
  }

  if ((m = text.match(/^(?:Your civic report status is now|Status updated to)\s+(.+?)\.?$/i))) {
    const st = translateDecisionWord(lang, m[1]);
    return lang === 'kn'
      ? `ನಿಮ್ಮ ನಾಗರಿಕ ದೂರಿನ ಸ್ಥಿತಿ ಈಗ "${st}" ಆಗಿದೆ.`
      : `Your civic report status is now ${st}.`;
  }

  if (
    (m = text.match(
      /^Civic complaint (\S+) exceeded its resolution deadline \((\d{4}-\d{2}-\d{2})\)\. Immediate administrative action required\.$/i
    ))
  ) {
    return lang === 'kn'
      ? `ನಾಗರಿಕ ದೂರು ${m[1]} ತನ್ನ ಪರಿಹಾರ ಗಡುವನ್ನು (${m[2]}) ಮೀರಿದೆ. ತಕ್ಷಣದ ಆಡಳಿತಾತ್ಮಕ ಕ್ರಮ ಅಗತ್ಯವಿದೆ.`
      : `Civic complaint ${m[1]} exceeded its resolution deadline (${m[2]}). Immediate administrative action required.`;
  }

  if (/^Escalated for overdue resolution review\.$/i.test(text) || /^ವಿಳಂಬಿತ ಪರಿಹಾರ ಪರಿಶೀಲನೆಗಾಗಿ ಮೇಲ್ಮನವಿ ಮಾಡಲಾಗಿದೆ\.$/.test(text)) {
    return lang === 'kn'
      ? 'ವಿಳಂಬಿತ ಪರಿಹಾರ ಪರಿಶೀಲನೆಗಾಗಿ ಮೇಲ್ಮನವಿ ಮಾಡಲಾಗಿದೆ.'
      : 'Escalated for overdue resolution review.';
  }

  // --- 7. Reward Wallet & Priority Messages ---
  if (
    (m = text.match(
      /^\+(\d+) reward points from verified report (\S+) have been credited to your Reward Wallet\. New balance:\s*(\d+) pts\.$/i
    ))
  ) {
    return lang === 'kn'
      ? `ಪರಿಶೀಲಿತ ದೂರು ${m[2]} ರಿಂದ +${m[1]} ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ನಿಮ್ಮ ಬಹುಮಾನ ವಾಲೆಟ್‌ಗೆ ಜಮಾ ಮಾಡಲಾಗಿದೆ. ಹೊಸ ಬ್ಯಾಲೆನ್ಸ್: ${m[3]} ಅಂಕಗಳು.`
      : `+${m[1]} reward points from verified report ${m[2]} have been credited to your Reward Wallet. New balance: ${m[3]} pts.`;
  }

  if (
    (m = text.match(
      /^You redeemed "(.+?)" for (\d+) pts\. Digital Reward Receipt & QR Pass ready \(([^)]+)\)\. Remaining balance:\s*(\d+) pts\.$/i
    ))
  ) {
    return lang === 'kn'
      ? `ನೀವು "${m[1]}" ಅನ್ನು ${m[2]} ಅಂಕಗಳಿಗೆ ವಿನಿಮಯ ಮಾಡಿದ್ದೀರಿ. ಡಿಜಿಟಲ್ ಬಹುಮಾನ ರಸೀದಿ ಮತ್ತು QR ಪಾಸ್ ಸಿದ್ಧವಾಗಿದೆ (${m[3]}). ಉಳಿದ ಬ್ಯಾಲೆನ್ಸ್: ${m[4]} ಅಂಕಗಳು.`
      : `You redeemed "${m[1]}" for ${m[2]} pts. Digital Reward Receipt & QR Pass ready (${m[3]}). Remaining balance: ${m[4]} pts.`;
  }

  if (
    (m = text.match(
      /^Your Digital Reward Pass for "(.+?)" \(([^)]+)\) was verified and marked as USED at (.+?)\.?$/i
    ))
  ) {
    return lang === 'kn'
      ? `"${m[1]}" (${m[2]}) ಗಾಗಿ ನಿಮ್ಮ ಡಿಜಿಟಲ್ ಬಹುಮಾನ ಪಾಸ್ ಅನ್ನು ${m[3]} ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ ಬಳಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.`
      : `Your Digital Reward Pass for "${m[1]}" (${m[2]}) was verified and marked as USED at ${m[3]}.`;
  }

  if (
    (m = text.match(
      /^Your application (\S+) \((.+?) · (.+?)\) has been assigned (.+?) by (.+?)\. (\d+) reward points were redeemed \((\d+) pts remaining\)\. Reason:\s*(.+)$/i
    ))
  ) {
    const svc = localizeRefEntityName(lang, m[2], refData);
    const dept = localizeRefEntityName(lang, m[3], refData);
    const prio = /urgent/i.test(m[4])
      ? lang === 'kn'
        ? 'ತುರ್ತು ಆದ್ಯತೆ'
        : 'Urgent Priority'
      : lang === 'kn'
        ? 'ಆದ್ಯತಾ ಸೇವೆ'
        : 'Priority Service';
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಅರ್ಜಿ ${m[1]} (${svc} · ${dept}) ಗೆ ${m[5]} ಅವರು ${prio} ನಿಯೋಜಿಸಿದ್ದಾರೆ. ${m[6]} ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ವಿನಿಮಯ ಮಾಡಲಾಗಿದೆ (${m[7]} ಅಂಕಗಳು ಉಳಿದಿವೆ). ಕಾರಣ: ${m[8]}`
      : `Your application ${m[1]} (${svc} · ${dept}) has been assigned ${prio} by ${m[5]}. ${m[6]} reward points were redeemed (${m[7]} pts remaining). Reason: ${m[8]}`;
  }

  if (
    (m = text.match(
      /^Reward-based priority on application (\S+) \((.+?)\) was cancelled by (.+?)\. (\d+) reward points have been refunded to your account \(Balance:\s*(\d+) pts\)\. Reason:\s*(.+)$/i
    ))
  ) {
    const svc = localizeRefEntityName(lang, m[2], refData);
    return lang === 'kn'
      ? `ಅರ್ಜಿ ${m[1]} (${svc}) ಮೇಲಿನ ಬಹುಮಾನ ಆಧಾರಿತ ಆದ್ಯತೆಯನ್ನು ${m[3]} ಅವರು ರದ್ದುಗೊಳಿಸಿದ್ದಾರೆ. ${m[4]} ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ನಿಮ್ಮ ಖಾತೆಗೆ ಮರುಪಾವತಿಸಲಾಗಿದೆ (ಬ್ಯಾಲೆನ್ಸ್: ${m[5]} ಅಂಕಗಳು). ಕಾರಣ: ${m[6]}`
      : `Reward-based priority on application ${m[1]} (${svc}) was cancelled by ${m[3]}. ${m[4]} reward points have been refunded to your account (Balance: ${m[5]} pts). Reason: ${m[6]}`;
  }

  // --- 8. Standard Token Arrival / Recall / Booking / Civic / Reminder Messages ---
  if (
    (m = text.match(
      /^Booked (.+?) at (.+?) on (\d{4}-\d{2}-\d{2}) \(([^)]+)\)\. Appointment ID:\s*(\S+)\.?$/i
    ))
  ) {
    const svc = localizeRefEntityName(lang, m[1], refData);
    const office = localizeRefEntityName(lang, m[2], refData);
    return lang === 'kn'
      ? `${m[3]} (${m[4]}) ರಂದು ${office} ನಲ್ಲಿ ${svc} ಬುಕ್ ಮಾಡಲಾಗಿದೆ. ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಐಡಿ: ${m[5]}.`
      : `Booked ${svc} at ${office} on ${m[3]} (${m[4]}). Appointment ID: ${m[5]}.`;
  }

  if ((m = text.match(/^Booking confirmation for (.+?) on (\d{4}-\d{2}-\d{2})\.?$/i))) {
    const svc = localizeRefEntityName(lang, m[1], refData);
    return lang === 'kn'
      ? `${m[2]} ರಂದು ${svc} ಗಾಗಿ ಬುಕಿಂಗ್ ದೃಢೀಕರಣ.`
      : `Booking confirmation for ${svc} on ${m[2]}.`;
  }

  if (
    (m = text.match(/^Please proceed immediately to (.+?) at (.+?) for (.+?)\.?$/i))
  ) {
    const ctr = translateCounterLabel(lang, m[1]);
    const office = localizeRefEntityName(lang, m[2], refData);
    const svc = localizeRefEntityName(lang, m[3], refData);
    return lang === 'kn'
      ? `${svc} ಸೇವೆಗಾಗಿ ${office} ನಲ್ಲಿರುವ ${ctr} ಗೆ ದಯವಿಟ್ಟು ತಕ್ಷಣ ಆಗಮಿಸಿ.`
      : `Please proceed immediately to ${ctr} at ${office} for ${svc}.`;
  }

  if (
    (m = text.match(
      /^KA Municipal Queue:\s*Dear Citizen,\s*your token (\S+) has (been recalled|arrived)\. Please come to (.+?),\s*(.+?),\s*immediately\. Service:\s*(.+?)\.\s*Thank you\.?$/i
    ))
  ) {
    const isRecall = /recalled/i.test(m[2]);
    const office = localizeRefEntityName(lang, m[3], refData);
    const ctr = translateCounterLabel(lang, m[4]);
    const svc = localizeRefEntityName(lang, m[5], refData);
    return lang === 'kn'
      ? `ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ: ಪ್ರಿಯ ನಾಗರಿಕರೇ, ನಿಮ್ಮ ಟೋಕನ್ ${m[1]} ${
          isRecall ? 'ಮರುಕರೆ ಮಾಡಲಾಗಿದೆ' : 'ಸರತಿಗೆ ಬಂದಿದೆ'
        }. ದಯವಿಟ್ಟು ತಕ್ಷಣ ${office}, ${ctr} ಗೆ ಬನ್ನಿ. ಸೇವೆ: ${svc}. ಧನ್ಯವಾದಗಳು.`
      : `KA Municipal Queue: Dear Citizen, your token ${m[1]} has ${
          isRecall ? 'been recalled' : 'arrived'
        }. Please come to ${office}, ${ctr}, immediately. Service: ${svc}. Thank you.`;
  }

  if (
    (m = text.match(
      /^KA Municipal Queue:\s*Token (\S+)\s*\|\s*(.+?)\s*\(([^)]+)\)\s*\|\s*Service:\s*(.+?)\.\s*Your turn is next\. Please wait near the counter with original documents\.?$/i
    ))
  ) {
    const office = localizeRefEntityName(lang, m[2], refData);
    const ctr = translateCounterLabel(lang, m[3]);
    const svc = localizeRefEntityName(lang, m[4], refData);
    return lang === 'kn'
      ? `ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ: ಟೋಕನ್ ${m[1]} | ${office} (${ctr}) | ಸೇವೆ: ${svc}. ಮುಂದಿನ ಸರತಿ ನಿಮ್ಮದು. ದಯವಿಟ್ಟು ಮೂಲ ದಾಖಲೆಗಳೊಂದಿಗೆ ಕೌಂಟರ್ ಹತ್ತಿರ ಕಾಯಿರಿ.`
      : `KA Municipal Queue: Token ${m[1]} | ${office} (${ctr}) | Service: ${svc}. Your turn is next. Please wait near the counter with original documents.`;
  }

  if (
    (m = text.match(
      /^Karnataka Municipal Queue:\s*Token (\S+) is NOW SERVING at (.+?),\s*(.+?)\.\s*Please proceed immediately\.?$/i
    ))
  ) {
    const ctr = translateCounterLabel(lang, m[2]);
    return lang === 'kn'
      ? `ಕರ್ನಾಟಕ ಪೌರ ಸರತಿ: ಟೋಕನ್ ${m[1]} ಈಗ ${ctr}, ${m[3]} ನಲ್ಲಿ ಸೇವೆ ನೀಡಲಾಗುತ್ತಿದೆ. ದಯವಿಟ್ಟು ತಕ್ಷಣ ಆಗಮಿಸಿ.`
      : `Karnataka Municipal Queue: Token ${m[1]} is NOW SERVING at ${ctr}, ${m[3]}. Please proceed immediately.`;
  }

  if (
    (m = text.match(
      /^Token (\S+)\s*\|\s*(.+?)\s*\|\s*Status:\s*([^:]+):\s*(.+)$/i
    ))
  ) {
    const st = translateDecisionWord(lang, m[3]);
    const note =
      /^Please proceed to the counter immediately for document verification\.?$/i.test(m[4].trim())
        ? lang === 'kn'
          ? 'ದಾಖಲೆ ಪರಿಶೀಲನೆಗಾಗಿ ದಯವಿಟ್ಟು ತಕ್ಷಣ ಕೌಂಟರ್‌ಗೆ ಬನ್ನಿ.'
          : 'Please proceed to the counter immediately for document verification.'
        : m[4].trim();
    return lang === 'kn'
      ? `ಟೋಕನ್ ${m[1]} | ${m[2]} | ಸ್ಥಿತಿ: ${st}: ${note}`
      : `Token ${m[1]} | ${m[2]} | Status: ${st}: ${note}`;
  }

  if ((m = text.match(/^Karnataka Municipal Administration Notice:\s*(.+)$/i))) {
    return lang === 'kn'
      ? `ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತ ಸೂಚನೆ: ${m[1]}`
      : `Karnataka Municipal Administration Notice: ${m[1]}`;
  }

  if (
    (m = text.match(
      /^Your report for (.+?) at (.+?) has been registered \(\+(\d+) reward points credited\)\. Additional verification points apply upon officer approval\.$/i
    ))
  ) {
    const cat = translateCategory(lang, m[1].trim().replace(/\s+/g, '_'));
    return lang === 'kn'
      ? `${m[2]} ನಲ್ಲಿನ ${cat} ಕುರಿತ ನಿಮ್ಮ ದೂರು ದಾಖಲಾಗಿದೆ (+${m[3]} ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಜಮಾ ಮಾಡಲಾಗಿದೆ). ಅಧಿಕಾರಿಯ ಅನುಮೋದನೆಯ ನಂತರ ಹೆಚ್ಚುವರಿ ಪರಿಶೀಲನಾ ಅಂಕಗಳು ಅನ್ವಯಿಸುತ್ತವೆ.`
      : `Your report for ${cat} at ${m[2]} has been registered (+${m[3]} reward points credited). Additional verification points apply upon officer approval.`;
  }

  if (
    (m = text.match(
      /^Your civic report has been verified and (\d+) reward points have been credited to your account\.$/i
    ))
  ) {
    return lang === 'kn'
      ? `ನಿಮ್ಮ ನಾಗರಿಕ ದೂರನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ ಮತ್ತು ನಿಮ್ಮ ಖಾತೆಗೆ ${m[1]} ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಜಮಾ ಮಾಡಲಾಗಿದೆ.`
      : `Your civic report has been verified and ${m[1]} reward points have been credited to your account.`;
  }

  if (
    (m = text.match(
      /^You redeemed "(.+?)" for (\d+) pts\. Transaction ID:\s*(\S+)\.\s*Remaining balance:\s*(\d+) pts\.$/i
    ))
  ) {
    return lang === 'kn'
      ? `ನೀವು "${m[1]}" ಅನ್ನು ${m[2]} ಅಂಕಗಳಿಗೆ ವಿನಿಮಯ ಮಾಡಿದ್ದೀರಿ. ವಹಿವಾಟು ಐಡಿ: ${m[3]}. ಉಳಿದ ಬ್ಯಾಲೆನ್ಸ್: ${m[4]} ಅಂಕಗಳು.`
      : `You redeemed "${m[1]}" for ${m[2]} pts. Transaction ID: ${m[3]}. Remaining balance: ${m[4]} pts.`;
  }

  if (
    /^Verified and marked resolved by Municipal Officer\.?$/i.test(text) ||
    /^Verified at municipal counter desk\.?$/i.test(text) ||
    /^Reviewed by Administrator \(.+?\)$/i.test(text)
  ) {
    return translateOfficerRemarkPhrase(lang, text);
  }

  // --- 9. Reminder Email, SMS, and In-App Action Wrappers ---
  if (
    (m = text.match(
      /^Dear (.+?),\s*\n+\s*([^\n]+)\n+([\s\S]+?)\n+Reference:\s*([^\n]+)\n+Required Action:\s*([^\n]+)\n+—\n+KA Municipal Queue · Directorate of Municipal Administration, Government of Karnataka$/i
    ))
  ) {
    const recipient = m[1].trim();
    const locTitle = localizeNotificationTitle(lang, m[2].trim(), refData);
    const locBody = localizeNotificationMessage(lang, m[3].trim(), refData);
    const ref = m[4].trim();
    const locAction = translateReminderAction(lang, m[5].trim());
    return lang === 'kn'
      ? `ಪ್ರಿಯ ${recipient},\n\n${locTitle}\n${locBody}\nಉಲ್ಲೇಖ ಸಂಖ್ಯೆ: ${ref}\nಅಗತ್ಯ ಕ್ರಮ: ${locAction}\n\n—\nಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ · ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ, ಕರ್ನಾಟಕ ಸರ್ಕಾರ`
      : `Dear ${recipient},\n\n${locTitle}\n${locBody}\nReference: ${ref}\nRequired Action: ${locAction}\n\n—\nKA Municipal Queue · Directorate of Municipal Administration, Government of Karnataka`;
  }

  if (
    (m = text.match(
      /^KA Municipal Queue Reminder:\s*(.+?)\.\s+([\s\S]+?)\s+Ref:(?:\s*(.+?))?\.?$/i
    ))
  ) {
    const locTitle = localizeNotificationTitle(lang, m[1].trim(), refData);
    const locBody = localizeNotificationMessage(lang, m[2].trim(), refData);
    const refPart = m[3]?.trim()
      ? lang === 'kn'
        ? ` ಉಲ್ಲೇಖ: ${m[3].trim()}.`
        : ` Ref: ${m[3].trim()}.`
      : '';
    return lang === 'kn'
      ? `ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ ಜ್ಞಾಪನೆ: ${locTitle}. ${locBody}${refPart}`
      : `KA Municipal Queue Reminder: ${locTitle}. ${locBody}${refPart}`;
  }

  // Reminder In-App messages ending with " Action: ..."
  if ((m = text.match(/^([\s\S]+?)\s+Action:\s*(.+)$/i))) {
    const locBody = localizeNotificationMessage(lang, m[1].trim(), refData);
    const locAction = translateReminderAction(lang, m[2].trim());
    return lang === 'kn'
      ? `${locBody} ಕ್ರಮ: ${locAction}`
      : `${locBody} Action: ${locAction}`;
  }

  // Reminder core bodies (used directly and recursively by wrappers above)
  if (
    (m = text.match(/^Scheduled on (\d{4}-\d{2}-\d{2}) \(([^)]+)\) at (.+?)\.?$/i))
  ) {
    const office = localizeRefEntityName(lang, m[3], refData);
    return lang === 'kn'
      ? `${m[1]} (${m[2]}) ರಂದು ${office} ನಲ್ಲಿ ನಿಗದಿಪಡಿಸಲಾಗಿದೆ.`
      : `Scheduled on ${m[1]} (${m[2]}) at ${office}.`;
  }

  if (
    (m = text.match(/^(.+?)\s*\((.+)\)\s*[—-]\s*Pending mandatory documents:\s*(.+?)\.?$/i))
  ) {
    const svc = localizeRefEntityName(lang, m[1], refData);
    const office = localizeRefEntityName(lang, m[2], refData);
    return lang === 'kn'
      ? `${svc} (${office}) — ಬಾಕಿ ಇರುವ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳು: ${m[3]}.`
      : `${svc} (${office}) — Pending mandatory documents: ${m[3]}.`;
  }

  if (
    (m = text.match(/^Your (.+?) application at (.+?) is pending verification ahead of (\d{4}-\d{2}-\d{2})\.?$/i))
  ) {
    const svc = localizeRefEntityName(lang, m[1], refData);
    const office = localizeRefEntityName(lang, m[2], refData);
    return lang === 'kn'
      ? `${office} ನಲ್ಲಿರುವ ನಿಮ್ಮ ${svc} ಅರ್ಜಿಯು ${m[3]} ಕ್ಕೂ ಮುನ್ನ ಪರಿಶೀಲನೆಗೆ ಬಾಕಿ ಇದೆ.`
      : `Your ${svc} application at ${office} is pending verification ahead of ${m[3]}.`;
  }

  if (
    (m = text.match(/^Your (.+?) application at (.+?) has been approved\.(?:\s*Officer remarks:\s*(.+))?$/i))
  ) {
    const svc = localizeRefEntityName(lang, m[1], refData);
    const office = localizeRefEntityName(lang, m[2], refData);
    const rem = m[3]?.trim()
      ? lang === 'kn'
        ? ` ಅಧಿಕಾರಿ ಟಿಪ್ಪಣಿ: ${translateOfficerRemarkPhrase(lang, m[3])}`
        : ` Officer remarks: ${m[3].trim()}`
      : '';
    return lang === 'kn'
      ? `${office} ನಲ್ಲಿರುವ ನಿಮ್ಮ ${svc} ಅರ್ಜಿಯನ್ನು ಅನುಮೋದಿಸಲಾಗಿದೆ.${rem}`
      : `Your ${svc} application at ${office} has been approved.${rem}`;
  }

  if (
    (m = text.match(/^Your verified civic complaint (\S+) earned \+(\d+) reward points ready to claim\.?$/i))
  ) {
    return lang === 'kn'
      ? `ನಿಮ್ಮ ಪರಿಶೀಲಿತ ನಾಗರಿಕ ದೂರು ${m[1]} +${m[2]} ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಗಳಿಸಿದ್ದು ಪಡೆಯಲು ಸಿದ್ಧವಾಗಿದೆ.`
      : `Your verified civic complaint ${m[1]} earned +${m[2]} reward points ready to claim.`;
  }

  if (
    (m = text.match(
      /^Your complaint at (.+?) is now "([^"]+)"\.(?:\s*Officer response:\s*(.+?))?(?:\s*Eligible reward:\s*\+(\d+) pts\.)?$/i
    ))
  ) {
    const st = translateDecisionWord(lang, m[2]);
    const resp = m[3]?.trim()
      ? lang === 'kn'
        ? ` ಅಧಿಕಾರಿ ಪ್ರತಿಕ್ರಿಯೆ: ${translateOfficerRemarkPhrase(lang, m[3])}`
        : ` Officer response: ${m[3].trim()}`
      : '';
    const rew = m[4]
      ? lang === 'kn'
        ? ` ಅರ್ಹ ಬಹುಮಾನ: +${m[4]} ಅಂಕಗಳು.`
        : ` Eligible reward: +${m[4]} pts.`
      : '';
    return lang === 'kn'
      ? `${m[1]} ನಲ್ಲಿನ ನಿಮ್ಮ ದೂರಿನ ಸ್ಥಿತಿ ಈಗ "${st}" ಆಗಿದೆ.${resp}${rew}`
      : `Your complaint at ${m[1]} is now "${st}".${resp}${rew}`;
  }

  if (
    (m = text.match(
      /^KA Municipal Queue:\s*(?:Dear Citizen,\s*)?Token (\S+) (?:is now being served|has been recalled) at (.+?),\s*(.+?)\.\s*Service:\s*(.+?)\.\s*(.*)$/i
    ))
  ) {
    const isRecall = /recalled/i.test(text);
    const office = localizeRefEntityName(lang, m[2], refData);
    const ctr = translateCounterLabel(lang, m[3]);
    const svc = localizeRefEntityName(lang, m[4], refData);
    return lang === 'kn'
      ? `ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ: ಟೋಕನ್ ${m[1]} ಅನ್ನು ${office}, ${ctr} ನಲ್ಲಿ ${
          isRecall ? 'ಮರುಕರೆ ಮಾಡಲಾಗಿದೆ' : 'ಈಗ ಕರೆಯಲಾಗಿದೆ'
        }. ಸೇವೆ: ${svc}. ದಯವಿಟ್ಟು ತಕ್ಷಣ ಕೌಂಟರ್‌ಗೆ ಬನ್ನಿ.`
      : `KA Municipal Queue: Token ${m[1]} ${
          isRecall ? 'has been recalled' : 'is now being served'
        } at ${office}, ${ctr}. Service: ${svc}. Please proceed to the counter immediately.`;
  }

  if (
    (m = text.match(
      /^Your turn is next\. Please wait near the counter with original documents\.$/i
    )) ||
    (m = text.match(/^ಮುಂದಿನ ಸರತಿ ನಿಮ್ಮದು\. ದಯವಿಟ್ಟು ಮೂಲ ದಾಖಲೆಗಳೊಂದಿಗೆ ಕೌಂಟರ್ ಹತ್ತಿರ ಕಾಯಿರಿ\.$/))
  ) {
    return lang === 'kn'
      ? 'ಮುಂದಿನ ಸರತಿ ನಿಮ್ಮದು. ದಯವಿಟ್ಟು ಮೂಲ ದಾಖಲೆಗಳೊಂದಿಗೆ ಕೌಂಟರ್ ಹತ್ತಿರ ಕಾಯಿರಿ.'
      : 'Your turn is next. Please wait near the counter with original documents.';
  }

  // Fallback for unmapped Kannada text when English is selected (guarantees zero mixed-language Kannada leaking in English mode)
  if (lang === 'en' && hasKannada(text)) {
    const tokensFound = text.match(/\b[A-Z]{2,5}-\d{2,8}\b|\b\d{4}-\d{2}-\d{2}\b/g);
    if (tokensFound && tokensFound.length > 0) {
      return `Municipal portal update (${Array.from(new Set(tokensFound)).join(', ')}).`;
    }
    return 'Municipal portal notification update.';
  }

  return text;
}

/**
 * Full notification localization helper for Officer, Administrator, and Citizen panels.
 */
export function localizeNotification(
  lang: LangCode,
  notification: LocalizableNotification,
  refData?: ReferenceData | null
): LocalizedNotificationResult {
  return {
    title: localizeNotificationTitle(lang, notification.title, refData),
    message: localizeNotificationMessage(lang, notification.message, refData),
    typeLabel: translateNotificationType(lang, notification.type),
    channelLabel: translateNotificationChannel(lang, notification.channel),
    statusLabel: notification.deliveryStatus
      ? translateStatus(lang, notification.deliveryStatus)
      : '',
    deliveryDetail: translateDeliveryDetail(lang, notification.deliveryDetail),
  };
}
