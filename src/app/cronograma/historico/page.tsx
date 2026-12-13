'use client';
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, CalendarRange } from 'lucide-react';
import { useApi } from '@/lib/api';
import { formatHours } from '@/lib/schedule';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from '@/components/ui';
import { weekRange, weekTitle, type SWeekLite } from '@/components/schedule-bits';

type Filter = 'all' | 'PAST' | 'CURRENT' | 'FUTURE';
const STATE = { PAST: ['Concluída/encerrada', 'neutral'], CURRENT: ['Em andamento', 'primary'], FUTURE: ['Futura', 'warn'] } as const;

export default function HistoryPage() {
  const { data, error } = useApi<SWeekLite[]>('/api/schedule/weeks');
  const [f, setF] = React.useState<Filter>('all');
  if (error) return <ErrorState message={error.message} />;
  if (!data) return <Skeleton className="h-80" />;
  const list = [...data].filter((w) => f === 'all' || w.state === f).reverse();
  const tot = data.reduce((a, w) => ({ planned: a.planned + w.stats.plannedMin, done: a.done + w.stats.doneMin, sessions: a.sessions + w.stats.sessions, doneSessions: a.doneSessions + w.stats.doneSessions }), { planned: 0, done: 0, sessions: 0, doneSessions: 0 });
  return (
    <>
      <PageHeader back={<Link href="/cronograma" className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Cronograma</Link>}
        title="Histórico de semanas" subtitle={`${data.length} semanas · ${tot.doneSessions}/${tot.sessions} sessões concluídas · ${formatHours(tot.done)} de ${formatHours(tot.planned)}`}
        actions={<Segmented value={f} onChange={setF} options={[{ value: 'all', label: 'Todas' }, { value: 'PAST', label: 'Encerradas' }, { value: 'CURRENT', label: 'Atual' }, { value: 'FUTURE', label: 'Futuras' }]} />} />
      {list.length === 0 ? <EmptyState icon={CalendarRange} title="Nenhuma semana neste filtro" /> : (
        <div className="space-y-2">
          {list.map((w) => {
            const [label, tone] = STATE[w.state];
            return (
              <Link key={w.id} href={`/cronograma?semana=${w.id}`} className="anim-fade block">
                <Card className="p-4 transition hover:border-primary/50 hover:shadow-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[14.5px] font-semibold">{weekTitle(w)}</h3>
                    <Badge tone={tone}>{label}</Badge>
                    <span className="text-[12.5px] text-muted">{weekRange(w)}</span>
                    {w.state === 'PAST' && w.stats.pendingActivities > 0 && <Badge tone="warn">{w.stats.pendingActivities} pendência(s)</Badge>}
                    <span className="ml-auto text-[15px] font-semibold tabular-nums">{w.stats.progressPct}%</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-primary" style={{ width: `${w.stats.progressPct}%` }} /></div>
                  <div className="mt-1.5 text-[12.5px] text-muted tabular-nums">{w.stats.doneSessions}/{w.stats.sessions} sessões · {formatHours(w.stats.doneMin)} de {formatHours(w.stats.plannedMin)}</div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
