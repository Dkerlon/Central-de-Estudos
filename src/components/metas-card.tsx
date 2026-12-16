'use client';
import Link from 'next/link';
import { Flag, Flame } from 'lucide-react';
import { useApi } from '@/lib/api';
import { formatBR } from '@/lib/dates';
import { Card } from './ui';

type Metas = {
  enemDate: string; daysLeft: number; weeksLeft: number; goals: { questions: number; essays: number; lessons: number }; done: { questions: number; essays: number; lessons: number };
  pace: { questions: number; essays: number; lessons: number }; projection: { questions: { atPace: number; atGoal: number }; essays: { atPace: number; atGoal: number } }; daysLeftInWeek: number;
};

/** Contagem regressiva para o ENEM + progresso das metas da semana e projeção pelo ritmo atual. */
export function MetasCard() {
  const { data: m } = useApi<Metas>('/api/metas');
  if (!m) return null;
  const rows = [
    { key: 'questions', label: 'Questões', href: '/questoes' }, { key: 'essays', label: 'Redações', href: '/redacao' }, { key: 'lessons', label: 'Aulas', href: '/aulas' },
  ] as const;
  const behind = m.pace.questions > 0 && m.projection.questions.atPace < m.projection.questions.atGoal * 0.8;
  return (
    <Card className="mb-5 grid gap-4 p-4 lg:grid-cols-[220px_1fr]">
      <div className="flex items-center gap-3 border-b border-border pb-3 lg:border-r lg:border-b-0 lg:pr-4 lg:pb-0">
        <Flag className="h-8 w-8 text-primary" />
        <div>
          <div className="text-[30px] leading-none font-semibold tabular-nums">{Math.max(0, m.daysLeft)}</div>
          <div className="text-[12px] text-muted">dias para o ENEM · {formatBR(m.enemDate)}</div>
          <div className="text-[11.5px] text-muted">≈ {m.weeksLeft} semanas</div>
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold"><Flame className="h-4 w-4 text-primary" /> Metas desta semana</div>
        <div className="grid gap-3 sm:grid-cols-3">
          {rows.map((r) => {
            const goal = m.goals[r.key]; const done = m.done[r.key]; const pct = goal ? Math.min(100, Math.round((done / goal) * 100)) : 100;
            const left = Math.max(0, goal - done);
            return (
              <Link key={r.key} href={r.href} className="block rounded-lg border border-border p-3 hover:bg-subtle">
                <div className="flex items-baseline justify-between text-[13px]"><span>{r.label}</span><span className="tabular-nums"><b>{done}</b> / {goal}</span></div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-subtle"><div className={`h-full rounded-full ${pct >= 100 ? 'bg-success' : 'bg-primary'}`} style={{ width: `${pct}%` }} /></div>
                <div className="mt-1 text-[11.5px] text-muted">{left === 0 ? 'Meta batida!' : `faltam ${left} · ~${Math.ceil(left / m.daysLeftInWeek)}/dia`}</div>
              </Link>
            );
          })}
        </div>
        <p className="mt-2 text-[12px] text-muted">
          No seu ritmo das últimas 4 semanas ({Math.round(m.pace.questions)} questões/semana) você chega a <b>{m.projection.questions.atPace}</b> questões resolvidas até o ENEM; mantendo a meta, <b>{m.projection.questions.atGoal}</b>.
          {behind && <span className="text-warn"> Você está abaixo da meta: aumente o ritmo.</span>}
        </p>
      </div>
    </Card>
  );
}
