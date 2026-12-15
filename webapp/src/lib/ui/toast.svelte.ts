export interface Toast { id: number; text: string; kind: 'info' | 'ok' | 'error' | 'achievement'; icon?: string }
export const toasts: Toast[] = $state([]);
let n = 0;
export function toast(text: string, kind: Toast['kind'] = 'info', ms = 3800, icon?: string) {
  const id = ++n;
  toasts.push({ id, text, kind, icon });
  setTimeout(() => {
    const i = toasts.findIndex((x) => x.id === id);
    if (i >= 0) toasts.splice(i, 1);
  }, ms);
}
