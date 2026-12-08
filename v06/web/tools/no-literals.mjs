// Fails when src/*.js or server/shell.ts holds a user-facing English literal. Chrome copy lives in server/copy.ts and domain text
// comes from the replay, so the allowlist is empty. The files are parsed (a small lexer, so comments and regexes are not literals).
// A template with ${...} is joined with a placeholder and read as HTML. Flagged, when two or more letters in a row appear:
//   text   text between tags
//   attr   title / aria-label / placeholder / alt / data-label attribute values
//   phrase a plain string of two or more plain words ('failed to load'); class lists have hyphens or digits and pass
//   assign a literal on the right of textContent / title / placeholder / setAttribute('title' | 'aria-label', ...)
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = [...readdirSync(join(root, 'src')).filter((f) => f.endsWith('.js')).map((f) => join('src', f)), join('server', 'shell.ts')];
const ALLOW = []; // zero
const PH = '\u0001';
const letters = (t) => /[A-Za-z]{2,}/.test(t.replace(/&#?\w+;/g, ''));
const bad = [];

function html(text, report) {
  const attrs = /\b(?:title|aria-label|placeholder|alt|data-label)="([^"]*)"/g;
  for (const m of text.matchAll(attrs)) if (letters(m[1])) report('attr', m[1]);
  const outside = text.replace(/<[^<>]*>/g, ' ').replace(/^[^<]*?"?>/, (s) => (s.includes('"') || s.includes('=') ? ' ' : s)); // a leading tail like `">text`
  if (letters(outside.replaceAll(PH, ' '))) report('text', outside.trim());
}

/** Every string and template literal of `src` (outer first), as { start, text }; a template's ${...} becomes PH and is lexed in place. */
function literals(src) {
  const out = [];
  const REGEX_AFTER = /(?:^|[(,=:[!&|?{};]|\breturn|=>)\s*$/;
  function code(i, stopAtBrace) {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 2; continue; }
      if (c === '/' && REGEX_AFTER.test(src.slice(Math.max(0, i - 12), i))) {
        for (i++; i < src.length && src[i] !== '/' && src[i] !== '\n'; i++) { if (src[i] === '\\') i++; else if (src[i] === '[') while (src[++i] !== ']') if (src[i] === '\\') i++; }
        i++; continue;
      }
      if (c === "'" || c === '"') {
        const start = i; let t = '';
        for (i++; src[i] !== c; i++) { if (src[i] === '\\') i++; t += src[i]; }
        out.push({ start, text: t }); i++; continue;
      }
      if (c === '`') { i = template(i); continue; }
      if (stopAtBrace) { if (c === '{') depth++; if (c === '}') { if (depth === 0) return i + 1; depth--; } }
      i++;
    }
    return i;
  }
  function template(i) {
    const start = i; let t = '';
    const slot = out.length; out.push(null);
    for (i++; src[i] !== '`'; ) {
      if (src[i] === '\\') { t += src[i + 1]; i += 2; }
      else if (src[i] === '$' && src[i + 1] === '{') { t += PH; i = code(i + 2, true); }
      else t += src[i++];
    }
    out[slot] = { start, text: t };
    return i + 1;
  }
  code(0, false);
  return out;
}

for (const f of files) {
  const src = readFileSync(join(root, f), 'utf8');
  for (const { start, text: t } of literals(src)) {
    const line = src.slice(0, start).split('\n').length;
    const before = src.slice(src.lastIndexOf('\n', start) + 1, start);
    const report = (rule, s) => { if (!ALLOW.includes(s)) bad.push(`${f}:${line} [${rule}] ${s.trim().slice(0, 80)}`); };
    if (/<[a-zA-Z/]/.test(t) || /^[^<]*">/.test(t)) html(t, report);
    else if (/(?:textContent|\.title|placeholder)\s*=[^;]*$/.test(before) || /setAttribute\(\s*['"](?:title|aria-label)['"]\s*,[^;]*$/.test(before)) { if (letters(t)) report('assign', t); }
    else if (/^\S+(?: \S+)+$/.test(t.replaceAll(PH, '')) && t.split(' ').every((w) => /^[A-Za-z][a-z']*[.,:…]?$/.test(w))) report('phrase', t);
  }
}
if (bad.length) { console.error(`no-literals: ${bad.length} user-facing literal(s)\n${bad.join('\n')}`); process.exit(1); }
console.log(`no-literals: ok (${files.length} files, allowlist 0)`);
