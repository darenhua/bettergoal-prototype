// Headless check of /about: zero console errors, then a screenshot of each figure after its loop settles, the full page and a 390px
// page (the last two with reduced motion, which shows every figure's final frame).
// Usage: PW_DIR=<dir with node_modules/playwright-core> URL=http://localhost:5199 node tools/about-shots.mjs [outDir]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(process.env.PW_DIR, 'x.js'))('playwright-core');
const out = resolve(process.argv[2] || join(here, '../../../evidence/v06/screenshots'));
mkdirSync(out, { recursive: true });
const url = (process.env.URL || 'http://localhost:5199').replace(/\/$/, '') + '/about';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const problems = [];

async function open(w, h, reducedMotion) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, reducedMotion });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[${w} ${reducedMotion}] console ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[${w} ${reducedMotion}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`[${w}] requestfailed: ${r.url()}`));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  return page;
}
const fig = (page, k) => page.locator(`[data-fig="${k}"]`);

const page = await open(1280, 900, 'no-preference');
const settle = { bacon: () => page.waitForTimeout(2200), graph: () => page.waitForFunction(() => document.querySelector('.fnote[data-note="moves"]').classList.contains('on')).then(() => page.waitForTimeout(1500)), agents: () => page.waitForFunction(() => [...document.querySelectorAll('.agrow .fnote.on')].length >= 4).then(() => page.waitForTimeout(1200)) };
const names = { bacon: 'about-bacon', graph: 'about-graph', agents: 'about-agents' };
for (const k of ['bacon', 'graph', 'agents']) {
  await fig(page, k).scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await settle[k]();
  await fig(page, k).screenshot({ path: join(out, `${names[k]}.png`) });
}
await page.close();

for (const [w, h, name] of [[1280, 900, 'about-full'], [390, 844, 'about-mobile']]) {
  const p = await open(w, h, 'reduce');
  await p.screenshot({ path: join(out, `${name}.png`), fullPage: true });
  await p.close();
}
await browser.close();
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('about-shots: ok, zero console errors');
