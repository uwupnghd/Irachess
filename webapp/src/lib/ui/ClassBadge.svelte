<script lang="ts">
  import type { MoveClass } from '../domain/report';
  import { CLS_SYMBOL, clsColor, clsLabel } from './cls';
  let { cls, label = false, size = 'md' }: { cls: MoveClass; label?: boolean; size?: 'sm' | 'md' | 'lg' } = $props();
</script>

<span class="badge {size}" class:with-label={label} style:--cls={clsColor(cls)} title={clsLabel(cls)}>
  <b aria-hidden="true">{CLS_SYMBOL[cls]}</b>
  {#if label}<span>{clsLabel(cls)}</span>{:else}<span class="sr-only">{clsLabel(cls)}</span>{/if}
</span>

<style>
  .badge { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; color: var(--cls); }
  .badge b {
    display: grid; place-items: center; flex: none;
    width: 22px; height: 22px; border-radius: 50%;
    background: var(--cls); color: #fff; font-size: 0.68rem; letter-spacing: -0.04em;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--cls) 22%, transparent);
  }
  .sm b { width: 18px; height: 18px; font-size: 0.6rem; }
  .lg b { width: 34px; height: 34px; font-size: 0.95rem; }
  .lg { font-size: 1.05rem; }
</style>
