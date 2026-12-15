import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { parseFen, makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { parseUci, makeUci, makeSquare, parseSquare, squareFile, squareRank } from 'chessops/util';
import { SquareSet } from 'chessops/squareSet';
import { attacks } from 'chessops/attacks';
import type { Board } from 'chessops/board';
import type { Color, NormalMove, Role, Square } from 'chessops/types';

export { makeSquare, parseSquare, makeUci, squareFile, squareRank };
export type { Position, NormalMove, Role, Square, Color };

/** Valor material clásico. El rey vale mucho para que el intercambio estático
 * nunca "gane" capturando con el rey una casilla defendida. */
export const roleValue: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };

export const opposite = (c: Color): Color => (c === 'white' ? 'black' : 'white');

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function positionFromFen(fen: string): Position {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

export const initialPosition = (): Position => Chess.default();

export const fenOf = (pos: Position): string => makeFen(pos.toSetup());

/** FEN sin contadores de jugadas: identifica la posición (aperturas, caché). */
export const epdOf = (pos: Position): string => fenOf(pos).split(' ').slice(0, 4).join(' ');

/** Copia de [pos] tras jugar [move] (chessops muta en sitio). */
export function after(pos: Position, move: NormalMove): Position {
  const p = pos.clone();
  p.play(move);
  return p;
}

/** Movimiento legal a partir de UCI estándar (enroque e1g1), o null. */
export function parseUciMove(pos: Position, uci: string): NormalMove | null {
  if (uci.length < 4 || uci.length > 5) return null;
  const raw = parseUci(uci);
  if (!raw || !('from' in raw)) return null;
  const move = normalizeMove(pos, raw) as NormalMove;
  return pos.isLegal(move) ? move : null;
}

/** UCI estándar (el enroque como e1g1). */
export function standardUci(pos: Position, move: NormalMove): string {
  const piece = pos.board.get(move.from);
  if (piece?.role === 'king' && pos.board.get(move.to)?.color === piece.color) {
    const file = move.to > move.from ? 6 : 2;
    return makeSquare(move.from) + makeSquare(file | (squareRank(move.from) << 3));
  }
  return makeUci(move);
}

export function sanOf(pos: Position, uci: string): string {
  const m = parseUciMove(pos, uci);
  return m ? makeSan(pos, m) : uci;
}

export function sanLine(pos: Position, ucis: string[], max = 99): string[] {
  const out: string[] = [];
  let p = pos;
  for (const uci of ucis.slice(0, max)) {
    const m = parseUciMove(p, uci);
    if (!m) break;
    out.push(makeSan(p, m));
    p = after(p, m);
  }
  return out;
}

export function parseSanMove(pos: Position, san: string): NormalMove | null {
  const m = parseSan(pos, san);
  return m && 'from' in m ? m : null;
}

export const legalMoveCount = (pos: Position): number => {
  let n = 0;
  for (const d of pos.allDests().values()) n += d.size();
  return n;
};

export const isGameOver = (pos: Position): boolean => pos.isEnd();

export function materialOf(board: Board, side: Color): number {
  let total = 0;
  for (const role of ['pawn', 'knight', 'bishop', 'rook', 'queen'] as const) {
    total += board.pieces(side, role).size() * roleValue[role];
  }
  return total;
}

export const materialBalance = (board: Board, side: Color): number =>
  materialOf(board, side) - materialOf(board, opposite(side));

/** Atacantes de [side] sobre [square] con la ocupación dada. */
export function attackersOf(board: Board, square: Square, side: Color, occupied: SquareSet): SquareSet {
  let out = SquareSet.empty();
  for (const sq of board[side].intersect(occupied)) {
    const piece = board.get(sq)!;
    if (attacks(piece, sq, occupied).has(square)) out = out.with(sq);
  }
  return out;
}

function leastValuable(board: Board, set: SquareSet): Square | undefined {
  for (const role of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'] as const) {
    const s = set.intersect(board[role]);
    if (s.nonEmpty()) return s.first();
  }
  return undefined;
}

/** Intercambio estático: material que gana [side] si empieza a capturar en
 * [square] y ambos siguen capturando mientras les convenga. */
export function staticExchange(board: Board, square: Square, side: Color): number {
  const target = board.get(square);
  if (!target || target.color === side) return 0;
  let occupied = board.occupied;
  const gains = [roleValue[target.role]];
  let mover = side;
  let attacker = leastValuable(board, attackersOf(board, square, mover, occupied));
  while (attacker !== undefined) {
    gains.push(roleValue[board.getRole(attacker)!] - gains[gains.length - 1]);
    occupied = occupied.without(attacker);
    mover = opposite(mover);
    attacker = leastValuable(board, attackersOf(board, square, mover, occupied));
  }
  for (let i = gains.length - 2; i > 0; i--) gains[i - 1] = -Math.max(-gains[i - 1], gains[i]);
  return gains.length === 1 ? 0 : gains[0];
}

/** Piezas de [side] (sin rey) que el rival gana capturando ya. */
export function hangingPieces(board: Board, side: Color): [Square, Role, number][] {
  const out: [Square, Role, number][] = [];
  for (const sq of board[side].diff(board.king)) {
    const gain = staticExchange(board, sq, opposite(side));
    if (gain > 0) out.push([sq, board.getRole(sq)!, gain]);
  }
  return out.sort((a, b) => b[2] - a[2]);
}

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

/** Apertura: en libro o antes de la jugada 10. Final: <= 6 piezas. */
export function phaseOf(board: Board, ply: number, inBook: boolean): GamePhase {
  const pieces = board.knight.union(board.bishop).union(board.rook).union(board.queen).size();
  if (pieces <= 6) return 'endgame';
  if (inBook || ply < 20) return 'opening';
  return 'middlegame';
}

export const turnOfFen = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');
export const moveNumberOfFen = (fen: string): number => Number(fen.split(' ')[5] ?? 1);
