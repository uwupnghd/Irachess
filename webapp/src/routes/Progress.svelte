<script lang="ts">
  import { TrendingUp, TrendingDown, Minus, Award, Lock, CalendarDays, Clock, Crosshair } from '@lucide/svelte';
  import { link } from '../lib/router.svelte';
  import { t, fmtNum, fmtDate } from '../lib/i18n/i18n.svelte';
  import { loadDashboard, loadProgress, type Dashboard, type ProgressData } from '../lib/services/progress';
  import { achievementStates, type AchievementState } from '../lib/services/achievements';
  import { dataVersion } from '../lib/db/db.svelte';
  import { startOfDay } from '../lib/domain/stats';
  import { MOVE_CLASSES } from '../lib/domain/report';
  import LineChart from '../lib/ui/LineChart.svelte';
  import ClassBadge from '../lib/ui/ClassBadge.svelte';
  import Num from '../lib/ui/Num.svelte';

  let dash = $state<Dashboard | null>(null);
  let prog = $state<ProgressData | null>(null);
  let achs = $state<AchievementState[]>([]);

  $effect(() => {
    void dataVersion.n;
    Promise.all([loadDashboard(), loadProgress(), achievementStates()]).then(([a, b, c]) => { dash = a; prog = b; achs = c; });
  });

  const acc = $derived(dash?.accuracy.slice(-60) ?? []);
  const ratings = $derived(dash?.ratingHistory.slice(-200) ?? []);
  const empty = $derived(!!dash && !dash.games.length && !dash.ratingHistory.length);
  const errMax = $derived(prog ? Math.max(1, ...Object.values(prog.errorTypes)) : 1);
  const unlocked = $derived(achs.filter((a) => a.unlockedAt).length);
  const errKey = { tactical: 'errTactical', opening: 'errOpening', endgame: 'errEndgame', other: 'errOther' } as const;
  const errLink = { tactical: '/puzzles/train?theme=mix', opening: '/repertoire', endgame: '/endgames', other: '/review' } as const;
  const phaseKey = { opening: 'phaseOpening', middlegame: 'phaseMiddlegame', endgame: 'phaseEndgame' } as const;
  const weekDays = $derived(prog ? Array.from({ length: 7 }, (_, i) => prog!.week.from + i * 86_400_000) : []);
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
  const trend = (a: number | null, b: number | null) => (a == null || b == null ? 0 : Math.sign(Math.round(a - b)));
</script>

<header class="rise">
  <h1>{t('progressTitle')}</h1>
</header>

{#if empty}
  <div class="card pad rise"><p class="muted">{t('progressEmpty')}</p><a class="btn primary" href="/import" use:link>{t('homeAnalyze')}</a></div>
{:else if dash && prog}
  {@const w = prog.week}
  <section class="card pad week rise" style="--i:1" aria-labelledby="wk">
    <div class="wk-head">
      <h2 id="wk"><CalendarDays size={18} /> {t('weekTitle')}</h2>
      <span class="faint small">{t('weekFrom', { date: fmtDate(w.from, { day: 'numeric', month: 'long' }) })}</span>
    </div>
    <div class="kpis">
      <div class="kpi">
        <span class="faint small">{t('weekGames')}</span>
        <b class="num"><Num value={w.games} /></b>
        <span class="faint small">{t('weekPrev', { n: w.prevGames })}</span>
      </div>
      <div class="kpi">
        <span class="faint small">{t('summaryAccuracy')}</span>
        <b class="num">{w.acc == null ? '—' : fmtNum(w.acc)}{#if w.acc != null}<small>%</small>{/if}
          {#if trend(w.acc, w.prevAcc) > 0}<TrendingUp size={18} class="up" />{:else if trend(w.acc, w.prevAcc) < 0}<TrendingDown size={18} class="down" />{:else}<Minus size={16} class="faint" />{/if}
        </b>
        <span class="faint small">{w.prevAcc == null ? '' : t('weekPrevAcc', { acc: fmtNum(w.prevAcc) })}</span>
      </div>
      <div class="kpi">
        <span class="faint small">{t('navPuzzles')}</span>
        <b class="num"><Num value={w.puzzles} /></b>
        <span class="faint small">{w.solvedPct == null ? '' : t('weekSolved', { pct: fmtNum(w.solvedPct) })}</span>
      </div>
      <div class="kpi">
        <span class="faint small">{t('progressPuzzleRating')}</span>
        <b class="num" class:up={w.ratingDelta > 0} class:down={w.ratingDelta < 0}>{w.ratingDelta > 0 ? '+' : ''}{Math.round(w.ratingDelta)}</b>
        <span class="faint small">{t('weekReviews', { n: w.reviews })}</span>
      </div>
    </div>
    <div class="days" aria-label={t('weekActiveDays', { n: w.activeDays })}>
      {#each weekDays as d, i}
        <span class="day" class:on={w.days.includes(startOfDay(d + 3_600_000 * 3))} style="--i:{i}">{fmtDate(d, { weekday: 'narrow' })}</span>
      {/each}
      <span class="faint small">{t('weekActiveDays', { n: w.activeDays })}</span>
    </div>
    {#if w.topError}
      <p class="advice">{t('weekAdvice', { type: t(errKey[w.topError]).toLowerCase() })} <a href={errLink[w.topError]} use:link>{t('weekPractice')} →</a></p>
    {/if}
  </section>

  <div class="grid">
    <section class="card pad rise" style="--i:2">
      <h2>{t('progressAccuracy')}</h2>
      {#if acc.length}
        <LineChart points={acc.map((a) => a.acc)} yMin={0} yMax={100} label={t('progressAccuracy')} fmt={(v) => `${Math.round(v)}%`} xFmt={(i) => fmtDate(acc[i].t, { day: 'numeric', month: 'short' })} />
      {:else}<p class="faint">{t('progressEmpty')}</p>{/if}
    </section>

    <section class="card pad rise" style="--i:3">
      <h2>{t('progressPuzzleRating')} <b class="num accent">{Math.round(dash.rating)}</b></h2>
      {#if ratings.length > 1}
        <LineChart points={ratings.map((r) => r.r)} label={t('progressPuzzleRating')} xFmt={(i) => fmtDate(ratings[i].t, { day: 'numeric', month: 'short' })} />
      {:else}<p class="faint">{t('progressEmpty')}</p>{/if}
    </section>

    <section class="card pad rise" style="--i:4">
      <h2>{t('progressErrorTypes')}</h2>
      <ul class="bars">
        {#each Object.entries(prog.errorTypes) as [k, n]}
          <li>
            <span>{t(errKey[k as keyof typeof errKey])}</span>
            <span class="track"><i style:transform="scaleX({n / errMax})"></i></span>
            <b class="num">{n}</b>
          </li>
        {/each}
      </ul>
      {#if prog.timeTrouble.errorsTotal}
        <p class="faint small tt"><Clock size={14} /> {t('timeTrouble', { pct: pct(prog.timeTrouble.errorsLowClock, prog.timeTrouble.errorsTotal) })}</p>
      {/if}
    </section>

    <section class="card pad rise" style="--i:5">
      <h2>{t('summaryPhases')}</h2>
      <ul class="bars">
        {#each Object.entries(prog.byPhase) as [k, s]}
          <li>
            <span>{t(phaseKey[k as keyof typeof phaseKey])}</span>
            <span class="track"><i class="alt" style:transform="scaleX({s.n ? s.acc / 100 : 0})"></i></span>
            <b class="num">{s.n ? `${Math.round(s.acc)}%` : '—'}</b>
          </li>
        {/each}
      </ul>
      <div class="classes">
        {#each MOVE_CLASSES as c}
          {#if prog.classCounts[c]}<span class="cc"><ClassBadge cls={c} size="sm" /><b class="num">{prog.classCounts[c]}</b></span>{/if}
        {/each}
      </div>
      <p class="faint small tt"><Crosshair size={14} /> {t('progressVision', { best: prog.visionBest, sessions: prog.visionSessions })}</p>
    </section>
  </div>

  {#if prog.openings.length}
    <section class="card pad rise" style="--i:6">
      <h2>{t('progressOpenings')}</h2>
      <div class="table-wrap">
        <table class="openings">
          <thead><tr><th>{t('summaryOpening')}</th><th class="num">#</th><th>{t('weekResults')}</th><th class="num">{t('summaryAccuracy')}</th></tr></thead>
          <tbody>
            {#each prog.openings.slice(0, 12) as o}
              {@const tot = o.wins + o.draws + o.losses}
              <tr>
                <td>{o.family}</td>
                <td class="num">{o.games}</td>
                <td>
                  {#if tot}
                    <div class="wdl" title={t('openingStats', { games: o.games, win: pct(o.wins, tot), draw: pct(o.draws, tot), loss: pct(o.losses, tot) })}>
                      {#if o.wins}<i class="w" style:flex={o.wins}></i>{/if}{#if o.draws}<i class="d" style:flex={o.draws}></i>{/if}{#if o.losses}<i class="l" style:flex={o.losses}></i>{/if}
                    </div>
                    <small class="faint num">{pct(o.wins, tot)}% · {pct(o.draws, tot)}% · {pct(o.losses, tot)}%</small>
                  {:else}<small class="faint">—</small>{/if}
                </td>
                <td class="num">{o.acc == null ? '—' : `${Math.round(o.acc)}%`}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
  {/if}

  <section class="rise" style="--i:7">
    <h2 class="ach-title"><Award size={18} /> {t('achievementsTitle')} <span class="faint num">{unlocked}/{achs.length}</span></h2>
    <div class="achs">
      {#each achs as a, i}
        <div class="ach card" class:got={a.unlockedAt} style="--i:{i * 0.15}">
          <span class="medal">{#if a.unlockedAt}<Award size={22} />{:else}<Lock size={18} />{/if}</span>
          <b>{t(`ach.${a.id}`)}</b>
          <small class="faint">{t(`ach.${a.id}.d`)}</small>
          {#if a.unlockedAt}
            <small class="when">{fmtDate(a.unlockedAt)}</small>
          {:else}
            <span class="track thin"><i style:transform="scaleX({a.progress / a.goal})"></i></span>
          {/if}
        </div>
      {/each}
    </div>
  </section>
{:else}
  <div class="skeleton" style="height:60vh"></div>
{/if}

<style>
  header { margin-bottom: 18px; }
  h2 { font-size: 1rem; margin: 0 0 14px; display: flex; align-items: center; gap: 8px; }
  .small { font-size: 0.8rem; }
  .accent { color: var(--accent); margin-left: auto; }
  .week { margin-bottom: 16px; background: linear-gradient(120deg, var(--accent-soft), transparent 60%), var(--surface); }
  .wk-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 6px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin: 6px 0 16px; }
  .kpi { display: grid; gap: 2px; }
  .kpi b { font-family: var(--font-display); font-size: 1.9rem; display: flex; align-items: center; gap: 6px; }
  .kpi small { font-size: 1rem; }
  :global(.up) { color: var(--ok-text); }
  :global(.down) { color: var(--bad-text); }
  b.up { color: var(--ok-text); }
  b.down { color: var(--bad-text); }
  .days { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .day { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; font-size: 0.75rem; font-weight: 700; background: var(--surface-2); color: var(--text-3); text-transform: uppercase; }
  .day.on { background: var(--grad); color: var(--on-accent); animation: pop var(--t-med) var(--ease-spring) both; animation-delay: calc(var(--i) * 50ms); }
  .advice { margin: 14px 0 0; }
  .advice a { color: var(--accent); font-weight: 700; text-decoration: none; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr)); gap: 16px; margin-bottom: 16px; }
  .bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .bars li { display: grid; grid-template-columns: 120px 1fr 48px; align-items: center; gap: 10px; font-size: 0.9rem; }
  .bars b { text-align: right; }
  .track { height: 10px; border-radius: 6px; background: var(--surface-2); overflow: hidden; display: block; }
  .track.thin { height: 6px; width: 100%; }
  .track i { display: block; height: 100%; border-radius: 4px; background: var(--accent); transform-origin: left; transition: transform 700ms var(--ease-out); }
  .track i.alt { background: var(--accent-2); }
  .tt { display: flex; gap: 6px; align-items: center; margin: 14px 0 0; }
  .classes { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
  .cc { display: inline-flex; align-items: center; gap: 6px; }
  .table-wrap { overflow-x: auto; }
  .openings { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
  .openings th { text-align: left; font-weight: 600; color: var(--text-3); font-size: 0.78rem; padding: 6px 8px; border-bottom: 1px solid var(--border); }
  .openings td { padding: 8px; border-bottom: 1px solid var(--border); }
  .openings .num { text-align: right; }
  .wdl { display: flex; gap: 2px; height: 10px; width: 160px; border-radius: 5px; overflow: hidden; margin-bottom: 2px; }
  .wdl i { display: block; }
  .wdl .w { background: var(--ok); }
  .wdl .d { background: var(--text-3); }
  .wdl .l { background: var(--bad); }
  .ach-title { margin-top: 8px; }
  .ach-title span { margin-left: 4px; font-weight: 600; }
  .achs { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
  .ach { display: grid; gap: 4px; padding: 14px; opacity: 0.72; animation: rise var(--t-slow) var(--ease-out) both; animation-delay: calc(var(--i) * 60ms); }
  .ach.got { opacity: 1; border-color: color-mix(in oklab, var(--accent) 45%, transparent); }
  .medal { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--surface-2); color: var(--text-3); margin-bottom: 4px; }
  .got .medal { background: var(--grad); color: var(--on-accent); box-shadow: 0 8px 24px -8px var(--accent); }
  .when { color: var(--accent); font-weight: 600; }
  @media (max-width: 760px) { .kpis { grid-template-columns: 1fr 1fr; } .bars li { grid-template-columns: 96px 1fr 44px; } }
</style>
