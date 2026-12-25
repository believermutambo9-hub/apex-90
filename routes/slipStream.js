/**
 * Apex 90 Live Slip Stream Router (ES Module)
 * Exposes POST /api/v1/slips/stream (Server-Sent Events) backed by real
 * fixture discovery, live/cached web evidence checks, and slipBuilderService.
 */

import { Router } from 'express';
import { logger } from '../services/logger.js';
import { generateHighConfidenceSlip } from '../services/slipBuilderService.js';
import {
  fetchEspnUpcomingFixturesGlobal,
  getFixturesAndLiveScores,
} from '../services/footballDataService.js';
import { getScheduledUpcomingFromMemory } from '../services/memoryService.js';
import { searchLiveNews, searchWeb } from '../services/webSearchService.js';
import { formatZambiaDate } from '../services/zambiaTime.js';

const MAX_STREAM_CANDIDATES = 12;

function sendSseEvent(res, event, payload) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function withTimeout(promise, ms, fallbackValue = null) {
  let timer;
  const race = Promise.race([
    Promise.resolve(promise).catch(() => fallbackValue),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallbackValue), ms);
    }),
  ]);
  return race.finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function normalizeFixtureRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const homeTeam = String(raw.homeTeam || raw.home_team || raw.home || '').trim();
  const awayTeam = String(raw.awayTeam || raw.away_team || raw.away || '').trim();
  if (!homeTeam || !awayTeam) return null;
  const competition = String(
    raw.competition || raw.league || raw.leagueName || 'Football',
  ).trim();
  return {
    homeTeam,
    awayTeam,
    competition,
    kickoffUtc: String(raw.kickoffUtc || raw.kickoff || raw.date || '').trim(),
  };
}

function dedupeFixtures(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const normalized = normalizeFixtureRecord(item);
    if (!normalized) continue;
    const key = `${normalized.homeTeam.toLowerCase()}__${normalized.awayTeam.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(normalized);
  }
  return out;
}

export function createSlipStreamRouter() {
  const router = Router();

  // POST /api/v1/slips/stream
  router.post('/stream', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const requestedLegs = Math.min(
      40,
      Math.max(1, Math.round(Number(body.requestedLegs ?? body.size ?? 5)) || 5),
    );
    const leagueIds = Array.isArray(body.leagueIds)
      ? body.leagueIds.map((id) => String(id || '').trim()).filter(Boolean)
      : Array.isArray(body.leagues)
        ? body.leagues.map((id) => String(id || '').trim()).filter(Boolean)
        : [];
    const predictAllLeagues = body.predictAllLeagues !== false;
    const activeLeagues = predictAllLeagues ? [] : leagueIds;
    const targetDate =
      typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())
        ? body.date.trim()
        : formatZambiaDate();
    const marketMode =
      typeof body.marketMode === 'string' && body.marketMode.trim()
        ? body.marketMode.trim()
        : 'safest_overall';
    const targetMarket =
      typeof body.targetMarket === 'string' ? body.targetMarket.trim() : '';
    const minHitRate = Number.isFinite(Number(body.minHitRate))
      ? Number(body.minHitRate)
      : 0;
    const bypassCache = Boolean(body.bypassCache);

    // Required SSE headers (including nginx/proxy buffering disable)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

    try {
      sendSseEvent(res, 'stage', { label: 'Discovering upcoming fixtures...' });
      sendSseEvent(res, 'sentence', {
        text: `Scanning upcoming fixtures across ${
          predictAllLeagues ? 'all tracked leagues' : activeLeagues.join(', ') || 'selected leagues'
        } for ${targetDate} (CAT).`,
      });

      const [espnRaw, apiRaw, memRaw] = await Promise.all([
        withTimeout(
          fetchEspnUpcomingFixturesGlobal({
            date: targetDate,
            leagues: activeLeagues,
            limit: 60,
          }),
          4500,
          [],
        ),
        withTimeout(
          getFixturesAndLiveScores({
            date: targetDate,
            league: activeLeagues[0] || '',
            bypassCache,
          }),
          4000,
          null,
        ),
        Promise.resolve(
          getScheduledUpcomingFromMemory({
            fromDate: targetDate,
            limit: 60,
          }),
        ),
      ]);

      if (clientDisconnected) return;

      const apiList = Array.isArray(apiRaw?.fixtures)
        ? apiRaw.fixtures
        : Array.isArray(apiRaw?.matches)
          ? apiRaw.matches
          : [];
      const discovered = dedupeFixtures([
        ...(Array.isArray(espnRaw) ? espnRaw : []),
        ...apiList,
        ...(Array.isArray(memRaw) ? memRaw : []),
      ]);

      const streamBatch = discovered.slice(0, MAX_STREAM_CANDIDATES);

      sendSseEvent(res, 'stage', {
        label:
          streamBatch.length > 0
            ? `Deep-searching ${streamBatch.length} fixtures...`
            : 'Building slip from verified historical pools...',
      });
      sendSseEvent(res, 'sentence', {
        text: `Found ${discovered.length} candidate matches${
          discovered.length > streamBatch.length
            ? `; verifying the first ${streamBatch.length} with live evidence search.`
            : '. Running multi-source evidence verification.'
        }`,
      });

      for (let i = 0; i < streamBatch.length; i++) {
        if (clientDisconnected) return;
        const fixture = streamBatch[i];
        const query = `${fixture.homeTeam} vs ${fixture.awayTeam} ${fixture.competition} injuries lineup`;

        let sourceCount = 0;
        let providerLabel = 'none';
        let cacheTag = 'live web';

        const newsRes = await withTimeout(
          searchLiveNews({
            query,
            category: 'sports',
            timeRange: 'week',
            maxResults: 4,
          }),
          3500,
          null,
        );

        if (newsRes?.ok && Array.isArray(newsRes.articles) && newsRes.articles.length > 0) {
          sourceCount = newsRes.articles.length;
          providerLabel = newsRes.provider || 'news';
          cacheTag = newsRes.cached ? 'cached' : 'live news';
        } else {
          const webRes = await withTimeout(
            searchWeb({
              query,
              mode: 'auto',
              maxResults: 4,
            }),
            3500,
            null,
          );
          if (webRes?.ok && Array.isArray(webRes.sources)) {
            sourceCount = webRes.sources.length;
            providerLabel = webRes.provider || 'web';
            cacheTag = webRes.cached ? 'cached' : 'live web';
          }
        }

        if (clientDisconnected) return;

        sendSseEvent(res, 'sentence', {
          text:
            sourceCount > 0
              ? `Checked ${fixture.homeTeam} vs ${fixture.awayTeam} (${cacheTag} via ${providerLabel}, ${sourceCount} sources).`
              : `Checked ${fixture.homeTeam} vs ${fixture.awayTeam} (no fresh web reports found; relying on verified historical baselines).`,
        });
      }

      if (clientDisconnected) return;

      sendSseEvent(res, 'stage', { label: 'Assembling & reconciling slip...' });

      const slip = await generateHighConfidenceSlip({
        size: requestedLegs,
        date: targetDate,
        leagues: activeLeagues,
        marketMode,
        targetMarket,
        minHitRate,
        bypassCache,
      });

      if (clientDisconnected) return;

      const generatedLegs = Number(slip?.qualifiedCount ?? slip?.legs?.length ?? 0);
      const coverageStatus =
        generatedLegs >= requestedLegs
          ? 'FULL'
          : generatedLegs > 0
            ? 'PARTIAL'
            : 'EMPTY';

      sendSseEvent(res, 'sentence', {
        text:
          coverageStatus === 'FULL'
            ? `Built a FULL ${generatedLegs}/${requestedLegs} slip for ${targetDate} (avg hit ${slip?.averageLegHitRate ?? 0}%).`
            : `Built a ${coverageStatus} ${generatedLegs}/${requestedLegs} slip for ${targetDate} after applying certainty and sample gates.`,
      });

      if (slip?.shortfallNote) {
        sendSseEvent(res, 'sentence', { text: slip.shortfallNote });
      }

      sendSseEvent(res, 'result', {
        ...slip,
        coverageStatus,
        generatedLegs,
        requestedLegs,
      });
      sendSseEvent(res, 'done', { ok: true });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Deep-search stream failed.';
      logger.error('POST /api/v1/slips/stream failed', message);
      sendSseEvent(res, 'error', { message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  return router;
}

export default createSlipStreamRouter();
