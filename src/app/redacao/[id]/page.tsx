'use client';
import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Save, Sparkles } from 'lucide-react';
import { api, useApi } from '@/lib/api';
import { formatBR } from '@/lib/dates';
import { COMPETENCIAS, noteTone, type EssayDetail } from '@/lib/essays';
import { Badge, Button, Card, ErrorState, Field, Input, PageHeader, Select, Skeleton, Textarea } from '@/components/ui';
import { AI_MODEL_OPTIONS } from '@/components/ai-chat';

const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

export default function EssayPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: e, error, mutate } = useApi<EssayDetail>(`/api/essays/${id}`);
  const [title, setTitle] = React.useState('');
  const [text, setText] = React.useState('');
  const [minutes, setMinutes] = React.useState('');
  const [model, setModel] = React.useState('sonnet');
  const [saving, setSaving] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  React.useEffect(() => { if (e && !loaded) { setTitle(e.title); setText(e.textBody); setMinutes(e.minutes ? String(e.minutes) : ''); setLoaded(true); } }, [e, loaded]);
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (!e || !loaded) return <Skeleton className="h-96" />;
  const dirty = title !== e.title || text !== e.textBody || (minutes ? Number(minutes) : null) !== e.minutes;
  const body = { title, textBody: text, writtenOn: e.writtenOn, minutes: minutes ? Number(minutes) : null };
  const save = async () => { setSaving(true); try { await api(`/api/essays/${id}`, { method: 'PUT', body }); await mutate(); toast.success('Redação salva.'); } catch (x) { toast.error((x as Error).message); } finally { setSaving(false); } };
  const correct = async () => {
    setBusy(true);
    try { if (dirty) await api(`/api/essays/${id}`, { method: 'PUT', body }); await api(`/api/essays/${id}/correct`, { body: { model, effort: 'high' } }); await mutate(); toast.success('Redação corrigida.'); } catch (x) { toast.error((x as Error).message); } finally { setBusy(false); }
  };
  const fb = e.feedback;
  const n = Math.ceil(words(text) / 10);
  return (
    <>
      <PageHeader title="Redação" subtitle={formatBR(e.writtenOn)} actions={<Button variant="outline" onClick={() => router.push('/redacao')}>Voltar</Button>} />
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-3">
          <Field label="Tema"><Input value={title} onChange={(x) => setTitle(x.target.value)} /></Field>
          <Field label="Texto" hint={`${words(text)} palavras · $≈ {n} linhas manuscritas. No ENEM: mínimo de 7 e máximo de 30 linhas.`}>
            <Textarea rows={22} value={text} onChange={(x) => setText(x.target.value)} placeholder="Escreva ou cole sua redação aqui…" className="font-serif text-[15px] leading-7" />
          </Field>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Tempo (min)"><Input type="number" min={1} value={minutes} onChange={(x) => setMinutes(x.target.value)} className="w-24" /></Field>
            <Button variant="outline" loading={saving} disabled={!dirty} onClick={save}><Save className="h-4 w-4" /> Salvar</Button>
            <Select aria-label="Modelo" value={model} onChange={(x) => setModel(x.target.value)} className="w-auto" disabled={busy}>{AI_MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
            <Button variant="primary" loading={busy} disabled={words(text) < 40} onClick={correct}><Sparkles className="h-4 w-4" /> Corrigir com o Claude</Button>
            {busy && <span className="text-[12.5px] text-muted">A correção leva de 1 a 3 minutos…</span>}
          </div>
        </div>
        <div className="space-y-3 lg:col-span-2">
          {!fb ? <Card className="p-5 text-[13.5px] text-muted">Escreva a redação e clique em “Corrigir com o Claude”. A correção segue as 5 competências do ENEM (0 a 200 cada) e mostra o que fazer para subir a nota.</Card> : (
            <>
              <Card className="p-4">
                <div className="flex items-baseline gap-2"><span className="text-[34px] font-semibold">{e.totalScore}</span><span className="text-muted">/ 1000</span><Badge className="ml-auto">{e.model}</Badge></div>
                <p className="mt-1 text-[13.5px]">{fb.resumo}</p>
                {fb.alertas.map((a, i) => <p key={i} className="mt-2 rounded-md bg-danger-soft px-2 py-1 text-[12.5px] text-danger">⚠ {a}</p>)}
              </Card>
              {fb.competencias.map((c) => (
                <Card key={c.id} className="space-y-1 p-4">
                  <div className="flex items-center"><span className="text-[13.5px] font-semibold">{COMPETENCIAS[c.id - 1]?.nome}</span><span className={`ml-auto text-[18px] font-semibold ${noteTone(c.nota)}`}>{c.nota}</span></div>
                  <p className="text-[13px]">{c.justificativa}</p>
                  <p className="text-[13px] text-primary">Para subir: {c.melhorar}</p>
                </Card>
              ))}
              {fb.erros.length > 0 && (
                <Card className="space-y-2 p-4"><div className="text-[13.5px] font-semibold">Trechos para corrigir</div>
                  {fb.erros.map((r, i) => <div key={i} className="rounded-md border border-border p-2 text-[13px]"><Badge>{r.tipo}</Badge> <i>“{r.trecho}”</i><div className="mt-1 text-success">→ {r.sugestao}</div></div>)}
                </Card>
              )}
              <Card className="p-4 text-[13px]"><div className="mb-1 text-[13.5px] font-semibold">Repertório</div><p className="whitespace-pre-line">{fb.repertorio}</p></Card>
              <Card className="p-4 text-[13px]"><div className="mb-1 text-[13.5px] font-semibold">Proposta de intervenção modelo</div><p className="whitespace-pre-line">{fb.proposta}</p></Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}
