'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, Layers, Play, Plus, Sparkles } from 'lucide-react';
import { useApi } from '@/lib/api';
import { formatBR } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { Button, Card } from './ui';
import { FlashcardDialog } from './flashcard-form';
import { ClaudeNotice, GenerateForm } from './flashcard-generate';

export type LessonFcStats = { total: number; pending: number; mastered: number; hard: number; lastReviewDate: string | null };

/** Seções da aula: "Flashcards desta aula" (contagens e atalhos) e "Gerar flashcards com Claude". */
export function LessonFlashcards({ lesson }: { lesson: { id: string; title: string; subjectId: string | null; topicId: string | null; subtopicId: string | null } }) {
  const router = useRouter();
  const { data: s, mutate } = useApi<LessonFcStats>(`/api/flashcards/lesson/${lesson.id}`);
  const [adding, setAdding] = React.useState(false);
  const [gen, setGen] = React.useState(false);
  const defaults = React.useMemo(() => ({ lessonId: lesson.id, subjectId: lesson.subjectId, topicId: lesson.topicId, subtopicId: lesson.subtopicId }), [lesson]);
  const cell = (label: string, v: React.ReactNode, tone?: string) => <div className="rounded-xl bg-subtle px-3 py-2"><div className="text-[11.5px] font-medium text-muted">{label}</div><div className={cn('text-[19px] leading-tight font-semibold tabular-nums', tone)}>{v}</div></div>;
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2"><Layers className="h-4 w-4 text-primary" /><h2 className="text-[13px] font-semibold text-muted uppercase">Flashcards desta aula</h2></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {cell('Total de cartões', s?.total ?? '—')}
        {cell('Pendentes', s?.pending ?? '—', s?.pending ? 'text-primary' : undefined)}
        {cell('Dominados', s?.mastered ?? '—', 'text-success')}
        {cell('Difíceis', s?.hard ?? '—', s?.hard ? 'text-danger' : undefined)}
        {cell('Última revisão', s?.lastReviewDate ? formatBR(s.lastReviewDate).slice(0, 5) : '—')}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Adicionar flashcard</Button>
        <Button variant="outline" size="sm" onClick={() => setGen((g) => !g)} aria-expanded={gen}><Sparkles className="h-4 w-4" /> Gerar flashcards com Claude</Button>
        <Link href={`/flashcards/revisar?lesson=${lesson.id}`}><Button variant="primary" size="sm" disabled={!s?.pending}><Play className="h-4 w-4" /> Revisar flashcards desta aula</Button></Link>
        <Link href={`/flashcards?tab=cards&lesson=${lesson.id}`}><Button variant="ghost" size="sm" disabled={!s?.total}>Ver todos os cartões</Button></Link>
      </div>

      {gen && (
        <div className="anim-fade mt-4 rounded-xl border border-border p-4">
          <h3 className="mb-3 flex items-center gap-2 text-[14.5px] font-semibold"><Sparkles className="h-4 w-4 text-primary" /> Gerar flashcards com Claude <ChevronDown className="ml-auto h-4 w-4 text-muted" /></h3>
          <ClaudeNotice />
          <GenerateForm lesson={{ id: lesson.id, title: lesson.title, subjectId: lesson.subjectId }} compact onStarted={(g) => router.push(`/flashcards/gerar?g=${g.id}`)} />
        </div>
      )}
      <FlashcardDialog open={adding} editing={null} defaults={defaults} onClose={() => setAdding(false)} onSaved={() => void mutate()} />
    </Card>
  );
}
