<script lang="ts">
  import { Crosshair, RotateCcw, Trophy } from '@lucide/svelte';
  import { onDestroy } from 'svelte';
  import Board from '../lib/ui/Board.svelte';
  import { t, fmtNum } from '../lib/i18n/i18n.svelte';
  import { VisionGame, visionModes, topMisses, type VisionMode } from '../lib/domain/vision';
  import { makeSquare, parseSquare, type Color } from '../lib/chess/util';
  import { db, uuid, bump, type VisionRow } from '../lib/db/db.svelte';
  import { play } from '../lib/sound';
  import { confetti } from '../lib/ui/confetti';

  const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';
  let mode = $state<VisionMode>('time30');
  let sideChoice = $state<Color | 'random'>('white');
  let coords = $state(false);
  let phase = $state<'setup' | 'play' | 'done'>('setup');
  let game = $state<VisionGame | null>(null);
  let side = $state<Color>('white');
  let elapsed = $state(0);
  let flash = $state<Map<string, string> | undefined>();
  let rows = $state<VisionRow[]>([]);
  let record = $state(false);
  let raf = 0;
  let t0 = 0;
  // Contadores reactivos (la clase VisionGame no es reactiva).
  let score = $state(0);
  let errors = $state(0);
  let target = $state('');

  const load = async () => (rows = await (await db()).getAll('vision'));
  void load();

  const best = (m: VisionMode) => {
    const mine = rows.filter((r) => r.mode === m);
    if (m === 'hits20') { const ts = mine.filter((r) => r.ms).map((r) => r.ms!); return ts.length ? Math.min(...ts) : null; }
    return mine.length ? Math.max(...mine.map((r) => r.score)) : null;
  };
  const misses = $derived(topMisses(rows.map((r) => r.misses), 6));

  function start() {
    side = sideChoice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : sideChoice;
    game = new VisionGame(mode);
    score = 0; errors = 0; target = makeSquare(game.target);
    record = false;
    phase = 'play';
    play('start');
    t0 = performance.now();
    const tick = () => {
      elapsed = performance.now() - t0;
      if (game?.finished(elapsed)) return void end();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function tap(key: string) {
    if (phase !== 'play' || !game) return;
    const sq = parseSquare(key);
    if (sq == null) return;
    const ok = game.tap(sq);
    flash = new Map([[key, ok ? 'good' : 'bad']]);
    setTimeout(() => (flash = undefined), 260);
    play(ok ? 'tick' : 'wrong');
    score = game.score; errors = game.errors; target = makeSquare(game.target);
    if (game.finished(performance.now() - t0)) end();
  }

  async function end() {
    cancelAnimationFrame(raf);
    if (!game || phase !== 'play') return;
    phase = 'done';
    const ms = Math.round(performance.now() - t0);
    const prev = best(mode);
    const row: VisionRow = {
      id: uuid(), mode, side, coords, score: game.score, errors: game.errors, bestStreak: game.bestStreak,
      misses: game.misses.map(([a, b]) => [makeSquare(a), makeSquare(b)]), startedAt: Date.now() - ms, ms: mode === 'hits20' ? ms : undefined,
    };
    await (await db()).put('vision', row);
    record = prev == null ? game.score > 0 : mode === 'hits20' ? ms < prev : game.score > prev;
    if (record) { play('achievement'); confetti(); } else play('end');
    bump();
    await load();
  }

  onDestroy(() => cancelAnimationFrame(raf));

  const total = $derived(visionModes[mode].seconds ? visionModes[mode].seconds! * 1000 : null);
  const remaining = $derived(total ? Math.max(0, total - elapsed) : null);
  const modeLabel = (m: VisionMode) => t({ time30: 'visionMode30', time60: 'visionMode60', hits20: 'visionModeHits' }[m]);
  const fmtBest = (m: VisionMode) => { const b = best(m); return b == null ? '—' : m === 'hits20' ? `${fmtNum(b / 1000, 1)} s` : String(b); };
</script>

<header class="rise">
  <h1>{t('visionTitle')}</h1>
  <p class="muted">{t('visionIntro')}</p>
</header>

<div class="layout">
  <div class="boardbox rise" style="--i:1">
    <Board fen={EMPTY} orientation={side} coords={phase === 'play' ? coords : true} onSquare={tap} highlights={flash} label={t('visionTitle')} />
    {#if phase === 'play'}
      {#key target}
        <div class="target" aria-live="assertive"><span class="pop">{target}</span></div>
      {/key}
    {/if}
  </div>

  <aside class="card pad panel rise" style="--i:2">
    {#if phase === 'play' && game}
      <div class="live">
        {#if remaining != null}
          <div class="timer"><i style:transform="scaleX({remaining / (total ?? 1)})"></i></div>
          <b class="num clock">{Math.ceil(remaining / 1000)} s</b>
        {:else}
          <b class="num clock">{fmtNum(elapsed / 1000, 1)} s</b>
        {/if}
        <div class="counts">
          <span class="ok num">✓ {score}</span>
          <span class="bad num">✗ {errors}</span>
        </div>
        <p class="faint">{t('visionTapSquare', { square: target })}</p>
        <button class="btn sm ghost" onclick={end}>{t('cancel')}</button>
      </div>
    {:else}
      {#if phase === 'done' && game}
        <div class="result pop">
          {#if record}<p class="rec"><Trophy size={18} /> {t('visionNewRecord')}</p>{/if}
          <b class="num huge">{game.score}</b>
          <span class="faint">{t('visionErrors', { n: game.errors })} · {t('visionStreakBest', { n: game.bestStreak })}</span>
          {#if mode === 'hits20'}<span>{t('visionResultTime', { time: fmtNum(elapsed / 1000, 1) })}</span>{/if}
        </div>
      {/if}
      <h2>{t('visionMode')}</h2>
      <div class="seg">
        {#each ['time30', 'time60', 'hits20'] as const as m}
          <button aria-pressed={mode === m} onclick={() => (mode = m)}>{modeLabel(m)}</button>
        {/each}
      </div>
      <p class="faint small">{t('visionBest', { n: fmtBest(mode) })}</p>
      <h2>{t('visionSide')}</h2>
      <div class="seg">
        <button aria-pressed={sideChoice === 'white'} onclick={() => (sideChoice = 'white')}>{t('sideWhite')}</button>
        <button aria-pressed={sideChoice === 'black'} onclick={() => (sideChoice = 'black')}>{t('sideBlack')}</button>
        <button aria-pressed={sideChoice === 'random'} onclick={() => (sideChoice = 'random')}>{t('playRandom')}</button>
      </div>
      <label class="switch"><input type="checkbox" bind:checked={coords} /><span></span> {t('visionCoords')}</label>
      <button class="btn primary lg" onclick={start}>
        {#if phase === 'done'}<RotateCcw size={18} /> {t('visionAgain')}{:else}<Crosshair size={18} /> {t('visionStart')}{/if}
      </button>
      {#if misses.length}
        <h2>{t('visionMisses')}</h2>
        <div class="misses">{#each misses as [sq, n]}<span class="chip">{sq} <b>{n}</b></span>{/each}</div>
      {/if}
    {/if}
  </aside>
</div>

<style>
  header { margin-bottom: 18px; }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 340px); gap: 22px; align-items: start; }
  .boardbox { position: relative; width: min(100%, calc(100dvh - 160px)); justify-self: center; }
  .target { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; z-index: 5; }
  .target span { font-family: var(--font-display); font-size: clamp(3rem, 10vw, 7rem); font-weight: 800; color: #fff; text-shadow: 0 4px 30px rgba(0, 0, 0, 0.55), 0 0 2px rgba(0, 0, 0, 0.8); }
  .panel { display: grid; gap: 12px; }
  h2 { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-3); margin: 6px 0 0; }
  .small { font-size: 0.82rem; margin: 0; }
  .live { display: grid; gap: 12px; justify-items: center; text-align: center; }
  .timer { width: 100%; height: 8px; border-radius: 8px; background: var(--surface-2); overflow: hidden; }
  .timer i { display: block; height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent-2)); transform-origin: left; }
  .clock { font-size: 2.4rem; font-family: var(--font-display); }
  .counts { display: flex; gap: 22px; font-size: 1.4rem; font-weight: 800; }
  .ok { color: var(--ok-text); }
  .bad { color: var(--bad-text); }
  .result { display: grid; justify-items: center; gap: 4px; text-align: center; padding-bottom: 8px; border-bottom: 1px solid var(--border); }
  .huge { font-size: 4rem; font-family: var(--font-display); line-height: 1; background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .rec { display: flex; gap: 6px; align-items: center; color: var(--accent); font-weight: 800; margin: 0; }
  .misses { display: flex; flex-wrap: wrap; gap: 6px; }
  @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
</style>
