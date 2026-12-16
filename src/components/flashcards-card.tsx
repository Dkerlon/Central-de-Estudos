'use client';
import Link from 'next/link';
import { Layers, Play } from 'lucide-react';
import { useApi } from '@/lib/api';
import type { FcSummary } from '@/lib/flashcards';
import { cn } from '@/lib/utils';
import { Button, Card } from './ui';

/** Indicadores discretos de flashcards no dashboard + atalho para as revisões do dia. */
export function FlashcardsCard() {
  const { data: s } = useApi<FcSummary>('/api/flashcards/summary', { refreshInterval: 60_000 });
  if (!s || s.total === 0) return null;
  const cell = (label: string, v: number, tone?: string) => <div className="min-w-0"><div className={cn('text-[20px] leading-tight font-semibold tabular-nums', tone)}>{v}</div><div className="truncate text-[11.5px] text-muted">{label}</div></div>;
  return (
    <Card className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
      <div className="flex items-center gap-2 text-[13.5px] font-semibold"><Layers className="h-4.5 w-4.5 text-primary" /> Flashcards</div>
      <div className="grid flex-1 grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-5">
        {cell('Pendentes hoje', s.pending, s.pending ? 'text-primary' : undefined)}
        {cell('Atrasados', s.overdue, s.overdue ? 'text-danger' : undefined)}
        {cell('Vocabulário a revisar', s.vocabPending)}
        {cell('Teóricos a revisar', s.theoryPending)}
        {cell('Dominados', s.mastered, 'text-success')}
      </div>
      <Link href="/flashcards/revisar"><Button variant="primary" size="sm" disabled={!s.pending}><Play className="h-3.5 w-3.5" /> Revisões do dia</Button></Link>
    </Card>
  );
}
