import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

/** Writes the service worker with the exact list of files this build produced. */
const worker = (): Plugin => ({
  name: 'service-worker', apply: 'build',
  generateBundle(_, bundle) {
    const files = ['/', '/manifest.webmanifest', '/icon.svg', '/xcos/palettes.json', ...Object.keys(bundle).filter(f => !f.endsWith('.html')).map(f => '/' + f)];
    const version = createHash('sha256').update(files.join()).digest('hex').slice(0, 12);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync(new URL('./sw.js', import.meta.url), 'utf8').replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', version) });
  },
});
export default defineConfig({ plugins: [react(), worker()], build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
