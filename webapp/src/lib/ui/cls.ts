import type { MoveClass } from '../domain/report';
import { t } from '../i18n/i18n.svelte';

/** Símbolo y color de cada clasificación (el símbolo siempre acompaña al color). */
export const CLS_SYMBOL: Record<MoveClass, string> = {
  brilliant: '!!', great: '!', book: '≡', best: '★', excellent: '✓✓', good: '✓',
  inaccuracy: '?!', miss: '✗', mistake: '?', blunder: '??', forced: '□',
};

export const clsColor = (c: MoveClass) => `var(--c-${c})`;

const KEY: Record<MoveClass, string> = {
  brilliant: 'clsBrilliant', great: 'clsGreat', book: 'clsBook', best: 'clsBest', excellent: 'clsExcellent',
  good: 'clsGood', inaccuracy: 'clsInaccuracy', miss: 'clsMiss', mistake: 'clsMistake', blunder: 'clsBlunder', forced: 'clsForced',
};
export const clsLabel = (c: MoveClass) => t(KEY[c]);

/** Colores fijos para el SVG del tablero (no admite variables CSS). */
export const CLS_HEX: Record<MoveClass, string> = {
  brilliant: '#19c3d6', great: '#5b8cff', book: '#b08d6a', best: '#2ebd6b', excellent: '#5fc27e', good: '#8fc79c',
  inaccuracy: '#f2b705', miss: '#e86a92', mistake: '#f28a2e', blunder: '#e5484d', forced: '#9aa0ae',
};

/** Glifo de clasificación dibujado sobre la casilla de destino (SVG de chessground). */
export function glyphSvg(c: MoveClass): string {
  const sym = CLS_SYMBOL[c];
  const size = sym.length > 1 ? 30 : 38;
  return `<g transform="translate(72 4)"><g class="glyph-pop"><circle cx="13" cy="13" r="15" fill="${CLS_HEX[c]}" stroke="#fff" stroke-width="3"/><text x="13" y="13" font-size="${size}" text-anchor="middle" dominant-baseline="central" fill="#fff" font-weight="800" font-family="Inter Variable, system-ui, sans-serif" style="font-size:${size * 0.55}px">${sym}</text></g></g>`;
}
