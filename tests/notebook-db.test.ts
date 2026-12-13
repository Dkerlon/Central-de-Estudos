import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { questionSchema, attemptPatchSchema } from '@/server/schemas';
import { createQuestion } from '@/server/services/questions';
import { createAttempt, patchAttempt, getAttempt } from '@/server/services/attempts';
import { addPage, deletePage, listPages, patchPage } from '@/server/services/notebook';
import { exportBackup, restoreBackup } from '@/server/services/backup';
import { serializePage } from '@/lib/notebook-engine';

let questionId: string;
beforeAll(async () => {
  const subject = await prisma.subject.create({ data: { name: 'Física', color: '#0ea5e9', icon: 'atom' } });
  questionId = (await createQuestion(questionSchema.parse({ title: 'Q caderno', subjectId: subject.id, statementHtml: '<p>x</p>', options: [{ label: 'A', text: '1' }, { label: 'B', text: '2' }], correctOption: 'A' }))).id;
});

const data = (n: number) => serializePage(Array.from({ length: n }, (_, i) => ({ id: `e${i}`, t: 's' as const, k: 'pen' as const, c: '#000', w: 3, o: 1, p: [i, i, i + 5, i + 5] })));

describe('caderno digital no servidor', () => {
  it('cria a primeira página sozinha, sem duplicar em leituras simultâneas', async () => {
    const a = await createAttempt(questionId);
    const lists = await Promise.all([listPages(a.id), listPages(a.id), listPages(a.id)]);
    for (const l of lists) expect(l).toHaveLength(1);
    expect(await prisma.notebookPage.count({ where: { attemptId: a.id } })).toBe(1);
  });

  it('adiciona páginas em ordem, salva conteúdo e papel', async () => {
    const a = await createAttempt(questionId);
    const [p0] = await listPages(a.id);
    const p1 = await addPage(a.id, 'GRID');
    const p2 = await addPage(a.id);
    expect([p0.position, p1.position, p2.position]).toEqual([0, 1, 2]);
    expect(p1.paper).toBe('GRID');
    await patchPage(a.id, p1.id, { data: data(3), paper: 'DOTS' });
    const again = await listPages(a.id);
    expect(again.map((p) => p.id)).toEqual([p0.id, p1.id, p2.id]);
    expect(again[1].paper).toBe('DOTS');
    expect(JSON.parse(again[1].data).els).toHaveLength(3);
  });

  it('cada tentativa tem seu próprio caderno, independente', async () => {
    const a1 = await createAttempt(questionId), a2 = await createAttempt(questionId);
    const [p1] = await listPages(a1.id), [p2] = await listPages(a2.id);
    await patchPage(a1.id, p1.id, { data: data(2) });
    expect(JSON.parse((await listPages(a2.id))[0].data || '{"els":[]}').els).toHaveLength(0);
    // uma página só é editável pela tentativa dona
    await expect(patchPage(a1.id, p2.id, { data: data(1) })).rejects.toThrow(/não encontrad/i);
  });

  it('excluir página reindexa preservando a ordem e nunca remove a última', async () => {
    const a = await createAttempt(questionId);
    const [p0] = await listPages(a.id);
    const p1 = await addPage(a.id), p2 = await addPage(a.id);
    const rest = await deletePage(a.id, p1.id);
    expect(rest.map((p) => [p.id, p.position])).toEqual([[p0.id, 0], [p2.id, 1]]);
    await deletePage(a.id, p0.id);
    await expect(deletePage(a.id, p2.id)).rejects.toThrow(/ao menos uma página/);
  });

  it('rejeita dados corrompidos e papéis inválidos', async () => {
    const a = await createAttempt(questionId);
    const [p] = await listPages(a.id);
    await expect(patchPage(a.id, p.id, { data: '{nao-json' })).rejects.toThrow(/inválidos/);
    await expect(patchPage(a.id, p.id, { data: '{"v":1,"els":"x"}' })).rejects.toThrow(/inválidos/);
    await expect(patchPage(a.id, p.id, { data: '' })).resolves.toBeTruthy();
  });

  it('modo de resolução: padrão é caderno e a troca não apaga o texto nem o desenho', async () => {
    const a = await createAttempt(questionId);
    expect((await getAttempt(a.id)).solveMode).toBe('NOTEBOOK');
    const [p] = await listPages(a.id);
    await patchPage(a.id, p.id, { data: data(4) });
    await patchAttempt(a.id, attemptPatchSchema.parse({ solutionHtml: '<p>texto</p>' }));
    await patchAttempt(a.id, attemptPatchSchema.parse({ solveMode: 'TEXT' }));
    await patchAttempt(a.id, attemptPatchSchema.parse({ solveMode: 'NOTEBOOK' }));
    const got = await getAttempt(a.id);
    expect(got.solutionHtml).toBe('<p>texto</p>');
    expect(JSON.parse((await listPages(a.id))[0].data).els).toHaveLength(4);
    expect(() => attemptPatchSchema.parse({ solveMode: 'OUTRO' })).toThrow();
  });

  it('o caderno entra no backup e volta intacto na restauração', async () => {
    const a = await createAttempt(questionId);
    const [p] = await listPages(a.id);
    await addPage(a.id, 'LINED');
    await patchPage(a.id, p.id, { data: data(5) });
    const backup = JSON.parse(JSON.stringify(await exportBackup(false)));
    expect(backup.data.notebookPages.length).toBeGreaterThan(0);
    const before = await prisma.notebookPage.findMany({ orderBy: { id: 'asc' } });
    await restoreBackup(backup);
    const after = await prisma.notebookPage.findMany({ orderBy: { id: 'asc' } });
    expect(after.map((x) => [x.id, x.attemptId, x.position, x.paper, x.data])).toEqual(before.map((x) => [x.id, x.attemptId, x.position, x.paper, x.data]));
  });

  it('excluir a tentativa remove seu caderno (cascata)', async () => {
    const a = await createAttempt(questionId);
    await listPages(a.id);
    await prisma.attempt.delete({ where: { id: a.id } });
    expect(await prisma.notebookPage.count({ where: { attemptId: a.id } })).toBe(0);
  });
});
