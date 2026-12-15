<script lang="ts">
  import { ArrowLeft, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Download, FlipVertical2, Lightbulb, RotateCcw, Target, Clock } from '@lucide/svelte';
  import { tick } from 'svelte';
  import Board, { type Arrow } from '../lib/ui/Board.svelte';
  import EvalBar from '../lib/ui/EvalBar.svelte';
  import EvalGraph from '../lib/ui/EvalGraph.svelte';
  import ClassBadge from '../lib/ui/ClassBadge.svelte';
  import Ring from '../lib/ui/Ring.svelte';
  import { glyphSvg, CLS_SYMBOL, clsColor, clsLabel } from '../lib/ui/cls';
  import { renderExplanation, renderPart } from '../lib/ui/explain';
  import { link, navigate } from '../lib/router.svelte';
  import { fmtDate, fmtNum, localizeSan, t } from '../lib/i18n/i18n.svelte';
  import { getAnalysis, getGame } from '../lib/db/games';
  import type { GameRow } from '../lib/db/db.svelte';
  import { annotatedPgn, header, parseGames, positionsOf, type ParsedGame } from '../lib/domain/pgn';
  import { MOVE_CLASSES, countsOf, isBad, sideOf, whiteWins, moveNumberOf, type GameReport, type MoveReport } from '../lib/domain/report';
  import { evalLabel, winPercent } from '../lib/domain/win';
  import { analyseGame, jobs } from '../lib/services/analysis.svelte';
  import { after, fenOf, positionFromFen, sanOf, standardUci, turnOfFen, type Color, type NormalMove } from '../lib/chess/util';
  import { moveSound, play } from '../lib/sound';
  import { settings, reducedMotion } from '../lib/stores/settings.svelte';
  import type { PresetName } from '../lib/engine/uci';

  let { id }: { id: string } = $props();

  let game = $state<GameRow | null>(null);
  let parsed = $state<ParsedGame | null>(null);
  let fens = $state<string[]>([]);
  let stored = $state<GameReport | null>(null);
  let missing = $state(false);
  let cur = $state(0);
  let orientation = $state<Color>('white');
  let tab = $state<'moves' | 'summary'>('moves');
  let filter = $state<'all' | 'mine' | 'blunders'>('all');
  let showBest = $state(true);
  let trying = $state<{ solved: boolean; wrong: string | null; reveal: boolean; san: string; fen: string | null; last: [string, string] | null } | null>(null);
  let listEl = $state<HTMLElement | undefined>();

  $effect(() => { void load(id); });

  async function load(gameId: string) {
    missing = false;
    const g = await getGame(gameId);
    if (!g || g.deleted) { missing = true; return; }
    const [p] = parseGames(g.pgn);
    game = g;
    parsed = p;
    fens = positionsOf(p).map(fenOf);
    orientation = g.userSide ?? 'white';
    stored = (await getAnalysis(gameId))?.report ?? null;
    cur = 0;
    trying = null;
    if (!stored && !jobs[gameId]) void analyseGame(gameId);
  }

  const job = $derived(jobs[id]);
  const report = $derived(job?.report ?? stored);
  const last = $derived(Math.max(0, fens.length - 1));
  const m: MoveReport | null = $derived(cur > 0 ? (report?.moves[cur - 1] ?? null) : null);
  const ply = $derived(cur > 0 ? parsed?.plies[cur - 1] : undefined);
  const wins = $derived(report ? whiteWins(report) : []);
  const running = $derived(!!job && !job.finished && !job.error);
  const userSide = $derived(game?.userSide ?? null);

  const squares = (uci: string): [string, string] => [uci.slice(0, 2), uci.slice(2, 4)];

  function go(i: number, sound = false) {
    const next = Math.max(0, Math.min(last, i));
    if (next === cur) return;
    if (sound && next === cur + 1 && parsed) moveSound(parsed.plies[cur].san);
    cur = next;
    trying = null;
  }

  // Mantiene visible la jugada activa en la lista.
  $effect(() => {
    void cur;
    tick().then(() => listEl?.querySelector('.active')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }));
  });

  const bestDiffers = $derived(!!m && !!m.alt[0] && m.alt[0].uci !== m.uci);

  const shapes: Arrow[] = $derived.by(() => {
    if (!m) return [];
    if (trying) return trying.reveal && m.alt[0] ? [{ orig: m.alt[0].uci.slice(0, 2), dest: m.alt[0].uci.slice(2, 4), brush: 'green' }] as Arrow[] : [];
    const out: Arrow[] = [{ orig: m.uci.slice(2, 4), customSvg: { html: glyphSvg(m.cls) } } as Arrow];
    if (showBest && bestDiffers && m.cls !== 'book') out.push({ orig: m.alt[0].uci.slice(0, 2), dest: m.alt[0].uci.slice(2, 4), brush: isBad(m.cls) ? 'green' : 'paleGreen' } as Arrow);
    return out;
  });

  const boardFen = $derived(trying && cur > 0 ? (trying.fen ?? fens[cur - 1]) : (fens[cur] ?? fens[0]));
  const lastMove = $derived.by(() => {
    if (!parsed) return null;
    if (trying?.last) return trying.last;
    const i = trying ? cur - 2 : cur - 1;
    return i >= 0 ? squares(parsed.plies[i].uci) : null;
  });

  /** Evaluación tras la posición actual, desde las blancas. */
  const bar = $derived.by(() => {
    if (!report) return { cp: null, mate: null, win: null };
    if (!m) return { cp: null, mate: null, win: report.w0 };
    return { cp: m.cp ?? null, mate: m.mate ?? null, win: m.mate === 0 ? wins[cur] : null };
  });

  // ---- Pruébalo tú ----
  function onTry(move: NormalMove) {
    if (!m || !trying || trying.solved) return;
    const pos = positionFromFen(fens[cur - 1]);
    const uci = standardUci(pos, move);
    const best = winPercent(m.alt[0].cp, m.alt[0].mate);
    const hit = m.alt.find((a) => a.uci === uci && winPercent(a.cp, a.mate) >= best - 3);
    if (hit) Object.assign(trying, { solved: true, san: hit.san, wrong: null, fen: fenOf(after(pos, move)), last: squares(uci) });
    else trying.wrong = sanOf(pos, uci);
    play(hit ? 'correct' : 'wrong');
  }
  const startTry = () => (trying = { solved: false, wrong: null, reveal: false, san: '', fen: null, last: null });

  // ---- Teclado ----
  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (el.closest('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'ArrowLeft') go(cur - 1);
    else if (k === 'ArrowRight') go(cur + 1, true);
    else if (k === 'ArrowUp' || k === 'Home') go(0);
    else if (k === 'ArrowDown' || k === 'End') go(last);
    else if (k === 'f' || k === 'F') orientation = orientation === 'white' ? 'black' : 'white';
    else if (k === ' ') showBest = !showBest;
    else return;
    e.preventDefault();
  }

  function exportPgn() {
    if (!parsed || !report) return;
    const text = annotatedPgn(parsed, report, (mv) => `${CLS_SYMBOL[mv.cls]} ${renderExplanation(mv.ex)}`.trim());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
    a.download = `${header(parsed, 'White')}-${header(parsed, 'Black')}.pgn`.replace(/[^\w.-]+/g, '_');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function reanalyse(preset: PresetName) {
    stored = null;
    void analyseGame(id, preset);
  }

  // ---- Lista de jugadas ----
  const rows = $derived.by(() => {
    if (!parsed) return [] as { n: number; w: number | null; b: number | null }[];
    const out: { n: number; w: number | null; b: number | null }[] = [];
    const blackFirst = turnOfFen(parsed.startFen) === 'black';
    const start = Number(parsed.startFen.split(' ')[5] ?? 1);
    parsed.plies.forEach((_, i) => {
      const idx = i + (blackFirst ? 1 : 0);
      const white = idx % 2 === 0;
      if (white || !out.length) out.push({ n: start + Math.floor(idx / 2), w: white ? i : null, b: white ? null : i });
      else out[out.length - 1].b = i;
    });
    return out;
  });

  const filtered = $derived.by(() => {
    if (!report || filter === 'all') return [];
    return report.moves.filter((mv) => (filter === 'blunders' ? mv.cls === 'blunder' : isBad(mv.cls) && (!userSide || sideOf(mv) === userSide)));
  });

  const moveTitle = (mv: MoveReport) => t(sideOf(mv) === 'white' ? 'moveOf' : 'moveOfBlack', { number: moveNumberOf(mv), san: localizeSan(mv.san) });
  const altEval = (mv: MoveReport, a: MoveReport['alt'][number]) => {
    const s = sideOf(mv) === 'white' ? 1 : -1;
    return evalLabel(a.cp == null ? null : a.cp * s, a.mate == null ? null : a.mate * s);
  };

  // ---- Resumen ----
  const playerName = (c: Color) => (parsed ? header(parsed, c === 'white' ? 'White' : 'Black') : '');
  const elo = (c: Color) => { const v = parsed?.headers[c === 'white' ? 'WhiteElo' : 'BlackElo']; return v && v !== '?' ? v : ''; };
  const openingText = $derived.by(() => {
    const o = report?.opening;
    if (!o || !parsed) return '';
    if (!o.name) return t('summaryNoOpening');
    if (o.exit == null) return t('summaryInBook');
    const p = parsed.plies[o.exit];
    if (!p) return t('summaryInBook');
    const mover = turnOfFen(p.fenBefore);
    const args = { move: Number(p.fenBefore.split(' ')[5]), san: localizeSan(p.san), book: o.book.map((s) => localizeSan(s)).join(', ') || '—' };
    return t(userSide && mover !== userSide ? 'summaryOpponentLeftBook' : 'summaryLeftBook', args);
  });
  const phaseKeys = { opening: 'phaseOpening', middlegame: 'phaseMiddlegame', endgame: 'phaseEndgame' } as const;
  const worstPhase = $derived.by(() => {
    if (!report) return null;
    const side = userSide ?? 'white';
    const entries = (Object.keys(phaseKeys) as (keyof typeof phaseKeys)[]).map((ph) => [ph, report.phases[`${side}.${ph}`]] as const)
      .filter(([, s]) => s && s.n > 0 && s.err > 0).sort((a, b) => b[1].err - a[1].err);
    return entries[0]?.[0];
  });
  const counts = $derived(report ? { white: countsOf(report, 'white'), black: countsOf(report, 'black') } : null);
</script>

<svelte:window onkeydown={onKey} />

{#if missing}
  <div class="card pad empty rise">
    <h2>{t('gameNotFound')}</h2>
    <a class="btn" href="/games" use:link>{t('gamesTitle')}</a>
  </div>
{:else if parsed && game}
  <header class="top rise">
    <a class="btn icon ghost" href="/games" use:link aria-label={t('gamesTitle')}><ArrowLeft size={18} /></a>
    <div class="players">
      <h1>
        <span class="pl"><i class="dot w"></i>{playerName('white')}{#if elo('white')} <small class="faint num">{elo('white')}</small>{/if}</span>
        <span class="vs faint">{game.result}</span>
        <span class="pl"><i class="dot b"></i>{playerName('black')}{#if elo('black')} <small class="faint num">{elo('black')}</small>{/if}</span>
      </h1>
      <p class="muted">
        {#if report?.opening.name}<span>{report.opening.eco} · {report.opening.name}</span> · {/if}
        {#if game.date}{fmtDate(game.date)}{/if}
      </p>
    </div>
    <div class="actions">
      <button class="btn icon ghost" onclick={() => (orientation = orientation === 'white' ? 'black' : 'white')} aria-label={t('flipBoard')} title={t('flipBoard')}><FlipVertical2 size={18} /></button>
      <button class="btn icon ghost" onclick={exportPgn} disabled={!report || running} aria-label={t('exportPgn')} title={t('exportPgn')}><Download size={18} /></button>
      <select class="input sm" aria-label={t('reanalyze')} disabled={running} onchange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v) reanalyse(v as PresetName); (e.target as HTMLSelectElement).value = ''; }}>
        <option value="">{t('reanalyze')}</option>
        <option value="fast">{t('presetFast')}</option>
        <option value="normal">{t('presetNormal')}</option>
        <option value="deep">{t('presetDeep')}</option>
      </select>
    </div>
  </header>

  {#if running}
    <div class="progress-line" role="progressbar" aria-valuemin="0" aria-valuemax={job.total} aria-valuenow={job.done} aria-label={t('analyzing', { done: job.done, total: job.total })}>
      <i style:transform="scaleX({job.total ? job.done / job.total : 0})"></i>
    </div>
  {/if}

  <div class="layout">
    <section class="boardcol rise" style="--i:1">
      <div class="boardrow">
        <div class="evalbar"><EvalBar {...bar} {orientation} /></div>
        <div class="boardbox">
          <Board
            fen={boardFen}
            {orientation}
            {lastMove}
            {shapes}
            movable={trying && !trying.solved ? turnOfFen(fens[cur - 1]) : null}
            onMove={onTry}
          />
        </div>
      </div>
      <nav class="controls" aria-label={t('moveNavigation')}>
        <button class="btn icon" onclick={() => go(0)} disabled={cur === 0} aria-label={t('firstMove')}><ChevronFirst size={20} /></button>
        <button class="btn icon" onclick={() => go(cur - 1)} disabled={cur === 0} aria-label={t('prevMove')}><ChevronLeft size={20} /></button>
        <span class="pos num">{cur}/{last}</span>
        <button class="btn icon" onclick={() => go(cur + 1, true)} disabled={cur === last} aria-label={t('nextMove')}><ChevronRight size={20} /></button>
        <button class="btn icon" onclick={() => go(last)} disabled={cur === last} aria-label={t('lastMove')}><ChevronLast size={20} /></button>
        <button class="btn icon ghost" class:on={showBest} onclick={() => (showBest = !showBest)} aria-pressed={showBest} aria-label={t('showBestArrow')} title={t('showBestArrow')}><Lightbulb size={18} /></button>
      </nav>
    </section>

    <aside class="side rise" style="--i:2">
        {#if report && wins.length > 1}
          <div class="graph card"><EvalGraph whiteWins={wins} moves={report.moves} current={cur} total={fens.length} onSelect={(i) => go(i)} /></div>
        {:else}
          <div class="graph card skeleton" style="height:96px"></div>
        {/if}
      <div class="seg tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'moves'} onclick={() => (tab = 'moves')}>{t('tabMoves')}</button>
        <button role="tab" aria-selected={tab === 'summary'} onclick={() => (tab = 'summary')} disabled={!report}>{t('tabSummary')}</button>
      </div>

      {#if tab === 'moves'}
        <!-- Explicación de la jugada actual -->
        <div class="card pad expl">
          {#if job?.error}
            <p class="err">{t('engineUnavailable', { error: job.error })}</p>
            <button class="btn sm" onclick={() => reanalyse(settings.preset)}><RotateCcw size={15} /> {t('retry')}</button>
          {:else if cur === 0}
            <p class="faint small">{t('startPosition')}</p>
            {#if report?.opening.name}<p class="opening"><strong>{report.opening.eco}</strong> {report.opening.name}</p>{/if}
            {#if running && !report}<p class="muted">{t('analyzing', { done: job.done, total: job.total })}</p>{/if}
          {:else if m}
            {#key cur}
              <div class="expl-head pop">
                <ClassBadge cls={m.cls} size="lg" />
                <div>
                  <h3 style:color={clsColor(m.cls)}>{moveTitle(m)} · {clsLabel(m.cls)}</h3>
                  {#if m.ts != null}<span class="faint small"><Clock size={12} /> {fmtNum(m.ts / 1000, 1)} s</span>{/if}
                </div>
              </div>
              <p class="text">{renderExplanation(m.ex)}</p>
              {#if bestDiffers && m.cls !== 'book'}
                <p class="best"><Target size={15} /> {t('bestMoveWas', { san: localizeSan(m.alt[0].san) })} <span class="faint line">{localizeSan(m.alt[0].line.join(' '))}</span></p>
              {/if}
              {#if trying}
                <div class="try pop">
                  {#if trying.solved}
                    <p class="ok">{t('tryItCorrect', { san: localizeSan(trying.san) })}</p>
                  {:else if trying.wrong}
                    <p class="err">{t('tryItWrong', { san: localizeSan(trying.wrong) })}</p>
                  {:else}
                    <p>{t('tryItPrompt', { side: t(sideOf(m) === 'white' ? 'sideWhite' : 'sideBlack').toLowerCase() })}</p>
                  {/if}
                  <div class="row">
                    {#if !trying.solved}<button class="btn sm" onclick={() => trying && (trying.reveal = true)}>{t('tryItReveal')}</button>{/if}
                    <button class="btn sm ghost" onclick={() => (trying = null)}>{t('close')}</button>
                  </div>
                </div>
              {:else if isBad(m.cls) && m.alt.length}
                <button class="btn primary sm" onclick={startTry}>{t('tryIt')}</button>
              {/if}
              {#if m.alt.length > 1 && !trying}
                <details class="alts">
                  <summary>{t('alternatives')}</summary>
                  <ol>
                    {#each m.alt as a}
                      <li><b>{localizeSan(a.san)}</b> <span class="num chip">{altEval(m, a)}</span> <span class="faint">{localizeSan(a.line.slice(1, 6).join(' '))}</span></li>
                    {/each}
                  </ol>
                </details>
              {/if}
            {/key}
          {:else if ply}
            <h3>{localizeSan(ply.san)}</h3>
            <div class="skeleton" style="height:48px;margin-top:8px"></div>
          {/if}
        </div>

        <div class="seg small-seg">
          <button aria-pressed={filter === 'all'} onclick={() => (filter = 'all')}>{t('filterAll')}</button>
          <button aria-pressed={filter === 'mine'} onclick={() => (filter = 'mine')} disabled={!report}>{t('filterMyErrors')}</button>
          <button aria-pressed={filter === 'blunders'} onclick={() => (filter = 'blunders')} disabled={!report}>{t('filterBlunders')}</button>
        </div>

        <div class="card movelist" bind:this={listEl}>
          {#if filter === 'all'}
            <ol class="rows">
              {#each rows as r (r.n)}
                <li>
                  <span class="n faint num">{r.n}.</span>
                  {#each [r.w, r.b] as i}
                    {#if i == null}
                      <span class="cell"></span>
                    {:else}
                      {@const mv = report?.moves[i]}
                      <button class="cell" class:active={cur === i + 1} onclick={() => go(i + 1)}>
                        <span>{localizeSan(parsed.plies[i].san)}</span>
                        {#if mv && mv.cls !== 'good' && mv.cls !== 'excellent' && mv.cls !== 'book'}<i class="g" style:background={clsColor(mv.cls)}>{CLS_SYMBOL[mv.cls]}</i>{/if}
                      </button>
                    {/if}
                  {/each}
                </li>
              {/each}
            </ol>
          {:else if filtered.length}
            <ul class="errs">
              {#each filtered as mv (mv.ply)}
                <li><button class:active={cur === mv.ply + 1} onclick={() => go(mv.ply + 1)}>
                  <ClassBadge cls={mv.cls} size="sm" />
                  <span><b>{moveTitle(mv)}</b><br /><span class="faint small">{renderExplanation(mv.ex.slice(0, 1))}</span></span>
                </button></li>
              {/each}
            </ul>
          {:else}
            <p class="faint pad">{t('noErrorsFound')}</p>
          {/if}
        </div>
      {:else if report && counts}
        <div class="summary">
          <div class="card pad acc">
            {#each ['white', 'black'] as const as c}
              <div class="who" class:me={userSide === c}>
                <Ring value={(c === 'white' ? report.accW : report.accB) ?? 0} size={74} stroke={7}>
                  <b class="num">{fmtNum((c === 'white' ? report.accW : report.accB) ?? 0)}</b>
                </Ring>
                <span>{playerName(c)}{#if userSide === c} <small class="chip">{t('you')}</small>{/if}</span>
              </div>
            {/each}
          </div>

          <div class="card pad">
            <h3>{t('summaryCounts')}</h3>
            <table class="counts">
              <thead><tr><th></th><th class="num">⚪</th><th class="num">⚫</th></tr></thead>
              <tbody>
                {#each MOVE_CLASSES as c}
                  {#if counts.white[c] + counts.black[c] > 0}
                    <tr><td><ClassBadge cls={c} size="sm" label /></td><td class="num">{counts.white[c]}</td><td class="num">{counts.black[c]}</td></tr>
                  {/if}
                {/each}
              </tbody>
            </table>
          </div>

          <div class="card pad">
            <h3>{t('summaryOpening')}</h3>
            {#if report.opening.name}<p class="opening"><strong>{report.opening.eco}</strong> {report.opening.name}</p>{/if}
            <p class="muted">{openingText}</p>
          </div>

          <div class="card pad">
            <h3>{t('summaryPhases')} · {playerName(userSide ?? 'white')}</h3>
            {#each Object.entries(phaseKeys) as [ph, key]}
              {@const s = report.phases[`${userSide ?? 'white'}.${ph}`]}
              {#if s && s.n}
                <div class="phase">
                  <b>{t(key)}</b>
                  <span class="faint small">{t('summaryPhaseLine', { moves: s.n, acc: s.acc == null ? '—' : fmtNum(s.acc), errors: s.err })}</span>
                  <div class="progress"><i style:transform="scaleX({(s.acc ?? 0) / 100})"></i></div>
                </div>
              {/if}
            {/each}
            {#if worstPhase}<p class="warn small">{t('summaryWorstPhase', { phase: t(phaseKeys[worstPhase]).toLowerCase() })}</p>{/if}
          </div>

          {#if report.critical.length}
            <div class="card pad">
              <h3>{t('summaryCritical')}</h3>
              <ul class="errs">
                {#each report.critical as i}
                  {@const mv = report.moves[i]}
                  {#if mv}
                    <li><button onclick={() => { tab = 'moves'; go(i + 1); }}><ClassBadge cls={mv.cls} size="sm" /><b>{moveTitle(mv)}</b></button></li>
                  {/if}
                {/each}
              </ul>
            </div>
          {/if}

          <div class="card pad">
            <h3>{t('summaryRecommendations')}</h3>
            <ul class="recs">{#each report.rec as r}<li>{renderPart(r)}</li>{/each}</ul>
            {#if userSide}<button class="btn sm" onclick={() => navigate('/puzzles/train?theme=own')}>{t('puzzleMyErrors')}</button>{/if}
          </div>
        </div>
      {/if}
    </aside>
  </div>
{:else}
  <div class="layout"><div class="skeleton" style="aspect-ratio:1"></div><div class="skeleton" style="height:420px"></div></div>
{/if}

<style>
  .top { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; flex-wrap: wrap; }
  .players { flex: 1; min-width: 0; }
  h1 { font-size: clamp(1.1rem, 2.2vw, 1.5rem); display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin: 0; }
  .pl { display: inline-flex; align-items: center; gap: 8px; }
  .dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; box-shadow: 0 0 0 1px var(--border-strong); }
  .dot.w { background: #f4f1ea; }
  .dot.b { background: #1b1b22; }
  .vs { font-size: 0.9rem; font-weight: 600; }
  .players p { margin: 2px 0 0; font-size: 0.86rem; }
  .actions { display: flex; gap: 6px; align-items: center; }
  .input.sm { padding: 6px 10px; height: 36px; width: auto; }

  .progress-line { height: 3px; border-radius: 3px; background: var(--surface-2); overflow: hidden; margin: -4px 0 14px; }
  .progress-line i { display: block; height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent-2)); transform-origin: left; transition: transform var(--t-med) var(--ease-out); }

  .layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, 400px); gap: 22px; align-items: start; }
  .boardcol { display: grid; gap: 12px; justify-items: center; }
  .boardrow { display: flex; gap: 10px; width: min(100%, calc(100dvh - 190px) + 36px); }
  .evalbar { flex: 0 0 26px; display: flex; }
  .boardbox { flex: 1; min-width: 0; }
  .controls { display: flex; align-items: center; gap: 6px; }
  .controls .pos { min-width: 64px; text-align: center; color: var(--text-2); font-size: 0.9rem; }
  .controls .on { color: var(--accent-3); }
  .graph { overflow: hidden; padding: 0; }

  .side { display: flex; flex-direction: column; gap: 12px; position: sticky; top: 16px; max-height: calc(100dvh - 32px); }
  .side > :global(*) { flex-shrink: 0; }
  .side > .movelist, .side > .summary { flex: 1 1 auto; min-height: 0; }
  .side > .movelist { min-height: 140px; }
  .tabs { width: 100%; }
  .tabs button { flex: 1; }
  .expl { min-height: 128px; }
  .expl-head { display: flex; gap: 12px; align-items: center; margin-bottom: 8px; }
  .expl-head h3 { margin: 0; font-size: 1.05rem; }
  .text { margin: 0 0 10px; line-height: 1.55; }
  .best { display: flex; gap: 6px; align-items: baseline; flex-wrap: wrap; font-weight: 600; color: var(--c-best); margin: 0 0 10px; }
  .best .line { font-weight: 400; font-size: 0.85rem; }
  .try { border-radius: var(--r-md); background: var(--surface-2); padding: 12px; margin-top: 6px; }
  .try p { margin: 0 0 8px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  .alts { margin-top: 10px; font-size: 0.9rem; }
  .alts summary { cursor: pointer; color: var(--text-2); }
  .alts ol { margin: 8px 0 0; padding-left: 20px; display: grid; gap: 4px; }
  .small { font-size: 0.82rem; }
  .ok { color: var(--ok-text); font-weight: 600; }
  .err { color: var(--bad-text); font-weight: 600; }
  .warn { color: var(--warn-text); }
  .opening { margin: 4px 0; }
  .small-seg button { font-size: 0.8rem; padding: 6px 10px; }

  .movelist { overflow: auto; padding: 6px; min-height: 160px; overscroll-behavior: contain; }
  .rows { list-style: none; margin: 0; padding: 0; display: grid; }
  .rows li { display: grid; grid-template-columns: 40px 1fr 1fr; align-items: center; border-radius: 8px; }
  .rows li:nth-child(odd) { background: color-mix(in oklab, var(--surface-2) 45%, transparent); }
  .n { font-size: 0.82rem; padding-left: 8px; }
  .cell { display: flex; align-items: center; justify-content: space-between; gap: 6px; border: 0; background: none; color: var(--text); font: inherit; font-weight: 600; padding: 6px 10px; border-radius: 7px; cursor: pointer; text-align: left; min-height: 34px; transition: background var(--t-fast); }
  button.cell:hover { background: var(--surface-2); }
  .cell.active { background: var(--accent); color: var(--on-accent); }
  .g { font-style: normal; font-size: 0.68rem; font-weight: 800; color: #fff; border-radius: 999px; padding: 1px 6px; line-height: 1.4; }
  .errs { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .errs button { display: flex; gap: 10px; align-items: center; width: 100%; text-align: left; border: 0; background: none; color: var(--text); font: inherit; padding: 8px; border-radius: 10px; cursor: pointer; }
  .errs button:hover, .errs button.active { background: var(--surface-2); }

  .summary { display: grid; gap: 12px; overflow: auto; overscroll-behavior: contain; padding-bottom: 4px; }
  .summary h3 { margin: 0 0 10px; font-size: 0.95rem; }
  .acc { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .who { display: grid; justify-items: center; gap: 8px; text-align: center; font-weight: 600; padding: 8px; border-radius: var(--r-md); }
  .who.me { background: var(--surface-2); }
  .who b { font-size: 1.2rem; }
  .counts { width: 100%; border-collapse: collapse; }
  .counts td, .counts th { padding: 4px 6px; text-align: right; }
  .counts td:first-child { text-align: left; }
  .phase { display: grid; gap: 4px; margin-bottom: 10px; }
  .recs { margin: 0 0 12px; padding-left: 18px; display: grid; gap: 6px; line-height: 1.5; }
  .empty { text-align: center; display: grid; gap: 12px; justify-items: center; }

  @media (max-width: 1080px) {
    .layout { grid-template-columns: 1fr; }
    .side { position: static; max-height: none; }
    .movelist { max-height: 340px; }
  }
</style>
