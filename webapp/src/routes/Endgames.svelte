<script lang="ts">
  import { ArrowLeft, Check, Crown, Lightbulb, RotateCcw, Star, Trophy, X } from '@lucide/svelte';
  import { onDestroy } from 'svelte';
  import Board, { type Arrow } from '../lib/ui/Board.svelte';
  import { t, localizeSan } from '../lib/i18n/i18n.svelte';
  import { ENDGAMES, endgameState, type Endgame, type EndgameState } from '../lib/domain/endgames';
  import { LiveGame } from '../lib/domain/live';
  import { fenOf, parseUciMove, positionFromFen, type Color, type NormalMove } from '../lib/chess/util';
  import { liveEngine } from '../lib/services/analysis.svelte';
  import { kvGet, kvSet, bump } from '../lib/db/db.svelte';
  import { moveSound, play } from '../lib/sound';
  import { confetti } from '../lib/ui/confetti';
  import { toast } from '../lib/ui/toast.svelte';

  type Done = Record<string, { moves: number; at: number }>;
  let solved = $state<Done>({});
  kvGet<Done>('endgames.done', {}).then((d) => (solved = d));

  let eg = $state<Endgame | null>(null);
  let game = $state<LiveGame | null>(null);
  let user = $state<Color>('white');
  let v = $state(0);
  let thinking = $state(false);
  let status = $state<EndgameState>('playing');
  let hint = $state<string | null>(null);
  let alive = true;
  onDestroy(() => (alive = false));

  const groups = ['mates', 'pawns', 'rooks', 'defense'] as const;

  function open(e: Endgame) {
    eg = e;
    game = new LiveGame(positionFromFen(e.fen));
    user = game.position.turn;
    status = 'playing';
    hint = null;
    v++;
  }

  const view = $derived.by(() => {
    void v;
    if (!game) return null;
    const last = game.ucis.at(-1);
    const mine = game.sans.filter((_, i) => (i % 2 === 0) === (game!.positions[0].turn === user)).length;
    return { fen: fenOf(game.position), last: last ? ([last.slice(0, 2), last.slice(2, 4)] as [string, string]) : null, sans: [...game.sans], mine, turn: game.position.turn };
  });

  async function check() {
    if (!game || !eg) return;
    let s = endgameState(eg, game, user);
    // Al límite en un ejercicio de tablas: el motor confirma que no estás perdido.
    if (s === 'won' && eg.goal === 'draw' && !game.end) {
      const lines = await (await liveEngine()).analyse(fenOf(game.position), { depth: 16, ms: 1500, multipv: 1 });
      const l = lines[0];
      if (l && ((l.mate != null && l.mate < 0) || (l.cp != null && l.cp < -250))) s = 'lost';
    }
    status = s;
    if (s === 'won') {
      play('achievement');
      confetti();
      const prev = solved[eg.id];
      solved = { ...solved, [eg.id]: { moves: Math.min(prev?.moves ?? Infinity, view?.mine ?? 0), at: Date.now() } };
      await kvSet('endgames.done', $state.snapshot(solved));
      await kvSet('endgameWins', (await kvGet<number>('endgameWins', 0)) + 1);
      bump();
    } else if (s === 'lost') play('end');
  }

  async function onMove(m: NormalMove) {
    if (!game || thinking || status !== 'playing') return;
    game.play(m);
    hint = null;
    moveSound(game.sans.at(-1)!);
    v++;
    await check();
    if (status === 'playing') await reply();
  }

  async function reply() {
    if (!game) return;
    const g = game;
    thinking = true;
    try {
      const [uci] = await Promise.all([
        liveEngine().then((e) => e.bestMove(fenOf(g.position), { skill: 20, ms: 500 })),
        new Promise((r) => setTimeout(r, 300)),
      ]);
      if (!alive || g !== game) return;
      const m = uci ? parseUciMove(g.position, uci) : null;
      if (!m) throw new Error('bestmove');
      g.play(m);
      moveSound(g.sans.at(-1)!);
      v++;
      await check();
    } catch (e) {
      toast(t('engineUnavailable', { error: String(e) }), 'error');
    } finally {
      thinking = false;
    }
  }

  async function showHint() {
    if (!game || thinking) return;
    const lines = await (await liveEngine()).analyse(fenOf(game.position), { depth: 18, ms: 1200, multipv: 1 });
    hint = lines[0]?.pv[0] ?? null;
  }

  const shapes = $derived((hint ? [{ orig: hint.slice(0, 2), dest: hint.slice(2, 4), brush: 'paleGreen' }] : []) as Arrow[]);
  const goalText = (e: Endgame) => t(`egGoal.${e.goal}`, { n: e.limit });
  const total = $derived(Object.keys(solved).length);
</script>

{#if !eg}
  <header class="rise">
    <h1>{t('navEndgames')}</h1>
    <p class="muted">{t('endgamesLead')} <b class="num">{total}/{ENDGAMES.length}</b></p>
  </header>
  {#each groups as g, gi}
    <h2 class="rise" style="--i:{gi}">{t(`egGroup.${g}`)}</h2>
    <div class="cards">
      {#each ENDGAMES.filter((e) => e.group === g) as e, i}
        <button class="card eg rise" class:done={solved[e.id]} style="--i:{gi + i * 0.3}" onclick={() => open(e)}>
          <div class="mini" aria-hidden="true"><Board fen={e.fen} orientation={positionFromFen(e.fen).turn} coords={false} label={t(`eg.${e.id}`)} /></div>
          <div class="txt">
            <b>{t(`eg.${e.id}`)}</b>
            <small class="faint">{goalText(e)}</small>
            <span class="stars">{#each [1, 2, 3] as s}<Star size={13} fill={s <= e.stars ? 'currentColor' : 'none'} />{/each}</span>
          </div>
          {#if solved[e.id]}<span class="tick"><Check size={16} /></span>{/if}
        </button>
      {/each}
    </div>
  {/each}
{:else if view}
  <header class="top rise">
    <button class="btn icon ghost" onclick={() => (eg = null)} aria-label={t('back')}><ArrowLeft size={18} /></button>
    <h1>{t(`eg.${eg.id}`)}</h1>
  </header>
  <div class="layout">
    <div class="boardbox rise" style="--i:1">
      <Board fen={view.fen} orientation={user} lastMove={view.last} movable={status === 'playing' && !thinking ? user : null} {onMove} {shapes} />
      {#if status !== 'playing'}
        <div class="over pop">
          <div class="card pad glass endcard">
            {#if status === 'won'}<span class="medal"><Trophy size={26} /></span><b class="grad-text big">{t('egWon')}</b>
            {:else}<span class="medal bad"><X size={26} /></span><b class="big">{t('egLost')}</b>{/if}
            <button class="btn primary" onclick={() => eg && open(eg)}><RotateCcw size={16} /> {t('playAgain')}</button>
          </div>
        </div>
      {/if}
    </div>
    <aside class="panel rise" style="--i:2">
      <div class="card pad goal">
        <span class="ic"><Crown size={18} /></span>
        <div>
          <b>{goalText(eg)}</b>
          <p class="muted small">{t(`eg.${eg.id}.d`)}</p>
        </div>
      </div>
      <div class="card pad">
        <div class="meter"><span>{t('egMoves', { n: view.mine, limit: eg.limit })}</span><span class="track"><i style:transform="scaleX({Math.min(1, view.mine / eg.limit)})" class:draw={eg.goal === 'draw'}></i></span></div>
        <p class="faint small">{thinking ? t('playThinking') : status === 'playing' ? t('playYourMove') : ''}</p>
        <p class="moves">{#each view.sans as s, i}{#if (i % 2 === 0) === (positionFromFen(eg.fen).turn === 'white')}<span class="faint">{Math.floor(i / 2) + 1}.</span>{/if} {localizeSan(s)} {/each}</p>
      </div>
      <div class="row">
        <button class="btn" onclick={showHint} disabled={thinking || status !== 'playing'}><Lightbulb size={16} /> {t('puzzleHint')}</button>
        <button class="btn ghost" onclick={() => eg && open(eg)}><RotateCcw size={16} /> {t('restart')}</button>
      </div>
      {#if solved[eg.id]}<p class="faint small">{t('egBest', { n: solved[eg.id].moves })}</p>{/if}
    </aside>
  </div>
{/if}

<style>
  header { margin-bottom: 16px; }
  header p { margin-top: 6px; }
  h2 { font-size: 1rem; margin: 22px 0 10px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
  .eg { display: flex; gap: 12px; align-items: center; padding: 10px; text-align: left; color: var(--text); font: inherit; cursor: pointer; position: relative; transition: transform var(--t-fast) var(--ease-out), border-color var(--t-fast); }
  .eg:hover { transform: translateY(-3px); border-color: var(--accent); }
  .eg.done { border-color: color-mix(in oklab, var(--ok) 50%, transparent); }
  .mini { width: 84px; flex: none; pointer-events: none; }
  .txt { display: grid; gap: 3px; }
  .stars { color: var(--accent-2); display: flex; gap: 2px; }
  .tick { position: absolute; top: 8px; right: 8px; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--ok); color: #fff; }
  .top { display: flex; gap: 12px; align-items: center; }
  .top h1 { margin: 0; font-size: 1.4rem; }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 360px); gap: 22px; align-items: start; }
  .boardbox { position: relative; width: min(100%, calc(100dvh - 150px)); justify-self: center; }
  .over { position: absolute; inset: 0; display: grid; place-items: center; z-index: 30; background: rgba(0, 0, 0, 0.25); border-radius: 8px; }
  .endcard { display: grid; gap: 10px; justify-items: center; text-align: center; }
  .medal { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 18px; background: var(--grad); color: var(--on-accent); }
  .medal.bad { background: var(--bad); color: #fff; }
  .big { font-size: 1.8rem; font-family: var(--font-display); }
  .panel { display: grid; gap: 12px; }
  .goal { display: flex; gap: 12px; }
  .ic { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; background: var(--accent-soft); color: var(--accent); flex: none; }
  .small { font-size: 0.86rem; margin: 6px 0 0; line-height: 1.5; }
  .meter { display: grid; gap: 6px; font-weight: 600; font-size: 0.9rem; }
  .track { height: 8px; border-radius: 6px; background: var(--surface-2); overflow: hidden; display: block; }
  .track i { display: block; height: 100%; background: var(--accent); transform-origin: left; transition: transform var(--t-med) var(--ease-out); }
  .track i.draw { background: var(--accent-3); }
  .moves { font-weight: 600; line-height: 1.7; margin: 8px 0 0; max-height: 160px; overflow: auto; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
</style>
