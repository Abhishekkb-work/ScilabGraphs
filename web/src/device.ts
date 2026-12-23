// Copies of files in a folder that the person chose on their own device. Only the browser can reach that folder; Scilab cannot.
import { get, setPrefs, toast } from './store.ts';
import { ask, fromBase64, give } from './link.ts';
import { saved } from './saved.ts';

type Dir = FileSystemDirectoryHandle & { queryPermission(o: object): Promise<string>; requestPermission(o: object): Promise<string> };
const picker = () => (window as { showDirectoryPicker?: (o: object) => Promise<Dir> }).showDirectoryPicker;
export const canPick = () => !!picker();
export interface Kinds { sce: boolean; txt: boolean }
let mine = new Set<string>(); // files this app wrote or was told to replace, so updating them is expected

export const folder = () => saved.get<Dir>('device-folder');
export async function pickFolder(): Promise<Dir | null> {
  try { const d = await picker()!.call(window, { id: 'scilabgraphs', mode: 'readwrite', startIn: 'documents' }); await saved.set('device-folder', d); mine = new Set(); await saved.set('device-names', []); return d; }
  catch (e) { if ((e as Error).name !== 'AbortError') toast('This folder cannot be used. Choose another one.', true); return null; }
}
async function allowed(d: Dir) { const o = { mode: 'readwrite' }; try { return await d.queryPermission(o) === 'granted' || await d.requestPermission(o) === 'granted'; } catch { return false; } }
export const plainName = (s: string) => s.replace(/\.(sce|sci|tst|txt)$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^[. ]+|[. ]+$/g, '');
const script = (p: string) => /\.(sci|tst)$/i.exec(p)?.[0].toLowerCase() ?? '.sce';
export const names = (path: string, base: string, k: Kinds) => [...(k.sce ? [base + script(path)] : []), ...(k.txt ? [base + '.txt'] : [])];

async function enter(d: Dir, path: string) { let at: FileSystemDirectoryHandle = d; const parts = path.split('/'), name = parts.pop()!; for (const p of parts) at = await at.getDirectoryHandle(p, { create: true }); return { at, name }; }
async function put(d: Dir, path: string, data: string | Uint8Array) { const { at, name } = await enter(d, path); const w = await (await at.getFileHandle(name, { create: true })).createWritable(); await w.write(data as string); await w.close(); mine.add(path); }
async function taken(d: Dir, list: string[]) {
  mine = new Set(await saved.get<string[]>('device-names') ?? []); const out: string[] = [];
  for (const p of list) if (!mine.has(p)) try { let at: FileSystemDirectoryHandle = d; const parts = p.split('/'), n = parts.pop()!; for (const x of parts) at = await at.getDirectoryHandle(x); await at.getFileHandle(n); out.push(p); } catch (e) { if ((e as Error).name === 'TypeMismatchError') out.push(p); }
  return out;
}
export type Result = { ok: true; text: string } | { ok: false; error?: string; taken?: string[] };
/** Writes the files, or reports the ones that exist already so the person can decide. */
async function write(d: Dir, list: [string, string | Uint8Array][], replace: boolean): Promise<Result> {
  if (!await allowed(d)) return { ok: false, error: `The browser was not given permission to write to ${d.name}.` };
  try { const t = await taken(d, list.map(x => x[0])); if (t.length && !replace) return { ok: false, taken: t }; for (const [p, x] of list) await put(d, p, x); await saved.set('device-names', [...mine]); return { ok: true, text: list.length === 1 ? `Saved ${list[0][0]} in ${d.name}` : `Saved ${list.length <= 2 ? list.map(x => x[0]).join(' and ') : list.length + ' files'} in ${d.name}` }; }
  catch (e) { return { ok: false, error: (e as Error).name === 'NotFoundError' ? `The folder ${d.name} is no longer there. Choose another one.` : `${d.name} could not be written to. Check that the folder is not read-only or full.` }; }
}
export async function saveOne(d: Dir | null, path: string, base: string, text: string, k: Kinds, replace: boolean): Promise<Result> {
  const list = names(path, base, k); if (d) return write(d, list.map(n => [n, text]), replace);
  for (const [i, n] of list.entries()) { if (i) await new Promise(r => setTimeout(r, 400)); give(text, n, 'text/plain'); }
  return { ok: true, text: `Downloaded ${list.join(' and ')}` };
}
export async function saveAll(d: Dir, k: Kinds, replace: boolean): Promise<Result> {
  if (!await allowed(d)) return { ok: false, error: `The browser was not given permission to write to ${d.name}.` }; const out = new Map<string, string | Uint8Array>();
  for (const f of get().files) { if (f.dir) continue; const r = await ask('read', { path: f.path, binary: true }); if (!r.ok) return { ok: false, error: `${f.path}: ${r.error}` }; const data = fromBase64(r.base64); out.set(f.path, data); }
  // A file of the person's own always wins over a copy made from another one, for example a.txt next to a.sce.
  for (const [p, data] of [...out]) if (/\.(sce|sci|tst)$/i.test(p)) { const t = p.replace(/\.\w+$/, '.txt'); if (k.txt && !out.has(t)) out.set(t, data); if (!k.sce) out.delete(p); }
  return out.size ? write(d, [...out], replace) : { ok: false, error: 'There are no saved files yet.' };
}
// Keeps the copies current when the person asked for that.
addEventListener('saved', async e => {
  if (!get().prefs.mirror) return; const { path, text } = (e as CustomEvent<{ path: string; text: string }>).detail; if (!/\.(sce|sci|tst|txt)$/i.test(path)) return; const d = await folder(); if (!d) return;
  const k = await saved.get<Kinds>('device-kinds') ?? { sce: true, txt: true }, r = await write(d, names(path, plainName(path.split('/').pop()!), k).map(n => [n, text]), false);
  if (r.ok) toast(`Saved ${path}, and ${names(path, plainName(path.split('/').pop()!), k).join(' and ')} in ${d.name}`); else if (r.taken) toast(`${r.taken.join(' and ')} already exists in ${d.name}, so it was not changed. Use Save to this device to replace it.`, true); else { setPrefs({ mirror: false }); toast(r.error! + ' Automatic copies are off.', true); }
});
