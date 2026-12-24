import { useEffect, useState } from 'react';
import { ShieldQuestion } from 'lucide-react';

interface TeamCrestProps {
  teamName: string;
  crestUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  surface?: 'auto' | 'dark';
  showPendingLabel?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<TeamCrestProps['size']>, string> = {
  xs: 'h-5 w-5',
  sm: 'h-7 w-7',
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
};

function sanitizeCrestSrc(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^\/assets\/crests\/[A-Za-z0-9_-]+\.(png|svg|webp|jpg|jpeg)$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Renders a real verified club crest <img> with lazy loading and clean error handling.
 * When missing or broken, displays an honest "Crest pending" state instead of fake badges.
 */
export function TeamCrest({
  teamName,
  crestUrl,
  size = 'sm',
  surface = 'auto',
  showPendingLabel = true,
  className = '',
}: TeamCrestProps) {
  const safeSrc = sanitizeCrestSrc(crestUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  const sizeClass = SIZE_CLASSES[size];
  const isMissing = !safeSrc || failed;

  if (isMissing) {
    const labelColor =
      surface === 'dark'
        ? 'text-slate-400'
        : 'text-slate-500 dark:text-slate-400';
    const borderColor =
      surface === 'dark'
        ? 'border-white/20 bg-white/5'
        : 'border-slate-300/80 bg-slate-100/70 dark:border-slate-700 dark:bg-slate-800/60';

    if (showPendingLabel && (size === 'md' || size === 'lg')) {
      return (
        <div
          className={`flex flex-col items-center justify-center gap-1 ${className}`}
          title={`${teamName} — Crest pending`}
        >
          <span
            className={`flex ${sizeClass} items-center justify-center rounded-lg border border-dashed ${borderColor} ${labelColor}`}
            aria-hidden="true"
          >
            <ShieldQuestion className={size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} />
          </span>
          <span className={`font-mono text-[10px] leading-none whitespace-nowrap ${labelColor}`}>
            Crest pending
          </span>
        </div>
      );
    }

    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1 ${labelColor} ${className}`}
        title={`${teamName} — Crest pending`}
      >
        <span
          className={`inline-flex ${sizeClass} items-center justify-center rounded-md border border-dashed ${borderColor}`}
          aria-hidden="true"
        >
          <ShieldQuestion className={size === 'xs' ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
        </span>
        {showPendingLabel && (
          <span className="font-mono text-[10px] whitespace-nowrap">Crest pending</span>
        )}
      </span>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={`${teamName} club crest`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={(e) => {
        e.currentTarget.dataset.missing = '1';
        e.currentTarget.style.display = 'none';
        setFailed(true);
      }}
      className={`team-crest ${sizeClass} shrink-0 object-contain ${className}`}
    />
  );
}
