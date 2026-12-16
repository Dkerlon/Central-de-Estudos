'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { FileUp, Sparkles, Trash2 } from 'lucide-react';
import { api, refreshAll } from '@/lib/api';
import { Badge, Button, Card, Field, PageHeader, Select, Textarea } from '@/components/ui';
import { AI_MODEL_OPTIONS } from '@/components/ai-chat';
import { MathText } from '@/components/math';

type Q = {
  title: string; subjectId: string | null; subjectName: string; topicId: string | null; topicName: string; source: string; institution: string; year: number | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD'; kind: 'OBJECTIVE' | 'DISCURSIVE'; context: string; statement: string; options: string[]; correct: string;
  gabarito: 'fornecido' | 'resolvido'; justification: string; avisos: string[];
};
type Extracted = { questions: Q[]; avisos: string[]; costUsd: number };
type Item = Q & { keep: boolean };
const LETTERS = 'ABCDEFGHIJKL';

const toBase64 = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

export default function ImportarQuestoesPage() {
  const router = useRouter();
  const [files, setFiles] = React.useState<File[]>([]);
  const [text, setText] = React.useState('');
  const [model, setModel] = React.useState('sonnet');
  const [busy, setBusy] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [items, setItems] = React.useState<Item[] | null>(null);
  const [avisos, setAvisos] = React.useState<string[]>([]);

  const read = async () => {
    setBusy(true);
    try {
      const payload = await Promise.all(files.map(async (f) => ({ name: f.name, base64: await toBase64(f) })));
      const r = await api<Extracted>('/api/ai/import-questions', { body: { files: payload, text, model, effort: 'medium' } });
      setItems(r.questions.map((q) => ({ ...q, keep: true })));
      setAvisos(r.avisos);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const patch = (i: number, p: Partial<Item>) => setItems((l) => l!.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const chosen = items?.filter((x) => x.keep) ?? [];
  const save = async () => {
    setSaving(true);
    try {
      const r = await api<{ saved: number }>('/api/ai/import-questions', { method: 'PUT', body: { questions: chosen.map(({ keep: _k, ...q }) => q) } });
      toast.success(`${r.saved} questão(ões) salva(s) no banco.`);
      await refreshAll();
      router.push('/questoes');
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <>
      <PageHeader title="Importar questões" subtitle="Envie fotos, PDFs ou cole o texto: o Claude separa as questões, resolve e sugere matéria e assunto. Você confere antes de salvar." actions={<Link href="/questoes"><Button variant="outline">Voltar</Button></Link>} />
      {!items && (
        <Card className="space-y-4 p-5">
          <Field label="Fotos ou PDFs" hint="Até 12 arquivos (png, jpg, webp, pdf). Prefira poucas questões por arquivo para ficar mais preciso.">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border-strong px-4 py-6 text-[13.5px] text-muted hover:bg-subtle">
              <FileUp className="h-5 w-5" /> {files.length ? `${files.length} arquivo(s): ${files.map((f) => f.name).join(', ')}` : 'Clique para escolher os arquivos'}
              <input type="file" multiple accept="image/*,.pdf,.txt,.md" className="hidden" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 12))} />
            </label>
          </Field>
          <Field label="Ou cole o texto das questões"><Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Cole aqui enunciados e alternativas…" /></Field>
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Modelo" value={model} onChange={(e) => setModel(e.target.value)} className="w-auto" disabled={busy}>{AI_MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
            <Button variant="primary" loading={busy} disabled={!files.length && text.trim().length < 20} onClick={read}><Sparkles className="h-4 w-4" /> Ler questões com o Claude</Button>
            {busy && <span className="text-[12.5px] text-muted">Pode levar de 1 a 4 minutos…</span>}
          </div>
        </Card>
      )}
      {items && (
        <div className="space-y-3">
          {avisos.length > 0 && <Card className="border-warn/40 bg-warn-soft p-3 text-[13px]">{avisos.map((a, i) => <p key={i}>{a}</p>)}</Card>}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" loading={saving} disabled={!chosen.length} onClick={save}>Salvar {chosen.length} questão(ões)</Button>
            <Button variant="outline" onClick={() => setItems(null)}>Recomeçar</Button>
            <span className="text-[12.5px] text-muted">Confira o gabarito de cada uma, principalmente as marcadas como “resolvido pelo Claude”.</span>
          </div>
          {items.map((q, i) => (
            <Card key={i} className={`space-y-2 p-4 ${q.keep ? '' : 'opacity-50'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="checkbox" checked={q.keep} onChange={(e) => patch(i, { keep: e.target.checked })} aria-label="Salvar esta questão" />
                <input value={q.title} onChange={(e) => patch(i, { title: e.target.value })} className="min-w-0 flex-1 rounded-md border border-border bg-surface px-2 py-1 text-[14px] font-semibold" />
                <Badge tone={q.subjectId ? 'primary' : 'warn'}>{q.subjectName || 'sem matéria'}{q.topicName ? ` · ${q.topicName}` : ''}</Badge>
                <Badge tone={q.gabarito === 'fornecido' ? 'success' : 'warn'}>{q.gabarito === 'fornecido' ? 'gabarito do material' : 'resolvido pelo Claude'}</Badge>
                <button className="text-muted hover:text-danger" onClick={() => setItems((l) => l!.filter((_, k) => k !== i))} aria-label="Remover"><Trash2 className="h-4 w-4" /></button>
              </div>
              {q.source && <p className="text-[12px] text-muted">{q.source}{q.institution ? ` · ${q.institution}` : ''}{q.year ? ` · ${q.year}` : ''}</p>}
              <div className="text-[13.5px] whitespace-pre-line"><MathText text={q.context ? `${q.context}\n\n${q.statement}` : q.statement} /></div>
              {q.kind === 'OBJECTIVE' && (
                <ul className="space-y-1 text-[13.5px]">{q.options.map((o, k) => <li key={k} className={q.correct === LETTERS[k] ? 'font-semibold text-success' : ''}>{LETTERS[k]}) <MathText text={o} /></li>)}</ul>
              )}
              {q.kind === 'OBJECTIVE' && (
                <div className="flex items-center gap-2 text-[13px]">Gabarito:
                  <Select aria-label="Gabarito" value={q.correct} onChange={(e) => patch(i, { correct: e.target.value })} className="w-auto"><option value="">—</option>{q.options.map((_, k) => <option key={k} value={LETTERS[k]}>{LETTERS[k]}</option>)}</Select>
                </div>
              )}
              {q.avisos.map((a, k) => <p key={k} className="rounded-md bg-warn-soft px-2 py-1 text-[12.5px]">⚠ {a}</p>)}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
