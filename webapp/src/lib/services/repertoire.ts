import { db, bump, type RepertoireRow } from '../db/db.svelte';
import { after, epdOf, fenOf, initialPosition, parseSanMove, parseUciMove, sanOf, standardUci, type Color, type Position } from '../chess/util';
import { parseGames } from '../domain/pgn';
import { openingBook } from './analysis.svelte';

type Source = RepertoireRow['moves'][number]['source'];
const rowId = (color: Color, epd: string) => `${color}|${epd}`;

export async function repertoireOf(color: Color): Promise<Map<string, RepertoireRow>> {
  const rows = await (await db()).getAllFromIndex('repertoire', 'by-color', color);
  return new Map(rows.map((r) => [r.epd, r]));
}

export async function addMove(color: Color, pos: Position, uci: string, source: Source) {
  const d = await db();
  const epd = epdOf(pos);
  const row = (await d.get('repertoire', rowId(color, epd))) ?? { id: rowId(color, epd), color, epd, fen: fenOf(pos), moves: [], updatedAt: 0 };
  if (!row.moves.some((m) => m.uci === uci)) row.moves.push({ uci, san: sanOf(pos, uci), source });
  row.updatedAt = Date.now();
  await d.put('repertoire', row);
  bump();
}

export async function removeMove(color: Color, epd: string, uci: string) {
  const d = await db();
  const row = await d.get('repertoire', rowId(color, epd));
  if (!row) return;
  row.moves = row.moves.filter((m) => m.uci !== uci);
  if (row.moves.length) await d.put('repertoire', { ...row, updatedAt: Date.now() });
  else await d.delete('repertoire', row.id);
  bump();
}

/**
 * Construye el repertorio con tus partidas: en tus turnos, la jugada que más repites;
 * en los del rival, las respuestas que te has encontrado (hasta `plies` medias jugadas).
 */
export async function buildFromGames(color: Color, plies = 14): Promise<number> {
  const d = await db();
  const games = (await d.getAll('games')).filter((g) => !g.deleted && g.userSide === color);
  const stats = new Map<string, { pos: Position; counts: Map<string, number> }>();
  for (const g of games) {
    let game;
    try { [game] = parseGames(g.pgn); } catch { continue; }
    if (game.startFen !== fenOf(initialPosition())) continue;
    let pos = initialPosition();
    for (const p of game.plies.slice(0, plies)) {
      const epd = epdOf(pos);
      const s = stats.get(epd) ?? { pos, counts: new Map() };
      s.counts.set(p.uci, (s.counts.get(p.uci) ?? 0) + 1);
      stats.set(epd, s);
      pos = after(pos, parseUciMove(pos, p.uci)!);
    }
  }
  let added = 0;
  const existing = await repertoireOf(color);
  for (const [epd, s] of stats) {
    const mine = s.pos.turn === color;
    const sorted = [...s.counts].sort((a, b) => b[1] - a[1]);
    // Tus jugadas: solo la habitual (≥2 veces o única). Del rival: todas.
    const pick = mine ? sorted.filter(([, n], i) => i === 0 && (n >= 2 || sorted.length === 1)) : sorted;
    for (const [uci] of pick) {
      if (existing.get(epd)?.moves.some((m) => m.uci === uci)) continue;
      await addMove(color, s.pos, uci, 'games');
      added++;
    }
  }
  return added;
}

export interface ExplorerMove { uci: string; san: string; white: number; draws: number; black: number }

/**
 * Jugadas populares desde la posición: explorador de Lichess y, si no responde
 * (sin conexión, límite o requiere cuenta), las jugadas del libro ECO local.
 */
export async function explorerMoves(pos: Position): Promise<{ source: 'lichess' | 'book'; moves: ExplorerMove[] }> {
  try {
    const q = new URLSearchParams({ fen: fenOf(pos), speeds: 'blitz,rapid,classical', ratings: '1400,1600,1800,2000,2200', moves: '10', topGames: '0', recentGames: '0' });
    const res = await fetch(`https://explorer.lichess.ovh/lichess?${q}`, { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const data = (await res.json()) as { moves?: { uci: string; san: string; white: number; draws: number; black: number }[] };
      const moves = (data.moves ?? []).flatMap((m) => {
        const mv = parseUciMove(pos, m.uci); // el explorador usa e1h1 para enrocar
        return mv ? [{ ...m, uci: standardUci(pos, mv), san: sanOf(pos, standardUci(pos, mv)) }] : [];
      });
      if (moves.length) return { source: 'lichess', moves };
    }
  } catch { /* sin explorador: libro local */ }
  const book = await openingBook();
  return {
    source: 'book',
    moves: book.bookMovesFrom(pos).map((san) => ({ uci: standardUci(pos, parseSanMove(pos, san)!), san, white: 0, draws: 0, black: 0 })),
  };
}
