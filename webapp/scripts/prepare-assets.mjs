// Copia al directorio public/ lo que la web sirve tal cual: el motor (npm
// `stockfish`), el libro de aperturas y los problemas del repositorio. El motor
// completo (~99 MB) se trocea en partes de 20 MB (límite de 25 MiB por archivo
// de Cloudflare Pages); el navegador las une al descargarlo.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync, statSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..');
const pub = join(root, 'public');
const sf = join(root, 'node_modules', 'stockfish', 'bin');

const engine = join(pub, 'engine');
mkdirSync(engine, { recursive: true });
for (const f of ['stockfish-19-lite.js', 'stockfish-19-lite.wasm', 'stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm', 'stockfish-19.js', 'stockfish-19-single.js']) {
  copyFileSync(join(sf, f), join(engine, f));
}
copyFileSync(join(root, 'node_modules', 'stockfish', 'Copying.txt'), join(engine, 'COPYING.txt'));

// Motor completo en partes (solo si cambia).
const full = join(sf, 'stockfish-19.wasm');
const partsDir = join(engine, 'full');
const manifestPath = join(partsDir, 'manifest.json');
const size = statSync(full).size;
const PART = 20 * 1024 * 1024;
let current = null;
try { current = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch {}
if (!current || current.size !== size) {
  rmSync(partsDir, { recursive: true, force: true });
  mkdirSync(partsDir, { recursive: true });
  const buf = readFileSync(full);
  const parts = [];
  for (let i = 0, n = 0; i < buf.length; i += PART, n++) {
    const name = `part${n}.bin`;
    writeFileSync(join(partsDir, name), buf.subarray(i, i + PART));
    parts.push(name);
  }
  const sha256 = createHash('sha256').update(buf).digest('hex');
  writeFileSync(manifestPath, JSON.stringify({ size, sha256, parts }));
}

// Datos del repositorio (fuente única para la app móvil y la web).
const data = join(pub, 'data');
mkdirSync(data, { recursive: true });
copyFileSync(join(repo, 'assets', 'openings.tsv'), join(data, 'openings.tsv'));
copyFileSync(join(repo, 'assets', 'puzzles', 'base.csv'), join(data, 'puzzles-base.csv'));
const packs = join(pub, 'packs');
mkdirSync(packs, { recursive: true });
for (const f of readdirSync(join(repo, 'puzzle_packs'))) copyFileSync(join(repo, 'puzzle_packs', f), join(packs, f));
if (!existsSync(join(packs, 'index.json'))) throw new Error('puzzle_packs/index.json no encontrado');
console.log('Recursos listos: motor, aperturas y problemas.');
