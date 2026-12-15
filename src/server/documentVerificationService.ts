import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { citizenRegistrationDocuments, uploadedDocuments } from '../db/schema';
import { UPLOADS_ROOT } from './upload';

export const DUPLICATE_UPLOAD_ERROR =
  'This photo/document has already been uploaded. Please upload a different valid document.';

export type DocumentVerificationCategory =
  | 'citizen_identity_photo'
  | 'photo_document'
  | 'application_document';

export type DocumentVerificationResult =
  | {
      valid: true;
      actualMime: string;
      sizeBytes: number;
      fileSha256: string;
      perceptualHash: string | null;
      averageHash: string | null;
      imageWidth: number | null;
      imageHeight: number | null;
      verificationStatus: 'verified';
      verificationReason: string;
    }
  | {
      valid: false;
      verificationStatus: 'rejected';
      reason: string;
    };

export type DuplicateCheckResult =
  | {
      isDuplicate: true;
      matchType: 'exact_hash' | 'visual_similarity';
      matchedSource: 'uploaded_documents' | 'citizen_registration_documents';
      matchedId: number;
    }
  | {
      isDuplicate: false;
    };

export function inferDocumentCategory(documentName?: string | null): DocumentVerificationCategory {
  if (!documentName) return 'application_document';
  if (/\b(photo|photograph|passport\s*size|selfie|portrait|headshot)\b/i.test(documentName)) {
    return 'photo_document';
  }
  return 'application_document';
}

function detectActualMimeFromMagicBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  // PDF: %PDF- (allow up to 16 bytes leading whitespace/BOM)
  const pdfHead = buffer.subarray(0, Math.min(buffer.length, 32)).toString('latin1');
  if (pdfHead.includes('%PDF-')) {
    return 'application/pdf';
  }

  return null;
}

function isValidPdfStructure(buffer: Buffer): boolean {
  if (buffer.length < 100) return false;
  const content = buffer.toString('latin1');
  if (!content.includes('%PDF-')) return false;
  const hasPdfObjects = /\d+\s+\d+\s+obj\b/.test(content) && content.includes('endobj');
  const hasPdfTrailerOrRoot =
    content.includes('%%EOF') ||
    content.includes('/Type') ||
    content.includes('xref') ||
    content.includes('startxref');
  return hasPdfObjects && hasPdfTrailerOrRoot;
}

async function computeImagePerceptualHashes(buffer: Buffer): Promise<{
  dHash: string;
  aHash: string;
}> {
  // 64-bit Difference Hash (dHash): 9x8 grayscale -> compare horizontal adjacent pixels
  const dRaw = await sharp(buffer, { failOn: 'error' })
    .rotate()
    .grayscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer();

  let dBits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = dRaw[y * 9 + x];
      const right = dRaw[y * 9 + x + 1];
      dBits = (dBits << 1n) | (left > right ? 1n : 0n);
    }
  }
  const dHash = dBits.toString(16).padStart(16, '0');

  // 64-bit Average Hash (aHash): 8x8 grayscale -> compare each pixel to average luminance
  const aRaw = await sharp(buffer, { failOn: 'error' })
    .rotate()
    .grayscale()
    .resize(8, 8, { fit: 'fill' })
    .raw()
    .toBuffer();

  let sum = 0;
  for (let i = 0; i < 64; i++) sum += aRaw[i];
  const mean = sum / 64;

  let aBits = 0n;
  for (let i = 0; i < 64; i++) {
    aBits = (aBits << 1n) | (aRaw[i] >= mean ? 1n : 0n);
  }
  const aHash = aBits.toString(16).padStart(16, '0');

  return { dHash, aHash };
}

export function hammingDistance64(hexA: string, hexB: string): number {
  if (!/^[0-9a-f]{16}$/i.test(hexA) || !/^[0-9a-f]{16}$/i.test(hexB)) {
    return 64;
  }
  let xor = BigInt(`0x${hexA}`) ^ BigInt(`0x${hexB}`);
  let dist = 0;
  while (xor > 0n) {
    xor &= xor - 1n;
    dist++;
  }
  return dist;
}

export function isPerceptuallyDuplicate(
  dHashA: string | null | undefined,
  aHashA: string | null | undefined,
  dHashB: string | null | undefined,
  aHashB: string | null | undefined
): boolean {
  if (!dHashA || !dHashB) return false;
  const dDist = hammingDistance64(dHashA, dHashB);
  if (dDist <= 8) return true;
  if (aHashA && aHashB) {
    const aDist = hammingDistance64(aHashA, aHashB);
    if (dDist <= 12 && aDist <= 7) return true;
  }
  return false;
}

export async function verifyAndFingerprintUpload(params: {
  filePath: string;
  declaredMimeType: string;
  originalName: string;
  category: DocumentVerificationCategory;
}): Promise<DocumentVerificationResult> {
  const { filePath, declaredMimeType, originalName, category } = params;

  let buffer: Buffer;
  try {
    buffer = await fs.promises.readFile(filePath);
  } catch {
    return {
      valid: false,
      verificationStatus: 'rejected',
      reason: 'The uploaded file could not be read on the server. Please upload it again.',
    };
  }

  if (buffer.length === 0) {
    return {
      valid: false,
      verificationStatus: 'rejected',
      reason: 'The uploaded file is empty (0 bytes). Please upload a valid photo or document.',
    };
  }

  if (buffer.length > 5 * 1024 * 1024) {
    return {
      valid: false,
      verificationStatus: 'rejected',
      reason: 'The uploaded file exceeds the 5 MB maximum limit.',
    };
  }

  const actualMime = detectActualMimeFromMagicBytes(buffer);
  if (!actualMime) {
    return {
      valid: false,
      verificationStatus: 'rejected',
      reason:
        'Invalid or unreadable file detected. Please upload a genuine, uncorrupted JPG, PNG, WebP, or PDF file.',
    };
  }

  const declaredIsImage = declaredMimeType.startsWith('image/');
  const actualIsImage = actualMime.startsWith('image/');
  if (declaredIsImage !== actualIsImage) {
    return {
      valid: false,
      verificationStatus: 'rejected',
      reason:
        'The file contents do not match its file extension or MIME type. Please upload an authentic, unmodified file.',
    };
  }

  if ((category === 'citizen_identity_photo' || category === 'photo_document') && !actualIsImage) {
    return {
      valid: false,
      verificationStatus: 'rejected',
      reason:
        'This document category requires a valid photograph (JPG, PNG, or WebP). PDF files cannot be used as a photo.',
    };
  }

  const fileSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  if (actualMime === 'application/pdf') {
    if (!isValidPdfStructure(buffer)) {
      return {
        valid: false,
        verificationStatus: 'rejected',
        reason:
          'The uploaded PDF file appears corrupted or unreadable. Please upload a valid PDF document.',
      };
    }

    return {
      valid: true,
      actualMime,
      sizeBytes: buffer.length,
      fileSha256,
      perceptualHash: null,
      averageHash: null,
      imageWidth: null,
      imageHeight: null,
      verificationStatus: 'verified',
      verificationReason: `PDF document "${originalName}" passed integrity, format, and duplicate verification.`,
    };
  }

  // Decode and inspect image readability using Sharp
  try {
    const img = sharp(buffer, { failOn: 'error' });
    const metadata = await img.metadata();
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;

    if (width < 80 || height < 80) {
      return {
        valid: false,
        verificationStatus: 'rejected',
        reason: `Image resolution (${width}x${height}px) is too small to be readable. Minimum required resolution is 80x80 pixels.`,
      };
    }

    if (width > 12000 || height > 12000) {
      return {
        valid: false,
        verificationStatus: 'rejected',
        reason: 'Image dimensions exceed maximum supported resolution (12000x12000 pixels).',
      };
    }

    // Force full decode + pixel stats check to detect truncated images and blank/solid-color frames
    const stats = await sharp(buffer, { failOn: 'error' }).stats();
    const colorChannels = stats.channels.slice(0, 3);
    const maxStdev = colorChannels.reduce((max, ch) => Math.max(max, ch.stdev), 0);
    if (maxStdev < 2.0) {
      return {
        valid: false,
        verificationStatus: 'rejected',
        reason:
          'The uploaded image appears blank or lacks readable visual detail. Please upload a clear, valid photo or document scan.',
      };
    }

    const { dHash, aHash } = await computeImagePerceptualHashes(buffer);

    return {
      valid: true,
      actualMime,
      sizeBytes: buffer.length,
      fileSha256,
      perceptualHash: dHash,
      averageHash: aHash,
      imageWidth: width,
      imageHeight: height,
      verificationStatus: 'verified',
      verificationReason: `Image (${width}x${height}px ${actualMime.replace('image/', '').toUpperCase()}) passed readability, category, and duplicate checks.`,
    };
  } catch {
    return {
      valid: false,
      verificationStatus: 'rejected',
      reason:
        'The uploaded image is corrupted, truncated, or unreadable. Please upload a valid JPG, PNG, or WebP photo.',
    };
  }
}

export async function checkDuplicateDocumentInTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  params: {
    fileSha256: string;
    perceptualHash: string | null;
    averageHash: string | null;
    excludeUploadedDocIds?: number[];
    excludeRegDocIds?: number[];
  }
): Promise<DuplicateCheckResult> {
  const {
    fileSha256,
    perceptualHash,
    averageHash,
    excludeUploadedDocIds = [],
    excludeRegDocIds = [],
  } = params;

  // Transaction-scoped advisory lock serializes simultaneous upload requests
  // so concurrent identical uploads cannot bypass duplicate detection.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('ka_municipal_doc_dedup_lock'))`);

  // 1. Exact SHA-256 check across active uploaded_documents
  const exactUploaded = await tx
    .select({ id: uploadedDocuments.id })
    .from(uploadedDocuments)
    .where(and(eq(uploadedDocuments.isDeleted, false), eq(uploadedDocuments.fileSha256, fileSha256)))
    .limit(5);

  const matchedUploadedExact = exactUploaded.find((r: { id: number }) => !excludeUploadedDocIds.includes(r.id));
  if (matchedUploadedExact) {
    return {
      isDuplicate: true,
      matchType: 'exact_hash',
      matchedSource: 'uploaded_documents',
      matchedId: matchedUploadedExact.id,
    };
  }

  // 2. Exact SHA-256 check across active unlinked citizen_registration_documents
  const exactReg = await tx
    .select({ id: citizenRegistrationDocuments.id })
    .from(citizenRegistrationDocuments)
    .where(
      and(
        eq(citizenRegistrationDocuments.isDeleted, false),
        isNull(citizenRegistrationDocuments.linkedUserId),
        eq(citizenRegistrationDocuments.fileSha256, fileSha256)
      )
    )
    .limit(5);

  const matchedRegExact = exactReg.find((r: { id: number }) => !excludeRegDocIds.includes(r.id));
  if (matchedRegExact) {
    return {
      isDuplicate: true,
      matchType: 'exact_hash',
      matchedSource: 'citizen_registration_documents',
      matchedId: matchedRegExact.id,
    };
  }

  // 3. Perceptual similarity check (catches recompressed, resized, or format-converted copies of the same photo)
  if (perceptualHash) {
    const activeUploadedImages = await tx
      .select({
        id: uploadedDocuments.id,
        perceptualHash: uploadedDocuments.perceptualHash,
        averageHash: uploadedDocuments.averageHash,
      })
      .from(uploadedDocuments)
      .where(and(eq(uploadedDocuments.isDeleted, false), isNotNull(uploadedDocuments.perceptualHash)));

    for (const row of activeUploadedImages) {
      if (excludeUploadedDocIds.includes(row.id)) continue;
      if (isPerceptuallyDuplicate(perceptualHash, averageHash, row.perceptualHash, row.averageHash)) {
        return {
          isDuplicate: true,
          matchType: 'visual_similarity',
          matchedSource: 'uploaded_documents',
          matchedId: row.id,
        };
      }
    }

    const activeRegImages = await tx
      .select({
        id: citizenRegistrationDocuments.id,
        perceptualHash: citizenRegistrationDocuments.perceptualHash,
        averageHash: citizenRegistrationDocuments.averageHash,
      })
      .from(citizenRegistrationDocuments)
      .where(
        and(
          eq(citizenRegistrationDocuments.isDeleted, false),
          isNull(citizenRegistrationDocuments.linkedUserId),
          isNotNull(citizenRegistrationDocuments.perceptualHash)
        )
      );

    for (const row of activeRegImages) {
      if (excludeRegDocIds.includes(row.id)) continue;
      if (isPerceptuallyDuplicate(perceptualHash, averageHash, row.perceptualHash, row.averageHash)) {
        return {
          isDuplicate: true,
          matchType: 'visual_similarity',
          matchedSource: 'citizen_registration_documents',
          matchedId: row.id,
        };
      }
    }
  }

  return { isDuplicate: false };
}

export function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === '23505' || e.cause?.code === '23505';
}

export async function safeUnlinkUploadedFile(filePath: string | null | undefined): Promise<void> {
  if (!filePath) return;
  try {
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) return;
    await fs.promises.unlink(resolved);
  } catch {
    // Ignore missing file errors on cleanup
  }
}
