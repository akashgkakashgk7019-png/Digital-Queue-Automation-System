import crypto from 'crypto';
import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminProfiles,
  appointmentSlots,
  departments,
  districts,
  iotDevices,
  municipalOffices,
  officeAnnouncements,
  officeHolidays,
  officeSchedules,
  roles,
  serviceCounters,
  serviceDocuments,
  services,
  systemSettings,
  taluks,
  users,
} from '../db/schema.ts';
import {
  DEFAULT_SLOTS_SEED,
  DEMO_MUNICIPAL_OFFICES,
  DEPARTMENTS_SEED,
  KARNATAKA_DISTRICTS,
  SERVICES_SEED,
  STATEWIDE_HOLIDAYS_SEED,
} from '../db/karnatakaData.ts';
import { syncKarnatakaUlbsTransactional } from './syncKarnatakaUlbs.ts';
import { applyVerifiedKarnatakaOfficeLocations } from './verifyKarnatakaOfficeLocations.ts';

let seedPromise: Promise<void> | null = null;
let seeded = false;

export function ensureDatabaseSeeded(): Promise<void> {
  if (seeded) return Promise.resolve();
  if (!seedPromise) {
    seedPromise = runSeed()
      .then(() => {
        seeded = true;
      })
      .catch((err) => {
        seedPromise = null;
        console.error('Database seeding failed:', err);
        throw err;
      });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  // 1. Seed Roles (3 Official Portal Roles)
  const roleSeeds = [
    { name: 'admin', description: 'Municipal Corporation System Administrator' },
    { name: 'employee', description: 'Municipal Office Counter & Queue Operator' },
    { name: 'citizen', description: 'Registered Citizen of Karnataka' },
  ];
  for (const r of roleSeeds) {
    await db
      .insert(roles)
      .values(r)
      .onConflictDoNothing({ target: roles.name });
  }

  // 2. Seed Karnataka Districts & Taluks (31 Official Districts from LGD)
  for (const d of KARNATAKA_DISTRICTS) {
    const [insertedDistrict] = await db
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

    let districtId = insertedDistrict?.id;
    if (!districtId) {
      const existing = await db
        .select({ id: districts.id })
        .from(districts)
        .where(eq(districts.lgdCode, d.lgdCode))
        .limit(1);
      districtId = existing[0]?.id;
    }

    if (districtId && d.taluks.length > 0) {
      await db
        .insert(taluks)
        .values(
          d.taluks.map((t) => ({
            districtId: districtId!,
            lgdCode: t.lgdCode,
            nameEn: t.nameEn,
            nameKn: t.nameKn,
          }))
        )
        .onConflictDoNothing({ target: taluks.lgdCode });
    }
  }

  // 3. Seed Departments
  for (const dept of DEPARTMENTS_SEED) {
    await db
      .insert(departments)
      .values(dept)
      .onConflictDoNothing({ target: departments.code });
  }

  // 4. Seed Services & Document Checklists
  const [{ value: serviceCount }] = await db.select({ value: count() }).from(services);
  if (Number(serviceCount) === 0) {
    const allDepts = await db.select().from(departments);
    const deptByCode = new Map(allDepts.map((d) => [d.code, d.id]));

    for (const svc of SERVICES_SEED) {
      const departmentId = deptByCode.get(svc.departmentCode);
      if (!departmentId) continue;

      const [insertedSvc] = await db
        .insert(services)
        .values({
          departmentId,
          code: svc.code,
          nameEn: svc.nameEn,
          nameKn: svc.nameKn,
          descriptionEn: svc.descriptionEn,
          descriptionKn: svc.descriptionKn,
          feeInr: svc.feeInr,
          feeNote: 'DEMO DATA — Verify official municipal tariff at counter',
          estimatedMinutes: svc.estimatedMinutes,
          priorityAllowed: svc.priorityAllowed,
          isActive: true,
          isDemoData: true,
        })
        .onConflictDoNothing({ target: services.code })
        .returning();

      if (insertedSvc) {
        await db.insert(serviceDocuments).values(
          svc.documents.map((doc) => ({
            serviceId: insertedSvc.id,
            documentNameEn: doc.en,
            documentNameKn: doc.kn,
            isMandatory: doc.mandatory,
          }))
        );
      }
    }
  }

  // 5. Seed DEMO Municipal Offices, Schedules, Appointment Slots, and IoT Devices
  const [{ value: officeCount }] = await db.select({ value: count() }).from(municipalOffices);
  if (Number(officeCount) === 0) {
    const allDistricts = await db.select().from(districts);
    const allTaluks = await db.select().from(taluks);
    const distByName = new Map(allDistricts.map((d) => [d.nameEn, d.id]));

    for (const off of DEMO_MUNICIPAL_OFFICES) {
      const districtId = distByName.get(off.districtName);
      if (!districtId) continue;
      const matchingTaluk = allTaluks.find(
        (t) => t.districtId === districtId && t.nameEn === off.talukName
      ) || allTaluks.find((t) => t.districtId === districtId);
      if (!matchingTaluk) continue;

      const [insertedOffice] = await db
        .insert(municipalOffices)
        .values({
          districtId,
          talukId: matchingTaluk.id,
          officeCode: off.officeCode,
          nameEn: off.nameEn,
          nameKn: off.nameKn,
          officeType: off.officeType,
          address: off.address,
          contactPhone: off.contactPhone,
          contactEmail: off.contactEmail,
          latitude: off.latitude,
          longitude: off.longitude,
          dailyCapacity: off.dailyCapacity,
          isDemoData: true,
          isActive: true,
        })
        .onConflictDoNothing({ target: municipalOffices.officeCode })
        .returning();

      if (insertedOffice) {
        // 7-day schedules (Sunday weekly holiday, Mon-Sat working 10:00 - 17:30)
        const schedules = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
          officeId: insertedOffice.id,
          dayOfWeek: day,
          openTime: '10:00',
          closeTime: '17:30',
          isWeeklyHoliday: day === 0,
        }));
        await db.insert(officeSchedules).values(schedules).onConflictDoNothing();

        // Standard appointment slots
        await db.insert(appointmentSlots).values(
          DEFAULT_SLOTS_SEED.map((s) => ({
            officeId: insertedOffice.id,
            serviceId: null,
            slotLabel: s.label,
            startTime: s.startTime,
            endTime: s.endTime,
            maxCapacity: s.maxCapacity,
            isActive: true,
          }))
        );
      }
    }
  }

  // 6. Seed Statewide Holidays
  const [{ value: holidayCount }] = await db.select({ value: count() }).from(officeHolidays);
  if (Number(holidayCount) === 0) {
    await db.insert(officeHolidays).values(
      STATEWIDE_HOLIDAYS_SEED.map((h) => ({
        officeId: null,
        holidayDate: h.date,
        title: h.title,
        isStatewide: true,
      }))
    );
  }

  // 7. Seed Default Simulated ESP32 IoT Devices for first 3 offices
  const [{ value: iotCount }] = await db.select({ value: count() }).from(iotDevices);
  if (Number(iotCount) === 0) {
    const firstOffices = await db.select().from(municipalOffices).limit(3);
    for (const office of firstOffices) {
      const deviceCode = `ESP32-${office.officeCode}`;
      const randomKeyHash = crypto.createHash('sha256').update(crypto.randomBytes(32)).digest('hex');
      await db
        .insert(iotDevices)
        .values({
          deviceCode,
          officeId: office.id,
          name: `${office.officeCode} Main Hall OLED & Speaker Unit`,
          apiKeyHash: randomKeyHash,
          mode: 'simulation',
          status: 'simulated',
          lastTokenDisplayed: 'READY',
          lastCounterDisplayed: 'HALL-1',
          lastAnnouncementText: 'Digital Queue System Online',
          firmwareVersion: '1.2.0-esp32',
        })
        .onConflictDoNothing({ target: iotDevices.deviceCode });
    }
  }

  // 8. Seed Default System Settings
  const defaultSettings = [
    {
      key: 'priority_reward_threshold',
      value: '50',
      description: 'Minimum verified civic reward points required to qualify for permitted municipal queue priority',
    },
    {
      key: 'reward_points_per_verified_complaint',
      value: '25',
      description: 'Default reward points awarded when an officer verifies a genuine civic complaint',
    },
    {
      key: 'reminder_lead_hours',
      value: '24',
      description: 'Hours before scheduled appointment date when automatic SMS/Email reminders are dispatched',
    },
    {
      key: 'enforce_holiday_restrictions',
      value: 'true',
      description: 'Automatically block appointment bookings on weekly holidays and declared special holidays',
    },
    {
      key: 'dataset_source_attribution',
      value: 'Local Government Directory (LGD), Ministry of Panchayati Raj, Govt. of India & Revenue Dept., Govt. of Karnataka (Updated 2026-01-15)',
      description: 'Official attribution for Karnataka districts and taluks dataset',
    },
    {
      key: 'max_reschedules_per_appointment',
      value: '2',
      description: 'Maximum number of times a citizen may reschedule an upcoming appointment',
    },
    {
      key: 'min_cancel_hours_before',
      value: '2',
      description: 'Minimum hours prior to appointment slot when self-service cancellation is allowed',
    },
    {
      key: 'complaint_sla_hours',
      value: '72',
      description: 'Default resolution SLA deadline in hours before a civic complaint escalates to administrators',
    },
    {
      key: 'kiosk_walkin_daily_limit',
      value: '40',
      description: 'Maximum daily self-service kiosk walk-in tokens permitted per municipal office',
    },
    {
      key: 'document_retention_days',
      value: '365',
      description: 'Default retention period in days for verified municipal service documents',
    },
  ];
  for (const s of defaultSettings) {
    await db
      .insert(systemSettings)
      .values(s)
      .onConflictDoNothing({ target: systemSettings.key });
  }

  // 9. Seed Default Service Counters for Offices (idempotent)
  const [{ value: counterCount }] = await db.select({ value: count() }).from(serviceCounters);
  if (Number(counterCount) === 0) {
    const allOffices = await db.select().from(municipalOffices);
    const allDepts = await db.select().from(departments);
    if (allOffices.length > 0 && allDepts.length > 0) {
      for (const office of allOffices.slice(0, 5)) {
        for (let idx = 0; idx < Math.min(3, allDepts.length); idx++) {
          const dept = allDepts[idx];
          const num = idx + 1;
          await db
            .insert(serviceCounters)
            .values({
              counterCode: `${office.officeCode}-C${num}`,
              officeId: office.id,
              departmentId: dept.id,
              counterNumber: `Counter ${num}`,
              status: 'active',
              isAvailable: true,
              completedCount: 0,
            })
            .onConflictDoNothing({ target: serviceCounters.counterCode });
        }
      }
    }
  }

  // 10. Seed Default Bilingual Office Display Announcement (idempotent)
  const [{ value: annCount }] = await db.select({ value: count() }).from(officeAnnouncements);
  if (Number(annCount) === 0) {
    await db.insert(officeAnnouncements).values({
      officeId: null,
      title: 'Citizen Service Notice',
      messageEn: 'Please keep your original documents and QR token receipt ready before proceeding to your called counter. Senior citizens and persons with disabilities may request official counter priority.',
      messageKn: 'ನಿಮ್ಮ ಟೋಕನ್ ಕರೆಯಲ್ಪಟ್ಟ ಕೌಂಟರ್‌ಗೆ ಹೋಗುವ ಮೊದಲು ಮೂಲ ದಾಖಲೆಗಳು ಮತ್ತು QR ಟೋಕನ್ ರಶೀದಿಯನ್ನು ಸಿದ್ಧವಾಗಿಟ್ಟುಕೊಳ್ಳಿ. ಹಿರಿಯ ನಾಗರಿಕರು ಮತ್ತು ದಿವ್ಯಾಂಗರಿಗೆ ಅಧಿಕೃತ ಆದ್ಯತೆ ಲಭ್ಯವಿದೆ.',
      priority: 'normal',
      isActive: true,
    });
  }

  // 11. Backfill approved admin_profiles for existing admin accounts lacking a profile (idempotent)
  const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
  if (adminRole) {
    const adminUsers = await db.select().from(users).where(eq(users.roleId, adminRole.id));
    const existingProfiles = await db.select().from(adminProfiles);
    const profiledIds = new Set(existingProfiles.map((p) => p.userId));
    const [firstOffice] = await db.select().from(municipalOffices).limit(1);
    let seq = existingProfiles.length + 1;
    for (const u of adminUsers) {
      if (!profiledIds.has(u.id)) {
        const adminCode = `KA-ADM-${String(seq).padStart(4, '0')}`;
        seq++;
        await db
          .insert(adminProfiles)
          .values({
            userId: u.id,
            adminCode,
            officeId: firstOffice?.id ?? null,
            departmentId: null,
            isSuperAdmin: false,
            approvalStatus: 'approved',
            approvedAt: new Date(),
          })
          .onConflictDoNothing({ target: adminProfiles.userId });
      }
    }
  }

  await syncKarnatakaUlbsTransactional();
  await applyVerifiedKarnatakaOfficeLocations();
}
