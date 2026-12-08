// GET /about: the thesis article (docs/blog/post.md), server-rendered in the design system's Article pattern.
import post from '../../../docs/blog/post.md?raw';
import { parseArticle, type Block } from './article';
import type { Copy } from './copy';
import { favicon } from './shell';

const article = parseArticle(post);

// Empty placeholder slots for the visualisations, one list per section; the intro takes the first entry.
const SLOTS = [
  ['hierarchy', 'intro-cost'],
  ['bacon-table', 'falsify'],
  ['prune'],
  ['five-choices', 'spec-evolves'],
  ['vertical-slice'],
  ['results-sheet'],
  ['recursion', 'verification'],
  ['cta'],
];
const slots = (i: number) => (SLOTS[i] ?? []).map((id) => `<figure class="viz" data-viz="${id}"></figure>`).join('');
const blocks = (bs: Block[]) => bs.map((b) => (b.kind === 'ul' ? `<ul>${b.html}</ul>` : `<p>${b.html}</p>`)).join('\n');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function aboutPage(copy: Copy, product: string): string {
  const { about } = copy;
  const toc = article.sections.map((s) => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join('');
  const sections = article.sections
    .map((s, i) => `<section id="${s.id}"><h2>${esc(s.title)}</h2>\n${blocks(s.blocks)}\n${slots(i + 1)}</section>`)
    .join('\n');
  return `<!doctype html>
<html lang="en" data-scheme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(article.title)} · ${esc(product)}</title>
<link rel="icon" href="${favicon}">
<link rel="stylesheet" href="/src/style.css">
</head>
<body data-view="about">
<div class="article">
  <nav class="rail" aria-label="${esc(about.onPage)}">
    <a class="back" href="/">${esc(about.back)}</a>
    <span class="lbl">${esc(about.onPage)}</span>
    <ol>${toc}</ol>
  </nav>
  <main class="prose">
    <h1>${esc(article.title)}</h1>
    <p class="lead">${article.lead}</p>
    ${blocks(article.intro)}
    ${slots(0)}
    ${sections}
  </main>
</div>
</body>
</html>`;
}
