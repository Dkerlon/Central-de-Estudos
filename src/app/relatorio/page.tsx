'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { FileText, Sparkles } from 'lucide-react';
import { api, useApi } from '@/lib/api';
import { addDays, formatBR, startOfWeekW, todayLocal } from '@/lib/dates';
import { Button, Card, EmptyState, ErrorState, PageHeader, Select, Skeleton } from '@/components/ui';
import { AI_MODEL_OPTIONS } from '@/components/ai-chat';
import { Md } from '@/components/markdown';

type Report = { weekStart: string; body: string; model: string; updatedAt: string };

export default function RelatorioPage() {
  const { data, error, mutate } = useApi<Report[]>('/api/reports');
  const [sel, setSel] = React.useState<string | null>(null);
  const [model, setModel] = React.useState('sonnet');
  const [busy, setBusy] = React.useState<string | null>(null);
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (!data) return <Skeleton className="h-64" />;
  const today = todayLocal();
  const thisWeek = startOfWeekW(today, 0);
  const lastWeek = addDays(thisWeek, -7);
  const gen = async (weekStart: string) => {
    setBusy(weekStart);
    try { await api('/api/reports', { body: { day: weekStart, model } }); await mutate(); setSel(weekStart); toast.success('Relatório gerado.'); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const cur = data.find((r) => r.weekStart === (sel ?? data[0]?.weekStart));
  return (
    <>
      <PageHeader title="Relatório semanal" subtitle="O Claude resume sua semana com os números reais e diz onde focar na próxima." actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Modelo" value={model} onChange={(e) => setModel(e.target.value)} className="w-auto">{AI_MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
          <Button variant="outline" loading={busy === lastWeek} onClick={() => gen(lastWeek)}><Sparkles className="h-4 w-4" /> Semana passada</Button>
          <Button variant="primary" loading={busy === thisWeek} onClick={() => gen(thisWeek)}><Sparkles className="h-4 w-4" /> Semana atual</Button>
        </div>} />
      {data.length === 0 ? <EmptyState icon={FileText} title="Nenhum relatório ainda" description="Clique em “Semana passada” ou “Semana atual”. Depois, um relatório novo é criado sozinho quando cada semana termina (desative em Configurações)." /> : (
        <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
          <div className="space-y-1">{data.map((r) => (
            <button key={r.weekStart} onClick={() => setSel(r.weekStart)} className={`block w-full rounded-lg border px-3 py-2 text-left text-[13px] ${cur?.weekStart === r.weekStart ? 'border-primary bg-primary-soft' : 'border-border hover:bg-subtle'}`}>
              Semana de {formatBR(r.weekStart)}
            </button>))}</div>
          {cur && <Card className="p-5"><div className="mb-2 text-[12px] text-muted">{formatBR(cur.weekStart)} a {formatBR(addDays(cur.weekStart, 6))} · {cur.model}</div><Md text={cur.body} /></Card>}
        </div>
      )}
    </>
  );
}
