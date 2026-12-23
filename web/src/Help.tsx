import { useEffect, useRef, useState } from 'react';
import { get, set, use, toast } from './store.ts';
import { newDoc } from './link.ts';
import { Icon, IconButton } from './ui.tsx';

type Nav = [string, string, number, string]; type Hit = { id: string; title: string; purpose: string; section: string; bit?: string };
let nav: Promise<Nav[]> | null = null;
const loadNav = (): Promise<Nav[]> => (nav ??= fetch('/manual/nav.json').then(r => { if (!r.ok) throw 0; return r.json(); }).catch(() => { nav = null; return [] as Nav[]; }));
export async function openHelp(word: string) {
  set({ side: 'help', drawer: null, view: 'code', phone: get().phone === 'code' || get().phone === 'console' || get().phone === 'xcos' ? 'plot' : get().phone });
  const hit = (await loadNav()).find(n => n[1].toLowerCase() === word.toLowerCase() || n[0] === word); set(hit ? { helpPage: hit[0] } : { helpPage: null, helpQuery: word });
}
export function Help() {
  const page = use(s => s.helpPage), q = use(s => s.helpQuery); const [list, setList] = useState<Nav[]>([]); const [hits, setHits] = useState<Hit[] | null>(null); const [offline, setOffline] = useState(false);
  const [doc, setDoc] = useState<{ id: string; title: string; path: string[]; html: string } | null>(null); const [bad, setBad] = useState(''); const body = useRef<HTMLDivElement>(null); const trail = useRef<string[]>([]);
  useEffect(() => { loadNav().then(setList); }, []);
  useEffect(() => {
    if (!q.trim()) { setHits(null); return; } const stop = new AbortController();
    const t = setTimeout(async () => { try { const r = await fetch('/api/help?q=' + encodeURIComponent(q), { signal: stop.signal }); if (!r.ok) throw 0; setHits(await r.json()); setOffline(false); }
      catch { if (stop.signal.aborted) return; const w = q.toLowerCase(); setOffline(true); setHits((await loadNav()).filter(n => (n[1] + ' ' + n[3]).toLowerCase().includes(w)).slice(0, 40).map(n => ({ id: n[0], title: n[1], purpose: n[3], section: '' }))); } }, 150);
    return () => { clearTimeout(t); stop.abort(); };
  }, [q]);
  useEffect(() => { if (!page) { setDoc(null); return; } setBad(''); fetch(`/manual/p/${page}.json`).then(r => { if (!r.ok) throw 0; return r.json(); }).then(setDoc, () => { setDoc(null); setBad('This page is not stored on this device. Connect, then open it once to keep it for offline use.'); }); }, [page]);
  useEffect(() => {
    const b = body.current; if (!b || !doc) return; b.innerHTML = doc.html; b.scrollTop = 0; // The page text is cleaned when it is built, see inventory/build-help.ts.
    b.querySelectorAll('pre.example').forEach(p => { const code = p.textContent ?? ''; const x = document.createElement('button'); x.className = 'try'; x.textContent = 'Open in editor'; x.onclick = () => { newDoc(code, `${doc.id}-example.sce`); toast('Opened the example. Run it with F5.'); }; const w = document.createElement('div'); w.className = 'ex'; p.replaceWith(w); w.append(p, x); });
    b.querySelectorAll('pre,table').forEach(p => p.setAttribute('tabindex', '0'));
    b.querySelectorAll('a').forEach(a => { const h = a.getAttribute('href') ?? ''; if (h.startsWith('#help/')) a.onclick = e => { e.preventDefault(); go(h.slice(6)); }; else { a.target = '_blank'; a.rel = 'noreferrer'; } });
  }, [doc]);
  const go = (id: string) => { if (get().helpPage) trail.current.push(get().helpPage!); set({ helpPage: id }); };
  const back = () => set({ helpPage: trail.current.pop() ?? null });
  return <div className="help">
    <div className="search">{page ? <IconButton icon="back" label="Back" onClick={back} /> : <Icon name="search" />}<input type="search" aria-label="Search the Scilab 2026.1.0 manual" placeholder="Search the 2026.1.0 manual" value={q} onChange={e => set({ helpQuery: e.target.value, helpPage: null })} /></div>
    {bad && page ? <p className="empty">{bad}</p> : page && doc ? <><p className="path">{doc.path.join(' › ')}</p><div className="page" ref={body} tabIndex={0} aria-label={doc.title} role="region" /></> :
      hits ? <div className="hits">{offline && <p className="hint">Offline: searching titles and summaries only.</p>}{!hits.length && <p className="empty">Nothing in the manual matches “{q}”. Try a function name, such as linspace.</p>}{hits.map(h => <button key={h.id} onClick={() => go(h.id)}><b>{h.title}</b><span>{h.purpose || h.bit}</span><small>{h.section}</small></button>)}</div> :
      <div className="hits"><p className="hint">{list.length ? `${list.length.toLocaleString()} pages from the manual that ships with Scilab 2026.1.0.` : 'The manual is not available on this device yet.'}</p>{list.filter(n => n[2] === 0).map(n => <button key={n[0]} onClick={() => go(n[0])}><b>{n[1]}</b></button>)}</div>}
  </div>;
}
