/** Probabilidad de victoria (0–100) desde centipeones (fórmula pública de Lichess). */
export function winPercent(cp?: number | null, mate?: number | null): number {
  if (mate != null) return mate > 0 ? 100 : 0;
  const c = Math.max(-1000, Math.min(1000, cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

/** Precisión de una jugada (0–100) según la caída de probabilidad (Lichess). */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (winBefore - winAfter)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
}

function stdDev(xs: number[]): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
}

/** Precisión por bando (media ponderada por volatilidad + armónica). */
export function gameAccuracy(whiteWins: number[], whiteStarts = true): [number | null, number | null] {
  if (whiteWins.length < 2) return [null, null];
  const moves = whiteWins.length - 1;
  const window = Math.max(2, Math.min(8, Math.floor(moves / 10)));
  const w = Math.min(window, whiteWins.length);
  const windows: number[][] = [];
  for (let i = 0; i < w - 2; i++) windows.push(whiteWins.slice(0, w));
  for (let i = 0; i + w <= whiteWins.length; i++) windows.push(whiteWins.slice(i, i + w));
  const weights = windows.map((xs) => Math.max(0.5, Math.min(12, stdDev(xs))));
  const by: Record<'w' | 'b', [number, number][]> = { w: [], b: [] };
  for (let i = 0; i < moves; i++) {
    const white = (i % 2 === 0) === whiteStarts;
    const prev = whiteWins[i], next = whiteWins[i + 1];
    const acc = white ? moveAccuracy(prev, next) : moveAccuracy(100 - prev, 100 - next);
    by[white ? 'w' : 'b'].push([acc, weights[Math.min(i, weights.length - 1)]]);
  }
  const colorAcc = (xs: [number, number][]): number | null => {
    if (!xs.length) return null;
    const ws = xs.reduce((s, x) => s + x[1], 0);
    const weighted = xs.reduce((s, x) => s + x[0] * x[1], 0) / ws;
    const harmonic = xs.length / xs.reduce((s, x) => s + 1 / Math.max(1, x[0]), 0);
    return (weighted + harmonic) / 2;
  };
  return [colorAcc(by.w), colorAcc(by.b)];
}

/** Ventaja legible en peones a partir de una probabilidad (inversa de la fórmula). */
export function pawnsFromWin(win: number): string {
  const w = Math.max(0.5, Math.min(99.5, win)) / 100;
  const cp = Math.log(w / (1 - w)) / 0.00368208;
  const p = Math.max(-99, Math.min(99, cp / 100));
  return `${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}`;
}

/** Texto corto de evaluación (blancas): +1.3, −0.4, M3, −M2. */
export function evalLabel(cp: number | null | undefined, mate: number | null | undefined): string {
  if (mate != null) return mate === 0 ? '#' : `${mate > 0 ? '' : '−'}M${Math.abs(mate)}`;
  if (cp == null) return '0.0';
  const p = cp / 100;
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}`;
}
