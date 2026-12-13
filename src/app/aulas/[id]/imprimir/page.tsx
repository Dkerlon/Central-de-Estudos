'use client';
import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { useApi } from '@/lib/api';
import { formatBR } from '@/lib/dates';
import { FORMULA_KINDS, REVIEW_RATINGS, label } from '@/lib/constants';
import type { FormulaItem, LessonDetail, ReviewItem } from '@/lib/types';
import { ErrorState, Skeleton } from '@/components/ui';
import { RichView } from '@/components/editor';
import { Latex, MathText } from '@/components/math';
import { Chip, PdfFooter, PdfHeader, PrintPage, Toggle } from '@/components/print-bits';

type ReviewFull = Omit<ReviewItem, 'lesson'> & { lesson: ReviewItem['lesson'] };

export default function PrintLessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params);
  return <React.Suspense fallback={<Skeleton className="m-6 h-96" />}><Inner id={id} /></React.Suspense>;
}

const STAGE_TXT: Record<string, string> = { D1: 'Revisão de 1 dia', D7: 'Revisão de 7 dias', D30: 'Revisão de 30 dias' };
const STATUS_TXT: Record<string, string> = { PENDING: 'Pendente', DONE: 'Concluída', RESCHEDULED: 'Reagendada' };

function Inner({ id }: { id: string }) {
  const sp = useSearchParams();
  const reviewId = sp.get('revisao');
  const { data: l, error } = useApi<LessonDetail>(`/api/lessons/${id}`);
  const { data: r } = useApi<ReviewFull>(reviewId ? `/api/reviews/${reviewId}` : null);
  const [notes, setNotes] = React.useState(true);
  const [formulas, setFormulas] = React.useState(true);
  const [plan, setPlan] = React.useState(true);

  if (error) return <ErrorState message={error.message} />;
  if (!l) return <PrintPage backHref={`/aulas/${id}`} backLabel="Aula" ready={false} auto={false} fileTitle="Aula"><Skeleton className="h-96" /></PrintPage>;
  if (reviewId && !r) return <PrintPage backHref={`/aulas/${id}`} backLabel="Aula" ready={false} auto={false} fileTitle={l.title}><Skeleton className="h-96" /></PrintPage>;

  const color = l.subject?.color ?? '#4f46e5';
  const hasNotes = !!l.notesHtml;
  const hasForm = !!l.keyConceptsHtml || l.formulas.length > 0;
  const mine = r && (r.recalledNotes || r.difficultyNote);

  return (
    <PrintPage
      backHref={r ? `/revisoes/${r.id}` : `/aulas/${id}`} backLabel={r ? 'Revisão' : 'Aula'} ready auto={sp.get('auto') === '1'}
      fileTitle={`${r ? `Revisão ${r.stage} - ` : 'Aula - '}${l.title}`}
      options={<>
        {hasForm && <Toggle checked={formulas} onChange={setFormulas}>Fórmulas e conceitos</Toggle>}
        {hasNotes && <Toggle checked={notes} onChange={setNotes}>Anotações</Toggle>}
        <Toggle checked={plan} onChange={setPlan}>Plano de revisões</Toggle>
      </>}
    >
      <PdfHeader
        kicker={r ? `${STAGE_TXT[r.stage] ?? 'Revisão'} · material de estudo` : 'Aula · material de estudo'}
        title={l.title} color={color}
        meta={<>
          {l.subject && <span>{l.subject.name}</span>}
          {l.topic && <span>· {l.topic.name}{l.subtopic ? ` › ${l.subtopic.name}` : ''}</span>}
          <span>· Estudada em {formatBR(l.studiedOn)}</span>
          {l.studyMinutes ? <span>· {l.studyMinutes} min</span> : null}
        </>}
      >
        {(l.tags.length > 0 || r) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: '8px 16px', background: '#fafafc' }}>
            {r && <Chip color="#4f46e5">{r.stage} · programada para {formatBR(r.scheduledDate)}</Chip>}
            {l.tags.map((t) => <Chip key={t.id} color="#667085">#{t.name}</Chip>)}
          </div>
        )}
      </PdfHeader>

      {l.keyConceptsHtml && formulas && (
        <section className="mb-5" style={{ background: `${color}10`, border: `1px solid ${color}40`, borderRadius: 12, padding: '10px 16px 12px' }}>
          <h2 className="pdf-h2" style={{ color }}>Conceitos-chave</h2>
          <RichView html={l.keyConceptsHtml} />
        </section>
      )}

      <section className="mb-5">
        <h2 className="pdf-h2 pdf-keep-next">Resumo</h2>
        <RichView html={l.summaryHtml} empty={<p style={{ color: 'var(--pdf-muted)' }}>Esta aula não tem resumo.</p>} />
      </section>

      {formulas && l.formulas.length > 0 && (
        <section className="mb-5">
          <h2 className="pdf-h2 pdf-keep-next">Fórmulas</h2>
          <div style={{ display: 'grid', gap: 10 }}>{l.formulas.map((f) => <PrintFormula key={f.id} f={f} />)}</div>
        </section>
      )}

      {notes && hasNotes && (
        <section className="mb-5">
          <h2 className="pdf-h2 pdf-keep-next">Anotações pessoais</h2>
          <RichView html={l.notesHtml} />
        </section>
      )}

      {mine && (
        <section className="pdf-avoid mb-5" style={{ border: '1px solid var(--pdf-line)', borderRadius: 12, padding: '10px 16px', background: '#fafafc' }}>
          <h2 className="pdf-h2">Minha revisão {r!.stage}</h2>
          {r!.recalledNotes && <p><b>O que lembrei:</b> {r!.recalledNotes}</p>}
          {r!.difficultyNote && <p style={{ marginTop: 4 }}><b>Dificuldades:</b> {r!.difficultyNote}</p>}
        </section>
      )}

      {plan && l.reviews.length > 0 && (
        <section className="pdf-avoid mb-2">
          <h2 className="pdf-h2">Plano de revisões espaçadas</h2>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${l.reviews.length}, 1fr)`, gap: 8 }}>
            {l.reviews.map((x) => (
              <div key={x.id} style={{ border: `1px solid ${x.id === reviewId ? '#4f46e5' : 'var(--pdf-line)'}`, background: x.id === reviewId ? '#eef0ff' : '#fff', borderRadius: 10, padding: '8px 12px' }}>
                <div style={{ fontWeight: 700 }}>{x.stage}</div>
                <div style={{ fontSize: 12.5 }}>{formatBR(x.scheduledDate)}</div>
                <div style={{ fontSize: 11.5, color: 'var(--pdf-muted)' }}>{STATUS_TXT[x.status] ?? x.status}{x.rating ? ` · ${label(REVIEW_RATINGS, x.rating)}` : ''}</div>
              </div>
            ))}
          </div>
        </section>
      )}
      <PdfFooter />
    </PrintPage>
  );
}

function PrintFormula({ f }: { f: FormulaItem }) {
  const sections: [string, string][] = [['Como funciona', f.description], ['Quando usar', f.whenToUse], ['Como identificar na questão', f.howToIdentify], ['Exemplo', f.example], ['Observações e limitações', f.notes]];
  return (
    <article className="pdf-avoid" style={{ border: '1px solid var(--pdf-line)', borderRadius: 12, padding: '10px 14px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <Chip color="#4f46e5">{label(FORMULA_KINDS, f.kind)}</Chip>
        {f.isApproximation && <Chip color="#d97706">≈ aproximação</Chip>}
        <h3 style={{ fontSize: 14, fontWeight: 700 }}>{f.name}</h3>
      </div>
      {f.latex && <div style={{ margin: '8px 0', background: '#f4f5f8', borderRadius: 8, padding: '8px 12px', textAlign: 'center', fontSize: 16 }}><Latex display>{f.latex}</Latex></div>}
      <div style={{ display: 'grid', gap: 5 }}>
        {sections.filter(([, v]) => v.trim()).map(([k, v]) => (
          <div key={k}>
            <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--pdf-muted)' }}>{k}</div>
            <div><MathText text={v} />{k === 'Exemplo' && f.exampleLatex && <Latex display>{f.exampleLatex}</Latex>}</div>
          </div>
        ))}
      </div>
    </article>
  );
}
