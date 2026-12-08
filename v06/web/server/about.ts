// GET /about: the thesis article (docs/blog/post.md), server-rendered in the design system's Article pattern.
import post from '../../../docs/blog/post.md?raw';
import { parseArticle, type Block } from './article';
import type { Copy } from './copy';
import { favicon } from './shell';
import { figures } from './figures';
import { inlineHooks, matches, placements } from './accents';
import { glyphFor } from './ticket-glyphs';
import { profiles } from './ticket-profiles';

const article = parseArticle(post);

const render = (figs: ReturnType<typeof figures>) => (b: Block) => {
  const hooked = inlineHooks.filter((h) => matches(b, h.find)).reduce((x, h) => h.apply(x), b);
  const out = b.kind === 'ul' ? `<ul>${hooked.html}</ul>` : `<p>${hooked.html}</p>`;
  return out + placements.filter((p) => matches(b, p.after)).map((p) => figs[p.fig]).join('');
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function aboutPage(copy: Copy, product: string): string {
  const { about } = copy;
  const cta = copy.cta;
  const blocks = (bs: Block[]) => bs.map(render(figures(copy))).join('\n');
  const toc = article.sections.map((s) => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join('');
  const sections = article.sections
    .map((s) => `<section id="${s.id}"><h2>${esc(s.title)}</h2>\n${blocks(s.blocks)}</section>`)
    .join('\n');
  return `<!doctype html>
<html lang="en" data-scheme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(article.title)} · ${esc(product)}</title>
<link rel="icon" href="${favicon}">
<link rel="stylesheet" href="/src/style.css">
<script type="application/json" id="copy">${JSON.stringify(copy).replace(/</g, '\\u003c')}</script>
<script type="application/json" id="ticket-glyphs">${JSON.stringify(Object.fromEntries(profiles.map((p) => [p.id, glyphFor(p.id)])))}</script>
<script type="module" src="/src/about.js"></script>
</head>
<body data-view="about">
<header class="tk-top">
  <p class="tk-title">${esc(about.title)}</p>
  <div class="tk-stage" data-tickets></div>
</header>
<div class="article">
  <nav class="rail" aria-label="${esc(about.onPage)}">
    <a class="back" href="/">${esc(about.back)}</a>
    <span class="lbl">${esc(about.onPage)}</span>
    <ol>${toc}</ol>
  </nav>
  <main class="prose">
    <h1>${esc(article.title)}</h1>
    ${blocks(article.intro)}
    ${sections}
  </main>
</div>
<section class="cta" aria-labelledby="cta-title">
  <div class="cta-copy"><div>
    <p class="cta-title" id="cta-title">${esc(cta.title)}</p>
    <p>${esc(cta.body)}</p>
  </div></div>
  <div class="tk-stage" data-tickets data-hint></div>
</section>
</body>
</html>`;
}
