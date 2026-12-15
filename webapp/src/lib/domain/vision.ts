export type VisionMode = 'time30' | 'time60' | 'hits20';
export const visionModes: Record<VisionMode, { seconds?: number; target?: number }> = {
  time30: { seconds: 30 },
  time60: { seconds: 60 },
  hits20: { target: 20 },
};

/** Lógica del entrenamiento de coordenadas (sin UI ni temporizador). */
export class VisionGame {
  target: number;
  score = 0;
  errors = 0;
  streak = 0;
  bestStreak = 0;
  misses: [number, number][] = [];

  constructor(public mode: VisionMode, private random: () => number = Math.random) {
    this.target = this.pick();
  }

  private pick(): number {
    let s: number;
    do s = Math.floor(this.random() * 64);
    while (this.score + this.errors > 0 && s === this.target);
    return s;
  }

  tap(square: number): boolean {
    if (square === this.target) {
      this.score++;
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.target = this.pick();
      return true;
    }
    this.errors++;
    this.streak = 0;
    this.misses.push([this.target, square]);
    return false;
  }

  finished(elapsedMs: number): boolean {
    const m = visionModes[this.mode];
    return (m.seconds != null && elapsedMs >= m.seconds * 1000) || (m.target != null && this.score >= m.target);
  }
}

/** Casillas más falladas a partir de sesiones guardadas ([[objetivo, tocada]]). */
export function topMisses(sessions: Iterable<string[][]>, top = 5): [string, number][] {
  const counts = new Map<string, number>();
  for (const s of sessions) for (const m of s) counts.set(m[0], (counts.get(m[0]) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, top);
}
