import { tick } from 'svelte';
import { reducedMotion } from './stores/settings.svelte';

export const route = $state({ path: location.pathname, query: new URLSearchParams(location.search) });

/** Navega con transición de vista (View Transitions API) si está disponible. */
export function navigate(to: string, { replace = false } = {}) {
  const url = new URL(to, location.origin);
  if (url.pathname + url.search === location.pathname + location.search) return;
  const apply = () => {
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
    route.path = url.pathname;
    route.query = url.searchParams;
  };
  transition(apply);
}

function transition(apply: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => unknown };
  if (doc.startViewTransition && !reducedMotion()) {
    doc.startViewTransition(async () => { apply(); await tick(); });
  } else apply();
}

addEventListener('popstate', () => transition(() => {
  route.path = location.pathname;
  route.query = new URLSearchParams(location.search);
}));

/** Enlaces internos sin recargar: <a href="/x" use:link>. */
export function link(node: HTMLAnchorElement) {
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = node.getAttribute('href');
    if (!href || !href.startsWith('/')) return;
    e.preventDefault();
    navigate(href);
  };
  node.addEventListener('click', onClick);
  return { destroy: () => node.removeEventListener('click', onClick) };
}

export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean), b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}
