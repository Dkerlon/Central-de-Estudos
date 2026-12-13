'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, CalendarClock, Check, FileDown, RotateCcw } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { REVIEW_RATINGS } from '@/lib/constants';
import { formatBR, relativeDay, todayLocal } from '@/lib/dates';
import type { FormulaItem, ReviewItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Button, Card, ErrorState, Field, PageHeader, Skeleton, SubjectBadge, Textarea } from '@/components/ui';
import { RichView } from '@/components/editor';
import { FormulaCard } from '@/components/formula-card';
import { RescheduleDialog, StageBadge, StatusBadge } from '@/components/review-bits';
import { ImproveLessonField, ImproveWithClaude } from '@/components/ai-improve';

type ReviewFull = Omit<ReviewItem, 'lesson'> & { lesson: ReviewItem['lesson'] & { summaryHtml: string; notesHtml: string; keyConceptsHtml: string; formulas: FormulaItem[] } };

export default function ReviewFlowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params);
  const router = useRouter();
  const { data: r, error, mutate } = useApi<ReviewFull>(`/api/reviews/${id}`);
  const [recalled, setRecalled] = React.useState('');
  const [difficulty, setDifficulty] = React.useState('');
  const [rating, setRating] = React.useState<string>('');
  const [busy, setBusy] = React.useState(false);
  const [resched, setResched] = React.useState(false);
  const today = todayLocal();

  const loadedFor = React.useRef('');
  React.useEffect(() => {
    if (r && loadedFor.current !== r.id + r.status) {
      loadedFor.current = r.id + r.status;
      setRecalled(r.recalledNotes);
      setDifficulty(r.difficultyNote);
      setRating(r.rating ?? '');
    }
  }, [r]);

  if (error) return <ErrorState message={error.message} />;
  if (!r) return <Skeleton className="h-[500px]" />;
  const done = r.effectiveStatus === 'DONE';
  const dirty = done && (recalled !== r.recalledNotes || difficulty !== r.difficultyNote);
  const saveNotes = async () => {
    try {
      await api(`/api/reviews/${id}/notes`, { method: 'PATCH', body: { recalledNotes: recalled, difficultyNote: difficulty } });
      toast.success('Anotações salvas.');
      await mutate();
    } catch (e) { toast.error((e as Error).message); }
  };

  const complete = async () => {
    if (!rating) { toast.error('Escolha como foi a revisão: fácil, razoável ou difícil.'); return; }
    setBusy(true);
    try {
      await api(`/api/reviews/${id}/complete`, { body: { rating, recalledNotes: recalled, difficultyNote: difficulty } });
      toast.success(`Revisão ${r.stage} concluída!`);
      await refreshAll();
      const all = await api<ReviewItem[]>('/api/reviews');
      const next = all.filter((x) => x.effectiveStatus !== 'DONE' && x.scheduledDate <= today && x.id !== id).sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))[0];
      if (next) toast('Próxima revisão pendente', { description: next.lesson.title, action: { label: 'Abrir', onClick: () => router.push(`/revisoes/${next.id}`) } });
      router.push('/revisoes');
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  };

  const reopen = async () => {
    try {
      await api(`/api/reviews/${id}/reopen`, { body: {} });
      toast.success('Revisão reaberta.');
      await mutate();
      void refreshAll();
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <>
      <PageHeader
        back={<Link href="/revisoes" className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Revisões</Link>}
        title={<span className="flex items-center gap-3"><StageBadge stage={r.stage} />{r.lesson.title}</span>}
        subtitle={<span className="flex flex-wrap items-center gap-1.5"><SubjectBadge subject={r.lesson.subject} /><StatusBadge status={r.effectiveStatus} /><span>Programada para {formatBR(r.scheduledDate)} ({relativeDay(r.scheduledDate, today)})</span><span>· Estudada em {formatBR(r.lesson.studiedOn)}</span></span>}
        actions={<>{!done && <Button variant="outline" onClick={() => setResched(true)}><CalendarClock className="h-4 w-4" /> Reagendar</Button>}<Link href={`/aulas/${r.lessonId}/imprimir?revisao=${r.id}`} target="_blank"><Button variant="outline"><FileDown className="h-4 w-4" /> PDF</Button></Link><Link href={`/aulas/${r.lessonId}`}><Button variant="ghost">Abrir aula</Button></Link></>}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Card className="p-5"><h2 className="mb-2 text-[12px] font-semibold tracking-wide text-muted uppercase">Resumo da aula</h2><RichView html={r.lesson.summaryHtml} empty={<p className="text-muted">Esta aula não tem resumo.</p>} />{r.lesson.summaryHtml && <div className="mt-3"><ImproveLessonField lessonId={r.lessonId} field="summaryHtml" current={r.lesson.summaryHtml} onSaved={() => mutate()} /></div>}</Card>
          {r.lesson.notesHtml && <Card className="p-5"><h2 className="mb-2 text-[12px] font-semibold tracking-wide text-muted uppercase">Anotações</h2><RichView html={r.lesson.notesHtml} /><div className="mt-3"><ImproveLessonField lessonId={r.lessonId} field="notesHtml" current={r.lesson.notesHtml} onSaved={() => mutate()} /></div></Card>}
          {(r.lesson.keyConceptsHtml || r.lesson.formulas.length > 0) && (
            <Card className="space-y-3 p-5">
              <h2 className="text-[12px] font-semibold tracking-wide text-muted uppercase">Fórmulas e conceitos</h2>
              {r.lesson.keyConceptsHtml && <><RichView html={r.lesson.keyConceptsHtml} /><ImproveLessonField lessonId={r.lessonId} field="keyConceptsHtml" current={r.lesson.keyConceptsHtml} onSaved={() => mutate()} /></>}
              {r.lesson.formulas.map((f) => <FormulaCard key={f.id} formula={{ ...f, tags: [], questions: [], questionCount: 0, subject: null, topic: null }} compact />)}
            </Card>
          )}
        </div>

        <aside>
          <Card className="sticky top-20 space-y-4 p-5">
            <h2 className="text-[15px] font-semibold">{done ? 'Revisão concluída' : 'Como foi a revisão?'}</h2>
            <Field label="O que você lembrou"><Textarea rows={4} value={recalled} onChange={(e) => setRecalled(e.target.value)} placeholder="Antes de reler, escreva com suas palavras o que se lembra…" /><div className="mt-2"><ImproveWithClaude reviewId={id} field="recalledNotes" value={recalled} onApply={setRecalled} /></div></Field>
            <Field label="Dificuldades"><Textarea rows={3} value={difficulty} onChange={(e) => setDifficulty(e.target.value)} placeholder="O que esqueceu ou confundiu?" /><div className="mt-2"><ImproveWithClaude reviewId={id} field="difficultyNote" value={difficulty} onApply={setDifficulty} /></div></Field>
            <Field label="Avaliação" required>
              <div className="grid gap-1.5">
                {REVIEW_RATINGS.map((o) => (
                  <button key={o.value} type="button" disabled={done} onClick={() => setRating(o.value)} aria-pressed={rating === o.value} className={cn('rounded-lg border px-3 py-2 text-left transition disabled:cursor-default', rating === o.value ? (o.value === 'EASY' ? 'border-success bg-success-soft' : o.value === 'OK' ? 'border-warn bg-warn-soft' : 'border-danger bg-danger-soft') : 'border-border hover:border-primary/50')}>
                    <div className="text-[14px] font-medium">{o.label}</div>
                    <div className="text-[12.5px] text-muted">{o.hint}</div>
                  </button>
                ))}
              </div>
            </Field>
            {done ? (
              <div className="space-y-2"><p className="text-[12.5px] text-muted">Concluída em {formatBR(r.completedOn)}.</p>{dirty && <Button variant="primary" className="w-full justify-center" onClick={saveNotes}><Check className="h-4 w-4" /> Salvar anotações</Button>}<Button onClick={reopen}><RotateCcw className="h-4 w-4" /> Reabrir revisão</Button></div>
            ) : (
              <Button variant="primary" size="lg" className="w-full justify-center" loading={busy} onClick={complete}><Check className="h-4 w-4" /> Concluir revisão {r.stage}</Button>
            )}
            <p className="text-[12px] text-muted">A avaliação fica registrada para as estatísticas e para uma futura revisão adaptativa.</p>
          </Card>
        </aside>
      </div>
      <RescheduleDialog open={resched} review={r} onClose={() => setResched(false)} onDone={() => mutate()} />
    </>
  );
}
