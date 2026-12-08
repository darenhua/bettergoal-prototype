import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { profiles } from './ticket-profiles';
import { rateLimiter, ticketRoutes, type TicketView } from './tickets';
import { runCli } from './tickets-cli';
import { fileStore } from './tickets-store';

let dir: string;
let path: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tickets-')); path = join(dir, 'tickets.json'); });
afterEach(() => rm(dir, { recursive: true, force: true }));

type Call = { url: string; init: RequestInit };
/** A Loops that answers each call with the next status in `statuses` (200 once they run out), and records the calls. */
function fakeLoops(statuses: (number | Error)[] = []) {
  const calls: Call[] = [];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = statuses.shift() ?? 200;
    if (next instanceof Error) throw next;
    return new Response('{}', { status: next });
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

function setup(over: Parameters<typeof ticketRoutes>[0] = {}, statuses: (number | Error)[] = []) {
  const loops = fakeLoops(statuses);
  const logs: string[] = [];
  const store = fileStore(path);
  const app = ticketRoutes({ store, fetch: loops.fetch, env: {}, limit: () => 0, log: (m) => logs.push(m), ...over });
  const take = (id: string, body: unknown, headers: Record<string, string> = {}, contentType = 'application/json') =>
    app.request(`/${id}/take`, { method: 'POST', headers: { 'content-type': contentType, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const list = async () => (await (await app.request('/')).json()) as TicketView[];
  return { app, store, loops, logs, take, list };
}
const first = profiles[0]!.id;
/** The tickets as saved on disk; {} when nothing was ever written. */
const saved = async () => JSON.parse(await readFile(path, 'utf8').catch(() => '{"tickets":{}}')).tickets;

describe('GET /api/tickets', () => {
  it('lists every profile in order with exactly id, n, title, description and state, all open at first', async () => {
    const items = await setup().list();
    expect(items).toHaveLength(profiles.length);
    items.forEach((t, i) => {
      expect(Object.keys(t).sort()).toEqual(['description', 'holes', 'id', 'n', 'state', 'title']);
      expect(t).toMatchObject({ id: profiles[i]!.id, n: i + 1, title: profiles[i]!.title, state: 'open', holes: 0 });
    });
  });

  it('never carries an email, whatever the state', async () => {
    const t = setup();
    await t.take(first, { email: 'ada@example.com' });
    await t.take(first, { email: 'grace@example.com' });
    await t.take(profiles[1]!.id, { email: 'linus@example.com' });
    await runCli(['fill', '2'], t.store, profiles);
    const body = await (await t.app.request('/')).text();
    expect(body).not.toContain('@');
    expect(body).not.toContain('example.com');
    expect((await t.list()).map((x) => x.state).slice(0, 3)).toEqual(['requested', 'filled', 'open']);
  });

  it('counts one hole per distinct request, keeps them when the ticket is filled, and never lists who asked', async () => {
    const t = setup();
    await t.take(first, { email: 'ada@example.com' });
    await t.take(first, { email: ' ADA@example.com' });
    await t.take(first, { email: 'grace@example.com' });
    await t.take(first, { email: 'linus@example.com' });
    expect((await t.list())[0]!.holes).toBe(3);
    await runCli(['fill', '1'], t.store, profiles);
    expect((await t.list())[0]).toMatchObject({ state: 'filled', holes: 3 });
    expect((await t.list())[1]!.holes).toBe(0);
    expect(await (await t.app.request('/')).text()).not.toContain('@');
  });
});

describe('POST /api/tickets/:id/take', () => {
  it('turns an open ticket requested and records the address and time', async () => {
    const t = setup({ now: () => Date.UTC(2026, 11, 8, 12) });
    const res = await t.take(first, { email: 'Ada@Example.com ' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: 'requested', holes: 1 });
    expect(await saved()).toEqual({ [first]: { state: 'requested', requests: [{ email: 'ada@example.com', at: '2026-12-08T12:00:00.000Z' }] } });
    expect((await t.list())[0]!.state).toBe('requested');
  });

  it.each([
    ['no email', {}],
    ['a number', { email: 5 }],
    ['no at sign', { email: 'ada.example.com' }],
    ['no dot in the domain', { email: 'ada@example' }],
    ['a space inside', { email: 'a da@example.com' }],
    ['two at signs', { email: 'a@b@example.com' }],
    ['255 characters', { email: `${'a'.repeat(243)}@example.com` }],
    ['null', null],
    ['not JSON', '{ nope'],
  ])('rejects %s with 400 and writes nothing', async (_name, body) => {
    const t = setup();
    const res = await t.take(first, body as never);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_email' });
    expect(await saved()).toEqual({});
    expect(t.loops.calls).toHaveLength(0);
  });

  it('accepts an address of exactly 254 characters', async () => {
    const email = `${'a'.repeat(242)}@example.com`;
    expect(email).toHaveLength(254);
    expect((await setup().take(first, { email })).status).toBe(200);
  });

  it('rejects a body that is not JSON, and a body that is too large', async () => {
    const t = setup();
    expect((await t.take(first, '{"email":"ada@example.com"}', {}, 'text/plain')).status).toBe(415);
    expect((await t.take(first, { email: 'ada@example.com', pad: 'x'.repeat(3000) })).status).toBe(413);
  });

  it('answers 404 for a ticket that does not exist', async () => {
    expect((await setup().take('nope', { email: 'ada@example.com' })).status).toBe(404);
  });

  it('counts the same address once on a ticket, however it is typed, and forwards it once', async () => {
    const t = setup({ env: { LOOPS_API_KEY: 'k' } });
    await t.take(first, { email: 'ada@example.com' });
    const again = await t.take(first, { email: ' ADA@example.com' });
    expect(await again.json()).toEqual({ state: 'requested', holes: 1 });
    expect((await saved())[first].requests).toHaveLength(1);
    expect(t.loops.calls).toHaveLength(1);
  });

  it('keeps a ticket requested and open to more people', async () => {
    const t = setup();
    await t.take(first, { email: 'ada@example.com' });
    const res = await t.take(first, { email: 'grace@example.com' });
    expect(await res.json()).toMatchObject({ state: 'requested' });
    expect((await saved())[first].requests.map((r: { email: string }) => r.email)).toEqual(['ada@example.com', 'grace@example.com']);
  });

  it('lets the same person ask for different tickets', async () => {
    const t = setup();
    await t.take(first, { email: 'ada@example.com' });
    await t.take(profiles[1]!.id, { email: 'ada@example.com' });
    expect((await t.list()).slice(0, 2).map((x) => x.state)).toEqual(['requested', 'requested']);
  });

  it('refuses a filled ticket, records nothing and does not forward', async () => {
    const t = setup({ env: { LOOPS_API_KEY: 'k' } });
    await runCli(['fill', '1'], t.store, profiles);
    const res = await t.take(first, { email: 'late@example.com' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'filled', state: 'filled' });
    expect((await saved())[first]).toEqual({ state: 'filled', requests: [] });
    expect(t.loops.calls).toHaveLength(0);
  });

  it('reopening a filled ticket makes it available again', async () => {
    const t = setup();
    await runCli(['fill', '1'], t.store, profiles);
    await runCli(['open', '1'], t.store, profiles);
    expect((await t.take(first, { email: 'ada@example.com' })).status).toBe(200);
  });
});

describe('rate limit', () => {
  it('lets one address make 5 requests in 10 minutes, then answers 429 with a Retry-After, and frees it after the window', async () => {
    let now = 0;
    const t = setup({ limit: rateLimiter(5, 10 * 60 * 1000, () => now) });
    const from = (ip: string, i: number) => t.take(first, { email: `p${i}@example.com` }, { 'x-forwarded-for': ip });
    for (let i = 0; i < 5; i++) { expect((await from('1.1.1.1', i)).status).toBe(200); now += 1000; }
    const blocked = await from('1.1.1.1', 9);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await from('2.2.2.2', 10)).status).toBe(200);
    now += 10 * 60 * 1000;
    expect((await from('1.1.1.1', 11)).status).toBe(200);
    expect(Object.keys(await saved()).length).toBe(1);
  });

  it('keys on the last forwarded address, so a client cannot dodge it by sending its own header', async () => {
    const t = setup({ limit: rateLimiter(1, 60_000, () => 0) });
    expect((await t.take(first, { email: 'a@example.com' }, { 'x-forwarded-for': 'fake-1, 9.9.9.9' })).status).toBe(200);
    expect((await t.take(first, { email: 'b@example.com' }, { 'x-forwarded-for': 'fake-2, 9.9.9.9' })).status).toBe(429);
  });
});

describe('Loops', () => {
  const key = { LOOPS_API_KEY: 'sk_test' };

  it('creates the contact with the ticket group and profile', async () => {
    const t = setup({ env: key });
    await t.take(profiles[2]!.id, { email: 'ada@example.com' });
    const [call] = t.loops.calls;
    expect(call!.url).toBe('https://app.loops.so/api/v1/contacts/create');
    expect(call!.init.method).toBe('POST');
    expect(call!.init.headers).toMatchObject({ authorization: 'Bearer sk_test' });
    expect(JSON.parse(call!.init.body as string)).toEqual({ email: 'ada@example.com', source: 'better-goal-ticket', userGroup: 'ticket-3', ticketProfile: profiles[2]!.title });
  });

  it('treats 409 (contact exists) as success and moves the contact to this ticket', async () => {
    const t = setup({ env: key }, [409]);
    const res = await t.take(profiles[4]!.id, { email: 'ada@example.com' });
    expect(await res.json()).toMatchObject({ state: 'requested' });
    expect(t.loops.calls.map((c) => `${c.init.method} ${c.url}`)).toEqual(['POST https://app.loops.so/api/v1/contacts/create', 'PUT https://app.loops.so/api/v1/contacts/update']);
    expect(JSON.parse(t.loops.calls[1]!.init.body as string)).toEqual({ email: 'ada@example.com', userGroup: 'ticket-5', ticketProfile: profiles[4]!.title });
    expect(t.logs).toEqual([]);
  });

  it.each([
    ['a 500', [500]],
    ['a network error', [new Error('socket hang up')]],
    ['a 409 then a failed update', [409, 500]],
  ])('keeps the local record and still answers when Loops gives %s', async (_name, statuses) => {
    const t = setup({ env: key }, statuses as (number | Error)[]);
    const res = await t.take(first, { email: 'ada@example.com' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ state: 'requested' });
    expect((await saved())[first].requests).toHaveLength(1);
    expect(t.logs).toHaveLength(1);
    expect(t.logs[0]).toContain('loops');
    expect(t.logs[0]).not.toContain('ada@example.com');
  });

  it('posts the form when only LOOPS_FORM_ID is set', async () => {
    const t = setup({ env: { LOOPS_FORM_ID: 'abc123' } });
    await t.take(profiles[1]!.id, { email: 'ada@example.com' });
    const [call] = t.loops.calls;
    expect(call!.url).toBe('https://app.loops.so/api/newsletter-form/abc123');
    expect(call!.init.headers).toMatchObject({ 'content-type': 'application/x-www-form-urlencoded' });
    expect(String(call!.init.body)).toBe('email=ada%40example.com&userGroup=ticket-2');
  });

  it('prefers the API key over the form, and sends nothing when neither is set', async () => {
    const both = setup({ env: { ...key, LOOPS_FORM_ID: 'abc123' } });
    await both.take(first, { email: 'ada@example.com' });
    expect(both.loops.calls.map((c) => c.url)).toEqual(['https://app.loops.so/api/v1/contacts/create']);
    const none = setup();
    await none.take(first, { email: 'grace@example.com' });
    expect(none.loops.calls).toHaveLength(0);
  });

  it('keeps the request when the file cannot be written, and tells the caller', async () => {
    const t = setup({ store: { read: async () => ({ tickets: {} }), update: async () => { throw new Error('disk full'); } }, env: key });
    const res = await t.take(first, { email: 'ada@example.com' });
    expect(res.status).toBe(500);
    expect(t.loops.calls).toHaveLength(0);
  });
});

describe('owner CLI', () => {
  it('fills, reopens and lists, with the emails asked for each ticket', async () => {
    const t = setup();
    await t.take(profiles[2]!.id, { email: 'ada@example.com' });
    expect(await runCli(['fill', '3'], t.store, profiles)).toBe('ticket 03 is filled');
    const listing = await runCli(['list'], t.store, profiles);
    expect(listing.split('\n')[2]).toContain('filled');
    expect(listing).toContain('ada@example.com');
    expect(await runCli(['open', '3'], t.store, profiles)).toBe('ticket 03 is open');
    expect((await t.list())[2]!.state).toBe('open');
  });

  it.each([[['fill']], [['fill', '0']], [['fill', '11']], [['fill', 'x']], [['wat']], [[]]])('rejects %j', async (argv) => {
    await expect(runCli(argv, fileStore(path), profiles)).rejects.toThrow(/usage/);
  });
});
