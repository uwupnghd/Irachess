import type { MoveReport } from './report';

const dayKey = (t: Date) => `${t.getFullYear()}-${t.getMonth()}-${t.getDate()}`;

/** Racha de días consecutivos con actividad que termina hoy (o ayer). */
export function dailyStreak(activity: Iterable<Date | number>, now: Date): number {
  const days = new Set<string>();
  for (const a of activity) days.add(dayKey(new Date(a)));
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export type ErrorType = 'tactical' | 'opening' | 'endgame' | 'other';

/** Tipo de error: táctico si hubo motivo; si no, por fase. */
export function errorType(m: MoveReport): ErrorType {
  if (m.mo.length) return 'tactical';
  return m.ph === 'opening' ? 'opening' : m.ph === 'endgame' ? 'endgame' : 'other';
}

export const startOfDay = (t: number | Date) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const startOfWeek = (t: number | Date) => {
  const d = new Date(startOfDay(t));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // lunes
  return d.getTime();
};
