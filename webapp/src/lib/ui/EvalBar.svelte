<script lang="ts">
  import { evalLabel, winPercent } from '../domain/win';
  import type { Color } from '../chess/util';
  /** Evaluación desde las blancas. */
  /** win: probabilidad de las blancas si ya se conoce (p. ej. tras un mate). */
  let { cp = null, mate = null, win = null, orientation = 'white' }: { cp?: number | null; mate?: number | null; win?: number | null; orientation?: Color } = $props();
  const white = $derived(win ?? (mate === 0 ? 50 : winPercent(cp, mate)));
  const text = $derived(evalLabel(cp, mate));
</script>

<div class="bar" class:flip={orientation === 'black'} role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(white)} aria-label={text}>
  <i style:transform="scaleY({white / 100})"></i>
  <span class:top={white < 50}>{text}</span>
</div>

<style>
  .bar { position: relative; width: 26px; height: 100%; border-radius: 8px; overflow: hidden; background: var(--eval-black); box-shadow: inset 0 0 0 1px var(--border); }
  i { position: absolute; inset: 0; background: var(--eval-white); transform-origin: bottom; transition: transform 520ms var(--ease-out); }
  .flip i { transform-origin: top; }
  span { position: absolute; left: 0; right: 0; bottom: 6px; text-align: center; font-size: 0.62rem; font-weight: 800; color: var(--eval-black); font-variant-numeric: tabular-nums; letter-spacing: -0.03em; }
  span.top { bottom: auto; top: 6px; color: var(--eval-white); }
  .flip span { bottom: auto; top: 6px; }
  .flip span.top { top: auto; bottom: 6px; }
</style>
