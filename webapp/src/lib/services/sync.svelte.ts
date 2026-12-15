// Sincronización opcional con Supabase (plan gratuito) por REST, sin SDK.
// Mismas tablas y reglas que la app Android (supabase/schema.sql):
// - Partidas: clave (origen, id externo); gana el `updated_at` más reciente; los borrados viajan como lápidas.
// - Intentos de problemas y sesiones de Visión: solo inserción con UUID.
// - Los análisis no viajan: se recalculan en cada dispositivo.
import { db, bump, kvGet, kvSet, type GameRow, type GameSource } from '../db/db.svelte';
import { rowFor } from '../db/games';
import { recomputeRatings } from '../db/puzzles';
import { parseGames } from '../domain/pgn';
import type { Color } from '../chess/util';

const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const syncConfigured = !!(URL && KEY);

type Row = Record<string, unknown>;
const LS = 'irachess.session';
// shortcut: el token de refresco vive en localStorage (como hace supabase-js); un XSS podría leerlo.
const saved = (): { email: string; refresh: string } | null => {
  try { return JSON.parse(localStorage.getItem(LS) ?? 'null'); } catch { return null; }
};

export const account = $state<{ email: string | null; busy: boolean; lastSync: number | null }>({ email: saved()?.email ?? null, busy: false, lastSync: null });

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  if (!syncConfigured) throw new Error('sync not configured');
  const res = await fetch(URL + path, {
    ...init,
    // Solo el token del usuario va en Authorization: las claves «publishable» nuevas no son JWT.
    headers: { apikey: KEY!, 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.headers as Record<string, string>) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.msg ?? body.error_description ?? body.message ?? `HTTP ${res.status}`);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Envía un código de un solo uso por email (crea la cuenta si no existe). */
export const sendCode = (email: string) => call('/auth/v1/otp', { method: 'POST', body: JSON.stringify({ email, create_user: true }) });

export async function verifyCode(email: string, code: string) {
  const r = await call<{ refresh_token: string }>('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ type: 'email', email, token: code.trim() }) });
  localStorage.setItem(LS, JSON.stringify({ email, refresh: r.refresh_token }));
  account.email = email;
}

export function signOut() {
  localStorage.removeItem(LS);
  account.email = null;
}

async function accessToken(): Promise<string> {
  const s = saved();
  if (!s) throw new Error('no session');
  const r = await call<{ access_token: string; refresh_token: string }>('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.refresh }) });
  localStorage.setItem(LS, JSON.stringify({ email: s.email, refresh: r.refresh_token }));
  return r.access_token;
}

const iso = (ms: number) => new Date(ms).toISOString();
const maxServerAt = (rows: Row[], prev: string | null) => rows.reduce<string | null>((m, r) => (!m || String(r.server_at) > m ? String(r.server_at) : m), prev);

/** Sincroniza en ambos sentidos. Devuelve [enviados, recibidos]. */
export async function syncNow(): Promise<[number, number]> {
  if (account.busy) return [0, 0];
  account.busy = true;
  try {
    const token = await accessToken();
    // PostgREST devuelve como mucho 1000 filas por petición; un lote subido de una vez comparte server_at, así que se pagina por offset.
    const since = async (table: string, mark: string | null) => {
      const out: Row[] = [];
      for (;;) {
        const page = await call<Row[]>(`/rest/v1/${table}?select=*&order=server_at.asc&offset=${out.length}${mark ? `&server_at=gt.${encodeURIComponent(mark)}` : ''}`, { token });
        out.push(...page);
        if (page.length < 1000) return out;
      }
    };
    const upsert = (table: string, rows: Row[], conflict: string, merge: boolean) =>
      rows.length
        ? call(`/rest/v1/${table}?on_conflict=${conflict}`, { method: 'POST', token, body: JSON.stringify(rows), headers: { Prefer: `resolution=${merge ? 'merge' : 'ignore'}-duplicates,return=minimal` } })
        : Promise.resolve();
    const d = await db();
    let up = 0, down = 0;
    const startedAt = Date.now();

    // 1. Partidas: bajar y aplicar; después subir lo cambiado aquí desde el último envío.
    const gMark = await kvGet<string | null>('sync.games', null);
    const remoteGames = await since('games', gMark);
    const applied = new Set<string>();
    for (const r of remoteGames) {
      const key = `${r.source}|${r.external_id}`;
      const updatedAt = Date.parse(String(r.updated_at));
      const local = await d.getFromIndex('games', 'by-key', key);
      if (local && local.updatedAt >= updatedAt) continue;
      if (!local) {
        if (r.deleted) continue;
        let game;
        try { game = parseGames(String(r.pgn))[0]; } catch { continue; }
        if (!game) continue;
        const row = rowFor({ game, source: r.source as GameSource, externalId: String(r.external_id), userSide: (r.user_side as Color | null) ?? null }, updatedAt);
        await d.put('games', { ...row, createdAt: updatedAt, updatedAt });
      } else if (r.deleted) {
        const tx = d.transaction(['games', 'analyses', 'puzzles', 'srs'], 'readwrite');
        await tx.objectStore('games').put({ ...local, deleted: true, pgn: '', updatedAt });
        await tx.objectStore('analyses').delete(local.id);
        for await (const c of tx.objectStore('puzzles').index('by-source').iterate('own')) {
          if (c.value.gameId === local.id) { await tx.objectStore('srs').delete(c.value.id); await c.delete(); }
        }
        await tx.done;
      } else {
        await d.put('games', { ...local, userSide: (r.user_side as Color | null) ?? null, deleted: false, updatedAt });
      }
      applied.add(key);
      down++;
    }
    await kvSet('sync.games', maxServerAt(remoteGames, gMark));
    const gPushed = await kvGet<number>('sync.gamesPushed', 0);
    const outGames = (await d.getAll('games')).filter((g: GameRow) => g.updatedAt > gPushed && !applied.has(g.key));
    await upsert('games', outGames.map((g) => ({ source: g.source, external_id: g.externalId, pgn: g.pgn, user_side: g.userSide, deleted: g.deleted, updated_at: iso(g.updatedAt) })), 'user_id,source,external_id', true);
    up += outGames.length;
    await kvSet('sync.gamesPushed', startedAt);

    // 2. Intentos de problemas (solo inserción); el rating se recalcula con el historial completo.
    const aPushed = await kvGet<number>('sync.attemptsPushed', 0);
    const outAttempts = (await d.getAllFromIndex('attempts', 'by-time', IDBKeyRange.lowerBound(aPushed, true)));
    await upsert('puzzle_attempts', outAttempts.map((a) => ({ id: a.id, puzzle_id: a.puzzleId, solved: a.solved, hints_used: a.hints, time_ms: Math.round(a.timeMs), puzzle_rating: Math.round(a.puzzleRating), attempted_at: iso(a.attemptedAt) })), 'id', false);
    up += outAttempts.length;
    await kvSet('sync.attemptsPushed', startedAt);
    const aMark = await kvGet<string | null>('sync.attempts', null);
    const remoteAttempts = await since('puzzle_attempts', aMark);
    let newAttempts = 0;
    for (const r of remoteAttempts) {
      if (await d.getKey('attempts', String(r.id))) continue;
      await d.put('attempts', { id: String(r.id), puzzleId: String(r.puzzle_id), solved: !!r.solved, hints: Number(r.hints_used), timeMs: Number(r.time_ms), puzzleRating: Number(r.puzzle_rating), ratingAfter: 0, rdAfter: 0, volAfter: 0, attemptedAt: Date.parse(String(r.attempted_at)) });
      newAttempts++;
    }
    await kvSet('sync.attempts', maxServerAt(remoteAttempts, aMark));
    if (newAttempts) await recomputeRatings();
    down += newAttempts;

    // 3. Sesiones de Visión (solo inserción).
    const vPushed = await kvGet<number>('sync.visionPushed', 0);
    // Una sesión se guarda al terminar con la hora de inicio: margen de 2 h (los duplicados se ignoran).
    const outVision = await d.getAllFromIndex('vision', 'by-time', IDBKeyRange.lowerBound(vPushed - 7_200_000, true));
    await upsert('vision_sessions', outVision.map((v) => ({ id: v.id, mode: v.mode, side: v.side, coords: v.coords, score: v.score, errors: v.errors, duration_ms: Math.round(v.ms ?? 0), misses: v.misses, started_at: iso(v.startedAt) })), 'id', false);
    up += outVision.length;
    await kvSet('sync.visionPushed', startedAt);
    const vMark = await kvGet<string | null>('sync.vision', null);
    const remoteVision = await since('vision_sessions', vMark);
    for (const r of remoteVision) {
      if (await d.getKey('vision', String(r.id))) continue;
      await d.put('vision', { id: String(r.id), mode: r.mode as never, side: r.side as Color, coords: !!r.coords, score: Number(r.score), errors: Number(r.errors), bestStreak: 0, misses: (r.misses as string[][]) ?? [], startedAt: Date.parse(String(r.started_at)), ms: Number(r.duration_ms) || undefined });
      down++;
    }
    await kvSet('sync.vision', maxServerAt(remoteVision, vMark));

    account.lastSync = Date.now();
    if (down) bump();
    return [up, down];
  } finally {
    account.busy = false;
  }
}
