<script lang="ts">
  import { Search, CornerDownLeft } from '@lucide/svelte';
  import { navigate } from '../router.svelte';
  import { t } from '../i18n/i18n.svelte';
  import { settings } from '../stores/settings.svelte';
  import { listGames } from '../db/games';
  import { runAutoImport } from '../services/autoimport';
  import type { GameRow } from '../db/db.svelte';

  let { onClose }: { onClose: () => void } = $props();
  let q = $state('');
  let sel = $state(0);
  let games = $state<GameRow[]>([]);
  listGames().then((g) => (games = g.slice(0, 200)));

  interface Cmd { label: string; hint?: string; run: () => void; group: string }
  const nav = (path: string) => () => navigate(path);
  const themes = ['system', 'aurora', 'brasa', 'claro'] as const;
  const base = $derived<Cmd[]>([
    { group: t('paletteGo'), label: t('navHome'), run: nav('/') },
    { group: t('paletteGo'), label: t('navGames'), run: nav('/games') },
    { group: t('paletteGo'), label: t('navNewGame'), run: nav('/import') },
    { group: t('paletteGo'), label: t('navPuzzles'), run: nav('/puzzles') },
    { group: t('paletteGo'), label: t('puzzleStart'), run: nav('/puzzles/train?theme=mix') },
    { group: t('paletteGo'), label: t('puzzleMyErrors'), run: nav('/puzzles/train?theme=own') },
    { group: t('paletteGo'), label: t('navReview'), run: nav('/review') },
    { group: t('paletteGo'), label: t('navRepertoire'), run: nav('/repertoire') },
    { group: t('paletteGo'), label: t('navEndgames'), run: nav('/endgames') },
    { group: t('paletteGo'), label: t('navVision'), run: nav('/vision') },
    { group: t('paletteGo'), label: t('navPlay'), run: nav('/play') },
    { group: t('paletteGo'), label: t('navProgress'), run: nav('/progress') },
    { group: t('paletteGo'), label: t('navSettings'), run: nav('/settings') },
    { group: t('paletteActions'), label: t('autoImportNow'), run: () => void runAutoImport(true) },
    ...themes.map((th) => ({ group: t('paletteActions'), label: `${t('settingsTheme')}: ${t(`theme.${th}`)}`, run: () => (settings.theme = th) })),
    { group: t('paletteActions'), label: `${t('settingsSound')}: ${settings.sound ? t('off') : t('on')}`, run: () => (settings.sound = !settings.sound) },
    ...games.map((g) => ({ group: t('navGames'), label: `${g.white} – ${g.black}`, hint: g.openingName ?? g.date ?? '', run: nav(`/analysis/${g.id}`) })),
  ]);

  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const results = $derived.by(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    const list = words.length ? base.filter((c) => words.every((w) => norm(`${c.label} ${c.hint ?? ''}`).includes(w))) : base.filter((c) => c.group !== t('navGames'));
    return list.slice(0, 40);
  });
  $effect(() => { void q; sel = 0; });

  function run(c: Cmd | undefined) {
    if (!c) return;
    onClose();
    c.run();
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); run(results[sel]); }
    else if (e.key === 'Escape') onClose();
  }
</script>

<div class="overlay" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <div class="palette card glass" role="dialog" aria-modal="true" aria-label={t('paletteTitle')}>
    <label class="search">
      <Search size={18} />
      <!-- svelte-ignore a11y_autofocus -->
      <input autofocus placeholder={t('palettePlaceholder')} bind:value={q} onkeydown={onKey} role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant="cmd-{sel}" />
      <kbd>Esc</kbd>
    </label>
    <ul id="palette-list" role="listbox">
      {#each results as c, i (c.group + c.label + i)}
        {#if i === 0 || results[i - 1].group !== c.group}<li class="group" role="presentation">{c.group}</li>{/if}
        <li id="cmd-{i}" role="option" aria-selected={i === sel} class:sel={i === sel} onmousemove={() => (sel = i)} onclick={() => run(c)} onkeydown={() => {}}>
          <span>{c.label}</span>
          {#if c.hint}<small>{c.hint}</small>{/if}
          {#if i === sel}<CornerDownLeft size={14} />{/if}
        </li>
      {:else}
        <li class="empty">{t('paletteEmpty')}</li>
      {/each}
    </ul>
  </div>
</div>

<style>
  .overlay { position: fixed; inset: 0; z-index: 600; display: grid; place-items: start center; padding: 12vh 16px 16px; background: rgba(4, 6, 14, 0.5); animation: fade var(--t-fast) both; }
  .palette { width: min(640px, 100%); overflow: hidden; background: color-mix(in srgb, var(--surface-solid) 90%, transparent); animation: pal-in 300ms var(--ease-spring) both; }
  .search { display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--border); color: var(--text-3); }
  .search input { flex: 1; border: 0; background: transparent; outline: none; font-size: 1.05rem; color: var(--text); }
  ul { list-style: none; margin: 0; padding: 8px; max-height: 52vh; overflow: auto; }
  .group { padding: 10px 12px 4px; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
  [role='option'] { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 10px; cursor: pointer; }
  [role='option'] span { flex: 1; font-weight: 550; }
  [role='option'] small { color: var(--text-3); max-width: 45%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sel { background: var(--accent-soft); }
  .empty { padding: 24px; text-align: center; color: var(--text-3); }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pal-in { from { opacity: 0; transform: translateY(-10px) scale(0.98); } }
</style>
