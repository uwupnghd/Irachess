<script lang="ts">
  import { Cpu, Download, Palette, Trash2, Volume2, User, Database, Info, Languages, Target, RefreshCw, Cloud } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { t, lang } from '../lib/i18n/i18n.svelte';
  import { settings, resetSettings, PIECE_SETS, BOARDS, resolvedTheme, type ThemeChoice, type BoardChoice } from '../lib/stores/settings.svelte';
  import { cores, deleteFullEngine, fullEngineWasm, hasFullEngineCached, isolated } from '../lib/engine/engine';
  import { resetEngines } from '../lib/services/analysis.svelte';
  import { runAutoImport } from '../lib/services/autoimport';
  import { validUsername } from '../lib/services/online';
  import { db, bump } from '../lib/db/db.svelte';
  import { toast } from '../lib/ui/toast.svelte';
  import { play } from '../lib/sound';
  import { initialRatingFor } from '../lib/domain/puzzle';
  import SyncCard from '../lib/ui/SyncCard.svelte';

  const THEMES: { id: ThemeChoice; colors: string[] }[] = [
    { id: 'system', colors: ['#070b18', '#faf8f4', '#7c5cff', '#f4553f'] },
    { id: 'aurora', colors: ['#070b18', '#7c5cff', '#22d3ee', '#34d399'] },
    { id: 'brasa', colors: ['#0d0908', '#ff5a1f', '#ffb020', '#ff3d6e'] },
    { id: 'claro', colors: ['#faf8f4', '#f4553f', '#0fa99b', '#7a5cfa'] },
  ];
  const boards = ['auto', ...Object.keys(BOARDS)] as BoardChoice[];
  const autoBoard = $derived(BOARDS[({ aurora: 'glacier', brasa: 'walnut', claro: 'mint' } as const)[resolvedTheme()]]);

  let fullCached = $state(false);
  let downloading = $state<number | null>(null);
  const iso = isolated();

  onMount(async () => { fullCached = await hasFullEngineCached(); });

  async function downloadFull() {
    downloading = 0;
    try {
      await fullEngineWasm((f) => (downloading = f));
      fullCached = true;
      settings.engine = 'full';
      resetEngines();
      toast(t('engineFullReady'), 'ok');
    } catch (e) {
      toast(t('errorGeneric', { error: String(e) }), 'error');
    } finally {
      downloading = null;
    }
  }

  async function removeFull() {
    await deleteFullEngine();
    fullCached = false;
    settings.engine = 'lite';
    resetEngines();
  }

  function setEngine(v: 'lite' | 'full') {
    if (v === 'full' && !fullCached) return void downloadFull();
    settings.engine = v;
    resetEngines();
  }

  let lichess = $state(settings.lichessUser);
  let chesscom = $state(settings.chesscomUser);
  const badUser = (u: string) => !!u.trim() && !validUsername(u.trim());
  function saveUsers() {
    if (badUser(lichess) || badUser(chesscom)) return;
    settings.lichessUser = lichess.trim();
    settings.chesscomUser = chesscom.trim();
    toast(t('saved'), 'ok');
  }

  async function exportData() {
    const d = await db();
    const dump: Record<string, unknown> = { app: 'IraChess', version: 2, exportedAt: new Date().toISOString(), settings: $state.snapshot(settings) };
    for (const store of ['games', 'attempts', 'srs', 'repertoire', 'vision', 'achievements'] as const) dump[store] = await d.getAll(store);
    dump.ownPuzzles = (await d.getAllFromIndex('puzzles', 'by-source', 'own'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(dump)], { type: 'application/json' }));
    a.download = `irachess-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function deleteAll() {
    if (!confirm(t('deleteAllConfirm'))) return;
    const d = await db();
    for (const name of Array.from(d.objectStoreNames)) await d.clear(name);
    bump();
    toast(t('deletedAll'), 'ok');
  }
</script>

<header class="rise">
  <h1>{t('settingsTitle')}</h1>
</header>

<div class="grid">
  <section class="card pad rise" style="--i:1" aria-labelledby="s-look">
    <h2 id="s-look"><Palette size={18} /> {t('settingsAppearance')}</h2>
    <h3>{t('settingsTheme')}</h3>
    <div class="themes">
      {#each THEMES as th}
        <button class="theme" aria-pressed={settings.theme === th.id} onclick={() => (settings.theme = th.id)}>
          <span class="sw" style:background={`linear-gradient(135deg, ${th.colors[0]} 0 45%, ${th.colors[1]} 45% 100%)`}>
            {#each th.colors.slice(1) as c, i}<i style:background={c} style:left="{14 + i * 18}px"></i>{/each}
          </span>
          <span>{t(`theme.${th.id}`)}</span>
        </button>
      {/each}
    </div>

    <h3>{t('settingsBoard')}</h3>
    <div class="boards">
      {#each boards as b}
        {@const c = b === 'auto' ? autoBoard : BOARDS[b]}
        <button class="board" aria-pressed={settings.board === b} onclick={() => (settings.board = b)} title={t(`board.${b}`)} aria-label={t(`board.${b}`)}>
          <span class="mini" style:--l={c[0]} style:--d={c[1]}></span>
          <small>{t(`board.${b}`)}</small>
        </button>
      {/each}
    </div>

    <h3>{t('settingsPieces')}</h3>
    <div class="pieces">
      {#each PIECE_SETS as p}
        <button class="pset" aria-pressed={settings.pieces === p} onclick={() => (settings.pieces = p)} aria-label={p}>
          <img src="/pieces/{p}/wN.svg" alt="" width="40" height="40" loading="lazy" />
          <img src="/pieces/{p}/bQ.svg" alt="" width="40" height="40" loading="lazy" />
          <small>{p}</small>
        </button>
      {/each}
    </div>

    <div class="toggles">
      <label class="switch"><input type="checkbox" bind:checked={settings.coords} /><span></span> {t('settingsCoordinates')}</label>
      <label class="switch"><input type="checkbox" bind:checked={settings.colorBlind} /><span></span> {t('settingsColorBlind')}</label>
    </div>
    <p class="faint small">{t('settingsColorBlindHint')}</p>

    <h3>{t('settingsMotion')}</h3>
    <div class="seg">
      {#each ['system', 'full', 'reduced'] as const as v}
        <button aria-pressed={settings.motion === v} onclick={() => (settings.motion = v)}>{t(`motion.${v}`)}</button>
      {/each}
    </div>
  </section>

  <section class="card pad rise" style="--i:2" aria-labelledby="s-engine">
    <h2 id="s-engine"><Cpu size={18} /> {t('settingsEngine')}</h2>
    <h3>{t('settingsDepth')}</h3>
    <div class="seg">
      {#each ['fast', 'normal', 'deep'] as const as p}
        <button aria-pressed={settings.preset === p} onclick={() => (settings.preset = p)}>{t('preset' + p[0].toUpperCase() + p.slice(1))}</button>
      {/each}
    </div>
    <p class="faint small">{t('presetHint')}</p>

    <h3>{t('engineFlavor')}</h3>
    <div class="flavors">
      <button class="flavor" aria-pressed={settings.engine === 'lite'} onclick={() => setEngine('lite')}>
        <b>{t('engineLite')}</b><small>{t('engineLiteHint')}</small>
      </button>
      <button class="flavor" aria-pressed={settings.engine === 'full'} onclick={() => setEngine('full')} disabled={downloading != null || !iso}>
        <b>{t('engineFull')}</b><small>{iso ? t('engineFullHint') : t('engineFullNeedsIsolation')}</small>
      </button>
    </div>
    {#if downloading != null}
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(downloading * 100)}><i style:transform="scaleX({downloading})"></i></div>
      <p class="faint small num">{Math.round(downloading * 99)} / 99 MB</p>
    {:else if fullCached}
      <button class="btn sm ghost" onclick={removeFull}><Trash2 size={14} /> {t('engineFullDelete')}</button>
    {:else if iso}
      <button class="btn sm" onclick={downloadFull}><Download size={14} /> {t('engineFullDownload')}</button>
    {/if}
    <p class="status small"><span class="led" class:ok={iso}></span>{iso ? t('engineMulti', { cores: cores() }) : t('engineSingle')}</p>

    <label class="switch"><input type="checkbox" bind:checked={settings.cloudEval} /><span></span> {t('settingsCloudEval')}</label>
    <p class="faint small">{t('settingsCloudEvalHint')}</p>
  </section>

  <section class="card pad rise" style="--i:3" aria-labelledby="s-acc">
    <h2 id="s-acc"><User size={18} /> {t('settingsUsernames')}</h2>
    <div class="two">
      <label class="field"><span>Lichess</span><input class="input" bind:value={lichess} autocomplete="off" spellcheck="false" aria-invalid={badUser(lichess)} /></label>
      <label class="field"><span>Chess.com</span><input class="input" bind:value={chesscom} autocomplete="off" spellcheck="false" aria-invalid={badUser(chesscom)} /></label>
    </div>
    <p class="faint small">{t('onlinePrivacy')}</p>
    <div class="row">
      <button class="btn sm primary" onclick={saveUsers} disabled={badUser(lichess) || badUser(chesscom)}>{t('save')}</button>
      <button class="btn sm" onclick={() => runAutoImport(true)} disabled={!settings.lichessUser && !settings.chesscomUser}><RefreshCw size={14} /> {t('autoImportNow')}</button>
    </div>
    <label class="switch"><input type="checkbox" bind:checked={settings.autoImport} /><span></span> {t('settingsAutoImport')}</label>
    <p class="faint small">{t('settingsAutoImportHint')}</p>
  </section>

  <section class="card pad rise" style="--i:4" aria-labelledby="s-train">
    <h2 id="s-train"><Target size={18} /> {t('settingsTraining')}</h2>
    <label class="field"><span>{t('settingsDailyGoal')}: <b class="num">{settings.dailyGoal}</b></span>
      <input type="range" min="3" max="50" step="1" bind:value={settings.dailyGoal} />
    </label>
    <label class="field"><span>{t('settingsLevel')}</span>
      <select class="input" bind:value={settings.level}>
        {#each ['beginner', 'novice', 'intermediate', 'advanced'] as const as l}
          <option value={l}>{t('level' + l[0].toUpperCase() + l.slice(1))} (~{initialRatingFor(l)})</option>
        {/each}
      </select>
    </label>
    <h3><Volume2 size={15} /> {t('settingsSound')}</h3>
    <label class="switch"><input type="checkbox" bind:checked={settings.sound} /><span></span> {settings.sound ? t('on') : t('off')}</label>
    <input type="range" min="0" max="1" step="0.05" bind:value={settings.volume} disabled={!settings.sound} aria-label={t('volume')} onchange={() => play('move')} />
    <h3><Languages size={15} /> {t('settingsLanguage')}</h3>
    <div class="seg">
      <button aria-pressed={settings.language === 'system'} onclick={() => (settings.language = 'system')}>{t('languageSystem')}</button>
      <button aria-pressed={settings.language === 'es'} onclick={() => (settings.language = 'es')}>Español</button>
      <button aria-pressed={settings.language === 'en'} onclick={() => (settings.language = 'en')}>English</button>
    </div>
  </section>

  <section class="card pad rise" style="--i:5" aria-labelledby="s-sync">
    <h2 id="s-sync"><Cloud size={18} /> {t('settingsAccount')}</h2>
    <SyncCard />
  </section>

  <section class="card pad rise" style="--i:6" aria-labelledby="s-data">
    <h2 id="s-data"><Database size={18} /> {t('settingsData')}</h2>
    <div class="row">
      <button class="btn sm" onclick={exportData}><Download size={14} /> {t('exportData')}</button>
      <button class="btn sm ghost" onclick={() => { resetSettings(); toast(t('saved'), 'ok'); }}>{t('resetSettings')}</button>
      <button class="btn sm danger" onclick={deleteAll}><Trash2 size={14} /> {t('deleteAll')}</button>
    </div>
  </section>

  <section class="card pad rise about" style="--i:7" aria-labelledby="s-about">
    <h2 id="s-about"><Info size={18} /> {t('settingsAbout')}</h2>
    <p class="muted">{t('aboutBody')}</p>
    <p class="muted small">{t('privacyBody')}</p>
    <div class="row">
      <a class="btn sm ghost" href="https://github.com/uwupnghd/Irachess" target="_blank" rel="noopener">{t('sourceCode')}</a>
      <a class="btn sm ghost" href="https://github.com/uwupnghd/Irachess/blob/main/docs/LICENCIAS.md" target="_blank" rel="noopener">{t('licenses')}</a>
    </div>
    <p class="faint small">IraChess {__APP_VERSION__} · GPL-3.0-or-later · {lang()}</p>
  </section>
</div>

<style>
  header { margin-bottom: 18px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); gap: 16px; align-items: start; }
  h2 { display: flex; align-items: center; gap: 8px; font-size: 1.05rem; margin: 0 0 14px; }
  h3 { display: flex; align-items: center; gap: 6px; font-size: 0.82rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-3); margin: 18px 0 10px; }
  h2 + h3 { margin-top: 0; }
  .small { font-size: 0.82rem; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; margin: 10px 0; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .toggles { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 16px; }
  .themes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  .theme, .board, .pset, .flavor { border: 1px solid var(--border); background: var(--surface-2); color: var(--text); border-radius: var(--r-md); padding: 8px; cursor: pointer; display: grid; gap: 6px; justify-items: center; font: inherit; font-size: 0.82rem; transition: transform var(--t-fast) var(--ease-out), border-color var(--t-fast); }
  .theme:hover, .board:hover, .pset:hover, .flavor:hover:not(:disabled) { transform: translateY(-2px); }
  [aria-pressed='true'] { border-color: var(--accent); box-shadow: 0 0 0 2px color-mix(in oklab, var(--accent) 40%, transparent); }
  .sw { position: relative; width: 100%; height: 44px; border-radius: 10px; overflow: hidden; }
  .sw i { position: absolute; bottom: 8px; width: 14px; height: 14px; border-radius: 50%; box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.7); }
  .boards { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 8px; }
  .mini { width: 44px; height: 44px; border-radius: 8px; background: repeating-conic-gradient(var(--d) 0 25%, var(--l) 0 50%) 0 0 / 50% 50%; }
  .pieces { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
  .pset { grid-template-columns: 1fr 1fr; }
  .pset small { grid-column: 1 / -1; }
  .flavors { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }
  .flavor { justify-items: start; text-align: left; padding: 12px; }
  .flavor small { color: var(--text-3); }
  .flavor:disabled { opacity: 0.55; cursor: not-allowed; }
  .status { display: flex; align-items: center; gap: 8px; color: var(--text-2); }
  .led { width: 8px; height: 8px; border-radius: 50%; background: var(--warn); }
  .led.ok { background: var(--ok); }
  input[type='range'] { width: 100%; accent-color: var(--accent); }
  @media (max-width: 560px) { .themes { grid-template-columns: repeat(2, 1fr); } .two, .flavors { grid-template-columns: 1fr; } }
</style>
