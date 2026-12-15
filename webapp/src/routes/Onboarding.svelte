<script lang="ts">
  import { ArrowRight, ArrowLeft, Check } from '@lucide/svelte';
  import { t } from '../lib/i18n/i18n.svelte';
  import { settings, type ThemeChoice } from '../lib/stores/settings.svelte';
  import { validUsername } from '../lib/services/online';
  import { startAutoImport } from '../lib/services/autoimport';
  import type { PlayerLevel } from '../lib/domain/puzzle';

  let step = $state(0);
  let dir = $state(1);
  const STEPS = 4;
  let lichess = $state('');
  let chesscom = $state('');
  const bad = (u: string) => !!u.trim() && !validUsername(u.trim());

  const themes: { id: ThemeChoice; grad: string }[] = [
    { id: 'aurora', grad: 'linear-gradient(135deg,#070b18 0 40%,#7c5cff 40% 70%,#22d3ee 70%)' },
    { id: 'brasa', grad: 'linear-gradient(135deg,#0d0908 0 40%,#ff5a1f 40% 70%,#ffb020 70%)' },
    { id: 'claro', grad: 'linear-gradient(135deg,#faf8f4 0 40%,#f4553f 40% 70%,#0fa99b 70%)' },
    { id: 'system', grad: 'linear-gradient(135deg,#070b18 0 50%,#faf8f4 50%)' },
  ];
  const levels: PlayerLevel[] = ['beginner', 'novice', 'intermediate', 'advanced'];

  function go(d: number) {
    if (step === 2 && d > 0 && (bad(lichess) || bad(chesscom))) return;
    dir = d;
    step = Math.max(0, Math.min(STEPS, step + d));
  }

  function finish() {
    settings.lichessUser = lichess.trim();
    settings.chesscomUser = chesscom.trim();
    settings.onboarded = true;
    startAutoImport();
  }
</script>

<div class="ob">
  <div class="panel card glass">
    <div class="dots" aria-hidden="true">{#each Array(STEPS + 1) as _, i}<i class:on={i <= step}></i>{/each}</div>
    {#key step}
      <div class="step" style:--dir={dir}>
        {#if step === 0}
          <img class="logo" src="/favicon.svg" alt="" width="96" height="96" />
          <h1>{t('onboardWelcome')}</h1>
          <p class="muted">{t('onboardBody')}</p>
        {:else if step === 1}
          <h2>{t('onboardTheme')}</h2>
          <div class="themes">
            {#each themes as th}
              <button class="pick" aria-pressed={settings.theme === th.id} onclick={() => (settings.theme = th.id)}>
                <span class="sw" style:background={th.grad}></span>{t(`theme.${th.id}`)}
              </button>
            {/each}
          </div>
        {:else if step === 2}
          <h2>{t('onboardLinks')}</h2>
          <p class="muted">{t('onboardLinksBody')}</p>
          <label class="field"><span>Lichess</span><input class="input" bind:value={lichess} autocomplete="off" spellcheck="false" aria-invalid={bad(lichess)} /></label>
          <label class="field"><span>Chess.com</span><input class="input" bind:value={chesscom} autocomplete="off" spellcheck="false" aria-invalid={bad(chesscom)} /></label>
          <p class="faint small">{t('onlinePrivacy')}</p>
        {:else if step === 3}
          <h2>{t('onboardLevel')}</h2>
          <div class="levels">
            {#each levels as l}
              <button class="pick" aria-pressed={settings.level === l} onclick={() => (settings.level = l)}>{t('level' + l[0].toUpperCase() + l.slice(1))}</button>
            {/each}
          </div>
        {:else}
          <h2>{t('onboardReady')}</h2>
          <p class="muted">{t('onboardHowTo')}</p>
          <ul class="tips">
            <li><kbd>Ctrl</kbd> <kbd>K</kbd> {t('scPalette')}</li>
            <li><kbd>?</kbd> {t('scHelp')}</li>
            <li>{t('dropPgn')}</li>
          </ul>
        {/if}
      </div>
    {/key}
    <div class="nav">
      {#if step > 0}<button class="btn ghost" onclick={() => go(-1)}><ArrowLeft size={16} /> {t('back')}</button>{:else}<span></span>{/if}
      {#if step < STEPS}
        <button class="btn primary" onclick={() => go(1)} disabled={step === 2 && (bad(lichess) || bad(chesscom))}>{step === 2 && !lichess && !chesscom ? t('skip') : t('next')} <ArrowRight size={16} /></button>
      {:else}
        <button class="btn primary lg" onclick={finish}><Check size={18} /> {t('onboardStart')}</button>
      {/if}
    </div>
  </div>
</div>

<style>
  .ob { min-height: 100dvh; display: grid; place-items: center; padding: 20px; }
  .panel { width: min(560px, 100%); padding: 32px; display: grid; gap: 22px; overflow: hidden; }
  .dots { display: flex; gap: 6px; justify-content: center; }
  .dots i { width: 28px; height: 4px; border-radius: 4px; background: var(--surface-2); transition: background var(--t-med); }
  .dots i.on { background: var(--accent); }
  .step { display: grid; gap: 14px; text-align: center; animation: slide var(--t-slow) var(--ease-out) both; min-height: 280px; align-content: center; }
  @keyframes slide { from { opacity: 0; transform: translateX(calc(var(--dir) * 40px)); } }
  .logo { justify-self: center; animation: float 4s ease-in-out infinite; filter: drop-shadow(0 20px 40px color-mix(in oklab, var(--accent) 45%, transparent)); }
  @keyframes float { 50% { transform: translateY(-8px); } }
  h1 { font-size: clamp(1.8rem, 5vw, 2.4rem); margin: 0; }
  h2 { margin: 0; }
  .themes, .levels { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .pick { display: grid; gap: 8px; justify-items: center; padding: 12px; border-radius: var(--r-md); border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; font-weight: 600; cursor: pointer; transition: transform var(--t-fast) var(--ease-out); }
  .pick:hover { transform: translateY(-2px); }
  .pick[aria-pressed='true'] { border-color: var(--accent); box-shadow: 0 0 0 2px color-mix(in oklab, var(--accent) 40%, transparent); }
  .sw { width: 100%; height: 52px; border-radius: 10px; }
  .field { text-align: left; }
  .small { font-size: 0.82rem; }
  .tips { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; color: var(--text-2); }
  .nav { display: flex; justify-content: space-between; }
</style>
