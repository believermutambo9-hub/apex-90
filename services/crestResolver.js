// services/crestResolver.js — normalize real crest URLs from APIs + local cache
import fs from 'node:fs';
import path from 'node:path';

const PUBLIC_CRESTS_DIR = path.resolve(process.cwd(), 'public', 'assets', 'crests');
const ALLOWED_EXTS = ['png', 'svg', 'webp', 'jpg', 'jpeg'];
const SAFE_TEAM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_LOCAL_CREST_RE = /^\/assets\/crests\/[A-Za-z0-9_-]+\.(png|svg|webp|jpg|jpeg)$/i;

/**
 * Validates that a crest URL is either an http(s) remote URL or a safe local /assets/crests/ file path.
 * Never returns data:, javascript:, or traversal paths.
 */
export function isSafeCrestUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (SAFE_LOCAL_CREST_RE.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Sanitizes a provider team ID so it can safely be used for cache lookups.
 */
export function sanitizeTeamId(teamId) {
  if (teamId === null || teamId === undefined) return null;
  const cleaned = String(teamId).trim();
  if (!cleaned || !SAFE_TEAM_ID_RE.test(cleaned)) return null;
  return cleaned;
}

/**
 * Checks if a verified local crest file exists under public/assets/crests/{teamId}.{ext}.
 */
export function findLocalCachedCrest(teamId) {
  const safeId = sanitizeTeamId(teamId);
  if (!safeId) return null;

  for (const ext of ALLOWED_EXTS) {
    const absPath = path.join(PUBLIC_CRESTS_DIR, `${safeId}.${ext}`);
    const resolved = path.resolve(absPath);
    if (!resolved.startsWith(PUBLIC_CRESTS_DIR + path.sep)) continue;
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return `/assets/crests/${safeId}.${ext}`;
      }
    } catch {
      // Ignore filesystem read errors and fall through to API crest or missing state.
    }
  }
  return null;
}

/**
 * Canonical resolver matching the Apex 90 contract:
 * local_cache -> provider_api -> missing.
 * Never fabricates placeholder logos or club badges.
 */
export function resolveTeamCrest({ teamId, apiCrestUrl, cachedAssetPath }) {
  if (cachedAssetPath && isSafeCrestUrl(cachedAssetPath)) {
    return { url: cachedAssetPath.trim(), source: 'local_cache', verified: true };
  }
  if (apiCrestUrl && /^https?:\/\//i.test(String(apiCrestUrl).trim()) && isSafeCrestUrl(apiCrestUrl)) {
    return { url: String(apiCrestUrl).trim(), source: 'provider_api', verified: true };
  }
  return { url: null, source: 'missing', verified: false };
}

/**
 * Combines disk lookup under /public/assets/crests/ with remote provider crest URL.
 */
export function resolveAndNormalizeTeamCrest({ teamId, apiCrestUrl, provider = null }) {
  const safeId = sanitizeTeamId(teamId);
  const candidates = [safeId];
  if (provider && safeId) {
    const prefix = provider.includes('football-data')
      ? 'fd'
      : provider.includes('api-football')
        ? 'af'
        : provider.includes('espn')
          ? 'espn'
          : '';
    if (prefix) {
      candidates.unshift(`${prefix}_${safeId}`);
    }
  }

  let cachedAssetPath = null;
  for (const candidate of candidates) {
    if (!candidate) continue;
    const hit = findLocalCachedCrest(candidate);
    if (hit) {
      cachedAssetPath = hit;
      break;
    }
  }

  const resolved = resolveTeamCrest({
    teamId: safeId,
    apiCrestUrl: apiCrestUrl ? String(apiCrestUrl).trim() : null,
    cachedAssetPath,
  });

  return {
    teamId: safeId,
    ...resolved,
  };
}
