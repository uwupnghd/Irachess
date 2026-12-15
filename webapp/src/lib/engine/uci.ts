/** Línea del motor: puntuación desde el punto de vista de quien mueve. */
export interface EngineLine {
  pv: string[];
  cp?: number | null;
  mate?: number | null;
  depth: number;
}

export type PresetName = 'fast' | 'normal' | 'deep';

/** El motor se detiene en lo primero que ocurra: profundidad o tiempo. */
export const presets: Record<PresetName, { depth: number; ms: number }> = {
  fast: { depth: 12, ms: 250 },
  normal: { depth: 16, ms: 600 },
  deep: { depth: 20, ms: 2000 },
};

/** Parsea `info ... multipv N score cp X ... pv ...`; ignora límites provisionales. */
export function parseInfoLine(line: string): [number, EngineLine] | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const t = line.split(' ');
  let depth: number | undefined, cp: number | undefined, mate: number | undefined;
  let multipv = 1;
  for (let i = 1; i < t.length - 1; i++) {
    switch (t[i]) {
      case 'depth': depth = Number(t[i + 1]); break;
      case 'multipv': multipv = Number(t[i + 1]) || 1; break;
      case 'score':
        if (t[i + 1] === 'cp') cp = Number(t[i + 2]);
        if (t[i + 1] === 'mate') mate = Number(t[i + 2]);
        break;
      case 'pv':
        if (depth === undefined || (cp === undefined && mate === undefined)) return null;
        if (t.includes('lowerbound') || t.includes('upperbound')) return null;
        return [multipv, { pv: t.slice(i + 1), cp: cp ?? null, mate: mate ?? null, depth }];
    }
  }
  return null;
}

/** Valor para ordenar líneas (mates primero). */
export const lineValue = (l: EngineLine): number =>
  l.mate != null ? (l.mate > 0 ? 100000 - l.mate : -100000 - l.mate) : (l.cp ?? 0);
