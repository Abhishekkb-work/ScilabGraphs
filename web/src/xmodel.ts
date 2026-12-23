// The diagram as the editor holds it. Screen y points down, Scilab's y points up, so y is flipped on the way in and out.
import { flat, num } from './data.ts';
export type Kind = 'out' | 'in' | 'eout' | 'ein';
export interface Blk { id: number; ref: number; name: string; x: number; y: number; w: number; h: number; flip: boolean; theta: number; exprs: string[]; custom: boolean; super: boolean; note: boolean; text: string; label: string; in: number; out: number; ein: number; eout: number; iin: string[]; iout: string[]; changed: boolean; copy: boolean }
export interface End { b: number; p: number; k: Kind }
export interface Lnk { id: number; ref: number; from: End; to: End; pts: number[][]; type: number; color: number }
export interface Diagram { base: string; title: string; context: string[]; tf: number; tol: number[]; blocks: Blk[]; links: Lnk[] }
export const TOL = [1e-6, 1e-6, 1e-10, 100001, 0, 1, 0];
export const empty = (): Diagram => ({ base: '', title: 'Untitled', context: [], tf: 30, tol: TOL, blocks: [], links: [] });
let n = 1; export const nextId = () => n++;

export function toBlock(b: any): Blk {
  const w = num(b.w) || 40, h = num(b.h) || 40;
  return { id: nextId(), ref: b.ref ?? 0, name: b.name, x: num(b.x), y: -(num(b.y) + h), w, h, flip: b.flip !== false, theta: num(b.theta) || 0, exprs: b.custom || b.note ? [] : flat(b.exprs).map(String), custom: !!b.custom, super: !!b.super, note: !!b.note, text: String(b.text ?? '').replace(/<[^>]*>/g, ''), label: String(b.label ?? ''), in: b.in ?? 0, out: b.out ?? 0, ein: b.ein ?? 0, eout: b.eout ?? 0, iin: flat(b.iin), iout: flat(b.iout), changed: false, copy: false };
}
export function fromEngine(d: any): Diagram {
  const blocks = flat(d.blocks).map(toBlock), at = new Map(blocks.map(b => [b.ref, b.id]));
  const links = flat(d.links).flatMap((l: any) => {
    const ct = flat(l.ct).map(num), f = flat(l.from).map(num), t = flat(l.to).map(num), ev = ct[1] === -1; const end = (e: number[], d0: number): End => ({ b: at.get(e[0])!, p: e[1], k: ((e[2] ?? d0) === 0 ? (ev ? 'eout' : 'out') : ev ? 'ein' : 'in') as Kind });
    const yy = flat(l.yy).map(num), pts = flat(l.xx).map((x, i) => [num(x), -yy[i]]); return at.has(f[0]) && at.has(t[0]) ? [{ id: nextId(), ref: l.ref, from: end(f, 0), to: end(t, 1), pts, type: ct[1], color: ct[0] }] : [];
  });
  const g = { base: d.base, title: String(d.title || 'Untitled'), context: flat(d.context).map(String).filter((s, i, a) => s || a.length > 1), tf: num(d.tf), tol: flat(d.tol).map(num), blocks, links };
  // Links keep the bends drawn in the file, and only their ends are placed on the ports.
  g.links = links.map(l => ({ ...l, pts: l.pts.length > 2 ? [port(g, l.from), ...l.pts.slice(1, -1), port(g, l.to)] : route(g, l.from, l.to) })); return g;
}
export function toEngine(g: Diagram) {
  const at = new Map(g.blocks.map((b, i) => [b.id, i + 1]));
  return { base: g.base, title: g.title, context: g.context.length ? g.context : [''], tf: g.tf, tol: g.tol, blocks: g.blocks.map(sendBlock),
    links: g.links.map(l => ({ ref: l.ref, xx: l.pts.map(p => p[0]), yy: l.pts.map(p => -p[1]), ct: [l.color, l.type], from: [at.get(l.from.b), l.from.p, /out/.test(l.from.k) ? 0 : 1], to: [at.get(l.to.b), l.to.p, /out/.test(l.to.k) ? 0 : 1] })) };
}
export const sendBlock = (b: Blk) => ({ ref: b.ref, name: b.name, x: b.x, y: -(b.y + b.h), w: b.w, h: b.h, flip: b.flip, theta: b.theta, exprs: b.exprs, label: b.label, changed: b.changed, copy: b.copy });
const turn = (b: Blk, x: number, y: number) => { const a = -b.theta * Math.PI / 180, cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = x - cx, dy = y - cy; return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]; };
export const isSplit = (b: Blk) => /SPLIT_f$/.test(b.name);
export function portOf(b: Blk, k: Kind, p: number): number[] {
  if (isSplit(b)) return [b.x + b.w / 2, b.y + b.h / 2]; const c = b[k] || 1, f = p / (c + 1); const left = (k === 'in') === b.flip;
  return k === 'in' || k === 'out' ? turn(b, left ? b.x : b.x + b.w, b.y + b.h * f) : turn(b, b.x + b.w * f, k === 'ein' ? b.y : b.y + b.h);
}
export const port = (g: Diagram, e: End) => portOf(g.blocks.find(b => b.id === e.b)!, e.k, e.p);
export function route(g: Diagram, from: End, to: End): number[][] {
  const a = port(g, from), b = port(g, to), r = (v: number) => Math.round(v * 10) / 10; if (Math.abs(a[0] - b[0]) < 1 || Math.abs(a[1] - b[1]) < 1) return [a, b];
  if (/^e/.test(from.k)) { const m = b[1] > a[1] + 20 ? r((a[1] + b[1]) / 2) : a[1] + 15; return b[1] > a[1] + 20 ? [a, [a[0], m], [b[0], m], b] : [a, [a[0], m], [r((a[0] + b[0]) / 2), m], [r((a[0] + b[0]) / 2), b[1] - 15], [b[0], b[1] - 15], b]; }
  if (b[0] > a[0] + 20) { const m = r((a[0] + b[0]) / 2); return [a, [m, a[1]], [m, b[1]], b]; }
  const m = r((a[1] + b[1]) / 2); return [a, [a[0] + 15, a[1]], [a[0] + 15, m], [b[0] - 15, m], [b[0] - 15, b[1]], b];
}
export const reroute = (g: Diagram, ids: Set<number>): Diagram => ({ ...g, links: g.links.map(l => (ids.has(l.from.b) || ids.has(l.to.b) ? { ...l, pts: ids.has(l.from.b) && ids.has(l.to.b) && l.pts.length > 2 ? l.pts : route(g, l.from, l.to) } : l)) });
export const same = (a: End, b: End) => a.b === b.b && a.p === b.p && a.k === b.k;
export const used = (g: Diagram, e: End) => g.links.find(l => same(l.from, e) || same(l.to, e));
const implicit = (g: Diagram, e: End) => { const b = g.blocks.find(x => x.id === e.b)!; return (e.k === 'in' ? b.iin : e.k === 'out' ? b.iout : [])[e.p - 1] === 'I'; };

/** Connects two ports, adding Scilab's own split block when a port already has a link. Returns a reason when it cannot. */
export function connect(g: Diagram, a: End, b: End, splits: any[]): Diagram | string {
  if (a.b === b.b && same(a, b)) return 'Choose a second port.'; const ea = /^e/.test(a.k), eb = /^e/.test(b.k); if (ea !== eb) return 'Event ports connect only to event ports.'; const ia = implicit(g, a), ib = implicit(g, b); if (ia !== ib) return 'Physical ports connect only to other physical ports.';
  if (!ia) { if (/out/.test(a.k) === /out/.test(b.k)) return 'Connect an output to an input.'; if (/in/.test(a.k)) [a, b] = [b, a]; } if (used(g, b)) { if (!ia) return 'That input already has a link. Delete the old link first.'; if (used(g, a)) return 'Both ports already have links.'; [a, b] = [b, a]; }
  const type = ea ? -1 : ia ? 2 : 1, color = ea ? 5 : 1; const old = used(g, a);
  if (!old) { const l: Lnk = { id: nextId(), ref: 0, from: a, to: b, pts: route(g, a, b), type, color }; return { ...g, links: [...g.links, l] }; }
  const other = same(old.from, a) ? old.to : old.from, near = g.blocks.find(x => x.id === other.b)!;
  if (isSplit(near) && near.name !== 'IMPSPLIT_f') { const free = Array.from({ length: near[a.k] }, (_, i): End => ({ b: near.id, p: i + 1, k: a.k })).find(e => !used(g, e)); if (free) return { ...g, links: [...g.links, { id: nextId(), ref: 0, from: free, to: b, pts: route(g, free, b), type, color }] }; }
  const def = splits.find(s => s.name === (ea ? 'CLKSPLIT_f' : ia ? 'IMPSPLIT_f' : 'SPLIT_f')); if (!def) return 'Blocks are still loading.'; const p = port(g, a), q = old.pts[1] ?? port(g, other); const s = toBlock(def); s.x = (p[0] + q[0]) / 2 - s.w / 2; s.y = (p[1] + q[1]) / 2 - s.h / 2;
  const next: Diagram = { ...g, blocks: [...g.blocks, s] }; const I: Kind = ea ? 'ein' : 'in', O: Kind = ea ? 'eout' : 'out'; const mk = (from: End, to: End, ref = 0): Lnk => ({ id: nextId(), ref, from, to, pts: route(next, from, to), type, color });
  return { ...next, links: [...g.links.filter(l => l !== old), mk(a, { b: s.id, p: 1, k: I }), mk({ b: s.id, p: 1, k: O }, other, old.ref), mk({ b: s.id, p: 2, k: O }, b)] };
}
export function remove(g: Diagram, ids: Set<number>): Diagram { const blocks = g.blocks.filter(b => !ids.has(b.id)); return { ...g, blocks, links: g.links.filter(l => !ids.has(l.id) && !ids.has(l.from.b) && !ids.has(l.to.b)) }; }
/** Swaps in a block the engine has just evaluated, and drops links to ports that no longer exist. */
export function update(g: Diagram, old: Blk, r: any): Diagram { const f = toBlock(r); const b: Blk = { ...old, exprs: f.exprs, in: f.in, out: f.out, ein: f.ein, eout: f.eout, iin: f.iin, iout: f.iout, changed: true }; const blocks = g.blocks.map(x => (x.id === old.id ? b : x)); const ok = (e: End) => e.b !== b.id || e.p <= b[e.k]; return reroute({ ...g, blocks, links: g.links.filter(l => ok(l.from) && ok(l.to)) }, new Set([b.id])); }
export function bounds(g: Diagram) { const x = g.blocks.flatMap(b => [b.x, b.x + b.w]), y = g.blocks.flatMap(b => [b.y, b.y + b.h]); g.links.forEach(l => l.pts.forEach(p => { x.push(p[0]); y.push(p[1]); })); return x.length ? [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] : [0, 0, 400, 300]; }
