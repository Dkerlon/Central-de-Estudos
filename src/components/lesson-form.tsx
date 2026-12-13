'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { api, refreshAll } from '@/lib/api';
import { computeReviewDates, formatBR, isValidYmd, todayLocal } from '@/lib/dates';
import type { LessonDetail } from '@/lib/types';
import { Button, Card, Field, Input } from './ui';
import { RichEditor } from './editor';
import { FormulaPicker, SubjectTopicSelect, TagInput } from './pickers';
import { StageBadge } from './review-bits';

type Draft = { title: string; subjectId: string | null; topicId: string | null; subtopicId: string | null; studiedOn: string; studyMinutes: string; summaryHtml: string; notesHtml: string; keyConceptsHtml: string; tags: string[]; formulaIds: string[] };
const blank = (): Draft => ({ title: '', subjectId: null, topicId: null, subtopicId: null, studiedOn: todayLocal(), studyMinutes: '', summaryHtml: '', notesHtml: '', keyConceptsHtml: '', tags: [], formulaIds: [] });
const KEY = 'draft:lesson:new';

export type LessonPrefill = Partial<Pick<Draft, 'title' | 'subjectId' | 'topicId' | 'studiedOn' | 'studyMinutes'>> & { sessionId?: string };

export function LessonForm({ lesson, prefill }: { lesson?: LessonDetail; prefill?: LessonPrefill }) {
  const router = useRouter();
  const [d, setD] = React.useState<Draft>(() => prefill && !lesson ? { ...blank(), title: prefill.title ?? '', subjectId: prefill.subjectId ?? null, topicId: prefill.topicId ?? null, studiedOn: prefill.studiedOn ?? todayLocal(), studyMinutes: prefill.studyMinutes ?? '' } : lesson ? { title: lesson.title, subjectId: lesson.subjectId, topicId: lesson.topicId, subtopicId: lesson.subtopicId, studiedOn: lesson.studiedOn, studyMinutes: lesson.studyMinutes ? String(lesson.studyMinutes) : '', summaryHtml: lesson.summaryHtml, notesHtml: lesson.notesHtml, keyConceptsHtml: lesson.keyConceptsHtml, tags: lesson.tags.map((t) => t.name), formulaIds: lesson.formulas.map((f) => f.id) } : blank());
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [restored, setRestored] = React.useState(false);

  React.useEffect(() => {
    if (lesson || prefill) return;
    try { const raw = localStorage.getItem(KEY); if (raw) { setD({ ...blank(), ...JSON.parse(raw), studiedOn: todayLocal() }); setRestored(true); } } catch { /* */ }
  }, [lesson, prefill]);
  React.useEffect(() => {
    if (lesson || prefill) return;
    const t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* */ } }, 600);
    return () => clearTimeout(t);
  }, [d, lesson, prefill]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setD((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };
  const dates = isValidYmd(d.studiedOn) ? computeReviewDates(d.studiedOn) : null;

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!d.title.trim()) e.title = 'Informe o assunto ou título da aula.';
    if (!isValidYmd(d.studiedOn)) e.studiedOn = 'Informe a data em que estudou.';
    if (d.studyMinutes && (!/^\d+$/.test(d.studyMinutes) || Number(d.studyMinutes) > 1440)) e.studyMinutes = 'Minutos inválidos.';
    setErrors(e);
    if (Object.keys(e).length) { toast.error('Corrija os campos destacados.'); return; }
    setSaving(true);
    try {
      const body = { ...d, title: d.title.trim(), studyMinutes: d.studyMinutes ? Number(d.studyMinutes) : null };
      const saved = lesson ? await api<LessonDetail>(`/api/lessons/${lesson.id}`, { method: 'PUT', body }) : await api<LessonDetail>('/api/lessons', { body });
      if (!lesson) { try { localStorage.removeItem(KEY); } catch { /* */ } }
      if (!lesson && prefill?.sessionId) {
        // vincula a aula à sessão do cronograma (sem duplicar registros; as revisões continuam geradas pelo módulo de aulas)
        try { await api(`/api/schedule/sessions/${prefill.sessionId}/lesson`, { method: 'PATCH', body: { lessonId: saved.id } }); } catch (e) { toast.error(`Aula registrada, mas não foi possível vincular ao cronograma: ${(e as Error).message}`); }
      }
      toast.success(lesson ? 'Aula atualizada.' : 'Aula registrada — revisões D1, D7 e D30 criadas.');
      await refreshAll();
      router.push(`/aulas/${saved.id}`);
    } catch (err) { toast.error((err as Error).message); setSaving(false); }
  };

  return (
    <div className="space-y-5">
      {restored && <div className="flex items-center justify-between rounded-lg bg-warn-soft px-4 py-2.5 text-[13px] text-warn"><span>Rascunho anterior restaurado automaticamente.</span><button className="font-medium underline" onClick={() => { try { localStorage.removeItem(KEY); } catch { /* */ } setD(blank()); setRestored(false); }}>Descartar</button></div>}
      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px_140px]">
          <Field label="Assunto / título da aula" required error={errors.title}><Input value={d.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex.: Funções do 2º grau — vértice e raízes" autoFocus /></Field>
          <Field label="Estudado em" required error={errors.studiedOn}><Input type="date" value={d.studiedOn} onChange={(e) => set('studiedOn', e.target.value)} max="2100-12-31" /></Field>
          <Field label="Tempo (min)" error={errors.studyMinutes} hint="Opcional"><Input inputMode="numeric" value={d.studyMinutes} onChange={(e) => set('studyMinutes', e.target.value.replace(/\D/g, ''))} placeholder="50" /></Field>
        </div>
        <SubjectTopicSelect subjectId={d.subjectId} topicId={d.topicId} subtopicId={d.subtopicId} onChange={(v) => setD((x) => ({ ...x, ...v }))} />
        <Field label="Etiquetas"><TagInput value={d.tags} onChange={(v) => set('tags', v)} /></Field>
        <div className="rounded-lg bg-primary-soft/60 px-4 py-3">
          <div className="mb-1.5 text-[12.5px] font-medium text-primary">Revisões que serão geradas automaticamente{lesson ? ' (apenas as ainda não concluídas são recalculadas)' : ''}</div>
          {dates ? <div className="flex flex-wrap gap-4 text-[13.5px]">{(['D1', 'D7', 'D30'] as const).map((s) => <span key={s} className="flex items-center gap-2"><StageBadge stage={s} /> {formatBR(dates[s])}</span>)}</div> : <span className="text-[13px] text-muted">Informe a data de estudo.</span>}
        </div>
      </Card>
      <Card className="space-y-2 p-5"><h2 className="text-[15px] font-semibold">Resumo da aula</h2><RichEditor value={d.summaryHtml} onChange={(v) => set('summaryHtml', v)} minHeight={220} refs={{ lessonId: lesson?.id }} placeholder="Resuma o conteúdo com suas palavras. Fórmulas, imagens e tabelas são bem-vindas." /></Card>
      <Card className="space-y-2 p-5"><h2 className="text-[15px] font-semibold">Anotações pessoais</h2><RichEditor value={d.notesHtml} onChange={(v) => set('notesHtml', v)} minHeight={110} toolbar="basic" refs={{ lessonId: lesson?.id }} placeholder="Dúvidas, macetes do professor, o que costuma cair…" /></Card>
      <Card className="space-y-3 p-5">
        <h2 className="text-[15px] font-semibold">Fórmulas e conceitos importantes</h2>
        <RichEditor value={d.keyConceptsHtml} onChange={(v) => set('keyConceptsHtml', v)} minHeight={90} toolbar="basic" refs={{ lessonId: lesson?.id }} placeholder="Conceitos-chave para lembrar na revisão." />
        <FormulaPicker value={d.formulaIds} onChange={(v) => set('formulaIds', v)} subjectId={d.subjectId} />
      </Card>
      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t border-border bg-bg/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <Button onClick={() => router.back()}>Cancelar</Button>
        <Button variant="primary" size="lg" loading={saving} onClick={submit}>{lesson ? 'Salvar alterações' : 'Registrar aula e gerar revisões'}</Button>
      </div>
    </div>
  );
}
