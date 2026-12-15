import { makeSan } from 'chessops/san';
import { after, epdOf, initialPosition, parseUciMove, type NormalMove, type Position } from '../chess/util';

export interface OpeningName { eco: string; name: string }
export const familyOf = (o: OpeningName) => o.name.split(':')[0];

export interface OpeningResult {
  eco?: string | null;
  name?: string | null;
  /** Media jugada (índice 0) tras la cual se alcanzó la posición con nombre. */
  namedAt?: number | null;
  /** Media jugada con la que se salió de la teoría; null si nunca. */
  exit?: number | null;
  /** Jugadas de libro (SAN) que había en la posición de exit. */
  book: string[];
}

const INITIAL_EPD = epdOf(initialPosition());

/** Libro ECO (dataset CC0 lichess-org/chess-openings) desde openings.tsv. */
export class OpeningBook {
  private constructor(private named: Map<string, OpeningName>, private book: Map<string, number>) {}

  get size() { return this.named.size; }

  static parse(tsv: string): OpeningBook {
    const named = new Map<string, OpeningName>();
    // EPD → nº de aperturas del libro que pasan por ella (sirve para ordenar por popularidad).
    const book = new Map<string, number>();
    for (const line of tsv.split(/\r?\n/)) {
      const cols = line.split('\t');
      if (cols.length < 3) continue;
      let pos = initialPosition();
      for (const uci of cols[2].split(' ')) {
        pos = after(pos, parseUciMove(pos, uci)!);
        book.set(epdOf(pos), (book.get(epdOf(pos)) ?? 0) + 1);
      }
      const epd = epdOf(pos);
      if (!named.has(epd)) named.set(epd, { eco: cols[0], name: cols[1] });
    }
    return new OpeningBook(named, book);
  }

  inBook(epd: string) { return this.book.has(epd); }
  nameOf(epd: string) { return this.named.get(epd) ?? null; }

  /** [positions] = posición inicial + posición tras cada media jugada. */
  identify(positions: Position[]): OpeningResult {
    if (!positions.length || epdOf(positions[0]) !== INITIAL_EPD) return { book: [] };
    let opening: OpeningName | null = null;
    let namedAt: number | null = null, exit: number | null = null;
    for (let ply = 0; ply + 1 < positions.length; ply++) {
      const epd = epdOf(positions[ply + 1]);
      const name = this.named.get(epd);
      if (name) { opening = name; namedAt = ply; }
      if (exit === null && !this.book.has(epd)) exit = ply;
    }
    return {
      eco: opening?.eco ?? null,
      name: opening?.name ?? null,
      namedAt,
      exit,
      book: exit === null ? [] : this.bookMovesFrom(positions[exit]),
    };
  }

  /** Jugadas legales desde [pos] que siguen en el libro, de la más a la menos transitada. */
  bookMovesFrom(pos: Position): string[] {
    const out: [string, number][] = [];
    for (const [from, dests] of pos.allDests()) {
      for (const to of dests) {
        const move: NormalMove = { from, to };
        const role = pos.board.getRole(from);
        if (role === 'pawn' && (to >> 3 === 0 || to >> 3 === 7)) move.promotion = 'queen';
        const n = this.book.get(epdOf(after(pos, move)));
        if (n) out.push([makeSan(pos, move), n]);
      }
    }
    return out.sort((a, b) => b[1] - a[1]).map(([san]) => san);
  }
}
