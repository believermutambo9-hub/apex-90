/**
 * Unified 4-Stage Match Context Schema (`services/matchContext.js`)
 *
 * Defines the strict, locked handoff object for Apex 90's sequential funnel
 * in Africa/Lusaka (CAT / UTC+2):
 *   - fixture_id, kickoff_cat (ISO-8601 +02:00)
 *   - stage1_historical: home_last_5, away_last_5, home_xg_avg, away_xg_avg, h2h_last_5_summary, data_cutoff
 *   - stage2_api: status, venue, lineups_confirmed, missing_players, implied_odds ({ home, draw, away })
 *   - stage3_web_search: queries_run, fresh_notes, conflicts_detected, force_pass_review
 *   - stage4_ai_verdict: decision, confidence_band, reconciliation_notes, summary_en, summary_ny
 *
 * Zero-fabrication rule: unavailable API fields remain null / [].
 */

import { addZambiaDays, formatZambiaDate } from './zambiaTime.js';

const COMP_SHORT_CODES = [
  [/premier league|\bepl\b/i, 'epl'],
  [/champions league|\bucl\b/i, 'ucl'],
  [/europa league|\buel\b/i, 'uel'],
  [/conference league|\buecl\b/i, 'uecl'],
  [/la liga|laliga/i, 'laliga'],
  [/serie a/i, 'seriea'],
  [/bundesliga/i, 'bun'],
  [/ligue 1/i, 'lig1'],
  [/championship/i, 'eflc'],
  [/fa cup/i, 'fac'],
  [/carabao|efl cup/i, 'efl'],
  [/zambia|super league|faz/i, 'zsl'],
  [/caf/i, 'caf'],
  [/mls/i, 'mls'],
];

function slugCompetitionCode(competition) {
  const raw = String(competition || '').trim();
  if (!raw || /global football|unspecified/i.test(raw)) return 'fb';
  for (const [pattern, code] of COMP_SHORT_CODES) {
    if (pattern.test(raw)) return code;
  }
  const letters = raw.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
  return letters || 'fb';
}

function slugTeamCode(teamName) {
  const clean = String(teamName || '')
    .toLowerCase()
    .replace(/\b(fc|afc|sc|cf|ac|as|fk|cd|ud|rc|sv|vfl|vfb)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
  return (clean || 'tm').slice(0, 3);
}

/**
 * Generates a deterministic fixture identifier such as `epl_20261219_ars_che`.
 */
export function buildFixtureId({ competition, kickoffDate, homeTeam, awayTeam, explicitFixtureId = null }) {
  if (typeof explicitFixtureId === 'string' && /^[a-z0-9_-]{4,64}$/i.test(explicitFixtureId.trim())) {
    return explicitFixtureId.trim().toLowerCase();
  }
  const compCode = slugCompetitionCode(competition);
  const dateCompact = /^\d{4}-\d{2}-\d{2}/.test(String(kickoffDate || ''))
    ? String(kickoffDate).slice(0, 10).replace(/-/g, '')
    : formatZambiaDate().replace(/-/g, '');
  const hCode = slugTeamCode(homeTeam);
  const aCode = slugTeamCode(awayTeam);
  return `${compCode}_${dateCompact}_${hCode}_${aCode}`;
}

/**
 * Creates a strict, locked 4-stage matchContext handoff object.
 */
export function createMatchContext({
  fixture_id,
  kickoff_cat,
  stage1_historical = {},
  stage2_api = {},
  stage3_web_search = {},
  stage4_ai_verdict = null,
} = {}) {
  const ctx = {
    fixture_id: String(fixture_id || ''),
    kickoff_cat: String(kickoff_cat || ''),
    stage1_historical: {
      home_last_5: Array.isArray(stage1_historical.home_last_5) ? stage1_historical.home_last_5 : [],
      away_last_5: Array.isArray(stage1_historical.away_last_5) ? stage1_historical.away_last_5 : [],
      home_xg_avg:
        stage1_historical.home_xg_avg !== null && stage1_historical.home_xg_avg !== undefined && Number.isFinite(Number(stage1_historical.home_xg_avg))
          ? Number(Number(stage1_historical.home_xg_avg).toFixed(2))
          : null,
      away_xg_avg:
        stage1_historical.away_xg_avg !== null && stage1_historical.away_xg_avg !== undefined && Number.isFinite(Number(stage1_historical.away_xg_avg))
          ? Number(Number(stage1_historical.away_xg_avg).toFixed(2))
          : null,
      h2h_last_5_summary: String(stage1_historical.h2h_last_5_summary || 'No recorded H2H meetings'),
      data_cutoff: stage1_historical.data_cutoff ? String(stage1_historical.data_cutoff) : null,
      team_prop_baselines:
        stage1_historical.team_prop_baselines && typeof stage1_historical.team_prop_baselines === 'object'
          ? stage1_historical.team_prop_baselines
          : {},
    },
    stage2_api: {
      status: String(stage2_api.status || 'UNCONFIRMED'),
      venue: stage2_api.venue ? String(stage2_api.venue) : null,
      lineups_confirmed: Boolean(stage2_api.lineups_confirmed),
      missing_players: Array.isArray(stage2_api.missing_players) ? stage2_api.missing_players : [],
      implied_odds: stage2_api.implied_odds ?? null,
      team_prop_markets: Array.isArray(stage2_api.team_prop_markets) ? stage2_api.team_prop_markets : [],
      locked_team_props: Array.isArray(stage2_api.locked_team_props) ? stage2_api.locked_team_props : [],
      eligible_team_props: Array.isArray(stage2_api.eligible_team_props) ? stage2_api.eligible_team_props : [],
    },
    stage3_web_search: {
      queries_run: Array.isArray(stage3_web_search.queries_run) ? stage3_web_search.queries_run : [],
      fresh_notes: Array.isArray(stage3_web_search.fresh_notes) ? stage3_web_search.fresh_notes : [],
      conflicts_detected: Array.isArray(stage3_web_search.conflicts_detected) ? stage3_web_search.conflicts_detected : [],
      force_pass_review: Boolean(stage3_web_search.force_pass_review),
    },
  };

  if (stage4_ai_verdict && typeof stage4_ai_verdict === 'object') {
    ctx.stage4_ai_verdict = {
      decision: stage4_ai_verdict.decision === 'PUBLISH' ? 'PUBLISH' : 'PASS',
      confidence_band: ['HIGH', 'MEDIUM', 'LOW', 'NO_EDGE'].includes(stage4_ai_verdict.confidence_band)
        ? stage4_ai_verdict.confidence_band
        : 'NO_EDGE',
      reconciliation_notes: String(stage4_ai_verdict.reconciliation_notes || ''),
      summary_en: String(stage4_ai_verdict.summary_en || ''),
      summary_ny: String(stage4_ai_verdict.summary_ny || ''),
    };
  }

  return ctx;
}

export function normalizeMissingPlayers(matchCtx) {
  if (!matchCtx || typeof matchCtx !== 'object') return [];
  const raw =
    matchCtx.missingPlayers ??
    matchCtx.missing_players ??
    matchCtx.injuries ??
    matchCtx.unavailablePlayers ??
    [];
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const cleaned = item.trim();
      if (cleaned) out.push(cleaned);
    } else if (item && typeof item === 'object') {
      const name = String(item.name || item.player || '').trim();
      const reason = String(item.reason || item.type || item.status || '').trim();
      if (name) {
        out.push(reason ? `${name} (${reason})` : name);
      }
    }
  }
  return [...new Set(out)];
}

export function extractImpliedOdds(matchCtx) {
  if (!matchCtx || typeof matchCtx !== 'object') return null;
  const direct = matchCtx.impliedOdds ?? matchCtx.implied_odds ?? null;
  if (direct && typeof direct === 'object') {
    const h = Number(direct.home);
    const d = Number(direct.draw);
    const a = Number(direct.away);
    if ([h, d, a].every((v) => Number.isFinite(v) && v >= 0 && v <= 1) && h + d + a > 0.5) {
      return {
        home: Number(h.toFixed(2)),
        draw: Number(d.toFixed(2)),
        away: Number(a.toFixed(2)),
      };
    }
  }
  const dec = matchCtx.odds ?? null;
  if (dec && typeof dec === 'object') {
    const oh = Number(dec.home);
    const od = Number(dec.draw);
    const oa = Number(dec.away);
    if ([oh, od, oa].every((v) => Number.isFinite(v) && v > 1.0)) {
      const rawH = 1 / oh;
      const rawD = 1 / od;
      const rawA = 1 / oa;
      const total = rawH + rawD + rawA;
      return {
        home: Number((rawH / total).toFixed(2)),
        draw: Number((rawD / total).toFixed(2)),
        away: Number((rawA / total).toFixed(2)),
      };
    }
  }
  return null;
}

export function extractLast5Results(matches = []) {
  if (!Array.isArray(matches) || matches.length === 0) return [];
  const sorted = [...matches].sort((a, b) => String(b?.date || '').localeCompare(String(a?.date || '')));
  const results = [];
  for (const m of sorted.slice(0, 5)) {
    const gf = Number(m?.goalsFor);
    const ga = Number(m?.goalsAgainst);
    if (Number.isFinite(gf) && Number.isFinite(ga)) {
      results.push(gf > ga ? 'W' : gf === ga ? 'D' : 'L');
    } else if (typeof m?.result === 'string' && /^[WDL]$/i.test(m.result.trim())) {
      results.push(m.result.trim().toUpperCase());
    }
  }
  return results;
}

export function parseFormStringLast5(formStr) {
  if (typeof formStr !== 'string') return [];
  return formStr
    .toUpperCase()
    .replace(/[^WDL]/g, '')
    .slice(-5)
    .split('');
}

export function summarizeH2HLast5(h2hMeetings = [], homeTeam = '', awayTeam = '') {
  if (!Array.isArray(h2hMeetings) || h2hMeetings.length === 0) {
    return 'No recorded H2H meetings';
  }
  const hNorm = String(homeTeam || '').toLowerCase();
  const aNorm = String(awayTeam || '').toLowerCase();
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let counted = 0;

  for (const m of h2hMeetings.slice(0, 5)) {
    const scoreStr = String(m?.score || '');
    const scoreMatch = scoreStr.match(/(\d+)\s*[-:]\s*(\d+)/);
    let mHomeGoals = Number.isFinite(Number(m?.homeGoals)) ? Number(m.homeGoals) : null;
    let mAwayGoals = Number.isFinite(Number(m?.awayGoals)) ? Number(m.awayGoals) : null;
    if ((mHomeGoals === null || mAwayGoals === null) && scoreMatch) {
      mHomeGoals = Number(scoreMatch[1]);
      mAwayGoals = Number(scoreMatch[2]);
    }
    if (mHomeGoals === null || mAwayGoals === null) continue;
    counted += 1;
    if (mHomeGoals === mAwayGoals) {
      draws += 1;
      continue;
    }
    const mHomeName = String(m?.home || m?.homeTeam || '').toLowerCase();
    const isTargetHomeAtHome =
      mHomeName && hNorm
        ? mHomeName.includes(hNorm) || hNorm.includes(mHomeName)
        : !aNorm || !mHomeName.includes(aNorm);
    const targetHomeWon = isTargetHomeAtHome ? mHomeGoals > mAwayGoals : mAwayGoals > mHomeGoals;
    if (targetHomeWon) homeWins += 1;
    else awayWins += 1;
  }

  if (counted === 0) return 'No recorded H2H scores';
  return `${homeWins} home win${homeWins === 1 ? '' : 's'}, ${draws} draw${draws === 1 ? '' : 's'}, ${awayWins} away win${awayWins === 1 ? '' : 's'}`;
}

export function getHistoricalDataCutoff(hHist = [], aHist = [], fallbackDateIso = formatZambiaDate()) {
  const dates = [...hHist, ...aHist]
    .map((m) => String(m?.date || '').slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (dates.length > 0) {
    return `${dates[dates.length - 1]}T23:59:59+02:00`;
  }
  return `${addZambiaDays(fallbackDateIso, -1)}T23:59:59+02:00`;
}

export function scoreNoteConfidence(source) {
  if (!source || typeof source !== 'object') return 'LOW';
  const pubAt = source.publishedAt || source.publishedDate || source.published_at || null;
  const url = String(source.url || '').toLowerCase();
  const hasAuthoritativeDomain =
    /(bbc\.com|bbc\.co\.uk|skysports\.com|reuters\.com|espn\.com|theathletic\.com|nytimes\.com\/athletic|premierleague\.com|uefa\.com|fifa\.com|theguardian\.com|official)/i.test(
      url,
    );
  const explicitConf = String(source.confidence || '').toUpperCase();
  if (explicitConf === 'HIGH' || explicitConf === 'MEDIUM' || explicitConf === 'LOW') {
    return explicitConf;
  }
  if (hasAuthoritativeDomain && pubAt) return 'HIGH';
  if (pubAt || hasAuthoritativeDomain || source.verified) return 'MEDIUM';
  return 'LOW';
}

export function buildStage3FreshNotes(newsSources = []) {
  const seen = new Set();
  const notes = [];
  for (const src of Array.isArray(newsSources) ? newsSources : []) {
    const url = String(src?.url || '').trim();
    const rawClaim = String(src?.snippet || src?.content || src?.title || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260);
    const claim = rawClaim || String(src?.title || '').replace(/\s+/g, ' ').trim().slice(0, 260);
    if (!claim) continue;
    const dedupeKey = url ? url.toLowerCase() : claim.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const publishedRaw = src?.publishedAt || src?.publishedDate || src?.published_at || null;
    notes.push({
      claim,
      source_url: url || null,
      published_at: publishedRaw ? String(publishedRaw) : null,
      confidence: scoreNoteConfidence(src),
    });
    if (notes.length >= 10) break;
  }
  return notes;
}

export function computeConfidenceBand({ isCompleteCheck, predictable, calibratedCertainty }) {
  const score = Number(calibratedCertainty || 0);
  if (isCompleteCheck && predictable && score >= 82) return 'HIGH';
  if (isCompleteCheck && predictable && score >= 76) return 'MEDIUM';
  if (isCompleteCheck && !predictable && score >= 65) return 'LOW';
  return 'NO_EDGE';
}

export function buildDeterministicNyanjaSummary({
  homeTeam,
  awayTeam,
  decision,
  totalXg,
  conflictsCount = 0,
}) {
  const conflictNote =
    conflictsCount > 0
      ? ` Pali zinthu ${conflictsCount} zosiyana pakati pa API ndi nkhani zatsopano.`
      : '';
  if (decision === 'PUBLISH') {
    return `${homeTeam} vs ${awayTeam}: zitsimikizo zonse zathandiza (${totalXg ?? '?'} zolinga zoyembekezeredwa).${conflictNote}`;
  }
  return `${homeTeam} vs ${awayTeam}: palibe umboni wokwanira wa msika wotetezeka panopa — pewani game iyi.${conflictNote}`;
}

export function buildReconciliationNotes({
  conflictsDetected = [],
  forcePassReview = false,
  webNewsOk,
  footballApiOk,
  aiNote = null,
}) {
  if (forcePassReview) {
    const prefix =
      'FORCE_PASS_REVIEW: Unresolved contradiction between Stage 2 API and low-confidence Stage 3 web report before official lineups.';
    return aiNote ? `${prefix} ${aiNote}` : prefix;
  }
  if (aiNote) return aiNote;
  if (conflictsDetected.length > 0) {
    const items = conflictsDetected
      .slice(0, 3)
      .map((c) => (c.player ? `${c.type} (${c.player} -> ${c.resolution})` : `${c.type} (${c.resolution})`))
      .join('; ');
    return `Resolved ${conflictsDetected.length} Stage 2 vs Stage 3 item(s): ${items}.`;
  }
  if (webNewsOk && footballApiOk) {
    return 'Stage 1 historical data, Stage 2 Football API context, and Stage 3 targeted web news aligned with no contradictions detected.';
  }
  return 'Reconciliation incomplete because one or more required verification stages did not return verified data.';
}
