<script lang="ts">
  import { ArrowLeft, ArrowRight, Flame } from '@lucide/svelte';
  import { route, navigate, link } from '../lib/router.svelte';
  import { t } from '../lib/i18n/i18n.svelte';
  import PuzzleSolver, { type SolveResult } from '../lib/ui/PuzzleSolver.svelte';
  import Num from '../lib/ui/Num.svelte';
  import { confetti } from '../lib/ui/confetti';
  import { currentRating, ensureBaseLoaded, nextOwnPuzzle, nextPuzzle, puzzleStreak, recordAttempt } from '../lib/db/puzzles';
  import { PUZZLE_THEMES, type Puzzle } from '../lib/domain/puzzle';

  const theme = $derived(route.query.get('theme') ?? 'mix');
  let puzzle = $state<Puzzle | null>(null);
  let rating = $state(0);
  let delta = $state<number | null>(null);
  let streak = $state(0);
  let done = $state(false);
  let empty = $state(false);
  let history = $state<boolean[]>([]);
  const seen = new Set<string>();

  async function next() {
    done = false;
    delta = null;
    await ensureBaseLoaded();
    rating = (await currentRating()).rating;
    streak = await puzzleStreak();
    const p = theme === 'own' ? await nextOwnPuzzle(seen) : await nextPuzzle(theme, rating);
    empty = !p;
    puzzle = p;
    if (p) seen.add(p.id);
  }

  $effect(() => { void theme; seen.clear(); history = []; void next(); });

  async function onDone(r: SolveResult) {
    if (!puzzle) return;
    done = true;
    const [after, d] = await recordAttempt(puzzle, r.solved, r.hints, r.ms, theme !== 'own');
    if (theme !== 'own') { delta = Math.round(d); rating = after.rating; }
    history = [...history.slice(-19), r.solved && r.hints === 0];
    streak = await puzzleStreak();
    if (r.solved && streak > 0 && streak % 5 === 0) confetti();
  }

  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    if (done && (e.key === 'Enter' || e.key === 'n' || e.key === ' ')) { e.preventDefault(); void next(); }
  }
</script>

<svelte:window onkeydown={onKey} />

<header class="top rise">
  <a class="btn icon ghost" href="/puzzles" use:link aria-label={t('puzzlesTitle')}><ArrowLeft size={18} /></a>
  <h1>{t('themeName', { theme })}</h1>
  <select class="input sm" value={theme} aria-label={t('puzzleThemes')} onchange={(e) => navigate(`/puzzles/train?theme=${(e.target as HTMLSelectElement).value}`, { replace: true })}>
    {#each ['mix', 'own', ...PUZZLE_THEMES] as th}<option value={th}>{t('themeName', { theme: th })}</option>{/each}
  </select>
</header>

{#if empty}
  <div class="card pad empty rise">
    <p>{theme === 'own' ? t('puzzleMyErrorsEmpty') : t('puzzleNoMore')}</p>
    <a class="btn primary" href={theme === 'own' ? '/import' : '/puzzles/packs'} use:link>{theme === 'own' ? t('homeAnalyze') : t('packsTitle')}</a>
  </div>
{:else if puzzle}
  {#key puzzle.id}
    <div class="rise" style="--i:1">
      <PuzzleSolver {puzzle} {onDone}>
        <div class="card pad info">
          {#if theme !== 'own'}
            <div class="rating">
              <span class="faint small">{t('progressPuzzleRating')}</span>
              <b class="num big"><Num value={rating} /></b>
              {#if delta != null}<span class="delta pop" class:up={delta >= 0}>{delta >= 0 ? '+' : ''}{delta}</span>{/if}
            </div>
          {/if}
          <div class="streak" class:hot={streak >= 3}><Flame size={18} /> <b class="num">{streak}</b> <span class="faint small">{t('puzzleStreakLabel')}</span></div>
          {#if history.length}
            <div class="dots" aria-label={t('sessionResults')}>{#each history as ok, i (i)}<i class:ok class="pop"></i>{/each}</div>
          {/if}
          <p class="faint small meta">#{puzzle.id.startsWith('own-') ? t('puzzleMyErrors') : puzzle.id} · {puzzle.rating}</p>
        </div>
        {#if done}
          <button class="btn primary lg next pop" onclick={next}>{t('next')} <ArrowRight size={18} /> <kbd>Enter</kbd></button>
        {/if}
      </PuzzleSolver>
    </div>
  {/key}
{:else}
  <div class="skeleton" style="height:60vh"></div>
{/if}

<style>
  .top { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .top h1 { flex: 1; margin: 0; font-size: 1.4rem; }
  .input.sm { width: auto; height: 38px; padding: 6px 10px; }
  .info { display: grid; gap: 12px; }
  .rating { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
  .rating .small { width: 100%; }
  .big { font-size: 2.2rem; font-family: var(--font-display); line-height: 1; }
  .delta { font-weight: 800; color: var(--bad-text); }
  .delta.up { color: var(--ok-text); }
  .streak { display: flex; align-items: center; gap: 6px; color: var(--text-3); }
  .streak.hot { color: var(--accent); }
  .dots { display: flex; gap: 5px; flex-wrap: wrap; }
  .dots i { width: 12px; height: 12px; border-radius: 4px; background: var(--bad); }
  .dots i.ok { background: var(--ok); }
  .small { font-size: 0.82rem; }
  .meta { margin: 0; }
  .next { width: 100%; justify-content: center; }
  .next kbd { margin-left: auto; opacity: 0.8; }
  .empty { display: grid; gap: 14px; justify-items: start; }
</style>
