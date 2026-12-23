import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('libsql');
const db = new Database(':memory:');

try {
  db.exec(`
    PRAGMA busy_timeout = 10000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;
    CREATE TABLE storage_driver_smoke_test (
      id TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX idx_storage_driver_smoke_test_created
      ON storage_driver_smoke_test (created_at DESC);
  `);

  db.prepare(
    'INSERT INTO storage_driver_smoke_test (id, value, created_at) VALUES (?, ?, ?)',
  ).run('check-1', 'Turso-compatible synchronous API', '2026-12-23T00:00:00.000Z');

  const row = db.prepare(
    'SELECT id, value FROM storage_driver_smoke_test WHERE id = ?',
  ).get('check-1');
  const rows = db.prepare('SELECT * FROM storage_driver_smoke_test').all();
  const integrity = db.prepare('PRAGMA quick_check').get();
  const columns = db.prepare('PRAGMA table_info(storage_driver_smoke_test)').all();

  if (row?.id !== 'check-1' || rows.length !== 1) {
    throw new Error('Synchronous get/all/run compatibility check failed.');
  }
  if (String(Object.values(integrity || {})[0] || '').toLowerCase() !== 'ok') {
    throw new Error('PRAGMA quick_check did not return ok.');
  }
  if (!columns.some((column) => column.name === 'value')) {
    throw new Error('PRAGMA table_info compatibility check failed.');
  }

  console.info('[Storage driver] libsql synchronous SQLite compatibility checks passed.');
} finally {
  db.close();
}
