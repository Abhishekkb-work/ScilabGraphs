import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Session } from './client.ts';
const s = new Session(undefined, { cpus: 2, memoryMb: 2048, pids: 256, runSeconds: 300 });
before(() => s.ready()); after(() => s.close());
const flat = (v: any) => [v].flat(4);
/** Puts an opened diagram into the shape the editor sends back. */
export function edit(d: any) {
  const blocks = flat(d.blocks).map((b: any) => ({ ...b, exprs: b.custom || b.note ? [] : flat(b.exprs), copy: false, changed: false, label: b.label ?? '', flip: b.flip ?? true, theta: b.theta ?? 0 }));
  const at = new Map(blocks.map((b: any, i: number) => [b.ref, i + 1]));
  const links = flat(d.links).map((l: any) => ({ ref: l.ref, xx: flat(l.xx), yy: flat(l.yy), ct: flat(l.ct), from: [at.get(flat(l.from)[0]), ...flat(l.from).slice(1)], to: [at.get(flat(l.to)[0]), ...flat(l.to).slice(1)] }));
  return { base: d.base, title: d.title, context: flat(d.context), tf: d.tf, tol: flat(d.tol), blocks, links };
}
let d: any;
test('opens a diagram shipped with Scilab', async () => {
  await s.run('copyfile(SCI+"/modules/xcos/demos/batch_simulation.zcos", "demo.zcos");');
  const r = await s.ask('xopen', { path: 'demo.zcos' }); assert.equal(r.ok, true, r.error);
  d = edit(r); assert.equal(d.blocks.length + d.links.length, 32); assert.deepEqual(d.context, ['Amplitude=2', 'Pulsation=3', 'Tf=30']);
});
test('simulates it with the same result as running it directly in Scilab', async () => {
  await s.run('scs_m = xcosDiagramToScilab("demo.zcos"); xcos_simulate(scs_m, 4); direct = counter; clear counter scs_m');
  const r = await s.run('', 60000, 'xsim', { diagram: d }); assert.equal(r.error, false, r.out);
  assert.match((await s.run('disp(isequal(direct.values, counter.values) & isequal(direct.time, counter.time) & size(direct.values, 1) > 5)')).out, /T/);
});
test('keeps every block and link through .zcos and .ssp', async () => {
  for (const path of ['a.zcos', 'a.ssp']) {
    const w = await s.ask('xsave', { path, diagram: d }); assert.equal(w.ok, true, w.error);
    const r = await s.ask('xopen', { path }); assert.equal(r.ok, true, r.error); const e = edit(r);
    const sum = (x: any) => ({ n: x.blocks.map((b: any) => b.name).sort(), e: x.blocks.map((b: any) => b.name + JSON.stringify(b.exprs)).sort(), l: x.links.length, c: x.context, tf: x.tf });
    assert.deepEqual(sum(e), sum(d), path);
  }
});
const fresh = (name: string, x: number, exprs: string[] = [], changed = false) => ({ base: '', ref: 0, name, x, y: 0, w: 40, h: 40, flip: true, theta: 0, label: '', copy: false, exprs, changed });
test('reads and applies block settings through the block\'s own code', async () => {
  const p = await s.ask('xparams', { block: fresh('GAINBLK_f', 0), context: ['K=4'] }); assert.equal(p.ok, true, p.error);
  assert.deepEqual([flat(p.labels), flat(p.values), p.custom], [['Gain'], ['1'], false]);
  const ok = await s.ask('xset', { block: fresh('GAINBLK_f', 0, ['K*2'], true), context: ['K=4'] }); assert.equal(ok.ok, true, ok.error); assert.deepEqual(flat(ok.exprs), ['K*2']);
  const bad = await s.ask('xset', { block: fresh('GAINBLK_f', 0, ['nope'], true), context: ['K=4'] }); assert.equal(bad.ok, false);
  const mux = await s.ask('xset', { block: fresh('MUX', 0, ['4'], true), context: [''] }); assert.equal(mux.ok, true, mux.error); assert.equal(mux.in, 4);
});
test('builds a diagram from nothing and gets the exact answer', async () => {
  // Integrates a constant 3 for 2 seconds and keeps samples every 0.5 s, so the last value is 3 * 2 = 6 at t = 2.
  const g = { base: '', title: 'new', context: ['k=3'], tf: 2.1, tol: [1e-6, 1e-6, 1e-10, 100001, 0, 1, 0],
    blocks: [fresh('CONST_m', 0, ['k'], true), fresh('INTEGRAL_m', 100), fresh('TOWS_c', 200, ['100', 'res', '0'], true), fresh('CLOCK_c', 200)],
    links: [{ ref: 0, xx: [40, 100], yy: [20, 20], ct: [1, 1], from: [1, 1, 0], to: [2, 1, 1] }, { ref: 0, xx: [140, 200], yy: [20, 20], ct: [1, 1], from: [2, 1, 0], to: [3, 1, 1] }, { ref: 0, xx: [220, 220], yy: [100, 40], ct: [5, -1], from: [4, 1, 0], to: [3, 1, 1] }] };
  const r = await s.run('', 60000, 'xsim', { diagram: g }); assert.equal(r.error, false, r.out);
  const c = await s.run('k = max(find(res.time <= 2.0 + 1e-9)); disp(abs(res.values(k) - 3*res.time(k)) < 1e-9 & res.values(k) > 5)'); assert.match(c.out, /T/, c.out);
  assert.equal((await s.ask('xsave', { path: 'new.ssp', diagram: g })).ok, true);
  const x = await s.ask('xexport', { diagram: g }); assert.equal(x.ok, true, x.error); assert.match(Buffer.from(x.base64, 'base64').toString(), /<svg/);
});
test('Stop ends a long simulation', async () => {
  const run = s.run('', 60000, 'xsim', { diagram: { ...d, tf: 1e8, context: ['Amplitude=2', 'Pulsation=3', 'Tf=1e8'] } }); await s.until(e => e.ev === 'busy'); let over = false; run.then(() => { over = true; }); await new Promise(f => setTimeout(f, 4000));
  assert.equal(over, false, 'it ended before Stop'); await s.ask('interrupt', {}); const t0 = Date.now(); const r = await run; assert.equal(r.level, 0); assert.equal(r.error, false, JSON.stringify([r, s.events.slice(-6)])); assert.ok(Date.now() - t0 < 4000);
  assert.match((await s.run('disp(5)')).out, /5/);
});
