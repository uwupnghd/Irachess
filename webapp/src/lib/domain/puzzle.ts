import { after, parseUciMove, positionFromFen, standardUci, type Color, type NormalMove, type Position } from '../chess/util';

export interface Puzzle {
  id: string;
  fen: string;
  /** Lichess: la 1.ª jugada es del rival. Propios (`own`): la 1.ª es la solución. */
  moves: string[];
  rating: number;
  themes: string[];
  source: 'base' | 'pack' | 'own' | 'endgame';
  packId?: string | null;
  gameId?: string | null;
  ply?: number | null;
  /** Propios: jugada hecha, mejor, alternativas aceptadas y explicación. */
  note?: { played?: string; best?: string; accept?: string[]; expl?: { k: string; a?: Record<string, string> }[] } | null;
}

export function puzzleFromCsv(line: string, source: Puzzle['source'], packId?: string): Puzzle {
  const c = line.split(',');
  return {
    id: c[0], fen: c[1], moves: c[2].split(' '), rating: Number(c[3]),
    themes: (c[5] ?? '').split(' ').filter(Boolean), source, packId: packId ?? null,
  };
}

export type PuzzleStep = 'correct' | 'wrong' | 'solved';

/** Estado de un problema en curso (lógica pura). */
export class PuzzleRun {
  position: Position;
  userSide: Color;
  lastMove: NormalMove | null = null;
  mistakes = 0;
  done = false;
  private i = 0;

  constructor(public puzzle: Puzzle) {
    this.position = positionFromFen(puzzle.fen);
    if (puzzle.source !== 'own') {
      const pre = parseUciMove(this.position, puzzle.moves[0])!;
      this.position = after(this.position, pre);
      this.lastMove = pre;
      this.i = 1;
    }
    this.userSide = this.position.turn;
  }

  get expectedUci() { return this.puzzle.moves[this.i]; }
  get expectedMove() { return this.done ? null : parseUciMove(this.position, this.expectedUci); }
  get progress() { return this.i; }

  /** Juega la jugada del usuario; si es correcta, responde el rival. */
  play(move: NormalMove): [PuzzleStep, NormalMove | null] {
    if (this.done) return ['solved', null];
    const uci = standardUci(this.position, move);
    const next = after(this.position, move);
    const last = this.i === this.puzzle.moves.length - 1;
    const ok = uci === this.expectedUci || next.isCheckmate() || (last && (this.puzzle.note?.accept ?? []).includes(uci));
    if (!ok) { this.mistakes++; return ['wrong', null]; }
    this.position = next;
    this.lastMove = move;
    this.i++;
    if (this.i >= this.puzzle.moves.length || next.isCheckmate()) { this.done = true; return ['solved', null]; }
    const reply = parseUciMove(this.position, this.puzzle.moves[this.i])!;
    this.position = after(this.position, reply);
    this.lastMove = reply;
    this.i++;
    if (this.i >= this.puzzle.moves.length) { this.done = true; return ['solved', reply]; }
    return ['correct', reply];
  }
}

// ---- Glicko-2 ----
export interface Rating { rating: number; rd: number; vol: number }
export const INITIAL_RD = 350, INITIAL_VOL = 0.06, PUZZLE_RD = 80;
const SCALE = 173.7178, TAU = 0.75, MIN_RD = 60, MAX_RD = 350;
const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));

/** Glickman 2012, un periodo. score: 1 resuelto, 0 fallado. */
export function glickoUpdate(p: Rating, oppRating: number, oppRd: number, score: number): Rating {
  const mu = (p.rating - 1500) / SCALE, phi = p.rd / SCALE;
  const muJ = (oppRating - 1500) / SCALE, phiJ = oppRd / SCALE;
  const gj = g(phiJ);
  const e = 1 / (1 + Math.exp(-gj * (mu - muJ)));
  const v = 1 / (gj * gj * e * (1 - e));
  const delta = v * gj * (score - e);
  const a = Math.log(p.vol * p.vol);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * (phi * phi + v + ex) ** 2) - (x - a) / (TAU * TAU);
  };
  let A = a, B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else { let k = 1; while (f(a - k * TAU) < 0) k++; B = a - k * TAU; }
  let fA = f(A), fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA), fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C; fB = fC;
  }
  const vol = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + vol * vol);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * gj * (score - e);
  return {
    rating: Math.max(100, Math.min(3500, newMu * SCALE + 1500)),
    rd: Math.max(MIN_RD, Math.min(MAX_RD, newPhi * SCALE)),
    vol,
  };
}

export type PlayerLevel = 'beginner' | 'novice' | 'intermediate' | 'advanced';
export const initialRatingFor = (l: PlayerLevel) => ({ beginner: 600, novice: 1000, intermediate: 1400, advanced: 1800 })[l];

/** Temas que se ofrecen para entrenar (nombres de Lichess). */
export const PUZZLE_THEMES = ['mateIn1', 'mateIn2', 'mateIn3', 'fork', 'pin', 'skewer', 'discoveredAttack', 'hangingPiece', 'sacrifice', 'backRankMate', 'trappedPiece', 'doubleCheck', 'promotion', 'endgame'];
