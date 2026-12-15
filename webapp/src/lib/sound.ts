import { settings } from './stores/settings.svelte';

/** Sonidos propios sintetizados con WebAudio (sin archivos de terceros). */
let ctx: AudioContext | null = null;
const audio = () => (ctx ??= new AudioContext());

function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; delay?: number; slide?: number } = {}) {
  const a = audio();
  const t = a.currentTime + (opts.delay ?? 0);
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (opts.slide) osc.frequency.exponentialRampToValueAtTime(opts.slide, t + dur);
  const peak = (opts.gain ?? 0.3) * settings.volume;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** Golpe de madera: ruido filtrado muy corto. */
function knock(freq: number, gain: number, delay = 0) {
  const a = audio();
  const t = a.currentTime + delay;
  const len = Math.floor(a.sampleRate * 0.05);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
  const src = a.createBufferSource();
  src.buffer = buf;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = 3;
  const g = a.createGain();
  g.gain.value = gain * settings.volume;
  src.connect(bp).connect(g).connect(a.destination);
  src.start(t);
  tone(freq / 4, 0.06, { gain: gain * 0.25, delay, type: 'triangle' });
}

export type Sfx = 'move' | 'capture' | 'check' | 'correct' | 'wrong' | 'solved' | 'achievement' | 'tick' | 'start' | 'end';

export function play(s: Sfx) {
  if (!settings.sound) return;
  try {
    if (audio().state === 'suspended') void audio().resume();
    switch (s) {
      case 'move': knock(1800, 0.9); break;
      case 'capture': knock(1200, 1.2); knock(900, 0.6, 0.035); break;
      case 'check': knock(1600, 0.9); tone(880, 0.12, { gain: 0.12, delay: 0.02, type: 'triangle' }); break;
      case 'correct': tone(660, 0.12, { gain: 0.18 }); tone(990, 0.16, { gain: 0.16, delay: 0.07 }); break;
      case 'wrong': tone(220, 0.22, { gain: 0.2, type: 'triangle', slide: 160 }); break;
      case 'solved': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { gain: 0.14, delay: i * 0.07, type: 'triangle' })); break;
      case 'achievement': [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.3, { gain: 0.12, delay: i * 0.09 })); break;
      case 'tick': tone(1400, 0.03, { gain: 0.06, type: 'square' }); break;
      case 'start': tone(440, 0.1, { gain: 0.12 }); tone(660, 0.14, { gain: 0.12, delay: 0.08 }); break;
      case 'end': tone(660, 0.14, { gain: 0.12 }); tone(440, 0.2, { gain: 0.12, delay: 0.1 }); break;
    }
  } catch { /* audio no disponible */ }
}

/** Sonido de una jugada SAN. */
export const moveSound = (san: string) => play(san.includes('+') || san.includes('#') ? 'check' : san.includes('x') ? 'capture' : 'move');
