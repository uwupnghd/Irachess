import { db, bump, uuid, type GameRow, type GameSource, type AnalysisRow } from './db.svelte';
import { fingerprint, header, type ParsedGame } from '../domain/pgn';
import type { Color } from '../chess/util';

export interface NewGame { game: ParsedGame; source: GameSource; externalId?: string | null; userSide?: Color | null }

export function rowFor(n: NewGame, now: number): GameRow {
  const g = n.game;
  const ext = n.externalId ?? fingerprint(g);
  return {
    id: uuid(),
    source: n.source,
    externalId: ext,
    key: `${n.source}|${ext}`,
    pgn: g.pgn,
    white: header(g, 'White'),
    black: header(g, 'Black'),
    result: g.headers.Result ?? '*',
    date: g.headers.UTCDate ?? g.headers.Date ?? null,
    timeControl: g.headers.TimeControl ?? null,
    userSide: n.userSide ?? null,
    eco: null,
    openingName: null,
    plies: g.plies.length,
    createdAt: now,
    updatedAt: now,
    deleted: false,
  };
}

/** Guarda partidas nuevas; las ya importadas (misma clave) se omiten. Devuelve las añadidas. */
export async function addGames(items: NewGame[]): Promise<GameRow[]> {
  const d = await db();
  const tx = d.transaction('games', 'readwrite');
  const added: GameRow[] = [];
  let now = Date.now();
  for (const it of items) {
    const row = rowFor(it, now++);
    const existing = await tx.store.index('by-key').get(row.key);
    if (existing && !existing.deleted) continue;
    if (existing) { row.id = existing.id; }
    await tx.store.put(row);
    added.push(row);
  }
  await tx.done;
  if (added.length) bump();
  return added;
}

export async function listGames(): Promise<GameRow[]> {
  const all = await (await db()).getAllFromIndex('games', 'by-created');
  return all.filter((g) => !g.deleted).reverse();
}

export const getGame = async (id: string) => (await db()).get('games', id);
export const getAnalysis = async (id: string): Promise<AnalysisRow | undefined> => (await db()).get('analyses', id);

export async function updateGame(id: string, patch: Partial<GameRow>) {
  const d = await db();
  const g = await d.get('games', id);
  if (!g) return;
  await d.put('games', { ...g, ...patch, updatedAt: Date.now() });
  bump();
}

/** Borra la partida (lápida para sincronizar) y sus datos derivados. */
export async function deleteGame(id: string) {
  const d = await db();
  const tx = d.transaction(['games', 'analyses', 'puzzles', 'srs'], 'readwrite');
  const g = await tx.objectStore('games').get(id);
  if (g) await tx.objectStore('games').put({ ...g, deleted: true, pgn: '', updatedAt: Date.now() });
  await tx.objectStore('analyses').delete(id);
  for await (const c of tx.objectStore('puzzles').index('by-source').iterate('own')) {
    if (c.value.gameId === id) {
      await tx.objectStore('srs').delete(c.value.id);
      await c.delete();
    }
  }
  await tx.done;
  bump();
}
