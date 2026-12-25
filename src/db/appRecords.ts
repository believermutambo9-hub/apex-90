import crypto from 'node:crypto';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db, extractPgErrorMessage } from './index.ts';
import { userMemories, users, zmwSlipLegs, zmwSlips } from './schema.ts';
import { TIMEZONE } from '../../services/zambiaTime.js';
import { normalizeArchiveFixtureKey } from '../../services/predictionArchive.js';

export const PG_AGENT_MEMORY_TYPES = [
  'preference',
  'league_quirk',
  'team_note',
  'lesson_learned',
  'session_fact',
] as const;

const MAX_MEMORY_CONTENT_CHARS = 500;

function round2(n: unknown): number {
  return Number(((Number(n) || 0)).toFixed(2));
}

function formatCatTimestamp(dateInput: Date = new Date()): string {
  const safeDate = Number.isNaN(dateInput.getTime()) ? new Date() : dateInput;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(safeDate);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const hour = pick('hour') === '24' ? '00' : pick('hour');
  return `${pick('year')}-${pick('month')}-${pick('day')} ${hour}:${pick('minute')}:${pick('second')} CAT`;
}

function normalizeMemoryType(rawType = ''): string {
  const cleaned = String(rawType || '').trim().toLowerCase();
  return (PG_AGENT_MEMORY_TYPES as readonly string[]).includes(cleaned) ? cleaned : 'preference';
}

function deriveSubjectKey(content = '', explicitKey = ''): string {
  const rawKey = String(explicitKey || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\-_:. ]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (rawKey) return rawKey;

  const words = String(content || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 4);
  return words.length > 0 ? words.join('-').slice(0, 64) : 'manual-note';
}

async function resolveUserIdByUid(ownerUid: string, email?: string, displayName?: string | null) {
  const cleanUid = String(ownerUid || '').trim();
  if (!cleanUid) return null;

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.uid, cleanUid))
    .limit(1);

  if (existing) return existing.id;

  if (email !== undefined) {
    const [created] = await db
      .insert(users)
      .values({
        uid: cleanUid,
        email: String(email || '').trim(),
        displayName: displayName ? String(displayName).trim() : null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { updatedAt: new Date() },
      })
      .returning({ id: users.id });
    return created?.id ?? null;
  }

  return null;
}

function hydrateMemoryRow(row: typeof userMemories.$inferSelect) {
  return {
    id: row.id,
    memory_type: row.memoryType,
    subject_key: row.subjectKey,
    content: row.content,
    confidence: Number.isFinite(Number(row.confidence)) ? Number(row.confidence) : 1,
    source_ref: row.sourceRef,
    is_pinned: Boolean(row.isPinned),
    owner_uid: row.ownerUid,
    created_at_cat: row.createdAtCat,
    updated_at_cat: row.updatedAtCat,
    expires_at_cat: row.expiresAtCat ?? null,
  };
}

export async function listUserMemoriesPg(params: {
  type?: string;
  q?: string;
  pinned?: string | boolean;
  limit?: number;
  ownerUid?: string;
} = {}) {
  try {
    const clauses = [];
    const cleanOwner = String(params.ownerUid || '').trim();
    if (cleanOwner) {
      clauses.push(eq(userMemories.ownerUid, cleanOwner));
    }

    const cleanType = String(params.type || '').trim().toLowerCase();
    if (cleanType && cleanType !== 'all' && (PG_AGENT_MEMORY_TYPES as readonly string[]).includes(cleanType)) {
      clauses.push(eq(userMemories.memoryType, cleanType));
    }

    if (params.pinned === 'true' || params.pinned === true || params.pinned === '1') {
      clauses.push(eq(userMemories.isPinned, true));
    } else if (params.pinned === 'false' || params.pinned === false || params.pinned === '0') {
      clauses.push(eq(userMemories.isPinned, false));
    }

    const cleanQ = String(params.q || '').trim();
    if (cleanQ) {
      const escaped = cleanQ.replace(/[\\%_]/g, (m) => `\\${m}`);
      const pattern = `%${escaped}%`;
      clauses.push(
        or(
          ilike(userMemories.content, pattern),
          ilike(userMemories.subjectKey, pattern),
          ilike(userMemories.memoryType, pattern),
        ),
      );
    }

    const safeLimit = Math.max(1, Math.min(500, Number(params.limit) || 200));

    const rows = await db
      .select()
      .from(userMemories)
      .where(clauses.length > 0 ? and(...clauses) : undefined)
      .orderBy(desc(userMemories.isPinned), desc(userMemories.updatedAt), desc(userMemories.id))
      .limit(safeLimit);

    const countQuery = db
      .select({
        totalCount: sql<number>`count(*)::int`,
        pinnedCount: sql<number>`count(*) filter (where ${userMemories.isPinned} = true)::int`,
      })
      .from(userMemories);

    const [counts] = cleanOwner
      ? await countQuery.where(eq(userMemories.ownerUid, cleanOwner))
      : await countQuery;

    const totalCount = Number(counts?.totalCount || 0);
    const pinnedCount = Number(counts?.pinnedCount || 0);

    return {
      ok: true,
      totalCount,
      pinnedCount,
      unpinnedCount: Math.max(0, totalCount - pinnedCount),
      memories: rows.map(hydrateMemoryRow),
    };
  } catch (error) {
    console.error('Database error in listUserMemoriesPg:', extractPgErrorMessage(error));
    throw new Error('Failed to load long-term memories.', { cause: error });
  }
}

export async function createUserMemoryPg(params: {
  memory_type?: string;
  subject_key?: string;
  content: string;
  is_pinned?: boolean;
  owner_uid: string;
  owner_email?: string;
  owner_name?: string | null;
  confidence?: number;
  source_ref?: string;
  expires_at_cat?: string | null;
}) {
  const cleanContent = String(params.content || '').trim().replace(/\s+/g, ' ');
  if (!cleanContent) {
    return { ok: false, error: 'Memory content is required.' };
  }
  if (cleanContent.length > MAX_MEMORY_CONTENT_CHARS) {
    return {
      ok: false,
      error: `Memory content exceeds maximum length of ${MAX_MEMORY_CONTENT_CHARS} characters.`,
    };
  }

  const normType = normalizeMemoryType(params.memory_type || 'preference');
  const normKey = deriveSubjectKey(cleanContent, params.subject_key || '');
  const cleanOwnerUid = String(params.owner_uid || '').trim();
  const numConf = Number.isFinite(Number(params.confidence))
    ? Math.max(0.1, Math.min(1, Number(params.confidence)))
    : 1;
  const normSource = String(params.source_ref || 'manual_ui').trim().slice(0, 64) || 'manual_ui';
  const isPinned = Boolean(params.is_pinned);
  const nowCat = formatCatTimestamp();
  const normExpires = isPinned ? null : params.expires_at_cat ? String(params.expires_at_cat).trim() : null;

  try {
    const [existing] = await db
      .select()
      .from(userMemories)
      .where(
        and(
          eq(userMemories.ownerUid, cleanOwnerUid),
          eq(userMemories.memoryType, normType),
          sql`lower(${userMemories.subjectKey}) = lower(${normKey})`,
          sql`lower(${userMemories.content}) = lower(${cleanContent})`,
        ),
      )
      .limit(1);

    if (existing) {
      const nextPinned = existing.isPinned || isPinned;
      const [updated] = await db
        .update(userMemories)
        .set({
          confidence: Math.max(existing.confidence, numConf),
          sourceRef: normSource,
          isPinned: nextPinned,
          updatedAtCat: nowCat,
          expiresAtCat: nextPinned ? null : normExpires,
          updatedAt: new Date(),
        })
        .where(eq(userMemories.id, existing.id))
        .returning();

      return {
        ok: true,
        created: false,
        memory: hydrateMemoryRow(updated),
      };
    }

    const userId = await resolveUserIdByUid(cleanOwnerUid, params.owner_email, params.owner_name);

    const [created] = await db
      .insert(userMemories)
      .values({
        userId,
        ownerUid: cleanOwnerUid,
        memoryType: normType,
        subjectKey: normKey,
        content: cleanContent,
        confidence: numConf,
        sourceRef: normSource,
        isPinned,
        createdAtCat: nowCat,
        updatedAtCat: nowCat,
        expiresAtCat: normExpires,
      })
      .returning();

    return {
      ok: true,
      created: true,
      memory: hydrateMemoryRow(created),
    };
  } catch (error) {
    console.error('Database error in createUserMemoryPg:', extractPgErrorMessage(error));
    throw new Error('Failed to save memory note.', { cause: error });
  }
}

export async function setUserMemoryPinnedPg(
  id: string | number,
  isPinned: boolean,
  options: { ownerUid?: string; isAdmin?: boolean } = {},
) {
  const numId = Number.parseInt(String(id), 10);
  if (!Number.isInteger(numId) || numId <= 0) {
    return { ok: false, statusCode: 400, error: 'Valid numeric memory id is required.' };
  }

  try {
    const [existing] = await db
      .select({ id: userMemories.id, ownerUid: userMemories.ownerUid, expiresAtCat: userMemories.expiresAtCat })
      .from(userMemories)
      .where(eq(userMemories.id, numId))
      .limit(1);

    if (!existing) {
      return { ok: false, statusCode: 404, error: `Memory #${numId} not found.` };
    }
    if (!options.isAdmin && existing.ownerUid !== String(options.ownerUid || '').trim()) {
      return { ok: false, statusCode: 403, error: 'Forbidden: You do not own this memory note.' };
    }

    const [updated] = await db
      .update(userMemories)
      .set({
        isPinned: Boolean(isPinned),
        updatedAtCat: formatCatTimestamp(),
        expiresAtCat: isPinned ? null : existing.expiresAtCat,
        updatedAt: new Date(),
      })
      .where(eq(userMemories.id, numId))
      .returning();

    return { ok: true, memory: hydrateMemoryRow(updated) };
  } catch (error) {
    console.error('Database error in setUserMemoryPinnedPg:', extractPgErrorMessage(error));
    throw new Error('Failed to update memory pin state.', { cause: error });
  }
}

export async function deleteUserMemoryByIdPg(
  id: string | number,
  options: { ownerUid?: string; isAdmin?: boolean } = {},
) {
  const numId = Number.parseInt(String(id), 10);
  if (!Number.isInteger(numId) || numId <= 0) {
    return { ok: false, statusCode: 400, error: 'Valid numeric memory id is required.' };
  }

  try {
    const [existing] = await db
      .select({ id: userMemories.id, ownerUid: userMemories.ownerUid })
      .from(userMemories)
      .where(eq(userMemories.id, numId))
      .limit(1);

    if (!existing) {
      return { ok: false, statusCode: 404, error: `Memory #${numId} not found.` };
    }
    if (!options.isAdmin && existing.ownerUid !== String(options.ownerUid || '').trim()) {
      return { ok: false, statusCode: 403, error: 'Forbidden: You do not own this memory note.' };
    }

    await db.delete(userMemories).where(eq(userMemories.id, numId));
    return { ok: true, deleted: true, id: numId };
  } catch (error) {
    console.error('Database error in deleteUserMemoryByIdPg:', extractPgErrorMessage(error));
    throw new Error('Failed to delete memory.', { cause: error });
  }
}

export async function deleteUnpinnedMemoriesPg() {
  try {
    const clearedAtCat = formatCatTimestamp();
    return await db.transaction(async (tx) => {
      const deletedRows = await tx
        .delete(userMemories)
        .where(eq(userMemories.isPinned, false))
        .returning({ id: userMemories.id });

      const [pinnedCountRow] = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(userMemories)
        .where(eq(userMemories.isPinned, true));

      return {
        ok: true,
        deleted: deletedRows.length,
        remainingPinned: Number(pinnedCountRow?.cnt || 0),
        clearedAtCat,
      };
    });
  } catch (error) {
    console.error('Database error in deleteUnpinnedMemoriesPg:', extractPgErrorMessage(error));
    throw new Error('Failed to delete unpinned memories.', { cause: error });
  }
}

export async function exportAllMemoriesPg() {
  const res = await listUserMemoriesPg({ limit: 500 });
  return {
    app: 'APEX90',
    schemaVersion: 2,
    storage: 'postgresql',
    timezone: TIMEZONE,
    exportedAtCat: formatCatTimestamp(),
    count: res.memories.length,
    pinnedCount: res.pinnedCount,
    memories: res.memories,
  };
}

export async function importMemoriesBatchPg(
  rawMemories: unknown[],
  defaultOwnerUid = '',
) {
  if (!Array.isArray(rawMemories)) {
    return { ok: false, statusCode: 400, error: 'Expected "memories" array in JSON backup.' };
  }

  const nowCat = formatCatTimestamp();
  let imported = 0;
  let skipped = 0;
  let invalid = 0;

  try {
    await db.transaction(async (tx) => {
      for (const rawItem of rawMemories) {
        if (!rawItem || typeof rawItem !== 'object') {
          invalid += 1;
          continue;
        }
        const item = rawItem as Record<string, unknown>;
        const content = String(item.content || '').trim().replace(/\s+/g, ' ');
        if (!content || content.length > MAX_MEMORY_CONTENT_CHARS) {
          invalid += 1;
          continue;
        }

        const memoryType = normalizeMemoryType(String(item.memory_type || 'preference'));
        const subjectKey = deriveSubjectKey(content, String(item.subject_key || ''));
        const ownerUid = String(item.owner_uid || defaultOwnerUid || '').trim();
        const confidence = Number.isFinite(Number(item.confidence))
          ? Math.max(0.1, Math.min(1, Number(item.confidence)))
          : 0.9;
        const sourceRef = String(item.source_ref || 'json_import').trim().slice(0, 64) || 'json_import';
        const isPinned = Boolean(item.is_pinned);
        const createdAtCat =
          typeof item.created_at_cat === 'string' && item.created_at_cat.trim()
            ? item.created_at_cat.trim().slice(0, 40)
            : nowCat;
        const updatedAtCat =
          typeof item.updated_at_cat === 'string' && item.updated_at_cat.trim()
            ? item.updated_at_cat.trim().slice(0, 40)
            : nowCat;
        const expiresAtCat = isPinned
          ? null
          : typeof item.expires_at_cat === 'string' && item.expires_at_cat.trim()
            ? item.expires_at_cat.trim().slice(0, 40)
            : null;

        const [existing] = await tx
          .select({ id: userMemories.id, isPinned: userMemories.isPinned })
          .from(userMemories)
          .where(
            and(
              eq(userMemories.ownerUid, ownerUid),
              eq(userMemories.memoryType, memoryType),
              sql`lower(${userMemories.subjectKey}) = lower(${subjectKey})`,
              sql`lower(${userMemories.content}) = lower(${content})`,
            ),
          )
          .limit(1);

        if (existing) {
          if (isPinned && !existing.isPinned) {
            await tx
              .update(userMemories)
              .set({ isPinned: true, updatedAtCat: nowCat, expiresAtCat: null, updatedAt: new Date() })
              .where(eq(userMemories.id, existing.id));
          }
          skipped += 1;
          continue;
        }

        const [userRow] = ownerUid
          ? await tx.select({ id: users.id }).from(users).where(eq(users.uid, ownerUid)).limit(1)
          : [];

        await tx.insert(userMemories).values({
          userId: userRow?.id ?? null,
          ownerUid,
          memoryType,
          subjectKey,
          content,
          confidence,
          sourceRef,
          isPinned,
          createdAtCat,
          updatedAtCat,
          expiresAtCat,
        });
        imported += 1;
      }
    });

    return {
      ok: true,
      imported,
      skipped,
      invalid,
      total: rawMemories.length,
    };
  } catch (error) {
    console.error('Database error in importMemoriesBatchPg:', extractPgErrorMessage(error));
    throw new Error('Failed to import saved memories backup.', { cause: error });
  }
}

function hydrateSlipRow(
  slip: typeof zmwSlips.$inferSelect,
  legs: (typeof zmwSlipLegs.$inferSelect)[],
) {
  const slipType = slip.slipType === 'singles' ? 'singles' : 'multi';
  const perLegStake =
    slipType === 'singles' && legs.length > 0 ? round2(slip.stakeZmw / legs.length) : 0;

  return {
    id: slip.id,
    slipUuid: slip.slipUuid,
    ownerUid: slip.ownerUid,
    title: slip.title,
    slipType,
    stakeZmw: round2(slip.stakeZmw),
    combinedOdds: round2(slip.combinedOdds),
    potentialReturnZmw: round2(slip.potentialReturnZmw),
    payoutZmw: round2(slip.payoutZmw),
    netProfitZmw: round2(slip.netProfitZmw),
    status: String(slip.status || 'PENDING').toUpperCase(),
    sourceType: slip.sourceType || 'screenshot_queue',
    createdAtCat: slip.createdAtCat,
    settledAtCat: slip.settledAtCat || null,
    legs: legs.map((l) => ({
      id: l.id,
      slipId: l.slipId,
      legNumber: l.legNumber,
      fixtureKey: normalizeArchiveFixtureKey(l.homeTeam, l.awayTeam, l.matchDateCat),
      homeTeam: l.homeTeam,
      awayTeam: l.awayTeam,
      competition: l.competition,
      matchDateCat: l.matchDateCat,
      market: l.market,
      selection: l.selection,
      certaintyScore: round2(l.certaintyScore),
      odds: round2(l.odds),
      legStakeZmw: perLegStake,
      legStatus: String(l.status || 'PENDING').toUpperCase(),
      actualFtScore: null,
      settledAtCat: slip.settledAtCat || null,
    })),
  };
}

export interface CreateZmwSlipLegInput {
  homeTeam?: string;
  awayTeam?: string;
  competition?: string;
  matchDateCat?: string;
  market?: string;
  selection?: string;
  certaintyScore?: number;
  confidence?: number;
  odds?: number;
  fairOdds?: number;
}

export async function createZmwSlipPg(params: {
  title?: string;
  slipType?: string;
  stakeZmw?: number;
  legs?: CreateZmwSlipLegInput[];
  sourceType?: string;
  ownerUid: string;
  ownerEmail?: string;
  ownerName?: string | null;
}) {
  const cleanLegs = (Array.isArray(params.legs) ? params.legs : []).filter(
    (l) =>
      l &&
      String(l.homeTeam || '').trim() &&
      String(l.awayTeam || '').trim() &&
      String(l.selection || '').trim(),
  );
  if (cleanLegs.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'At least one verified leg is required to save a ZMW slip.',
    };
  }

  const cleanStake = Number(params.stakeZmw);
  if (!Number.isFinite(cleanStake) || cleanStake <= 0) {
    return { ok: false, statusCode: 400, error: 'Stake must be a positive ZMW amount.' };
  }

  const cleanType = params.slipType === 'singles' ? 'singles' : 'multi';
  const todayCat = formatCatTimestamp().slice(0, 10);
  const normalizedLegs = cleanLegs.map((l, idx) => {
    const odds = Math.max(1.01, Math.min(250, Number(l.odds) || Number(l.fairOdds) || 1.25));
    const certainty = Math.max(1, Math.min(100, Number(l.certaintyScore ?? l.confidence) || 76));
    return {
      legNumber: idx + 1,
      homeTeam: String(l.homeTeam).trim(),
      awayTeam: String(l.awayTeam).trim(),
      competition: String(l.competition || 'Global Football').trim(),
      matchDateCat: String(l.matchDateCat || '').trim() || todayCat,
      market: String(l.market || 'Match Market').trim(),
      selection: String(l.selection).trim(),
      certaintyScore: round2(certainty),
      odds: round2(odds),
    };
  });

  const combinedOdds =
    cleanType === 'multi'
      ? round2(normalizedLegs.reduce((acc, l) => acc * l.odds, 1))
      : round2(normalizedLegs.reduce((acc, l) => acc + l.odds, 0) / normalizedLegs.length);

  const potentialReturnZmw =
    cleanType === 'multi'
      ? round2(cleanStake * combinedOdds)
      : round2(
          normalizedLegs.reduce(
            (acc, l) => acc + round2(cleanStake / cleanLegs.length) * l.odds,
            0,
          ),
        );

  const createdAtCat = formatCatTimestamp();
  const slipUuid = `ZMW-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const cleanTitle =
    String(params.title || '').trim() ||
    `${cleanLegs.length}-Leg ${cleanType === 'singles' ? 'Singles' : 'Accumulator'} (${normalizedLegs[0].homeTeam} vs ${normalizedLegs[0].awayTeam}${cleanLegs.length > 1 ? ` +${cleanLegs.length - 1}` : ''})`;
  const cleanOwnerUid = String(params.ownerUid || '').trim();

  try {
    const userId = await resolveUserIdByUid(cleanOwnerUid, params.ownerEmail, params.ownerName);

    const { slipRow, legRows } = await db.transaction(async (tx) => {
      const [insertedSlip] = await tx
        .insert(zmwSlips)
        .values({
          userId,
          ownerUid: cleanOwnerUid,
          slipUuid,
          title: cleanTitle,
          slipType: cleanType,
          stakeZmw: round2(cleanStake),
          combinedOdds,
          potentialReturnZmw,
          payoutZmw: 0,
          netProfitZmw: 0,
          status: 'PENDING',
          sourceType: String(params.sourceType || 'screenshot_queue'),
          createdAtCat,
        })
        .returning();

      const insertedLegs = await tx
        .insert(zmwSlipLegs)
        .values(
          normalizedLegs.map((leg) => ({
            slipId: insertedSlip.id,
            legNumber: leg.legNumber,
            homeTeam: leg.homeTeam,
            awayTeam: leg.awayTeam,
            competition: leg.competition,
            matchDateCat: leg.matchDateCat,
            market: leg.market,
            selection: leg.selection,
            certaintyScore: leg.certaintyScore,
            odds: leg.odds,
            status: 'PENDING',
          })),
        )
        .returning();

      return { slipRow: insertedSlip, legRows: insertedLegs };
    });

    return {
      ok: true,
      slip: hydrateSlipRow(slipRow, legRows),
    };
  } catch (error) {
    console.error('Database error in createZmwSlipPg:', extractPgErrorMessage(error));
    throw new Error('Failed to save tracked ZMW slip.', { cause: error });
  }
}

export async function listZmwSlipsAndSummaryPg(params: {
  status?: string;
  limit?: number;
  ownerUid?: string;
} = {}) {
  try {
    const cleanOwner = String(params.ownerUid || '').trim();
    const allSlips = cleanOwner
      ? await db
          .select()
          .from(zmwSlips)
          .where(eq(zmwSlips.ownerUid, cleanOwner))
          .orderBy(desc(zmwSlips.id))
      : await db.select().from(zmwSlips).orderBy(desc(zmwSlips.id));

    let pendingSlips = 0;
    let wonSlips = 0;
    let lostSlips = 0;
    let voidSlips = 0;
    let totalStakedZmw = 0;
    let settledStakedZmw = 0;
    let totalReturnedZmw = 0;
    let netProfitZmw = 0;

    for (const s of allSlips) {
      const st = String(s.status || 'PENDING').toUpperCase();
      const stake = Number(s.stakeZmw) || 0;
      totalStakedZmw += stake;
      if (st === 'WON') {
        wonSlips += 1;
        settledStakedZmw += stake;
        totalReturnedZmw += Number(s.payoutZmw) || 0;
        netProfitZmw += Number(s.netProfitZmw) || 0;
      } else if (st === 'LOST') {
        lostSlips += 1;
        settledStakedZmw += stake;
        netProfitZmw += Number(s.netProfitZmw) || -stake;
      } else if (st === 'VOID') {
        voidSlips += 1;
        totalReturnedZmw += Number(s.payoutZmw) || stake;
      } else {
        pendingSlips += 1;
      }
    }

    const roiPct = settledStakedZmw > 0 ? round2((netProfitZmw / settledStakedZmw) * 100) : null;
    const cleanStatus = String(params.status || '').trim().toUpperCase();
    const safeLimit = Math.max(1, Math.min(100, Number.parseInt(String(params.limit), 10) || 40));

    const filteredSlips = allSlips
      .filter(
        (s) =>
          !['PENDING', 'WON', 'LOST', 'VOID'].includes(cleanStatus) ||
          String(s.status).toUpperCase() === cleanStatus,
      )
      .slice(0, safeLimit);

    const slipIds = filteredSlips.map((s) => s.id);
    const legsBySlip = new Map<number, (typeof zmwSlipLegs.$inferSelect)[]>();

    if (slipIds.length > 0) {
      const legRows = await db
        .select()
        .from(zmwSlipLegs)
        .where(inArray(zmwSlipLegs.slipId, slipIds))
        .orderBy(asc(zmwSlipLegs.legNumber), asc(zmwSlipLegs.id));

      for (const leg of legRows) {
        const list = legsBySlip.get(leg.slipId) || [];
        list.push(leg);
        legsBySlip.set(leg.slipId, list);
      }
    }

    return {
      ok: true,
      timezone: TIMEZONE,
      slips: filteredSlips.map((s) => hydrateSlipRow(s, legsBySlip.get(s.id) || [])),
      summary: {
        totalSlips: allSlips.length,
        pendingSlips,
        wonSlips,
        lostSlips,
        voidSlips,
        totalStakedZmw: round2(totalStakedZmw),
        settledStakedZmw: round2(settledStakedZmw),
        totalReturnedZmw: round2(totalReturnedZmw),
        netProfitZmw: round2(netProfitZmw),
        roiPct,
      },
    };
  } catch (error) {
    console.error('Database error in listZmwSlipsAndSummaryPg:', extractPgErrorMessage(error));
    throw new Error('Failed to load tracked ZMW slips.', { cause: error });
  }
}

export async function manualSettleZmwSlipPg(
  slipId: string | number,
  options: { status?: string; ownerUid?: string; isAdmin?: boolean } = {},
) {
  const idNum = Number.parseInt(String(slipId), 10);
  if (!Number.isInteger(idNum) || idNum <= 0) {
    return { ok: false, statusCode: 400, error: 'Valid numeric slip id is required.' };
  }

  const nextStatus = String(options.status || '').trim().toUpperCase();
  if (!['WON', 'LOST', 'VOID'].includes(nextStatus)) {
    return { ok: false, statusCode: 400, error: 'Status must be WON, LOST, or VOID.' };
  }

  try {
    const [slip] = await db.select().from(zmwSlips).where(eq(zmwSlips.id, idNum)).limit(1);
    if (!slip) {
      return { ok: false, statusCode: 404, error: `Slip #${idNum} not found.` };
    }
    if (!options.isAdmin && slip.ownerUid !== String(options.ownerUid || '').trim()) {
      return { ok: false, statusCode: 403, error: 'Forbidden: You do not own this ZMW slip.' };
    }

    const stake = Number(slip.stakeZmw) || 0;
    const odds = Number(slip.combinedOdds) || 1;
    const payout = nextStatus === 'WON' ? round2(stake * odds) : nextStatus === 'VOID' ? round2(stake) : 0;
    const profit = nextStatus === 'WON' ? round2(payout - stake) : nextStatus === 'LOST' ? round2(-stake) : 0;
    const settledAtCat = formatCatTimestamp();

    const { updated, legs } = await db.transaction(async (tx) => {
      const [updatedSlip] = await tx
        .update(zmwSlips)
        .set({
          status: nextStatus,
          payoutZmw: payout,
          netProfitZmw: profit,
          settledAtCat,
        })
        .where(eq(zmwSlips.id, idNum))
        .returning();

      await tx
        .update(zmwSlipLegs)
        .set({ status: nextStatus })
        .where(and(eq(zmwSlipLegs.slipId, idNum), eq(zmwSlipLegs.status, 'PENDING')));

      const updatedLegs = await tx
        .select()
        .from(zmwSlipLegs)
        .where(eq(zmwSlipLegs.slipId, idNum))
        .orderBy(asc(zmwSlipLegs.legNumber), asc(zmwSlipLegs.id));

      return { updated: updatedSlip, legs: updatedLegs };
    });

    return { ok: true, slip: hydrateSlipRow(updated, legs) };
  } catch (error) {
    console.error('Database error in manualSettleZmwSlipPg:', extractPgErrorMessage(error));
    throw new Error('Failed to settle ZMW slip.', { cause: error });
  }
}

export async function deleteZmwSlipPg(
  slipId: string | number,
  options: { ownerUid?: string; isAdmin?: boolean } = {},
) {
  const idNum = Number.parseInt(String(slipId), 10);
  if (!Number.isInteger(idNum) || idNum <= 0) {
    return { ok: false, statusCode: 400, error: 'Valid numeric slip id is required.' };
  }

  try {
    const [existing] = await db
      .select({ id: zmwSlips.id, ownerUid: zmwSlips.ownerUid })
      .from(zmwSlips)
      .where(eq(zmwSlips.id, idNum))
      .limit(1);

    if (!existing) {
      return { ok: false, statusCode: 404, error: `Slip #${idNum} not found.` };
    }
    if (!options.isAdmin && existing.ownerUid !== String(options.ownerUid || '').trim()) {
      return { ok: false, statusCode: 403, error: 'Forbidden: You do not own this ZMW slip.' };
    }

    const deleted = await db
      .delete(zmwSlips)
      .where(eq(zmwSlips.id, idNum))
      .returning({ id: zmwSlips.id });

    if (deleted.length === 0) {
      return { ok: false, statusCode: 404, error: `Slip #${idNum} not found.` };
    }

    return { ok: true };
  } catch (error) {
    console.error('Database error in deleteZmwSlipPg:', extractPgErrorMessage(error));
    throw new Error('Failed to delete ZMW slip.', { cause: error });
  }
}
