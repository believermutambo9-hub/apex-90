import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgentMemoryImportResult,
  AgentMemoryListResponse,
  AgentMemoryRecord,
  AgentMemoryType,
} from '../types/chat';
import { auth } from '../lib/firebase';
import { authFetch } from '../utils/authFetch';
import { loadAgentMemoriesCache, saveAgentMemoriesCache } from '../utils/offlineStorage';
import { ZAMBIA_LOCALE, ZAMBIA_TIMEZONE } from '../utils/zambiaTime';

const UNDO_TIMEOUT_MS = 6000;

export interface PendingMemoryUndo {
  memory: AgentMemoryRecord;
  startedAt: number;
}

export function isMemoryPinned(memory: Pick<AgentMemoryRecord, 'is_pinned'>): boolean {
  return memory.is_pinned === true || memory.is_pinned === 1;
}

export function sortAgentMemories(list: AgentMemoryRecord[]): AgentMemoryRecord[] {
  return [...list].sort((a, b) => {
    const pinDiff = Number(isMemoryPinned(b)) - Number(isMemoryPinned(a));
    if (pinDiff !== 0) return pinDiff;
    const dateA = String(a.updated_at_cat || a.created_at_cat || '');
    const dateB = String(b.updated_at_cat || b.created_at_cat || '');
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    return Number(b.id) - Number(a.id);
  });
}

function formatCurrentCatTimestamp(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: ZAMBIA_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const hh = map.hour === '24' ? '00' : map.hour || '00';
    return `${map.year}-${map.month}-${map.day} ${hh}:${map.minute}:${map.second} CAT`;
  } catch {
    return `${new Date().toISOString().slice(0, 19).replace('T', ' ')} CAT`;
  }
}

export function formatMemoryTimestampDisplayCat(raw: string | null | undefined): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'Just now · CAT';
  let parsed: Date | null = null;
  const catMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*CAT$/i);
  if (catMatch) {
    const dt = new Date(`${catMatch[1]}T${catMatch[2]}+02:00`);
    if (!Number.isNaN(dt.getTime())) parsed = dt;
  } else {
    const dt = new Date(trimmed);
    if (!Number.isNaN(dt.getTime())) parsed = dt;
  }
  if (!parsed) return trimmed;
  try {
    const formatted = new Intl.DateTimeFormat(ZAMBIA_LOCALE, {
      timeZone: ZAMBIA_TIMEZONE,
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(parsed)
      .replace(/^24:/, '00:');
    return `${formatted} CAT`;
  } catch {
    return trimmed;
  }
}

function triggerJsonDownload(payload: unknown, fileName = 'apex90-memories-backup.json') {
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface UseAgentMemoriesOptions {
  advancedOpen: boolean;
  isOnline: boolean;
  toolsOpen: boolean;
}

export function useAgentMemories({
  advancedOpen,
  isOnline,
  toolsOpen,
}: UseAgentMemoriesOptions) {
  const [memories, setMemories] = useState<AgentMemoryRecord[]>(() =>
    sortAgentMemories(loadAgentMemoriesCache()),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [pendingUndo, setPendingUndo] = useState<PendingMemoryUndo | null>(null);
  const [toastAnnouncement, setToastAnnouncement] = useState<string>('');
  const [mutatingPinId, setMutatingPinId] = useState<number | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [importing, setImporting] = useState(false);
  const [clearingUnpinned, setClearingUnpinned] = useState(false);

  const hasLoadedOnExpandRef = useRef(false);
  const undoTimerRef = useRef<number | null>(null);
  const pendingUndoRef = useRef<PendingMemoryUndo | null>(null);
  const isOnlineRef = useRef(isOnline);
  const toolsOpenRef = useRef(toolsOpen);

  useEffect(() => {
    pendingUndoRef.current = pendingUndo;
  }, [pendingUndo]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  useEffect(() => {
    toolsOpenRef.current = toolsOpen;
  }, [toolsOpen]);

  const announce = useCallback((message: string) => {
    // Toggle through empty string cleanly only if needed, or update with timestamped space-safe text
    setToastAnnouncement('');
    window.setTimeout(() => {
      setToastAnnouncement(message);
    }, 20);
  }, []);

  const syncMemoriesState = useCallback(
    (updater: (prev: AgentMemoryRecord[]) => AgentMemoryRecord[]) => {
      setMemories((prev) => {
        const next = sortAgentMemories(updater(prev));
        saveAgentMemoriesCache(next);
        return next;
      });
    },
    [],
  );

  const fetchMemories = useCallback(async () => {
    if (!isOnlineRef.current) {
      const cached = sortAgentMemories(loadAgentMemoriesCache());
      setMemories(cached);
      setError(null);
      return;
    }

    if (!auth?.currentUser) {
      const cached = sortAgentMemories(loadAgentMemoriesCache());
      setMemories(cached);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/memory?limit=200');
      const data = (await res.json()) as Partial<AgentMemoryListResponse> & { error?: string };
      if (res.status === 401) {
        setMemories(sortAgentMemories(loadAgentMemoriesCache()));
        setError(null);
        return;
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to load long-term memories.');
      }
      const rows = Array.isArray(data.memories) ? data.memories : [];
      const pendingId = pendingUndoRef.current?.memory.id;
      const filtered = pendingId !== undefined ? rows.filter((m) => m.id !== pendingId) : rows;
      const sorted = sortAgentMemories(filtered);
      setMemories(sorted);
      saveAgentMemoriesCache(sorted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load saved memories.');
      const cached = sortAgentMemories(loadAgentMemoriesCache());
      if (cached.length > 0) {
        setMemories(cached);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Load on-demand ONLY when Advanced Controls drawer is opened
  useEffect(() => {
    if (advancedOpen && !hasLoadedOnExpandRef.current) {
      hasLoadedOnExpandRef.current = true;
      void fetchMemories();
    }
  }, [advancedOpen, fetchMemories]);

  const sendDeleteRequest = useCallback(
    async (memory: AgentMemoryRecord, keepalive = false) => {
      try {
        const res = await authFetch(`/api/memory/${memory.id}`, {
          method: 'DELETE',
          keepalive,
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Delete request failed.');
        }
        announce(`Deleted memory ${memory.subject_key || 'note'}.`);
      } catch {
        // Restore item cleanly on failure
        syncMemoriesState((prev) => [...prev.filter((m) => m.id !== memory.id), memory]);
        setError('Could not delete — restored');
        setStatusNotice('Could not delete — restored');
        announce('Could not delete — restored');
      }
    },
    [announce, syncMemoriesState],
  );

  const commitPendingUndo = useCallback(() => {
    const active = pendingUndoRef.current;
    if (!active) return;

    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    pendingUndoRef.current = null;
    setPendingUndo(null);
    void sendDeleteRequest(active.memory, false);
  }, [sendDeleteRequest]);

  const restorePendingUndo = useCallback(() => {
    const active = pendingUndoRef.current;
    if (!active) return;

    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    pendingUndoRef.current = null;
    setPendingUndo(null);
    syncMemoriesState((prev) => [...prev.filter((m) => m.id !== active.memory.id), active.memory]);
    setError(null);
    setStatusNotice(`Restored "${active.memory.subject_key || 'memory'}" ✓`);
    announce(`Restored ${active.memory.subject_key || 'memory'}.`);
  }, [announce, syncMemoriesState]);

  const stageForgetWithUndo = useCallback(
    (memory: AgentMemoryRecord) => {
      if (!isOnlineRef.current) return;
      setError(null);
      setStatusNotice(null);

      // Flush any previous pending delete immediately so only 1 toast/timer slot is active
      if (pendingUndoRef.current) {
        const previous = pendingUndoRef.current;
        if (undoTimerRef.current !== null) {
          window.clearTimeout(undoTimerRef.current);
          undoTimerRef.current = null;
        }
        pendingUndoRef.current = null;
        setPendingUndo(null);
        void sendDeleteRequest(previous.memory, false);
      }

      // Optimistically remove row & update localStorage immediately
      syncMemoriesState((prev) => prev.filter((m) => m.id !== memory.id));

      const nextPending: PendingMemoryUndo = {
        memory,
        startedAt: Date.now(),
      };
      pendingUndoRef.current = nextPending;
      setPendingUndo(nextPending);

      const subjectLabel = (memory.subject_key || 'memory note').trim();
      announce(`Forgot ${subjectLabel}. Press Undo or Control Z within 6 seconds to restore.`);

      undoTimerRef.current = window.setTimeout(() => {
        undoTimerRef.current = null;
        if (pendingUndoRef.current?.memory.id === memory.id) {
          pendingUndoRef.current = null;
          setPendingUndo(null);
          void sendDeleteRequest(memory, false);
        }
      }, UNDO_TIMEOUT_MS);
    },
    [announce, sendDeleteRequest, syncMemoriesState],
  );

  // Flush pending delete if user closes tab/navigates away while online
  useEffect(() => {
    const handleBeforeUnload = () => {
      const active = pendingUndoRef.current;
      if (!active || !isOnlineRef.current) return;
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
      pendingUndoRef.current = null;
      if (!auth?.currentUser) return;
      void authFetch(`/api/memory/${active.memory.id}`, {
        method: 'DELETE',
        keepalive: true,
      }).catch(() => {});
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  // Single document keydown listener for Ctrl+Z / Cmd+Z (restore) and Esc (commit)
  useEffect(() => {
    const handleDocumentKeyDown = (e: KeyboardEvent) => {
      const active = pendingUndoRef.current;
      if (!active) return;

      const isUndoCombo =
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'z';

      if (isUndoCombo) {
        const focused = document.activeElement as HTMLElement | null;
        const tagName = focused?.tagName || '';
        const isTypingField =
          tagName === 'INPUT' ||
          tagName === 'TEXTAREA' ||
          tagName === 'SELECT' ||
          Boolean(focused?.isContentEditable);

        if (isTypingField) return;
        e.preventDefault();
        restorePendingUndo();
        return;
      }

      if (e.key === 'Escape' && !toolsOpenRef.current) {
        e.preventDefault();
        commitPendingUndo();
      }
    };

    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => document.removeEventListener('keydown', handleDocumentKeyDown);
  }, [commitPendingUndo, restorePendingUndo]);

  const createNote = useCallback(
    async (payload: {
      memory_type: AgentMemoryType;
      subject_key: string;
      content: string;
      is_pinned: boolean;
    }): Promise<boolean> => {
      if (!isOnlineRef.current) return false;
      const trimmedContent = payload.content.trim();
      if (!trimmedContent) return false;

      setSavingNote(true);
      setError(null);
      try {
        const res = await authFetch('/api/memory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memory_type: payload.memory_type,
            subject_key: payload.subject_key.trim(),
            content: trimmedContent,
            is_pinned: payload.is_pinned,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          memory?: AgentMemoryRecord;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.memory) {
          throw new Error(data.error || 'Failed to save memory note.');
        }

        const saved = data.memory;
        syncMemoriesState((prev) => [saved, ...prev.filter((m) => m.id !== saved.id)]);
        setStatusNotice('Saved ✓');
        announce(`Saved note ${saved.subject_key || 'to memory'}.`);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save note.');
        return false;
      } finally {
        setSavingNote(false);
      }
    },
    [announce, syncMemoriesState],
  );

  const togglePin = useCallback(
    async (memory: AgentMemoryRecord) => {
      if (!isOnlineRef.current) return;
      const nextPinned = !isMemoryPinned(memory);
      setMutatingPinId(memory.id);
      setError(null);

      try {
        const res = await authFetch(`/api/memory/${memory.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_pinned: nextPinned }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          memory?: AgentMemoryRecord;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Failed to update pin state.');
        }

        const updated = data.memory || { ...memory, is_pinned: nextPinned };
        syncMemoriesState((prev) => prev.map((m) => (m.id === memory.id ? updated : m)));
        announce(nextPinned ? `Pinned ${memory.subject_key}.` : `Unpinned ${memory.subject_key}.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to update pin state.');
      } finally {
        setMutatingPinId(null);
      }
    },
    [announce, syncMemoriesState],
  );

  const exportMemories = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (isOnlineRef.current) {
      try {
        const res = await authFetch('/api/memory/export');
        if (res.ok) {
          const text = await res.text();
          const parsed = JSON.parse(text) as unknown;
          triggerJsonDownload(parsed, 'apex90-memories-backup.json');
          return true;
        }
      } catch {
        // Fallback cleanly to local cache below
      }
    }

    const fallbackList = memories.length > 0 ? memories : loadAgentMemoriesCache();
    const pinnedCountFallback = fallbackList.filter((m) => isMemoryPinned(m)).length;
    triggerJsonDownload(
      {
        app: 'APEX90',
        schemaVersion: 1,
        timezone: ZAMBIA_TIMEZONE,
        exportedAtCat: formatCurrentCatTimestamp(),
        count: fallbackList.length,
        pinnedCount: pinnedCountFallback,
        memories: fallbackList,
      },
      'apex90-memories-backup.json',
    );
    return true;
  }, [memories]);

  const importMemories = useCallback(
    async (rawJsonText: string): Promise<AgentMemoryImportResult | null> => {
      if (!isOnlineRef.current) return null;
      setImporting(true);
      setError(null);

      try {
        const parsed = JSON.parse(rawJsonText) as unknown;
        const candidateArray = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === 'object' && Array.isArray((parsed as { memories?: unknown }).memories)
            ? (parsed as { memories: unknown[] }).memories
            : null;

        if (!candidateArray || candidateArray.length === 0) {
          throw new Error('JSON file must contain a non-empty "memories" array.');
        }

        const res = await authFetch('/api/memory/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memories: candidateArray }),
        });
        const data = (await res.json()) as AgentMemoryImportResult;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Import failed.');
        }

        await fetchMemories();
        const notice = `✅ Imported ${data.imported} · Skipped ${data.skipped} duplicates`;
        setStatusNotice(notice);
        announce(notice);
        return data;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to import memory JSON backup.';
        setError(msg);
        return null;
      } finally {
        setImporting(false);
      }
    },
    [announce, fetchMemories],
  );

  const clearUnpinned = useCallback(async (): Promise<{
    ok: boolean;
    deleted: number;
    remainingPinned: number;
  } | null> => {
    if (!isOnlineRef.current) return null;
    setClearingUnpinned(true);
    setError(null);

    try {
      const res = await authFetch('/api/memory/unpinned', { method: 'DELETE' });
      const data = (await res.json()) as {
        ok?: boolean;
        deleted?: number;
        remainingPinned?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to clear unpinned memories.');
      }

      const deleted = Number(data.deleted ?? 0);
      syncMemoriesState((prev) => prev.filter((m) => isMemoryPinned(m)));
      const remainingPinned = Number(data.remainingPinned ?? memories.filter((m) => isMemoryPinned(m)).length);
      const notice = `Cleared ${deleted} unpinned ✓ · ${remainingPinned} pinned kept`;
      setStatusNotice(notice);
      announce(notice);
      return { ok: true, deleted, remainingPinned };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clear unpinned memories.');
      return null;
    } finally {
      setClearingUnpinned(false);
    }
  }, [announce, memories, syncMemoriesState]);

  const counts = useMemo(() => {
    const totalCount = memories.length;
    const pinnedCount = memories.filter((m) => isMemoryPinned(m)).length;
    const unpinnedCount = Math.max(0, totalCount - pinnedCount);
    return { totalCount, pinnedCount, unpinnedCount };
  }, [memories]);

  return {
    memories,
    loading,
    error,
    statusNotice,
    setStatusNotice,
    totalCount: counts.totalCount,
    pinnedCount: counts.pinnedCount,
    unpinnedCount: counts.unpinnedCount,
    mutatingPinId,
    savingNote,
    importing,
    clearingUnpinned,
    pendingUndo,
    toastAnnouncement,
    refreshMemories: fetchMemories,
    createNote,
    togglePin,
    stageForgetWithUndo,
    restorePendingUndo,
    commitPendingUndo,
    exportMemories,
    importMemories,
    clearUnpinned,
  };
}
