// Cadastra a Semana 1 do Superextensivo ENEM no banco real. Idempotente: substitui o conteúdo só se a semana ainda não tiver progresso.
// Uso: npm run db:semana1
import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '../src/server/db';
import { parseScheduleText } from '../src/lib/schedule-import';
import { scheduleImportSchema } from '../src/server/schemas';
import { importWeek } from '../src/server/services/schedule';

async function main() {
  const parsed = parseScheduleText(fs.readFileSync(path.resolve(__dirname, 'dados/semana-1.txt'), 'utf8'));
  if (!parsed.ok || !parsed.startDate || !parsed.endDate) {
    console.error('Texto da Semana 1 com problemas:', parsed.issues);
    process.exit(1);
  }
  const existing = await prisma.studyWeek.findFirst({
    where: { startDate: { lte: parsed.endDate }, endDate: { gte: parsed.startDate } },
    include: { sessions: { include: { items: true } } },
  });
  // Só substitui uma semana já cadastrada se nada foi estudado nela (sem progresso, aula vinculada ou recuperação).
  const touched = existing?.sessions.some((s) => s.status !== 'PENDING' || s.lessonId || s.isRecovery || s.movedAt || s.items.some((i) => i.status !== 'PENDING'));
  if (existing && touched) {
    console.log(`Já existe "${existing.name}" com progresso registrado — nada foi alterado.`);
    return;
  }
  const input = scheduleImportSchema.parse({
    mode: existing ? 'replace' : 'create',
    week: { name: parsed.name, number: parsed.number, total: parsed.total, startDate: parsed.startDate, endDate: parsed.endDate },
    sessions: parsed.sessions,
  });
  const id = await importWeek(input);
  const n = await prisma.studySession.count({ where: { weekId: id } });
  const items = await prisma.studyItem.count({ where: { session: { weekId: id } } });
  console.log(`Semana 1 cadastrada: ${n} sessões e ${items} conteúdos.`);
}

main().finally(() => prisma.$disconnect());
