// The only process allowed to control containers and user storage. Runs as root on Linux.
// Listens on a Unix socket and accepts two requests, one per connection, as a single JSON line:
//   {"op":"open","user":"<id>"}  then the connection becomes that session's message stream
//   {"op":"wipe","user":"<id>"}  deletes that user's storage
import { createServer, type Socket } from 'node:net';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, chmodSync, chownSync, truncateSync, writeFileSync } from 'node:fs';
import { startContainer, removeContainer, pauseContainer, resumeContainer } from './container.ts';

const ROOT = process.env.SW_DATA ?? '/opt/scilab-web/data';
const SOCK = process.env.SW_SOCKET ?? '/run/scilab-web/manager.sock';
const MAX = Number(process.env.SW_MAX_SESSIONS ?? 3);
const QUOTA_MB = Number(process.env.SW_QUOTA_MB ?? 200);
const SOCKET_GID = Number(process.env.SW_SOCKET_GID ?? 0);
const NAME = process.env.SW_NAME ?? 'scilab-web'; // separates two managers on one computer, such as tests
const live = new Map<string, () => Promise<void>>();

const sh = (cmd: string, ...args: string[]) => execFileSync(cmd, args, { stdio: 'pipe' });
const image = (u: string) => `${ROOT}/users/${u}.img`;
const mountPoint = (u: string) => `${ROOT}/mnt/${u}`;

function isMounted(dir: string) {
  try { sh('mountpoint', '-q', dir); return true; } catch { return false; }
}

/** Each user gets a fixed-size file system, so the operating system enforces the quota. */
function openStorage(user: string): string {
  const img = image(user), dir = mountPoint(user);
  mkdirSync(`${ROOT}/users`, { recursive: true, mode: 0o700 });
  mkdirSync(dir, { recursive: true });
  if (!existsSync(img)) {
    writeFileSync(img + '.new', ''); chmodSync(img + '.new', 0o600);
    truncateSync(img + '.new', QUOTA_MB * 1024 * 1024);
    sh('mkfs.ext4', '-q', '-m', '0', '-E', 'root_owner=10001:10001', img + '.new');
    sh('mv', img + '.new', img);
  }
  if (!isMounted(dir)) sh('mount', '-o', 'loop,nodev,nosuid,noatime', img, dir);
  chownSync(dir, 10001, 10001);
  return dir;
}
function closeStorage(user: string) {
  if (isMounted(mountPoint(user))) sh('umount', mountPoint(user));
}

function open(user: string, sock: Socket, rest: Buffer) {
  const refuse = (error: string) => sock.end(JSON.stringify({ ev: 'refused', error }) + '\n');
  if (live.has(user)) return refuse('This account already has a session.');
  if (live.size >= MAX) return refuse('All engine sessions are in use. Try again in a few minutes.');
  let dir: string;
  const name = `${NAME}-${user}`;
  live.set(user, async () => {});
  try { dir = openStorage(user); } catch (e) {
    live.delete(user); console.error('storage', user, (e as Error).message);
    return refuse('Your storage could not be opened.');
  }
  const proc = startContainer(name, dir);
  let closed = false, errors = '', sent = 0, asleep = false, turn = Promise.resolve();
  const close = async () => {
    if (closed) return; closed = true;
    await removeContainer(name);
    try { closeStorage(user); } catch (e) { console.error('unmount', user, (e as Error).message); }
    live.delete(user); sock.destroy();
  };
  live.set(user, close);
  proc.stderr.on('data', d => { errors = (errors + d).slice(-2000); });
  proc.stdin.on('error', () => {});
  const lines = (d: Buffer) => { let n = 0; for (const b of d) if (b === 10) n++; return n; };
  const forward = (d: Buffer) => {
    sent += lines(d);
    // Steps run strictly in order, so input that arrives during a pause waits for the wake-up.
    turn = turn.then(async () => { if (closed) return; if (asleep) { asleep = false; if (!await resumeContainer(name)) console.error('wake', user); } if (!proc.stdin.write(d)) { sock.pause(); proc.stdin.once('drain', () => sock.resume()); } });
  };
  if (rest.length) forward(rest);
  sock.on('data', forward); proc.stdout.pipe(sock, { end: false });
  let tail = '';
  proc.stdout.on('data', d => {
    tail = (tail + d.toString('latin1')).slice(-200); const m = /\{"ev":"idle","seen":(\d+)\}\n$/.exec(tail); if (!m) return;
    const seen = Number(m[1]); turn = turn.then(async () => { if (!closed && !asleep && seen === sent) asleep = await pauseContainer(name); });
  });
  sock.on('close', close); sock.on('error', close);
  proc.on('error', e => { console.error('docker', e.message); close(); });
  proc.on('exit', code => {
    if (code && !closed) console.error(`session ${user} ended with ${code}: ${errors}`);
    if (!closed) sock.write(JSON.stringify({ ev: 'closed', reason: code === 137 ? 'The session used too much memory and was closed. Your files are safe.' : code ? 'The session closed unexpectedly. This can happen when code starts too many processes. Your files are safe.' : 'The session ended.' }) + '\n', () => close());
  });
}

const server = createServer(sock => {
  let head = Buffer.alloc(0);
  sock.on('error', () => {});
  const first = (d: Buffer) => {
    head = Buffer.concat([head, d]);
    const i = head.indexOf(10);
    if (i < 0) { if (head.length > 1000) sock.destroy(); return; }
    sock.off('data', first);
    let q: any; try { q = JSON.parse(head.subarray(0, i).toString()); } catch { return sock.destroy(); }
    if (typeof q.user !== 'string' || !/^[a-z0-9]{3,32}$/.test(q.user)) return sock.destroy();
    if (q.op === 'open') return open(q.user, sock, head.subarray(i + 1));
    if (q.op === 'wipe') {
      (live.get(q.user) ?? (async () => {}))().then(() => {
        try { closeStorage(q.user); rmSync(image(q.user), { force: true }); rmSync(mountPoint(q.user), { recursive: true, force: true }); sock.end('{"ok":true}\n'); }
        catch (e) { sock.end(JSON.stringify({ ok: false, error: (e as Error).message }) + '\n'); }
      });
      return;
    }
    sock.destroy();
  };
  sock.on('data', first);
});

async function stop() { await Promise.all([...live.values()].map(f => f())); process.exit(0); }
process.on('SIGTERM', stop); process.on('SIGINT', stop);

// A previous manager that crashed may have left sessions running.
for (const id of sh('docker', 'ps', '-aq', '--filter', 'label=scilab-web=session', '--filter', `name=^/?${NAME}-`).toString().split('\n').filter(Boolean)) sh('docker', 'rm', '-f', id);
mkdirSync(SOCK.replace(/\/[^/]+$/, ''), { recursive: true }); rmSync(SOCK, { force: true });
server.listen(SOCK, () => { chownSync(SOCK, 0, SOCKET_GID); chmodSync(SOCK, 0o660); console.log('manager ready', SOCK); });
