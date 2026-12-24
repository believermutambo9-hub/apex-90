import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const root = process.cwd();
const seedPath = path.resolve(process.env.TURSO_SEED_DB_PATH || './data/football_memory.db');
if (!fs.existsSync(seedPath)) {
  throw new Error(`Seed database required for migration test was not found: ${seedPath}`);
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apex90-turso-test-'));
const targetPath = path.join(tempDir, 'turso-test.db');
const sourceSnapshotPath = path.join(tempDir, 'source-main-only.db');
// Mirror the migration's main-file-only policy; don't let a corrupt tracked WAL
// alter the source counts used by the verification test.
fs.copyFileSync(seedPath, sourceSnapshotPath);
const runMigration = () => spawnSync(
  process.execPath,
  ['scripts/migrateSqliteToTurso.js'],
  {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      TURSO_DATABASE_URL: `file:${targetPath}`,
      TURSO_AUTH_TOKEN: '',
      TURSO_SEED_DB_PATH: seedPath,
    },
  },
);

try {
  const first = runMigration();
  if (first.status !== 0) {
    throw new Error(`First migration test failed:\n${first.stdout}\n${first.stderr}`);
  }

  const second = runMigration();
  if (second.status !== 0 || !String(second.stdout).includes('already completed')) {
    throw new Error(`Idempotency test failed:\n${second.stdout}\n${second.stderr}`);
  }

  const source = new DatabaseSync(sourceSnapshotPath);
  const target = new DatabaseSync(targetPath);
  try {
    const sourceTables = source.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    ).all().map((row) => String(row.name));
    for (const tableName of sourceTables) {
      const quoted = `"${tableName.replace(/"/g, '""')}"`;
      const sourceCount = Number(source.prepare(`SELECT COUNT(*) AS count FROM ${quoted}`).get().count);
      const targetCount = Number(target.prepare(`SELECT COUNT(*) AS count FROM ${quoted}`).get().count);
      if (sourceCount !== targetCount) {
        throw new Error(`Post-migration count mismatch for ${tableName}: ${sourceCount} != ${targetCount}`);
      }
    }
    const marker = target.prepare(
      "SELECT value FROM apex90_turso_migration_meta WHERE key = 'seed_imported'",
    ).get();
    if (!marker?.value) throw new Error('Migration completion marker was not saved.');
  } finally {
    source.close();
    target.close();
  }

  console.info('[Turso migration] Seed import, row-count verification, and idempotency checks passed.');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
