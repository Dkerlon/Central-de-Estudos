'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { PenLine, Plus, Trash2 } from 'lucide-react';
import { api, useApi } from '@/lib/api';
import { formatBR } from '@/lib/dates';
import { COMPETENCIAS, REPERTOIRE_KINDS, noteTone, type EssayLite, type RepertoireItem } from '@/lib/essays';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Segmented, Select, Skeleton, Textarea, useConfirm } from '@/components/ui';

export default function RedacaoPage() {
  const [tab, setTab] = React.useState<'redacoes' | 'repertorio'>('redacoes');
  return (
    <>
      <PageHeader title="Redação" subtitle="Escreva, peça a correção pelas 5 competências do ENEM e acompanhe sua evolução." actions={<Segmented value={tab} onChange={setTab} options={[{ value: 'redacoes', label: 'Redações' }, { value: 'repertorio', label: 'Repertório' }]} />} />
      {tab === 'redacoes' ? <Essays /> : <Repertoire />}
    </>
  );
}

function Essays() {
  const router = useRouter();
  const { data, error, isLoading, mutate } = useApi<EssayLite[]>('/api/essays');
  const confirm = useConfirm();
  const [title, setTitle] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (isLoading && !data) return <Skeleton className="h-64" />;
  const list = data ?? [];
  const graded = list.filter((e) => e.totalScore !== null).sort((a, b) => a.writtenOn.localeCompare(b.writtenOn));
  const avg = graded.length ? Math.round(graded.reduce((s, e) => s + (e.totalScore ?? 0), 0) / graded.length) : null;
  const best = graded.length ? Math.max(...graded.map((e) => e.totalScore ?? 0)) : null;
  const create = async () => {
    setBusy(true);
    try { const e = await api<{ id: string }>('/api/essays', { body: { title, textBody: '' } }); router.push(`/redacao/${e.id}`); } catch (e) { toast.error((e as Error).message); setBusy(false); }
  };
  const remove = async (e: EssayLite) => {
    if (!(await confirm({ title: 'Excluir esta redação?', description: e.title, confirmLabel: 'Excluir', danger: true }))) return;
    await api(`/api/essays/${e.id}`, { method: 'DELETE' }); mutate();
  };
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-2 p-4">
        <Field label="Nova redação — tema" className="min-w-64 flex-1"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Desafios para valorização de comunidades tradicionais no Brasil" onKeyDown={(e) => e.key === 'Enter' && title.trim() && create()} /></Field>
        <Button variant="primary" loading={busy} disabled={!title.trim()} onClick={create}><Plus className="h-4 w-4" /> Começar</Button>
      </Card>
      {graded.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-3">
          <Card className="p-4"><div className="text-[12px] text-muted uppercase">Média das corrigidas</div><div className="text-[28px] font-semibold">{avg}<span className="text-[14px] text-muted"> / 1000</span></div><div className="text-[12.5px] text-muted">{graded.length} redação(ões) · melhor: {best}</div></Card>
          <Card className="p-4 lg:col-span-2">
            <div className="mb-2 text-[12px] text-muted uppercase">Evolução da nota</div>
            <div className="flex h-28 items-end gap-2">{graded.slice(-12).map((e) => (
              <Link key={e.id} href={`/redacao/${e.id}`} title={`${e.title} — ${e.totalScore}`} className="flex flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[10.5px] text-muted">{e.totalScore}</span>
                <div className="w-full rounded-t bg-primary/70" style={{ height: `${Math.max(4, ((e.totalScore ?? 0) / 1000) * 80)}px` }} />
                <span className="text-[10px] text-muted">{formatBR(e.writtenOn).slice(0, 5)}</span>
              </Link>
            ))}</div>
          </Card>
          <Card className="p-4 lg:col-span-3">
            <div className="mb-2 text-[12px] text-muted uppercase">Média por competência</div>
            <div className="grid gap-2 sm:grid-cols-5">{COMPETENCIAS.map((c) => {
              const k = `c${c.id}` as 'c1'; const v = Math.round(graded.reduce((s, e) => s + (e[k] ?? 0), 0) / graded.length);
              return <div key={c.id}><div className="text-[12px] text-muted">{c.curto}</div><div className={`text-[20px] font-semibold ${noteTone(v)}`}>{v}</div></div>;
            })}</div>
          </Card>
        </div>
      )}
      {list.length === 0 ? <EmptyState icon={PenLine} title="Nenhuma redação ainda" description="Digite um tema acima, escreva (ou cole) o texto e peça a correção. O plano pede 3 redações por semana." /> : (
        <div className="space-y-2">{list.map((e) => (
          <Card key={e.id} className="flex items-center gap-3 px-4 py-3">
            <Link href={`/redacao/${e.id}`} className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold">{e.title}</div>
              <div className="text-[12px] text-muted">{formatBR(e.writtenOn)} · {e.words} palavras{e.minutes ? ` · ${e.minutes} min` : ''}</div>
            </Link>
            {e.totalScore !== null ? <Badge tone={e.totalScore >= 800 ? 'success' : e.totalScore >= 600 ? 'warn' : 'danger'}>{e.totalScore}</Badge> : <Badge>rascunho</Badge>}
            <button className="text-muted hover:text-danger" onClick={() => remove(e)} aria-label="Excluir"><Trash2 className="h-4 w-4" /></button>
          </Card>
        ))}</div>
      )}
    </div>
  );
}

function Repertoire() {
  const { data, error, mutate } = useApi<RepertoireItem[]>('/api/repertoire');
  const confirm = useConfirm();
  const empty = { kind: 'QUOTE', content: '', source: '', themes: '', notes: '' };
  const [edit, setEdit] = React.useState<(typeof empty & { id?: string }) | null>(null);
  const [q, setQ] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  const list = (data ?? []).filter((r) => !q.trim() || `${r.content} ${r.source} ${r.themes}`.toLowerCase().includes(q.trim().toLowerCase()));
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try { const { id, ...b } = edit; await api(id ? `/api/repertoire/${id}` : '/api/repertoire', { method: id ? 'PUT' : 'POST', body: b }); setEdit(null); mutate(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por texto, autor ou tema…" /><Button variant="primary" onClick={() => setEdit(empty)}><Plus className="h-4 w-4" /> Novo</Button></div>
      {list.length === 0 && <EmptyState title="Seu banco de repertório está vazio" description="Guarde citações, dados, fatos históricos e obras que você pode usar nas redações, com os temas em que servem." />}
      {list.map((r) => (
        <Card key={r.id} className="space-y-1 p-4">
          <div className="flex items-center gap-2"><Badge tone="primary">{REPERTOIRE_KINDS.find((k) => k.value === r.kind)?.label ?? 'Outro'}</Badge>{r.themes && <span className="text-[12px] text-muted">{r.themes}</span>}<span className="flex-1" />
            <button className="text-[12.5px] text-primary" onClick={() => setEdit(r)}>Editar</button>
            <button className="text-muted hover:text-danger" aria-label="Excluir" onClick={async () => { if (await confirm({ title: 'Excluir este repertório?', confirmLabel: 'Excluir', danger: true })) { await api(`/api/repertoire/${r.id}`, { method: 'DELETE' }); mutate(); } }}><Trash2 className="h-4 w-4" /></button></div>
          <p className="text-[14px] whitespace-pre-line">{r.content}</p>
          {r.source && <p className="text-[12.5px] text-muted">— {r.source}</p>}
          {r.notes && <p className="text-[12.5px] text-muted">{r.notes}</p>}
        </Card>
      ))}
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Editar repertório' : 'Novo repertório'} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button><Button variant="primary" loading={busy} disabled={!edit?.content.trim()} onClick={save}>Salvar</Button></>}>
        {edit && <div className="space-y-3">
          <Field label="Tipo"><Select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>{REPERTOIRE_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select></Field>
          <Field label="Conteúdo"><Textarea rows={4} value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} /></Field>
          <Field label="Fonte (autor, obra, ano)"><Input value={edit.source} onChange={(e) => setEdit({ ...edit, source: e.target.value })} /></Field>
          <Field label="Temas em que serve" hint="Separe por vírgula: meio ambiente, desigualdade, tecnologia…"><Input value={edit.themes} onChange={(e) => setEdit({ ...edit, themes: e.target.value })} /></Field>
          <Field label="Como usar"><Textarea rows={2} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
        </div>}
      </Dialog>
    </div>
  );
}
