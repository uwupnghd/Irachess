// Prueba de humo: build servido con COOP/COEP → bienvenida → importar PGN → análisis con Stockfish.
// Uso: npm run build && npm run e2e   (requiere Playwright con Chromium instalado)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('playwright')); }

const PORT = 4179;
const BASE = `http://localhost:${PORT}`;
const OUT = new URL('../test-results/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: new URL('..', import.meta.url).pathname, stdio: 'pipe', detached: true });
await new Promise((ok, ko) => {
  server.stdout.on('data', (d) => String(d).includes(String(PORT)) && ok());
  server.on('exit', (c) => ko(new Error(`preview salió con ${c}`)));
  setTimeout(() => ko(new Error('preview no arrancó')), 20000);
});

const PGN = `[Event "E2E"]\n[White "Ana"]\n[Black "Beto"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`;
const errors = [];
async function clickSquare(page, key, orientation) {
  const box = await page.locator('cg-board').boundingBox();
  const f = key.charCodeAt(0) - 97, r = Number(key[1]) - 1;
  const col = orientation === 'white' ? f : 7 - f, row = orientation === 'white' ? 7 - r : r;
  await page.mouse.click(box.x + (col + 0.5) * box.width / 8, box.y + (row + 0.5) * box.height / 8);
}
const browser = await chromium.launch();
const steps = [];
// Una clave i18n sin traducir aparece tal cual (camelCase o con puntos, p. ej. «homeTitle1», «eg.kq»).
const RAW = /(?<![\w./:@-])(?:[a-z]+[A-Z][A-Za-z0-9]*|[a-z]+(?:\.[a-z][A-Za-z0-9]*)+)(?![\w/.-])/g;
const step = async (page, s) => {
  steps.push(s); console.log('·', s);
  const raw = ((await page.evaluate(() => document.body.innerText)).match(RAW) ?? []).filter((w) => !/\.(org|com|ovh)$/.test(w));
  if (raw.length) errors.push(`${s}: claves sin traducir: ${[...new Set(raw)].join(', ')}`);
};
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/lichess\.org|Failed to load resource/.test(m.text()) && errors.push(`console: ${m.text()}`));
  await page.addInitScript(() => {
    if (!localStorage.getItem('irachess.settings')) localStorage.setItem('irachess.settings', JSON.stringify({ cloudEval: false, language: 'es' }));
  });

  await page.goto(BASE);
  await step(page, 'bienvenida visible');
  await page.locator('.ob').waitFor();
  for (let i = 0; i < 4; i++) await page.locator('.ob .nav .btn.primary').click();
  await page.locator('.ob .nav .btn.primary').click();
  await page.locator('nav.side').waitFor();
  await step(page, 'app cargada');
  if (!(await page.evaluate(() => crossOriginIsolated))) throw new Error('la página no está aislada (COOP/COEP)');

  await page.goto(`${BASE}/import`);
  await page.locator('textarea').fill(PGN);
  await page.getByRole('button', { name: 'Negras', exact: true }).click(); // tú eras Beto → genera tu error como repaso
  await page.locator('button.btn.primary.lg').click();
  await page.waitForURL(/\/analysis\//);
  await step(page, 'partida importada');
  await page.locator('[role=tab]').nth(1).and(page.locator(':not([disabled])')).waitFor({ timeout: 120000 });
  await page.locator('.progress-line').waitFor({ state: 'detached', timeout: 120000 });
  await step(page, 'análisis terminado');
  const glyphs = await page.locator('.cell .g').allTextContents();
  if (!glyphs.includes('??')) throw new Error(`se esperaba un ?? (Cf6), glifos: ${glyphs.join(' ')}`);
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await page.locator('.expl h3').waitFor();
  const head = await page.locator('.expl h3').textContent();
  if (!/3…/.test(head ?? '')) throw new Error(`cabecera inesperada: ${head}`);
  await page.screenshot({ path: OUT + 'analysis.png' });
  await page.locator('[role=tab]').nth(1).click();
  await page.locator('.summary').waitFor();
  await page.screenshot({ path: OUT + 'summary.png' });
  await step(page, 'resumen visible');

  // Problemas: carga uno y la pista funciona.
  await page.goto(`${BASE}/puzzles`);
  await page.locator('.hero .big').waitFor();
  await page.goto(`${BASE}/puzzles/train?theme=mix`);
  await page.locator('.status .msg').waitFor({ timeout: 30000 });
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /Pista/ }).click();
  await page.locator('.status .hint').waitFor();
  await page.screenshot({ path: OUT + 'puzzle.png' });
  await step(page, 'problema con pista');

  await page.goto(`${BASE}/puzzles/packs`);
  await page.locator('.groups section').first().waitFor();
  await step(page, 'paquetes listados');

  // Visión: toca la casilla pedida.
  await page.goto(`${BASE}/vision`);
  await page.locator('.panel .btn.primary').click();
  const target = (await page.locator('.target span').textContent()).trim();
  await clickSquare(page, target, 'white');
  await page.waitForFunction(() => document.querySelector('.counts .ok')?.textContent?.includes('1'));
  await step(page, `visión: acierto en ${target}`);

  // Jugar: 1. e4 y el motor responde.
  await page.goto(`${BASE}/play`);
  await page.locator('.setup .btn.primary').click();
  await clickSquare(page, 'e2', 'white');
  await clickSquare(page, 'e4', 'white');
  await page.waitForFunction(() => document.querySelectorAll('.moves li:not(.num)').length >= 2, null, { timeout: 30000 });
  await step(page, 'jugar: el motor respondió');

  // Repaso: tu Cf6?? vuelve como tarjeta; la buena era ...g6.
  await page.goto(`${BASE}/review`);
  await page.locator('.status .msg').waitFor({ timeout: 20000 });
  await page.waitForTimeout(300);
  await clickSquare(page, 'g7', 'black');
  await clickSquare(page, 'g6', 'black');
  await page.locator('.grades').waitFor();
  await page.locator('.grades .btn.primary').click();
  await page.locator('.empty h2').waitFor();
  await step(page, 'repaso: tarjeta resuelta y calificada');

  // Finales: abre «Dama y rey» y el motor responde.
  await page.goto(`${BASE}/endgames`);
  await page.locator('.eg').first().click();
  await clickSquare(page, 'h1', 'white');
  await clickSquare(page, 'h4', 'white');
  await page.waitForFunction(() => document.querySelector('.moves')?.textContent?.match(/\S+\s+\S+\s+\S+/), null, { timeout: 20000 });
  await step(page, 'finales: el motor defiende');

  // Repertorio: añade 1.e4 desde el explorador/libro y entrena la línea.
  await page.goto(`${BASE}/repertoire`);
  await page.locator('.ex li').first().waitFor({ timeout: 20000 });
  await page.locator('.ex li .btn').first().click();
  await page.locator('.mine li').first().waitFor();
  await page.screenshot({ path: OUT + 'repertoire.png' });
  await step(page, 'repertorio: jugada añadida');

  await page.goto(`${BASE}/progress`);
  await page.locator('.achs .ach').first().waitFor();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT + 'progress.png', fullPage: true });
  await step(page, 'progreso visible');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('OK');
} catch (e) {
  console.error('FALLO:', e.message, '\nerrores:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  process.kill(-server.pid);
}
