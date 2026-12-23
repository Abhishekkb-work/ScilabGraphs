import { useEffect, useRef, useState } from 'react';
import { use } from './store.ts';
import { dark } from './actions.ts';
import { added, install, later, useInstall } from './install.ts';
import { Icon, IconButton } from './ui.tsx';

const N = 26, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A small rippling surface, drawn like one of the app's own 3D plots. */
function draw(c: HTMLCanvasElement, t: number, night: boolean) {
  const g = c.getContext('2d')!, d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w) return;
  if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const a = t * .35 + .7, ca = Math.cos(a), sa = Math.sin(a), s = Math.min(w / 2.9, h / 1.75); const P: [number, number, number, number][] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = i / N * 2 - 1, y = j / N * 2 - 1, r = Math.hypot(x, y) * 9 + 1e-6, z = Math.sin(r - t * 2.2) / (1 + r * .32) * .5; const u = x * ca - y * sa, v = x * sa + y * ca, k = 1 / (1 + v * .16);
    P.push([w / 2 + u * s * k, h * .52 + (v * .46 - z * .8) * s * k, v, z]);
  }
  const Q: [number, number][] = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const n = i * (N + 1) + j; Q.push([n, P[n][2] + P[n + N + 2][2]]); } Q.sort((p, q) => p[1] - q[1]);
  g.lineWidth = .6; g.lineJoin = 'round';
  for (const [n] of Q) {
    const q = [P[n], P[n + 1], P[n + N + 2], P[n + N + 1]], m = Math.max(0, Math.min(1, (q[0][3] + q[2][3]) / 2 * 1.5 + .5)); g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
    g.fillStyle = `hsl(${222 - m * 178} ${62 + m * 24}% ${(night ? 34 : 40) + m * 24}%)`; g.fill(); g.strokeStyle = night ? '#0d162699' : '#ffffff66'; g.stroke();
  }
}
export function InstallCard() {
  const way = useInstall(), started = use(s => s.conn === 'ready' || s.conn === 'busy' || s.conn === 'offline'), busy = use(s => s.drawer !== null || s.palette), night = dark();
  const [on, setOn] = useState(false), [out, setOut] = useState(false); const card = useRef<HTMLElement>(null), pic = useRef<HTMLCanvasElement>(null);
  // It waits until the engine is up, so it never competes with starting the app.
  useEffect(() => { if (!way || !started) { setOn(false); return; } const t = setTimeout(() => setOn(true), 1800); return () => clearTimeout(t); }, [way, started]);
  const live = on && !!way && !busy;
  useEffect(() => {
    const c = pic.current; if (!live || !c) return; const t0 = performance.now(); if (calm()) { draw(c, 1.2, night); return; } let f = 0;
    const step = (t: number) => { if (!document.hidden) draw(c, (t - t0) / 1000, night); f = requestAnimationFrame(step); }; f = requestAnimationFrame(step); return () => cancelAnimationFrame(f);
  }, [live, night]);
  if (!live) return null;
  const leave = (then: () => void) => { if (calm()) return then(); setOut(true); setTimeout(() => { setOut(false); then(); }, 260); };
  const tilt = (e: React.PointerEvent) => { if (e.pointerType !== 'mouse' || calm()) return; const r = card.current!.getBoundingClientRect(); card.current!.style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5) * 14 + 'deg'); card.current!.style.setProperty('--rx', (.5 - (e.clientY - r.top) / r.height) * 12 + 'deg'); };
  const flat = () => { card.current!.style.setProperty('--ry', '0deg'); card.current!.style.setProperty('--rx', '0deg'); };
  return <div className={out ? 'install out' : 'install'}><section className="icard" ref={card} role="dialog" aria-labelledby="ih" aria-describedby="ip" onPointerMove={tilt} onPointerLeave={flat} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); leave(later); } }}>
    <canvas ref={pic} aria-hidden="true" /><IconButton icon="close" label="Close, do not install" onClick={() => leave(later)} />
    <div className="itext"><h2 id="ih">Install ScilabGraphs</h2>
      {way === 'ask' ? <><p id="ip">Give it its own window and icon on this device. It opens faster and keeps your files at hand offline.</p><button className="primary" onClick={install}><Icon name="device" size={16} /> Install app</button></>
        : <><p id="ip">{way === 'ios' ? <>Tap <b>Share</b> <Icon name="up" size={15} /> in your browser, then <b>Add to Home Screen</b>.</> : <>In Safari, open the <b>File</b> menu and choose <b>Add to Dock</b>.</>}</p><button className="primary" onClick={() => leave(added)}>I have added it</button></>}</div>
  </section></div>;
}
