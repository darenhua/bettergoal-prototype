// The tickets file: one JSON document holding each ticket's state and the emails asked for it. Profiles are not stored here, they
// come from ticket-profiles.ts. Every read goes to disk (the owner CLI writes the same file), and every write goes through one
// in-process queue and lands by rename, so a reader sees the old file or the new one and never half of one.
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type TicketState = 'open' | 'requested' | 'filled';
export type TicketRequest = { email: string; at: string };
export type TicketRecord = { state: TicketState; requests: TicketRequest[] };
export type TicketsFile = { tickets: Record<string, TicketRecord> };

const STATES: readonly TicketState[] = ['open', 'requested', 'filled'];
const PROD_PATH = '/var/lib/apps/coding-agent/tickets.json';

/** TICKETS_PATH, else the prod path under NODE_ENV=production, else v06/web/.data (found from this file, not from the cwd). */
export function ticketsPath(env: Record<string, string | undefined> = process.env): string {
  if (env.TICKETS_PATH) return env.TICKETS_PATH;
  if (env.NODE_ENV === 'production') return PROD_PATH;
  return resolve(dirname(fileURLToPath(import.meta.url)), '../.data/tickets.json');
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Parse the file's text. A file that is not the expected shape throws, so a bad edit is never overwritten with an empty one. */
export function parseTicketsFile(text: string): TicketsFile {
  const raw: unknown = JSON.parse(text);
  if (!isRecord(raw) || !isRecord(raw.tickets)) throw new Error('tickets file: expected { tickets: {} }');
  const tickets: Record<string, TicketRecord> = {};
  for (const [id, t] of Object.entries(raw.tickets)) {
    if (!isRecord(t) || !STATES.includes(t.state as TicketState) || !Array.isArray(t.requests)) throw new Error(`tickets file: bad record for ${id}`);
    const requests = t.requests.map((r: unknown) => {
      if (!isRecord(r) || typeof r.email !== 'string' || typeof r.at !== 'string') throw new Error(`tickets file: bad request for ${id}`);
      return { email: r.email, at: r.at };
    });
    tickets[id] = { state: t.state as TicketState, requests };
  }
  return { tickets };
}

export type TicketsStore = {
  read(): Promise<TicketsFile>;
  /** Run `fn` on the current file and write the result when `fn` changed it. Calls run one at a time. */
  update<T>(fn: (file: TicketsFile) => T): Promise<T>;
};

let tmpCount = 0;

export function fileStore(path: string): TicketsStore {
  let queue: Promise<unknown> = Promise.resolve();

  async function write(file: TicketsFile): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.${tmpCount++}.tmp`;
    const fh = await open(tmp, 'w', 0o600);
    try {
      await fh.writeFile(`${JSON.stringify(file, null, 2)}\n`);
      await fh.sync();
    } finally {
      await fh.close();
    }
    try {
      await rename(tmp, path);
    } catch (e) {
      await unlink(tmp).catch(() => {});
      throw e;
    }
  }

  async function load(): Promise<TicketsFile> {
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      const empty: TicketsFile = { tickets: {} };
      await write(empty);
      return empty;
    }
    return parseTicketsFile(text);
  }

  const serialized = <T>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(job);
    queue = run.catch(() => {});
    return run;
  };

  return {
    read: () => serialized(load),
    update: (fn) =>
      serialized(async () => {
        const file = await load();
        const before = JSON.stringify(file);
        const result = fn(file);
        if (JSON.stringify(file) !== before) await write(file);
        return result;
      }),
  };
}
