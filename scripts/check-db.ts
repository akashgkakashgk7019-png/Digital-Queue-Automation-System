import '../src/server/loadEnv.ts';
import { checkDatabaseConnection, pool } from '../src/db/index.ts';

async function main() {
  const hasSqlHost = Boolean(process.env.SQL_HOST?.trim());
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());

  if (!hasSqlHost && !hasDatabaseUrl) {
    console.error('Database configuration missing.');
    console.error('Copy .env.example to .env and configure DATABASE_URL (or SQL_HOST/SQL_DB_NAME/SQL_USER/SQL_PASSWORD).');
    process.exit(1);
  }

  const targetSummary = hasSqlHost
    ? `${process.env.SQL_HOST}:${process.env.SQL_PORT || 5432}/${process.env.SQL_DB_NAME}`
    : (() => {
        try {
          const parsed = new URL(process.env.DATABASE_URL!);
          return `${parsed.hostname}:${parsed.port || 5432}${parsed.pathname}`;
        } catch {
          return 'DATABASE_URL (custom format)';
        }
      })();

  console.log(`Checking PostgreSQL connection (${targetSummary})...`);
  const status = await checkDatabaseConnection();
  if (!status.connected) {
    console.error('PostgreSQL connection FAILED:', status.error || 'Unknown error');
    process.exit(1);
  }

  const versionRes = await pool.query('SELECT version() AS version');
  const tablesRes = await pool.query(
    `SELECT COUNT(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'`
  );

  const tableCount = Number(tablesRes.rows[0]?.count ?? 0);
  console.log(`PostgreSQL connected successfully in ${status.latencyMs}ms.`);
  console.log(`Server: ${String(versionRes.rows[0]?.version || '').split(',')[0]}`);
  console.log(`Public tables found: ${tableCount}`);

  if (tableCount === 0) {
    console.log('Schema is empty. Run "npm run db:push" to create the tables safely in your local database.');
  }

  await pool.end();
  process.exit(0);
}

main().catch(async (err) => {
  console.error('Database check error:', err instanceof Error ? err.message : err);
  try {
    await pool.end();
  } catch {
    // ignore cleanup errors
  }
  process.exit(1);
});
