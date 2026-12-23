import { useEffect, useRef, useState } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentUnit, foldGutter, indentOnInput } from '@codemirror/language';
import { searchKeymap, search, openSearchPanel, gotoLine } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, type CompletionContext } from '@codemirror/autocomplete';
import { get, set, use } from './store.ts';
import { ask, active, editDoc, newDoc, closeDoc, runCode, runFile, save, files } from './link.ts';
import { scilab, indent, colours } from './lang.ts';
import { Dialog, IconButton, flat } from './ui.tsx';
import { openHelp } from './Help.tsx';
import { SaveDevice } from './SaveDevice.tsx';

let view: EditorView | null = null;
export function insertText(text: string) { if (!view) return; const r = view.state.selection.main; view.dispatch({ changes: { from: r.from, to: r.to, insert: text }, selection: { anchor: r.from + text.length } }); view.focus(); }
export const find = () => { if (view) openSearchPanel(view); };
export const goTo = () => { if (view) gotoLine(view); };
export const focusEditor = () => view?.focus();
export async function runSelection() {
  if (!view) return; const s = view.state, r = s.selection.main; const code = r.empty ? s.doc.lineAt(r.head).text : s.sliceDoc(r.from, r.to);
  if (!code.trim()) return; if (await runCode(code)) set({ toast: { text: 'This selection is incomplete. Select the whole block, including its end.', bad: true } });
}
export function wordAtCursor() { if (!view) return ''; const s = view.state, w = s.wordAt(s.selection.main.head); return w ? s.sliceDoc(w.from, w.to) : ''; }

async function complete(c: CompletionContext) {
  const w = c.matchBefore(/[A-Za-z_%][\w#?$!]*/); if (!w || (w.to - w.from < 2 && !c.explicit) || get().conn !== 'ready') return null;
  const r = await ask('complete', { part: w.text }); if (!r.ok) return null;
  const seen = new Set<string>(); const add = (v: any, type: string, detail: string) => flat(v).filter(x => x && !seen.has(x) && !String(x).startsWith('sw_') && seen.add(x)).map(label => ({ label: String(label), type, detail }));
  return { from: w.from, options: [...add(r.variables, 'variable', 'variable'), ...add(r.functions, 'function', 'function'), ...add(r.macros, 'function', 'function'), ...add(r.keywords, 'keyword', 'keyword')].slice(0, 200), validFor: /^[\w%#?$!]*$/ };
}

export function Editor() {
  const box = useRef<HTMLDivElement>(null); const docs = use(s => s.docs), key = use(s => s.active), prefs = use(s => s.prefs);
  const [saving, setSaving] = useState(false), [device, setDevice] = useState(false); const [closing, setClosing] = useState<number | null>(null);
  const look = useRef(new Compartment()).current; const states = useRef(new Map<number, EditorState>()).current; const shown = useRef(0);
  const options = () => [EditorState.tabSize.of(prefs.tab), indentUnit.of(' '.repeat(prefs.tab)), prefs.wrap ? EditorView.lineWrapping : [], EditorView.theme({ '&': { fontSize: prefs.editorSize + 'px' } }), prefs.complete ? autocompletion({ override: [complete], activateOnTypingDelay: 250 }) : []];
  const make = (text: string) => EditorState.create({ doc: text, extensions: [
    lineNumbers(), foldGutter(), highlightActiveLine(), highlightActiveLineGutter(), drawSelection(), history(), bracketMatching(), closeBrackets(), indentOnInput(), search({ top: true }), scilab, indent, colours, look.of(options()),
    EditorView.contentAttributes.of({ 'aria-label': 'Code editor. Press Escape, then Tab, to leave the editor.', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
    keymap.of([{ key: 'Mod-Enter', run: () => { runSelection(); return true; } }, { key: 'F5', run: () => { runFile(); return true; } }, { key: 'F1', run: () => { openHelp(wordAtCursor()); return true; } }, { key: 'Mod-s', run: () => { save(); return true; } },
      ...closeBracketsKeymap, ...completionKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
    EditorView.updateListener.of(u => { if (u.docChanged) editDoc(shown.current, u.state.doc.toString()); }),
  ] });
  useEffect(() => { view = new EditorView({ parent: box.current! }); return () => { view?.destroy(); view = null; }; }, []);
  useEffect(() => {
    if (!view) return; if (shown.current) states.set(shown.current, view.state); shown.current = key; const d = docs.find(x => x.key === key)!; const old = states.get(key);
    view.setState(old && old.doc.toString() === d.text ? old : make(d.text)); view.dispatch({ effects: look.reconfigure(options()) });
  }, [key]);
  const text = docs.find(d => d.key === key)?.text ?? '';
  useEffect(() => { if (view && shown.current === key && view.state.doc.toString() !== text) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }); }, [text, key]);
  useEffect(() => { view?.dispatch({ effects: look.reconfigure(options()) }); }, [prefs]);
  useEffect(() => { const f = () => setDevice(true); addEventListener('save-device', f); return () => removeEventListener('save-device', f); }, []);
  useEffect(() => { const f = () => setSaving(true); addEventListener('save-as', f); return () => removeEventListener('save-as', f); }, []);
  const close = (k: number) => { const d = get().docs.find(x => x.key === k)!; if (d.text !== d.saved && d.text.trim()) setClosing(k); else closeDoc(k); };
  const doomed = docs.find(d => d.key === closing);
  return <section className="editor" aria-label="Editor">
    <div className="filetabs"><div className="scroll" role="group" aria-label="Open files">{docs.map(d => <span key={d.key} className={d.key === key ? 'ft on' : 'ft'}>
      <button aria-current={d.key === key} onClick={() => set({ active: d.key })} title={d.path ?? 'Not saved yet'}>{d.name}{d.text !== d.saved ? <span className="dot" title="Unsaved changes" role="img" aria-label="unsaved changes" /> : null}</button>
      <button className="x" aria-label={`Close ${d.name}`} onClick={() => close(d.key)}>×</button></span>)}</div>
      <IconButton icon="plus" label="New file" onClick={() => newDoc()} /><IconButton icon="save" label="Save" keys="Ctrl+S" onClick={() => save()} /><IconButton icon="device" label="Save to this device" onClick={() => setDevice(true)} /></div>
    <div className="cm" ref={box} />
    {device && <SaveDevice onClose={() => setDevice(false)} />}
    {saving && <SaveAs onClose={() => setSaving(false)} />}
    {doomed && <Dialog title={`Close ${doomed.name}?`} onClose={() => setClosing(null)}><p>It has changes that are not saved. Closing it discards them.</p><div className="row end"><button onClick={() => setClosing(null)}>Keep open</button><button className="danger" onClick={() => { closeDoc(doomed.key); setClosing(null); }}>Discard changes</button></div></Dialog>}
  </section>;
}
export function SaveAs({ onClose }: { onClose: () => void }) {
  const d = active()!; const [name, setName] = useState(d.path ?? d.name); const [bad, setBad] = useState(''); const list = use(s => s.files);
  const go = async (e: React.FormEvent) => { e.preventDefault(); const p = name.trim().replace(/^\/+/, ''); if (!p || p.endsWith('/')) return setBad('Enter a file name.'); if (/(^|\/)\.\.?(\/|$)/.test(p)) return setBad('Use a plain name without dots alone, such as project/model.sce.');
    if (p !== d.path && list.some(f => f.path === p)) return setBad('A file with that name already exists.'); if (await save(d, /\.\w+$/.test(p) ? p : p + '.sce')) { files(); onClose(); } };
  return <Dialog title="Save as" onClose={onClose}><form onSubmit={go}><label>File name<input autoFocus value={name} onChange={e => { setName(e.target.value); setBad(''); }} aria-invalid={!!bad} aria-describedby="sa" /></label><p id="sa" className={bad ? 'bad' : 'hint'}>{bad || 'Add a folder with a slash, such as project/model.sce.'}</p><div className="row end"><button type="button" onClick={onClose}>Cancel</button><button className="primary">Save</button></div></form></Dialog>;
}
