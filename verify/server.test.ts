// Starts its own manager and app server, then checks accounts, sessions, storage and isolation from the outside.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { rmSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { WebSocket } from 'ws';

const PORT = 8471, BASE = `http://localhost:${PORT}`, DATA = '/opt/scilab-web/test-data', STATE = '/opt/scilab-web/test-state';
const env = { ...process.env, SW_MODE: 'accounts', SW_PORT: String(PORT), SW_ORIGIN: BASE, SW_DATA: DATA, SW_STATE: STATE, SW_SOCKET: '/run/scilab-web-test/manager.sock', SW_NAME: 'swsrvtest', SW_MAX_SESSIONS: '2', SW_MAX_USERS: '3', SW_BEHIND_PROXY: '1', SW_QUOTA_MB: '60' };
let srv: ChildProcess;
const clean = () => { rmSync(STATE, { recursive: true, force: true }); for (const m of existsSync(DATA + '/mnt') ? readdirSync(DATA + '/mnt') : []) try { execFileSync('umount', [`${DATA}/mnt/${m}`], { stdio: 'pipe' }); } catch { /* not mounted */ } rmSync(DATA, { recursive: true, force: true }); };
before(async () => { clean(); srv = spawn('bash', ['deploy/start.sh'], { env, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise<void>((ok, no) => { srv.stdout!.on('data', d => String(d).includes('app ready') && ok()); setTimeout(() => no(new Error('server did not start')), 15000); }); });
after(async () => { srv.kill('SIGTERM'); await new Promise(r => srv.on('exit', r)); clean(); });

const post = (path: string, body: object, h: Record<string, string> = {}, method = 'POST') => fetch(BASE + path, { method, body: method === 'POST' ? JSON.stringify(body) : undefined, headers: { origin: BASE, ...h } });
const raw = (path: string, headers: Record<string, string>) => new Promise<{ status: number; body: string }>((ok, no) => { http.get({ host: '127.0.0.1', port: PORT, path, headers }, r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => ok({ status: r.statusCode!, body: b })); }).on('error', no); });
const person = async () => { const name = 'u' + randomBytes(4).toString('hex'), password = randomBytes(12).toString('hex'); const r = await post('/api/signup', { name, password }); assert.equal(r.status, 200, await r.clone().text()); return { name, password, cookie: r.headers.get('set-cookie')!.split(';')[0], full: r.headers.get('set-cookie')! }; };
class Tab {
  ws; n = 0; waits = new Map<number, (m: any) => void>(); evs: any[] = []; watch: [(e: any) => boolean, (e: any) => void][] = []; closed: Promise<number>;
  constructor(cookie: string, origin = BASE) { this.ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers: { cookie, origin } }); this.ws.on('error', () => {}); this.closed = new Promise(r => this.ws.on('close', r)); this.ws.on('message', d => { const m = JSON.parse(String(d)); if (!m.ev) { this.waits.get(m.id)?.(m); return; } this.evs.push(m); this.watch = this.watch.filter(([t, go]) => { if (!t(m)) return true; go(m); return false; }); }); }
  until(t: (e: any) => boolean, ms = 60000): Promise<any> { const had = this.evs.find(t); return had ? Promise.resolve(had) : new Promise((ok, no) => { const k = setTimeout(() => no(new Error('timed out, saw ' + JSON.stringify(this.evs.slice(-4)))), ms); this.watch.push([t, e => { clearTimeout(k); ok(e); }]); }); }
  ready() { return this.until(e => e.ev === 'ready' || (e.ev === 'joined' && e.ready)); }
  ask(op: string, q: object = {}): Promise<any> { const id = ++this.n; return new Promise((ok, no) => { const k = setTimeout(() => no(new Error(op + ' got no answer')), 60000); this.waits.set(id, m => { clearTimeout(k); ok(m); }); this.ws.send(JSON.stringify({ ...q, op, id })); }); }
  async run(code: string, ms = 60000) { const from = this.evs.length, id = this.n + 1; const r = await this.ask('exec', { code, echo: code }); assert.ok(r.ok, r.error); const d = await this.until(e => e.ev === 'done' && e.id === id, ms); return { ...d, out: this.evs.slice(from).filter(e => e.ev === 'out').map(e => e.text).join('') }; }
  close() { this.ws.close(); return this.closed; }
}
let a: Awaited<ReturnType<typeof person>>, b: typeof a, A: Tab, B: Tab;

test('refuses strangers, other sites and unknown host names', async () => {
  assert.equal((await (await fetch(BASE + '/api/me')).json()).user, null);
  assert.equal((await post('/api/signup', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await raw('/', { host: 'evil.example' })).status, 421);
  for (const p of ['/../server/app.ts', '/..%2f..%2fserver/app.ts', '/manual/..%2fhelp.db%00', '/manual/../../state/accounts.db', '/xcos/..%2f..%2fetc%2fpasswd']) assert.notEqual((await raw(p, { host: `localhost:${PORT}` })).status, 200, p);
  const t = new Tab(''); assert.equal(await t.closed, 1006);
});
test('accounts: weak passwords, taken names, wrong passwords and repeated guesses', async () => {
  a = await person(); b = await person(); assert.match(a.full, /HttpOnly; SameSite=Strict/);
  assert.equal((await post('/api/signup', { name: 'shorty', password: 'short' })).status, 400); assert.equal((await post('/api/signup', { name: a.name, password: 'x'.repeat(12) })).status, 409);
  assert.equal((await post('/api/signin', { name: a.name, password: a.password })).status, 200); assert.equal((await post('/api/signin', { name: a.name, password: 'wrong wrong' })).status, 401);
  let last = 0; for (let i = 0; i < 12; i++) last = (await post('/api/signin', { name: 'nobody-here', password: 'guess guess' })).status; assert.equal(last, 429);
  const x = new Tab(a.cookie, 'https://evil.example'); assert.equal(await x.closed, 1006);
});
test('two users get separate engines, variables and files, and a third is told to wait', async () => {
  A = new Tab(a.cookie); B = new Tab(b.cookie); await Promise.all([A.ready(), B.ready()]);
  await Promise.all([A.run('secret = 41; mputl("private A", "a.txt");'), B.run('other = 7;')]);
  assert.match((await B.run('disp(isdef("secret"), isfile("a.txt"))')).out, /F\s+F/);
  const c = await person(), C = new Tab(c.cookie); assert.match((await C.until(e => e.ev === 'ended')).reason, /in use/);
  const full = await post('/api/signup', { name: 'onemore', password: 'x'.repeat(12) }); assert.equal(full.status, 403); assert.match(await full.text(), /full/);
});
test('an idle session is paused, wakes quickly with its variables, and survives many naps', async () => {
  const name = execFileSync('docker', ['ps', '--filter', 'name=swsrvtest-', '--format', '{{.Names}}']).toString().trim().split('\n')[0]; const paused = () => execFileSync('docker', ['inspect', '--format', '{{.State.Paused}}', name]).toString().trim() === 'true';
  for (let i = 0; i < 4; i++) { await new Promise(r => setTimeout(r, 5200)); assert.ok(paused()); const t = Date.now(); const [x, y] = await Promise.all([A.run('disp(secret + 1000)'), B.run('disp(other + 1000)')]); assert.match(x.out, /1041/); assert.match(y.out, /1007/); assert.ok(Date.now() - t < 1500, String(Date.now() - t)); }
  assert.equal([...A.evs, ...B.evs].filter(e => e.ev === 'exit').length, 0); for (const gap of [3900, 4000, 4100]) { await new Promise(r => setTimeout(r, gap)); assert.match((await A.run('disp(secret)')).out, /41/); }
});
test('tabs of one user share a session, and a reload keeps the variables and the console', async () => {
  const A2 = new Tab(a.cookie); const j = await A2.until(e => e.ev === 'joined'); assert.ok(j.ready); assert.ok(j.log.some((l: any) => l.ev === 'echo' && l.text.includes('secret = 41')));
  assert.match((await A2.run('disp(secret + 1)')).out, /42/); await A.until(e => e.ev === 'echo' && e.text.includes('secret + 1')); await A2.close();
});
test('sealed off: no network, no host files, no root, engine files read-only', async () => {
  const r = await A.run(['[o, e] = http_get("http://1.1.1.1");'].join('\n')); assert.ok(r.error);
  await A.run('function show(c), [s, o] = host(c + " 2>&1"); mprintf("%s\\n", o); endfunction');
  const get = async (c: string) => (await A.run(`show("${c}")`)).out;
  assert.match(await get('id -u'), /10001/); assert.match(await get('cat /proc/net/dev | tail -n +3 | cut -d: -f1'), /^\s*lo\s*$/);
  assert.match(await get('ls /mnt /opt/scilab-web /var/run/docker.sock /host'), /(?:No such file|cannot access)/); assert.doesNotMatch(await get('ls /mnt'), /c|wsl/);
  assert.match(await get('touch /opt/scilab/x /etc/x'), /Read-only|denied/); assert.match(await get('cat /etc/shadow'), /denied/); for (const n of execFileSync('docker', ['ps', '--filter', 'name=swsrvtest-', '--format', '{{.Names}}']).toString().trim().split('\n')) assert.equal(execFileSync('docker', ['inspect', '--format', '{{.HostConfig.Runtime}} {{.HostConfig.NetworkMode}} {{.HostConfig.ReadonlyRootfs}} {{.Config.User}}', n]).toString().trim(), 'runsc none true user'); assert.doesNotMatch(await get('ps ax'), /node|dockerd/);
  await A.run('host("ln -s /etc/passwd leak.txt; ln -s / root");'); assert.match((await A.ask('read', { path: 'leak.txt' })).error, /outside/); assert.match((await A.ask('read', { path: 'root/etc/passwd' })).error, /outside/); assert.match((await A.ask('read', { path: '../../../etc/passwd' })).error, /outside|no longer/);
});
test('a backup taken while people work holds the accounts and both users\' files', async () => {
  await B.run('mputl("private B", "b.txt");'); const out = '/opt/scilab-web/test-backups'; rmSync(out, { recursive: true, force: true });
  try { execFileSync('bash', ['deploy/backup.sh'], { env: { ...env, SW_BACKUPS: out }, stdio: 'pipe' }); const day = out + '/' + readdirSync(out)[0]; assert.equal(readdirSync(out).length, 1); assert.ok(existsSync(day + '/accounts.db'));
    const all = readdirSync(day).filter(f => f.endsWith('.tar.gz')).map(f => execFileSync('tar', ['-xzOf', day + '/' + f, '--wildcards', './?.txt']).toString()).sort(); assert.deepEqual(all, ['private A\n', 'private B\n']);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
test('storage limit is enforced and the session survives it', async () => {
  await A.run('host("dd if=/dev/zero of=big.bin bs=1M count=100 2>/dev/null");'); const l = await A.ask('ls'); assert.ok(l.total < 62e6, String(l.total));
  const w = await A.ask('write', { path: 'more.txt', text: 'x'.repeat(3e6) }); assert.equal(w.ok, false); assert.match(w.error, /storage is full/); assert.equal((await A.ask('rm', { path: 'big.bin' })).ok, true); assert.equal((await A.ask('write', { path: 'more.txt', text: 'fine' })).ok, true);
});
test('an endless loop in one session does not disturb another', async () => {
  const loop = A.run('while %t, end'); await new Promise(r => setTimeout(r, 1000)); assert.match((await B.run('disp(6*8)')).out, /48/); await A.ask('interrupt'); assert.equal((await loop).why, 'stopped'); assert.match((await A.run('disp(secret)')).out, /41/);
});
test('starting too many processes harms only that session, and files survive', async () => {
  void A.run('host("for i in $(seq 600); do sleep 4 & done; wait");').catch(() => {}); const t = Date.now(); assert.match((await B.run('disp(6*7)')).out, /42/); assert.ok(Date.now() - t < 5000);
  const e = await A.until(e => e.ev === 'ended' || (e.ev === 'done' && e.id === A.n), 30000); if (e.ev === 'ended') { assert.match(e.reason, /files are safe/); await new Promise(r => setTimeout(r, 1500)); A = new Tab(a.cookie); await A.ready(); } assert.equal((await A.ask('read', { path: 'a.txt' })).text, 'private A\n'); assert.match((await B.run('disp(other)')).out, /7/);
});
test('running out of memory ends only that session, and files survive', async () => {
  const done = A.run('L = list(); for i = 1:60, L($+1) = rand(1, 8e6); end', 60000).catch(() => null); const end = await Promise.race([A.until(e => e.ev === 'exit' || e.ev === 'ended' || (e.ev === 'done' && e.error), 60000), done]); assert.ok(end); assert.match((await B.run('disp(other)')).out, /7/);
  if (A.ws.readyState !== 1) { await new Promise(r => setTimeout(r, 1500)); A = new Tab(a.cookie); } await A.until(e => e.ev === 'ready' || e.ready); const f = await A.ask('read', { path: 'a.txt' }); assert.equal(f.text, 'private A\n');
});
test('signing out ends the session, and deleting an account deletes its files', async () => {
  const images = () => readdirSync(DATA + '/users').length, n = images(); assert.equal((await post('/api/me', {}, { cookie: a.cookie }, 'DELETE')).status, 200); assert.equal(images(), n - 1); assert.equal(await A.closed, 4000);
  assert.equal((await (await fetch(BASE + '/api/me', { headers: { cookie: a.cookie } })).json()).user, null); assert.equal((await post('/api/signin', { name: a.name, password: a.password })).status, 401);
  assert.equal((await post('/api/signout', {}, { cookie: b.cookie })).status, 200); assert.equal(await B.closed, 4000); assert.equal((await (await fetch(BASE + '/api/me', { headers: { cookie: b.cookie } })).json()).user, null);
});
test('passwords and login tokens are not stored in readable form', () => { const db = readFileSync(STATE + '/accounts.db').toString('latin1') + (existsSync(STATE + '/accounts.db-wal') ? readFileSync(STATE + '/accounts.db-wal').toString('latin1') : ''); for (const s of [a.password, b.password, a.cookie.slice(3), b.cookie.slice(3)]) assert.ok(!db.includes(s)); });
