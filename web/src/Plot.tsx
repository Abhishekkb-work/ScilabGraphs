import { useEffect, useMemo, useRef, useState } from 'react';
import { set, use, toast } from './store.ts';
import { ask, fromBase64, give, runCode } from './link.ts';
import { IconButton } from './ui.tsx';
import { draw, parse, needsEngine, nearest, spotAt, scale, type Figure, type Look, type Spot } from './draw.ts';

const TYPE: Record<string, string> = { png: 'image/png', svg: 'image/svg+xml', pdf: 'application/pdf' };
export async function exportPlot(fid: number, format: 'png' | 'svg' | 'pdf') { const r = await ask('figimg', { fid, format }); if (!r.ok) return toast(r.error!, true); give(fromBase64(r.base64), `figure-${fid}.${format}`, TYPE[format]); }

export function Plot() {
  const fig = use(s => s.fig), figs = use(s => s.figs), tick = use(s => s.figTick), conn = use(s => s.conn);
  const [data, setData] = useState<Figure | null>(null); const [why, setWhy] = useState(''); const [img, setImg] = useState(''); const [still, setStill] = useState(false); const [looks, setLooks] = useState<Look[]>([]); const last = useRef('');
  useEffect(() => {
    let off = false; if (fig === null) { setData(null); setImg(''); last.current = ''; return; }
    (async () => {
      const r = await ask('fig', { fid: fig }); if (off || (!r.ok && r.error === 'Not connected to the engine.')) return; let f: Figure | null = null, w = r.ok ? r.why : 'This figure';
      if (r.ok && r.exact) { f = parse(r); if (needsEngine(f)) { f = null; w = 'Typeset text or axis position'; } }
      const sig = fig + JSON.stringify(r); if (sig !== last.current) { last.current = sig; setLooks([]); } setData(f); setWhy(w);
      if (!f || still) { const i = await ask('figimg', { fid: fig, format: 'svg' }); if (off) return; if (i.ok) setImg(u => { URL.revokeObjectURL(u); return URL.createObjectURL(new Blob([fromBase64(i.base64)], { type: TYPE.svg })); }); else { setImg(''); toast(i.error!, true); } }
    })(); return () => { off = true; };
  }, [fig, tick, still]);
  if (fig === null) return <div className="empty big"><p>No plot yet.</p><p>Try <button className="link" onClick={() => runCode('x = linspace(0, 10, 200);\nplot(x, sin(x));')}>plotting a sine wave</button>, or run your own plot command.</p></div>;
  const live = data && !still;
  return <div className="plot"><div className="bar">
    <select aria-label="Figure" value={fig} onChange={e => set({ fig: +e.target.value })}>{figs.map(f => <option key={f.id} value={f.id}>{f.name.replace('Graphic window number', 'Figure')}</option>)}</select>
    {live && <><IconButton icon="plus" label="Zoom in" onClick={() => dispatchEvent(new CustomEvent('plot-zoom', { detail: .7 }))} /><IconButton icon="minus" label="Zoom out" onClick={() => dispatchEvent(new CustomEvent('plot-zoom', { detail: 1 / .7 }))} /><IconButton icon="fit" label="Reset view" onClick={() => setLooks([])} /></>}
    <span className="grow" />{data && <button aria-pressed={still} onClick={() => setStill(!still)} title="Show the picture Scilab draws">Scilab image</button>}
    <select aria-label="Export plot" value="" onChange={e => exportPlot(fig, e.target.value as 'png')}><option value="" disabled>Export</option><option value="png">PNG</option><option value="svg">SVG</option><option value="pdf">PDF</option></select>
    <IconButton icon="trash" label="Close figure" disabled={conn !== 'ready'} onClick={() => runCode(`close(${fig})`)} /></div>
    {live ? <Canvas f={data} looks={looks} setLooks={setLooks} /> : img ? <div className="still"><img src={img} alt={`Figure ${fig}, drawn by Scilab`} /></div> : <p className="empty">Drawing the figure.</p>}
    {!data && img ? <p className="hint pad">Drawn by Scilab. {why} cannot be explored here yet, so this is a fixed picture.</p> : null}</div>;
}
function Canvas({ f, looks, setLooks }: { f: Figure; looks: Look[]; setLooks: (l: Look[]) => void }) {
  const c = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null); const [dim, setDim] = useState([0, 0]); const [spot, setSpot] = useState<Spot | null>(null); const now = useRef({ looks, dim, f }); now.current = { looks, dim, f };
  useEffect(() => { const o = new ResizeObserver(e => setDim([Math.floor(e[0].contentRect.width), Math.floor(e[0].contentRect.height)])); o.observe(box.current!); return () => o.disconnect(); }, []);
  useEffect(() => { const k = devicePixelRatio || 1, el = c.current!; if (!dim[0] || !dim[1]) return; el.width = dim[0] * k; el.height = dim[1] * k; const g = el.getContext('2d')!; g.scale(k, k); draw(g, f, dim[0], dim[1], looks); }, [f, dim, looks]);
  useEffect(() => { setSpot(s => (s ? spotAt(f, dim[0], dim[1], looks, s.axes, s.item, s.index) : null)); }, [f, dim, looks]);
  const three = (n: number) => { const a = f.axes[n]; return a && (a.view === '3d' || a.items.some(i => i.kind === 'surf')); };
  const which = (x: number, y: number) => { const n = f.axes.findIndex(a => { const [bx, by, bw, bh] = a.bounds; return x >= bx * dim[0] && x <= (bx + bw) * dim[0] && y >= by * dim[1] && y <= (by + bh) * dim[1]; }); return Math.max(n, 0); };
  const put = (n: number, l: Look) => { const o = [...now.current.looks]; o[n] = l; now.current.looks = o; setLooks(o); };
  const zoom = (n: number, k: number, x?: number, y?: number) => { const { f, dim, looks } = now.current; if (!f.axes[n] || three(n)) return; const s = scale(f.axes[n], dim[0], dim[1], looks[n]); const X = x ?? s.r.x + s.r.w / 2, Y = y ?? s.r.y + s.r.h / 2; const cut = (p: number, a: number, b: number, i: number) => [s.back(p + (a - p) * k, i), s.back(p + (b - p) * k, i)].sort((p, q) => p - q); const z = [cut(X, s.r.x, s.r.x + s.r.w, 0), cut(Y, s.r.y, s.r.y + s.r.h, 1)]; if (z.every(l => l[1] - l[0] > Math.abs(l[0]) * 1e-12 + 1e-300)) put(n, { zoom: z }); };
  const pan = (n: number, dx: number, dy: number) => { const { f, dim, looks } = now.current; if (three(n)) { const [al, th] = looks[n]?.angles ?? f.axes[n].angles; return put(n, { angles: [Math.max(0, Math.min(180, al - dy * .5)), th - dx * .5] }); } const s = scale(f.axes[n], dim[0], dim[1], looks[n]); put(n, { zoom: [[s.back(s.r.x - dx, 0), s.back(s.r.x + s.r.w - dx, 0)], [s.back(s.r.y - dy, 1), s.back(s.r.y + s.r.h - dy, 1)]].map(l => l.sort((a, b) => a - b)) }); };
  useEffect(() => { const h = (e: Event) => now.current.f.axes.forEach((_, n) => zoom(n, (e as CustomEvent).detail)); addEventListener('plot-zoom', h); const el = c.current!; const w = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; zoom(which(x, y), Math.exp(e.deltaY * .0015), x, y); }; el.addEventListener('wheel', w, { passive: false }); return () => { removeEventListener('plot-zoom', h); el.removeEventListener('wheel', w); }; }, [f, dim]);
  const pts = useRef(new Map<number, [number, number]>()), axes = useRef(0), gap = useRef(0), moved = useRef(false);
  const at = (e: React.PointerEvent): [number, number] => { const r = c.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e: React.PointerEvent) => { const p = at(e); c.current!.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, p); moved.current = false; axes.current = which(...p); const v = [...pts.current.values()]; if (v.length === 2) gap.current = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]); };
  const move = (e: React.PointerEvent) => { const p = at(e), old = pts.current.get(e.pointerId); if (!old) { if (e.pointerType === 'mouse') setSpot(nearest(f, dim[0], dim[1], looks, ...p)); return; } if (Math.hypot(p[0] - old[0], p[1] - old[1]) > 2) moved.current = true; else return; pts.current.set(e.pointerId, p); const v = [...pts.current.values()]; if (v.length === 2) { const d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]); zoom(axes.current, gap.current / Math.max(d, 1), (v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2); gap.current = d; } else pan(axes.current, p[0] - old[0], p[1] - old[1]); };
  const up = (e: React.PointerEvent) => { if (!moved.current) setSpot(nearest(f, dim[0], dim[1], looks, ...at(e), 44)); pts.current.delete(e.pointerId); };
  const key = (e: React.KeyboardEvent) => {
    const n = spot?.axes ?? 0, st = 24; const dir: Record<string, [number, number]> = { ArrowLeft: [st, 0], ArrowRight: [-st, 0], ArrowUp: [0, st], ArrowDown: [0, -st] };
    if (e.shiftKey && dir[e.key]) pan(n, ...dir[e.key]); else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const it = f.axes[n]?.items[spot?.item ?? 0]; if (!it) return; const len = it.kind === 'surf' ? it.z.length : it.x.length; const k = spot ? (spot.index + (e.key === 'ArrowRight' ? 1 : -1) + len) % len : 0; setSpot(spotAt(f, dim[0], dim[1], looks, n, spot?.item ?? 0, k)); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const all = f.axes.flatMap((a, i) => a.items.map((_, j) => [i, j])); if (!all.length) return; const i = spot ? all.findIndex(([a, b]) => a === spot.axes && b === spot.item) : -1, t = all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]; setSpot(spotAt(f, dim[0], dim[1], looks, t[0], t[1], 0)); }
    else if (e.key === '+' || e.key === '=') zoom(n, .7); else if (e.key === '-') zoom(n, 1 / .7); else if (e.key === '0') setLooks([]); else if (e.key === 'Escape') setSpot(null); else return; e.preventDefault();
  };
  const about = useMemo(() => { const lines = f.axes.reduce((s, a) => s + a.items.filter(i => i.kind === 'line').length, 0), surf = f.axes.reduce((s, a) => s + a.items.filter(i => i.kind === 'surf').length, 0); return `Plot${f.axes[0]?.title ? ` titled ${f.axes[0].title}` : ''} with ${lines} line${lines === 1 ? '' : 's'}${surf ? ` and ${surf} surface${surf === 1 ? '' : 's'}` : ''}. Left and right arrows read points, up and down change line, Shift with arrows moves the view, plus and minus zoom, 0 resets.`; }, [f]);
  return <div className="canvas" ref={box}><canvas ref={c} tabIndex={0} role="application" aria-label={about} style={{ width: dim[0], height: dim[1] }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={e => pts.current.delete(e.pointerId)} onPointerLeave={() => { if (!pts.current.size) setSpot(null); }} onDoubleClick={() => setLooks([])} onKeyDown={key} />
    {spot && <><i className="spot" style={{ left: spot.px, top: spot.py }} /><output className="tip" aria-live="polite" style={{ left: Math.min(Math.max(spot.px, 80), dim[0] - 80), top: spot.py < 50 ? spot.py + 14 : spot.py - 38 }}>{spot.text}</output></>}</div>;
}
