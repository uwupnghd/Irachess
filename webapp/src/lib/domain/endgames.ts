import type { Color } from '../chess/util';
import type { LiveGame } from './live';

export type EndgameGoal = 'mate' | 'promote' | 'draw';

export interface Endgame {
  id: string;
  group: 'mates' | 'pawns' | 'rooks' | 'defense';
  fen: string;
  goal: EndgameGoal;
  /** Jugadas tuyas permitidas (mate/coronar) o que debes aguantar (tablas). */
  limit: number;
  stars: 1 | 2 | 3;
}

/** Posiciones teóricas comprobadas con Stockfish (ganadas o tablas según el objetivo). */
export const ENDGAMES: Endgame[] = [
  { id: 'kq', group: 'mates', fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1', goal: 'mate', limit: 20, stars: 1 },
  { id: 'kr', group: 'mates', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'mate', limit: 30, stars: 1 },
  { id: 'kbb', group: 'mates', fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', goal: 'mate', limit: 35, stars: 2 },
  { id: 'kbn', group: 'mates', fen: '8/8/8/4k3/8/8/8/1N2KB2 w - - 0 1', goal: 'mate', limit: 50, stars: 3 },
  { id: 'kp6', group: 'pawns', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', goal: 'promote', limit: 12, stars: 1 },
  { id: 'square', group: 'pawns', fen: '8/8/8/8/1p6/8/8/5K1k w - - 0 1', goal: 'draw', limit: 10, stars: 1 },
  { id: 'qvp', group: 'pawns', fen: '8/8/8/8/8/8/1pk5/6KQ w - - 0 1', goal: 'mate', limit: 30, stars: 2 },
  { id: 'lucena', group: 'rooks', fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', goal: 'promote', limit: 15, stars: 2 },
  { id: 'rook7', group: 'rooks', fen: '8/8/8/8/8/2k5/1p6/1K4R1 w - - 0 1', goal: 'mate', limit: 35, stars: 2 },
  { id: 'kpdef1', group: 'defense', fen: '4k3/8/8/4P3/4K3/8/8/8 b - - 0 1', goal: 'draw', limit: 20, stars: 1 },
  { id: 'kpdef2', group: 'defense', fen: '8/4k3/8/8/4P3/4K3/8/8 b - - 0 1', goal: 'draw', limit: 25, stars: 2 },
  { id: 'philidor', group: 'defense', fen: '4k3/8/r7/4PK2/8/8/8/1R6 b - - 0 1', goal: 'draw', limit: 25, stars: 3 },
];

export type EndgameState = 'playing' | 'won' | 'lost';

/** Estado del ejercicio tras la última jugada (lógica pura; el chequeo de tablas al límite lo hace el motor). */
export function endgameState(eg: Endgame, game: LiveGame, user: Color): EndgameState {
  const byUser = (i: number) => (i % 2 === 0) === (game.positions[0].turn === user);
  if (game.end === 'checkmate') return game.position.turn === user ? 'lost' : 'won';
  if (game.end) return eg.goal === 'draw' ? 'won' : 'lost';
  if (game.sans.some((s, i) => !byUser(i) && s.includes('='))) return 'lost';
  if (eg.goal === 'promote') {
    // Ganas si coronas y la respuesta del rival no captura la pieza nueva.
    for (let i = 0; i + 1 < game.sans.length; i++) {
      if (byUser(i) && game.sans[i].includes('=')) return game.ucis[i + 1].slice(2, 4) === game.ucis[i].slice(2, 4) ? 'lost' : 'won';
    }
    // Sin peones y sin coronación pendiente de respuesta: ya no se puede coronar.
    if (!game.position.board.pieces(user, 'pawn').nonEmpty() && !game.sans.at(-1)?.includes('=')) return 'lost';
  }
  const userMoves = game.sans.filter((_, i) => byUser(i)).length;
  if (userMoves >= eg.limit && game.position.turn === user) return eg.goal === 'draw' ? 'won' : 'lost';
  return 'playing';
}
