'use client';
import * as React from 'react';
import { Plus, X, Search, Sigma } from 'lucide-react';
import { useApi } from '@/lib/api';
import type { FormulaItem, SubjectFull, TagLite } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Badge, Button, Field, Input, Select } from './ui';
import { Latex } from './math';
import { FormulaDialog } from './formula-form';

export const useSubjects = () => useApi<SubjectFull[]>('/api/subjects');

export function SubjectTopicSelect({ subjectId, topicId, subtopicId, onChange, className }: { subjectId: string | null; topicId: string | null; subtopicId?: string | null; onChange: (v: { subjectId: string | null; topicId: string | null; subtopicId: string | null }) => void; className?: string }) {
  const { data: subjects } = useSubjects();
  const subject = subjects?.find((s) => s.id === subjectId);
  const topics = subject?.topics.filter((t) => !t.parentId) ?? [];
  const subs = subject?.topics.filter((t) => t.parentId === topicId) ?? [];
  const showSub = subtopicId !== undefined;
  return (
    <div className={cn('grid gap-3 sm:grid-cols-2', showSub && 'lg:grid-cols-3', className)}>
      <Field label="Matéria">
        <Select value={subjectId ?? ''} onChange={(e) => onChange({ subjectId: e.target.value || null, topicId: null, subtopicId: null })}>
          <option value="">Sem matéria</option>
          {subjects?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </Field>
      <Field label="Assunto">
        <Select value={topicId ?? ''} disabled={!subject} onChange={(e) => onChange({ subjectId, topicId: e.target.value || null, subtopicId: null })}>
          <option value="">{subject ? 'Sem assunto' : 'Escolha a matéria'}</option>
          {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      </Field>
      {showSub && (
        <Field label="Subassunto (opcional)">
          <Select value={subtopicId ?? ''} disabled={!topicId} onChange={(e) => onChange({ subjectId, topicId, subtopicId: e.target.value || null })}>
            <option value="">{topicId ? (subs.length ? 'Nenhum' : 'Sem subassuntos cadastrados') : '—'}</option>
            {subs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
      )}
    </div>
  );
}

export function TagInput({ value, onChange, placeholder = 'Digite e pressione Enter' }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = React.useState('');
  const { data: all } = useApi<(TagLite & { _count: object })[]>('/api/tags');
  const add = (raw: string) => {
    const t = raw.trim();
    if (!t || value.some((v) => v.toLowerCase() === t.toLowerCase())) { setText(''); return; }
    onChange([...value, all?.find((x) => x.name.toLowerCase() === t.toLowerCase())?.name ?? t]);
    setText('');
  };
  const sugg = (all ?? []).filter((t) => !value.some((v) => v.toLowerCase() === t.name.toLowerCase()) && (!text || t.name.toLowerCase().includes(text.toLowerCase()))).slice(0, 8);
  return (
    <div>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
        {value.map((t) => (
          <Badge key={t} tone="primary" className="gap-1">{t}<button type="button" aria-label={`Remover ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}><X className="h-3 w-3" /></button></Badge>
        ))}
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1)); }} onBlur={() => text && add(text)} placeholder={value.length ? '' : placeholder} className="h-7 min-w-[120px] flex-1 bg-transparent text-[13.5px] outline-none" />
      </div>
      {sugg.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {sugg.map((t) => <button key={t.id} type="button" onClick={() => add(t.name)} className="rounded-md border border-dashed border-border px-1.5 py-0.5 text-[12px] text-muted hover:border-primary hover:text-primary">+ {t.name}</button>)}
        </div>
      )}
    </div>
  );
}

/** Seleciona fórmulas já cadastradas (evita duplicatas) ou cria uma nova sem sair da tela. */
export function FormulaPicker({ value, onChange, subjectId }: { value: string[]; onChange: (ids: string[]) => void; subjectId?: string | null }) {
  const { data: all, mutate } = useApi<FormulaItem[]>('/api/formulas');
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const selected = (all ?? []).filter((f) => value.includes(f.id));
  const nq = q.trim().toLowerCase();
  const results = (all ?? []).filter((f) => !value.includes(f.id) && (!nq || `${f.name} ${f.latex} ${f.description}`.toLowerCase().includes(nq))).sort((a, b) => Number(b.subjectId === subjectId) - Number(a.subjectId === subjectId)).slice(0, 8);
  return (
    <div ref={ref} className="space-y-2">
      {selected.length > 0 && (
        <div className="space-y-1.5">
          {selected.map((f) => (
            <div key={f.id} className="flex items-center gap-3 rounded-lg border border-border bg-subtle/50 px-3 py-2">
              <Sigma className="h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-medium">{f.name}</div>
                {f.latex && <div className="overflow-x-auto text-[13px]"><Latex>{f.latex}</Latex></div>}
              </div>
              {f.isApproximation && <Badge tone="warn">aproximação</Badge>}
              <button type="button" onClick={() => onChange(value.filter((x) => x !== f.id))} aria-label={`Desvincular ${f.name}`} className="rounded p-1 text-muted hover:bg-card hover:text-danger"><X className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Buscar fórmula ou macete já cadastrado…" className="pl-9" />
        {open && (
          <div className="anim-pop absolute z-30 mt-1 w-full rounded-xl border border-border bg-card p-1.5 shadow-xl">
            {results.length === 0 && <p className="px-2.5 py-2 text-[13px] text-muted">{nq ? 'Nenhuma fórmula encontrada com esse termo.' : 'Nenhuma fórmula disponível ainda.'}</p>}
            {results.map((f) => (
              <button key={f.id} type="button" onClick={() => { onChange([...value, f.id]); setQ(''); setOpen(false); }} className="flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left hover:bg-subtle">
                <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{f.name}</span>{f.latex && <span className="block overflow-hidden text-[12px] text-muted"><Latex>{f.latex}</Latex></span>}</span>
                <span className="text-[11px] text-muted">{f.subject?.name}</span>
              </button>
            ))}
            <button type="button" onClick={() => { setOpen(false); setCreating(true); }} className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-border px-2.5 py-2 text-left text-[13.5px] font-medium text-primary hover:bg-primary-soft"><Plus className="h-4 w-4" /> Cadastrar nova fórmula{nq ? ` “${q.trim()}”` : ''}</button>
          </div>
        )}
      </div>
      <FormulaDialog open={creating} onClose={() => setCreating(false)} initial={{ name: q.trim(), subjectId: subjectId ?? null }} onSaved={(f) => { void mutate(); onChange([...value, f.id]); setQ(''); }} />
      <Button type="button" variant="ghost" size="sm" className="hidden">.</Button>
    </div>
  );
}
