<script lang="ts">
  import { Repeat, PartyPopper, Brain, GraduationCap } from '@lucide/svelte';
  import { link } from '../lib/router.svelte';
  import { t, fmtRelative } from '../lib/i18n/i18n.svelte';
  import PuzzleSolver, { type SolveResult } from '../lib/ui/PuzzleSolver.svelte';
  import { dueCards, gradeCard, reviewStats } from '../lib/services/review';
  import { recordAttempt } from '../lib/db/puzzles';
  import { gradeOf, review, type Grade } from '../lib/domain/srs';
  import type { SrsRow } from '../lib/db/db.svelte';
  import type { Puzzle } from '../lib/domain/puzzle';
  import { confetti } from '../lib/ui/confetti';
  import { play } from '../lib/sound';

  type Item = { card: SrsRow; puzzle: Puzzle };
  let queue = $state<Item[]>([]);
  let cur = $state<Item | null>(null);
  let result = $state<SolveResult | null>(null);
  let suggested = $state<Grade>('good');
  let done = $state(0);
  let stats = $state<Awaited<ReturnType<typeof reviewStats>> | null>(null);
  let nextDue = $state<number | null>(null);
  let loading = $state(true);

  async function load() {
    queue = await dueCards();
    stats = await reviewStats();
    loading = false;
    advance();
  }
  void load();

  async function advance() {
    result = null;
    cur = queue.shift() ?? null;
    queue = [...queue];
    if (!cur) {
      stats = await reviewStats();
      if (done) { play('achievement'); confetti(); }
      const all = await dueCards(Date.now() + 365 * 86_400_000, 1);
      nextDue = all[0]?.card.due ?? null;
    }
  }

  async function onDone(r: SolveResult) {
    if (!cur) return;
    result = r;
    suggested = gradeOf(!r.revealed, r.mistakes, r.hints, r.ms);
    await recordAttempt(cur.puzzle, !r.revealed && r.mistakes === 0, r.hints, r.ms, false);
  }

  async function grade(g: Grade) {
    if (!cur || !result) return;
    const next = await gradeCard(cur.card, g);
    done++;
    // «Otra vez» vuelve a la cola de esta sesión.
    if (g === 'again') queue = [...queue, { card: next, puzzle: cur.puzzle }];
    await advance();
  }

  const GRADES: Grade[] = ['again', 'hard', 'good', 'easy'];
  const preview = (g: Grade) => {
    if (!cur) return '';
    const n = review(cur.card, g, Date.now());
    return g === 'again' ? '10 min' : t('days', { n: n.interval });
  };

  function onKey(e: KeyboardEvent) {
    if (!result) return;
    const i = ['1', '2', '3', '4'].indexOf(e.key);
    if (i >= 0) void grade(GRADES[i]);
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void grade(suggested); }
  }
</script>

<svelte:window onkeydown={onKey} />

<header class="top rise">
  <div>
    <h1>{t('navReview')}</h1>
    <p class="muted">{t('reviewLead')}</p>
  </div>
  {#if stats}
    <div class="chips">
      <span class="chip"><Repeat size={14} /> {t('reviewDue', { count: queue.length + (cur ? 1 : 0) })}</span>
      <span class="chip"><Brain size={14} /> {t('reviewLearning', { n: stats.learning })}</span>
      <span class="chip"><GraduationCap size={14} /> {t('reviewMastered', { n: stats.mastered })}</span>
    </div>
  {/if}
</header>

{#if loading}
  <div class="skeleton" style="height:60vh"></div>
{:else if cur}
  {#key cur.card.puzzleId + cur.card.lapses + cur.card.reps}
    <div class="rise" style="--i:1">
      <PuzzleSolver puzzle={cur.puzzle} {onDone}>
        <div class="card pad">
          <div class="progress"><i style:transform="scaleX({done / Math.max(1, done + queue.length + 1)})"></i></div>
          <p class="faint small">{t('reviewSession', { done, left: queue.length + 1 })}</p>
        </div>
        {#if result}
          <div class="card pad grades pop">
            <p class="small">{t('reviewHowWasIt')}</p>
            <div class="gr">
              {#each GRADES as g, i}
                <button class="btn g-{g}" class:primary={g === suggested} onclick={() => grade(g)}>
                  <b>{t(`grade.${g}`)}</b><small>{preview(g)}</small><kbd>{i + 1}</kbd>
                </button>
              {/each}
            </div>
          </div>
        {/if}
      </PuzzleSolver>
    </div>
  {/key}
{:else}
  <div class="card pad empty rise">
    <span class="big-ic"><PartyPopper size={34} /></span>
    <h2>{done ? t('reviewDone', { n: done }) : t('reviewNothing')}</h2>
    <p class="muted">{stats?.total ? (nextDue ? t('reviewNext', { when: fmtRelative(nextDue) }) : '') : t('reviewEmpty')}</p>
    <div class="row">
      <a class="btn primary" href="/puzzles/train?theme=own" use:link>{t('puzzleMyErrors')}</a>
      <a class="btn" href="/import" use:link>{t('homeAnalyze')}</a>
    </div>
  </div>
{/if}

<style>
  .top { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
  .top p { margin: 6px 0 0; }
  .chips { display: flex; gap: 8px; flex-wrap: wrap; }
  .chip { display: inline-flex; align-items: center; gap: 6px; }
  .small { font-size: 0.85rem; margin: 8px 0 0; }
  .grades .small { margin: 0 0 10px; }
  .gr { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
  .gr .btn { display: grid; justify-items: start; gap: 2px; text-align: left; padding: 10px 12px; position: relative; }
  .gr small { opacity: 0.75; font-weight: 500; }
  .gr kbd { position: absolute; right: 8px; top: 8px; font-size: 0.7rem; }
  .g-again b { color: var(--bad-text); }
  .g-hard b { color: var(--warn-text); }
  .g-easy b { color: var(--ok-text); }
  .btn.primary b { color: inherit; }
  .empty { display: grid; justify-items: center; text-align: center; gap: 10px; padding: 48px 20px; }
  .empty h2 { margin: 0; }
  .big-ic { display: grid; place-items: center; width: 72px; height: 72px; border-radius: 22px; background: var(--grad); color: var(--on-accent); animation: pop var(--t-slow) var(--ease-spring) both; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
</style>
