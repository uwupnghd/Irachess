import { makeSan } from 'chessops/san';
import { after, epdOf, initialPosition, standardUci, type Color, type NormalMove, type Position } from '../chess/util';

export type GameEnd = 'checkmate' | 'stalemate' | 'repetition' | 'fiftyMoves' | 'material' | 'resigned';

/** Partida en curso con todas las reglas de final (lógica pura). */
export class LiveGame {
  positions: Position[];
  sans: string[] = [];
  ucis: string[] = [];
  end: GameEnd | null = null;
  resignedBy: Color | null = null;

  constructor(start?: Position) { this.positions = [start ?? initialPosition()]; }

  get position() { return this.positions[this.positions.length - 1]; }

  play(move: NormalMove) {
    const pos = this.position;
    this.sans.push(makeSan(pos, move));
    this.ucis.push(standardUci(pos, move));
    this.positions.push(after(pos, move));
    this.end = this.detectEnd();
  }

  undo(plies = 1) {
    for (let i = 0; i < plies && this.sans.length; i++) { this.sans.pop(); this.ucis.pop(); this.positions.pop(); }
    this.end = null; this.resignedBy = null;
  }

  resign(side: Color) { this.end = 'resigned'; this.resignedBy = side; }

  private detectEnd(): GameEnd | null {
    const p = this.position;
    if (p.isCheckmate()) return 'checkmate';
    if (p.isStalemate()) return 'stalemate';
    if (p.isInsufficientMaterial()) return 'material';
    if (p.halfmoves >= 100) return 'fiftyMoves';
    const epd = epdOf(p);
    if (this.positions.filter((x) => epdOf(x) === epd).length >= 3) return 'repetition';
    return null;
  }

  get result(): string {
    switch (this.end) {
      case null: return '*';
      case 'checkmate': return this.position.turn === 'white' ? '0-1' : '1-0';
      case 'resigned': return this.resignedBy === 'white' ? '0-1' : '1-0';
      default: return '1/2-1/2';
    }
  }
}
