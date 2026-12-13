'use client';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/ui';
import { QuestionForm } from '@/components/question-form';

export default function NewQuestionPage() {
  return (
    <>
      <PageHeader back={<Link href="/questoes" className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Questões</Link>} title="Nova questão" subtitle="Cadastre o enunciado, o gabarito e as fórmulas-chave. Depois, resolva dentro do próprio aplicativo." />
      <QuestionForm />
    </>
  );
}
