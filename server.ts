import './src/server/loadEnv.ts';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import authRoutes from './src/server/routes/authRoutes.ts';
import publicRoutes from './src/server/routes/publicRoutes.ts';
import citizenRoutes from './src/server/routes/citizenRoutes.ts';
import employeeRoutes from './src/server/routes/employeeRoutes.ts';
import adminRoutes from './src/server/routes/adminRoutes.ts';
import iotRoutes from './src/server/routes/iotRoutes.ts';
import smartRoutes from './src/server/routes/smartRoutes.ts';
import { eq } from 'drizzle-orm';
import {
  type AuthenticatedUser,
  type AuthRequest,
  getAccountAccessError,
  loadFullUser,
  officerHasDepartmentAccess,
  requireAuth,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from './src/server/auth.ts';
import { setSocketServer } from './src/server/socket.ts';
import { resolveSafeUploadPath } from './src/server/upload.ts';
import { backfillExistingDiskFilesToDb, readStoredFile } from './src/server/fileStorage.ts';
import { dispatchUpcomingAppointmentReminders } from './src/server/notifications.ts';
import { runReminderSchedulerSweep } from './src/server/reminderService.ts';
import { checkDatabaseConnection, db, isTransientDbError, waitForSqlSocketReady } from './src/db/index.ts';
import { applications, appointments, services, uploadedDocuments } from './src/db/schema.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isBackendOnly = process.env.BACKEND_ONLY === 'true';

  app.set('trust proxy', 1);

  // Build allowed origin hosts for local VS Code development (unified :3000 or split Vite :5173) and deployed URLs
  const allowedOriginHosts = new Set<string>([
    `localhost:${PORT}`,
    `127.0.0.1:${PORT}`,
    'localhost:3000',
    '127.0.0.1:3000',
    'localhost:5173',
    '127.0.0.1:5173',
  ]);
  for (const rawUrl of [process.env.APP_URL, process.env.APP_BASE_URL]) {
    if (rawUrl) {
      try {
        allowedOriginHosts.add(new URL(rawUrl).host);
      } catch {
        // ignore malformed URL
      }
    }
  }
  if (process.env.CORS_ORIGINS) {
    for (const entry of process.env.CORS_ORIGINS.split(',')) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      try {
        allowedOriginHosts.add(trimmed.includes('://') ? new URL(trimmed).host : trimmed);
      } catch {
        // ignore malformed CORS origin entry
      }
    }
  }

  const isAllowedOrigin = (origin?: string, reqHost?: string): boolean => {
    if (!origin) return true;
    try {
      const originHost = new URL(origin).host;
      if (
        (reqHost && originHost === reqHost) ||
        allowedOriginHosts.has(originHost) ||
        originHost.endsWith('.run.app') ||
        originHost.endsWith('.googleusercontent.com')
      ) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  // Security headers (iframe-compatible & allows OpenStreetMap / Google Maps rendering)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  // Local & configured origin CORS middleware for API endpoints (supports credentials & split frontend/backend dev)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    if (origin && isAllowedOrigin(origin, reqHost)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With,Idempotency-Key');
    }
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Rate limiting on auth endpoints
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication requests. Please wait a few minutes.' },
  });

  // Wait briefly if Cloud SQL Auth Proxy Unix socket is still initializing on cold start (0ms fast-path once ready)
  app.use('/api', async (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    await waitForSqlSocketReady(8000);
    next();
  });

  // Rate limiting on public self-service kiosk endpoints to prevent enumeration & token spam
  const kioskLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 45,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many kiosk requests from this terminal. Please wait a few minutes.' },
  });

  // API routes (rate-limit credential & registration endpoints without throttling session/logout/profile checks)
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/auth/register-admin', authLimiter);
  app.use('/api/auth/register-employee', authLimiter);
  app.use('/api/auth/forgot-password', authLimiter);
  app.use('/api/auth/reset-password', authLimiter);
  app.use('/api/auth/bootstrap', authLimiter);
  app.use('/api/smart/kiosk/verify-appointment', kioskLimiter);
  app.use('/api/smart/kiosk/walkin-token', kioskLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/citizen', citizenRoutes);
  app.use('/api/employee', employeeRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/iot', iotRoutes);
  app.use('/api/smart', smartRoutes);

  // Path-confined upload file serving (sensitive citizen documents require auth + role/department ownership verification)
  app.get('/api/uploads/documents/:filename', requireAuth, async (req: AuthRequest, res) => {
    try {
      const safePath = resolveSafeUploadPath('documents', req.params.filename);
      if (!safePath) {
        return res.status(404).json({ error: 'Uploaded document not found.' });
      }
      const expectedPath = `/api/uploads/documents/${path.basename(safePath)}`;
      const [docRecord] = await db
        .select()
        .from(uploadedDocuments)
        .where(eq(uploadedDocuments.storedPath, expectedPath))
        .limit(1);

      if (docRecord && docRecord.isDeleted) {
        return res.status(404).json({ error: 'Document has been removed.' });
      }
      if (req.authUser!.role === 'citizen') {
        if (!docRecord || docRecord.citizenUserId !== req.authUser!.id) {
          return res.status(403).json({ error: 'Access denied. You may only access your own uploaded documents.' });
        }
      } else if (req.authUser!.role === 'employee') {
        const profile = req.authUser!.employeeProfile;
        if (!profile || !docRecord) {
          return res.status(403).json({
            error: 'Access denied. Municipal Officers can only view documents attached to applications in their assigned office and departments.',
          });
        }
        let authorized = false;
        if (docRecord.applicationId) {
          const [appRow] = await db
            .select({ officeId: applications.officeId, departmentId: services.departmentId })
            .from(applications)
            .innerJoin(services, eq(applications.serviceId, services.id))
            .where(eq(applications.id, docRecord.applicationId))
            .limit(1);
          if (appRow && appRow.officeId === profile.officeId && officerHasDepartmentAccess(req.authUser!, appRow.departmentId)) {
            authorized = true;
          }
        } else if (docRecord.appointmentId) {
          const [apptRow] = await db
            .select({ officeId: appointments.officeId, departmentId: appointments.departmentId })
            .from(appointments)
            .where(eq(appointments.id, docRecord.appointmentId))
            .limit(1);
          if (apptRow && apptRow.officeId === profile.officeId && officerHasDepartmentAccess(req.authUser!, apptRow.departmentId)) {
            authorized = true;
          }
        }
        if (!authorized) {
          return res.status(403).json({
            error: 'Access denied. This document belongs to another municipal office or department.',
          });
        }
      }
      const stored = await readStoredFile({
        category: 'documents',
        filename: path.basename(safePath),
        storedPath: expectedPath,
        fallbackMimeType: docRecord?.mimeType,
      });
      if (!stored) {
        return res.status(404).json({
          error: 'The previously uploaded file is no longer available on the server. Please re-upload a valid document.',
          code: 'FILE_PERMANENTLY_MISSING',
          documentId: docRecord?.id ?? null,
          canReupload: Boolean(
            docRecord && (req.authUser!.role === 'admin' || docRecord.citizenUserId === req.authUser!.id)
          ),
        });
      }
      res.setHeader('Content-Type', stored.mimeType);
      res.setHeader('Content-Length', String(stored.sizeBytes));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(stored.buffer);
    } catch (err) {
      console.error('Document serve error:', err);
      return res.status(500).json({ error: 'Unable to retrieve document.' });
    }
  });

  app.get('/api/uploads/:category/:filename', async (req, res) => {
    try {
      const category = req.params.category;
      if (category !== 'complaints') {
        return res.status(403).json({ error: 'Use authorized document download endpoint for private documents.' });
      }
      const safePath = resolveSafeUploadPath(category, req.params.filename);
      if (!safePath) {
        return res.status(404).json({ error: 'Uploaded file not found.' });
      }
      const filename = path.basename(safePath);
      const stored = await readStoredFile({
        category: 'complaints',
        filename,
        storedPath: `/api/uploads/complaints/${filename}`,
      });
      if (!stored) {
        return res.status(404).json({
          error: 'The previously uploaded complaint photograph is no longer available on the server.',
          code: 'FILE_PERMANENTLY_MISSING',
        });
      }
      res.setHeader('Content-Type', stored.mimeType);
      res.setHeader('Content-Length', String(stored.sizeBytes));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(stored.buffer);
    } catch (err) {
      console.error('Complaint image serve error:', err);
      return res.status(500).json({ error: 'Unable to retrieve uploaded photograph.' });
    }
  });

  app.get('/api/health', async (_req, res) => {
    const dbCheck = await checkDatabaseConnection();
    if (!dbCheck.connected) {
      return res.status(503).json({
        status: 'degraded',
        service: 'digital-queue-automation-karnataka',
        database: 'disconnected',
        error: 'Database connection unavailable.',
        timestamp: new Date().toISOString(),
      });
    }
    return res.json({
      status: 'ok',
      service: 'digital-queue-automation-karnataka',
      database: 'connected',
      latencyMs: dbCheck.latencyMs,
      timestamp: new Date().toISOString(),
    });
  });

  // Return structured JSON 404 for unknown /api/* routes instead of falling through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global Express error handler (handles malformed JSON, payload limits, Multer upload limits, and transient DB errors)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const e = (err && typeof err === 'object' ? err : {}) as {
      status?: number;
      statusCode?: number;
      code?: string;
      message?: string;
      name?: string;
      type?: string;
    };
    if (res.headersSent) return;
    if (e.type === 'entity.parse.failed' || (err instanceof SyntaxError && (e.status === 400 || e.statusCode === 400))) {
      return res.status(400).json({ error: 'Invalid JSON request payload.' });
    }
    if (e.type === 'entity.too.large' || e.status === 413 || e.statusCode === 413) {
      return res.status(413).json({ error: 'Request payload exceeds the maximum allowed size limit.' });
    }
    if (e.name === 'MulterError') {
      const msg =
        e.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the maximum allowed size limit (5 MB).'
          : 'Invalid file upload request. Please select a valid JPG, PNG, WebP, or PDF file.';
      return res.status(400).json({ error: msg });
    }
    if (e.message && /Only PDF|Only JPG|Only JPEG|Unsupported file/i.test(e.message)) {
      return res.status(400).json({ error: e.message });
    }
    if (isTransientDbError(err)) {
      console.warn('Transient database connection error:', e.code || e.message);
      return res.status(503).json({ error: 'Database temporarily unavailable. Please try again in a moment.' });
    }
    console.error('Unhandled server error:', e.message || err);
    return res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
  });

  // Attach HTTP server + Socket.IO with same-origin/local CORS & JWT/cookie room authorization
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim();
      if (isAllowedOrigin(origin, reqHost)) {
        return callback(null, true);
      }
      return callback('Cross-origin WebSocket connection rejected.', false);
    },
    cors: {
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (isAllowedOrigin(origin)) {
          return cb(null, origin);
        }
        return cb(null, false);
      },
      credentials: true,
    },
  });

  setSocketServer(io);

  function extractCookieToken(cookieHeader?: string): string | null {
    if (!cookieHeader) return null;
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      if (part.slice(0, idx).trim() === SESSION_COOKIE_NAME) {
        try {
          return decodeURIComponent(part.slice(idx + 1).trim());
        } catch {
          return part.slice(idx + 1).trim();
        }
      }
    }
    return null;
  }

  // Authenticate Socket.IO connections when credentials are provided (unauthenticated sockets may still view public live display rooms)
  io.use(async (socket, next) => {
    try {
      const authToken =
        typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token.trim()
          ? socket.handshake.auth.token.trim()
          : extractCookieToken(socket.handshake.headers.cookie);

      if (authToken) {
        const payload = verifySessionToken(authToken);
        if (payload) {
          const fullUser = await loadFullUser(payload.userId);
          if (fullUser && !getAccountAccessError(fullUser)) {
            socket.data.authUser = fullUser;
          }
        }
      }
    } catch {
      // Leave socket unauthenticated (public display only)
    }
    next();
  });

  io.on('connection', (socket) => {
    const authUser = socket.data.authUser as AuthenticatedUser | undefined;

    socket.on('join:office', (officeId: number) => {
      if (typeof officeId === 'number' && Number.isInteger(officeId) && officeId > 0) {
        socket.join(`office:${officeId}`);
      }
    });

    socket.on('leave:office', (officeId: number) => {
      if (typeof officeId === 'number' && Number.isInteger(officeId) && officeId > 0) {
        socket.leave(`office:${officeId}`);
      }
    });

    // Strict ownership enforcement: only authenticated users may join their own private notification room
    socket.on('join:user', (userId: number) => {
      if (authUser && typeof userId === 'number' && Number.isInteger(userId) && userId === authUser.id) {
        socket.join(`user:${authUser.id}`);
      }
    });

    // Strict admin RBAC enforcement: only authenticated Administrators may join admin broadcast room
    socket.on('join:admin', () => {
      if (authUser && authUser.role === 'admin') {
        socket.join('role:admin');
      }
    });
  });

  // Mount Vite middleware in dev (unless BACKEND_ONLY=true), or serve static production build
  if (isBackendOnly) {
    app.get('/', (_req, res) => {
      res.json({
        status: 'ok',
        mode: 'backend-only',
        service: 'digital-queue-automation-karnataka',
        apiBase: `http://localhost:${PORT}/api`,
        health: `http://localhost:${PORT}/api/health`,
      });
    });
  } else if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'API endpoint not found.' });
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Non-blocking startup migration: copy any real disk-only upload files into persistent Cloud SQL storage
  setTimeout(() => {
    waitForSqlSocketReady(8000)
      .then(() => backfillExistingDiskFilesToDb())
      .then((stats) => {
        if (stats.migratedDocuments + stats.migratedRegDocs + stats.migratedComplaints > 0) {
          console.log('Migrated existing disk uploads to persistent Cloud SQL storage:', stats);
        }
      })
      .catch((err) => {
        const e = (err && typeof err === 'object' ? err : {}) as {
          code?: string;
          message?: string;
          cause?: { code?: string; message?: string };
        };
        const pgCode = e.cause?.code || e.code || '';
        const causeMsg = e.cause?.message || e.message || String(err);
        if (pgCode === '42P01') {
          console.warn(
            'Startup upload backfill skipped: Database tables are not created yet. Run "npm run db:push" to initialize your local PostgreSQL schema.'
          );
        } else if (pgCode === 'ECONNREFUSED' || pgCode === '28P01' || pgCode === '3D000') {
          console.warn(
            `Startup upload backfill skipped: PostgreSQL connection error (${causeMsg}). Verify DATABASE_URL in .env and run "npm run db:check".`
          );
        } else {
          console.warn('Startup upload backfill skipped:', causeMsg);
        }
      });
  }, 1500);

  // Automatic Citizen Reminder Scheduler (runs every 5 minutes after initial settle; safe & deduplicated)
  let reminderSweepRunning = false;
  const triggerSafeReminderSweep = () => {
    if (reminderSweepRunning) return;
    reminderSweepRunning = true;
    waitForSqlSocketReady(5000)
      .then(() => runReminderSchedulerSweep({ triggerSource: 'scheduler' }))
      .catch((err) => {
        console.error('Scheduled citizen reminder sweep skipped:', err?.message || err);
      })
      .finally(() => {
        reminderSweepRunning = false;
      });
  };
  setInterval(triggerSafeReminderSweep, 5 * 60 * 1000);
  void dispatchUpcomingAppointmentReminders;

  httpServer.listen(PORT, '0.0.0.0', () => {
    const modeLabel = isBackendOnly
      ? 'Backend API Only'
      : process.env.NODE_ENV === 'production'
        ? 'Production'
        : 'Full-Stack Dev';
    console.log(`KA Municipal Queue (${modeLabel}) running on http://localhost:${PORT}`);
  });
}

startServer();
