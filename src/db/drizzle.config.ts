import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env['SQL_HOST'];
const sqlDbName = process.env['SQL_DB_NAME'] || process.env['SQL_DATABASE'];
const user = process.env['SQL_ADMIN_USER'];
const password = process.env['SQL_ADMIN_PASSWORD'];
const portRaw = Number(process.env['SQL_PORT']);
const sslMode = String(process.env['SQL_SSL'] || '').trim().toLowerCase();

if (!sqlHost) {
  throw new Error('SQL_HOST must be set in environment variables.');
}
if (!sqlDbName) {
  throw new Error('SQL_DB_NAME (or SQL_DATABASE) must be set in environment variables.');
}
if (!user) {
  throw new Error('SQL_ADMIN_USER must be set in environment variables.');
}
if (!password) {
  throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');
}

const isUnixSocket = sqlHost.trim().startsWith('/');
const useSsl = !isUnixSocket && (sslMode === 'true' || sslMode === '1' || sslMode === 'require');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    port: Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 5432,
    user,
    password,
    database: sqlDbName,
    ssl: useSsl ? { rejectUnauthorized: true } : false,
  },
  verbose: true,
});
