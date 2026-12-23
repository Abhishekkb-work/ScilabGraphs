// Puts the app's drawing beside Scilab's own picture of the same figure, at the same size, for comparison by eye.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { Session } from './client.ts';
const out = process.argv[2] ?? '/tmp/plots'; mkdirSync(out, { recursive: true });
const CASES: Record<string, string> = {
  surface: 'x = -2:0.25:2; [X, Y] = meshgrid(x); plot3d(x, x, X.*exp(-X.^2-Y.^2)); set(gcf(), "color_map", jet(32)); e = gce(); e.color_flag = 1;',
  cube: 'plot3d(1:10, 1:20, rand(10, 20)); a = gca(); a.cube_scaling = "on"; a.rotation_angles = [60 30];',
  under: 'x = -2:0.25:2; [X, Y] = meshgrid(x); plot3d(x, x, X.*exp(-X.^2-Y.^2)); set(gcf(), "color_map", jet(32)); e = gce(); e.color_flag = 1; a = gca(); a.rotation_angles = [120 30];',
  curve3d: 't = 0:0.1:20; param3d(sin(t), cos(t), t / 5); xtitle("Helix", "x", "y", "z");',
  lines: 'x = 0:0.2:6; plot(x, sin(x), "b-o", x, cos(x), "r--", x, x / 6, "k:x"); legend("sin", "cos", "ramp"); title("Lines"); xgrid();',
  logs: 'x = logspace(0, 4, 50); plot2d("ll", x, x.^2); xlabel("f"); ylabel("p");',
  reversed: 'plot(1:10, (1:10).^2); a = gca(); a.axes_reverse = ["on" "on" "off"];',
  two: 'subplot(1, 2, 1); plot(1:5, [1 4 9 16 25]); subplot(1, 2, 2); plot([1 2 3], [3 1 2], "g*-"); a = gca(); a.x_location = "origin"; a.data_bounds = [0 -1; 4 4];',
  isometric: 't = linspace(0, 2 * %pi, 60); plot(cos(t), sin(t)); isoview("on"); a = gca(); a.axes_reverse = ["off" "on" "off"];',
};
const s = new Session(); await s.ready(); const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1240, height: 480 } }); const { build } = await import('vite');
const js = ((await build({ logLevel: 'silent', configFile: false, build: { write: false, minify: false, lib: { entry: new URL('../web/src/draw.ts', import.meta.url).pathname, formats: ['iife'], name: 'D' } } })) as any)[0].output[0].code;
for (const [n, c] of Object.entries(CASES)) { const r = await s.run('close(winsid()); clear; ' + c); if (r.error) console.log(n, r.out); const fs_ = await s.ask('figs'); if (!fs_.value?.length) { console.log(n, 'NO FIGURES', JSON.stringify([r, fs_, s.events.slice(-8)]).slice(0, 1500)); continue; } const id = fs_.value.flat(9)[0].id, f = await s.ask('fig', { fid: id }), i = await s.ask('figimg', { fid: id, format: 'png' }); if (!f.exact) { console.log(n, 'not drawn by the app:', f.why ?? f.error); continue; }
  await p.setContent(`<style>body{margin:0;background:#889;display:flex;gap:10px}</style><canvas id=c width=610 height=460></canvas><img src="data:image/png;base64,${i.base64}">`); await p.addScriptTag({ content: js + ';window.D=D' }); await p.evaluate(x => { const g = (document.getElementById('c') as HTMLCanvasElement).getContext('2d'); const D = (globalThis as any).D; D.draw(g, D.parse(x), 610, 460, []); }, f); writeFileSync(`${out}/${n}.png`, await p.screenshot()); console.log(n, 'ok'); }
await b.close(); await s.close(); process.exit(0);
