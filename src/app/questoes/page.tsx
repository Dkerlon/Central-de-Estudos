'use client';
import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { LayoutGrid, List, NotebookPen, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { api, qsOf, refreshAll, useApi } from '@/lib/api';
import { DIFFICULTIES } from '@/lib/constants';
import { useSettings } from '@/lib/settings';
import type { QuestionListItem, TagLite } from '@/lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Segmented, Select, Skeleton, SubjectBadge } from '@/components/ui';
import { DifficultyBadge, RateBadge, StarButton, StatsLine } from '@/components/question-bits';
import { useSubjects } from '@/components/pickers';
import { cn } from '@/lib/utils';

const SORTS = [
  { v: 'recent', l: 'Mais recentes' }, { v: 'oldest', l: 'Mais antigas' }, { v: 'errors', l: 'Maior quantidade de erros' },
  { v: 'lowrate', l: 'Menor taxa de acerto' }, { v: 'avgtime', l: 'Maior tempo médio' }, { v: 'favorites', l: 'Favoritas primeiro' },
];
const STATUS = [
  { v: '', l: 'Todas' }, { v: 'unsolved', l: 'Não resolvidas' }, { v: 'solved', l: 'Já resolvidas' }, { v: 'errors', l: 'Com erros' }, { v: 'low', l: 'Baixo desempenho (< 60%)' },
];

export default function QuestionsPage() {
  return (
    <React.Suspense fallback={<Skeleton className="h-96" />}>
      <QuestionsInner />
    </React.Suspense>
  );
}

function QuestionsInner() {
  const sp = useSearchParams();
  const { settings, update } = useSettings();
  const [q, setQ] = React.useState('');
  const [dq, setDq] = React.useState('');
  const [f, setF] = React.useState({ subjectId: sp.get('subjectId') ?? '', topicId: sp.get('topicId') ?? '', subtopicId: sp.get('subtopicId') ?? '', difficulty: '', source: '', year: '', tag: '', favorite: false, status: sp.get('status') ?? '', sort: 'recent' });
  const [showFilters, setShowFilters] = React.useState(!!(sp.get('subjectId') || sp.get('topicId') || sp.get('subtopicId') || sp.get('status')));
  const view = settings.defaultQuestionView;
  React.useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);

  const { data: subjects } = useSubjects();
  const { data: tags } = useApi<(TagLite & { _count: object })[]>('/api/tags');
  const key = `/api/questions${qsOf({ q: dq, ...f })}`;
  const { data, error, isLoading, mutate } = useApi<QuestionListItem[]>(key);

  const topics = subjects?.find((s) => s.id === f.subjectId)?.topics ?? [];
  const activeCount = [f.subjectId, f.topicId, f.subtopicId, f.difficulty, f.source, f.year, f.tag, f.favorite, f.status].filter(Boolean).length;
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  const toggleFav = async (item: QuestionListItem) => {
    mutate((d) => d?.map((x) => (x.id === item.id ? { ...x, favorite: !x.favorite } : x)), { revalidate: false });
    try { await api(`/api/questions/${item.id}`, { method: 'PATCH', body: { favorite: !item.favorite } }); void refreshAll(); } catch (e) { toast.error((e as Error).message); void mutate(); }
  };

  return (
    <>
      <PageHeader title="Questões" subtitle="Seu banco de questões e o histórico de resolução de cada uma." actions={<><Link href="/questoes/importar"><Button variant="outline">Importar com o Claude</Button></Link><Link href="/questoes/nova"><Button variant="primary"><Plus className="h-4 w-4" /> Nova questão</Button></Link></>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar no título e no enunciado…" className="pl-9" aria-label="Buscar questões" />
        </div>
        <Select value={f.sort} onChange={(e) => set({ sort: e.target.value })} className="w-auto" aria-label="Ordenar">{SORTS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</Select>
        <Button variant={showFilters ? 'secondary' : 'outline'} onClick={() => setShowFilters((s) => !s)}><SlidersHorizontal className="h-4 w-4" /> Filtros{activeCount > 0 && <Badge tone="primary">{activeCount}</Badge>}</Button>
        <Segmented value={view} onChange={(v) => update({ defaultQuestionView: v })} options={[{ value: 'list', label: <List className="h-4 w-4" aria-label="Lista" /> }, { value: 'cards', label: <LayoutGrid className="h-4 w-4" aria-label="Cards" /> }]} />
      </div>

      {showFilters && (
        <Card className="anim-fade mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={f.subjectId} onChange={(e) => set({ subjectId: e.target.value, topicId: '', subtopicId: '' })} aria-label="Matéria"><option value="">Todas as matérias</option>{subjects?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Select value={f.topicId} disabled={!f.subjectId} onChange={(e) => set({ topicId: e.target.value, subtopicId: '' })} aria-label="Assunto"><option value="">Todos os assuntos</option>{topics.filter((t) => !t.parentId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          <Select value={f.subtopicId} disabled={!f.topicId} onChange={(e) => set({ subtopicId: e.target.value })} aria-label="Subassunto"><option value="">Todos os subassuntos</option>{topics.filter((t) => t.parentId === f.topicId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          <Select value={f.difficulty} onChange={(e) => set({ difficulty: e.target.value })} aria-label="Dificuldade"><option value="">Qualquer dificuldade</option>{DIFFICULTIES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</Select>
          <Input value={f.source} onChange={(e) => set({ source: e.target.value })} placeholder="Fonte ou banca" aria-label="Fonte" />
          <Input value={f.year} onChange={(e) => set({ year: e.target.value.replace(/\D/g, '') })} placeholder="Ano" maxLength={4} aria-label="Ano" />
          <Select value={f.tag} onChange={(e) => set({ tag: e.target.value })} aria-label="Etiqueta"><option value="">Todas as etiquetas</option>{tags?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          <Select value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="Situação">{STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</Select>
          <div className="flex items-center justify-between sm:col-span-2 lg:col-span-4">
            <label className="flex cursor-pointer items-center gap-2 text-[13.5px]"><input type="checkbox" checked={f.favorite} onChange={(e) => set({ favorite: e.target.checked })} className="h-4 w-4 accent-[var(--primary)]" /> Somente favoritas</label>
            {activeCount > 0 && <Button size="sm" variant="ghost" onClick={() => setF({ subjectId: '', topicId: '', subtopicId: '', difficulty: '', source: '', year: '', tag: '', favorite: false, status: '', sort: f.sort })}><X className="h-3.5 w-3.5" /> Limpar filtros</Button>}
          </div>
        </Card>
      )}

      {error ? <ErrorState message={error.message} onRetry={() => mutate()} />
        : isLoading && !data ? <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[76px]" />)}</div>
        : !data?.length ? (
          activeCount || dq ? <EmptyState icon={Search} title="Nenhuma questão encontrada" description="Ajuste a busca ou limpe os filtros para ver mais resultados." />
            : <EmptyState icon={NotebookPen} title="Seu banco de questões está vazio" description="Cadastre sua primeira questão, registre fórmulas-chave e resolva dentro do app. Para conhecer, carregue os dados de demonstração em Configurações." action={<Link href="/questoes/nova"><Button variant="primary"><Plus className="h-4 w-4" /> Cadastrar primeira questão</Button></Link>} />
        ) : (
          <>
            <p className="mb-2 text-[12.5px] text-muted">{data.length} questão{data.length === 1 ? '' : 'ões'}</p>
            <div className={cn(view === 'cards' ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'space-y-2')}>
              {data.map((item) => <QuestionRow key={item.id} item={item} view={view} onFav={() => toggleFav(item)} />)}
            </div>
          </>
        )}
    </>
  );
}

function QuestionRow({ item, view, onFav }: { item: QuestionListItem; view: 'list' | 'cards'; onFav: () => void }) {
  const meta = [item.topic?.name, item.source, item.year].filter(Boolean).join(' · ');
  return (
    <Link href={`/questoes/${item.id}`} className="anim-fade block">
      <Card className={cn('h-full p-4 transition hover:border-primary/50 hover:shadow-sm', view === 'list' && 'flex items-center gap-4')}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <SubjectBadge subject={item.subject} />
            <DifficultyBadge value={item.difficulty} />
            <RateBadge stats={item.stats} />
            {item.isDemo && <Badge tone="warn">demo</Badge>}
          </div>
          <h3 className="mt-1.5 truncate text-[14.5px] font-semibold">{item.title}</h3>
          {meta && <p className="truncate text-[12.5px] text-muted">{meta}</p>}
          {view === 'cards' && item.excerpt && <p className="mt-1.5 line-clamp-2 text-[13px] text-muted">{item.excerpt}</p>}
          <div className={cn('mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1', view === 'cards' && 'mt-3')}>
            <StatsLine stats={item.stats} />
            {item.tags.slice(0, 3).map((t) => <Badge key={t.id}>#{t.name}</Badge>)}
          </div>
        </div>
        <div className={cn(view === 'cards' ? 'mt-2 flex justify-end' : '')}><StarButton on={item.favorite} onClick={onFav} /></div>
      </Card>
    </Link>
  );
}
