'use client';
import * as React from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ERROR_REASONS, label } from '@/lib/constants';
import { addDays, formatBRShort, todayLocal, weekday } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { Card } from './ui';

export type Stats = {
  today: string;
  cards: { questions: number; solvedQuestions: number; accuracy: number | null; attempts: number; hits: number; misses: number; solveMs: number; lessons: number; reviewsPending: number; reviewsDueToday: number; reviewsOverdue: number; reviewsDone: number };
  daily: { date: string; attempts: number; hits: number; misses: number; questions: number; dayRate: number | null; cumulativeRate: number | null; minutes: number }[];
  bySubject: { id: string; name: string; color: string; attempts: number; hits: number; misses: number; rate: number | null; solved: number; minutes: number }[];
  hardTopics: { id: string; name: string; subject: string; color: string; hits: number; misses: number; rate: number | null }[];
  errorReasons: { reason: string; count: number }[];
  reviews: { weeklyDone: { week: string; count: number }[]; completionRate: number | null; byStage: { stage: string; total: number; done: number; pending: number; overdue: number }[]; ratings: { rating: string; count: number }[] };
  productivity: { avgMsPerQuestion: number | null; studyTime: { date: string; solving: number; lessons: number }[]; activity: Record<string, number>; lessonMinutesTotal: number };
  priorities: {
    weakSubjects: Stats['bySubject'];
    hardTopics: Stats['hardTopics'];
    revisit: { id: string; title: string; subject: { name: string; color: string } | null; rate: number | null; misses: number; lastWrong: boolean }[];
    overdue: { id: string; stage: string; scheduledDate: string; daysLate: number; lessonTitle: string; subject: { name: string; color: string } | null }[];
  };
};

const C = { primary: 'var(--primary)', success: 'var(--success)', danger: 'var(--danger)', warn: 'var(--warn)', muted: 'var(--muted)', grid: 'var(--border)' };
const tipStyle = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--fg)' };
const axis = { fontSize: 11, fill: 'var(--muted)' };

export function ChartCard({ title, subtitle, children, className, empty, emptyText }: { title: string; subtitle?: string; children: React.ReactNode; className?: string; empty?: boolean; emptyText?: React.ReactNode }) {
  return (
    <Card className={cn('p-4', className)}>
      <div className="mb-3"><h3 className="text-[14px] font-semibold">{title}</h3>{subtitle && <p className="text-[12px] text-muted">{subtitle}</p>}</div>
      {empty ? <div className="flex h-[200px] items-center justify-center rounded-lg border border-dashed border-border text-center text-[13px] text-muted">{emptyText ?? <>Ainda não há dados para este gráfico.<br />Resolva questões ou conclua revisões para vê-lo.</>}</div> : <div className="h-[220px]">{children}</div>}
    </Card>
  );
}

export const chartTheme = { C, tipStyle, axis };
const dShort = (d: string) => formatBRShort(d);

export function AccuracyChart({ s }: { s: Stats }) {
  const pts = s.daily.filter((d) => d.attempts > 0 || d.cumulativeRate !== null).map((d) => ({ date: d.date, taxa: d.cumulativeRate === null ? null : Math.round(d.cumulativeRate * 100) }));
  const has = s.daily.some((d) => d.attempts > 0);
  return (
    <ChartCard title="Evolução da taxa de acerto" subtitle="Taxa acumulada, últimos 60 dias" empty={!has}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={pts} margin={{ left: -16, right: 8, top: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={dShort} tick={axis} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tipStyle} labelFormatter={(d) => dShort(String(d))} formatter={(v) => [`${v}%`, 'Taxa de acerto']} />
          <Line type="monotone" dataKey="taxa" stroke={C.primary} strokeWidth={2.2} dot={pts.length < 20 ? { r: 3 } : false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function HitsMissesChart({ s }: { s: Stats }) {
  const data = s.daily.slice(-30);
  return (
    <ChartCard title="Acertos e erros ao longo do tempo" subtitle="Tentativas avaliadas por dia, últimos 30 dias" empty={!data.some((d) => d.hits + d.misses > 0)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -24, right: 8, top: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={dShort} tick={axis} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tipStyle} labelFormatter={(d) => dShort(String(d))} cursor={{ fill: 'var(--subtle)' }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="hits" name="Acertos" stackId="a" fill={C.success} radius={[0, 0, 0, 0]} />
          <Bar dataKey="misses" name="Erros" stackId="a" fill={C.danger} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function SolvedPerDayChart({ s }: { s: Stats }) {
  const data = s.daily.slice(-30);
  return (
    <ChartCard title="Questões resolvidas por dia" subtitle="Questões distintas finalizadas, últimos 30 dias" empty={!data.some((d) => d.questions > 0)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -24, right: 8, top: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={dShort} tick={axis} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tipStyle} labelFormatter={(d) => dShort(String(d))} cursor={{ fill: 'var(--subtle)' }} formatter={(v) => [v, 'Questões']} />
          <Bar dataKey="questions" fill={C.primary} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function SubjectRateChart({ s }: { s: Stats }) {
  const data = s.bySubject.filter((x) => x.rate !== null).map((x) => ({ name: x.name, taxa: Math.round((x.rate ?? 0) * 100), color: x.color, resolvidas: x.solved, tentativas: x.attempts }));
  return (
    <ChartCard title="Taxa de acerto por matéria" subtitle="Baseada em tentativas avaliadas" empty={!data.length}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.grid} horizontal={false} />
          <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={axis} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" width={92} tick={axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} formatter={(v, _n, p) => [`${v}% (${(p.payload as { resolvidas: number }).resolvidas} questões)`, 'Acerto']} />
          <Bar dataKey="taxa" radius={[0, 4, 4, 0]}>{data.map((d) => <Cell key={d.name} fill={d.color} />)}</Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function WeeklyReviewsChart({ s }: { s: Stats }) {
  const data = s.reviews.weeklyDone.map((w) => ({ ...w, label: `sem. ${dShort(w.week)}` }));
  return (
    <ChartCard title="Revisões concluídas por semana" subtitle="Últimas 8 semanas" empty={!data.some((d) => d.count > 0)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -24, right: 8, top: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} formatter={(v) => [v, 'Concluídas']} />
          <Bar dataKey="count" fill={C.success} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function StageDistributionChart({ s }: { s: Stats }) {
  const data = s.reviews.byStage;
  return (
    <ChartCard title="Distribuição D1 · D7 · D30" subtitle="Situação de cada etapa" empty={!data.some((d) => d.total > 0)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -24, right: 8, top: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} />
          <XAxis dataKey="stage" tick={axis} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="done" name="Concluídas" stackId="a" fill={C.success} />
          <Bar dataKey="pending" name="Pendentes" stackId="a" fill={C.primary} />
          <Bar dataKey="overdue" name="Atrasadas" stackId="a" fill={C.danger} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function StudyTimeChart({ s }: { s: Stats }) {
  const data = s.productivity.studyTime;
  return (
    <ChartCard title="Tempo dedicado aos estudos" subtitle="Minutos por dia (resolução + aulas), últimos 30 dias" empty={!data.some((d) => d.solving + d.lessons > 0)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -20, right: 8, top: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={dShort} tick={axis} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis tick={axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tipStyle} labelFormatter={(d) => dShort(String(d))} cursor={{ fill: 'var(--subtle)' }} formatter={(v) => [`${v} min`]} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="solving" name="Resolução de questões" stackId="a" fill={C.primary} />
          <Bar dataKey="lessons" name="Aulas" stackId="a" fill={C.warn} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function ErrorReasonsChart({ s }: { s: Stats }) {
  const data = s.errorReasons.map((e) => ({ name: label(ERROR_REASONS, e.reason), count: e.count }));
  return (
    <ChartCard title="Motivos dos erros" subtitle="Classificação feita ao finalizar tentativas" empty={!data.length}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.grid} horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" width={150} tick={axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--subtle)' }} formatter={(v) => [v, 'Erros']} />
          <Bar dataKey="count" fill={C.danger} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** Histórico de atividade (estilo "contribuições"): 12 semanas, só dados reais. */
export function ActivityHeatmap({ s }: { s: Stats }) {
  const today = s.today || todayLocal();
  const weeks = 14;
  const lastSat = addDays(today, 6 - weekday(today));
  const start = addDays(lastSat, -(weeks * 7 - 1));
  const cols = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
  const max = Math.max(1, ...Object.values(s.productivity.activity));
  const total = Object.entries(s.productivity.activity).filter(([d]) => d >= start && d <= today).reduce((a, [, n]) => a + n, 0);
  const shade = (n: number) => (n === 0 ? 'bg-subtle' : n / max > 0.66 ? 'bg-primary' : n / max > 0.33 ? 'bg-primary/60' : 'bg-primary/30');
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-baseline justify-between"><div><h3 className="text-[14px] font-semibold">Histórico de atividade</h3><p className="text-[12px] text-muted">Tentativas finalizadas, aulas registradas e revisões concluídas</p></div><span className="text-[12px] text-muted">{total} atividades em {weeks} semanas</span></div>
      <div className="flex gap-1 overflow-x-auto pb-1">
        {cols.map((col, i) => (
          <div key={i} className="flex flex-col gap-1">
            {col.map((d) => { const n = s.productivity.activity[d] ?? 0; return <div key={d} title={`${formatBRShort(d)}: ${n} atividade(s)`} className={cn('h-4 w-4 rounded-[4px]', d > today ? 'opacity-0' : shade(n), d === today && 'ring-1 ring-primary')} />; })}
          </div>
        ))}
      </div>
    </Card>
  );
}
