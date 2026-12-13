'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, refreshAll } from '@/lib/api';
import { DIFFICULTIES } from '@/lib/constants';
import type { QuestionDetail } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Button, Card, Field, Input, Segmented, Select } from './ui';
import { RichEditor } from './editor';
import { hasMath } from '@/lib/rich-text';
import { MathText } from './math';
import { FormulaPicker, SubjectTopicSelect, TagInput } from './pickers';

type Draft = {
  title: string; subjectId: string | null; topicId: string | null; subtopicId: string | null; source: string; year: string; institution: string;
  difficulty: string; kind: 'OBJECTIVE' | 'DISCURSIVE'; statementHtml: string; options: { label: string; text: string }[]; correctOption: string | null;
  justification: string; favorite: boolean; tags: string[]; formulaIds: string[];
};

const LABELS = 'ABCDEFGHIJKL';
const blank = (): Draft => ({ title: '', subjectId: null, topicId: null, subtopicId: null, source: '', year: '', institution: '', difficulty: 'MEDIUM', kind: 'OBJECTIVE', statementHtml: '', options: ['A', 'B', 'C', 'D', 'E'].map((label) => ({ label, text: '' })), correctOption: null, justification: '', favorite: false, tags: [], formulaIds: [] });

const DRAFT_KEY = 'draft:question:new';

export function QuestionForm({ question }: { question?: QuestionDetail }) {
  const router = useRouter();
  const [d, setD] = React.useState<Draft>(() => {
    if (question) {
      return {
        title: question.title, subjectId: question.subjectId, topicId: question.topicId, subtopicId: question.subtopicId, source: question.source ?? '', year: question.year ? String(question.year) : '', institution: question.institution ?? '',
        difficulty: question.difficulty, kind: question.kind as Draft['kind'], statementHtml: question.statementHtml, options: question.options.length ? question.options.map((o) => ({ label: o.label, text: o.text })) : blank().options,
        correctOption: question.correctOption, justification: question.justification, favorite: question.favorite, tags: question.tags.map((t) => t.name), formulaIds: question.formulas.map((f) => f.id),
      };
    }
    return blank();
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [restored, setRestored] = React.useState(false);

  // Rascunho local (apenas para não perder o texto de uma questão nova ao recarregar).
  React.useEffect(() => {
    if (question) return;
    try { const raw = localStorage.getItem(DRAFT_KEY); if (raw) { setD({ ...blank(), ...JSON.parse(raw) }); setRestored(true); } } catch { /* ignore */ }
  }, [question]);
  React.useEffect(() => {
    if (question) return;
    const t = setTimeout(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* ignore */ } }, 600);
    return () => clearTimeout(t);
  }, [d, question]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setD((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };

  const setOption = (i: number, text: string) => set('options', d.options.map((o, j) => (j === i ? { ...o, text } : o)));
  const addOption = () => d.options.length < 12 && set('options', [...d.options, { label: LABELS[d.options.length], text: '' }]);
  const removeOption = (i: number) => {
    if (d.options.length <= 2) return;
    const next = d.options.filter((_, j) => j !== i).map((o, j) => ({ ...o, label: LABELS[j] }));
    setD((x) => ({ ...x, options: next, correctOption: x.correctOption && next.some((o) => o.label === x.correctOption) && x.options[i].label !== x.correctOption ? x.correctOption : null }));
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!d.title.trim()) e.title = 'Informe um título ou identificação para a questão.';
    if (d.year && (!/^\d{4}$/.test(d.year) || Number(d.year) < 1900)) e.year = 'Ano inválido.';
    if (d.kind === 'OBJECTIVE' && d.options.some((o) => !o.text.trim())) e.options = 'Preencha todas as alternativas (ou remova as que não usar).';
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async () => {
    if (!validate()) { toast.error('Corrija os campos destacados.'); return; }
    setSaving(true);
    try {
      const body = { ...d, title: d.title.trim(), year: d.year ? Number(d.year) : null, source: d.source.trim() || null, institution: d.institution.trim() || null, options: d.kind === 'OBJECTIVE' ? d.options : [] };
      const saved = question ? await api<QuestionDetail>(`/api/questions/${question.id}`, { method: 'PUT', body }) : await api<QuestionDetail>('/api/questions', { body });
      if (!question) { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } }
      toast.success(question ? 'Questão atualizada.' : 'Questão cadastrada.');
      await refreshAll();
      router.push(`/questoes/${saved.id}`);
    } catch (e) {
      toast.error((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {restored && (
        <div className="flex items-center justify-between rounded-lg bg-warn-soft px-4 py-2.5 text-[13px] text-warn">
          <span>Rascunho anterior restaurado automaticamente.</span>
          <button className="font-medium underline" onClick={() => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ } setD(blank()); setRestored(false); }}>Descartar rascunho</button>
        </div>
      )}
      <Card className="space-y-4 p-5">
        <h2 className="text-[15px] font-semibold">Informações gerais</h2>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Field label="Título ou identificação" required error={errors.title}><Input value={d.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex.: ENEM 2023 — Questão 142 (conjuntos numéricos)" autoFocus /></Field>
          <Field label="Favorita"><Button variant={d.favorite ? 'primary' : 'outline'} onClick={() => set('favorite', !d.favorite)} aria-pressed={d.favorite}><Star className={cn('h-4 w-4', d.favorite && 'fill-current')} /> {d.favorite ? 'Favorita' : 'Marcar'}</Button></Field>
        </div>
        <SubjectTopicSelect subjectId={d.subjectId} topicId={d.topicId} subtopicId={d.subtopicId} onChange={(v) => setD((x) => ({ ...x, ...v }))} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Fonte"><Input value={d.source} onChange={(e) => set('source', e.target.value)} placeholder="Caderno, livro, site…" /></Field>
          <Field label="Instituição ou banca"><Input value={d.institution} onChange={(e) => set('institution', e.target.value)} placeholder="ENEM, FUVEST, UNICAMP…" /></Field>
          <Field label="Ano" error={errors.year}><Input value={d.year} inputMode="numeric" maxLength={4} onChange={(e) => set('year', e.target.value.replace(/\D/g, ''))} placeholder="2024" /></Field>
          <Field label="Dificuldade"><Select value={d.difficulty} onChange={(e) => set('difficulty', e.target.value)}>{DIFFICULTIES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</Select></Field>
        </div>
        <Field label="Etiquetas"><TagInput value={d.tags} onChange={(v) => set('tags', v)} /></Field>
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="text-[15px] font-semibold">Enunciado</h2>
        <RichEditor value={d.statementHtml} onChange={(v) => set('statementHtml', v)} minHeight={180} refs={{ questionId: question?.id }} placeholder="Cole ou digite o enunciado. Você pode colar imagens (Ctrl+V), inserir tabelas e fórmulas." />
      </Card>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold">Alternativas e gabarito</h2>
          <Segmented value={d.kind} onChange={(v) => set('kind', v)} options={[{ value: 'OBJECTIVE', label: 'Objetiva' }, { value: 'DISCURSIVE', label: 'Discursiva' }]} />
        </div>
        {d.kind === 'OBJECTIVE' ? (
          <div className="space-y-2">
            {d.options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <button type="button" onClick={() => set('correctOption', d.correctOption === o.label ? null : o.label)} title="Marcar como gabarito" aria-pressed={d.correctOption === o.label} className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-[13px] font-semibold transition', d.correctOption === o.label ? 'border-success bg-success text-white' : 'border-border hover:border-primary')}>{o.label}</button>
                <Input value={o.text} onChange={(e) => setOption(i, e.target.value)} placeholder={`Alternativa ${o.label} — use $…$ para LaTeX, ex.: $\\sqrt{2}$`} />
                {hasMath(o.text) && <span className="hidden max-w-[180px] shrink-0 overflow-hidden text-[13px] text-muted lg:block"><MathText text={o.text} /></span>}
                <Button variant="ghost" size="icon" onClick={() => removeOption(i)} disabled={d.options.length <= 2} aria-label={`Remover alternativa ${o.label}`}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            {errors.options && <p className="text-[12px] text-danger">{errors.options}</p>}
            <div className="flex items-center justify-between">
              <Button size="sm" variant="outline" onClick={addOption} disabled={d.options.length >= 12}><Plus className="h-4 w-4" /> Adicionar alternativa</Button>
              <span className="text-[12.5px] text-muted">{d.correctOption ? <>Gabarito: <b className="text-success">{d.correctOption}</b></> : 'Clique na letra para marcar o gabarito.'}</span>
            </div>
          </div>
        ) : <p className="text-[13px] text-muted">Questão discursiva: sem alternativas. Registre a resposta esperada na justificativa abaixo.</p>}
        <Field label={d.kind === 'OBJECTIVE' ? 'Justificativa da resposta correta' : 'Resposta esperada / justificativa'}>
          <RichEditor value={d.justification} onChange={(v) => set('justification', v)} minHeight={90} toolbar="basic" refs={{ questionId: question?.id }} placeholder="Por que esta é a resposta correta?" />
        </Field>
      </Card>

      <Card className="space-y-3 p-5">
        <div>
          <h2 className="text-[15px] font-semibold">Fórmulas-chave e macetes</h2>
          <p className="text-[13px] text-muted">Vincule fórmulas da biblioteca ou cadastre uma nova. Uma mesma fórmula pode servir a várias questões.</p>
        </div>
        <FormulaPicker value={d.formulaIds} onChange={(v) => set('formulaIds', v)} subjectId={d.subjectId} />
      </Card>

      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t border-border bg-bg/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <Button onClick={() => router.back()}>Cancelar</Button>
        <Button variant="primary" size="lg" loading={saving} onClick={submit}>{question ? 'Salvar alterações' : 'Cadastrar questão'}</Button>
      </div>
    </div>
  );
}
