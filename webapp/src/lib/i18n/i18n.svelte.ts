import { IntlMessageFormat } from 'intl-messageformat';
import es from './es.json';
import en from './en.json';
import { settings } from '../stores/settings.svelte';

export type Lang = 'es' | 'en';
const dicts: Record<Lang, Record<string, string>> = { es, en };
const cache = new Map<string, IntlMessageFormat>();

export const lang = (): Lang => {
  if (settings.language !== 'system') return settings.language;
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'es';
};

/** Traduce una clave con argumentos ICU (select, plural). */
export function t(key: string, args?: Record<string, unknown>): string {
  const l = lang();
  const msg = dicts[l][key] ?? dicts.es[key];
  if (msg === undefined) return key;
  if (!args && !msg.includes('{')) return msg;
  const id = `${l}:${key}`;
  let f = cache.get(id);
  if (!f) {
    f = new IntlMessageFormat(msg, l);
    cache.set(id, f);
  }
  try {
    return String(f.format(args as Record<string, string>));
  } catch {
    return msg;
  }
}

/** Letras de pieza en el idioma (en español: R D T A C). No toca otras palabras. */
const ES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };
export function localizeSan(san: string, l: Lang = lang()): string {
  if (l !== 'es') return san;
  return san.replace(/(^|=|\s)([KQRBN])(?=[a-h1-8x=@+#]|$)/g, (_m, pre: string, p: string) => pre + ES[p]);
}

export const fmtNum = (n: number, digits = 0) =>
  new Intl.NumberFormat(lang(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);

/** Fecha localizada; acepta fechas PGN («2024.05.01») y devuelve '' si no es válida («????.??.??»). */
export const fmtDate = (t: number | string | Date, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  const d = new Date(typeof t === 'string' ? t.replace(/\./g, '-') : t);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(lang(), opts).format(d);
};

export const fmtRelative = (t: number) => {
  const diff = (t - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return fmtDate(t);
};
