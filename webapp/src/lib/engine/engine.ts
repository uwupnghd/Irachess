import { lineValue, parseInfoLine, type EngineLine } from './uci';

export type Flavor = 'lite' | 'full';

interface Job {
  start: () => void;
  lines: Map<number, EngineLine>;
  resolve: (lines: EngineLine[]) => void;
  reject: (e: unknown) => void;
  onInfo?: (lines: EngineLine[]) => void;
}

const sorted = (m: Map<number, EngineLine>) => [...m.values()].sort((a, b) => lineValue(b) - lineValue(a));

/** Un proceso de Stockfish en un Web Worker que habla UCI. */
export class EngineWorker {
  private worker: Worker;
  private readyWaiters: (() => void)[] = [];
  private job: Job | null = null;
  private queue: Job[] = [];
  private multipv = 0;
  dead = false;

  constructor(url: string) {
    this.worker = new Worker(url);
    this.worker.onmessage = (e: MessageEvent) => {
      if (typeof e.data === 'string') this.onLine(e.data);
    };
    this.worker.onerror = (e) => {
      this.dead = true;
      const err = new Error(e.message || 'engine error');
      this.job?.reject(err);
      this.queue.splice(0).forEach((j) => j.reject(err));
      this.readyWaiters.splice(0).forEach((w) => w());
    };
  }

  send(cmd: string) { this.worker.postMessage(cmd); }

  ready(timeoutMs = 30000): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('engine timeout')), timeoutMs);
      this.readyWaiters.push(() => { clearTimeout(timer); this.dead ? reject(new Error('engine died')) : resolve(); });
      this.send('isready');
    });
  }

  async init(threads: number, hashMb: number) {
    this.send('uci');
    this.send(`setoption name Threads value ${threads}`);
    this.send(`setoption name Hash value ${hashMb}`);
    await this.ready();
  }

  private onLine(line: string) {
    if (line === 'readyok') {
      this.readyWaiters.shift()?.();
    } else if (line.startsWith('bestmove')) {
      const job = this.job;
      this.job = null;
      job?.resolve(sorted(job.lines));
      this.next();
    } else if (this.job) {
      const info = parseInfoLine(line);
      if (info) {
        this.job.lines.set(info[0], info[1]);
        if (this.job.onInfo && info[0] === this.multipv) this.job.onInfo(sorted(this.job.lines));
      }
    }
  }

  private next() {
    if (this.job || !this.queue.length) return;
    this.job = this.queue.shift()!;
    this.job.start();
  }

  private enqueue(start: (job: Job) => void, onInfo?: (l: EngineLine[]) => void): Promise<EngineLine[]> {
    return new Promise((resolve, reject) => {
      const job: Job = { lines: new Map(), resolve, reject, onInfo, start: () => start(job) };
      this.queue.push(job);
      this.next();
    });
  }

  /** Analiza [fen] y devuelve hasta [multipv] líneas, la mejor primero. */
  analyse(fen: string, o: { depth?: number; ms?: number; multipv?: number; onInfo?: (l: EngineLine[]) => void }): Promise<EngineLine[]> {
    const mpv = o.multipv ?? 3;
    return this.enqueue(() => {
      if (this.multipv !== mpv) { this.send(`setoption name MultiPV value ${mpv}`); this.multipv = mpv; }
      this.send(`position fen ${fen}`);
      const limits = [o.depth ? `depth ${o.depth}` : '', o.ms ? `movetime ${o.ms}` : ''].join(' ').trim();
      this.send(`go ${limits || 'infinite'}`);
    }, o.onInfo);
  }

  /** Mejor jugada con nivel limitado (Skill Level 0–20 o Elo). */
  async bestMove(fen: string, o: { skill?: number; elo?: number; ms: number }): Promise<string | null> {
    const lines = await this.enqueue(() => {
      if (o.elo) {
        this.send('setoption name UCI_LimitStrength value true');
        this.send(`setoption name UCI_Elo value ${o.elo}`);
      } else {
        this.send('setoption name UCI_LimitStrength value false');
        this.send(`setoption name Skill Level value ${o.skill ?? 20}`);
      }
      if (this.multipv !== 1) { this.send('setoption name MultiPV value 1'); this.multipv = 1; }
      this.send(`position fen ${fen}`);
      this.send(`go movetime ${o.ms}`);
    });
    this.send('setoption name UCI_LimitStrength value false');
    this.send('setoption name Skill Level value 20');
    return lines[0]?.pv[0] ?? null;
  }

  /** Detiene la búsqueda en curso y descarta las pendientes. */
  stop(clearQueue = true) {
    if (clearQueue) this.queue.splice(0).forEach((j) => j.resolve([]));
    if (this.job) this.send('stop');
  }

  terminate() {
    this.stop();
    this.worker.terminate();
    this.dead = true;
  }
}

export const isolated = () => typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
export const cores = () => Math.max(1, navigator.hardwareConcurrency || 4);

let fullUrl: Promise<string> | null = null;

/** Descarga (o lee de la caché) el motor completo troceado y devuelve una URL blob. */
export function fullEngineWasm(onProgress?: (fraction: number) => void): Promise<string> {
  fullUrl ??= (async () => {
    const cache = await caches.open('engine-full');
    const manifest = (await (await fetch('/engine/full/manifest.json')).json()) as { size: number; sha256: string; parts: string[] };
    const chunks: Uint8Array[] = [];
    let done = 0;
    for (const part of manifest.parts) {
      const url = `/engine/full/${part}?v=${manifest.sha256.slice(0, 12)}`;
      let res = await cache.match(url);
      if (!res) {
        const net = await fetch(url);
        if (!net.ok) throw new Error(`HTTP ${net.status}`);
        await cache.put(url, net.clone());
        res = net;
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      chunks.push(buf);
      done += buf.length;
      onProgress?.(done / manifest.size);
    }
    const blob = new Blob(chunks as BlobPart[], { type: 'application/wasm' });
    if (blob.size !== manifest.size) throw new Error('engine size mismatch');
    return URL.createObjectURL(blob);
  })();
  fullUrl.catch(() => (fullUrl = null));
  return fullUrl;
}

export async function hasFullEngineCached(): Promise<boolean> {
  try {
    const cache = await caches.open('engine-full');
    return (await cache.keys()).length > 0;
  } catch {
    return false;
  }
}

export async function deleteFullEngine() {
  fullUrl = null;
  await caches.delete('engine-full');
}

/** Crea un motor del sabor pedido; multihilo solo si la página está aislada. */
export async function createEngine(flavor: Flavor, threads: number, hashMb: number): Promise<EngineWorker> {
  const multi = isolated() && threads > 1;
  let url: string;
  if (flavor === 'full' && isolated()) {
    url = `/engine/stockfish-19.js#${encodeURIComponent(await fullEngineWasm())}`;
  } else {
    url = multi ? '/engine/stockfish-19-lite.js' : '/engine/stockfish-19-lite-single.js';
  }
  const e = new EngineWorker(url);
  await e.init(multi || flavor === 'full' ? threads : 1, hashMb);
  return e;
}
