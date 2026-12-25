import { and, desc, eq } from 'drizzle-orm';
import { db, extractPgErrorMessage } from './index.ts';
import { savedPredictions, users } from './schema.ts';

/**
 * Authoritative user-profile & saved-prediction repository backed by
 * Google Cloud SQL (PostgreSQL via Drizzle ORM).
 */
export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
) {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) {
    throw new Error('User identifier is required.');
  }
  const cleanEmail = String(email || '').trim();
  const cleanName = displayName ? String(displayName).trim() : null;

  try {
    const [row] = await db
      .insert(users)
      .values({
        uid: cleanUid,
        email: cleanEmail,
        displayName: cleanName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          displayName: cleanName,
          updatedAt: new Date(),
        },
      })
      .returning();

    return row;
  } catch (error) {
    console.error('Database error in getOrCreateUser (PostgreSQL):', extractPgErrorMessage(error));
    throw new Error('Failed to sync user profile.', { cause: error });
  }
}

export async function findUserByUid(uid: string) {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) return null;
  try {
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.uid, cleanUid))
      .limit(1);
    return row ?? null;
  } catch (error) {
    console.error('Database error in findUserByUid (PostgreSQL):', extractPgErrorMessage(error));
    throw new Error('Failed to look up user profile.', { cause: error });
  }
}

export async function listSavedPredictionsForUid(uid: string) {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) return [];

  try {
    const rows = await db
      .select({
        id: savedPredictions.id,
        userId: savedPredictions.userId,
        matchTitle: savedPredictions.matchTitle,
        competition: savedPredictions.competition,
        kickoff: savedPredictions.kickoff,
        riskLevel: savedPredictions.riskLevel,
        bestPick: savedPredictions.bestPick,
        confidence: savedPredictions.confidence,
        notes: savedPredictions.notes,
        cardPayloadJson: savedPredictions.cardPayloadJson,
        createdAt: savedPredictions.createdAt,
      })
      .from(savedPredictions)
      .innerJoin(users, eq(savedPredictions.userId, users.id))
      .where(eq(users.uid, cleanUid))
      .orderBy(desc(savedPredictions.createdAt), desc(savedPredictions.id));

    return rows;
  } catch (error) {
    console.error(
      'Database error in listSavedPredictionsForUid (PostgreSQL):',
      extractPgErrorMessage(error),
    );
    throw new Error('Failed to load saved predictions.', { cause: error });
  }
}

export async function savePredictionForUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  matchTitle: string;
  competition: string;
  kickoff: string;
  riskLevel: string;
  bestPick: string;
  confidence: string;
  notes?: string;
  cardPayloadJson: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          uid: String(params.uid).trim(),
          email: String(params.email || '').trim(),
          displayName: params.displayName ? String(params.displayName).trim() : null,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: String(params.email || '').trim(),
            displayName: params.displayName ? String(params.displayName).trim() : null,
            updatedAt: new Date(),
          },
        })
        .returning();

      const [saved] = await tx
        .insert(savedPredictions)
        .values({
          userId: user.id,
          matchTitle: params.matchTitle,
          competition: params.competition,
          kickoff: params.kickoff,
          riskLevel: params.riskLevel,
          bestPick: params.bestPick,
          confidence: params.confidence,
          notes: params.notes ?? '',
          cardPayloadJson: params.cardPayloadJson,
        })
        .returning();

      return saved;
    });
  } catch (error) {
    console.error(
      'Database error in savePredictionForUser (PostgreSQL):',
      extractPgErrorMessage(error),
    );
    throw new Error('Failed to save match prediction.', { cause: error });
  }
}

export async function deleteSavedPredictionForUid(uid: string, predictionId: number) {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid || !Number.isInteger(predictionId) || predictionId <= 0) {
    return false;
  }

  try {
    const user = await findUserByUid(cleanUid);
    if (!user) return false;

    const deleted = await db
      .delete(savedPredictions)
      .where(
        and(
          eq(savedPredictions.id, predictionId),
          eq(savedPredictions.userId, user.id),
        ),
      )
      .returning({ id: savedPredictions.id });

    return deleted.length > 0;
  } catch (error) {
    console.error(
      'Database error in deleteSavedPredictionForUid (PostgreSQL):',
      extractPgErrorMessage(error),
    );
    throw new Error('Failed to remove saved prediction.', { cause: error });
  }
}
