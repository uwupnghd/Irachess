import { db, type GameRow } from '../db/db.svelte';
import { dailyStreak, errorType, startOfDay, startOfWeek, type ErrorType } from '../domain/stats';
import { isBad, isError, sideOf, type MoveClass } from '../domain/report';
import { familyOf } from '../domain/openings';
import { currentRating } from '../db/puzzles';
import { reviewDueCount } from './review';

export interface OpeningStat { family: string; games: number; wins: number; draws: number; losses: number; acc: number | null; errors: number }

export const outcomeFor = (g: GameRow): 'win' | 'loss' | 'draw' | null => {
  if (!g.userSide) return null;
  if (g.result === '1/2-1/2') return 'draw';
  if (g.result === '1-0') return g.userSide === 'white' ? 'win' : 'loss';
  if (g.result === '0-1') return g.userSide === 'black' ? 'win' : 'loss';
  return null;
};

export interface Dashboard {
  games: GameRow[];
  accuracy: { t: number; acc: number }[];
  rating: number;
  ratingHistory: { t: number; r: number }[];
  streak: number;
  today: number;
  reviewDue: number;
  solved: number;
}

export async function loadDashboard(): Promise<Dashboard> {
  const d = await db();
  const games = (await d.getAllFromIndex('games', 'by-created')).filter((g) => !g.deleted).reverse();
  const attempts = await d.getAllFromIndex('attempts', 'by-time');
  const vision = await d.getAll('vision');
  const analyses = await d.getAllKeys('analyses');
  const rated = attempts.filter((a) => !a.puzzleId.startsWith('own-') && !a.puzzleId.startsWith('eg-'));
  const activity = [...games.filter((g) => g.analyzedAt).map((g) => g.analyzedAt!), ...attempts.map((a) => a.attemptedAt), ...vision.map((v) => v.startedAt)];
  const midnight = startOfDay(Date.now());
  void analyses;
  return {
    games,
    accuracy: games.filter((g) => g.userAcc != null).map((g) => ({ t: g.analyzedAt ?? g.createdAt, acc: g.userAcc! })).sort((a, b) => a.t - b.t),
    rating: (await currentRating()).rating,
    ratingHistory: rated.map((a) => ({ t: a.attemptedAt, r: a.ratingAfter })),
    streak: dailyStreak(activity, new Date()),
    today: attempts.filter((a) => a.attemptedAt >= midnight).length,
    reviewDue: await reviewDueCount(),
    solved: rated.filter((a) => a.solved).length,
  };
}

export interface ProgressData {
  openings: OpeningStat[];
  errorTypes: Record<ErrorType, number>;
  byPhase: Record<'opening' | 'middlegame' | 'endgame', { acc: number; n: number }>;
  timeTrouble: { errorsLowClock: number; errorsTotal: number };
  classCounts: Partial<Record<MoveClass, number>>;
  visionBest: number;
  visionSessions: number;
  week: WeekReport;
}

export interface WeekReport {
  from: number;
  games: number;
  prevGames: number;
  acc: number | null;
  prevAcc: number | null;
  puzzles: number;
  solvedPct: number | null;
  ratingDelta: number;
  reviews: number;
  topError: ErrorType | null;
  activeDays: number;
  /** Inicio (00:00) de cada día con actividad esta semana. */
  days: number[];
}

/** Estadísticas completas (lee los informes de las partidas analizadas). */
export async function loadProgress(): Promise<ProgressData> {
  const d = await db();
  const games = new Map((await d.getAll('games')).filter((g) => !g.deleted).map((g) => [g.id, g]));
  const analyses = await d.getAll('analyses');
  const attempts = await d.getAllFromIndex('attempts', 'by-time');
  const vision = await d.getAll('vision');
  const srs = await d.getAll('srs');

  const openings = new Map<string, OpeningStat & { accs: number[] }>();
  const errorTypes: Record<ErrorType, number> = { tactical: 0, opening: 0, endgame: 0, other: 0 };
  const phaseAcc = { opening: [0, 0], middlegame: [0, 0], endgame: [0, 0] } as Record<'opening' | 'middlegame' | 'endgame', [number, number]>;
  const classCounts: Partial<Record<MoveClass, number>> = {};
  let errorsLowClock = 0, errorsTotal = 0;
  const weekStart = startOfWeek(Date.now());
  const prevStart = weekStart - 7 * 86_400_000;
  const weekErrors: Record<ErrorType, number> = { tactical: 0, opening: 0, endgame: 0, other: 0 };
  const weekAcc: number[] = [], prevAcc: number[] = [];
  let weekGames = 0, prevGames = 0;

  for (const a of analyses) {
    const g = games.get(a.gameId);
    if (!g?.userSide) continue;
    const side = g.userSide;
    const inWeek = a.createdAt >= weekStart, inPrev = a.createdAt >= prevStart && a.createdAt < weekStart;
    if (inWeek) { weekGames++; if (a.userAcc != null) weekAcc.push(a.userAcc); }
    if (inPrev) { prevGames++; if (a.userAcc != null) prevAcc.push(a.userAcc); }
    for (const [k, v] of Object.entries(a.report.phases)) {
      const [s, ph] = k.split('.') as [string, 'opening' | 'middlegame' | 'endgame'];
      if (s === side && v.acc != null) { phaseAcc[ph][0] += v.acc * v.n; phaseAcc[ph][1] += v.n; }
    }
    for (const m of a.report.moves) {
      if (sideOf(m) !== side) continue;
      classCounts[m.cls] = (classCounts[m.cls] ?? 0) + 1;
      if (isBad(m.cls)) {
        const et = errorType(m);
        errorTypes[et]++;
        if (inWeek) weekErrors[et]++;
      }
      if (isError(m.cls)) {
        errorsTotal++;
        // Apuros de reloj: el error llega con menos de 30 s (si el PGN trae relojes).
        const clockLeft = clockAt(g, m.ply);
        if (clockLeft != null && clockLeft < 30) errorsLowClock++;
      }
    }
    if (g.openingName) {
      const fam = familyOf({ eco: g.eco ?? '', name: g.openingName });
      const s = openings.get(fam) ?? { family: fam, games: 0, wins: 0, draws: 0, losses: 0, acc: null, errors: 0, accs: [] };
      s.games++;
      const o = outcomeFor(g);
      if (o === 'win') s.wins++; else if (o === 'loss') s.losses++; else if (o === 'draw') s.draws++;
      if (a.userAcc != null) s.accs.push(a.userAcc);
      s.errors += a.userMistakes + a.userBlunders;
      openings.set(fam, s);
    }
  }

  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const weekAttempts = attempts.filter((a) => a.attemptedAt >= weekStart);
  const ratedWeek = weekAttempts.filter((a) => !a.puzzleId.startsWith('own-') && !a.puzzleId.startsWith('eg-'));
  const before = attempts.filter((a) => a.attemptedAt < weekStart && !a.puzzleId.startsWith('own-') && !a.puzzleId.startsWith('eg-')).at(-1);
  const topError = (Object.entries(weekErrors) as [ErrorType, number][]).sort((a, b) => b[1] - a[1])[0];
  const days = new Set([...weekAttempts.map((a) => startOfDay(a.attemptedAt)), ...analyses.filter((a) => a.createdAt >= weekStart).map((a) => startOfDay(a.createdAt))]);

  return {
    openings: [...openings.values()].map(({ accs, ...s }) => ({ ...s, acc: avg(accs) })).sort((a, b) => b.games - a.games),
    errorTypes,
    byPhase: Object.fromEntries(Object.entries(phaseAcc).map(([k, [sum, n]]) => [k, { acc: n ? sum / n : 0, n }])) as ProgressData['byPhase'],
    timeTrouble: { errorsLowClock, errorsTotal },
    classCounts,
    visionBest: Math.max(0, ...vision.filter((v) => v.mode === 'time30').map((v) => v.score)),
    visionSessions: vision.length,
    week: {
      from: weekStart,
      games: weekGames,
      prevGames,
      acc: avg(weekAcc),
      prevAcc: avg(prevAcc),
      puzzles: ratedWeek.length,
      solvedPct: ratedWeek.length ? (ratedWeek.filter((a) => a.solved).length / ratedWeek.length) * 100 : null,
      ratingDelta: ratedWeek.length ? ratedWeek.at(-1)!.ratingAfter - (before?.ratingAfter ?? ratedWeek[0].ratingAfter) : 0,
      reviews: srs.filter((c) => c.lastReview && c.lastReview >= weekStart).length,
      topError: topError && topError[1] > 0 ? topError[0] : null,
      activeDays: days.size,
      days: [...days],
    },
  };
}

/** Reloj (s) que le quedaba al usuario antes de la jugada [ply], según el PGN. */
function clockAt(g: GameRow, ply: number): number | null {
  if (ply < 2) return null;
  const clocks = [...g.pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => +m[1] * 3600 + +m[2] * 60 + +m[3]);
  return clocks[ply - 2] ?? null;
}
