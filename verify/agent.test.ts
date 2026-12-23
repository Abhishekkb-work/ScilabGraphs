import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Session, tidy } from './client.ts';

const s = new Session();
before(() => s.ready());
after(() => s.close());

test('reports the pinned engine version', () => {
  assert.equal(s.events.find(e => e.ev === 'ready').version, 'scilab-2026.1.0');
});
test('keeps variables between commands and prints like Scilab', async () => {
  assert.equal(tidy((await s.run('a = [1 2; 3 4]')).out), 'a = [2x2 double]\n1.   2.\n3.   4.');
  assert.equal(tidy((await s.run('inv(a)')).out), 'ans = [2x2 double]\n-2.    1.\n1.5  -0.5');
});
test('expands singleton dimensions, new in 2026.1.0', async () => {
  assert.equal(tidy((await s.run('disp([1 2 3] + [1; 2])')).out), '2.   3.   4.\n3.   4.   5.');
});
test('asks for more when a block is unfinished, and runs it when complete', async () => {
  for (const c of ['for i=1:2', 'x = [1 2', 'function y=f(x)', 'z = 1 + ..', 'if %t then // end'])
    assert.equal((await s.run(c)).more, true, c);
  assert.equal(tidy((await s.run('for i=1:2\ndisp(i)\nend')).out), '1.\n2.');
});
test('reports syntax and runtime errors, and carries on', async () => {
  const a = await s.run('b = )'); assert.equal(a.error, true); assert.match(a.out, /syntax error/);
  const c = await s.run('nosuchname'); assert.equal(c.error, true); assert.match(c.out, /Undefined variable: nosuchname/);
  assert.match((await s.run('disp(lasterror())')).out, /Undefined variable: nosuchname/);
  assert.equal(tidy((await s.run('disp(1)')).out), '1.');
});
test('survives broken code of many kinds', async () => {
  for (const c of ['b = )', 'end', 'x = 1 +* 2', '[1 2', 'a b c', 'if then end end', ')(', 'x = "abc', "y = 'q", '@', 'function', '1..2..3', 'x(', '}{', 'for', 'a = [1 2; 3', '%', '&& 1', 'else'])
    { const r = await s.run(c); assert.ok(r.more || r.error, c + ' gave ' + JSON.stringify(r)); }
  assert.equal(s.events.filter(e => e.ev === 'exit').length, 0, 'the engine restarted');
  await s.ask('write', { path: 'bad.sce', text: 'a = 1;\nb = )\n' });
  const f = await s.run('', 30000, 'run', { path: 'bad.sce' }); assert.match(f.out, /line 2/); assert.equal(f.error, true);
});
test('defines and uses functions and classdef', async () => {
  await s.run('function y = sq(x)\n  y = x.^2\nendfunction');
  assert.equal(tidy((await s.run('disp(sq(3))')).out), '9.');
  const c = await s.run('classdef Pt\n  properties\n    x = 1\n  end\n  methods\n    function r = twice()\n      r = this.x * 2\n    end\n  end\nend');
  assert.equal(c.error, false, c.out);
  assert.equal(tidy((await s.run('p = Pt(); disp(p.twice())')).out), '2.');
});
test('input() shows its prompt and takes an answer', async () => {
  const p = s.until(e => e.ev === 'input'); const r = s.run('n = input("How many? ")');
  assert.equal((await p).prompt, 'How many? ');
  await s.ask('answer', { text: '2+5' });
  assert.equal(tidy((await r).out), 'n =\n7.');
});
test('Stop ends an endless loop and keeps variables', async () => {
  const r = s.run('k = 0; while %t, k = k + 1; end');
  await s.until(e => e.ev === 'busy'); await new Promise(f => setTimeout(f, 700));
  await s.ask('interrupt', {});
  const d = await r; assert.equal(d.level, 0); assert.equal(d.why, 'stopped');
  assert.equal(tidy((await s.run('disp(k > 10)')).out), 'T');
});
test('pause shows its level and resume returns', async () => {
  assert.equal((await s.run('pause')).level, 1);
  assert.equal((await s.run('resume')).level, 0);
});
test('cuts off endless output but stays responsive', async () => {
  const r = s.run('while %t, mprintf("%s\\n", part("x", ones(1,200))); end');
  await s.until(e => e.ev === 'out' && e.stream === 'note', 40000);
  await s.ask('interrupt', {}); assert.equal((await r).level, 0);
});
test('lists user variables only, with exact special values', async () => {
  await s.run('clear; r=[1.5 %inf; %nan -2]; c=1+2*%i; b=[%t %f]; t="hi"; i8=int8(5); st.a=1; st.b="x"; ce={1,"q"}; po=1+%s; sp=sparse([1 0;0 2]); l=list(1,"b"); e=[];');
  const all = await s.ask('vars'); assert.equal(all.ok, true, all.error); const v = all.value; const by = Object.fromEntries(v.map((x: any) => [x.name, x]));
  assert.deepEqual(Object.keys(by).filter(k => k !== 'ans').sort(), ['b', 'c', 'ce', 'e', 'i8', 'l', 'po', 'r', 'sp', 'st', 't']);
  assert.equal(by.c.complex, true); assert.equal(by.i8.type, 'int8'); assert.equal(by.t.preview, 'hi');
  const g = await s.ask('var', { name: 'r', row: 1, col: 1, rows: 50, cols: 20 });
  assert.deepEqual(g.cells.flat(2), ['1.5', '%inf', '%nan', '-2']);
  assert.deepEqual((await s.ask('var', { name: 'b', row: 1, col: 1, rows: 5, cols: 5 })).cells.flat(2), ['%t', '%f']);
  assert.deepEqual((await s.ask('var', { name: 'c', row: 1, col: 1, rows: 5, cols: 5 })).cells.flat(2), ['1+2i']);
  assert.equal((await s.ask('var', { name: 'st', row: 1, col: 1, rows: 5, cols: 5 })).parts.length, 2);
});
test('works when user variables reuse helper or Scilab names', async () => {
  await s.run('clear; q = 11; r = 12; n = 13; i = 14; v = 15; size = 3; type = "t"; w = 16;');
  const a = await s.ask('vars'); assert.equal(a.ok, true, a.error);
  const by = Object.fromEntries(a.value.map((x: any) => [x.name, x]));
  for (const [k, x] of Object.entries({ q: '11', r: '12', n: '13', i: '14', v: '15', w: '16' })) assert.equal(by[k]?.preview, x, k);
  assert.match(by.size.type, /hides/);
  for (const [k, x] of [['q', '11'], ['r', '12']]) assert.deepEqual((await s.ask('var', { name: k, row: 1, col: 1, rows: 5, cols: 5 })).cells.flat(2), [x]);
  assert.equal(tidy((await s.run('disp(size)')).out), '3.'); await s.run('clear');
});
test('helpers leave ans and the last error alone', async () => {
  await s.run('41+1'); await s.run('error("mine")'); await s.ask('vars');
  assert.match((await s.run('disp(ans, lasterror())')).out, /42[\s\S]*mine/);
});
test('files round trip, detect conflicts and cannot leave the folder', async () => {
  const w = await s.ask('write', { path: 'd/a.sce', text: 'disp("é")' }); assert.equal(w.ok, true, w.error);
  assert.equal((await s.ask('read', { path: 'd/a.sce' })).text, 'disp("é")');
  assert.equal(tidy((await s.run('', 30000, 'run', { path: 'd/a.sce' })).out), '"é"');
  assert.equal((await s.ask('write', { path: 'd/a.sce', text: 'x', base: 'old' })).conflict, true);
  assert.equal((await s.ask('read', { path: '../../../etc/passwd' })).ok, false);
  await s.run('host("ln -s /etc/passwd leak")');
  assert.equal((await s.ask('read', { path: 'leak' })).ok, false);
});
test('window functions give a clear message and never hang', async () => {
  assert.match((await s.run('x_dialog("a","b")', 10000)).out, /not available in this app/);
  assert.match((await s.run('messagebox("hello")', 10000)).out, /\[message\] hello/);
});
test('completes names using the engine', async () => {
  const r = await s.ask('complete', { part: 'linsp' }); assert.ok([r.functions, r.macros].flat(3).includes('linspace'));
});
test('reads line and surface plots exactly, and says when it cannot', async () => {
  await s.run('clf(); x=0:0.5:2; plot(x,x.^2,"r--"); xtitle("T","X","Y"); legend("sq");');
  const f = await s.ask('fig', { fid: 0 }); assert.equal(f.ok, true, f.error); assert.equal(f.exact, true, f.why);
  const l = [f.axes].flat()[0].items[0]; assert.deepEqual(l.y.flat(), [0, 0.25, 1, 2.25, 4]); assert.equal([f.axes].flat()[0].title, 'T');
  await s.run('clf(); plot3d(1:3,1:4,rand(3,4));'); const g = await s.ask('fig', { fid: 0 }); assert.equal(g.exact, true, g.why); assert.equal([g.axes].flat()[0].items[0].z.flat().length, 12);
  await s.run('clf(); bar([1 2 3]);'); assert.equal((await s.ask('fig', { fid: 0 })).exact, false);
  for (const format of ['png', 'svg', 'pdf']) { const i = await s.ask('figimg', { fid: 0, format }); assert.equal(i.ok, true, i.error); assert.ok(i.base64.length > 500); }
});
test('quit starts a fresh engine', async () => {
  const ready = s.ready(); s.run('quit').catch(() => {}); await ready;
  assert.equal(tidy((await s.run('disp(3)')).out), '3.');
});

test('halt() shows its message and waits for Enter', async () => {
  const p = s.run('halt("Press Enter"); after = 3;'); const e = await s.until(e => e.ev === 'input'); assert.match(e.prompt, /Press Enter/); await s.ask('answer', { text: '' }); await p; assert.match((await s.run('disp(after)')).out, /3/);
});

test('Stop recovers when code reading the console swallowed the finish marker', async () => {
  const exits = s.events.filter(e => e.ev === 'exit').length;
  await s.run('kept = 12;'); const p = s.run('x = read(%io(1), 1, 1, "(a)");'); await new Promise(r => setTimeout(r, 1500)); await s.ask('interrupt'); const r = await p; assert.notEqual(r.why, 'limit'); assert.match((await s.run('disp(kept)')).out, /12/); assert.equal(s.events.filter(e => e.ev === 'exit').length, exits);
});

test('error messages never show the app\'s own functions', async () => {
  await s.ask('check', { code: 'b = )' }).catch(() => 0); const a = await s.run('b = [1 2'); await s.run(']'); const r = await s.run('undefined_name_1'); assert.doesNotMatch(r.out + a.out + r.err, /sw_/); assert.match(r.out + (r.err ?? ''), /undefined_name_1/i);
});

test('clc and tohome are sent as clear events, never as terminal codes', async () => {
  const at = s.events.length; for (const [c, n] of [['clc', 0], ['clc()', 0], ['clc(3)', 3], ['tohome', 0]] as const) { const r = await s.run(c); assert.doesNotMatch(r.out, /\x1b/); assert.equal(s.events.filter(e => e.ev === 'clear').at(-1)!.lines, n); } assert.equal(s.events.slice(at).filter(e => e.ev === 'clear').length, 4);
});
test('clear and close work in every usual form, in the console and in files', async () => {
  const has = async (n: string) => /T/.test((await s.run(`disp(exists("${n}") == 1)`)).out), figs = async () => tidy((await s.run('disp(size(winsid(), "*"))')).out);
  await s.run('a1 = 1; a2 = 2; a3 = 3;'); await s.run('clear a1'); assert.equal(await has('a1'), false); assert.equal(await has('a2'), true); await s.run('clear("a2")'); assert.equal(await has('a2'), false); await s.run('clear all'); assert.equal(await has('a3'), false);
  for (const c of ['close', 'close()', 'close(gcf())', 'close all', 'close("all")', 'close(winsid())']) { await s.run('close(winsid()); figure(); plot(1:2); figure(); plot(1:3);'); assert.equal(await figs(), '2.'); const r = await s.run(c); assert.equal(r.error, false, c + r.out); assert.equal(await figs(), /all|winsid/.test(c) ? '0.' : '1.', c); }
  await s.run('b1 = 1; plot(1:2)'); await s.ask('write', { path: 'top.sce', text: 'clc; clear all; close all\nb2 = exists("b1")\nmsg = "x; clear all"\nerror("stop here")' }); const r = await s.run('', 60000, 'run', { path: 'top.sce' }); assert.match(tidy(r.out), /b2\s*=\s*0\./); assert.match(r.out, /x; clear all/); assert.match(r.out, /stop here/); assert.doesNotMatch(r.out, /\/run\/sw|\/opt\/sw/); assert.equal(await figs(), '0.');
  await s.run('all = 4; keep = 5; clear all'); assert.equal(await has('keep'), true);
});
test('every number format leaves the app working', async () => {
  for (const f of ['"e"', '"e", 5', '"eng"', '"v", 4', '"v", 25', '"v", 10']) { await s.run(`format(${f}); fm = 1/3; close(winsid()); plot(1:3);`); assert.equal((await s.ask('vars', {}, 8000)).ok, true, f); const g = await s.ask('figs', {}, 8000); assert.equal(g.value[0].id, 0, f); const p = await s.ask('fig', { fid: 0 }, 8000); assert.equal(p.ok, true, f); assert.deepEqual([p.axes].flat()[0].items[0].y.flat(), [1, 2, 3], f); }
});
test('graphics settings can be changed through gcf() and gca()', async () => {
  const r = await s.run('close(winsid()); gcf().color_map = hot(8); gca().box = "on"; scf(3).figure_name = "Named"; disp(size(gcf(0 + 0 * 1).color_map, 1))'); const q = await s.run('disp(size(scf(0).color_map, 1))'); assert.doesNotMatch(r.out + q.out, /permanent/); assert.equal(tidy(q.out), '8.');
});
test('commands for desktop windows open a panel or explain, and never hang', async () => {
  const open = async (c: string, w: string) => { const r = await s.run(c, 8000); assert.equal(r.error, false, c + r.out); assert.equal(s.events.filter(e => e.ev === 'open').at(-1)?.what, w, c); }; await s.ask('write', { path: 'mine.sce', text: '1' });
  for (const [c, w] of [['doc plot', 'help;plot'], ['doc()', 'help;'], ['apropos fft', 'search;fft'], ['browsevar', 'vars;'], ['filebrowser()', 'files;'], ['browsehistory()', 'history;'], ['preferences()', 'settings;'], ['about()', 'about;'], ['xcos', 'xcos;'], ['edit mine.sce', 'file;mine.sce'], ['scinotes("new.sce")', 'new;new.sce'], ['editvar mine', 'var;mine']]) await open(c, w);
  for (const c of ['printsetupbox()', 'printfigure(0)', 'toprint(0)', 'demo_gui()', 'x_choices("a", list(list("b", 1, ["c" "d"])))', 'rubberbox()', 'wfir_gui()', 'playsnd(1:9)', 'edit("/etc/passwd")']) { const r = await s.run(c, 8000); assert.equal(r.error, true, c); assert.match(r.out, /not available in this app|your own folder|Sound cannot/, c); assert.doesNotMatch(r.out, /\/opt\/sw/, c); }
  assert.equal((await s.run('loadXcosLibs(); d = scicos_diagram();')).error, false);
});
