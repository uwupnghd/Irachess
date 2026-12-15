<script lang="ts">
  import type { Snippet } from 'svelte';
  /** Anillo de progreso (0–1) con trazo en degradado; anima stroke-dashoffset. */
  let { value, size = 56, stroke = 6, color = 'url(#ring-grad)', children }: { value: number; size?: number; stroke?: number; color?: string; children?: Snippet } = $props();
  const r = $derived((size - stroke) / 2);
  const c = $derived(2 * Math.PI * r);
  const uid = Math.random().toString(36).slice(2, 8);
</script>

<div class="ring" style:width="{size}px" style:height="{size}px">
  <svg width={size} height={size} viewBox="0 0 {size} {size}" aria-hidden="true">
    <defs>
      <linearGradient id="ring-grad-{uid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="var(--accent)" />
        <stop offset="1" stop-color="var(--accent-2)" />
      </linearGradient>
    </defs>
    <circle cx={size / 2} cy={size / 2} {r} fill="none" stroke="var(--surface-3)" stroke-width={stroke} />
    <circle
      class="arc"
      style:--c={c}
      cx={size / 2}
      cy={size / 2}
      {r}
      fill="none"
      stroke={color === 'url(#ring-grad)' ? `url(#ring-grad-${uid})` : color}
      stroke-width={stroke}
      stroke-linecap="round"
      stroke-dasharray={c}
      stroke-dashoffset={c * (1 - Math.max(0, Math.min(1, value)))}
      transform="rotate(-90 {size / 2} {size / 2})"
    />
  </svg>
  {#if children}<div class="inner">{@render children()}</div>{/if}
</div>

<style>
  .ring { position: relative; flex: none; }
  .arc { transition: stroke-dashoffset 900ms var(--ease-out); animation: ring-in 1s var(--ease-out) both; }
  @keyframes ring-in { from { stroke-dashoffset: var(--c, 999); } }
  .inner { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; line-height: 1.05; }
</style>
