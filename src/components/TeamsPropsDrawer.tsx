import { useEffect, useMemo, useState } from 'react';
import { Lock, RefreshCw, ShieldAlert, CheckCircle2 } from 'lucide-react';
import type { TeamPropMarketEntry, TeamsMarketsResponse } from '../types/chat';
import { TeamCrest } from './TeamCrest';

interface TeamsPropsDrawerProps {
  fixtureId?: string | null;
  homeTeam: {
    name: string;
    short?: string;
    crestUrl?: string | null;
    crestVerified?: boolean;
  };
  awayTeam: {
    name: string;
    short?: string;
    crestUrl?: string | null;
    crestVerified?: boolean;
  };
  competition?: string;
}

type GroupFilter = 'ALL' | 'FT' | 'H1' | 'ASSISTS';

function formatOdds(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return val.toFixed(2);
}

function getSideLabel(side: TeamPropMarketEntry['side'], homeName: string, awayName: string): string {
  switch (side) {
    case 'HOME':
      return homeName;
    case 'AWAY':
      return awayName;
    case '1ST_HALF_HOME':
      return `1H · ${homeName}`;
    case '1ST_HALF_AWAY':
      return `1H · ${awayName}`;
  }
}

export function TeamsPropsDrawer({
  fixtureId,
  homeTeam,
  awayTeam,
  competition,
}: TeamsPropsDrawerProps) {
  const [data, setData] = useState<TeamsMarketsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('ALL');
  const [marketKeyFilter, setMarketKeyFilter] = useState('');

  const effectiveId = useMemo(() => {
    const raw = String(fixtureId || '').trim();
    if (raw && /^[A-Za-z0-9_-]{2,120}$/.test(raw)) return raw;
    const slug = `${homeTeam.name}_${awayTeam.name}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64);
    return slug || 'fixture_lookup';
  }, [fixtureId, homeTeam.name, awayTeam.name]);

  const fetchMarkets = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        group: 'TEAMS_PROPS',
        homeTeam: homeTeam.name,
        awayTeam: awayTeam.name,
      });
      if (marketKeyFilter.trim()) {
        qs.set('market_key', marketKeyFilter.trim());
      }
      const res = await fetch(`/api/fixtures/${encodeURIComponent(effectiveId)}/markets?${qs.toString()}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as TeamsMarketsResponse;
      if (!json.ok) {
        throw new Error('Unable to load TEAMS_PROPS markets');
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load team prop markets');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchMarkets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveId, marketKeyFilter]);

  const groupedMarkets = useMemo(() => {
    const all = data?.markets || [];
    return all.filter((m) => {
      if (groupFilter === 'FT') return m.half_scope === 'FT' && m.line_type === 'OVER_UNDER';
      if (groupFilter === 'H1') return m.half_scope === 'H1';
      if (groupFilter === 'ASSISTS') return m.line_type === 'ASSIST_COUNT';
      return true;
    });
  }, [data, groupFilter]);

  const resolvedHomeCrest = data?.fixture?.homeCrestUrl ?? homeTeam.crestUrl ?? null;
  const resolvedAwayCrest = data?.fixture?.awayCrestUrl ?? awayTeam.crestUrl ?? null;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700/80 dark:bg-slate-900/60">
      {/* Header with real crests & provenance */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-700/80">
        <div className="flex items-center gap-2">
          <TeamCrest
            teamName={homeTeam.name}
            crestUrl={resolvedHomeCrest}
            size="xs"
            showPendingLabel={false}
          />
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            {homeTeam.short || homeTeam.name} vs {awayTeam.short || awayTeam.name}
          </span>
          <TeamCrest
            teamName={awayTeam.name}
            crestUrl={resolvedAwayCrest}
            size="xs"
            showPendingLabel={false}
          />
          {competition && (
            <span className="hidden text-[11px] text-slate-500 sm:inline dark:text-slate-400">
              · {competition}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          {data && (
            <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {data.eligible_count} eligible · {data.locked_count} locked / {data.total_catalog_markets}
            </span>
          )}
          <button
            type="button"
            onClick={() => void fetchMarkets()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Group filter pills & provenance bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          {([
            ['ALL', 'All (27)'],
            ['FT', 'Full-Time O/U (15)'],
            ['H1', '1st Half O/U (11)'],
            ['ASSISTS', 'Assists (1)'],
          ] as Array<[GroupFilter, string]>).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setGroupFilter(val)}
              className={`rounded-md border px-2 py-1 font-semibold transition-colors ${
                groupFilter === val
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter team prop market key"
          value={marketKeyFilter}
          onChange={(e) => setMarketKeyFilter(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <option value="">All market keys</option>
          {(data?.markets || []).map((m) => (
            <option key={m.market_key} value={m.market_key}>
              {m.market_key}
            </option>
          ))}
        </select>
      </div>

      {data && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-200 bg-white/80 px-2.5 py-1.5 font-mono text-[10px] text-slate-600 dark:border-slate-700/80 dark:bg-slate-950/40 dark:text-slate-300">
          <span>Source: {data.data_source}</span>
          <span>Fetched (CAT): {data.fetched_at_cat}</span>
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
            Missing odds or baselines force PASS / LOCKED
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          Failed to load Teams markets: {error}
        </div>
      )}

      {loading && !data && (
        <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Loading 27 TEAMS_PROPS markets…
        </div>
      )}

      {!loading && groupedMarkets.length > 0 && (
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {groupedMarkets.map((mkt) => (
            <div
              key={mkt.market_key}
              className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700/80 dark:bg-slate-950/50"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {mkt.shortName}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {mkt.market_key}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                    {getSideLabel(mkt.side, homeTeam.short || homeTeam.name, awayTeam.short || awayTeam.name)} ·{' '}
                    {mkt.metric} · Baseline:{' '}
                    <span className="font-mono">
                      {mkt.baseline_value !== null ? mkt.baseline_value : 'NO_DATA'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {mkt.is_locked || mkt.slip_eligibility !== 'ELIGIBLE' ? (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                      <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                      {mkt.is_locked ? 'LOCKED' : 'PASS / LOCKED'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                      <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                      ELIGIBLE
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-2 overflow-x-auto">
                <table className="w-full border-collapse text-[11px] tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-1 pr-2 font-medium">Line</th>
                      <th className="py-1 px-2 text-right font-medium">Over</th>
                      <th className="py-1 px-2 text-right font-medium">Under</th>
                      <th className="py-1 px-2 text-center font-medium">State</th>
                      <th className="py-1 pl-2 text-left font-medium">Provenance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {mkt.lines.map((ln, idx) => (
                      <tr key={`${mkt.market_key}-${ln.line_value ?? 'null'}-${idx}`}>
                        <td className="py-1 pr-2 font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {ln.line_value !== null ? ln.line_value : 'Nullable'}
                        </td>
                        <td className="py-1 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                          {formatOdds(ln.over_odds)}
                        </td>
                        <td className="py-1 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                          {formatOdds(ln.under_odds)}
                        </td>
                        <td className="py-1 px-2 text-center">
                          {ln.is_locked ? (
                            <span className="font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              LOCKED
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              OPEN
                            </span>
                          )}
                        </td>
                        <td className="py-1 pl-2 max-w-[240px] truncate text-[10px] text-slate-500 dark:text-slate-400" title={ln.provenance}>
                          {ln.provider_source} · {ln.provenance}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
