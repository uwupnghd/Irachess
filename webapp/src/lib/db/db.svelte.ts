import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Color } from '../chess/util';
import type { EngineLine } from '../engine/uci';
import type { GameReport } from '../domain/report';
import type { Puzzle } from '../domain/puzzle';
import type { SrsState } from '../domain/srs';
import type { VisionMode } from '../domain/vision';

export type GameSource = 'pgn' | 'lichess' | 'chesscom' | 'engine' | 'endgame';

export interface GameRow {
  id: string;
  source: GameSource;
  /** Id del servicio (URL de la partida) o huella del PGN; igual que en Android. */
  externalId: string | null;
  /** Clave única para no duplicar: source|externalId. */
  key: string;
  pgn: string;
  white: string;
  black: string;
  result: string;
  date: string | null;
  timeControl: string | null;
  userSide: Color | null;
  eco: string | null;
  openingName: string | null;
  plies: number;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
  /** Resumen del análisis (para listas y estadísticas sin leer el informe). */
  userAcc?: number | null;
  analyzedAt?: number | null;
}

export interface AnalysisRow {
  gameId: string;
  engine: string;
  preset: string;
  accW: number | null;
  accB: number | null;
  userAcc: number | null;
  userInacc: number;
  userMistakes: number;
  userBlunders: number;
  report: GameReport;
  createdAt: number;
}

export interface AttemptRow {
  id: string;
  puzzleId: string;
  solved: boolean;
  hints: number;
  timeMs: number;
  puzzleRating: number;
  ratingAfter: number;
  rdAfter: number;
  volAfter: number;
  attemptedAt: number;
}

export interface PackRow { id: string; theme: string; min: number; max: number; count: number; bytes: number; version: number; downloadedAt: number }

export interface VisionRow {
  id: string;
  mode: VisionMode;
  side: Color;
  coords: boolean;
  score: number;
  errors: number;
  bestStreak: number;
  misses: string[][];
  startedAt: number;
  /** Duración en ms (en «20 aciertos» es la marca). */
  ms?: number;
}

export interface SrsRow extends SrsState { puzzleId: string; createdAt: number; lastReview: number | null }

/** Nodo del repertorio: posición (EPD) + bando, con tus jugadas elegidas. */
export interface RepertoireRow {
  id: string;
  color: Color;
  epd: string;
  fen: string;
  /** Jugadas tuyas (si te toca) o respuestas del rival que esperas. */
  moves: { uci: string; san: string; source: 'games' | 'manual' | 'explorer' }[];
  srs?: SrsState | null;
  updatedAt: number;
}

export interface AchievementRow { id: string; unlockedAt: number; seen: boolean }

interface Schema extends DBSchema {
  games: { key: string; value: GameRow; indexes: { 'by-created': number; 'by-key': string } };
  analyses: { key: string; value: AnalysisRow };
  evals: { key: string; value: { key: string; lines: EngineLine[] } };
  puzzles: { key: string; value: Puzzle; indexes: { 'by-rating': number; 'by-source': string; 'by-pack': string } };
  attempts: { key: string; value: AttemptRow; indexes: { 'by-time': number } };
  packs: { key: string; value: PackRow };
  vision: { key: string; value: VisionRow; indexes: { 'by-time': number } };
  srs: { key: string; value: SrsRow; indexes: { 'by-due': number } };
  repertoire: { key: string; value: RepertoireRow; indexes: { 'by-color': string } };
  achievements: { key: string; value: AchievementRow };
  kv: { key: string; value: unknown };
}

export type Db = IDBPDatabase<Schema>;
let dbPromise: Promise<Db> | null = null;

export function db(): Promise<Db> {
  dbPromise ??= openDB<Schema>('irachess', 1, {
    upgrade(d) {
      const games = d.createObjectStore('games', { keyPath: 'id' });
      games.createIndex('by-created', 'createdAt');
      games.createIndex('by-key', 'key', { unique: true });
      d.createObjectStore('analyses', { keyPath: 'gameId' });
      d.createObjectStore('evals', { keyPath: 'key' });
      const puzzles = d.createObjectStore('puzzles', { keyPath: 'id' });
      puzzles.createIndex('by-rating', 'rating');
      puzzles.createIndex('by-source', 'source');
      puzzles.createIndex('by-pack', 'packId');
      d.createObjectStore('attempts', { keyPath: 'id' }).createIndex('by-time', 'attemptedAt');
      d.createObjectStore('packs', { keyPath: 'id' });
      d.createObjectStore('vision', { keyPath: 'id' }).createIndex('by-time', 'startedAt');
      d.createObjectStore('srs', { keyPath: 'puzzleId' }).createIndex('by-due', 'due');
      d.createObjectStore('repertoire', { keyPath: 'id' }).createIndex('by-color', 'color');
      d.createObjectStore('achievements', { keyPath: 'id' });
      d.createObjectStore('kv');
    },
  });
  return dbPromise;
}

export const uuid = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  return ((await (await db()).get('kv', key)) as T | undefined) ?? fallback;
}
export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key);
}

/** Cambia cuando se escriben datos, para refrescar las vistas. */
export const dataVersion = $state({ n: 0 });
export const bump = () => dataVersion.n++;
