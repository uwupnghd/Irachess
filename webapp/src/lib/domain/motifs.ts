import { attacks, between, ray } from 'chessops/attacks';
import type { Board } from 'chessops/board';
import type { SquareSet } from 'chessops/squareSet';
import {
  after,
  materialBalance,
  opposite,
  parseUciMove,
  roleValue,
  staticExchange,
  type Color,
  type NormalMove,
  type Position,
  type Role,
  type Square,
} from '../chess/util';

export type Target = [Square, Role];
export interface Fork { square: Square; role: Role; targets: Target[] }
export interface Pin { pinner: Square; pinned: Square; pinnedRole: Role; behindRole: Role }

const attacksOf = (board: Board, sq: Square, occ: SquareSet) => attacks(board.get(sq)!, sq, occ);
const sliders = (board: Board) => board.bishop.union(board.rook).union(board.queen);

/** Horquilla: la pieza en [square] ataca 2+ piezas valiosas o indefensas y
 * el rival no puede capturarla con ganancia. */
export function forkAt(pos: Position, square: Square): Fork | null {
  const board = pos.board;
  const piece = board.get(square);
  if (!piece) return null;
  const enemy = opposite(piece.color);
  if (staticExchange(board, square, enemy) > 0) return null;
  const myValue = roleValue[piece.role];
  const targets: Target[] = [];
  for (const t of attacksOf(board, square, board.occupied).intersect(board[enemy])) {
    const role = board.getRole(t)!;
    const valuable = role === 'king' || roleValue[role] > myValue;
    if (valuable || staticExchange(board, t, piece.color) > 0) targets.push([t, role]);
  }
  if (targets.length < 2) return null;
  targets.sort((a, b) => roleValue[b[1]] - roleValue[a[1]]);
  return { square, role: piece.role, targets };
}

/** Clavadas contra [victim]: pieza suya atacada por un alfil, torre o dama
 * con el rey o algo más valioso detrás. */
export function pinsAgainst(board: Board, victim: Color): Pin[] {
  const out: Pin[] = [];
  const occ = board.occupied;
  for (const s of board[opposite(victim)].intersect(sliders(board))) {
    const seen = attacksOf(board, s, occ);
    for (const x of seen.intersect(board[victim])) {
      const behind = attacksOf(board, s, occ.without(x)).diff(seen).intersect(board[victim]);
      for (const y of behind) {
        if (!ray(s, x).has(y)) continue;
        const xr = board.getRole(x)!, yr = board.getRole(y)!;
        if (xr !== 'king' && (yr === 'king' || roleValue[yr] > roleValue[xr])) {
          out.push({ pinner: s, pinned: x, pinnedRole: xr, behindRole: yr });
        }
      }
    }
  }
  return out;
}

/** Ataque descubierto: tras [move], otra pieza del mismo bando ataca al rey o a
 * una pieza >= alfil por la línea abierta. Devuelve la más valiosa. */
export function discoveredAttack(before: Position, move: NormalMove): Target | null {
  const side = before.turn;
  const next = after(before, move);
  const board = next.board;
  let best: Target | null = null;
  for (const s of board[side].intersect(sliders(board)).without(move.to)) {
    const now = attacksOf(board, s, board.occupied);
    const then = attacksOf(before.board, s, before.board.occupied);
    for (const t of now.diff(then).intersect(board[opposite(side)])) {
      const role = board.getRole(t)!;
      if (!between(s, t).has(move.from)) continue;
      if (role !== 'king' && roleValue[role] < 3) continue;
      if (!best || roleValue[role] > roleValue[best[1]]) best = [t, role];
    }
  }
  return best;
}

/** Clavada creada por la pieza que acaba de llegar a [movedTo]. */
export function pinCreatedBy(pos: Position, movedTo: Square): Pin | null {
  const side = pos.board.getColor(movedTo);
  if (!side) return null;
  return pinsAgainst(pos.board, opposite(side)).find((p) => p.pinner === movedTo) ?? null;
}

/** Balance material para [side] tras seguir [pv] [plies] medias jugadas. */
export function materialAfterLine(pos: Position, pv: string[], side: Color, plies = 6): number {
  let p = pos;
  for (const uci of pv.slice(0, plies)) {
    const m = parseUciMove(p, uci);
    if (!m) break;
    p = after(p, m);
  }
  return materialBalance(p.board, side);
}
