import { describe, expect, it } from 'vitest';
import { addDays, addMonths, computeReviewDates, diffDays, isValidYmd, monthGridW, todayLocal, weekday } from '@/lib/dates';

describe('datas de calendário', () => {
  it('calcula D1, D7 e D30 a partir da data do estudo', () => {
    expect(computeReviewDates('2026-03-10')).toEqual({ D1: '2026-03-11', D7: '2026-03-17', D30: '2026-04-09' });
  });
  it('atravessa virada de mês e de ano', () => {
    expect(computeReviewDates('2026-12-31')).toEqual({ D1: '2027-01-01', D7: '2027-01-07', D30: '2027-01-30' });
    expect(computeReviewDates('2026-01-31').D30).toBe('2026-03-02');
  });
  it('respeita ano bissexto', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(isValidYmd('2028-02-29')).toBe(true);
    expect(isValidYmd('2027-02-29')).toBe(false);
  });
  it('não sofre deslocamento por fuso/horário de verão', () => {
    for (let i = 0; i < 400; i++) {
      const d = addDays('2026-01-01', i);
      expect(diffDays(addDays(d, 30), d)).toBe(30);
    }
  });
  it('diffDays e addMonths', () => {
    expect(diffDays('2026-03-01', '2026-02-01')).toBe(28);
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-01-15', -2)).toBe('2025-11-15');
  });
  it('todayLocal usa componentes locais', () => {
    expect(todayLocal(new Date(2026, 5, 9, 23, 59))).toBe('2026-06-09');
    expect(todayLocal(new Date(2026, 5, 9, 0, 0))).toBe('2026-06-09');
  });
  it('grade mensal tem 42 dias e começa no dia da semana configurado', () => {
    const sun = monthGridW('2026-03-15', 0);
    expect(sun).toHaveLength(42);
    expect(weekday(sun[0])).toBe(0);
    const mon = monthGridW('2026-03-15', 1);
    expect(weekday(mon[0])).toBe(1);
    expect(sun).toContain('2026-03-01');
    expect(sun).toContain('2026-03-31');
  });
});
