// Runs requests against a fresh session, one per line of standard input: Scilab code, or a JSON request.
import { readFileSync } from 'node:fs';
import { Session } from './client.ts';
const s = new Session(); await s.ready();
for (const a of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
  const t = Date.now();
  if (a.startsWith('{')) { const q = JSON.parse(a); console.log('?', a.slice(0, 80), JSON.stringify(await s.ask(q.op, q)).slice(0, 2500), Date.now() - t, 'ms'); }
  else console.log('>', a.slice(0, 80), JSON.stringify((await s.run(a)).out).slice(0, 1500), Date.now() - t, 'ms');
}
await s.close(); process.exit(0);
