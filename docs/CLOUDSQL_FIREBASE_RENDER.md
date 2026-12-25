# Apex-90 — Cloud SQL, Firebase Auth and Render Deployment

## 1. Current architecture and migration status

- **Hosting:** Render web service using the repository Dockerfile. The Blueprint keeps automatic deployment disabled.
- **Authentication:** Firebase Authentication on the client and Firebase Admin SDK token verification on the server.
- **PostgreSQL:** `src/db/index.ts` and Drizzle provide PostgreSQL persistence for the tables defined in `src/db/schema.ts`. These include user profiles, saved predictions, app memories, ZMW slips and football analytics tables.
- **Important migration boundary:** The core football memory/history engine in `services/memoryService.js` and `services/memoryStore.js` still uses Node SQLite. PostgreSQL is **not yet authoritative for every football dataset**. The SQLite-to-PostgreSQL migration script intentionally blocks apply mode when known unmapped source tables contain data. Do not claim the full migration is complete until every production table has a mapping and source/target counts reconcile.

## 2. Cloud SQL Auth Proxy on Render

The Docker image includes the pinned Google Cloud SQL Auth Proxy binary. `scripts/startWithProxy.js` supervises the proxy and starts the Node application only after the proxy opens its local TCP listener.

The proxy is enabled only when `CLOUD_SQL_CONNECTION_NAME` is configured. Its value must be the exact instance connection name in this format:

```text
PROJECT_ID:REGION:INSTANCE_ID
```

When enabled, the startup wrapper:
1. Requires `GOOGLE_APPLICATION_CREDENTIALS` to point to a readable service-account JSON file.
2. Starts Cloud SQL Auth Proxy on `127.0.0.1:SQL_PORT`.
3. Sets `SQL_HOST=127.0.0.1` and `SQL_SSL=disable` for the local application-to-proxy hop. The proxy provides the encrypted connection to Cloud SQL.
4. Stops the proxy when the application exits and fails startup if the proxy cannot become ready.

The proxy service account must have `roles/cloudsql.client` on the Google Cloud project. Enable the Cloud SQL Admin API. Do not grant broad project-owner permissions just to make the proxy work.

On Render, upload the service-account JSON as a **Secret File**, then set `GOOGLE_APPLICATION_CREDENTIALS` to the exact mounted file path. Use a dedicated service account for Cloud SQL rather than reusing the Firebase Admin identity. Never commit the JSON key or paste it into source code.

Official Google setup guide: https://docs.cloud.google.com/sql/docs/postgres/sql-proxy

## 3. PostgreSQL connection variables

| Variable | Required when | Meaning |
| --- | --- | --- |
| `CLOUD_SQL_CONNECTION_NAME` | Using the Auth Proxy | Cloud SQL instance connection name (`project:region:instance`). |
| `GOOGLE_APPLICATION_CREDENTIALS` | Using the Auth Proxy | Path to the Render Secret File containing the proxy service-account JSON. |
| `SQL_HOST` | Direct connection only | Cloud SQL IP/hostname. The proxy wrapper overrides it to `127.0.0.1` when proxy mode is enabled. |
| `SQL_PORT` | Always | PostgreSQL port; normally `5432`. Also used as the local proxy listener port. |
| `SQL_USER` | Always | Least-privilege PostgreSQL application user. |
| `SQL_PASSWORD` | Always | Application database password, stored only as a Render secret. |
| `SQL_DB_NAME` | Always | PostgreSQL database name (`SQL_DATABASE` is also accepted by the code). |
| `SQL_SSL` | Direct connection | TLS mode. Proxy mode overrides this to `disable` for the local loopback connection. |
| `SQL_SSL_CA` | Direct connection when required | Cloud SQL server CA certificate in PEM or base64 form. |
| `SQL_POOL_MAX` | Optional | PostgreSQL pool limit; defaults to 5. |
| `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` | Schema migration only | Elevated migration credentials; do not use as the runtime application account. |

`SQL_SSL_CERT` is not read by the application and is not part of the supported configuration. Do not create it. The application reads `SQL_SSL` and `SQL_SSL_CA`.

If the Auth Proxy is not configured, the app uses a direct PostgreSQL connection and requires `SQL_HOST` plus correctly validated TLS settings. Do not authorize `0.0.0.0/0` in Cloud SQL.

## 4. Firebase Authentication

- Set `FIREBASE_PROJECT_ID` to the Firebase project ID.
- Set `FIREBASE_SERVICE_ACCOUNT_JSON` as a Render secret containing the Firebase Admin service-account JSON, or use a separately mounted credential file.
- Never expose Firebase Admin credentials through `VITE_*` variables.
- Server routes must verify Firebase ID tokens through Firebase Admin SDK.
- Admin access must be based on verified custom claims or an explicit verified-email allowlist. No hardcoded default administrator identity is permitted.
- Keep `FIREBASE_CHECK_REVOKED=false` unless the Firebase Admin service account has the required token-revocation lookup permission.

## 5. Render deployment configuration

The Blueprint describes the existing Docker-based Render service:
- Dockerfile: `./Dockerfile`
- Health check: `/health` (process liveness).
- Database readiness: `/api/health` (returns 503 if PostgreSQL is unconfigured or unreachable).
- Automatic deploy: disabled.
- Branch: `render-deployment-prep`.

The GitHub repair branch is not automatically deployed to Render. Review and merge changes deliberately, then deploy the intended staging branch. Do not change the live Render service branch or trigger deployment as part of this code repair.

## 6. SQLite data migration — NOT COMPLETE

The current `scripts/migrateSqliteToPostgres.ts` migration is a guarded partial migration. It maps selected application tables and reports counts, but it deliberately refuses `--apply` when known football-history tables remain unmapped and contain rows.

Run a read-only dry run first:

```bash
npx tsx scripts/migrateSqliteToPostgres.ts
```

Do not run `--apply` until all non-empty source tables have explicit PostgreSQL mappings, foreign-key ownership has been validated, rerun behavior is idempotent, and source/target row counts reconcile. The source SQLite database must remain untouched until a separately verified backup and rollback plan exist.

The current free Render service has ephemeral local storage. SQLite must not be treated as durable production storage there. Do not delete the tracked SQLite database or WAL files as part of this repair; first establish whether they contain required source data and migrate/backup them safely.

## 7. Verification and remaining external steps

The repository CI validates dependencies, TypeScript, tests, frontend build, Docker image build and Docker Compose configuration. CI cannot prove live Cloud SQL or Firebase connectivity without the actual project credentials and instance configuration.

Before live verification, configure:
1. The Cloud SQL instance connection name.
2. A dedicated Cloud SQL proxy service-account Secret File with `roles/cloudsql.client`.
3. The PostgreSQL database, application username and password.
4. The Firebase Admin service-account secret.
5. Cloud SQL Admin API and required networking.

Only report Cloud SQL as connected after `GET /api/health` and real CRUD/ownership tests succeed against the intended Cloud SQL instance.
