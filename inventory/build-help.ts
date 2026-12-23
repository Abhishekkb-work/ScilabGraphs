// Turns the manual shipped inside Scilab 2026.1.0 into safe pages, a search database and a list of examples.
// Usage: node inventory/build-help.ts <unpacked manual> <unpacked images> <output folder>
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import sanitize, { type Tag } from "sanitize-html";

const [src, img, out] = process.argv.slice(2);
rmSync(out, { recursive: true, force: true }); mkdirSync(out + '/p', { recursive: true });
cpSync(img, out + '/img', { recursive: true });

export interface Entry { id: string; title: string; path: string[]; leaf: boolean }
const toc: Entry[] = []; const stack: string[] = [];
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
for (const m of readFileSync(src + '/jhelptoc.xml', 'utf8').matchAll(/<tocitem target="([^"]*)" text="([^"]*)"(\/?)>|<\/tocitem>/g)) {
  if (m[0] === '</tocitem>') { stack.pop(); continue; }
  const title = decode(m[2]);
  if (m[1] !== 'index') toc.push({ id: m[1], title, path: stack.slice(1), leaf: !!m[3] });
  if (!m[3]) stack.push(title);
}

const db = new DatabaseSync(out + '/help.db');
db.exec(`CREATE TABLE pages(id TEXT PRIMARY KEY, title TEXT, purpose TEXT, section TEXT);
  CREATE VIRTUAL TABLE f USING fts5(title, purpose, syntax, body, tokenize="unicode61 tokenchars '_%'");BEGIN`);
const addPage = db.prepare('INSERT INTO pages VALUES(?,?,?,?)'), addText = db.prepare('INSERT INTO f(rowid,title,purpose,syntax,body) VALUES(?,?,?,?,?)');
const plain = (h: string) => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const examples: { page: string; section: string; n: number; code: string }[] = [];
const seen = new Set<string>(); const known = new Set(toc.map(t => t.id)); const nav: any[] = []; let missing = 0;

for (const t of toc) {
  const file = `${src}/${t.id}.html`; if (!existsSync(file)) { missing++; continue; }
  if (seen.has(t.id)) continue; seen.add(t.id);
  let h = readFileSync(file, 'utf8');
  h = h.slice(h.indexOf('<br /><br />') + 12); const end = h.lastIndexOf('<div class="manualnavbar">'); if (end > 0) h = h.slice(0, end);
  h = h.replace(/<table class="[^"]*revhistory|$^/g, s => s);
  const purpose = plain(/<p class="refpurpose">([\s\S]*?)<\/p>/.exec(h)?.[1] ?? '');
  const syntax = plain(/<div class="refsynopsisdiv">([\s\S]*?)<\/div>\s*<\/div>/.exec(h)?.[1] ?? '');
  let n = 0;
  h = h.replace(/<div class="programlisting"[^>]*><table[^>]*><tr><td[^>]*><pre class="(\w+)">([\s\S]*?)<\/pre><\/td>[\s\S]*?<\/table><\/div>/g, (_, kind, code) => {
    const text = decode(code.replace(/<[^>]+>/g, ''));
    if (kind === 'scilabcode') examples.push({ page: t.id, section: t.path[0] ?? t.title, n: n++, code: text });
    return `<pre class="${kind === 'scilabcode' ? 'example' : 'listing'}">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
  });
  const html = sanitize(h, {
    allowedTags: ['h1', 'h2', 'h3', 'h4', 'h5', 'p', 'div', 'span', 'dl', 'dt', 'dd', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'caption', 'pre', 'code', 'em', 'i', 'b', 'strong', 'u', 'sub', 'sup', 'br', 'hr', 'a', 'img', 'tt', 'blockquote'],
    allowedAttributes: { a: ['href'], img: ['src', 'alt'], '*': ['class', 'colspan', 'rowspan'] }, allowedSchemes: ['https', 'http'],
    transformTags: {
      a: (tag, at): Tag => {
        const m = /^([\w-]+)\.html(#.*)?$/.exec(at.href ?? '');
        if (m && (known.has(m[1]) || existsSync(`${src}/${m[1]}.html`))) return { tagName: 'a', attribs: { href: '#help/' + m[1] } };
        return /^https?:/.test(at.href ?? '') ? { tagName: 'a', attribs: { href: at.href } } : { tagName: 'span', attribs: {} };
      },
      img: (tag, at): Tag => { const f = (at.src ?? '').replace(/^jarsci:(\.\/)?/, ''); return existsSync(`${img}/${f}`) ? { tagName: 'img', attribs: { src: `/manual/img/${f}`, alt: at.alt ?? `Figure from the ${t.title} page` } } : { tagName: 'span', attribs: {} }; },
    },
  });
  writeFileSync(`${out}/p/${t.id}.json`, JSON.stringify({ id: t.id, title: t.title, purpose, path: t.path, html }));
  const { lastInsertRowid } = addPage.run(t.id, t.title, purpose, t.path.join(' > ')); addText.run(lastInsertRowid, t.title, purpose, syntax, plain(h));
  nav.push([t.id, t.title, t.path.length, purpose.slice(0, 90)]);
}
db.exec('COMMIT'); db.close();
writeFileSync(out + '/nav.json', JSON.stringify(nav));
writeFileSync(out + '/examples.json', JSON.stringify(examples));
writeFileSync(out + '/toc.json', JSON.stringify(toc));
console.log(JSON.stringify({ entries: toc.length, pages: seen.size, missing, sections: new Set(toc.map(t => t.path[0]).filter(Boolean)).size, examples: examples.length, pagesWithExamples: new Set(examples.map(e => e.page)).size }));
