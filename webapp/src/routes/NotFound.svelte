<script lang="ts">
  import { link } from '../lib/router.svelte';
  import { t } from '../lib/i18n/i18n.svelte';
</script>

<section class="nf rise">
  <p class="big grad-text" aria-hidden="true">404</p>
  <h1>{t('notFoundTitle')}</h1>
  <p class="muted">{t('notFoundBody')}</p>
  <a class="btn primary" href="/" use:link>{t('navHome')}</a>
</section>

<style>
  .nf { display: grid; justify-items: center; text-align: center; gap: 12px; padding: 12vh 0; }
  .big { font-family: var(--font-display); font-size: clamp(5rem, 18vw, 10rem); font-weight: 800; line-height: 1; margin: 0; }
</style>
