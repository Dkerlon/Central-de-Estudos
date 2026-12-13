'use client';
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useApi } from '@/lib/api';
import type { QuestionDetail } from '@/lib/types';
import { ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { QuestionForm } from '@/components/question-form';

export default function EditQuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params);
  const { data, error } = useApi<QuestionDetail>(`/api/questions/${id}`);
  if (error) return <ErrorState message={error.message} />;
  if (!data) return <Skeleton className="h-96" />;
  return (
    <>
      <PageHeader back={<Link href={`/questoes/${id}`} className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Voltar à questão</Link>} title="Editar questão" />
      <QuestionForm question={data} key={data.id} />
    </>
  );
}
