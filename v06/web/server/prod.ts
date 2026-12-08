// Production server: the same Hono app the vite dev server mounts, plus the built client from dist/
// and /health, on HOST:PORT. Build: `vite build --manifest` (client), then
// `vite build --ssr server/prod.ts --outDir dist-server` (this file). Run: node dist-server/prod.js
import { createServer, type IncomingMessage } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, normalize, extname } from 'node:path';
import app from './app';

const DIST = join(process.cwd(), 'v06/web/dist');
const manifest = JSON.parse(readFileSync(join(DIST, '.vite/manifest.json'), 'utf8'));
const entry = manifest['src/main.js'];
const aboutEntry = manifest['src/about.js'];
// The shell asks for /src/main.js and /src/style.css (the dev paths); in production the first loads the hashed bundle and the
// second is the built stylesheet, linked in <head> so the page never renders unstyled.
const loader = (e: { file: string }) => `import('/${e.file}');`;
const css = (entry.css ?? []).map((f: string) => readFileSync(join(DIST, f), 'utf8')).join('\n');

const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };

app.get('/health', (c) => c.text('ok'));
app.get('/src/main.js', (c) => c.body(loader(entry), 200, { 'content-type': 'text/javascript' }));
app.get('/src/about.js', (c) => c.body(loader(aboutEntry), 200, { 'content-type': 'text/javascript' }));
app.get('/src/style.css', (c) => c.body(css, 200, { 'content-type': 'text/css' }));
app.get('/assets/*', (c) => {
  const file = normalize(join(DIST, c.req.path));
  if (!file.startsWith(join(DIST, 'assets')) || !existsSync(file)) return c.notFound();
  return c.body(readFileSync(file), 200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable' });
});

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3010);
const MAX_BODY = 16 * 1024;

/** The request body, or null once it passes MAX_BODY. The Hono app reads it as a normal Request body. */
async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

createServer(async (req, res) => {
  const url = `http://${req.headers.host ?? host}${req.url}`;
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const body = hasBody ? await readBody(req) : undefined;
  if (body === null) { res.writeHead(413).end(); req.destroy(); return; }
  // `incoming` is how the app finds the client address when no proxy header says
  const r = await app.fetch(new Request(url, { method: req.method, headers: req.headers as Record<string, string>, body }), { incoming: req });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, host, () => console.log(`v06 web on http://${host}:${port}`));
