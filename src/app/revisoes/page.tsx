'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CalendarClock, CalendarPlus, CheckCircle2, ChevronDown, Play, Plus, RotateCw } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { REVIEW_RATINGS, label } from '@/lib/constants';
import { addDays, formatBR, formatLong, relativeDay, todayLocal } from '@/lib/dates';
import type { ReviewItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Segmented, Select, Skeleton, Stat, SubjectBadge } from '@/components/ui';
import { useSubjects } from '@/components/pickers';
import { RescheduleDialog, StageBadge, StatusBadge } from '@/components/review-bits';

export default function ReviewsPage() {
  const router = useRouter();
  const today = todayLocal();
  const [f, setF] = React.useState({ subjectId: '', stage: '', status: '' });
  const { data: subjects } = useSubjects();
  const { data, error, isLoading, mutate } = useApi<ReviewItem[]>('/api/reviews');
  const [resched, setResched] = React.useState<ReviewItem | null>(null);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [batchOpen, setBatchOpen] = React.useState(false);
  const [showDone, setShowDone] = React.useState(false);

  const filtered = (data ?? []).filter((r) => (!f.subjectId || r.lesson.subject?.id === f.subjectId) && (!f.stage || r.stage === f.stage) && (!f.status || r.effectiveStatus === f.status));
  const open = filtered.filter((r) => r.effectiveStatus !== 'DONE');
  const overdue = open.filter((r) => r.effectiveStatus === 'OVERDUE').sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  const dueToday = open.filter((r) => r.scheduledDate === today);
  const upcoming = open.filter((r) => r.scheduledDate > today);
  const done = filtered.filter((r) => r.effectiveStatus === 'DONE').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  const upcomingByDay = React.useMemo(() => {
    const m = new Map<string, ReviewItem[]>();
    for (const r of upcoming) m.set(r.scheduledDate, [...(m.get(r.scheduledDate) ?? []), r]);
    return [...m.entries()];
  }, [upcoming]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = data ?? [];
  const empty = !isLoading && all.length === 0;
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <>
      <PageHeader
        title="Revisões"
        subtitle="Revisão espaçada D1 · D7 · D30 gerada a partir das suas aulas."
        actions={
          <>
            <Segmented value="revisoes" onChange={(v) => v === 'aulas' && router.push('/aulas')} options={[{ value: 'revisoes', label: 'Revisões' }, { value: 'aulas', label: 'Aulas' }]} />
            <Link href="/aulas/nova"><Button variant="primary"><Plus className="h-4 w-4" /> Registrar aula</Button></Link>
          </>
        }
      />

      {error ? <ErrorState message={error.message} onRetry={() => mutate()} />
        : isLoading && !data ? <div className="space-y-3"><Skeleton className="h-20" /><Skeleton className="h-40" /></div>
        : empty ? <EmptyState icon={RotateCw} title="Nenhuma revisão agendada" description="Registre uma aula e as revisões D1, D7 e D30 aparecem aqui e no calendário automaticamente." action={<Link href="/aulas/nova"><Button variant="primary"><CalendarPlus className="h-4 w-4" /> Registrar primeira aula</Button></Link>} />
        : (
          <>
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Para hoje" value={all.filter((r) => r.effectiveStatus !== 'DONE' && r.scheduledDate === today).length} icon={CalendarClock} tone="primary" />
              <Stat label="Atrasadas" value={all.filter((r) => r.effectiveStatus === 'OVERDUE').length} icon={CalendarClock} tone="danger" />
              <Stat label="Em aberto" value={all.filter((r) => r.effectiveStatus !== 'DONE').length} icon={RotateCw} />
              <Stat label="Concluídas" value={all.filter((r) => r.effectiveStatus === 'DONE').length} icon={CheckCircle2} tone="success" />
            </div>

            <div className="mb-5 flex flex-wrap gap-2">
              <Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })} className="w-auto" aria-label="Matéria"><option value="">Todas as matérias</option>{subjects?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
              <Select value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value })} className="w-auto" aria-label="Etapa"><option value="">Todas as etapas</option><option value="D1">D1</option><option value="D7">D7</option><option value="D30">D30</option></Select>
              <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className="w-auto" aria-label="Status"><option value="">Todos os status</option><option value="PENDING">Pendente</option><option value="OVERDUE">Atrasada</option><option value="RESCHEDULED">Reagendada</option><option value="DONE">Concluída</option></Select>
            </div>

            <Section id="hoje" title="Para hoje" count={dueToday.length} tone="primary" emptyText="Nada para revisar hoje. Veja as próximas abaixo.">
              {dueToday.map((r) => <ReviewRow key={r.id} r={r} today={today} onResched={() => setResched(r)} />)}
            </Section>

            <Section
              id="atrasadas" title="Atrasadas" count={overdue.length} tone="danger" emptyText="Nenhuma revisão atrasada."
              action={overdue.length > 0 && (
                <div className="flex items-center gap-2">
                  <button className="text-[12.5px] text-muted underline" onClick={() => setSelected(selected.length === overdue.length ? [] : overdue.map((r) => r.id))}>{selected.length === overdue.length ? 'Limpar seleção' : 'Selecionar todas'}</button>
                  <Button size="sm" variant="outline" disabled={!selected.length} onClick={() => setBatchOpen(true)}>Reagendar {selected.length || ''} selecionada{selected.length === 1 ? '' : 's'}</Button>
                </div>
              )}
            >
              {overdue.map((r) => <ReviewRow key={r.id} r={r} today={today} onResched={() => setResched(r)} checked={selected.includes(r.id)} onCheck={() => toggle(r.id)} />)}
            </Section>

            <Section id="proximas" title="Próximas revisões" count={upcoming.length} emptyText="Sem revisões futuras agendadas.">
              {upcomingByDay.map(([date, list]) => (
                <div key={date}>
                  <div className="mb-1.5 text-[12.5px] font-medium text-muted first-letter:uppercase">{formatLong(date)} · {relativeDay(date, today)}</div>
                  <div className="space-y-2">{list.map((r) => <ReviewRow key={r.id} r={r} today={today} onResched={() => setResched(r)} />)}</div>
                </div>
              ))}
            </Section>

            {done.length > 0 && (
              <div className="mt-6">
                <button onClick={() => setShowDone((s) => !s)} className="mb-2 flex items-center gap-1.5 text-[14px] font-semibold"><ChevronDown className={cn('h-4 w-4 transition', !showDone && '-rotate-90')} /> Concluídas <span className="text-[12px] font-normal text-muted">{done.length}</span></button>
                {showDone && <div className="space-y-2">{done.slice(0, 30).map((r) => <ReviewRow key={r.id} r={r} today={today} />)}</div>}
              </div>
            )}
          </>
        )}

      <RescheduleDialog open={!!resched} review={resched} onClose={() => setResched(null)} onDone={() => mutate()} />
      <BatchDialog open={batchOpen} onClose={() => setBatchOpen(false)} ids={selected} onDone={() => { setSelected([]); void mutate(); }} />
    </>
  );
}

function Section({ id, title, count, tone, emptyText, children, action }: { id: string; title: string; count: number; tone?: 'primary' | 'danger'; emptyText: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section id={id} className="mb-7 scroll-mt-20">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">{title}<Badge tone={count > 0 ? tone ?? 'neutral' : 'neutral'}>{count}</Badge></h2>
        {action}
      </div>
      {count === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-[13.5px] text-muted">{emptyText}</p> : <div className="space-y-2">{children}</div>}
    </section>
  );
}

function ReviewRow({ r, today, onResched, checked, onCheck }: { r: ReviewItem; today: string; onResched?: () => void; checked?: boolean; onCheck?: () => void }) {
  const done = r.effectiveStatus === 'DONE';
  return (
    <Card className={cn('anim-fade flex flex-wrap items-center gap-3 px-4 py-3', r.effectiveStatus === 'OVERDUE' && 'border-danger/30')}>
      {onCheck && <input type="checkbox" checked={checked} onChange={onCheck} aria-label={`Selecionar revisão ${r.stage} de ${r.lesson.title}`} className="h-4 w-4 accent-[var(--primary)]" />}
      <StageBadge stage={r.stage} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5"><SubjectBadge subject={r.lesson.subject} /><StatusBadge status={r.effectiveStatus} />{r.rating && <Badge>{label(REVIEW_RATINGS, r.rating)}</Badge>}</div>
        <Link href={`/aulas/${r.lessonId}`} className="mt-1 block truncate text-[14px] font-medium hover:text-primary">{r.lesson.title}</Link>
        <div className="text-[12.5px] text-muted">
          {done ? `Concluída em ${formatBR(r.completedOn)}` : `${formatBR(r.scheduledDate)} · ${relativeDay(r.scheduledDate, today)}`}
          {r.scheduledDate !== r.originalDate && !done ? ` · original ${formatBR(r.originalDate)}` : ''}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {onResched && !done && <Button size="sm" variant="ghost" onClick={onResched}><CalendarClock className="h-4 w-4" /> Reagendar</Button>}
        <Link href={`/revisoes/${r.id}`}><Button size="sm" variant={done ? 'outline' : 'primary'}><Play className="h-3.5 w-3.5" /> {done ? 'Ver' : 'Iniciar revisão'}</Button></Link>
      </div>
    </Card>
  );
}

function BatchDialog({ open, onClose, ids, onDone }: { open: boolean; onClose: () => void; ids: string[]; onDone: () => void }) {
  const today = todayLocal();
  const [date, setDate] = React.useState(today);
  const [perDay, setPerDay] = React.useState('0');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setDate(today); setPerDay('0'); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api<{ updated: number }>('/api/reviews/batch', { body: { ids, date, perDay: Number(perDay) || 0 } });
      toast.success(`${r.updated} revisão(ões) reagendada(s).`);
      await refreshAll();
      onDone();
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={`Reagendar ${ids.length} revisão(ões)`} description="Útil para recuperar um backlog de revisões atrasadas."
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} onClick={submit}>Reagendar</Button></>}>
      <div className="space-y-3">
        <Field label="A partir de"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="flex flex-wrap gap-1.5">{[['Hoje', 0], ['Amanhã', 1], ['+3 dias', 3]].map(([l, n]) => <Button key={l as string} size="sm" variant="outline" onClick={() => setDate(addDays(today, n as number))}>{l}</Button>)}</div>
        <Field label="Distribuir" hint="0 = todas no mesmo dia. Ex.: 3 = no máximo 3 revisões por dia, nos dias seguintes."><Input inputMode="numeric" value={perDay} onChange={(e) => setPerDay(e.target.value.replace(/\D/g, ''))} /></Field>
      </div>
    </Dialog>
  );
}
