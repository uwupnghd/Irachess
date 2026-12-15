import { reducedMotion } from '../stores/settings.svelte';

/** Celebración ligera: partículas en un canvas que se elimina solo (~1,4 s). */
export function confetti(origin?: { x: number; y: number }, count = 90) {
  if (reducedMotion()) return;
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '9999' });
  document.body.appendChild(canvas);
  const c = canvas.getContext('2d')!;
  c.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const colors = ['--accent', '--accent-2', '--accent-3', '--c-brilliant', '--c-inaccuracy'].map((v) => css.getPropertyValue(v).trim() || '#fff');
  const ox = origin?.x ?? innerWidth / 2, oy = origin?.y ?? innerHeight / 3;
  const ps = Array.from({ length: count }, () => {
    const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 7;
    return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4, w: 5 + Math.random() * 5, h: 3 + Math.random() * 4, col: colors[(Math.random() * colors.length) | 0] };
  });
  const t0 = performance.now();
  const frame = (now: number) => {
    const k = (now - t0) / 1400;
    c.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) {
      p.vy += 0.25; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      c.save();
      c.globalAlpha = Math.max(0, 1 - k);
      c.translate(p.x, p.y); c.rotate(p.r);
      c.fillStyle = p.col; c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      c.restore();
    }
    if (k < 1) requestAnimationFrame(frame); else canvas.remove();
  };
  requestAnimationFrame(frame);
}
