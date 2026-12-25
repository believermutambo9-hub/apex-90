import { useEffect, useRef, useState, type FC } from 'react';
import { Radio, Square } from 'lucide-react';
import type { BetSlipResponse } from '../types/chat';

export interface StreamedSlipResponse extends BetSlipResponse {
  coverageStatus?: 'FULL' | 'PARTIAL' | 'EMPTY';
  generatedLegs?: number;
  requestedLegs?: number;
}

interface LivePredictionStreamProps {
  apiBaseUrl?: string;
  requestedLegs?: number;
  marketMode?: string;
  targetMarket?: string;
  minHitRate?: number;
  predictAllLeagues?: boolean;
  leagueIds?: string[];
  onResult?: (slip: StreamedSlipResponse) => void;
}

export const LivePredictionStream: FC<LivePredictionStreamProps> = ({
  apiBaseUrl = '',
  requestedLegs = 5,
  marketMode = 'safest_overall',
  targetMarket = '',
  minHitRate = 0,
  predictAllLeagues = true,
  leagueIds = [],
  onResult,
}) => {
  const [stage, setStage] = useState<string>('');
  const [sentences, setSentences] = useState<string[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const startStream = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSentences([]);
    setStage('Connecting...');
    setError(null);
    setIsStreaming(true);

    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/slips/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          requestedLegs,
          marketMode,
          targetMarket,
          minHitRate,
          predictAllLeagues,
          leagueIds,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Stream failed (HTTP ${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          let eventName = 'message';
          let dataLine = '';

          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }

          if (!dataLine) continue;
          const payload = JSON.parse(dataLine) as {
            label?: string;
            text?: string;
            message?: string;
          } & Partial<StreamedSlipResponse>;

          if (eventName === 'stage' && payload.label) {
            setStage(payload.label);
          } else if (eventName === 'sentence' && payload.text) {
            setSentences((prev) => [...prev, payload.text!]);
          } else if (eventName === 'result') {
            onResult?.(payload as StreamedSlipResponse);
          } else if (eventName === 'error') {
            setError(payload.message || 'Stream error');
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Connection lost');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setIsStreaming(false);
        setStage('');
      }
    }
  };

  return (
    <div className="mt-4 grid gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void startStream()}
          disabled={isStreaming}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100 disabled:opacity-50 dark:border-sky-800/80 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
        >
          <Radio
            className={`h-3.5 w-3.5 ${isStreaming ? 'animate-pulse text-sky-600 dark:text-sky-400' : ''}`}
            aria-hidden="true"
          />
          {isStreaming ? 'Deep Searching...' : 'Run Live Deep Search'}
        </button>

        {isStreaming && (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Square className="h-3 w-3" aria-hidden="true" />
            Stop
          </button>
        )}

        {stage && (
          <span className="text-xs font-semibold text-sky-700 dark:text-sky-400">
            {stage}
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-800/80 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      {sentences.length > 0 && (
        <div
          className="apex-stream rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[13px] leading-[1.55] text-slate-700 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-200"
          aria-live="polite"
        >
          {sentences.map((text, idx) => (
            <span key={idx} className="apex-stream__sentence">
              {text}{' '}
            </span>
          ))}
          {isStreaming && (
            <span className="apex-stream__cursor" aria-hidden="true" />
          )}
        </div>
      )}
    </div>
  );
};
