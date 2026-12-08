import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fileStore, ticketsPath } from './tickets-store';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tickets-store-')); });
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('tickets file', () => {
  it('creates the file and its directory when missing', async () => {
    const path = join(dir, 'nested', 'deeper', 'tickets.json');
    expect(await fileStore(path).read()).toEqual({ tickets: {} });
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ tickets: {} });
  });

  it('keeps every one of many concurrent updates, and leaves no temp files', async () => {
    const path = join(dir, 'tickets.json');
    const store = fileStore(path);
    await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        store.update((file) => {
          (file.tickets.a ??= { state: 'requested', requests: [] }).requests.push({ email: `p${i}@example.com`, at: 'now' });
        }),
      ),
    );
    const saved = JSON.parse(await readFile(path, 'utf8'));
    expect(saved.tickets.a.requests).toHaveLength(50);
    expect(await readdir(dir)).toEqual(['tickets.json']);
  });

  it('reads the file from disk each time, so an outside edit (the owner CLI) is seen and kept', async () => {
    const path = join(dir, 'tickets.json');
    const store = fileStore(path);
    await store.read();
    await writeFile(path, JSON.stringify({ tickets: { a: { state: 'filled', requests: [] } } }));
    expect((await store.read()).tickets.a?.state).toBe('filled');
    await store.update((file) => { (file.tickets.b ??= { state: 'open', requests: [] }).state = 'requested'; });
    expect(Object.keys(JSON.parse(await readFile(path, 'utf8')).tickets).sort()).toEqual(['a', 'b']);
  });

  it('does not rewrite a file the update left unchanged', async () => {
    const path = join(dir, 'tickets.json');
    const store = fileStore(path);
    await store.read();
    await writeFile(path, '{"tickets":{}}'); // not the store's own formatting
    await store.update(() => {});
    expect(await readFile(path, 'utf8')).toBe('{"tickets":{}}');
  });

  it('refuses a file that is not the expected shape and leaves it untouched', async () => {
    const path = join(dir, 'tickets.json');
    await mkdir(dir, { recursive: true });
    for (const bad of ['{ not json', '[]', '{"tickets":{"a":{"state":"sold","requests":[]}}}', '{"tickets":{"a":{"state":"open","requests":[{"email":1}]}}}']) {
      await writeFile(path, bad);
      await expect(fileStore(path).read()).rejects.toThrow();
      await expect(fileStore(path).update((file) => { file.tickets.x = { state: 'open', requests: [] }; })).rejects.toThrow();
      expect(await readFile(path, 'utf8')).toBe(bad);
    }
  });

  it('ignores a stale temp file left by a crash', async () => {
    const path = join(dir, 'tickets.json');
    const store = fileStore(path);
    await store.update((file) => { file.tickets.a = { state: 'filled', requests: [] }; });
    await writeFile(`${path}.123.0.tmp`, '{ half written');
    expect((await store.read()).tickets.a?.state).toBe('filled');
  });
});

describe('ticketsPath', () => {
  it('prefers TICKETS_PATH, then the production path, then v06/web/.data', () => {
    expect(ticketsPath({ TICKETS_PATH: '/x/t.json', NODE_ENV: 'production' })).toBe('/x/t.json');
    expect(ticketsPath({ NODE_ENV: 'production' })).toBe('/var/lib/apps/coding-agent/tickets.json');
    expect(ticketsPath({})).toMatch(/v06\/web\/\.data\/tickets\.json$/);
  });
});
