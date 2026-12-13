// Interpretação do cronograma colado como texto (função pura, usada na prévia e na importação).
import { addDays, diffDays, isValidYmd, weekday, type Ymd } from './dates';
import { deriveMainTopic, inferActivity, isValidTime, normKey, padTime, timeToMin, type ActivityType } from './schedule';

export type ParsedItem = { title: string; teacher: string };
export type ParsedSession = {
  line: number; date: Ymd | null; dayLabel: string; startTime: string; endTime: string; subjectLabel: string;
  teacher: string; mainTopic: string; activityType: ActivityType; items: ParsedItem[];
};
export type ImportIssue = { line: number; text: string; message: string };
export type ParsedSchedule = {
  name: string; number: number | null; total: number | null; startDate: Ymd | null; endDate: Ymd | null;
  sessions: ParsedSession[]; issues: ImportIssue[]; ok: boolean;
};

const DAYS: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };

const reWeek = /\bsemana\s+(\d+)\s*(?:(?:de|\/)\s*(\d+))?/i;
const reDate = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/g;
const reDay = /^(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-?\s?feira)?\b\s*(?:[—–\-:,]\s*)?(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)?\s*$/;
const reTime = /^(\d{1,2})(?::|h)(\d{2})?\s*(?:[–—-]|às|as|a|até)\s*(\d{1,2})(?::|h)(\d{2})?\s*(?:[|:—–-]\s*(.+))?$/i;
const reBullet = /^\s*(?:[-*•–·]|\d{1,3}[.)])\s+(.+)$/;
const reTeacherTail = /\s*[—–-]\s*Prof(?:essor|essora|\.|ª)?\.?\s+(.+?)\s*\.?\s*$/i;
const reTeacherParen = /\s*\(\s*Prof(?:essor|essora|\.|ª)?\.?\s+([^)]+)\)\s*\.?\s*$/i;
const reTeacherLine = /^(?:Prof(?:essor|essora|\.|ª)?\.?|Professor(?:a)?\s*:)\s*:?\s*(.+)$/i;

const clean = (s: string) => s.replace(/\*\*|__/g, '').replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
const stripDot = (s: string) => s.replace(/\s*\.\s*$/, '').trim();

export function splitTeacher(text: string): ParsedItem {
  const t = clean(text);
  const m = reTeacherParen.exec(t) ?? reTeacherTail.exec(t);
  if (!m) return { title: stripDot(t), teacher: '' };
  return { title: stripDot(t.slice(0, m.index)), teacher: stripDot(m[1]) };
}

function toYmd(d: string, m: string, y: string | undefined, fallbackYear: number): Ymd | null {
  let year = y ? Number(y) : fallbackYear;
  if (year < 100) year += 2000;
  const s = `${year}-${String(Number(m)).padStart(2, '0')}-${String(Number(d)).padStart(2, '0')}`;
  return isValidYmd(s) ? s : null;
}

function parseTime(h: string, m: string | undefined): string | null {
  const t = padTime(Number(h), Number(m ?? 0));
  return isValidTime(t) ? t : null;
}

export function parseScheduleText(text: string, defaultYear = new Date().getFullYear()): ParsedSchedule {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const issues: ImportIssue[] = [];
  const flag = (line: number, raw: string, message: string) => issues.push({ line, text: raw.trim(), message });

  const out: ParsedSchedule = { name: '', number: null, total: null, startDate: null, endDate: null, sessions: [], issues, ok: false };
  let currentDay: { date: Ymd | null; label: string } | null = null;
  let cur: ParsedSession | null = null;
  let awaitingSubject = false;

  // 1) Cabeçalho da semana: primeira linha que contenha "semana N" (datas na mesma linha ou na seguinte).
  let headerAt = -1;
  for (let i = 0; i < lines.length; i++) {
    const raw = clean(lines[i]);
    const w = reWeek.exec(raw);
    if (!w) continue;
    headerAt = i;
    out.number = Number(w[1]);
    out.total = w[2] ? Number(w[2]) : null;
    out.name = `Semana ${w[1]}`;
    const dates = [...raw.replace(reWeek, ' ').matchAll(reDate)];
    const dts = dates.map((d) => toYmd(d[1], d[2], d[3], defaultYear)).filter((x): x is Ymd => !!x);
    if (dts.length >= 2) { out.startDate = dts[0]; out.endDate = dts[1]; }
    else flag(i + 1, lines[i], 'Informe o período da semana (ex.: 13/12/2026 a 19/12/2026).');
    break;
  }
  if (headerAt < 0) flag(1, lines.find((l) => l.trim()) ?? '', 'Cabeçalho da semana não encontrado (ex.: SEMANA 1 — 13/12/2026 a 19/12/2026).');
  if (out.startDate && out.endDate && out.endDate < out.startDate) { flag(headerAt + 1, lines[headerAt], 'A data final é anterior à inicial.'); out.endDate = null; }

  const dayDate = (dow: number, explicit: string | undefined, lineNo: number, raw: string): Ymd | null => {
    if (explicit) {
      const p = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(explicit);
      const d = p ? toYmd(p[1], p[2], p[3], out.startDate ? Number(out.startDate.slice(0, 4)) : defaultYear) : null;
      if (!d) { flag(lineNo, raw, 'Data do dia inválida.'); return null; }
      if (out.startDate && out.endDate && (d < out.startDate || d > out.endDate)) flag(lineNo, raw, 'A data está fora do período da semana.');
      else if (weekday(d) !== dow) flag(lineNo, raw, 'A data não corresponde ao dia da semana informado.');
      return d;
    }
    if (!out.startDate || !out.endDate) { flag(lineNo, raw, 'Sem as datas da semana não é possível calcular a data deste dia.'); return null; }
    for (let i = 0; i <= diffDays(out.endDate, out.startDate); i++) {
      const d = addDays(out.startDate, i);
      if (weekday(d) === dow) return d;
    }
    flag(lineNo, raw, 'Este dia da semana não existe no período informado.');
    return null;
  };

  const closeSession = () => {
    if (!cur) return;
    if (awaitingSubject) flag(cur.line, `${cur.startTime} – ${cur.endTime}`, 'Matéria não identificada para este horário.');
    awaitingSubject = false;
    cur.mainTopic = deriveMainTopic(cur.items.map((x) => x.title));
    cur.activityType = inferActivity(cur.subjectLabel, cur.items.map((x) => x.title));
    out.sessions.push(cur);
    cur = null;
  };

  for (let i = 0; i < lines.length; i++) {
    if (i === headerAt) continue;
    const lineNo = i + 1;
    const rawLine = lines[i];
    const line = clean(rawLine);
    if (!line) continue;
    const key = normKey(line);

    const day = reDay.exec(key);
    if (day) {
      closeSession();
      const explicit = day[2];
      currentDay = { date: dayDate(DAYS[day[1]], explicit, lineNo, rawLine), label: line };
      continue;
    }

    const t = reTime.exec(line);
    if (t) {
      closeSession();
      const start = parseTime(t[1], t[2]);
      const end = parseTime(t[3], t[4]);
      cur = { line: lineNo, date: currentDay?.date ?? null, dayLabel: currentDay?.label ?? '', startTime: start ?? '', endTime: end ?? '', subjectLabel: '', teacher: '', mainTopic: '', activityType: 'CLASS', items: [] };
      if (!currentDay) flag(lineNo, rawLine, 'Horário fora de um dia da semana (ex.: SEGUNDA-FEIRA).');
      if (!start || !end) flag(lineNo, rawLine, 'Horário inválido.');
      else if (timeToMin(end) <= timeToMin(start)) flag(lineNo, rawLine, 'O término deve ser depois do início.');
      const rest = t[5] ? clean(t[5]) : '';
      if (rest) cur.subjectLabel = stripDot(rest);
      else awaitingSubject = true;
      continue;
    }

    const b = reBullet.exec(line);
    if (b) {
      if (!cur) { flag(lineNo, rawLine, 'Conteúdo fora de uma sessão (falta o horário acima).'); continue; }
      if (awaitingSubject) { flag(lineNo, rawLine, 'Matéria não informada antes dos conteúdos.'); awaitingSubject = false; }
      const it = splitTeacher(b[1]);
      if (it.title) cur.items.push(it);
      continue;
    }

    if (cur && awaitingSubject) {
      cur.subjectLabel = stripDot(line);
      awaitingSubject = false;
      continue;
    }

    const tl = reTeacherLine.exec(line);
    if (cur && tl) { cur.teacher = stripDot(tl[1]); continue; }

    flag(lineNo, rawLine, 'Trecho não reconhecido — revise ou remova esta linha.');
  }
  closeSession();

  for (const s of out.sessions) {
    if (!s.subjectLabel && !issues.some((x) => x.line === s.line)) flag(s.line, `${s.startTime} – ${s.endTime}`, 'Matéria não identificada.');
    if (!s.date && !issues.some((x) => x.line === s.line)) flag(s.line, `${s.startTime} – ${s.endTime} ${s.subjectLabel}`, 'Data da sessão não identificada.');
  }
  if (!out.sessions.length) flag(1, '', 'Nenhuma sessão encontrada.');

  out.ok = !issues.length && !!out.startDate && !!out.endDate;
  return out;
}
