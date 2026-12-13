'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarDays, CalendarX, ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { qsOf, useApi } from '@/lib/api';
import { WEEKDAYS_SHORT, addDays, addMonths, formatBR, formatLong, monthGridW, monthName, relativeDay, startOfMonth, todayLocal, weekDaysW } from '@/lib/dates';
import { useSettings } from '@/lib/settings';
import type { ReviewItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Button, Card, Dialog, EmptyState, ErrorState, Input, PageHeader, Segmented, Select, Skeleton, SubjectBadge } from '@/components/ui';
import { RescheduleDialog, STAGE_STYLE, StageBadge, StatusBadge } from '@/components/review-bits';

type View = 'month' | 'week' | 'agenda';

export default function CalendarPage() {
  const today = todayLocal();
  const { settings, update } = useSettings();
  const view = settings.calendarView as View;
  const weekStart = Number(settings.weekStart);
  const showDone = settings.calendarShowDone === '1';
  const [anchor, setAnchor] = React.useState(today);
  const [dayOpen, setDayOpen] = React.useState<string | null>(null);
  const [resched, setResched] = React.useState<ReviewItem | null>(null);

  const range = React.useMemo(() => {
    if (view === 'month') { const g = monthGridW(anchor, weekStart); return { from: g[0], to: g[41] }; }
    if (view === 'week') { const w = weekDaysW(anchor, weekStart); return { from: w[0], to: w[6] }; }
    return { from: startOfMonth(anchor), to: addDays(addMonths(startOfMonth(anchor), 1), -1) };
  }, [view, anchor, weekStart]);

  const { data, error, isLoading, mutate } = useApi<ReviewItem[]>(`/api/reviews${qsOf(range)}`);
  const items = (data ?? []).filter((r) => showDone || r.effectiveStatus !== 'DONE');
  const byDay = React.useMemo(() => {
    const m = new Map<string, ReviewItem[]>();
    for (const r of items) m.set(r.scheduledDate, [...(m.get(r.scheduledDate) ?? []), r]);
    return m;
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (dir: -1 | 1) => setAnchor((a) => (view === 'week' ? addDays(a, 7 * dir) : addMonths(a, dir)));
  const title = view === 'week' ? `${formatBR(range.from).slice(0, 5)} – ${formatBR(range.to).slice(0, 5)} de ${range.to.slice(0, 4)}` : `${monthName(anchor)} de ${anchor.slice(0, 4)}`;
  const year = Number(anchor.slice(0, 4));
  const total = items.length;

  return (
    <>
      <PageHeader title="Calendário" subtitle="Suas revisões D1, D7 e D30 em um só lugar." actions={<Segmented value={view} onChange={(v) => update({ calendarView: v })} options={[{ value: 'month', label: 'Mês' }, { value: 'week', label: 'Semana' }, { value: 'agenda', label: 'Agenda' }]} />} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button size="icon" variant="outline" onClick={() => step(-1)} aria-label="Anterior"><ChevronLeft className="h-4 w-4" /></Button>
        <Button size="icon" variant="outline" onClick={() => step(1)} aria-label="Próximo"><ChevronRight className="h-4 w-4" /></Button>
        <Button variant="outline" onClick={() => setAnchor(today)}>Hoje</Button>
        <h2 className="mx-2 text-[17px] font-semibold first-letter:uppercase">{title}</h2>
        <Select value={Number(anchor.slice(5, 7))} onChange={(e) => setAnchor(`${anchor.slice(0, 4)}-${String(e.target.value).padStart(2, '0')}-01`)} className="w-auto" aria-label="Mês">
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(`2000-${String(i + 1).padStart(2, '0')}-01`)}</option>)}
        </Select>
        <Input type="number" value={year} min={1990} max={2100} onChange={(e) => { const y = Number(e.target.value); if (y >= 1990 && y <= 2100) setAnchor(`${y}-${anchor.slice(5, 7)}-01`); }} className="w-24" aria-label="Ano" />
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" className="accent-[var(--primary)]" checked={showDone} onChange={(e) => update({ calendarShowDone: e.target.checked ? '1' : '0' })} /> Mostrar concluídas</label>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-4 text-[12px] text-muted">
        {(['D1', 'D7', 'D30'] as const).map((s) => <span key={s} className="flex items-center gap-1.5"><span className={cn('h-2.5 w-2.5 rounded-full', STAGE_STYLE[s].dot)} />{s}</span>)}
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm ring-2 ring-danger" />atrasada</span>
        <span className="flex items-center gap-1.5"><Check className="h-3 w-3 text-success" />concluída</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-warn" />reagendada</span>
      </div>

      {error ? <ErrorState message={error.message} onRetry={() => mutate()} />
        : isLoading && !data ? <Skeleton className="h-[520px]" />
        : view === 'month' ? <MonthGrid anchor={anchor} weekStart={weekStart} today={today} byDay={byDay} onDay={setDayOpen} />
        : view === 'week' ? <WeekGrid anchor={anchor} weekStart={weekStart} today={today} byDay={byDay} onDay={setDayOpen} />
        : <Agenda items={items} today={today} onResched={setResched} total={total} />}

      <DayDialog date={dayOpen} items={dayOpen ? byDay.get(dayOpen) ?? [] : []} today={today} onClose={() => setDayOpen(null)} onResched={(r) => { setDayOpen(null); setResched(r); }} />
      <RescheduleDialog open={!!resched} review={resched} onClose={() => setResched(null)} onDone={() => mutate()} />
    </>
  );
}

function Chip({ r }: { r: ReviewItem }) {
  const s = STAGE_STYLE[r.stage];
  const done = r.effectiveStatus === 'DONE';
  return (
    <Link href={`/revisoes/${r.id}`} onClick={(e) => e.stopPropagation()} title={`${r.stage} · ${r.lesson.title}`}
      className={cn('flex items-center gap-1 truncate rounded px-1.5 py-0.5 text-[11.5px] font-medium', s.bg, s.fg, r.effectiveStatus === 'OVERDUE' && 'ring-1 ring-danger', r.effectiveStatus === 'RESCHEDULED' && 'border border-dashed border-warn', done && 'opacity-60 line-through')}>
      {done && <Check className="h-3 w-3 shrink-0" />}<b>{r.stage}</b><span className="truncate">{r.lesson.title}</span>
    </Link>
  );
}

function intensity(n: number) {
  if (n === 0) return '';
  if (n <= 1) return 'bg-primary/[0.04]';
  if (n <= 3) return 'bg-primary/[0.09]';
  return 'bg-primary/[0.16]';
}

function MonthGrid({ anchor, weekStart, today, byDay, onDay }: { anchor: string; weekStart: number; today: string; byDay: Map<string, ReviewItem[]>; onDay: (d: string) => void }) {
  const grid = monthGridW(anchor, weekStart);
  const heads = Array.from({ length: 7 }, (_, i) => WEEKDAYS_SHORT[(i + weekStart) % 7]);
  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-border bg-subtle/60 text-center text-[12px] font-medium text-muted uppercase">{heads.map((h) => <div key={h} className="py-2">{h}</div>)}</div>
      <div className="grid grid-cols-7">
        {grid.map((d, i) => {
          const list = byDay.get(d) ?? [];
          const inMonth = d.slice(0, 7) === anchor.slice(0, 7);
          const open = list.filter((r) => r.effectiveStatus !== 'DONE').length;
          return (
            <div key={d} role="button" tabIndex={0} onClick={() => onDay(d)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onDay(d)} aria-label={`${formatBR(d)}: ${list.length} revisão(ões)`}
              className={cn('min-h-[104px] border-b border-r border-border p-1.5 text-left align-top transition hover:bg-subtle', i % 7 === 6 && 'border-r-0', !inMonth && 'opacity-45', intensity(list.length))}>
              <div className="mb-1 flex items-center justify-between">
                <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-[12.5px] tabular-nums', d === today && 'bg-primary font-bold text-primary-fg')}>{Number(d.slice(8, 10))}</span>
                {list.length > 0 && <span className={cn('rounded-full px-1.5 text-[11px] font-semibold tabular-nums', open ? 'bg-primary text-primary-fg' : 'bg-success-soft text-success')}>{list.length}</span>}
              </div>
              <div className="space-y-0.5">
                {list.slice(0, 3).map((r) => <Chip key={r.id} r={r} />)}
                {list.length > 3 && <div className="px-1 text-[11px] font-medium text-muted">+{list.length - 3} mais</div>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function WeekGrid({ anchor, weekStart, today, byDay, onDay }: { anchor: string; weekStart: number; today: string; byDay: Map<string, ReviewItem[]>; onDay: (d: string) => void }) {
  const days = weekDaysW(anchor, weekStart);
  return (
    <div className="grid gap-2 md:grid-cols-7">
      {days.map((d) => {
        const list = byDay.get(d) ?? [];
        return (
          <Card key={d} className={cn('min-h-[220px] p-2', d === today && 'border-primary')}>
            <button type="button" onClick={() => onDay(d)} className="mb-2 flex w-full items-baseline justify-between text-left">
              <span className="text-[12px] font-medium text-muted uppercase">{WEEKDAYS_SHORT[new Date(`${d}T12:00:00Z`).getUTCDay()]}</span>
              <span className={cn('text-[18px] font-semibold tabular-nums', d === today && 'text-primary')}>{Number(d.slice(8, 10))}</span>
            </button>
            <div className="space-y-1">{list.map((r) => <Chip key={r.id} r={r} />)}{list.length === 0 && <p className="pt-3 text-center text-[12px] text-muted/70">—</p>}</div>
          </Card>
        );
      })}
    </div>
  );
}

function Agenda({ items, today, onResched, total }: { items: ReviewItem[]; today: string; onResched: (r: ReviewItem) => void; total: number }) {
  const days = React.useMemo(() => { const m = new Map<string, ReviewItem[]>(); for (const r of items) m.set(r.scheduledDate, [...(m.get(r.scheduledDate) ?? []), r]); return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)); }, [items]);
  if (!total) return <EmptyState icon={CalendarX} title="Sem revisões neste mês" description="Navegue para outro período ou registre uma aula para gerar revisões." action={<Link href="/aulas/nova"><Button variant="primary">Registrar aula</Button></Link>} />;
  return (
    <div className="space-y-4">
      {days.map(([d, list]) => (
        <section key={d}>
          <h3 className={cn('mb-1.5 text-[13px] font-semibold first-letter:uppercase', d === today && 'text-primary')}>{formatLong(d)} <span className="font-normal text-muted">· {relativeDay(d, today)}</span></h3>
          <div className="space-y-1.5">
            {list.map((r) => (
              <Card key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <StageBadge stage={r.stage} />
                <Link href={`/revisoes/${r.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-primary">{r.lesson.title}</Link>
                <SubjectBadge subject={r.lesson.subject} />
                <StatusBadge status={r.effectiveStatus} />
                {r.effectiveStatus !== 'DONE' && <Button size="sm" variant="ghost" onClick={() => onResched(r)}>Reagendar</Button>}
              </Card>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function DayDialog({ date, items, today, onClose, onResched }: { date: string | null; items: ReviewItem[]; today: string; onClose: () => void; onResched: (r: ReviewItem) => void }) {
  const router = useRouter();
  return (
    <Dialog open={!!date} onClose={onClose} title={date ? <span className="first-letter:uppercase">{formatLong(date)}</span> : ''} description={date ? `${items.length} revisão(ões) · ${relativeDay(date, today)}` : ''} size="md">
      {items.length === 0 ? <EmptyState icon={CalendarDays} title="Dia livre" description="Nenhuma revisão programada para esta data." /> : (
        <div className="space-y-2">
          {items.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2.5 rounded-lg border border-border px-3 py-2.5">
              <StageBadge stage={r.stage} />
              <button className="min-w-0 flex-1 text-left" onClick={() => router.push(`/revisoes/${r.id}`)}>
                <div className="truncate text-[14px] font-medium hover:text-primary">{r.lesson.title}</div>
                <div className="text-[12px] text-muted">{r.lesson.subject?.name ?? 'Sem matéria'}</div>
              </button>
              <StatusBadge status={r.effectiveStatus} />
              {r.effectiveStatus !== 'DONE' && <Button size="sm" variant="ghost" onClick={() => onResched(r)}>Reagendar</Button>}
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
