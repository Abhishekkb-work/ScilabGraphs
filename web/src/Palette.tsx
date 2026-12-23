import { useMemo, useRef, useState } from 'react';
import { get, set, use } from './store.ts';
import { openFile } from './link.ts';
import { Dialog } from './ui.tsx';
import { ACTIONS } from './actions.ts';
export function Palette() {
  const s = use(x => x); const [q, setQ] = useState(''), [at, setAt] = useState(0); const list = useRef<HTMLDivElement>(null); const close = () => set({ palette: false });
  const items = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), hit = (t: string) => words.every(w => t.toLowerCase().includes(w));
    const a = ACTIONS.filter(x => hit(`${x.group} ${x.text}`)).map(x => ({ id: 'a-' + x.id, text: x.text, note: x.keys ?? '', off: !!x.when && !x.when(get()), go: x.run }));
    const f = words.length ? s.files.filter(x => !x.dir && hit('open ' + x.path)).slice(0, 8).map(x => ({ id: 'f-' + x.path, text: `Open ${x.path}`, note: 'File', off: false, go: () => openFile(x.path) })) : []; return [...a.filter(x => !x.off), ...f, ...a.filter(x => x.off)];
  }, [q, s.files, s.conn, s.view, s.level, s.fig]);
  const pick = (i: number) => { const x = items[i]; if (!x || x.off) return; close(); setTimeout(x.go, 0); };
  const move = (d: number) => { const n = Math.max(0, Math.min(items.length - 1, at + d)); setAt(n); list.current?.children[n]?.scrollIntoView({ block: 'nearest' }); };
  return <Dialog title="Commands" onClose={close}><input autoFocus role="combobox" aria-expanded="true" aria-controls="cmds" aria-activedescendant={items[at]?.id} aria-label="Find a command or file" placeholder="Find a command or file" value={q} onChange={e => { setQ(e.target.value); setAt(0); }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } else if (e.key === 'Enter') { e.preventDefault(); pick(at); } }} />
    <div id="cmds" role="listbox" aria-label="Commands" className="cmds" ref={list}>{items.map((x, i) => <div key={x.id} id={x.id} role="option" aria-selected={i === at} aria-disabled={x.off} onMouseMove={() => setAt(i)} onClick={() => pick(i)}><span>{x.text}</span><small>{x.off ? 'Not available now' : x.note}</small></div>)}{!items.length && <p className="empty">No command or file matches “{q}”.</p>}</div></Dialog>;
}
