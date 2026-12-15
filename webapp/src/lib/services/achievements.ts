import { db, kvGet, type AchievementRow } from '../db/db.svelte';
import { dailyStreak } from '../domain/stats';
import { toast } from '../ui/toast.svelte';
import { t } from '../i18n/i18n.svelte';
import { play } from '../sound';
import { confetti } from '../ui/confetti';

/** Logros: id → umbral. El texto sale de las traducciones `ach.<id>` / `ach.<id>.d`. */
export const ACHIEVEMENTS = [
  'firstAnalysis', 'analyzed10', 'analyzed50', 'accuracy80', 'accuracy90', 'cleanGame', 'brilliant',
  'puzzles10', 'puzzles100', 'puzzles500', 'puzzleStreak10', 'rating1500', 'rating2000',
  'review25', 'mastered10', 'vision20', 'vision35', 'streak7', 'streak30',
  'endgameWin', 'endgames10', 'repertoire10', 'beatEngine4', 'beatEngine8',
] as const;
export type AchievementId = (typeof ACHIEVEMENTS)[number];

export interface AchievementState { id: AchievementId; unlockedAt: number | null; progress: number; goal: number }

interface Stats {
  analyzed: number; bestAcc: number; cleanGame: boolean; brilliant: boolean;
  solved: number; puzzleStreak: number; rating: number; reviews: number; mastered: number;
  visionBest30: number; streak: number; endgameWins: number; repertoire: number; engineWinLevel: number;
}

async function stats(): Promise<Stats> {
  const d = await db();
  const games = (await d.getAll('games')).filter((g) => !g.deleted);
  const analyses = await d.getAll('analyses');
  const attempts = await d.getAllFromIndex('attempts', 'by-time');
  const vision = await d.getAll('vision');
  const srs = await d.getAll('srs');
  const rep = await d.count('repertoire');
  let bestAcc = 0, clean = false, brilliant = false;
  for (const a of analyses) {
    if (a.userAcc != null) bestAcc = Math.max(bestAcc, a.userAcc);
    const g = games.find((x) => x.id === a.gameId);
    if (g?.userSide && g.plies >= 40 && a.userBlunders === 0 && a.userMistakes === 0) clean = true;
    if (g?.userSide && !brilliant) brilliant = a.report.moves.some((m) => m.cls === 'brilliant' && (m.fen.split(' ')[1] === 'w') === (g.userSide === 'white'));
  }
  let streak = 0, best = 0;
  for (const a of attempts) {
    if (a.puzzleId.startsWith('own-') || a.puzzleId.startsWith('eg-')) continue;
    streak = a.solved && a.hints === 0 ? streak + 1 : 0;
    best = Math.max(best, streak);
  }
  const rated = attempts.filter((a) => !a.puzzleId.startsWith('own-') && !a.puzzleId.startsWith('eg-'));
  const activity = [...analyses.map((a) => a.createdAt), ...attempts.map((a) => a.attemptedAt), ...vision.map((v) => v.startedAt)];
  return {
    analyzed: analyses.length,
    bestAcc,
    cleanGame: clean,
    brilliant,
    solved: rated.filter((a) => a.solved).length,
    puzzleStreak: best,
    rating: rated.length ? Math.max(...rated.map((a) => a.ratingAfter)) : 0,
    reviews: srs.reduce((s, c) => s + c.reps + c.lapses, 0),
    mastered: srs.filter((c) => c.interval >= 21).length,
    visionBest30: Math.max(0, ...vision.filter((v) => v.mode === 'time30').map((v) => v.score)),
    streak: dailyStreak(activity, new Date()),
    endgameWins: await kvGet<number>('endgameWins', 0),
    repertoire: rep,
    engineWinLevel: await kvGet<number>('engineWinLevel', 0),
  };
}

const GOALS: Record<AchievementId, (s: Stats) => [number, number]> = {
  firstAnalysis: (s) => [s.analyzed, 1],
  analyzed10: (s) => [s.analyzed, 10],
  analyzed50: (s) => [s.analyzed, 50],
  accuracy80: (s) => [s.bestAcc, 80],
  accuracy90: (s) => [s.bestAcc, 90],
  cleanGame: (s) => [+s.cleanGame, 1],
  brilliant: (s) => [+s.brilliant, 1],
  puzzles10: (s) => [s.solved, 10],
  puzzles100: (s) => [s.solved, 100],
  puzzles500: (s) => [s.solved, 500],
  puzzleStreak10: (s) => [s.puzzleStreak, 10],
  rating1500: (s) => [s.rating, 1500],
  rating2000: (s) => [s.rating, 2000],
  review25: (s) => [s.reviews, 25],
  mastered10: (s) => [s.mastered, 10],
  vision20: (s) => [s.visionBest30, 20],
  vision35: (s) => [s.visionBest30, 35],
  streak7: (s) => [s.streak, 7],
  streak30: (s) => [s.streak, 30],
  endgameWin: (s) => [s.endgameWins, 1],
  endgames10: (s) => [s.endgameWins, 10],
  repertoire10: (s) => [s.repertoire, 10],
  beatEngine4: (s) => [s.engineWinLevel, 4],
  beatEngine8: (s) => [s.engineWinLevel, 8],
};

export async function achievementStates(): Promise<AchievementState[]> {
  const s = await stats();
  const d = await db();
  const rows = new Map((await d.getAll('achievements')).map((r) => [r.id, r]));
  return ACHIEVEMENTS.map((id) => {
    const [progress, goal] = GOALS[id](s);
    return { id, unlockedAt: rows.get(id)?.unlockedAt ?? null, progress: Math.min(progress, goal), goal };
  });
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Comprueba (con retardo) si hay logros nuevos y los celebra. */
export function checkAchievements(): Promise<void> {
  clearTimeout(timer);
  return new Promise((resolve) => {
    timer = setTimeout(async () => {
      try {
        const d = await db();
        const states = await achievementStates();
        const fresh = states.filter((a) => !a.unlockedAt && a.progress >= a.goal);
        for (const a of fresh) {
          const row: AchievementRow = { id: a.id, unlockedAt: Date.now(), seen: false };
          await d.put('achievements', row);
          toast(`${t('achUnlocked')}: ${t(`ach.${a.id}`)}`, 'achievement', 5000);
        }
        if (fresh.length) { play('achievement'); confetti(); }
      } catch { /* sin bloqueo de la app */ }
      resolve();
    }, 1500);
  });
}
