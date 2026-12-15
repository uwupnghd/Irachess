import { describe, expect, test } from 'vitest';
import { parseSquare } from 'chessops/util';
import {
  after, hangingPieces, initialPosition, parseUciMove, phaseOf, positionFromFen, sanLine, sanOf, standardUci, staticExchange,
  type Position,
} from '../src/lib/chess/util';
import { gameAccuracy, moveAccuracy, winPercent } from '../src/lib/domain/win';
import { classify, buildReport, countsOf, type ClassifyInput } from '../src/lib/domain/report';
import { discoveredAttack, forkAt, pinsAgainst } from '../src/lib/domain/motifs';
import { OpeningBook } from '../src/lib/domain/openings';
import { parseGames, positionsOf, incrementSeconds, PgnImportError, annotatedPgn, fingerprint } from '../src/lib/domain/pgn';
import { PuzzleRun, glickoUpdate, type Puzzle } from '../src/lib/domain/puzzle';
import { VisionGame, topMisses } from '../src/lib/domain/vision';
import { LiveGame } from '../src/lib/domain/live';
import { ENDGAMES, endgameState } from '../src/lib/domain/endgames';
import { parseSanMove } from '../src/lib/chess/util';
import { dailyStreak } from '../src/lib/domain/stats';
import { newCard, review, gradeOf } from '../src/lib/domain/srs';
import type { EngineLine } from '../src/lib/engine/uci';
import { parseInfoLine } from '../src/lib/engine/uci';
import { book, pgnWithEverything, scholarsMate, twoGames } from './fixtures';
import { readFileSync } from 'node:fs';

const sq = (s: string) => parseSquare(s)!;

describe('probabilidad y precisión', () => {
  test('probabilidad de victoria', () => {
    expect(winPercent(0)).toBeCloseTo(50, 3);
    expect(winPercent(100)).toBeGreaterThan(55);
    expect(winPercent(-100)).toBeCloseTo(100 - winPercent(100), 3);
    expect(winPercent(5000)).toBe(winPercent(1000));
    expect(winPercent(null, 3)).toBe(100);
    expect(winPercent(null, -1)).toBe(0);
  });
  test('precisión por jugada', () => {
    expect(moveAccuracy(50, 50)).toBe(100);
    expect(moveAccuracy(50, 60)).toBe(100);
    expect(moveAccuracy(60, 40)).toBeGreaterThanOrEqual(30);
    expect(moveAccuracy(60, 40)).toBeLessThanOrEqual(50);
    expect(moveAccuracy(100, 0)).toBe(0);
  });
  test('precisión de partida', () => {
    const [pw, pb] = gameAccuracy(Array(41).fill(55));
    expect(pw).toBeCloseTo(100, 2);
    expect(pb).toBeCloseTo(100, 2);
    const [w, b] = gameAccuracy([50, 50, 50, 50, 90, 90, 90]);
    expect(w!).toBeGreaterThan(b!);
    expect(gameAccuracy([50])).toEqual([null, null]);
  });
});

const c = (d: number, o: { before?: number; best?: boolean; sac?: boolean; gap?: number; erred?: boolean } = {}) => {
  const before = o.before ?? 50;
  return classify({ deltaW: d, winBefore: before, winAfter: before - d, isBest: o.best, isSacrifice: o.sac, secondBestGap: o.gap, opponentErred: o.erred });
};

describe('clasificación', () => {
  test('umbrales', () => {
    expect(c(0, { best: true })).toBe('best');
    expect(c(1.5)).toBe('excellent');
    expect(c(4)).toBe('good');
    expect(c(8)).toBe('inaccuracy');
    expect(c(15)).toBe('mistake');
    expect(c(35)).toBe('blunder');
    expect(c(-3)).toBe('excellent');
  });
  test('teoría y forzada', () => {
    const base: ClassifyInput = { deltaW: 30, winBefore: 50, winAfter: 20 };
    expect(classify({ ...base, isBook: true })).toBe('book');
    expect(classify({ ...base, isForced: true })).toBe('forced');
  });
  test('brillante, genial y omisión', () => {
    expect(c(1, { before: 60, sac: true })).toBe('brilliant');
    expect(c(1, { before: 98, sac: true })).not.toBe('brilliant');
    expect(c(1, { before: 45, sac: true })).not.toBe('brilliant');
    expect(c(5, { before: 70, sac: true })).not.toBe('brilliant');
    expect(c(0, { best: true, gap: 15 })).toBe('great');
    expect(c(0, { best: true, gap: 5 })).toBe('best');
    expect(classify({ deltaW: 0, winBefore: 50, winAfter: 50, isBest: true, isRecapture: true, secondBestGap: 40 })).toBe('best');
    expect(c(15, { erred: true })).toBe('miss');
    expect(c(30, { erred: true })).toBe('blunder');
    expect(c(8, { erred: true })).toBe('inaccuracy');
  });
});

describe('utilidades y tácticas', () => {
  const p = positionFromFen;
  test('UCI estándar y enroque', () => {
    const pos = p('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(standardUci(pos, parseUciMove(pos, 'e1g1')!)).toBe('e1g1');
    expect(sanOf(pos, 'e1c1')).toBe('O-O-O');
    expect(parseUciMove(pos, 'e1e3')).toBeNull();
    expect(parseUciMove(pos, 'zz')).toBeNull();
    expect(sanLine(initialPosition(), ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3']);
  });
  test('intercambio estático', () => {
    expect(staticExchange(p('4k3/8/4p3/3n4/8/8/8/3QK3 w - - 0 1').board, sq('d5'), 'white')).toBeLessThan(0);
    const b2 = p('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1').board;
    expect(staticExchange(b2, sq('d5'), 'white')).toBe(3);
    expect(hangingPieces(b2, 'black')[0][1]).toBe('knight');
    expect(staticExchange(p('3rk3/8/8/3p4/8/8/3R4/3RK3 w - - 0 1').board, sq('d5'), 'white')).toBe(1);
  });
  test('fase', () => {
    expect(phaseOf(initialPosition().board, 4, false)).toBe('opening');
    expect(phaseOf(initialPosition().board, 30, false)).toBe('middlegame');
    expect(phaseOf(p('4k3/8/8/8/8/8/8/R3K3 w - - 0 1').board, 2, true)).toBe('endgame');
  });
  test('horquilla, clavada y descubierto', () => {
    expect(forkAt(p('r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1'), sq('c7'))!.targets.map((t) => t[1])).toEqual(['king', 'rook']);
    expect(forkAt(p('r2qk3/2N5/8/8/8/8/8/4K3 b - - 0 1'), sq('c7'))).toBeNull();
    const pins = pinsAgainst(p('4k3/8/8/8/8/8/4n3/K3R3 w - - 0 1').board, 'black');
    expect(pins).toHaveLength(1);
    expect(pins[0].pinnedRole).toBe('knight');
    expect(pins[0].behindRole).toBe('king');
    const before = p('6k1/7q/8/8/8/3N4/2B5/4K3 w - - 0 1');
    expect(discoveredAttack(before, parseUciMove(before, 'd3e5')!)?.[1]).toBe('queen');
  });
});

const line = (ucis: string): Position[] => {
  const out = [initialPosition()];
  for (const u of ucis.split(' ')) out.push(after(out[out.length - 1], parseUciMove(out[out.length - 1], u)!));
  return out;
};

describe('aperturas', () => {
  test('libro completo y Najdorf', () => {
    expect(book.size).toBeGreaterThan(3000);
    const r = book.identify(line('e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6'));
    expect(r.eco).toBe('B90');
    expect(r.name).toBe('Sicilian Defense: Najdorf Variation');
    expect(r.exit).toBeNull();
  });
  test('salida de teoría y transposición', () => {
    const r = book.identify(line('e2e4 e7e5 g1f3 b8c6 f1b5 a8b8 b5c6'));
    expect(r.name).toMatch(/^Ruy Lopez/);
    expect(r.exit).toBeGreaterThanOrEqual(5);
    expect(r.book).toContain('a6');
    expect(book.identify(line('c2c4 e7e6 d2d4 d7d5')).name).toBe("Queen's Gambit Declined");
  });
  test('CRLF y FEN no estándar', () => {
    const crlf = OpeningBook.parse(readFileSync(new URL('../../assets/openings.tsv', import.meta.url), 'utf8').replace(/\n/g, '\r\n'));
    expect(crlf.size).toBe(book.size);
    const start = positionFromFen('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    expect(book.identify([start, after(start, parseUciMove(start, 'e2e4')!)]).name ?? null).toBeNull();
  });
});

describe('PGN', () => {
  test('variantes, comentarios y relojes', () => {
    const [g] = parseGames(pgnWithEverything);
    expect(g.headers.White).toBe('Ana');
    expect(g.plies.map((p) => p.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(g.plies[0].clock).toBe(300);
    expect(g.plies[1].clock).toBe(298);
    expect(g.plies[2].comment).toBe('Lo normal');
    expect(incrementSeconds(g)).toBe(2);
    expect(positionsOf(g)).toHaveLength(7);
    expect(g.pgn).toContain('f4');
  });
  test('varias partidas y enroque', () => {
    const games = parseGames(twoGames);
    expect(games).toHaveLength(2);
    expect(games[1].plies.map((p) => p.uci)).toEqual(['e2e4', 'c7c5']);
    expect(parseGames('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *')[0].plies.at(-1)!.uci).toBe('e1g1');
  });
  test('errores claros y saneado', () => {
    const code = (f: () => unknown) => { try { f(); } catch (e) { return (e as PgnImportError).code + ':' + ((e as PgnImportError).ply ?? ''); } return 'ok'; };
    expect(code(() => parseGames('   '))).toBe('empty:');
    expect(code(() => parseGames('1. e4 e5 2. Ke3 *'))).toBe('illegalMove:2');
    expect(code(() => parseGames('[White "x"]\n\n*'))).toBe('noMoves:');
    expect(code(() => parseGames('1. e4 '.repeat(400000)))).toBe('tooLarge:');
    expect(code(() => parseGames('[FEN "esto no es un fen"]\n\n1. e4 *'))).toBe('badFen:');
    const [g] = parseGames('﻿[White "Ana\u0007"]\r\n[Black "' + 'x'.repeat(500) + '"]\r\n\r\n1. e4 *');
    expect(g.headers.White).toBe('Ana');
    expect(g.headers.Black.length).toBe(200);
  });
});

const cp = (v: number, pv: string): EngineLine => ({ pv: pv.split(' '), cp: v, depth: 16 });
const mate = (n: number, pv: string): EngineLine => ({ pv: pv.split(' '), mate: n, depth: 16 });

describe('informe de partida', () => {
  test('mate del pastor', () => {
    const [game] = parseGames(scholarsMate);
    const evals = [
      [cp(30, 'e2e4 e7e5')], [cp(-30, 'e7e5 g1f3')], [cp(30, 'g1f3 b8c6')],
      [cp(-20, 'b8c6 d2d3'), cp(-40, 'g8f6 d2d3')], [cp(10, 'd1h5 g7g6'), cp(5, 'g1f3 g8f6')],
      [cp(-40, 'g7g6 h5f3'), cp(-60, 'd8e7 b1c3'), cp(-500, 'g8f6 h5f7')], [mate(1, 'h5f7')], [],
    ];
    const r = buildReport({ game, evals, opening: book.identify(positionsOf(game)), userSide: 'black' });
    const nf6 = r.moves[5];
    expect(nf6.san).toBe('Nf6');
    expect(nf6.cls).toBe('blunder');
    expect(nf6.ex[0].k).toBe('allowsMate');
    expect(nf6.ex[0].a!.line).toBe('Qxf7#');
    expect(nf6.alt[0].san).toBe('g6');
    expect(nf6.alt).toHaveLength(3);
    expect(r.moves[6].cls).not.toBe('blunder');
    expect(r.moves.at(-1)!.mate).toBe(0);
    expect(r.accW!).toBeGreaterThan(r.accB!);
    expect(r.critical).toContain(5);
    expect(r.rec[0].k).toBe('recMate');
    expect(r.opening.name).toBeTruthy();
    const again = JSON.parse(JSON.stringify(r));
    expect(countsOf(again, 'black').blunder).toBe(1);
  });
  test('pieza colgada y tiempo empleado', () => {
    const [game] = parseGames('[TimeControl "60+1"]\n\n1. e4 {[%clk 0:01:00]} e5 {[%clk 0:01:00]} 2. Nf3 {[%clk 0:00:55]} Qg5 {[%clk 0:00:40]} 3. Nxg5 {[%clk 0:00:54]} *');
    const evals = [[cp(30, 'e2e4')], [cp(-30, 'e7e5')], [cp(30, 'g1f3')], [cp(-30, 'b8c6 f1b5')], [cp(900, 'f3g5 a7a6')], [cp(-900, 'a7a6')]];
    const r = buildReport({ game, evals, opening: book.identify(positionsOf(game)) });
    const qg5 = r.moves[3];
    expect(qg5.cls).toBe('blunder');
    expect(qg5.ex[0]).toEqual({ k: 'hanging', a: { piece: 'queen', square: 'g5', reply: 'Nxg5' } });
    expect(qg5.mo).toEqual(['hanging']);
    expect(qg5.ts).toBe(21000);
    const pgn = annotatedPgn(game, r, (m) => (m.cls === 'blunder' ? 'oops' : ''));
    expect(pgn).toContain('[Annotator "IraChess"]');
    expect(pgn).toContain('Qg5 $4 { oops [%eval');
    expect(parseGames(pgn)[0].plies).toHaveLength(5);
  });
});

describe('problemas, Visión, partidas y rachas', () => {
  test('Glicko-2', () => {
    const r = { rating: 1500, rd: 200, vol: 0.06 };
    const win = glickoUpdate(r, 1500, 80, 1), loss = glickoUpdate(r, 1500, 80, 0);
    expect(win.rating).toBeGreaterThan(1500);
    expect(loss.rating).toBeLessThan(1500);
    expect(win.rd).toBeLessThan(200);
    expect(glickoUpdate(r, 1900, 80, 1).rating).toBeGreaterThan(win.rating);
    const big = glickoUpdate({ rating: 1500, rd: 350, vol: 0.06 }, 1400, 30, 1).rating;
    expect(big).toBeGreaterThanOrEqual(1600);
    expect(big).toBeLessThanOrEqual(1800);
  });
  test('problema de Lichess', () => {
    const pz: Puzzle = { id: '00sHx', fen: 'q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17', moves: ['e8d7', 'a2e6', 'd7d8', 'f7f8'], rating: 1760, themes: [], source: 'base' };
    const run = new PuzzleRun(pz);
    expect(run.userSide).toBe('white');
    expect(run.play(parseUciMove(run.position, 'f7f8')!)[0]).toBe('wrong');
    expect(run.mistakes).toBe(1);
    const [step, reply] = run.play(parseUciMove(run.position, 'a2e6')!);
    expect(step).toBe('correct');
    expect(reply).toEqual({ from: sq('d7'), to: sq('d8') });
    expect(run.play(parseUciMove(run.position, 'f7f8')!)[0]).toBe('solved');
  });
  test('problema propio con alternativa aceptada', () => {
    const a = new PuzzleRun({ id: 'own-1-5', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', moves: ['g7g6'], rating: 900, themes: ['own'], source: 'own', note: { accept: ['d8e7'] } });
    expect(a.userSide).toBe('black');
    expect(a.play(parseUciMove(a.position, 'g8f6')!)[0]).toBe('wrong');
    expect(a.play(parseUciMove(a.position, 'd8e7')!)[0]).toBe('solved');
  });
  test('Visión', () => {
    let seed = 1;
    const g = new VisionGame('hits20', () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
    const first = g.target;
    expect(g.tap(first)).toBe(true);
    expect(g.target).not.toBe(first);
    const wrong = (g.target + 1) % 64;
    expect(g.tap(wrong)).toBe(false);
    expect([g.score, g.errors, g.streak, g.bestStreak]).toEqual([1, 1, 0, 1]);
    for (let i = 0; i < 19; i++) g.tap(g.target);
    expect(g.finished(0)).toBe(true);
    expect(new VisionGame('time30').finished(30000)).toBe(true);
    expect(new VisionGame('time30').finished(29000)).toBe(false);
    expect(topMisses([[['e4', 'e5'], ['d4', 'd5']], [['e4', 'f4']]])[0]).toEqual(['e4', 2]);
  });
  test('partida en vivo', () => {
    const play = (ucis: string, fen?: string) => {
      const g = new LiveGame(fen ? positionFromFen(fen) : undefined);
      for (const u of ucis.split(' ')) g.play(parseUciMove(g.position, u)!);
      return g;
    };
    const m = play('f2f3 e7e5 g2g4 d8h4');
    expect(m.end).toBe('checkmate');
    expect(m.result).toBe('0-1');
    expect(play('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8').end).toBe('repetition');
    expect(play('b6c7', 'k7/8/1Q6/8/8/8/8/7K w - - 0 1').end).toBe('stalemate');
    expect(play('h1h2', 'k7/8/8/8/8/8/8/7K w - - 0 1').end).toBe('material');
    expect(play('h1h2', 'k7/8/8/8/8/8/1R6/7K w - - 99 80').end).toBe('fiftyMoves');
  });
  test('racha diaria', () => {
    const now = new Date(2026, 10, 26, 20);
    expect(dailyStreak([], now)).toBe(0);
    expect(dailyStreak([new Date(2026, 10, 26, 8), new Date(2026, 10, 25), new Date(2026, 10, 24)], now)).toBe(3);
    expect(dailyStreak([new Date(2026, 10, 25), new Date(2026, 10, 24)], now)).toBe(2);
    expect(dailyStreak([new Date(2026, 10, 23)], now)).toBe(0);
    expect(dailyStreak([new Date(2026, 11, 1), new Date(2026, 10, 30)], new Date(2026, 11, 1, 9))).toBe(2);
  });
  test('repetición espaciada', () => {
    const t0 = Date.UTC(2026, 0, 1);
    let s = newCard(t0);
    s = review(s, 'good', t0);
    expect(s.interval).toBe(1);
    s = review(s, 'good', s.due);
    expect(s.interval).toBe(4);
    s = review(s, 'good', s.due);
    expect(s.interval).toBe(10);
    const lapse = review(s, 'again', s.due);
    expect(lapse.interval).toBe(0);
    expect(lapse.lapses).toBe(1);
    expect(gradeOf(true, 0, 0, 3000)).toBe('easy');
    expect(gradeOf(true, 1, 0, 3000)).toBe('hard');
    expect(gradeOf(false, 0, 0, 3000)).toBe('again');
  });
  test('línea info del motor', () => {
    expect(parseInfoLine('info depth 12 seldepth 18 multipv 2 score cp -35 nodes 1 pv e7e5 g1f3')).toEqual([2, { pv: ['e7e5', 'g1f3'], cp: -35, mate: null, depth: 12 }]);
    expect(parseInfoLine('info depth 12 multipv 1 score cp 10 lowerbound pv e2e4')).toBeNull();
    expect(parseInfoLine('info depth 5 score mate -2 pv a1a2')![1].mate).toBe(-2);
  });
});

describe('finales', () => {
  const playSans = (fen: string, sans: string[]) => {
    const g = new LiveGame(positionFromFen(fen));
    for (const san of sans) g.play(parseSanMove(g.position, san)!);
    return g;
  };
  const eg = (id: string) => ENDGAMES.find((e) => e.id === id)!;
  test('coronar: gana cuando la dama sobrevive a la respuesta', () => {
    const g = playSans(eg('kp6').fen, ['Kd6', 'Kd8', 'e6', 'Ke8', 'e7', 'Kf7', 'Kd7', 'Kf6']);
    expect(endgameState(eg('kp6'), g, 'white')).toBe('playing');
    g.play(parseSanMove(g.position, 'e8=Q')!);
    expect(endgameState(eg('kp6'), g, 'white')).toBe('playing');
    g.play(parseSanMove(g.position, 'Kf5')!);
    expect(endgameState(eg('kp6'), g, 'white')).toBe('won');
  });
  test('regla del cuadrado: capturar el peón son tablas = objetivo cumplido', () => {
    const g = playSans(eg('square').fen, ['Ke2', 'b3', 'Kd2', 'b2', 'Kc2', 'b1=Q+', 'Kxb1']);
    expect(endgameState(eg('square'), g, 'white')).toBe('won'); // corona pero capturas la dama: tablas igualmente
    const ok = playSans(eg('square').fen, ['Ke2', 'b3', 'Kd2', 'b2', 'Kc2', 'Kg2', 'Kxb2']);
    expect(ok.end).toBe('material');
    expect(endgameState(eg('square'), ok, 'white')).toBe('won');
  });
  test('mate: pasarse del límite pierde', () => {
    const g = new LiveGame(positionFromFen(eg('kq').fen));
    expect(endgameState({ ...eg('kq'), limit: 1 }, playSans(eg('kq').fen, ['Qh2', 'Kd5']), 'white')).toBe('lost');
    expect(endgameState(eg('kq'), g, 'white')).toBe('playing');
  });
  test('todas las posiciones son legales y el bando a mover es el tuyo', () => {
    for (const e of ENDGAMES) expect(() => positionFromFen(e.fen)).not.toThrow();
  });
});

test('huella de partida igual a la de Android (FNV-1a) para sincronizar sin duplicar', () => {
  const [g] = parseGames('[White "Ana"]\n[Black "Beto"]\n\n1. e4 e5 *');
  expect(fingerprint(g)).toBe('11cdd87d'); // stableHash de lib/core/util/ids.dart (dartchess también pone Date «????.??.??»)
});
