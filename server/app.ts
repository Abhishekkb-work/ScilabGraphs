// Web server: static app, sign-in, help search and the browser side of engine sessions. Never runs user code.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { WebSocketServer } from 'ws';
import { Accounts, Problem } from './accounts.ts';
import { joinSession, endSession, wipeUser } from './sessions.ts';

const MODE = process.env.SW_MODE === 'accounts' ? 'accounts' : 'local';
const PORT = Number(process.env.SW_PORT ?? 8470);
const ORIGIN = process.env.SW_ORIGIN ?? `http://localhost:${PORT}`;
// Without accounts anyone who can reach the port owns the session, so that mode never leaves this computer.
const HOST = MODE === 'accounts' ? (process.env.SW_HOST ?? '127.0.0.1') : '127.0.0.1';
const DIST = process.env.SW_DIST ?? new URL('../web/dist', import.meta.url).pathname;
const HELP = process.env.SW_HELP ?? '/opt/scilab-web/help';
const XCOS = process.env.SW_XCOS ?? '/opt/scilab-web/xcos';
const STATE = process.env.SW_STATE ?? '/opt/scilab-web/state';
const SIGNUP = process.env.SW_SIGNUP !== 'closed';
const PROXY = process.env.SW_BEHIND_PROXY === '1';
const LOCAL_ORIGINS = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`];
const origins = MODE === 'local' ? LOCAL_ORIGINS : [ORIGIN];
const hosts = origins.map(o => new URL(o).host);

mkdirSync(STATE, { recursive: true });
const accounts = MODE === 'accounts' ? new Accounts(join(STATE, 'accounts.db'), Number(process.env.SW_MAX_USERS || Infinity)) : null;
const helpDb = existsSync(join(HELP, 'help.db')) ? new DatabaseSync(join(HELP, 'help.db'), { readOnly: true }) : null;

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

function cookie(req: IncomingMessage) { return /(?:^|;\s*)sw=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]; }
function user(req: IncomingMessage) { return MODE === 'local' ? { id: 'owner', name: 'This computer' } : accounts!.who(cookie(req)); }
function ip(req: IncomingMessage) { return (PROXY && String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim()) || req.socket.remoteAddress || ''; }
function setCookie(res: ServerResponse, v: string, age: number) {
  res.setHeader('Set-Cookie', `sw=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${ORIGIN.startsWith('https') ? '; Secure' : ''}`);
}
function json(res: ServerResponse, status: number, body: unknown) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
async function body(req: IncomingMessage) {
  let s = ''; for await (const c of req) { s += c; if (s.length > 10_000) throw new Problem(413, 'Too large.'); }
  try { const v = JSON.parse(s || '{}'); return v && typeof v === 'object' ? v : {}; } catch { throw new Problem(400, 'Bad request.'); }
}

function searchHelp(q: string) {
  const words = q.toLowerCase().match(/[\p{L}\p{N}_%]+/gu)?.slice(0, 8) ?? [];
  if (!helpDb || !words.length) return [];
  const match = words.map((w, i) => `"${w}"${i === words.length - 1 ? '*' : ''}`).join(' ');
  // An exact function name always comes first, then title matches, then text matches.
  return helpDb.prepare(`SELECT p.id, p.title, p.purpose, p.section, snippet(f, 3, '', '', ' … ', 14) AS bit FROM f JOIN pages p ON p.rowid=f.rowid
    WHERE f MATCH ? ORDER BY (lower(p.title)=?) DESC, bm25(f, 20, 8, 5, 1) LIMIT 40`).all(match, q.trim().toLowerCase());
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const path = url.pathname, me = user(req);
  if (req.method !== 'GET' && !origins.includes(req.headers.origin ?? '')) throw new Problem(403, 'Requests from other sites are not allowed.');
  if (path === '/api/me' && req.method === 'GET') return json(res, 200, { mode: MODE, signup: SIGNUP, user: me && { name: me.name } });
  if (path === '/api/help' && req.method === 'GET') return json(res, 200, searchHelp((url.searchParams.get('q') ?? '').slice(0, 200)));
  if (MODE === 'accounts' && req.method === 'POST') {
    if (path === '/api/signup') {
      if (!SIGNUP) throw new Problem(403, 'New accounts are closed.');
      const b = await body(req); setCookie(res, await accounts!.signUp(b.name, b.password, ip(req)), 14 * 86400); return json(res, 200, {});
    }
    if (path === '/api/signin') { const b = await body(req); setCookie(res, await accounts!.signIn(b.name, b.password, ip(req)), 14 * 86400); return json(res, 200, {}); }
    if (path === '/api/signout') { const c = cookie(req); if (c) accounts!.signOut(c); if (me) endSession(me.id); setCookie(res, '', 0); return json(res, 200, {}); }
  }
  if (path === '/api/me' && req.method === 'DELETE' && MODE === 'accounts' && me) {
    await wipeUser(me.id); accounts!.remove(me.id); setCookie(res, '', 0); return json(res, 200, {});
  }
  throw new Problem(404, 'Not found.');
}

function file(res: ServerResponse, root: string, path: string, cache: string) {
  const full = normalize(join(root, path));
  if (!full.startsWith(normalize(root)) || !existsSync(full) || !statSync(full).isFile()) return false;
  res.writeHead(200, { 'Content-Type': TYPES[extname(full)] ?? 'application/octet-stream', 'Content-Length': statSync(full).size, 'Cache-Control': cache });
  createReadStream(full).pipe(res); return true;
}

const server = createServer(async (req, res) => {
  res.setHeader('Content-Security-Policy', CSP); res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (ORIGIN.startsWith('https')) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    // Refusing unknown host names stops other sites from reaching a local server through DNS tricks.
    if (!hosts.includes(req.headers.host ?? '')) { res.writeHead(421); return void res.end('Unknown host'); }
    const url = new URL(req.url ?? '/', ORIGIN); let path: string;
    try { path = decodeURIComponent(url.pathname); } catch { throw new Problem(400, 'Bad address.'); }
    if (path.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new Problem(405, 'Not allowed.');
    if (path.startsWith('/manual/')) { if (file(res, HELP, path.slice(8), 'public, max-age=86400')) return; throw new Problem(404, 'Not found.'); }
    if (path.startsWith('/xcos/')) { if (file(res, XCOS, path.slice(6), 'public, max-age=86400')) return; throw new Problem(404, 'Not found.'); }
    if (file(res, DIST, path === '/' ? 'index.html' : path, path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')) return;
    throw new Problem(404, 'Not found.');
  } catch (e) {
    if (e instanceof Problem) return json(res, e.status, { error: e.message });
    console.error(e); if (!res.headersSent) json(res, 500, { error: 'Something went wrong on the server.' }); else res.destroy();
  }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 });
server.on('upgrade', (req, sock, head) => {
  const me = user(req);
  const ok = req.url === '/ws' && hosts.includes(req.headers.host ?? '') && origins.includes(req.headers.origin ?? '');
  if (!ok || !me) { sock.end(`HTTP/1.1 ${ok ? '401 Unauthorized' : '403 Forbidden'}\r\n\r\n`); return; }
  wss.handleUpgrade(req, sock, head, ws => { ws.on('error', () => {}); joinSession(me.id, ws); });
});
server.listen(PORT, HOST, () => console.log(`app ready ${ORIGIN} (${MODE}, listening on ${HOST})`));
