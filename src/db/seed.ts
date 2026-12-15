import crypto from 'crypto';
import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appointmentSlots,
  departments,
  districts,
  iotDevices,
  municipalOffices,
  officeHolidays,
  officeSchedules,
  roles,
  serviceDocuments,
  services,
  systemSettings,
  taluks,
} from './schema.ts';
import {
  DEFAULT_SLOTS_SEED,
  DEMO_MUNICIPAL_OFFICES,
  DEPARTMENTS_SEED,
  KARNATAKA_DISTRICTS,
  SERVICES_SEED,
  STATEWIDE_HOLIDAYS_SEED,
} from './karnatakaData.ts';

let seedPromise: Promise<void> | null = null;
let seeded = false;

export function ensureReferenceDataSeeded(): Promise<void> {
  if (seeded) return Promise.resolve();
  if (!seedPromise) {
    seedPromise = runReferenceSeed()
      .then(() => {
        seeded = true;
      })
      .catch((err) => {
        seedPromise = null;
        console.error('Reference data seed failed:', err);
        throw new Error('Failed to initialize portal reference data.', { cause: err });
      });
  }
  return seedPromise;
}

async function runReferenceSeed() {
  // 1. Roles
  const roleSeeds = [
    { name: 'admin', description: 'State & Municipal Corporation System Administrator' },
    { name: 'citizen', description: 'Karnataka Registered Citizen Portal User' },
    { name: 'employee', description: 'Municipal Corporation Counter & Verification Officer' },
  ];
  for (const r of roleSeeds) {
    await db
      .insert(roles)
      .values(r)
      .onConflictDoNothing({ target: roles.name });
  }

  // 2. Check if districts already populated
  const [{ value: distCount }] = await db.select({ value: count() }).from(districts);
  if (Number(distCount) === 0) {
    for (const d of KARNATAKA_DISTRICTS) {
      const [insertedDist] = await db
        .insert(districts)
        .values({
          lgdCode: d.lgdCode,
          nameEn: d.nameEn,
          nameKn: d.nameKn,
          division: d.division,
          latitude: d.latitude,
          longitude: d.longitude,
        })
        .onConflictDoNothing({ target: districts.lgdCode })
        .returning();

      const distRow =
        insertedDist ||
        (await db.select().from(districts).where(eq(districts.lgdCode, d.lgdCode)))[0];

      if (distRow) {
        for (const t of d.taluks) {
          await db
            .insert(taluks)
            .values({
              districtId: distRow.id,
              lgdCode: t.lgdCode,
              nameEn: t.nameEn,
              nameKn: t.nameKn,
            })
            .onConflictDoNothing({ target: taluks.lgdCode });
        }
      }
    }
  }

  // 3. Departments
  const [{ value: deptCount }] = await db.select({ value: count() }).from(departments);
  if (Number(deptCount) === 0) {
    for (const dept of DEPARTMENTS_SEED) {
      await db
        .insert(departments)
        .values(dept)
        .onConflictDoNothing({ target: departments.code });
    }
  }

  // 4. Services & Service Documents
  const [{ value: svcCount }] = await db.select({ value: count() }).from(services);
  if (Number(svcCount) === 0) {
    const allDepts = await db.select().from(departments);
    const deptByCode = new Map(allDepts.map((d) => [d.code, d.id]));

    for (const s of SERVICES_SEED) {
      const deptId = deptByCode.get(s.departmentCode);
      if (!deptId) continue;

      const [insertedSvc] = await db
        .insert(services)
        .values({
          departmentId: deptId,
          code: s.code,
          nameEn: s.nameEn,
          nameKn: s.nameKn,
          descriptionEn: s.descriptionEn,
          descriptionKn: s.descriptionKn,
          feeInr: s.feeInr,
          feeNote: 'DEMO DATA — Verify official municipal fee schedule before payment',
          estimatedMinutes: s.estimatedMinutes,
          priorityAllowed: s.priorityAllowed,
          isActive: true,
          isDemoData: true,
        })
        .onConflictDoNothing({ target: services.code })
        .returning();

      if (insertedSvc) {
        for (const doc of s.documents) {
          await db.insert(serviceDocuments).values({
            serviceId: insertedSvc.id,
            documentNameEn: doc.en,
            documentNameKn: doc.kn,
            isMandatory: doc.mandatory,
          });
        }
      }
    }
  }

  // 5. Demo Municipal Offices + Schedules + Slots + Simulated ESP32 Devices
  const [{ value: officeCount }] = await db.select({ value: count() }).from(municipalOffices);
  if (Number(officeCount) === 0) {
    const allDists = await db.select().from(districts);
    const allTaluks = await db.select().from(taluks);
    const distByName = new Map(allDists.map((d) => [d.nameEn, d.id]));

    for (const o of DEMO_MUNICIPAL_OFFICES) {
      const distId = distByName.get(o.districtName);
      if (!distId) continue;
      const talukRow = allTaluks.find(
        (t) => t.districtId === distId && t.nameEn === o.talukName
      ) || allTaluks.find((t) => t.districtId === distId);
      if (!talukRow) continue;

      const [insertedOffice] = await db
        .insert(municipalOffices)
        .values({
          districtId: distId,
          talukId: talukRow.id,
          officeCode: o.officeCode,
          nameEn: o.nameEn,
          nameKn: o.nameKn,
          officeType: o.officeType,
          address: o.address,
          contactPhone: o.contactPhone,
          contactEmail: o.contactEmail,
          latitude: o.latitude,
          longitude: o.longitude,
          dailyCapacity: o.dailyCapacity,
          isDemoData: true,
          isActive: true,
        })
        .onConflictDoNothing({ target: municipalOffices.officeCode })
        .returning();

      if (insertedOffice) {
        // Weekly schedule (Sun = 0 holiday, Mon-Sat open 10:00 - 17:30)
        for (let day = 0; day <= 6; day++) {
          await db
            .insert(officeSchedules)
            .values({
              officeId: insertedOffice.id,
              dayOfWeek: day,
              openTime: '10:00',
              closeTime: '17:30',
              isWeeklyHoliday: day === 0,
            })
            .onConflictDoNothing();
        }

        // Default appointment slots
        for (const slot of DEFAULT_SLOTS_SEED) {
          await db.insert(appointmentSlots).values({
            officeId: insertedOffice.id,
            slotLabel: slot.label,
            startTime: slot.startTime,
            endTime: slot.endTime,
            maxCapacity: slot.maxCapacity,
            isActive: true,
          });
        }

        // Default simulated ESP32 IoT display device per office
        const deviceCode = `ESP32-${o.officeCode}`;
        const keyHash = crypto
          .createHash('sha256')
          .update(`sim-key-${deviceCode}`)
          .digest('hex');

        await db
          .insert(iotDevices)
          .values({
            deviceCode,
            officeId: insertedOffice.id,
            name: `${o.districtName} Main Hall OLED & Speaker Unit`,
            apiKeyHash: keyHash,
            mode: 'simulation',
            status: 'simulated',
            lastTokenDisplayed: '---',
            lastCounterDisplayed: 'Ready',
            firmwareVersion: '1.2.0-esp32',
            lastHeartbeatAt: new Date(),
          })
          .onConflictDoNothing({ target: iotDevices.deviceCode });
      }
    }
  }

  // 6. Statewide holidays
  const [{ value: holCount }] = await db.select({ value: count() }).from(officeHolidays);
  if (Number(holCount) === 0) {
    for (const h of STATEWIDE_HOLIDAYS_SEED) {
      await db.insert(officeHolidays).values({
        officeId: null,
        holidayDate: h.date,
        title: h.title,
        isStatewide: true,
      });
    }
  }

  // 7. System Settings
  const defaultSettings = [
    {
      key: 'priority_reward_threshold',
      value: '50',
      description: 'Minimum verified citizen reward points required for municipal rule-based queue priority.',
    },
    {
      key: 'default_complaint_reward_points',
      value: '25',
      description: 'Default reward points granted upon authorized employee verification of a valid civic complaint.',
    },
    {
      key: 'reminder_hours_before',
      value: '24',
      description: 'Hours before scheduled appointment date when automatic SMS/Email reminders are dispatched.',
    },
    {
      key: 'enforce_holiday_booking_block',
      value: 'true',
      description: 'Block appointment token bookings on weekly holidays and official Karnataka municipal holidays.',
    },
    {
      key: 'dataset_attribution',
      value:
        'Districts & Taluks sourced from Local Government Directory (LGD), Ministry of Panchayati Raj, GoI & Revenue Dept, GoK (Updated 2026-01-15). Municipal offices and fees marked DEMO DATA.',
      description: 'Authoritative source attribution for Karnataka geographic reference records.',
    },
  ];

  for (const s of defaultSettings) {
    await db
      .insert(systemSettings)
      .values(s)
      .onConflictDoNothing({ target: systemSettings.key });
  }
}
