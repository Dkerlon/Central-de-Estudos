import { describe, expect, it } from 'vitest';
import { outcomeToCorrect } from '@/lib/constants';
import { computeStats, type AttemptLite } from '@/server/services/questions';
import { effectiveStatus } from '@/server/services/reviews';
import { stripHtml } from '@/lib/html';
import { formatDuration } from '@/lib/dates';

const att = (o: Partial<AttemptLite>): AttemptLite => ({ id: 'x', number: 1, status: 'FINISHED', isCorrect: null, outcome: null, elapsedMs: 0, finishedAt: new Date(), startedAt: new Date(), errorReason: null, ...o });

describe('resultado das tentativas', () => {
  it('mapeia resultados para acerto/erro', () => {
    expect(outcomeToCorrect('CORRECT')).toBe(true);
    expect(outcomeToCorrect('SLOW')).toBe(true);
    expect(outcomeToCorrect('WRONG')).toBe(false);
    expect(outcomeToCorrect('UNSOLVED')).toBe(false);
    expect(outcomeToCorrect('HELPED')).toBeNull();
    expect(outcomeToCorrect(null)).toBeNull();
  });
  it('taxa de acerto ignora tentativas sem resultado e em andamento', () => {
    const s = computeStats([
      att({ isCorrect: true, elapsedMs: 60000, finishedAt: new Date(2026, 0, 1) }),
      att({ isCorrect: false, elapsedMs: 120000, finishedAt: new Date(2026, 0, 2) }),
      att({ isCorrect: null, elapsedMs: 0 }),
      att({ status: 'IN_PROGRESS', isCorrect: true }),
    ]);
    expect(s.attempts).toBe(3);
    expect(s.inProgress).toBe(1);
    expect(s.hits).toBe(1);
    expect(s.misses).toBe(1);
    expect(s.rate).toBe(0.5);
    expect(s.avgMs).toBe(90000);
    expect(s.bestMs).toBe(60000);
    expect(s.lastCorrect).toBeNull(); // última (mais recente) foi a sem resultado
  });
  it('sem tentativas: taxa nula', () => {
    expect(computeStats([]).rate).toBeNull();
  });
});

describe('status derivado de revisão', () => {
  it('atrasada quando a data já passou', () => {
    expect(effectiveStatus({ status: 'PENDING', scheduledDate: '2026-05-01' }, '2026-05-02')).toBe('OVERDUE');
    expect(effectiveStatus({ status: 'PENDING', scheduledDate: '2026-05-02' }, '2026-05-02')).toBe('PENDING');
    expect(effectiveStatus({ status: 'RESCHEDULED', scheduledDate: '2026-05-01' }, '2026-05-02')).toBe('OVERDUE');
    expect(effectiveStatus({ status: 'RESCHEDULED', scheduledDate: '2026-05-09' }, '2026-05-02')).toBe('RESCHEDULED');
    expect(effectiveStatus({ status: 'DONE', scheduledDate: '2026-04-01' }, '2026-05-02')).toBe('DONE');
  });
});

describe('utilitários', () => {
  it('stripHtml remove marcação', () => {
    expect(stripHtml('<p>Olá <b>mundo</b></p>')).toContain('Olá mundo');
  });
  it('formatDuration', () => {
    expect(formatDuration(65000)).toBe('01:05');
    expect(formatDuration(3_725_000)).toMatch(/1:02:05|01:02:05/);
  });
});
