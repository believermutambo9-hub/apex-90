/**
 * Apex 90 — Safe SQLite → Google Cloud SQL (PostgreSQL) Migration Script
 *
 * Dry-run by default. Pass `--apply` to write records into PostgreSQL.
 *   Dry-run: npx tsx scripts/migrateSqliteToPostgres.ts
 *   Apply:   npx tsx scripts/migrateSqliteToPostgres.ts --apply
 *
 * Safety guarantees:
 *   - Never deletes or modifies the source SQLite database.
 *   - Uses transactions and conflict-safe upserts (`onConflictDoNothing` / `onConflictDoUpdate`).
 *   - Prints exact source vs destination counts for verification.
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { eq, sql } from 'drizzle-orm';
import { db, isPostgresConfigured, pool } from '../src/db/index.ts';
import {
  savedPredictions,
  stage4Verdicts,
  userMemories,
  users,
  verifiedArchive,
  zmwSlipLegs,
  zmwSlips,
} from '../src/db/schema.ts';

const APPLY = process.argv.includes('--apply');

// These core football datasets are not yet mapped into PostgreSQL. Refuse an
// apply-mode migration while any contain data, rather than silently declaring
// a partial migration successful.
const UNMAPPED_SQLITE_TABLES = [
  'match_history',
  'historical_matches',
  'historical_match_stats',
  'live_matches_state',
  'search_intel_archive',
  'prediction_ledger',
  'backfill_progress',
  'chat_sessions',
  'team_elo_ratings',
  'provider_lookup_cache',
  'provider_cooldowns',
  'prediction_runs',
  'verified_prediction_archive',
  'team_crests',
  'fixtures_snapshot',
  'market_odds_snapshots',
  'conversation_turns',
] as const;
const SQLITE_PATH = path.resolve(process.env.FOOTBALL_DB_PATH || './data/football_memory.db');

function hasTable(sqlite: DatabaseSync, name: string): boolean {
  const row = sqlite
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`)
    .get(name) as { name?: string } | undefined;
  return Boolean(row?.name);
}

function countTable(sqlite: DatabaseSync, name: string): number {
  if (!hasTable(sqlite, name)) return 0;
  const row = sqlite.prepare(`SELECT COUNT(*) AS cnt FROM "${name}"`).get() as { cnt?: number };
  return Number(row?.cnt || 0);
}

async function pgCounts() {
  const [u] = await db.select({ cnt: sql<number>`count(*)::int` }).from(users);
  const [sp] = await db.select({ cnt: sql<number>`count(*)::int` }).from(savedPredictions);
  const [um] = await db.select({ cnt: sql<number>`count(*)::int` }).from(userMemories);
  const [zs] = await db.select({ cnt: sql<number>`count(*)::int` }).from(zmwSlips);
  const [zsl] = await db.select({ cnt: sql<number>`count(*)::int` }).from(zmwSlipLegs);
  const [va] = await db.select({ cnt: sql<number>`count(*)::int` }).from(verifiedArchive);
  const [s4] = await db.select({ cnt: sql<number>`count(*)::int` }).from(stage4Verdicts);
  return {
    users: u.cnt,
    saved_predictions: sp.cnt,
    user_memories: um.cnt,
    zmw_slips: zs.cnt,
    zmw_slip_legs: zsl.cnt,
    verified_archive: va.cnt,
    stage4_verdicts: s4.cnt,
  };
}

async function main() {
  console.log(`Apex 90 SQLite → PostgreSQL Migration (${APPLY ? 'APPLY' : 'DRY-RUN'})`);
  console.log(`Source SQLite path: ${SQLITE_PATH}`);

  if (!fs.existsSync(SQLITE_PATH)) {
    console.log('No SQLite file found at source path. Nothing to migrate.');
    return;
  }
  if (!isPostgresConfigured()) {
    throw new Error('PostgreSQL environment variables (SQL_HOST, SQL_USER, SQL_DB_NAME/SQL_DATABASE) are not configured.');
  }

  const sqlite = new DatabaseSync(SQLITE_PATH, { readOnly: true });
  try {
    const sourceCounts = {
      app_users: countTable(sqlite, 'app_users'),
      saved_predictions: countTable(sqlite, 'saved_predictions'),
      agent_memories: countTable(sqlite, 'agent_memories'),
      zmw_slips: countTable(sqlite, 'zmw_slips'),
      zmw_slip_legs: countTable(sqlite, 'zmw_slip_legs'),
      verified_prediction_archive: countTable(sqlite, 'verified_prediction_archive'),
      stage4_verdicts: countTable(sqlite, 'stage4_verdicts'),
    };
    const unmappedCounts = Object.fromEntries(
      UNMAPPED_SQLITE_TABLES.map((tableName) => [tableName, countTable(sqlite, tableName)]),
    );
    const nonEmptyUnmapped = Object.entries(unmappedCounts).filter(([, count]) => Number(count) > 0);
    const beforePg = await pgCounts();

    console.log('\nSource SQLite row counts:', sourceCounts);
    console.log('Unmapped source table row counts:', unmappedCounts);
    console.log('Target PostgreSQL counts (before):', beforePg);

    if (APPLY && nonEmptyUnmapped.length > 0) {
      const summary = nonEmptyUnmapped.map(([name, count]) => `${name}=${count}`).join(', ');
      throw new Error(
        `Migration blocked: core SQLite datasets are not yet mapped to PostgreSQL (${summary}). Source data was not modified.`,
      );
    }

    if (!APPLY) {
      console.log('\nDry-run complete. Re-run with `--apply` to execute the migration.');
      return;
    }

    const uidToPgUserId = new Map<string, number>();

    await db.transaction(async (tx) => {
      if (hasTable(sqlite, 'app_users')) {
        const rows = sqlite.prepare(`SELECT uid, email, display_name FROM app_users`).all() as Array<{
          uid: string;
          email?: string;
          display_name?: string | null;
        }>;
        for (const r of rows) {
          if (!r.uid) continue;
          const [upserted] = await tx
            .insert(users)
            .values({
              uid: String(r.uid),
              email: String(r.email || ''),
              displayName: r.display_name ? String(r.display_name) : null,
            })
            .onConflictDoUpdate({
              target: users.uid,
              set: {
                email: String(r.email || ''),
                displayName: r.display_name ? String(r.display_name) : null,
                updatedAt: new Date(),
              },
            })
            .returning({ id: users.id, uid: users.uid });
          uidToPgUserId.set(upserted.uid, upserted.id);
        }
      }

      if (hasTable(sqlite, 'saved_predictions')) {
        const rows = sqlite
          .prepare(`SELECT * FROM saved_predictions ORDER BY id ASC`)
          .all() as Array<Record<string, unknown>>;
        for (const r of rows) {
          const uid = String(r.user_uid || r.uid || '').trim();
          if (!uid) continue;
          let pgUserId = uidToPgUserId.get(uid);
          if (!pgUserId) {
            const [existingUser] = await tx
              .select({ id: users.id })
              .from(users)
              .where(eq(users.uid, uid))
              .limit(1);
            pgUserId = existingUser?.id;
          }
          if (!pgUserId) continue;

          await tx.insert(savedPredictions).values({
            userId: pgUserId,
            matchTitle: String(r.match_title || 'Match'),
            competition: String(r.competition || 'Football'),
            kickoff: String(r.kickoff || 'TBD'),
            riskLevel: String(r.risk_level || 'Medium'),
            bestPick: String(r.best_pick || ''),
            confidence: String(r.confidence || ''),
            notes: String(r.notes || ''),
            cardPayloadJson: String(r.card_payload_json || '{}'),
          });
        }
      }

      if (hasTable(sqlite, 'agent_memories')) {
        const rows = sqlite
          .prepare(`SELECT * FROM agent_memories ORDER BY id ASC`)
          .all() as Array<Record<string, unknown>>;
        for (const r of rows) {
          const ownerUid = String(r.owner_uid || '').trim();
          await tx.insert(userMemories).values({
            userId: ownerUid ? uidToPgUserId.get(ownerUid) ?? null : null,
            ownerUid,
            memoryType: String(r.memory_type || 'preference'),
            subjectKey: String(r.subject_key || 'migrated-note'),
            content: String(r.content || ''),
            confidence: Number(r.confidence ?? 0.9),
            sourceRef: String(r.source_ref || 'sqlite_migration'),
            isPinned: Number(r.is_pinned) === 1,
            createdAtCat: String(r.created_at_cat || ''),
            updatedAtCat: String(r.updated_at_cat || ''),
            expiresAtCat: r.expires_at_cat ? String(r.expires_at_cat) : null,
          });
        }
      }

      if (hasTable(sqlite, 'zmw_slips')) {
        const slips = sqlite
          .prepare(`SELECT * FROM zmw_slips ORDER BY id ASC`)
          .all() as Array<Record<string, unknown>>;
        for (const s of slips) {
          const slipUuid = String(s.slip_uuid || '').trim();
          if (!slipUuid) continue;
          const ownerUid = String(s.owner_uid || '').trim();
          const [insertedSlip] = await tx
            .insert(zmwSlips)
            .values({
              userId: ownerUid ? uidToPgUserId.get(ownerUid) ?? null : null,
              ownerUid,
              slipUuid,
              title: String(s.title || 'Apex 90 Slip'),
              slipType: String(s.slip_type || 'multi'),
              stakeZmw: Number(s.stake_zmw || 0),
              combinedOdds: Number(s.combined_odds || 1),
              potentialReturnZmw: Number(s.potential_return_zmw || 0),
              payoutZmw: Number(s.payout_zmw || 0),
              netProfitZmw: Number(s.net_profit_zmw || 0),
              status: String(s.status || 'PENDING'),
              sourceType: String(s.source_type || 'sqlite_migration'),
              createdAtCat: String(s.created_at_cat || ''),
              settledAtCat: s.settled_at_cat ? String(s.settled_at_cat) : null,
            })
            .onConflictDoNothing({ target: zmwSlips.slipUuid })
            .returning({ id: zmwSlips.id });

          if (insertedSlip && hasTable(sqlite, 'zmw_slip_legs')) {
            const legs = sqlite
              .prepare(`SELECT * FROM zmw_slip_legs WHERE slip_id = ? ORDER BY id ASC`)
              .all(Number(s.id)) as Array<Record<string, unknown>>;
            if (legs.length > 0) {
              await tx.insert(zmwSlipLegs).values(
                legs.map((l, idx) => ({
                  slipId: insertedSlip.id,
                  legNumber: idx + 1,
                  homeTeam: String(l.home_team || ''),
                  awayTeam: String(l.away_team || ''),
                  competition: String(l.competition || 'Football'),
                  matchDateCat: String(l.match_date_cat || ''),
                  market: String(l.market || 'Match Market'),
                  selection: String(l.selection || ''),
                  certaintyScore: Number(l.certainty_score || 0),
                  odds: Number(l.odds || 1.25),
                  status: String(l.leg_status || l.status || 'PENDING'),
                })),
              );
            }
          }
        }
      }

      if (hasTable(sqlite, 'stage4_verdicts')) {
        const rows = sqlite
          .prepare(`SELECT * FROM stage4_verdicts`)
          .all() as Array<Record<string, unknown>>;
        for (const r of rows) {
          const fixtureId = String(r.fixture_id || '').trim();
          if (!fixtureId) continue;
          await tx
            .insert(stage4Verdicts)
            .values({
              fixtureId,
              homeTeam: String(r.home_team || ''),
              awayTeam: String(r.away_team || ''),
              competition: String(r.competition || ''),
              decision: String(r.decision || 'PASS'),
              confidenceBand: String(r.confidence_band || 'NO_EDGE'),
              flagged: Boolean(r.flagged),
              verdictPayloadJson: String(r.verdict_payload_json || '{}'),
              savedAtCat: String(r.saved_at_cat || ''),
            })
            .onConflictDoNothing({ target: stage4Verdicts.fixtureId });
        }
      }
    });

    const afterPg = await pgCounts();
    console.log('\nTarget PostgreSQL counts (after):', afterPg);
    console.log('Migration complete. Source SQLite file was left untouched.');
  } finally {
    sqlite.close();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
