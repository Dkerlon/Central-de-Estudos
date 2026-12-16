'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { ImagePlus } from 'lucide-react';
import { api, refreshAll, uploadImage, useApi } from '@/lib/api';
import { LEVEL_LABEL, type FcCategory, type Flashcard } from '@/lib/flashcards';
import { cn } from '@/lib/utils';
import { Button, Dialog, Field, Input, Segmented, Select, Textarea } from './ui';
import { SubjectTopicSelect, TagInput } from './pickers';
import { FcText, useDecks } from './flashcard-bits';

type Form = { category: FcCategory; front: string; back: string; context: string; example: string; synonyms: string; antonyms: string; notes: string; level: string; subjectId: string | null; topicId: string | null; subtopicId: string | null; lessonId: string | null; deckId: string | null; tags: string[] };
const EMPTY: Form = { category: 'THEORY', front: '', back: '', context: '', example: '', synonyms: '', antonyms: '', notes: '', level: '', subjectId: null, topicId: null, subtopicId: null, lessonId: null, deckId: null, tags: [] };

type LessonOpt = { id: string; title: string; subjectId: string | null };

/** Cadastro/edição de flashcard. Vocabulário usa campos específicos; teórico usa frente e verso livres. */
export function FlashcardDialog({ open, editing, defaults, onClose, onSaved }: { open: boolean; editing: Flashcard | null; defaults?: Partial<Form>; onClose: () => void; onSaved?: (c: Flashcard) => void }) {
  const [f, setF] = React.useState<Form>(EMPTY);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  const frontRef = React.useRef<HTMLTextAreaElement>(null);
  const wordRef = React.useRef<HTMLInputElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [imgTarget, setImgTarget] = React.useState<'front' | 'back'>('back');
  const { data: decks } = useDecks();
  const { data: lessons } = useApi<LessonOpt[]>(open ? '/api/lessons' : null);

  React.useEffect(() => {
    if (!open) return;
    const v: Form = editing
      ? { category: editing.category, front: editing.front, back: editing.back, context: editing.context, example: editing.example, synonyms: editing.synonyms, antonyms: editing.antonyms, notes: editing.notes, level: editing.level ?? '', subjectId: editing.subjectId, topicId: editing.topicId, subtopicId: editing.subtopicId, lessonId: editing.lessonId, deckId: editing.deckId, tags: editing.tags }
      : { ...EMPTY, ...defaults };
    setF(v);
    setErr(null);
    setMore(!!(editing && (v.example || v.synonyms || v.antonyms || v.notes || v.subjectId || v.lessonId || v.deckId || v.tags.length)) || !!defaults?.lessonId || !!defaults?.deckId);
    const t = setTimeout(() => (v.category === 'VOCAB' ? wordRef.current : frontRef.current)?.focus(), 80);
    return () => clearTimeout(t);
  }, [open, editing, defaults]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const vocab = f.category === 'VOCAB';
  const lessonOpts = (lessons ?? []).filter((l) => !f.subjectId || l.subjectId === f.subjectId || l.id === f.lessonId);

  const attach = async (file: File | undefined) => {
    if (!file) return;
    try {
      const r = await uploadImage(file, file.name);
      const tag = `\n![${file.name.replace(/\.[^.]+$/, '')}](${r.url})`;
      set(imgTarget, `${f[imgTarget]}${tag}`.trimStart());
      toast.success('Imagem anexada ao cartão.');
    } catch (e) { toast.error((e as Error).message); }
  };

  const save = async (another: boolean) => {
    if (busy) return;
    if (!f.front.trim()) { setErr(vocab ? 'Informe a palavra ou expressão.' : 'Preencha a frente do cartão.'); return; }
    if (!f.back.trim()) { setErr(vocab ? 'Informe o significado.' : 'Preencha o verso do cartão.'); return; }
    setBusy(true);
    setErr(null);
    try {
      const body = { ...f, level: f.level || null };
      const saved = editing ? await api<Flashcard>(`/api/flashcards/${editing.id}`, { method: 'PUT', body }) : await api<Flashcard>('/api/flashcards', { body });
      toast.success(editing ? 'Cartão atualizado.' : 'Cartão criado.');
      void refreshAll();
      onSaved?.(saved);
      if (another && !editing) { setF((p) => ({ ...EMPTY, category: p.category, subjectId: p.subjectId, topicId: p.topicId, subtopicId: p.subtopicId, lessonId: p.lessonId, deckId: p.deckId, tags: p.tags })); setErr(null); setTimeout(() => (vocab ? wordRef.current : frontRef.current)?.focus(), 30); } else onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const onKey = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(!editing && e.shiftKey); } };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? 'Editar flashcard' : vocab ? 'Nova palavra de vocabulário' : 'Novo flashcard'}
      description={editing ? 'O histórico de revisões e o agendamento são mantidos.' : 'Ctrl+Enter salva · Ctrl+Shift+Enter salva e adiciona outro.'}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        {!editing && <Button variant="outline" loading={busy} onClick={() => save(true)}>Salvar e adicionar outro</Button>}
        <Button variant="primary" loading={busy} onClick={() => save(false)}>{editing ? 'Salvar' : 'Salvar cartão'}</Button>
      </>}
    >
      <div className="space-y-4" onKeyDown={onKey}>
        <Segmented<FcCategory> value={f.category} onChange={(v) => set('category', v)} options={[{ value: 'THEORY', label: 'Conhecimento teórico' }, { value: 'VOCAB', label: 'Vocabulário' }]} />

        {vocab ? (
          <>
            <Field label="Palavra ou expressão" required><Input ref={wordRef} value={f.front} onChange={(e) => set('front', e.target.value)} placeholder="Ex.: Brandura" maxLength={200} className="h-11 text-[16px] font-medium" /></Field>
            <Field label="Significado" required><Textarea value={f.back} onChange={(e) => set('back', e.target.value)} rows={2} placeholder="Ex.: Suavidade, delicadeza ou ausência de agressividade." /></Field>
            <Field label="Frase contextualizada (opcional)" hint="Onde a palavra apareceu — ajuda a lembrar o uso real."><Textarea value={f.context} onChange={(e) => set('context', e.target.value)} rows={2} placeholder="Ex.: O personagem respondeu com brandura." /></Field>
          </>
        ) : (
          <>
            <Field label="Frente (pergunta)" required><Textarea ref={frontRef} value={f.front} onChange={(e) => set('front', e.target.value)} rows={3} placeholder="Ex.: O que é homeostase?" onFocus={() => setImgTarget('front')} /></Field>
            <Field label="Verso (resposta)" required hint="Fórmulas em LaTeX com $…$ — ex.: $\sqrt{x}\approx\frac{x+Q}{2\sqrt{Q}}$."><Textarea value={f.back} onChange={(e) => set('back', e.target.value)} rows={3} placeholder="Ex.: Capacidade do organismo de manter condições internas relativamente estáveis." onFocus={() => setImgTarget('back')} /></Field>
            {(f.front.includes('$') || f.back.includes('$') || f.front.includes('![') || f.back.includes('![')) && (
              <div className="rounded-xl border border-border bg-subtle/50 p-3 text-[13px]"><div className="mb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">Prévia</div><FcText text={f.front} /><div className="my-1.5 border-t border-dashed border-border" /><FcText text={f.back} /></div>
            )}
          </>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ''; }} />
          <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}><ImagePlus className="h-4 w-4" /> Anexar imagem{vocab ? '' : imgTarget === 'front' ? ' (frente)' : ' (verso)'}</Button>
          {!vocab && <Segmented<'front' | 'back'> size="sm" value={imgTarget} onChange={setImgTarget} options={[{ value: 'front', label: 'na frente' }, { value: 'back', label: 'no verso' }]} />}
        </div>

        {!more ? (
          <button type="button" onClick={() => setMore(true)} className="text-[13px] font-medium text-primary hover:underline">+ Matéria, aula, baralho, etiquetas, exemplo e observações</button>
        ) : (
          <div className="space-y-4 rounded-xl border border-border bg-subtle/50 p-4">
            <SubjectTopicSelect subjectId={f.subjectId} topicId={f.topicId} subtopicId={f.subtopicId} onChange={(v) => setF((p) => ({ ...p, ...v }))} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Aula de origem (opcional)">
                <Select value={f.lessonId ?? ''} onChange={(e) => set('lessonId', e.target.value || null)}>
                  <option value="">Sem aula</option>
                  {lessonOpts.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                </Select>
              </Field>
              <Field label="Baralho (opcional)">
                <Select value={f.deckId ?? ''} onChange={(e) => set('deckId', e.target.value || null)}>
                  <option value="">Sem baralho</option>
                  {decks?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>
            {vocab && <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Sinônimos"><Input value={f.synonyms} onChange={(e) => set('synonyms', e.target.value)} placeholder="Ex.: suavidade, doçura" /></Field>
              <Field label="Antônimos"><Input value={f.antonyms} onChange={(e) => set('antonyms', e.target.value)} placeholder="Ex.: aspereza, rispidez" /></Field>
            </div>}
            <Field label={vocab ? 'Exemplo de utilização (opcional)' : 'Exemplo (opcional)'}><Textarea value={f.example} onChange={(e) => set('example', e.target.value)} rows={2} placeholder="Ex.: Tratou o assunto com brandura, sem levantar a voz." /></Field>
            <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
              <Field label="Etiquetas"><TagInput value={f.tags} onChange={(v) => set('tags', v)} /></Field>
              <Field label="Dificuldade (opcional)">
                <Select value={f.level} onChange={(e) => set('level', e.target.value)}>
                  <option value="">Não definida</option>
                  {(['EASY', 'MEDIUM', 'HARD'] as const).map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Observações pessoais (opcional)"><Textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} rows={2} placeholder="Ex.: Apareceu na redação do ENEM 2019." /></Field>
          </div>
        )}
        {err && <p role="alert" className={cn('rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger')}>{err}</p>}
      </div>
    </Dialog>
  );
}
