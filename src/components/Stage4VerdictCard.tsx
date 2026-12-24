import { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Globe,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import type { Stage4VerificationRecord } from '../types/chat';
import { TeamCrest } from './TeamCrest';

interface Stage4VerdictCardProps {
  record: Stage4VerificationRecord;
  defaultExpanded?: boolean;
  defaultLang?: 'en' | 'ny';
  compact?: boolean;
}

function safeExternalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function formatImpliedPct(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  const pct = val > 0 && val <= 1 ? val * 100 : val;
  return `${Math.round(pct)}%`;
}

function formatXg(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return val.toFixed(2);
}

function formatFormColor(result: string): string {
  const code = String(result || '').toUpperCase();
  if (code === 'W') return 'text-emerald-700 dark:text-emerald-400';
  if (code === 'D') return 'text-amber-700 dark:text-amber-400';
  if (code === 'L') return 'text-rose-700 dark:text-rose-400';
  return 'text-slate-500 dark:text-slate-400';
}

function confidenceTextClass(band: string): string {
  if (band === 'HIGH') return 'text-emerald-700 dark:text-emerald-400';
  if (band === 'MEDIUM') return 'text-sky-700 dark:text-sky-300';
  if (band === 'LOW') return 'text-amber-700 dark:text-amber-300';
  return 'text-slate-600 dark:text-slate-400';
}

async function copyRecordJson(record: Stage4VerificationRecord): Promise<boolean> {
  const text = JSON.stringify(record, null, 2);
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.className = 'fixed -left-[9999px] top-0 opacity-0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function Stage4VerdictCard({
  record,
  defaultExpanded = false,
  defaultLang = 'en',
  compact = false,
}: Stage4VerdictCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [lang, setLang] = useState<'en' | 'ny'>(defaultLang);
  const [copied, setCopied] = useState(false);

  const s1 = record.stage1_historical;
  const s2 = record.stage2_api;
  const s3 = record.stage3_web_search;
  const s4 = record.stage4_ai_verdict;

  const isPublish = s4.decision === 'PUBLISH';
  const activeSummary = lang === 'ny' ? s4.summary_ny || s4.summary_en : s4.summary_en || s4.summary_ny;
  const conflictCount = s3.conflicts_detected?.length || 0;
  const notesCount = s3.fresh_notes?.length || 0;

  async function handleCopy() {
    const ok = await copyRecordJson(record);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <section
      aria-label={`4-Stage Pipeline Verdict for ${record.fixture_id}`}
      className={`rounded-xl border transition-colors ${
        s3.force_pass_review
          ? 'border-amber-300 bg-amber-50/70 dark:border-amber-700/70 dark:bg-amber-950/25'
          : isPublish
            ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/60 dark:bg-emerald-950/20'
            : 'border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/60'
      }`}
    >
      {/* Header Row — Zero-pill editorial metadata */}
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/80 ${compact ? 'px-3 py-2.5' : 'px-4 py-3'}`}>
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider tabular-nums">
            <span className={isPublish ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
              Stage 4 · {s4.decision}
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
            <span className={confidenceTextClass(s4.confidence_band)}>
              {s4.confidence_band}
            </span>
            {s3.force_pass_review && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  Force Pass Review
                </span>
              </>
            )}
          </div>
          {(record.homeTeam || record.awayTeam) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs font-semibold text-slate-900 dark:text-white">
              <span className="inline-flex items-center gap-1.5">
                <TeamCrest
                  teamName={record.homeTeam || 'Home'}
                  crestUrl={record.homeCrestUrl}
                  size="xs"
                  showPendingLabel={!record.homeCrestUrl}
                />
                <span>{record.homeTeam || 'Home'}</span>
              </span>
              <span className="font-mono text-[10px] font-normal text-slate-400">vs</span>
              <span className="inline-flex items-center gap-1.5">
                <TeamCrest
                  teamName={record.awayTeam || 'Away'}
                  crestUrl={record.awayCrestUrl}
                  size="xs"
                  showPendingLabel={!record.awayCrestUrl}
                />
                <span>{record.awayTeam || 'Away'}</span>
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            <span className="truncate">{record.fixture_id}</span>
            {record.kickoff_cat && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span>{record.kickoff_cat}</span>
              </>
            )}
            {record.data_source && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span>{record.data_source}</span>
              </>
            )}
            {record.fetched_at && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span>{record.fetched_at.slice(0, 16).replace('T', ' ')}Z</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Bilingual EN / Nyanja Segmented Toggle */}
          <div
            role="group"
            aria-label="Verdict language"
            className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
          >
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600 ${
                lang === 'en'
                  ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('ny')}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600 ${
                lang === 'ny'
                  ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Nyanja
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            title="Copy full 4-stage JSON"
            className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'JSON'}</span>
          </button>
        </div>
      </div>

      {/* Stage 4 Bilingual Summary */}
      <div className={`space-y-2 ${compact ? 'px-3 py-2.5' : 'px-4 py-3'}`}>
        <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-100">
          {activeSummary || 'No verdict summary recorded.'}
        </p>

        {s4.reconciliation_notes && (
          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Reconciliation: </span>
            {s4.reconciliation_notes}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{notesCount} fresh {notesCount === 1 ? 'note' : 'notes'}</span>
            <span aria-hidden="true">·</span>
            <span className={conflictCount > 0 ? 'font-medium text-amber-700 dark:text-amber-300' : ''}>
              {conflictCount} {conflictCount === 1 ? 'conflict resolved' : 'conflicts resolved'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Lineups {s2.lineups_confirmed ? 'confirmed' : 'pending'}</span>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:text-emerald-400"
          >
            {expanded ? (
              <>
                Hide 4-stage funnel
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                Inspect 4-stage funnel
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Expandable 4-Stage Pipeline Detail */}
      {expanded && (
        <div className={`grid grid-cols-1 gap-3 border-t border-slate-200/80 md:grid-cols-2 dark:border-slate-800/80 ${compact ? 'px-3 py-3' : 'px-4 py-3.5'}`}>
          {/* Stage 1: Historical DB */}
          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <Database className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              Stage 1 · Historical DB
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div>
                <div className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Home Last 5</div>
                <div className="mt-0.5 flex items-center gap-1 font-mono font-bold">
                  {s1.home_last_5?.length ? (
                    s1.home_last_5.map((r, i) => (
                      <span key={`h-${i}`} className={formatFormColor(r)}>{r}</span>
                    ))
                  ) : (
                    <span className="text-slate-400 font-normal">—</span>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                  xG {formatXg(s1.home_xg_avg)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Away Last 5</div>
                <div className="mt-0.5 flex items-center gap-1 font-mono font-bold">
                  {s1.away_last_5?.length ? (
                    s1.away_last_5.map((r, i) => (
                      <span key={`a-${i}`} className={formatFormColor(r)}>{r}</span>
                    ))
                  ) : (
                    <span className="text-slate-400 font-normal">—</span>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                  xG {formatXg(s1.away_xg_avg)}
                </div>
              </div>
            </div>
            <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-600 dark:border-slate-800/80 dark:text-slate-400 space-y-0.5">
              <div><span className="font-medium text-slate-700 dark:text-slate-300">H2H:</span> {s1.h2h_last_5_summary || 'No recent H2H recorded'}</div>
              {s1.data_cutoff && (
                <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">Cutoff: {s1.data_cutoff}</div>
              )}
            </div>
          </div>

          {/* Stage 2: Live API */}
          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <Radio className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Stage 2 · Live API
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono tabular-nums">
                <span className="font-semibold">{s2.status || 'UNKNOWN'}</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span>{s2.lineups_confirmed ? 'Lineups Confirmed' : 'Pre-Lineup'}</span>
              </div>
              {s2.venue && (
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Venue: <span className="text-slate-800 dark:text-slate-200">{s2.venue}</span>
                </div>
              )}
              <div className="grid grid-cols-3 gap-1 pt-1 text-center font-mono text-[11px] tabular-nums">
                <div className="rounded bg-slate-50 py-1 dark:bg-slate-900">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Home</div>
                  <div className="font-semibold text-slate-900 dark:text-white">{formatImpliedPct(s2.implied_odds?.home)}</div>
                </div>
                <div className="rounded bg-slate-50 py-1 dark:bg-slate-900">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Draw</div>
                  <div className="font-semibold text-slate-900 dark:text-white">{formatImpliedPct(s2.implied_odds?.draw)}</div>
                </div>
                <div className="rounded bg-slate-50 py-1 dark:bg-slate-900">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Away</div>
                  <div className="font-semibold text-slate-900 dark:text-white">{formatImpliedPct(s2.implied_odds?.away)}</div>
                </div>
              </div>
            </div>
            <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-600 dark:border-slate-800/80 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-300">Missing Players: </span>
              {s2.missing_players?.length ? s2.missing_players.join(', ') : 'None flagged by API'}
            </div>
          </div>

          {/* Stage 3: Targeted Web Search & Conflicts */}
          <div className="md:col-span-2 rounded-lg border border-slate-200 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                <Globe className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                Stage 3 · Targeted Web Search &amp; Conflict Resolver
              </div>
              <span className="flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                48h freshness gate
              </span>
            </div>

            {s3.queries_run?.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Targeted Queries ({s3.queries_run.length})
                </div>
                <ul className="space-y-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  {s3.queries_run.map((q, idx) => (
                    <li key={idx} className="truncate">• {q}</li>
                  ))}
                </ul>
              </div>
            )}

            {s3.fresh_notes?.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Verified Notes ({s3.fresh_notes.length})
                </div>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {s3.fresh_notes.map((note, idx) => {
                    const href = safeExternalUrl(note.source_url);
                    return (
                      <li key={idx} className="py-1.5 text-[11px] space-y-0.5">
                        <div className="text-slate-800 dark:text-slate-200">{note.claim}</div>
                        <div className="flex flex-wrap items-center gap-x-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          <span className={note.status === 'OVERRIDES_UNCONFIRMED_API' ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}>
                            {note.status || 'VERIFIED'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{note.confidence}</span>
                          {note.published_at && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{note.published_at}</span>
                            </>
                          )}
                          {href && (
                            <>
                              <span aria-hidden="true">·</span>
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline dark:text-emerald-400"
                              >
                                Source
                                <ArrowUpRight className="h-2.5 w-2.5" aria-hidden="true" />
                              </a>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                No fresh Stage 3 notes passed the 48-hour verification window.
              </div>
            )}

            {s3.conflicts_detected?.length > 0 && (
              <div className="border-t border-slate-100 pt-2 space-y-1.5 dark:border-slate-800/80">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                  Conflicts Resolved ({s3.conflicts_detected.length})
                </div>
                <ul className="space-y-1 text-[11px]">
                  {s3.conflicts_detected.map((c, idx) => (
                    <li key={idx} className="text-slate-700 dark:text-slate-300">
                      <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">{c.type}</span>
                      {' · '}
                      <span className="font-mono text-slate-600 dark:text-slate-400">{c.resolution}</span>
                      {c.player ? ` (${c.player})` : ''}
                      {' — '}
                      <span>{c.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
