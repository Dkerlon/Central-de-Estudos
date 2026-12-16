'use client';
import { api, refreshAll, useApi } from './api';

export type Settings = {
  theme: 'light' | 'dark' | 'system';
  density: 'comfortable' | 'compact';
  defaultQuestionView: 'list' | 'cards';
  calendarView: 'month' | 'week' | 'agenda';
  weekStart: '0' | '1';
  calendarShowDone: '0' | '1';
  timerAutoStart: '0' | '1';
  timerSlowMinutes: string;
  autosaveSeconds: string;
  vocabMaxPerSession: string;
  vocabPreferredTime: string;
  vocabFab: '0' | '1';
  vocabFabMinutes: string;
  vocabMotion: 'normal' | 'reduced' | 'off';
  aiAutoSimulado: '0' | '1';
  enemDate: string;
  goalQuestionsWeek: string;
  goalEssaysWeek: string;
  goalLessonsWeek: string;
  autoWeeklyReport: '0' | '1';
};

export const FALLBACK: Settings = { theme: 'system', density: 'comfortable', defaultQuestionView: 'list', calendarView: 'month', weekStart: '0', calendarShowDone: '1', timerAutoStart: '0', timerSlowMinutes: '5', autosaveSeconds: '2', vocabMaxPerSession: '20', vocabPreferredTime: '', vocabFab: '1', vocabFabMinutes: '15', vocabMotion: 'normal', aiAutoSimulado: '1', enemDate: '2027-11-07', goalQuestionsWeek: '60', goalEssaysWeek: '3', goalLessonsWeek: '10', autoWeeklyReport: '1' };

export function useSettings() {
  const { data, mutate } = useApi<Settings>('/api/settings');
  const settings = data ?? FALLBACK;
  const update = async (patch: Partial<Settings>) => {
    mutate({ ...settings, ...patch }, { revalidate: false });
    const next = await api<Settings>('/api/settings', { method: 'PUT', body: patch });
    mutate(next, { revalidate: false });
    return next;
  };
  return { settings, loaded: !!data, update, refresh: refreshAll };
}

export function applyTheme(theme: Settings['theme']) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  try { localStorage.setItem('theme', theme); } catch { /* ignore */ }
}
