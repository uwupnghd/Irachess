<script lang="ts">
  import { ClipboardPaste, FileUp, Globe, Loader } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { navigate, route } from '../lib/router.svelte';
  import { t } from '../lib/i18n/i18n.svelte';
  import { parseGames, PgnImportError, header, type ParsedGame } from '../lib/domain/pgn';
  import { addGames } from '../lib/db/games';
  import { analyseGame } from '../lib/services/analysis.svelte';
  import { fetchChessCom, fetchLichess, OnlineError, validUsername, type OnlineGame } from '../lib/services/online';
  import { settings } from '../lib/stores/settings.svelte';
  import { toast } from '../lib/ui/toast.svelte';
  import type { Color } from '../lib/chess/util';

  let tab = $state<'paste' | 'online'>('paste');
  let text = $state('');
  let error = $state('');
  let side = $state<Color | 'auto' | 'none'>('auto');
  let parsed = $state<ParsedGame[]>([]);

  let service = $state<'lichess' | 'chesscom'>(settings.chesscomUser && !settings.lichessUser ? 'chesscom' : 'lichess');
  let username = $state(settings.lichessUser || settings.chesscomUser || '');
  let max = $state(20);
  let busy = $state(false);
  let remember = $state(true);

  onMount(() => {
    if (route.query.get('pending')) {
      const p = sessionStorage.getItem('irachess.pendingPgn');
      sessionStorage.removeItem('irachess.pendingPgn');
      if (p) { text = p; validate(); }
    }
  });

  const errText = (e: unknown) => {
    if (e instanceof PgnImportError) {
      const map: Record<string, string> = { empty: 'importErrorEmpty', tooLarge: 'importErrorTooLarge', noMoves: 'importErrorNoMoves', tooManyGames: 'importErrorTooManyGames', illegalMove: 'importErrorIllegal', badFen: 'importErrorBadFen', tooLong: 'importErrorTooLong' };
      return t(map[e.code], { game: (e.game ?? 0) + 1, ply: Math.floor((e.ply ?? 0) / 2) + 1, san: e.san ?? '' });
    }
    if (e instanceof OnlineError) return t({ notFound: 'onlineNotFound', rateLimited: 'onlineRateLimited', network: 'onlineNetwork' }[e.code]);
    return t('errorGeneric', { error: String(e) });
  };

  function validate() {
    error = '';
    parsed = [];
    if (!text.trim()) return;
    try { parsed = parseGames(text); } catch (e) { error = errText(e); }
  }

  /** Adivina tu color por los usuarios vinculados. */
  function guessSide(g: ParsedGame): Color | null {
    if (side === 'white' || side === 'black') return side;
    if (side === 'none') return null;
    const me = [settings.lichessUser, settings.chesscomUser].filter(Boolean).map((u) => u.toLowerCase());
    if (me.includes(header(g, 'White').toLowerCase())) return 'white';
    if (me.includes(header(g, 'Black').toLowerCase())) return 'black';
    return null;
  }

  async function importPgn() {
    validate();
    if (!parsed.length) return;
    const added = await addGames(parsed.map((g) => ({ game: g, source: 'pgn' as const, userSide: guessSide(g) })));
    finish(added.map((a) => a.id), parsed.length);
  }

  function finish(ids: string[], total: number) {
    toast(t('importedCount', { count: ids.length }), ids.length ? 'ok' : 'info');
    if (ids.length === 1) {
      void analyseGame(ids[0]);
      navigate(`/analysis/${ids[0]}`);
    } else if (ids.length > 1) {
      for (const id of ids.slice(0, 5)) void analyseGame(id);
      navigate('/games');
    } else if (total) navigate('/games');
  }

  async function openFile(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { error = t('importErrorTooLarge'); return; }
    text = await f.text();
    validate();
  }

  async function importOnline() {
    error = '';
    if (!validUsername(username.trim())) { error = t('onlineNotFound'); return; }
    busy = true;
    try {
      const games: OnlineGame[] = service === 'lichess' ? await fetchLichess(username.trim(), max) : await fetchChessCom(username.trim(), max);
      if (remember) {
        if (service === 'lichess') settings.lichessUser = username.trim();
        else settings.chesscomUser = username.trim();
      }
      const added = await addGames(games.map((g) => ({ game: g.game, source: service, externalId: g.externalId, userSide: g.userSide })));
      finish(added.map((a) => a.id), games.length);
    } catch (e) {
      error = errText(e);
    } finally {
      busy = false;
    }
  }
</script>

<header class="rise">
  <h1>{t('importTitle')}</h1>
  <p class="muted">{t('importLead')}</p>
</header>

<div class="seg tabs rise" style="--i:1" role="tablist">
  <button role="tab" aria-selected={tab === 'paste'} onclick={() => (tab = 'paste')}><ClipboardPaste size={15} /> {t('actionPastePgn')}</button>
  <button role="tab" aria-selected={tab === 'online'} onclick={() => (tab = 'online')}><Globe size={15} /> {t('actionImportOnline')}</button>
</div>

{#if tab === 'paste'}
  <section class="card pad grid rise" style="--i:2">
    <label class="field">
      <span>{t('importHint')}</span>
      <textarea class="input" rows="12" bind:value={text} oninput={validate} placeholder={'[White "…"]\n[Black "…"]\n\n1. e4 e5 2. Nf3 …'} spellcheck="false"></textarea>
    </label>
    <div class="row">
      <label class="btn file"><FileUp size={16} /> {t('actionOpenFile')}<input type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" onchange={openFile} hidden /></label>
      <span class="faint">{t('importDropHint')}</span>
    </div>
    <fieldset class="side">
      <legend>{t('importWhichSide')}</legend>
      <div class="seg">
        {#each [['auto', 'sideAuto'], ['white', 'sideWhite'], ['black', 'sideBlack'], ['none', 'sideUnknown']] as [v, k]}
          <button type="button" aria-pressed={side === v} onclick={() => (side = v as typeof side)}>{t(k)}</button>
        {/each}
      </div>
    </fieldset>
    {#if parsed.length}
      <p class="ok pop">{t('importReady', { count: parsed.length })} {#if parsed.length === 1}— {header(parsed[0], 'White')} vs {header(parsed[0], 'Black')}{/if}</p>
    {/if}
    {#if error}<p class="err pop" role="alert">{error}</p>{/if}
    <div><button class="btn primary lg" disabled={!parsed.length} onclick={importPgn}>{t('importAndAnalyze')}</button></div>
  </section>
{:else}
  <section class="card pad grid rise" style="--i:2">
    <div class="seg">
      <button aria-pressed={service === 'lichess'} onclick={() => { service = 'lichess'; username = settings.lichessUser || username; }}>Lichess</button>
      <button aria-pressed={service === 'chesscom'} onclick={() => { service = 'chesscom'; username = settings.chesscomUser || username; }}>Chess.com</button>
    </div>
    <div class="two">
      <label class="field"><span>{t('onlineUsername')}</span><input class="input" bind:value={username} autocomplete="off" spellcheck="false" onkeydown={(e) => e.key === 'Enter' && importOnline()} /></label>
      <label class="field"><span>{t('onlineMax')}</span>
        <select class="input" bind:value={max}>{#each [10, 20, 50, 100] as n}<option value={n}>{n}</option>{/each}</select>
      </label>
    </div>
    <label class="check"><input type="checkbox" bind:checked={remember} /> {t('onlineRemember')}</label>
    <p class="faint small">{t('onlinePrivacy')}</p>
    {#if error}<p class="err pop" role="alert">{error}</p>{/if}
    <div><button class="btn primary lg" disabled={busy || !username.trim()} onclick={importOnline}>
      {#if busy}<Loader size={16} class="spin" /> {t('onlineProgress')}{:else}{t('onlineImport')}{/if}
    </button></div>
  </section>
{/if}

<style>
  header { margin-bottom: 18px; }
  header p { margin-top: 6px; }
  .tabs { margin-bottom: 16px; }
  .tabs button { display: inline-flex; align-items: center; gap: 6px; }
  .grid { display: grid; gap: 16px; max-width: 820px; }
  .row { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .file { cursor: pointer; }
  .side { border: 0; padding: 0; margin: 0; display: grid; gap: 8px; }
  .side legend { font-size: 0.82rem; color: var(--text-2); font-weight: 500; margin-bottom: 8px; }
  .two { display: grid; grid-template-columns: 2fr 1fr; gap: 12px; }
  .check { display: flex; gap: 8px; align-items: center; color: var(--text-2); }
  .small { font-size: 0.82rem; }
  .ok { color: var(--ok-text); font-weight: 600; }
  .err { color: var(--bad-text); font-weight: 600; }
  :global(.spin) { animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
