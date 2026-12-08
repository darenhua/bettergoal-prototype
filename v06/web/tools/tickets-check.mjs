// Headless check of the /about ticket string against a running dev server, and the screenshots of it. It asserts: zero console
// errors; the rope moves under a mouse pull and under a touch pull and springs back; a hover shows the profile card; an email
// takes a ticket (requested, with the punched hole and the record in the tickets file); the owner CLI fills it (torn, stamped,
// not clickable); the API never carries an email; the 390px layout fits; reduced motion is static. It overwrites the dev tickets
// file (TICKETS_PATH, else v06/web/.data/tickets.json): reset to all-open at the start and at the end. Each run makes one take,
// and the server allows 5 per 10 minutes per client, so a sixth run inside ten minutes fails on the take (restart the dev server).
// Usage: PW_DIR=<dir with node_modules/playwright-core> URL=http://localhost:5199 node tools/tickets-check.mjs [outDir]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const { chromium } = createRequire(join(process.env.PW_DIR, 'x.js'))('playwright-core');
const out = resolve(process.argv[2] || join(root, 'evidence/v06/screenshots'));
mkdirSync(out, { recursive: true });
const base = (process.env.URL || 'http://localhost:5199').replace(/\/$/, '');
const dataFile = process.env.TICKETS_PATH || join(here, '../.data/tickets.json');
const EMAIL = 'check@example.com';
const TICKET = 3;                       // index 2: the researcher
const problems = [];
const fail = (m) => problems.push(m);
const ok = (cond, m) => { if (!cond) fail(m); console.log(`${cond ? 'ok  ' : 'FAIL'} ${m}`); };
const reset = () => writeFileSync(dataFile, '{ "tickets": {} }\n');
const cli = (...args) => execFileSync('npm', ['run', '-s', ...args], { cwd: root, encoding: 'utf8', env: process.env });

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });

async function open(width, height, opts = {}) {
  const context = await browser.newContext({ viewport: { width, height }, ...opts });
  const page = await context.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) fail(`[${width}] console ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => fail(`[${width}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => fail(`[${width}] requestfailed: ${r.url()}`));
  await page.goto(`${base}/about`);
  await page.waitForSelector('.tk');
  await page.waitForTimeout(900);
  return page;
}
const box = (page, i) => page.locator(`.tk-top .tk[data-i="${i}"]`).evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const ropeAt = (page, frac) => page.evaluate((f) => {
  const p = document.querySelector('.tk-pull');
  const pt = p.getPointAtLength(p.getTotalLength() * f);
  const r = p.ownerSVGElement.getBoundingClientRect();
  return { x: pt.x + r.left, y: pt.y + r.top };
}, frac);
const shot = (page, name, height = 560) => page.screenshot({ path: join(out, name), clip: { x: 0, y: 0, width: page.viewportSize().width, height } });
const states = async () => (await (await fetch(`${base}/api/tickets`)).json()).map((t) => t.state);

reset();
const page = await open(1280, 900);

// the string: ten tickets, stage 200-300px tall, full width
const stage = await page.locator('.tk-top .tk-stage').boundingBox();
ok((await page.locator('.tk-top .tk').count()) === 10, 'ten tickets hang from the string');
ok(stage.height >= 200 && stage.height <= 300 && stage.width === 1280, `stage is ${stage.width} x ${stage.height}`);
ok((await page.locator('.tk-top .tk-title').textContent()) === 'About', 'the page starts with the About title');
await shot(page, 'about-tickets.png');

// a mouse pull moves the rope and the tickets, and it springs back
const rest = await ropeAt(page, 0.5);
const before = await box(page, 4);
await page.mouse.move(rest.x, rest.y);
await page.mouse.down();
for (let k = 1; k <= 12; k++) { await page.mouse.move(rest.x, rest.y + k * 5); await page.waitForTimeout(16); }
await page.waitForTimeout(200);
const held = await ropeAt(page, 0.5);
const heldBox = await box(page, 4);
ok(held.y - rest.y > 30, `pulling down moved the rope ${Math.round(held.y - rest.y)}px`);
ok(heldBox.y - before.y > 8, `and ticket 5 followed by ${Math.round(heldBox.y - before.y)}px`);
await page.mouse.up();
await page.waitForTimeout(3600);
const after = await ropeAt(page, 0.5);
ok(Math.abs(after.y - rest.y) < 4, `released, the rope is back within ${Math.abs(after.y - rest.y).toFixed(1)}px of rest`);
await page.mouse.move(rest.x, rest.y);
await page.mouse.down();
for (let k = 1; k <= 8; k++) { await page.mouse.move(rest.x, rest.y - k * 4); await page.waitForTimeout(16); }
ok(rest.y - (await ropeAt(page, 0.5)).y > 15, 'pulling up moves it too');
await page.mouse.up();
await page.waitForTimeout(3600);

// hovering a ticket shows its profile card
const t3 = await box(page, TICKET - 1);
await page.mouse.move(t3.x + t3.w / 2, t3.y + t3.h / 2);
await page.waitForTimeout(300);
const profile = (await (await fetch(`${base}/api/tickets`)).json())[TICKET - 1];
const cardText = await page.locator('.tk-top .tk-card').innerText();
ok(await page.locator('.tk-top .tk-card').isVisible(), 'hover shows the card');
ok(cardText.includes(profile.title) && cardText.includes(profile.description), 'the card holds the profile title and description');
await shot(page, 'about-tickets-hover.png');

// the state transitions run for the stated times
const timing = await page.locator('.tk-top .tk').first().evaluate((n) => { const d = (s) => getComputedStyle(n.querySelector(s)).transitionDuration.split(',')[0].trim(); return { tear: d('.tk-stub'), stamp: d('.tk-stamp') }; });
ok(timing.tear === '0.36s' && timing.stamp === '0.36s', `tear ${timing.tear}, stamp ${timing.stamp}`);

// the keyboard reaches a ticket, its card and its prompt
await page.locator('.tk-top .tk').nth(6).focus();
await page.waitForTimeout(150);
ok(await page.locator('.tk-top .tk-card').isVisible(), 'focusing a ticket shows its card');
await page.keyboard.press('Enter');
ok(await page.locator('.tk-top .tk-email').evaluate((e) => e === document.activeElement), 'Enter on a ticket opens the prompt');
await page.keyboard.press('Escape');
ok((await page.locator('.tk-top .tk-form').isHidden()) && (await page.locator('.tk-top .tk').nth(6).evaluate((n) => n === document.activeElement)), 'Escape closes it and returns to the ticket');
await page.keyboard.press('Tab');
await page.mouse.move(5, 5);

// a bad email is refused in place
await page.locator('.tk-top .tk').nth(6).focus();
await page.keyboard.press('Enter');
await page.keyboard.type('not an email');
await page.keyboard.press('Enter');
ok((await page.locator('.tk-top .tk-note').innerText()).includes('valid email'), 'a bad email gets an inline message');
await page.keyboard.press('Escape');
ok((await states()).every((s) => s === 'open'), 'and takes nothing');

// click, type an email, Enter: the ticket is requested
await page.evaluate(() => { window.__same = 1; });
await page.mouse.click(t3.x + t3.w / 2, t3.y + t3.h / 2);
await page.waitForSelector('.tk-top .tk-email');
ok(await page.locator('.tk-top .tk-email').evaluate((e) => e === document.activeElement), 'clicking opens the email prompt, focused');
const form = await page.locator('.tk-top .tk-form').boundingBox();
ok((await page.locator('.tk-top .tk-prompt').boundingBox()).height === 28, 'the email prompt is 28px tall');
const t3rest = await box(page, TICKET - 1);
ok(form.y >= t3rest.y + t3rest.h - 6 && Math.abs(form.x + form.width / 2 - (t3rest.x + t3rest.w / 2)) < 60, 'the prompt sits directly below the ticket');
await page.keyboard.type(EMAIL);
await page.keyboard.press('Enter');
await page.waitForSelector(`.tk-top .tk[data-i="${TICKET - 1}"][data-state="requested"]`);
await page.waitForTimeout(700);
ok(true, 'Enter flips the ticket to requested');
ok(await page.evaluate(() => window.__same === 1), 'the page did not reload after the file write');
const saved = JSON.parse(readFileSync(dataFile, 'utf8')).tickets;
ok(saved[profile.id]?.state === 'requested' && saved[profile.id].requests[0]?.email === EMAIL, 'the tickets file holds the request');
ok((await states()).filter((s) => s === 'requested').length === 1, 'the API lists one requested ticket');
await shot(page, 'about-tickets-requested.png', 600);
await page.keyboard.press('Escape');

// the owner fills it: torn and stamped, and not clickable
console.log(cli('tickets:fill', '--', String(TICKET)).trim());
await page.reload();
await page.waitForSelector('.tk');
await page.waitForTimeout(900);
ok((await states())[TICKET - 1] === 'filled', 'the API lists the ticket as filled');
const filled = await box(page, TICKET - 1);
await page.mouse.click(filled.x + filled.w / 2, filled.y + filled.h / 2);
await page.waitForTimeout(300);
ok((await page.locator('.tk-top .tk-email').count()) === 0, 'a filled ticket does not open the prompt');
ok(await page.locator('.tk-top .tk-card').isVisible(), 'a filled ticket still shows its card');
const look = await page.locator(`.tk-top .tk[data-i="${TICKET - 1}"]`).evaluate((n) => {
  const op = (s) => Number(getComputedStyle(n.querySelector(s)).opacity);
  return { torn: op('.tk-torn'), stamp: op('.tk-stamp'), stub: op('.tk-stub'), whole: op('.tk-whole') };
});
ok(look.torn === 1 && look.stamp === 1 && look.stub === 0 && look.whole === 0, `torn edge and stamp are shown, stub gone (${JSON.stringify(look)})`);
await page.mouse.move(0, 400);
await page.waitForTimeout(300);
await shot(page, 'about-tickets-filled.png');

// no email ever leaves the API
const body = await (await fetch(`${base}/api/tickets`)).text();
ok(!body.includes('@') && !body.includes('example.com'), 'GET /api/tickets carries no email');
ok(!(await page.content()).includes(EMAIL), 'and neither does the page');

// the essay below is intact
ok((await page.locator('[data-fig]').count()) === 3, 'the essay still has its three figures');
ok((await page.locator('.rail li').count()) === 5, 'the rail lists the five sections that remain');
// crossing the phone breakpoint rebuilds the string
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(700);
ok((await page.locator('.tk-top .tk').count()) === 10 && (await page.locator('.tk-top .tk-stage').boundingBox()).height === 292, 'resizing to 390px rebuilds the string for phones');
await page.context().close();

// reduced motion: no loop, nothing moves, states are plain
const still = await open(1280, 900, { reducedMotion: 'reduce' });
const d0 = await still.locator('.tk-top .tk-rope').getAttribute('d');
const c0 = await box(still, 0);
await still.waitForTimeout(800);
ok((await still.locator('.tk-top .tk-rope').getAttribute('d')) === d0 && (await box(still, 0)).y === c0.y, 'reduced motion: the string and tickets hold still');
ok(await still.locator('.tk-top .tk').first().evaluate((n) => getComputedStyle(n.querySelector('.tk-stamp')).transitionDuration === '0s'), 'reduced motion: the transitions are off');
await still.context().close();

// phones: stage fits, no sideways scroll, a touch pull works
const phone = await open(390, 844, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const ps = await phone.locator('.tk-top .tk-stage').boundingBox();
ok(ps.height >= 200 && ps.height <= 300, `390px stage is ${ps.height}px tall`);
ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), '390px: no horizontal scroll');
const boxes = await Promise.all([...Array(10).keys()].map((i) => box(phone, i)));
ok(boxes.every((b) => b.x >= -2 && b.x + b.w <= 392), '390px: every ticket is on screen');
await shot(phone, 'about-tickets-mobile.png', 640);
const cdp = await phone.context().newCDPSession(phone);
const touch = (type, x, y, r = 1) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, radiusX: r, radiusY: r }] });
// a finger (24px wide) anywhere along the rope reaches the rope, even where a ticket hangs just below it
await phone.evaluate(() => { window.__down = null; document.addEventListener('pointerdown', (e) => { window.__down = e.target.getAttribute('class'); }, true); });
const along = await phone.evaluate(() => {
  const p = document.querySelector('.tk-pull');
  const r = p.ownerSVGElement.getBoundingClientRect();
  return Array.from({ length: 40 }, (_, k) => { const pt = p.getPointAtLength(p.getTotalLength() * (0.03 + k * 0.024)); return { x: pt.x + r.left, y: pt.y + r.top }; });
});
let reached = 0;
for (const pt of along) {
  await phone.evaluate(() => { window.__down = null; });
  await touch('touchStart', pt.x, pt.y, 12);
  await touch('touchEnd');
  if ((await phone.evaluate(() => window.__down)) === 'tk-pull') reached++;
}
ok(reached >= 38, `a finger reaches the rope at ${reached} of ${along.length} points along it`);
await phone.waitForTimeout(3600);
const pr = { ...(await ropeAt(phone, 0.5)), f: 0.5 };
const scroll0 = await phone.evaluate(() => window.scrollY);
await touch('touchStart', pr.x, pr.y);
for (let k = 1; k <= 10; k++) { await touch('touchMove', pr.x, pr.y + k * 4); await phone.waitForTimeout(16); }
await phone.waitForTimeout(150);
const ph = await ropeAt(phone, pr.f);
ok(ph.y - pr.y > 20, `a touch pull moves the rope ${Math.round(ph.y - pr.y)}px`);
await touch('touchEnd');
await phone.waitForTimeout(3600);
ok(Math.abs((await ropeAt(phone, pr.f)).y - pr.y) < 4, 'and it springs back');
ok((await phone.evaluate(() => window.scrollY)) === scroll0, 'without scrolling the page');
const tk5 = await box(phone, 4);
await touch('touchStart', tk5.x + tk5.w / 2, tk5.y + tk5.h * 0.6);
await touch('touchEnd');
await phone.waitForTimeout(300);
ok((await phone.locator('.tk-top .tk-email').count()) === 1, 'a tap on a ticket opens the prompt');
await phone.context().close();

reset();
await browser.close();
if (problems.length) { console.error(`\n${problems.length} problem(s)\n${problems.join('\n')}`); process.exit(1); }
console.log('\ntickets-check: all ok, zero console errors');
