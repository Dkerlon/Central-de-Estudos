'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { api, refreshAll } from '@/lib/api';
import { addDays, formatBR, formatLong, relativeDay, todayLocal } from '@/lib/dates';
import type { ReviewItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Badge, Button, Dialog, Field, Input } from './ui';

export const STAGE_STYLE: Record<string, { bg: string; fg: string; dot: string; label: string }> = {
  D1: { bg: 'bg-sky-500/15', fg: 'text-sky-600 dark:text-sky-300', dot: 'bg-sky-500', label: 'D1' },
  D7: { bg: 'bg-violet-500/15', fg: 'text-violet-600 dark:text-violet-300', dot: 'bg-violet-500', label: 'D7' },
  D30: { bg: 'bg-amber-500/15', fg: 'text-amber-600 dark:text-amber-300', dot: 'bg-amber-500', label: 'D30' },
};

export function StageBadge({ stage }: { stage: string }) {
  const s = STAGE_STYLE[stage] ?? STAGE_STYLE.D1;
  return <span className={cn('inline-flex min-w-[38px] justify-center rounded-md px-2 py-0.5 text-[12px] font-bold', s.bg, s.fg)}>{s.label}</span>;
}

export function StatusBadge({ status }: { status: ReviewItem['effectiveStatus'] }) {
  const map = { PENDING: ['Pendente', 'neutral'], DONE: ['Concluída', 'success'], OVERDUE: ['Atrasada', 'danger'], RESCHEDULED: ['Reagendada', 'warn'] } as const;
  const [l, t] = map[status];
  return <Badge tone={t}>{l}</Badge>;
}

export function RescheduleDialog({ open, onClose, review, onDone }: { open: boolean; onClose: () => void; review: Pick<ReviewItem, 'id' | 'stage' | 'scheduledDate' | 'originalDate' | 'lesson'> | null; onDone?: () => void }) {
  const today = todayLocal();
  const [date, setDate] = React.useState(today);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open && review) setDate(review.scheduledDate < today ? today : review.scheduledDate); }, [open, review]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!review) return null;
  const submit = async () => {
    setBusy(true);
    try {
      await api(`/api/reviews/${review.id}`, { method: 'PATCH', body: { date } });
      toast.success(`Revisão ${review.stage} reagendada para ${formatBR(date)}.`);
      await refreshAll();
      onDone?.();
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={`Reagendar ${review.stage}`} description={review.lesson.title}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} onClick={submit} disabled={!date || date === review.scheduledDate}>Reagendar</Button></>}>
      <div className="space-y-3">
        <p className="text-[13px] text-muted">Data atual: <b className="text-fg">{formatBR(review.scheduledDate)}</b> · data original: {formatBR(review.originalDate)}. As outras etapas não são alteradas.</p>
        <Field label="Nova data"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="flex flex-wrap gap-1.5">
          {[['Hoje', 0], ['Amanhã', 1], ['+2 dias', 2], ['+1 semana', 7]].map(([l, n]) => <Button key={l as string} size="sm" variant="outline" onClick={() => setDate(addDays(today, n as number))}>{l}</Button>)}
        </div>
        {date && <p className="text-[12.5px] text-muted">{formatLong(date)} ({relativeDay(date, today)})</p>}
      </div>
    </Dialog>
  );
}
