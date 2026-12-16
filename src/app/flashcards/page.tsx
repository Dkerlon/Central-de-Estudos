'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Lightbulb, Languages, Loader2, Play, Plus, Settings2, Sparkles, Upload, Zap } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { CATEGORY_NAME, type FcCategory, type FcStats, type FcSummary, type Flashcard, type Generation } from '@/lib/flashcards';
import { cn } from '@/lib/utils';
import { Button, Card, ErrorState, Input, PageHeader, Segmented, Skeleton } from '@/components/ui';
import { FlashcardDialog } from '@/components/flashcard-form';
import { CardsTab, DecksTab, ExportButtons, HistoryTab, ImportDialog, SessionDialog, StatsTab } from '@/components/flashcard-tabs';

type Tab = 'overview' | 'cards' | 'decks' | 'stats' | 'history';
const TABS: Tab[] = ['overview', 'cards', 'decks', 'stats', 'history'];

export default function FlashcardsPage() {
  return <React.Suspense fallback={<Skeleton className="h-96" />}><Inner /></React.Suspense>;
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const t = sp.get('tab') as Tab | null;
  const [tab, setTab] = React.useState<Tab>(t && TABS.includes(t) ? t : sp.get('cat') || sp.get('deck') || sp.get('lesson') ? 'cards' : 'overview');
  const novo = sp.get('novo');
  const [dialog, setDialog] = React.useState<{ open: boolean; editing: Flashcard | null; category?: FcCategory }>({ open: !!novo, editing: null, category: novo === 'vocab' ? 'VOCAB' : undefined });
  const [session, setSession] = React.useState(false);
  const [imp, setImp] = React.useState(false);
  const { data: sum, error, mutate } = useApi<FcSummary>('/api/flashcards/summary', { refreshInterval: 60_000 });
  const { data: gens } = useApi<Generation[]>('/api/flashcards/generations', { refreshInterval: 4000 });
  const running = gens?.find((g) => g.active);
  const pending = sum?.pending ?? 0;
  const defaults = React.useMemo(() => ({ ...(dialog.category ? { category: dialog.category } : {}), ...(sp.get('lesson') ? { lessonId: sp.get('lesson') } : {}), ...(sp.get('deck') ? { deckId: sp.get('deck') } : {}) }), [dialog.category, sp]);

  const newCard = (category?: FcCategory) => setDialog({ open: true, editing: null, category });

  return (
    <>
      <PageHeader
        title="Flashcards"
        subtitle="Memorização de longo prazo com repetição espaçada (FSRS): vocabulário e conhecimentos teóricos das suas aulas."
        actions={<>
          <Button variant="outline" onClick={() => newCard()}><Plus className="h-4 w-4" /> Novo cartão</Button>
          <Link href="/flashcards/gerar"><Button variant="outline"><Sparkles className="h-4 w-4" /> Gerar com Claude</Button></Link>
          <Button variant="primary" onClick={() => setSession(true)}><Settings2 className="h-4 w-4" /> Sessão</Button>
          <Link href="/flashcards/revisar"><Button variant="primary" disabled={!pending}><Play className="h-4 w-4" /> Revisar{pending ? ` (${pending})` : ''}</Button></Link>
        </>}
      />
      {running && (
        <Link href={`/flashcards/gerar?g=${running.id}`}>
          <Card className="mb-4 flex items-center gap-3 border-primary/40 bg-primary-soft/50 px-4 py-3 text-[13.5px]"><Loader2 className="h-4.5 w-4.5 animate-spin text-primary" /><span className="flex-1"><b>Claude gerando flashcards</b> — {running.generated} de {running.requested}. {running.phase}</span><span className="font-medium text-primary">Acompanhar</span></Card>
        </Link>
      )}
      <div className="mb-5 overflow-x-auto"><Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Visão geral' }, { value: 'cards', label: 'Cartões' }, { value: 'decks', label: 'Baralhos' }, { value: 'stats', label: 'Estatísticas' }, { value: 'history', label: 'Histórico' }]} /></div>

      {error ? <ErrorState message={error.message} onRetry={() => mutate()} />
        : tab === 'overview' ? <Overview sum={sum} onNew={newCard} onSession={() => setSession(true)} onImport={() => setImp(true)} />
        : tab === 'cards' ? <CardsTab initial={{ category: sp.get('cat') ?? '', deckId: sp.get('deck') ?? '', lessonId: sp.get('lesson') ?? '', status: sp.get('status') ?? '' }} onEdit={(c) => setDialog({ open: true, editing: c })} onNew={() => newCard()} />
        : tab === 'decks' ? <DecksTab />
        : tab === 'stats' ? <StatsTab />
        : <HistoryTab />}

      <FlashcardDialog open={dialog.open} editing={dialog.editing} defaults={defaults} onClose={() => { setDialog({ open: false, editing: null }); if (novo) router.replace('/flashcards'); }} onSaved={() => void mutate()} />
      <SessionDialog open={session} onClose={() => setSession(false)} />
      <ImportDialog open={imp} onClose={() => setImp(false)} onDone={() => void mutate()} />
    </>
  );
}

function Overview({ sum, onNew, onSession, onImport }: { sum?: FcSummary; onNew: (c?: FcCategory) => void; onSession: () => void; onImport: () => void }) {
  const { data: stats } = useApi<FcStats>('/api/flashcards/stats');
  const cat = (c: FcCategory) => {
    const total = c === 'VOCAB' ? stats?.vocab : stats?.theory;
    const pending = c === 'VOCAB' ? sum?.vocabPending : sum?.theoryPending;
    return { total: total ?? 0, pending: pending ?? 0 };
  };
  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        {(['VOCAB', 'THEORY'] as FcCategory[]).map((c) => {
          const v = cat(c);
          const Icon = c === 'VOCAB' ? Languages : Lightbulb;
          return (
            <Card key={c} className="flex flex-col gap-4 p-5">
              <div className="flex items-start gap-3">
                <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', c === 'VOCAB' ? 'bg-primary-soft text-primary' : 'bg-success-soft text-success')}><Icon className="h-5.5 w-5.5" /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[17px] font-semibold">{CATEGORY_NAME[c]}</h2>
                  <p className="text-[13px] text-muted">{c === 'VOCAB' ? 'Palavras e expressões desconhecidas, para entender textos e enunciados.' : 'Definições, conceitos e fórmulas das suas matérias.'}</p>
                </div>
              </div>
              <div className="flex gap-6 text-[13px] text-muted"><span><b className="text-[20px] text-fg tabular-nums">{stats ? v.total : '—'}</b> cartões</span><span><b className="text-[20px] text-fg tabular-nums">{sum ? v.pending : '—'}</b> pendentes</span></div>
              <div className="mt-auto flex flex-wrap gap-2">
                <Link href={`/flashcards/revisar?cat=${c}`}><Button variant="primary" size="sm" disabled={!v.pending}><Play className="h-3.5 w-3.5" /> Revisar</Button></Link>
                <Link href={`/flashcards?tab=cards&cat=${c}`}><Button variant="outline" size="sm">Ver cartões</Button></Link>
                <Button variant="outline" size="sm" onClick={() => onNew(c)}><Plus className="h-3.5 w-3.5" /> Novo</Button>
                <Link href={`/flashcards/gerar?cat=${c}`}><Button variant="outline" size="sm"><Sparkles className="h-3.5 w-3.5" /> Gerar</Button></Link>
              </div>
            </Card>
          );
        })}
      </div>

      <QuickVocab />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Mini label="Pendentes hoje" value={sum?.pending} hint={sum?.newCount ? `inclui ${sum.newCount} novo(s)` : undefined} tone="primary" />
        <Mini label="Atrasados" value={sum?.overdue} tone={sum?.overdue ? 'danger' : undefined} />
        <Mini label="Dominados" value={sum?.mastered} tone="success" />
        <Mini label="Dificuldade recorrente" value={sum?.hard} />
      </div>

      <Card className="flex flex-wrap items-center gap-2 p-4">
        <span className="mr-auto text-[13.5px] text-muted">Backup e portabilidade dos seus cartões</span>
        <Button variant="outline" size="sm" onClick={onImport}><Upload className="h-4 w-4" /> Importar</Button>
        <ExportButtons />
        <Button variant="outline" size="sm" onClick={onSession}><Settings2 className="h-4 w-4" /> Configurar sessão</Button>
      </Card>
    </div>
  );
}

const Mini = ({ label, value, hint, tone }: { label: string; value?: number; hint?: string; tone?: 'primary' | 'danger' | 'success' }) => (
  <Card className="p-4"><div className="text-[12.5px] font-medium text-muted">{label}</div><div className={cn('mt-1 text-[26px] leading-none font-semibold tabular-nums', tone === 'danger' && 'text-danger', tone === 'success' && 'text-success', tone === 'primary' && 'text-primary')}>{value ?? '—'}</div>{hint && <div className="mt-1 text-[12px] text-muted">{hint}</div>}</Card>
);

/** Cadastro rápido: palavra + significado (+ frase) e Enter. A palavra entra direto na fila de revisão. */
function QuickVocab() {
  const [f, setF] = React.useState({ front: '', back: '', context: '' });
  const [busy, setBusy] = React.useState(false);
  const ref = React.useRef<HTMLInputElement>(null);
  const save = async () => {
    if (busy) return;
    if (!f.front.trim() || !f.back.trim()) { toast.error('Informe a palavra e o significado.'); return; }
    setBusy(true);
    try {
      await api('/api/flashcards', { body: { category: 'VOCAB', ...f } });
      toast.success(`“${f.front.trim()}” entrou na fila de revisão.`);
      setF({ front: '', back: '', context: '' });
      void refreshAll();
      ref.current?.focus();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const onKey = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } };
  return (
    <Card className="p-4">
      <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold"><Zap className="h-4 w-4 text-primary" /> Cadastro rápido de vocabulário</h3>
      <div className="grid gap-2 md:grid-cols-[1fr_1.4fr_1.4fr_auto]" onKeyDown={onKey}>
        <Input ref={ref} value={f.front} onChange={(e) => setF({ ...f, front: e.target.value })} placeholder="Palavra — ex.: brandura" aria-label="Palavra" maxLength={200} />
        <Input value={f.back} onChange={(e) => setF({ ...f, back: e.target.value })} placeholder="Significado — ex.: suavidade, delicadeza" aria-label="Significado" />
        <Input value={f.context} onChange={(e) => setF({ ...f, context: e.target.value })} placeholder="Frase (opcional)" aria-label="Frase contextualizada" />
        <Button variant="primary" loading={busy} onClick={save}><Plus className="h-4 w-4" /> Adicionar</Button>
      </div>
    </Card>
  );
}
