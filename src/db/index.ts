import fs from 'fs';
import path from 'path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function buildPoolConfig(): PoolConfig {
  const ssl = process.env.SQL_SSL === 'true' ? { rejectUnauthorized: false } : undefined;
  const base: PoolConfig = {
    max: 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 15000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 5000,
    ...(ssl ? { ssl } : {}),
  };

  if (process.env.SQL_HOST) {
    return {
      ...base,
      host: process.env.SQL_HOST,
      port: Number(process.env.SQL_PORT || 5432),
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
    };
  }

  if (process.env.DATABASE_URL) {
    return {
      ...base,
      connectionString: process.env.DATABASE_URL,
    };
  }

  return base;
}

function getUnixSocketFilePath(): string | null {
  const host = process.env.SQL_HOST?.trim();
  if (!host || !host.startsWith('/')) {
    return null;
  }
  const port = Number(process.env.SQL_PORT || 5432);
  return path.join(host, `.s.PGSQL.${port}`);
}

export async function waitForSqlSocketReady(timeoutMs = 8000): Promise<boolean> {
  const socketPath = getUnixSocketFilePath();
  if (!socketPath) return true;
  if (fs.existsSync(socketPath)) return true;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (fs.existsSync(socketPath)) {
      return true;
    }
  }
  return fs.existsSync(socketPath);
}

function extractErrorMeta(err: unknown): { code: string; message: string } {
  const obj = (err && typeof err === 'object' ? err : {}) as {
    code?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  };
  const code = obj.code || obj.cause?.code || '';
  const message = `${obj.message || ''} ${obj.cause?.message || ''}`.trim();
  return { code, message };
}

function isExpectedIdleDisconnect(err: unknown): boolean {
  const { code, message } = extractErrorMeta(err);
  return (
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code === '08006' ||
    /Connection terminated unexpectedly|terminating connection due to administrator command/i.test(message)
  );
}

export function isTransientDbError(err: unknown): boolean {
  const { code, message } = extractErrorMeta(err);
  if (isExpectedIdleDisconnect(err)) return true;
  return (
    code === 'ENOENT' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === '08001' ||
    /connect ENOENT|the database system is starting up|timeout expired/i.test(message)
  );
}

export async function withDbRetry<T>(operation: () => Promise<T>, maxAttempts = 4): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await waitForSqlSocketReady(attempt === 1 ? 6000 : 4000);
      return await operation();
    } catch (err) {
      lastError = err;
      if (!isTransientDbError(err) || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = Math.min(300 * Math.pow(2, attempt - 1), 2000);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      if (isExpectedIdleDisconnect(err)) {
        // Cloud SQL scale-to-zero / proxy idle recycle; pg.Pool automatically replaces the client on the next query
        console.warn('Idle SQL pool client recycled after server disconnect; pool will reconnect automatically.');
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err?.message || err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });

export async function checkDatabaseConnection(): Promise<{
  connected: boolean;
  latencyMs: number;
  error?: string;
}> {
  const startedAt = Date.now();
  try {
    await withDbRetry(() => pool.query('SELECT 1'), 3);
    return {
      connected: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err: unknown) {
    return {
      connected: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Database connection check failed',
    };
  }
}
