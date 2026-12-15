import { makeSquare } from 'chessops/util';
import {
  after,
  legalMoveCount,
  materialBalance,
  opposite,
  parseUciMove,
  phaseOf,
  roleValue,
  sanLine,
  sanOf,
  staticExchange,
  turnOfFen,
  type Color,
  type GamePhase,
  type NormalMove,
  type Position,
} from '../chess/util';
import type { EngineLine } from '../engine/uci';
import { discoveredAttack, forkAt, materialAfterLine, pinCreatedBy } from './motifs';
import { familyOf, type OpeningResult } from './openings';
import { incrementSeconds, positionsOf, type ParsedGame } from './pgn';
import { gameAccuracy, moveAccuracy, pawnsFromWin, winPercent } from './win';

/** Orden = de mejor a peor para la UI. */
export const MOVE_CLASSES = [
  'brilliant', 'great', 'book', 'best', 'excellent', 'good', 'inaccuracy', 'miss', 'mistake', 'blunder', 'forced',
] as const;
export type MoveClass = (typeof MOVE_CLASSES)[number];

export const isError = (c: MoveClass) => c === 'mistake' || c === 'blunder' || c === 'miss';
export const isBad = (c: MoveClass) => isError(c) || c === 'inaccuracy';

/** Umbrales en puntos de probabilidad de victoria (0–100). */
export const T = {
  excellent: 2, good: 5, inaccuracy: 10, mistake: 20, greatGap: 10,
  brilliantMaxWinBefore: 95, brilliantMinWinAfter: 50, sacrificeMin: 2,
} as const;

export interface ClassifyInput {
  deltaW: number; winBefore: number; winAfter: number;
  isBest?: boolean; isBook?: boolean; isForced?: boolean; isSacrifice?: boolean; isRecapture?: boolean;
  secondBestGap?: number | null; opponentErred?: boolean;
}

export function classify(c: ClassifyInput): MoveClass {
  if (c.isForced) return 'forced';
  if (c.isBook) return 'book';
  const d = Math.max(0, c.deltaW);
  if (d <= T.excellent && c.isSacrifice && c.winBefore <= T.brilliantMaxWinBefore && c.winAfter >= T.brilliantMinWinAfter) return 'brilliant';
  if (c.isBest && !c.isRecapture && (c.secondBestGap ?? 0) >= T.greatGap) return 'great';
  if (c.isBest) return 'best';
  if (c.opponentErred && d > T.inaccuracy && d <= T.mistake) return 'miss';
  if (d <= T.excellent) return 'excellent';
  if (d <= T.good) return 'good';
  if (d <= T.inaccuracy) return 'inaccuracy';
  if (d <= T.mistake) return 'mistake';
  return 'blunder';
}

/** Fragmento de explicación: clave de traducción + argumentos. */
export interface ExplPart { k: string; a?: Record<string, string> }

export interface AltMove { san: string; uci: string; cp?: number | null; mate?: number | null; line: string[] }

export interface MoveReport {
  ply: number;
  san: string;
  uci: string;
  fen: string;
  /** Probabilidad de quien mueve antes y después (0–100). */
  wb: number;
  wa: number;
  cls: MoveClass;
  ph: GamePhase;
  alt: AltMove[];
  ex: ExplPart[];
  mo: string[];
  /** Evaluación tras la jugada desde las blancas. */
  cp?: number | null;
  mate?: number | null;
  /** Tiempo usado en ms. */
  ts?: number | null;
}

export const sideOf = (m: MoveReport): Color => turnOfFen(m.fen);
export const deltaW = (m: MoveReport) => Math.max(0, m.wb - m.wa);
export const whiteWinAfter = (m: MoveReport) => (sideOf(m) === 'white' ? m.wa : 100 - m.wa);
export const moveNumberOf = (m: MoveReport) => Number(m.fen.split(' ')[5] ?? 1);

export interface PhaseStats { n: number; acc: number | null; err: number }

export interface GameReport {
  moves: MoveReport[];
  accW: number | null;
  accB: number | null;
  opening: OpeningResult;
  critical: number[];
  phases: Record<string, PhaseStats>;
  rec: ExplPart[];
  w0: number;
}

export const accuracyOf = (r: GameReport, side: Color) => (side === 'white' ? r.accW : r.accB);
export const whiteWins = (r: GameReport) => [r.w0, ...r.moves.map(whiteWinAfter)];

export function countsOf(r: GameReport, side: Color): Record<MoveClass, number> {
  const out = Object.fromEntries(MOVE_CLASSES.map((c) => [c, 0])) as Record<MoveClass, number>;
  for (const m of r.moves) if (sideOf(m) === side) out[m.cls]++;
  return out;
}

export interface ReportInput {
  game: ParsedGame;
  /** Líneas del motor para cada posición (n+1). Vacía si la partida terminó. */
  evals: EngineLine[][];
  opening: OpeningResult;
  userSide?: Color | null;
}

function positionWin(pos: Position, lines: EngineLine[]): number {
  if (pos.isCheckmate()) return 0;
  if (pos.isStalemate() || pos.isInsufficientMaterial()) return 50;
  if (!lines.length) return 50;
  return winPercent(lines[0].cp, lines[0].mate);
}

export function buildReport(input: ReportInput): GameReport {
  const { game } = input;
  const positions = positionsOf(game);
  const exit = input.opening.exit;
  const moves: MoveReport[] = [];
  let prevClass: MoveClass | null = null;
  const lastClock = (ply: number) => {
    for (let i = ply - 2; i >= 0; i -= 2) if (game.plies[i].clock != null) return game.plies[i].clock!;
    return null;
  };

  for (let i = 0; i < game.plies.length; i++) {
    const ply = game.plies[i];
    const before = positions[i], next = positions[i + 1];
    const linesBefore = input.evals[i] ?? [];
    const linesAfter = input.evals[i + 1] ?? [];
    const winBefore = positionWin(before, linesBefore);
    const winAfter = 100 - positionWin(next, linesAfter);
    const move = parseUciMove(before, ply.uci)!;
    const isBook = exit == null ? input.opening.name != null : i < exit;
    const best = linesBefore[0];
    const isBest = !!best && best.pv[0] === ply.uci;
    const second = linesBefore[1];
    const prevMove = i > 0 ? game.plies[i - 1].uci : null;
    const isRecapture = !!prevMove && prevMove.slice(2, 4) === ply.uci.slice(2, 4) && before.board.occupied.has(move.to);
    const cls = classify({
      deltaW: winBefore - winAfter,
      winBefore,
      winAfter,
      isBest,
      isBook,
      isForced: legalMoveCount(before) === 1,
      isSacrifice: isSacrifice(before, next, move, linesAfter),
      isRecapture,
      secondBestGap: best && second ? winPercent(best.cp, best.mate) - winPercent(second.cp, second.mate) : null,
      opponentErred: prevClass === 'mistake' || prevClass === 'blunder',
    });
    prevClass = cls;

    const alt: AltMove[] = linesBefore.slice(0, 3).map((l) => ({
      san: sanOf(before, l.pv[0]), uci: l.pv[0], cp: l.cp ?? null, mate: l.mate ?? null, line: sanLine(before, l.pv, 8),
    }));
    const [ex, mo] = explain(cls, before, next, move, linesBefore, linesAfter, winBefore, winAfter, input.opening);
    const afterLine = linesAfter[0];
    const whiteSign = next.turn === 'white' ? 1 : -1;
    let ts: number | null = null;
    const prevClock = lastClock(i);
    if (ply.clock != null && prevClock != null) {
      ts = Math.max(0, (prevClock - ply.clock + incrementSeconds(game)) * 1000);
    }
    const mated = next.isCheckmate();
    moves.push({
      ply: i, san: ply.san, uci: ply.uci, fen: ply.fenBefore, wb: winBefore, wa: winAfter, cls,
      ph: phaseOf(next.board, i, isBook), alt, ex, mo,
      cp: mated || afterLine?.cp == null ? null : afterLine.cp * whiteSign,
      mate: mated ? 0 : afterLine?.mate == null ? null : afterLine.mate * whiteSign,
      ts,
    });
  }

  const first = positions[0];
  const w0 = first.turn === 'white' ? positionWin(first, input.evals[0] ?? []) : 100 - positionWin(first, input.evals[0] ?? []);
  const [accW, accB] = gameAccuracy([w0, ...moves.map(whiteWinAfter)], first.turn === 'white');

  const critical = moves
    .filter((m) => m.cls !== 'book' && deltaW(m) >= T.good)
    .sort((a, b) => deltaW(b) - deltaW(a))
    .slice(0, 5)
    .map((m) => m.ply)
    .sort((a, b) => a - b);

  const phases: Record<string, PhaseStats> = {};
  for (const side of ['white', 'black'] as const) {
    for (const ph of ['opening', 'middlegame', 'endgame'] as const) {
      const ms = moves.filter((m) => sideOf(m) === side && m.ph === ph);
      if (!ms.length) continue;
      const acc = ms.reduce((s, m) => s + moveAccuracy(m.wb, m.wa), 0) / ms.length;
      phases[`${side}.${ph}`] = { n: ms.length, acc, err: ms.filter((m) => isError(m.cls)).length };
    }
  }

  return { moves, accW, accB, opening: input.opening, critical, phases, rec: recommendationsFor(moves, input.userSide ?? null, input.opening), w0 };
}

/** Sacrificio: deja >= 2 puntos netos en prise y la mejor línea rival no lo devuelve en 4 medias jugadas. */
function isSacrifice(before: Position, next: Position, move: NormalMove, linesAfter: EngineLine[]): boolean {
  const mover = before.turn;
  const captured = before.board.get(move.to);
  const capturedValue = !captured || captured.color === mover ? 0 : roleValue[captured.role];
  let worst = 0;
  for (const sq of next.board[mover].diff(next.board.king).diff(next.board.pawn)) {
    worst = Math.max(worst, staticExchange(next.board, sq, opposite(mover)));
  }
  if (worst - capturedValue < T.sacrificeMin || !linesAfter.length) return false;
  const balanceBefore = materialBalance(before.board, mover);
  return materialAfterLine(next, linesAfter[0].pv, mover, 4) - balanceBefore <= -T.sacrificeMin;
}

function explain(
  cls: MoveClass, before: Position, next: Position, move: NormalMove,
  linesBefore: EngineLine[], linesAfter: EngineLine[], winBefore: number, winAfter: number, opening: OpeningResult,
): [ExplPart[], string[]] {
  const best = linesBefore[0];
  const bestSan = best ? sanOf(before, best.pv[0]) : null;
  switch (cls) {
    case 'forced': return [[{ k: 'forced' }], []];
    case 'book': return [[{ k: 'book', a: { opening: opening.name ?? '' } }], []];
    case 'brilliant': return [[{ k: 'brilliant' }], ['sacrifice']];
    case 'great': return [[{ k: 'great' }], []];
    case 'best': return [[{ k: 'best' }], []];
    case 'excellent':
    case 'good': return [[{ k: 'goodAlt', a: { best: bestSan ?? '' } }], []];
  }
  void move;
  const parts: ExplPart[] = [];
  const motifs: string[] = [];
  const mover = before.turn;
  if (cls === 'miss') parts.push({ k: 'miss' });

  // 1. Qué pasó: la refutación del rival.
  const reply = linesAfter[0];
  if (reply && reply.mate != null && reply.mate > 0) {
    parts.push({ k: 'allowsMate', a: { n: String(reply.mate), line: sanLine(next, reply.pv, reply.mate * 2 - 1).join(' ') } });
    motifs.push('mate');
  } else if (reply) {
    const r1 = parseUciMove(next, reply.pv[0]);
    if (r1) {
      const replySan = sanOf(next, reply.pv[0]);
      const afterReply = after(next, r1);
      const capturedRole = next.board.getColor(r1.to) === mover ? next.board.getRole(r1.to) : undefined;
      const fork = forkAt(afterReply, r1.to);
      const pin = pinCreatedBy(afterReply, r1.to);
      const disc = discoveredAttack(next, r1);
      if (capturedRole && staticExchange(next.board, r1.to, opposite(mover)) > 0) {
        parts.push({ k: 'hanging', a: { piece: capturedRole, square: makeSquare(r1.to), reply: replySan } });
        motifs.push('hanging');
      } else if (fork) {
        parts.push({ k: 'fork', a: { reply: replySan, piece1: fork.targets[0][1], piece2: fork.targets[1][1] } });
        motifs.push('fork');
      } else if (pin) {
        parts.push({ k: 'pin', a: { reply: replySan, piece: pin.pinnedRole, square: makeSquare(pin.pinned), behind: pin.behindRole } });
        motifs.push('pin');
      } else if (disc) {
        parts.push({ k: 'discovered', a: { reply: replySan, piece: disc[1] } });
        motifs.push('discovered');
      } else {
        const lost = materialBalance(before.board, mover) - materialAfterLine(next, reply.pv, mover);
        if (lost >= 2) {
          parts.push({ k: 'losesMaterial', a: { n: String(lost), line: sanLine(next, reply.pv, 4).join(' ') } });
          motifs.push('material');
        }
      }
    }
  }

  // 2. Qué era mejor.
  if (best && bestSan) {
    const b = parseUciMove(before, best.pv[0]);
    if (best.mate != null && best.mate > 0) {
      parts.push({ k: 'missedMate', a: { n: String(best.mate), best: bestSan } });
      motifs.push('missedMate');
    } else if (b) {
      const afterBest = after(before, b);
      const captured = before.board.getColor(b.to) === opposite(mover) ? before.board.getRole(b.to) : undefined;
      const fork = forkAt(afterBest, b.to);
      const pin = pinCreatedBy(afterBest, b.to);
      const disc = discoveredAttack(before, b);
      if (captured && staticExchange(before.board, b.to, mover) > 0) parts.push({ k: 'bestWins', a: { best: bestSan, piece: captured } });
      else if (fork) parts.push({ k: 'bestFork', a: { best: bestSan, piece1: fork.targets[0][1], piece2: fork.targets[1][1] } });
      else if (pin) parts.push({ k: 'bestPin', a: { best: bestSan, piece: pin.pinnedRole } });
      else if (disc) parts.push({ k: 'bestDiscovered', a: { best: bestSan, piece: disc[1] } });
      else if (afterBest.isCheck()) parts.push({ k: 'bestCheck', a: { best: bestSan } });
      else if (bestSan.startsWith('O-O')) parts.push({ k: 'bestCastle', a: { best: bestSan } });
      else parts.push({ k: 'bestGeneric', a: { best: bestSan } });
    }
  }

  if (!motifs.length || motifs.every((m) => m === 'missedMate')) {
    parts.splice(cls === 'miss' ? 1 : 0, 0, { k: 'evalDrop', a: { before: pawnsFromWin(winBefore), after: pawnsFromWin(winAfter) } });
  }
  return [parts, motifs];
}

/** Recomendaciones según los fallos del usuario (o de ambos si no se sabe). */
export function recommendationsFor(moves: MoveReport[], userSide: Color | null, opening: OpeningResult): ExplPart[] {
  const mine = moves.filter((m) => (!userSide || sideOf(m) === userSide) && isBad(m.cls));
  const count = (f: (m: MoveReport) => boolean) => mine.filter(f).length;
  const family = opening.name ? familyOf({ eco: opening.eco ?? '', name: opening.name }) : '';
  const scored: [number, ExplPart][] = [
    [count((m) => m.mo.includes('hanging')) * 3, { k: 'recHanging' }],
    [count((m) => m.mo.includes('fork')) * 3, { k: 'recFork' }],
    [count((m) => m.mo.includes('pin') || m.mo.includes('discovered')) * 3, { k: 'recPin' }],
    [count((m) => m.mo.includes('mate') || m.mo.includes('missedMate')) * 3, { k: 'recMate' }],
    [count((m) => m.ph === 'opening') * 2, { k: 'recOpening', a: { opening: family } }],
    [count((m) => m.ph === 'endgame') * 2, { k: 'recEndgame' }],
    [count((m) => m.cls === 'miss') * 2, { k: 'recMiss' }],
  ];
  scored.sort((a, b) => b[0] - a[0]);
  const out = scored.slice(0, 3).filter(([s]) => s >= 2).map(([, p]) => p);
  return out.length ? out : [{ k: 'recKeepGoing' }];
}
