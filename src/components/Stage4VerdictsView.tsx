import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  Stage4ConfidenceBand,
  Stage4VerdictListItem,
  Stage4VerdictsResponse,
  Stage4VerdictStats,
} from '../types/chat';
import { authFetch } from '../utils/authFetch';
import { Stage4VerdictCard } from './Stage4VerdictCard';
import { TeamCrest } from './TeamCrest';

interface Stage4VerdictsViewProps {
  active?: boolean;
  onOpenPredict?: () => void;
}

type VerdictFilter = 'all' | 'PUBLISH' | 'PASS' | 'flagged';

const EMPTY_STATS: Stage4VerdictStats = {
  total: 0,
  publishCount: 0,
  passCount: 0,
  flaggedCount: 0,
  highConfidenceCount: 0,
  mediumConfidenceCount: 0,
  lowConfidenceCount: 0,
  noEdgeCount: 0,
  latestSavedAtCat: null,
};

function confidenceTextColor(band: Stage4ConfidenceBand): string {
  if (band === 'HIGH') return 'text-emerald-700 dark:text-emerald-400';
  if (band === 'MEDIUM') return 'text-sky-700 dark:text-sky-300';
  if (band === 'LOW') return 'text-amber-700 dark:text-amber-300';
  return 'text-slate-500 dark:text-slate-400';
}

export function Stage4VerdictsView({ active = true, onOpenPredict }: Stage4VerdictsViewProps) {
  const [items, setItems] = useState<Stage4VerdictListItem[]>([]);
  const [stats, setStats] = useState<Stage4VerdictStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<VerdictFilter>('all');
  const [bandFilter, setBandFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [lang, setLang] = useState<'en' | 'ny'>('en');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadVerdicts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filter === 'PUBLISH' || filter === 'PASS') {
        params.set('decision', filter);
      } else if (filter === 'flagged') {
        params.set('flaggedOnly', 'true');
      }
      if (bandFilter) params.set('confidenceBand', bandFilter);
      if (search.trim()) params.set('search', search.trim());
      params.set('limit', '100');

      const res = await fetch(`/api/verdicts?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as Stage4VerdictsResponse;
      if (!data.ok) {
        throw new Error('Failed to load Stage 4 verdicts.');
      }
      setItems(Array.isArray(data.items) ? data.items : []);
      setStats(data.stats || EMPTY_STATS);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach verdicts API.');
    } finally {
      setLoading(false);
    }
  }, [filter, bandFilter, search]);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      void loadVerdicts();
    }, search.trim() ? 220 : 0);
    return () => clearTimeout(timer);
  }, [active, loadVerdicts, search]);

  async function handleDelete(fixtureId: string) {
    setDeletingId(fixtureId);
    setError(null);
    try {
      const res = await authFetch(`/api/verdicts/${encodeURIComponent(fixtureId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Delete failed (HTTP ${res.status})`);
      }
      setConfirmDeleteId(null);
      if (expandedId === fixtureId) setExpandedId(null);
      await loadVerdicts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete verdict.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900/85">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Saved Verdicts</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {stats.total}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            SQLite · stage4_verdicts
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900/85">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Publish</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {stats.publishCount}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {stats.highConfidenceCount} high · {stats.mediumConfidenceCount} med
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900/85">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Pass (No Edge)</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {stats.passCount}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {stats.noEdgeCount} zero-guess gate
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900/85">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Force-Pass Flagged</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
            {stats.flaggedCount}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            Stage 3 contradictions
          </div>
        </div>
      </section>

      {/* Controls */}
      <section className="rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900/85">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'PUBLISH', label: 'PUBLISH' },
                { id: 'PASS', label: 'PASS' },
                { id: 'flagged', label: 'Flagged' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600 ${
                  filter === btn.id
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by confidence band"
              value={bandFilter}
              onChange={(e) => setBandFilter(e.target.value)}
              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="">All Bands</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
              <option value="NO_EDGE">NO_EDGE</option>
            </select>

            <div
              role="group"
              aria-label="Summary language"
              className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                  lang === 'en'
                    ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('ny')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                  lang === 'ny'
                    ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Nyanja
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadVerdicts()}
              disabled={loading}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search fixture ID, English or Nyanja verdict, reconciliation notes..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:focus:border-emerald-500"
          />
        </div>
      </section>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/35 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadVerdicts()}
            className="font-semibold underline hover:no-underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Results List */}
      {loading && items.length === 0 ? (
        <div className="space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <section className="rounded-xl border border-dashed border-slate-300 bg-white/85 px-6 py-10 text-center space-y-3 dark:border-slate-700 dark:bg-slate-900/60">
          <ShieldCheck className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              No saved 4-stage verdicts match this view
            </h2>
            <p className="mx-auto max-w-md text-xs text-slate-600 dark:text-slate-400">
              Every match evaluated through the sequential Historical DB → Live API → Targeted Web Search → Conflict Resolver → Stage 4 AI pipeline is saved here automatically.
            </p>
          </div>
          {onOpenPredict && (
            <button
              type="button"
              onClick={onOpenPredict}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Run a Match Prediction
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isExpanded = expandedId === item.fixture_id;
            const summaryText =
              lang === 'ny'
                ? item.summary_ny || item.summary_en
                : item.summary_en || item.summary_ny;
            const isConfirming = confirmDeleteId === item.fixture_id;

            return (
              <article
                key={item.fixture_id}
                className="rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-xs space-y-2.5 dark:border-slate-800 dark:bg-slate-900/85"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 font-mono text-[11px] font-semibold uppercase tracking-wider tabular-nums">
                      <span
                        className={
                          item.decision === 'PUBLISH'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {item.decision}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span className={confidenceTextColor(item.confidence_band)}>
                        {item.confidence_band}
                      </span>
                      {item.force_pass_review && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Flagged
                          </span>
                        </>
                      )}
                    </div>
                    {(item.record?.homeTeam || item.record?.awayTeam) && (
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                        <span className="inline-flex items-center gap-1.5">
                          <TeamCrest
                            teamName={item.record.homeTeam || 'Home'}
                            crestUrl={item.record.homeCrestUrl}
                            size="xs"
                            showPendingLabel={false}
                          />
                          <span>{item.record.homeTeam || 'Home'}</span>
                        </span>
                        <span className="font-mono text-[10px] font-normal text-slate-400">vs</span>
                        <span className="inline-flex items-center gap-1.5">
                          <TeamCrest
                            teamName={item.record.awayTeam || 'Away'}
                            crestUrl={item.record.awayCrestUrl}
                            size="xs"
                            showPendingLabel={false}
                          />
                          <span>{item.record.awayTeam || 'Away'}</span>
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                      <span className="font-semibold break-all">{item.fixture_id}</span>
                      {item.kickoff_cat && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.kickoff_cat}
                          </span>
                        </>
                      )}
                      {item.record?.data_source && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.record.data_source}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {summaryText || item.reconciliation_notes || 'No summary text recorded.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.fixture_id)}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {isExpanded ? (
                        <>
                          Hide
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </>
                      ) : (
                        <>
                          Inspect
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </>
                      )}
                    </button>

                    {isConfirming ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deletingId === item.fixture_id}
                          onClick={() => void handleDelete(item.fixture_id)}
                          className="min-h-[30px] rounded-lg bg-rose-600 px-2.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                        >
                          {deletingId === item.fixture_id ? 'Deleting...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[30px] rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Delete verdict ${item.fixture_id}`}
                        title="Delete saved verdict"
                        onClick={() => setConfirmDeleteId(item.fixture_id)}
                        className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-rose-800 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && item.record && (
                  <div className="pt-1">
                    <Stage4VerdictCard
                      record={item.record}
                      defaultExpanded
                      defaultLang={lang}
                      compact
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
