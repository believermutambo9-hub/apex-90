import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@libsql/client';

const databaseUrl = String(process.env.TURSO_DATABASE_URL || '').trim();
const authToken = String(process.env.TURSO_AUTH_TOKEN || '').trim();

if (!databaseUrl && !authToken) {
  console.info('[Turso bootstrap] No Turso credentials configured; keeping local SQLite storage.');
} else {
  const localFileTarget = databaseUrl.startsWith('file:');
  if (!databaseUrl || (!authToken && !localFileTarget)) {
    throw new Error('TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required for remote Turso storage. No storage fallback was attempted.');
  }

  const seedPath = path.resolve(
    process.env.TURSO_SEED_DB_PATH || './data/football_memory.db',
  );
  if (!fs.existsSync(seedPath)) {
    throw new Error(`Turso bootstrap seed database was not found at "${seedPath}".`);
  }

  // Work on an isolated copy. The -shm file is a disposable process-local index;
  // copy the main DB and WAL only, then let SQLite rebuild shared memory safely.
  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apex90-seed-stage-'));
  const stagingPath = path.join(stagingDir, path.basename(seedPath));
  fs.copyFileSync(seedPath, stagingPath);
  if (fs.existsSync(`${seedPath}-wal`)) {
    fs.copyFileSync(`${seedPath}-wal`, `${stagingPath}-wal`);
  }
  let source = new DatabaseSync(stagingPath);
  let client = null;
  let recoveryPath = null;

  const quoteIdentifier = (value) => `"${String(value).replace(/"/g, '""')}"`;
  const readCount = (value) => {
    const count = Number(value);
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new Error(`Invalid row count returned during Turso bootstrap: ${String(value)}`);
    }
    return count;
  };

  try {
    const quickCheck = (database) =>
      database.prepare('PRAGMA quick_check').all()
        .map((row) => String(Object.values(row || {})[0] || '').trim())
        .filter(Boolean);
    const checkpoint = source.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
    const checkpointBusy = Number(checkpoint?.busy || 0);
    if (checkpointBusy !== 0) {
      throw new Error(`Could not safely checkpoint the staged SQLite WAL (busy=${checkpointBusy}).`);
    }

    const initialCheck = quickCheck(source);
    if (initialCheck.length !== 1 || initialCheck[0].toLowerCase() !== 'ok') {
      console.warn(
        `[Turso bootstrap] Seed quick_check reported issues after WAL checkpoint; attempting a separate recovery copy: ${initialCheck.slice(0, 4).join('; ') || 'no result'}`,
      );
      recoveryPath = path.join(stagingDir, 'recovered.db');
      const escapedRecoveryPath = recoveryPath.replace(/'/g, "''");
      source.exec(`VACUUM INTO '${escapedRecoveryPath}'`);
      const recovered = new DatabaseSync(recoveryPath);
      const recoveredCheck = quickCheck(recovered);
      if (recoveredCheck.length !== 1 || recoveredCheck[0].toLowerCase() !== 'ok') {
        recovered.close();
        throw new Error(
          `Seed SQLite recovery copy also failed quick_check: ${recoveredCheck.slice(0, 4).join('; ') || 'no result'}`,
        );
      }

      const tableNames = source.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
      ).all().map((row) => String(row.name));
      for (const tableName of tableNames) {
        const quotedTable = quoteIdentifier(tableName);
        const originalCount = readCount(
          source.prepare(`SELECT COUNT(*) AS count FROM ${quotedTable}`).get().count,
        );
        const recoveredCount = readCount(
          recovered.prepare(`SELECT COUNT(*) AS count FROM ${quotedTable}`).get().count,
        );
        if (originalCount !== recoveredCount) {
          recovered.close();
          throw new Error(
            `Recovery row-count verification failed for ${tableName}: original=${originalCount}, recovered=${recoveredCount}.`,
          );
        }
      }
      source.close();
      source = recovered;
      console.info('[Turso bootstrap] Recovered seed copy passed integrity and row-count checks; original file was not overwritten.');
    }

    client = createClient({ url: databaseUrl, ...(authToken ? { authToken } : {}) });
    const remoteTablesResult = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    );
    const remoteTables = remoteTablesResult.rows.map((row) => String(row.name || ''));
    if (remoteTables.includes('apex90_turso_migration_meta')) {
      const marker = await client.execute({
        sql: "SELECT value FROM apex90_turso_migration_meta WHERE key = ?",
        args: ['seed_imported'],
      });
      if (marker.rows.length > 0) {
        console.info('[Turso bootstrap] Seed migration already completed; remote records were left untouched.');
      } else {
        throw new Error('Turso migration marker exists but is incomplete. Manual review is required.');
      }
    } else if (remoteTables.length > 0) {
      throw new Error(
        `Turso database is not empty (${remoteTables.slice(0, 8).join(', ')}). Refusing to overwrite or merge records automatically.`,
      );
    } else {
      const objects = source.prepare(
        "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND type IN ('table', 'index', 'trigger', 'view') ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 WHEN 'trigger' THEN 2 ELSE 3 END, name",
      ).all();

      const tables = objects.filter((item) => item.type === 'table');
      const indexesAndTriggers = objects.filter((item) => item.type === 'index' || item.type === 'trigger');
      const views = objects.filter((item) => item.type === 'view');
      const expectedCounts = {};

      for (const table of tables) {
        await client.execute(table.sql);
      }

      for (const table of tables) {
        const tableName = String(table.name);
        const quotedTable = quoteIdentifier(tableName);
        const columns = source.prepare(`PRAGMA table_info(${quotedTable})`).all()
          .map((column) => String(column.name));
        if (columns.length === 0) continue;

        const columnSql = columns.map(quoteIdentifier).join(', ');
        const selectSql = `SELECT ${columnSql} FROM ${quotedTable}`;
        const sourceCount = readCount(
          source.prepare(`SELECT COUNT(*) AS count FROM ${quotedTable}`).get().count,
        );
        expectedCounts[tableName] = sourceCount;

        const insertSql = `INSERT INTO ${quotedTable} (${columnSql}) VALUES (${columns.map(() => '?').join(', ')})`;
        const rows = source.prepare(selectSql).all();
        const chunkSize = 50;
        for (let offset = 0; offset < rows.length; offset += chunkSize) {
          const statements = rows.slice(offset, offset + chunkSize).map((row) => ({
            sql: insertSql,
            args: columns.map((column) => row[column] ?? null),
          }));
          await client.batch(statements, 'write');
        }

        const remoteCountResult = await client.execute(
          `SELECT COUNT(*) AS count FROM ${quotedTable}`,
        );
        const remoteCount = readCount(remoteCountResult.rows[0]?.count);
        if (remoteCount !== sourceCount) {
          throw new Error(
            `Row-count verification failed for ${tableName}: source=${sourceCount}, Turso=${remoteCount}.`,
          );
        }
        console.info(`[Turso bootstrap] Verified ${tableName}: ${remoteCount} rows`);
      }

      for (const object of [...indexesAndTriggers, ...views]) {
        await client.execute(object.sql);
      }

      await client.execute(
        'CREATE TABLE IF NOT EXISTS apex90_turso_migration_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
      );
      await client.batch(
        [
          {
            sql: 'INSERT OR REPLACE INTO apex90_turso_migration_meta (key, value) VALUES (?, ?)',
            args: ['seed_imported', new Date().toISOString()],
          },
          {
            sql: 'INSERT OR REPLACE INTO apex90_turso_migration_meta (key, value) VALUES (?, ?)',
            args: ['source_database', path.basename(seedPath)],
          },
          {
            sql: 'INSERT OR REPLACE INTO apex90_turso_migration_meta (key, value) VALUES (?, ?)',
            args: ['verified_row_counts', JSON.stringify(expectedCounts)],
          },
        ],
        'write',
      );

      console.info(
        `[Turso bootstrap] Imported and verified ${tables.length} tables. Existing remote data was not overwritten.`,
      );
    }
  } finally {
    source.close();
    if (client) client.close();
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}
