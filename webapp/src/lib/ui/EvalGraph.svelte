<script lang="ts">
  import type { MoveReport } from '../domain/report';
  import { isBad } from '../domain/report';
  import { CLS_HEX } from './cls';
  import { t } from '../i18n/i18n.svelte';

  /** whiteWins: n+1 valores (0–100); current: índice de posición (0 = inicio). */
  let { whiteWins, moves, current, total, onSelect }: {
    whiteWins: number[];
    moves: MoveReport[];
    current: number;
    total: number;
    onSelect: (i: number) => void;
  } = $props();

  let W = $state(600);
  const H = 96;
  const n = $derived(Math.max(1, total - 1));
  const x = (i: number) => (i / n) * W;
  const y = (w: number) => H - (w / 100) * H;
  const path = $derived(whiteWins.map((w, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(w).toFixed(1)}`).join(''));
  const area = $derived(whiteWins.length ? `${path}L${x(whiteWins.length - 1)},${H}L0,${H}Z` : '');
  const marks = $derived(moves.filter((m) => isBad(m.cls) || m.cls === 'brilliant' || m.cls === 'great'));

  let svg: SVGSVGElement;
  function pick(e: PointerEvent) {
    const r = svg.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * n);
    onSelect(Math.max(0, Math.min(whiteWins.length - 1, i)));
  }
  let dragging = false;
</script>

<div class="wrap" bind:clientWidth={W}>
<svg
  bind:this={svg}
  class="graph"
  viewBox="0 0 {W} {H}"
  role="slider"
  tabindex="0"
  aria-label={t('evalGraph')}
  aria-valuemin="0"
  aria-valuemax={total - 1}
  aria-valuenow={current}
  onpointerdown={(e) => { dragging = true; svg.setPointerCapture(e.pointerId); pick(e); }}
  onpointermove={(e) => dragging && pick(e)}
  onpointerup={() => (dragging = false)}
>
  <defs>
    <linearGradient id="eg-fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--eval-white)" stop-opacity="0.95" />
      <stop offset="1" stop-color="var(--eval-white)" stop-opacity="0.55" />
    </linearGradient>
  </defs>
  <rect width={W} height={H} fill="var(--eval-black)" />
  {#key total}
    <path class="area" d={area} fill="url(#eg-fill)" />
  {/key}
  <line x1="0" x2={W} y1={H / 2} y2={H / 2} class="mid" />
  <path class="line" d={path} pathLength="1" />
  {#each marks as m (m.ply)}
    <circle cx={x(m.ply + 1)} cy={y(whiteWins[m.ply + 1] ?? 50)} r="4.5" fill={CLS_HEX[m.cls]} class="dot" />
  {/each}
  <line class="cursor" x1={x(current)} x2={x(current)} y1="0" y2={H} />
</svg>
</div>

<style>
  .wrap { width: 100%; }
  .graph { width: 100%; height: 96px; border-radius: var(--r-md); cursor: crosshair; touch-action: none; display: block; overflow: hidden; box-shadow: inset 0 0 0 1px var(--border); }
  .area { transition: d 300ms var(--ease-out); animation: fade 600ms var(--ease-out) both; }
  .line { fill: none; stroke: var(--accent); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-dasharray: 1; stroke-dashoffset: 0; animation: draw 900ms var(--ease-out) both; }
  .mid { stroke: var(--text-3); stroke-width: 1; stroke-dasharray: 4 4; vector-effect: non-scaling-stroke; opacity: 0.5; }
  .cursor { stroke: var(--accent-2); stroke-width: 2; vector-effect: non-scaling-stroke; transition: transform var(--t-fast); }
  .dot { stroke: var(--surface-solid); stroke-width: 1.5; }
  @keyframes draw { from { stroke-dashoffset: 1; } }
  @keyframes fade { from { opacity: 0; } }
</style>
