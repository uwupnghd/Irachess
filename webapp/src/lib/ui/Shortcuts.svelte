<script lang="ts">
  import Modal from './Modal.svelte';
  import { t } from '../i18n/i18n.svelte';
  let { onClose }: { onClose: () => void } = $props();
  const rows: [string, string][] = [
    ['Ctrl K', 'scPalette'], ['?', 'scHelp'], ['← →', 'scMoves'], ['↑ ↓', 'scFirstLast'], ['F', 'scFlip'],
    ['Espacio', 'scBest'], ['G H', 'navHome'], ['G G', 'navGames'], ['G P', 'navPuzzles'], ['G R', 'navReview'],
    ['G A', 'navRepertoire'], ['G E', 'navEndgames'], ['G V', 'navVision'], ['G J', 'navPlay'], ['G S', 'navProgress'], ['G I', 'navNewGame'],
  ];
</script>

<Modal title={t('scTitle')} {onClose}>
  <dl>
    {#each rows as [k, label]}
      <dt>{#each k.split(' ') as part}<kbd>{part}</kbd> {/each}</dt>
      <dd>{t(label)}</dd>
    {/each}
  </dl>
</Modal>

<style>
  dl { display: grid; grid-template-columns: auto 1fr; gap: 10px 18px; margin: 0; align-items: center; }
  dt { white-space: nowrap; }
  dd { margin: 0; color: var(--text-2); }
</style>
