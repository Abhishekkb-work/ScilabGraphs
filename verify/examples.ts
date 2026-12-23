// Runs every example in the 2026.1.0 manual twice, once through the app's session and once in plain Scilab, and compares them.
//   node verify/examples.ts app|plain|recheck|again|report [workers]
// Results are appended to /opt/scilab-web/examples/*.jsonl, so an interrupted run continues where it stopped.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Session } from './client.ts';
import { IMAGE } from '../server/container.ts';

const DIR = '/opt/scilab-web/examples', LIMIT = 12; mkdirSync(DIR, { recursive: true });
const all: { page: string; section: string; n: number; code: string }[] = JSON.parse(readFileSync('/opt/scilab-web/help/examples.json', 'utf8'));
const [, , what, w = '3'] = process.argv; type Row = { i: number; out: string; err: string; how: string };
const read = (f: string) => new Map<number, Row>(existsSync(`${DIR}/${f}.jsonl`) ? readFileSync(`${DIR}/${f}.jsonl`, 'utf8').split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); return [r.i, r]; }) : []);
const save = (f: string, r: Row) => appendFileSync(`${DIR}/${f}.jsonl`, JSON.stringify({ ...r, out: r.out.slice(0, 200_000), err: r.err.slice(0, 20_000) }) + '\n');
// The same starting point for each example: no variables, no figures, fixed random seeds, default display settings.
const AFTER = 'clear; clearglobal; close(winsid()); mode(2); format("v", 10); ieee(0); funcprot(1); rand("uniform"); rand("seed", 0); grand("setsd", 0); lasterror(%t);';
/** Removes what changes from run to run by nature: temporary folders and blank lines. */
export const plainText = (s: string) => s.replace(/\x1b\[[\d;]*m/g, '').replace(/SCI_TMP_\w+/g, 'TMP').replace(/\/home\/user\/work|\/tmp\/w/g, 'DIR').split('\n').map(l => l.trimEnd()).filter(Boolean).join('\n');

async function viaApp(list: number[]) {
  let s: Session | null = null;
  for (const i of list) {
    if (!s) { s = new Session(undefined, { cpus: 1, memoryMb: 1800, pids: 256, runSeconds: LIMIT }); await s.ready(); await s.run(AFTER); }
    const at = s.events.length; let how = 'done'; let bad = false;
    try { const d = await Promise.race([s.run(all[i].code, (LIMIT + 9) * 1000), s.until(e => e.ev === 'input' || e.ev === 'exit', (LIMIT + 9) * 1000).then(e => ({ ev: e.ev }) as any)]); how = d.more ? 'more' : d.ev === 'input' ? 'input' : d.ev === 'exit' ? 'exit' : d.why === 'limit' ? 'timeout' : d.why ? 'exit' : 'done'; if (d.level > 0) how = 'pause'; } catch { how = 'timeout'; }
    const ev = s.events.slice(at).filter(e => e.ev === 'out'); save('app', { i, how, out: ev.filter(e => e.stream === 'out').map(e => e.text).join(''), err: ev.filter(e => e.stream === 'err').map(e => e.text).join('') });
    if (how !== 'done' && how !== 'more') bad = true; else { try { await s.run(AFTER, 20000); } catch { bad = true; } s.events.length = 0; } if (bad) { await s.close(); s = null; }
  }
  await s?.close();
}
function viaPlain(list: number[], to: string) {
  return new Promise<void>(done => {
    const name = 'swplain-' + process.pid + '-' + list[0];
    const p = spawn('docker', ['run', '--rm', '-i', '--name', name, '--network', 'none', '--cpus', '1', '--memory', '1800m', '--tmpfs', '/tmp:exec,mode=1777', '--tmpfs', '/home/user:exec,uid=10001', '-v', `${import.meta.dirname}/plain.py:/plain.py:ro`, '--entrypoint', 'python3', IMAGE, '-I', '/plain.py', String(LIMIT)], { stdio: ['pipe', 'pipe', 'inherit'] });
    createInterface(p.stdout).on('line', l => save(to, JSON.parse(l))); p.on('exit', () => done()); for (const i of list) p.stdin.write(JSON.stringify({ i, code: all[i].code, after: AFTER }) + '\n'); p.stdin.end();
  });
}
const same = (a: Row, b: Row) => plainText(a.out) === plainText(b.out) && plainText(a.err) === plainText(b.err);
const share = (list: number[]) => Array.from({ length: +w }, (_, k) => list.filter((_, j) => j % +w === k)).filter(l => l.length);
if (what === 'app') { const had = read('app'); await Promise.all(share(all.map((_, i) => i).filter(i => !had.has(i))).map(viaApp)); process.exit(0); }
// Runs the examples that did not match once more through the app, after the app has changed. The newest row counts.
else if (what === 'recheck') { const a = read('app'), p = read('plain'); await Promise.all(share([...p.keys()].filter(i => !a.has(i) || a.get(i)!.how !== 'done' || !same(a.get(i)!, p.get(i)!))).map(viaApp)); process.exit(0); }
else if (what === 'plain') { const had = read('plain'); await Promise.all(share(all.map((_, i) => i).filter(i => !had.has(i))).map(l => viaPlain(l, 'plain'))); }
else if (what === 'again') { const a = read('app'), p = read('plain'), had = read('again'); await Promise.all(share([...p.keys()].filter(i => a.has(i) && !had.has(i) && !same(a.get(i)!, p.get(i)!))).map(l => viaPlain(l, 'again'))); }
else if (what === 'report') {
  const a = read('app'), p = read('plain'), g = read('again'); const rows = all.map((e, i) => {
    const x = a.get(i), y = p.get(i), z = g.get(i); let status = 'missing';
    if (x && y) { if (x.how === 'more') status = 'incomplete-example'; else if (x.how === 'done' && y.how === 'done') status = same(x, y) ? (x.err ? 'same-error' : 'same') : z && !same(y, z) ? 'varies' : 'different'; else if (x.how === 'done') status = /desktop window|cannot be shown/i.test(x.err) ? 'needs-window' : y.how === 'timeout' ? 'plain-waits' : 'different'; else status = x.how === y.how || (x.how === 'input' && y.how === 'timeout') ? 'both-' + x.how : 'app-' + x.how; }
    return { page: e.page, section: e.section, n: e.n, status };
  });
  writeFileSync(`${DIR}/report.json`, JSON.stringify(rows)); const c: Record<string, number> = {}; rows.forEach(r => { c[r.status] = (c[r.status] ?? 0) + 1; }); console.log(all.length, c);
  for (const st of (w === '3' ? [] : w.split(','))) for (const [i, r] of rows.entries()) if (r.status === st) console.log(`#${i} ${r.section}/${r.page}.${r.n}\n   app   ${a.get(i)?.how} ${JSON.stringify(plainText((a.get(i)?.out ?? '') + '|' + (a.get(i)?.err ?? '')).slice(0, 260))}\n   plain ${p.get(i)?.how} ${JSON.stringify(plainText((p.get(i)?.out ?? '') + '|' + (p.get(i)?.err ?? '')).slice(0, 260))}`);
}
