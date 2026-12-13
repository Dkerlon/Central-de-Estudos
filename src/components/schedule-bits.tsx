'use client';
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { BookOpen, Check, CheckCircle2, ChevronDown, ChevronUp, Circle, CircleDashed, CopyPlus, History, MessageSquareText, MinusCircle, MoreHorizontal, Pencil, PlayCircle, RotateCcw, Trash2, CalendarClock } from 'lucide-react';
import { api, refreshAll } from '@/lib/api';
import { WEEKDAYS_LONG, formatBR, weekday } from '@/lib/dates';
import { ACTIVITY_LABEL, STATUSES, STATUS_LABEL, durationMin, formatHours, isStatus, itemCounts, subjectColor, type ActivityType, type StudyStatus, type WeekStats } from '@/lib/schedule';
import { cn } from '@/lib/utils';
import { Badge, MenuItem, Popover, useConfirm } from './ui';

/* ---------- Tipos devolvidos pela API ---------- */
export type SItem = { id: string; sessionId: string; title: string; teacher: string; notes: string; status: string; position: number };
export type SReview = { id: string; stage: string; status: string; scheduledDate: string; effectiveStatus: 'PENDING' | 'DONE' | 'OVERDUE' | 'RESCHEDULED' };
export type SSession = {
  id: string; weekId: string; date: string; startTime: string; endTime: string; subjectLabel: string; subjectId: string | null; topicId: string | null;
  teacher: string; mainTopic: string; activityType: string; status: string; notes: string; isRecovery: boolean; originSessionId: string | null; movedAt: string | null;
  lessonId: string | null; position: number; items: SItem[]; subject: { id: string; name: string; color: string } | null;
  lesson: { id: string; title: string; studiedOn: string; reviews: SReview[] } | null;
};
export type SWeekLite = { id: string; name: string; number: number | null; total: number | null; startDate: string; endDate: string; notes: string; reflection: string; state: 'PAST' | 'CURRENT' | 'FUTURE'; stats: WeekStats };
export type SWeek = SWeekLite & { sessions: SSession[] };

export const dayName = (date: string) => { const n = WEEKDAYS_LONG[weekday(date)]; return n[0].toUpperCase() + n.slice(1); };
export const weekTitle = (w: Pick<SWeekLite, 'name' | 'number' | 'total'>) => (w.number ? `Semana ${w.number}${w.total ? ` de ${w.total}` : ''}` : w.name);
export const weekRange = (w: Pick<SWeekLite, 'startDate' | 'endDate'>) => `${formatBR(w.startDate)} a ${formatBR(w.endDate)}`;
export const sessionColor = (s: Pick<SSession, 'subjectLabel' | 'subject'>) => subjectColor(s.subjectLabel, s.subject?.color);
export const sessionMinutes = (s: Pick<SSession, 'startTime' | 'endTime'>) => durationMin(s.startTime, s.endTime);

/** Assunto sugerido para o registro de aula: assunto principal ou os primeiros conteúdos. */
export function lessonTitleFor(s: SSession): string {
  const t = s.mainTopic || (s.items.length ? `${s.subjectLabel}: ${s.items.slice(0, 2).map((i) => i.title).join('; ')}` : s.subjectLabel);
  return t.slice(0, 200);
}
export function lessonHref(s: SSession): string {
  const p = new URLSearchParams({ title: lessonTitleFor(s), date: s.date, session: s.id, minutes: String(sessionMinutes(s)) });
  if (s.subjectId) p.set('subjectId', s.subjectId);
  if (s.topicId) p.set('topicId', s.topicId);
  return `/aulas/nova?${p}`;
}

/* ---------- Status ---------- */
const STATUS_STYLE: Record<StudyStatus, { cls: string; icon: React.ComponentType<{ className?: string }> }> = {
  PENDING: { cls: 'bg-subtle text-muted', icon: Circle },
  IN_PROGRESS: { cls: 'bg-warn-soft text-warn', icon: PlayCircle },
  DONE: { cls: 'bg-success-soft text-success', icon: CheckCircle2 },
  SKIPPED: { cls: 'bg-danger-soft text-danger', icon: MinusCircle },
};

export function StatusChip({ status, onChange, disabled }: { status: string; onChange?: (s: StudyStatus) => void; disabled?: boolean }) {
  const st = isStatus(status) ? status : 'PENDING';
  const { cls, icon: Icon } = STATUS_STYLE[st];
  const chip = (toggle?: () => void) => (
    <button type="button" disabled={disabled || !onChange} onClick={toggle} title="Alterar status" className={cn('inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium whitespace-nowrap', cls, onChange && 'hover:brightness-95')}>
      <Icon className="h-3.5 w-3.5" /> {STATUS_LABEL[st]}{onChange && <ChevronDown className="h-3 w-3 opacity-60" />}
    </button>
  );
  if (!onChange) return chip();
  return (
    <Popover align="right" trigger={({ toggle }) => chip(toggle)}>
      {(close) => <>{STATUSES.map((s) => <MenuItem key={s} icon={STATUS_STYLE[s].icon} onClick={() => { close(); if (s !== st) onChange(s); }}>{STATUS_LABEL[s]}</MenuItem>)}</>}
    </Popover>
  );
}

/* ---------- Mutations ---------- */
export function useScheduleActions() {
  const confirm = useConfirm();
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await refreshAll(); } catch (e) { toast.error((e as Error).message); }
  };
  return {
    setSessionStatus: (id: string, status: StudyStatus) => run(() => api(`/api/schedule/sessions/${id}/status`, { method: 'PATCH', body: { status } })),
    setItemStatus: (id: string, status: StudyStatus) => run(() => api(`/api/schedule/items/${id}`, { method: 'PATCH', body: { status } })),
    saveItemNotes: (id: string, notes: string) => run(() => api(`/api/schedule/items/${id}`, { method: 'PATCH', body: { notes } })),
    removeSession: async (s: SSession) => {
      if (!(await confirm({ title: 'Excluir sessão?', description: `${s.subjectLabel} (${s.startTime}–${s.endTime}) e seus ${s.items.length} conteúdos serão removidos, inclusive o progresso.`, confirmLabel: 'Excluir', danger: true }))) return;
      await run(() => api(`/api/schedule/sessions/${s.id}`, { method: 'DELETE' }), 'Sessão excluída.');
    },
  };
}

/* ---------- Conteúdo (linha com checkbox) ---------- */
export function ItemRow({ item, onStatus, onNotes }: { item: SItem; onStatus: (s: StudyStatus) => void; onNotes?: (n: string) => void }) {
  const [editing, setEditing] = React.useState(false);
  const [notes, setNotes] = React.useState(item.notes);
  React.useEffect(() => setNotes(item.notes), [item.notes]);
  const done = item.status === 'DONE';
  const Icon = item.status === 'IN_PROGRESS' ? PlayCircle : item.status === 'SKIPPED' ? MinusCircle : null;
  return (
    <li className="group">
      <div className="flex items-start gap-2 py-[3px]">
        <button type="button" role="checkbox" aria-checked={done} aria-label={`Marcar "${item.title}" como ${done ? 'pendente' : 'concluído'}`} onClick={() => onStatus(done ? 'PENDING' : 'DONE')}
          className={cn('mt-[2px] flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-[5px] border transition', done ? 'border-success bg-success text-white' : 'border-border bg-card hover:border-primary')}>
          {done ? <Check className="h-3 w-3" strokeWidth={3} /> : Icon ? <Icon className={cn('h-3.5 w-3.5', item.status === 'SKIPPED' ? 'text-danger' : 'text-warn')} /> : null}
        </button>
        <div className="min-w-0 flex-1 text-[13.5px] leading-snug">
          <span className={cn(done && 'text-muted line-through decoration-muted/50', item.status === 'SKIPPED' && 'text-muted')}>{item.title}</span>
          {item.teacher && <span className="ml-1.5 text-[12px] whitespace-nowrap text-muted">· Prof. {item.teacher}</span>}
          {item.notes && !editing && <div className="mt-0.5 flex items-start gap-1 text-[12px] text-muted"><MessageSquareText className="mt-px h-3 w-3 shrink-0" />{item.notes}</div>}
        </div>
        <Popover align="right" trigger={({ toggle }) => <button type="button" onClick={toggle} aria-label="Mais opções do conteúdo" className="rounded p-0.5 text-muted opacity-100 hover:bg-subtle lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"><MoreHorizontal className="h-4 w-4" /></button>}>
          {(close) => (
            <>
              <MenuItem icon={Circle} onClick={() => { close(); onStatus('PENDING'); }}>Pendente</MenuItem>
              <MenuItem icon={PlayCircle} onClick={() => { close(); onStatus('IN_PROGRESS'); }}>Em andamento</MenuItem>
              <MenuItem icon={CheckCircle2} onClick={() => { close(); onStatus('DONE'); }}>Concluído</MenuItem>
              <MenuItem icon={MinusCircle} onClick={() => { close(); onStatus('SKIPPED'); }}>Não realizado</MenuItem>
              {onNotes && <MenuItem icon={MessageSquareText} onClick={() => { close(); setEditing(true); }}>{item.notes ? 'Editar observação' : 'Adicionar observação'}</MenuItem>}
            </>
          )}
        </Popover>
      </div>
      {editing && onNotes && (
        <div className="mb-1 ml-[25px] flex gap-1.5">
          <input autoFocus value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observação sobre este conteúdo" maxLength={2000}
            onKeyDown={(e) => { if (e.key === 'Enter') { onNotes(notes.trim()); setEditing(false); } if (e.key === 'Escape') { setNotes(item.notes); setEditing(false); } }}
            className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-card px-2 text-[13px] outline-none focus:border-primary/60" />
          <button type="button" onClick={() => { onNotes(notes.trim()); setEditing(false); }} className="rounded-lg bg-primary px-2.5 text-[12.5px] font-medium text-primary-fg">Salvar</button>
        </div>
      )}
    </li>
  );
}

/* ---------- Revisões D1/D7/D30 (módulo existente) ---------- */
export function ReviewChips({ lesson }: { lesson: NonNullable<SSession['lesson']> }) {
  const tone = { DONE: 'bg-success-soft text-success', OVERDUE: 'bg-danger-soft text-danger', PENDING: 'bg-subtle text-muted', RESCHEDULED: 'bg-warn-soft text-warn' } as const;
  const title = { DONE: 'concluída', OVERDUE: 'atrasada', PENDING: 'pendente', RESCHEDULED: 'reagendada' } as const;
  return (
    <span className="inline-flex items-center gap-1">
      {lesson.reviews.map((r) => (
        <Link key={r.id} href={`/revisoes/${r.id}`} title={`Revisão ${r.stage} ${title[r.effectiveStatus]} — ${formatBR(r.scheduledDate)}`} className={cn('rounded px-1.5 py-px text-[11px] font-bold tabular-nums hover:brightness-95', tone[r.effectiveStatus])}>
          {r.stage}{r.effectiveStatus === 'DONE' ? ' ✓' : r.effectiveStatus === 'OVERDUE' ? ' !' : ''}
        </Link>
      ))}
    </span>
  );
}

/* ---------- Cartão de sessão ---------- */
export type SessionCardProps = {
  session: SSession; today: string; detailed?: boolean; current?: boolean;
  onEdit: (s: SSession) => void; onMove: (s: SSession, mode: 'move' | 'duplicate') => void;
};

export function SessionCard({ session: s, detailed, current, onEdit, onMove }: SessionCardProps) {
  const act = useScheduleActions();
  const color = sessionColor(s);
  const counts = itemCounts(s.items);
  const [expanded, setExpanded] = React.useState(false);
  const LIMIT = 6;
  const shown = detailed || expanded ? s.items : s.items.slice(0, LIMIT);
  const teachers = s.teacher || [...new Set(s.items.map((i) => i.teacher).filter(Boolean))].join(', ');
  const moved = !!s.movedAt;
  const pct = s.status === 'DONE' ? 100 : counts.pct;
  const hasPendingReview = s.lesson?.reviews.some((r) => r.effectiveStatus === 'OVERDUE');

  return (
    <div className={cn('rounded-lg border bg-card transition', moved && 'opacity-60', s.isRecovery && 'border-dashed', current ? 'border-primary ring-2 ring-primary/20' : 'border-border')} style={{ borderLeft: `3px solid ${color}` }}>
      <div className="flex items-start gap-2 px-3 pt-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-muted tabular-nums">
            <span className="font-semibold text-fg">{s.startTime} – {s.endTime}</span>
            <span>{formatHours(sessionMinutes(s))}</span>
            {current && <Badge tone="primary">agora</Badge>}
            {s.isRecovery && <Badge tone="warn"><RotateCcw className="h-3 w-3" /> Recuperação</Badge>}
            {moved && <Badge><CalendarClock className="h-3 w-3" /> Reprogramada</Badge>}
            {s.activityType !== 'CLASS' && <span className="rounded bg-subtle px-1.5 py-px text-[11px] font-medium">{ACTIVITY_LABEL[s.activityType as ActivityType] ?? s.activityType}</span>}
          </div>
          <div className="mt-0.5 text-[14.5px] leading-tight font-bold tracking-wide uppercase" style={{ color }}>{s.subjectLabel}</div>
          {(s.mainTopic || teachers) && <div className="mt-0.5 text-[12.5px] text-muted">{s.mainTopic}{s.mainTopic && teachers ? ' · ' : ''}{teachers && `Prof. ${teachers}`}</div>}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <StatusChip status={s.status} disabled={moved} onChange={(st) => act.setSessionStatus(s.id, st)} />
          <Popover align="right" trigger={({ toggle }) => <button type="button" onClick={toggle} aria-label="Mais opções da sessão" className="rounded-md p-1 text-muted hover:bg-subtle"><MoreHorizontal className="h-4 w-4" /></button>}>
            {(close) => (
              <>
                <MenuItem icon={Pencil} onClick={() => { close(); onEdit(s); }}>Editar sessão</MenuItem>
                {!moved && s.status !== 'DONE' && <MenuItem icon={CalendarClock} onClick={() => { close(); onMove(s, 'move'); }}>Reprogramar pendências…</MenuItem>}
                <MenuItem icon={CopyPlus} onClick={() => { close(); onMove(s, 'duplicate'); }}>Duplicar para outra data…</MenuItem>
                <MenuItem icon={Trash2} danger onClick={() => { close(); void act.removeSession(s); }}>Excluir</MenuItem>
              </>
            )}
          </Popover>
        </div>
      </div>

      {s.items.length > 0 && (
        <div className="px-3 pt-1.5">
          <div className="mb-1 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} /></div>
            <span className="text-[11.5px] font-medium text-muted tabular-nums">{s.status === 'DONE' ? counts.total : counts.done}/{counts.total} · {pct}%</span>
          </div>
          <ul>
            {shown.map((i) => <ItemRow key={i.id} item={i} onStatus={(st) => act.setItemStatus(i.id, st)} onNotes={(n) => act.saveItemNotes(i.id, n)} />)}
          </ul>
          {!detailed && s.items.length > LIMIT && (
            <button type="button" onClick={() => setExpanded((e) => !e)} className="mb-1 flex items-center gap-1 text-[12px] font-medium text-primary">
              {expanded ? <><ChevronUp className="h-3 w-3" /> Mostrar menos</> : <><ChevronDown className="h-3 w-3" /> Mais {s.items.length - LIMIT} conteúdos</>}
            </button>
          )}
        </div>
      )}
      {s.notes && <div className="mx-3 mt-1.5 flex items-start gap-1.5 rounded-md bg-subtle px-2 py-1.5 text-[12.5px] text-muted"><MessageSquareText className="mt-px h-3.5 w-3.5 shrink-0" />{s.notes}</div>}
      {s.isRecovery && s.originSessionId && <div className="mx-3 mt-1.5 text-[12px] text-warn">Recuperação de uma sessão anterior — a programação original foi preservada.</div>}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pt-1.5 pb-2.5 text-[12px]">
        {s.lesson ? (
          <>
            <Link href={`/aulas/${s.lesson.id}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline"><BookOpen className="h-3.5 w-3.5" /> Aula registrada</Link>
            <ReviewChips lesson={s.lesson} />
            {hasPendingReview && <span className="text-danger">revisão pendente</span>}
          </>
        ) : (
          !moved && <Link href={lessonHref(s)} className="inline-flex items-center gap-1 font-medium text-primary hover:underline"><BookOpen className="h-3.5 w-3.5" /> Registrar aula sobre este conteúdo</Link>
        )}
        {s.subjectId && <Link href={`/aulas?subjectId=${s.subjectId}`} className="inline-flex items-center gap-1 text-muted hover:text-fg"><History className="h-3.5 w-3.5" /> Aulas de {s.subject?.name ?? s.subjectLabel}</Link>}
        {!s.items.length && s.status !== 'DONE' && !moved && <span className="text-muted"><CircleDashed className="mr-1 inline h-3 w-3" />sem conteúdos: conclua pelo status</span>}
      </div>
    </div>
  );
}
