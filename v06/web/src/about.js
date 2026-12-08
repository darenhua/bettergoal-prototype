// /about client: the ticket strings (the top one and the call to action's), the heading sweeps, then the three figures. Each is server-rendered in its final state; with motion allowed, a figure resets and plays
// when it scrolls into view. The `fig-js` class on <html> arms the hidden starting states in style.css; reduced motion never sets it.
import { reducedMotion } from './dom.js';
import { initGraph } from './fig-graph.js';
import { initAgents } from './fig-agents.js';
import { flashEl } from './flash.js';
import { initTickets } from './tickets.js';

const figs = [...document.querySelectorAll('[data-fig]')];
const byKind = (k) => figs.find((f) => f.dataset.fig === k);
const data = (fig) => JSON.parse(fig.querySelector('script').textContent);

if (!reducedMotion()) document.documentElement.classList.add('fig-js');

const bacon = byKind('bacon');
if (bacon && !reducedMotion()) {
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { bacon.classList.add('in'); io.disconnect(); } }, { threshold: 0.4 });
  io.observe(bacon);
}
const graph = byKind('graph');
if (graph) initGraph(graph, data(graph));
const agents = byKind('agents');
if (agents) initAgents(agents, data(agents));
for (const stage of document.querySelectorAll('[data-tickets]')) initTickets(stage);

// each section heading gets the dashboard's sweep once, the first time it scrolls into view (reduced motion gets its static marker)
const heads = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { flashEl(e.target, 'added'); heads.unobserve(e.target); }
}, { threshold: 1, rootMargin: '0px 0px -10% 0px' });
document.querySelectorAll('.prose h2').forEach((h) => heads.observe(h));
