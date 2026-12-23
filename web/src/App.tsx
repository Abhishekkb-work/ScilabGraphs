import { useEffect, useState } from 'react';
import { CREDIT, get, set, setPrefs, use, type Phone, type Side } from './store.ts';
import { reconnect, runFile, stop } from './link.ts';
import { Icon, IconButton, Tabs } from './ui.tsx';
import { Editor } from './Editor.tsx';
import { Console } from './Console.tsx';
import { Plot } from './Plot.tsx';
import { Vars } from './Vars.tsx';
import { Help } from './Help.tsx';
import { Xcos } from './Xcos.tsx';
import { Drawers } from './Drawers.tsx';
import { Palette } from './Palette.tsx';
import { SignIn } from './SignIn.tsx';
import { act, dark, goCode, goXcos, openPanel, shortcuts, show } from './actions.ts';
import { InstallCard } from './InstallCard.tsx';

export function App() {
  const conn = use(s => s.conn), view = use(s => s.view), phone = use(s => s.phone), side = use(s => s.side), prefs = use(s => s.prefs), palette = use(s => s.palette), toast = use(s => s.toast), figs = use(s => s.figs.length), vars = use(s => s.vars.length), strip = use(s => s.xcosConsole), level = use(s => s.level); const [seen, setSeen] = useState(view === 'xcos'), [, tick] = useState(0);
  useEffect(() => { addEventListener('keydown', shortcuts); const m = matchMedia('(prefers-color-scheme: dark)'), f = () => tick(n => n + 1); m.addEventListener('change', f); return () => { removeEventListener('keydown', shortcuts); m.removeEventListener('change', f); }; }, []);
  useEffect(() => { if (view === 'xcos') setSeen(true); }, [view]); useEffect(() => { if (conn === 'input' && view === 'xcos') set({ xcosConsole: true }); }, [conn]);
  useEffect(() => { const f = (e: Event) => openPanel((e as CustomEvent<string>).detail); addEventListener('open-panel', f); return () => removeEventListener('open-panel', f); }, []);
  const night = dark(); useEffect(() => { document.documentElement.dataset.theme = night ? 'dark' : 'light'; }, [night]);
  if (conn === 'signin') return <SignIn />;
  const running = conn === 'busy' || conn === 'input'; const go = (p: Phone) => set({ phone: p, view: p === 'xcos' ? 'xcos' : p === 'more' ? get().view : 'code', drawer: null }); const NAV: [Phone, string, string][] = [['code', 'Code', 'code'], ['console', 'Console', 'console'], ['plot', 'Results', 'plot'], ['xcos', 'Xcos', 'blocks'], ['more', 'More', 'more']];
  return <div className="app" data-view={view} data-phone={phone}><a className="skip" href="#cmd">Skip to console</a>
    <header className="top"><IconButton icon="menu" label="Files" keys="Ctrl+O" onClick={() => act('files')} /><h1><img src="/icon.svg" alt="" width={24} height={24} />ScilabGraphs</h1><nav className="views" aria-label="Workspace"><button aria-current={view === 'code'} onClick={goCode}>Code</button><button aria-current={view === 'xcos'} onClick={goXcos}>Xcos</button></nav><span className="grow" />
      {view === 'code' && (running ? <button className="stop" onClick={() => stop()}><Icon name="stop" size={14} /> Stop</button> : <button className="run" onClick={runFile} disabled={conn !== 'ready'} title="Run file (F5)"><Icon name="play" size={14} /> Run</button>)}
      <button className="cmdk" onClick={() => set({ palette: true })} title="Commands (Ctrl+K)"><Icon name="search" size={16} /><span>Commands</span><kbd aria-hidden="true">Ctrl K</kbd></button><button className="ib theme" key={String(night)} aria-label={night ? 'Switch to light' : 'Switch to dark'} title={night ? 'Switch to light' : 'Switch to dark'} onClick={() => act('theme')}><Icon name={night ? 'sun' : 'moon'} /></button><IconButton icon="box" label="Toolboxes" onClick={() => show('toolboxes')} /><IconButton icon="gear" label="Settings" keys="Ctrl+," onClick={() => show('settings')} /><IconButton icon="info" label="About and compatibility" onClick={() => show('about')} /></header>
    <main className="work"><div className="split" hidden={view !== 'code'} style={{ '--split': prefs.split + '%', '--row': prefs.row + '%' } as React.CSSProperties}><div className="left"><Editor /></div><Handle dir="x" value={prefs.split} on={v => setPrefs({ split: v })} label="Width of the editor" />
        <div className="right"><section className="side" aria-label="Results"><Tabs<Side> label="Results" value={side} onChange={v => set({ side: v })} items={[{ id: 'plot', text: 'Plot', count: figs }, { id: 'vars', text: 'Variables', count: vars }, { id: 'help', text: 'Help' }]} /><div className="panel" role="tabpanel" id={`panel-${side}`} aria-labelledby={`tab-${side}`}>{view !== 'code' ? null : side === 'plot' ? <Plot /> : side === 'vars' ? <Vars /> : <Help />}</div></section><Handle dir="y" value={prefs.row} on={v => setPrefs({ row: v })} label="Height of the results" />{view === 'code' && <Console />}</div></div>
      {seen && <div className="xwrap" hidden={view !== 'xcos'}><Xcos />{view === 'xcos' && <div className={strip ? 'strip open' : 'strip'}><button className="striphead" aria-expanded={strip} onClick={() => set({ xcosConsole: !strip })}><Icon name="console" size={16} /> Console</button>{strip && <Console />}</div>}</div>}
      <div className="morelist">{[['files', 'Files', 'files'], ['vars', 'Variables', 'vars'], ['help', 'Help', 'help'], ['history', 'Command history', 'history'], ['toolboxes', 'Toolboxes', 'box'], ['settings', 'Settings', 'gear'], ['device', 'Save to this device', 'device'], ['about', 'About and compatibility', 'info']].map(([id, t, i]) => <button key={id} onClick={() => act(id)}><Icon name={i} />{t}</button>)}<button onClick={() => set({ palette: true })}><Icon name="search" />All commands</button></div></main>
    <Status />{level > 0 && conn === 'ready' && <div className="paused" role="status">Scilab is paused at level {level}. <button className="link" onClick={() => act('resume')}>Resume</button><button className="link" onClick={() => act('abort')}>Leave</button></div>}
    <nav className="bottom" aria-label="Panels">{NAV.map(([id, t, i]) => <button key={id} aria-current={phone === id} onClick={() => go(id)}><Icon name={i} size={20} />{t}{id === 'console' && conn === 'input' && <span className="dot" role="img" aria-label="waiting for input" />}</button>)}</nav>
    <InstallCard /><Drawers />{palette && <Palette />}<div className="toasts" role="status" aria-live="polite">{toast && <div className={toast.bad ? 'toast bad' : 'toast'}><span>{toast.text}</span><IconButton icon="close" label="Dismiss" onClick={() => set({ toast: null })} /></div>}</div></div>;
}
const WORDS: Record<string, [string, string]> = { connecting: ['wait', 'Connecting'], starting: ['wait', 'Starting Scilab'], ready: ['ok', 'Ready'], busy: ['run', 'Running'], input: ['run', 'Waiting for your input'], offline: ['bad', 'Offline'], ended: ['bad', 'Session closed'] };
function Status() {
  const s = use(x => x.conn), why = use(x => x.why), mode = use(x => x.mode), pending = use(x => x.pending); const [c, t] = WORDS[s] ?? ['wait', '']; const off = s === 'offline' || s === 'ended';
  return <footer className="status"><span role="status" className={'state ' + c}><i aria-hidden="true" />{t}</span>{off && <><span className="why">{why}{s === 'offline' ? ' You can keep editing. Code runs again when it is back.' : ''}</span><button className="link" onClick={reconnect}>{s === 'ended' ? 'Start a new session' : 'Try now'}</button></>}{pending > 0 && <span>{pending} edit{pending === 1 ? '' : 's'} to upload</span>}<span className="grow" /><span className="credit">{CREDIT}</span><button className="engine" onClick={() => show('about')}>Scilab 2026.1.0 engine, runs on {mode === 'local' ? 'this computer' : 'the server'}</button></footer>;
}
function Handle({ dir, value, on, label }: { dir: 'x' | 'y'; value: number; on: (v: number) => void; label: string }) {
  const put = (v: number) => on(Math.round(Math.min(80, Math.max(20, v)))); const move = (e: React.PointerEvent<HTMLDivElement>) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = e.currentTarget.parentElement!.getBoundingClientRect(); put(dir === 'x' ? (e.clientX - r.left) / r.width * 100 : (e.clientY - r.top) / r.height * 100); };
  return <div className={'handle ' + dir} role="separator" tabIndex={0} aria-label={label} aria-orientation={dir === 'x' ? 'vertical' : 'horizontal'} aria-valuenow={value} aria-valuemin={20} aria-valuemax={80} onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={move} onDoubleClick={() => on(dir === 'x' ? 50 : 55)} onKeyDown={e => { const d = { ArrowLeft: -2, ArrowUp: -2, ArrowRight: 2, ArrowDown: 2 }[e.key]; if (d) { e.preventDefault(); put(value + d); } }} />;
}
