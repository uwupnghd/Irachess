<script lang="ts">
  import { Bot, Flag, FlipVertical2, RotateCcw, Undo2, Search, Swords } from '@lucide/svelte';
  import { onDestroy } from 'svelte';
  import Board from '../lib/ui/Board.svelte';
  import { t, localizeSan } from '../lib/i18n/i18n.svelte';
  import { LiveGame, type GameEnd } from '../lib/domain/live';
  import { fenOf, parseUciMove, INITIAL_FEN, type Color, type NormalMove } from '../lib/chess/util';
  import { liveEngine, analyseGame } from '../lib/services/analysis.svelte';
  import { gameFromUcis } from '../lib/domain/pgn';
  import { addGames } from '../lib/db/games';
  import { kvGet, kvSet } from '../lib/db/db.svelte';
  import { navigate } from '../lib/router.svelte';
  import { moveSound, play } from '../lib/sound';
  import { confetti } from '../lib/ui/confetti';
  import { toast } from '../lib/ui/toast.svelte';

  /** Nivel 1–8 → Skill Level de Stockfish y tiempo por jugada (como en la app móvil). */
  const levelParams = (l: number) => ({ skill: [0, 2, 4, 7, 10, 13, 16, 20][l - 1], ms: 100 + l * 60 });
  const ELO = [400, 700, 1000, 1300, 1600, 1900, 2200, 2600];

  let level = $state(3);
  let colorChoice = $state<Color | 'random'>('white');
  let game = $state<LiveGame | null>(null);
  let me = $state<Color>('white');
  let orientation = $state<Color>('white');
  let thinking = $state(false);
  let v = $state(0); // fuerza el repintado: LiveGame no es reactiva
  let saved = $state(false);
  let alive = true;
  onDestroy(() => (alive = false));

  const view = $derived.by(() => {
    void v;
    if (!game) return null;
    const pos = game.position;
    const lastUci = game.ucis.at(-1);
    return {
      fen: fenOf(pos),
      last: lastUci ? ([lastUci.slice(0, 2), lastUci.slice(2, 4)] as [string, string]) : null,
      sans: [...game.sans],
      end: game.end,
      result: game.result,
      turn: pos.turn,
    };
  });

  function start() {
    game = new LiveGame();
    me = colorChoice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : colorChoice;
    orientation = me;
    saved = false;
    v++;
    play('start');
    if (me === 'black') void engineMove();
  }

  function onMove(m: NormalMove) {
    if (!game || thinking || game.end) return;
    game.play(m);
    moveSound(game.sans.at(-1)!);
    v++;
    if (game.end) return void finish();
    void engineMove();
  }

  async function engineMove() {
    if (!game) return;
    thinking = true;
    const g = game;
    const { skill, ms } = levelParams(level);
    try {
      const [uci] = await Promise.all([
        liveEngine().then((e) => e.bestMove(fenOf(g.position), { skill, ms })),
        new Promise((r) => setTimeout(r, 350)), // un respiro para que la jugada no sea instantánea
      ]);
      if (!alive || g !== game || g.end) return;
      const m = uci ? parseUciMove(g.position, uci) : null;
      if (!m) throw new Error('bestmove');
      g.play(m);
      moveSound(g.sans.at(-1)!);
      v++;
      if (g.end) void finish();
    } catch (e) {
      toast(t('engineUnavailable', { error: String(e) }), 'error');
    } finally {
      thinking = false;
    }
  }

  async function finish() {
    if (!game) return;
    const won = (game.result === '1-0' && me === 'white') || (game.result === '0-1' && me === 'black');
    if (won) {
      play('achievement');
      confetti();
      await kvSet('engineWinLevel', Math.max(level, await kvGet<number>('engineWinLevel', 0)));
    } else play('end');
  }

  function undo() {
    if (!game || thinking || !game.sans.length) return;
    // Deshace tu última jugada (y la respuesta del motor si la hubo).
    game.undo(game.position.turn === me ? 2 : 1);
    v++;
  }

  function resign() {
    if (!game || game.end) return;
    game.resign(me);
    v++;
    void finish();
  }

  async function analyse() {
    if (!game) return;
    const headers = {
      Event: 'IraChess', Site: 'IraChess', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
      White: me === 'white' ? t('you') : `Stockfish ${level}`, Black: me === 'black' ? t('you') : `Stockfish ${level}`,
      Result: game.result,
    };
    const [row] = await addGames([{ game: gameFromUcis(INITIAL_FEN, game.ucis, headers), source: 'engine', userSide: me }]);
    saved = true;
    if (row) { void analyseGame(row.id); navigate(`/analysis/${row.id}`); }
  }

  const endKey: Record<GameEnd, string> = { checkmate: 'resultCheckmate', stalemate: 'resultStalemate', repetition: 'resultRepetition', fiftyMoves: 'resultFiftyMoves', material: 'resultMaterial', resigned: 'resultResigned' };
  const outcome = $derived.by(() => {
    if (!view?.end) return null;
    const r = view.result;
    if (r === '1/2-1/2') return 'playDraw';
    return (r === '1-0') === (me === 'white') ? 'playYouWin' : 'playYouLose';
  });
</script>

<header class="rise">
  <h1>{t('playTitle')}</h1>
</header>

<div class="layout">
  <div class="boardbox rise" style="--i:1">
    <Board fen={view?.fen ?? INITIAL_FEN} {orientation} lastMove={view?.last ?? null} movable={view && !view.end && !thinking ? me : null} {onMove} />
    {#if view?.end && outcome}
      <div class="over pop">
        <div class="card pad glass endcard">
          <b class="grad-text big">{t(outcome)}</b>
          <span class="muted">{t(endKey[view.end])} · {view.result}</span>
          <div class="row">
            <button class="btn primary" onclick={analyse} disabled={saved}><Search size={16} /> {t('playAnalyze')}</button>
            <button class="btn" onclick={start}><RotateCcw size={16} /> {t('playAgain')}</button>
          </div>
        </div>
      </div>
    {/if}
  </div>

  <aside class="panel rise" style="--i:2">
    {#if !game}
      <div class="card pad setup">
        <h2>{t('playLevel', { level })} <span class="faint">≈ {ELO[level - 1]}</span></h2>
        <div class="levels">
          {#each [1, 2, 3, 4, 5, 6, 7, 8] as l}
            <button class="lvl" aria-pressed={level === l} onclick={() => (level = l)} style:--h={l / 8}>{l}</button>
          {/each}
        </div>
        <h2>{t('playColor')}</h2>
        <div class="seg">
          <button aria-pressed={colorChoice === 'white'} onclick={() => (colorChoice = 'white')}>{t('sideWhite')}</button>
          <button aria-pressed={colorChoice === 'black'} onclick={() => (colorChoice = 'black')}>{t('sideBlack')}</button>
          <button aria-pressed={colorChoice === 'random'} onclick={() => (colorChoice = 'random')}>{t('playRandom')}</button>
        </div>
        <button class="btn primary lg" onclick={start}><Swords size={18} /> {t('playStart')}</button>
      </div>
    {:else if view}
      <div class="card pad status">
        <div class="who">
          <span class="avatar"><Bot size={20} /></span>
          <b>Stockfish · {t('playLevel', { level })}</b>
          {#if thinking}<span class="dots" aria-label={t('playThinking')}><i></i><i></i><i></i></span>{/if}
        </div>
        <p class="faint small">{view.end ? t(endKey[view.end]) : view.turn === me ? t('playYourMove') : t('playThinking')}</p>
      </div>
      <div class="card moves">
        <ol>
          {#each view.sans as san, i}
            {#if i % 2 === 0}<li class="num faint">{i / 2 + 1}.</li>{/if}
            <li class:last={i === view.sans.length - 1}>{localizeSan(san)}</li>
          {/each}
        </ol>
      </div>
      <div class="row">
        <button class="btn" onclick={undo} disabled={thinking || !view.sans.length || !!view.end}><Undo2 size={16} /> {t('playUndo')}</button>
        <button class="btn icon" onclick={() => (orientation = orientation === 'white' ? 'black' : 'white')} aria-label={t('flipBoard')}><FlipVertical2 size={16} /></button>
        <button class="btn danger" onclick={resign} disabled={!!view.end}><Flag size={16} /> {t('playResign')}</button>
      </div>
      {#if view.end}<button class="btn ghost" onclick={() => (game = null)}>{t('playNewSetup')}</button>{/if}
    {/if}
  </aside>
</div>

<style>
  header { margin-bottom: 18px; }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 340px); gap: 22px; align-items: start; }
  .boardbox { position: relative; width: min(100%, calc(100dvh - 160px)); justify-self: center; }
  .over { position: absolute; inset: 0; display: grid; place-items: center; z-index: 30; background: rgba(0, 0, 0, 0.28); border-radius: 8px; }
  .endcard { display: grid; gap: 10px; justify-items: center; text-align: center; }
  .big { font-size: 2rem; font-family: var(--font-display); font-weight: 800; }
  .panel { display: grid; gap: 12px; }
  .setup { display: grid; gap: 12px; }
  h2 { margin: 0; font-size: 0.95rem; display: flex; justify-content: space-between; }
  .levels { display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; }
  .lvl { aspect-ratio: 1; border-radius: 10px; border: 1px solid var(--border); font: inherit; font-weight: 800; cursor: pointer; color: var(--text);
    background: color-mix(in oklab, var(--accent) calc(var(--h) * 45%), var(--surface-2)); transition: transform var(--t-fast) var(--ease-spring); }
  .lvl:hover { transform: translateY(-2px); }
  .lvl[aria-pressed='true'] { outline: 2px solid var(--accent); outline-offset: 2px; }
  .who { display: flex; align-items: center; gap: 10px; }
  .avatar { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; background: var(--grad); color: var(--on-accent); }
  .dots { display: inline-flex; gap: 3px; margin-left: auto; }
  .dots i { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); animation: bounce 0.9s infinite ease-in-out; }
  .dots i:nth-child(2) { animation-delay: 0.15s; }
  .dots i:nth-child(3) { animation-delay: 0.3s; }
  @keyframes bounce { 50% { transform: translateY(-5px); opacity: 0.5; } }
  .small { font-size: 0.85rem; margin: 6px 0 0; }
  .moves { max-height: 300px; overflow: auto; padding: 10px 14px; }
  .moves ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 34px 1fr 1fr; gap: 4px 8px; font-weight: 600; }
  .moves li.last { color: var(--accent); }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
</style>
