<script lang="ts">
  import { Flame, Play, Package, Repeat, UserRound, Zap, Swords, Crown, Target, Sparkles } from '@lucide/svelte';
  import { link } from '../lib/router.svelte';
  import { t } from '../lib/i18n/i18n.svelte';
  import { loadDashboard, type Dashboard } from '../lib/services/progress';
  import { countPuzzles, ensureBaseLoaded, puzzleStreak } from '../lib/db/puzzles';
  import { dataVersion } from '../lib/db/db.svelte';
  import { settings } from '../lib/stores/settings.svelte';
  import Num from '../lib/ui/Num.svelte';
  import Ring from '../lib/ui/Ring.svelte';
  import Sparkline from '../lib/ui/Sparkline.svelte';
  import { PUZZLE_THEMES } from '../lib/domain/puzzle';

  const ICONS: Record<string, typeof Zap> = { mateIn1: Crown, mateIn2: Crown, mateIn3: Crown, backRankMate: Crown, fork: Swords, pin: Target, skewer: Target, endgame: Sparkles };

  let dash = $state<Dashboard | null>(null);
  let streak = $state(0);
  let counts = $state({ total: 0, own: 0 });

  $effect(() => {
    void dataVersion.n;
    (async () => {
      await ensureBaseLoaded();
      [dash, streak, counts] = await Promise.all([loadDashboard(), puzzleStreak(), countPuzzles()]);
    })();
  });
</script>

<header class="rise">
  <h1>{t('puzzlesTitle')}</h1>
  <p class="muted">{t('puzzlesLead')}</p>
</header>

<section class="hero card pad rise" style="--i:1">
  <div class="rating">
    <span class="eyebrow">{t('progressPuzzleRating')}</span>
    <b class="big num">{#if dash}<Num value={dash.rating} />{:else}—{/if}</b>
    {#if dash && dash.ratingHistory.length > 1}<Sparkline values={dash.ratingHistory.slice(-40).map((h) => h.r)} height={44} />{/if}
  </div>
  <div class="stat">
    <Ring value={dash ? Math.min(100, (dash.today / settings.dailyGoal) * 100) : 0} size={84} stroke={8}>
      <b class="num">{dash?.today ?? 0}/{settings.dailyGoal}</b>
    </Ring>
    <span class="faint">{t('homeDailyGoal')}</span>
  </div>
  <div class="stat">
    <span class="flame" class:hot={streak >= 5}><Flame size={30} /></span>
    <b class="num mid">{streak}</b>
    <span class="faint">{t('puzzleStreakLabel')}</span>
  </div>
  <a class="btn primary lg go" href="/puzzles/train?theme=mix" use:link><Play size={18} /> {t('puzzleStart')}</a>
</section>

<div class="quick rise" style="--i:2">
  <a class="card pad tile own" href="/puzzles/train?theme=own" use:link>
    <UserRound size={22} />
    <b>{t('puzzleMyErrors')}</b>
    <span class="faint">{counts.own ? t('ownCount', { count: counts.own }) : t('puzzleMyErrorsEmpty')}</span>
  </a>
  <a class="card pad tile" href="/review" use:link>
    <Repeat size={22} />
    <b>{t('navReview')}</b>
    <span class="faint">{t('reviewDue', { count: dash?.reviewDue ?? 0 })}</span>
  </a>
  <a class="card pad tile" href="/puzzles/packs" use:link>
    <Package size={22} />
    <b>{t('packsTitle')}</b>
    <span class="faint">{t('puzzleTotal', { count: counts.total })}</span>
  </a>
</div>

<h2 class="rise" style="--i:3">{t('puzzleThemes')}</h2>
<div class="themes">
  {#each PUZZLE_THEMES as th, i}
    {@const Icon = ICONS[th] ?? Zap}
    <a class="card theme rise" style="--i:{4 + i * 0.3}" href="/puzzles/train?theme={th}" use:link>
      <span class="ic"><Icon size={18} /></span>
      <span>{t('themeName', { theme: th })}</span>
    </a>
  {/each}
</div>

<style>
  header { margin-bottom: 18px; }
  header p { margin-top: 6px; }
  .hero { display: grid; grid-template-columns: 1.4fr 1fr 1fr auto; gap: 22px; align-items: center; margin-bottom: 16px; }
  .rating { display: grid; gap: 4px; }
  .eyebrow { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-3); font-weight: 700; }
  .big { font-family: var(--font-display); font-size: clamp(2.4rem, 5vw, 3.4rem); line-height: 1; }
  .mid { font-size: 1.6rem; font-family: var(--font-display); }
  .stat { display: grid; justify-items: center; gap: 6px; text-align: center; font-size: 0.85rem; }
  .flame { color: var(--text-3); transition: transform var(--t-med) var(--ease-spring); }
  .flame.hot { color: var(--accent); animation: flicker 1.6s ease-in-out infinite; }
  @keyframes flicker { 50% { transform: scale(1.12) rotate(-4deg); } }
  .quick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 26px; }
  .tile { display: grid; gap: 6px; color: var(--text); text-decoration: none; transition: transform var(--t-fast) var(--ease-out), border-color var(--t-fast); }
  .tile:hover { transform: translateY(-3px); border-color: var(--accent); }
  .tile.own { background: linear-gradient(135deg, var(--accent-soft), transparent 70%), var(--surface); }
  .tile span { font-size: 0.85rem; }
  h2 { font-size: 1.1rem; margin: 0 0 12px; }
  .themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; }
  .theme { display: flex; align-items: center; gap: 10px; padding: 14px; color: var(--text); text-decoration: none; font-weight: 600; transition: transform var(--t-fast) var(--ease-out), border-color var(--t-fast); }
  .theme:hover { transform: translateY(-2px); border-color: var(--accent-2); }
  .ic { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: var(--accent-soft); color: var(--accent); }
  @media (max-width: 900px) {
    .hero { grid-template-columns: 1fr 1fr; }
    .rating, .go { grid-column: 1 / -1; }
    .quick { grid-template-columns: 1fr; }
  }
</style>
