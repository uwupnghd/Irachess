<script lang="ts">
  import { Search, Upload, Trash2, Zap } from '@lucide/svelte';
  import { link } from '../lib/router.svelte';
  import { t } from '../lib/i18n/i18n.svelte';
  import { listGames, deleteGame } from '../lib/db/games';
  import { dataVersion, type GameRow } from '../lib/db/db.svelte';
  import { analyseGame } from '../lib/services/analysis.svelte';
  import { outcomeFor } from '../lib/services/progress';
  import GameCard from '../lib/ui/GameCard.svelte';
  import { toast } from '../lib/ui/toast.svelte';

  let games = $state<GameRow[] | null>(null);
  $effect(() => { void dataVersion.n; listGames().then((g) => (games = g)); });

  let q = $state('');
  let filter = $state<'all' | 'pending' | 'win' | 'loss' | 'draw'>('all');
  let source = $state<'all' | 'lichess' | 'chesscom' | 'pgn' | 'engine'>('all');

  const shown = $derived.by(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (games ?? []).filter((g) => {
      if (source !== 'all' && g.source !== source) return false;
      if (filter === 'pending' && g.analyzedAt) return false;
      if (['win', 'loss', 'draw'].includes(filter) && outcomeFor(g) !== filter) return false;
      const hay = `${g.white} ${g.black} ${g.openingName ?? ''} ${g.eco ?? ''} ${g.date ?? ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  });
  const pending = $derived((games ?? []).filter((g) => !g.analyzedAt));

  function analyseAll() {
    for (const g of pending) void analyseGame(g.id);
    toast(t('queuedAnalysis', { count: pending.length }), 'ok');
  }
  async function remove(g: GameRow) {
    if (!confirm(t('deleteGameConfirm'))) return;
    await deleteGame(g.id);
  }
</script>

<header class="head rise">
  <div>
    <h1>{t('navGames')}</h1>
    <p class="muted">{t('gamesLead', { count: games?.length ?? 0 })}</p>
  </div>
  <div class="actions">
    {#if pending.length > 1}<button class="btn" onclick={analyseAll}><Zap size={16} /> {t('analyzeAll', { count: pending.length })}</button>{/if}
    <a class="btn primary" href="/import" use:link><Upload size={16} /> {t('navNewGame')}</a>
  </div>
</header>

<div class="toolbar rise" style="--i:1">
  <label class="search">
    <Search size={16} />
    <input class="input" placeholder={t('gamesSearch')} bind:value={q} />
  </label>
  <div class="seg" role="group" aria-label={t('filter')}>
    {#each ['all', 'pending', 'win', 'loss', 'draw'] as const as f}
      <button aria-pressed={filter === f} onclick={() => (filter = f)}>{t(`gamesFilter.${f}`)}</button>
    {/each}
  </div>
  <select class="input src" bind:value={source} aria-label={t('gamesSource')}>
    <option value="all">{t('gamesSourceAll')}</option>
    <option value="lichess">Lichess</option>
    <option value="chesscom">Chess.com</option>
    <option value="pgn">PGN</option>
    <option value="engine">{t('navPlay')}</option>
  </select>
</div>

{#if games === null}
  <div class="list">{#each [0, 1, 2, 3] as i}<div class="skeleton" style="height:84px" data-i={i}></div>{/each}</div>
{:else if !shown.length}
  <div class="card pad empty rise">
    <h3>{games.length ? t('gamesNoMatch') : t('gamesEmptyTitle')}</h3>
    {#if !games.length}<p class="muted">{t('gamesEmptyBody')}</p>{/if}
  </div>
{:else}
  <div class="list">
    {#each shown.slice(0, 300) as g, i (g.id)}
      <div class="row rise" style="--i:{Math.min(i, 12)}">
        <GameCard game={g} />
        <button class="btn ghost icon del" onclick={() => remove(g)} aria-label={t('delete')}><Trash2 size={16} /></button>
      </div>
    {/each}
  </div>
{/if}

<style>
  .head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .head p { margin-top: 6px; }
  .actions { display: flex; gap: 10px; flex-wrap: wrap; }
  .toolbar { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 18px; }
  .search { position: relative; flex: 1 1 260px; display: flex; align-items: center; }
  .search :global(svg) { position: absolute; left: 12px; color: var(--text-3); }
  .search input { padding-left: 36px; }
  .src { width: auto; }
  .list { display: grid; gap: 10px; }
  .row { position: relative; }
  .del { position: absolute; right: 44px; top: 50%; transform: translateY(-50%); opacity: 0; transition: opacity var(--t-fast); }
  .row:hover .del, .del:focus-visible { opacity: 1; }
  .empty { text-align: center; display: grid; gap: 8px; }
  @media (hover: none) { .del { opacity: 1; } }
</style>
