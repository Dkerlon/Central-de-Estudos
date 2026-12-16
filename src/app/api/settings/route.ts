import { prisma } from '@/server/db';
import { body, handler, json } from '@/server/http';
import { settingsSchema } from '@/server/schemas';

export const dynamic = 'force-dynamic';

export const DEFAULT_SETTINGS = {
  theme: 'system',
  density: 'comfortable',
  defaultQuestionView: 'list',
  calendarView: 'month',
  weekStart: '0',
  calendarShowDone: '1',
  timerAutoStart: '0',
  timerSlowMinutes: '5',
  autosaveSeconds: '2',
  vocabMaxPerSession: '20',
  vocabPreferredTime: '', // HH:MM; vazio = qualquer horário
  vocabFab: '1',
  vocabFabMinutes: '15', // após quantos minutos o botão aparece e volta a chamar atenção
  vocabMotion: 'normal', // normal | reduced | off
  aiAutoSimulado: '1', // gera sozinho o simulado da semana que terminou
  enemDate: '2027-11-07', // 1º dia do ENEM (estimado até o INEP divulgar; ajuste em Configurações)
  goalQuestionsWeek: '60',
  goalEssaysWeek: '3',
  goalLessonsWeek: '10',
  autoWeeklyReport: '1', // gera sozinho o relatório da semana que terminou
} as Record<string, string>;

export const GET = handler(async () => {
  const rows = await prisma.preference.findMany();
  return json({ ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) });
});

export const PUT = handler(async (req) => {
  const d = await body(req, settingsSchema);
  await prisma.$transaction(Object.entries(d).filter(([k]) => k in DEFAULT_SETTINGS).map(([key, value]) => prisma.preference.upsert({ where: { key }, create: { key, value }, update: { value } })));
  const rows = await prisma.preference.findMany();
  return json({ ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) });
});
