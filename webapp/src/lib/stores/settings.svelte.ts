import type { PresetName } from '../engine/uci';
import type { PlayerLevel } from '../domain/puzzle';

export type ThemeChoice = 'system' | 'aurora' | 'brasa' | 'claro';
export type BoardChoice = 'auto' | 'glacier' | 'walnut' | 'mint' | 'slate' | 'plum' | 'coral' | 'night';
export const PIECE_SETS = ['cburnett', 'merida', 'chessnut', 'fantasy', 'spatial', 'celtic', 'rhosgfx', 'mpchess'] as const;
export type PieceSet = (typeof PIECE_SETS)[number];

export interface Settings {
  language: 'system' | 'es' | 'en';
  theme: ThemeChoice;
  board: BoardChoice;
  pieces: PieceSet;
  coords: boolean;
  sound: boolean;
  volume: number;
  colorBlind: boolean;
  motion: 'system' | 'full' | 'reduced';
  preset: PresetName;
  engine: 'lite' | 'full';
  cloudEval: boolean;
  dailyGoal: number;
  lichessUser: string;
  chesscomUser: string;
  autoImport: boolean;
  level: PlayerLevel;
  onboarded: boolean;
}

const defaults: Settings = {
  language: 'system',
  theme: 'system',
  board: 'auto',
  pieces: 'cburnett',
  coords: true,
  sound: true,
  volume: 0.6,
  colorBlind: false,
  motion: 'system',
  preset: 'normal',
  engine: 'lite',
  cloudEval: true,
  dailyGoal: 10,
  lichessUser: '',
  chesscomUser: '',
  autoImport: true,
  level: 'novice',
  onboarded: false,
};

const KEY = 'irachess.settings';

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaults, ...JSON.parse(raw) };
  } catch { /* almacenamiento bloqueado: se usan los valores por defecto */ }
  return { ...defaults };
}

export const settings: Settings = $state(load());

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* sin persistencia */ }
}

export function resetSettings() {
  Object.assign(settings, defaults, { onboarded: true });
  saveSettings();
}

const darkQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
let systemDark = $state(darkQuery?.matches ?? true);
darkQuery?.addEventListener('change', (e) => (systemDark = e.matches));

/** Tema efectivo: «según el sistema» = Aurora en oscuro, Claro vibrante en claro. */
export const resolvedTheme = () => (settings.theme === 'system' ? (systemDark ? 'aurora' : 'claro') : settings.theme);

/** Aplica tema, tablero, daltonismo y movimiento al documento. */
export function applySettingsToDocument() {
  const root = document.documentElement;
  const theme = resolvedTheme();
  root.dataset.theme = theme;
  root.dataset.board = settings.board === 'auto' ? { aurora: 'glacier', brasa: 'walnut', claro: 'mint' }[theme] : settings.board;
  root.dataset.cb = settings.colorBlind ? '1' : '0';
  root.dataset.motion = settings.motion;
  document.body.className = `pieces-${settings.pieces}`;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim() || '#070b18');
  try { localStorage.setItem('irachess.theme', theme); } catch { /* sin persistencia */ }
}

export const reducedMotion = () =>
  settings.motion === 'reduced' || (settings.motion === 'system' && typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/** Colores de cada tablero (mismos que tokens.css) para las muestras de Ajustes. */
export const BOARDS: Record<Exclude<BoardChoice, 'auto'>, [string, string]> = {
  glacier: ['#dbe3f6', '#7385c0'], walnut: ['#ecd5b4', '#a86f4a'], mint: ['#eef1e4', '#86ab92'], slate: ['#dee3ea', '#7d8fa6'],
  plum: ['#ede4f0', '#9479a8'], coral: ['#fbe8de', '#e08a76'], night: ['#9aa6c8', '#3e4a75'],
};
