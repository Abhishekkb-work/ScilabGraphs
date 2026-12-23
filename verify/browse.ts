// Opens the running app in a test browser, runs the steps in a script file, and saves screenshots. For manual checks.
import { chromium } from 'playwright';
const [, , script, out = '/tmp'] = process.argv; const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1366, height: 820 } });
page.on('console', m => { if (m.type() === 'error') console.log('console error:', m.text()); }); page.on('pageerror', e => console.log('page error:', e.message));
const shot = (n: string) => page.screenshot({ path: `${out}/${n}.png` }); const f = (await import(script)).default; try { await f(page, shot, b); } catch (e) { console.log('FAILED', (e as Error).message.slice(0, 900)); await shot('failed'); } await b.close();
