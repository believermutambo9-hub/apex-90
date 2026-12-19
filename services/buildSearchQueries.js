/**
 * Stage 3 Targeted Query Builder (`services/buildSearchQueries.js`)
 *
 * Dynamically builds narrow, high-signal web search queries from Stage 2 API
 * context (`homeTeam`, `awayTeam`, `kickoffDate`, and up to 2 key `missingPlayers`).
 * Never runs broad generic queries.
 */

export function buildStage3Queries({ homeTeam, awayTeam, missingPlayers = [], kickoffDate }) {
  const safeHome = String(homeTeam || '').trim();
  const safeAway = String(awayTeam || '').trim();
  const safeDate = String(kickoffDate || '').trim();

  const queries = [
    `"${safeHome}" vs "${safeAway}" press conference team news ${safeDate}`.trim(),
    `"${safeHome}" vs "${safeAway}" predicted lineup injury update ${safeDate}`.trim(),
  ];

  // Add a targeted query only for up to 2 key missing players from Stage 2
  const safeMissing = Array.isArray(missingPlayers) ? missingPlayers : [];
  safeMissing.slice(0, 2).forEach((player) => {
    const raw =
      typeof player === 'string'
        ? player
        : player && typeof player === 'object'
          ? String(player.name || player.player || '')
          : '';
    const cleanPlayerName = raw.split('(')[0].trim();
    if (!cleanPlayerName) return;
    queries.push(`"${cleanPlayerName}" injury fitness update ${safeDate}`.trim());
  });

  return queries;
}
