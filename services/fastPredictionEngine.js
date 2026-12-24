/**
 * Apex 90 Fast Prediction Engine (`services/fastPredictionEngine.js`)
 * "Every Minute. Every Market. Pure Evidence."
 *
 * Delegates quantitative modeling to Quantitative Layer 1 & 2 (`dixonColesEngine.js` +
 * `eloRatingService.js`):
 * - Dynamic Elo strength layer (+65 home advantage + 5-match trajectory delta)
 * - Time-decayed Dixon–Coles bivariate Poisson 0–7 x 0–7 matrix (rho = -0.06)
 * - Parallel "Two Scouts, One Verdict" pre-match gate (Scout A math + Scout B 2500ms injury/lineup search)
 * - Self-learning calibration offsets from `calibrationService.js`
 * - Strict binary predictability gate: calibratedCertainty >= 76 AND >= 8 weighted matches per team
 */

import {
  DIXON_COLES_RHO,
  DIXON_COLES_XI,
  MAX_GOALS_MATRIX,
  MIN_PREDICTABLE_CERTAINTY,
  MIN_WEIGHTED_MATCHES_PER_TEAM,
  buildDixonColesMatrix,
  computeMatchDecayWeight,
  dixonColesTau,
  evaluateDixonColesFixture,
  getCachedTeamNewsRisk,
  getDixonColesHealthSummary,
  inspectContextRiskSignals,
  poissonPmf,
  poissonTailGe,
  runScoutAReadiness,
  runScoutBInjurySearch,
  runTwoScoutsPreMatchGate,
  summarizeWeightedVenueStats,
} from './dixonColesEngine.js';
import { APEX90_BRAND } from './logger.js';
import { findMarketsInQuery } from './marketCatalog.js';

export {
  DIXON_COLES_RHO,
  DIXON_COLES_XI,
  MAX_GOALS_MATRIX,
  MIN_PREDICTABLE_CERTAINTY,
  MIN_WEIGHTED_MATCHES_PER_TEAM,
  buildDixonColesMatrix,
  computeMatchDecayWeight,
  dixonColesTau,
  getCachedTeamNewsRisk,
  getDixonColesHealthSummary,
  inspectContextRiskSignals,
  poissonPmf,
  poissonTailGe,
  runScoutAReadiness,
  runScoutBInjurySearch,
  runTwoScoutsPreMatchGate,
  summarizeWeightedVenueStats,
};

/**
 * Extracts home and away team names from natural-language prediction queries
 * (supports English, Nyanja, Bemba, mixed Zambian phrasing, and appended market catalog names).
 */
export function parseTeamsFromQuery(query = '') {
  let raw = String(query || '')
    .replace(/[?!.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return { homeTeam: '', awayTeam: '' };

  // Strip explicit trailing market delimiter ("Lorient vs Lille — Double Chance & Over/Under 1.5")
  const dashSplit = raw.match(/^(.{3,95}?)\s+[—–|:]\s+(.+)$/);
  if (dashSplit && /\b(?:vs\.?|versus|against|v\.?|x|@)\b/i.test(dashSplit[1])) {
    raw = dashSplit[1].trim();
  }

  // Strip any catalog market names from the query before splitting teams
  try {
    const matchedMarkets = findMarketsInQuery(raw, 4);
    for (const m of matchedMarkets) {
      const escaped = m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      raw = raw.replace(new RegExp(`(?:\\s*(?:—|–|-|:|,|for|on|in|with|market)?\\s*)?\\b${escaped}\\b`, 'gi'), ' ');
    }
    raw = raw.replace(/\s+/g, ' ').replace(/[-—–:,]+$/g, '').trim();
  } catch {
    // Non-fatal
  }

  // Strip trailing parenthetical league hint if not inside team name
  raw = raw.replace(/\s*\([^)]{2,45}\)\s*$/g, '').trim();

  const cleanTeamSide = (side, isLeft) => {
    let s = String(side || '').trim();
    if (isLeft) {
      let prevLeft;
      do {
        prevLeft = s;
        s = s
          .replace(
            /^(?:please\s+|kindly\s+|hey\s+|hi\s+|bro\s+|boss\s+|can\s+you\s+|could\s+you\s+|i\s+want\s+(?:a\s+)?|nifuna\s+|ndifuna\s+|ndefwaya\s+|tiuzeni\s+(?:za\s+)?)+/i,
            '',
          )
          .replace(
            /^(?:predict|analyze|analyse|preview|check|evaluate|give\s+me(?:\s+(?:a|an|the|your))?\s*(?:safe|best|full|quick)?\s*(?:prediction|odds|picks?|tips?|analysis|market|verdict)?\s*(?:for|on|ya|za)?|show\s+me(?:\s+(?:a|an|the))?\s*(?:prediction|odds|picks?|analysis)?\s*(?:for|on|of)?|tell\s+me(?:\s+(?:about|the))?\s*(?:prediction|odds|picks?|winner)?\s*(?:for|on|of)?|what\s+(?:do\s+you\s+think|is\s+(?:the\s+)?(?:prediction|best\s+pick|safe\s+pick|outcome|odds))\s+(?:about|for|on)|who\s+(?:will\s+)?wins?\s+(?:between|in|the)?|(?:ndani|nani)\s+(?:awina|alewina|akawina)\s+(?:pa|between)?|over\s*\d+(?:\.\d+)?(?:\s+goals)?\s+(?:in|for|pa)|under\s*\d+(?:\.\d+)?(?:\s+goals)?\s+(?:in|for|pa)|btts\s+(?:in|for|pa)|(?:prediction|tip|tips|pick|picks|ma\s+odds|ama\s+odds|odds)\s+(?:for|on|ya|za)|double\s+chance\s+(?:for|in|ya)|match\s+(?:preview|prediction|analysis|verdict)\s+(?:for|of|ya))\s+/i,
            '',
          )
          .replace(/^(?:for|in|on|between|ya|za|pa|the)\s+/i, '')
          .trim();
      } while (s !== prevLeft);
    } else {
      let prev;
      do {
        prev = s;
        s = s
          .replace(
            /\s+(?:in\s+(?:the\s+)?(?:english\s+)?(?:premier\s+league|epl|la\s+liga|serie\s+a|bundesliga|ligue\s+1|champions\s+league|ucl|europa\s+league|uel|conference\s+league|championship|eredivisie|primeira\s+liga|mls|psl|super\s+league)|at\s+\d{1,2}[:.]\d{2}(?:\s*(?:cat|utc|gmt|am|pm))?|\d{1,2}[:.]\d{2}\s*(?:cat|utc|gmt)|match|game|fixture|prediction|predictions|preview|analysis|verdict|odds|stats|market|markets|tip|tips|pick|picks|winner|score|please|plz|bro|boss|tonight|today|tomorrow|yesterday|this\s+weekend|next\s+week|right\s+now|for\s+today|for\s+tonight|for\s+tomorrow|over\s*\d+(?:\.\d+)?(?:\s+goals)?|under\s*\d+(?:\.\d+)?(?:\s+goals)?|btts|both\s+teams\s+to\s+score|double\s+chance|draw\s+no\s+bet|1x2|lero|lelo|usiku|bwino|mukwai|zikomo|natotela)$/i,
            '',
          )
          .replace(/\s*[—–\-:|,]+$/g, '')
          .trim();
      } while (s !== prev);
    }
    return s.replace(/^["'`]+|["'`]+$/g, '').trim();
  };

  const isPlausibleTeamName = (name) => {
    if (!name || name.length < 2 || name.length > 55) return false;
    if (/^\d+(?:\.\d+)?$/.test(name)) return false;
    if (/^(?:over|under|btts|draw|home|away|match|game|odds|goals|today|tonight|tomorrow|weekend|games|matches|fixtures)$/i.test(name)) {
      return false;
    }
    return /[A-Za-z]/.test(name);
  };

  // Primary explicit separators: vs / vs. / versus / against / v / v.
  const vsMatch = raw.match(/^(.{2,75}?)\s+(?:vs\.?|versus|against|v\.?)\s+(.{2,75}?)$/i);
  if (vsMatch) {
    const homeTeam = cleanTeamSide(vsMatch[1], true);
    const awayTeam = cleanTeamSide(vsMatch[2], false);
    if (isPlausibleTeamName(homeTeam) && isPlausibleTeamName(awayTeam)) {
      return { homeTeam, awayTeam };
    }
  }

  // Secondary separators: "Arsenal - Chelsea", "Arsenal – Chelsea", "Arsenal / Chelsea", "Arsenal x Chelsea", "Arsenal @ Chelsea"
  const altSepMatch = raw.match(/^(.{2,65}?)\s+(?:[-–—/]|x|@)\s+(.{2,65}?)$/i);
  if (altSepMatch) {
    const leftRaw = altSepMatch[1].trim();
    const rightRaw = altSepMatch[2].trim();
    // Avoid splitting scorelines/ranges like "over 2 - 3 goals" or "Arsenal 2 - 1 Chelsea"
    if (!/\d$/.test(leftRaw) || /\b(?:04|05|06|96|1899|1900)\b/.test(leftRaw)) {
      const homeTeam = cleanTeamSide(leftRaw, true);
      const awayTeam = cleanTeamSide(rightRaw, false);
      if (isPlausibleTeamName(homeTeam) && isPlausibleTeamName(awayTeam)) {
        return { homeTeam, awayTeam };
      }
    }
  }

  const betweenMatch = raw.match(
    /\bbetween\s+([A-Za-z0-9'.&\-\s]{2,40}?)\s+and\s+([A-Za-z0-9'.&\-\s]{2,40}?)(?:\s+(?:tonight|today|tomorrow|match|game|prediction|odds))?$/i,
  );
  if (betweenMatch) {
    const homeTeam = cleanTeamSide(betweenMatch[1], true);
    const awayTeam = cleanTeamSide(betweenMatch[2], false);
    if (isPlausibleTeamName(homeTeam) && isPlausibleTeamName(awayTeam)) {
      return { homeTeam, awayTeam };
    }
  }

  return { homeTeam: '', awayTeam: '' };
}

/**
 * Compatibility wrapper for Scout B web-search team news & injury risk check.
 */
export async function evaluateTeamNewsAndContextRiskAsync(params = {}) {
  return runScoutBInjurySearch(params);
}

/**
 * Compatibility wrapper for Scout A deterministic sample/risk readiness check.
 */
export function verifyPredictionReadiness(params = {}) {
  return runScoutAReadiness(params);
}

/**
 * Synchronous Dixon–Coles + Elo + Empirical prediction snapshot.
 */
export function generateFastPrediction(params = {}) {
  const query = params?.query || '';
  let cleanHome = String(params?.homeTeam || '').trim();
  let cleanAway = String(params?.awayTeam || '').trim();
  if ((!cleanHome || !cleanAway) && query) {
    const parsed = parseTeamsFromQuery(query);
    if (!cleanHome && parsed.homeTeam) cleanHome = parsed.homeTeam;
    if (!cleanAway && parsed.awayTeam) cleanAway = parsed.awayTeam;
  }

  return evaluateDixonColesFixture({
    ...params,
    homeTeam: cleanHome,
    awayTeam: cleanAway,
  });
}

/**
 * Asynchronous Two-Scouts ("Scout A Math + Scout B 2500ms Injury/Lineup Web Search") gate.
 */
export async function generateFastPredictionAsync(params = {}) {
  const query = params?.query || '';
  let cleanHome = String(params?.homeTeam || '').trim();
  let cleanAway = String(params?.awayTeam || '').trim();
  if ((!cleanHome || !cleanAway) && query) {
    const parsed = parseTeamsFromQuery(query);
    if (!cleanHome && parsed.homeTeam) cleanHome = parsed.homeTeam;
    if (!cleanAway && parsed.awayTeam) cleanAway = parsed.awayTeam;
  }

  return runTwoScoutsPreMatchGate({
    ...params,
    homeTeam: cleanHome,
    awayTeam: cleanAway,
  });
}

/**
 * Formats an Apex 90 Dixon–Coles + Elo verdict into crisp upfront markdown.
 * Guarantees Sentence 1 is the binary verdict and suppresses any bet pick when NOT PREDICTABLE.
 */
export function formatFastPredictionMarkdown(fastResult, extraAnalysisNote = '', language = 'en-ZM') {
  if (!fastResult) return '';

  if (!fastResult.predictable) {
    const headline =
      fastResult.verdictHeadline ||
      `⛔ NOT PREDICTABLE (Certainty: ${fastResult.certaintyScore ?? 0}%) — Skip ${fastResult.homeTeam} vs ${fastResult.awayTeam}.`;
    const bullets = (Array.isArray(fastResult.skipReasons) && fastResult.skipReasons.length > 0
      ? fastResult.skipReasons
      : [fastResult.skipReason || 'Insufficient verified historical match evidence.']
    )
      .slice(0, 2)
      .map((r) => `- ${r}`);

    const skipClosing =
      language === 'ny'
        ? 'Pewani game iyi (Skip) — palibe ma stats okwanira otsimikizira bet.'
        : language === 'bem'
          ? 'Lekeni uyu mupila (Skip) — takuli ifishinka fyalinga ifya kubikapo bet.'
          : 'Skip this match — do not place a bet until verified statistical & lineup conditions meet Apex 90 thresholds.';

    return [headline, '', ...bullets, '', skipClosing].join('\n');
  }

  const m = fastResult.markets || {};
  const elo = fastResult.elo || {};
  const topPick = fastResult.topPick;

  const headline =
    fastResult.verdictHeadline ||
    `✅ PREDICTABLE (Certainty: ${fastResult.certaintyScore}%) — ${fastResult.homeTeam} vs ${fastResult.awayTeam}.`;

  if (!topPick) {
    return `⛔ NOT PREDICTABLE — ${fastResult.homeTeam} vs ${fastResult.awayTeam} (no qualifying single outcome).`;
  }

  const singleOutcomeLine =
    language === 'ny'
      ? `**Chigamulo Chimodzi Chokha (Single Outcome):** **${topPick.market} — ${topPick.selection}** (**${topPick.hitRate}%**)`
      : language === 'bem'
        ? `**Icisankho Cimo Fye (Single Outcome):** **${topPick.market} — ${topPick.selection}** (**${topPick.hitRate}%**)`
        : `**Single Outcome:** **${topPick.market} — ${topPick.selection}** (**${topPick.hitRate}%**)`;

  const reasoningText = m.easiestOutcome?.reason ||
    (elo.homeElo && elo.awayElo
      ? `Elo ${fastResult.homeTeam} ${elo.homeElo} vs ${fastResult.awayTeam} ${elo.awayElo}, Dixon–Coles xG ${fastResult.expectedGoals?.home ?? '-'}-${fastResult.expectedGoals?.away ?? '-'}.`
      : '');

  const lines = [
    headline,
    '',
    singleOutcomeLine,
    ...(reasoningText ? [`> *Evidence:* ${reasoningText}`] : []),
  ];

  const cleanExtra = String(extraAnalysisNote || '').trim();
  if (cleanExtra) {
    lines.push('', cleanExtra);
  }

  lines.push('', `_${APEX90_BRAND.name} · ${APEX90_BRAND.tagline}_`);
  return lines.join('\n');
}
