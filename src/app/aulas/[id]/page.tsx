'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, CalendarClock, FileDown, Pencil, Play, Trash2 } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { formatBR, relativeDay, todayLocal } from '@/lib/dates';
import { REVIEW_RATINGS, label } from '@/lib/constants';
import type { LessonDetail, ReviewItem } from '@/lib/types';
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, SubjectBadge, useConfirm } from '@/components/ui';
import { RichView } from '@/components/editor';
import { ImproveLessonField } from '@/components/ai-improve';
import { FormulaCard } from '@/components/formula-card';
import { RescheduleDialog, StageBadge, StatusBadge } from '@/components/review-bits';

export default function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params);
  const router = useRouter();
  const confirm = useConfirm();
  const { data: l, error, mutate: mutateLesson } = useApi<LessonDetail>(`/api/lessons/${id}`);
  const { data: reviews, mutate } = useApi<ReviewItem[]>(`/api/reviews?lessonId=${id}`);
  const [resched, setResched] = React.useState<ReviewItem | null>(null);
  if (error) return <ErrorState message={error.message} />;
  if (!l) return <Skeleton className="h-[500px]" />;
  const today = todayLocal();

  const remove = async () => {
    if (!(await confirm({ title: 'Excluir aula?', description: 'A aula e suas revisões saem do calendário. Você pode restaurá-la em Configurações → Lixeira.', confirmLabel: 'Excluir', danger: true }))) return;
    try {
      await api(`/api/lessons/${id}`, { method: 'DELETE' });
      toast.success('Aula movida para a lixeira.');
      await refreshAll();
      router.push('/aulas');
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <>
      <PageHeader
        back={<Link href="/aulas" className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Aulas</Link>}
        title={l.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-1.5">
            <SubjectBadge subject={l.subject} />
            {l.topic && <Badge>{l.topic.name}{l.subtopic ? ` › ${l.subtopic.name}` : ''}</Badge>}
            <span>Estudada em {formatBR(l.studiedOn)}</span>
            {l.studyMinutes ? <span>· {l.studyMinutes} min</span> : null}
            {l.tags.map((t) => <Badge key={t.id}>#{t.name}</Badge>)}
          </span>
        }
        actions={<><Link href={`/aulas/${id}/imprimir`} target="_blank"><Button variant="outline"><FileDown className="h-4 w-4" /> PDF</Button></Link><Link href={`/aulas/${id}/editar`}><Button><Pencil className="h-4 w-4" /> Editar</Button></Link><Button variant="ghost" className="text-danger" onClick={remove}><Trash2 className="h-4 w-4" /> Excluir</Button></>}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="space-y-5">
          <Card className="p-5"><h2 className="mb-2 text-[13px] font-semibold text-muted uppercase">Resumo</h2><RichView html={l.summaryHtml} empty={<p className="text-muted">Sem resumo.</p>} />{l.summaryHtml && <div className="mt-3"><ImproveLessonField lessonId={l.id} field="summaryHtml" current={l.summaryHtml} onSaved={() => mutateLesson()} /></div>}</Card>
          {l.notesHtml && <Card className="p-5"><h2 className="mb-2 text-[13px] font-semibold text-muted uppercase">Anotações pessoais</h2><RichView html={l.notesHtml} /><div className="mt-3"><ImproveLessonField lessonId={l.id} field="notesHtml" current={l.notesHtml} onSaved={() => mutateLesson()} /></div></Card>}
          {(l.keyConceptsHtml || l.formulas.length > 0) && (
            <Card className="space-y-3 p-5">
              <h2 className="text-[13px] font-semibold text-muted uppercase">Fórmulas e conceitos importantes</h2>
              {l.keyConceptsHtml && <><RichView html={l.keyConceptsHtml} /><div className="mt-3"><ImproveLessonField lessonId={l.id} field="keyConceptsHtml" current={l.keyConceptsHtml} onSaved={() => mutateLesson()} /></div></>}
              {l.formulas.map((f) => <FormulaCard key={f.id} formula={{ ...f, tags: [], questions: [], questionCount: 0 }} compact />)}
            </Card>
          )}
        </div>
        <aside>
          <Card className="p-4">
            <h2 className="mb-3 flex items-center gap-2 text-[14px] font-semibold"><CalendarClock className="h-4 w-4" /> Revisões</h2>
            <ul className="space-y-3">
              {(reviews ?? []).map((r) => (
                <li key={r.id} className="rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between"><StageBadge stage={r.stage} /><StatusBadge status={r.effectiveStatus} /></div>
                  <div className="mt-2 text-[13.5px] font-medium">{formatBR(r.scheduledDate)} <span className="font-normal text-muted">({relativeDay(r.scheduledDate, today)})</span></div>
                  {r.scheduledDate !== r.originalDate && <div className="text-[12px] text-muted">Original: {formatBR(r.originalDate)}</div>}
                  {r.rating && <div className="text-[12px] text-muted">Avaliação: {label(REVIEW_RATINGS, r.rating)} · concluída em {formatBR(r.completedOn)}</div>}
                  <div className="mt-2 flex gap-2">
                    <Link href={`/revisoes/${r.id}`}><Button size="sm" variant={r.effectiveStatus === 'DONE' ? 'outline' : 'primary'}><Play className="h-3.5 w-3.5" /> {r.effectiveStatus === 'DONE' ? 'Ver' : 'Iniciar'}</Button></Link>
                    {r.effectiveStatus !== 'DONE' && <Button size="sm" variant="outline" onClick={() => setResched(r)}>Reagendar</Button>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
      <RescheduleDialog open={!!resched} review={resched} onClose={() => setResched(null)} onDone={() => mutate()} />
    </>
  );
}
