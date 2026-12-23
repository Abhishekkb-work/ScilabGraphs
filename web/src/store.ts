import { useSyncExternalStore } from 'react';
import { saved } from './saved.ts';

export const CREDIT = 'This web is developed by Abhishek Bagewadi';
export type Conn = 'signin' | 'connecting' | 'starting' | 'ready' | 'busy' | 'input' | 'offline' | 'ended';
export interface Line { kind: 'in' | 'out' | 'err' | 'note'; text: string; level?: number }
export interface FileInfo { path: string; dir: boolean; size?: number; time?: number }
export interface Doc { key: number; path: string | null; name: string; text: string; saved: string; ver: string | null }
export interface VarInfo { name: string; type: string; size: number[]; complex: boolean; preview: string }
export type Side = 'plot' | 'vars' | 'help';
export type Drawer = null | 'files' | 'settings' | 'toolboxes' | 'about' | 'history';
export type Phone = 'code' | 'console' | 'plot' | 'xcos' | 'more';

/** Settings kept by this app only. Scilab's own settings live in Scilab's settings folder. */
export interface Prefs { theme: 'system' | 'light' | 'dark'; editorSize: number; consoleSize: number; wrap: boolean; tab: number; split: number; row: number; complete: boolean; restore: boolean; finalNewline: boolean; recentMax: number; mirror: boolean; xcosFormat: 'ssp' | 'zcos';
  format: 'v' | 'e' | 'eng'; digits: number; ieee: 0 | 1 | 2; funcprot: 0 | 1 | 2; width: number }
export const DEFAULTS: Prefs = { theme: 'system', editorSize: 14, consoleSize: 14, wrap: false, tab: 4, split: 50, row: 55, complete: true, restore: true, finalNewline: true, recentMax: 10, mirror: false, xcosFormat: 'ssp', format: 'v', digits: 10, ieee: 0, funcprot: 1, width: 100 };

function load<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? { ...d, ...JSON.parse(v) } : d; } catch { return d; } }
function loadList(k: string): string[] { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } }

export interface State {
  conn: Conn; why: string; mode: 'local' | 'accounts'; signup: boolean; user: string; version: string; level: number; ask: string; stuck: boolean;
  lines: Line[]; files: FileInfo[]; used: number; total: number; docs: Doc[]; active: number;
  vars: VarInfo[]; figs: { id: number; name: string }[]; fig: number | null; figTick: number; side: Side; drawer: Drawer; phone: Phone; view: 'code' | 'xcos';
  helpPage: string | null; helpQuery: string; palette: boolean; toast: { text: string; bad: boolean } | null; prefs: Prefs; recent: string[]; history: string[]; openVar: string | null; xcosFile: string | null; pending: number; xcosConsole: boolean;
}
let state: State = {
  conn: 'connecting', why: '', mode: 'local', signup: false, user: '', version: '', level: 0, ask: '', stuck: false, lines: [], files: [], used: 0, total: 0,
  docs: [{ key: 1, path: null, name: 'untitled.sce', text: '', saved: '', ver: null }], active: 1, vars: [], figs: [], fig: null, figTick: 0, side: 'plot', drawer: null, phone: 'code', view: 'code',
  helpPage: null, helpQuery: '', palette: false, toast: null, prefs: load('prefs', DEFAULTS), recent: loadList('recent'), history: loadList('history'), openVar: null, xcosFile: null, pending: 0, xcosConsole: false,
};
const subs = new Set<() => void>();
export const get = () => state;
export function set(p: Partial<State> | ((s: State) => Partial<State>)) { state = { ...state, ...(typeof p === 'function' ? p(state) : p) }; subs.forEach(f => f()); }
export function use<T>(pick: (s: State) => T): T { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => pick(state)); }

let toastTimer = 0;
export function toast(text: string, bad = false) { clearTimeout(toastTimer); set({ toast: { text, bad } }); toastTimer = window.setTimeout(() => set({ toast: null }), bad ? 9000 : 4000); }
export function setPrefs(p: Partial<Prefs>) { const prefs = { ...state.prefs, ...p }; localStorage.setItem('prefs', JSON.stringify(prefs)); set({ prefs }); }
export function addHistory(code: string) { const h = state.history.filter(x => x !== code); h.push(code); const history = h.slice(-500); localStorage.setItem('history', JSON.stringify(history)); set({ history }); }
export function clearHistory() { localStorage.removeItem('history'); set({ history: [] }); }
export function addRecent(p: string) { const recent = [p, ...state.recent.filter(x => x !== p)].slice(0, 30); localStorage.setItem('recent', JSON.stringify(recent)); set({ recent }); }

const MAX = 3000;
export function print(kind: Line['kind'], text: string, level?: number) {
  if (!text) return;
  set(s => {
    const lines = s.lines.slice(-MAX), last = lines[lines.length - 1];
    if (last && last.kind === kind && kind !== 'in' && last.text.length < 20000) lines[lines.length - 1] = { ...last, text: last.text + text };
    else lines.push({ kind, text, level });
    return { lines };
  });
}

/** clc clears everything. clc(n) clears its own line and the n lines above it. */
export function wipe(n = 0) {
  if (!n) return set({ lines: [] });
  set(s => {
    const lines = [...s.lines]; let last = lines.findLastIndex(l => l.kind === 'in'); if (last < 0) last = lines.length; lines.length = last;
    for (let left = n; left > 0 && lines.length;) {
      const l = lines.pop()!, rows = l.text.replace(/\n$/, '').split('\n'); if (rows.length <= left) { left -= rows.length; continue; }
      lines.push({ ...l, text: rows.slice(0, rows.length - left).join('\n') + '\n' }); break;
    }
    return { lines };
  });
}

// Unsaved work survives a reload or a crash.
let draftTimer = 0;
export function keepDrafts() { clearTimeout(draftTimer); draftTimer = window.setTimeout(() => saved.set('drafts', { docs: state.docs, active: state.active }), 400); }
export async function loadDrafts() {
  const d = await saved.get<{ docs: Doc[]; active: number }>('drafts'); if (!d?.docs?.length) return;
  const docs = state.prefs.restore ? d.docs : d.docs.filter(x => x.text !== x.saved);
  if (docs.length) set({ docs, active: docs.some(x => x.key === d.active) ? d.active : docs[0].key });
}
