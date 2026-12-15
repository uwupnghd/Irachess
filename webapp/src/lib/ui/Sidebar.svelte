<script lang="ts">
  import { House, Swords, Puzzle, Repeat, BookOpen, Crown, Crosshair, Bot, ChartLine, Settings, Search, Plus } from '@lucide/svelte';
  import { route, link } from '../router.svelte';
  import { t } from '../i18n/i18n.svelte';
  import { jobs } from '../services/analysis.svelte';
  import { reviewDueCount } from '../services/review';
  import { dataVersion } from '../db/db.svelte';

  let { onPalette }: { onPalette: () => void } = $props();

  type NavItem = { href: string; icon: typeof House; key: string; badge?: boolean };
  const groups: { title: string | null; items: NavItem[] }[] = [
    { title: null, items: [
      { href: '/', icon: House, key: 'navHome' },
      { href: '/games', icon: Swords, key: 'navGames' },
    ] },
    { title: 'navTrain', items: [
      { href: '/puzzles', icon: Puzzle, key: 'navPuzzles' },
      { href: '/review', icon: Repeat, key: 'navReview', badge: true },
      { href: '/repertoire', icon: BookOpen, key: 'navRepertoire' },
      { href: '/endgames', icon: Crown, key: 'navEndgames' },
      { href: '/vision', icon: Crosshair, key: 'navVision' },
      { href: '/play', icon: Bot, key: 'navPlay' },
    ] },
    { title: 'navYou', items: [
      { href: '/progress', icon: ChartLine, key: 'navProgress' },
      { href: '/settings', icon: Settings, key: 'navSettings' },
    ] },
  ];
  const mobile = [groups[0].items[0], groups[0].items[1], groups[1].items[0], groups[1].items[1], groups[2].items[0]];

  const active = (href: string) => (href === '/' ? route.path === '/' : route.path === href || route.path.startsWith(href + '/')) || (href === '/games' && route.path.startsWith('/analysis'));

  const running = $derived(Object.values(jobs).filter((j) => !j.finished && !j.error));
  let due = $state(0);
  $effect(() => { void dataVersion.n; reviewDueCount().then((n) => (due = n)); });
</script>

<nav class="side glass" aria-label={t('navMain')}>
  <a class="brand" href="/" use:link>
    <img src="/favicon.svg" alt="" width="34" height="34" />
    <span>Ira<b class="grad-text">Chess</b></span>
  </a>

  <div class="actions">
    <a class="btn primary new" href="/import" use:link><Plus size={18} /> {t('navNewGame')}</a>
    <button class="btn ghost search" onclick={onPalette} aria-label={t('paletteTitle')}>
      <Search size={16} /><span>{t('paletteSearch')}</span><kbd>Ctrl K</kbd>
    </button>
  </div>

  {#each groups as g}
    {#if g.title}<div class="group">{t(g.title)}</div>{/if}
    {#each g.items as it}
      <a class="item" class:active={active(it.href)} href={it.href} use:link aria-current={active(it.href) ? 'page' : undefined}>
        <it.icon size={19} strokeWidth={1.9} />
        <span>{t(it.key)}</span>
        {#if it.badge && due > 0}<em class="count pop">{due}</em>{/if}
      </a>
    {/each}
  {/each}

  <div class="spacer"></div>
  {#each running as j (j.gameId)}
    <a class="job rise" href="/analysis/{j.gameId}" use:link>
      <span class="spin" aria-hidden="true"></span>
      <span class="job-text"><b>{t('analyzing')}</b><small>{j.title}</small></span>
      <span class="num">{Math.round((j.done / Math.max(1, j.total)) * 100)}%</span>
    </a>
  {/each}
</nav>

<nav class="bottom glass" aria-label={t('navMain')}>
  {#each mobile as it}
    <a class:active={active(it.href)} href={it.href} use:link aria-current={active(it.href) ? 'page' : undefined}>
      <it.icon size={21} strokeWidth={1.9} />
      <span>{t(it.key)}</span>
      {#if it.badge && due > 0}<em class="dot"></em>{/if}
    </a>
  {/each}
</nav>

<style>
  .side {
    position: sticky; top: 0; height: 100dvh;
    display: flex; flex-direction: column; gap: 2px;
    padding: 18px 14px; overflow-y: auto;
    background: color-mix(in srgb, var(--bg) 70%, transparent);
    border-right: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 10px; padding: 4px 8px 14px; color: var(--text); font: 700 1.25rem var(--font-display); letter-spacing: -0.03em; text-decoration: none; }
  .brand img { border-radius: 10px; transition: transform var(--t-med) var(--ease-spring); }
  .brand:hover img { transform: rotate(-8deg) scale(1.06); }
  .actions { display: grid; gap: 8px; margin-bottom: 14px; }
  .new { width: 100%; }
  .search { justify-content: flex-start; color: var(--text-3); border: 1px solid var(--border); font-weight: 500; }
  .search span { flex: 1; text-align: left; }
  .group { margin: 14px 10px 6px; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-3); }
  .item {
    position: relative; display: flex; align-items: center; gap: 12px;
    padding: 9px 12px; border-radius: 11px; color: var(--text-2); font-weight: 550; text-decoration: none;
    transition: background-color var(--t-fast), color var(--t-fast);
  }
  .item:hover { background: var(--surface-2); color: var(--text); text-decoration: none; }
  .item.active { color: var(--text); background: var(--accent-soft); }
  .item.active::before { content: ''; position: absolute; left: -14px; top: 8px; bottom: 8px; width: 3px; border-radius: 0 3px 3px 0; background: var(--grad); }
  .item.active :global(svg) { color: var(--accent); }
  .count { margin-left: auto; min-width: 22px; padding: 1px 7px; border-radius: 999px; background: var(--accent); color: var(--on-accent); font-size: 0.72rem; font-style: normal; font-weight: 700; text-align: center; }
  .spacer { flex: 1; }
  .job { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; background: var(--surface-2); border: 1px solid var(--border); color: var(--text); text-decoration: none; font-size: 0.82rem; }
  .job-text { display: grid; flex: 1; min-width: 0; }
  .job-text small { color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--surface-3); border-top-color: var(--accent); animation: spin 0.8s linear infinite; flex: none; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .bottom { display: none; }
  @media (max-width: 900px) {
    .side { display: none; }
    .bottom {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 50;
      display: grid; grid-template-columns: repeat(5, 1fr);
      padding: 6px 6px calc(6px + env(safe-area-inset-bottom));
      background: color-mix(in srgb, var(--bg) 78%, transparent);
      border-top: 1px solid var(--border);
    }
    .bottom a { position: relative; display: grid; justify-items: center; gap: 2px; padding: 6px 0; border-radius: 12px; color: var(--text-3); font-size: 0.68rem; font-weight: 600; text-decoration: none; }
    .bottom a.active { color: var(--accent); background: var(--accent-soft); }
    .dot { position: absolute; top: 4px; right: 30%; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }
  }
</style>
