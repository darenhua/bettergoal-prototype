// A tiny markdown reader for the thesis article: h1, an italic lead, h2 sections, paragraphs and bullet lists, with `code`,
// **bold** and *italic* inline. The article text is the only content; this file adds no words.
export type Block = { kind: 'p' | 'ul'; html: string };
export type Section = { id: string; title: string; blocks: Block[] };
export type Article = { title: string; lead: string; intro: Block[]; sections: Section[] };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function inline(src: string): string {
  return src.split(/(`[^`]+`)/).map((part) => {
    if (part.startsWith('`') && part.length > 1) return `<code>${esc(part.slice(1, -1))}</code>`;
    return esc(part).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
  }).join('');
}

const plain = (src: string) => src.replace(/[`*]/g, '');
const slug = (s: string) => plain(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function parseArticle(md: string): Article {
  const article: Article = { title: '', lead: '', intro: [], sections: [] };
  let blocks = article.intro;
  let para: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', html: inline(para.join(' ')) });
    if (list.length) blocks.push({ kind: 'ul', html: list.map((li) => `<li>${inline(li)}</li>`).join('') });
    para = []; list = [];
  };
  for (const line of md.split('\n')) {
    const text = line.trim();
    if (text.startsWith('## ')) {
      flush();
      const title = text.slice(3);
      const section: Section = { id: slug(title), title: plain(title), blocks: [] };
      article.sections.push(section);
      blocks = section.blocks;
    } else if (text.startsWith('# ')) {
      flush();
      article.title = plain(text.slice(2));
    } else if (/^[-*] /.test(text)) {
      if (para.length) flush();
      list.push(text.slice(2));
    } else if (text === '') {
      flush();
    } else if (!article.lead && article.title && /^\*[^*]+\*$/.test(text)) {
      article.lead = inline(text.slice(1, -1));
    } else {
      if (list.length) flush();
      para.push(text);
    }
  }
  flush();
  return article;
}
