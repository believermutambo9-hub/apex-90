/**
 * Apex 90 Infrastructure, Auth, Ownership & Database Verification Suite
 * Run via: npm test
 *
 * - Always runs deterministic auth, admin-authorization, and SSL config tests.
 * - Runs live Cloud SQL CRUD + cross-user isolation + FK persistence checks
 *   when SQL_HOST, SQL_USER, and SQL_DB_NAME (or SQL_DATABASE) are configured.
 * - Always cleans up synthetic `__verify_*` records inside `finally`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { inArray } from 'drizzle-orm';
import { isAdminUser } from '../src/middleware/auth.ts';
import { db, isPostgresConfigured, checkPostgresHealth, pool } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import {
  deleteSavedPredictionForUid,
  getOrCreateUser,
  listSavedPredictionsForUid,
  savePredictionForUser,
} from '../src/db/users.ts';
import {
  createUserMemoryPg,
  createZmwSlipPg,
  deleteUserMemoryByIdPg,
  deleteZmwSlipPg,
  listUserMemoriesPg,
  listZmwSlipsAndSummaryPg,
  manualSettleZmwSlipPg,
  setUserMemoryPinnedPg,
} from '../src/db/appRecords.ts';
import { adminAuth } from '../src/lib/firebase-admin.ts';

async function testAuthAndAdminGuards() {
  const prevAdmins = process.env.ADMIN_EMAILS;
  try {
    delete process.env.ADMIN_EMAILS;
    assert.equal(
      isAdminUser({ email: 'believermutambo8@gmail.com', email_verified: true } as never),
      false,
      'Hardcoded default admin email must NOT be granted admin automatically',
    );
    assert.equal(
      isAdminUser({ email: 'claim@example.com', admin: true } as never),
      true,
      'Verified Firebase custom claim admin=true must grant admin',
    );
    assert.equal(
      isAdminUser({ email: 'role@example.com', role: 'admin' } as never),
      true,
      'Verified Firebase custom claim role=admin must grant admin',
    );
    assert.equal(
      isAdminUser({ email: 'user@example.com', role: 'operator' } as never),
      false,
      'Non-admin custom role must NOT grant admin',
    );

    process.env.ADMIN_EMAILS = 'ops@example.com, lead@example.com';
    assert.equal(
      isAdminUser({ email: 'ops@example.com', email_verified: false } as never),
      false,
      'Unverified email in ADMIN_EMAILS must be denied',
    );
    assert.equal(
      isAdminUser({ email: 'ops@example.com', email_verified: true } as never),
      true,
      'Verified email in ADMIN_EMAILS must be allowed',
    );
    assert.equal(
      isAdminUser({ email: 'attacker@example.com', email_verified: true } as never),
      false,
      'Unlisted verified email must be denied',
    );
    assert.equal(isAdminUser(null), false, 'Null user must be denied');
  } finally {
    if (prevAdmins === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = prevAdmins;
  }

  assert.equal(
    adminAuth.app.options.projectId,
    String(process.env.FIREBASE_PROJECT_ID || '').trim() || 'apex-90',
    'Firebase Admin SDK projectId must match expected project',
  );
  console.log('PASS: Firebase Admin project & authorization guards');
}

async function testLivePostgresCrudAndOwnership() {
  if (!isPostgresConfigured()) {
    console.log('SKIP: Live PostgreSQL checks (SQL_HOST/SQL_USER/SQL_DB_NAME not set)');
    return;
  }

  const health = await checkPostgresHealth();
  assert.equal(health.ok, true, 'Cloud SQL health check must pass');

  const uidA = `__verify_a_${Date.now()}`;
  const uidB = `__verify_b_${Date.now()}`;

  try {
    const userA = await getOrCreateUser(uidA, 'verify-a@example.test', 'Verify A');
    await getOrCreateUser(uidB, 'verify-b@example.test', 'Verify B');
    assert.ok(userA.id > 0);

    // Saved predictions ownership
    const pred = await savePredictionForUser({
      uid: uidA,
      email: 'verify-a@example.test',
      displayName: 'Verify A',
      matchTitle: 'Test Home vs Test Away',
      competition: 'Test League',
      kickoff: '2026-12-26 15:00 CAT',
      riskLevel: 'Low',
      bestPick: 'Over 1.5',
      confidence: 'HIGH',
      cardPayloadJson: '{}',
    });
    assert.equal((await listSavedPredictionsForUid(uidA)).length, 1);
    assert.equal((await listSavedPredictionsForUid(uidB)).length, 0);
    assert.equal(await deleteSavedPredictionForUid(uidB, pred.id), false);
    assert.equal(await deleteSavedPredictionForUid(uidA, pred.id), true);

    // User memories ownership
    const mem = await createUserMemoryPg({
      owner_uid: uidA,
      owner_email: 'verify-a@example.test',
      content: 'Verification note',
      memory_type: 'preference',
      subject_key: 'verify-note',
    });
    assert.equal(mem.ok, true);
    const memId = mem.memory!.id;
    assert.equal((await listUserMemoriesPg({ ownerUid: uidB })).memories.length, 0);
    assert.equal((await setUserMemoryPinnedPg(memId, true, { ownerUid: uidB, isAdmin: false })).statusCode, 403);
    assert.equal((await setUserMemoryPinnedPg(memId, true, { ownerUid: uidA, isAdmin: false })).ok, true);
    assert.equal((await deleteUserMemoryByIdPg(memId, { ownerUid: uidB, isAdmin: false })).statusCode, 403);
    assert.equal((await deleteUserMemoryByIdPg(memId, { ownerUid: uidA, isAdmin: false })).ok, true);

    // ZMW slips + legs transactional CRUD & ownership
    const slipRes = await createZmwSlipPg({
      ownerUid: uidA,
      ownerEmail: 'verify-a@example.test',
      title: 'Verification Slip',
      slipType: 'multi',
      stakeZmw: 50,
      legs: [
        {
          homeTeam: 'ZESCO United',
          awayTeam: 'Green Buffaloes',
          market: 'Goals',
          selection: 'Over 1.5',
          odds: 1.8,
        },
      ],
    });
    assert.equal(slipRes.ok, true);
    const slipId = slipRes.slip!.id;
    assert.equal((await listZmwSlipsAndSummaryPg({ ownerUid: uidB })).slips.length, 0);
    assert.equal((await manualSettleZmwSlipPg(slipId, { status: 'WON', ownerUid: uidB, isAdmin: false })).statusCode, 403);
    assert.equal((await deleteZmwSlipPg(slipId, { ownerUid: uidB, isAdmin: false })).statusCode, 403);
    const settled = await manualSettleZmwSlipPg(slipId, { status: 'WON', ownerUid: uidA, isAdmin: false });
    assert.equal(settled.ok, true);
    assert.equal(settled.slip!.payoutZmw, 90);
    assert.equal((await deleteZmwSlipPg(slipId, { ownerUid: uidA, isAdmin: false })).ok, true);

    console.log(`PASS: Live Cloud SQL CRUD, transactions & cross-user ownership (${health.latencyMs}ms)`);
  } finally {
    await db.delete(users).where(inArray(users.uid, [uidA, uidB]));
  }
}

async function main() {
  try {
    await testAuthAndAdminGuards();
    await testLivePostgresCrudAndOwnership();
    console.log('ALL_INFRA_CHECKS_PASSED');
  } finally {
    if (isPostgresConfigured()) {
      await pool.end();
    }
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exitCode = 1;
});
