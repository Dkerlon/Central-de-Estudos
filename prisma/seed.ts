import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEFAULTS: { name: string; color: string; icon: string; topics: string[] }[] = [
  { name: 'Matemática', color: '#6366f1', icon: 'sigma', topics: ['Conjuntos numéricos', 'Funções', 'Geometria plana', 'Geometria espacial', 'Probabilidade e estatística', 'Análise combinatória'] },
  { name: 'Física', color: '#0ea5e9', icon: 'atom', topics: ['Cinemática', 'Dinâmica', 'Energia', 'Ondulatória', 'Eletricidade', 'Termologia'] },
  { name: 'Química', color: '#10b981', icon: 'flask-conical', topics: ['Estequiometria', 'Química orgânica', 'Soluções', 'Termoquímica', 'Equilíbrio químico'] },
  { name: 'Biologia', color: '#84cc16', icon: 'dna', topics: ['Citologia', 'Genética', 'Ecologia', 'Evolução', 'Fisiologia humana'] },
  { name: 'História', color: '#f59e0b', icon: 'landmark', topics: ['Brasil Colônia', 'Brasil Império', 'República', 'História Geral'] },
  { name: 'Geografia', color: '#14b8a6', icon: 'globe', topics: ['Geografia física', 'Geopolítica', 'Urbanização', 'Meio ambiente'] },
  { name: 'Português', color: '#ec4899', icon: 'languages', topics: ['Gramática', 'Interpretação de texto', 'Literatura'] },
  { name: 'Redação', color: '#f43f5e', icon: 'pen-line', topics: ['Estrutura dissertativa', 'Competências do ENEM', 'Repertório'] },
];

async function main() {
  if ((await prisma.subject.count()) > 0) {
    console.log('Matérias já existem — seed ignorado.');
    return;
  }
  let pos = 0;
  for (const s of DEFAULTS) {
    await prisma.subject.create({
      data: {
        name: s.name,
        color: s.color,
        icon: s.icon,
        position: pos++,
        topics: { create: s.topics.map((name, i) => ({ name, position: i })) },
      },
    });
  }
  console.log(`Seed concluído: ${DEFAULTS.length} matérias de exemplo (podem ser editadas ou removidas).`);
}

main().finally(() => prisma.$disconnect());
