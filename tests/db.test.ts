import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { lessonSchema, questionSchema } from '@/server/schemas';
import { createLesson, softDeleteLesson } from '@/server/services/lessons';
import { completeReview, reopenReview, rescheduleBatch, rescheduleReview, listReviews } from '@/server/services/reviews';
import { createQuestion, getQuestion, listQuestions, softDeleteQuestion } from '@/server/services/questions';
import { createAttempt, finishAttempt, patchAttempt, timerAction, STALE_BEAT_MS } from '@/server/services/attempts';
import { exportBackup, restoreBackup } from '@/server/services/backup';

let subjectId: string;
const TODAY = '2026-06-10';

const mkQuestion = () =>
  createQuestion(
    questionSchema.parse({
      title: 'Questão de teste',
      subjectId,
      statementHtml: '<p>Enunciado</p>',
      options: [{ label: 'A', text: '1' }, { label: 'B', text: '2' }],
      correctOption: 'B',
      tags: ['teste'],
    }),
  );
const mkLesson = (studiedOn: string) => createLesson(lessonSchema.parse({ title: 'Aula', subjectId, studiedOn }));

beforeAll(async () => {
  subjectId = (await prisma.subject.create({ data: { name: 'Matemática', color: '#6366f1', icon: 'sigma' } })).id;
});

describe('questões e tentativas', () => {
  it('valida questões objetivas (mínimo de alternativas, gabarito válido)', () => {
    expect(() => questionSchema.parse({ title: 'x', options: [{ label: 'A', text: '' }] })).toThrow();
    expect(() => questionSchema.parse({ title: 'x', options: [{ label: 'A', text: '' }, { label: 'B', text: '' }], correctOption: 'Z' })).toThrow();
    expect(() => questionSchema.parse({ title: '', options: [] })).toThrow();
  });

  it('cria tentativas sequenciais sem sobrescrever as anteriores', async () => {
    const q = await mkQuestion();
    const a1 = await createAttempt(q.id);
    const a2 = await createAttempt(q.id);
    expect([a1.number, a2.number]).toEqual([1, 2]);
    await finishAttempt(a1.id, { selectedOption: 'A' } as never);
    const a3 = await createAttempt(q.id);
    expect(a3.number).toBe(3);
    const full = await getQuestion(q.id);
    expect(full.attempts.map((a: { number: number }) => a.number).sort()).toEqual([1, 2, 3]);
  });

  it('deduz acerto/erro do gabarito ao finalizar e respeita o resultado explícito', async () => {
    const q = await mkQuestion();
    const w = await createAttempt(q.id);
    const r = await finishAttempt(w.id, { selectedOption: 'A' } as never);
    expect(r.outcome).toBe('WRONG');
    expect(r.isCorrect).toBe(false);
    const c = await createAttempt(q.id);
    expect((await finishAttempt(c.id, { selectedOption: 'B' } as never)).isCorrect).toBe(true);
    const h = await createAttempt(q.id);
    const helped = await finishAttempt(h.id, { outcome: 'HELPED' } as never);
    expect(helped.isCorrect).toBeNull();
    const s = await createAttempt(q.id);
    const study = await finishAttempt(s.id, {} as never);
    expect(study.outcome).toBeNull();
    expect(study.isCorrect).toBeNull();
    await expect(finishAttempt(s.id, {} as never)).rejects.toThrow(/finalizada/);
  });

  it('timer: start é idempotente, pause acumula e finalizar para o relógio', async () => {
    const q = await mkQuestion();
    const a = await createAttempt(q.id);
    await timerAction(a.id, 'start');
    await timerAction(a.id, 'start');
    expect(await prisma.timerSegment.count({ where: { attemptId: a.id } })).toBe(1);
    await new Promise((r) => setTimeout(r, 120));
    const paused = await timerAction(a.id, 'pause');
    expect(paused.elapsedMs).toBeGreaterThanOrEqual(100);
    expect(paused.runningSince).toBeNull();
    const seg = await prisma.timerSegment.findFirst({ where: { attemptId: a.id } });
    expect(seg?.endedAt).not.toBeNull();
    const again = await timerAction(a.id, 'pause');
    expect(again.elapsedMs).toBe(paused.elapsedMs);
    await timerAction(a.id, 'start');
    const done = await finishAttempt(a.id, {} as never);
    expect(done.runningSince).toBeNull();
    expect(done.elapsedMs).toBeGreaterThanOrEqual(paused.elapsedMs);
  });

  it('timer: batimento obsoleto pausa no último batimento ao ler a tentativa', async () => {
    const q = await mkQuestion();
    const a = await createAttempt(q.id);
    const started = new Date(Date.now() - 10 * 60_000);
    const lastBeat = new Date(started.getTime() + 60_000);
    await prisma.attempt.update({ where: { id: a.id }, data: { runningSince: started, lastBeatAt: lastBeat } });
    await prisma.timerSegment.create({ data: { attemptId: a.id, startedAt: started } });
    expect(Date.now() - lastBeat.getTime()).toBeGreaterThan(STALE_BEAT_MS);
    const { getAttempt } = await import('@/server/services/attempts');
    const got = await getAttempt(a.id);
    expect(got.runningSince).toBeNull();
    expect(got.elapsedMs).toBe(60_000);
  });

  it('autosave da resolução persiste', async () => {
    const q = await mkQuestion();
    const a = await createAttempt(q.id);
    await patchAttempt(a.id, { solutionHtml: '<p>x</p>' } as never);
    const { getAttempt } = await import('@/server/services/attempts');
    expect((await getAttempt(a.id)).solutionHtml).toBe('<p>x</p>');
  });

  it('exclusão lógica esconde a questão das listagens', async () => {
    const q = await mkQuestion();
    await softDeleteQuestion(q.id);
    const list = await listQuestions({} as never);
    expect(JSON.stringify(list)).not.toContain(q.id);
    await expect(getQuestion(q.id)).rejects.toThrow();
  });
});

describe('aulas e revisões espaçadas', () => {
  it('gera exatamente D1, D7 e D30 a partir da data de estudo', async () => {
    const l = await mkLesson('2026-06-10');
    const byStage = Object.fromEntries(l.reviews.map((r) => [r.stage, r.scheduledDate]));
    expect(byStage).toEqual({ D1: '2026-06-11', D7: '2026-06-17', D30: '2026-07-10' });
    expect(l.reviews.every((r) => r.status === 'PENDING')).toBe(true);
  });

  it('índice único impede duplicar revisão da mesma etapa', async () => {
    const l = await mkLesson('2026-06-10');
    await expect(prisma.review.create({ data: { lessonId: l.id, stage: 'D1', originalDate: '2026-06-11', scheduledDate: '2026-06-11' } })).rejects.toThrow();
  });

  it('concluir, reabrir e impedir conclusão dupla', async () => {
    const l = await mkLesson('2026-06-01');
    const r = l.reviews.find((x) => x.stage === 'D1')!;
    const done = await completeReview(r.id, TODAY, { rating: 'EASY', recalledNotes: '', difficultyNote: '' });
    expect(done.status).toBe('DONE');
    expect(done.completedOn).toBe(TODAY);
    await expect(completeReview(r.id, TODAY, { rating: 'OK', recalledNotes: '', difficultyNote: '' })).rejects.toThrow(/já foi concluída/);
    const re = await reopenReview(r.id, TODAY);
    expect(re.status).toBe('PENDING');
    expect(re.rating).toBeNull();
  });

  it('reagendar altera só a revisão escolhida, sem duplicar nem mexer nas outras', async () => {
    const l = await mkLesson('2026-06-01');
    const d7 = l.reviews.find((x) => x.stage === 'D7')!;
    const out = await rescheduleReview(d7.id, '2026-06-20', TODAY);
    expect(out.status).toBe('RESCHEDULED');
    expect(out.scheduledDate).toBe('2026-06-20');
    expect(out.originalDate).toBe(d7.originalDate);
    expect(await prisma.review.count({ where: { lessonId: l.id } })).toBe(3);
    const others = await prisma.review.findMany({ where: { lessonId: l.id, stage: { not: 'D7' } } });
    expect(others.every((o) => o.scheduledDate === o.originalDate && o.status === 'PENDING')).toBe(true);
    // voltar à data original restaura PENDING
    const back = await rescheduleReview(d7.id, d7.originalDate, TODAY);
    expect(back.status).toBe('PENDING');
    // concluída não reagenda
    await completeReview(d7.id, TODAY, { rating: 'OK', recalledNotes: '', difficultyNote: '' });
    await expect(rescheduleReview(d7.id, '2026-07-01', TODAY)).rejects.toThrow(/concluídas/);
  });

  it('reagendamento em lote distribui por dia e ignora concluídas', async () => {
    const l = await mkLesson('2026-05-01');
    const ids = l.reviews.map((r) => r.id);
    await completeReview(ids[0], TODAY, { rating: 'OK', recalledNotes: '', difficultyNote: '' });
    const res = await rescheduleBatch(ids, '2026-06-15', 1);
    expect(res.updated).toBe(2);
    const rows = await prisma.review.findMany({ where: { id: { in: ids }, status: { not: 'DONE' } }, orderBy: { scheduledDate: 'asc' } });
    expect(rows.map((r) => r.scheduledDate)).toEqual(['2026-06-15', '2026-06-16']);
    expect(await prisma.review.count({ where: { lessonId: l.id } })).toBe(3);
  });

  it('revisão vencida aparece como OVERDUE e some quando a aula é excluída', async () => {
    const l = await mkLesson('2026-01-01');
    const all = await listReviews({ lessonId: l.id, today: TODAY });
    expect(JSON.stringify(all)).toContain('OVERDUE');
    await softDeleteLesson(l.id);
    const after = await listReviews({ lessonId: l.id, today: TODAY });
    expect(JSON.stringify(after)).not.toContain(l.reviews[0].id);
  });
});

describe('backup', () => {
  it('exporta e restaura todos os dados sem perdas', async () => {
    const q = await mkQuestion();
    const a = await createAttempt(q.id);
    await finishAttempt(a.id, { selectedOption: 'B' } as never);
    await mkLesson('2026-06-05');
    const before = await exportBackup(false);
    const counts = Object.fromEntries(Object.entries(before.data).map(([k, v]) => [k, v.length]));
    expect(counts.questions).toBeGreaterThan(0);
    expect(counts.reviews).toBeGreaterThan(0);

    // JSON round-trip, como no arquivo real
    const parsed = JSON.parse(JSON.stringify(before));
    await prisma.question.deleteMany();
    await prisma.lesson.deleteMany();
    expect(await prisma.question.count()).toBe(0);

    await restoreBackup(parsed);
    const after = await exportBackup(false);
    const counts2 = Object.fromEntries(Object.entries(after.data).map(([k, v]) => [k, v.length]));
    expect(counts2).toEqual(counts);
    expect(JSON.stringify(after.data.reviews)).toBe(JSON.stringify(before.data.reviews));
    expect(JSON.stringify(after.data.attempts)).toBe(JSON.stringify(before.data.attempts));
  });

  it('recusa arquivos inválidos sem tocar nos dados', async () => {
    const n = await prisma.question.count();
    await expect(restoreBackup({ app: 'outro' } as never)).rejects.toThrow(/inválido/);
    await expect(restoreBackup({ app: 'central-de-estudos', version: 99, data: {} } as never)).rejects.toThrow(/mais nova/);
    expect(await prisma.question.count()).toBe(n);
  });
});
