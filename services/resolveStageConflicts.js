// services/resolveStageConflicts.js

import { evaluateTeamPropSlipsGate } from './teamPropsService.js';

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
  const { stage1_historical = {}, stage2_api = {}, stage3_web_search = {} } = matchContext || {};
  const conflicts = [];
  const verifiedNotes = [];
  let forcePassReview = false;

  // 0. Enforce PASS when upstream Stage 2 API or Stage 1 Historical data is empty/unverified/stale
  const s2Status = String(stage2_api?.status || '').trim().toUpperCase();
  const unverifiedStatuses = new Set(['NO_DATA', 'UNVERIFIED', 'COOLDOWN', 'STALE', 'MISSING', 'ERROR', 'EMPTY']);
  if (!s2Status || unverifiedStatuses.has(s2Status) || stage2_api?.is_stale === true || stage2_api?.stale === true) {
    forcePassReview = true;
    conflicts.push({
      type: s2Status === 'NO_DATA' || s2Status === 'EMPTY' ? 'NO_DATA' : 'UNVERIFIED_SOURCE',
      resolution: 'FORCE_PASS_REVIEW',
      reason: `Stage 2 API status is ${s2Status || 'MISSING'}${stage2_api?.is_stale || stage2_api?.stale ? ' (stale)' : ''}; enforcing PASS per Zero Guesses Gate.`,
    });
  }

  const s1HomeEmpty = Array.isArray(stage1_historical?.home_last_5) && stage1_historical.home_last_5.length === 0;
  const s1AwayEmpty = Array.isArray(stage1_historical?.away_last_5) && stage1_historical.away_last_5.length === 0;
  const s1Status = String(stage1_historical?.status || '').trim().toUpperCase();
  if (unverifiedStatuses.has(s1Status) || (s1HomeEmpty && s1AwayEmpty && stage1_historical?.home_last_5 !== undefined)) {
    forcePassReview = true;
    conflicts.push({
      type: 'NO_DATA',
      resolution: 'FORCE_PASS_REVIEW',
      reason: `Stage 1 historical database returned no verified form records (${s1Status || 'NO_DATA'}); enforcing PASS.`,
    });
  }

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

  // 3. Evaluate TEAMS_PROPS lock & baseline guards (Zero Guesses Gate)
  const rawTeamPropMarkets = Array.isArray(stage2_api?.team_prop_markets) ? stage2_api.team_prop_markets : [];
  const rawTeamPropBaselines =
    stage1_historical?.team_prop_baselines && typeof stage1_historical.team_prop_baselines === 'object'
      ? stage1_historical.team_prop_baselines
      : {};
  const { lockedTeamProps, eligibleTeamProps } = evaluateTeamPropSlipsGate({
    teamPropMarkets: rawTeamPropMarkets,
    teamPropBaselines: rawTeamPropBaselines,
  });

  // Only force overall matchContext forcePassReview if a TEAMS_PROPS market is explicitly targeted
  const requestedTeamPropKey = String(matchContext?.target_market_key || '').trim().toLowerCase();
  const requestedGroup = String(matchContext?.target_market_group || '').trim().toUpperCase();
  if (requestedGroup === 'TEAMS_PROPS' || requestedTeamPropKey) {
    const targetedLock = requestedTeamPropKey
      ? lockedTeamProps.find((p) => p.market_key === requestedTeamPropKey)
      : eligibleTeamProps.length === 0 && rawTeamPropMarkets.length > 0
        ? lockedTeamProps[0]
        : null;
    if (targetedLock) {
      forcePassReview = true;
      conflicts.push({
        type: 'TEAM_PROP_LOCKED_OR_MISSING_BASELINE',
        market_key: targetedLock.market_key,
        resolution: 'PASS / LOCKED',
        reason: `Team prop "${targetedLock.market_key}" failed gate (${targetedLock.reasons.join(', ')}); auto-publishing blocked.`,
      });
    }
  }

  const annotatedTeamPropMarkets = rawTeamPropMarkets.map((row) => {
    const isLocked = lockedTeamProps.some(
      (lp) => lp.market_key === row?.market_key && (lp.line_value ?? null) === (row?.line_value ?? null),
    );
    return {
      ...row,
      slip_eligibility: isLocked ? 'PASS / LOCKED' : 'ELIGIBLE',
    };
  });

  return {
    ...matchContext,
    stage1_historical: {
      ...stage1_historical,
      team_prop_baselines: rawTeamPropBaselines,
    },
    stage2_api: {
      ...stage2_api,
      team_prop_markets: annotatedTeamPropMarkets,
      locked_team_props: lockedTeamProps,
      eligible_team_props: eligibleTeamProps,
    },
    stage3_web_search: {
      ...stage3_web_search,
      fresh_notes: verifiedNotes,
      conflicts_detected: conflicts,
      force_pass_review: forcePassReview,
    },
  };
}
