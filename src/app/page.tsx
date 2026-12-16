'use client';
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AlertTriangle, BookOpenCheck, CalendarClock, CheckCircle2, Clock, Flame, ListChecks, NotebookPen, Percent, Plus, RotateCw, Target, TrendingDown } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { formatHours, formatLong, todayLocal } from '@/lib/dates';
import { pctText } from '@/lib/utils';
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, Stat } from '@/components/ui';
import { AccuracyChart, HitsMissesChart, SolvedPerDayChart, StageDistributionChart, SubjectRateChart, WeeklyReviewsChart, type Stats } from '@/components/charts';
import { StageBadge } from '@/components/review-bits';
import { MetasCard } from '@/components/metas-card';
import { FlashcardsCard } from '@/components/flashcards-card';

export default function DashboardPage() {
  const { data: s, error, isLoading, mutate } = useApi<Stats>('/api/stats');
  const [loadingDemo, setLoadingDemo] = React.useState(false);
  const today = todayLocal();

  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (isLoading && !s) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-64" /></div>;
  if (!s) return null;
  const c = s.cards;
  const fresh = c.questions === 0 && c.lessons === 0;

  const loadDemo = async () => {
    setLoadingDemo(true);
    try { await api('/api/demo', { method: 'POST', body: {} }); toast.success('Dados de demonstração carregados.'); await refreshAll(); } catch (e) { toast.error((e as Error).message); } finally { setLoadingDemo(false); }
  };

  return (
    <>
      <PageHeader title="Dashboard" subtitle={<span className="first-letter:uppercase">{formatLong(today)}</span>} actions={<><Link href="/aulas/nova"><Button><Plus className="h-4 w-4" /> Registrar aula</Button></Link><Link href="/questoes/nova"><Button variant="primary"><Plus className="h-4 w-4" /> Nova questão</Button></Link></>} />

      {fresh && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 border-primary/30 bg-primary-soft/50 p-5">
          <div><h2 className="text-[16px] font-semibold">Bem-vindo à sua Central de Estudos</h2><p className="mt-0.5 max-w-xl text-[13.5px] text-muted">Comece cadastrando uma questão ou registrando uma aula — as revisões D1, D7 e D30 são criadas sozinhas. Quer explorar antes? Carregue dados de demonstração (removíveis em Configurações).</p></div>
          <Button variant="outline" loading={loadingDemo} onClick={loadDemo}>Carregar dados de demonstração</Button>
        </Card>
      )}

      <MetasCard />

      <FlashcardsCard />

      {(c.reviewsDueToday > 0 || c.reviewsOverdue > 0) && (
        <Card className="mb-5 flex flex-wrap items-center gap-3 border-primary/30 px-4 py-3">
          <CalendarClock className="h-5 w-5 text-primary" />
          <div className="flex-1 text-[14px]">
            {c.reviewsDueToday > 0 && <><b>{c.reviewsDueToday}</b> revisão(ões) para hoje</>}
            {c.reviewsDueToday > 0 && c.reviewsOverdue > 0 && ' · '}
            {c.reviewsOverdue > 0 && <span className="text-danger"><b>{c.reviewsOverdue}</b> atrasada(s)</span>}
          </div>
          <Link href="/treino"><Button variant="primary" size="sm">Treino do dia</Button></Link>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Questões cadastradas" value={c.questions} icon={NotebookPen} />
        <Stat label="Questões resolvidas" value={c.solvedQuestions} hint={c.questions ? `${Math.round((c.solvedQuestions / c.questions) * 100)}% do banco` : undefined} icon={ListChecks} tone="primary" />
        <Stat label="Taxa geral de acerto" value={pctText(c.accuracy)} hint={c.hits + c.misses ? `${c.hits} acertos · ${c.misses} erros` : 'sem tentativas avaliadas'} icon={Percent} tone={c.accuracy === null ? undefined : c.accuracy >= 0.7 ? 'success' : 'danger'} />
        <Stat label="Tentativas realizadas" value={c.attempts} icon={Target} />
        <Stat label="Horas em resolução" value={formatHours(c.solveMs)} icon={Clock} />
        <Stat label="Aulas registradas" value={c.lessons} icon={BookOpenCheck} />
        <Stat label="Revisões pendentes" value={c.reviewsPending} hint={c.reviewsDueToday ? `${c.reviewsDueToday} para hoje` : undefined} icon={RotateCw} tone="primary" />
        <Stat label="Revisões atrasadas" value={c.reviewsOverdue} icon={AlertTriangle} tone={c.reviewsOverdue ? 'danger' : undefined} />
        <Stat label="Revisões concluídas" value={c.reviewsDone} icon={CheckCircle2} tone="success" />
        <Stat label="Taxa de conclusão" value={pctText(s.reviews.completionRate)} hint="das revisões já vencidas" icon={Flame} />
      </div>

      <h2 className="mt-8 mb-3 text-[15px] font-semibold">Prioridades</h2>
      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-4">
        <Priority title="Matérias com menor desempenho" icon={TrendingDown} empty="Resolva questões em mais de uma matéria para ver o comparativo.">
          {s.priorities.weakSubjects.map((x) => <Row key={x.id} dot={x.color} main={x.name} right={<Badge tone={x.rate! >= 0.7 ? 'success' : x.rate! >= 0.5 ? 'warn' : 'danger'}>{pctText(x.rate)}</Badge>} sub={`${x.attempts} tentativas`} />)}
        </Priority>
        <Priority title="Assuntos com mais erros" icon={AlertTriangle} empty="Nenhum erro registrado por assunto ainda.">
          {s.priorities.hardTopics.map((x) => <Row key={x.id} dot={x.color} main={x.name} sub={x.subject} right={<Badge tone="danger">{x.misses} erro{x.misses === 1 ? '' : 's'}</Badge>} />)}
        </Priority>
        <Priority title="Questões para revisitar" icon={NotebookPen} empty="Nenhuma questão com erro recente. Bom trabalho!">
          {s.priorities.revisit.slice(0, 4).map((x) => <Link key={x.id} href={`/questoes/${x.id}`}><Row dot={x.subject?.color} main={x.title} sub={x.lastWrong ? 'última tentativa errada' : `taxa ${pctText(x.rate)}`} right={<Badge tone="danger">{x.misses}✗</Badge>} /></Link>)}
        </Priority>
        <Priority title="Revisões atrasadas" icon={CalendarClock} empty="Nenhuma revisão atrasada." action={<Link href="/revisoes#atrasadas" className="text-[12px] text-primary hover:underline">ver todas</Link>}>
          {s.priorities.overdue.slice(0, 4).map((x) => <Link key={x.id} href={`/revisoes/${x.id}`}><Row dot={x.subject?.color} main={x.lessonTitle} sub={`${x.daysLate} dia(s) de atraso`} right={<StageBadge stage={x.stage} />} /></Link>)}
        </Priority>
      </div>

      <h2 className="mt-8 mb-3 text-[15px] font-semibold">Desempenho em questões</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        <AccuracyChart s={s} />
        <HitsMissesChart s={s} />
        <SolvedPerDayChart s={s} />
        <SubjectRateChart s={s} />
      </div>

      <h2 className="mt-8 mb-3 text-[15px] font-semibold">Revisões</h2>
      <div className="grid gap-3 lg:grid-cols-2"><WeeklyReviewsChart s={s} /><StageDistributionChart s={s} /></div>
      <p className="mt-6 text-center text-[12.5px] text-muted">Mais detalhes em <Link href="/estatisticas" className="text-primary hover:underline">Estatísticas</Link>.</p>
    </>
  );
}

function Priority({ title, icon: Icon, children, empty, action }: { title: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode; empty: string; action?: React.ReactNode }) {
  const has = React.Children.count(children) > 0 && (Array.isArray(children) ? children.length > 0 : true);
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between"><h3 className="flex items-center gap-2 text-[13px] font-semibold"><Icon className="h-4 w-4 text-muted" />{title}</h3>{action}</div>
      {has ? <div className="space-y-0.5">{children}</div> : <p className="py-3 text-[12.5px] text-muted">{empty}</p>}
    </Card>
  );
}

function Row({ dot, main, sub, right }: { dot?: string; main: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-subtle">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot ?? 'var(--muted)' }} />
      <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium">{main}</div>{sub && <div className="truncate text-[11.5px] text-muted">{sub}</div>}</div>
      {right}
    </div>
  );
}
