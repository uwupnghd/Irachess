<script lang="ts" module>
  import type { DrawShape } from '@lichess-org/chessground/draw';
  export type Arrow = DrawShape;
</script>

<script lang="ts">
  import { Chessground } from '@lichess-org/chessground';
  import type { Api } from '@lichess-org/chessground/api';
  import type { Key } from '@lichess-org/chessground/types';
  import { chessgroundDests } from 'chessops/compat';
  import { onDestroy, onMount } from 'svelte';
  import { positionFromFen, makeSquare, type Color, type NormalMove, type Role } from '../chess/util';
  import { parseSquare } from 'chessops/util';
  import { settings, reducedMotion } from '../stores/settings.svelte';
  import { t } from '../i18n/i18n.svelte';

  interface Props {
    fen: string;
    orientation?: Color;
    lastMove?: [string, string] | null;
    /** Bando que puede mover (null = solo ver). */
    movable?: Color | null;
    shapes?: DrawShape[];
    onMove?: (move: NormalMove) => void;
    onSquare?: (square: string) => void;
    coords?: boolean;
    /** Casillas resaltadas extra (clase CSS por casilla). */
    highlights?: Map<string, string>;
    label?: string;
  }

  let { fen, orientation = 'white', lastMove = null, movable = null, shapes = [], onMove, onSquare, coords, highlights, label }: Props = $props();

  let el: HTMLDivElement;
  let cg: Api | null = null;
  let promo = $state<{ from: string; to: string; color: Color } | null>(null);

  const brushes = {
    green: { key: 'g', color: '#2ebd6b', opacity: 0.9, lineWidth: 10 },
    red: { key: 'r', color: '#e5484d', opacity: 0.9, lineWidth: 10 },
    blue: { key: 'b', color: '#5b8cff', opacity: 0.85, lineWidth: 10 },
    yellow: { key: 'y', color: '#f2b705', opacity: 0.9, lineWidth: 10 },
    paleBlue: { key: 'pb', color: '#5b8cff', opacity: 0.45, lineWidth: 12 },
    paleGreen: { key: 'pg', color: '#2ebd6b', opacity: 0.45, lineWidth: 12 },
    paleRed: { key: 'pr', color: '#e5484d', opacity: 0.45, lineWidth: 12 },
    paleGrey: { key: 'pgr', color: '#4a4a4a', opacity: 0.35, lineWidth: 12 },
    purple: { key: 'p', color: '#7c5cff', opacity: 0.85, lineWidth: 10 },
    pink: { key: 'pk', color: '#ee2080', opacity: 0.5, lineWidth: 10 },
    white: { key: 'w', color: '#ffffff', opacity: 1, lineWidth: 10 },
    paleWhite: { key: 'pwh', color: '#ffffff', opacity: 0.6, lineWidth: 10 },
  };

  function config() {
    const pos = (() => { try { return positionFromFen(fen); } catch { return null; } })();
    const turn: Color = pos?.turn ?? 'white';
    const canMove = !!movable && !!pos && turn === movable && !pos.isEnd();
    return {
      fen: fen.split(' ')[0],
      orientation,
      turnColor: turn,
      check: pos?.isCheck() ? turn : false,
      lastMove: (lastMove ?? undefined) as Key[] | undefined,
      coordinates: coords ?? settings.coords,
      viewOnly: false,
      animation: { enabled: !reducedMotion(), duration: 220 },
      highlight: { lastMove: true, check: true, custom: highlights as Map<Key, string> | undefined },
      movable: {
        free: false,
        color: canMove ? movable! : undefined,
        dests: canMove && pos ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map(),
        showDests: true,
      },
      premovable: { enabled: false },
      drawable: { enabled: true, visible: true, autoShapes: shapes, brushes },
    };
  }

  onMount(() => {
    cg = Chessground(el, {
      ...config(),
      movable: {
        ...config().movable,
        events: { after: (orig: Key, dest: Key) => handleMove(orig, dest) },
      },
      events: { select: (k: Key) => onSquare?.(k) },
    });
  });

  onDestroy(() => cg?.destroy());

  $effect(() => {
    // Reacciona a cualquier cambio de props.
    const c = config();
    cg?.set(c);
    cg?.setAutoShapes(shapes);
  });

  function handleMove(orig: Key, dest: Key) {
    const pos = positionFromFen(fen);
    const from = parseSquare(orig)!, to = parseSquare(dest)!;
    const piece = pos.board.get(from);
    if (piece?.role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0)) {
      promo = { from: orig, to: dest, color: piece.color };
      return;
    }
    onMove?.({ from, to });
    // Si el padre no acepta la jugada (fen igual), el tablero vuelve a la posición real.
    queueMicrotask(() => cg?.set(config()));
  }

  function choosePromotion(role: Role | null) {
    if (promo && role) onMove?.({ from: parseSquare(promo.from)!, to: parseSquare(promo.to)!, promotion: role });
    promo = null;
    cg?.set(config());
  }

  const promoLeft = $derived.by(() => {
    if (!promo) return 0;
    const file = parseSquare(promo.to)! & 7;
    return (orientation === 'white' ? file : 7 - file) * 12.5;
  });
  void makeSquare;
</script>

<div class="board-wrap" role="application" aria-label={label ?? t('boardLabel')}>
  <div class="board" bind:this={el}></div>
  {#if promo}
    <div class="promo" role="dialog" aria-label={t('promoteTo')}>
      <button class="scrim" aria-label={t('cancel')} onclick={() => choosePromotion(null)}></button>
      <div class="choices" style:left="{promoLeft}%">
        {#each ['queen', 'knight', 'rook', 'bishop'] as const as r}
          <button class="choice" aria-label={t('pieceName', { piece: r })} onclick={() => choosePromotion(r)}>
            <span class="piece-img {r} {promo.color}"></span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .board-wrap {
    position: relative;
    width: 100%;
    aspect-ratio: 1;
    container-type: inline-size;
    border-radius: 8px;
    box-shadow: 0 0 0 1px var(--border), 0 30px 60px -30px rgba(0, 0, 0, 0.6);
  }
  .board { width: 100%; height: 100%; }
  .promo { position: absolute; inset: 0; z-index: 20; }
  .scrim { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.45); border: 0; cursor: pointer; }
  .choices {
    position: absolute;
    top: 0;
    width: 12.5%;
    display: grid;
    gap: 2px;
    animation: rise var(--t-med) var(--ease-out) both;
  }
  .choice {
    aspect-ratio: 1;
    border: 0;
    border-radius: 50%;
    background: var(--surface-solid);
    box-shadow: var(--shadow-pop);
    cursor: pointer;
    padding: 8%;
    transition: transform var(--t-fast) var(--ease-spring);
  }
  .choice:hover { transform: scale(1.08); }
  .choice .piece-img { width: 100%; height: 100%; }
</style>
