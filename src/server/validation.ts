import type { Router } from 'express';

const POSITIVE_INT_REGEX = /^\d+$/;

export function parsePositiveInt(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!POSITIVE_INT_REGEX.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function parseOptionalPositiveInt(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  return parsePositiveInt(raw);
}

export function parseClampedInt(raw: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw.trim()) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

/**
 * Registers Express router.param validators for integer route IDs so malformed
 * non-numeric path parameters return clean HTTP 400 responses instead of PostgreSQL 500 errors.
 */
export function attachIntParamValidators(
  router: Router,
  paramNames: string[] = ['id', 'tokenId', 'docId', 'userId', 'officeId', 'departmentId', 'citizenId']
): void {
  for (const name of paramNames) {
    router.param(name, (_req, res, next, value) => {
      if (parsePositiveInt(value) === null) {
        return res.status(400).json({ error: `Invalid ${name} parameter. A positive integer ID is required.` });
      }
      next();
    });
  }
}
