// Production server: the same Hono app the vite dev server mounts, plus the built client from dist/
// and /health, on HOST:PORT. Build: `vite build --manifest` (client), then
// `vite build --ssr server/prod.ts --outDir dist-server` (this file). Run: node dist-server/prod.js
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, normalize, extname } from 'node:path';
import app from './app';

const DIST = join(process.cwd(), 'v06/web/dist');
const manifest = JSON.parse(readFileSync(join(DIST, '.vite/manifest.json'), 'utf8'));
const entry = manifest['src/main.js'];
// The shell asks for /src/main.js (the dev path); in production that is a loader for the hashed bundle.
const loader = [...(entry.css ?? []).map((f: string) =>
  `{const l=document.createElement('link');l.rel='stylesheet';l.href='/${f}';document.head.append(l);}`),
  `import('/${entry.file}');`].join('\n');

const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };

app.get('/health', (c) => c.text('ok'));
app.get('/src/main.js', (c) => c.body(loader, 200, { 'content-type': 'text/javascript' }));
app.get('/assets/*', (c) => {
  const file = normalize(join(DIST, c.req.path));
  if (!file.startsWith(join(DIST, 'assets')) || !existsSync(file)) return c.notFound();
  return c.body(readFileSync(file), 200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable' });
});

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3010);
createServer(async (req, res) => {
  const url = `http://${req.headers.host ?? host}${req.url}`;
  const r = await app.fetch(new Request(url, { method: req.method, headers: req.headers as Record<string, string> }));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, host, () => console.log(`v06 web on http://${host}:${port}`));
