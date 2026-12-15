/** Repetición espaciada (variante de SM-2) para las posiciones de tus errores. */
export interface SrsState {
  /** Próximo repaso (ms epoch). */
  due: number;
  /** Intervalo actual en días. */
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
}

export type Grade = 'again' | 'hard' | 'good' | 'easy';
const DAY = 86_400_000;

export const newCard = (now: number): SrsState => ({ due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0 });

export function review(s: SrsState, grade: Grade, now: number): SrsState {
  if (grade === 'again') {
    // Vuelve en 10 minutos (misma sesión) y el intervalo se reinicia.
    return { due: now + 10 * 60_000, interval: 0, ease: Math.max(1.3, s.ease - 0.2), reps: 0, lapses: s.lapses + 1 };
  }
  const ease = Math.max(1.3, s.ease + (grade === 'hard' ? -0.15 : grade === 'easy' ? 0.15 : 0));
  let interval: number;
  if (s.reps === 0) interval = grade === 'easy' ? 3 : 1;
  else if (s.reps === 1) interval = grade === 'hard' ? 2 : grade === 'easy' ? 6 : 4;
  else interval = Math.round(s.interval * (grade === 'hard' ? 1.2 : grade === 'easy' ? ease * 1.3 : ease));
  interval = Math.max(1, Math.min(365, interval));
  // Al día siguiente a primera hora local cuenta como "vence ese día".
  return { due: now + interval * DAY - 4 * 3_600_000, interval, ease, reps: s.reps + 1, lapses: s.lapses };
}

/** Nota a partir del resultado: fallo → again; pista o fallos → hard; rápido → easy. */
export function gradeOf(solved: boolean, mistakes: number, hints: number, ms: number): Grade {
  if (!solved) return 'again';
  if (mistakes > 0 || hints > 0) return 'hard';
  return ms < 8000 ? 'easy' : 'good';
}

export const isMastered = (s: SrsState) => s.interval >= 21;
