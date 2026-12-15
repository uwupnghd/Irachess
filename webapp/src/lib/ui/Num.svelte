<script lang="ts">
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import { reducedMotion } from '../stores/settings.svelte';
  import { fmtNum } from '../i18n/i18n.svelte';
  /** Número que sube con animación (contador). */
  let { value, digits = 0, suffix = '' }: { value: number; digits?: number; suffix?: string } = $props();
  const tween = new Tween(0, { duration: 900, easing: cubicOut });
  $effect(() => { tween.set(value, { duration: reducedMotion() ? 0 : 900 }); });
</script>

<span class="num">{fmtNum(tween.current, digits)}{suffix}</span>
