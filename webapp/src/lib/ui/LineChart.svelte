<script lang="ts">
  /** Línea de una serie con rejilla discreta, cruz + tooltip al pasar y tabla accesible. */
  let { points, label, fmt = (v: number) => String(Math.round(v)), xFmt = (i: number) => String(i + 1), yMin, yMax, height = 180 }: {
    points: number[];
    label: string;
    fmt?: (v: number) => string;
    xFmt?: (i: number) => string;
    yMin?: number;
    yMax?: number;
    height?: number;
  } = $props();

  let W = $state(600);
  const PL = 40, PR = 12, PT = 12, PB = 22;
  const lo = $derived(yMin ?? Math.floor((Math.min(...points) - 20) / 50) * 50);
  const hi = $derived(yMax ?? Math.ceil((Math.max(...points) + 20) / 50) * 50);
  const x = (i: number) => PL + (points.length < 2 ? (W - PL - PR) / 2 : (i / (points.length - 1)) * (W - PL - PR));
  const y = (v: number) => PT + (1 - (v - lo) / (hi - lo || 1)) * (height - PT - PB);
  const ticks = $derived([lo, (lo + hi) / 2, hi]);
  const d = $derived(points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(''));
  const area = $derived(points.length > 1 ? `${d}L${x(points.length - 1)},${height - PB}L${PL},${height - PB}Z` : '');

  let hover = $state<number | null>(null);
  function move(e: PointerEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const f = (e.clientX - r.left - PL) / Math.max(1, r.width - PL - PR);
    hover = Math.max(0, Math.min(points.length - 1, Math.round(f * (points.length - 1))));
  }
  const uid = Math.random().toString(36).slice(2, 8);
</script>

<div class="chart" bind:clientWidth={W}>
  <svg width={W} {height} role="img" aria-label={label} onpointermove={move} onpointerleave={() => (hover = null)}>
    <defs>
      <linearGradient id="lc-{uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="var(--accent)" stop-opacity="0.22" />
        <stop offset="1" stop-color="var(--accent)" stop-opacity="0" />
      </linearGradient>
    </defs>
    {#each ticks as tk}
      <line x1={PL} x2={W - PR} y1={y(tk)} y2={y(tk)} class="grid" />
      <text x={PL - 8} y={y(tk)} class="tick" text-anchor="end" dominant-baseline="middle">{fmt(tk)}</text>
    {/each}
    {#if points.length}
      <text x={PL} y={height - 4} class="tick">{xFmt(0)}</text>
      {#if points.length > 1}<text x={W - PR} y={height - 4} class="tick" text-anchor="end">{xFmt(points.length - 1)}</text>{/if}
    {/if}
    {#if area}<path d={area} fill="url(#lc-{uid})" class="fade" />{/if}
    <path {d} class="line" pathLength="1" />
    {#if points.length}
      {@const last = points.length - 1}
      <circle cx={x(last)} cy={y(points[last])} r="4.5" class="end" />
    {/if}
    {#if hover != null}
      <line x1={x(hover)} x2={x(hover)} y1={PT} y2={height - PB} class="cross" />
      <circle cx={x(hover)} cy={y(points[hover])} r="5" class="end" />
    {/if}
  </svg>
  {#if hover != null}
    <div class="tip" style:transform="translate({Math.min(W - 120, Math.max(0, x(hover) - 60))}px, {Math.max(0, y(points[hover]) - 58)}px)">
      <b class="num">{fmt(points[hover])}</b><span>{xFmt(hover)}</span>
    </div>
  {/if}
  <table class="sr-only">
    <caption>{label}</caption>
    <tbody>{#each points as v, i}<tr><th scope="row">{xFmt(i)}</th><td>{fmt(v)}</td></tr>{/each}</tbody>
  </table>
</div>

<style>
  .chart { position: relative; width: 100%; }
  svg { display: block; touch-action: pan-y; }
  .grid { stroke: var(--border); stroke-width: 1; }
  .tick { fill: var(--text-3); font-size: 11px; font-variant-numeric: tabular-nums; }
  .line { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; animation: draw 1.1s var(--ease-out) both; }
  .fade { animation: fade 1.1s var(--ease-out) both; }
  .end { fill: var(--accent); stroke: var(--surface-solid); stroke-width: 2; }
  .cross { stroke: var(--text-3); stroke-dasharray: 3 3; }
  .tip { position: absolute; left: 0; top: 0; width: 120px; pointer-events: none; display: grid; justify-items: center; padding: 6px 8px; border-radius: 10px; background: var(--surface-solid); border: 1px solid var(--border-strong); box-shadow: var(--shadow-pop); font-size: 0.78rem; color: var(--text-2); transition: transform 80ms linear; }
  .tip b { color: var(--text); font-size: 0.95rem; }
  @keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
  @keyframes fade { from { opacity: 0; } }
</style>
