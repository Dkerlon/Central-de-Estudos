import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { lessonSchema, scheduleImportSchema, sessionCreateSchema } from '@/server/schemas';
import { createLesson } from '@/server/services/lessons';
import { completeReview } from '@/server/services/reviews';
import { createSession, createWeek, deleteWeek, duplicateSession, getDay, getWeek, importWeek, listWeeks, moveSession, patchItem, setSessionLesson, setSessionStatus, updateSession } from '@/server/services/schedule';
import { weekSchema } from '@/server/schemas';
import { parseScheduleText, splitTeacher } from '@/lib/schedule-import';
import { computeWeekStats, deriveSessionStatus, pickDefaultWeek, subjectColor, durationMin } from '@/lib/schedule';

const TODAY = '2026-12-14';
const week1 = fs.readFileSync(path.resolve(__dirname, '../scripts/dados/semana-1.txt'), 'utf8');

describe('interpretação do texto do cronograma', () => {
  it('separa professor do conteúdo', () => {
    expect(splitTeacher('Níveis de organização — Prof. Samuel.')).toEqual({ title: 'Níveis de organização', teacher: 'Samuel' });
    expect(splitTeacher('Potência de 10 na Física — Partes 1 e 2 — Prof. Coelho.')).toEqual({ title: 'Potência de 10 na Física — Partes 1 e 2', teacher: 'Coelho' });
    expect(splitTeacher('Exercícios de fixação.')).toEqual({ title: 'Exercícios de fixação', teacher: '' });
    expect(splitTeacher('Reprodução (Profª Ana)')).toEqual({ title: 'Reprodução', teacher: 'Ana' });
  });

  it('interpreta a Semana 1 completa sem pendências de correção', () => {
    const p = parseScheduleText(week1);
    expect(p.issues).toEqual([]);
    expect(p.ok).toBe(true);
    expect([p.number, p.total, p.startDate, p.endDate]).toEqual([1, 42, '2026-12-13', '2026-12-19']);
    expect(p.sessions).toHaveLength(16);
    expect(p.sessions.reduce((n, s) => n + s.items.length, 0)).toBe(71);
    const dom = p.sessions[0];
    expect([dom.date, dom.startTime, dom.endTime, dom.subjectLabel, dom.mainTopic]).toEqual(['2026-12-13', '19:30', '21:30', 'Matemática', 'Conjuntos numéricos']);
    const interp = p.sessions[2];
    expect(interp.subjectLabel).toBe('Interpretação de texto');
    expect(interp.teacher).toBe('João Filho');
    expect(interp.items).toHaveLength(3);
    expect(p.sessions.at(-1)!.date).toBe('2026-12-19');
    expect(p.sessions.at(-1)!.subjectLabel).toBe('Revisão geral e resolução de questões');
  });

  it('aceita matéria na linha seguinte ao horário e derivar datas do dia da semana', () => {
    const p = parseScheduleText('SEMANA 2 — 20/12/2026 a 26/12/2026\nSEGUNDA-FEIRA\n07:00 às 10:00\nMatemática\n- Funções.\n');
    expect(p.issues).toEqual([]);
    expect(p.sessions[0]).toMatchObject({ date: '2026-12-21', startTime: '07:00', endTime: '10:00', subjectLabel: 'Matemática' });
  });

  it('sinaliza trechos que não consegue identificar', () => {
    const p = parseScheduleText('SEMANA 1 — 13/12/2026 a 19/12/2026\nSEGUNDA-FEIRA\n10:00 – 09:00 | Física\n* Algo.\nlinha solta qualquer\n* Conteúdo.\n\nQUARTA-FEIRA\n* sem horário');
    expect(p.ok).toBe(false);
    const msgs = p.issues.map((i) => i.message).join(' | ');
    expect(msgs).toContain('depois do início');
    expect(msgs).toContain('não reconhecido');
    expect(msgs).toContain('fora de uma sessão');
    expect(parseScheduleText('Matemática\n* a').issues[0].message).toContain('Cabeçalho');
  });
});

describe('regras de progresso e cores', () => {
  it('calcula horas e progresso ponderado, ignorando sessões reprogramadas', () => {
    const s = (status: string, st: string, en: string, items: string[], movedAt: Date | null = null) => ({ date: '2026-12-14', startTime: st, endTime: en, status, movedAt, items: items.map((x) => ({ status: x })) });
    const stats = computeWeekStats([s('DONE', '07:00', '10:00', ['DONE']), s('IN_PROGRESS', '18:00', '21:00', ['DONE', 'PENDING']), s('PENDING', '22:00', '23:00', [], null), s('PENDING', '06:00', '07:00', ['PENDING'], new Date())]);
    expect(stats).toMatchObject({ plannedMin: 420, doneMin: 180, sessions: 3, doneSessions: 1, pendingActivities: 2, studyDays: 1 });
    expect(stats.progressPct).toBe(Math.round(((180 + 90) / 420) * 100));
  });
  it('não conclui sessão pelo horário e permite sessão sem conteúdos', () => {
    expect(deriveSessionStatus('PENDING', [{ status: 'DONE' }, { status: 'DONE' }])).toBe('DONE');
    expect(deriveSessionStatus('DONE', [{ status: 'DONE' }, { status: 'PENDING' }])).toBe('IN_PROGRESS');
    expect(deriveSessionStatus('DONE', [{ status: 'PENDING' }])).toBe('PENDING');
    expect(deriveSessionStatus('DONE', [])).toBe('DONE');
    expect(deriveSessionStatus('PENDING', [])).toBe('PENDING');
    expect(deriveSessionStatus('SKIPPED', [{ status: 'DONE' }])).toBe('SKIPPED');
  });
  it('escolhe a semana padrão e mantém cores por disciplina', () => {
    const ws = [{ id: 'a', startDate: '2026-12-13', endDate: '2026-12-19' }, { id: 'b', startDate: '2026-12-20', endDate: '2026-12-26' }];
    expect(pickDefaultWeek(ws, '2026-12-15')?.id).toBe('a');
    expect(pickDefaultWeek(ws, '2026-12-08')?.id).toBe('a');
    expect(pickDefaultWeek(ws, '2027-02-01')?.id).toBe('b');
    expect(pickDefaultWeek([], '2026-12-08')).toBeNull();
    expect(subjectColor('História da Arte e Literatura')).toBe(subjectColor('Literatura'));
    expect(subjectColor('História Geral e História do Brasil')).not.toBe(subjectColor('Literatura'));
    expect(durationMin('07:00', '10:30')).toBe(210);
  });
});

let subjectId: string;
beforeAll(async () => {
  // O banco de teste é compartilhado entre arquivos: reaproveita matérias já criadas por outros testes.
  subjectId = (await prisma.subject.findFirst({ where: { name: 'Matemática' } }))?.id ?? (await prisma.subject.create({ data: { name: 'Matemática', color: '#6366f1', icon: 'sigma' } })).id;
  if (!(await prisma.subject.findFirst({ where: { name: 'Português' } }))) await prisma.subject.create({ data: { name: 'Português', color: '#ec4899', icon: 'languages', topics: { create: [{ name: 'Gramática' }] } } });
});

describe('persistência do cronograma', () => {
  it('importa a Semana 1, reaproveita matérias e não duplica', async () => {
    const parsed = parseScheduleText(week1);
    const input = scheduleImportSchema.parse({ mode: 'create', week: { name: parsed.name, number: parsed.number, total: parsed.total, startDate: parsed.startDate, endDate: parsed.endDate }, sessions: parsed.sessions });
    const id = await importWeek(input);
    const w = await getWeek(id, TODAY);
    expect(w.sessions).toHaveLength(16);
    expect(w.stats.sessions).toBe(16);
    expect(w.stats.plannedMin).toBe(parsed.sessions.reduce((n, s) => n + durationMin(s.startTime, s.endTime), 0));
    // Matemática existente foi reaproveitada; nenhuma matéria "Matemática" duplicada
    expect(await prisma.subject.count({ where: { name: 'Matemática' } })).toBe(1);
    expect(w.sessions.find((s) => s.subjectLabel === 'Matemática')!.subjectId).toBe(subjectId);
    const gram = w.sessions.find((s) => s.subjectLabel === 'Gramática')!;
    expect(gram.subjectId).not.toBeNull();
    expect(gram.topicId).not.toBeNull();
    expect(await prisma.subject.count({ where: { name: 'Filosofia/Sociologia' } })).toBe(1);
    // conflito sem confirmação
    await expect(importWeek(input)).rejects.toMatchObject({ status: 409 });
    expect((await listWeeks(TODAY)).filter((x) => x.startDate === '2026-12-13')).toHaveLength(1);
  });

  it('marca conteúdos e a sessão/semana acompanham; sessão sem conteúdos pode ser concluída', async () => {
    const w = (await listWeeks(TODAY))[0];
    const full = await getWeek(w.id, TODAY);
    const mat = full.sessions.find((s) => s.date === '2026-12-13')!;
    await patchItem(mat.items[0].id, { status: 'DONE' });
    let s = (await getWeek(w.id, TODAY)).sessions.find((x) => x.id === mat.id)!;
    expect(s.status).toBe('IN_PROGRESS');
    await patchItem(mat.items[1].id, { status: 'DONE' });
    s = (await getWeek(w.id, TODAY)).sessions.find((x) => x.id === mat.id)!;
    expect(s.status).toBe('DONE');
    await patchItem(mat.items[1].id, { status: 'PENDING' });
    s = (await getWeek(w.id, TODAY)).sessions.find((x) => x.id === mat.id)!;
    expect(s.status).toBe('IN_PROGRESS');

    const id = await createSession(w.id, sessionCreateSchema.parse({ weekId: w.id, date: '2026-12-19', startTime: '20:00', endTime: '21:00', subjectLabel: 'Redação', activityType: 'ESSAY' }));
    await setSessionStatus(id, 'DONE');
    expect((await prisma.studySession.findUnique({ where: { id } }))!.status).toBe('DONE');
    await expect(createSession(w.id, sessionCreateSchema.parse({ weekId: w.id, date: '2027-01-01', startTime: '20:00', endTime: '21:00', subjectLabel: 'X' }))).rejects.toMatchObject({ status: 400 });
  });

  it('editar a sessão preserva o progresso dos conteúdos existentes', async () => {
    const w = (await listWeeks(TODAY))[0];
    const full = await getWeek(w.id, TODAY);
    const s = full.sessions.find((x) => x.date === '2026-12-13')!;
    const [a, b] = s.items;
    await updateSession(s.id, {
      date: s.date, startTime: s.startTime, endTime: s.endTime, subjectLabel: s.subjectLabel, subjectId: s.subjectId, topicId: s.topicId, teacher: '', mainTopic: s.mainTopic, activityType: 'CLASS_EXERCISES', notes: 'obs', isRecovery: false,
      items: [{ id: b.id, title: `${b.title} (editado)`, teacher: '', notes: 'n', status: b.status as 'PENDING' }, { id: a.id, title: a.title, teacher: '', notes: '', status: a.status as 'DONE' }, { title: 'Novo', teacher: '', notes: '', status: 'PENDING' }],
    } as never);
    const after = (await getWeek(w.id, TODAY)).sessions.find((x) => x.id === s.id)!;
    expect(after.items.map((i) => i.title)).toEqual([`${b.title} (editado)`, a.title, 'Novo']);
    expect(after.items.find((i) => i.id === a.id)!.status).toBe('DONE');
    expect(after.notes).toBe('obs');
  });

  it('reprogramar preserva a original; duplicar cria recuperação', async () => {
    const w = (await listWeeks(TODAY))[0];
    const full = await getWeek(w.id, TODAY);
    const s = full.sessions.find((x) => x.date === '2026-12-14' && x.subjectLabel === 'Matemática')!;
    await patchItem(s.items[0].id, { status: 'DONE' });
    const copyId = await moveSession(s.id, w.id, '2026-12-19');
    const after = await getWeek(w.id, TODAY);
    const orig = after.sessions.find((x) => x.id === s.id)!;
    const copy = after.sessions.find((x) => x.id === copyId)!;
    expect(orig.movedAt).not.toBeNull();
    expect(orig.items).toHaveLength(s.items.length); // histórico intacto
    expect(copy.isRecovery).toBe(true);
    expect(copy.originSessionId).toBe(s.id);
    expect(copy.items).toHaveLength(s.items.length - 1); // só as pendências
    await expect(moveSession(s.id, w.id, '2026-12-19')).rejects.toMatchObject({ status: 409 });
    const dupId = await duplicateSession(s.id, w.id, '2026-12-18');
    expect((await getWeek(w.id, TODAY)).sessions.find((x) => x.id === dupId)!.items).toHaveLength(s.items.length);
    // movida não conta nas estatísticas
    expect(after.stats.sessions).toBe(after.sessions.filter((x) => !x.movedAt).length);
  });

  it('vincula aula à sessão e mostra as revisões D1/D7/D30 do módulo existente', async () => {
    const w = (await listWeeks(TODAY))[0];
    const s = (await getWeek(w.id, TODAY)).sessions.find((x) => x.date === '2026-12-15' && x.subjectLabel === 'Física')!;
    const lesson = await createLesson(lessonSchema.parse({ title: 'Proporção entre grandezas', subjectId, studiedOn: '2026-12-15' }));
    await setSessionLesson(s.id, lesson.id);
    const got = (await getDay('2026-12-15', '2026-12-17')).sessions.find((x) => x.id === s.id)!;
    expect(got.lesson!.reviews.map((r) => r.stage)).toEqual(['D1', 'D7', 'D30']);
    expect(got.lesson!.reviews[0].effectiveStatus).toBe('OVERDUE');
    await completeReview(lesson.reviews[0].id, '2026-12-17', { rating: 'OK', recalledNotes: '', difficultyNote: '' });
    expect((await getDay('2026-12-15', '2026-12-17')).sessions.find((x) => x.id === s.id)!.lesson!.reviews[0].effectiveStatus).toBe('DONE');
    // as revisões continuam sendo geradas só pelo módulo de aulas
    expect(await prisma.review.count({ where: { lessonId: lesson.id } })).toBe(3);
  });

  it('valida semana e substitui somente com pedido explícito', async () => {
    expect(() => weekSchema.parse({ name: 'x', startDate: '2026-12-20', endDate: '2026-12-19' })).toThrow();
    const wk = await createWeek(weekSchema.parse({ name: 'Semana 2', number: 2, total: 42, startDate: '2026-12-20', endDate: '2026-12-26' }));
    await expect(createWeek(weekSchema.parse({ name: 'Choque', startDate: '2026-12-22', endDate: '2026-12-28' }))).rejects.toMatchObject({ status: 409 });
    const input = scheduleImportSchema.parse({ mode: 'append', week: { name: 'Semana 2', startDate: '2026-12-20', endDate: '2026-12-26' }, sessions: [{ date: '2026-12-21', startTime: '07:00', endTime: '08:00', subjectLabel: 'Física', items: [{ title: 'a' }] }] });
    await importWeek(input);
    expect((await getWeek(wk.id, TODAY)).sessions).toHaveLength(1);
    await importWeek({ ...input, mode: 'replace' });
    expect((await getWeek(wk.id, TODAY)).sessions).toHaveLength(1);
    await deleteWeek(wk.id);
    expect(await prisma.studySession.count({ where: { weekId: wk.id } })).toBe(0);
  });
});
