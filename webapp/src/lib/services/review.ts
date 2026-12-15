import { db, bump, type SrsRow } from '../db/db.svelte';
import type { Puzzle } from '../domain/puzzle';
import { review, type Grade, isMastered } from '../domain/srs';

export async function reviewDueCount(now = Date.now()): Promise<number> {
  return (await db()).countFromIndex('srs', 'by-due', IDBKeyRange.upperBound(now));
}

/** Cola de repaso: tarjetas vencidas, las más antiguas primero. */
export async function dueCards(now = Date.now(), limit = 50): Promise<{ card: SrsRow; puzzle: Puzzle }[]> {
  const d = await db();
  const cards = await d.getAllFromIndex('srs', 'by-due', IDBKeyRange.upperBound(now), limit);
  const out: { card: SrsRow; puzzle: Puzzle }[] = [];
  for (const card of cards) {
    const puzzle = await d.get('puzzles', card.puzzleId);
    if (puzzle) out.push({ card, puzzle });
    else await d.delete('srs', card.puzzleId);
  }
  return out;
}

export async function gradeCard(card: SrsRow, grade: Grade, now = Date.now()): Promise<SrsRow> {
  const next: SrsRow = { ...card, ...review(card, grade, now), lastReview: now };
  await (await db()).put('srs', next);
  bump();
  return next;
}

export async function reviewStats(now = Date.now()) {
  const all = await (await db()).getAll('srs');
  const tomorrow = now + 86_400_000;
  return {
    total: all.length,
    due: all.filter((c) => c.due <= now).length,
    tomorrow: all.filter((c) => c.due > now && c.due <= tomorrow).length,
    mastered: all.filter(isMastered).length,
    learning: all.filter((c) => !isMastered(c) && c.reps > 0).length,
  };
}
