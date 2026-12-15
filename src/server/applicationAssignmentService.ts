import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  applications,
  departments,
  employeeDepartments,
  employeeProfiles,
  services,
} from '../db/schema.ts';

export const ELIGIBLE_APPLICATION_STATUSES = [
  'submitted',
  'under_review',
  'missing_documents',
] as const;

export const COMPLETED_APPLICATION_STATUSES = [
  'approved',
  'rejected',
  'completed',
] as const;

export function isEligibleApplicationStatus(status: string): boolean {
  return (ELIGIBLE_APPLICATION_STATUSES as readonly string[]).includes(status);
}

export function isCompletedApplicationStatus(status: string): boolean {
  return (COMPLETED_APPLICATION_STATUSES as readonly string[]).includes(status);
}

export interface AssignedDepartmentSummary {
  departmentId: number;
  code: string;
  nameEn: string;
  nameKn: string;
  isPrimary: boolean;
}

export interface OfficerCategoryLoad {
  serviceId: number;
  departmentId: number;
  serviceNameEn: string;
  total: number;
  active: number;
  completed: number;
}

export interface OfficerDepartmentLoad {
  departmentId: number;
  departmentCode: string;
  departmentNameEn: string;
  departmentNameKn: string;
  isPrimary: boolean;
  totalAssigned: number;
  pendingCount: number;
  inProgressCount: number;
  completedCount: number;
  activeWorkload: number;
  categoryBreakdown: OfficerCategoryLoad[];
}

export interface OfficerWorkloadMetrics {
  totalAssigned: number;
  pendingCount: number;
  inProgressCount: number;
  completedCount: number;
  activeWorkload: number;
  workloadLimit: number;
  remainingCapacity: number;
  utilizationPct: number;
  isOverCapacity: boolean;
  categoryBreakdown: OfficerCategoryLoad[];
  departmentBreakdown: OfficerDepartmentLoad[];
}

export interface MinimalAssignedApplicationRow {
  id: number;
  assignedEmployeeId: number | null;
  status: string;
  serviceId: number;
  serviceNameEn: string;
  departmentId: number;
  departmentCode: string;
  departmentNameEn: string;
  departmentNameKn: string;
}

export function computeOfficerWorkloadFromRows(
  employeeUserId: number,
  workloadLimit: number,
  assignedApps: MinimalAssignedApplicationRow[],
  assignedDepartments: AssignedDepartmentSummary[] = []
): OfficerWorkloadMetrics {
  const safeLimit = Math.max(1, Number(workloadLimit) || 15);
  const mine = assignedApps.filter((a) => a.assignedEmployeeId === employeeUserId);

  let pendingCount = 0;
  let inProgressCount = 0;
  let completedCount = 0;

  const categoryMap = new Map<number, OfficerCategoryLoad>();
  const deptMap = new Map<
    number,
    {
      departmentId: number;
      departmentCode: string;
      departmentNameEn: string;
      departmentNameKn: string;
      isPrimary: boolean;
      totalAssigned: number;
      pendingCount: number;
      inProgressCount: number;
      completedCount: number;
      activeWorkload: number;
      categories: Map<number, OfficerCategoryLoad>;
    }
  >();

  // Pre-seed every assigned department so 0-application departments still show separate workload rows
  for (const d of assignedDepartments) {
    if (!deptMap.has(d.departmentId)) {
      deptMap.set(d.departmentId, {
        departmentId: d.departmentId,
        departmentCode: d.code,
        departmentNameEn: d.nameEn,
        departmentNameKn: d.nameKn,
        isPrimary: d.isPrimary,
        totalAssigned: 0,
        pendingCount: 0,
        inProgressCount: 0,
        completedCount: 0,
        activeWorkload: 0,
        categories: new Map(),
      });
    }
  }

  for (const app of mine) {
    const isCompleted = isCompletedApplicationStatus(app.status);
    let bucket: 'pending' | 'in_progress' | 'completed';
    if (app.status === 'submitted') {
      pendingCount += 1;
      bucket = 'pending';
    } else if (app.status === 'under_review' || app.status === 'missing_documents') {
      inProgressCount += 1;
      bucket = 'in_progress';
    } else if (isCompleted) {
      completedCount += 1;
      bucket = 'completed';
    } else {
      pendingCount += 1;
      bucket = 'pending';
    }

    const existing = categoryMap.get(app.serviceId) || {
      serviceId: app.serviceId,
      departmentId: app.departmentId,
      serviceNameEn: app.serviceNameEn,
      total: 0,
      active: 0,
      completed: 0,
    };
    existing.total += 1;
    if (isCompleted) {
      existing.completed += 1;
    } else {
      existing.active += 1;
    }
    categoryMap.set(app.serviceId, existing);

    let dEntry = deptMap.get(app.departmentId);
    if (!dEntry) {
      dEntry = {
        departmentId: app.departmentId,
        departmentCode: app.departmentCode,
        departmentNameEn: app.departmentNameEn,
        departmentNameKn: app.departmentNameKn,
        isPrimary: false,
        totalAssigned: 0,
        pendingCount: 0,
        inProgressCount: 0,
        completedCount: 0,
        activeWorkload: 0,
        categories: new Map(),
      };
      deptMap.set(app.departmentId, dEntry);
    }

    dEntry.totalAssigned += 1;
    if (bucket === 'pending') {
      dEntry.pendingCount += 1;
      dEntry.activeWorkload += 1;
    } else if (bucket === 'in_progress') {
      dEntry.inProgressCount += 1;
      dEntry.activeWorkload += 1;
    } else {
      dEntry.completedCount += 1;
    }

    const dCat = dEntry.categories.get(app.serviceId) || {
      serviceId: app.serviceId,
      departmentId: app.departmentId,
      serviceNameEn: app.serviceNameEn,
      total: 0,
      active: 0,
      completed: 0,
    };
    dCat.total += 1;
    if (isCompleted) {
      dCat.completed += 1;
    } else {
      dCat.active += 1;
    }
    dEntry.categories.set(app.serviceId, dCat);
  }

  const activeWorkload = pendingCount + inProgressCount;
  const remainingCapacity = Math.max(0, safeLimit - activeWorkload);
  const utilizationPct = safeLimit > 0 ? Math.min(100, Math.round((activeWorkload / safeLimit) * 100)) : 0;

  const departmentBreakdown: OfficerDepartmentLoad[] = Array.from(deptMap.values())
    .map((d) => ({
      departmentId: d.departmentId,
      departmentCode: d.departmentCode,
      departmentNameEn: d.departmentNameEn,
      departmentNameKn: d.departmentNameKn,
      isPrimary: d.isPrimary,
      totalAssigned: d.totalAssigned,
      pendingCount: d.pendingCount,
      inProgressCount: d.inProgressCount,
      completedCount: d.completedCount,
      activeWorkload: d.activeWorkload,
      categoryBreakdown: Array.from(d.categories.values()).sort(
        (a, b) => b.active - a.active || b.total - a.total
      ),
    }))
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.departmentNameEn.localeCompare(b.departmentNameEn));

  return {
    totalAssigned: mine.length,
    pendingCount,
    inProgressCount,
    completedCount,
    activeWorkload,
    workloadLimit: safeLimit,
    remainingCapacity,
    utilizationPct,
    isOverCapacity: activeWorkload > safeLimit,
    categoryBreakdown: Array.from(categoryMap.values()).sort((a, b) => b.active - a.active || b.total - a.total),
    departmentBreakdown,
  };
}

export async function fetchAssignedApplicationsForOfficers(
  officerUserIds: number[]
): Promise<MinimalAssignedApplicationRow[]> {
  if (officerUserIds.length === 0) return [];
  return db
    .select({
      id: applications.id,
      assignedEmployeeId: applications.assignedEmployeeId,
      status: applications.status,
      serviceId: applications.serviceId,
      serviceNameEn: services.nameEn,
      departmentId: departments.id,
      departmentCode: departments.code,
      departmentNameEn: departments.nameEn,
      departmentNameKn: departments.nameKn,
    })
    .from(applications)
    .innerJoin(services, eq(applications.serviceId, services.id))
    .innerJoin(departments, eq(services.departmentId, departments.id))
    .where(inArray(applications.assignedEmployeeId, officerUserIds));
}

export async function fetchEmployeeDepartmentMap(
  officerUserIds: number[]
): Promise<Map<number, AssignedDepartmentSummary[]>> {
  const result = new Map<number, AssignedDepartmentSummary[]>();
  if (officerUserIds.length === 0) return result;

  const [joinRows, profileRows] = await Promise.all([
    db
      .select({
        employeeUserId: employeeDepartments.employeeUserId,
        departmentId: departments.id,
        code: departments.code,
        nameEn: departments.nameEn,
        nameKn: departments.nameKn,
        isPrimary: employeeDepartments.isPrimary,
      })
      .from(employeeDepartments)
      .innerJoin(departments, eq(employeeDepartments.departmentId, departments.id))
      .where(inArray(employeeDepartments.employeeUserId, officerUserIds))
      .orderBy(asc(departments.nameEn)),
    db
      .select({
        employeeUserId: employeeProfiles.userId,
        departmentId: departments.id,
        code: departments.code,
        nameEn: departments.nameEn,
        nameKn: departments.nameKn,
      })
      .from(employeeProfiles)
      .innerJoin(departments, eq(employeeProfiles.departmentId, departments.id))
      .where(inArray(employeeProfiles.userId, officerUserIds)),
  ]);

  for (const uid of officerUserIds) {
    result.set(uid, []);
  }

  for (const row of joinRows) {
    const list = result.get(row.employeeUserId) || [];
    if (!list.some((d) => d.departmentId === row.departmentId)) {
      list.push({
        departmentId: row.departmentId,
        code: row.code,
        nameEn: row.nameEn,
        nameKn: row.nameKn,
        isPrimary: Boolean(row.isPrimary),
      });
    }
    result.set(row.employeeUserId, list);
  }

  // Backward-compatible fallback: always ensure employee_profiles.departmentId is included
  for (const prof of profileRows) {
    const list = result.get(prof.employeeUserId) || [];
    const existing = list.find((d) => d.departmentId === prof.departmentId);
    if (!existing) {
      list.unshift({
        departmentId: prof.departmentId,
        code: prof.code,
        nameEn: prof.nameEn,
        nameKn: prof.nameKn,
        isPrimary: list.every((d) => !d.isPrimary),
      });
    } else if (list.every((d) => !d.isPrimary)) {
      existing.isPrimary = true;
    }
    list.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.nameEn.localeCompare(b.nameEn));
    result.set(prof.employeeUserId, list);
  }

  return result;
}
