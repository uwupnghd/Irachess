import { parseGames, header, fingerprint, type ParsedGame } from '../domain/pgn';
import type { Color } from '../chess/util';

export interface OnlineGame { game: ParsedGame; externalId: string; userSide: Color | null; playedAt: number }

export class OnlineError extends Error {
  constructor(public code: 'notFound' | 'rateLimited' | 'network') { super(code); }
}

const USER = /^[A-Za-z0-9_-]{2,30}$/;
export const validUsername = (u: string) => USER.test(u);

const sideOf = (g: ParsedGame, user: string): Color | null => {
  const u = user.toLowerCase();
  if (header(g, 'White').toLowerCase() === u) return 'white';
  if (header(g, 'Black').toLowerCase() === u) return 'black';
  return null;
};

async function get(url: string, accept?: string): Promise<Response> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { headers: accept ? { Accept: accept } : {}, credentials: 'omit', mode: 'cors' });
    } catch {
      if (attempt === 2) throw new OnlineError('network');
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      continue;
    }
    if (res.status === 404) throw new OnlineError('notFound');
    if (res.status === 429) throw new OnlineError('rateLimited');
    if (res.ok) return res;
    if (res.status < 500 || attempt === 2) throw new OnlineError('network');
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }
  throw new OnlineError('network');
}

function playedAt(g: ParsedGame): number {
  const d = (g.headers.UTCDate ?? g.headers.Date ?? '').replace(/\./g, '-');
  const tm = g.headers.UTCTime ?? '00:00:00';
  const ms = Date.parse(`${d}T${tm}Z`);
  return Number.isNaN(ms) ? 0 : ms;
}

/** Partidas públicas de Lichess (más recientes primero). [since]: solo posteriores (ms). */
export async function fetchLichess(user: string, max = 20, since?: number): Promise<OnlineGame[]> {
  if (!validUsername(user)) throw new OnlineError('notFound');
  const q = new URLSearchParams({ max: String(max), clocks: 'true', evals: 'false', opening: 'false', perfType: 'ultraBullet,bullet,blitz,rapid,classical,correspondence' });
  if (since) q.set('since', String(since + 1));
  const res = await get(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${q}`, 'application/x-chess-pgn');
  const body = await res.text();
  if (!body.trim()) return [];
  return parseGames(body).map((g) => ({ game: g, externalId: g.headers.Site ?? fingerprint(g), userSide: sideOf(g, user), playedAt: playedAt(g) }));
}

/** Partidas públicas de Chess.com (archivos mensuales, en serie). */
export async function fetchChessCom(user: string, max = 20, since?: number): Promise<OnlineGame[]> {
  if (!validUsername(user)) throw new OnlineError('notFound');
  const u = user.toLowerCase();
  const archives = ((await (await get(`https://api.chess.com/pub/player/${u}/games/archives`)).json()) as { archives?: string[] }).archives ?? [];
  const out: OnlineGame[] = [];
  for (const url of [...archives].reverse()) {
    if (!url.startsWith('https://api.chess.com/')) continue;
    const games = ((await (await get(url)).json()) as { games?: { rules?: string; pgn?: string; url?: string; end_time?: number }[] }).games ?? [];
    let older = false;
    for (const j of [...games].reverse()) {
      if (j.rules !== 'chess' || typeof j.pgn !== 'string') continue;
      const end = (j.end_time ?? 0) * 1000;
      if (since && end && end <= since) { older = true; break; }
      try {
        const [g] = parseGames(j.pgn);
        out.push({ game: g, externalId: j.url ?? fingerprint(g), userSide: sideOf(g, user), playedAt: end || playedAt(g) });
      } catch { continue; }
      if (out.length >= max) return out;
    }
    if (older) break;
  }
  return out;
}
