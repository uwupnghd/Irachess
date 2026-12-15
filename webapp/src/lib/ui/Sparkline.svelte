<script lang="ts">
  let { values, height = 36 }: { values: number[]; height?: number } = $props();
  let w = $state(200);
  const pts = $derived.by(() => {
    if (values.length < 2) return '';
    const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
    return values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(height - 3 - ((v - min) / span) * (height - 6)).toFixed(1)}`).join(' ');
  });
  const uid = Math.random().toString(36).slice(2, 8);
</script>

<div class="spark" bind:clientWidth={w}>
  <svg width={w} {height} viewBox="0 0 {w} {height}" aria-hidden="true">
    <defs>
      <linearGradient id="sp-{uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="var(--accent)" stop-opacity="0.35" />
        <stop offset="1" stop-color="var(--accent)" stop-opacity="0" />
      </linearGradient>
    </defs>
    {#if pts}
      <polygon points="0,{height} {pts} {w},{height}" fill="url(#sp-{uid})" class="fill" />
      <polyline points={pts} fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" pathLength="1" class="line" />
    {/if}
  </svg>
</div>

<style>
  .spark { width: 100%; margin-top: auto; }
  .line { stroke-dasharray: 1; animation: draw 1s var(--ease-out) both; }
  .fill { animation: fade 1s var(--ease-out) both; }
  @keyframes draw { from { stroke-dashoffset: 1; } }
  @keyframes fade { from { opacity: 0; } }
</style>
