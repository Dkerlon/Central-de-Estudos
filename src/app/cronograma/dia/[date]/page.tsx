'use client';
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, CalendarX, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useApi } from '@/lib/api';
import { addDays, formatLong, isValidYmd, todayLocal } from '@/lib/dates';
import { DAY_STATUS_LABEL, dayStatus, formatHours, isActiveSession, timeToMin } from '@/lib/schedule';
import { cn } from '@/lib/utils';
import { Badge, Button, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { SessionCard, sessionColor, type SSession } from '@/components/schedule-bits';
import { MoveDialog, SessionDialog } from '@/components/schedule-forms';
import type { SWeekLite } from '@/components/schedule-bits';
import type { WeekStats } from '@/lib/schedule';

type DayData = { date: string; week: { id: string; name: string; number: number | null; total: number | null; startDate: string; endDate: string } | null; sessions: SSession[]; stats: WeekStats };

export default function DayPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = React.use(params);
  const valid = isValidYmd(date);
  const today = todayLocal();
  const { data, error } = useApi<DayData>(valid ? `/api/schedule/day?date=${date}` : null);
  const { data: weeks } = useApi<SWeekLite[]>('/api/schedule/weeks');
  const [now, setNow] = React.useState(() => new Date());
  const [dlg, setDlg] = React.useState<{ open: boolean; session: SSession | null }>({ open: false, session: null });
  const [move, setMove] = React.useState<{ session: SSession | null; mode: 'move' | 'duplicate' }>({ session: null, mode: 'move' });
  React.useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);

  if (!valid) return <ErrorState message="Data inválida." />;
  if (error) return <ErrorState message={error.message} />;
  if (!data) return <Skeleton className="h-96" />;

  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const isCurrent = (s: SSession) => date === today && !s.movedAt && s.startTime <= hhmm && hhmm < s.endTime;
  const back = data.week ? `/cronograma?semana=${data.week.id}` : '/cronograma';
  const st = dayStatus(data.sessions);
  const active = data.sessions.filter(isActiveSession);
  const mins = active.reduce((n, s) => n + timeToMin(s.endTime) - timeToMin(s.startTime), 0);

  return (
    <>
      <PageHeader
        back={<Link href={back} className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Semana{data.week ? ` — ${data.week.name}` : ''}</Link>}
        title={formatLong(date).replace(/^./, (c) => c.toUpperCase())}
        subtitle={<>{active.length} sessões · {formatHours(mins)} planejadas · <Badge tone={st === 'DONE' ? 'success' : st === 'IN_PROGRESS' || st === 'PARTIAL' ? 'warn' : 'neutral'}>{DAY_STATUS_LABEL[st]}</Badge></>}
        actions={
          <>
            <Link href={`/cronograma/dia/${addDays(date, -1)}`}><Button variant="outline" aria-label="Dia anterior"><ChevronLeft className="h-4 w-4" /></Button></Link>
            {date !== today && <Link href={`/cronograma/dia/${today}`}><Button variant="outline">Hoje</Button></Link>}
            <Link href={`/cronograma/dia/${addDays(date, 1)}`}><Button variant="outline" aria-label="Próximo dia"><ChevronRight className="h-4 w-4" /></Button></Link>
            {data.week && <Button variant="primary" onClick={() => setDlg({ open: true, session: null })}><Plus className="h-4 w-4" /> Sessão</Button>}
          </>
        }
      />

      {data.sessions.length === 0 ? (
        <EmptyState icon={CalendarX} title="Nenhuma atividade programada para este dia"
          description={data.week ? 'Aproveite para descansar ou adicione uma sessão extra.' : 'Esta data não pertence a nenhuma semana cadastrada.'}
          action={data.week ? <Button variant="primary" onClick={() => setDlg({ open: true, session: null })}><Plus className="h-4 w-4" /> Adicionar sessão</Button> : <Link href="/cronograma/nova"><Button variant="primary">Cadastrar semana</Button></Link>} />
      ) : (
        <ol className="relative ml-2 space-y-4 border-l-2 border-border pl-6 sm:ml-4 sm:pl-8" aria-label="Linha do tempo do dia">
          {data.sessions.map((s) => {
            const cur = isCurrent(s);
            return (
              <li key={s.id} className="relative">
                <span className={cn('absolute top-3 -left-[33px] h-3.5 w-3.5 rounded-full border-2 border-bg sm:-left-[41px]', cur && 'ring-4 ring-primary/25')} style={{ background: sessionColor(s) }} aria-hidden />
                <div className="mb-1 text-[12.5px] font-semibold tabular-nums text-muted">{s.startTime}</div>
                <SessionCard session={s} today={today} detailed current={cur} onEdit={(x) => setDlg({ open: true, session: x })} onMove={(x, mode) => setMove({ session: x, mode })} />
              </li>
            );
          })}
        </ol>
      )}

      {data.week && <SessionDialog open={dlg.open} onClose={() => setDlg((x) => ({ ...x, open: false }))} week={data.week} session={dlg.session} defaultDate={date} />}
      <MoveDialog open={!!move.session} onClose={() => setMove((x) => ({ ...x, session: null }))} session={move.session} mode={move.mode} weeks={weeks ?? []} />
    </>
  );
}
