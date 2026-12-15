import { makePgn, parsePgn, parseComment, makeComment, startingPosition, Node as PgnNode, ChildNode, type PgnNodeData, type Game } from 'chessops/pgn';
import type { GameReport, MoveClass, MoveReport } from './report';
import { makeSan } from 'chessops/san';
import {
  after,
  fenOf,
  parseSanMove,
  parseUciMove,
  positionFromFen,
  standardUci,
  type Position,
} from '../chess/util';

export interface PlyData {
  san: string;
  /** UCI estándar (enroque como e1g1). */
  uci: string;
  fenBefore: string;
  /** Reloj restante tras la jugada en segundos (`[%clk]`). */
  clock?: number | null;
  comment?: string | null;
}

export interface ParsedGame {
  headers: Record<string, string>;
  startFen: string;
  plies: PlyData[];
  pgn: string;
}

export const header = (g: ParsedGame, k: string) => g.headers[k] ?? '?';

export function positionsOf(g: ParsedGame): Position[] {
  const out = [positionFromFen(g.startFen)];
  for (const p of g.plies) out.push(after(out[out.length - 1], parseUciMove(out[out.length - 1], p.uci)!));
  return out;
}

export function incrementSeconds(g: ParsedGame): number {
  const tc = g.headers.TimeControl;
  if (!tc || !tc.includes('+')) return 0;
  return Number(tc.split('+').pop()) || 0;
}

export type PgnErrorCode = 'empty' | 'tooLarge' | 'noMoves' | 'tooManyGames' | 'illegalMove' | 'badFen' | 'tooLong';

export class PgnImportError extends Error {
  constructor(public code: PgnErrorCode, public game?: number, public ply?: number, public san?: string) {
    super(code);
  }
}

export const MAX_BYTES = 2 * 1024 * 1024;
export const MAX_GAMES = 500;
export const MAX_PLIES = 600;
const MAX_HEADER = 200;

export const sanitize = (raw: string) =>
  raw.replace(/﻿/g, '').replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

/** Parsea uno o varios PGN. Lanza PgnImportError si algo no es válido. */
export function parseGames(raw: string): ParsedGame[] {
  if (raw.length > MAX_BYTES) throw new PgnImportError('tooLarge');
  const text = sanitize(raw).trim();
  if (!text) throw new PgnImportError('empty');
  const games = parsePgn(text);
  if (games.length > MAX_GAMES) throw new PgnImportError('tooManyGames');
  const out: ParsedGame[] = [];
  games.forEach((g, i) => {
    const parsed = parseOne(g, i);
    if (parsed.plies.length) out.push(parsed);
  });
  if (!out.length) throw new PgnImportError('noMoves');
  return out;
}

function parseOne(game: Game<PgnNodeData>, index: number): ParsedGame {
  const headers: Record<string, string> = {};
  for (const [k, v] of game.headers) headers[k] = v.length > MAX_HEADER ? v.slice(0, MAX_HEADER) : v;
  const variant = (headers.Variant ?? 'standard').toLowerCase();
  if (!['standard', 'chess', 'from position', 'fromposition'].includes(variant)) throw new PgnImportError('badFen', index);
  const start = startingPosition(game.headers);
  if (start.isErr) throw new PgnImportError('badFen', index);
  let pos = start.value;
  const startFen = fenOf(pos);
  const plies: PlyData[] = [];
  for (const data of game.moves.mainline()) {
    if (plies.length >= MAX_PLIES) throw new PgnImportError('tooLong', index);
    const move = parseSanMove(pos, data.san);
    if (!move) throw new PgnImportError('illegalMove', index, plies.length, data.san);
    const comments = (data.comments ?? []).map(parseComment);
    const text = comments.map((c) => c.text).filter(Boolean).join(' ').trim();
    const clock = comments.find((c) => c.clock !== undefined)?.clock;
    plies.push({ san: makeSan(pos, move), uci: standardUci(pos, move), fenBefore: fenOf(pos), clock: clock ?? null, comment: text || null });
    pos = after(pos, move);
  }
  return { headers, startFen, plies, pgn: makePgn(game) };
}

/** Huella para evitar duplicados al importar. */
/** Huella FNV-1a idéntica a la de la app Android, para que la sincronización no duplique partidas. */
export function fingerprint(g: ParsedGame): string {
  const s = `${header(g, 'White')}|${header(g, 'Black')}|${header(g, 'Date')}|${g.startFen}|${g.plies.map((p) => p.uci).join(' ')}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/** Construye un ParsedGame a partir de jugadas UCI (partidas contra el motor, finales). */
export function gameFromUcis(startFen: string, ucis: string[], headers: Record<string, string>): ParsedGame {
  let pos = positionFromFen(startFen);
  const plies: PlyData[] = [];
  const sans: string[] = [];
  for (const uci of ucis) {
    const m = parseUciMove(pos, uci)!;
    const san = makeSan(pos, m);
    plies.push({ san, uci, fenBefore: fenOf(pos) });
    sans.push(san);
    pos = after(pos, m);
  }
  const h = { ...headers };
  if (startFen !== 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    h.SetUp = '1';
    h.FEN = startFen;
  }
  const firstWhite = startFen.split(' ')[1] !== 'b';
  const firstNumber = Number(startFen.split(' ')[5] ?? 1);
  let body = '';
  sans.forEach((san, i) => {
    const white = (i % 2 === 0) === firstWhite;
    const num = firstNumber + Math.floor((i + (firstWhite ? 0 : 1)) / 2);
    if (white) body += `${num}. `;
    else if (i === 0) body += `${num}... `;
    body += `${san} `;
  });
  const result = h.Result ?? '*';
  const pgn = Object.entries(h).map(([k, v]) => `[${k} "${v.replace(/"/g, "'")}"]`).join('\n') + `\n\n${body}${result}\n`;
  return { headers: h, startFen, plies, pgn };
}

const NAGS: Partial<Record<MoveClass, number>> = { brilliant: 3, great: 1, inaccuracy: 6, mistake: 2, miss: 2, blunder: 4 };

/** PGN de la línea principal con NAG, `[%eval]`, reloj y un comentario por jugada. */
export function annotatedPgn(game: ParsedGame, report: GameReport, comment: (m: MoveReport) => string): string {
  const root = new PgnNode<PgnNodeData>();
  let node: PgnNode<PgnNodeData> = root;
  for (const m of report.moves) {
    const ply = game.plies[m.ply];
    const text = [ply.comment, comment(m)].filter(Boolean).join(' ');
    const child = new ChildNode<PgnNodeData>({
      san: m.san,
      nags: NAGS[m.cls] ? [NAGS[m.cls]!] : undefined,
      comments: [makeComment({
        text: text || undefined,
        clock: ply.clock ?? undefined,
        evaluation: m.mate != null ? { mate: m.mate } : { pawns: (m.cp ?? 0) / 100 },
      })],
    });
    node.children.push(child);
    node = child;
  }
  const headers = new Map(Object.entries({ ...game.headers, Annotator: 'IraChess' }));
  return makePgn({ headers, moves: root });
}
