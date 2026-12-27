'use client';

import { cn } from '@/lib/utils';

const KEYWORD_PATTERNS = [
  /error/gi,
  /critical/gi,
  /timeout/gi,
  /cpu/gi,
  /memory/gi,
  /database/gi,
  /connection/gi,
  /oom|outofmemory/gi,
  /5\d{2}/g,
];

export function LogHighlight({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  if (!text) {
    return <span className={className} />;
  }

  const matches: Array<{ start: number; end: number }> = [];

  KEYWORD_PATTERNS.forEach((pattern) => {
    const regex = new RegExp(pattern.source, pattern.flags);
    let match = regex.exec(text);

    while (match) {
      matches.push({ start: match.index, end: match.index + match[0].length });
      match = regex.exec(text);
    }
  });

  matches.sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  matches.forEach((match) => {
    const last = merged[merged.length - 1];
    if (last && match.start <= last.end) {
      last.end = Math.max(last.end, match.end);
      return;
    }

    merged.push({ ...match });
  });

  if (!merged.length) {
    return <span className={className}>{text}</span>;
  }

  const segments: Array<{ value: string; highlighted: boolean }> = [];
  let cursor = 0;

  merged.forEach((match) => {
    if (cursor < match.start) {
      segments.push({ value: text.slice(cursor, match.start), highlighted: false });
    }

    segments.push({ value: text.slice(match.start, match.end), highlighted: true });
    cursor = match.end;
  });

  if (cursor < text.length) {
    segments.push({ value: text.slice(cursor), highlighted: false });
  }

  return (
    <span className={cn('whitespace-pre-wrap break-words', className)}>
      {segments.map((segment, index) => (
        <span
          key={`${segment.value}-${index}`}
          className={segment.highlighted ? 'rounded bg-yellow-500/15 px-1 text-yellow-200' : undefined}
        >
          {segment.value}
        </span>
      ))}
    </span>
  );
}
