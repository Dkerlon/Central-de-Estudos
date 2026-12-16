'use client';
import Link from 'next/link';
import { CalendarClock, CheckCircle2, Languages, NotebookPen } from 'lucide-react';
import { useApi } from '@/lib/api';
import { formatBR } from '@/lib/dates';
import { ERROR_INTERVALS } from '@/lib/error-srs';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { StageBadge } from '@/components/review-bits';

export type Treino = {
  today: string; total: number; questionsTotal: number; questionsUpcoming: number;
  questions: { id: string; title: string; subject: { name: string; color: string } | null; topic: string | null; box: number; dueDate: string; lateDays: number }[];
  reviews: { id: string; stage: string; scheduledDate: string; status: string; lesson: { id: string; title: string; subject: { name: string; color: string } | null } }[];
  vocab: { pending: number };
  theory: { pending: number };
};

export default function TreinoPage() {
  const { data: t, error, mutate } = useApi<Treino>('/api/treino');
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (!t) return <Skeleton className="h-64" />;
  return (
    <>
      <PageHeader title="Treino do dia" subtitle="Tudo o que vence hoje em um só lugar: questões erradas, revisões de aulas e flashcards." />
      {t.total === 0 && <EmptyState icon={CheckCircle2} title="Tudo em dia!" description={`Nada vence hoje.${t.questionsUpcoming ? ` ${t.questionsUpcoming} questão(ões) errada(s) voltam nos próximos dias.` : ''}`} />}
      {t.questionsTotal > 0 && (
        <Section icon={NotebookPen} title={`Questões que você errou (${t.questionsTotal})`} hint={`Voltam em ${ERROR_INTERVALS.join(', ')} dias após cada acerto seguido; errar reinicia. Acertar 5 vezes seguidas tira a questão da fila.`}>
          {t.questions.map((q) => (
            <Row key={q.id} href={`/questoes/${q.id}/resolver`} title={q.title} sub={[q.subject?.name, q.topic].filter(Boolean).join(' · ')} color={q.subject?.color}
              right={<><Badge tone={q.lateDays > 0 ? 'danger' : 'primary'}>{q.lateDays > 0 ? `${q.lateDays}d atrasada` : 'hoje'}</Badge><Badge>{q.box + 1}/{ERROR_INTERVALS.length}</Badge></>} />
          ))}
        </Section>
      )}
      {t.reviews.length > 0 && (
        <Section icon={CalendarClock} title={`Revisões de aulas (${t.reviews.length})`} action={<Link href="/revisoes"><Button size="sm" variant="outline">Abrir revisões</Button></Link>}>
          {t.reviews.map((r) => (
            <Row key={r.id} href={`/revisoes/${r.id}`} title={r.lesson.title} sub={`${r.lesson.subject?.name ?? ''} · prevista para ${formatBR(r.scheduledDate)}`} color={r.lesson.subject?.color}
              right={<><StageBadge stage={r.stage} />{r.status === 'OVERDUE' && <Badge tone="danger">atrasada</Badge>}</>} />
          ))}
        </Section>
      )}
      {t.vocab.pending + t.theory.pending > 0 && (
        <Section icon={Languages} title={`Flashcards (${t.vocab.pending + t.theory.pending} cartões)`} action={<Link href="/flashcards/revisar"><Button size="sm" variant="primary">Revisar agora</Button></Link>}>
          <p className="px-4 py-3 text-[13.5px] text-muted">{t.vocab.pending} de vocabulário e {t.theory.pending} de conhecimentos teóricos, entre novos e vencidos.</p>
        </Section>
      )}
    </>
  );
}

function Section({ icon: Icon, title, hint, action, children }: { icon: React.ComponentType<{ className?: string }>; title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="mb-4 overflow-hidden">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3"><Icon className="h-4 w-4 text-primary" /><h2 className="text-[14.5px] font-semibold">{title}</h2><span className="flex-1" />{action}</div>
      {hint && <p className="border-b border-border bg-subtle px-4 py-1.5 text-[12px] text-muted">{hint}</p>}
      <div className="divide-y divide-border">{children}</div>
    </Card>
  );
}

function Row({ href, title, sub, color, right }: { href: string; title: string; sub?: string; color?: string; right?: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-subtle">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color ?? 'var(--muted)' }} />
      <div className="min-w-0 flex-1"><div className="truncate text-[14px] font-medium">{title}</div>{sub && <div className="truncate text-[12px] text-muted">{sub}</div>}</div>
      <div className="flex items-center gap-1.5">{right}</div>
    </Link>
  );
}
