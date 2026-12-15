<script lang="ts">
  import { FileUp } from '@lucide/svelte';
  import { navigate } from '../router.svelte';
  import { t } from '../i18n/i18n.svelte';

  /** Soltar un .pgn en la ventana, o pegar un PGN fuera de un campo de texto. */
  let over = $state(false);
  let depth = 0;
  const looksLikePgn = (s: string) => /\d+\.\s*[KQRBNa-hO]/.test(s) || /^\s*\[\w+\s+"/m.test(s);

  function open(text: string) {
    sessionStorage.setItem('irachess.pendingPgn', text);
    navigate('/import?pending=1');
  }
</script>

<svelte:window
  ondragenter={(e) => { if (e.dataTransfer?.types.includes('Files')) { depth++; over = true; } }}
  ondragleave={() => { depth = Math.max(0, depth - 1); if (!depth) over = false; }}
  ondragover={(e) => e.dataTransfer?.types.includes('Files') && e.preventDefault()}
  ondrop={async (e) => {
    depth = 0; over = false;
    const f = e.dataTransfer?.files[0];
    if (!f) return;
    e.preventDefault();
    if (f.size > 2 * 1024 * 1024) return;
    open(await f.text());
  }}
/>
<svelte:document
  onpaste={(e) => {
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, [contenteditable="true"]')) return;
    const text = e.clipboardData?.getData('text') ?? '';
    if (looksLikePgn(text)) { e.preventDefault(); open(text); }
  }}
/>

{#if over}
  <div class="drop" aria-hidden="true">
    <div class="inner"><FileUp size={42} /><b>{t('dropPgn')}</b></div>
  </div>
{/if}

<style>
  .drop { position: fixed; inset: 0; z-index: 900; display: grid; place-items: center; background: color-mix(in srgb, var(--bg) 70%, transparent); pointer-events: none; animation: fade var(--t-fast) both; }
  .inner { display: grid; justify-items: center; gap: 14px; padding: 48px 64px; border-radius: 28px; border: 2px dashed var(--accent); background: var(--accent-soft); color: var(--text); font-size: 1.2rem; animation: pop 340ms var(--ease-spring) both; }
  @keyframes fade { from { opacity: 0; } }
</style>
