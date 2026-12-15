<script lang="ts" module>
  export interface SolveResult { solved: boolean; mistakes: number; hints: number; ms: number; revealed: boolean }
</script>

<script lang="ts">
  import { Lightbulb, Eye, Check, X } from '@lucide/svelte';
  import { onDestroy, onMount, untrack, type Snippet } from 'svelte';
  import Board, { type Arrow } from './Board.svelte';
  import { PuzzleRun, type Puzzle } from '../domain/puzzle';
  import { after, fenOf, makeSquare, positionFromFen, sanOf, standardUci, type NormalMove } from '../chess/util';
  import { link } from '../router.svelte';
  import { localizeSan, t } from '../i18n/i18n.svelte';
  import { moveSound, play } from '../sound';
  import { renderExplanation } from './explain';

  let { puzzle, onDone, children }: { puzzle: Puzzle; onDone: (r: SolveResult) => void; children?: Snippet } = $props();

  // El componente se recrea por problema ({#key}); el estado inicial sale del problema recibido.
  const p0 = untrack(() => puzzle);
  const run = new PuzzleRun(p0);
  let fen = $state(p0.source === 'own' ? fenOf(run.position) : p0.fen);
  let last = $state<[string, string] | null>(null);
  let status = $state<'play' | 'correct' | 'wrong' | 'solved' | 'failed'>('play');
  let busy = $state(p0.source !== 'own');
  let hintSq = $state<string | null>(null);
  let hintText = $state('');
  let hints = 0;
  let revealed = false;
  let wrongSan = $state('');
  const t0 = performance.now();
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (f: () => void, ms: number) => timers.push(setTimeout(f, ms));
  const sq = (m: NormalMove): [string, string] => [makeSquare(m.from), makeSquare(m.to)];
  const sideName = $derived(t(run.userSide === 'white' ? 'sideWhite' : 'sideBlack').toLowerCase());

  onMount(() => {
    if (puzzle.source === 'own') return;
    // Primero se ve la posición y luego la jugada del rival, animada.
    later(() => {
      fen = fenOf(run.position);
      last = run.lastMove ? sq(run.lastMove) : null;
      moveSound(sanOf(positionFromFen(puzzle.fen), puzzle.moves[0]));
      busy = false;
    }, 520);
  });
  onDestroy(() => timers.forEach(clearTimeout));

  function onMove(move: NormalMove) {
    if (busy || status === 'solved' || status === 'failed') return;
    const before = run.position;
    const uci = standardUci(before, move);
    const san = sanOf(before, uci);
    const [step, reply] = run.play(move);
    if (step === 'wrong') {
      status = 'wrong';
      wrongSan = san;
      play('wrong');
      return;
    }
    hintSq = null;
    fen = fenOf(after(before, move));
    last = sq(move);
    moveSound(san);
    if (!reply) return finish();
    status = step === 'solved' ? 'solved' : 'correct';
    if (step !== 'solved') play('correct');
    busy = true;
    later(() => {
      fen = fenOf(run.position);
      last = sq(reply);
      busy = false;
      if (step === 'solved') finish();
    }, 420);
  }

  function finish() {
    status = revealed ? 'failed' : 'solved';
    play(revealed ? 'wrong' : 'solved');
    onDone({ solved: run.mistakes === 0 && !revealed, mistakes: run.mistakes, hints, ms: performance.now() - t0, revealed });
  }

  function hint() {
    const m = run.expectedMove;
    if (!m || busy) return;
    hints++;
    hintSq = makeSquare(m.from);
    hintText = t('puzzleHintText', { piece: run.position.board.get(m.from)?.role ?? 'pawn', square: hintSq });
  }

  function reveal() {
    if (busy || run.done) return;
    revealed = true;
    const step = () => {
      const m = run.expectedMove;
      if (!m) return;
      onMoveForced(m);
      if (!run.done) later(step, 900);
    };
    step();
  }
  function onMoveForced(m: NormalMove) {
    busy = false;
    status = 'play';
    onMove(m);
  }

  const shapes = $derived((hintSq ? [{ orig: hintSq, brush: 'yellow' }] : []) as Arrow[]);
  const highlights = $derived(hintSq ? new Map([[hintSq, 'hint']]) : undefined);
</script>

<div class="solver">
  <div class="boardbox">
    <Board {fen} orientation={run.userSide} lastMove={last} movable={busy || status === 'solved' || status === 'failed' ? null : run.userSide} {onMove} {shapes} {highlights} />
  </div>
  <aside class="panel">
    <div class="card pad status {status}" aria-live="polite">
      {#key status + wrongSan}
        <div class="msg pop">
          {#if status === 'solved'}
            <span class="icon ok"><Check size={22} /></span><b>{t('puzzleSolved')}</b>
          {:else if status === 'failed'}
            <span class="icon bad"><X size={22} /></span><b>{t('puzzleFailed')}</b>
          {:else if status === 'wrong'}
            <span class="icon bad"><X size={22} /></span><span><b>{localizeSan(wrongSan)}</b> — {t('puzzleWrong')}</span>
          {:else if status === 'correct'}
            <span class="icon ok"><Check size={22} /></span><b>{t('puzzleCorrect')}</b>
          {:else}
            <span class="turn {run.userSide}"></span><b>{t('puzzleYourTurn', { side: sideName })}</b>
          {/if}
        </div>
      {/key}
      {#if hintSq && status !== 'solved' && status !== 'failed'}<p class="hint pop">{hintText}</p>{/if}
      {#if (status === 'solved' || status === 'failed') && puzzle.source === 'own' && puzzle.note}
        <p class="own pop">{t('puzzleExplainOwn', { played: localizeSan(puzzle.note.played ?? ''), best: localizeSan(puzzle.note.best ?? '') })}
          {#if puzzle.note.expl}{renderExplanation(puzzle.note.expl)}{/if}
        </p>
        {#if puzzle.gameId}<a class="btn sm ghost" href="/analysis/{puzzle.gameId}" use:link>{t('openGame')}</a>{/if}
      {/if}
      {#if status !== 'solved' && status !== 'failed'}
        <div class="row">
          <button class="btn sm" onclick={hint} disabled={busy}><Lightbulb size={15} /> {t('puzzleHint')}</button>
          <button class="btn sm ghost" onclick={reveal} disabled={busy}><Eye size={15} /> {t('puzzleSolution')}</button>
        </div>
      {/if}
    </div>
    {@render children?.()}
  </aside>
</div>

<style>
  .solver { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); gap: 22px; align-items: start; }
  .boardbox { width: min(100%, calc(100dvh - 140px)); justify-self: center; }
  .panel { display: grid; gap: 12px; position: sticky; top: 16px; }
  .status { display: grid; gap: 12px; border-width: 1px; transition: border-color var(--t-med); }
  .status.solved, .status.correct { border-color: color-mix(in oklab, var(--ok) 60%, transparent); }
  .status.wrong, .status.failed { border-color: color-mix(in oklab, var(--bad) 60%, transparent); }
  .msg { display: flex; align-items: center; gap: 12px; font-size: 1.02rem; }
  .icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; flex: none; color: #fff; }
  .icon.ok { background: var(--ok); }
  .icon.bad { background: var(--bad); }
  .turn { width: 30px; height: 30px; border-radius: 50%; flex: none; box-shadow: 0 0 0 2px var(--border-strong); }
  .turn.white { background: #f4f1ea; }
  .turn.black { background: #1b1b22; }
  .hint { margin: 0; color: var(--accent-2); font-weight: 600; }
  .own { margin: 0; line-height: 1.5; color: var(--text-2); }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  @media (max-width: 960px) {
    .solver { grid-template-columns: 1fr; }
    .boardbox { width: 100%; }
    .panel { position: static; }
  }
</style>
