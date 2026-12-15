import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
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
} from '../db/schema.ts';
import {
  DEFAULT_SLOTS_SEED,
  DEMO_MUNICIPAL_OFFICES,
  DEPARTMENTS_SEED,
  KARNATAKA_DISTRICTS,
  SERVICES_SEED,
  STATEWIDE_HOLIDAYS_SEED,
} from '../db/karnatakaData.ts';

let seedPromise: Promise<void> | null = null;
let seeded = false;

export async function ensureBaseDataSeeded(): Promise<void> {
  if (seeded) return;
  if (seedPromise) return seedPromise;

  seedPromise = runSeed().finally(() => {
    seedPromise = null;
  });

  await seedPromise;
}

async function runSeed(): Promise<void> {
  try {
    // 1. Seed roles
    const existingRoles = await db.select().from(roles);
    if (existingRoles.length < 3) {
      await db
        .insert(roles)
        .values([
          { name: 'admin', description: 'Municipal Corporation System Administrator' },
          { name: 'citizen', description: 'Karnataka Municipal Services Citizen' },
          { name: 'employee', description: 'Municipal Office Counter & Verification Officer' },
        ])
        .onConflictDoNothing();
    }

    // 2. Seed 31 Karnataka districts & official taluks
    const existingDistricts = await db.select().from(districts);
    const districtMap = new Map<string, number>();

    if (existingDistricts.length === 0) {
      for (const dist of KARNATAKA_DISTRICTS) {
        const [insertedDist] = await db
          .insert(districts)
          .values({
            lgdCode: dist.lgdCode,
            nameEn: dist.nameEn,
            nameKn: dist.nameKn,
            division: dist.division,
            latitude: dist.latitude,
            longitude: dist.longitude,
          })
          .onConflictDoNothing()
          .returning();

        const districtId =
          insertedDist?.id ??
          (await db.select().from(districts).where(eq(districts.lgdCode, dist.lgdCode)))[0]?.id;

        if (districtId) {
          districtMap.set(dist.nameEn, districtId);
          for (const t of dist.taluks) {
            await db
              .insert(taluks)
              .values({
                districtId,
                lgdCode: t.lgdCode,
                nameEn: t.nameEn,
                nameKn: t.nameKn,
              })
              .onConflictDoNothing();
          }
        }
      }
    } else {
      for (const d of existingDistricts) {
        districtMap.set(d.nameEn, d.id);
      }
    }

    // 3. Seed Departments
    const existingDepts = await db.select().from(departments);
    const deptMap = new Map<string, number>();
    if (existingDepts.length === 0) {
      for (const dept of DEPARTMENTS_SEED) {
        const [inserted] = await db
          .insert(departments)
          .values({
            code: dept.code,
            nameEn: dept.nameEn,
            nameKn: dept.nameKn,
            description: dept.description,
            isActive: true,
          })
          .onConflictDoNothing()
          .returning();
        if (inserted) deptMap.set(dept.code, inserted.id);
      }
    } else {
      for (const d of existingDepts) deptMap.set(d.code, d.id);
    }

    // 4. Seed Services & Document Checklists
    const existingServices = await db.select().from(services);
    if (existingServices.length === 0) {
      for (const svc of SERVICES_SEED) {
        const departmentId = deptMap.get(svc.departmentCode);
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
            feeNote: 'DEMO DATA — Verify official tariff with respective municipal corporation',
            estimatedMinutes: svc.estimatedMinutes,
            priorityAllowed: svc.priorityAllowed,
            isActive: true,
            isDemoData: true,
          })
          .onConflictDoNothing()
          .returning();

        if (insertedSvc) {
          for (const doc of svc.documents) {
            await db.insert(serviceDocuments).values({
              serviceId: insertedSvc.id,
              documentNameEn: doc.en,
              documentNameKn: doc.kn,
              isMandatory: doc.mandatory,
              notes: doc.mandatory ? 'Mandatory original + photocopy for counter verification' : 'Conditional document',
            });
          }
        }
      }
    }

    // 5. Seed DEMO Municipal Offices, Schedules, Slots, Holidays, and Simulated ESP32 IoT devices
    const existingOffices = await db.select().from(municipalOffices);
    if (existingOffices.length === 0) {
      const allTaluks = await db.select().from(taluks);
      const createdOfficeIds: { id: number; code: string; nameEn: string }[] = [];

      for (const office of DEMO_MUNICIPAL_OFFICES) {
        const districtId = districtMap.get(office.districtName);
        if (!districtId) continue;
        const matchedTaluk = allTaluks.find(
          (t) => t.districtId === districtId && t.nameEn.toLowerCase() === office.talukName.toLowerCase()
        );
        const talukId = matchedTaluk?.id ?? allTaluks.find((t) => t.districtId === districtId)?.id;
        if (!talukId) continue;

        const [insertedOffice] = await db
          .insert(municipalOffices)
          .values({
            districtId,
            talukId,
            officeCode: office.officeCode,
            nameEn: office.nameEn,
            nameKn: office.nameKn,
            officeType: office.officeType,
            address: office.address,
            contactPhone: office.contactPhone,
            contactEmail: office.contactEmail,
            latitude: office.latitude,
            longitude: office.longitude,
            dailyCapacity: office.dailyCapacity,
            isDemoData: true,
            isActive: true,
          })
          .onConflictDoNothing()
          .returning();

        if (insertedOffice) {
          createdOfficeIds.push({
            id: insertedOffice.id,
            code: insertedOffice.officeCode,
            nameEn: insertedOffice.nameEn,
          });

          // Mon-Sat open, Sun weekly holiday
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

          // Appointment slots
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
        }
      }

      // Statewide holidays
      for (const h of STATEWIDE_HOLIDAYS_SEED) {
        await db.insert(officeHolidays).values({
          officeId: null,
          holidayDate: h.date,
          title: h.title,
          isStatewide: true,
        });
      }

      // Simulated ESP32 IoT devices for first 4 demo municipal offices
      const birthDeptId = deptMap.get('BIRTH_DEATH') ?? null;
      for (const off of createdOfficeIds.slice(0, 4)) {
        const deviceCode = `ESP32-${off.code}`;
        const keyHash = crypto.createHash('sha256').update(`sim-${deviceCode}`).digest('hex');
        await db
          .insert(iotDevices)
          .values({
            deviceCode,
            officeId: off.id,
            departmentId: birthDeptId,
            name: `${off.nameEn.replace(' (DEMO DATA)', '')} Waiting Hall OLED`,
            apiKeyHash: keyHash,
            mode: 'simulation',
            status: 'simulated',
            lastTokenDisplayed: 'READY',
            lastCounterDisplayed: 'Counter 1',
            lastAnnouncementText: 'Digital Queue Display Ready',
            lastHeartbeatAt: new Date(),
            firmwareVersion: '1.2.0-esp32',
          })
          .onConflictDoNothing();
      }
    }

    // 6. Seed default system_settings
    const defaults = [
      {
        key: 'priority_reward_threshold',
        value: '50',
        description: 'Minimum verified civic reward points required to qualify for permitted service priority.',
      },
      {
        key: 'reward_points_per_complaint',
        value: '25',
        description: 'Default reward points awarded per verified civic issue report.',
      },
      {
        key: 'reminder_hours_before',
        value: '24',
        description: 'Automatic SMS/Email appointment reminder lead time in hours (1 day prior).',
      },
      {
        key: 'enforce_holiday_blocks',
        value: 'true',
        description: 'Prevent citizens from booking appointments on weekly or special municipal holidays.',
      },
      {
        key: 'dataset_source',
        value: 'Local Government Directory (LGD), Ministry of Panchayati Raj & Revenue Department, Government of Karnataka',
        description: 'Authoritative public source for Karnataka districts and taluks.',
      },
      {
        key: 'dataset_last_updated',
        value: '2026-01-15',
        description: 'Last verified update date of the Karnataka LGD dataset.',
      },
    ];

    for (const item of defaults) {
      await db.insert(systemSettings).values(item).onConflictDoNothing();
    }

    seeded = true;
  } catch (error) {
    console.error('Base seed failed:', error);
    throw new Error('Failed to initialize portal reference data.', { cause: error });
  }
}
