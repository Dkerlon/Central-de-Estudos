import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { vocabCardSchema } from '@/server/schemas';
import { createCard, deleteCard, getSession, getStats, getSummary, listCards, listHistory, reviewCard, updateCard } from '@/server/services/vocab';
import { exportBackup, restoreBackup } from '@/server/services/backup';

const NOW = new Date('2026-06-10T12:00:00');
const TODAY = '2026-06-10';
const mk = (front: string, meaning = 'significado') => createCard(vocabCardSchema.parse({ front, meaning }), TODAY);
const later = (days: number) => ({ now: new Date(NOW.getTime() + days * 86400000), today: new Date(Date.UTC(2026, 5, 10 + days)).toISOString().slice(0, 10) });

beforeEach(async () => {
  await prisma.flashcardReview.deleteMany();
  await prisma.flashcard.deleteMany();
});

describe('cadastro', () => {
  it('só frente e significado são obrigatórios', () => {
    expect(() => vocabCardSchema.parse({ front: '', meaning: 'x' })).toThrow();
    expect(() => vocabCardSchema.parse({ front: 'x', meaning: '' })).toThrow();
    expect(vocabCardSchema.parse({ front: ' Subverter ', meaning: 'x' })).toMatchObject({ front: 'Subverter', example: '', synonyms: '' });
  });
  it('evita duplicidade ignorando acentos, caixa e espaços', async () => {
    await mk('Subverter');
    await expect(mk('  SUBVERTER ')).rejects.toMatchObject({ status: 409 });
    await mk('Ágape');
    await expect(mk('agape')).rejects.toMatchObject({ status: 409 });
  });
  it('card novo nasce disponível e como "novo"', async () => {
    const c = await mk('Efêmero');
    expect(c).toMatchObject({ state: 'NEW', stage: 'new', reps: 0 });
    expect((await getSummary(NOW, TODAY)).pending).toBe(1);
  });
});

describe('revisão e histórico', () => {
  it('salva avaliação, atualiza datas/contadores e grava histórico', async () => {
    const c = await mk('Subverter');
    const r = await reviewCard(c.id, { rating: 4, expectedReps: 0 }, NOW, TODAY);
    expect(r.card).toMatchObject({ state: 'REVIEW', reps: 1, easyCount: 1, hardCount: 0, lastReviewDate: TODAY });
    expect(r.card.dueDate! > TODAY).toBe(true);
    const h = await listHistory({ cardId: c.id });
    expect(h.total).toBe(1);
    expect(h.items[0]).toMatchObject({ rating: 4, stateBefore: 'NEW', stateAfter: 'REVIEW', reviewedOn: TODAY });
  });
  it('conta avaliações difíceis e rejeita envio duplicado (expectedReps)', async () => {
    const c = await mk('Efêmero');
    await reviewCard(c.id, { rating: 1, expectedReps: 0 }, NOW, TODAY);
    await expect(reviewCard(c.id, { rating: 1, expectedReps: 0 }, NOW, TODAY)).rejects.toMatchObject({ status: 409 });
    expect(await prisma.flashcardReview.count({ where: { cardId: c.id } })).toBe(1);
    expect((await prisma.flashcard.findUnique({ where: { id: c.id } }))!.hardCount).toBe(1);
  });
  it('editar o card não perde histórico nem agendamento', async () => {
    const c = await mk('Subverter');
    const r = await reviewCard(c.id, { rating: 4 }, NOW, TODAY);
    const e = await updateCard(c.id, vocabCardSchema.parse({ front: 'Subverter', meaning: 'virar de cabeça para baixo', synonyms: 'subtrair' }), TODAY);
    expect(e).toMatchObject({ meaning: 'virar de cabeça para baixo', reps: 1, state: 'REVIEW', dueDate: r.card.dueDate });
    expect((await listHistory({ cardId: c.id })).total).toBe(1);
  });
  it('não permite renomear para uma palavra já existente', async () => {
    await mk('A palavra');
    const b = await mk('B palavra');
    await expect(updateCard(b.id, vocabCardSchema.parse({ front: 'a  PALAVRA', meaning: 'x' }))).rejects.toMatchObject({ status: 409 });
  });
  it('excluir remove o card e seu histórico', async () => {
    const c = await mk('Efêmero');
    await reviewCard(c.id, { rating: 3 }, NOW, TODAY);
    await deleteCard(c.id);
    expect(await prisma.flashcardReview.count()).toBe(0);
    await expect(deleteCard(c.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe('fila, pendências e estatísticas', () => {
  it('card avaliado como Fácil sai da fila e volta só no dia agendado', async () => {
    const c = await mk('Subverter');
    const r = await reviewCard(c.id, { rating: 4 }, NOW, TODAY);
    expect((await getSummary(NOW, TODAY)).pending).toBe(0);
    const d = later(r.nextInDays - 1);
    expect((await getSummary(d.now, d.today)).pending).toBe(0);
    const due = later(r.nextInDays);
    expect((await getSummary(due.now, due.today)).pending).toBe(1);
  });
  it('card em aprendizagem (minutos) volta na mesma sessão quando o tempo passa', async () => {
    const c = await mk('Efêmero');
    await reviewCard(c.id, { rating: 1 }, NOW, TODAY);
    expect((await getSummary(NOW, TODAY)).pending).toBe(0);
    expect((await getSummary(new Date(NOW.getTime() + 61_000), TODAY)).pending).toBe(1);
  });
  it('sessão respeita o limite e ordena: aprendizagem, revisões, novos; traz pré-visualização dos intervalos', async () => {
    const a = await mk('A'); await mk('B'); await mk('C');
    await reviewCard(a.id, { rating: 1 }, NOW, TODAY);
    const t = new Date(NOW.getTime() + 120_000);
    const s = await getSession(2, t, TODAY);
    expect(s.total).toBe(3);
    expect(s.cards).toHaveLength(2);
    expect(s.cards[0].front).toBe('A');
    expect(s.cards[0].previews).toMatchObject({ 1: expect.any(String), 4: expect.any(String) });
  });
  it('estatísticas: totais, hoje, taxa de acerto e histórico diário', async () => {
    const [a, b, c] = [await mk('A'), await mk('B'), await mk('C')];
    const ra = await reviewCard(a.id, { rating: 4 }, NOW, TODAY);
    await reviewCard(b.id, { rating: 1 }, NOW, TODAY);
    const st = await getStats(NOW, TODAY);
    expect(st).toMatchObject({ total: 3, new: 1, reviewsToday: 2, reviews30: 2, accuracy: 0.5, goodRate: 0.5 });
    expect(st.learning).toBe(2);
    expect(st.daily).toHaveLength(30);
    expect(st.daily[29]).toMatchObject({ date: TODAY, total: 2, r1: 1, r4: 1 });
    expect(st.forecast.reduce((n, d) => n + d.count, 0)).toBe(ra.nextInDays <= 14 ? 1 : 0);
    expect(c.id).toBeTruthy();
    expect((await listCards({ filter: 'new' }, NOW, TODAY)).map((x) => x.front)).toEqual(['C']);
    expect((await listCards({ q: 'a' }, NOW, TODAY)).length).toBeGreaterThan(0);
  });
});

describe('backup', () => {
  it('exporta e restaura cards e histórico', async () => {
    const c = await mk('Subverter');
    await reviewCard(c.id, { rating: 3 }, NOW, TODAY);
    const b = await exportBackup(false);
    await prisma.flashcardReview.deleteMany();
    await prisma.flashcard.deleteMany();
    await restoreBackup(JSON.parse(JSON.stringify(b)));
    const back = await prisma.flashcard.findUnique({ where: { id: c.id } });
    expect(back).toMatchObject({ front: 'Subverter', reps: 1 });
    expect(await prisma.flashcardReview.count({ where: { cardId: c.id } })).toBe(1);
  });
});
