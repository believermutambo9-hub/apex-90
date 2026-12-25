import { useEffect, useMemo, useState } from 'react';

export interface SentenceStreamOptions {
  /** Base delay between sentences in ms. Default: 260 */
  sentenceDelayMs?: number;
  /** Set false to show the full text immediately (e.g., on cached slips). */
  enabled?: boolean;
}

/** Splits text into sentences while keeping punctuation intact. */
function splitIntoSentences(text: string): string[] {
  const cleaned = (text || '').trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?]+[.!?]+(?:\s+|$)/g);
  if (matches && matches.length > 0) {
    const consumed = matches.join('').length;
    const remainder = cleaned.slice(consumed).trim();
    const parts = matches.map((s) => s.trim()).filter(Boolean);
    if (remainder) parts.push(remainder);
    return parts;
  }
  return [cleaned];
}

export function useSentenceStreamer(
  fullText: string,
  { sentenceDelayMs = 260, enabled = true }: SentenceStreamOptions = {},
) {
  const sentences = useMemo(() => splitIntoSentences(fullText), [fullText]);
  const [visibleCount, setVisibleCount] = useState(() =>
    enabled ? 0 : sentences.length,
  );

  useEffect(() => {
    if (!fullText || sentences.length === 0) {
      setVisibleCount(0);
      return;
    }

    if (!enabled) {
      setVisibleCount(sentences.length);
      return;
    }

    setVisibleCount(0);
    let current = 0;
    let timer = 0;

    const tick = () => {
      current += 1;
      setVisibleCount(current);

      if (current < sentences.length) {
        // Slightly longer pause after longer sentences for a natural rhythm
        const nextDelay = Math.min(
          650,
          sentenceDelayMs + sentences[current - 1].length * 4,
        );
        timer = window.setTimeout(tick, nextDelay);
      }
    };

    timer = window.setTimeout(tick, 120);
    return () => window.clearTimeout(timer);
  }, [fullText, sentences, sentenceDelayMs, enabled]);

  const isDone = visibleCount >= sentences.length;
  const visibleSentences = sentences.slice(0, visibleCount);

  return { visibleSentences, isDone, total: sentences.length };
}
