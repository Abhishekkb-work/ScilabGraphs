// Data files, toolboxes, and the areas this app says are unavailable, each checked through a real session.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Session, tidy } from './client.ts';
const s = new Session(); before(() => s.ready()); after(() => s.close());
const yes = async (setup: string, checks: string[]) => { const r = await s.run(setup); assert.equal(r.error, false, r.out); for (const c of checks) assert.equal(tidy((await s.run(`disp(${c})`)).out), 'T', c); };
const xml = (f: string, part: string) => execFileSync('python3', ['-I', '-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]).decode())', `${s.work}/${f}`, part]).toString();
test('CSV: numbers, text, separators and special values', () => yes(`A = [1.5 -2; %inf %nan; 1e-300 3]; csvWrite(A, "a.csv"); B = csvRead("a.csv"); csvWrite(["x" "é, y"; "1" "2"], "s.csv", ";"); S = csvRead("s.csv", ";", [], "string");`, ['and(A(:,1) == B(:,1))', 'isnan(B(2,2)) & B(3,2) == 3', 'S(1,2) == "é, y"']));
test('text files and Scilab data files', () => yes(`mputl(["one"; "två"], "t.txt"); L = mgetl("t.txt"); z = [1+2*%i 3]; c = {1, "a"}; st = struct("k", int8(5)); save("d.sod", "z", "c", "st"); clear z c st; load("d.sod");`, ['and(L == ["one"; "två"])', 'and(z == [1+2*%i 3])', 'c{2} == "a"', 'st.k == int8(5) & typeof(st.k) == "int8"']));
test('XLSX: Scilab reads back what it wrote, and the file holds the same numbers', async () => {
  await yes(`X = [1 2.5; -3 4]; xlsxWrite(X, "x.xlsx"); Y = xlsxRead("x.xlsx"); xlsxWrite({"name", 7}, "c.xlsx"); C = xlsxRead("c.xlsx", "conversion", "cell"); R = xlsxRead("x.xlsx", "range", "B1:B2");`, ['and(X == Y)', 'C{1} == "name" & C{2} == 7', 'and(R == [2.5; 4])']);
  const v = [...xml('x.xlsx', 'xl/worksheets/sheet1.xml').matchAll(/<v>([^<]+)<\/v>/g)].map(m => +m[1]); assert.deepEqual(v, [1, 2.5, -3, 4]);
});
for (const k of ['parquet', 'arrow']) test(`${k}: table round trip and file signature`, async () => {
  await yes(`t = table(["a"; "b"; "c"], [1.5; -2; 1e10], [%t; %f; %t], "VariableNames", ["n", "v", "b"]); parquetWrite("t.${k}", t); u = parquetRead("t.${k}");`, ['and(u.n == t.n)', 'and(u.v == t.v)', 'and(u.b == t.b)', 'and(u.Properties.VariableNames == ["n" "v" "b"])']);
  const head = readFileSync(`${s.work}/t.${k}`).subarray(0, 6).toString('latin1'); assert.match(head, k === 'parquet' ? /^PAR1/ : /^ARROW1/);
});
test('toolbox: install from an uploaded package, load, use, and remove', async () => {
  // The package holds the plain Scilab functions of the skeleton toolbox that ships with Scilab, so nothing is downloaded.
  const b = await s.run(`d = "pk/toolbox_skeleton"; mkdir(d + "/etc"); mkdir(d + "/macros"); src = SCI + "/contrib/toolbox_skeleton/"; copyfile(src + "macros/scilab_sum.sci", d + "/macros/scilab_sum.sci"); copyfile(src + "DESCRIPTION", d + "/DESCRIPTION");
genlib("toolbox_skeletonlib", d + "/macros", %t);
mputl(["toolbox_skeletonlib = lib(get_absolute_file_path(""toolbox_skeleton.start"") + ""../macros"");"], d + "/etc/toolbox_skeleton.start");
mputl("exec(get_absolute_file_path(""loader.sce"") + ""etc/toolbox_skeleton.start"", -1);", d + "/loader.sce"); cd("pk"); compress("../tbx.zip", "toolbox_skeleton"); cd("..");`);
  const i = await s.run('atomsInstall("tbx.zip")'); const l = await s.ask('toolboxes'); assert.equal([l.installed].flat(3)[0]?.name, 'toolbox_skeleton', b.out + i.out);
  const g = await s.run('atomsLoad("toolbox_skeleton"); disp(scilab_sum(20, 22))'); assert.match(g.out, /42/); const x = await s.run('atomsRemove("toolbox_skeleton");'); assert.match(x.out, /next Scilab start/); const up = s.until(e => e.ev === 'ready'); await s.ask('restart'); await up; assert.equal([(await s.ask('toolboxes')).installed].flat(3).length, 0, x.out);
});
test('unavailable areas stop with an error instead of a wrong result', async () => {
  for (const c of ['http_get("https://www.scilab.org")', 'x_mdialog("a", "b", "c")', 'uigetfile()', 'messagebox("hi", "modal", "info", ["Yes" "No"]); error("shown")']) { const r = await s.run(c); assert.equal(r.error, true, c + r.out); }
  assert.match((await s.run('atomsSystemUpdate()')).out, /did not check the latest modules/); // Scilab's own warning when ATOMS is offline
  const r = await s.run('ilib_verbose(0); f = ["int twice(double *a, double *b) {*b = 2 * *a; return 0;}"]; mputl(f, "tw.c"); ilib_for_link("twice", "tw.c", [], "c");'); assert.equal(r.error, true, r.out);
});
