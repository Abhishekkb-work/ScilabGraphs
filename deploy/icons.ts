// Draws the PNG icons from icon.svg with the test browser.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const dir = new URL('../web/public/', import.meta.url).pathname, svg = readFileSync(dir + 'icon.svg', 'utf8'); const b = await chromium.launch();
for (const n of [192, 512]) { const p = await b.newPage({ viewport: { width: n, height: n } }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`); writeFileSync(`${dir}icon-${n}.png`, await p.screenshot()); }
await b.close();
