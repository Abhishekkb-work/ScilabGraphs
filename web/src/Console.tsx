import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { get, set, use } from './store.ts';
import { runCode, answer, stop, restart } from './link.ts';

let field: HTMLTextAreaElement | null = null;
export const focusConsole = () => field?.focus();
const prompt = (level = 0) => (level > 0 ? `-${level}->` : '-->');

export function Console() {
  const lines = use(s => s.lines), conn = use(s => s.conn), level = use(s => s.level), q = use(s => s.ask), stuck = use(s => s.stuck), px = use(s => s.prefs.consoleSize);
  const [text, setText] = useState(''); const [more, setMore] = useState(false); const [at, setAt] = useState(-1); const draft = useRef('');
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null), stick = useRef(true);
  useLayoutEffect(() => { const b = box.current!; if (stick.current) b.scrollTop = b.scrollHeight; }, [lines, conn, text]);
  useLayoutEffect(() => { const t = input.current; if (t) { t.style.height = '0'; t.style.height = t.scrollHeight + 'px'; } }, [text, conn, px]);
  // On a phone this panel starts hidden, where nothing can be measured, so it is measured again when it appears.
  useEffect(() => { const b = box.current!, o = new ResizeObserver(() => { const t = input.current; if (!t || !b.clientHeight) return; t.style.height = '0'; t.style.height = t.scrollHeight + 'px'; if (stick.current) b.scrollTop = b.scrollHeight; }); o.observe(b); return () => o.disconnect(); }, []);
  useEffect(() => { field = input.current; return () => { field = null; }; });
  const go = async () => {
    stick.current = true;
    if (conn === 'input') { const a = text; setText(''); return answer(a); }
    if (!text.trim() || conn !== 'ready') return; const code = text;
    if (await runCode(code)) { setMore(true); setText(t => (t === code ? t + '\n' : t)); return; }
    setText(''); setMore(false); setAt(-1);
  };
  const recall = (d: number) => {
    const h = get().history; let i = at < 0 ? h.length : at; if (at < 0) draft.current = text; i += d; if (i < 0) return;
    if (i >= h.length) { setAt(-1); setText(draft.current); } else { setAt(i); setText(h[i]); }
  };
  const key = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const t = e.currentTarget;
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); }
    else if (e.key === 'ArrowUp' && !text.slice(0, t.selectionStart).includes('\n') && conn === 'ready') { e.preventDefault(); recall(-1); }
    else if (e.key === 'ArrowDown' && !text.slice(t.selectionEnd).includes('\n') && conn === 'ready') { e.preventDefault(); recall(1); }
    else if (e.key === 'Escape' && more) { setText(''); setMore(false); }
    else if (e.key === 'c' && e.ctrlKey && t.selectionStart === t.selectionEnd && (conn === 'busy' || conn === 'input')) { e.preventDefault(); stop(); }
    else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); set({ lines: [] }); }
  };
  const live = conn === 'ready' || conn === 'input';
  return <section className="console" aria-label="Console" style={{ fontSize: px }}>
    <div className="log" ref={box} tabIndex={0} role="log" aria-label="Console output" onScroll={e => { const b = e.currentTarget; if (b.clientHeight) stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 40; }} onClick={() => { if (!getSelection()?.toString()) input.current?.focus({ preventScroll: true }); }}>
      {!lines.length && <p className="empty">{conn === 'ready' ? 'Type a Scilab command below, such as A = rand(3, 3). Results appear here.' : conn === 'starting' || conn === 'connecting' ? 'Starting your own copy of Scilab 2026.1.0. This takes 10 to 20 seconds.' : 'No output yet.'}</p>}
      {lines.map((l, i) => l.kind === 'in' ? <pre key={i} className="in"><span aria-hidden="true">{l.level === -1 ? '' : prompt(l.level) + ' '}</span>{l.text}</pre> : <pre key={i} className={l.kind}>{l.text.replace(/\x1b\[[\d;]*[A-Za-z]|[\x07\x1b]/g, '')}</pre>)}
      {stuck && <div className="notice" role="alert"><p>Scilab has not responded to Stop. It may be inside one long calculation. You can keep waiting, or restart it and lose its variables. Your files are not affected.</p><div className="row"><button onClick={() => set({ stuck: false })}>Keep waiting</button><button className="danger" onClick={restart}>Restart Scilab</button></div></div>}
      <div className="entry"><label htmlFor="cmd">{conn === 'input' ? q || '?' : more ? '...' : conn === 'busy' ? <span className="spin" role="img" aria-label="Running" /> : prompt(level)}</label>
        <textarea id="cmd" ref={input} rows={1} value={text} onChange={e => { setText(e.target.value); if (!e.target.value) setMore(false); }} onKeyDown={key} readOnly={!live} spellCheck={false} autoCapitalize="off" autoCorrect="off" enterKeyHint="send"
          aria-label={conn === 'input' ? `Scilab asks: ${q}` : 'Scilab command'} placeholder={conn === 'busy' ? 'Running. Press Stop or Ctrl+C to interrupt.' : conn === 'input' ? 'Type your answer, then press Enter' : more ? 'Continue the block. Escape cancels it.' : ''} />
        {(text || conn === 'input') && live ? <button className="send" onClick={go}>{conn === 'input' ? 'Answer' : 'Run'}</button> : null}</div>
    </div>
  </section>;
}
