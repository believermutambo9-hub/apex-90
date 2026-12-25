import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const savedPredictions = pgTable(
  'saved_predictions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    matchTitle: text('match_title').notNull(),
    competition: text('competition').notNull(),
    kickoff: text('kickoff').notNull(),
    riskLevel: text('risk_level').notNull(),
    bestPick: text('best_pick').notNull(),
    confidence: text('confidence').notNull(),
    notes: text('notes').notNull().default(''),
    cardPayloadJson: text('card_payload_json').notNull(),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [
    index('idx_saved_predictions_user_id').on(table.userId),
    index('idx_saved_predictions_created_at').on(table.createdAt),
  ],
);

export const userMemories = pgTable(
  'user_memories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    ownerUid: text('owner_uid').notNull().default(''),
    memoryType: text('memory_type').notNull().default('preference'),
    subjectKey: text('subject_key').notNull().default(''),
    content: text('content').notNull(),
    confidence: doublePrecision('confidence').notNull().default(1),
    sourceRef: text('source_ref').notNull().default('manual_ui'),
    isPinned: boolean('is_pinned').notNull().default(false),
    createdAtCat: text('created_at_cat').notNull().default(''),
    updatedAtCat: text('updated_at_cat').notNull().default(''),
    expiresAtCat: text('expires_at_cat'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_user_memories_owner_uid').on(table.ownerUid),
    index('idx_user_memories_type').on(table.memoryType),
    index('idx_user_memories_user_id').on(table.userId),
  ],
);

export const zmwSlips = pgTable(
  'zmw_slips',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    ownerUid: text('owner_uid').notNull().default(''),
    slipUuid: text('slip_uuid').notNull().unique(),
    title: text('title').notNull().default('Apex 90 Slip'),
    slipType: text('slip_type').notNull().default('multi'),
    stakeZmw: doublePrecision('stake_zmw').notNull().default(0),
    combinedOdds: doublePrecision('combined_odds').notNull().default(1),
    potentialReturnZmw: doublePrecision('potential_return_zmw').notNull().default(0),
    payoutZmw: doublePrecision('payout_zmw').notNull().default(0),
    netProfitZmw: doublePrecision('net_profit_zmw').notNull().default(0),
    status: text('status').notNull().default('PENDING'),
    sourceType: text('source_type').notNull().default('manual'),
    createdAtCat: text('created_at_cat').notNull().default(''),
    settledAtCat: text('settled_at_cat'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_zmw_slips_owner_uid').on(table.ownerUid),
    index('idx_zmw_slips_status').on(table.status),
    index('idx_zmw_slips_user_id').on(table.userId),
  ],
);

export const zmwSlipLegs = pgTable(
  'zmw_slip_legs',
  {
    id: serial('id').primaryKey(),
    slipId: integer('slip_id')
      .references(() => zmwSlips.id, { onDelete: 'cascade' })
      .notNull(),
    legNumber: integer('leg_number').notNull().default(1),
    homeTeam: text('home_team').notNull(),
    awayTeam: text('away_team').notNull(),
    competition: text('competition').notNull().default('Football'),
    matchDateCat: text('match_date_cat').notNull().default(''),
    market: text('market').notNull(),
    selection: text('selection').notNull(),
    certaintyScore: doublePrecision('certainty_score').notNull().default(0),
    odds: doublePrecision('odds').notNull().default(1.25),
    status: text('status').notNull().default('PENDING'),
  },
  (table) => [index('idx_zmw_slip_legs_slip_id').on(table.slipId)],
);

export const verifiedArchive = pgTable(
  'verified_archive',
  {
    id: serial('id').primaryKey(),
    fixtureKey: text('fixture_key').notNull(),
    homeTeam: text('home_team').notNull(),
    awayTeam: text('away_team').notNull(),
    competition: text('competition').notNull().default('Football'),
    matchDateCat: text('match_date_cat').notNull().default(''),
    market: text('market').notNull(),
    selection: text('selection').notNull(),
    certaintyScore: doublePrecision('certainty_score').notNull().default(0),
    odds: doublePrecision('odds'),
    settlementStatus: text('settlement_status').notNull().default('PENDING'),
    actualFtScore: text('actual_ft_score'),
    sourcePayloadJson: text('source_payload_json').notNull().default('{}'),
    createdAtCat: text('created_at_cat').notNull().default(''),
    settledAtCat: text('settled_at_cat'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_verified_archive_status').on(table.settlementStatus),
    index('idx_verified_archive_fixture_key').on(table.fixtureKey),
  ],
);

export const stage4Verdicts = pgTable(
  'stage4_verdicts',
  {
    fixtureId: text('fixture_id').primaryKey(),
    homeTeam: text('home_team').notNull().default(''),
    awayTeam: text('away_team').notNull().default(''),
    competition: text('competition').notNull().default(''),
    decision: text('decision').notNull().default('PASS'),
    confidenceBand: text('confidence_band').notNull().default('NO_EDGE'),
    flagged: boolean('flagged').notNull().default(false),
    verdictPayloadJson: text('verdict_payload_json').notNull().default('{}'),
    savedAtCat: text('saved_at_cat').notNull().default(''),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_stage4_verdicts_decision').on(table.decision),
    index('idx_stage4_verdicts_updated_at').on(table.updatedAt),
  ],
);

export const marketOddsSnapshots = pgTable(
  'market_odds_snapshots',
  {
    id: serial('id').primaryKey(),
    fixtureId: text('fixture_id').notNull(),
    marketKey: text('market_key').notNull(),
    lineValue: doublePrecision('line_value'),
    overOdds: doublePrecision('over_odds'),
    underOdds: doublePrecision('under_odds'),
    isLocked: boolean('is_locked').notNull().default(false),
    providerSource: text('provider_source').notNull().default('unknown'),
    fetchedAtCat: text('fetched_at_cat').notNull().default(''),
    provenanceJson: text('provenance_json').notNull().default('{}'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_market_odds_unique_line').on(
      table.fixtureId,
      table.marketKey,
      table.lineValue,
      table.providerSource,
    ),
    index('idx_market_odds_fixture_id').on(table.fixtureId),
  ],
);

export const teams = pgTable('teams', {
  teamId: text('team_id').primaryKey(),
  canonicalName: text('canonical_name').notNull(),
  shortName: text('short_name').notNull(),
  aliasesJson: text('aliases_json').notNull().default('[]'),
  league: text('league').notNull().default('Unknown'),
  currentElo: doublePrecision('current_elo').notNull().default(1500),
  attackRating: doublePrecision('attack_rating').notNull().default(1.35),
  defenseRating: doublePrecision('defense_rating').notNull().default(1.15),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const matches = pgTable(
  'matches',
  {
    matchId: text('match_id').primaryKey(),
    competition: text('competition').notNull(),
    season: text('season').notNull(),
    kickoffUtc: timestamp('kickoff_utc', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('SCHEDULED'),
    homeTeamId: text('home_team_id').notNull(),
    awayTeamId: text('away_team_id').notNull(),
    homeName: text('home_name').notNull(),
    awayName: text('away_name').notNull(),
    homeGoals: integer('home_goals'),
    awayGoals: integer('away_goals'),
    htHomeGoals: integer('ht_home_goals'),
    htAwayGoals: integer('ht_away_goals'),
    statsJson: text('stats_json').notNull().default('{}'),
    rawPayloadJson: text('raw_payload_json').notNull().default('{}'),
    statsCompleteness: integer('stats_completeness').notNull().default(0),
    sourceProvider: text('source_provider').notNull().default('web'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_matches_competition').on(table.competition),
    index('idx_matches_status').on(table.status),
    index('idx_matches_kickoff_utc').on(table.kickoffUtc),
  ],
);

export const syncState = pgTable('sync_state', {
  syncKey: text('sync_key').primaryKey(),
  source: text('source').notNull(),
  competition: text('competition').notNull(),
  season: text('season').notNull(),
  lastCursor: text('last_cursor').notNull().default(''),
  lastSyncedUtc: timestamp('last_synced_utc', { withTimezone: true }),
  completed: boolean('completed').notNull().default(false),
  backoffUntilUtc: timestamp('backoff_until_utc', { withTimezone: true }),
  consecutiveErrors: integer('consecutive_errors').notNull().default(0),
  lastError: text('last_error').notNull().default(''),
  recordsUpserted: integer('records_upserted').notNull().default(0),
});

export const predictionsLedger = pgTable(
  'predictions_ledger',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id').notNull(),
    competition: text('competition').notNull(),
    homeTeamId: text('home_team_id').notNull(),
    awayTeamId: text('away_team_id').notNull(),
    homeName: text('home_name').notNull(),
    awayName: text('away_name').notNull(),
    kickoffUtc: timestamp('kickoff_utc', { withTimezone: true }).notNull(),
    decision: text('decision').notNull(),
    selectedMarket: text('selected_market').notNull(),
    selectedSelection: text('selected_selection').notNull(),
    skipReason: text('skip_reason').notNull().default(''),
    confidence: doublePrecision('confidence').notNull().default(0),
    probHome: doublePrecision('prob_home').notNull().default(33.3),
    probDraw: doublePrecision('prob_draw').notNull().default(33.4),
    probAway: doublePrecision('prob_away').notNull().default(33.3),
    probBttsYes: doublePrecision('prob_btts_yes').notNull().default(50),
    probOver25: doublePrecision('prob_over_25').notNull().default(50),
    eloDiff: doublePrecision('elo_diff').notNull().default(0),
    expectedGoalsHome: doublePrecision('expected_goals_home').notNull().default(1.3),
    expectedGoalsAway: doublePrecision('expected_goals_away').notNull().default(1.1),
    statsCompleteness: integer('stats_completeness').notNull().default(0),
    featuresJson: text('features_json').notNull().default('{}'),
    explanation: text('explanation').notNull().default(''),
    evidenceJson: text('evidence_json').notNull().default('{}'),
    actualOutcome: text('actual_outcome'),
    wasCorrect: boolean('was_correct'),
    brierScore: doublePrecision('brier_score'),
    avoidedLoss: boolean('avoided_loss'),
    gradedAt: timestamp('graded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_predictions_ledger_match_id').on(table.matchId),
    index('idx_predictions_ledger_kickoff_utc').on(table.kickoffUtc),
    index('idx_predictions_ledger_decision').on(table.decision),
  ],
);

export const researchMemory = pgTable('research_memory', {
  cacheKey: text('cache_key').primaryKey(),
  queryText: text('query_text').notNull(),
  searchPreset: text('search_preset').notNull().default('all'),
  timeRange: text('time_range').notNull().default('anytime'),
  includeDomains: text('include_domains').notNull().default(''),
  excludeDomains: text('exclude_domains').notNull().default(''),
  provider: text('provider').notNull().default('web'),
  sourcesJson: text('sources_json').notNull().default('[]'),
  extractedFactsJson: text('extracted_facts_json').notNull().default('[]'),
  decisionState: text('decision_state').notNull().default('MODERATE / LEAN'),
  confidenceScore: integer('confidence_score').notNull().default(50),
  missingEvidence: text('missing_evidence').notNull().default(''),
  answerSummary: text('answer_summary').notNull().default(''),
  actualOutcome: text('actual_outcome'),
  wasAccurate: boolean('was_accurate'),
  hitCount: integer('hit_count').notNull().default(1),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  gradedAt: timestamp('graded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  savedPredictions: many(savedPredictions),
  memories: many(userMemories),
  slips: many(zmwSlips),
}));

export const savedPredictionsRelations = relations(savedPredictions, ({ one }) => ({
  author: one(users, {
    fields: [savedPredictions.userId],
    references: [users.id],
  }),
}));

export const userMemoriesRelations = relations(userMemories, ({ one }) => ({
  owner: one(users, {
    fields: [userMemories.userId],
    references: [users.id],
  }),
}));

export const zmwSlipsRelations = relations(zmwSlips, ({ one, many }) => ({
  owner: one(users, {
    fields: [zmwSlips.userId],
    references: [users.id],
  }),
  legs: many(zmwSlipLegs),
}));

export const zmwSlipLegsRelations = relations(zmwSlipLegs, ({ one }) => ({
  slip: one(zmwSlips, {
    fields: [zmwSlipLegs.slipId],
    references: [zmwSlips.id],
  }),
}));
