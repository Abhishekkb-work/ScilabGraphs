// The connection to the engine session, and every action that goes through it.
import { get, set, print, wipe, toast, addHistory, addRecent, keepDrafts, type Doc, type FileInfo, type Prefs } from './store.ts';
import { saved } from './saved.ts';

type Answer = Record<string, any> & { ok: boolean; error?: string };
let ws: WebSocket | null = null, n = 0, tries = 0, retry = 0;
const waits = new Map<number, (a: Answer) => void>();
const finishes = new Map<number, (d: any) => void>();
const NOPE: Answer = { ok: false, error: 'Not connected to the engine.' };

export const online = () => ws?.readyState === WebSocket.OPEN;
export function ask(op: string, q: object = {}, onDone?: (d: any) => void): Promise<Answer> {
  if (!online()) return Promise.resolve(NOPE);
  const id = ++n; if (onDone) finishes.set(id, onDone);
  return new Promise(ok => { waits.set(id, ok); ws!.send(JSON.stringify({ ...q, op, id })); });
}

export async function start() {
  clearTimeout(retry);
  try {
    const r = await fetch('/api/me'); const me = await r.json();
    set({ mode: me.mode, signup: me.signup, user: me.user?.name ?? '' });
    if (!me.user) return set({ conn: 'signin' });
  } catch { return lost(); }
  set({ conn: 'connecting' });
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onmessage = e => event(JSON.parse(e.data));
  ws.onclose = () => { ws = null; for (const f of waits.values()) f(NOPE); waits.clear(); finishes.clear(); if (get().conn !== 'ended' && get().conn !== 'signin') lost(); };
}
function lost() {
  set({ conn: 'offline', why: navigator.onLine ? 'The engine cannot be reached.' : 'You are offline.' });
  retry = window.setTimeout(start, Math.min(30000, 1000 * 2 ** tries++));
}
export function reconnect() { tries = 0; ws?.close(); ws = null; set({ lines: [], vars: [], figs: [], fig: null }); start(); }
window.addEventListener('online', () => { if (get().conn === 'offline') { tries = 0; start(); } });

function event(m: any) {
  if (!m.ev) { waits.get(m.id)?.(m); waits.delete(m.id); if (!m.ok || m.more) finishes.delete(m.id); return; }
  switch (m.ev) {
    case 'joined':
      tries = 0; set({ lines: [], conn: m.ready ? (m.input !== null ? 'input' : m.busy ? 'busy' : 'ready') : 'starting', ask: m.input ?? '', version: m.version, level: m.level });
      for (const l of m.log) event(l);
      files().then(flushOffline); if (m.ready) refresh(); break;
    case 'ready': set({ conn: 'ready', version: m.version, level: 0 }); refresh(); ask('warm'); break;
    case 'busy': set({ conn: 'busy', stuck: false }); break;
    case 'echo': print('in', m.text, m.level); break;
    case 'out': print(m.stream === 'err' ? 'err' : m.stream === 'note' ? 'note' : 'out', m.text); break;
    case 'clear': wipe(m.lines); break;
    case 'open': window.dispatchEvent(new CustomEvent('open-panel', { detail: m.what })); break;
    case 'input': set({ conn: 'input', ask: m.prompt }); break;
    case 'stuck': set({ stuck: true }); break;
    case 'done':
      set({ conn: 'ready', level: m.level, stuck: false, ask: '' });
      if (m.why === 'stopped') print('note', '\nStopped.\n');
      if (m.why === 'limit') print('note', '\nStopped because it reached the time limit for one run.\n');
      if (m.id !== undefined) { finishes.get(m.id)?.(m); finishes.delete(m.id); }
      refresh(); break;
    case 'exit': set({ conn: 'starting', level: 0, vars: [], figs: [], fig: null, stuck: false }); print('note', `\n${m.reason} Variables were cleared. A fresh session is starting.\n`); break;
    case 'ended': set({ conn: 'ended', why: m.reason }); break;
  }
}

let again = false, going = false;
/** Brings variables, plots and files up to date after code has run. */
export async function refresh() {
  if (going) { again = true; return; } going = true;
  const v = await ask('vars'); if (v.ok) set({ vars: (v.value ?? []).map((x: any) => ({ ...x, size: [x.size].flat(3) })) });
  const f = await ask('figs');
  if (f.ok) { const figs = f.value ?? []; const now = get().fig; const fresh = figs.find((x: any) => !get().figs.some(y => y.id === x.id));
    set(s => ({ figs, fig: fresh?.id ?? (figs.some((x: any) => x.id === now) ? now : figs[0]?.id ?? null), figTick: s.figTick + 1, ...(fresh ? { side: 'plot' as const } : {}) })); }
  await files(); going = false; if (again) { again = false; refresh(); }
}
export async function files() { const r = await ask('ls'); if (r.ok) set({ files: r.files as FileInfo[], used: r.used, total: r.total }); }

// ---- running code
const can = () => { const c = get().conn; if (c === 'ready') return true; toast(c === 'busy' || c === 'input' ? 'Scilab is still running. Stop it or wait for it to finish.' : c === 'starting' ? 'Scilab is still starting.' : 'Code runs only while the engine is connected.', true); return false; };
/** Returns true when Scilab needs more lines before it can run the code. */
export async function runCode(code: string, shown = code): Promise<boolean> {
  if (!code.trim() || !can()) return false;
  const level = get().level; const at = get().lines.length;
  const r = await ask('exec', { code, echo: shown });
  if (r.more) return true;
  set(s => ({ lines: [...s.lines.slice(0, at), { kind: 'in', text: shown, level }, ...s.lines.slice(at)] }));
  if (!r.ok) print('err', (r.error ?? '') + '\n'); else addHistory(code);
  return false;
}
export async function runFile() {
  const d = active(); if (!d || !can()) return;
  if (!d.text.trim()) return toast('This file is empty. Write some code first.');
  let path = d.path;
  if (!path) { path = '.scratch/' + d.name; const w = await ask('write', { path, text: d.text }); if (!w.ok) return toast(w.error!, true); }
  else if (d.text !== d.saved && !await save(d)) return;
  const shown = `exec("${d.name}", 0)`; print('in', shown, get().level);
  if (matchMedia('(max-width: 760px)').matches) set({ phone: 'console' });
  const r = await ask('run', { path, echo: shown }); if (!r.ok) print('err', r.error + '\n');
}
export const stop = (keep = false) => ask('interrupt', { keep });
export async function restart() { set({ stuck: false }); await ask('restart'); }
export async function answer(text: string) { print('out', get().ask); print('in', text, -1); set({ conn: 'busy', ask: '' }); await ask('answer', { text }); }

// ---- documents
export const active = () => get().docs.find(d => d.key === get().active);
const patch = (key: number, p: Partial<Doc>) => { set(s => ({ docs: s.docs.map(d => d.key === key ? { ...d, ...p } : d) })); keepDrafts(); };
export const editDoc = (key: number, text: string) => patch(key, { text });
export function newDoc(text = '', name?: string) {
  const used = new Set(get().docs.map(d => d.name)); let i = 1; while (!name && used.has(i === 1 ? 'untitled.sce' : `untitled-${i}.sce`)) i++;
  const key = Math.max(0, ...get().docs.map(d => d.key)) + 1;
  set(s => ({ docs: [...s.docs, { key, path: null, name: name ?? (i === 1 ? 'untitled.sce' : `untitled-${i}.sce`), text, saved: '', ver: null }], active: key, view: 'code', phone: 'code', drawer: null })); keepDrafts();
}
export function closeDoc(key: number) {
  set(s => { let docs = s.docs.filter(d => d.key !== key); if (!docs.length) docs = [{ key: key + 1, path: null, name: 'untitled.sce', text: '', saved: '', ver: null }];
    return { docs, active: s.active === key ? docs[docs.length - 1].key : s.active }; }); keepDrafts();
}
export const DIAGRAM = /\.(zcos|xcos|ssp)$/i, TEXT = /\.(sce|sci|tst|txt|csv|dat|m|md|json|xml|html|log|ini|start|quit)$/i;
export async function openFile(path: string) {
  if (DIAGRAM.test(path)) { addRecent(path); return set({ view: 'xcos', phone: 'xcos', xcosFile: path, drawer: null }); }
  const had = get().docs.find(d => d.path === path); if (had) return set({ active: had.key, view: 'code', phone: 'code', drawer: null });
  let r = await ask('read', { path });
  if (!r.ok && !online()) { const c = await saved.get<{ text: string; ver: string }>('file:' + path); if (c) r = { ok: true, ...c }; else return toast('This file has not been opened on this device before, so it is not available offline.', true); }
  if (!r.ok) return toast(r.error!, true);
  if (r.text === undefined) return toast('This file is not text. Load it with Scilab code, or download it.', true);
  saved.set('file:' + path, { text: r.text, ver: r.ver }); addRecent(path);
  const key = Math.max(0, ...get().docs.map(d => d.key)) + 1; const blank = get().docs.length === 1 && !get().docs[0].text && !get().docs[0].path;
  set(s => ({ docs: [...(blank ? [] : s.docs), { key, path, name: path.split('/').pop()!, text: r.text, saved: r.text, ver: r.ver }], active: key, view: 'code', phone: 'code', drawer: null })); keepDrafts();
}
export const copyName = (p: string, tag: string) => { const i = p.lastIndexOf('.'); return i > p.lastIndexOf('/') ? `${p.slice(0, i)} (${tag})${p.slice(i)}` : `${p} (${tag})`; };
export async function save(d = active(), as?: string): Promise<boolean> {
  if (!d) return false; const path = as ?? d.path; if (!path) { window.dispatchEvent(new CustomEvent('save-as')); return false; }
  const text = get().prefs.finalNewline && d.text && !d.text.endsWith('\n') ? d.text + '\n' : d.text;
  const done = (ver: string | null, p = path) => { patch(d.key, { path: p, name: p.split('/').pop()!, saved: text, ver, ...(get().docs.find(x => x.key === d.key)?.text === d.text ? { text } : {}) }); saved.set('file:' + p, { text, ver }); addRecent(p); };
  if (!online()) {
    if (!await saved.set('edit:' + path, { text, base: d.ver, isNew: !d.ver })) { toast('This browser could not store the file. Copy your text somewhere safe.', true); return false; }
    done(d.ver); countPending(); toast('Saved on this device. It will upload when the engine is back.'); return true;
  }
  const r = await ask('write', { path, text, base: path === d.path ? d.ver : undefined, new: path !== d.path || !d.ver });
  if (r.conflict) { const other = copyName(path, 'my copy'); const w = await ask('write', { path: other, text }); if (!w.ok) { toast(w.error!, true); return false; } done(w.ver, other); toast(`${d.name} changed somewhere else, so your version was saved as ${other}.`, true); files(); return true; }
  if (!r.ok) { toast(r.error!, true); return false; }
  done(r.ver); files(); toast(`Saved ${path}`); window.dispatchEvent(new CustomEvent('saved', { detail: { path, text } })); return true;
}
async function countPending() { set({ pending: (await saved.keys('edit:')).length }); }
async function flushOffline() {
  for (const k of await saved.keys('edit:')) {
    const path = k.slice(5); const e = await saved.get<{ text: string; base: string | null; isNew: boolean }>(k); if (!e) continue;
    let r = await ask('write', { path, text: e.text, base: e.base ?? undefined, new: e.isNew }); let to = path;
    if (r.conflict || (!r.ok && e.isNew)) { to = copyName(path, 'offline copy'); r = await ask('write', { path: to, text: e.text }); if (r.ok) toast(`${path} also changed on the server. Your offline edits are in ${to}.`, true); }
    if (!r.ok) { toast(`Offline edits to ${path} could not be uploaded: ${r.error}`, true); continue; }
    await saved.del(k); for (const d of get().docs) if (d.path === path) patch(d.key, { path: to, name: to.split('/').pop()!, ver: r.ver });
  }
  countPending(); files();
}
export async function upload(list: FileList | File[], folder = '') {
  for (const f of list) {
    if (f.size > 20_000_000) { toast(`${f.name} is over 20 MB, which is the limit for one file.`, true); continue; }
    const r = await ask('write', { path: folder + f.name, base64: toBase64(new Uint8Array(await f.arrayBuffer())), new: true });
    if (!r.ok) toast(`${f.name}: ${r.error}`, true); else toast(`Uploaded ${f.name}`);
  }
  files();
}
export function toBase64(b: Uint8Array) { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); }
export function fromBase64(s: string) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
export function give(data: Uint8Array | string, name: string, type = 'application/octet-stream') {
  const u = URL.createObjectURL(new Blob([data as BlobPart], { type })); const a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000);
}
export async function download(path: string) { const r = await ask('read', { path, binary: true }); if (!r.ok) return toast(r.error!, true); give(fromBase64(r.base64), path.split('/').pop()!); }

/** Scilab's own settings are written as Scilab commands, so the engine applies them itself. */
export function engineSettings(p: Prefs) {
  return [`format("${p.format}", ${p.digits});`, `ieee(${p.ieee});`, `funcprot(${p.funcprot});`, `lines(0, ${p.width});`].join('\n') + '\n';
}
export async function applySettings() {
  const code = engineSettings(get().prefs); const r = await ask('write', { path: '.Scilab/app.sce', text: code }); if (!r.ok) return toast(r.error!, true);
  if (get().conn === 'ready') { const a = await ask('settings', { code }); a.ok ? toast('Applied to this session and to new ones.') : toast(a.error!, true); } else toast('Saved. It applies when Scilab next starts.');
}
