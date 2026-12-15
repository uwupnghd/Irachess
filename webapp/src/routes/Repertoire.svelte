<script lang="ts">
  import { BookOpen, Dumbbell, Hammer, Plus, RotateCcw, Undo2, X, Check, Globe, Library } from '@lucide/svelte';
  import { onDestroy } from 'svelte';
  import Board, { type Arrow } from '../lib/ui/Board.svelte';
  import { t, localizeSan, fmtNum } from '../lib/i18n/i18n.svelte';
  import { after, epdOf, fenOf, initialPosition, parseUciMove, sanOf, standardUci, type Color, type NormalMove, type Position } from '../lib/chess/util';
  import { addMove, buildFromGames, explorerMoves, removeMove, repertoireOf, type ExplorerMove } from '../lib/services/repertoire';
  import { openingBook } from '../lib/services/analysis.svelte';
  import { dataVersion, type RepertoireRow } from '../lib/db/db.svelte';
  import { moveSound, play } from '../lib/sound';
  import { toast } from '../lib/ui/toast.svelte';
  import { confetti } from '../lib/ui/confetti';

  let color = $state<Color>('white');
  let path = $state<string[]>([]);
  let rep = $state<Map<string, RepertoireRow>>(new Map());
  let explorer = $state<{ source: 'lichess' | 'book'; moves: ExplorerMove[] } | null>(null);
  let opening = $state('');
  let mode = $state<'build' | 'drill'>('build');
  let building = $state(false);

  $effect(() => { void dataVersion.n; repertoireOf(color).then((m) => (rep = m)); });

  const positions = $derived.by(() => {
    const out: Position[] = [initialPosition()];
    for (const u of path) out.push(after(out.at(-1)!, parseUciMove(out.at(-1)!, u)!));
    return out;
  });
  const pos = $derived(positions.at(-1)!);
  const row = $derived(rep.get(epdOf(pos)));
  const prevRow = $derived(path.length ? rep.get(epdOf(positions.at(-2)!)) : undefined);
  const lastInRep = $derived(!path.length || !!prevRow?.moves.some((m) => m.uci === path.at(-1)));
  const sans = $derived(path.map((u, i) => sanOf(positions[i], u)));

  // Explorador y nombre de la apertura de la posición actual (con un pequeño retardo al navegar rápido).
  let timer: ReturnType<typeof setTimeout>;
  $effect(() => {
    const p = pos;
    explorer = null;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const [ex, book] = await Promise.all([explorerMoves(p), openingBook()]);
      if (p !== pos) return;
      explorer = ex;
      for (let i = positions.length - 1; i >= 0; i--) {
        const n = book.nameOf(epdOf(positions[i]));
        if (n) { opening = `${n.eco} ${n.name}`; return; }
      }
      opening = '';
    }, 250);
  });
  onDestroy(() => clearTimeout(timer));

  function onMove(m: NormalMove) {
    if (mode === 'drill') return onDrill(m);
    const u = standardUci(pos, m);
    moveSound(sanOf(pos, u));
    path = [...path, u];
  }

  const go = (u: string) => { moveSound(sanOf(pos, u)); path = [...path, u]; };
  const add = (u: string) => addMove(color, pos, u, 'explorer');
  const addLast = () => addMove(color, positions.at(-2)!, path.at(-1)!, 'manual');

  async function build() {
    building = true;
    const n = await buildFromGames(color);
    building = false;
    toast(n ? t('repBuilt', { n }) : t('repBuiltNone'), n ? 'ok' : 'info');
  }

  const shapes = $derived.by(() => {
    if (mode === 'drill') return drillHint ? ([{ orig: drillHint.slice(0, 2), dest: drillHint.slice(2, 4), brush: 'green' }] as Arrow[]) : [];
    return (row?.moves ?? []).map((m) => ({ orig: m.uci.slice(0, 2), dest: m.uci.slice(2, 4), brush: pos.turn === color ? 'green' : 'paleBlue' })) as Arrow[];
  });

  const total = (m: ExplorerMove) => m.white + m.draws + m.black;
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

  // ---- Entrenamiento: el rival juega tus respuestas esperadas y tú, tus jugadas. ----
  let drillHint = $state<string | null>(null);
  let drillMsg = $state<'go' | 'ok' | 'bad' | 'end' | 'empty'>('go');
  let lines = $state(0);
  let misses = $state(0);
  let busy = $state(false);
  const later: ReturnType<typeof setTimeout>[] = [];
  onDestroy(() => later.forEach(clearTimeout));

  function startDrill() {
    mode = 'drill';
    lines = 0; misses = 0;
    nextLine();
  }

  function nextLine() {
    path = [];
    drillHint = null;
    drillMsg = 'go';
    if (!rep.size) { drillMsg = 'empty'; return; }
    if (color === 'black') opponentMove();
  }

  function opponentMove() {
    const r = rep.get(epdOf(pos));
    if (!r?.moves.length) return endLine();
    busy = true;
    later.push(setTimeout(() => {
      const m = r.moves[Math.floor(Math.random() * r.moves.length)];
      moveSound(m.san);
      path = [...path, m.uci];
      busy = false;
      if (!rep.get(epdOf(pos))?.moves.length) endLine();
    }, 450));
  }

  function endLine() {
    if (!path.length) { drillMsg = 'empty'; return; }
    drillMsg = 'end';
    lines++;
    play('solved');
    if (lines % 5 === 0) confetti();
  }

  function onDrill(m: NormalMove) {
    if (busy || drillMsg === 'end') return;
    const r = rep.get(epdOf(pos));
    const u = standardUci(pos, m);
    if (!r?.moves.length) return endLine();
    if (r.moves.some((x) => x.uci === u)) {
      moveSound(sanOf(pos, u));
      path = [...path, u];
      drillHint = null;
      drillMsg = 'ok';
      opponentMove();
    } else {
      misses++;
      drillMsg = 'bad';
      drillHint = r.moves[0].uci;
      play('wrong');
    }
  }
</script>

<header class="top rise">
  <div>
    <h1>{t('navRepertoire')}</h1>
    <p class="muted">{t('repLead')}</p>
  </div>
  <div class="seg">
    <button aria-pressed={color === 'white'} onclick={() => { color = 'white'; path = []; mode = 'build'; }}>{t('sideWhite')}</button>
    <button aria-pressed={color === 'black'} onclick={() => { color = 'black'; path = []; mode = 'build'; }}>{t('sideBlack')}</button>
  </div>
</header>

<div class="layout">
  <div class="boardbox rise" style="--i:1">
    <Board fen={fenOf(pos)} orientation={color} lastMove={path.length ? [path.at(-1)!.slice(0, 2), path.at(-1)!.slice(2, 4)] : null} movable={mode === 'drill' ? (busy || pos.turn !== color ? null : color) : pos.turn} {onMove} {shapes} />
  </div>

  <aside class="panel rise" style="--i:2">
    {#if mode === 'build'}
      <div class="row">
        <button class="btn primary" onclick={startDrill} disabled={!rep.size}><Dumbbell size={16} /> {t('repDrill')}</button>
        <button class="btn" onclick={build} disabled={building}><Hammer size={16} /> {t('repBuild')}</button>
      </div>

      <div class="card pad">
        <div class="line">
          <button class="btn icon sm ghost" onclick={() => (path = [])} disabled={!path.length} aria-label={t('startPosition')}><RotateCcw size={15} /></button>
          <button class="btn icon sm ghost" onclick={() => (path = path.slice(0, -1))} disabled={!path.length} aria-label={t('prevMove')}><Undo2 size={15} /></button>
          <p class="moves">{#each sans as s, i}{#if i % 2 === 0}<span class="faint">{i / 2 + 1}.</span>{/if}<button class="mv" onclick={() => (path = path.slice(0, i + 1))}>{localizeSan(s)}</button>{/each}{#if !sans.length}<span class="faint">{t('startPosition')}</span>{/if}</p>
        </div>
        {#if opening}<p class="opening"><BookOpen size={14} /> {opening}</p>{/if}
        {#if !lastInRep}
          <button class="btn sm primary" onclick={addLast}><Plus size={14} /> {t('repAddMove', { san: localizeSan(sans.at(-1) ?? '') })}</button>
        {/if}
      </div>

      <div class="card pad">
        <h2>{pos.turn === color ? t('repYourMoves') : t('repTheirMoves')}</h2>
        {#if row?.moves.length}
          <ul class="mine">
            {#each row.moves as m (m.uci)}
              <li class="pop">
                <button class="mv big" onclick={() => go(m.uci)}>{localizeSan(m.san)}</button>
                <small class="faint">{t(`repSource.${m.source}`)}</small>
                <button class="btn icon sm ghost" onclick={() => removeMove(color, row.epd, m.uci)} aria-label={t('delete')}><X size={14} /></button>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="faint small">{t('repNoMoves')}</p>
        {/if}
      </div>

      <div class="card pad">
        <h2>{#if explorer?.source === 'book'}<Library size={14} /> {t('repBook')}{:else}<Globe size={14} /> {t('repExplorer')}{/if}</h2>
        {#if !explorer}
          <div class="skeleton" style="height:120px"></div>
        {:else if !explorer.moves.length}
          <p class="faint small">{t('repNoExplorer')}</p>
        {:else}
          <ul class="ex">
            {#each explorer.moves as m (m.uci)}
              {@const n = total(m)}
              <li>
                <button class="mv" onclick={() => go(m.uci)}>{localizeSan(m.san)}</button>
                {#if n}
                  <span class="faint num small">{fmtNum(n)}</span>
                  <span class="wdl" title="{pct(m.white, n)}% · {pct(m.draws, n)}% · {pct(m.black, n)}%">
                    <i class="w" style:flex={m.white}>{pct(m.white, n) >= 18 ? `${pct(m.white, n)}%` : ''}</i><i class="d" style:flex={m.draws}></i><i class="b" style:flex={m.black}>{pct(m.black, n) >= 18 ? `${pct(m.black, n)}%` : ''}</i>
                  </span>
                {:else}<span class="spacer"></span>{/if}
                {#if row?.moves.some((x) => x.uci === m.uci)}
                  <span class="in"><Check size={14} /></span>
                {:else}
                  <button class="btn icon sm" onclick={() => add(m.uci)} aria-label={t('repAddMove', { san: m.san })}><Plus size={14} /></button>
                {/if}
              </li>
            {/each}
          </ul>
          {#if explorer.source === 'lichess'}<p class="faint tiny">{t('repExplorerNote')}</p>{/if}
        {/if}
      </div>
      <p class="faint small">{t('repCount', { n: rep.size })}</p>
    {:else}
      <div class="card pad drill">
        {#key drillMsg + path.length}
          <p class="msg pop {drillMsg}">
            {#if drillMsg === 'ok'}<Check size={18} /> {t('puzzleCorrect')}
            {:else if drillMsg === 'bad'}<X size={18} /> {t('repWrong')}
            {:else if drillMsg === 'end'}<Check size={18} /> {t('repLineDone')}
            {:else if drillMsg === 'empty'}{t('repEmpty')}
            {:else}{t('repYourTurn')}{/if}
          </p>
        {/key}
        <div class="kpis"><span><b class="num">{lines}</b> {t('repLines')}</span><span><b class="num">{misses}</b> {t('repMisses')}</span></div>
        <div class="row">
          {#if drillMsg === 'end'}<button class="btn primary" onclick={nextLine}>{t('next')}</button>{/if}
          <button class="btn ghost" onclick={() => { mode = 'build'; path = []; drillHint = null; }}>{t('repBackToBuild')}</button>
        </div>
      </div>
    {/if}
  </aside>
</div>

<style>
  .top { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
  .top p { margin: 6px 0 0; }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); gap: 22px; align-items: start; }
  .boardbox { width: min(100%, calc(100dvh - 150px)); justify-self: center; }
  .panel { display: grid; gap: 12px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  h2 { font-size: 0.85rem; margin: 0 0 10px; display: flex; align-items: center; gap: 6px; color: var(--text-2); }
  .line { display: flex; align-items: flex-start; gap: 4px; }
  .moves { margin: 4px 0 0 4px; display: flex; flex-wrap: wrap; gap: 2px 4px; align-items: baseline; flex: 1; }
  .mv { border: 0; background: none; color: var(--text); font: inherit; font-weight: 700; padding: 2px 6px; border-radius: 6px; cursor: pointer; }
  .mv:hover { background: var(--surface-2); }
  .mv.big { font-size: 1.05rem; }
  .opening { display: flex; gap: 6px; align-items: center; margin: 10px 0 0; color: var(--accent); font-weight: 600; font-size: 0.88rem; }
  .card .btn.primary.sm { margin-top: 10px; }
  .mine, .ex { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .mine li { display: flex; align-items: center; gap: 8px; }
  .mine small { flex: 1; }
  .ex li { display: grid; grid-template-columns: 64px 54px 1fr 32px; align-items: center; gap: 8px; }
  .wdl { display: flex; gap: 2px; height: 18px; border-radius: 5px; overflow: hidden; font-size: 0.66rem; font-weight: 700; }
  .wdl i { display: grid; place-items: center; font-style: normal; min-width: 2px; }
  .wdl .w { background: #f1efe9; color: #222; }
  .wdl .d { background: var(--text-3); }
  .wdl .b { background: #2a2a33; color: #eee; }
  .spacer { grid-column: span 2; }
  .in { display: grid; place-items: center; color: var(--ok-text); }
  .small { font-size: 0.84rem; margin: 0; }
  .tiny { font-size: 0.74rem; margin: 10px 0 0; }
  .drill { display: grid; gap: 12px; }
  .msg { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 1.05rem; margin: 0; }
  .msg.ok, .msg.end { color: var(--ok-text); }
  .msg.bad { color: var(--bad-text); }
  .kpis { display: flex; gap: 18px; color: var(--text-2); }
  .kpis b { font-size: 1.4rem; color: var(--text); }
  @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
</style>
