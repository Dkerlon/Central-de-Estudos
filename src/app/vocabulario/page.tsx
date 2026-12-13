'use client';
import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BookCheck, Brain, CalendarCheck, Hourglass, Languages, Layers, Pencil, Play, Plus, Search, Sparkles, Target, Trash2, X } from 'lucide-react';
import { api, qsOf, refreshAll, useApi } from '@/lib/api';
import { formatBR, formatBRShort, relativeDay } from '@/lib/dates';
import { pctText, cn } from '@/lib/utils';
import { CATEGORY_LABEL, RATING_META, type VocabCard, type VocabHistoryItem, type VocabStats } from '@/lib/vocab';
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Segmented, Skeleton, Stat, useConfirm } from '@/components/ui';
import { ChartCard, chartTheme } from '@/components/charts';
import { VocabDialog } from '@/components/vocab-form';

type Tab = 'overview' | 'cards' | 'history';
const { C, tipStyle, axis } = chartTheme;

export default function VocabularyPage() {
  return <React.Suspense fallback={<Skeleton className="h-96" />}><Inner /></React.Suspense>;
}

function Inner() {
  const sp = useSearchParams();
  const [tab, setTab] = React.useState<Tab>('overview');
  const [dialog, setDialog] = React.useState<{ open: boolean; editing: VocabCard | null }>({ open: sp.get('novo') === '1', editing: null });
  const { data: stats, error, mutate } = useApi<VocabStats>('/api/vocab/stats');
  const pending = stats?.pending ?? 0;

  return (
    <>
      <PageHeader
        title="Revisão de Vocabulário"
        subtitle="Flashcards com repetição espaçada: o app decide quando cada palavra volta."
        actions={<>
          <Button variant="outline" onClick={() => setDialog({ open: true, editing: null })}><Plus className="h-4 w-4" /> Novo card</Button>
          <Link href="/vocabulario/revisar"><Button variant="primary" disabled={!pending}><Play className="h-4 w-4" /> Revisar{pending ? ` (${pending})` : ''}</Button></Link>
        </>}
      />
      <div className="mb-5 overflow-x-auto"><Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Visão geral' }, { value: 'cards', label: 'Cards' }, { value: 'history', label: 'Histórico' }]} /></div>
      {error ? <ErrorState message={error.message} onRetry={() => mutate()} />
        : tab === 'overview' ? <Overview stats={stats} onNew={() => setDialog({ open: true, editing: null })} />
        : tab === 'cards' ? <Cards onEdit={(c) => setDialog({ open: true, editing: c })} onNew={() => setDialog({ open: true, editing: null })} />
        : <History />}
      <VocabDialog open={dialog.open} editing={dialog.editing} onClose={() => setDialog({ open: false, editing: null })} />
    </>
  );
}

/* ---------------- Visão geral ---------------- */
function Overview({ stats, onNew }: { stats?: VocabStats; onNew: () => void }) {
  if (!stats) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  if (stats.total === 0) return <EmptyState icon={Languages} title="Nenhuma palavra cadastrada" description="Cadastre palavras e expressões que encontrar nos estudos. O app agenda sozinho as revisões." action={<Button variant="primary" onClick={onNew}><Plus className="h-4 w-4" /> Cadastrar primeiro card</Button>} />;
  const daily = stats.daily.map((d) => ({ ...d, label: formatBRShort(d.date) }));
  const fc = stats.forecast.map((d) => ({ ...d, label: formatBRShort(d.date) }));
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total de palavras" value={stats.total} icon={Layers} />
        <Stat label="Pendentes agora" value={stats.pending} icon={Hourglass} tone={stats.pending ? 'primary' : undefined} hint={stats.pendingNew ? `inclui ${stats.pendingNew} novo(s)` : 'tudo em dia'} />
        <Stat label="Revisões hoje" value={stats.reviewsToday} icon={CalendarCheck} tone="success" />
        <Stat label="Taxa de acerto (30 dias)" value={pctText(stats.accuracy)} icon={Target} hint={stats.goodRate === null ? 'sem revisões ainda' : `${pctText(stats.goodRate)} Bom ou Fácil`} />
        <Stat label="Novos" value={stats.new} icon={Sparkles} />
        <Stat label="Em aprendizagem" value={stats.learning} icon={Brain} tone="warn" />
        <Stat label="Consolidados" value={stats.mastered} icon={BookCheck} tone="success" hint="intervalo ≥ 21 dias" />
        <Card className="flex flex-col justify-center p-4"><div className="mb-1.5 text-[12.5px] font-medium text-muted">Distribuição</div><DistBar s={stats} /></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Revisões por dia" subtitle="Últimos 30 dias, por avaliação" empty={!stats.reviews30} emptyText={<>Nenhuma revisão ainda.<br />Faça sua primeira sessão para ver o gráfico.</>}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={daily} margin={{ left: -20, right: 4, top: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} />
              <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={22} />
              <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} />
              <Bar dataKey="r1" name="Difícil" stackId="a" fill={RATING_META[1].bar} />
              <Bar dataKey="r2" name="Médio" stackId="a" fill={RATING_META[2].bar} />
              <Bar dataKey="r3" name="Bom" stackId="a" fill={RATING_META[3].bar} />
              <Bar dataKey="r4" name="Fácil" stackId="a" fill={RATING_META[4].bar} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Próximas revisões" subtitle="Cards de longo prazo que vencem nos próximos 14 dias" empty={!fc.some((d) => d.count)} emptyText="Nenhuma revisão de longo prazo agendada para os próximos dias.">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={fc} margin={{ left: -20, right: 4, top: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} />
              <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={22} />
              <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} />
              <Bar dataKey="count" name="Cards" fill={C.primary} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
}

function DistBar({ s }: { s: VocabStats }) {
  const parts = [{ n: s.new, c: 'bg-muted/50', l: 'Novos' }, { n: s.learning, c: 'bg-warn', l: 'Em aprendizagem' }, { n: s.mastered, c: 'bg-success', l: 'Consolidados' }];
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-subtle">{parts.map((p) => p.n > 0 && <div key={p.l} title={`${p.l}: ${p.n}`} className={p.c} style={{ width: `${(p.n / s.total) * 100}%` }} />)}</div>
      <div className="mt-2 flex flex-wrap gap-x-3 text-[11.5px] text-muted">{parts.map((p) => <span key={p.l} className="flex items-center gap-1"><span className={cn('h-2 w-2 rounded-full', p.c)} />{p.l}</span>)}</div>
    </div>
  );
}

/* ---------------- Cards ---------------- */
const FILTERS = [{ value: 'all', label: 'Todos' }, { value: 'pending', label: 'Pendentes' }, { value: 'new', label: 'Novos' }, { value: 'learning', label: 'Aprendendo' }, { value: 'mastered', label: 'Consolidados' }];
const CAT_TONE = { new: 'neutral', learning: 'warn', mastered: 'success' } as const;

function Cards({ onEdit, onNew }: { onEdit: (c: VocabCard) => void; onNew: () => void }) {
  const confirm = useConfirm();
  const [q, setQ] = React.useState('');
  const [dq, setDq] = React.useState('');
  const [filter, setFilter] = React.useState('all');
  const [open, setOpen] = React.useState<string | null>(null);
  React.useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, error, isLoading, mutate } = useApi<VocabCard[]>(`/api/vocab/cards${qsOf({ q: dq, filter: filter === 'all' ? '' : filter })}`);

  const remove = async (c: VocabCard) => {
    if (!(await confirm({ title: `Excluir “${c.front}”?`, description: c.reps ? `O card e seu histórico de ${c.reps} revisão(ões) serão apagados definitivamente.` : 'Esta ação não pode ser desfeita.', confirmLabel: 'Excluir', danger: true }))) return;
    try { await api(`/api/vocab/cards/${c.id}`, { method: 'DELETE' }); toast.success('Card excluído.'); await mutate(); void refreshAll(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar palavras, significados, sinônimos…" className="pl-9" aria-label="Pesquisar cards" />{q && <button onClick={() => setQ('')} aria-label="Limpar" className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted hover:bg-subtle"><X className="h-3.5 w-3.5" /></button>}</div>
        <div className="max-w-full overflow-x-auto"><Segmented value={filter} onChange={setFilter} size="sm" options={FILTERS} /></div>
      </div>
      {error ? <ErrorState message={error.message} onRetry={() => mutate()} />
        : isLoading && !data ? <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
        : !data?.length ? (dq || filter !== 'all' ? <EmptyState icon={Search} title="Nada encontrado" description="Nenhum card corresponde à busca ou ao filtro." /> : <EmptyState icon={Languages} title="Nenhum card ainda" description="Adicione palavras e expressões para memorizar." action={<Button variant="primary" onClick={onNew}><Plus className="h-4 w-4" /> Novo card</Button>} />)
        : (
          <ul className="space-y-2">
            {data.map((c) => {
              const expanded = open === c.id;
              return (
                <li key={c.id}>
                  <Card className="p-0">
                    <div className="flex items-start gap-2 p-3.5">
                      <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(expanded ? null : c.id)} aria-expanded={expanded}>
                        <div className="flex flex-wrap items-center gap-2"><span className="text-[15px] font-semibold">{c.front}</span><Badge tone={CAT_TONE[c.category]}>{CATEGORY_LABEL[c.category]}</Badge>{(c.pending || c.isNew) && <Badge tone="primary">Pendente</Badge>}</div>
                        <p className={cn('mt-0.5 text-[13.5px] text-muted', !expanded && 'line-clamp-1')}>{c.meaning}</p>
                      </button>
                      <div className="hidden shrink-0 text-right text-[12px] text-muted sm:block">{c.isNew ? 'Aguardando 1ª revisão' : c.dueDate ? <>Próxima: <span className="font-medium text-fg">{c.pending ? 'agora' : relativeDay(c.dueDate, new Date().toLocaleDateString('sv'))}</span></> : null}</div>
                      <div className="flex shrink-0 gap-0.5">
                        <Button size="icon" variant="ghost" onClick={() => onEdit(c)} aria-label={`Editar ${c.front}`}><Pencil className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" onClick={() => remove(c)} aria-label={`Excluir ${c.front}`} className="text-danger hover:bg-danger-soft"><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    </div>
                    {expanded && <Detail c={c} />}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
    </>
  );
}

function Detail({ c }: { c: VocabCard }) {
  const { data } = useApi<{ total: number; items: VocabHistoryItem[] }>(`/api/vocab/history${qsOf({ cardId: c.id, limit: 8 })}`);
  const row = (l: string, v: string) => v ? <div><span className="mr-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{l}</span>{v}</div> : null;
  return (
    <div className="anim-fade space-y-2 border-t border-border bg-subtle/40 p-3.5 text-[13.5px]">
      {row('Exemplo', c.example && `“${c.example}”`)}{row('Sinônimos', c.synonyms)}{row('Antônimos', c.antonyms)}{row('Observações', c.notes)}
      <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-[12px] text-muted">
        <span>{c.reps} revisões</span><span>{c.hardCount} difíceis</span><span>{c.easyCount} fáceis</span><span>{c.lapses} esquecimentos</span>
        {c.lastReviewDate && <span>Última: {formatBR(c.lastReviewDate)}</span>}{c.dueDate && !c.isNew && <span>Próxima: {formatBR(c.dueDate)}</span>}
      </div>
      {!!data?.items.length && <div className="flex flex-wrap gap-1.5 pt-1">{data.items.map((h) => <span key={h.id} title={new Date(h.reviewedAt).toLocaleString('pt-BR')} className={cn('rounded-md px-1.5 py-0.5 text-[11.5px] font-medium', RATING_META[h.rating as 1 | 2 | 3 | 4].chip)}>{formatBRShort(h.reviewedOn)} · {RATING_META[h.rating as 1 | 2 | 3 | 4].label}</span>)}</div>}
    </div>
  );
}

/* ---------------- Histórico ---------------- */
function History() {
  const [limit, setLimit] = React.useState(50);
  const { data, error, isLoading, mutate } = useApi<{ total: number; items: VocabHistoryItem[] }>(`/api/vocab/history${qsOf({ limit })}`);
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (isLoading && !data) return <Skeleton className="h-64" />;
  if (!data?.items.length) return <EmptyState icon={CalendarCheck} title="Sem revisões ainda" description="O histórico de cada avaliação aparece aqui depois da primeira sessão." />;
  const nextText = (h: VocabHistoryItem) => (h.scheduledDays > 0 ? `${h.scheduledDays} ${h.scheduledDays === 1 ? 'dia' : 'dias'}` : `${h.scheduledMinutes} min`);
  return (
    <Card className="overflow-hidden p-0">
      <ul className="divide-y divide-border">
        {data.items.map((h) => (
          <li key={h.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className={cn('w-[68px] shrink-0 rounded-md px-2 py-0.5 text-center text-[12px] font-semibold', RATING_META[h.rating as 1 | 2 | 3 | 4].chip)}>{RATING_META[h.rating as 1 | 2 | 3 | 4].label}</span>
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{h.card.front}</span>
            <span className="hidden text-[12px] text-muted sm:block">volta em {nextText(h)}</span>
            <span className="shrink-0 text-[12px] text-muted tabular-nums">{new Date(h.reviewedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
          </li>
        ))}
      </ul>
      {data.total > data.items.length && <div className="border-t border-border p-3 text-center"><Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + 50)}>Mostrar mais ({data.total - data.items.length})</Button></div>}
    </Card>
  );
}
