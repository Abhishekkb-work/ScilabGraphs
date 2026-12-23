// Opens every example diagram that ships with Scilab through the editor's own code, saves and reopens it, and simulates it.
// The same file is also simulated directly in plain Scilab. Writes /opt/scilab-web/examples/diagrams.json
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { Session } from './client.ts';
import { fromEngine, toEngine } from '../web/src/xmodel.ts';
import { IMAGE } from '../server/container.ts';
const W = Number(process.argv[2] ?? 3), LIMIT = 20, SCI = '/opt/scilab-web/build/scilab/share/scilab', files = execFileSync('sh', ['-c', `cd ${SCI}/modules && find . -name '*.zcos' -o -name '*.xcos' -o -name '*.ssp' | sort`]).toString().trim().split('\n').map(f => f.slice(2));
const rows: any[] = []; const shape = (d: any) => [d.blocks.length, d.links.length, d.context.join('\n'), d.tf, JSON.stringify(d.blocks.map((b: any) => [b.name, b.exprs, Math.round(b.x), Math.round(b.y)]).sort()), JSON.stringify(d.links.map((l: any) => [l.type, l.from.k, l.to.k]).sort())];
async function worker(k: number) {
  let s: Session | null = null;
  for (const [i, f] of files.entries()) { if (i % W !== k) continue; const r: any = { file: f }; rows.push(r);
    try {
      if (!s) { s = new Session(undefined, { cpus: 1, memoryMb: 1800, pids: 256, runSeconds: LIMIT }); await s.ready(); } const name = 'd' + i + f.slice(f.lastIndexOf('.')); execFileSync('install', ['-m', '666', `${SCI}/modules/${f}`, `${s.work}/${name}`]);
      const o = await s.ask('xopen', { path: name }); r.open = o.ok ? 'ok' : o.error; if (!o.ok) continue; const d = fromEngine(o); r.blocks = d.blocks.length; r.links = d.links.length; r.skipped = [o.skipped].flat(9).filter(Boolean).length; r.lost = [o.links].flat(9).filter(Boolean).length - d.links.length; r.names = [...new Set(d.blocks.map(b => b.name))];
      for (const ext of ['zcos', 'ssp']) { const v = await s.ask('xsave', { path: `o${i}.${ext}`, diagram: toEngine(d) }); const e = v.ok ? await s.ask('xopen', { path: `o${i}.${ext}` }) : v; const a = shape(d), b = e.ok ? shape(fromEngine(e)) : []; const bad = ['blocks', 'links', 'context', 'time', 'settings', 'wiring'].filter((_, j) => a[j] !== b[j]); r[ext] = !e.ok ? e.error : bad.length ? 'changed: ' + bad.join() : 'ok'; }
      const from = s.events.length; const x = await s.run('', (LIMIT + 9) * 1000, 'xsim', { diagram: toEngine(d) }); const t = s.events.slice(from).filter(e => e.ev === 'out').map(e => e.text).join('').trim(); r.sim = !x.ok && x.ok !== undefined ? x.error : x.why === 'limit' ? 'long' : x.error ? 'error: ' + t.slice(0, 200) : x.why ? x.why : 'ok'; if (x.why && x.why !== 'limit') throw new Error(x.why); await s.run('clear; close(winsid());');
    } catch (e) { r.sim ??= 'lost: ' + (e as Error).message.slice(0, 120); await s?.close(); s = null; }
  } await s?.close();
}
function plain(k: number) {
  const mine = files.map((f, i) => [i, f] as const).filter(([i]) => i % W === k).map(([i, f]) => ({ i, code: `sw_ok = execstr("scs_m = xcosDiagramToScilab(SCI + ""/modules/${f}""); xcos_simulate(scs_m, 4);", "errcatch"); if sw_ok <> 0 then mprintf("ERR:%s", strcat(lasterror(), " ")); else mprintf("FINE"); end`, after: 'clear; close(winsid());' }));
  return new Promise<void>(async done => { const { spawn } = await import('node:child_process'); const p = spawn('docker', ['run', '--rm', '-i', '--network', 'none', '--cpus', '1', '--memory', '1800m', '--tmpfs', '/tmp:exec,mode=1777', '--tmpfs', '/home/user:exec,uid=10001', '-v', `${import.meta.dirname}/plain.py:/plain.py:ro`, '--entrypoint', 'python3', IMAGE, '-I', '/plain.py', String(LIMIT)], { stdio: ['pipe', 'pipe', 'inherit'] }); let b = ''; p.stdout.on('data', d => { b += d; }); p.on('exit', () => { for (const l of b.split('\n').filter(Boolean)) { const m = JSON.parse(l); direct.set(m.i, m.how === 'timeout' ? 'long' : m.how !== 'done' ? m.how : m.out.includes('FINE') ? 'ok' : 'error: ' + (m.out + m.err).replace(/^[\s\S]*ERR:/, '').slice(0, 200)); } done(); }); for (const x of mine) p.stdin.write(JSON.stringify(x) + '\n'); p.stdin.end(); });
}
const direct = new Map<number, string>(); void spawnSync; await Promise.all(Array.from({ length: W }, (_, k) => [worker(k), plain(k)]).flat());
for (const r of rows) r.direct = direct.get(files.indexOf(r.file)) ?? 'missing'; rows.sort((a, b) => a.file.localeCompare(b.file)); writeFileSync('/opt/scilab-web/examples/diagrams.json', JSON.stringify(rows, null, 1));
const n = (f: (r: any) => boolean) => rows.filter(f).length; console.log(`${rows.length} diagrams; opened ${n(r => r.open === 'ok')}; zcos kept ${n(r => r.zcos === 'ok')}; ssp kept ${n(r => r.ssp === 'ok')}; simulated ${n(r => r.sim === 'ok')}; long in both ${n(r => r.sim === 'long' && r.direct === 'long')}; direct ok ${n(r => r.direct === 'ok')}`);
for (const r of rows) if (r.open !== 'ok' || r.zcos !== 'ok' || r.ssp !== 'ok' || r.sim !== 'ok' || r.direct !== 'ok' || r.lost || r.skipped) console.log(JSON.stringify({ ...r, names: undefined })); process.exit(0);
