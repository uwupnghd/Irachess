<script lang="ts">
  import { Flame, Puzzle, Repeat, Bot, Upload, ArrowRight, Sparkles, Target } from '@lucide/svelte';
  import { link } from '../lib/router.svelte';
  import { t, fmtRelative } from '../lib/i18n/i18n.svelte';
  import { loadDashboard, type Dashboard } from '../lib/services/progress';
  import { dataVersion } from '../lib/db/db.svelte';
  import { settings } from '../lib/stores/settings.svelte';
  import Num from '../lib/ui/Num.svelte';
  import Ring from '../lib/ui/Ring.svelte';
  import Sparkline from '../lib/ui/Sparkline.svelte';
  import GameCard from '../lib/ui/GameCard.svelte';

  let data = $state<Dashboard | null>(null);
  $effect(() => { void dataVersion.n; loadDashboard().then((d) => (data = d)); });

  const hour = new Date().getHours();
  const greet = hour < 6 ? 'greetNight' : hour < 13 ? 'greetMorning' : hour < 20 ? 'greetAfternoon' : 'greetNight';
  const lastAcc = $derived(data?.accuracy.at(-1)?.acc ?? null);
</script>

<section class="hero rise">
  <div>
    <p class="eyebrow">{t(greet)}</p>
    <h1>{t('homeTitle1')} <span class="grad-text">{t('homeTitle2')}</span></h1>
    <p class="muted lead">{t('homeLead')}</p>
    <div class="cta">
      <a class="btn primary lg" href="/import" use:link><Upload size={18} /> {t('homeAnalyze')}</a>
      <a class="btn lg" href="/puzzles/train?theme=mix" use:link><Puzzle size={18} /> {t('puzzleStart')}</a>
    </div>
  </div>
  <div class="goal card pad">
    <Ring value={Math.min(1, (data?.today ?? 0) / Math.max(1, settings.dailyGoal))} size={132} stroke={12}>
      <b class="num"><Num value={data?.today ?? 0} /></b><small>/ {settings.dailyGoal}</small>
    </Ring>
    <div>
      <h2><Target size={16} /> {t('homeDailyGoal')}</h2>
      <p class="muted">{t('homeDailyGoalHint')}</p>
      <p class="streak"><Flame size={18} /> <b class="num"><Num value={data?.streak ?? 0} /></b> {t('homeStreakDays', { n: data?.streak ?? 0 })}</p>
    </div>
  </div>
</section>

<section class="stats">
  <a class="stat card pad hover rise" style="--i:1" href="/progress" use:link>
    <span class="label">{t('homeLastAccuracy')}</span>
    <b class="big">{#if lastAcc != null}<Num value={lastAcc} digits={1} suffix="%" />{:else}—{/if}</b>
    {#if data && data.accuracy.length > 1}<Sparkline values={data.accuracy.slice(-20).map((a) => a.acc)} />{/if}
  </a>
  <a class="stat card pad hover rise" style="--i:2" href="/puzzles" use:link>
    <span class="label">{t('puzzleRating')}</span>
    <b class="big"><Num value={data?.rating ?? 0} /></b>
    {#if data && data.ratingHistory.length > 1}<Sparkline values={data.ratingHistory.slice(-40).map((r) => r.r)} />{/if}
  </a>
  <a class="stat card pad hover rise review" style="--i:3" href="/review" use:link>
    <span class="label"><Repeat size={14} /> {t('navReview')}</span>
    <b class="big"><Num value={data?.reviewDue ?? 0} /></b>
    <small class="muted">{t('homeReviewHint')}</small>
  </a>
  <a class="stat card pad hover rise" style="--i:4" href="/play" use:link>
    <span class="label"><Bot size={14} /> {t('navPlay')}</span>
    <b class="big"><Sparkles size={26} /></b>
    <small class="muted">{t('homePlayHint')}</small>
  </a>
</section>

<section class="recent">
  <div class="row-title">
    <h2>{t('homeRecent')}</h2>
    <a href="/games" use:link class="more">{t('seeAll')} <ArrowRight size={14} /></a>
  </div>
  {#if !data}
    <div class="grid">{#each [0, 1, 2] as i}<div class="skeleton" style="height:120px" data-i={i}></div>{/each}</div>
  {:else if !data.games.length}
    <div class="empty card pad rise">
      <h3>{t('gamesEmptyTitle')}</h3>
      <p class="muted">{t('gamesEmptyBody')}</p>
      <a class="btn primary" href="/import" use:link>{t('homeAnalyze')}</a>
    </div>
  {:else}
    <div class="grid">
      {#each data.games.slice(0, 6) as g, i (g.id)}
        <div class="rise" style="--i:{i}"><GameCard game={g} /></div>
      {/each}
    </div>
    {#if data.games[0]}<p class="faint updated">{t('homeLastGame')} {fmtRelative(data.games[0].createdAt)}</p>{/if}
  {/if}
</section>

<style>
  .hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 28px; align-items: center; margin-bottom: 28px; }
  .eyebrow { color: var(--accent); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; font-size: 0.78rem; margin-bottom: 8px; }
  h1 { font-size: clamp(2rem, 1.2rem + 2.6vw, 3.2rem); max-width: 16ch; }
  .lead { margin-top: 12px; max-width: 52ch; font-size: 1.05rem; }
  .cta { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 22px; }
  .goal { display: flex; align-items: center; gap: 22px; }
  .goal b { font: 700 2rem var(--font-display); }
  .goal small { color: var(--text-3); }
  .goal h2 { font-size: 1.05rem; display: flex; align-items: center; gap: 6px; }
  .goal p { margin-top: 6px; max-width: 24ch; }
  .streak { display: flex; align-items: center; gap: 6px; color: var(--accent-2); }
  .streak b { font-size: 1.1rem; }
  .stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-bottom: 32px; }
  .stat { display: grid; gap: 6px; color: var(--text); text-decoration: none; min-height: 140px; align-content: start; }
  .stat:hover { text-decoration: none; }
  .label { display: flex; align-items: center; gap: 6px; color: var(--text-2); font-size: 0.82rem; font-weight: 600; }
  .big { font: 700 2.1rem var(--font-display); letter-spacing: -0.03em; }
  .review .big { color: var(--accent); }
  .row-title { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 14px; }
  .more { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
  .empty { display: grid; gap: 10px; justify-items: start; }
  .updated { margin-top: 12px; font-size: 0.82rem; }
  @media (max-width: 1100px) { .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 760px) { .hero { grid-template-columns: 1fr; } .goal { justify-self: stretch; } }
</style>
