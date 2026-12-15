<script lang="ts">
  import { ChevronRight } from '@lucide/svelte';
  import type { GameRow } from '../db/db.svelte';
  import { link } from '../router.svelte';
  import { t, fmtDate } from '../i18n/i18n.svelte';
  import { jobs } from '../services/analysis.svelte';
  import { outcomeFor } from '../services/progress';
  import Ring from './Ring.svelte';

  let { game }: { game: GameRow } = $props();
  const job = $derived(jobs[game.id]);
  const outcome = $derived(outcomeFor(game));
  const accColor = (a: number) => (a >= 85 ? 'var(--c-best)' : a >= 70 ? 'var(--c-good)' : a >= 55 ? 'var(--c-inaccuracy)' : 'var(--c-mistake)');
  const sourceLabel: Record<string, string> = { lichess: 'Lichess', chesscom: 'Chess.com', pgn: 'PGN', engine: 'IraChess', endgame: 'IraChess' };
</script>

<a class="game card hover" href="/analysis/{game.id}" use:link>
  <div class="acc">
    {#if job && !job.finished}
      <Ring value={job.done / Math.max(1, job.total)} size={54} stroke={5}><small class="num">{Math.round((job.done / Math.max(1, job.total)) * 100)}%</small></Ring>
    {:else if game.userAcc != null}
      <Ring value={game.userAcc / 100} size={54} stroke={5} color={accColor(game.userAcc)}><b class="num">{Math.round(game.userAcc)}</b></Ring>
    {:else}
      <Ring value={0} size={54} stroke={5}><small class="faint">—</small></Ring>
    {/if}
  </div>
  <div class="info">
    <div class="players">
      <span class="dot white" class:me={game.userSide === 'white'}></span>{game.white}
      <span class="vs">·</span>
      <span class="dot black" class:me={game.userSide === 'black'}></span>{game.black}
    </div>
    <div class="meta">
      {#if outcome}<span class="res {outcome}">{t(`outcome.${outcome}`)}</span>{:else}<span class="res">{game.result}</span>{/if}
      <span>{sourceLabel[game.source] ?? game.source}</span>
      {#if game.date}<span>{fmtDate(game.date)}</span>{/if}
    </div>
    <div class="opening faint">{game.openingName ?? (game.analyzedAt ? '' : t('notAnalyzed'))}</div>
  </div>
  <ChevronRight size={18} class="chev" />
</a>

<style>
  .game { display: flex; align-items: center; gap: 14px; padding: 14px 16px; color: var(--text); text-decoration: none; }
  .game:hover { text-decoration: none; }
  .acc b { font-size: 0.95rem; }
  .acc small { font-size: 0.72rem; }
  .info { flex: 1; min-width: 0; display: grid; gap: 4px; }
  .players { display: flex; align-items: center; gap: 6px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .vs { color: var(--text-3); }
  .dot { width: 10px; height: 10px; border-radius: 3px; flex: none; border: 1px solid var(--border-strong); }
  .dot.white { background: #f4f4f6; }
  .dot.black { background: #22222a; }
  .dot.me { box-shadow: 0 0 0 2px var(--accent); }
  .meta { display: flex; gap: 10px; font-size: 0.8rem; color: var(--text-2); }
  .res { font-weight: 700; }
  .res.win { color: var(--ok-text); }
  .res.loss { color: var(--bad-text); }
  .res.draw { color: var(--text-2); }
  .opening { font-size: 0.8rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .game :global(.chev) { color: var(--text-3); transition: transform var(--t-fast) var(--ease-out); }
  .game:hover :global(.chev) { transform: translateX(3px); color: var(--accent); }
</style>
