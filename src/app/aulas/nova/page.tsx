'use client';
import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { isValidYmd } from '@/lib/dates';
import { PageHeader, Skeleton } from '@/components/ui';
import { LessonForm, type LessonPrefill } from '@/components/lesson-form';

export default function NewLessonPage() {
  return <React.Suspense fallback={<Skeleton className="h-96" />}><Inner /></React.Suspense>;
}

function Inner() {
  const sp = useSearchParams();
  // Vindo do Cronograma Semanal: matéria, assunto e data já preenchidos (o formulário é o mesmo de sempre).
  const prefill = React.useMemo<LessonPrefill | undefined>(() => {
    const session = sp.get('session');
    const title = sp.get('title');
    if (!session && !title) return undefined;
    const date = sp.get('date');
    const minutes = sp.get('minutes');
    return {
      title: title ?? '', subjectId: sp.get('subjectId'), topicId: sp.get('topicId'),
      ...(isValidYmd(date) ? { studiedOn: date } : {}), ...(minutes && /^\d+$/.test(minutes) ? { studyMinutes: minutes } : {}), sessionId: session ?? undefined,
    };
  }, [sp]);
  return (
    <>
      <PageHeader back={<Link href={prefill?.sessionId ? '/cronograma' : '/aulas'} className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> {prefill?.sessionId ? 'Cronograma' : 'Aulas'}</Link>} title="Registrar aula" subtitle="Ao salvar, o aplicativo agenda as revisões D1, D7 e D30 automaticamente." />
      <LessonForm prefill={prefill} />
    </>
  );
}
