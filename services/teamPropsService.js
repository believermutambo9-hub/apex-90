// services/teamPropsService.js
// Normalization, historical baseline aggregation, and Zero-Guesses gate evaluation
// for all 27 canonical TEAMS_PROPS markets.

import {
  TEAMS_PROPS_GROUP,
  TEAMS_PROPS_MARKETS,
  getTeamPropMarketByKey,
  getTeamsPropsMarkets,
} from './marketCatalog.js';
import { formatZambiaIsoNow } from './zambiaTime.js';

function toFiniteNumberOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function toPositiveOddsOrNull(val) {
  const n = toFiniteNumberOrNull(val);
  if (n === null || n <= 1.0) return null;
  return Number(n.toFixed(2));
}

function avgOfNumericField(rows, fieldNames) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { value: null, sample: 0 };
  }
  const names = Array.isArray(fieldNames) ? fieldNames : [fieldNames];
  const values = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    for (const f of names) {
      const n = toFiniteNumberOrNull(row[f]);
      if (n !== null && n >= 0) {
        values.push(n);
        break;
      }
    }
  }
  if (values.length === 0) return { value: null, sample: 0 };
  const sum = values.reduce((acc, v) => acc + v, 0);
  return {
    value: Number((sum / values.length).toFixed(2)),
    sample: values.length,
  };
}

/**
 * Builds canonical historical per-90 & 1st-half team prop baselines strictly from real DB rows.
 * Missing metrics remain `null` — never invented or filled with synthetic constants.
 */
export function buildHistoricalTeamPropBaselines(homeStatsRows = [], awayStatsRows = []) {
  const buildSide = (rows) => {
    const shots = avgOfNumericField(rows, ['shots_total', 'shots']);
    const sot = avgOfNumericField(rows, ['shots_on_target', 'sot']);
    const fouls = avgOfNumericField(rows, ['fouls']);
    const tackles = avgOfNumericField(rows, ['tackles']);
    const offsides = avgOfNumericField(rows, ['offsides']);
    const goalKicks = avgOfNumericField(rows, ['goal_kicks']);
    const throwIns = avgOfNumericField(rows, ['throw_ins']);
    const woodwork = avgOfNumericField(rows, ['woodwork', 'posts_crossbars']);
    const assists = avgOfNumericField(rows, ['assists', 'team_assists']);

    const h1Shots = avgOfNumericField(rows, ['h1_shots_total', 'h1_shots']);
    const h1Sot = avgOfNumericField(rows, ['h1_shots_on_target', 'h1_sot']);
    const h1Fouls = avgOfNumericField(rows, ['h1_fouls']);
    const h1Offsides = avgOfNumericField(rows, ['h1_offsides']);
    const h1GoalKicks = avgOfNumericField(rows, ['h1_goal_kicks']);
    const h1ThrowIns = avgOfNumericField(rows, ['h1_throw_ins']);

    return {
      sample_matches: Array.isArray(rows) ? rows.length : 0,
      ft_per90: {
        shots: shots.value,
        shots_on_target: sot.value,
        fouls: fouls.value,
        tackles: tackles.value,
        offsides: offsides.value,
        goal_kicks: goalKicks.value,
        throw_ins: throwIns.value,
        woodwork: woodwork.value,
        assists: assists.value,
      },
      h1_avg: {
        shots: h1Shots.value,
        shots_on_target: h1Sot.value,
        fouls: h1Fouls.value,
        offsides: h1Offsides.value,
        goal_kicks: h1GoalKicks.value,
        throw_ins: h1ThrowIns.value,
      },
      sample_counts: {
        shots: shots.sample,
        shots_on_target: sot.sample,
        fouls: fouls.sample,
        tackles: tackles.sample,
        offsides: offsides.sample,
        goal_kicks: goalKicks.sample,
        throw_ins: throwIns.sample,
        woodwork: woodwork.sample,
        assists: assists.sample,
        h1_shots: h1Shots.sample,
        h1_shots_on_target: h1Sot.sample,
        h1_fouls: h1Fouls.sample,
        h1_offsides: h1Offsides.sample,
        h1_goal_kicks: h1GoalKicks.sample,
        h1_throw_ins: h1ThrowIns.sample,
      },
    };
  };

  const home = buildSide(homeStatsRows);
  const away = buildSide(awayStatsRows);

  return {
    home,
    away,
    // Flat lookup matching `baseline_field` in TEAMS_PROPS_MARKETS
    home_ft_shots_per90: home.ft_per90.shots,
    away_ft_shots_per90: away.ft_per90.shots,
    home_ft_sot_per90: home.ft_per90.shots_on_target,
    away_ft_sot_per90: away.ft_per90.shots_on_target,
    home_ft_woodwork_per90: home.ft_per90.woodwork,
    away_ft_woodwork_per90: away.ft_per90.woodwork,
    home_ft_offsides_per90: home.ft_per90.offsides,
    away_ft_offsides_per90: away.ft_per90.offsides,
    home_ft_fouls_per90: home.ft_per90.fouls,
    away_ft_fouls_per90: away.ft_per90.fouls,
    home_ft_tackles_per90: home.ft_per90.tackles,
    away_ft_tackles_per90: away.ft_per90.tackles,
    away_ft_goal_kicks_per90: away.ft_per90.goal_kicks,
    home_ft_throw_ins_per90: home.ft_per90.throw_ins,
    away_ft_throw_ins_per90: away.ft_per90.throw_ins,
    home_h1_shots_avg: home.h1_avg.shots,
    away_h1_shots_avg: away.h1_avg.shots,
    home_h1_sot_avg: home.h1_avg.shots_on_target,
    away_h1_sot_avg: away.h1_avg.shots_on_target,
    home_h1_offsides_avg: home.h1_avg.offsides,
    away_h1_offsides_avg: away.h1_avg.offsides,
    home_h1_fouls_avg: home.h1_avg.fouls,
    away_h1_fouls_avg: away.h1_avg.fouls,
    home_h1_goal_kicks_avg: home.h1_avg.goal_kicks,
    home_h1_throw_ins_avg: home.h1_avg.throw_ins,
    away_h1_throw_ins_avg: away.h1_avg.throw_ins,
    home_ft_assists_per90: home.ft_per90.assists,
    away_ft_assists_per90: away.ft_per90.assists,
  };
}

/**
 * Extracts normalized provider odds entries from heterogeneous bookmaker / API-Football payloads.
 * Expected shapes supported:
 *  - Pre-normalized array: [{ market_key, line_value, over_odds, under_odds, is_locked, provider_source, provenance }]
 *  - API-Football / bookmaker odds object: { response: [{ bookmakers: [{ name, bets: [{ name, values: [{ value, odd }] }] }] }] }
 */
function parseProviderBetNameToMarketKey(betName) {
  const s = String(betName || '').trim().toLowerCase();
  if (!s) return null;
  const isH1 = /\b(1st\s*half|first\s*half|h1|ht)\b/.test(s);
  const isHome = /\b(home|team\s*1)\b/.test(s);
  const isAway = /\b(away|team\s*2)\b/.test(s);

  if (s.includes('assist')) return 'team_assists';
  if (s.includes('post') || s.includes('crossbar') || s.includes('woodwork')) {
    if (isHome) return 'home_posts_crossbars_ou';
    if (isAway) return 'away_posts_crossbars_ou';
    return null;
  }
  if (s.includes('shots on target') || s.includes('shot on target') || /\bsot\b/.test(s)) {
    if (isH1 && isHome) return 'h1_home_shots_on_target_ou';
    if (isH1 && isAway) return 'h1_away_shots_on_target_ou';
    if (isHome) return 'home_shots_on_target_ou';
    if (isAway) return 'away_shots_on_target_ou';
    return null;
  }
  if (s.includes('shot')) {
    if (isH1 && isHome) return 'h1_home_shots_ou';
    if (isH1 && isAway) return 'h1_away_shots_ou';
    if (isHome) return 'home_shots_ou';
    if (isAway) return 'away_shots_ou';
    return null;
  }
  if (s.includes('offside')) {
    if (isH1 && isHome) return 'h1_home_offsides_ou';
    if (isH1 && isAway) return 'h1_away_offsides_ou';
    if (isHome) return 'home_offsides_ou';
    if (isAway) return 'away_offsides_ou';
    return null;
  }
  if (s.includes('foul')) {
    if (isH1 && isHome) return 'h1_home_fouls_ou';
    if (isH1 && isAway) return 'h1_away_fouls_ou';
    if (isHome) return 'home_fouls_ou';
    if (isAway) return 'away_fouls_ou';
    return null;
  }
  if (s.includes('tackle')) {
    if (isHome) return 'home_tackles_ou';
    if (isAway) return 'away_tackles_ou';
    return null;
  }
  if (s.includes('goal kick')) {
    if (isH1 && isHome) return 'h1_home_goal_kicks_ou';
    if (isAway) return 'away_goal_kicks_ou';
    return null;
  }
  if (s.includes('throw')) {
    if (isH1 && isHome) return 'h1_home_throw_ins_ou';
    if (isH1 && isAway) return 'h1_away_throw_ins_ou';
    if (isHome) return 'home_throw_ins_ou';
    if (isAway) return 'away_throw_ins_ou';
    return null;
  }
  return null;
}

function extractRawFeedEntries(providerPayload, defaultSource) {
  const out = [];
  if (!providerPayload) return out;

  // Case 1: Array of normalized or semi-normalized entries
  if (Array.isArray(providerPayload)) {
    for (const item of providerPayload) {
      if (!item || typeof item !== 'object') continue;
      const key = String(item.market_key || parseProviderBetNameToMarketKey(item.bet_name || item.name) || '')
        .trim()
        .toLowerCase();
      if (!key || !getTeamPropMarketByKey(key)) continue;
      out.push({
        market_key: key,
        line_value: toFiniteNumberOrNull(item.line_value ?? item.line),
        over_odds: toPositiveOddsOrNull(item.over_odds ?? item.overOdds),
        under_odds: toPositiveOddsOrNull(item.under_odds ?? item.underOdds),
        is_locked: Boolean(item.is_locked),
        provider_source: String(item.provider_source || defaultSource || 'unavailable').trim(),
        provenance: String(item.provenance || '').trim(),
      });
    }
    return out;
  }

  // Case 2: API-Football / bookmaker nested response
  const responses = Array.isArray(providerPayload.response)
    ? providerPayload.response
    : Array.isArray(providerPayload.bookmakers)
      ? [providerPayload]
      : [];

  for (const resp of responses) {
    const bookmakers = Array.isArray(resp?.bookmakers) ? resp.bookmakers : [];
    for (const bm of bookmakers) {
      const bmName = String(bm?.name || defaultSource || 'bookmaker_feed').trim();
      const bets = Array.isArray(bm?.bets) ? bm.bets : [];
      for (const bet of bets) {
        const marketKey = parseProviderBetNameToMarketKey(bet?.name);
        if (!marketKey) continue;
        const byLine = new Map();
        for (const v of Array.isArray(bet?.values) ? bet.values : []) {
          const label = String(v?.value || '').trim();
          const odd = toPositiveOddsOrNull(v?.odd);
          const ouMatch = label.match(/^(over|under)\s+([0-9]+(?:\.[0-9]+)?)$/i);
          if (ouMatch) {
            const side = ouMatch[1].toLowerCase();
            const lineVal = Number(ouMatch[2]);
            const entry = byLine.get(lineVal) || {
              market_key: marketKey,
              line_value: lineVal,
              over_odds: null,
              under_odds: null,
              is_locked: Boolean(bet?.suspended || bet?.locked),
              provider_source: `${defaultSource || 'api-football'}:${bmName}`,
              provenance: `Feed bet "${bet?.name}" from ${bmName}`,
            };
            if (side === 'over') entry.over_odds = odd;
            if (side === 'under') entry.under_odds = odd;
            byLine.set(lineVal, entry);
          } else if (marketKey === 'team_assists') {
            const numMatch = label.match(/([0-9]+(?:\.[0-9]+)?)/);
            const lineVal = numMatch ? Number(numMatch[1]) : null;
            const entry = byLine.get(lineVal ?? 'NULL') || {
              market_key: marketKey,
              line_value: lineVal,
              over_odds: odd,
              under_odds: null,
              is_locked: Boolean(bet?.suspended || bet?.locked || odd === null),
              provider_source: `${defaultSource || 'api-football'}:${bmName}`,
              provenance: `Feed bet "${bet?.name}" (${label}) from ${bmName}`,
            };
            byLine.set(lineVal ?? 'NULL', entry);
          }
        }
        for (const entry of byLine.values()) {
          out.push(entry);
        }
      }
    }
  }

  return out;
}

/**
 * Normalizes provider odds payloads into the complete 27-market catalog snapshot rows.
 * Missing or locked lines are NEVER dropped silently — they are stored with `is_locked: true`
 * and `over_odds: null, under_odds: null`.
 */
export function normalizeTeamPropOddsSnapshots({
  fixtureId = '',
  providerPayload = null,
  providerSource = 'unavailable',
  fetchedAtCat = null,
  provenance = '',
} = {}) {
  const cleanFixtureId = String(fixtureId || '').trim();
  const timestampCat = String(fetchedAtCat || formatZambiaIsoNow()).trim();
  const defaultSource = String(providerSource || 'unavailable').trim();
  const feedEntries = extractRawFeedEntries(providerPayload, defaultSource);

  // Index feed entries by market_key -> lineKey
  const feedMap = new Map();
  for (const entry of feedEntries) {
    const lineKey = entry.line_value === null ? 'NULL' : String(Number(entry.line_value));
    const bucket = feedMap.get(entry.market_key) || new Map();
    const existing = bucket.get(lineKey);
    // Prefer an unlocked entry with both odds populated if multiple bookmakers supply the line
    const candidateScore =
      (!entry.is_locked ? 10 : 0) +
      (entry.over_odds !== null ? 2 : 0) +
      (entry.under_odds !== null ? 2 : 0);
    const existingScore = existing
      ? (!existing.is_locked ? 10 : 0) +
        (existing.over_odds !== null ? 2 : 0) +
        (existing.under_odds !== null ? 2 : 0)
      : -1;
    if (candidateScore >= existingScore) {
      bucket.set(lineKey, entry);
      feedMap.set(entry.market_key, bucket);
    }
  }

  const snapshots = [];

  for (const spec of TEAMS_PROPS_MARKETS) {
    const bucket = feedMap.get(spec.market_key) || new Map();
    const configuredLines = Array.isArray(spec.lines) && spec.lines.length > 0 ? spec.lines : [null];
    const emittedLineKeys = new Set();

    // Emit every canonical catalog line (never drop missing/locked lines)
    for (const lineVal of configuredLines) {
      const lineKey = lineVal === null ? 'NULL' : String(Number(lineVal));
      emittedLineKeys.add(lineKey);
      const match = bucket.get(lineKey);

      if (match) {
        const missingOdds =
          spec.line_type === 'OVER_UNDER'
            ? match.over_odds === null || match.under_odds === null
            : match.over_odds === null && match.under_odds === null;
        const isLocked = Boolean(match.is_locked || missingOdds);
        snapshots.push({
          fixture_id: cleanFixtureId,
          market_key: spec.market_key,
          market_group: TEAMS_PROPS_GROUP,
          line_value: lineVal,
          over_odds: match.over_odds,
          under_odds: match.under_odds,
          is_locked: isLocked,
          provider_source: match.provider_source || defaultSource,
          fetched_at_cat: timestampCat,
          provenance:
            match.provenance ||
            provenance ||
            (isLocked
              ? `Locked or incomplete odds from ${match.provider_source || defaultSource}`
              : `Live odds normalized from ${match.provider_source || defaultSource}`),
        });
      } else {
        snapshots.push({
          fixture_id: cleanFixtureId,
          market_key: spec.market_key,
          market_group: TEAMS_PROPS_GROUP,
          line_value: lineVal,
          over_odds: null,
          under_odds: null,
          is_locked: true,
          provider_source: defaultSource,
          fetched_at_cat: timestampCat,
          provenance:
            provenance ||
            (spec.market_key === 'team_assists'
              ? 'Awaiting bookmaker feed payload for team_assists (nullable line/odds)'
              : `Line unavailable from ${defaultSource}; marked LOCKED per Zero Guesses Gate`),
        });
      }
    }

    // Preserve any extra non-standard lines actually delivered by the provider feed
    for (const [lineKey, match] of bucket.entries()) {
      if (emittedLineKeys.has(lineKey)) continue;
      const missingOdds =
        spec.line_type === 'OVER_UNDER'
          ? match.over_odds === null || match.under_odds === null
          : match.over_odds === null && match.under_odds === null;
      snapshots.push({
        fixture_id: cleanFixtureId,
        market_key: spec.market_key,
        market_group: TEAMS_PROPS_GROUP,
        line_value: match.line_value,
        over_odds: match.over_odds,
        under_odds: match.under_odds,
        is_locked: Boolean(match.is_locked || missingOdds),
        provider_source: match.provider_source || defaultSource,
        fetched_at_cat: timestampCat,
        provenance: match.provenance || provenance || `Additional feed line from ${match.provider_source || defaultSource}`,
      });
    }
  }

  return snapshots;
}

/**
 * Evaluates which TEAMS_PROPS markets/lines are eligible for auto-publishing vs forced PASS / LOCKED.
 */
export function evaluateTeamPropSlipsGate({
  teamPropMarkets = [],
  teamPropBaselines = {},
} = {}) {
  const lockedTeamProps = [];
  const eligibleTeamProps = [];

  for (const row of Array.isArray(teamPropMarkets) ? teamPropMarkets : []) {
    const spec = getTeamPropMarketByKey(row?.market_key);
    if (!spec) continue;
    const baselineVal = toFiniteNumberOrNull(teamPropBaselines?.[spec.baseline_field]);
    const hasBaseline = baselineVal !== null;
    const hasOdds =
      spec.line_type === 'OVER_UNDER'
        ? toPositiveOddsOrNull(row?.over_odds) !== null && toPositiveOddsOrNull(row?.under_odds) !== null
        : toPositiveOddsOrNull(row?.over_odds) !== null || toPositiveOddsOrNull(row?.under_odds) !== null;
    const isLocked = row?.is_locked === true || row?.is_locked === 1 || !hasOdds;

    if (isLocked || !hasBaseline) {
      const reasons = [];
      if (isLocked) reasons.push('MARKET_LOCKED_OR_MISSING_ODDS');
      if (!hasBaseline) reasons.push('MISSING_HISTORICAL_BASELINE');
      lockedTeamProps.push({
        market_key: spec.market_key,
        line_value: toFiniteNumberOrNull(row?.line_value),
        slip_eligibility: 'PASS / LOCKED',
        reasons,
        provider_source: row?.provider_source || 'unavailable',
      });
    } else {
      eligibleTeamProps.push({
        market_key: spec.market_key,
        line_value: toFiniteNumberOrNull(row?.line_value),
        over_odds: toPositiveOddsOrNull(row?.over_odds),
        under_odds: toPositiveOddsOrNull(row?.under_odds),
        baseline_value: baselineVal,
        slip_eligibility: 'ELIGIBLE',
        provider_source: row?.provider_source || 'verified',
      });
    }
  }

  return {
    lockedTeamProps,
    eligibleTeamProps,
  };
}

/**
 * Groups flat market_odds_snapshots rows back into the 27-market catalog structure for API & UI consumption.
 */
export function groupTeamPropSnapshotsByMarket({
  snapshots = [],
  marketKey = '',
  baselines = {},
} = {}) {
  const specs = getTeamsPropsMarkets({ marketKey });
  const rowsByKey = new Map();
  for (const row of Array.isArray(snapshots) ? snapshots : []) {
    const key = String(row?.market_key || '').trim().toLowerCase();
    if (!key) continue;
    const list = rowsByKey.get(key) || [];
    list.push({
      fixture_id: row.fixture_id,
      market_key: key,
      line_value: toFiniteNumberOrNull(row.line_value),
      over_odds: toPositiveOddsOrNull(row.over_odds),
      under_odds: toPositiveOddsOrNull(row.under_odds),
      is_locked: Boolean(row.is_locked),
      provider_source: String(row.provider_source || 'unavailable'),
      fetched_at_cat: String(row.fetched_at_cat || formatZambiaIsoNow()),
      provenance: String(row.provenance || ''),
    });
    rowsByKey.set(key, list);
  }

  return specs.map((spec) => {
    const lines = (rowsByKey.get(spec.market_key) || []).sort((a, b) => {
      if (a.line_value === null && b.line_value === null) return 0;
      if (a.line_value === null) return 1;
      if (b.line_value === null) return -1;
      return a.line_value - b.line_value;
    });
    const baselineVal = toFiniteNumberOrNull(baselines?.[spec.baseline_field]);
    const hasUnlockedLine = lines.some((l) => !l.is_locked);
    const hasBaseline = baselineVal !== null;
    const isLocked = lines.length === 0 || !hasUnlockedLine;
    const slipEligibility = !isLocked && hasBaseline ? 'ELIGIBLE' : 'PASS / LOCKED';
    const providerSource = lines[0]?.provider_source || 'unavailable';
    const fetchedAtCat = lines[0]?.fetched_at_cat || null;
    const provenance = lines[0]?.provenance || 'No snapshot stored yet; locked pending verified feed.';

    return {
      market_key: spec.market_key,
      market_group: TEAMS_PROPS_GROUP,
      name: spec.name,
      shortName: spec.shortName,
      side: spec.side,
      half_scope: spec.half_scope,
      metric: spec.metric,
      line_type: spec.line_type,
      configured_lines: spec.lines,
      baseline_field: spec.baseline_field,
      baseline_value: baselineVal,
      is_locked: isLocked,
      slip_eligibility: slipEligibility,
      provider_source: providerSource,
      fetched_at_cat: fetchedAtCat,
      provenance,
      lines,
    };
  });
}
