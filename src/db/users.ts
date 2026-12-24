import {
  deleteSavedPredictionByUid,
  insertSavedPrediction,
  listSavedPredictionsByUid,
  upsertAppUser,
} from '../../services/memoryService.js';

/**
 * Authoritative user-profile & saved-prediction repository backed by SQLite
 * (`data/football_memory.db` via `services/memoryService.js`).
 * Removes runtime dependency on unconfigured PostgreSQL env vars (`SQL_HOST`, etc.).
 */
export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
) {
  try {
    return upsertAppUser(uid, email, displayName ?? null);
  } catch (error) {
    console.error('Database error in getOrCreateUser (SQLite):', error);
    throw new Error('Failed to sync user profile.', { cause: error });
  }
}

export async function listSavedPredictionsForUid(uid: string) {
  try {
    return listSavedPredictionsByUid(uid);
  } catch (error) {
    console.error('Database error in listSavedPredictionsForUid (SQLite):', error);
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
    return insertSavedPrediction({
      uid: params.uid,
      email: params.email,
      displayName: params.displayName ?? null,
      matchTitle: params.matchTitle,
      competition: params.competition,
      kickoff: params.kickoff,
      riskLevel: params.riskLevel,
      bestPick: params.bestPick,
      confidence: params.confidence,
      notes: params.notes ?? '',
      cardPayloadJson: params.cardPayloadJson,
    });
  } catch (error) {
    console.error('Database error in savePredictionForUser (SQLite):', error);
    throw new Error('Failed to save match prediction.', { cause: error });
  }
}

export async function deleteSavedPredictionForUid(uid: string, predictionId: number) {
  try {
    return deleteSavedPredictionByUid(uid, predictionId);
  } catch (error) {
    console.error('Database error in deleteSavedPredictionForUid (SQLite):', error);
    throw new Error('Failed to remove saved prediction.', { cause: error });
  }
}
