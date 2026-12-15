<script lang="ts">
  import type { Snippet } from 'svelte';
  import { X } from '@lucide/svelte';
  import { t } from '../i18n/i18n.svelte';
  let { title, onClose, children, wide = false }: { title: string; onClose: () => void; children: Snippet; wide?: boolean } = $props();
  let dialog: HTMLDivElement;
  $effect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialog?.querySelector<HTMLElement>('input, button, [tabindex]')?.focus();
    return () => prev?.focus();
  });
</script>

<div class="overlay" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()} onkeydown={(e) => e.key === 'Escape' && onClose()}>
  <div class="modal card glass" class:wide role="dialog" aria-modal="true" aria-label={title} bind:this={dialog}>
    <header>
      <h2>{title}</h2>
      <button class="btn ghost icon sm" onclick={onClose} aria-label={t('close')}><X size={18} /></button>
    </header>
    {@render children()}
  </div>
</div>

<style>
  .overlay { position: fixed; inset: 0; z-index: 500; display: grid; place-items: start center; padding: 10vh 16px 16px; background: rgba(4, 6, 14, 0.55); animation: fade var(--t-med) both; }
  .modal { width: min(560px, 100%); max-height: 80vh; overflow: auto; padding: 20px; animation: modal-in 340ms var(--ease-spring) both; background: color-mix(in srgb, var(--surface-solid) 92%, transparent); }
  .modal.wide { width: min(760px, 100%); }
  header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
  @keyframes fade { from { opacity: 0; } }
  @keyframes modal-in { from { opacity: 0; transform: translateY(14px) scale(0.97); } }
</style>
