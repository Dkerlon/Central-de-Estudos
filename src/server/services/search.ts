import { prisma } from '../db';
import { norm } from './common';
import { excerpt, stripHtml } from '@/lib/html';

export type SearchHit = { type: string; id: string; title: string; subtitle: string; snippet: string; href: string; color?: string };

function snippet(text: string, q: string): string {
  const plain = text;
  const i = norm(plain).indexOf(q);
  if (i < 0) return plain.slice(0, 120);
  const start = Math.max(0, i - 40);
  return (start > 0 ? '…' : '') + plain.slice(start, start + 140) + (plain.length > start + 140 ? '…' : '');
}

export async function search(rawQ: string, cats: string[]): Promise<SearchHit[]> {
  const q = norm(rawQ.trim());
  if (q.length < 2) return [];
  const want = (c: string) => !cats.length || cats.includes(c);
  const out: SearchHit[] = [];

  if (want('questoes')) {
    const rows = await prisma.question.findMany({ where: { deletedAt: null }, include: { subject: true, topic: true } });
    for (const r of rows) {
      // A justificativa fica de fora: trechos dela na busca revelariam o gabarito.
      const body = `${stripHtml(r.statementHtml)} ${r.source ?? ''}`;
      if (norm(`${r.title} ${body}`).includes(q)) out.push({ type: 'questoes', id: r.id, title: r.title, subtitle: [r.subject?.name, r.topic?.name].filter(Boolean).join(' · '), snippet: snippet(body, q), href: `/questoes/${r.id}`, color: r.subject?.color });
    }
  }
  if (want('resolucoes')) {
    const rows = await prisma.attempt.findMany({ where: { question: { deletedAt: null } }, include: { question: { select: { id: true, title: true } } } });
    for (const r of rows) {
      const body = `${stripHtml(r.solutionHtml)} ${r.difficultyNotes} ${r.errorNote}`;
      if (body.trim() && norm(body).includes(q)) out.push({ type: 'resolucoes', id: r.id, title: `${r.question.title} — tentativa ${r.number}`, subtitle: 'Resolução / anotações', snippet: snippet(body, q), href: `/questoes/${r.question.id}/resolver?tentativa=${r.id}` });
    }
  }
  if (want('formulas')) {
    const rows = await prisma.formula.findMany({ where: { deletedAt: null }, include: { subject: true } });
    for (const r of rows) {
      const body = `${r.latex} ${r.description} ${r.whenToUse} ${r.howToIdentify} ${r.example} ${r.notes}`;
      if (norm(`${r.name} ${body}`).includes(q)) out.push({ type: r.kind === 'MACETE' ? 'macetes' : 'formulas', id: r.id, title: r.name, subtitle: `${r.kind === 'MACETE' ? 'Macete' : r.kind === 'TECNICA' ? 'Técnica' : 'Fórmula'}${r.subject ? ` · ${r.subject.name}` : ''}`, snippet: snippet(r.description || r.latex, q), href: `/formulas?id=${r.id}`, color: r.subject?.color });
    }
  }
  if (want('aulas')) {
    const rows = await prisma.lesson.findMany({ where: { deletedAt: null }, include: { subject: true } });
    for (const r of rows) {
      const body = `${stripHtml(r.summaryHtml)} ${stripHtml(r.notesHtml)} ${stripHtml(r.keyConceptsHtml)}`;
      if (norm(`${r.title} ${body}`).includes(q)) out.push({ type: 'aulas', id: r.id, title: r.title, subtitle: `Aula · ${r.subject?.name ?? 'sem matéria'}`, snippet: snippet(body || excerpt(r.summaryHtml), q), href: `/aulas/${r.id}`, color: r.subject?.color });
    }
  }
  if (want('assuntos')) {
    const subs = await prisma.subject.findMany();
    for (const s of subs) if (norm(s.name).includes(q)) out.push({ type: 'assuntos', id: s.id, title: s.name, subtitle: 'Matéria', snippet: '', href: '/materias', color: s.color });
    const tops = await prisma.topic.findMany({ include: { subject: true } });
    for (const t of tops) if (norm(t.name).includes(q)) out.push({ type: 'assuntos', id: t.id, title: t.name, subtitle: `${t.parentId ? 'Subassunto' : 'Assunto'} · ${t.subject.name}`, snippet: '', href: `/questoes?${t.parentId ? 'subtopicId' : 'topicId'}=${t.id}`, color: t.subject.color });
  }
  return out.slice(0, 80);
}
