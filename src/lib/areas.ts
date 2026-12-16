/** Áreas de conhecimento do ENEM a partir do nome da matéria. */
export const AREAS = ['Linguagens', 'Ciências Humanas', 'Ciências da Natureza', 'Matemática'] as const;
export type Area = (typeof AREAS)[number];

export function areaOf(subject: string | null | undefined): Area {
  const s = (subject ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/matematica/.test(s)) return 'Matemática';
  if (/fisica|quimica|biologia|ciencias da natureza/.test(s)) return 'Ciências da Natureza';
  if (/historia|geografia|filosofia|sociologia/.test(s)) return 'Ciências Humanas';
  return 'Linguagens';
}

/** Estimativa grosseira (sem TRI): 300 + 500 × % de acertos. Serve só para acompanhar a evolução. */
export const estimateScore = (correct: number, total: number) => (total ? Math.round(300 + (500 * correct) / total) : null);
