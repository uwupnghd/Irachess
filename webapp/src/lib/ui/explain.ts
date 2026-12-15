import type { ExplPart } from '../domain/report';
import { localizeSan, t } from '../i18n/i18n.svelte';

const SAN_ARGS = new Set(['reply', 'best', 'line']);

/** Traduce un fragmento de explicación o recomendación (las jugadas, en la notación del idioma). */
export function renderPart(p: ExplPart): string {
  const a: Record<string, string> = {};
  for (const [k, v] of Object.entries(p.a ?? {})) a[k] = SAN_ARGS.has(k) ? localizeSan(v) : v;
  if (p.k === 'book' && !a.opening) return t('explBookPlain');
  if (p.k === 'recOpening' && !a.opening) return t('recOpeningPlain');
  const key = p.k.startsWith('rec') ? p.k : 'expl' + p.k[0].toUpperCase() + p.k.slice(1);
  return t(key, a);
}

export const renderExplanation = (parts: ExplPart[]) => parts.map(renderPart).join(' ');
