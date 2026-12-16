import { addDays } from './dates';

/** Intervalos (dias) da repetição espaçada de questões erradas: depois de cada acerto seguido o prazo aumenta. */
export const ERROR_INTERVALS = [1, 3, 7, 15, 30] as const;

export type GradedAttempt = { isCorrect: boolean; date: string };

/**
 * Estado de uma questão na fila de erros. Entra ao errar; cada acerto seguido sobe um degrau; errar volta ao começo;
 * ao acertar nos 5 degraus ela sai da fila ("dominada"). Questões nunca erradas não entram. `attempts` em ordem cronológica.
 */
export function errorState(attempts: GradedAttempt[]): { box: number; lastDate: string; dueDate: string } | null {
  let box = -1;
  let last = '';
  for (const a of attempts) {
    last = a.date;
    if (!a.isCorrect) box = 0;
    else if (box >= 0) box++;
    if (box >= ERROR_INTERVALS.length) box = -2; // dominada
  }
  if (box < 0 && box !== -2) return null;
  if (box === -2) return null;
  return { box, lastDate: last, dueDate: addDays(last, ERROR_INTERVALS[box]) };
}
