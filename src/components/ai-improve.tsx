'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { Check, RefreshCw, Sparkles, X } from 'lucide-react';
import { api } from '@/lib/api';
import { Button, Select } from './ui';
import { AI_MODEL_OPTIONS } from './ai-chat';
import { MathText } from './math';
import { RichView } from './editor';

type Result = { improved: string; warnings: string[] };

/** "Melhorar com Claude": propõe uma versão organizada das anotações, sem trocar a voz do aluno. Nada é gravado até aceitar. */
export function ImproveWithClaude({ reviewId, field, value, onApply }: { reviewId: string; field: 'recalledNotes' | 'difficultyNote'; value: string; onApply: (text: string) => void }) {
  const [busy, setBusy] = React.useState(false);
  const [model, setModel] = React.useState('sonnet');
  const [res, setRes] = React.useState<Result | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      setRes(await api<Result>('/api/ai/improve', { body: { reviewId, field, text: value, model, effort: 'low' } }));
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" loading={busy} disabled={value.trim().length < 3} onClick={run}><Sparkles className="h-3.5 w-3.5 text-primary" /> Melhorar com Claude</Button>
        <Select aria-label="Modelo" value={model} onChange={(e) => setModel(e.target.value)} className="h-8 w-auto text-[12px]" disabled={busy}>{AI_MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label.split(' — ')[0]}</option>)}</Select>
      </div>
      {res && (
        <div className="anim-fade space-y-2 rounded-lg border border-primary/30 bg-primary-soft/40 p-3">
          <div className="text-[12px] font-semibold tracking-wide text-primary uppercase">Versão sugerida</div>
          <p className="text-[13.5px]"><MathText text={res.improved} /></p>
          {res.warnings.length > 0 && (
            <div className="rounded-md bg-warn-soft px-2.5 py-2">
              <div className="text-[12px] font-semibold text-warn">Pontos de atenção</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px]">{res.warnings.map((w, i) => <li key={i}><MathText text={w} /></li>)}</ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => { onApply(res.improved); setRes(null); toast.success('Texto aplicado. Revise e salve.'); }}><Check className="h-3.5 w-3.5" /> Usar este texto</Button>
            <Button size="sm" variant="outline" loading={busy} onClick={run}><RefreshCw className="h-3.5 w-3.5" /> Outra versão</Button>
            <Button size="sm" variant="ghost" onClick={() => setRes(null)}><X className="h-3.5 w-3.5" /> Descartar</Button>
          </div>
        </div>
      )}
    </div>
  );
}

type LessonField = 'summaryHtml' | 'notesHtml' | 'keyConceptsHtml';
type LessonResult = { html: string; changes: string[]; warnings: string[] };

/** "Melhorar com Claude" para o texto da aula (resumo, anotações, conceitos): mostra a proposta e só grava ao aceitar, com opção de desfazer. */
export function ImproveLessonField({ lessonId, field, current, onSaved }: { lessonId: string; field: LessonField; current: string; onSaved: () => void | Promise<unknown> }) {
  const [busy, setBusy] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [model, setModel] = React.useState('sonnet');
  const [res, setRes] = React.useState<LessonResult | null>(null);
  const save = (html: string) => api(`/api/lessons/${lessonId}/content`, { method: 'PATCH', body: { field, html } });
  const run = async () => {
    setBusy(true);
    try {
      setRes(await api<LessonResult>('/api/ai/improve-lesson', { body: { lessonId, field, model, effort: 'low' } }));
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const apply = async () => {
    if (!res) return;
    const before = current;
    setSaving(true);
    try {
      await save(res.html);
      setRes(null);
      await onSaved();
      toast.success('Aula atualizada.', {
        action: { label: 'Desfazer', onClick: () => { void save(before).then(() => onSaved()).then(() => toast.success('Versão anterior restaurada.')).catch((e: Error) => toast.error(e.message)); } },
        duration: 15000,
      });
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" loading={busy} onClick={run}><Sparkles className="h-3.5 w-3.5 text-primary" /> Melhorar com Claude</Button>
        <Select aria-label="Modelo" value={model} onChange={(e) => setModel(e.target.value)} className="h-8 w-auto text-[12px]" disabled={busy}>{AI_MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label.split(' — ')[0]}</option>)}</Select>
      </div>
      {res && (
        <div className="anim-fade space-y-3 rounded-lg border border-primary/30 bg-primary-soft/40 p-4">
          <div className="text-[12px] font-semibold tracking-wide text-primary uppercase">Versão sugerida</div>
          <RichView html={res.html} />
          {res.changes.length > 0 && (
            <div>
              <div className="text-[12px] font-semibold text-muted">O que mudou</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px]">{res.changes.map((c, i) => <li key={i}><MathText text={c} /></li>)}</ul>
            </div>
          )}
          {res.warnings.length > 0 && (
            <div className="rounded-md bg-warn-soft px-2.5 py-2">
              <div className="text-[12px] font-semibold text-warn">Pontos de atenção</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px]">{res.warnings.map((w, i) => <li key={i}><MathText text={w} /></li>)}</ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" loading={saving} onClick={apply}><Check className="h-3.5 w-3.5" /> Aplicar na aula</Button>
            <Button size="sm" variant="outline" loading={busy} onClick={run}><RefreshCw className="h-3.5 w-3.5" /> Outra versão</Button>
            <Button size="sm" variant="ghost" onClick={() => setRes(null)}><X className="h-3.5 w-3.5" /> Descartar</Button>
          </div>
        </div>
      )}
    </div>
  );
}
