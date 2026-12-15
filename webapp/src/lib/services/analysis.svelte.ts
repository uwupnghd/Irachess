import { createEngine, cores, isolated, type EngineWorker } from '../engine/engine';
import { presets, type EngineLine, type PresetName } from '../engine/uci';
import { db, bump, type GameRow } from '../db/db.svelte';
import { getGame, updateGame } from '../db/games';
import { generateFromReport } from '../db/puzzles';
import { buildReport, countsOf, accuracyOf, type GameReport } from '../domain/report';
import { OpeningBook } from '../domain/openings';
import { parseGames, positionsOf, type ParsedGame } from '../domain/pgn';
import { epdOf, fenOf, parseUciMove, positionFromFen, standardUci, after, type Position } from '../chess/util';
import { settings } from '../stores/settings.svelte';

const ENGINE_ID = 'sf19';
const engineTag = () => (settings.engine === 'full' && isolated() ? 'sf19full' : ENGINE_ID);

let bookPromise: Promise<OpeningBook> | null = null;
export const openingBook = () =>
  (bookPromise ??= fetch('/data/openings.tsv').then((r) => r.text()).then(OpeningBook.parse));

// ---------- Grupo de motores para analizar partidas ----------
let pool: EngineWorker[] = [];
let poolKey = '';
let idleTimer: ReturnType<typeof setTimeout> | undefined;

/** Lite: varios motores de un hilo en paralelo (una posición cada uno).
 * Completo: un motor multihilo (pesa ~100 MB por instancia). */
async function getPool(): Promise<EngineWorker[]> {
  clearTimeout(idleTimer);
  const full = settings.engine === 'full' && isolated();
  const key = full ? 'full' : 'lite';
  if (poolKey !== key || pool.some((e) => e.dead)) {
    pool.forEach((e) => e.terminate());
    pool = [];
    poolKey = key;
  }
  if (!pool.length) {
    const n = full ? 1 : Math.max(1, Math.min(4, cores() - 1));
    const threads = full ? Math.max(1, Math.min(8, cores() - 1)) : 1;
    pool = await Promise.all(Array.from({ length: n }, () => createEngine(full ? 'full' : 'lite', threads, full ? 128 : 32)));
  }
  return pool;
}

function releasePoolLater() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { pool.forEach((e) => e.terminate()); pool = []; }, 90_000);
}

// ---------- Evaluaciones en la nube de Lichess (posiciones conocidas) ----------
let cloudPausedUntil = 0;

/** Pide la evaluación a Lichess; normaliza al punto de vista de quien mueve y a UCI estándar. */
async function cloudEval(pos: Position): Promise<EngineLine[] | null> {
  if (Date.now() < cloudPausedUntil || !navigator.onLine) return null;
  try {
    const res = await fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fenOf(pos))}&multiPv=3`, { mode: 'cors', credentials: 'omit' });
    if (res.status === 429) { cloudPausedUntil = Date.now() + 60_000; return null; }
    if (!res.ok) return null;
    const j = (await res.json()) as { depth: number; pvs: { moves: string; cp?: number; mate?: number }[] };
    const sign = pos.turn === 'white' ? 1 : -1;
    const lines: EngineLine[] = [];
    for (const pv of j.pvs) {
      const ucis: string[] = [];
      let p = pos;
      for (const u of pv.moves.split(' ').slice(0, 12)) {
        const m = parseUciMove(p, u);
        if (!m) break;
        ucis.push(standardUci(p, m));
        p = after(p, m);
      }
      if (!ucis.length) continue;
      lines.push({ pv: ucis, cp: pv.cp == null ? null : pv.cp * sign, mate: pv.mate == null ? null : pv.mate * sign, depth: j.depth });
    }
    return lines.length ? lines : null;
  } catch {
    return null;
  }
}

// ---------- Estado global (análisis en segundo plano) ----------
export interface Job { gameId: string; title: string; done: number; total: number; report: GameReport | null; error: string | null; finished: boolean }
export const jobs: Record<string, Job> = $state({});
const cancels = new Map<string, { cancelled: boolean }>();
let queue: Promise<unknown> = Promise.resolve();

export function cancelAnalysis(gameId: string) {
  const c = cancels.get(gameId);
  if (c) c.cancelled = true;
  pool.forEach((e) => e.stop());
  delete jobs[gameId];
}

/** Encola el análisis de una partida (uno a la vez; los motores trabajan en paralelo dentro). */
export function analyseGame(gameId: string, preset: PresetName = settings.preset): Promise<GameReport | null> {
  if (jobs[gameId] && !jobs[gameId].finished) return Promise.resolve(null);
  jobs[gameId] = { gameId, title: '', done: 0, total: 1, report: null, error: null, finished: false };
  const run = queue.then(() => runAnalysis(gameId, preset)).catch((e: unknown) => {
    if (jobs[gameId]) jobs[gameId].error = e instanceof Error ? e.message : String(e);
    return null;
  });
  queue = run;
  return run;
}

async function runAnalysis(gameId: string, preset: PresetName): Promise<GameReport | null> {
  const row = await getGame(gameId);
  if (!row) return null;
  const [game] = parseGames(row.pgn);
  const positions = positionsOf(game);
  const job = jobs[gameId];
  job.title = `${row.white} – ${row.black}`;
  job.total = positions.length;
  const cancel = { cancelled: false };
  cancels.set(gameId, cancel);
  const book = await openingBook();
  const opening = book.identify(positions);
  const d = await db();
  const tag = engineTag();
  const evals: (EngineLine[] | undefined)[] = new Array(positions.length);
  const keyOf = (p: Position) => `${tag}|${preset}|${epdOf(p)}`;
  let lastEmit = 0;

  const emit = (force = false) => {
    let k = 0;
    while (k < evals.length && evals[k]) k++;
    job.done = evals.filter(Boolean).length;
    if (k < 2 || (!force && performance.now() - lastEmit < 120)) return;
    lastEmit = performance.now();
    const partial: ParsedGame = { ...game, plies: game.plies.slice(0, k - 1) };
    job.report = buildReport({ game: partial, evals: evals.slice(0, k) as EngineLine[][], opening, userSide: row.userSide });
  };

  // 1) Posiciones terminadas y caché local.
  const pending: number[] = [];
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    if (p.isEnd()) { evals[i] = []; continue; }
    const cached = await d.get('evals', keyOf(p));
    if (cached) evals[i] = cached.lines;
    else pending.push(i);
  }
  emit(true);

  // 2) Nube de Lichess para la apertura (hasta el primer fallo).
  if (settings.cloudEval) {
    for (const i of pending.filter((i) => i < 24)) {
      if (cancel.cancelled) return null;
      const lines = await cloudEval(positions[i]);
      if (!lines) break;
      evals[i] = lines;
      await d.put('evals', { key: keyOf(positions[i]), lines });
      emit();
    }
  }

  // 3) Motor: cada worker toma la siguiente posición libre.
  const todo = pending.filter((i) => !evals[i]);
  if (todo.length) {
    const engines = await getPool();
    const { depth, ms } = presets[preset];
    let next = 0;
    await Promise.all(engines.map(async (e) => {
      while (next < todo.length && !cancel.cancelled) {
        const i = todo[next++];
        const lines = await e.analyse(fenOf(positions[i]), { depth, ms, multipv: 3 });
        if (cancel.cancelled) return;
        evals[i] = lines;
        await d.put('evals', { key: keyOf(positions[i]), lines });
        emit();
      }
    }));
    releasePoolLater();
  }
  if (cancel.cancelled) return null;

  const report = buildReport({ game, evals: evals as EngineLine[][], opening, userSide: row.userSide });
  await saveReport(row, report, preset, tag);
  job.report = report;
  job.done = job.total;
  job.finished = true;
  cancels.delete(gameId);
  return report;
}

async function saveReport(row: GameRow, report: GameReport, preset: PresetName, tag: string) {
  const side = row.userSide;
  const counts = side ? countsOf(report, side) : null;
  const userAcc = side ? accuracyOf(report, side) : null;
  await (await db()).put('analyses', {
    gameId: row.id, engine: tag, preset, accW: report.accW, accB: report.accB, userAcc,
    userInacc: counts?.inaccuracy ?? 0,
    userMistakes: (counts?.mistake ?? 0) + (counts?.miss ?? 0),
    userBlunders: counts?.blunder ?? 0,
    report, createdAt: Date.now(),
  });
  await updateGame(row.id, { eco: report.opening.eco ?? null, openingName: report.opening.name ?? null, userAcc, analyzedAt: Date.now() });
  if (side) await generateFromReport(row.id, report, side);
  bump();
}

// ---------- Motor en vivo (posición actual, jugar, entrenamientos) ----------
let live: Promise<EngineWorker> | null = null;
export function liveEngine(): Promise<EngineWorker> {
  if (!live) {
    live = createEngine(settings.engine === 'full' && isolated() ? 'full' : 'lite', Math.max(1, Math.min(8, cores() - 1)), 64);
    live.then((e) => { if (e.dead) live = null; }, () => (live = null));
  }
  return live;
}

export function resetEngines() {
  pool.forEach((e) => e.terminate());
  pool = [];
  live?.then((e) => e.terminate()).catch(() => {});
  live = null;
}

export { positionFromFen };
