import type { District, LangCode, MunicipalOffice, Taluk } from '../types/index.ts';
import { NON_MUNICIPAL_RURAL_TALUKS } from '../db/karnatakaUlbs.ts';

export type VerificationStatusValue = 'verified' | 'pending_verification' | 'needs_review';

export interface EnrichedOffice {
  office: MunicipalOffice;
  district: District | null;
  taluk: Taluk | null;
  lat: number;
  lng: number;
  hasValidCoords: boolean;
  isVerified: boolean;
  verificationStatus: VerificationStatusValue;
  isLocationVerified: boolean;
  locationVerificationStatus: VerificationStatusValue;
  distanceKm: number | null;
}

export interface OfficeLocatorCounts {
  totalOffices: number;
  verifiedOffices: number;
  gpsVerifiedOffices: number;
  gpsPendingOffices: number;
  officePendingVerification: number;
}

export interface DistrictFilterOption {
  district: District;
  officeCount: number;
  verifiedCount: number;
  pendingCount: number;
  gpsVerifiedCount: number;
  gpsPendingCount: number;
}

export interface TalukFilterOption {
  taluk: Taluk;
  officeCount: number;
  verifiedCount: number;
  pendingCount: number;
  gpsVerifiedCount: number;
  gpsPendingCount: number;
  isNonMunicipalRural: boolean;
}

export interface GoogleMapsLinkResult {
  canNavigate: boolean;
  openUrl: string | null;
  directionsUrl: string | null;
  destinationType: 'coordinates' | 'address' | 'search_only' | 'unverified' | 'missing';
}

export interface NonMunicipalRuralInfo {
  reasonEn: string;
  reasonKn: string;
  sourceUrl: string;
}

export function parseCoordinate(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') {
    return Number(value.trim());
  }
  return Number.NaN;
}

export function hasValidCoordinates(lat: unknown, lng: unknown): boolean {
  const numLat = parseCoordinate(lat);
  const numLng = parseCoordinate(lng);
  return (
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    numLat >= -90 &&
    numLat <= 90 &&
    numLng >= -180 &&
    numLng <= 180 &&
    (numLat !== 0 || numLng !== 0)
  );
}

export function sanitizeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeSearchText(text: string | null | undefined): string {
  if (!text) return '';
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

export function getNormalizedVerificationStatus(
  office: MunicipalOffice | null | undefined
): VerificationStatusValue {
  if (!office) return 'pending_verification';
  if (office.verificationStatus === 'verified') return 'verified';
  if (office.verificationStatus === 'needs_review') return 'needs_review';
  if (office.verificationStatus === 'pending_verification') return 'pending_verification';
  return office.isActive ? 'verified' : 'pending_verification';
}

export function isOfficeVerified(office: MunicipalOffice | null | undefined): boolean {
  return Boolean(
    office && office.isActive === true && getNormalizedVerificationStatus(office) === 'verified'
  );
}

export function getNormalizedLocationVerificationStatus(
  office: MunicipalOffice | null | undefined
): VerificationStatusValue {
  if (!office) return 'pending_verification';
  const validCoords = hasValidCoordinates(office.latitude, office.longitude);
  if (office.locationVerificationStatus === 'verified' && validCoords) {
    return 'verified';
  }
  if (office.locationVerificationStatus === 'needs_review') {
    return 'needs_review';
  }
  if (office.locationVerificationStatus === 'pending_verification') {
    return 'pending_verification';
  }
  // Legacy fallback ONLY if API payload predates locationVerificationStatus column AND has verified coords
  if (
    office.locationVerificationStatus == null &&
    validCoords &&
    getNormalizedVerificationStatus(office) === 'verified'
  ) {
    return 'verified';
  }
  return 'pending_verification';
}

export function isOfficeLocationVerified(office: MunicipalOffice | null | undefined): boolean {
  return Boolean(
    office &&
      office.isActive === true &&
      hasValidCoordinates(office.latitude, office.longitude) &&
      getNormalizedLocationVerificationStatus(office) === 'verified'
  );
}

export function computeOfficeLocatorCounts(entries: EnrichedOffice[]): OfficeLocatorCounts {
  let verifiedOffices = 0;
  let gpsVerifiedOffices = 0;
  let gpsPendingOffices = 0;
  let officePendingVerification = 0;

  for (const entry of entries) {
    if (entry.isVerified) {
      verifiedOffices += 1;
    } else {
      officePendingVerification += 1;
    }
    if (entry.isLocationVerified && entry.hasValidCoords) {
      gpsVerifiedOffices += 1;
    } else {
      gpsPendingOffices += 1;
    }
  }

  return {
    totalOffices: entries.length,
    verifiedOffices,
    gpsVerifiedOffices,
    gpsPendingOffices,
    officePendingVerification,
  };
}

export function getNonMunicipalRuralInfo(
  district: District | null | undefined,
  taluk: Taluk | null | undefined
): NonMunicipalRuralInfo | null {
  if (!district || !taluk) return null;
  const key = `${district.nameEn.trim().toLowerCase()}::${taluk.nameEn.trim().toLowerCase()}`;
  return NON_MUNICIPAL_RURAL_TALUKS[key] || null;
}

export function buildOfficeSearchCorpus(
  office: MunicipalOffice,
  district: District | null,
  taluk: Taluk | null
): string {
  return normalizeSearchText(
    [
      office.nameEn,
      office.nameKn,
      office.officeType,
      office.officeCode,
      office.address,
      district?.nameEn,
      district?.nameKn,
      district?.division,
      taluk?.nameEn,
      taluk?.nameKn,
    ]
      .filter(Boolean)
      .join(' ')
  );
}

export function matchesOfficeSearchQuery(
  query: string,
  office: MunicipalOffice,
  district: District | null,
  taluk: Taluk | null
): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;
  const tokens = normalizedQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return true;
  const corpus = buildOfficeSearchCorpus(office, district, taluk);
  return tokens.every((token) => corpus.includes(token));
}

export function getDistrictFilterOptions(
  districts: District[],
  offices: MunicipalOffice[],
  lang: LangCode
): {
  all: DistrictFilterOption[];
  withOffices: DistrictFilterOption[];
  withoutOffices: DistrictFilterOption[];
} {
  const counts = new Map<
    number,
    { total: number; verified: number; pending: number; gpsVerified: number; gpsPending: number }
  >();
  for (const o of offices) {
    if (!o.isActive) continue;
    const distId = Number(o.districtId);
    const entry = counts.get(distId) || {
      total: 0,
      verified: 0,
      pending: 0,
      gpsVerified: 0,
      gpsPending: 0,
    };
    entry.total += 1;
    if (getNormalizedVerificationStatus(o) === 'verified') {
      entry.verified += 1;
    } else {
      entry.pending += 1;
    }
    if (isOfficeLocationVerified(o)) {
      entry.gpsVerified += 1;
    } else {
      entry.gpsPending += 1;
    }
    counts.set(distId, entry);
  }

  const all: DistrictFilterOption[] = districts.map((d) => {
    const stat = counts.get(Number(d.id)) || {
      total: 0,
      verified: 0,
      pending: 0,
      gpsVerified: 0,
      gpsPending: 0,
    };
    return {
      district: d,
      officeCount: stat.total,
      verifiedCount: stat.verified,
      pendingCount: stat.pending,
      gpsVerifiedCount: stat.gpsVerified,
      gpsPendingCount: stat.gpsPending,
    };
  });

  const sortByLocalized = (a: DistrictFilterOption, b: DistrictFilterOption) => {
    const nameA = lang === 'kn' ? a.district.nameKn || a.district.nameEn : a.district.nameEn;
    const nameB = lang === 'kn' ? b.district.nameKn || b.district.nameEn : b.district.nameEn;
    return nameA.localeCompare(nameB, lang === 'kn' ? 'kn' : 'en');
  };

  all.sort(sortByLocalized);
  const withOffices = all.filter((x) => x.officeCount > 0);
  const withoutOffices = all.filter((x) => x.officeCount === 0);

  return { all, withOffices, withoutOffices };
}

export function getTalukFilterOptions(
  taluks: Taluk[],
  districts: District[],
  offices: MunicipalOffice[],
  selectedDistrictId: string,
  lang: LangCode
): {
  all: TalukFilterOption[];
  withOffices: TalukFilterOption[];
  withoutOffices: TalukFilterOption[];
} {
  const districtMap = new Map<number, District>(districts.map((d) => [Number(d.id), d]));
  const counts = new Map<
    number,
    { total: number; verified: number; pending: number; gpsVerified: number; gpsPending: number }
  >();
  for (const o of offices) {
    if (!o.isActive) continue;
    if (selectedDistrictId && String(o.districtId) !== String(selectedDistrictId)) continue;
    const talId = Number(o.talukId);
    const entry = counts.get(talId) || {
      total: 0,
      verified: 0,
      pending: 0,
      gpsVerified: 0,
      gpsPending: 0,
    };
    entry.total += 1;
    if (getNormalizedVerificationStatus(o) === 'verified') {
      entry.verified += 1;
    } else {
      entry.pending += 1;
    }
    if (isOfficeLocationVerified(o)) {
      entry.gpsVerified += 1;
    } else {
      entry.gpsPending += 1;
    }
    counts.set(talId, entry);
  }

  const scopedTaluks = selectedDistrictId
    ? taluks.filter((tl) => String(tl.districtId) === String(selectedDistrictId))
    : taluks.filter((tl) => (counts.get(Number(tl.id))?.total || 0) > 0);

  const all: TalukFilterOption[] = scopedTaluks.map((tl) => {
    const stat = counts.get(Number(tl.id)) || {
      total: 0,
      verified: 0,
      pending: 0,
      gpsVerified: 0,
      gpsPending: 0,
    };
    const parentDistrict = districtMap.get(Number(tl.districtId)) || null;
    return {
      taluk: tl,
      officeCount: stat.total,
      verifiedCount: stat.verified,
      pendingCount: stat.pending,
      gpsVerifiedCount: stat.gpsVerified,
      gpsPendingCount: stat.gpsPending,
      isNonMunicipalRural: Boolean(getNonMunicipalRuralInfo(parentDistrict, tl)),
    };
  });

  const sortByLocalized = (a: TalukFilterOption, b: TalukFilterOption) => {
    const nameA = lang === 'kn' ? a.taluk.nameKn || a.taluk.nameEn : a.taluk.nameEn;
    const nameB = lang === 'kn' ? b.taluk.nameKn || b.taluk.nameEn : b.taluk.nameEn;
    return nameA.localeCompare(nameB, lang === 'kn' ? 'kn' : 'en');
  };

  all.sort(sortByLocalized);
  const withOffices = all.filter((x) => x.officeCount > 0);
  const withoutOffices = all.filter((x) => x.officeCount === 0);

  return { all, withOffices, withoutOffices };
}

export function filterLocatorOffices(params: {
  offices: MunicipalOffice[];
  districts: District[];
  taluks: Taluk[];
  searchQuery: string;
  districtId: string;
  talukId: string;
  officeType?: string;
  userCoords: [number, number] | null;
  lang: LangCode;
}): EnrichedOffice[] {
  const {
    offices,
    districts,
    taluks,
    searchQuery,
    districtId,
    talukId,
    officeType = '',
    userCoords,
    lang,
  } = params;

  const districtMap = new Map<number, District>(districts.map((d) => [Number(d.id), d]));
  const talukMap = new Map<number, Taluk>(taluks.map((tl) => [Number(tl.id), tl]));

  const results: EnrichedOffice[] = [];

  for (const office of offices) {
    if (!office.isActive) continue;
    if (districtId && String(office.districtId) !== String(districtId)) continue;
    if (talukId && String(office.talukId) !== String(talukId)) continue;
    if (officeType && office.officeType !== officeType) continue;

    const district = districtMap.get(Number(office.districtId)) || null;
    const taluk = talukMap.get(Number(office.talukId)) || null;

    if (!matchesOfficeSearchQuery(searchQuery, office, district, taluk)) continue;

    const lat = parseCoordinate(office.latitude);
    const lng = parseCoordinate(office.longitude);
    const validCoords = hasValidCoordinates(lat, lng);
    const verificationStatus = getNormalizedVerificationStatus(office);
    const locationVerificationStatus = getNormalizedLocationVerificationStatus(office);
    const isLocationVerified = validCoords && locationVerificationStatus === 'verified';

    const distanceKm =
      userCoords && hasValidCoordinates(userCoords[0], userCoords[1]) && isLocationVerified
        ? calculateHaversineKm(userCoords[0], userCoords[1], lat, lng)
        : null;

    results.push({
      office,
      district,
      taluk,
      lat,
      lng,
      hasValidCoords: validCoords,
      isVerified: verificationStatus === 'verified',
      verificationStatus,
      isLocationVerified,
      locationVerificationStatus,
      distanceKm,
    });
  }

  if (userCoords && hasValidCoordinates(userCoords[0], userCoords[1])) {
    results.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
  } else {
    results.sort((a, b) => {
      // 1. Office verified + GPS verified first
      // 2. GPS verified (even if office pending)
      // 3. Office verified + GPS pending
      // 4. Office pending + GPS pending
      const rank = (x: EnrichedOffice) => {
        if (x.isVerified && x.isLocationVerified) return 0;
        if (x.isLocationVerified) return 1;
        if (x.isVerified) return 2;
        return 3;
      };
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      const nameA = lang === 'kn' ? a.office.nameKn || a.office.nameEn : a.office.nameEn;
      const nameB = lang === 'kn' ? b.office.nameKn || b.office.nameEn : b.office.nameEn;
      return nameA.localeCompare(nameB, lang === 'kn' ? 'kn' : 'en');
    });
  }

  return results;
}

export function buildGoogleMapsLinks(params: {
  verified: boolean;
  locationVerified?: boolean;
  lat?: unknown;
  lng?: unknown;
  title?: string;
  address?: string | null;
  talukName?: string | null;
  districtName?: string | null;
  originCoords?: [number, number] | null;
}): GoogleMapsLinkResult {
  const {
    verified,
    locationVerified,
    lat,
    lng,
    title,
    address,
    talukName,
    districtName,
    originCoords,
  } = params;

  const canUseCoords =
    (locationVerified ?? verified) && hasValidCoordinates(lat, lng);

  if (!verified && !canUseCoords) {
    return {
      canNavigate: false,
      openUrl: null,
      directionsUrl: null,
      destinationType: 'unverified',
    };
  }

  const originQuery =
    originCoords && hasValidCoordinates(originCoords[0], originCoords[1])
      ? `&origin=${parseCoordinate(originCoords[0])},${parseCoordinate(originCoords[1])}`
      : '';

  if (canUseCoords) {
    const numLat = parseCoordinate(lat);
    const numLng = parseCoordinate(lng);
    return {
      canNavigate: true,
      openUrl: `https://www.google.com/maps/search/?api=1&query=${numLat},${numLng}`,
      directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${numLat},${numLng}${originQuery}`,
      destinationType: 'coordinates',
    };
  }

  const cleanAddress = (address || '').trim();
  if (cleanAddress) {
    const destinationText = [title?.trim(), cleanAddress].filter(Boolean).join(', ');
    const encoded = encodeURIComponent(destinationText);
    return {
      canNavigate: true,
      openUrl: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
      directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encoded}${originQuery}`,
      destinationType: 'address',
    };
  }

  // Safe Google Maps search link using official verified ULB name + taluk + district (no invented coords)
  const searchQuery = [title?.trim(), talukName?.trim(), districtName?.trim(), 'Karnataka, India']
    .filter(Boolean)
    .join(', ');
  if (searchQuery) {
    const encoded = encodeURIComponent(searchQuery);
    return {
      canNavigate: true,
      openUrl: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
      directionsUrl: null,
      destinationType: 'search_only',
    };
  }

  return {
    canNavigate: false,
    openUrl: null,
    directionsUrl: null,
    destinationType: 'missing',
  };
}
