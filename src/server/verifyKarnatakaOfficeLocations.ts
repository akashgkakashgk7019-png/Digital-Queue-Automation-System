import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { districts, municipalOffices } from '../db/schema.ts';

export interface VerifiedOfficeLocationRecord {
  officeCode: string;
  latitude: number;
  longitude: number;
  locationSourceUrl: string;
  locationVerificationNotes: string;
}

const REJECTED_OFFICE_LOCATION_SOURCES = [
  {
    officeCode: 'KA-VJP-CC-VIJAYAPURA',
    locationSourceUrl: 'https://www.openstreetmap.org/node/6175030085',
    address: 'Vijayapura City Corporation Office, Bagalkot Road, Vijayapura',
    reason: 'The mapped OSM node is tagged as an apartment, not a municipal office.',
  },
] as const;

const OSM_IMPORTED_OFFICE_ADDRESSES = [
  {
    officeCode: 'KA-GDG-CMC-GADAG',
    address: 'City Municipal Council Gadag-Betageri, Station Road, Gadag-Betageri – 582101',
    locationSourceUrl: 'https://www.openstreetmap.org/node/1462149859',
  },
  {
    officeCode: 'KA-TMK-TP-GUBBI',
    address: 'Gubbi Town Panchayath, M G Road, Gubbi, Tumakuru District',
    locationSourceUrl: 'https://www.openstreetmap.org/way/192888668',
  },
  {
    officeCode: 'KA-UDP-TP-SALIGRAMA',
    address: 'Saligrama Town Panchayat, Saligrama, Udupi District',
    locationSourceUrl: 'https://www.openstreetmap.org/node/11982674605',
  },
  {
    officeCode: 'KA-VJN-CMC-HOSAPETE',
    address: 'Hospet City Municipal Council Office, Ballari–Hubballi Road, Hosapete, Vijayanagara District',
    locationSourceUrl: 'https://www.openstreetmap.org/way/313270517',
  },
] as const;

/**
 * Audited, exact building-level OpenStreetMap POIs for Karnataka Urban Local Bodies (ULBs).
 * Strictly verified:
 *  - Every coordinate comes directly from a mapped municipal office building/POI on OpenStreetMap
 *    (amenity=townhall, office=government, amenity=public_building, or building=office).
 *  - Zero district centers, zero taluk centers, zero town centroids, zero invented coordinates.
 *  - All other ULBs remain latitude=NULL, longitude=NULL, location_verification_status='pending_verification'
 *    until their exact building coordinates are confirmed by an authorised Admin.
 */
export const VERIFIED_OSM_OFFICE_LOCATIONS: VerifiedOfficeLocationRecord[] = [
  {
    officeCode: 'KA-BGR-TMC-VIJAYAPURA',
    latitude: 13.29622,
    longitude: 77.799779,
    locationSourceUrl: 'https://www.openstreetmap.org/node/2572851572',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/2572851572: Vijayapura Town Hall / ಪುರಸಭೆ, Devanahalli taluk).',
  },
  {
    officeCode: 'KA-BGR-CMC-DODDABALLAPURA',
    latitude: 13.299354,
    longitude: 77.540448,
    locationSourceUrl: 'https://www.openstreetmap.org/way/1061630186',
    locationVerificationNotes:
      'Verified exact municipal building polygon from OpenStreetMap (way/1061630186: Nagarasabhe Office / ನಗರಸಭೆ ಕಛೇರಿ, Doddaballapura).',
  },
  {
    officeCode: 'KA-BGU-CC-BBMP-YELAHANKA',
    latitude: 13.097888,
    longitude: 77.581491,
    locationSourceUrl: 'https://www.openstreetmap.org/way/1322140451',
    locationVerificationNotes:
      'Verified exact municipal building polygon from OpenStreetMap (way/1322140451: BBMP Yelahanka amenity=townhall).',
  },
  {
    officeCode: 'KA-BDR-CMC-BIDAR',
    latitude: 17.91396,
    longitude: 77.516048,
    locationSourceUrl: 'https://www.openstreetmap.org/node/13146401052',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/13146401052: Bidar City Corporation / Municipal office).',
  },
  {
    officeCode: 'KA-DVG-CMC-HARIHARA',
    latitude: 14.51479,
    longitude: 75.808995,
    locationSourceUrl: 'https://www.openstreetmap.org/node/1473087080',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/1473087080: Harihar Municipal office building).',
  },
  {
    officeCode: 'KA-GDG-CMC-GADAG',
    latitude: 15.433855,
    longitude: 75.635954,
    locationSourceUrl: 'https://www.openstreetmap.org/node/1462149859',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/1462149859: Gadag-Betageri City Municipal Council, Station Road).',
  },
  {
    officeCode: 'KA-HSN-CMC-HASSAN',
    latitude: 12.999594,
    longitude: 76.094796,
    locationSourceUrl: 'https://www.openstreetmap.org/way/331196057',
    locationVerificationNotes:
      'Verified exact municipal building polygon from OpenStreetMap (way/331196057: Hassan Mahanagara Palike / Municipality Office).',
  },
  {
    officeCode: 'KA-KLB-CMC-SHAHABAD',
    latitude: 17.12267,
    longitude: 76.940998,
    locationSourceUrl: 'https://www.openstreetmap.org/way/350588738',
    locationVerificationNotes:
      'Verified exact municipal building polygon from OpenStreetMap (way/350588738: ಶಹಾಬಾದ್ ನಗರಸಭೆ / Shahabad Municipal Office).',
  },
  {
    officeCode: 'KA-KLB-TMC-SEDAM',
    latitude: 17.179646,
    longitude: 77.284056,
    locationSourceUrl: 'https://www.openstreetmap.org/node/2460055878',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/2460055878: Sedam Town Municipality Office / ನಗರಸಭೆ).',
  },
  {
    officeCode: 'KA-MDY-TMC-SRIRANGAPATNA',
    latitude: 12.421295,
    longitude: 76.689472,
    locationSourceUrl: 'https://www.openstreetmap.org/way/1590007502',
    locationVerificationNotes:
      'Verified exact municipal building polygon from OpenStreetMap (way/1590007502: Srirangapatna Town Municipal Council).',
  },
  {
    officeCode: 'KA-MYS-CMC-HUNSUR',
    latitude: 12.308103,
    longitude: 76.289053,
    locationSourceUrl: 'https://www.openstreetmap.org/way/390666782',
    locationVerificationNotes:
      'Verified exact municipal building polygon from OpenStreetMap (way/390666782: ಹುಣಸೂರು ನಗರಸಭೆ / Hunsur Municipal Office).',
  },
  {
    officeCode: 'KA-RCR-TMC-MANVI',
    latitude: 15.992854,
    longitude: 77.047302,
    locationSourceUrl: 'https://www.openstreetmap.org/node/12292278327',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/12292278327: TMC Office Manvi).',
  },
  {
    officeCode: 'KA-TMK-TP-GUBBI',
    latitude: 13.314149,
    longitude: 76.940483,
    locationSourceUrl: 'https://www.openstreetmap.org/way/192888668',
    locationVerificationNotes:
      'Verified exact municipal building polygon from OpenStreetMap (way/192888668: Gubbi Town Panchayath / ಗುಬ್ಬಿ ಪಟ್ಟಣ ಪಂಚಾಯತಿ, M G Road).',
  },
  {
    officeCode: 'KA-TMK-CMC-TIPTUR',
    latitude: 13.260284,
    longitude: 76.476516,
    locationSourceUrl: 'https://www.openstreetmap.org/node/1802695820',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/1802695820: Tiptur Municipal Offices / ತಿಪಟೂರು ನಗರಸಭೆ).',
  },
  {
    officeCode: 'KA-UDP-TP-SALIGRAMA',
    latitude: 13.496053,
    longitude: 74.709824,
    locationSourceUrl: 'https://www.openstreetmap.org/node/11982674605',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/11982674605: Saligrama Town Panchayat / ಸಾಲಿಗ್ರಾಮ ಪಟ್ಟಣ ಪಂಚಾಯತ್).',
  },
  {
    officeCode: 'KA-VJN-CMC-HOSAPETE',
    latitude: 15.27237,
    longitude: 76.388418,
    locationSourceUrl: 'https://www.openstreetmap.org/way/313270517',
    locationVerificationNotes:
      'Verified exact municipal building polygon from OpenStreetMap (way/313270517: Hospet City Municipal Office / ಹೊಸಪೇಟೆ ನಗರಸಭೆ).',
  },
  {
    officeCode: 'KA-VJN-TMC-HADAGALI',
    latitude: 15.011512,
    longitude: 75.933491,
    locationSourceUrl: 'https://www.openstreetmap.org/node/12870553625',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/12870553625: Hoovina Hadagali Municipal Office, 583219).',
  },
  {
    officeCode: 'KA-YDG-CMC-YADGIR',
    latitude: 16.767496,
    longitude: 77.132153,
    locationSourceUrl: 'https://www.openstreetmap.org/node/2430930602',
    locationVerificationNotes:
      'Verified exact municipal building POI from OpenStreetMap (node/2430930602: City Municipal Council / ನಗರ ಸಭೆ ಕಾರ್ಯಾಲಯ, Yadgir).',
  },
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function applyVerifiedKarnatakaOfficeLocations() {
  const allDistricts = await db.select().from(districts);
  const districtById = new Map(allDistricts.map((d) => [d.id, d]));
  const existingOffices = await db.select().from(municipalOffices);
  const officeByCode = new Map(existingOffices.map((o) => [o.officeCode, o]));

  const usedCoords: Array<{ code: string; lat: number; lon: number }> = existingOffices
    .filter((o) => o.latitude != null && o.longitude != null)
    .map((o) => ({ code: o.officeCode, lat: o.latitude!, lon: o.longitude! }));

  let updated = 0;
  let skippedExisting = 0;
  let rejectedLocationsCleared = 0;
  let osmAddressesCleared = 0;
  let rejectedAddressesCleared = 0;

  await db.transaction(async (tx) => {
    for (const osmAddress of OSM_IMPORTED_OFFICE_ADDRESSES) {
      const existing = officeByCode.get(osmAddress.officeCode);
      if (
        !existing ||
        existing.verifiedBy !== null ||
        existing.locationVerifiedBy !== null ||
        existing.locationSourceUrl !== osmAddress.locationSourceUrl ||
        existing.address !== osmAddress.address
      ) {
        continue;
      }

      await tx
        .update(municipalOffices)
        .set({ address: null })
        .where(eq(municipalOffices.id, existing.id));
      osmAddressesCleared++;
    }

    for (const rejected of REJECTED_OFFICE_LOCATION_SOURCES) {
      const existing = officeByCode.get(rejected.officeCode);
      if (!existing) {
        continue;
      }

      if (existing.verifiedBy === null && existing.address === rejected.address) {
        await tx
          .update(municipalOffices)
          .set({ address: null })
          .where(eq(municipalOffices.id, existing.id));
        rejectedAddressesCleared++;
      }
      if (
        existing.locationVerifiedBy !== null ||
        existing.locationSourceUrl !== rejected.locationSourceUrl
      ) {
        continue;
      }

      await tx
        .update(municipalOffices)
        .set({
          latitude: null,
          longitude: null,
          locationVerificationStatus: 'pending_verification',
          locationVerifiedAt: null,
          locationSourceUrl: null,
          locationVerificationNotes: rejected.reason,
        })
        .where(eq(municipalOffices.id, existing.id));
      rejectedLocationsCleared++;
    }

    for (const rec of VERIFIED_OSM_OFFICE_LOCATIONS) {
      const existing = officeByCode.get(rec.officeCode);
      if (!existing) {
        throw new Error(`Expected municipal office not found for code: ${rec.officeCode}`);
      }
      // Never overwrite a record that is already verified or explicitly admin-reviewed.
      if (
        existing.locationVerificationStatus === 'verified' ||
        existing.locationVerifiedBy !== null
      ) {
        skippedExisting++;
        continue;
      }

      const dist = districtById.get(existing.districtId);
      if (!dist) {
        throw new Error(`District not found for ${rec.officeCode}`);
      }

      // Guard: never allow coordinates matching the district LGD reference point
      if (
        Math.abs(rec.latitude - dist.latitude) < 0.0002 &&
        Math.abs(rec.longitude - dist.longitude) < 0.0002
      ) {
        throw new Error(`Rejected district-center coordinate for ${rec.officeCode}`);
      }

      // Guard: must be geographically inside Karnataka & within district range
      const distKm = haversineKm(dist.latitude, dist.longitude, rec.latitude, rec.longitude);
      if (distKm > 95) {
        throw new Error(
          `Coordinate out of district range (${distKm.toFixed(1)} km) for ${rec.officeCode}`
        );
      }

      // Guard: strictly prevent duplicate coordinates across offices
      const dup = usedCoords.find(
        (c) =>
          c.code !== rec.officeCode &&
          haversineKm(c.lat, c.lon, rec.latitude, rec.longitude) < 0.05
      );
      if (dup) {
        throw new Error(
          `Duplicate coordinate detected between ${rec.officeCode} and ${dup.code}`
        );
      }

      const updateValues: Partial<typeof municipalOffices.$inferInsert> = {
        latitude: rec.latitude,
        longitude: rec.longitude,
        locationVerificationStatus: 'verified',
        locationVerifiedAt: new Date(),
        locationSourceUrl: rec.locationSourceUrl,
        locationVerificationNotes: rec.locationVerificationNotes,
      };
      await tx
        .update(municipalOffices)
        .set(updateValues)
        .where(eq(municipalOffices.id, existing.id));

      usedCoords.push({ code: rec.officeCode, lat: rec.latitude, lon: rec.longitude });
      updated++;
    }
  });

  return {
    updated,
    skippedExisting,
    rejectedLocationsCleared,
    osmAddressesCleared,
    rejectedAddressesCleared,
    totalInDataset: VERIFIED_OSM_OFFICE_LOCATIONS.length,
  };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('verifyKarnatakaOfficeLocations.ts');

if (isDirectRun) {
  applyVerifiedKarnatakaOfficeLocations()
    .then((summary) => {
      console.log('Verified Karnataka office GPS update summary:', summary);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Failed to apply verified GPS locations:', err);
      process.exit(1);
    });
}
