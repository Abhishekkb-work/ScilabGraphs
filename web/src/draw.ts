// Draws the engine's own figure data on a canvas. Values, colours, ticks and limits all come from Scilab.
import { flat, num } from './data.ts';
export interface Item { kind: 'line' | 'surf'; uid?: string; x: number[]; y: number[]; z: number[]; [k: string]: any }
export interface Axes { bounds: number[]; margins: number[]; view: string; angles: number[]; lim: number[][]; ticks: { at: number[]; text: string[] }[]; log: string; reverse: string[]; visible: string[]; items: Item[]; legend: any[]; cmap: number[][]; title: string; labels: string[]; box: string; iso: boolean; cube: boolean; hidden: number; grid: number[]; loc: string[]; fg: number; bg: number; font: number }
export interface Figure { background: number; cmap: number[][]; axes: Axes[] }
export interface Look { zoom?: number[][]; angles?: number[] }
export interface Spot { px: number; py: number; axes: number; item: number; index: number; text: string }

export function parse(f: any): Figure {
  const map = (m: any): number[][] => { const v = flat(m).map(num), o = []; for (let i = 0; i + 2 < v.length; i += 3) o.push(v.slice(i, i + 3)); return o; };
  const cmap = map(f.colormap);
  return { background: f.background, cmap, axes: flat(f.axes).map((a: any) => {
    const db = flat(a.data_bounds).map(num), n = db.length / 2; const lim = [0, 1, 2].map(i => i < n ? [db[i], db[i + n]] : [-1, 1]);
    const ticks = [[a.xt, a.xl], [a.yt, a.yl], [a.zt, a.zl]].map(([t, l]) => ({ at: flat(t).map(num), text: flat(l).map(String) }));
    const tight = flat(a.tight), z = flat(a.zoom).map(num);
    if (z.length === 6) { lim[0] = [z[0], z[2]]; lim[1] = [z[1], z[3]]; lim[2] = [z[4], z[5]]; }
    else lim.forEach((l, i) => { const t = ticks[i].at; if (tight[i] === 'off' && t.length > 1) { l[0] = Math.min(l[0], t[0]); l[1] = Math.max(l[1], t[t.length - 1]); } });
    lim.forEach(l => { if (!(l[1] > l[0])) { const m = l[0] || 0; l[0] = m - 0.5; l[1] = m + 0.5; } });
    const own = map(a.colormap);
    return { bounds: flat(a.bounds), margins: flat(a.margins), view: a.view, angles: flat(a.angles), lim, ticks, log: a.log, reverse: flat(a.reverse), visible: flat(a.visible), cmap: own.length ? own : cmap, title: a.title, labels: [a.xlabel, a.ylabel, a.zlabel], box: a.box, iso: a.iso === 'on', cube: a.cube === 'on', hidden: a.hidden, grid: flat(a.grid), loc: [a.xloc, a.yloc], fg: a.foreground, bg: a.background, font: a.font_size,
      items: flat(a.items).map((i: any) => ({ ...i, x: flat(i.x).map(num), y: flat(i.y).map(num), z: flat(i.z).map(num) })), legend: flat(a.legend).map((l: any) => ({ where: l.where, text: flat(l.text), links: flat(l.links) })) };
  }) };
}
/** Labels written as LaTeX or MathML are left to the engine, which can typeset them. */
export const needsEngine = (f: Figure) => f.axes.some(a => [a.title, ...a.labels, ...a.legend.flatMap(l => l.text)].some(t => /^\s*[$<]/.test(t ?? '')) || !['bottom', 'origin', 'top'].includes(a.loc[0]) || !['left', 'origin', 'right'].includes(a.loc[1]));

const DASH: Record<number, number[]> = { 2: [8, 5], 3: [8, 4, 2, 4], 4: [14, 4, 2, 4], 5: [18, 5, 2, 5], 6: [18, 5, 10, 5], 7: [2, 3], 8: [2, 6] };
const colour = (i: number, m: number[][]) => { if (i === -1) return '#000'; if (i === -2) return '#fff'; const c = m[Math.min(Math.max(i, 1), m.length) - 1]; return c ? `rgb(${c.map(v => Math.round(v * 255)).join()})` : '#000'; };
const fmt = (v: number) => (v === 0 ? '0' : Math.abs(v) >= 1e5 || Math.abs(v) < 1e-4 ? v.toExponential(4).replace(/\.?0+e/, 'e') : String(+v.toPrecision(6)));
const sup = (n: number) => '10' + String(n).replace(/./g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c] ?? '⁻');
export function nice(lo: number, hi: number, want: number) {
  const raw = (hi - lo) / want, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 5, 10].find(k => k * p >= raw)! * p; const o = [];
  for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-9 && o.length < 50; v += s) o.push(+v.toPrecision(12)); return o;
}
export function area(a: Axes, W: number, H: number) {
  const [bx, by, bw, bh] = a.bounds, [l, r, t, b] = a.margins; let x = bx * W + l * bw * W, y = by * H + t * bh * H, w = bw * W * (1 - l - r), h = bh * H * (1 - t - b);
  // Small screens need a minimum margin so that tick labels stay readable.
  const cut = Math.max(0, bx * W + 46 - x); x += cut; w -= cut; const low = Math.max(0, y + h - (by * H + bh * H - 38)); h -= low; return { x, y, w: Math.max(w, 20), h: Math.max(h, 20) };
}
export function scale(a: Axes, W: number, H: number, look: Look = {}) {
  const r = area(a, W, H), lg = [a.log[0] === 'l', a.log[1] === 'l']; const f = (v: number, i: number) => (lg[i] ? Math.log10(v) : v);
  const lim = (look.zoom ?? a.lim).slice(0, 2).map((l, i) => l.map(v => f(v, i))); if (a.iso) { const ux = (lim[0][1] - lim[0][0]) / r.w, uy = (lim[1][1] - lim[1][0]) / r.h, u = Math.max(ux, uy); const w = r.w * ux / u, h = r.h * uy / u; r.x += (r.w - w) / 2; r.y += (r.h - h) / 2; r.w = w; r.h = h; }
  const flip = [a.reverse[0] === 'on', a.reverse[1] === 'on'];
  const to = (v: number, i: number) => { let k = (f(v, i) - lim[i][0]) / (lim[i][1] - lim[i][0]); if (flip[i]) k = 1 - k; return i ? r.y + r.h * (1 - k) : r.x + r.w * k; };
  const back = (p: number, i: number) => { let k = i ? 1 - (p - r.y) / r.h : (p - r.x) / r.w; if (flip[i]) k = 1 - k; const v = lim[i][0] + k * (lim[i][1] - lim[i][0]); return lg[i] ? 10 ** v : v; };
  return { r, lim, lg, to, back };
}
export function project(a: Axes, W: number, H: number, look: Look = {}) {
  const r = area(a, W, H), [al, th] = (look.angles ?? a.angles).map(d => d * Math.PI / 180), ca = Math.cos(al), sa = Math.sin(al), ct = Math.cos(th), st = Math.sin(th);
  // Scilab keeps the true proportions of the data unless cube_scaling is on, then stretches the projected box to fill the axes area (evenly in both directions if isoview is on).
  const lg = [0, 1, 2].map(i => a.log[i] === 'l'), lim = a.lim.map((l, i) => l.map(v => (lg[i] ? Math.log10(v) : v))), span = lim.map(l => l[1] - l[0]), big = Math.max(...span), rel = a.cube ? [1, 1, 1] : span.map(v => v / big);
  const unit = (v: number, i: number) => { const [lo, hi] = lim[i]; const k = 2 * ((lg[i] ? Math.log10(v) : v) - lo) / (hi - lo) - 1; return a.reverse[i] === 'on' ? -k : k; }; const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const ex = rel[0] * Math.abs(st) + rel[1] * Math.abs(ct), ey = rel[0] * Math.abs(ca * ct) + rel[1] * Math.abs(ca * st) + rel[2] * Math.abs(sa); let sx = r.w / 2 / ex, sy = r.h / 2 / ey; if (a.iso) sx = sy = Math.min(sx, sy);
  const raw = (X: number, Y: number, Z: number) => { const x = X * rel[0], y = Y * rel[1], z = Z * rel[2]; return [cx + sx * (-st * x + ct * y), cy - sy * (-ca * ct * x - ca * st * y + sa * z), sa * ct * x + sa * st * y + ca * z]; };
  return { r, raw, at: (x: number, y: number, z: number) => raw(unit(x, 0), unit(y, 1), unit(z, 2)) };
}
function mark(g: CanvasRenderingContext2D, x: number, y: number, st: number, s: number, fg: string, bg: string) {
  const r = s / 2; g.beginPath(); g.setLineDash([]); g.strokeStyle = fg; g.fillStyle = bg; const poly = (p: number[][]) => { p.forEach(([a, b], i) => (i ? g.lineTo(x + a * r, y + b * r) : g.moveTo(x + a * r, y + b * r))); g.closePath(); g.fill(); g.stroke(); };
  const lines = (p: number[][]) => { p.forEach(([a, b, c, d]) => { g.moveTo(x + a * r, y + b * r); g.lineTo(x + c * r, y + d * r); }); g.stroke(); };
  switch (st) {
    case 0: g.arc(x, y, Math.max(r * 0.7, 1), 0, 7); g.fillStyle = fg; g.fill(); break; case 1: lines([[-1, 0, 1, 0], [0, -1, 0, 1]]); break; case 2: lines([[-.7, -.7, .7, .7], [-.7, .7, .7, -.7]]); break;
    case 3: g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); g.beginPath(); lines([[-1, 0, 1, 0], [0, -1, 0, 1]]); break; case 4: g.fillStyle = fg; poly([[0, -1], [.75, 0], [0, 1], [-.75, 0]]); break; case 5: poly([[0, -1], [.75, 0], [0, 1], [-.75, 0]]); break;
    case 6: poly([[0, -1], [.87, .5], [-.87, .5]]); break; case 7: poly([[0, 1], [.87, -.5], [-.87, -.5]]); break; case 8: poly([[0, -1], [.75, 0], [0, 1], [-.75, 0]]); g.beginPath(); lines([[-.75, 0, .75, 0], [0, -1, 0, 1]]); break;
    case 10: lines([[-1, 0, 1, 0], [0, -1, 0, 1], [-.7, -.7, .7, .7], [-.7, .7, .7, -.7]]); break; case 11: poly([[-.8, -.8], [.8, -.8], [.8, .8], [-.8, .8]]); break; case 12: poly([[1, 0], [-.5, .87], [-.5, -.87]]); break; case 13: poly([[-1, 0], [.5, .87], [.5, -.87]]); break;
    case 14: poly(Array.from({ length: 10 }, (_, i) => { const t = Math.PI * i / 5 - Math.PI / 2, q = i % 2 ? 0.4 : 1; return [Math.cos(t) * q, Math.sin(t) * q]; })); break; default: g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
  }
}
const SMALL: Record<number, number> = { 0: 3, 1: 4, 2: 5, 3: 6, 4: 7, 5: 8, 6: 9, 7: 10, 8: 12, 9: 14, 10: 16 };
const markSize = (i: Item) => (i.mark_unit === 'tabulated' ? SMALL[i.mark_size] ?? 8 : Math.max(2, i.mark_size * 1.33));
function stroke(g: CanvasRenderingContext2D, it: Item, a: Axes, pts: number[][]) {
  if (it.line === 'on') { g.strokeStyle = colour(it.color, a.cmap); g.lineWidth = Math.max(1, it.width) * 1.25; g.setLineDash(DASH[it.style] ?? []); g.lineJoin = 'round'; g.beginPath(); let pen = false; for (const [x, y] of pts) { if (!isFinite(x) || !isFinite(y)) { pen = false; continue; } pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true; } if (it.closed === 'on') g.closePath(); g.stroke(); }
  if (it.mark === 'on') { g.lineWidth = 1; const s = markSize(it), fg = colour(it.mark_fg, a.cmap), bg = it.mark_bg === 0 ? 'transparent' : colour(it.mark_bg, a.cmap); for (const [x, y] of pts) if (isFinite(x) && isFinite(y)) mark(g, x, y, it.mark_style, s, fg, bg); }
}
export function draw(g: CanvasRenderingContext2D, f: Figure, W: number, H: number, looks: Look[]) {
  g.setLineDash([]); g.fillStyle = colour(f.background, f.cmap); g.fillRect(0, 0, W, H);
  f.axes.forEach((a, n) => (a.view === '3d' || a.items.some(i => i.kind === 'surf') ? draw3 : draw2)(g, a, W, H, looks[n] ?? {}));
}
const FONT = '"Segoe UI", system-ui, sans-serif'; const px = (a: Axes) => [11, 11, 12, 14, 18, 24, 30][Math.min(a.font, 6)] ?? 12;
function head(g: CanvasRenderingContext2D, a: Axes, r: { x: number; y: number; w: number }) { if (!a.title) return; g.fillStyle = colour(a.fg, a.cmap); g.font = `13px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(a.title, r.x + r.w / 2, r.y - 8); }
function draw2(g: CanvasRenderingContext2D, a: Axes, W: number, H: number, look: Look) {
  const { r, lim, lg, to } = scale(a, W, H, look), ink = colour(a.fg, a.cmap); g.fillStyle = colour(a.bg, a.cmap); g.fillRect(r.x, r.y, r.w, r.h); head(g, a, r);
  const ticks = [0, 1].map(i => { let t = look.zoom ? { at: lg[i] ? [] : nice(lim[i][0], lim[i][1], i ? 7 : 8), text: [] as string[] } : a.ticks[i];
    if (lg[i]) { const at = []; for (let e = Math.ceil(lim[i][0] - 1e-9); e <= lim[i][1] + 1e-9; e++) at.push(10 ** e); return { at, text: at.map(v => sup(Math.round(Math.log10(v)))) }; } return { at: t.at, text: t.text.length === t.at.length ? t.text : t.at.map(fmt) }; });
  g.lineWidth = 1; for (const i of [0, 1]) if (a.grid[i] !== -1) { g.strokeStyle = colour(a.grid[i], a.cmap); g.globalAlpha = 0.25; g.setLineDash([3, 3]); for (const v of ticks[i].at) { const p = Math.round(to(v, i)) + .5; g.beginPath(); i ? (g.moveTo(r.x, p), g.lineTo(r.x + r.w, p)) : (g.moveTo(p, r.y), g.lineTo(p, r.y + r.h)); g.stroke(); } g.globalAlpha = 1; }
  g.save(); g.beginPath(); g.rect(r.x - 1, r.y - 1, r.w + 2, r.h + 2); g.clip(); for (const it of a.items) stroke(g, it, a, it.x.map((x, k) => [to(x, 0), to(it.y[k], 1)])); g.restore(); g.setLineDash([]);
  g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 1; const yx = a.loc[0] === 'top' ? r.y : a.loc[0] === 'origin' ? Math.min(Math.max(to(0, 1), r.y), r.y + r.h) : r.y + r.h, xy = a.loc[1] === 'right' ? r.x + r.w : a.loc[1] === 'origin' ? Math.min(Math.max(to(0, 0), r.x), r.x + r.w) : r.x;
  if (a.box === 'on') g.strokeRect(Math.round(r.x) + .5, Math.round(r.y) + .5, Math.round(r.w), Math.round(r.h)); g.font = `${px(a)}px ${FONT}`;
  if (a.visible[0] === 'on') { g.beginPath(); g.moveTo(r.x, yx + .5); g.lineTo(r.x + r.w, yx + .5); g.textAlign = 'center'; const up = a.loc[0] === 'top'; g.textBaseline = up ? 'bottom' : 'top'; let from = 1e9, end = -1e9; ticks[0].at.forEach((v, k) => { const p = to(v, 0); if (p < r.x - 1 || p > r.x + r.w + 1) return; g.moveTo(p, yx); g.lineTo(p, yx + (up ? -5 : 5)); const w = g.measureText(ticks[0].text[k]).width / 2; if (p - w > end + 6 || p + w < from - 6) { g.fillText(ticks[0].text[k], p, yx + (up ? -8 : 8)); from = p - w; end = p + w; } }); g.stroke(); }
  if (a.visible[1] === 'on') { g.beginPath(); g.moveTo(xy + .5, r.y); g.lineTo(xy + .5, r.y + r.h); const rt = a.loc[1] === 'right'; g.textAlign = rt ? 'left' : 'right'; g.textBaseline = 'middle'; let end = 1e9; ticks[1].at.forEach((v, k) => { const p = to(v, 1); if (p < r.y - 1 || p > r.y + r.h + 1) return; g.moveTo(xy, p); g.lineTo(xy + (rt ? 5 : -5), p); if (Math.abs(p - end) > px(a) + 1) { g.fillText(ticks[1].text[k], xy + (rt ? 8 : -8), p); end = p; } }); g.stroke(); }
  g.font = `12px ${FONT}`; g.textAlign = 'center'; if (a.labels[0]) { g.textBaseline = 'bottom'; g.fillText(a.labels[0], r.x + r.w / 2, Math.min(r.y + r.h + 38, (a.bounds[1] + a.bounds[3]) * H - 2)); }
  if (a.labels[1]) { g.save(); g.translate(Math.max(a.bounds[0] * W + 12, r.x - 50), r.y + r.h / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'middle'; g.fillText(a.labels[1], 0, 0); g.restore(); } legend(g, a, r);
}
function legend(g: CanvasRenderingContext2D, a: Axes, r: { x: number; y: number; w: number; h: number }) {
  for (const l of a.legend) { g.font = `12px ${FONT}`; const w = Math.max(...l.text.map((t: string) => g.measureText(t).width)) + 46, h = l.text.length * 18 + 8, where = String(l.where); const x = /left/.test(where) ? r.x + 8 : r.x + r.w - w - 8, y = /lower/.test(where) ? r.y + r.h - h - 8 : r.y + 8;
    g.setLineDash([]); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1; g.fillRect(x, y, w, h); g.strokeRect(Math.round(x) + .5, Math.round(y) + .5, Math.round(w), h);
    l.text.forEach((t: string, k: number) => { const it = a.items.find(i => i.uid === l.links[k]), cy = y + 13 + k * 18; if (it) stroke(g, it, a, it.line === 'on' ? [[x + 6, cy], [x + 32, cy]] : [[x + 19, cy]]); g.setLineDash([]); g.fillStyle = '#000'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, x + 38, cy); }); }
}
function draw3(g: CanvasRenderingContext2D, a: Axes, W: number, H: number, look: Look) {
  const { r, raw, at } = project(a, W, H, look), ink = colour(a.fg, a.cmap); head(g, a, r); g.setLineDash([]); g.lineWidth = 1;
  const depth = (p: number[]) => raw(p[0], p[1], p[2])[2]; const E: [number[], number[]][] = []; for (const u of [-1, 1]) for (const v of [-1, 1]) E.push([[-1, u, v], [1, u, v]], [[u, -1, v], [u, 1, v]], [[u, v, -1], [u, v, 1]]);
  const corners = [[-1, -1, -1], [-1, -1, 1], [-1, 1, -1], [-1, 1, 1], [1, -1, -1], [1, -1, 1], [1, 1, -1], [1, 1, 1]], near = corners.reduce((m, p) => (depth(p) > depth(m) ? p : m)), far = near.map(v => -v); const touches = (e: [number[], number[]], c: number[]) => e.some(p => p.every((v, i) => v === c[i]));
  const line3 = ([p, q]: [number[], number[]]) => { const A = raw(p[0], p[1], p[2]), B = raw(q[0], q[1], q[2]); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); };
  // As in Scilab, the three edges behind the drawing are dashed in the hidden-axis colour, and those in front are drawn last.
  if (a.box !== 'off') for (const e of E) { if (touches(e, near)) continue; const back = touches(e, far); g.strokeStyle = back ? colour(a.hidden, a.cmap) : ink; g.setLineDash(back ? [6, 4] : []); line3(e); } g.setLineDash([]);
  for (const it of a.items) {
    if (it.kind === 'line') { stroke(g, it, a, it.x.map((x, k) => at(x, it.y[k], it.z[k]))); g.setLineDash([]); continue; }
    const nx = it.x.length, ny = it.y.length, P: number[][] = new Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) P[i + j * nx] = at(it.x[i], it.y[j], it.z[i + j * nx]); const quads: [number, number, number][] = [];
    for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const k = i + j * nx; const d = P[k][2] + P[k + 1][2] + P[k + nx][2] + P[k + nx + 1][2]; if (isFinite(d)) quads.push([d, k, nx]); } quads.sort((p, q) => p[0] - q[0]);
    let lo = Infinity, hi = -Infinity; for (const v of it.z) if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const edge = it.mode >= 0 && it.width > 0;
    for (const [, k] of quads) { g.beginPath(); [k, k + 1, k + nx + 1, k + nx].forEach((q, i) => (i ? g.lineTo(P[q][0], P[q][1]) : g.moveTo(P[q][0], P[q][1]))); g.closePath(); const m = (it.z[k] + it.z[k + 1] + it.z[k + nx] + it.z[k + nx + 1]) / 4; const X = (q: number) => P[q][0], Y = (q: number) => P[q][1]; const under = (X(k + nx + 1) - X(k)) * (Y(k + nx) - Y(k + 1)) - (Y(k + nx + 1) - Y(k)) * (X(k + nx) - X(k + 1)) > 0 && it.hidden > 0; const c = under ? it.hidden : it.flag === 1 ? 1 + Math.floor((hi > lo ? (m - lo) / (hi - lo) : 0) * (a.cmap.length - 1)) : Math.abs(it.mode); g.fillStyle = under || it.flag === 1 || c > 0 ? colour(c, a.cmap) : '#fff'; g.fill(); g.lineWidth = edge ? .7 : .6; g.strokeStyle = edge ? colour(it.edge, a.cmap) : g.fillStyle; g.stroke(); }
  }
  g.fillStyle = ink; g.strokeStyle = ink; g.lineWidth = 1; if (a.box === 'on') for (const e of E) if (touches(e, near)) line3(e); g.font = `11px ${FONT}`; const sx = depth([1, 0, 0]) > 0 ? 1 : -1, sy = depth([0, 1, 0]) > 0 ? 1 : -1; const c = raw(0, 0, 0);
  const put = (i: number, f: (v: number) => number[]) => { const [lo, hi] = a.lim[i], t = a.ticks[i], all = t.at.map((v, k) => ({ v, s: t.text[k] ?? fmt(v) })).filter(o => o.v >= lo - 1e-9 && o.v <= hi + 1e-9), step = Math.ceil(all.length / 6) || 1; g.textAlign = 'center'; g.textBaseline = 'middle'; all.forEach((o, k) => { if (k % step) return; const u = 2 * (o.v - lo) / (hi - lo) - 1, p = f(a.reverse[i] === 'on' ? -u : u), q = raw(p[0], p[1], p[2]), d = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1, ex = (q[0] - c[0]) / d, ey = (q[1] - c[1]) / d; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[0] + ex * 4, q[1] + ey * 4); g.stroke(); g.fillText(o.s, q[0] + ex * 16, q[1] + ey * 13); });
    const p = f(0), q = raw(p[0], p[1], p[2]), d = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1; g.font = `12px ${FONT}`; if (a.labels[i]) g.fillText(a.labels[i], q[0] + (q[0] - c[0]) / d * 38, q[1] + (q[1] - c[1]) / d * 32); g.font = `11px ${FONT}`; };
  if (a.visible[0] === 'on') put(0, v => [v, sy, -1]); if (a.visible[1] === 'on') put(1, v => [sx, v, -1]); if (a.visible[2] === 'on') { const L = raw(sx, -sy, 0), R = raw(-sx, sy, 0); const e = L[0] < R[0] ? [sx, -sy] : [-sx, sy]; put(2, v => [e[0], e[1], v]); } legend(g, a, r);
}
/** The data point nearest to a position, for reading exact values. */
export function nearest(f: Figure, W: number, H: number, looks: Look[], x: number, y: number, reach = 28): Spot | null {
  let best: Spot | null = null, bd = reach * reach;
  f.axes.forEach((a, n) => { const three = a.view === '3d' || a.items.some(i => i.kind === 'surf'); const s = three ? null : scale(a, W, H, looks[n]), p = three ? project(a, W, H, looks[n]) : null;
    a.items.forEach((it, m) => { const count = it.kind === 'surf' ? it.z.length : it.x.length, nx = it.x.length; for (let k = 0; k < count; k++) { const X = it.kind === 'surf' ? it.x[k % nx] : it.x[k], Y = it.kind === 'surf' ? it.y[Math.floor(k / nx)] : it.y[k], Z = it.z[k]; const q = s ? [s.to(X, 0), s.to(Y, 1)] : p!.at(X, Y, Z); if (s && (q[0] < s.r.x - 1 || q[0] > s.r.x + s.r.w + 1 || q[1] < s.r.y - 1 || q[1] > s.r.y + s.r.h + 1)) continue; const d = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (d < bd) { bd = d; best = { px: q[0], py: q[1], axes: n, item: m, index: k, text: `x ${fmt(X)}   y ${fmt(Y)}${three ? `   z ${fmt(Z)}` : ''}` }; } } }); });
  return best;
}
export function spotAt(f: Figure, W: number, H: number, looks: Look[], n: number, m: number, k: number): Spot | null {
  const a = f.axes[n], it = a?.items[m]; if (!it) return null; const surf = it.kind === 'surf', nx = it.x.length, X = surf ? it.x[k % nx] : it.x[k], Y = surf ? it.y[Math.floor(k / nx)] : it.y[k], Z = it.z[k]; if (X === undefined || Y === undefined) return null;
  const three = a.view === '3d' || surf; const q = three ? project(a, W, H, looks[n]).at(X, Y, Z) : (s => [s.to(X, 0), s.to(Y, 1)])(scale(a, W, H, looks[n])); return { px: q[0], py: q[1], axes: n, item: m, index: k, text: `x ${fmt(X)}   y ${fmt(Y)}${three ? `   z ${fmt(Z)}` : ''}` };
}
