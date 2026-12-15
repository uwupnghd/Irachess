import { db, bump, uuid, kvGet, kvSet, type AttemptRow, type PackRow } from './db.svelte';
import { glickoUpdate, initialRatingFor, puzzleFromCsv, PUZZLE_RD, INITIAL_RD, INITIAL_VOL, type Puzzle, type Rating } from '../domain/puzzle';
import { deltaW, isError, sideOf, T, type GameReport } from '../domain/report';
import { winPercent } from '../domain/win';
import { newCard } from '../domain/srs';
import { settings } from '../stores/settings.svelte';
import type { Color } from '../chess/util';

export interface PackInfo { id: string; theme: string; min: number; max: number; count: number; bytes: number; version: number; file: string }

async function insertCsv(csv: string, source: Puzzle['source'], packId?: string): Promise<number> {
  const puzzles = csv.split(/\r?\n/).filter((l) => l.trim()).map((l) => puzzleFromCsv(l, source, packId));
  const d = await db();
  const tx = d.transaction('puzzles', 'readwrite');
  for (const p of puzzles) await tx.store.put(p);
  await tx.done;
  return puzzles.length;
}

/** Importa el lote base (una sola vez por versión). */
export async function ensureBaseLoaded() {
  if (await kvGet('baseLoaded', false)) return;
  const csv = await (await fetch('/data/puzzles-base.csv')).text();
  await insertCsv(csv, 'base');
  await kvSet('baseLoaded', true);
}

const initial = (): Rating => ({ rating: initialRatingFor(settings.level), rd: INITIAL_RD, vol: INITIAL_VOL });

export async function currentRating(): Promise<Rating> {
  const d = await db();
  const cur = await d.transaction('attempts').store.index('by-time').openCursor(null, 'prev');
  // Los intentos de repaso y propios no cambian el rating, pero copian el último.
  return cur ? { rating: cur.value.ratingAfter, rd: cur.value.rdAfter, vol: cur.value.volAfter } : initial();
}

async function recentIds(limit = 300): Promise<Set<string>> {
  const d = await db();
  const out = new Set<string>();
  let cur = await d.transaction('attempts').store.index('by-time').openCursor(null, 'prev');
  while (cur && out.size < limit) { out.add(cur.value.puzzleId); cur = await cur.continue(); }
  return out;
}

/** Siguiente problema cerca del rating, evitando los últimos intentados. */
export async function nextPuzzle(theme: string, rating: number): Promise<Puzzle | null> {
  const d = await db();
  const recent = await recentIds();
  for (const window of [200, 400, 800, 3000]) {
    const range = IDBKeyRange.bound(Math.round(rating) - window, Math.round(rating) + window);
    // Muestreo de reservorio sobre el índice (sin cargar todo en memoria).
    let pick: Puzzle | null = null;
    let seen = 0;
    let cur = await d.transaction('puzzles').store.index('by-rating').openCursor(range);
    while (cur) {
      const p = cur.value;
      if (p.source !== 'own' && p.source !== 'endgame' && !recent.has(p.id) && (theme === 'mix' || p.themes.includes(theme))) {
        seen++;
        if (Math.random() * seen < 1) pick = p;
      }
      cur = await cur.continue();
    }
    if (pick) return pick;
  }
  return null;
}

export async function countPuzzles(): Promise<{ total: number; own: number }> {
  const d = await db();
  return { total: await d.count('puzzles'), own: await d.countFromIndex('puzzles', 'by-source', 'own') };
}

/** Guarda el intento y actualiza el rating (no cuenta en propios ni repasos). */
export async function recordAttempt(p: Puzzle, solved: boolean, hints: number, timeMs: number, rated = true): Promise<[Rating, number]> {
  const before = await currentRating();
  const counts = rated && p.source !== 'own' && p.source !== 'endgame';
  const after = counts ? glickoUpdate(before, p.rating, PUZZLE_RD, solved && hints === 0 ? 1 : 0) : before;
  const row: AttemptRow = {
    id: uuid(), puzzleId: p.id, solved, hints, timeMs, puzzleRating: p.rating,
    ratingAfter: after.rating, rdAfter: after.rd, volAfter: after.vol, attemptedAt: Date.now(),
  };
  await (await db()).put('attempts', row);
  bump();
  return [after, after.rating - before.rating];
}

export async function puzzleStreak(): Promise<number> {
  const d = await db();
  let n = 0;
  let cur = await d.transaction('attempts').store.index('by-time').openCursor(null, 'prev');
  while (cur) {
    const a = cur.value;
    if (!a.puzzleId.startsWith('own-') && !a.puzzleId.startsWith('eg-')) {
      if (!a.solved || a.hints > 0) break;
      n++;
    }
    cur = await cur.continue();
  }
  return n;
}

/** Recalcula los ratings en orden (tras sincronizar intentos de otros dispositivos). */
export async function recomputeRatings() {
  const d = await db();
  const all = await d.getAllFromIndex('attempts', 'by-time');
  let r = initial();
  const tx = d.transaction('attempts', 'readwrite');
  for (const a of all) {
    if (!a.puzzleId.startsWith('own-') && !a.puzzleId.startsWith('eg-')) r = glickoUpdate(r, a.puzzleRating, PUZZLE_RD, a.solved && a.hints === 0 ? 1 : 0);
    await tx.store.put({ ...a, ratingAfter: r.rating, rdAfter: r.rd, volAfter: r.vol });
  }
  await tx.done;
}

/** Problemas (y tarjetas de repaso) con los errores del usuario en una partida. */
export async function generateFromReport(gameId: string, report: GameReport, userSide: Color): Promise<number> {
  const d = await db();
  const tx = d.transaction(['puzzles', 'srs'], 'readwrite');
  let n = 0;
  for (const m of report.moves) {
    if (sideOf(m) !== userSide || !isError(m.cls) || !m.alt.length) continue;
    const best = m.alt[0];
    const bestW = winPercent(best.cp, best.mate);
    if (bestW - m.wa < 10) continue; // la mejor tampoco mejora: mal problema
    const accept = m.alt.slice(1).filter((a) => bestW - winPercent(a.cp, a.mate) <= T.excellent).map((a) => a.uci);
    const id = `own-${gameId}-${m.ply}`;
    await tx.objectStore('puzzles').put({
      id, fen: m.fen, moves: [best.uci], rating: Math.round(800 + deltaW(m) * 10), themes: ['own', ...m.mo],
      source: 'own', gameId, ply: m.ply, note: { played: m.san, best: best.san, accept, expl: m.ex },
    });
    if (!(await tx.objectStore('srs').get(id))) {
      await tx.objectStore('srs').put({ puzzleId: id, ...newCard(Date.now()), createdAt: Date.now(), lastReview: null });
    }
    n++;
  }
  await tx.done;
  if (n) bump();
  return n;
}

// ---- Paquetes descargables (servidos desde la propia web) ----
export async function packIndex(): Promise<PackInfo[]> {
  const res = await fetch('/packs/index.json');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export const installedPacks = async (): Promise<PackRow[]> => (await db()).getAll('packs');

export async function installPack(info: PackInfo) {
  const res = await fetch(`/packs/${info.file}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const csv = await res.text();
  await deletePack(info.id);
  const count = await insertCsv(csv, 'pack', info.id);
  await (await db()).put('packs', { id: info.id, theme: info.theme, min: info.min, max: info.max, count, bytes: csv.length, version: info.version, downloadedAt: Date.now() });
  bump();
}

export async function deletePack(id: string) {
  const d = await db();
  const tx = d.transaction(['puzzles', 'packs'], 'readwrite');
  for await (const c of tx.objectStore('puzzles').index('by-pack').iterate(id)) await c.delete();
  await tx.objectStore('packs').delete(id);
  await tx.done;
  bump();
}

/** Siguiente problema propio: el menos practicado, sin repetir los de esta sesión. */
export async function nextOwnPuzzle(skip: Set<string>): Promise<Puzzle | null> {
  const d = await db();
  const own = (await d.getAllFromIndex('puzzles', 'by-source', 'own')).filter((p) => !skip.has(p.id));
  if (!own.length) return null;
  const tries = new Map<string, number>();
  for (const a of await d.getAll('attempts')) if (a.puzzleId.startsWith('own-')) tries.set(a.puzzleId, (tries.get(a.puzzleId) ?? 0) + 1);
  const min = Math.min(...own.map((p) => tries.get(p.id) ?? 0));
  const pool = own.filter((p) => (tries.get(p.id) ?? 0) === min);
  return pool[Math.floor(Math.random() * pool.length)];
}
