// /api/tickets: the public list (never an email) and the request to take one. A request is saved to the tickets file first and only
// then forwarded to Loops, so a Loops outage costs the owner an email, not a person's request. The owner confirms with the CLI.
import { Hono, type Context } from 'hono';
import { forwardToLoops, type LoopsEnv } from './loops';
import { profiles as defaultProfiles, type Profile } from './ticket-profiles';
import { fileStore, ticketsPath, type TicketState, type TicketsFile, type TicketsStore } from './tickets-store';

export type TicketView = { id: string; n: number; title: string; description: string; state: TicketState; holes: number };

/** The public view: profile text and state only. Built field by field so a stored email can never ride along. */
/** `holes` is the number of distinct requests on the ticket, one punch each, and never who made them. */
export function listTickets(profiles: readonly Profile[], file: TicketsFile): TicketView[] {
  return profiles.map((p, i) => ({ id: p.id, n: i + 1, title: p.title, description: p.description, state: file.tickets[p.id]?.state ?? 'open', holes: file.tickets[p.id]?.requests.length ?? 0 }));
}

export const MAX_EMAIL = 254;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_BODY = 2048;

/** The email trimmed and lower-cased, or null when it is not an address. */
export function parseEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  return email.length <= MAX_EMAIL && EMAIL.test(email) ? email : null;
}

type Taken = { kind: 'filled' } | { kind: 'taken'; state: TicketState; holes: number; added: boolean };

/** Record one request on a ticket's record, in place. A filled ticket takes none; the same email twice is one request. */
export function takeTicket(file: TicketsFile, id: string, email: string, at: string): Taken {
  const t = (file.tickets[id] ??= { state: 'open', requests: [] });
  if (t.state === 'filled') return { kind: 'filled' };
  const added = !t.requests.some((r) => r.email === email);
  if (added) t.requests.push({ email, at });
  if (t.state === 'open') t.state = 'requested';
  return { kind: 'taken', state: t.state, holes: t.requests.length, added };
}

/** Allow `max` calls per key in a sliding window. Returns 0 when allowed, else the seconds until the oldest call expires. */
export function rateLimiter(max: number, windowMs: number, now: () => number): (key: string) => number {
  const hits = new Map<string, number[]>();
  return (key) => {
    const t = now();
    if (hits.size > 1000) for (const [k, ts] of hits) if (ts.every((x) => x <= t - windowMs)) hits.delete(k);
    const recent = (hits.get(key) ?? []).filter((x) => x > t - windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return Math.ceil((recent[0]! + windowMs - t) / 1000);
    }
    hits.set(key, [...recent, t]);
    return 0;
  };
}

export type TicketDeps = {
  store: TicketsStore;
  profiles: readonly Profile[];
  env: LoopsEnv;
  fetch: typeof fetch;
  now: () => number;
  /** 0 to allow, else seconds to wait. Keyed by client address. */
  limit: (key: string) => number;
  log: (message: string) => void;
};

/** The client's address: behind Caddy the last X-Forwarded-For entry is the one Caddy added, else the socket's. */
function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')?.split(',').pop()?.trim();
  const socket = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress;
  return forwarded || socket || 'unknown';
}

export function ticketRoutes(overrides: Partial<TicketDeps> = {}): Hono {
  const deps: TicketDeps = {
    store: fileStore(ticketsPath()),
    profiles: defaultProfiles,
    env: process.env,
    fetch: (...args) => fetch(...args),
    now: Date.now,
    limit: rateLimiter(5, 10 * 60 * 1000, Date.now),
    log: (message) => console.error(message),
    ...overrides,
  };
  const app = new Hono();

  app.get('/', async (c) => {
    try {
      return c.json(listTickets(deps.profiles, await deps.store.read()));
    } catch (e) {
      deps.log(`[tickets] read failed: ${(e as Error).message}`);
      return c.json({ error: 'unavailable' }, 500);
    }
  });

  app.post('/:id/take', async (c) => {
    if (!c.req.header('content-type')?.includes('application/json')) return c.json({ error: 'unsupported_media_type' }, 415);
    const text = await c.req.text();
    if (text.length > MAX_BODY) return c.json({ error: 'too_large' }, 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return c.json({ error: 'invalid_email' }, 400); }
    const email = parseEmail((body as { email?: unknown } | null)?.email);
    if (!email) return c.json({ error: 'invalid_email' }, 400);

    const index = deps.profiles.findIndex((p) => p.id === c.req.param('id'));
    const profile = deps.profiles[index];
    if (!profile) return c.json({ error: 'no_such_ticket' }, 404);

    const wait = deps.limit(clientIp(c));
    if (wait) return c.json({ error: 'rate_limited' }, 429, { 'retry-after': String(wait) });

    let taken: Taken;
    try {
      taken = await deps.store.update((file) => takeTicket(file, profile.id, email, new Date(deps.now()).toISOString()));
    } catch (e) {
      deps.log(`[tickets] write failed for ${profile.id}: ${(e as Error).message}`);
      return c.json({ error: 'unavailable' }, 500);
    }
    if (taken.kind === 'filled') return c.json({ error: 'filled', state: 'filled' }, 409);

    if (taken.added) {
      try {
        await forwardToLoops(deps.env, deps.fetch, { email, n: index + 1, title: profile.title });
      } catch (e) {
        deps.log(`[tickets] loops forward failed for ${profile.id}: ${(e as Error).message}`);
      }
    }
    return c.json({ state: taken.state, holes: taken.holes });
  });

  return app;
}
