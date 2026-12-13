'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertTriangle, ClipboardList, Settings as SettingsIcon, Sparkles } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { formatBR } from '@/lib/dates';
import { generating, type SimuladoRow } from '@/lib/simulados';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Segmented, Select, Skeleton } from '@/components/ui';
import { AI_EFFORT_OPTIONS, AI_MODEL_OPTIONS } from '@/components/ai-chat';

export const StatusBadge = ({ s }: { s: SimuladoRow['status'] }) => (s === 'READY' ? <Badge tone="success">Pronto</Badge> : s === 'GENERATING' ? <Badge tone="primary">Gerando…</Badge> : <Badge tone="danger">Falhou</Badge>);

export default function SimuladosPage() {
  const { data, error, mutate } = useApi<SimuladoRow[]>('/api/simulados', { refreshInterval: (d) => (generating(d) ? 3000 : 0) });
  const [open, setOpen] = React.useState(false);
  if (error) return <ErrorState message={error.message} />;
  return (
    <>
      <PageHeader
        title="Simulados"
        subtitle="Questões no estilo ENEM geradas pelo Claude a partir das aulas que você registrou. Todo domingo o simulado da semana anterior é montado sozinho."
        actions={<><Link href="/configuracoes"><Button variant="ghost" size="sm"><SettingsIcon className="h-4 w-4" /> Automático</Button></Link><Button variant="primary" onClick={() => setOpen(true)}><Sparkles className="h-4 w-4" /> Gerar simulado</Button></>}
      />
      {!data ? <Skeleton className="h-48" /> : data.length === 0 ? (
        <EmptyState icon={ClipboardList} title="Nenhum simulado ainda" description="Registre aulas durante a semana; ao abrir o app no domingo o simulado é gerado. Ou gere um agora." action={<Button variant="primary" onClick={() => setOpen(true)}><Sparkles className="h-4 w-4" /> Gerar simulado</Button>} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((s) => (
            <Link key={s.id} href={`/simulados/${s.id}`}>
              <Card className="space-y-2 p-4 transition hover:border-primary/50">
                <div className="flex items-start justify-between gap-2"><h2 className="text-[15px] font-semibold">{s.title}</h2><StatusBadge s={s.status} /></div>
                <p className="text-[12.5px] text-muted">{s.scope === 'WEEK' ? `${formatBR(s.weekStart)} a ${formatBR(s.weekEnd)}` : 'Todo o conteúdo'} · {s.lessonCount} aula{s.lessonCount === 1 ? '' : 's'} · gerado em {new Date(s.createdAt).toLocaleDateString('pt-BR')}</p>
                {s.status === 'GENERATING' ? (
                  <div><div className="h-1.5 overflow-hidden rounded-full bg-subtle"><div className="h-full bg-primary transition-all" style={{ width: `${Math.round((100 * s.done) / Math.max(s.total, 1))}%` }} /></div><p className="mt-1 text-[12px] text-muted">{s.done} de {s.total} questões</p></div>
                ) : (
                  <p className="text-[13px] tabular-nums">{s.questionCount} questões · {s.answered} respondidas · <span className="text-success">{s.correct} acertos</span>{s.answered > 0 && ` (${Math.round((100 * s.correct) / s.answered)}%)`}</p>
                )}
                {s.error && <p className="flex items-start gap-1.5 text-[12.5px] text-danger"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{s.error}</p>}
              </Card>
            </Link>
          ))}
        </div>
      )}
      <GenerateDialog open={open} onClose={() => setOpen(false)} onStarted={() => { void mutate(); void refreshAll(); }} />
    </>
  );
}

function GenerateDialog({ open, onClose, onStarted }: { open: boolean; onClose: () => void; onStarted: () => void }) {
  const router = useRouter();
  const [scope, setScope] = React.useState<'WEEK' | 'ALL'>('WEEK');
  const [count, setCount] = React.useState('');
  const [model, setModel] = React.useState('sonnet');
  const [effort, setEffort] = React.useState('high');
  const [busy, setBusy] = React.useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const sim = await api<SimuladoRow>('/api/simulados', { body: { scope, model, effort, ...(count ? { count: Number(count) } : {}) } });
      toast.success('Geração iniciada. Leva alguns minutos.');
      onStarted();
      onClose();
      router.push(`/simulados/${sim.id}`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Gerar simulado" description="O Claude monta questões ENEM com texto-base, 5 alternativas, gabarito e justificativa."
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} onClick={go}><Sparkles className="h-4 w-4" /> Gerar</Button></>}>
      <div className="space-y-4">
        <Field label="Conteúdo"><Segmented value={scope} onChange={setScope} options={[{ value: 'WEEK', label: 'Semana atual (dom–sáb)' }, { value: 'ALL', label: 'Todo o conteúdo' }]} /></Field>
        <Field label="Quantidade de questões" hint="Vazio = 3 por aula (entre 6 e 30)."><Input type="number" min={3} max={45} value={count} onChange={(e) => setCount(e.target.value)} className="w-28" placeholder="auto" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Modelo"><Select value={model} onChange={(e) => setModel(e.target.value)}>{AI_MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
          <Field label="Esforço"><Select value={effort} onChange={(e) => setEffort(e.target.value)}>{AI_EFFORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
        </div>
      </div>
    </Dialog>
  );
}
