<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import { route, match, navigate } from './lib/router.svelte';
  import { settings, applySettingsToDocument, saveSettings } from './lib/stores/settings.svelte';
  import { t } from './lib/i18n/i18n.svelte';
  import { toasts, toast } from './lib/ui/toast.svelte';
  import { account, syncNow } from './lib/services/sync.svelte';
  import Sidebar from './lib/ui/Sidebar.svelte';
  import CommandPalette from './lib/ui/CommandPalette.svelte';
  import DropZone from './lib/ui/DropZone.svelte';
  import Shortcuts from './lib/ui/Shortcuts.svelte';
  import Home from './routes/Home.svelte';
  import Onboarding from './routes/Onboarding.svelte';
  import NotFound from './routes/NotFound.svelte';
  import { startAutoImport } from './lib/services/autoimport';
  import { checkAchievements } from './lib/services/achievements';
  import { dataVersion } from './lib/db/db.svelte';

  // Cada pantalla es un trozo aparte (menos JS al abrir); el service worker los precachea para usarlos sin conexión.
  type Loader = () => Promise<{ default: Component<any> }>;
  const routes: [string, Component<any> | Loader][] = [
    ['/', Home],
    ['/games', () => import('./routes/Games.svelte')],
    ['/import', () => import('./routes/Import.svelte')],
    ['/analysis/:id', () => import('./routes/Analysis.svelte')],
    ['/puzzles', () => import('./routes/Puzzles.svelte')],
    ['/puzzles/train', () => import('./routes/PuzzleTrainer.svelte')],
    ['/puzzles/packs', () => import('./routes/Packs.svelte')],
    ['/review', () => import('./routes/Review.svelte')],
    ['/vision', () => import('./routes/Vision.svelte')],
    ['/play', () => import('./routes/Play.svelte')],
    ['/endgames', () => import('./routes/Endgames.svelte')],
    ['/repertoire', () => import('./routes/Repertoire.svelte')],
    ['/progress', () => import('./routes/Progress.svelte')],
    ['/settings', () => import('./routes/Settings.svelte')],
  ];
  const loaded = new Map<Loader, Component<any>>();
  let loads = $state(0);
  function componentOf(c: Component<any> | Loader): Component<any> | null {
    if (c === Home) return c as Component<any>;
    const l = c as Loader;
    const hit = loaded.get(l);
    if (hit) return hit;
    l().then((m) => { loaded.set(l, m.default); loads++; }, (e) => toast(t('errorGeneric', { error: String(e) }), 'error'));
    return null;
  }

  const page = $derived.by(() => {
    void loads;
    for (const [pattern, c] of routes) {
      const params = match(pattern, route.path);
      if (params) return { component: componentOf(c), params, key: route.path };
    }
    return { component: NotFound as Component<any>, params: {} as Record<string, string>, key: 'nf' };
  });

  let paletteOpen = $state(false);
  let helpOpen = $state(false);

  // Ajustes → documento (tema, tablero, daltonismo, movimiento, piezas) y persistencia.
  $effect(() => {
    JSON.stringify(settings);
    applySettingsToDocument();
    saveSettings();
    document.documentElement.lang = settings.language === 'en' ? 'en' : 'es';
  });

  $effect(() => {
    void dataVersion.n;
    if (settings.onboarded) void checkAchievements();
  });

  onMount(() => {
    if (settings.onboarded) startAutoImport();
    if (account.email) syncNow().catch(() => {}); // sin red o sesión caducada: se reintenta a mano desde Ajustes

    // Archivo .pgn abierto con la app instalada (File Handling API).
    const lq = (window as unknown as { launchQueue?: { setConsumer: (f: (p: { files: FileSystemFileHandle[] }) => void) => void } }).launchQueue;
    lq?.setConsumer(async (params) => {
      const f = params.files[0];
      if (f) {
        const text = await (await f.getFile()).text();
        sessionStorage.setItem('irachess.pendingPgn', text);
        navigate('/import?pending=1');
      }
    });
  });

  function onKey(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    const typing = target.closest('input, textarea, select, [contenteditable="true"]');
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      paletteOpen = !paletteOpen;
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '?') { helpOpen = !helpOpen; return; }
    if (e.key === 'Escape') { paletteOpen = false; helpOpen = false; return; }
    // Saltos rápidos estilo «g + letra».
    const jumps: Record<string, string> = { h: '/', g: '/games', p: '/puzzles', r: '/review', v: '/vision', j: '/play', e: '/endgames', a: '/repertoire', s: '/progress', i: '/import' };
    if (pendingG && jumps[e.key]) { navigate(jumps[e.key]); pendingG = false; return; }
    pendingG = e.key === 'g';
    if (pendingG) setTimeout(() => (pendingG = false), 900);
  }
  let pendingG = false;
</script>

<svelte:window onkeydown={onKey} />

{#if settings.onboarded}<a class="skip" href="#main">{t('skipToContent')}</a>{/if}

<div class="backdrop" aria-hidden="true"></div>

{#if !settings.onboarded}
  <Onboarding />
{:else}
  <div class="shell">
    <Sidebar onPalette={() => (paletteOpen = true)} />
    <main id="main" style="view-transition-name: main">
      {#key page.key}
        {#if page.component}<page.component {...page.params} />{/if}
      {/key}
    </main>
  </div>
  <DropZone />
  {#if paletteOpen}<CommandPalette onClose={() => (paletteOpen = false)} />{/if}
  {#if helpOpen}<Shortcuts onClose={() => (helpOpen = false)} />{/if}
{/if}

<div class="toasts" aria-live="polite">
  {#each toasts as toast (toast.id)}
    <div class="toast {toast.kind}" role="status">
      {#if toast.kind === 'achievement'}<span class="medal" aria-hidden="true">🏅</span>{/if}
      <span>{toast.text}</span>
    </div>
  {/each}
</div>

<style>
  .shell { display: grid; grid-template-columns: var(--sidebar-w) minmax(0, 1fr); min-height: 100dvh; }
  main { min-width: 0; padding: 28px clamp(16px, 3vw, 40px) 64px; }
  @media (max-width: 900px) {
    .shell { grid-template-columns: 1fr; }
    main { padding: 18px 16px 96px; }
  }
  .toasts { position: fixed; right: 20px; bottom: 20px; z-index: 1000; display: grid; gap: 10px; justify-items: end; pointer-events: none; }
  @media (max-width: 900px) { .toasts { left: 16px; right: 16px; bottom: 84px; justify-items: center; } }
  .toast {
    display: flex; align-items: center; gap: 10px;
    max-width: 420px; padding: 12px 16px; border-radius: 14px;
    background: var(--surface-solid); border: 1px solid var(--border-strong);
    box-shadow: var(--shadow-pop); font-weight: 600; font-size: 0.9rem;
    animation: toast-in 420ms var(--ease-spring) both;
  }
  .toast.ok { border-color: color-mix(in srgb, var(--ok) 50%, transparent); }
  .toast.error { border-color: color-mix(in srgb, var(--bad) 60%, transparent); }
  .toast.achievement { background: var(--grad); color: var(--on-accent); border-color: transparent; }
  .medal { font-size: 1.3rem; }
  @keyframes toast-in { from { opacity: 0; transform: translateY(16px) scale(0.96); } }
  .skip { position: fixed; left: 12px; top: -60px; z-index: 2000; padding: 10px 14px; border-radius: 10px; background: var(--surface-solid); }
  .skip:focus { top: 12px; }
</style>
