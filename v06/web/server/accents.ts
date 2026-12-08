// Post-processing hooks on the parsed article. Each hook finds its block by the block's plain text, so docs/blog/post.md stays
// untouched. `inlineHooks` rewrite a block's HTML; `placements` put a figure after a block. Every hook must match exactly once.
import type { Block } from './article';

const chips = { hier: ['right task', 'data', 'compute', 'algorithms'], stats: ['110+ defects', '4.8M states checked', '0 sorry'], prompt: '/better-goal', glyph: '>', arrow: '›' };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const plain = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

type Hook = { find: string; apply: (b: Block) => Block };
/** `find` is a prefix of the block's plain text. */
export const inlineHooks: Hook[] = [
  // the hierarchy line becomes chips; the sentence stays for screen readers
  { find: 'Doing the right task >', apply: (b) => ({ ...b, html: `<span class="sr">${b.html}</span><span class="hier" aria-hidden="true">${chips.hier.map((c, i) => `${i ? `<span class="br">${chips.arrow}</span>` : ''}<span class="chip${i ? '' : ' tile'}">${esc(c)}</span>`).join('')}</span>` }) },
  { find: 'What observation would convince me', apply: (b) => ({ ...b, html: `${b.html}<i class="caret" aria-hidden="true"></i>` }) },
  { find: 'While designing my own agent system', apply: (b) => ({ ...b, html: `${b.html} <span class="stats">${chips.stats.map((s) => `<span class="chip">${esc(s)}</span>`).join(' · ')}</span>` }) },
  { find: 'The project I want to build is called', apply: (b) => ({ ...b, html: b.html.replace(`<code>${chips.prompt}</code>`, `<a class="pchip" href="/"><span class="gt">${chips.glyph}</span>${chips.prompt}<i class="caret" aria-hidden="true"></i></a>`) }) },
];

export const placements: { after: string; fig: 'bacon' | 'graph' | 'agents' }[] = [
  { after: 'These observations allow him to eliminate explanations', fig: 'bacon' },
  { after: 'The experiment succeeded. The proposed solution failed.', fig: 'graph' },
  { after: 'The process applies recursively.', fig: 'agents' },
];

export const matches = (b: Block, find: string) => plain(b.html).startsWith(find);
