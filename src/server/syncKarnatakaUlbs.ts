import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appointmentSlots,
  districts,
  municipalOffices,
  officeSchedules,
  taluks,
} from '../db/schema.ts';
import {
  ADDITIONAL_OFFICIAL_TALUKS,
  EXISTING_OFFICE_VERIFICATION_METADATA,
  KARNATAKA_OFFICIAL_ULBS,
} from '../db/karnatakaUlbs.ts';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export interface UlbSyncSummary {
  taluksAdded: number;
  existingOfficesMetadataUpdated: number;
  demoOfficesSafeguarded: number;
  existingRecordsMatched: number;
  newOfficesInserted: number;
  duplicatesPrevented: number;
  skippedUnresolvedTaluk: string[];
  totalOfficesInDb: number;
}

export async function syncKarnatakaUlbsTransactional(): Promise<UlbSyncSummary> {
  return db.transaction(async (tx) => {
    const allDistricts = await tx.select().from(districts);
    const districtByName = new Map(allDistricts.map((d) => [d.nameEn.toLowerCase(), d]));

    // 1. Safely append missing official taluks (e.g. Hoovina Hadagali & Kotturu in Vijayanagara)
    let taluksAdded = 0;
    const currentTaluksBefore = await tx.select().from(taluks);
    const existingTalukLgd = new Set(currentTaluksBefore.map((t) => t.lgdCode));
    const existingTalukPair = new Set(
      currentTaluksBefore.map((t) => `${t.districtId}::${t.nameEn.toLowerCase()}`)
    );

    for (const extra of ADDITIONAL_OFFICIAL_TALUKS) {
      const dist = districtByName.get(extra.districtNameEn.toLowerCase());
      if (!dist) continue;
      if (
        existingTalukLgd.has(extra.lgdCode) ||
        existingTalukPair.has(`${dist.id}::${extra.nameEn.toLowerCase()}`)
      ) {
        continue;
      }
      await tx
        .insert(taluks)
        .values({
          districtId: dist.id,
          lgdCode: extra.lgdCode,
          nameEn: extra.nameEn,
          nameKn: extra.nameKn,
        })
        .onConflictDoNothing({ target: taluks.lgdCode });
      taluksAdded++;
    }

    const allTaluks = await tx.select().from(taluks);
    const talukByDistAndName = new Map(
      allTaluks.map((t) => [`${t.districtId}::${t.nameEn.toLowerCase()}`, t])
    );

    // 2. Preserve existing 10 office records; populate ONLY their new verification metadata
    const existingOffices = await tx.select().from(municipalOffices);
    let existingOfficesMetadataUpdated = 0;
    let demoOfficesSafeguarded = 0;
    const verifiedSeedByCode = new Map(
      KARNATAKA_OFFICIAL_ULBS
        .filter((ulb) => ulb.verificationStatus === 'verified')
        .map((ulb) => [ulb.officeCode.toUpperCase(), ulb])
    );

    for (const off of existingOffices) {
      const meta = EXISTING_OFFICE_VERIFICATION_METADATA[off.officeCode];
      if (off.isDemoData) {
        const values: Partial<typeof municipalOffices.$inferInsert> = {};
        if (meta) {
          values.officeType = meta.officeType;
          values.sourceUrl = off.sourceUrl || meta.sourceUrl;
        }
        if (off.verificationStatus === 'verified' && off.verifiedBy === null) {
          values.verificationStatus = 'pending_verification';
          values.verifiedAt = null;
        }
        if (
          off.locationVerifiedBy === null &&
          !off.locationSourceUrl &&
          (off.latitude !== null ||
            off.longitude !== null ||
            off.locationVerificationStatus === 'verified')
        ) {
          values.latitude = null;
          values.longitude = null;
          values.locationVerificationStatus = 'pending_verification';
          values.locationVerifiedAt = null;
          values.locationSourceUrl = null;
          values.locationVerificationNotes = null;
        }
        if (Object.keys(values).length > 0) {
          await tx
            .update(municipalOffices)
            .set(values)
            .where(eq(municipalOffices.id, off.id));
          demoOfficesSafeguarded++;
        }
        continue;
      }

      const verifiedSeed = verifiedSeedByCode.get(off.officeCode.toUpperCase());
      if (
        verifiedSeed &&
        off.verificationStatus === 'pending_verification' &&
        off.verifiedBy === null
      ) {
        await tx
          .update(municipalOffices)
          .set({
            officeType: verifiedSeed.officeType,
            sourceUrl: verifiedSeed.sourceUrl,
            verificationStatus: 'verified',
            verifiedAt: new Date(),
            address: off.address || verifiedSeed.address || null,
            contactPhone: off.contactPhone || verifiedSeed.contactPhone || null,
            contactEmail: off.contactEmail || verifiedSeed.contactEmail || null,
            reviewNotes: verifiedSeed.reviewNotes ?? off.reviewNotes,
          })
          .where(eq(municipalOffices.id, off.id));
        existingOfficesMetadataUpdated++;
        continue;
      }

      if (
        meta &&
        !off.sourceUrl &&
        off.verificationStatus === 'pending_verification' &&
        off.verifiedBy === null
      ) {
        await tx
          .update(municipalOffices)
          .set({
            officeType: meta.officeType,
            sourceUrl: meta.sourceUrl,
            reviewNotes: off.reviewNotes ?? meta.reviewNotes,
          })
          .where(eq(municipalOffices.id, off.id));
        existingOfficesMetadataUpdated++;
      }
    }

    // Build duplicate-detection indices across ALL existing offices
    const existingCodes = new Set(existingOffices.map((o) => o.officeCode.toUpperCase()));
    const existingNameKeys = new Set(
      existingOffices.map((o) => `${o.districtId}::${o.talukId}::${normalizeKey(o.nameEn)}`)
    );

    let existingRecordsMatched = 0;
    let newOfficesInserted = 0;
    let duplicatesPrevented = 0;
    const skippedUnresolvedTaluk: string[] = [];

    // 3. Insert missing Karnataka ULBs safely (strictly preserving existing records & preventing duplicates)
    for (const ulb of KARNATAKA_OFFICIAL_ULBS) {
      const dist = districtByName.get(ulb.districtNameEn.toLowerCase());
      if (!dist) {
        skippedUnresolvedTaluk.push(`${ulb.districtNameEn} / ${ulb.talukNameEn}`);
        continue;
      }
      const taluk = talukByDistAndName.get(`${dist.id}::${ulb.talukNameEn.toLowerCase()}`);
      if (!taluk) {
        skippedUnresolvedTaluk.push(`${ulb.districtNameEn} / ${ulb.talukNameEn}`);
        continue;
      }

      const codeKey = ulb.officeCode.toUpperCase();
      const nameKey = `${dist.id}::${taluk.id}::${normalizeKey(ulb.nameEn)}`;

      if (existingCodes.has(codeKey)) {
        existingRecordsMatched++;
        continue;
      }
      if (existingNameKeys.has(nameKey)) {
        duplicatesPrevented++;
        continue;
      }

      const [inserted] = await tx
        .insert(municipalOffices)
        .values({
          districtId: dist.id,
          talukId: taluk.id,
          officeCode: ulb.officeCode,
          nameEn: ulb.nameEn,
          nameKn: ulb.nameKn,
          officeType: ulb.officeType,
          address: ulb.address ?? null,
          contactPhone: ulb.contactPhone ?? null,
          contactEmail: ulb.contactEmail ?? null,
          latitude: ulb.latitude ?? null,
          longitude: ulb.longitude ?? null,
          sourceUrl: ulb.sourceUrl,
          verificationStatus: ulb.verificationStatus,
          verifiedAt: ulb.verificationStatus === 'verified' ? new Date() : null,
          reviewNotes: ulb.reviewNotes ?? null,
          dailyCapacity: ulb.officeType === 'City Corporation' ? 150 : ulb.officeType === 'City Municipal Council (CMC)' ? 120 : 80,
          isDemoData: false,
          isActive: true,
        })
        .returning();

      existingCodes.add(codeKey);
      existingNameKeys.add(nameKey);
      newOfficesInserted++;

      // Seed default schedules and appointment slots for booking workflow continuity
      await tx.insert(officeSchedules).values(
        [0, 1, 2, 3, 4, 5, 6].map((day) => ({
          officeId: inserted.id,
          dayOfWeek: day,
          openTime: '10:00',
          closeTime: '17:30',
          isWeeklyHoliday: day === 0,
        }))
      );

      await tx.insert(appointmentSlots).values([
        { officeId: inserted.id, slotLabel: '10:00 AM - 11:00 AM', startTime: '10:00', endTime: '11:00', maxCapacity: 20 },
        { officeId: inserted.id, slotLabel: '11:00 AM - 12:00 PM', startTime: '11:00', endTime: '12:00', maxCapacity: 20 },
        { officeId: inserted.id, slotLabel: '02:00 PM - 03:00 PM', startTime: '14:00', endTime: '15:00', maxCapacity: 20 },
        { officeId: inserted.id, slotLabel: '03:00 PM - 04:00 PM', startTime: '15:00', endTime: '16:00', maxCapacity: 20 },
      ]);
    }

    const finalOffices = await tx.select().from(municipalOffices);
    return {
      taluksAdded,
      existingOfficesMetadataUpdated,
      demoOfficesSafeguarded,
      existingRecordsMatched,
      newOfficesInserted,
      duplicatesPrevented,
      skippedUnresolvedTaluk,
      totalOfficesInDb: finalOffices.length,
    };
  });
}

// Direct CLI execution support
if (process.argv[1]?.endsWith('syncKarnatakaUlbs.ts')) {
  syncKarnatakaUlbsTransactional()
    .then((summary) => {
      console.log('=== KARNATAKA ULB SYNC COMPLETE ===');
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('Sync failed (transaction rolled back):', err);
      process.exit(1);
    });
}
