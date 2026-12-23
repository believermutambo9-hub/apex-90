import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const seedPath = path.resolve(process.env.TURSO_SEED_DB_PATH || './data/football_memory.db');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apex90-sqlite-diagnostic-'));

function inspect(label, filePath) {
  let db;
  try {
    db = new DatabaseSync(filePath, { readOnly: true });
    const result = db.prepare('PRAGMA quick_check').all()
      .map((row) => String(Object.values(row || {})[0] || '').trim())
      .filter(Boolean);
    console.info(`[SQLite diagnostic] ${label}: ${result.slice(0, 8).join(' | ') || 'no result'}`);
    try {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
      console.info(`[SQLite diagnostic] ${label}: readable tables=${tables.length}`);
    } catch (error) {
      console.info(`[SQLite diagnostic] ${label}: table catalog read failed: ${error.message}`);
    }
  } catch (error) {
    console.info(`[SQLite diagnostic] ${label}: OPEN FAILED: ${error.message}`);
  } finally {
    db?.close();
  }
}

try {
  const mainOnly = path.join(tempDir, 'main-only.db');
  fs.copyFileSync(seedPath, mainOnly);
  inspect('main database without WAL', mainOnly);

  const paired = path.join(tempDir, 'main-with-wal.db');
  fs.copyFileSync(seedPath, paired);
  if (fs.existsSync(`${seedPath}-wal`)) {
    fs.copyFileSync(`${seedPath}-wal`, `${paired}-wal`);
  }
  inspect('database with tracked WAL', paired);
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
