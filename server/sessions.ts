// Keeps one engine session per user and shares it between that user's browser tabs.
import { connect, type Socket } from 'node:net';
import type { WebSocket } from 'ws';

const SOCK = process.env.SW_SOCKET ?? '/run/scilab-web/manager.sock';
const IDLE_MS = Number(process.env.SW_IDLE_MINUTES ?? 30) * 60_000;
const REPLAY = 200_000;
const OPS = new Set(['exec', 'run', 'interrupt', 'answer', 'restart', 'hello', 'vars', 'var', 'figs', 'fig', 'figimg', 'warm', 'complete', 'toolboxes', 'settings',
  'ls', 'read', 'write', 'mkdir', 'mv', 'rm', 'zip', 'xopen', 'xsave', 'xparams', 'xset', 'xsim', 'xexport']);

export class EngineSession {
  private sock: Socket; private tabs = new Set<WebSocket>(); private n = 0; private buf: Buffer[] = [];
  private asks = new Map<number, { tab: WebSocket; id: unknown }>();
  private log: string[] = []; private logSize = 0; private last = Date.now(); private timer;
  private state = { ready: false, busy: false, level: 0, version: '', input: null as string | null };
  user: string; private gone: () => void;

  constructor(user: string, gone: () => void) {
    this.user = user; this.gone = gone;
    this.sock = connect(SOCK);
    this.sock.write(JSON.stringify({ op: 'open', user }) + '\n');
    this.sock.on('data', d => this.data(d as Buffer));
    this.sock.on('error', () => this.end('The engine service is not running.'));
    this.sock.on('close', () => this.end('The session ended.'));
    this.timer = setInterval(() => { if (Date.now() - this.last > IDLE_MS && !this.state.busy) this.end('The session closed after 30 minutes without activity. Your files are safe, but variables were cleared.'); }, 15_000);
  }
  private data(d: Buffer) {
    let i: number;
    while ((i = d.indexOf(10)) >= 0) {
      this.buf.push(d.subarray(0, i)); const line = Buffer.concat(this.buf).toString(); this.buf = []; d = d.subarray(i + 1);
      let m: any; try { m = JSON.parse(line); } catch { continue; }
      this.message(m);
    }
    if (d.length) this.buf.push(d);
  }
  private message(m: any) {
    if (!m.ev) {
      const a = this.asks.get(m.id); if (!a) return;
      // "exec" answers first and finishes later, so its id is kept until "done".
      if (!a.tab || a.tab.readyState === 1) a.tab.send(JSON.stringify({ ...m, id: a.id }));
      if (!m.ok || m.more || !this.runs.has(m.id)) { this.asks.delete(m.id); this.runs.delete(m.id); }
      return;
    }
    if (m.ev === 'idle') return; // for the manager only
    const s = this.state;
    if (m.ev === 'ready') { s.ready = true; s.version = String(m.version); }
    if (m.ev === 'busy') s.busy = true;
    if (m.ev === 'input') s.input = String(m.prompt);
    if (m.ev === 'done') { s.busy = false; s.level = m.level; s.input = null; this.last = Date.now(); }
    if (m.ev === 'exit') { s.ready = false; s.busy = false; s.level = 0; s.input = null; }
    if (m.ev === 'refused' || m.ev === 'closed') return this.end(m.error ?? m.reason);
    if (m.ev === 'clear' && !m.lines) { this.log = []; this.logSize = 0; }
    if (m.ev === 'out' || (m.ev === 'clear' && m.lines)) this.keep(JSON.stringify(m));
    const a = m.id !== undefined ? this.asks.get(m.id) : undefined;
    for (const t of this.tabs) if (t.readyState === 1) t.send(JSON.stringify({ ...m, id: a && a.tab === t ? a.id : undefined }));
    if (m.ev === 'done' && a) { this.asks.delete(m.id); this.runs.delete(m.id); }
  }
  private runs = new Set<number>();
  private keep(line: string) {
    this.log.push(line); this.logSize += line.length;
    while (this.logSize > REPLAY && this.log.length > 1) this.logSize -= this.log.shift()!.length;
  }
  /** Records what the user typed so another tab, or a reload, shows the same console. */
  private echo(tab: WebSocket, text: string) {
    const line = JSON.stringify({ ev: 'echo', text, level: this.state.level });
    this.keep(line);
    for (const t of this.tabs) if (t !== tab && t.readyState === 1) t.send(line);
  }
  join(tab: WebSocket) {
    this.tabs.add(tab); this.last = Date.now();
    tab.send(JSON.stringify({ ev: 'joined', ...this.state, log: this.log.map(l => JSON.parse(l)) }));
    tab.on('close', () => this.tabs.delete(tab));
    tab.on('message', raw => {
      let q: any; try { q = JSON.parse(String(raw)); } catch { return; }
      if (q === null || typeof q !== 'object' || !OPS.has(q.op)) return;
      this.last = Date.now();
      const id = ++this.n; this.asks.set(id, { tab, id: q.id });
      if (q.op === 'exec' || q.op === 'run' || q.op === 'xsim') { this.runs.add(id); if (typeof q.echo === 'string') this.echo(tab, q.echo.slice(0, 100_000)); }
      delete q.echo;
      this.sock.write(JSON.stringify({ ...q, id }) + '\n');
    });
  }
  private over = false;
  end(reason: string) {
    if (this.over) return; this.over = true;
    clearInterval(this.timer); this.sock.destroy(); this.gone();
    for (const t of this.tabs) { t.send(JSON.stringify({ ev: 'ended', reason })); t.close(4000, 'ended'); }
  }
}

const sessions = new Map<string, EngineSession>();
export function joinSession(user: string, tab: WebSocket) {
  let s = sessions.get(user);
  if (!s) { s = new EngineSession(user, () => { if (sessions.get(user) === s) sessions.delete(user); }); sessions.set(user, s); }
  s.join(tab);
}
export function endSession(user: string) { sessions.get(user)?.end('Signed out.'); }
export function wipeUser(user: string): Promise<void> {
  endSession(user);
  return new Promise((ok, no) => {
    const c = connect(SOCK); let d = '';
    c.write(JSON.stringify({ op: 'wipe', user }) + '\n');
    c.on('data', x => { d += x; }); c.on('error', no);
    c.on('close', () => { try { JSON.parse(d).ok ? ok() : no(new Error('wipe failed')); } catch { no(new Error('wipe failed')); } });
  });
}
