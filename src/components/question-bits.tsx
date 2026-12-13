'use client';
import * as React from 'react';
import { Star } from 'lucide-react';
import { DIFFICULTIES, label } from '@/lib/constants';
import { formatDuration } from '@/lib/dates';
import { pctText } from '@/lib/utils';
import { cn } from '@/lib/utils';
import type { QuestionStats } from '@/lib/types';
import { Badge } from './ui';

export function DifficultyBadge({ value }: { value: string }) {
  const tone = value === 'EASY' ? 'success' : value === 'HARD' ? 'danger' : 'warn';
  return <Badge tone={tone}>{label(DIFFICULTIES, value)}</Badge>;
}

export function RateBadge({ stats }: { stats: QuestionStats }) {
  if (stats.rate === null) return <Badge>{stats.attempts ? 'sem avaliação' : 'não resolvida'}</Badge>;
  const tone = stats.rate >= 0.8 ? 'success' : stats.rate >= 0.5 ? 'warn' : 'danger';
  return <Badge tone={tone}>{pctText(stats.rate)} de acerto</Badge>;
}

export function StarButton({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick(); }} aria-label={on ? 'Remover dos favoritos' : 'Favoritar'} aria-pressed={on} className={cn('rounded p-1 transition hover:bg-subtle', on ? 'text-warn' : 'text-muted/60 hover:text-warn')}>
      <Star className={cn('h-4 w-4', on && 'fill-current')} />
    </button>
  );
}

export function StatsLine({ stats }: { stats: QuestionStats }) {
  return (
    <span className="text-[12.5px] text-muted tabular-nums">
      {stats.attempts} tentativa{stats.attempts === 1 ? '' : 's'} · {stats.hits} ✓ · {stats.misses} ✗{stats.avgMs ? ` · média ${formatDuration(stats.avgMs)}` : ''}
    </span>
  );
}
