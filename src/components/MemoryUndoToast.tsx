import { useMemo } from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import type { PendingMemoryUndo } from '../hooks/useAgentMemories';

interface MemoryUndoToastProps {
  pendingUndo: PendingMemoryUndo | null;
  announcement: string;
  onUndo: () => void;
  onDismiss: () => void;
}

function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function truncateLabel(text: string, maxLen = 28): string {
  const clean = text.trim();
  if (!clean) return 'memory note';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function MemoryUndoToast({
  pendingUndo,
  announcement,
  onUndo,
  onDismiss,
}: MemoryUndoToastProps) {
  const shortcutLabel = useMemo(() => (isApplePlatform() ? '⌘Z' : 'Ctrl+Z'), []);

  return (
    <>
      {/* Dedicated off-screen live region rendered independently from toast visibility */}
      <div
        id="memory-toast-announcer"
        className="sr-only"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </div>

      {pendingUndo && (
        <aside
          role="status"
          aria-label="Deleted memory undo notification"
          className="fixed bottom-20 right-3 z-[45] w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 sm:bottom-24 sm:right-6"
        >
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <Trash2
                className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                Forgot{' '}
                <strong className="font-semibold text-slate-950 dark:text-white">
                  &ldquo;{truncateLabel(pendingUndo.memory.subject_key || pendingUndo.memory.content)}&rdquo;
                </strong>
                .
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onUndo}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-700/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/70"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Undo</span>
                <span className="memory-shortcut-hint ml-0.5 font-mono text-[10px] opacity-80">
                  ({shortcutLabel})
                </span>
              </button>

              <button
                type="button"
                onClick={onDismiss}
                title="Commit delete (Esc)"
                aria-label="Commit delete and dismiss (Esc)"
                className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="memory-shortcut-hint font-mono text-[10px]">Esc</span>
              </button>
            </div>
          </div>

          <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
            <div
              key={`${pendingUndo.memory.id}-${pendingUndo.startedAt}`}
              className="h-full w-full bg-emerald-500 animate-memory-countdown"
            />
          </div>
        </aside>
      )}
    </>
  );
}
