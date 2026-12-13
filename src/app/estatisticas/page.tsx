'use client';
import * as React from 'react';
import Link from 'next/link';
import { Clock, Gauge, Percent, Target } from 'lucide-react';
import { useApi } from '@/lib/api';
import { REVIEW_RATINGS, label } from '@/lib/constants';
import { formatDuration, formatHours } from '@/lib/dates';
import { pctText } from '@/lib/utils';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, Stat } from '@/components/ui';
import { AccuracyChart, ActivityHeatmap, ErrorReasonsChart, HitsMissesChart, SolvedPerDayChart, StageDistributionChart, StudyTimeChart, SubjectRateChart, WeeklyReviewsChart, type Stats } from '@/components/charts';

export default function StatsPage() {
  const { data: s, error, isLoading, mutate } = useApi<Stats>('/api/stats');
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (isLoading && !s) return <Skeleton className="h-[600px]" />;
  if (!s) return null;
  const c = s.cards;
  const none = c.attempts === 0 && c.reviewsDone === 0;

  return (
    <>
      <PageHeader title="Estatísticas" subtitle="Todos os números vêm dos seus registros reais de tentativas, aulas e revisões." />
      {none && <div className="mb-5"><EmptyState title="Ainda sem dados para analisar" description="Finalize tentativas de questões e conclua revisões — os gráficos passam a refletir sua evolução." action={<Link href="/questoes" className="text-primary hover:underline">Ir para as questões</Link>} /></div>}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Taxa de acerto" value={pctText(c.accuracy, 1)} icon={Percent} tone="primary" hint={`${c.hits} acertos · ${c.misses} erros`} />
        <Stat label="Tempo médio por questão" value={s.productivity.avgMsPerQuestion ? formatDuration(s.productivity.avgMsPerQuestion) : '—'} icon={Gauge} />
        <Stat label="Tempo total resolvendo" value={formatHours(c.solveMs)} icon={Clock} />
        <Stat label="Taxa de conclusão de revisões" value={pctText(s.reviews.completionRate)} icon={Target} tone="success" />
      </div>

      <Group title="Desempenho em questões">
        <AccuracyChart s={s} /><HitsMissesChart s={s} /><SolvedPerDayChart s={s} /><ErrorReasonsChart s={s} />
      </Group>

      <h2 className="mt-8 mb-3 text-[15px] font-semibold">Desempenho por matéria</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        <SubjectRateChart s={s} />
        <Card className="overflow-hidden">
          <div className="p-4 pb-2"><h3 className="text-[14px] font-semibold">Detalhamento</h3></div>
          {s.bySubject.length === 0 ? <p className="px-4 pb-4 text-[13px] text-muted">Sem tentativas finalizadas ainda.</p> : (
            <table className="w-full text-[13px]"><thead className="bg-subtle text-left text-[11.5px] text-muted uppercase"><tr><th className="px-4 py-1.5">Matéria</th><th className="px-2 py-1.5 text-right">Questões</th><th className="px-2 py-1.5 text-right">Tentativas</th><th className="px-2 py-1.5 text-right">Tempo</th><th className="px-4 py-1.5 text-right">Acerto</th></tr></thead>
              <tbody>{s.bySubject.map((x) => <tr key={x.id} className="border-t border-border"><td className="px-4 py-2"><span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: x.color }} />{x.name}</td><td className="px-2 text-right tabular-nums">{x.solved}</td><td className="px-2 text-right tabular-nums">{x.attempts}</td><td className="px-2 text-right tabular-nums">{x.minutes} min</td><td className="px-4 text-right"><Badge tone={x.rate === null ? 'neutral' : x.rate >= 0.7 ? 'success' : x.rate >= 0.5 ? 'warn' : 'danger'}>{pctText(x.rate)}</Badge></td></tr>)}</tbody></table>
          )}
        </Card>
        <Card className="p-4 lg:col-span-2">
          <h3 className="mb-2 text-[14px] font-semibold">Assuntos com maior dificuldade</h3>
          {s.hardTopics.length === 0 ? <p className="text-[13px] text-muted">Nenhum erro registrado em assuntos até agora.</p> : (
            <div className="grid gap-2 sm:grid-cols-2">{s.hardTopics.map((t) => (
              <div key={t.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: t.color }} /><div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-medium">{t.name}</div><div className="text-[12px] text-muted">{t.subject}</div></div><div className="text-right text-[12.5px]"><div className="font-semibold text-danger">{t.misses} erro(s)</div><div className="text-muted">{pctText(t.rate)} acerto</div></div></div>
            ))}</div>
          )}
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-[15px] font-semibold">Revisões</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        <WeeklyReviewsChart s={s} /><StageDistributionChart s={s} />
        <Card className="p-4 lg:col-span-2">
          <h3 className="mb-2 text-[14px] font-semibold">Como foram as revisões</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {REVIEW_RATINGS.map((r) => { const n = s.reviews.ratings.find((x) => x.rating === r.value)?.count ?? 0; const total = s.reviews.ratings.reduce((a, x) => a + x.count, 0); return <div key={r.value} className="rounded-lg border border-border p-3"><div className="text-[12.5px] text-muted">{label(REVIEW_RATINGS, r.value)}</div><div className="text-[22px] font-semibold tabular-nums">{n}</div><div className="text-[12px] text-muted">{total ? Math.round((n / total) * 100) : 0}% das revisões concluídas</div></div>; })}
          </div>
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-[15px] font-semibold">Produtividade</h2>
      <div className="grid gap-3 lg:grid-cols-2"><StudyTimeChart s={s} /><ActivityHeatmap s={s} /></div>
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (<><h2 className="mb-3 text-[15px] font-semibold">{title}</h2><div className="grid gap-3 lg:grid-cols-2">{children}</div></>);
}
