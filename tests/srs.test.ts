import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, MATURE_DAYS, intervalFor, isDue, newSrsCard, previewAll, retrievability, schedule, type Rating, type SrsCard } from '@/lib/srs';

const T0 = new Date('2026-06-10T12:00:00');
const D0 = '2026-06-10';
const dayAfter = (n: number) => ({ now: new Date(T0.getTime() + n * 86400000), today: new Date(T0.getTime() + n * 86400000).toISOString().slice(0, 10) });

/** Simula uma sequência de avaliações, sempre revisando exatamente no dia agendado. */
function run(ratings: Rating[]) {
  let card: SrsCard = newSrsCard();
  let now = T0;
  let today = D0;
  const out: { rating: Rating; days: number; minutes: number; state: string }[] = [];
  for (const r of ratings) {
    const s = schedule(card, r, now, today);
    out.push({ rating: r, days: s.intervalDays, minutes: s.intervalMinutes, state: s.card.state });
    card = s.card;
    if (s.intervalDays > 0) { now = s.dueAt; today = s.dueDate; } else { now = s.dueAt; today = now.toISOString().slice(0, 10) === today ? today : today; }
  }
  return { card, out };
}

describe('curva de esquecimento', () => {
  it('R(S, S) ≈ 90% e o intervalo para 90% é igual à estabilidade', () => {
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 5);
    expect(intervalFor(10, 0.9)).toBeCloseTo(10, 5);
  });
  it('decai com o tempo e é 100% no instante da revisão', () => {
    expect(retrievability(0, 5)).toBe(1);
    expect(retrievability(30, 5)).toBeLessThan(retrievability(5, 5));
  });
});

describe('card novo', () => {
  it('Difícil volta em ~1 minuto e continua em aprendizagem', () => {
    const s = schedule(newSrsCard(), 1, T0, D0);
    expect(s.card.state).toBe('LEARNING');
    expect(s.intervalMinutes).toBe(1);
    expect(s.dueAt.getTime() - T0.getTime()).toBe(60000);
    expect(s.dueDate).toBe(D0);
  });
  it('Médio volta em poucos minutos; Bom avança para o segundo passo (10 min)', () => {
    expect(schedule(newSrsCard(), 2, T0, D0).intervalMinutes).toBe(6);
    const g = schedule(newSrsCard(), 3, T0, D0);
    expect(g.card.state).toBe('LEARNING');
    expect(g.card.step).toBe(1);
    expect(g.intervalMinutes).toBe(10);
  });
  it('Bom em todos os passos gradua para REVIEW com ≥ 1 dia; Fácil gradua direto com intervalo maior', () => {
    const a = schedule(newSrsCard(), 3, T0, D0);
    const b = schedule(a.card, 3, a.dueAt, D0);
    expect(b.card.state).toBe('REVIEW');
    expect(b.intervalDays).toBeGreaterThanOrEqual(1);
    const e = schedule(newSrsCard(), 4, T0, D0);
    expect(e.card.state).toBe('REVIEW');
    expect(e.intervalDays).toBeGreaterThan(b.intervalDays);
    expect(e.dueDate).toBe(new Date(T0.getTime() + e.intervalDays * 86400000).toISOString().slice(0, 10));
  });
  it('registra revisão: reps, data da última revisão', () => {
    const s = schedule(newSrsCard(), 3, T0, D0);
    expect(s.card.reps).toBe(1);
    expect(s.card.lastReviewAt).toEqual(T0);
    expect(s.card.lastReviewDate).toBe(D0);
  });
});

describe('card em revisão', () => {
  const graduated = (): SrsCard => schedule(newSrsCard(), 4, T0, D0).card;
  it('intervalos crescem Médio < Bom < Fácil e Difícil entra em reaprendizagem', () => {
    const c = graduated();
    const at = dayAfter(5);
    const p = previewAll(c, at.now, at.today);
    expect(p[2].intervalDays).toBeLessThan(p[3].intervalDays);
    expect(p[3].intervalDays).toBeLessThan(p[4].intervalDays);
    expect(p[1].card.state).toBe('RELEARNING');
    expect(p[1].intervalDays).toBe(0);
    expect(p[1].card.lapses).toBe(1);
    expect(p[1].card.stability).toBeLessThan(c.stability);
  });
  it('acertos consecutivos aumentam os intervalos progressivamente', () => {
    const { out } = run([3, 3, 3, 3, 3, 3, 3]);
    const days = out.map((o) => o.days).filter((d) => d > 0);
    expect(days.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < days.length; i++) {
      if (days[i - 1] >= DEFAULT_PARAMS.maxIntervalDays) expect(days[i]).toBe(DEFAULT_PARAMS.maxIntervalDays);
      else expect(days[i]).toBeGreaterThan(days[i - 1]);
    }
  });
  it('Fácil várias vezes não volta todo dia e respeita o intervalo máximo', () => {
    const { out, card } = run([4, 4, 4, 4, 4, 4, 4, 4]);
    expect(out[3].days).toBeGreaterThan(30);
    expect(out.every((o) => o.days <= DEFAULT_PARAMS.maxIntervalDays)).toBe(true);
    expect(card.state).toBe('REVIEW');
  });
  it('card que o usuário erra repetidamente continua voltando com frequência', () => {
    const { out, card } = run([4, 3, 1, 3, 1, 3, 1, 3]);
    expect(card.lapses).toBe(3);
    const longest = Math.max(...out.map((o) => o.days));
    const good = run([4, 3, 3, 3, 3, 3, 3, 3]).out;
    expect(longest).toBeLessThan(Math.max(...good.map((o) => o.days)));
  });
  it('revisar antes do prazo rende menos estabilidade que no prazo', () => {
    const c = graduated();
    const early = dayAfter(1);
    const onTime = dayAfter(c.stability > 0 ? 14 : 1);
    expect(schedule(c, 3, early.now, early.today).card.stability).toBeLessThan(schedule(c, 3, onTime.now, onTime.today).card.stability);
  });
  it('dificuldade sobe ao errar e desce ao acertar fácil, sempre em 1..10', () => {
    const c = graduated();
    const at = dayAfter(10);
    expect(schedule(c, 1, at.now, at.today).card.difficulty).toBeGreaterThan(c.difficulty);
    expect(schedule(c, 4, at.now, at.today).card.difficulty).toBeLessThan(c.difficulty);
    let x = c;
    for (let i = 0; i < 40; i++) x = schedule(x, 1, at.now, at.today).card;
    expect(x.difficulty).toBeLessThanOrEqual(10);
    expect(x.difficulty).toBeGreaterThanOrEqual(1);
  });
});

describe('reaprendizagem', () => {
  it('após o lapso, Bom volta a REVIEW com ≥ 1 dia', () => {
    const c = schedule(newSrsCard(), 4, T0, D0).card;
    const at = dayAfter(10);
    const lapse = schedule(c, 1, at.now, at.today);
    const back = schedule(lapse.card, 3, lapse.dueAt, at.today);
    expect(back.card.state).toBe('REVIEW');
    expect(back.intervalDays).toBeGreaterThanOrEqual(1);
  });
});

describe('datas de revisão', () => {
  it('dueDate = hoje + intervalo (aritmética de calendário, sem fuso)', () => {
    const s = schedule(newSrsCard(), 4, T0, '2026-12-28');
    const exp = new Date(Date.UTC(2026, 11, 28 + s.intervalDays)).toISOString().slice(0, 10);
    expect(s.dueDate).toBe(exp);
  });
  it('isDue: novo sempre; minutos pelo instante; dias pela data', () => {
    const now = T0;
    expect(isDue({ state: 'NEW', dueAt: null, dueDate: null }, now, D0)).toBe(true);
    expect(isDue({ state: 'LEARNING', dueAt: new Date(now.getTime() + 60000), dueDate: D0 }, now, D0)).toBe(false);
    expect(isDue({ state: 'LEARNING', dueAt: new Date(now.getTime() - 1), dueDate: D0 }, now, D0)).toBe(true);
    expect(isDue({ state: 'REVIEW', dueAt: new Date(now.getTime() + 3600000), dueDate: D0 }, now, D0)).toBe(true);
    expect(isDue({ state: 'REVIEW', dueAt: new Date(now.getTime() + 86400000), dueDate: '2026-06-11' }, now, D0)).toBe(false);
  });
  it('consolidado = REVIEW com intervalo ≥ 21 dias é alcançável', () => {
    const { out } = run([4, 4, 4]);
    expect(out[out.length - 1].days).toBeGreaterThanOrEqual(MATURE_DAYS);
  });
});
