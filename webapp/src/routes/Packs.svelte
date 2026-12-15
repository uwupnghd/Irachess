<script lang="ts">
  import { ArrowLeft, Check, Download, Trash2, WifiOff } from '@lucide/svelte';
  import { link } from '../lib/router.svelte';
  import { fmtNum, t } from '../lib/i18n/i18n.svelte';
  import { countPuzzles, deletePack, installPack, installedPacks, packIndex, type PackInfo } from '../lib/db/puzzles';
  import type { PackRow } from '../lib/db/db.svelte';
  import { toast } from '../lib/ui/toast.svelte';

  let index = $state<PackInfo[] | null>(null);
  let failed = $state(false);
  let installed = $state<Record<string, PackRow>>({});
  let busy = $state<Record<string, boolean>>({});
  let base = $state(0);

  async function refresh() {
    installed = Object.fromEntries((await installedPacks()).map((p) => [p.id, p]));
    const c = await countPuzzles();
    base = c.total - c.own - Object.values(installed).reduce((n, p) => n + p.count, 0);
  }

  $effect(() => {
    packIndex().then((i) => (index = i), () => (failed = true));
    void refresh();
  });

  const groups = $derived.by(() => {
    const m = new Map<string, PackInfo[]>();
    for (const p of index ?? []) m.set(p.theme, [...(m.get(p.theme) ?? []), p]);
    return [...m];
  });
  const used = $derived(Object.values(installed).reduce((n, p) => n + p.bytes, 0));

  async function toggle(p: PackInfo) {
    busy[p.id] = true;
    try {
      if (installed[p.id]) await deletePack(p.id);
      else { await installPack(p); toast(t('packInstalled', { count: p.count }), 'ok'); }
      await refresh();
    } catch (e) {
      toast(t('packError', { error: String(e) }), 'error');
    } finally {
      busy[p.id] = false;
    }
  }
</script>

<header class="top rise">
  <a class="btn icon ghost" href="/puzzles" use:link aria-label={t('puzzlesTitle')}><ArrowLeft size={18} /></a>
  <div>
    <h1>{t('packsTitle')}</h1>
    <p class="muted"><WifiOff size={14} /> {t('packsOfflineNote', { count: base })} · {t('packsUsed', { size: `${fmtNum(used / 1024 / 1024, 1)} MB` })}</p>
  </div>
</header>

{#if failed}
  <p class="card pad err">{t('packsIndexError')}</p>
{:else if !index}
  <div class="skeleton" style="height:300px"></div>
{:else}
  <div class="groups">
    {#each groups as [theme, packs], gi}
      <section class="card pad rise" style="--i:{gi * 0.5}">
        <h2>{t('themeName', { theme })}</h2>
        <ul>
          {#each packs as p}
            <li>
              <span class="lvl lvl-{p.id.slice(-1)}"></span>
              <span class="info"><b class="num">{p.min}–{p.max}</b><small class="faint">{t('packCount', { count: p.count, min: p.min, max: p.max })}</small></span>
              <button class="btn sm" class:ghost={!!installed[p.id]} disabled={busy[p.id]} onclick={() => toggle(p)} aria-label={installed[p.id] ? t('delete') : t('packDownload')}>
                {#if busy[p.id]}<span class="spinner"></span>{:else if installed[p.id]}<Check size={14} /> <Trash2 size={14} />{:else}<Download size={14} /> {fmtNum(p.bytes / 1024)} KB{/if}
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
{/if}

<style>
  .top { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 18px; }
  .top h1 { margin: 0 0 4px; }
  .top p { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 0; }
  .groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
  h2 { font-size: 1rem; margin: 0 0 10px; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  li { display: flex; align-items: center; gap: 12px; }
  .info { flex: 1; display: grid; }
  .lvl { width: 8px; align-self: stretch; border-radius: 4px; background: var(--accent-3); }
  .lvl-b { background: var(--accent-2); }
  .lvl-c { background: var(--accent); }
  .lvl-d { background: var(--bad); }
  .err { color: var(--bad-text); }
  .spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin 0.7s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
