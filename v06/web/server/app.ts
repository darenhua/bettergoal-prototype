import { Hono } from 'hono';
import { beatRecords, choiceAt, frameRecords, staticVm } from './replay-source';
import { shell } from './shell';
import { copy } from './copy';
import { aboutPage } from './about';
import { ticketRoutes } from './tickets';

const app = new Hono();

app.get('/', (c) => c.html(shell(staticVm, copy)));
app.get('/about', (c) => c.html(aboutPage(copy, staticVm.product.name)));

app.route('/api/tickets', ticketRoutes());

// Everything that does not change during a run: tree, labels, workbench, lineages, prototypes, plans, agents.
app.get('/api/vm', (c) => c.json(staticVm));

// Per-frame records and beats, `[from, to)`; `to` defaults to the end. Client pages these in.
const page = (c: { req: { query: (k: string) => string | undefined } }, total: number) => {
  const from = Math.max(0, Number(c.req.query('from') ?? 0) || 0);
  const to = Math.min(total, Number(c.req.query('to') ?? total) || total);
  return { from, to };
};
app.get('/api/vm/frames', (c) => {
  const { from, to } = page(c, staticVm.frameCount);
  return c.json({ from, to, frames: frameRecords(from, to) });
});
app.get('/api/vm/beats', (c) => {
  const { from, to } = page(c, staticVm.beatCount);
  return c.json({ from, to, beats: beatRecords(from, to) });
});

// The decision at one frame: Neon's options with their failing guards. Null on runtime frames.
app.get('/api/vm/choice/:i', (c) => {
  const i = Number(c.req.param('i'));
  return Number.isInteger(i) && i >= 0 && i < staticVm.frameCount ? c.json(choiceAt(i)) : c.json({ error: 'no such frame' }, 404);
});

export default app;
