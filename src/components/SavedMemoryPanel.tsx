import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Brain,
  Download,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AgentMemoryImportResult, AgentMemoryRecord, AgentMemoryType } from '../types/chat';
import { formatMemoryTimestampDisplayCat, isMemoryPinned } from '../hooks/useAgentMemories';

type MemoryFilterTab =
  | 'all'
  | 'pinned'
  | 'preference'
  | 'lesson_learned'
  | 'team_note'
  | 'league_quirk'
  | 'session_fact';

const FILTER_TABS: Array<{ id: MemoryFilterTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'preference', label: 'Preferences' },
  { id: 'lesson_learned', label: 'Lessons' },
  { id: 'team_note', label: 'Team Notes' },
  { id: 'league_quirk', label: 'Leagues' },
  { id: 'session_fact', label: 'Facts' },
];

const MEMORY_TYPE_OPTIONS: Array<{ value: AgentMemoryType; label: string }> = [
  { value: 'preference', label: 'Preference' },
  { value: 'lesson_learned', label: 'Lesson' },
  { value: 'team_note', label: 'Team Note' },
  { value: 'league_quirk', label: 'League Quirk' },
  { value: 'session_fact', label: 'Fact' },
];

const TYPE_BADGE_MAP: Record<AgentMemoryType, { short: string; cls: string }> = {
  preference: {
    short: 'PREF',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  lesson_learned: {
    short: 'LESSON',
    cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-300',
  },
  team_note: {
    short: 'TEAM',
    cls: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/80 dark:bg-sky-950/40 dark:text-sky-300',
  },
  league_quirk: {
    short: 'LEAGUE',
    cls: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/80 dark:bg-violet-950/40 dark:text-violet-300',
  },
  session_fact: {
    short: 'FACT',
    cls: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

interface SavedMemoryPanelProps {
  memories: AgentMemoryRecord[];
  loading: boolean;
  error: string | null;
  statusNotice: string | null;
  totalCount: number;
  pinnedCount: number;
  unpinnedCount: number;
  isOnline: boolean;
  mutatingPinId: number | null;
  savingNote: boolean;
  importing: boolean;
  clearingUnpinned: boolean;
  onRefresh: () => Promise<void>;
  onCreateNote: (payload: {
    memory_type: AgentMemoryType;
    subject_key: string;
    content: string;
    is_pinned: boolean;
  }) => Promise<boolean>;
  onTogglePin: (memory: AgentMemoryRecord) => Promise<void>;
  onForget: (memory: AgentMemoryRecord) => void;
  onExport: () => Promise<boolean>;
  onImport: (jsonText: string) => Promise<AgentMemoryImportResult | null>;
  onClearUnpinned: () => Promise<{ ok: boolean; deleted: number; remainingPinned: number } | null>;
}

export function SavedMemoryPanel({
  memories,
  loading,
  error,
  statusNotice,
  totalCount,
  pinnedCount,
  unpinnedCount,
  isOnline,
  mutatingPinId,
  savingNote,
  importing,
  clearingUnpinned,
  onRefresh,
  onCreateNote,
  onTogglePin,
  onForget,
  onExport,
  onImport,
  onClearUnpinned,
}: SavedMemoryPanelProps) {
  const [filterTab, setFilterTab] = useState<MemoryFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick-add "+ Remember Note" state
  const [noteType, setNoteType] = useState<AgentMemoryType>('preference');
  const [noteSubject, setNoteSubject] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [notePinOnSave, setNotePinOnSave] = useState(true);
  const [noteSavedBadge, setNoteSavedBadge] = useState(false);

  // Per-row inline "Remove?" confirm
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);

  // Reset Unpinned inline confirm bar + Export first guard
  const [resetBarOpen, setResetBarOpen] = useState(false);
  const [exportFirstDone, setExportFirstDone] = useState(false);
  const [exportFirstCoolingDown, setExportFirstCoolingDown] = useState(false);
  const [importPill, setImportPill] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const exportCooldownRef = useRef<number | null>(null);
  const savedBadgeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (exportCooldownRef.current !== null) window.clearTimeout(exportCooldownRef.current);
      if (savedBadgeTimerRef.current !== null) window.clearTimeout(savedBadgeTimerRef.current);
    };
  }, []);

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories.filter((item) => {
      if (filterTab === 'pinned' && !isMemoryPinned(item)) return false;
      if (
        filterTab !== 'all' &&
        filterTab !== 'pinned' &&
        item.memory_type !== filterTab
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.subject_key.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.memory_type.toLowerCase().includes(q)
      );
    });
  }, [filterTab, memories, searchQuery]);

  async function handleAddNoteSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isOnline || savingNote || !noteContent.trim()) return;
    const ok = await onCreateNote({
      memory_type: noteType,
      subject_key: noteSubject.trim(),
      content: noteContent.trim(),
      is_pinned: notePinOnSave,
    });
    if (ok) {
      setNoteSubject('');
      setNoteContent('');
      setNoteSavedBadge(true);
      if (savedBadgeTimerRef.current !== null) {
        window.clearTimeout(savedBadgeTimerRef.current);
      }
      savedBadgeTimerRef.current = window.setTimeout(() => {
        setNoteSavedBadge(false);
      }, 2600);
    }
  }

  async function handleFileImportChange(e: ChangeEvent<HTMLInputElement>) {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    setImportPill(null);
    try {
      const text = await file.text();
      const result = await onImport(text);
      if (result?.ok) {
        setImportPill(`✅ Imported ${result.imported} · Skipped ${result.skipped} duplicates`);
      }
    } finally {
      inputEl.value = '';
    }
  }

  async function handleExportFirst() {
    if (exportFirstCoolingDown) return;
    setExportFirstCoolingDown(true);
    const ok = await onExport();
    if (ok) {
      setExportFirstDone(true);
    }
    if (exportCooldownRef.current !== null) {
      window.clearTimeout(exportCooldownRef.current);
    }
    exportCooldownRef.current = window.setTimeout(() => {
      setExportFirstCoolingDown(false);
    }, 1500);
  }

  async function handleConfirmResetUnpinned() {
    if (!isOnline || clearingUnpinned) return;
    const res = await onClearUnpinned();
    if (res?.ok) {
      setResetBarOpen(false);
      setExportFirstDone(false);
    }
  }

  return (
    <div className="pt-3.5 space-y-3">
      {/* Header & Utility Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
            <Brain className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            Saved Long-Term Memory
          </span>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            {totalCount} {totalCount === 1 ? 'Memory' : 'Memories'} · {pinnedCount} Pinned
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading || !isOnline}
            title={!isOnline ? 'Reconnect to refresh memories' : 'Refresh saved memories'}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => void onExport()}
            title="Download JSON backup of saved memories"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            Export JSON
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleFileImportChange(e)}
            className="hidden"
            aria-label="Import saved memories JSON backup"
          />
          <button
            type="button"
            disabled={!isOnline || importing}
            onClick={() => fileInputRef.current?.click()}
            title={!isOnline ? 'Reconnect to import memories' : 'Restore memories from a JSON backup'}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Upload className="h-3 w-3" aria-hidden="true" />
            {importing ? 'Importing...' : 'Import JSON'}
          </button>

          <button
            type="button"
            disabled={!isOnline || unpinnedCount === 0}
            onClick={() => {
              setExportFirstDone(false);
              setResetBarOpen((prev) => !prev);
            }}
            title={
              !isOnline
                ? 'Reconnect to clear saved memories'
                : unpinnedCount === 0
                  ? 'No unpinned memories to delete'
                  : 'Delete all unpinned memories while keeping pinned facts'
            }
            className="inline-flex h-7 items-center gap-1 rounded-md border border-rose-200 bg-rose-50/70 px-2 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-45 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Reset Unpinned
          </button>
        </div>
      </div>

      {/* Inline Status / Import Result / Error Notices */}
      {(importPill || statusNotice || error) && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {importPill && (
            <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-300">
              {importPill}
            </span>
          )}
          {statusNotice && statusNotice !== importPill && (
            <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-300">
              {statusNotice}
            </span>
          )}
          {error && (
            <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </span>
          )}
        </div>
      )}

      {/* Reset Unpinned Inline Confirmation Bar */}
      {resetBarOpen && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs dark:border-rose-900/80 dark:bg-rose-950/35">
          <span className="font-medium text-rose-900 dark:text-rose-200">
            Delete <strong>{unpinnedCount}</strong> unpinned{' '}
            {unpinnedCount === 1 ? 'memory' : 'memories'}? ({pinnedCount} pinned will stay safe.)
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportFirstCoolingDown}
              onClick={() => void handleExportFirst()}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              {exportFirstDone ? 'Backup saved ✓' : 'Export first'}
            </button>

            <button
              type="button"
              onClick={() => setResetBarOpen(false)}
              className="inline-flex h-7 items-center rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={!isOnline || clearingUnpinned}
              onClick={() => void handleConfirmResetUnpinned()}
              className="inline-flex h-7 items-center rounded-md bg-rose-600 px-2.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {clearingUnpinned ? 'Clearing...' : 'Yes, Delete Unpinned'}
            </button>
          </div>
        </div>
      )}

      {/* Compact "+ Remember Note" Form */}
      <form
        onSubmit={(e) => void handleAddNoteSubmit(e)}
        className="rounded-lg border border-slate-200 bg-slate-50/75 p-2.5 space-y-2 dark:border-slate-800 dark:bg-slate-900/60"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
            <Plus className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            Remember Note
          </span>

          <div className="flex items-center gap-2">
            {noteSavedBadge && (
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                Saved ✓
              </span>
            )}
            {!isOnline && (
              <span className="text-amber-700 dark:text-amber-400">
                Reconnect to save new memories
              </span>
            )}
            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
              {noteContent.length}/500
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[120px_150px_1fr_auto_auto]">
          <select
            aria-label="Note memory type"
            value={noteType}
            onChange={(e) => setNoteType(e.target.value as AgentMemoryType)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {MEMORY_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={noteSubject}
            onChange={(e) => setNoteSubject(e.target.value)}
            maxLength={64}
            placeholder="Subject (optional)"
            aria-label="Memory note subject"
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />

          <input
            type="text"
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            maxLength={500}
            placeholder="e.g. Prefer BTTS No on low-tempo Serie A away legs"
            aria-label="Memory note content"
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />

          <button
            type="button"
            onClick={() => setNotePinOnSave((prev) => !prev)}
            aria-pressed={notePinOnSave}
            title={notePinOnSave ? 'Will be pinned on save' : 'Click to pin on save'}
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors ${
              notePinOnSave
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/80 dark:bg-amber-950/50 dark:text-amber-300'
                : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <Pin className="h-3 w-3" aria-hidden="true" />
            <span>{notePinOnSave ? 'Pin' : 'Normal'}</span>
          </button>

          <button
            type="submit"
            disabled={!isOnline || savingNote || !noteContent.trim()}
            className="inline-flex h-8 items-center justify-center rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap"
          >
            {savingNote ? 'Saving...' : 'Save Note'}
          </button>
        </div>
      </form>

      {/* Filter Pills + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {FILTER_TABS.map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[180px] flex-1 sm:max-w-[230px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter notes..."
            aria-label="Search saved memories"
            className="h-7 w-full rounded-md border border-slate-200 bg-white pl-7 pr-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Compact Scrollable Memory List */}
      {filteredMemories.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          {loading
            ? 'Loading saved long-term memories...'
            : totalCount === 0
              ? 'No saved memories yet. Use Remember Note above or chat with Apex 90 to build long-term recall.'
              : 'No saved memories match the current filter.'}
        </div>
      ) : (
        <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
          {filteredMemories.map((item) => {
            const pinned = isMemoryPinned(item);
            const badge = TYPE_BADGE_MAP[item.memory_type] || TYPE_BADGE_MAP.session_fact;
            const confirmingRemove = confirmRemoveId === item.id;
            const pinDisabled = !isOnline || mutatingPinId === item.id;

            return (
              <div
                key={item.id}
                className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                  pinned
                    ? 'border-amber-200/90 bg-amber-50/40 dark:border-amber-800/50 dark:bg-amber-950/15'
                    : 'border-slate-200 bg-white/80 dark:border-slate-800 dark:bg-slate-900/55'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.2 font-mono text-[10px] font-bold ${badge.cls}`}
                    >
                      {badge.short}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white truncate">
                      {item.subject_key || 'General'}
                    </span>
                    <span className="text-[10px] text-slate-400 tabular-nums dark:text-slate-500">
                      · {formatMemoryTimestampDisplayCat(item.updated_at_cat || item.created_at_cat)}
                    </span>
                  </div>
                  <p className="text-xs leading-snug text-slate-700 dark:text-slate-300 break-words">
                    {item.content}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    disabled={pinDisabled}
                    onClick={() => void onTogglePin(item)}
                    aria-label={pinned ? `Unpin ${item.subject_key}` : `Pin ${item.subject_key}`}
                    title={
                      !isOnline
                        ? 'Reconnect to modify saved memories'
                        : pinned
                          ? 'Unpin memory'
                          : 'Pin memory so it stays protected'
                    }
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors disabled:opacity-45 ${
                      pinned
                        ? 'border-amber-300 bg-amber-100/80 text-amber-800 hover:bg-amber-200/70 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'border-slate-200 bg-white text-slate-400 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  {confirmingRemove ? (
                    <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] dark:border-rose-800 dark:bg-rose-950/50">
                      <span className="font-medium text-rose-800 dark:text-rose-200">Remove?</span>
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => {
                          setConfirmRemoveId(null);
                          onForget(item);
                        }}
                        className="font-bold text-rose-700 hover:underline dark:text-rose-300"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(null)}
                        className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() => setConfirmRemoveId(item.id)}
                      aria-label={`Forget ${item.subject_key}`}
                      title={
                        !isOnline
                          ? 'Reconnect to modify saved memories'
                          : 'Forget this memory (6s undo available)'
                      }
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400 transition-colors hover:border-rose-300 hover:text-rose-600 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-rose-800 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
