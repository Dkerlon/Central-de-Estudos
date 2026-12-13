// Regras puras do Cronograma Semanal (sem acesso a banco nem DOM): cores, horas, progresso e estatísticas.
import { addDays, diffDays, type Ymd } from './dates';

export const STATUSES = ['PENDING', 'IN_PROGRESS', 'DONE', 'SKIPPED'] as const;
export type StudyStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<StudyStatus, string> = { PENDING: 'Pendente', IN_PROGRESS: 'Em andamento', DONE: 'Concluído', SKIPPED: 'Não realizado' };

export const ACTIVITY_TYPES = ['CLASS', 'CLASS_EXERCISES', 'EXERCISES', 'REVIEW', 'MOCK', 'ESSAY'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export const ACTIVITY_LABEL: Record<ActivityType, string> = { CLASS: 'Aula', CLASS_EXERCISES: 'Aula + exercícios', EXERCISES: 'Exercícios', REVIEW: 'Revisão', MOCK: 'Simulado', ESSAY: 'Redação' };

export const isStatus = (s: string): s is StudyStatus => (STATUSES as readonly string[]).includes(s);

/* ---------- Horas ---------- */
export const isValidTime = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const timeToMin = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const durationMin = (start: string, end: string): number => Math.max(0, timeToMin(end) - timeToMin(start));
export const formatHours = (min: number): string => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
};
export const padTime = (h: number, m = 0) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

/* ---------- Normalização e cores ---------- */
export const normKey = (s: string): string => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

type ColorRule = { test: RegExp; key: string; color: string };
// Ordem importa: "História da Arte e Literatura" deve cair em Literatura, não em História.
const COLOR_RULES: ColorRule[] = [
  { test: /literatura|\barte\b/, key: 'literatura', color: '#db2777' },
  { test: /interpreta/, key: 'interpretacao', color: '#0891b2' },
  { test: /gramatica|portugues|lingua/, key: 'gramatica', color: '#1e40af' },
  { test: /redacao/, key: 'redacao', color: '#c026d3' },
  { test: /matematica/, key: 'matematica', color: '#2563eb' },
  { test: /fisica/, key: 'fisica', color: '#7c3aed' },
  { test: /quimica/, key: 'quimica', color: '#16a34a' },
  { test: /biologia/, key: 'biologia', color: '#0d9488' },
  { test: /historia/, key: 'historia', color: '#dc2626' },
  { test: /geografia/, key: 'geografia', color: '#ea580c' },
  { test: /filosofia|sociologia/, key: 'filosofia', color: '#ca8a04' },
];
const FALLBACK_COLOR = '#64748b';

/** Cor consistente por disciplina em todo o módulo; matérias fora da lista usam a cor cadastrada ou um cinza neutro. */
export function subjectColor(label: string, registered?: string | null): string {
  const k = normKey(label);
  return COLOR_RULES.find((r) => r.test.test(k))?.color ?? registered ?? FALLBACK_COLOR;
}

/* ---------- Tipos de dados ---------- */
export type ItemLike = { status: string };
export type SessionLike = { date: string; startTime: string; endTime: string; status: string; movedAt?: Date | string | null; items: ItemLike[]; subjectLabel?: string };

export const isActiveSession = (s: Pick<SessionLike, 'movedAt'>) => !s.movedAt;

/** 0..1. Concluída = 1; sem conteúdos e não concluída = 0; senão, fração de conteúdos concluídos. */
export function sessionProgress(s: Pick<SessionLike, 'status' | 'items'>): number {
  if (s.status === 'DONE') return 1;
  if (!s.items.length) return 0;
  return s.items.filter((i) => i.status === 'DONE').length / s.items.length;
}

export function itemCounts(items: ItemLike[]) {
  const done = items.filter((i) => i.status === 'DONE').length;
  return { done, total: items.length, pct: items.length ? Math.round((done / items.length) * 100) : 0 };
}

/**
 * Status da sessão derivado dos conteúdos (nunca pelo horário):
 * todos concluídos → DONE; algum avanço → IN_PROGRESS; nenhum avanço → volta a PENDING se estava DONE/IN_PROGRESS.
 * "Não realizado" é uma decisão do usuário e não é alterada. Sem conteúdos, o status é manual.
 */
export function deriveSessionStatus(current: string, items: ItemLike[]): StudyStatus {
  if (!isStatus(current)) return 'PENDING';
  if (!items.length || current === 'SKIPPED') return current;
  const done = items.filter((i) => i.status === 'DONE').length;
  if (done === items.length) return 'DONE';
  if (done > 0 || items.some((i) => i.status === 'IN_PROGRESS')) return 'IN_PROGRESS';
  return 'PENDING';
}

export type DayStatus = 'EMPTY' | 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'PARTIAL';
export function dayStatus(sessions: SessionLike[]): DayStatus {
  const a = sessions.filter(isActiveSession);
  if (!a.length) return 'EMPTY';
  const done = a.filter((s) => s.status === 'DONE').length;
  if (done === a.length) return 'DONE';
  if (a.every((s) => s.status === 'DONE' || s.status === 'SKIPPED')) return 'PARTIAL';
  if (done > 0 || a.some((s) => s.status === 'IN_PROGRESS' || sessionProgress(s) > 0)) return 'IN_PROGRESS';
  return 'PENDING';
}
export const DAY_STATUS_LABEL: Record<DayStatus, string> = { EMPTY: 'Livre', PENDING: 'Pendente', IN_PROGRESS: 'Em andamento', DONE: 'Concluído', PARTIAL: 'Encerrado' };

export type WeekStats = {
  plannedMin: number; doneMin: number; sessions: number; doneSessions: number; pendingActivities: number;
  progressPct: number; studyDays: number; skippedSessions: number;
};

export function computeWeekStats(sessions: SessionLike[]): WeekStats {
  const a = sessions.filter(isActiveSession);
  let planned = 0, done = 0, weighted = 0, pending = 0;
  const days = new Set<string>();
  for (const s of a) {
    const m = durationMin(s.startTime, s.endTime);
    planned += m;
    if (s.status === 'DONE') done += m;
    weighted += m * sessionProgress(s);
    if (s.status === 'DONE' || s.items.some((i) => i.status === 'DONE')) days.add(s.date);
    if (s.status !== 'DONE' && s.status !== 'SKIPPED') pending += s.items.length ? s.items.filter((i) => i.status !== 'DONE' && i.status !== 'SKIPPED').length : 1;
  }
  return {
    plannedMin: planned, doneMin: done, sessions: a.length, doneSessions: a.filter((s) => s.status === 'DONE').length,
    pendingActivities: pending, progressPct: planned ? Math.round((weighted / planned) * 100) : 0, studyDays: days.size,
    skippedSessions: a.filter((s) => s.status === 'SKIPPED').length,
  };
}

/** Disciplinas com mais pendências (sessões não concluídas/não realizadas contam seus conteúdos pendentes). */
export function pendingBySubject(sessions: SessionLike[]): { label: string; count: number }[] {
  const map = new Map<string, number>();
  for (const s of sessions.filter(isActiveSession)) {
    if (s.status === 'DONE') continue;
    const n = s.items.length ? s.items.filter((i) => i.status !== 'DONE').length : 1;
    if (n) map.set(s.subjectLabel ?? '—', (map.get(s.subjectLabel ?? '—') ?? 0) + n);
  }
  return [...map].map(([label, count]) => ({ label, count })).sort((x, y) => y.count - x.count);
}

/* ---------- Semanas ---------- */
export type WeekRange = { id: string; startDate: Ymd; endDate: Ymd };

export const weekState = (w: Pick<WeekRange, 'startDate' | 'endDate'>, today: Ymd): 'PAST' | 'CURRENT' | 'FUTURE' => (today < w.startDate ? 'FUTURE' : today > w.endDate ? 'PAST' : 'CURRENT');

/** Semana a exibir por padrão: a que contém hoje; senão a próxima futura; senão a última passada. */
export function pickDefaultWeek<T extends WeekRange>(weeks: T[], today: Ymd): T | null {
  if (!weeks.length) return null;
  const cur = weeks.find((w) => w.startDate <= today && today <= w.endDate);
  if (cur) return cur;
  const sorted = [...weeks].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return sorted.find((w) => w.startDate > today) ?? sorted[sorted.length - 1];
}

export function datesBetween(start: Ymd, end: Ymd, max = 14): Ymd[] {
  const n = Math.min(Math.max(diffDays(end, start) + 1, 0), max);
  return Array.from({ length: n }, (_, i) => addDays(start, i));
}

/** Assunto principal sugerido: prefixo "Assunto: detalhe" repetido em ao menos 2 conteúdos. */
export function deriveMainTopic(titles: string[]): string {
  const count = new Map<string, number>();
  for (const t of titles) {
    const i = t.indexOf(':');
    if (i > 2) count.set(t.slice(0, i).trim(), (count.get(t.slice(0, i).trim()) ?? 0) + 1);
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 2 ? best[0] : '';
}

/** Tipo de atividade inferido dos conteúdos (usado na importação). */
export function inferActivity(subjectLabel: string, titles: string[]): ActivityType {
  const k = normKey(subjectLabel);
  if (/redacao/.test(k)) return 'ESSAY';
  if (/simulado/.test(k)) return 'MOCK';
  if (/revisao/.test(k)) return 'REVIEW';
  const t = titles.map(normKey);
  const hasEx = t.some((x) => /quest|exerc|simulad/.test(x));
  return hasEx ? 'CLASS_EXERCISES' : 'CLASS';
}

/**
 * Matérias do app para as disciplinas do cronograma. Gramática, Interpretação e Literatura são assuntos de
 * "Português"; Filosofia/Sociologia ainda não existe e é criada uma única vez.
 */
export function subjectAlias(label: string): { subject: string; topic?: string; createIfMissing?: boolean } | null {
  const k = normKey(label);
  if (/literatura|\barte\b/.test(k)) return { subject: 'Português', topic: 'Literatura' };
  if (/interpreta/.test(k)) return { subject: 'Português', topic: 'Interpretação de texto' };
  if (/gramatica/.test(k)) return { subject: 'Português', topic: 'Gramática' };
  if (/redacao/.test(k)) return { subject: 'Redação' };
  if (/matematica/.test(k)) return { subject: 'Matemática' };
  if (/fisica/.test(k)) return { subject: 'Física' };
  if (/quimica/.test(k)) return { subject: 'Química' };
  if (/biologia/.test(k)) return { subject: 'Biologia' };
  if (/historia/.test(k)) return { subject: 'História' };
  if (/geografia/.test(k)) return { subject: 'Geografia' };
  if (/filosofia|sociologia/.test(k)) return { subject: 'Filosofia/Sociologia', createIfMissing: true };
  return null;
}
