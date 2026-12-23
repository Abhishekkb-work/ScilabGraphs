// Every action in one list, so menus, shortcuts and the command palette can never disagree.
import { get, set, setPrefs, toast, type State, type Drawer, type Side } from './store.ts';
import { ask, applySettings, files, fromBase64, give, newDoc, openFile, reconnect, restart, runCode, runFile, save, stop } from './link.ts';
import { find, goTo, focusEditor, runSelection, wordAtCursor } from './Editor.tsx';
import { focusConsole } from './Console.tsx';
import { exportPlot } from './Plot.tsx';
import { openHelp } from './Help.tsx';
import { canInstall, install } from './install.ts';

export interface Action { id: string; text: string; group: string; keys?: string; run: () => unknown; when?: (s: State) => boolean }
const ready = (s: State) => s.conn === 'ready', running = (s: State) => s.conn === 'busy' || s.conn === 'input', code = (s: State) => s.view === 'code', live = (s: State) => ready(s) || running(s);
export const show = (d: Drawer) => set({ drawer: d });
export const side = (v: Side) => set({ side: v, view: 'code', drawer: null, phone: 'plot' });
export const goCode = () => { set({ view: 'code', phone: 'code', drawer: null }); setTimeout(focusEditor, 30); };
export const goXcos = () => set({ view: 'xcos', phone: 'xcos', drawer: null });
export async function exportAll() { const r = await ask('zip'); if (!r.ok) return toast(r.error!, true); give(fromBase64(r.base64), 'my-files.zip', 'application/zip'); }

export const ACTIONS: Action[] = [
  { id: 'run', text: 'Run file', group: 'Run', keys: 'F5', run: runFile, when: s => ready(s) && code(s) },
  { id: 'runsel', text: 'Run selection or current line', group: 'Run', keys: 'Ctrl+Enter', run: runSelection, when: s => ready(s) && code(s) },
  { id: 'stop', text: 'Stop', group: 'Run', keys: 'Ctrl+C in the console', run: () => stop(), when: running },
  { id: 'pause', text: 'Interrupt and keep the paused state', group: 'Run', run: () => stop(true), when: s => s.conn === 'busy' },
  { id: 'resume', text: 'Resume paused code', group: 'Run', run: () => runCode('resume'), when: s => ready(s) && s.level > 0 },
  { id: 'abort', text: 'Leave the paused state', group: 'Run', run: () => runCode('abort'), when: s => ready(s) && s.level > 0 },
  { id: 'restart', text: 'Restart Scilab and clear its variables', group: 'Run', run: restart, when: live },
  { id: 'reconnect', text: 'Reconnect', group: 'Run', run: reconnect, when: s => s.conn === 'offline' || s.conn === 'ended' },
  { id: 'new', text: 'New file', group: 'File', run: () => newDoc() },
  { id: 'save', text: 'Save file', group: 'File', keys: 'Ctrl+S', run: () => save(), when: code },
  { id: 'saveas', text: 'Save file as', group: 'File', run: () => dispatchEvent(new CustomEvent('save-as')), when: code },
  { id: 'device', text: 'Save to this device as .sce and .txt', group: 'File', run: () => { goCode(); dispatchEvent(new CustomEvent('save-device')); } },
  { id: 'files', text: 'Open or manage files', group: 'File', keys: 'Ctrl+O', run: () => { files(); show('files'); } },
  { id: 'zip', text: 'Download all files', group: 'File', run: exportAll, when: live },
  { id: 'find', text: 'Find and replace', group: 'Edit', keys: 'Ctrl+F', run: () => { goCode(); setTimeout(find, 60); } },
  { id: 'line', text: 'Go to line', group: 'Edit', keys: 'Ctrl+Alt+G', run: () => { goCode(); setTimeout(goTo, 60); } },
  { id: 'wrap', text: 'Turn line wrapping on or off', group: 'Edit', run: () => setPrefs({ wrap: !get().prefs.wrap }) },
  { id: 'code', text: 'Go to code', group: 'View', keys: 'Alt+1', run: goCode },
  { id: 'console', text: 'Go to console', group: 'View', keys: 'Alt+2', run: () => { set({ phone: 'console', drawer: null, ...(get().view === 'xcos' ? { xcosConsole: true } : {}) }); setTimeout(focusConsole, 60); } },
  { id: 'plot', text: 'Go to plot', group: 'View', keys: 'Alt+3', run: () => side('plot') },
  { id: 'vars', text: 'Go to variables', group: 'View', keys: 'Alt+4', run: () => side('vars') },
  { id: 'help', text: 'Go to help', group: 'View', keys: 'Alt+5', run: () => side('help') },
  { id: 'xcos', text: 'Go to Xcos diagrams', group: 'View', keys: 'Alt+6', run: goXcos },
  { id: 'theme', text: 'Switch between light and dark', group: 'View', run: () => setPrefs({ theme: dark() ? 'light' : 'dark' }) },
  { id: 'word', text: 'Help for the word at the cursor', group: 'Help', keys: 'F1', run: () => openHelp(wordAtCursor()), when: code },
  { id: 'png', text: 'Export plot as PNG', group: 'Plot', run: () => exportPlot(get().fig!, 'png'), when: s => ready(s) && s.fig !== null },
  { id: 'svg', text: 'Export plot as SVG', group: 'Plot', run: () => exportPlot(get().fig!, 'svg'), when: s => ready(s) && s.fig !== null },
  { id: 'pdf', text: 'Export plot as PDF', group: 'Plot', run: () => exportPlot(get().fig!, 'pdf'), when: s => ready(s) && s.fig !== null },
  { id: 'clc', text: 'Clear the console', group: 'Console', keys: 'Ctrl+L in the console', run: () => set({ lines: [] }) },
  { id: 'history', text: 'Command history', group: 'Console', run: () => show('history') },
  { id: 'clear', text: 'Clear all variables', group: 'Variables', run: () => runCode('clear'), when: ready },
  { id: 'toolboxes', text: 'Toolboxes', group: 'Tools', run: () => show('toolboxes') },
  { id: 'settings', text: 'Settings', group: 'Tools', keys: 'Ctrl+,', run: () => show('settings') },
  { id: 'apply', text: 'Apply Scilab settings', group: 'Tools', run: applySettings, when: live },
  { id: 'install', text: 'Install ScilabGraphs as an app', group: 'Tools', run: install, when: canInstall },
  { id: 'about', text: 'About, compatibility and limits', group: 'Help', run: () => show('about') },
];
export const dark = () => { const t = get().prefs.theme; return t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches); };
/** Scilab commands that would open a desktop window (doc, edit, browsevar) show the matching panel instead. */
export function openPanel(what: string) {
  const [k, v] = [what.slice(0, what.indexOf(';')), what.slice(what.indexOf(';') + 1)];
  if (k === 'help' && v) openHelp(v); else if (k === 'search') { side('help'); set({ helpPage: null, helpQuery: v }); } else if (k === 'help') side('help');
  else if (k === 'vars' || k === 'var') { side('vars'); set({ openVar: v || null }); } else if (k === 'file') openFile(v); else if (k === 'new') newDoc('', v); else if (k === 'edit') goCode(); else if (k === 'xcos') goXcos();
  else if (k === 'files' || k === 'history' || k === 'settings' || k === 'about') show(k);
}
export const act = (id: string) => { const a = ACTIONS.find(x => x.id === id)!; if (!a.when || a.when(get())) a.run(); };
export function shortcuts(e: KeyboardEvent) {
  if (e.defaultPrevented || document.querySelector('dialog[open]')) return; const m = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); let id = '';
  if (m && k === 'k') { e.preventDefault(); return set({ palette: true }); }
  if (k === 'f5') id = 'run'; else if (m && !e.altKey && k === 's') id = 'save'; else if (m && !e.altKey && k === 'o') id = 'files'; else if (m && k === ',') id = 'settings'; else if (k === 'f1') id = get().view === 'code' ? 'word' : 'help';
  else if (e.altKey && !m && '123456'.includes(e.key)) id = ['code', 'console', 'plot', 'vars', 'help', 'xcos'][+e.key - 1]; if (id) { e.preventDefault(); act(id); }
}
