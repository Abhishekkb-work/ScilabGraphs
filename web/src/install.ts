// Installing the app. The browser decides whether that is possible, and says so with an event.
import { useSyncExternalStore } from 'react';
import { toast } from './store.ts';

interface PromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
/** ask: the browser can show its own install window. ios and mac: Safari, where the person adds the app by hand. */
export type Way = null | 'ask' | 'ios' | 'mac';
let event: PromptEvent | null = null; const subs = new Set<() => void>(); const tell = () => subs.forEach(f => f());
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* storage is off */ } };
const LATER = 14 * 86_400_000;

const standalone = () => matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay), (display-mode: minimal-ui)').matches || (navigator as { standalone?: boolean }).standalone === true;
function way(): Way {
  if (standalone()) return null; if (event) return 'ask'; if (read('installed')) return null; const u = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'ios';
  return /Macintosh/.test(u) && /Version\/(1[7-9]|[2-9]\d)[\d.]* Safari/.test(u) ? 'mac' : null;
}
export const canInstall = () => way() !== null;
let open = false; // asked for from the menu, which ignores an earlier "not now"
const shown = (): Way => (open || Date.now() - Number(read('install-later') ?? 0) > LATER ? way() : null);
export const useInstall = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, shown);
export const later = () => { open = false; write('install-later', String(Date.now())); tell(); };
export const added = () => { open = false; write('installed', '1'); tell(); };
export async function install() {
  if (!event) { open = true; return tell(); }
  const e = event; await e.prompt(); const { outcome } = await e.userChoice; event = null; open = false;
  if (outcome === 'accepted') added(); else later();
}
// The browser sends this only while the app is not installed, so an old "installed" note is out of date.
addEventListener('beforeinstallprompt', e => { e.preventDefault(); event = e as PromptEvent; write('installed', null); tell(); });
addEventListener('appinstalled', () => { event = null; added(); toast('ScilabGraphs is installed. Open it like any other app.'); });
