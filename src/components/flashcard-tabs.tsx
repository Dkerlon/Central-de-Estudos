'use client';
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BookCheck, Brain, CalendarCheck, Clock, FileDown, Flame, Hourglass, Layers, Pencil, Play, Plus, Search, Sparkles, Target, Trash2, X } from 'lucide-react';
import { api, qsOf, refreshAll, useApi } from '@/lib/api';
import { formatBR, formatBRShort, relativeDay, todayLocal } from '@/lib/dates';
import { pctText, cn } from '@/lib/utils';
import { CATEGORY_NAME, LEVEL_LABEL, RATING_META, type FcCategory, type FcDeck, type FcHistoryItem, type FcStats, type Flashcard } from '@/lib/flashcards';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Field, Input, Select, Skeleton, Stat, Textarea, useConfirm } from './ui';
import { ChartCard, chartTheme } from './charts';
import { SubjectTopicSelect, useSubjects } from './pickers';
import { BackExtras, CategoryBadge, FcText, SourceBadge, StageBadge, useDecks } from './flashcard-bits';

const { C, tipStyle, axis } = chartTheme;
type Rating = 1 | 2 | 3 | 4;

/* ------------------------------ Aba: Cartões ------------------------------ */

const STATUS = [{ v: '', l: 'Todos os status' }, { v: 'pending', l: 'Pendentes de revisão' }, { v: 'due', l: 'Vencidos' }, { v: 'new', l: 'Novos' }, { v: 'learning', l: 'Em aprendizagem' }, { v: 'mastered', l: 'Dominados' }, { v: 'hard', l: 'Mais difíceis' }];

export function CardsTab({ initial, onEdit, onNew }: { initial?: Partial<{ category: string; status: string; deckId: string; lessonId: string }>; onEdit: (c: Flashcard) => void; onNew: () => void }) {
  const confirm = useConfirm();
  const [f, setF] = React.useState({ q: '', category: initial?.category ?? '', subjectId: '', deckId: initial?.deckId ?? '', lessonId: initial?.lessonId ?? '', tag: '', status: initial?.status ?? '', from: '', to: '' });
  const [dq, setDq] = React.useState('');
  const [limit, setLimit] = React.useState(40);
  const [open, setOpen] = React.useState<string | null>(null);
  React.useEffect(() => { const t = setTimeout(() => setDq(f.q), 250); return () => clearTimeout(t); }, [f.q]);
  const { data: subjects } = useSubjects();
  const { data: decks } = useDecks();
  const { data: tags } = useApi<{ id: string; name: string }[]>('/api/tags');
  const { data: lessons } = useApi<{ id: string; title: string }[]>('/api/lessons');
  const key = `/api/flashcards${qsOf({ ...f, q: dq, limit })}`;
  const { data, error, isLoading, mutate } = useApi<{ total: number; items: Flashcard[] }>(key);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setLimit(40); setF((p) => ({ ...p, [k]: e.target.value })); };
  const filtered = Object.entries(f).some(([k, v]) => k !== 'q' && v) || !!dq;

  const remove = async (c: Flashcard) => {
    if (!(await confirm({ title: 'Excluir este cartão?', description: c.reps ? `O cartão e seu histórico de ${c.reps} revisão(ões) serão apagados definitivamente.` : 'Esta ação não pode ser desfeita.', confirmLabel: 'Excluir', danger: true }))) return;
    try { await api(`/api/flashcards/${c.id}`, { method: 'DELETE' }); toast.success('Cartão excluído.'); await mutate(); void refreshAll(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <>
      <div className="mb-3 space-y-2">
        <div className="relative"><Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" /><Input value={f.q} onChange={set('q')} placeholder="Pesquisar na frente e no verso…" className="pl-9" aria-label="Pesquisar cartões" />{f.q && <button onClick={() => setF((p) => ({ ...p, q: '' }))} aria-label="Limpar" className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted hover:bg-subtle"><X className="h-3.5 w-3.5" /></button>}</div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
          <Select value={f.category} onChange={set('category')} aria-label="Categoria"><option value="">Categorias</option><option value="VOCAB">{CATEGORY_NAME.VOCAB}</option><option value="THEORY">{CATEGORY_NAME.THEORY}</option></Select>
          <Select value={f.subjectId} onChange={set('subjectId')} aria-label="Matéria"><option value="">Matérias</option>{subjects?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Select value={f.deckId} onChange={set('deckId')} aria-label="Baralho"><option value="">Baralhos</option>{decks?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
          <Select value={f.lessonId} onChange={set('lessonId')} aria-label="Aula"><option value="">Aulas</option>{lessons?.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</Select>
          <Select value={f.tag} onChange={set('tag')} aria-label="Etiqueta"><option value="">Etiquetas</option>{tags?.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}</Select>
          <Select value={f.status} onChange={set('status')} aria-label="Status">{STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</Select>
          <Input type="date" value={f.from} onChange={set('from')} aria-label="Criados a partir de" title="Criados a partir de" />
          <Input type="date" value={f.to} onChange={set('to')} aria-label="Criados até" title="Criados até" />
        </div>
        {filtered && <button className="text-[12.5px] text-primary hover:underline" onClick={() => setF({ q: '', category: '', subjectId: '', deckId: '', lessonId: '', tag: '', status: '', from: '', to: '' })}>Limpar filtros</button>}
      </div>
      {error ? <ErrorState message={error.message} onRetry={() => mutate()} />
        : isLoading && !data ? <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
        : !data?.items.length ? (filtered ? <EmptyState icon={Search} title="Nada encontrado" description="Nenhum cartão corresponde à busca ou aos filtros." /> : <EmptyState icon={Layers} title="Nenhum cartão ainda" description="Cadastre cartões manualmente ou gere-os com o Claude a partir das suas aulas." action={<Button variant="primary" onClick={onNew}><Plus className="h-4 w-4" /> Novo cartão</Button>} />)
        : (
          <>
            <p className="mb-2 text-[12.5px] text-muted">{data.total} cartão(ões)</p>
            <ul className="space-y-2">
              {data.items.map((c) => {
                const expanded = open === c.id;
                const today = todayLocal();
                return (
                  <li key={c.id}>
                    <Card className="p-0">
                      <div className="flex items-start gap-2 p-3.5">
                        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(expanded ? null : c.id)} aria-expanded={expanded}>
                          <div className="flex flex-wrap items-center gap-1.5"><CategoryBadge category={c.category} /><StageBadge stage={c.stage} />{(c.pending || c.isNew) && <Badge tone="primary">Pendente</Badge>}{c.hard && <Badge tone="danger">Difícil</Badge>}<SourceBadge source={c.source} />{c.subject && <span className="text-[12px] text-muted">{c.subject.name}</span>}</div>
                          <div className={cn('mt-1 text-[15px] font-semibold', !expanded && 'line-clamp-2')}><FcText text={c.front} /></div>
                          {!expanded && <p className="mt-0.5 line-clamp-1 text-[13.5px] text-muted">{c.back.replace(/!\[[^\]]*\]\([^)]*\)/g, '[imagem]')}</p>}
                        </button>
                        <div className="hidden shrink-0 text-right text-[12px] text-muted sm:block">{c.isNew ? 'Aguardando 1ª revisão' : c.dueDate ? <>Próxima: <span className="font-medium text-fg">{c.pending ? 'agora' : relativeDay(c.dueDate, today)}</span></> : null}</div>
                        <div className="flex shrink-0 gap-0.5">
                          <Button size="icon" variant="ghost" onClick={() => onEdit(c)} aria-label="Editar cartão"><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" onClick={() => remove(c)} aria-label="Excluir cartão" className="text-danger hover:bg-danger-soft"><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </div>
                      {expanded && <Detail c={c} />}
                    </Card>
                  </li>
                );
              })}
            </ul>
            {data.total > data.items.length && <div className="mt-3 text-center"><Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + 40)}>Mostrar mais ({data.total - data.items.length})</Button></div>}
          </>
        )}
    </>
  );
}

function Detail({ c }: { c: Flashcard }) {
  const { data } = useApi<{ total: number; items: FcHistoryItem[] }>(`/api/flashcards/history${qsOf({ cardId: c.id, limit: 8 })}`);
  return (
    <div className="anim-fade space-y-3 border-t border-border bg-subtle/40 p-3.5 text-[13.5px]">
      <div className="rounded-xl bg-card p-3"><FcText text={c.back} /></div>
      <BackExtras c={c} />
      <div className="flex flex-wrap gap-1.5 text-[12px]">
        {c.lesson && <Link href={`/aulas/${c.lesson.id}`}><Badge tone="primary">Aula: {c.lesson.title}</Badge></Link>}
        {c.topic && <Badge>{c.topic.name}{c.subtopic ? ` › ${c.subtopic.name}` : ''}</Badge>}
        {c.deck && <Badge>Baralho: {c.deck.name}</Badge>}
        {c.level && <Badge>Dificuldade: {LEVEL_LABEL[c.level]}</Badge>}
        {c.tags.map((t) => <Badge key={t}>#{t}</Badge>)}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
        <span>{c.reps} revisões</span><span>{c.lapses} esquecimentos</span><span>{c.easyCount} fáceis</span><span>criado em {formatBR(c.createdAt.slice(0, 10))}</span>
        {c.lastReviewDate && <span>última: {formatBR(c.lastReviewDate)}</span>}{c.dueDate && !c.isNew && <span>próxima: {formatBR(c.dueDate)}</span>}{!c.isNew && <span>estabilidade {c.stability.toFixed(1)} d · dificuldade {c.difficulty.toFixed(1)}/10</span>}
      </div>
      {!!data?.items.length && <div className="flex flex-wrap gap-1.5">{data.items.map((h) => <span key={h.id} title={new Date(h.reviewedAt).toLocaleString('pt-BR')} className={cn('rounded-md px-1.5 py-0.5 text-[11.5px] font-medium', RATING_META[h.rating as Rating].chip)}>{formatBRShort(h.reviewedOn)} · {RATING_META[h.rating as Rating].label}</span>)}</div>}
    </div>
  );
}

/* ------------------------------ Aba: Baralhos ------------------------------ */

export function DecksTab() {
  const confirm = useConfirm();
  const { data, error, mutate } = useApi<FcDeck[]>('/api/flashcards/decks');
  const [edit, setEdit] = React.useState<Partial<FcDeck> | null>(null);
  const remove = async (d: FcDeck) => {
    if (!(await confirm({ title: `Excluir o baralho “${d.name}”?`, description: `Os ${d.total} cartão(ões) NÃO serão excluídos: só deixam de pertencer ao baralho.`, confirmLabel: 'Excluir baralho', danger: true }))) return;
    try { await api(`/api/flashcards/decks/${d.id}`, { method: 'DELETE' }); toast.success('Baralho excluído. Os cartões foram mantidos.'); await mutate(); void refreshAll(); } catch (e) { toast.error((e as Error).message); }
  };
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3"><p className="text-[13.5px] text-muted">Baralhos agrupam cartões — por exemplo “Biologia — Citologia” ou “Linguagens — Vocabulário ENEM”.</p><Button variant="primary" onClick={() => setEdit({})}><Plus className="h-4 w-4" /> Novo baralho</Button></div>
      {!data ? <Skeleton className="h-32" /> : !data.length ? <EmptyState icon={Layers} title="Nenhum baralho" description="Crie um baralho para organizar seus cartões por tema." action={<Button variant="primary" onClick={() => setEdit({})}><Plus className="h-4 w-4" /> Criar baralho</Button>} /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((d) => (
            <Card key={d.id} className="flex flex-col gap-3 p-4" style={{ borderTop: `3px solid ${d.color}` }}>
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-[15px] font-semibold">{d.name}</h3>{d.subject && <div className="text-[12px] text-muted">{d.subject.name}</div>}{d.description && <p className="mt-1 line-clamp-2 text-[12.5px] text-muted">{d.description}</p>}</div>
                <div className="flex shrink-0"><Button size="icon" variant="ghost" aria-label="Editar baralho" onClick={() => setEdit(d)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label="Excluir baralho" className="text-danger hover:bg-danger-soft" onClick={() => remove(d)}><Trash2 className="h-4 w-4" /></Button></div></div>
              <div className="flex gap-4 text-[12.5px] text-muted"><span><b className="text-fg">{d.total}</b> cartões</span><span><b className="text-fg">{d.pending}</b> pendentes</span><span><b className="text-fg">{d.mastered}</b> dominados</span></div>
              <div className="mt-auto flex gap-2"><Link href={`/flashcards/revisar?deck=${d.id}`} className="flex-1"><Button variant="primary" size="sm" className="w-full" disabled={!d.pending}><Play className="h-3.5 w-3.5" /> Revisar</Button></Link><Link href={`/flashcards?tab=cards&deck=${d.id}`}><Button variant="outline" size="sm">Ver cartões</Button></Link></div>
            </Card>
          ))}
        </div>
      )}
      <DeckDialog value={edit} onClose={() => setEdit(null)} onSaved={() => { void mutate(); void refreshAll(); }} />
    </>
  );
}

function DeckDialog({ value, onClose, onSaved }: { value: Partial<FcDeck> | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = React.useState({ name: '', description: '', color: '#6366f1', subjectId: null as string | null, topicId: null as string | null, lessonId: '' });
  const [busy, setBusy] = React.useState(false);
  const { data: lessons } = useApi<{ id: string; title: string; subjectId: string | null }[]>(value ? '/api/lessons' : null);
  React.useEffect(() => { if (value) setF({ name: value.name ?? '', description: value.description ?? '', color: value.color ?? '#6366f1', subjectId: value.subjectId ?? null, topicId: value.topicId ?? null, lessonId: value.lessonId ?? '' }); }, [value]);
  const save = async () => {
    if (!f.name.trim()) { toast.error('Informe o nome do baralho.'); return; }
    setBusy(true);
    try {
      const body = { ...f, lessonId: f.lessonId || null };
      if (value?.id) await api(`/api/flashcards/decks/${value.id}`, { method: 'PUT', body }); else await api('/api/flashcards/decks', { body });
      toast.success('Baralho salvo.'); onSaved(); onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={!!value} onClose={onClose} title={value?.id ? 'Editar baralho' : 'Novo baralho'} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} onClick={save}>Salvar</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_90px]"><Field label="Nome" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex.: Biologia — Citologia" maxLength={120} autoFocus /></Field><Field label="Cor"><Input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} className="h-9 p-1" /></Field></div>
        <Field label="Descrição (opcional)"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={2} /></Field>
        <SubjectTopicSelect subjectId={f.subjectId} topicId={f.topicId} onChange={(v) => setF({ ...f, subjectId: v.subjectId, topicId: v.topicId })} />
        <Field label="Aula associada (opcional)"><Select value={f.lessonId} onChange={(e) => setF({ ...f, lessonId: e.target.value })}><option value="">Nenhuma</option>{(lessons ?? []).filter((l) => !f.subjectId || l.subjectId === f.subjectId).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</Select></Field>
      </div>
    </Dialog>
  );
}

/* ------------------------------ Aba: Estatísticas ------------------------------ */

export function StatsTab() {
  const { data: s, error, mutate } = useApi<FcStats>('/api/flashcards/stats');
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (!s) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>;
  if (!s.total) return <EmptyState icon={Layers} title="Sem dados ainda" description="Cadastre cartões e faça sua primeira revisão para ver as estatísticas." />;
  const daily = s.daily.map((d) => ({ ...d, label: formatBRShort(d.date) }));
  const weekly = s.weekly.map((w) => ({ ...w, label: formatBRShort(w.week), rate: w.accuracy === null ? null : Math.round(w.accuracy * 100) }));
  const subj = s.bySubject.filter((x) => x.reviews > 0).map((x) => ({ name: x.name, acerto: Math.round((x.accuracy ?? 0) * 100), revisoes: x.reviews }));
  const cats = s.byCategory.map((x) => ({ name: CATEGORY_NAME[x.category], acerto: x.accuracy === null ? 0 : Math.round(x.accuracy * 100), revisoes: x.reviews }));
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total de cartões" value={s.total} icon={Layers} hint={`${s.vocab} vocabulário · ${s.theory} teóricos`} />
        <Stat label="Cartões revisados" value={s.reviewedCards} icon={CalendarCheck} tone="success" hint={`${s.reviewsToday} revisões hoje`} />
        <Stat label="Vencidos agora" value={s.due} icon={Hourglass} tone={s.due ? 'primary' : undefined} hint={s.overdue ? `${s.overdue} atrasado(s)` : 'nenhum atrasado'} />
        <Stat label="Novos" value={s.new} icon={Sparkles} />
        <Stat label="Em aprendizagem" value={s.learning} icon={Brain} tone="warn" />
        <Stat label="Dominados" value={s.mastered} icon={BookCheck} tone="success" hint="≥ 21 dias de intervalo e 3+ revisões" />
        <Stat label="Dificuldade recorrente" value={s.hard} icon={Flame} tone={s.hard ? 'danger' : undefined} hint="2+ esquecimentos ou dificuldade alta" />
        <Stat label="Taxa de lembrança (30 d)" value={pctText(s.accuracy)} icon={Target} hint={s.reviews30 ? `${pctText(s.goodRate)} Bom ou Fácil · ${s.minutes30} min` : 'sem revisões ainda'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Revisões por dia" subtitle="Últimos 30 dias, por avaliação" empty={!s.reviews30} emptyText="Nenhuma revisão nos últimos 30 dias.">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={daily} margin={{ left: -20, right: 4, top: 6 }}><CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} /><XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={22} /><YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} /><Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} />
            {([1, 2, 3, 4] as Rating[]).map((r) => <Bar key={r} dataKey={`r${r}`} name={RATING_META[r].label} stackId="a" fill={RATING_META[r].bar} radius={r === 4 ? [3, 3, 0, 0] : undefined} />)}</BarChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Evolução do total de revisões" subtitle="Acumulado de revisões feitas" empty={!s.reviews30} emptyText="Sem revisões no período.">
          <ResponsiveContainer width="100%" height="100%"><AreaChart data={daily} margin={{ left: -20, right: 4, top: 6 }}><CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} /><XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={22} /><YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} /><Tooltip contentStyle={tipStyle} /><Area type="monotone" dataKey="cumulative" name="Acumulado" stroke={C.primary} fill={C.primary} fillOpacity={0.15} /></AreaChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Evolução das avaliações" subtitle="% de cartões lembrados (≠ Novamente), por semana" empty={!weekly.some((w) => w.rate !== null)} emptyText="Sem revisões nas últimas 12 semanas.">
          <ResponsiveContainer width="100%" height="100%"><LineChart data={weekly} margin={{ left: -20, right: 8, top: 6 }}><CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} /><XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} /><YAxis domain={[0, 100]} tick={axis} axisLine={false} tickLine={false} unit="%" /><Tooltip contentStyle={tipStyle} /><Line type="monotone" dataKey="rate" name="Lembrados (%)" stroke={C.primary} strokeWidth={2} connectNulls dot={{ r: 3 }} /></LineChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Tempo dedicado" subtitle="Minutos de revisão por dia" empty={!s.minutes30} emptyText="Sem tempo registrado ainda.">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={daily} margin={{ left: -20, right: 4, top: 6 }}><CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} /><XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={22} /><YAxis tick={axis} axisLine={false} tickLine={false} /><Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} /><Bar dataKey="minutes" name="Minutos" fill={C.primary} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Desempenho por matéria" subtitle="% lembrados nas últimas 12 semanas" empty={!subj.length} emptyText="Revise cartões com matéria definida para ver o comparativo.">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={subj} layout="vertical" margin={{ left: 10, right: 16, top: 6 }}><CartesianGrid strokeDasharray="3 3" stroke={C.grid} horizontal={false} /><XAxis type="number" domain={[0, 100]} tick={axis} axisLine={false} tickLine={false} unit="%" /><YAxis type="category" dataKey="name" width={96} tick={axis} axisLine={false} tickLine={false} /><Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} /><Bar dataKey="acerto" name="Lembrados (%)" fill={C.primary} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Desempenho por categoria" subtitle="Vocabulário × conhecimentos teóricos" empty={!cats.some((c) => c.revisoes)} emptyText="Sem revisões por categoria ainda.">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={cats} margin={{ left: -20, right: 4, top: 6 }}><CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} /><XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} /><YAxis domain={[0, 100]} tick={axis} axisLine={false} tickLine={false} unit="%" /><Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} /><Bar dataKey="acerto" name="Lembrados (%)" fill={C.primary} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
        </ChartCard>
      </div>
      <Card className="p-4">
        <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold"><Flame className="h-4 w-4 text-danger" /> Assuntos com maior dificuldade de memorização</h3>
        {!s.hardTopics.length ? <p className="py-3 text-[13px] text-muted">Nenhum assunto com esquecimentos recorrentes. Continue assim!</p> : (
          <ul className="divide-y divide-border">{s.hardTopics.map((t) => <li key={`${t.subject}${t.name}`} className="flex items-center gap-3 py-2"><div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-medium">{t.name}</div><div className="text-[12px] text-muted">{t.subject ? `${t.subject} · ` : ''}{t.cards} cartão(ões)</div></div><Badge tone="danger">{t.lapses} esquecimento(s)</Badge><Badge tone={t.accuracy === null ? 'neutral' : t.accuracy >= 0.8 ? 'success' : 'warn'}>{pctText(t.accuracy)}</Badge></li>)}</ul>
        )}
      </Card>
    </div>
  );
}

/* ------------------------------ Aba: Histórico ------------------------------ */

export function HistoryTab() {
  const [limit, setLimit] = React.useState(50);
  const { data, error, isLoading, mutate } = useApi<{ total: number; items: FcHistoryItem[] }>(`/api/flashcards/history${qsOf({ limit })}`);
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (isLoading && !data) return <Skeleton className="h-64" />;
  if (!data?.items.length) return <EmptyState icon={Clock} title="Sem revisões ainda" description="O histórico de cada avaliação aparece aqui depois da primeira sessão." />;
  const nextText = (h: FcHistoryItem) => (h.scheduledDays > 0 ? `${h.scheduledDays} ${h.scheduledDays === 1 ? 'dia' : 'dias'}` : `${h.scheduledMinutes} min`);
  return (
    <Card className="overflow-hidden p-0">
      <ul className="divide-y divide-border">
        {data.items.map((h) => (
          <li key={h.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className={cn('w-[84px] shrink-0 rounded-md px-2 py-0.5 text-center text-[12px] font-semibold', RATING_META[h.rating as Rating].chip)}>{RATING_META[h.rating as Rating].label}</span>
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{h.card.front.replace(/\$/g, '')}</span>
            <span className="hidden text-[12px] text-muted sm:block">volta em {nextText(h)}</span>
            <span className="shrink-0 text-[12px] text-muted tabular-nums">{new Date(h.reviewedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
          </li>
        ))}
      </ul>
      {data.total > data.items.length && <div className="border-t border-border p-3 text-center"><Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + 50)}>Mostrar mais ({data.total - data.items.length})</Button></div>}
    </Card>
  );
}

/* ------------------------- Configurar sessão de estudo ------------------------- */

export function SessionDialog({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: { category?: string } }) {
  const [f, setF] = React.useState({ mode: 'all', category: '', subjectId: '', deckId: '', limit: 20 });
  const { data: subjects } = useSubjects();
  const { data: decks } = useDecks();
  React.useEffect(() => { if (open) setF((p) => ({ ...p, category: initial?.category ?? '' })); }, [open, initial?.category]);
  const go = () => { window.location.href = `/flashcards/revisar${qsOf({ mode: f.mode, cat: f.category, subject: f.subjectId, deck: f.deckId, limit: f.limit })}`; };
  return (
    <Dialog open={open} onClose={onClose} title="Configurar sessão de estudo" description="Escolha o que revisar. Cartões vencidos sempre vêm antes dos novos." footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={go}><Play className="h-4 w-4" /> Iniciar sessão</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="O que revisar"><Select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="all">Vencidos + novos</option><option value="due">Somente vencidos</option><option value="new">Somente novos</option><option value="hard">Cartões difíceis</option></Select></Field>
        <Field label="Categoria"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">Todas</option><option value="VOCAB">Somente vocabulário</option><option value="THEORY">Somente conhecimentos teóricos</option></Select></Field>
        <Field label="Matéria"><Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })}><option value="">Todas</option>{subjects?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label="Baralho"><Select value={f.deckId} onChange={(e) => setF({ ...f, deckId: e.target.value })}><option value="">Todos</option>{decks?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Cartões por sessão"><div className="flex flex-wrap gap-1.5">{[5, 10, 20, 30, 50, 100].map((n) => <button key={n} type="button" onClick={() => setF({ ...f, limit: n })} className={cn('h-9 min-w-10 rounded-lg border px-3 text-[13.5px] font-medium', f.limit === n ? 'border-primary bg-primary-soft text-primary' : 'border-border hover:bg-subtle')}>{n}</button>)}</div></Field>
      </div>
    </Dialog>
  );
}

/* ------------------------------ Importar / exportar ------------------------------ */

type ImportRes = { dryRun: boolean; total: number; created: number; decksCreated: number; duplicates: { front: string; reason: string }[]; invalid: { line: number; reason: string }[]; warnings: string[] };

export function ImportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [format, setFormat] = React.useState<'json' | 'csv' | 'lines'>('lines');
  const [content, setContent] = React.useState('');
  const [category, setCategory] = React.useState<FcCategory>('VOCAB');
  const [res, setRes] = React.useState<ImportRes | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setContent(''); setRes(null); } }, [open]);
  const onFile = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    setContent(text);
    setRes(null);
    setFormat(file.name.toLowerCase().endsWith('.json') ? 'json' : file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'lines');
  };
  const run = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const r = await api<ImportRes>('/api/flashcards/import', { body: { format, content, category, dryRun } });
      setRes(r);
      if (!dryRun) { toast.success(`${r.created} cartão(ões) importado(s).`); void refreshAll(); onDone(); }
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} size="lg" title="Importar cartões" description="Importe um arquivo JSON/CSV exportado pelo app ou cole uma lista de vocabulário. Cartões repetidos são detectados e ignorados."
      footer={<><Button variant="ghost" onClick={onClose}>Fechar</Button><Button variant="outline" loading={busy} disabled={!content.trim()} onClick={() => run(true)}>Verificar duplicados</Button><Button variant="primary" loading={busy} disabled={!content.trim()} onClick={() => run(false)}>Importar</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Formato"><Select value={format} onChange={(e) => { setFormat(e.target.value as typeof format); setRes(null); }}><option value="lines">Vocabulário em lote (uma palavra por linha)</option><option value="csv">CSV</option><option value="json">JSON</option></Select></Field>
          <Field label="Categoria padrão"><Select value={category} onChange={(e) => setCategory(e.target.value as FcCategory)}><option value="VOCAB">Vocabulário</option><option value="THEORY">Conhecimentos teóricos</option></Select></Field>
        </div>
        <Field label="Arquivo (opcional)"><Input type="file" accept=".json,.csv,.txt,text/*,application/json" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} /></Field>
        <Field label="Conteúdo" hint={format === 'lines' ? 'Formato: palavra ; significado ; frase (também vale “|” ou “ - ” como separador).' : format === 'csv' ? 'Colunas mínimas: front, back (aceita também frente, verso, categoria, materia, assunto, aula, baralho, etiquetas…).' : 'Lista de cartões ou o arquivo exportado pelo app.'}>
          <Textarea value={content} onChange={(e) => { setContent(e.target.value); setRes(null); }} rows={8} className="font-mono text-[12.5px]" placeholder={format === 'lines' ? 'brandura ; suavidade, delicadeza ; O personagem respondeu com brandura.\nsubjacente ; que está por baixo, implícito' : ''} />
        </Field>
        {res && (
          <div className="space-y-2 rounded-xl border border-border bg-subtle/50 p-3 text-[13.5px]">
            <div><b>{res.dryRun ? 'Verificação' : 'Resultado'}:</b> {res.total} linha(s) · <span className="text-success">{res.created} {res.dryRun ? 'serão importados' : 'importados'}</span> · <span className="text-warn">{res.duplicates.length} duplicado(s)</span> · <span className="text-danger">{res.invalid.length} inválido(s)</span>{res.decksCreated > 0 && ` · ${res.decksCreated} baralho(s) ${res.dryRun ? 'a criar' : 'criado(s)'}`}</div>
            {res.duplicates.slice(0, 5).map((d) => <div key={d.front} className="text-[12.5px] text-muted">• “{d.front.slice(0, 50)}” — {d.reason}</div>)}
            {res.invalid.slice(0, 5).map((d) => <div key={d.line} className="text-[12.5px] text-danger">• linha {d.line}: {d.reason}</div>)}
            {res.warnings.map((w) => <div key={w} className="text-[12.5px] text-muted">{w}</div>)}
          </div>
        )}
      </div>
    </Dialog>
  );
}

export function ExportButtons() {
  return (
    <>
      <a href="/api/flashcards/export?format=json" download><Button variant="outline" size="sm"><FileDown className="h-4 w-4" /> Exportar JSON</Button></a>
      <a href="/api/flashcards/export?format=csv" download><Button variant="outline" size="sm"><FileDown className="h-4 w-4" /> Exportar CSV</Button></a>
    </>
  );
}
