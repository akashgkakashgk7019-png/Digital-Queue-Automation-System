# Database Backup, Recovery & Governance Procedures

## 1. Automated Cloud SQL Backups (PostgreSQL)
The Digital Queue Automation System persists all operational records in **Google Cloud SQL for PostgreSQL** (region `asia-southeast1`).

- **Point-in-Time Recovery (PITR)**: Enable automated daily backups and Write-Ahead Logging (WAL) on the Cloud SQL instance for second-granularity recovery.
- **Logical Portal Snapshots**: Administrators can export a sanitized, audited JSON snapshot at any time via **Admin Dashboard → Logs & Backup → Export Logical Backup Snapshot** (`GET /api/smart/backup/export`). Sensitive fields (`passwordHash`, `apiKeyHash`, `resetTokenHash`) are intentionally excluded from logical exports.

## 2. Manual Logical Backup via `pg_dump`
For scheduled offline archival in production deployments:
```bash
pg_dump \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="ka_municipal_queue_$(date -u +%Y%m%d_%H%M%S).dump" \
  "host=$PGHOST port=$PGPORT dbname=$PGDATABASE user=$PGUSER"
```

## 3. Recovery Procedure (`pg_restore`)
1. Provision a clean target database or restore to a new Cloud SQL clone.
2. Restore schema and data cleanly inside a single transaction:
   ```bash
   pg_restore \
     --clean \
     --if-exists \
     --single-transaction \
     --dbname="$PGDATABASE" \
     ka_municipal_queue_YYYYMMDD_HHMMSS.dump
   ```
3. Verify table counts and Drizzle schema integrity against `information_schema.columns`.
4. Confirm audit trail continuity (`audit_logs`) and verify ESP32 device connectivity (`/api/smart/iot/health`).

## 4. Timestamp & Data Integrity Standards
- All database timestamps are stored in **UTC** (`timestamp DEFAULT now()`).
- All user-facing interfaces convert and display timestamps in **Indian Standard Time (IST / `Asia/Kolkata`)**.
- Token creation, rescheduling, counter transfers, and `call-next` queue locking execute inside ACID PostgreSQL transactions (`FOR UPDATE SKIP LOCKED` + composite unique index `uq_tokens_office_service_date_num`).
