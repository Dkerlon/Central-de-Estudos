// Datas de calendário como strings "YYYY-MM-DD". Toda aritmética é feita com
// Date.UTC apenas sobre componentes de calendário — nunca depende do fuso do usuário.

export type Ymd = string;

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidYmd(s: unknown): s is Ymd {
  if (typeof s !== 'string') return false;
  const m = RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function toUtc(s: Ymd): number {
  const m = RE.exec(s);
  if (!m) throw new Error(`Data inválida: ${s}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fromUtc(ms: number): Ymd {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

export function addDays(s: Ymd, days: number): Ymd {
  const m = RE.exec(s);
  if (!m) throw new Error(`Data inválida: ${s}`);
  return fromUtc(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
}

export function diffDays(a: Ymd, b: Ymd): number {
  return Math.round((toUtc(a) - toUtc(b)) / 86400000);
}

/** Data de hoje no fuso LOCAL de quem executa (navegador ou servidor local). */
export function todayLocal(now: Date = new Date()): Ymd {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Converte um instante (Date) para a data local "YYYY-MM-DD". */
export const dateToYmd = todayLocal;

export function weekday(s: Ymd): number {
  return new Date(toUtc(s)).getUTCDay(); // 0 = domingo
}

export function startOfWeek(s: Ymd): Ymd {
  return addDays(s, -weekday(s));
}

export function startOfMonth(s: Ymd): Ymd {
  return `${s.slice(0, 7)}-01`;
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function addMonths(s: Ymd, n: number): Ymd {
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7)) - 1 + n;
  const ny = y + Math.floor(m / 12);
  const nm = ((m % 12) + 12) % 12;
  const day = Math.min(Number(s.slice(8, 10)), daysInMonth(ny, nm + 1));
  const p = (x: number) => String(x).padStart(2, '0');
  return `${ny}-${p(nm + 1)}-${p(day)}`;
}

/** Grade mensal de 6 semanas (42 dias) começando no domingo. */
export function monthGrid(anchor: Ymd): Ymd[] {
  const first = startOfWeek(startOfMonth(anchor));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

export function weekDays(anchor: Ymd): Ymd[] {
  const first = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export function formatBR(s: Ymd | null | undefined): string {
  if (!s) return '—';
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
}

export function formatBRShort(s: Ymd): string {
  return `${s.slice(8, 10)}/${s.slice(5, 7)}`;
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

export function monthName(s: Ymd): string {
  return MONTHS[Number(s.slice(5, 7)) - 1];
}

export function formatLong(s: Ymd): string {
  return `${WEEKDAYS_LONG[weekday(s)]}, ${Number(s.slice(8, 10))} de ${monthName(s)} de ${s.slice(0, 4)}`;
}

export function relativeDay(s: Ymd, today: Ymd): string {
  const d = diffDays(s, today);
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d === -1) return 'ontem';
  if (d > 0) return `em ${d} dias`;
  return `há ${-d} dias`;
}

export const REVIEW_STAGES = [
  { stage: 'D1', days: 1 },
  { stage: 'D7', days: 7 },
  { stage: 'D30', days: 30 },
] as const;

export type ReviewStage = (typeof REVIEW_STAGES)[number]['stage'];

/** D1 = estudo + 1 dia, D7 = + 7, D30 = + 30 — sempre a partir da data original do estudo. */
export function computeReviewDates(studiedOn: Ymd): Record<ReviewStage, Ymd> {
  return {
    D1: addDays(studiedOn, 1),
    D7: addDays(studiedOn, 7),
    D30: addDays(studiedOn, 30),
  };
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

export function formatHours(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${String(min % 60).padStart(2, '0')} min`;
}

// Variantes com início de semana configurável (0 = domingo, 1 = segunda).
export function startOfWeekW(s: Ymd, weekStart: number): Ymd {
  return addDays(s, -((weekday(s) - weekStart + 7) % 7));
}
export function monthGridW(anchor: Ymd, weekStart: number): Ymd[] {
  const first = startOfWeekW(startOfMonth(anchor), weekStart);
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}
export function weekDaysW(anchor: Ymd, weekStart: number): Ymd[] {
  const first = startOfWeekW(anchor, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}
