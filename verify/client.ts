// Talks to one sealed engine session directly, for tests.
import { mkdtempSync, chmodSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { startContainer, removeContainer, type Limits } from '../server/container.ts';

export class Session {
  name = 'swtest-' + randomBytes(5).toString('hex');
  work: string; proc; n = 0; events: any[] = []; text = ''; err = '';
  private wait = new Map<number, (r: any) => void>();
  private watch: { test: (e: any) => boolean; go: (e: any) => void }[] = [];
  constructor(work?: string, limits?: Limits) {
    this.work = work ?? mkdtempSync('/tmp/swwork-');
    chmodSync(this.work, 0o777);
    this.proc = startContainer(this.name, this.work, limits);
    let buf = '';
    this.proc.stdout.on('data', d => {
      buf += d;
      for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) this.take(JSON.parse(buf.slice(0, i)));
    });
    this.proc.stderr.on('data', d => { this.err += d; });
  }
  private take(m: any) {
    if (m.ev) {
      this.events.push(m);
      if (m.ev === 'out') this.text += m.text;
      for (const w of [...this.watch]) if (w.test(m)) { this.watch.splice(this.watch.indexOf(w), 1); w.go(m); }
    } else this.wait.get(m.id)?.(m);
  }
  until(test: (e: any) => boolean, ms = 60000): Promise<any> {
    return new Promise((go, no) => {
      const t = setTimeout(() => no(new Error('timed out; last output: ' + this.text.slice(-300) + this.err.slice(-300))), ms);
      this.watch.push({ test, go: e => { clearTimeout(t); go(e); } });
    });
  }
  ask(op: string, q: object = {}, ms = 60000): Promise<any> {
    const id = ++this.n;
    return new Promise((go, no) => {
      const t = setTimeout(() => no(new Error(`${op} got no answer; ${this.err.slice(-300)}`)), ms);
      this.wait.set(id, r => { clearTimeout(t); go(r); });
      this.proc.stdin.write(JSON.stringify({ ...q, id, op }) + '\n');
    });
  }
  /** Runs code and returns what Scilab printed. */
  async run(code: string, ms = 60000, op = 'exec', q: object = { code }) {
    const id = this.n + 1; this.text = '';
    const done = this.until(e => e.ev === 'done' && e.id === id, ms);
    done.catch(() => {});
    const r = await this.ask(op, q, ms);
    if (!r.ok || r.more) return { ...r, out: '' };
    return { ...(await done), more: false, out: this.text };
  }
  ready() { return this.until(e => e.ev === 'ready'); }
  close() { this.proc.stdin.end(); return removeContainer(this.name); }
}
/** Output with blank lines and side spaces removed. */
export const tidy = (s: string) => s.split('\n').map(l => l.trim()).filter(Boolean).join('\n');
