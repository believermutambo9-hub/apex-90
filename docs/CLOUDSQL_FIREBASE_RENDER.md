# Apex-90 — Google Cloud SQL, Firebase Auth & Render Architecture Guide

## 1. Architecture
- **Hosting & Runtime**: Render Web Service (`apex-90-oemv`, `https://apex-90-oemv.onrender.com`), binding `0.0.0.0:$PORT`, health check at `GET /api/health` (returns HTTP `200` when PostgreSQL responds, `503` otherwise — zero secrets or hostnames exposed).
- **Authoritative Database**: Google Cloud SQL (PostgreSQL) via `pg.Pool` + Drizzle ORM (`src/db/index.ts`, `src/db/schema.ts`). All user profiles (`users`), saved match cards (`saved_predictions`), user memories (`user_memories`), and ZMW bet slips (`zmw_slips`, `zmw_slip_legs`) persist transactionally in PostgreSQL.
- **Identity Provider**: Firebase Authentication (client) + Firebase Admin SDK (`src/lib/firebase-admin.ts`, `src/middleware/auth.ts`).
  - No hardcoded default administrator email exists in code.
  - Admin routes require either a verified Firebase custom claim (`admin: true` or `role: "admin"`) OR an explicit entry in `ADMIN_EMAILS` combined with `email_verified === true`.
  - Token revocation checking is opt-in via `FIREBASE_CHECK_REVOKED=true` (requires `roles/firebaseauth.viewer` IAM on user-owned GCP projects; leave `false` until that permission is granted).\n  - On Render, set `FIREBASE_SERVICE_ACCOUNT_JSON` to the complete service-account JSON as a secret environment variable, or mount a credential file and set `GOOGLE_APPLICATION_CREDENTIALS`. Never expose either credential through a `VITE_*` variable.
- **Firestore Note**: Do not treat Firestore as a second competing database for application records. Cloud SQL PostgreSQL is authoritative for all records listed above.

## 2. Schema & Migrations
Push schema changes with Drizzle Kit:
```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
```
Tables maintained in `src/db/schema.ts`:
- Existing live tables preserved: `matches`, `teams`, `research_memory`, `predictions_ledger`, `sync_state`, `users`, `saved_predictions`.
- Added tables: `user_memories`, `zmw_slips`, `zmw_slip_legs`, `verified_archive`, `stage4_verdicts`, `market_odds_snapshots`.

## 3. Repeatable SQLite → Cloud SQL Data Migration
Dry-run first (read-only, prints exact row counts):
```bash
npx tsx scripts/migrateSqliteToPostgres.ts
```
Apply inside a transaction with conflict-safe upserts (leaves SQLite untouched):
```bash
npx tsx scripts/migrateSqliteToPostgres.ts --apply
```

## 4. Environment Variables (Render Dashboard)
Configure all secret values via the Render dashboard (`sync: false` in `render.yaml`):
| Variable | Purpose | Recommended Staging Value |
| --- | --- | --- |
| `SQL_HOST` | Cloud SQL IP / hostname (or Unix socket inside GCP) | Cloud SQL public IP (with TLS) |
| `SQL_PORT` | PostgreSQL port | `5432` |
| `SQL_USER` / `SQL_PASSWORD` | Least-privilege app DB user | Secret |
| `SQL_DB_NAME` | Target PostgreSQL database | App DB name |
| `SQL_SSL` | TLS enforcement | `require` on Render (`false` only on Unix socket proxy) |
| `SQL_SSL_CA` | Cloud SQL Server CA PEM (plain or base64) | Secret |
| `SQL_POOL_MAX` | Pool cap (default `10`, clamped `1..50`) | `10` |
| `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` | Migration-only credentials | Secret (CI/local only) |
| `FIREBASE_PROJECT_ID` | Firebase project ID for Admin token verification | `apex-90` |\n| `FIREBASE_SERVICE_ACCOUNT_JSON` | Firebase Admin service-account JSON (secret) | Secret JSON from the `apex-90` project |
| `FIREBASE_CHECK_REVOKED` | Revocation check toggle | `false` (or `true` if IAM permits) |
| `ADMIN_EMAILS` | Comma-separated verified admin emails | Explicit allowlist |

## 5. Google Cloud SQL Networking Security
- **Do NOT authorize `0.0.0.0/0`** on Cloud SQL.
- On Render, either:
  1. **Recommended (Production)**: Enable Cloud SQL Auth Proxy sidecar / Private Service Connect (no public IP exposure, automatic mTLS), OR
  2. **Staging on Render Free Tier**: Copy Render's static outbound IP ranges into Cloud SQL Authorized Networks, set `SQL_SSL=require`, and supply the Cloud SQL Server CA certificate in `SQL_SSL_CA` (`rejectUnauthorized: true`).

## 6. Render Free-Tier Limitations & Rollback
- Render Free Web Services spin down after inactivity (cold start ~30–60s) and have ephemeral local disk — never rely on local SQLite for user data on Render.
- **Rollback**: Because `data/football_memory.db` is never deleted and `render.yaml` sets `autoDeploy: false`, staging rollback is simply redeploying the previous Render image / commit and keeping `SQL_*` intact.

## 7. Realistic Recurring Cost Estimates (Monthly, USD)
- **Render Web Service**: Free tier `$0` (spins down on idle) or Starter `$7/mo` (always-on, no cold starts).
- **Google Cloud SQL for PostgreSQL**: `db-f1-micro` (shared-core, zonal) ~`$9–$15/mo` including small SSD storage; higher HA tiers cost significantly more.
- **Firebase Authentication**: Spark/free tier covers standard email/Google sign-in up to 50,000 MAUs (`$0`).
