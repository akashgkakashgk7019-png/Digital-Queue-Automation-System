import fs from 'fs';
import path from 'path';
import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

// Load .env.local then .env without overriding OS-provided environment variables
for (const envFile of ['.env.local', '.env']) {
  const fullPath = path.resolve(process.cwd(), envFile);
  if (fs.existsSync(fullPath)) {
    dotenv.config({ path: fullPath, override: false });
  }
}

const sqlHost = process.env.SQL_HOST?.trim();
const sqlPort = Number(process.env.SQL_PORT || 5432);
const sqlDbName = process.env.SQL_DB_NAME?.trim();
const user = (process.env.SQL_ADMIN_USER || process.env.SQL_USER || '').trim();
const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || '';
const databaseUrl = process.env.DATABASE_URL?.trim();
const useSsl = process.env.SQL_SSL === 'true' ? { rejectUnauthorized: false } : false;

function resolveDbCredentials() {
  if (sqlHost) {
    if (!sqlDbName) {
      throw new Error('SQL_DB_NAME must be set when SQL_HOST is configured.');
    }
    if (!user) {
      throw new Error('SQL_ADMIN_USER or SQL_USER must be set when SQL_HOST is configured.');
    }
    if (!password) {
      throw new Error('SQL_ADMIN_PASSWORD or SQL_PASSWORD must be set when SQL_HOST is configured.');
    }
    return {
      host: sqlHost,
      port: Number.isFinite(sqlPort) ? sqlPort : 5432,
      user,
      password,
      database: sqlDbName,
      ssl: useSsl,
    };
  }

  if (databaseUrl) {
    return {
      url: databaseUrl,
      ssl: useSsl,
    };
  }

  throw new Error(
    'Database credentials not found. Set DATABASE_URL or SQL_HOST/SQL_DB_NAME/SQL_USER/SQL_PASSWORD in your local .env file (see .env.example).'
  );
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: resolveDbCredentials(),
  verbose: true,
});
