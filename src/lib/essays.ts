export const COMPETENCIAS = [
  { id: 1, nome: 'C1 · Norma culta', curto: 'Norma culta' },
  { id: 2, nome: 'C2 · Tema e estrutura', curto: 'Tema e estrutura' },
  { id: 3, nome: 'C3 · Argumentação', curto: 'Argumentação' },
  { id: 4, nome: 'C4 · Coesão', curto: 'Coesão' },
  { id: 5, nome: 'C5 · Proposta de intervenção', curto: 'Proposta' },
] as const;

export const REPERTOIRE_KINDS = [
  { value: 'QUOTE', label: 'Citação' }, { value: 'DATA', label: 'Dado/estatística' }, { value: 'EVENT', label: 'Fato histórico' }, { value: 'WORK', label: 'Obra/filme/livro' }, { value: 'OTHER', label: 'Outro' },
] as const;

export type EssayLite = { id: string; title: string; writtenOn: string; minutes: number | null; status: 'DRAFT' | 'CORRECTED'; c1: number | null; c2: number | null; c3: number | null; c4: number | null; c5: number | null; totalScore: number | null; words: number };
export type EssayFeedback = {
  competencias: { id: number; nota: number; justificativa: string; melhorar: string }[];
  alertas: string[]; erros: { trecho: string; tipo: string; sugestao: string }[]; repertorio: string; resumo: string; proposta: string;
};
export type EssayDetail = EssayLite & { textBody: string; model: string; feedback: EssayFeedback | null };
export type RepertoireItem = { id: string; kind: string; content: string; source: string; themes: string; notes: string };

/** Nota por competência → cor (≥160 bom, ≥120 atenção, abaixo crítico). */
export const noteTone = (n: number | null) => (n === null ? 'text-muted' : n >= 160 ? 'text-success' : n >= 120 ? 'text-warn' : 'text-danger');
