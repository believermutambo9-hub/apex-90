import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function isUnixSocketHost(host?: string): boolean {
  return typeof host === 'string' && host.trim().startsWith('/');
}

function buildSslConfig(host?: string): PoolConfig['ssl'] {
  // Unix-domain sockets do not use PostgreSQL SSL negotiation. For the TCP Auth Proxy,
  // scripts/startWithProxy.js explicitly sets SQL_SSL=disable for the loopback hop;
  // the proxy itself provides the encrypted connection to Cloud SQL.
  if (isUnixSocketHost(host)) {
    return false;
  }
  const mode = String(process.env.SQL_SSL || '').trim().toLowerCase();
  if (!mode || mode === 'false' || mode === '0' || mode === 'disable') {
    return false;
  }
  const rawCa = String(process.env.SQL_SSL_CA || '').trim();
  if (rawCa) {
    const caPem = rawCa.includes('-----BEGIN')
      ? rawCa
      : Buffer.from(rawCa, 'base64').toString('utf8');
    return {
      rejectUnauthorized: true,
      ca: caPem,
    };
  }
  return {
    rejectUnauthorized: true,
  };
}

function resolveDatabaseName(): string {
  return String(process.env.SQL_DB_NAME || process.env.SQL_DATABASE || '').trim();
}

function buildPoolConfig(): PoolConfig {
  const host = process.env.SQL_HOST?.trim();
  const portRaw = Number(process.env.SQL_PORT);
  const maxRaw = Number(process.env.SQL_POOL_MAX);
  return {
    host,
    port: Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 5432,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: resolveDatabaseName(),
    ssl: buildSslConfig(host),
    max: Number.isFinite(maxRaw) && maxRaw >= 1 && maxRaw <= 50 ? maxRaw : 5,
    min: 0,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 30000,
    keepAlive: true,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', extractPgErrorMessage(err));
    });
  }
  return global._postgresPool;
};

export function extractPgErrorMessage(err: unknown): string {
  if (!err || typeof err !== 'object') {
    return String(err ?? 'Unknown database error');
  }
  const e = err as {
    code?: unknown;
    message?: unknown;
    cause?: { code?: unknown; message?: unknown; detail?: unknown };
  };
  const causeMsg = typeof e.cause?.message === 'string' ? e.cause.message.trim() : '';
  const causeCode = typeof e.cause?.code === 'string' ? e.cause.code.trim() : '';
  const topCode = typeof e.code === 'string' ? e.code.trim() : '';
  const topMsg = typeof e.message === 'string' ? e.message.trim() : '';

  if (causeMsg) {
    const detail =
      typeof e.cause?.detail === 'string' && e.cause.detail.trim()
        ? ` (${e.cause.detail.trim()})`
        : '';
    return `${causeCode ? `[${causeCode}] ` : ''}${causeMsg}${detail}`;
  }
  if (topMsg) {
    return `${topCode ? `[${topCode}] ` : ''}${topMsg}`;
  }
  return 'Unknown database error';
}

export function isPostgresConfigured(): boolean {
  return Boolean(
    process.env.SQL_HOST?.trim() &&
      process.env.SQL_USER?.trim() &&
      resolveDatabaseName(),
  );
}

export function isTransientPgConnectionError(err: unknown): boolean {
  const text = extractPgErrorMessage(err).toLowerCase();
  return (
    text.includes('econnrefused') ||
    text.includes('etimedout') ||
    text.includes('econnreset') ||
    text.includes('enotfound') ||
    text.includes('57p03') ||
    text.includes('timeout exceeded') ||
    text.includes('connection terminated') ||
    text.includes('terminating connection') ||
    text.includes('the database system is starting up')
  );
}

export function isPgUnavailableError(err: unknown): boolean {
  if (!isPostgresConfigured()) return true;
  if (isTransientPgConnectionError(err)) return true;
  const text = extractPgErrorMessage(err).toLowerCase();
  return text.includes('does not exist') || text.includes('no pg_hba.conf');
}

export async function checkPostgresHealth(): Promise<{
  configured: boolean;
  ok: boolean;
  latencyMs: number;
  error?: string;
}> {
  if (!isPostgresConfigured()) {
    return {
      configured: false,
      ok: false,
      latencyMs: 0,
      error: 'Database configuration is incomplete.',
    };
  }
  const startedAt = Date.now();
  try {
    await pool.query('SELECT 1');
    return {
      configured: true,
      ok: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    console.error('PostgreSQL health check failed:', extractPgErrorMessage(err));
    return {
      configured: true,
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: 'Primary database is currently unreachable.',
    };
  }
}

export const pool = createPool();

export const db = drizzle(pool, { schema });
