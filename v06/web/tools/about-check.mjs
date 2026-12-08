// Headless check of the /about follow-ups against a running dev server: a ticket riddled with holes (one per request, the API
// carrying only the count), the larger title, the sweep on a heading, and the call to action's second string with its hover arrow.
// It overwrites the dev tickets file (reset to all-open at the start and at the end) and writes four screenshots.
// Usage: PW_DIR=<dir with node_modules/playwright-core> URL=http://localhost:5199 node tools/about-check.mjs [outDir]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] || join(here, '../../../evidence/v06/screenshots'));
mkdirSync(out, { recursive: true });
const base = (process.env.URL || 'http://localhost:5199').replace(/\/$/, '');
const dataFile = process.env.TICKETS_PATH || join(here, '../.data/tickets.json');
const { chromium } = createRequire(join(process.env.PW_DIR, 'x.js'))('playwright-core');
const problems = [];
const ok = (cond, m) => { if (!cond) problems.push(m); console.log(`${cond ? 'ok  ' : 'FAIL'} ${m}`); };
const reset = () => writeFileSync(dataFile, '{ "tickets": {} }\n');
const TWO = 'staff-engineer';
const list = async () => (await fetch(`${base}/api/tickets`)).json();

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function open(opts = {}, width = 1280, height = 900) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, ...opts });
  const page = await context.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`console ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.goto(`${base}/about`);
  await page.waitForSelector('.tk-top .tk');
  await page.waitForTimeout(900);
  return page;
}

reset();
// five requests by API (each from its own address, so the 5-per-10-minutes limit does not bite), the sixth through the page
for (let i = 1; i <= 5; i++) {
  const r = await fetch(`${base}/api/tickets/${TWO}/take`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${i}` }, body: JSON.stringify({ email: `tester${i}@example.com` }) });
  ok(r.ok, `request ${i} accepted`);
}
const page = await open();
const two = page.locator('.tk-top .tk[data-i="1"]');
ok((await two.locator('.tk-punch').count()) === 5, 'ticket 2 loads with 5 holes');
const box = await two.boundingBox();
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await page.fill('.tk-top .tk-email', 'tester6@example.com');
await page.keyboard.press('Enter');
await page.waitForSelector('.tk-top .tk[data-i="1"] .tk-punch.tk-new');
ok((await two.locator('.tk-punch').count()) === 6, 'the sixth request punches a sixth hole');
ok((await page.locator('.tk-top .tk-punch.tk-new').first().evaluate((n) => getComputedStyle(n).animationDuration)) === '0.16s', 'a new hole animates in over 160ms');
ok((await page.locator('.tk-top .tk[data-i="1"] .tk-pend').evaluate((n) => getComputedStyle(n).opacity)) === '1', 'the PENDING stamp stays');
const api = await (await fetch(`${base}/api/tickets`)).text();
ok(!api.includes('@'), 'GET /api/tickets has no @');
ok(JSON.parse(api)[1].holes === 6, 'GET /api/tickets says holes: 6');
await page.waitForTimeout(6500); await page.mouse.move(5, 5);
await page.screenshot({ path: join(out, 'about-tickets-holes.png'), clip: { x: 0, y: 0, width: 1280, height: 400 } });
// the second string follows the first: a take at the bottom punches the top ticket too
const holesOf = (i) => page.locator(`.tk-top .tk[data-i="${i}"] .tk-punch`).count();

// the title
const h1 = await page.locator('.prose h1').evaluate((n) => { const s = getComputedStyle(n); return `${s.fontSize}/${s.lineHeight}/${s.fontWeight}`; });
ok(h1 === '40px/44px/500', `desktop title is ${h1}`);
await page.locator('.prose h1').scrollIntoViewIfNeeded();
await page.evaluate(() => window.scrollTo(0, document.querySelector('.prose h1').getBoundingClientRect().top + scrollY - 160));
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'about-title.png'), clip: { x: 0, y: 0, width: 1280, height: 420 } });

// a heading sweeps once when it scrolls into view
await page.evaluate(() => window.scrollTo(0, 0));
const heads = page.locator('.prose h2');
ok((await heads.count()) >= 3, 'the essay has section headings');
await heads.nth(2).evaluate((n) => n.scrollIntoView({ block: 'center' }));
await page.waitForFunction(() => document.querySelectorAll('.prose h2')[2].getAnimations({ subtree: false }).length >= 0 && document.querySelectorAll('.prose h2')[2].dataset.flash, null, { timeout: 3000 }).then(() => ok(true, 'the heading carries the accent sweep'), () => ok(false, 'the heading carries the accent sweep'));
await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.pseudoElement === '::after' && a.effect.target === document.querySelectorAll('.prose h2')[2]).forEach((a) => { a.pause(); a.currentTime = 110; }));
const hb = await heads.nth(2).boundingBox();
await page.screenshot({ path: join(out, 'about-heading-flash.png'), clip: { x: hb.x - 40, y: hb.y - 60, width: hb.width + 80, height: 140 } });
await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.pseudoElement === '::after').forEach((a) => a.finish()));

// the call to action
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(500);
const stage = await page.locator('.cta .tk-stage').boundingBox();
ok(Math.abs(stage.width - 1280) < 1, `the CTA string is full width (${stage.width})`);
ok((await page.locator('.cta .tk').count()) === 10, 'the CTA string has ten tickets');
ok(await page.locator('.cta .tk-try').evaluate((n) => getComputedStyle(n).opacity === '0'), 'the note is hidden until hover');
await page.mouse.move(stage.x + 700, stage.y + 200);
await page.waitForTimeout(400);
ok(await page.locator('.cta .tk-stage.hinting').count() === 1, 'hovering the string shows the hint');
ok(await page.locator('.cta .tk-try').evaluate((n) => getComputedStyle(n).opacity === '1' && n.textContent === 'click one of the cards to try'), 'the note reads "click one of the cards to try"');
await page.screenshot({ path: join(out, 'about-cta.png'), clip: { x: 0, y: stage.y - 140, width: 1280, height: Math.min(560, 900 - (stage.y - 140)) } });
// taking a ticket at the bottom updates the top string
const c4 = await page.locator('.cta .tk[data-i="3"]').boundingBox();
await page.mouse.click(c4.x + c4.width / 2, c4.y + c4.height / 2);
await page.fill('.cta .tk-email', 'cta@example.com');
await page.keyboard.press('Enter');
await page.waitForSelector('.cta .tk[data-i="3"][data-state="requested"]');
ok((await holesOf(3)) === 1 && (await page.locator('.tk-top .tk[data-i="3"]').getAttribute('data-state')) === 'requested', 'a take in the CTA string punches the top string too');
await page.close();

// touch: the hint is shown without hover
const touch = await open({ hasTouch: true, isMobile: true }, 390, 844);
await touch.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await touch.waitForTimeout(500);
ok((await touch.locator('.cta .tk-stage.hinting').count()) === 1, 'on touch the hint is shown statically');
await touch.screenshot({ path: join(out, 'about-cta-mobile.png') });
ok((await touch.locator('.prose h1').evaluate((n) => { const s = getComputedStyle(n); return `${s.fontSize}/${s.lineHeight}`; })) === '28px/32px', 'mobile title is 28/32');
await touch.close();

reset();
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.join('\n')}` : '\nall good');
process.exit(problems.length ? 1 : 0);
