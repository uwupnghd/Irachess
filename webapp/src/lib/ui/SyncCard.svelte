<script lang="ts">
  import { RefreshCw, LogOut } from '@lucide/svelte';
  import { t, fmtRelative } from '../i18n/i18n.svelte';
  import { account, syncConfigured, sendCode, verifyCode, signOut, syncNow } from '../services/sync.svelte';
  import { toast } from './toast.svelte';

  let email = $state('');
  let code = $state('');
  let sent = $state(false);
  let busy = $state(false);
  const validEmail = $derived(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()));

  async function run(f: () => Promise<unknown>) {
    busy = true;
    try { await f(); } catch (e) { toast(t('errorGeneric', { error: (e as Error).message }), 'error'); } finally { busy = false; }
  }
  const send = () => run(async () => { await sendCode(email.trim()); sent = true; toast(t('accountCodeSent'), 'ok'); });
  const verify = () => run(async () => { await verifyCode(email.trim(), code); code = ''; sent = false; await sync(); });
  const sync = () => run(async () => { const [up, down] = await syncNow(); toast(t('accountSynced', { up, down }), 'ok'); });
</script>

{#if !syncConfigured}
  <p class="muted">{t('accountNotConfigured')}</p>
{:else if account.email}
  <p>{t('accountSignedIn', { email: account.email })}</p>
  {#if account.lastSync}<p class="faint small">{t('accountLastSync', { when: fmtRelative(account.lastSync) })}</p>{/if}
  <div class="row">
    <button class="btn sm primary" onclick={sync} disabled={busy || account.busy}><RefreshCw size={14} /> {t('accountSyncNow')}</button>
    <button class="btn sm ghost" onclick={signOut}><LogOut size={14} /> {t('accountSignOut')}</button>
  </div>
{:else}
  <p class="faint small">{t('accountHint')}</p>
  <form class="two" onsubmit={(e) => { e.preventDefault(); if (sent) verify(); else send(); }}>
    <label class="field"><span>{t('accountEmail')}</span><input class="input" type="email" bind:value={email} autocomplete="email" required readonly={sent} /></label>
    {#if sent}
      <label class="field"><span>{t('accountCode')}</span><input class="input num" bind:value={code} inputmode="numeric" autocomplete="one-time-code" maxlength="10" required /></label>
    {/if}
    <div class="row">
      {#if sent}
        <button class="btn sm primary" disabled={busy || code.trim().length < 6}>{t('accountVerify')}</button>
        <button type="button" class="btn sm ghost" onclick={() => { sent = false; code = ''; }}>{t('back')}</button>
      {:else}
        <button class="btn sm primary" disabled={busy || !validEmail}>{t('accountSendCode')}</button>
      {/if}
    </div>
  </form>
{/if}
