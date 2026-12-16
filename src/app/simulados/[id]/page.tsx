'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, Check, Clock, Play, Trash2, X } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { formatBR, formatDuration } from '@/lib/dates';
import { DIFFICULTIES } from '@/lib/constants';
import { generating, type SimuladoFull } from '@/lib/simulados';
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, SubjectBadge, useConfirm } from '@/components/ui';
import { StatusBadge } from '../page';

export default function SimuladoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params);
  const router = useRouter();
  const confirm = useConfirm();
  const { data: s, error } = useApi<SimuladoFull>(`/api/simulados/${id}`, { refreshInterval: (d) => (generating(d) ? 3000 : 0) });
  if (error) return <ErrorState message={error.message} />;
  if (!s) return <Skeleton className="h-96" />;
  const next = s.items.find((i) => i.attempts === 0) ?? s.items[0];
  const remove = async () => {
    const ok = await confirm({ title: 'Excluir simulado?', description: 'As questões geradas vão para a lixeira junto com o simulado. Suas tentativas nelas ficam preservadas no histórico.', confirmLabel: 'Excluir', danger: true });
    if (!ok) return;
    await api(`/api/simulados/${id}?questoes=1`, { method: 'DELETE' });
    toast.success('Simulado excluído.');
    void refreshAll();
    router.push('/simulados');
  };
  return (
    <>
      <PageHeader
        back={<Link href="/simulados" className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Simulados</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{s.title}<StatusBadge s={s.status} /></span>}
        subtitle={`${s.scope === 'WEEK' ? `${formatBR(s.weekStart)} a ${formatBR(s.weekEnd)}` : 'Todo o conteúdo'} · ${s.lessonCount} aula${s.lessonCount === 1 ? '' : 's'} · ${s.model} (esforço ${s.effort})`}
        actions={<>{s.status === 'READY' && s.items.length > 0 && <Link href={`/simulados/${id}/prova`}><Button variant="outline"><Clock className="h-4 w-4" /> Modo prova</Button></Link>}{next && s.status !== 'FAILED' && <Link href={`/questoes/${next.id}/resolver`}><Button variant="primary"><Play className="h-4 w-4" /> {s.answered ? 'Continuar' : 'Começar'}</Button></Link>}<Button variant="ghost" onClick={remove}><Trash2 className="h-4 w-4" /> Excluir</Button></>}
      />
      {s.status === 'GENERATING' && (
        <Card className="mb-4 p-4"><div className="h-2 overflow-hidden rounded-full bg-subtle"><div className="h-full bg-primary transition-all" style={{ width: `${Math.round((100 * s.done) / Math.max(s.total, 1))}%` }} /></div><p className="mt-2 text-[13px] text-muted">Gerando… {s.done} de {s.total} questões prontas. Você pode sair desta página; a geração continua.</p></Card>
      )}
      {s.error && <Card className="mb-4 border-danger/40 bg-danger-soft p-4 text-[13.5px] text-danger" role="alert">{s.error}</Card>}

      {s.items.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="divide-y divide-border">
            {s.items.map((i) => (
              <Link key={i.id} href={`/questoes/${i.id}/resolver`} className="flex items-center gap-3 px-4 py-3 hover:bg-subtle">
                <span className="w-7 text-[13px] font-semibold text-muted tabular-nums">{i.position}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{i.title}</span><span className="mt-0.5 flex items-center gap-2"><SubjectBadge subject={i.subject ?? undefined} /><Badge>{DIFFICULTIES.find((d) => d.value === i.difficulty)?.label}</Badge></span></span>
                {i.attempts === 0 ? <span className="text-[12.5px] text-muted">pendente</span> : i.lastCorrect ? <span className="flex items-center gap-1 text-[13px] text-success"><Check className="h-4 w-4" /> acertou{i.lastTimeMs ? ` · ${formatDuration(i.lastTimeMs)}` : ''}</span> : <span className="flex items-center gap-1 text-[13px] text-danger"><X className="h-4 w-4" /> errou</span>}
              </Link>
            ))}
          </Card>
          <aside className="space-y-3">
            <Card className="p-4">
              <h2 className="mb-2 text-[12px] font-semibold tracking-wide text-muted uppercase">Desempenho</h2>
              <p className="text-[26px] font-semibold tabular-nums">{s.answered ? `${Math.round((100 * s.correct) / s.answered)}%` : '—'}</p>
              <p className="text-[13px] text-muted">{s.correct} acertos em {s.answered} respondidas · {s.items.length} no total</p>
            </Card>
            <Card className="space-y-2 p-4">
              <h2 className="text-[12px] font-semibold tracking-wide text-muted uppercase">Por matéria</h2>
              {s.bySubject.map((m) => <div key={m.name} className="flex items-center justify-between text-[13px]"><span>{m.name}</span><span className="text-muted tabular-nums">{m.correct}/{m.answered} · {m.total} questões</span></div>)}
            </Card>
          </aside>
        </div>
      )}
    </>
  );
}
