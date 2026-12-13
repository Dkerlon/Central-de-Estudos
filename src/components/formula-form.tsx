'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { api, ApiErr, refreshAll } from '@/lib/api';
import { FORMULA_KINDS } from '@/lib/constants';
import type { FormulaItem } from '@/lib/types';
import { useApi } from '@/lib/api';
import type { QuestionListItem } from '@/lib/types';
import { Button, Dialog, Field, Input, Select, Switch, Textarea } from './ui';
import { hasMath } from '@/lib/rich-text';
import { MathField, MathText } from './math';
import { SubjectTopicSelect, TagInput } from './pickers';

export type FormulaDraft = {
  name: string; kind: string; latex: string; description: string; whenToUse: string; howToIdentify: string; example: string; exampleLatex: string; notes: string;
  isApproximation: boolean; subjectId: string | null; topicId: string | null; tags: string[];
};

export const emptyFormula = (p: Partial<FormulaDraft> = {}): FormulaDraft => ({ name: '', kind: 'FORMULA', latex: '', description: '', whenToUse: '', howToIdentify: '', example: '', exampleLatex: '', notes: '', isApproximation: false, subjectId: null, topicId: null, tags: [], ...p });

export function FormulaDialog({ open, onClose, initial, editing, onSaved }: { open: boolean; onClose: () => void; initial?: Partial<FormulaDraft>; editing?: FormulaItem | null; onSaved?: (f: FormulaItem) => void }) {
  const [d, setD] = React.useState<FormulaDraft>(emptyFormula());
  const [errors, setErrors] = React.useState<{ name?: string }>({});
  const [saving, setSaving] = React.useState(false);
  const [dupId, setDupId] = React.useState<string | null>(null);
  const [linked, setLinked] = React.useState<string[] | undefined>(undefined);
  const { data: allQuestions } = useApi<QuestionListItem[]>(open && editing ? '/api/questions' : null);

  React.useEffect(() => {
    if (!open) return;
    setErrors({}); setDupId(null);
    if (editing) {
      setD({ ...emptyFormula(), ...editing, tags: editing.tags.map((t) => t.name) });
      setLinked(editing.questions.map((q) => q.id));
    } else { setD(emptyFormula(initial)); setLinked(undefined); }
  }, [open, editing, initial?.name, initial?.subjectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof FormulaDraft>(k: K, v: FormulaDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  const save = async (force = false) => {
    if (!d.name.trim()) { setErrors({ name: 'Informe o nome da fórmula ou técnica.' }); return; }
    setSaving(true);
    try {
      const body = { ...d, name: d.name.trim(), force, ...(linked ? { questionIds: linked } : {}) };
      const saved = editing ? await api<FormulaItem>(`/api/formulas/${editing.id}`, { method: 'PUT', body }) : await api<FormulaItem>('/api/formulas', { body });
      toast.success(editing ? 'Fórmula atualizada.' : 'Fórmula cadastrada.');
      await refreshAll();
      onSaved?.(saved);
      onClose();
    } catch (e) {
      if (e instanceof ApiErr && e.status === 409) { setDupId((e.details as { existingId?: string })?.existingId ?? null); setErrors({ name: e.message }); }
      else toast.error((e as Error).message);
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} size="xl" title={editing ? 'Editar fórmula / macete' : 'Nova fórmula ou macete'} description="A biblioteca é independente das questões: uma fórmula pode ser vinculada a várias delas."
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={() => save(false)}>{editing ? 'Salvar alterações' : 'Cadastrar'}</Button></>}>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Field label="Nome da fórmula ou técnica" required error={errors.name}>
            <Input value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Aproximação de raízes quadradas" autoFocus />
          </Field>
          {dupId && <div className="flex items-center justify-between gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn"><span>Já existe um registro com esse nome.</span><Button size="sm" variant="outline" onClick={() => save(true)}>Criar mesmo assim</Button></div>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo"><Select value={d.kind} onChange={(e) => set('kind', e.target.value)}>{FORMULA_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select></Field>
            <Field label="Exatidão"><div className="flex h-9 items-center"><Switch checked={d.isApproximation} onChange={(v) => set('isApproximation', v)} label="É uma aproximação" /></div></Field>
          </div>
          <Field label="Expressão em LaTeX"><MathField value={d.latex} onChange={(v) => set('latex', v)} rows={2} /></Field>
        </div>
        <div className="space-y-4">
          <Field label="Descrição do funcionamento" hint="Use $...$ para fórmulas dentro do texto."><Textarea value={d.description} onChange={(e) => set('description', e.target.value)} rows={3} /></Field>
          <Field label="Em quais situações usar"><Textarea value={d.whenToUse} onChange={(e) => set('whenToUse', e.target.value)} rows={2} /></Field>
          <Field label="Como identificar que a questão exige essa técnica"><Textarea value={d.howToIdentify} onChange={(e) => set('howToIdentify', e.target.value)} rows={2} /></Field>
          <Field label="Exemplo de aplicação"><Textarea value={d.example} onChange={(e) => set('example', e.target.value)} rows={2} /></Field>
          <Field label="Observações e limitações" hint={d.isApproximation ? 'Registre a margem de erro ou quando a aproximação falha.' : undefined}><Textarea value={d.notes} onChange={(e) => set('notes', e.target.value)} rows={2} /></Field>
          <SubjectTopicSelect subjectId={d.subjectId} topicId={d.topicId} onChange={(v) => setD((x) => ({ ...x, subjectId: v.subjectId, topicId: v.topicId }))} />
          <Field label="Etiquetas"><TagInput value={d.tags} onChange={(v) => set('tags', v)} /></Field>
          {editing && (
            <Field label={`Questões vinculadas (${linked?.length ?? 0})`} hint="Marque as questões em que esta fórmula é usada.">
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
                {!allQuestions?.length ? <p className="text-[12.5px] text-muted">Nenhuma questão cadastrada.</p> : allQuestions.map((q) => (
                  <label key={q.id} className="flex cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" className="accent-[var(--primary)]" checked={linked?.includes(q.id) ?? false} onChange={(e) => setLinked((l) => (e.target.checked ? [...(l ?? []), q.id] : (l ?? []).filter((x) => x !== q.id)))} />{q.title}</label>
                ))}
              </div>
            </Field>
          )}
          {hasMath(d.example) && <div className="rounded-lg bg-subtle px-3 py-2 text-[13.5px]"><div className="mb-1 text-[11px] font-semibold text-muted uppercase">Prévia do exemplo</div><MathText text={d.example} /></div>}
        </div>
      </div>
    </Dialog>
  );
}
