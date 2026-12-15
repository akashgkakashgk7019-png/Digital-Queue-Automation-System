import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
const DOCS_DIR = path.join(UPLOADS_ROOT, 'documents');
const COMPLAINTS_DIR = path.join(UPLOADS_ROOT, 'complaints');

for (const dir of [UPLOADS_ROOT, DOCS_DIR, COMPLAINTS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp']);
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const DOC_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp', 'application/pdf']);
const DOC_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

function resolveUploadExt(file: Express.Multer.File, fallback: string): string {
  const byMime = MIME_TO_EXT[(file.mimetype || '').toLowerCase()];
  if (byMime) return byMime;
  const origExt = path.extname(file.originalname || '').toLowerCase();
  if (origExt === '.jpeg') return '.jpg';
  if (DOC_EXTS.has(origExt)) return origExt;
  return fallback;
}

function isAllowedUpload(
  file: Express.Multer.File,
  allowedMimes: Set<string>,
  allowedExts: Set<string>
): boolean {
  const mime = (file.mimetype || '').toLowerCase();
  if (allowedMimes.has(mime)) return true;
  if (!mime || mime === 'application/octet-stream') {
    const ext = path.extname(file.originalname || '').toLowerCase();
    return allowedExts.has(ext);
  }
  return false;
}

/**
 * Drains any remaining multipart request body before replying with an upload error,
 * preventing premature TCP/HTTP2 socket resets that browsers report as "Failed to fetch".
 */
function respondAfterDrain(req: Request, sendFn: () => void) {
  if (req.complete || req.readableEnded) {
    sendFn();
    return;
  }
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    sendFn();
  };
  const timer = setTimeout(finish, 1500);
  req.once('end', finish);
  req.once('close', finish);
  req.once('error', finish);
  req.resume();
}

export const documentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, DOCS_DIR),
    filename: (_req, file, cb) => {
      const ext = resolveUploadExt(file, '.bin');
      cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedUpload(file, DOC_MIMES, DOC_EXTS)) {
      return cb(new Error('Only PDF, JPG, PNG, and WebP files up to 5 MB are allowed.'));
    }
    cb(null, true);
  },
});

export function singleDocumentUploadMiddleware(req: Request, res: Response, next: NextFunction) {
  documentUpload.single('file')(req, res, (err: unknown) => {
    if (!err) return next();
    const status = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE' ? 413 : 422;
    const message =
      err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
        ? 'The uploaded file exceeds the 5 MB maximum limit.'
        : err instanceof Error
          ? err.message
          : 'Invalid or unreadable file upload.';
    respondAfterDrain(req, () => {
      if (!res.headersSent) {
        res.status(status).json({
          verificationStatus: 'rejected',
          error: message,
        });
      }
    });
  });
}

export const complaintImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, COMPLAINTS_DIR),
    filename: (_req, file, cb) => {
      const ext = resolveUploadExt(file, '.jpg');
      cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedUpload(file, IMAGE_MIMES, IMAGE_EXTS)) {
      return cb(new Error('Only JPG, JPEG, PNG, and WebP photographs up to 5 MB are allowed.'));
    }
    cb(null, true);
  },
});

export function singleComplaintPhotoUploadMiddleware(req: Request, res: Response, next: NextFunction) {
  complaintImageUpload.single('photo')(req, res, (err: unknown) => {
    if (!err) return next();
    const status = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    const message =
      err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
        ? 'Complaint photograph exceeds the 5 MB maximum limit. Please upload a smaller JPG, JPEG, or PNG image.'
        : err instanceof Error
          ? err.message
          : 'Invalid complaint photograph upload. Please select a valid JPG, JPEG, or PNG image.';
    respondAfterDrain(req, () => {
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      }
    });
  });
}

export function resolveSafeUploadPath(category: 'documents' | 'complaints', filename: string): string | null {
  const baseDir = category === 'documents' ? DOCS_DIR : COMPLAINTS_DIR;
  const safeBaseName = path.basename(filename);
  const resolved = path.resolve(baseDir, safeBaseName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}
