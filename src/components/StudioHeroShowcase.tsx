import { useEffect, useState } from 'react';
import { ArrowRight, Radio } from 'lucide-react';
import type { FixtureItem } from '../types/chat';
import { TeamCrest } from './TeamCrest';

interface StudioHeroShowcaseProps {
  upcomingFixtures: FixtureItem[];
  sending: boolean;
  onAnalyzeFixture: (homeTeam: string, awayTeam: string, competition?: string) => void;
  formatKickoff: (utcDate: string, status?: string, score?: string | null) => string;
}

const STUDIO_HOST_IMAGE = '/src/assets/images/apex_90_host_studio_1797667942319.jpg';

const PIPELINE_STAGES = [
  { index: '01', name: 'Historical DB', detail: 'Last 5 form, xG averages, H2H cutoff' },
  { index: '02', name: 'Live API', detail: 'Official lineups, injuries, implied odds' },
  { index: '03', name: 'Web Search', detail: 'Targeted queries & 48h conflict gate' },
  { index: '04', name: 'AI Verdict', detail: 'EN & Nyanja calibrated call or PASS' },
];

function getCatClockString(): string {
  try {
    return `${new Intl.DateTimeFormat('en-ZM', {
      timeZone: 'Africa/Lusaka',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .format(new Date())
      .replace(/^24:/, '00:')} CAT`;
  } catch {
    return 'CAT (UTC+2)';
  }
}

export function StudioHeroShowcase({
  upcomingFixtures,
  sending,
  onAnalyzeFixture,
  formatKickoff,
}: StudioHeroShowcaseProps) {
  const [clock, setClock] = useState<string>(() => getCatClockString());
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setClock(getCatClockString()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const featured = upcomingFixtures.slice(0, 3);

  return (
    <aside
      aria-label="Broadcast Studio & Live Slate"
      className="apex-broadcast-rule relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-sm lg:h-full dark:border-slate-800"
    >
      {/* Background Host Photograph with zero-broken-image fallback */}
      {!imgFailed ? (
        <img
          src={STUDIO_HOST_IMAGE}
          alt="Apex 90 football analyst presenting live tactical match metrics in the Lusaka broadcast studio"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-[center_20%] transition-transform duration-500"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950 flex items-center justify-center"
        >
          <Radio className="h-14 w-14 text-emerald-500/40" />
        </div>
      )}

      {/* Measured contrast scrim guaranteeing >= 4.5:1 legibility across all luminances */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/20"
      />

      {/* Top unobtrusive CAT time metadata (zero pills) */}
      <div className="relative z-10 mb-auto flex items-center justify-between px-4 pt-4 text-[11px] font-mono font-medium text-slate-200 tabular-nums">
        <span>Lusaka Broadcast Desk</span>
        <span className="text-amber-300">{clock}</span>
      </div>

      {/* Bottom Interactive Slate or 4-Stage Pipeline Summary */}
      <div className="relative z-10 space-y-3 p-4 sm:p-5">
        {featured.length > 0 ? (
          <>
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="font-semibold text-white">Quick Match Slate</span>
              <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                {upcomingFixtures.length} scheduled
              </span>
            </div>

            <div className="divide-y divide-white/15 border-t border-white/15">
              {featured.map((fix, idx) => (
                <button
                  key={`${fix.homeTeam}-${fix.awayTeam}-${idx}`}
                  type="button"
                  disabled={sending}
                  onClick={() => onAnalyzeFixture(fix.homeTeam, fix.awayTeam, fix.competition)}
                  className="group flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:text-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 truncate text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors">
                      <TeamCrest
                        teamName={fix.homeTeam}
                        crestUrl={fix.homeCrestUrl ?? fix.crest_url?.home}
                        size="xs"
                        surface="dark"
                        showPendingLabel={false}
                      />
                      <span className="truncate">{fix.homeTeam}</span>
                      <span className="text-slate-400 font-normal text-xs">vs</span>
                      <TeamCrest
                        teamName={fix.awayTeam}
                        crestUrl={fix.awayCrestUrl ?? fix.crest_url?.away}
                        size="xs"
                        surface="dark"
                        showPendingLabel={false}
                      />
                      <span className="truncate">{fix.awayTeam}</span>
                    </div>
                    <div className="truncate text-[11px] text-slate-300 tabular-nums">
                      {fix.competition}
                      <span aria-hidden="true"> · </span>
                      {formatKickoff(fix.utcDate, fix.status, fix.score)}
                    </div>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-emerald-400 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="text-xs font-semibold text-white">
              Four-Stage Evidence Funnel
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-white/15 pt-3">
              {PIPELINE_STAGES.map((stage) => (
                <div key={stage.index} className="space-y-0.5">
                  <div className="font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
                    {stage.index}. {stage.name}
                  </div>
                  <p className="text-[11px] leading-snug text-slate-300">
                    {stage.detail}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
