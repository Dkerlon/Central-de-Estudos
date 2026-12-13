'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { GripVertical, MessageSquareText, Plus, X } from 'lucide-react';
import { api, refreshAll } from '@/lib/api';
import { addDays, formatBRShort, isValidYmd } from '@/lib/dates';
import { ACTIVITY_LABEL, ACTIVITY_TYPES, STATUSES, STATUS_LABEL, datesBetween } from '@/lib/schedule';
import { cn } from '@/lib/utils';
import { Button, Dialog, Field, Input, Select, Textarea } from './ui';
import { useSubjects } from './pickers';
import { dayName, weekTitle, weekRange, type SSession, type SWeekLite } from './schedule-bits';

/* ============ Semana (metadados) ============ */
export type WeekDraft = { name: string; number: string; total: string; startDate: string; endDate: string; notes: string };

export function suggestNextWeek(weeks: Pick<SWeekLite, 'number' | 'total' | 'endDate'>[]): WeekDraft {
  const last = weeks.at(-1);
  if (!last) return { name: 'Semana 1', number: '1', total: '', startDate: '', endDate: '', notes: '' };
  const start = addDays(last.endDate, 1);
  const n = (last.number ?? weeks.length) + 1;
  return { name: `Semana ${n}`, number: String(n), total: last.total ? String(last.total) : '', startDate: start, endDate: addDays(start, 6), notes: '' };
}

export function WeekForm({ value, onChange, errors = {} }: { value: WeekDraft; onChange: (v: WeekDraft) => void; errors?: Record<string, string> }) {
  const set = <K extends keyof WeekDraft>(k: K, v: WeekDraft[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_90px_90px]">
        <Field label="Nome da semana" required error={errors.name}><Input value={value.name} onChange={(e) => set('name', e.target.value)} placeholder="Semana 1" /></Field>
        <Field label="Número" error={errors.number}><Input inputMode="numeric" value={value.number} onChange={(e) => set('number', e.target.value.replace(/\D/g, ''))} placeholder="1" /></Field>
        <Field label="de (total)" error={errors.total}><Input inputMode="numeric" value={value.total} onChange={(e) => set('total', e.target.value.replace(/\D/g, ''))} placeholder="42" /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Data de início" required error={errors.startDate}><Input type="date" value={value.startDate} onChange={(e) => set('startDate', e.target.value)} /></Field>
        <Field label="Data de término" required error={errors.endDate}><Input type="date" value={value.endDate} onChange={(e) => set('endDate', e.target.value)} /></Field>
      </div>
      <Field label="Observações gerais"><Textarea rows={3} value={value.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Metas e avisos desta semana…" /></Field>
    </div>
  );
}

export function validateWeek(d: WeekDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.name.trim()) e.name = 'Informe o nome da semana.';
  if (!isValidYmd(d.startDate)) e.startDate = 'Informe a data de início.';
  if (!isValidYmd(d.endDate)) e.endDate = 'Informe a data de término.';
  else if (isValidYmd(d.startDate) && d.endDate < d.startDate) e.endDate = 'O término deve ser igual ou posterior ao início.';
  return e;
}

export const weekPayload = (d: WeekDraft, extra: object = {}) => ({
  name: d.name.trim(), number: d.number ? Number(d.number) : null, total: d.total ? Number(d.total) : null, startDate: d.startDate, endDate: d.endDate, notes: d.notes, ...extra,
});

export function WeekDialog({ open, onClose, week }: { open: boolean; onClose: () => void; week: SWeekLite & { reflection: string } }) {
  const [d, setD] = React.useState<WeekDraft>({ name: '', number: '', total: '', startDate: '', endDate: '', notes: '' });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setD({ name: week.name, number: week.number ? String(week.number) : '', total: week.total ? String(week.total) : '', startDate: week.startDate, endDate: week.endDate, notes: week.notes }); setErrors({}); } }, [open, week]);
  const save = async () => {
    const e = validateWeek(d);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try { await api(`/api/schedule/weeks/${week.id}`, { method: 'PUT', body: weekPayload(d, { reflection: week.reflection }) }); toast.success('Semana atualizada.'); await refreshAll(); onClose(); } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Editar semana" description="As sessões e o progresso são preservados." footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} onClick={save}>Salvar</Button></>}>
      <WeekForm value={d} onChange={setD} errors={errors} />
    </Dialog>
  );
}

/* ============ Conteúdos da sessão (editor com arrastar e soltar) ============ */
type Row = { key: string; id?: string; title: string; teacher: string; notes: string; status: string; showNotes: boolean };
let uid = 0;
const newRow = (p: Partial<Row> = {}): Row => ({ key: `r${++uid}`, title: '', teacher: '', notes: '', status: 'PENDING', showNotes: false, ...p });

function ItemsEditor({ rows, setRows }: { rows: Row[]; setRows: React.Dispatch<React.SetStateAction<Row[]>> }) {
  const [drag, setDrag] = React.useState<number | null>(null);
  const [over, setOver] = React.useState<number | null>(null);
  const refs = React.useRef<Record<string, HTMLInputElement | null>>({});
  const focusKey = React.useRef<string | null>(null);
  React.useEffect(() => { if (focusKey.current) { refs.current[focusKey.current]?.focus(); focusKey.current = null; } });

  const patch = (key: string, p: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const insertAfter = (index: number, titles: string[]) => setRows((r) => {
    const add = titles.map((title) => newRow({ title }));
    focusKey.current = add[add.length - 1]?.key ?? null;
    return [...r.slice(0, index + 1), ...add, ...r.slice(index + 1)];
  });
  const drop = (to: number) => {
    if (drag === null || drag === to) return;
    setRows((r) => { const next = [...r]; const [m] = next.splice(drag, 1); next.splice(to, 0, m); return next; });
  };

  return (
    <div>
      <ul className="space-y-1.5">
        {rows.map((r, i) => (
          <li key={r.key} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragEnd={() => { setDrag(null); setOver(null); }} onDrop={() => { drop(i); setDrag(null); setOver(null); }}
            className={cn('rounded-lg border border-border bg-card p-1.5', over === i && drag !== null && drag !== i && 'border-primary bg-primary-soft/40', drag === i && 'opacity-50')}>
            <div className="flex items-center gap-1.5">
              <span className="cursor-grab text-muted" title="Arraste para reordenar"><GripVertical className="h-4 w-4" /></span>
              <input ref={(el) => { refs.current[r.key] = el; }} value={r.title} onChange={(e) => patch(r.key, { title: e.target.value })} aria-label={`Conteúdo ${i + 1}`} placeholder="Conteúdo (Enter adiciona outro)"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); insertAfter(i, ['']); } if (e.key === 'Backspace' && !r.title && rows.length > 1) { e.preventDefault(); setRows((x) => x.filter((y) => y.key !== r.key)); } }}
                onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/\r?\n/.test(t)) { e.preventDefault(); const lines = t.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•–·]|\d{1,3}[.)])\s+/, '').trim()).filter(Boolean); if (lines.length) { patch(r.key, { title: r.title ? r.title : lines[0] }); insertAfter(i, r.title ? lines : lines.slice(1)); } } }}
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-bg px-2 text-[13.5px] outline-none focus:border-primary/60" />
              <input value={r.teacher} onChange={(e) => patch(r.key, { teacher: e.target.value })} aria-label="Professor" placeholder="Professor" className="hidden h-8 w-28 rounded-md border border-border bg-bg px-2 text-[13px] outline-none focus:border-primary/60 sm:block" />
              <select value={r.status} onChange={(e) => patch(r.key, { status: e.target.value })} aria-label="Status" className="h-8 w-[108px] rounded-md border border-border bg-bg px-1 text-[12.5px]">
                {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
              <button type="button" onClick={() => patch(r.key, { showNotes: !r.showNotes })} aria-label="Observação do conteúdo" className={cn('rounded p-1 hover:bg-subtle', r.notes ? 'text-primary' : 'text-muted')}><MessageSquareText className="h-4 w-4" /></button>
              <button type="button" onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))} aria-label="Excluir conteúdo" className="rounded p-1 text-muted hover:bg-danger-soft hover:text-danger"><X className="h-4 w-4" /></button>
            </div>
            {(r.showNotes || false) && <input value={r.notes} onChange={(e) => patch(r.key, { notes: e.target.value })} placeholder="Observação deste conteúdo" className="mt-1.5 ml-6 h-8 w-[calc(100%-1.5rem)] rounded-md border border-border bg-bg px-2 text-[13px] outline-none focus:border-primary/60" />}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => { const r = newRow(); focusKey.current = r.key; setRows((x) => [...x, r]); }}><Plus className="h-3.5 w-3.5" /> Adicionar conteúdo</Button>
        <span className="self-center text-[12px] text-muted">Dica: cole uma lista com várias linhas para criar vários conteúdos de uma vez.</span>
      </div>
    </div>
  );
}

/* ============ Sessão ============ */
type SessionDraft = { date: string; startTime: string; endTime: string; subjectLabel: string; teacher: string; mainTopic: string; activityType: string; notes: string; isRecovery: boolean };

export function SessionDialog({ open, onClose, week, session, defaultDate }: { open: boolean; onClose: () => void; week: Pick<SWeekLite, 'id' | 'startDate' | 'endDate'>; session?: SSession | null; defaultDate?: string }) {
  const dates = React.useMemo(() => datesBetween(week.startDate, week.endDate, 21), [week.startDate, week.endDate]);
  const { data: subjects } = useSubjects();
  const [d, setD] = React.useState<SessionDraft>({ date: '', startTime: '07:00', endTime: '10:00', subjectLabel: '', teacher: '', mainTopic: '', activityType: 'CLASS', notes: '', isRecovery: false });
  const [rows, setRows] = React.useState<Row[]>([]);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setErrors({});
    if (session) {
      setD({ date: session.date, startTime: session.startTime, endTime: session.endTime, subjectLabel: session.subjectLabel, teacher: session.teacher, mainTopic: session.mainTopic, activityType: session.activityType, notes: session.notes, isRecovery: session.isRecovery });
      setRows(session.items.map((i) => newRow({ id: i.id, title: i.title, teacher: i.teacher, notes: i.notes, status: i.status, showNotes: !!i.notes })));
    } else {
      setD({ date: defaultDate && dates.includes(defaultDate) ? defaultDate : dates[0] ?? week.startDate, startTime: '07:00', endTime: '10:00', subjectLabel: '', teacher: '', mainTopic: '', activityType: 'CLASS', notes: '', isRecovery: false });
      setRows([]);
    }
  }, [open, session, defaultDate, dates, week.startDate]);

  const set = <K extends keyof SessionDraft>(k: K, v: SessionDraft[K]) => { setD((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };

  const save = async () => {
    const e: Record<string, string> = {};
    if (!d.subjectLabel.trim()) e.subjectLabel = 'Informe a matéria.';
    if (!d.startTime) e.startTime = 'Informe o início.';
    if (!d.endTime) e.endTime = 'Informe o término.';
    if (d.startTime && d.endTime && d.endTime <= d.startTime) e.endTime = 'O término deve ser depois do início.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const items = rows.filter((r) => r.title.trim()).map((r) => ({ ...(r.id ? { id: r.id } : {}), title: r.title.trim(), teacher: r.teacher.trim(), notes: r.notes.trim(), status: r.status }));
    const body = { ...d, subjectLabel: d.subjectLabel.trim(), items };
    setBusy(true);
    try {
      if (session) await api(`/api/schedule/sessions/${session.id}`, { method: 'PUT', body });
      else await api('/api/schedule/sessions', { body: { ...body, weekId: week.id } });
      toast.success(session ? 'Sessão atualizada.' : 'Sessão adicionada.');
      await refreshAll();
      onClose();
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  };

  const labels = React.useMemo(() => [...new Set([...(subjects?.map((s) => s.name) ?? []), 'Matemática', 'Física', 'Química', 'Biologia', 'História', 'Geografia', 'Filosofia/Sociologia', 'Gramática', 'Interpretação de texto', 'Literatura', 'Redação'])], [subjects]);

  return (
    <Dialog open={open} onClose={onClose} size="xl" title={session ? 'Editar sessão' : 'Nova sessão de estudo'} description="Os conteúdos já existentes mantêm o status ao serem editados."
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} onClick={save}>{session ? 'Salvar alterações' : 'Adicionar sessão'}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_110px_110px]">
          <Field label="Dia" required>
            <Select value={d.date} onChange={(e) => set('date', e.target.value)}>
              {dates.map((x) => <option key={x} value={x}>{dayName(x)} — {formatBRShort(x)}</option>)}
            </Select>
          </Field>
          <Field label="Início" required error={errors.startTime}><Input type="time" value={d.startTime} onChange={(e) => set('startTime', e.target.value)} /></Field>
          <Field label="Término" required error={errors.endTime}><Input type="time" value={d.endTime} onChange={(e) => set('endTime', e.target.value)} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Matéria" required error={errors.subjectLabel}>
            <Input list="schedule-subjects" value={d.subjectLabel} onChange={(e) => set('subjectLabel', e.target.value)} placeholder="Ex.: Matemática" autoFocus={!session} />
            <datalist id="schedule-subjects">{labels.map((l) => <option key={l} value={l} />)}</datalist>
          </Field>
          <Field label="Tipo de atividade"><Select value={d.activityType} onChange={(e) => set('activityType', e.target.value)}>{ACTIVITY_TYPES.map((t) => <option key={t} value={t}>{ACTIVITY_LABEL[t]}</option>)}</Select></Field>
          <Field label="Assunto principal"><Input value={d.mainTopic} onChange={(e) => set('mainTopic', e.target.value)} placeholder="Ex.: Conjuntos numéricos" /></Field>
          <Field label="Professor" hint="Opcional — pode ser informado por conteúdo."><Input value={d.teacher} onChange={(e) => set('teacher', e.target.value)} /></Field>
        </div>
        <Field label={`Conteúdos programados (${rows.filter((r) => r.title.trim()).length})`} hint="Sem limite. Arraste para reordenar. Sessões como redação ou simulado podem ficar sem conteúdos.">
          <ItemsEditor rows={rows} setRows={setRows} />
        </Field>
        <Field label="Observações da sessão"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        <label className="flex cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" className="accent-[var(--primary)]" checked={d.isRecovery} onChange={(e) => set('isRecovery', e.target.checked)} /> Sessão de recuperação (conteúdo que não consegui concluir antes)</label>
      </div>
    </Dialog>
  );
}

/* ============ Reprogramar / duplicar ============ */
export function MoveDialog({ open, onClose, session, mode, weeks }: { open: boolean; onClose: () => void; session: SSession | null; mode: 'move' | 'duplicate'; weeks: SWeekLite[] }) {
  const [weekId, setWeekId] = React.useState('');
  const [date, setDate] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open && session) { setWeekId(session.weekId); setDate(session.date); } }, [open, session]);
  const w = weeks.find((x) => x.id === weekId);
  const dates = w ? datesBetween(w.startDate, w.endDate, 21) : [];
  React.useEffect(() => { if (w && !dates.includes(date)) setDate(dates[0] ?? ''); }, [weekId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!session) return null;
  const pending = session.items.filter((i) => i.status !== 'DONE').length;
  const submit = async () => {
    setBusy(true);
    try {
      await api(`/api/schedule/sessions/${session.id}/${mode === 'move' ? 'move' : 'duplicate'}`, { body: { weekId, date } });
      toast.success(mode === 'move' ? 'Pendências reprogramadas como sessão de recuperação.' : 'Sessão duplicada como recuperação.');
      await refreshAll();
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={mode === 'move' ? 'Reprogramar pendências' : 'Duplicar para outra data'}
      description={`${session.subjectLabel} · ${session.startTime}–${session.endTime}`}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} disabled={!weekId || !date} onClick={submit}>{mode === 'move' ? 'Reprogramar' : 'Duplicar'}</Button></>}>
      <div className="space-y-3">
        <p className="text-[13px] text-muted">
          {mode === 'move'
            ? `Cria uma sessão de recuperação com os ${pending || 'conteúdos'} ${pending ? 'conteúdos pendentes' : ''}. A sessão original continua no histórico, intacta.`
            : 'Cria uma cópia (todos os conteúdos como pendentes) marcada como recuperação. A original não muda.'}
        </p>
        <Field label="Semana"><Select value={weekId} onChange={(e) => setWeekId(e.target.value)}>{weeks.map((x) => <option key={x.id} value={x.id}>{weekTitle(x)} — {weekRange(x)}</option>)}</Select></Field>
        <Field label="Dia"><Select value={date} onChange={(e) => setDate(e.target.value)}>{dates.map((x) => <option key={x} value={x}>{dayName(x)} — {formatBRShort(x)}</option>)}</Select></Field>
        <p className="text-[12px] text-muted">Precisa de uma semana que ainda não existe? Cadastre-a primeiro em “Nova semana”.</p>
      </div>
    </Dialog>
  );
}
