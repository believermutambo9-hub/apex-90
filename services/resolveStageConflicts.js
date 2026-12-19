// services/resolveStageConflicts.js

const FRESHNESS_HOURS = 48;

function isFresh(publishedAt, now = new Date()) {
  if (!publishedAt) return false;
  const publishedMs = new Date(publishedAt).getTime();
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (Number.isNaN(publishedMs) || Number.isNaN(nowMs)) return false;
  const ageMs = nowMs - publishedMs;
  return ageMs >= 0 && ageMs <= FRESHNESS_HOURS * 60 * 60 * 1000;
}

export function resolveStageConflicts(matchContext, now = new Date()) {
  const { stage2_api = {}, stage3_web_search = {} } = matchContext || {};
  const conflicts = [];
  const verifiedNotes = [];
  let forcePassReview = false;

  const apiMissing = new Set(
    (stage2_api.missing_players || [])
      .map((p) => String(p || '').split('(')[0].trim().toLowerCase())
      .filter(Boolean),
  );

  for (const note of stage3_web_search.fresh_notes || []) {
    const claimLower = String(note?.claim || '').toLowerCase();

    // 1. Discard stale web results
    if (!isFresh(note?.published_at, now)) {
      conflicts.push({
        type: 'STALE_SOURCE',
        claim: note?.claim || '',
        resolution: 'DISCARDED_WEB_NOTE',
        reason: `Published more than ${FRESHNESS_HOURS}h ago`,
      });
      continue;
    }

    // 2. Check if web note mentions a player listed as missing in Stage 2 API
    const matchedPlayer = [...apiMissing].find((name) => name && claimLower.includes(name));

    if (matchedPlayer) {
      if (stage2_api.lineups_confirmed) {
        // Rule 1: Official API lineups always beat web rumors
        conflicts.push({
          type: 'LINEUP_CONFLICT',
          player: matchedPlayer,
          resolution: 'TRUST_STAGE2_API',
          reason: 'Official matchday lineups are already confirmed.',
        });
      } else if (note.confidence === 'HIGH') {
        // Rule 2: Fresh, high-confidence press conference overrides unconfirmed API flag
        verifiedNotes.push({ ...note, status: 'OVERRIDES_UNCONFIRMED_API' });
        conflicts.push({
          type: 'PRE_LINEUP_UPDATE',
          player: matchedPlayer,
          resolution: 'FLAG_FOR_STAGE4_ADJUSTMENT',
          reason: 'High-confidence fresh web update contradicts unconfirmed API status.',
        });
      } else {
        // Rule 3: Low-confidence contradiction triggers "Zero Guesses" review
        forcePassReview = true;
        conflicts.push({
          type: 'UNRESOLVED_CONTRADICTION',
          player: matchedPlayer,
          resolution: 'FORCE_PASS_REVIEW',
          reason: 'Conflicting API and low-confidence web report before official lineups.',
        });
      }
      continue;
    }

    // Non-conflicting fresh note passes straight through
    verifiedNotes.push({ ...note, status: 'VERIFIED' });
  }

  return {
    ...matchContext,
    stage3_web_search: {
      ...stage3_web_search,
      fresh_notes: verifiedNotes,
      conflicts_detected: conflicts,
      force_pass_review: forcePassReview,
    },
  };
}
