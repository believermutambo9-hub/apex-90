import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  Calendar,
  Code2,
  Database,
  Layers,
  LayoutGrid,
  Moon,
  Network,
  Newspaper,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { ArchiveSubTab } from './ArchiveHubView';

export type PaletteTargetTab =
  | 'chat'
  | 'slips'
  | 'live'
  | 'archive'
  | 'markets'
  | 'tester'
  | 'news'
  | 'smart-match'
  | 'ledger'
  | 'brain'
  | 'contract';

interface CommandAction {
  id: string;
  label: string;
  description: string;
  group: 'Navigate' | 'Quick Action' | 'Analyze Fixture';
  icon: typeof Sparkles;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (tab: PaletteTargetTab, archiveSubTab?: ArchiveSubTab) => void;
  onPredictFixture: (homeTeam: string, awayTeam: string) => void;
  onNewPrediction: () => void;
  onOpenTools: () => void;
}

function parseFixtureQuery(raw: string): { home: string; away: string } | null {
  const cleaned = raw.trim();
  const match = cleaned.match(/^(.{2,40}?)\s+(?:vs\.?|v\.?|versus|-)\s+(.{2,40})$/i);
  if (!match) return null;
  const home = match[1].trim();
  const away = match[2].trim();
  if (!home || !away || home.toLowerCase() === away.toLowerCase()) return null;
  return { home, away };
}

export function CommandPalette({
  open,
  onClose,
  theme,
  onToggleTheme,
  onNavigate,
  onPredictFixture,
  onNewPrediction,
  onOpenTools,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  const baseActions = useMemo<CommandAction[]>(
    () => [
      {
        id: 'nav-predict',
        label: 'Predict & Screenshot Gate',
        description: '4-stage match prediction and screenshot extraction',
        group: 'Navigate',
        icon: Sparkles,
        run: () => onNavigate('chat'),
      },
      {
        id: 'nav-verdicts',
        label: '4-Stage Verdicts',
        description: 'Browse saved EN & Nyanja pipeline verdicts and conflicts',
        group: 'Navigate',
        icon: ShieldCheck,
        run: () => onNavigate('archive', 'verdicts'),
      },
      {
        id: 'nav-archive',
        label: 'Verified Archive',
        description: 'Settled 4-check picks and empirical win rates',
        group: 'Navigate',
        icon: Archive,
        run: () => onNavigate('archive', 'verified'),
      },
      {
        id: 'nav-slips',
        label: 'Slips & ZMW Bankroll',
        description: 'Multi-leg slip builder and ZMW ROI tracking',
        group: 'Navigate',
        icon: Layers,
        run: () => onNavigate('slips'),
      },
      {
        id: 'nav-live',
        label: 'Live Tracker',
        description: 'Real-time scores, momentum, and match stats',
        group: 'Navigate',
        icon: Activity,
        run: () => onNavigate('live'),
      },
      {
        id: 'nav-markets',
        label: 'Market Catalog (220)',
        description: 'Browse all 7 market categories and stat gates',
        group: 'Navigate',
        icon: LayoutGrid,
        run: () => onNavigate('markets'),
      },
      {
        id: 'nav-history',
        label: 'League History Data',
        description: 'SQLite match coverage and CSV importer',
        group: 'Navigate',
        icon: Database,
        run: () => onNavigate('archive', 'history'),
      },
      {
        id: 'nav-ledger',
        label: 'Calibration Ledger',
        description: 'Engine Brier calibration and grading metrics',
        group: 'Navigate',
        icon: BarChart3,
        run: () => onNavigate('ledger'),
      },
      {
        id: 'nav-news',
        label: 'Football News',
        description: 'Injuries, lineups, and live web reports',
        group: 'Navigate',
        icon: Newspaper,
        run: () => onNavigate('news'),
      },
      {
        id: 'nav-slate',
        label: 'Live Slate & Search Tester',
        description: 'Inspect upcoming fixtures and provider health',
        group: 'Navigate',
        icon: Calendar,
        run: () => onNavigate('tester'),
      },
      {
        id: 'nav-smart',
        label: 'Smart Match',
        description: 'Semantic text, image, and audio match search',
        group: 'Navigate',
        icon: Network,
        run: () => onNavigate('smart-match'),
      },
      {
        id: 'nav-brain',
        label: 'Brain Lab',
        description: 'Cortexis quantitative models',
        group: 'Navigate',
        icon: BrainCircuit,
        run: () => onNavigate('brain'),
      },
      {
        id: 'nav-contract',
        label: 'API & Tools Contract',
        description: 'Tool declarations and service status',
        group: 'Navigate',
        icon: Code2,
        run: () => onNavigate('contract'),
      },
      {
        id: 'act-new',
        label: 'Start New Prediction',
        description: 'Clear active thread and jump to composer',
        group: 'Quick Action',
        icon: Sparkles,
        run: onNewPrediction,
      },
      {
        id: 'act-theme',
        label: theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        description: 'Toggle daylight or dark broadcast appearance',
        group: 'Quick Action',
        icon: theme === 'dark' ? Sun : Moon,
        run: onToggleTheme,
      },
      {
        id: 'act-tools',
        label: 'Open Tools Drawer',
        description: 'Workspace settings, standings, and filters',
        group: 'Quick Action',
        icon: LayoutGrid,
        run: onOpenTools,
      },
    ],
    [onNavigate, onNewPrediction, onOpenTools, onToggleTheme, theme],
  );

  const actions = useMemo<CommandAction[]>(() => {
    const q = query.trim().toLowerCase();
    const parsed = parseFixtureQuery(query);
    const list: CommandAction[] = [];

    if (parsed) {
      list.push({
        id: 'analyze-fixture',
        label: `Analyze ${parsed.home} vs ${parsed.away}`,
        description: 'Run the full 4-Stage Sequential Pipeline now',
        group: 'Analyze Fixture',
        icon: Sparkles,
        run: () => onPredictFixture(parsed.home, parsed.away),
      });
    }

    const filtered = q
      ? baseActions.filter(
          (a) =>
            a.label.toLowerCase().includes(q) ||
            a.description.toLowerCase().includes(q) ||
            a.group.toLowerCase().includes(q),
        )
      : baseActions;

    return [...list, ...filtered];
  }, [baseActions, onPredictFixture, query]);

  useEffect(() => {
    if (activeIndex >= actions.length) {
      setActiveIndex(Math.max(0, actions.length - 1));
    }
  }, [actions.length, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (actions.length ? (prev + 1) % actions.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          actions.length ? (prev - 1 + actions.length) % actions.length : 0,
        );
      } else if (e.key === 'Enter' && actions[activeIndex]) {
        e.preventDefault();
        actions[activeIndex].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions, activeIndex, onClose, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 px-4 pt-[12vh] backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="apex-glass-card w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-slate-900"
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder='Jump to a view, toggle theme, or type "Arsenal vs Chelsea"...'
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {actions.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching command. Try typing a fixture like &ldquo;Arsenal vs Chelsea&rdquo;.
            </div>
          ) : (
            <ul role="listbox" className="space-y-0.5">
              {actions.map((action, idx) => {
                const Icon = action.icon;
                const isActive = idx === activeIndex;
                return (
                  <li key={action.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        action.run();
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-950 dark:bg-emerald-950/50 dark:text-emerald-100'
                          : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold sm:text-sm">
                            {action.label}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {action.group}
                            <span aria-hidden="true"> · </span>
                            {action.description}
                          </div>
                        </div>
                      </div>
                      <ArrowRight
                        className={`h-3.5 w-3.5 shrink-0 transition-opacity ${
                          isActive
                            ? 'text-emerald-600 opacity-100 dark:text-emerald-400'
                            : 'opacity-0'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2 text-[11px] font-mono text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>↑↓ Navigate · Enter Select</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
}
