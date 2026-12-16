'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { useApi } from '@/lib/api';
import { formatBR } from '@/lib/dates';
import type { FcCategory, Generation } from '@/lib/flashcards';
import { Badge, Card, PageHeader, Skeleton } from '@/components/ui';
import { ClaudeNotice, GenerateForm, GenerationView } from '@/components/flashcard-generate';

export default function GeneratePage() {
  return <React.Suspense fallback={<Skeleton className="h-96" />}><Inner /></React.Suspense>;
}

const STATUS_TEXT: Record<string, string> = { PREPARING: 'preparando', GENERATING: 'gerando', READY: 'prévia pronta', FAILED: 'falhou', CANCELLED: 'cancelada' };

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const gid = sp.get('g');
  const cat = sp.get('cat') === 'VOCAB' ? 'VOCAB' : ('THEORY' as FcCategory);
  const { data: recent } = useApi<Generation[]>(gid ? null : '/api/flashcards/generations', { refreshInterval: 5000 });

  return (
    <>
      <PageHeader
        back={<Link href="/flashcards" className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Flashcards</Link>}
        title="Gerar flashcards com Claude"
        subtitle="O Claude lê as suas aulas e propõe cartões. Você revisa, edita e aprova — nada é salvo antes disso."
      />
      <ClaudeNotice />
      {gid ? (
        <GenerationView id={gid} onClose={() => router.push('/flashcards/gerar')} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="p-5"><GenerateForm initialCategory={cat} onStarted={(g) => router.push(`/flashcards/gerar?g=${g.id}`)} /></Card>
          <aside>
            <h2 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-muted uppercase"><Sparkles className="h-4 w-4" /> Gerações recentes</h2>
            {!recent ? <Skeleton className="h-24" /> : !recent.length ? <p className="text-[13px] text-muted">Nenhuma geração nos últimos 7 dias.</p> : (
              <ul className="space-y-2">
                {recent.map((g) => (
                  <li key={g.id}><Link href={`/flashcards/gerar?g=${g.id}`}><Card className="p-3 hover:bg-subtle">
                    <div className="flex items-center justify-between gap-2 text-[13px]"><span className="font-medium">{g.generated} de {g.requested} cartões</span><Badge tone={g.status === 'READY' ? 'success' : g.status === 'FAILED' ? 'danger' : 'primary'}>{STATUS_TEXT[g.status]}</Badge></div>
                    <div className="mt-0.5 text-[12px] text-muted">{formatBR(g.createdAt.slice(0, 10))} · {g.category === 'VOCAB' ? 'Vocabulário' : 'Teórico'}</div>
                  </Card></Link></li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
