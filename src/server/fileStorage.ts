import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  citizenRegistrationDocuments,
  complaintImages,
  storedFileBlobs,
  uploadedDocuments,
} from '../db/schema.ts';
import { resolveSafeUploadPath } from './upload.ts';

export type StoredFileCategory = 'documents' | 'complaints';

export interface StoredFileContent {
  buffer: Buffer;
  mimeType: string;
  sizeBytes: number;
  sha256: string | null;
  source: 'database' | 'disk_migrated';
}

type DbOrTx = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

function inferMimeFromFilename(filename: string, fallback = 'application/octet-stream'): string {
  const ext = path.extname(filename).toLowerCase();
  return EXT_TO_MIME[ext] || fallback;
}

/**
 * Persists an uploaded file's binary bytes into Cloud SQL PostgreSQL (`stored_file_blobs`)
 * so that uploaded citizen documents, registration photos, and complaint photographs
 * survive container restarts, scaling, and redeployments.
 */
export async function persistUploadedFileToDb(
  params: {
    filePath: string;
    storedPath: string;
    category: StoredFileCategory;
    mimeType: string;
    sha256?: string | null;
  },
  executor: DbOrTx = db
): Promise<{ sizeBytes: number; sha256: string }> {
  const buffer = await fs.promises.readFile(params.filePath);
  const sha256 = params.sha256 || crypto.createHash('sha256').update(buffer).digest('hex');
  const filename = path.basename(params.storedPath);

  await executor
    .insert(storedFileBlobs)
    .values({
      storedPath: params.storedPath,
      category: params.category,
      filename,
      mimeType: params.mimeType || inferMimeFromFilename(filename),
      sizeBytes: buffer.length,
      sha256,
      fileData: buffer,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: storedFileBlobs.storedPath,
      set: {
        category: params.category,
        filename,
        mimeType: params.mimeType || inferMimeFromFilename(filename),
        sizeBytes: buffer.length,
        sha256,
        fileData: buffer,
        updatedAt: new Date(),
      },
    });

  return { sizeBytes: buffer.length, sha256 };
}

/**
 * Retrieves a stored file's binary content:
 * 1. Checks persistent Cloud SQL `stored_file_blobs` first (authoritative across deployments).
 * 2. Falls back to the container's local `uploads/` directory; if found on disk, automatically
 *    migrates the real file into Cloud SQL `stored_file_blobs` for future persistence.
 * 3. Returns null if the file is permanently missing from both database and disk (never creates fake/empty files).
 */
export async function readStoredFile(params: {
  category: StoredFileCategory;
  filename: string;
  storedPath?: string;
  fallbackMimeType?: string;
}): Promise<StoredFileContent | null> {
  const safeBaseName = path.basename(params.filename || '');
  if (!safeBaseName) return null;
  const canonicalPath = params.storedPath || `/api/uploads/${params.category}/${safeBaseName}`;

  const [blobRow] = await db
    .select()
    .from(storedFileBlobs)
    .where(eq(storedFileBlobs.storedPath, canonicalPath))
    .limit(1);

  if (blobRow && blobRow.fileData && blobRow.fileData.length > 0) {
    const buf = Buffer.isBuffer(blobRow.fileData) ? blobRow.fileData : Buffer.from(blobRow.fileData);
    return {
      buffer: buf,
      mimeType: blobRow.mimeType || params.fallbackMimeType || inferMimeFromFilename(safeBaseName),
      sizeBytes: buf.length,
      sha256: blobRow.sha256 ?? null,
      source: 'database',
    };
  }

  // Fallback to local filesystem (and auto-migrate into PostgreSQL if present)
  const safePath = resolveSafeUploadPath(params.category, safeBaseName);
  if (safePath && fs.existsSync(safePath)) {
    const stat = await fs.promises.stat(safePath);
    if (stat.isFile() && stat.size > 0) {
      const buf = await fs.promises.readFile(safePath);
      const mimeType = params.fallbackMimeType || inferMimeFromFilename(safeBaseName);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

      // Best-effort migrate real file into persistent Cloud SQL storage
      try {
        await db
          .insert(storedFileBlobs)
          .values({
            storedPath: canonicalPath,
            category: params.category,
            filename: safeBaseName,
            mimeType,
            sizeBytes: buf.length,
            sha256,
            fileData: buf,
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      } catch (err) {
        console.warn('Auto-backfill of disk file to Cloud SQL skipped:', err);
      }

      return {
        buffer: buf,
        mimeType,
        sizeBytes: buf.length,
        sha256,
        source: 'disk_migrated',
      };
    }
  }

  return null;
}

/**
 * Checks availability of a batch of stored paths in Cloud SQL `stored_file_blobs` and local disk.
 * Returns a Set of `storedPath` strings whose real binary file is available for preview/download.
 */
export async function getAvailableStoredPaths(
  items: Array<{ storedPath: string; category: StoredFileCategory }>
): Promise<Set<string>> {
  const available = new Set<string>();
  const uniquePaths = Array.from(new Set(items.map((i) => i.storedPath).filter(Boolean)));
  if (uniquePaths.length === 0) return available;

  const dbRows = await db
    .select({ storedPath: storedFileBlobs.storedPath })
    .from(storedFileBlobs)
    .where(inArray(storedFileBlobs.storedPath, uniquePaths));

  for (const row of dbRows) {
    available.add(row.storedPath);
  }

  // Also check local disk for any path not yet migrated
  for (const item of items) {
    if (!item.storedPath || available.has(item.storedPath)) continue;
    const filename = item.storedPath.split('/').pop() || '';
    const safePath = resolveSafeUploadPath(item.category, filename);
    if (safePath && fs.existsSync(safePath)) {
      try {
        const stat = fs.statSync(safePath);
        if (stat.isFile() && stat.size > 0) {
          available.add(item.storedPath);
        }
      } catch {
        // ignore stat errors
      }
    }
  }

  return available;
}

/**
 * Deletes a binary blob from persistent storage ONLY when an authorized user explicitly removes
 * a draft/unlinked registration photo or soft-deleted document.
 */
export async function deleteStoredFileBlob(storedPath: string | null | undefined, executor: DbOrTx = db): Promise<void> {
  if (!storedPath) return;
  try {
    await executor.delete(storedFileBlobs).where(eq(storedFileBlobs.storedPath, storedPath));
  } catch (err) {
    console.warn('Unable to delete stored file blob:', err);
  }
}

/**
 * Non-destructive migration helper: copies any real existing files currently on local disk
 * that match active database references into persistent Cloud SQL `stored_file_blobs`.
 * Never deletes DB records, never modifies existing disk files, and never creates fake files.
 */
export async function backfillExistingDiskFilesToDb(): Promise<{
  checkedDocuments: number;
  migratedDocuments: number;
  checkedRegDocs: number;
  migratedRegDocs: number;
  checkedComplaints: number;
  migratedComplaints: number;
}> {
  let migratedDocuments = 0;
  let migratedRegDocs = 0;
  let migratedComplaints = 0;

  const [docs, regDocs, compImgs] = await Promise.all([
    db
      .select({
        id: uploadedDocuments.id,
        storedPath: uploadedDocuments.storedPath,
        mimeType: uploadedDocuments.mimeType,
        fileSha256: uploadedDocuments.fileSha256,
      })
      .from(uploadedDocuments)
      .where(eq(uploadedDocuments.isDeleted, false)),
    db
      .select({
        id: citizenRegistrationDocuments.id,
        storedPath: citizenRegistrationDocuments.storedPath,
        mimeType: citizenRegistrationDocuments.mimeType,
        fileSha256: citizenRegistrationDocuments.fileSha256,
      })
      .from(citizenRegistrationDocuments)
      .where(eq(citizenRegistrationDocuments.isDeleted, false)),
    db
      .select({
        id: complaintImages.id,
        storedPath: complaintImages.storedPath,
        mimeType: complaintImages.mimeType,
      })
      .from(complaintImages),
  ]);

  const existingBlobs = new Set(
    (await db.select({ storedPath: storedFileBlobs.storedPath }).from(storedFileBlobs)).map((r) => r.storedPath)
  );

  for (const d of docs) {
    if (existingBlobs.has(d.storedPath)) continue;
    const filename = d.storedPath.split('/').pop() || '';
    const safePath = resolveSafeUploadPath('documents', filename);
    if (safePath && fs.existsSync(safePath) && fs.statSync(safePath).size > 0) {
      await persistUploadedFileToDb({
        filePath: safePath,
        storedPath: d.storedPath,
        category: 'documents',
        mimeType: d.mimeType,
        sha256: d.fileSha256,
      });
      existingBlobs.add(d.storedPath);
      migratedDocuments++;
    }
  }

  for (const r of regDocs) {
    if (existingBlobs.has(r.storedPath)) continue;
    const filename = r.storedPath.split('/').pop() || '';
    const safePath = resolveSafeUploadPath('documents', filename);
    if (safePath && fs.existsSync(safePath) && fs.statSync(safePath).size > 0) {
      await persistUploadedFileToDb({
        filePath: safePath,
        storedPath: r.storedPath,
        category: 'documents',
        mimeType: r.mimeType,
        sha256: r.fileSha256,
      });
      existingBlobs.add(r.storedPath);
      migratedRegDocs++;
    }
  }

  for (const c of compImgs) {
    if (existingBlobs.has(c.storedPath)) continue;
    const filename = c.storedPath.split('/').pop() || '';
    const safePath = resolveSafeUploadPath('complaints', filename);
    if (safePath && fs.existsSync(safePath) && fs.statSync(safePath).size > 0) {
      await persistUploadedFileToDb({
        filePath: safePath,
        storedPath: c.storedPath,
        category: 'complaints',
        mimeType: c.mimeType,
      });
      existingBlobs.add(c.storedPath);
      migratedComplaints++;
    }
  }

  return {
    checkedDocuments: docs.length,
    migratedDocuments,
    checkedRegDocs: regDocs.length,
    migratedRegDocs,
    checkedComplaints: compImgs.length,
    migratedComplaints,
  };
}
