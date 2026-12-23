// Accounts for the public mode. Passwords are stored only as scrypt hashes, and session cookies only as SHA-256 hashes.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>;
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const DAYS = 14;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export class Problem extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }

export class Accounts {
  private db: DatabaseSync; private tries = new Map<string, { n: number; until: number }>();
  private max: number;
  constructor(path: string, max = Infinity) {
    this.max = max;
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, salt BLOB NOT NULL, hash BLOB NOT NULL, made INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS logins(token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ends INTEGER NOT NULL);`);
  }
  private limit(key: string, max: number, minutes: number) {
    const now = Date.now(); const t = this.tries.get(key);
    if (this.tries.size > 10_000) for (const [k, v] of this.tries) if (v.until < now) this.tries.delete(k);
    if (!t || t.until < now) { this.tries.set(key, { n: 1, until: now + minutes * 60_000 }); return; }
    if (++t.n > max) throw new Problem(429, 'Too many attempts. Wait a few minutes, then try again.');
  }
  private login(user: string) {
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM logins WHERE ends < ?').run(Date.now());
    this.db.prepare('INSERT INTO logins VALUES(?,?,?)').run(sha(token), user, Date.now() + DAYS * 86_400_000);
    return token;
  }
  private read(name: unknown, pass: unknown): [string, string] {
    if (typeof name !== 'string' || !/^[A-Za-z0-9_-]{3,30}$/.test(name)) throw new Problem(400, 'Use 3 to 30 letters, numbers, dashes or underscores for the user name.');
    if (typeof pass !== 'string' || pass.length < 10 || pass.length > 200) throw new Problem(400, 'Use a password of at least 10 characters.');
    return [name.toLowerCase(), pass];
  }
  async signUp(name: unknown, pass: unknown, ip: string) {
    const [n, p] = this.read(name, pass); this.limit('up:' + ip, 5, 60);
    if (this.db.prepare('SELECT 1 FROM users WHERE name=?').get(n)) throw new Problem(409, 'That user name is taken.');
    if ((this.db.prepare('SELECT count(*) AS n FROM users').get() as any).n >= this.max) throw new Problem(403, 'This site is full, so new accounts are closed for now.');
    const id = randomBytes(10).toString('hex'), salt = randomBytes(16);
    const hash = await kdf(p, salt, 32, COST);
    try { this.db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(id, n, salt, hash, Date.now()); }
    catch { throw new Problem(409, 'That user name is taken.'); }
    return this.login(id);
  }
  async signIn(name: unknown, pass: unknown, ip: string) {
    const n = String(name ?? '').toLowerCase().slice(0, 30), p = String(pass ?? '').slice(0, 200);
    this.limit('in:' + ip, 30, 15); this.limit('in:' + n, 10, 15);
    const u = this.db.prepare('SELECT id,salt,hash FROM users WHERE name=?').get(n) as any;
    // The same work is done for unknown names, so timing does not reveal which names exist.
    const h = await kdf(p, u ? Buffer.from(u.salt) : randomBytes(16), 32, COST);
    if (!u || !timingSafeEqual(h, Buffer.from(u.hash))) throw new Problem(401, 'The user name or password is not right.');
    return this.login(u.id);
  }
  who(token: string | undefined): { id: string; name: string } | null {
    if (!token) return null;
    return (this.db.prepare('SELECT users.id,users.name FROM logins JOIN users ON users.id=logins.user WHERE token=? AND ends>?').get(sha(token), Date.now()) as any) ?? null;
  }
  signOut(token: string) { this.db.prepare('DELETE FROM logins WHERE token=?').run(sha(token)); }
  remove(id: string) { this.db.prepare('DELETE FROM users WHERE id=?').run(id); }
}
