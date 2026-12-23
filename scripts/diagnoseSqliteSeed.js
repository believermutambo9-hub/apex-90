import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const seedPath = path.resolve(process.env.TURSO_SEED_DB_PATH || './data/football_memory.db');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apex90-sqlite-diagnostic-'));
const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;

function inspect(label, filePath) {
  let db;
  const counts = {};
  try {
    db = new DatabaseSync(filePath, { readOnly: true });
    const result = db.prepare('PRAGMA quick_check').all()
      .map((row) => String(Object.values(row || {})[0] || '').trim())
      .filter(Boolean);
    console.info(`[SQLite diagnostic] ${label}: ${result.slice(0, 8).join(' | ') || 'no result'}`);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    for (const row of tables) {
      const name = String(row.name);
      try {
        counts[name] = Number(db.prepare(`SELECT COUNT(*) AS count FROM ${quote(name)}`).get().count);
      } catch (error) {
        counts[name] = `ERROR: ${error.message}`;
      }
    }
    console.info(`[SQLite diagnostic] ${label}: readable tables=${tables.length}; row counts=${JSON.stringify(counts)}`);
  } catch (error) {
    console.info(`[SQLite diagnostic] ${label}: OPEN FAILED: ${error.message}`);
  } finally {
    db?.close();
  }
  return counts;
}

try {
  const mainOnly = path.join(tempDir, 'main-only.db');
  fs.copyFileSync(seedPath, mainOnly);
  const mainCounts = inspect('main database without WAL', mainOnly);

  const paired = path.join(tempDir, 'main-with-wal.db');
  fs.copyFileSync(seedPath, paired);
  const walPath = `${seedPath}-wal`;
  if (fs.existsSync(walPath)) fs.copyFileSync(walPath, `${paired}-wal`);
  const walCounts = inspect('database with tracked WAL', paired);

  const differences = {};
  for (const name of new Set([...Object.keys(mainCounts), ...Object.keys(walCounts)])) {
    if (mainCounts[name] !== walCounts[name]) {
      differences[name] = { mainOnly: mainCounts[name] ?? null, withWal: walCounts[name] ?? null };
    }
  }
  console.info(`[SQLite diagnostic] row-count differences (main-only vs WAL): ${JSON.stringify(differences)}`);
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
