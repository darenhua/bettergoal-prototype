// Headless check of the better-goal dashboard: zero console errors, every /api endpoint 200, send, play every frame at 16x,
// pause, select, choice card, nested DAG drill-down, closed-agents toggle, keyboard, flashes, both schemes at 375/768/1280,
// and the screenshots under evidence/v06/screenshots/ui-*.png.
// Usage: PW_DIR=<dir with node_modules/playwright-core> URL=http://localhost:5173/ [QUICK=1] node tools/verify.mjs [outDir]
// QUICK=1 skips the keyboard sweep, the dark scheme and the 375/768/1280 layout passes.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(process.env.PW_DIR, 'x.js'))('playwright-core');
const out = resolve(process.argv[2] || join(here, '../../../evidence/v06/screenshots'));
mkdirSync(out, { recursive: true });
const url = (process.env.URL || 'http://localhost:5173/').replace(/\/$/, '');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });

const QUICK = !!process.env.QUICK;
const problems = [], api = [], notes = [];
const check = (ok, what) => { if (!ok) problems.push(what); return ok; };
const note = (k, v) => notes.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);

async function open(w, h, scheme = 'light') {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const tag = `[${w}${scheme === 'dark' ? ' dark' : ''}]`;
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${tag} console ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${tag} pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`${tag} requestfailed: ${r.url()}`));
  page.on('response', (r) => { if (r.url().includes('/api/')) api.push(`${r.status()} ${r.url().replace(url, '')}`); });
  await page.goto(`${url}/?scheme=${scheme}`);
  await page.waitForFunction(() => window.viewer && window.viewer.vm, null, { timeout: 60000 });
  return page;
}
const V = (page, fn, arg) => page.evaluate(fn, arg);
const shot = (page, name, opts = {}) => page.screenshot({ path: join(out, `ui-${name}.png`), ...opts });
const frameNow = (page) => V(page, () => window.viewer.frame);

// ------------------------------------------------------------------ start screen, send, blank state
const page = await open(1440, 900);
const total0 = await V(page, () => window.viewer.frames);
note('frames at load', total0);
check((await V(page, () => document.documentElement.dataset.scheme)) === 'light', 'default scheme is not light');
check(await page.locator('#prompt .cmd').innerText() === '/better-goal', 'prompt is not pre-filled with /better-goal');
await page.waitForTimeout(400); // past the 120 ms colour transition
const sendStyle = await V(page, () => { const s = getComputedStyle(document.getElementById('send')); return [s.backgroundColor, s.color]; });
check(sendStyle[0] === 'rgb(47, 102, 144)' && sendStyle[1] === 'rgb(255, 255, 255)', `send button is ${sendStyle} not #2F6690 on white`);
check(await V(page, () => !document.getElementById('send').disabled), 'send button stayed disabled after load');
await shot(page, 'start');

await page.click('#send');
check((await V(page, () => document.body.dataset.view)) === 'main', 'send did not open the main page');
check((await frameNow(page)) === -1, 'playback did not start from the blank frame -1');
check(await V(page, () => !!document.querySelector('#matBody .empty') && document.querySelectorAll('#agentBody .ag').length === 0), 'main page is not blank at frame -1');
await shot(page, 'blank');

// ------------------------------------------------------------------ play every frame at 16x, pausing at findings
await page.click('#speeds [data-speed="16"]');
const t0 = Date.now(); let findings = 0, midShot = false;
await page.waitForFunction(() => window.viewer.frame >= 0, null, { timeout: 15000 });
while (Date.now() - t0 < 180000) {
  const s = await V(page, () => ({ f: window.viewer.frame, p: window.viewer.playing, n: window.viewer.frames, toast: !document.getElementById('toast').hidden }));
  if (!midShot && s.f >= s.n * 0.42) { midShot = true; await shot(page, 'midrun'); }
  if (s.f >= s.n - 1 && !s.p) break;
  if (!s.p) { findings += s.toast ? 1 : 0; await page.keyboard.press('Space'); }
  await page.waitForTimeout(150);
}
const last = (await V(page, () => window.viewer.frames)) - 1;
check((await frameNow(page)) === last, `playback did not reach the last frame (${await frameNow(page)}/${last})`);
note('16x wall time (s)', ((Date.now() - t0) / 1000).toFixed(1));
note('findings paused at', findings);
check(findings >= 1, 'playback never paused at a finding frame');
await shot(page, 'end');

// ------------------------------------------------------------------ pause: Space holds the frame
await page.keyboard.press('Home');
check((await frameNow(page)) === 0, 'Home did not go to frame 0');
await page.click('#speeds [data-speed="1"]');
await page.keyboard.press('Space');
await page.waitForFunction(() => window.viewer.frame > 3 && window.viewer.playing, null, { timeout: 20000 });
await page.keyboard.press('Space');
const held = await frameNow(page); await page.waitForTimeout(900);
check((await frameNow(page)) === held && !(await V(page, () => window.viewer.playing)), 'Space did not pause');

// ------------------------------------------------------------------ keyboard
if (!QUICK) {
const kb = async (key, expect, what) => { await page.keyboard.press(key); const f = await frameNow(page); check(expect(f), `${what} (frame ${f})`); return f; };
await page.keyboard.press('Home');
const f1 = await kb('ArrowRight', (f) => f >= 0, 'ArrowRight did not step a beat');
const f2 = await kb('Shift+ArrowRight', (f) => f === f1 + 1, 'Shift+ArrowRight did not step one frame');
await kb('Shift+ArrowLeft', (f) => f === f1, 'Shift+ArrowLeft did not step one frame back');
await kb('ArrowLeft', (f) => f < f1, 'ArrowLeft did not step a beat back');
const ch2 = await V(page, () => window.viewer.vm.chapters[1].from);
await kb(']', (f) => f === ch2, `] did not jump to chapter 2 (${ch2})`);
await kb('[', (f) => f === 0, '[ did not jump back to chapter 1');
await kb('End', (f) => f === last, 'End did not go to the last frame');
await page.keyboard.press('f'); check(!(await V(page, () => document.getElementById('bFollow').classList.contains('active'))), 'F did not turn follow off'); await page.keyboard.press('f');
await page.keyboard.press('r');
}
// ------------------------------------------------------------------ flashes: step onto a stale and a rejected row, freeze the animations
const pick = await V(page, () => {
  const vm = window.viewer.vm, b = vm.beats;
  const beatOf = (pred) => b.findIndex((x) => vm.frames.slice(x.from, x.to + 1).some(pred));
  const stale = beatOf((f) => f.changes.some((c) => (c.kind === 'stale' || c.kind === 'invalidated')));
  const rej = beatOf((f) => f.changes.some((c) => c.kind === 'rejected'));
  return { stale, rej, staleFrom: stale >= 0 ? b[stale].from : -1, rejFrom: rej >= 0 ? b[rej].from : -1 };
});
note('flash beats', pick);
async function flashShot(beat, name, kind) {
  if (beat < 0) { problems.push(`no ${kind} change in the run`); return; }
  // keep the beat's rows visible: expand every lineage first so the flashes land on real rows
  await V(page, () => window.viewer.mat.expandAll());
  await V(page, (k) => { window.viewer.player.pause(); window.viewer.goTo(window.viewer.vm.beats[k].from - 1); }, beat);
  await page.waitForTimeout(250);
  await page.keyboard.press('ArrowRight');
  const r = await V(page, () => {
    const anims = document.getAnimations().filter((a) => !(a instanceof CSSTransition) && !(a instanceof CSSAnimation) && a.effect?.target?.closest && a.effect.getKeyframes()[0]?.backgroundColor);
    const rows = anims.map((a) => a.effect.target.closest('[data-row]')?.dataset.row).filter(Boolean);
    const colors = anims.map((a) => a.effect.getKeyframes()[0].backgroundColor);
    anims.forEach((a) => { a.pause(); a.currentTime = 40; });
    return { n: anims.length, rows: [...new Set(rows)], colors: [...new Set(colors)], dur: anims.map((a) => a.effect.getTiming().duration) };
  });
  note(`${name} animations`, r);
  check(r.n > 0, `${name}: no flash animation started`);
  check(r.dur.every((d) => d <= 400), `${name}: a flash lasts longer than 400 ms`);
  check(r.colors.some((c) => c.includes(kind)), `${name}: no ${kind} flash among ${r.colors}`);
  await page.waitForTimeout(80);
  await shot(page, name);
  await V(page, () => document.getAnimations().forEach((a) => a.finish()));
}
await flashShot(pick.stale, 'flash', '--warn-bg');
await flashShot(pick.rej, 'flash-reject', '--err-bg');
// a single flash plays once: nothing is left running 600 ms later
await page.waitForTimeout(600);
check((await V(page, () => document.getAnimations().filter((a) => a.playState === 'running').length)) === 0, 'a flash was still running 600 ms after it began');

// ------------------------------------------------------------------ choice card
const cf = await V(page, async () => {
  const vm = window.viewer.vm;
  for (const f of vm.frames) {
    if (!f.hasChoice) continue;
    const c = await (await fetch(`/api/vm/choice/${f.i}`)).json();
    if (c && c.taken !== null && c.options.some((o) => !o.enabled && o.guards.length) && c.options.some((o) => o.enabled)) return { i: f.i, focus: f.focus, n: c.options.length };
  }
  return null;
});
check(!!cf, 'no frame has a choice with a taken option and a disabled option with guards');
note('choice frame', cf);
await V(page, (i) => { window.viewer.player.pause(); window.viewer.goTo(i); }, cf.i);
await page.waitForTimeout(400);
const box = await page.locator('#frontierCanvas').boundingBox();
const pos = await V(page, (id) => window.viewer.frontier.screenPos(id), cf.focus);
// hover first: tooltip with the status word
await page.mouse.move(box.x + pos.x, box.y + pos.y);
await page.waitForTimeout(150);
const tip = await V(page, () => { const t = document.getElementById('tip'); return t.hidden ? null : t.innerText; });
check(!!tip && /(open|seed|trial|accepted|stale|rejected|blocked|discarded)/.test(tip), `hover tooltip has no status word (${tip})`);
note('tooltip', (tip || '').replace(/\n/g, ' | '));
await page.mouse.click(box.x + pos.x, box.y + pos.y);
await page.waitForSelector('#choice:not([hidden])', { timeout: 5000 });
const card = await V(page, () => ({ mk: document.querySelector('#choice .opt.taken .mk .ico-chev') ? '❯' : null, dis: [...document.querySelectorAll('#choice .opt.dis .gd')].map((e) => e.innerText), en: document.querySelectorAll('#choice .opt:not(.dis)').length, hint: document.querySelector('#choice .hint')?.innerText }));
check(card.mk === '❯', `choice card does not mark the taken option with ❯ (${card.mk})`);
check(card.dis.length > 0 && card.dis.every((t) => /[A-Za-z0-9]/.test(t)), 'disabled options show no guard ids');
check(card.en > 0, 'choice card has no enabled option');
note('choice card', card);
await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp');
await shot(page, 'choice');
await page.keyboard.press('Escape');
check(await V(page, () => document.getElementById('choice').hidden), 'Esc did not close the choice card');
// selecting another node shows its id and status in the caption
const other = await V(page, (focus) => { const v = window.viewer.view; const n = v.tree.find((t) => t.id !== focus && t.kind === 'idea'); return n ? { id: n.id, p: window.viewer.frontier.screenPos(n.id) } : null; }, cf.focus);
await page.mouse.click(box.x + other.p.x, box.y + other.p.y);
await page.waitForTimeout(100);
check((await page.locator('#frontierCaption').innerText()).includes(other.id), 'selecting a node did not caption its id');

// ------------------------------------------------------------------ nested DAG drill-down
await V(page, () => window.viewer.goTo(window.viewer.frames - 1));
await page.waitForTimeout(300);
await V(page, () => window.viewer.mat.expandAll());
await page.waitForTimeout(150);
await page.locator('.crl[data-open]').first().click();
check(await V(page, () => !document.getElementById('concepts').hidden), 'clicking a control did not open the concepts panel');
let depth = 0;
for (let k = 0; k < 8; k++) {
  const del = page.locator('#concepts .pn[data-del="1"][aria-expanded="false"]').first();
  if (!(await del.count())) break;
  await del.click(); depth++;
}
const subs = await V(page, () => document.querySelectorAll('#concepts .sub').length);
note('nested DAG levels opened', subs);
check(subs >= 2, `drilled only ${subs} nested level(s); the run has D0 > DA > DS`);
await page.waitForTimeout(200);
await shot(page, 'dag-nested');
await page.keyboard.press('Backspace');
check((await V(page, () => document.querySelectorAll('#concepts .sub').length)) === subs - 1, 'Backspace did not collapse one level');
// a prototype's pinned concepts, with its moving judgments
await page.keyboard.press('Escape');
check(await V(page, () => document.getElementById('concepts').hidden), 'Esc did not close the concepts panel');
await page.locator('.proto').first().click();
check(await V(page, () => /Moved by/i.test(document.getElementById('concepts').innerText)), 'a prototype did not open its pinned concepts');
await page.keyboard.press('Escape');

// ------------------------------------------------------------------ closed agents toggle
const rows0 = await V(page, () => document.querySelectorAll('#agentBody .ag').length);
await page.keyboard.press('c');
const rows1 = await V(page, () => document.querySelectorAll('#agentBody .ag').length);
note('agent rows (closed collapsed / shown)', [rows0, rows1]);
check(rows1 > rows0, 'the closed-agents toggle did not show more rows');
check(await V(page, () => [...document.querySelectorAll('#agentBody .ag.life-closed')].every((e) => Number(getComputedStyle(e).opacity) < 1)), 'closed agents are not dimmed');
await page.keyboard.press('c');
check((await V(page, () => document.querySelectorAll('#agentBody .ag').length)) === rows0, 'toggling closed agents off did not collapse them again');

// ------------------------------------------------------------------ schemes
if (!QUICK) {
await V(page, () => window.viewer.goTo(Math.floor(window.viewer.frames * 0.6)));
await page.keyboard.press('t');
check((await V(page, () => document.documentElement.dataset.scheme)) === 'dark', 'T did not switch to the dark scheme');
await page.waitForTimeout(400);
await shot(page, 'dark');
await page.keyboard.press('t');

}
// ------------------------------------------------------------------ design-system self-check on the live DOM
const ds = await V(page, () => {
  const bad = { radius: 0, shadow: 0, gradient: 0 };
  for (const e of document.querySelectorAll('#app *, #start *')) {
    const s = getComputedStyle(e);
    if (parseFloat(s.borderTopLeftRadius) > 0) bad.radius++;
    if (s.boxShadow !== 'none') bad.shadow++;
    if (s.backgroundImage.includes('gradient')) bad.gradient++;
  }
  const emoji = /\p{Extended_Pictographic}/u.test(document.body.innerText.replace(/[●○◐◔◆■▲★✓×–▸▾◇❯│├└─…·]/g, ''));
  return { ...bad, emoji };
});
check(ds.radius === 0 && ds.shadow === 0 && ds.gradient === 0 && !ds.emoji, `design-system self-check failed: ${JSON.stringify(ds)}`);

// ------------------------------------------------------------------ performance: the app's own render cost, and a synthetic 5,000-node draw
const perf = await V(page, () => { const p = window.viewer.perf; return { renders: p.renders, avgMs: +(p.total / p.renders).toFixed(2), viewAtMs: +(p.viewAt / p.renders).toFixed(2), panesMs: +(p.panes / p.renders).toFixed(2), maxMs: +p.max.toFixed(1), nodes: window.viewer.vm.tree.length, frames: window.viewer.frames, actors: window.viewer.vm.agents.length }; });
note('render cost (all frames, 16x run)', perf);
const synth = await V(page, async () => {
  const { createFrontier } = await import('/src/frontier.js');
  const N = 5000, tree = [{ id: 'n0', parent: null, kind: 'problem', weight: 3, born: 0, status: [[0, 'open']], essential: [[0, false]] }];
  const kinds = ['idea', 'artifact', 'node', 'slice', 'judgment', 'attempt'], st = ['open', 'trial', 'accepted', 'stale', 'rejected', 'blocked', 'discarded'];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 1; k < N; k++) {
    const p = tree[Math.floor(rnd() * Math.min(k, 1 + k * 0.7))];
    tree.push({ id: `n${k}`, parent: p.id, kind: kinds[Math.floor(rnd() * kinds.length)], weight: rnd() < 0.1 ? 3 : rnd() < 0.3 ? 2 : 1, born: 0, status: [[0, st[Math.floor(rnd() * st.length)]]], essential: [[0, rnd() < 0.05]], lifetime: rnd() < 0.3 ? 'trial' : undefined });
  }
  const wrap = document.createElement('div'), canvas = document.createElement('canvas'), tip = document.createElement('div');
  wrap.style.cssText = 'position:fixed;left:0;top:0;width:700px;height:520px;visibility:hidden'; wrap.append(canvas); document.body.append(wrap);
  const t0 = performance.now();
  const f = createFrontier({ canvas, wrap, tip, vm: { tree }, onSelect() {} });
  const layoutMs = performance.now() - t0;
  const v = { frame: { focus: 'n10', frontier: tree.slice(20, 80).map((t) => t.id) }, tree: tree.map((t) => ({ id: t.id, parent: t.parent, kind: t.kind, status: t.status[0][1], essential: t.essential[0][1], lifetime: t.lifetime })) };
  const up = []; for (let k = 0; k < 30; k++) { const a = performance.now(); f.update(v, {}); up.push(performance.now() - a); }
  f.timeDraw(); // warm
  const draws = []; for (let k = 0; k < 60; k++) draws.push(f.timeDraw());
  draws.sort((a, b) => a - b);
  // the work happened: every node was live and the canvas holds painted pixels (benchmark-checklist 7)
  const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let painted = 0; for (let k = 3; k < px.length; k += 4) if (px[k]) painted++;
  const live = f.stats().live;
  wrap.remove();
  return { nodes: N, live, paintedPx: painted, runs: draws.length, layoutMs: +layoutMs.toFixed(0), updateMedianMs: +up.sort((a, b) => a - b)[15].toFixed(2), drawMedianMs: +draws[30].toFixed(2), drawP95Ms: +draws[57].toFixed(2) };
});
note('synthetic 5,000-node frontier (headless Chrome, software canvas)', synth);
check(synth.live === 5000 && synth.paintedPx > 1000, `synthetic draw did not do the work: ${JSON.stringify(synth)}`);

// ------------------------------------------------------------------ responsive, both schemes, no horizontal overflow
if (!QUICK) {
for (const scheme of ['light', 'dark']) for (const [w, h] of [[375, 800], [768, 900], [1280, 800]]) {
  const p = await open(w, h, scheme);
  await p.click('#send'); await p.waitForTimeout(500);
  await V(p, (n) => { window.viewer.player.pause(); window.viewer.goTo(Math.floor(n * 0.7)); }, last + 1);
  await p.waitForTimeout(500);
  const ov = await V(p, () => ({ doc: document.documentElement.scrollWidth - innerWidth, body: document.body.scrollWidth - innerWidth }));
  check(ov.doc <= 0 && ov.body <= 0, `horizontal overflow at ${w}px ${scheme}: ${JSON.stringify(ov)}`);
  if (scheme === 'light' && w === 375) await shot(p, 'narrow-375', { fullPage: true });
  if (scheme === 'light' && w === 768) await shot(p, 'narrow-768', { fullPage: true });
  if (scheme === 'dark' && w === 1280) await shot(p, 'dark-1280');
  await p.close();
}

}
// ------------------------------------------------------------------ finish
const total1 = (await (await fetch(`${url}/api/vm`)).json()).frameCount;
note('frames at end', total1);
check(total1 === total0, `the core changed under the run: ${total0} frames at load, ${total1} now. Rerun.`);
const bad = api.filter((a) => !a.startsWith('200'));
check(bad.length === 0, `api non-200: ${bad.join(', ')}`);
note('api responses', `${api.length}, distinct: ${[...new Set(api.map((a) => a.replace(/\?.*|\/\d+$/, '')))].join(' ')}`);
console.log(notes.join('\n'));
console.log(problems.length ? `PROBLEMS (${problems.length}):\n${problems.join('\n')}` : 'ALL CHECKS PASSED');
await browser.close();
process.exit(problems.length ? 1 : 0);
