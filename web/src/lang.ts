// Scilab highlighting. Words come from Scilab's documented keywords; suggestions come only from the engine.
import { StreamLanguage, HighlightStyle, syntaxHighlighting, indentService } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
const KEY = /^(?:abort|break|case|catch|classdef|continue|do|else|elseif|end|endfunction|enumeration|for|function|hidden|if|methods|pause|properties|quit|resume|return|select|switch|then|try|while)$/;
export const scilab = StreamLanguage.define<{ block: boolean; quote: boolean }>({
  name: 'scilab', startState: () => ({ block: false, quote: false }),
  token(s, st) {
    if (st.block) { if (s.skipTo('*/')) { s.next(); s.next(); st.block = false; } else s.skipToEnd(); return 'comment'; }
    if (s.sol()) st.quote = false;
    if (s.eatSpace()) { st.quote = false; return null; }
    if (s.match('//')) { s.skipToEnd(); return 'comment'; }
    if (s.match('/*')) { st.block = true; return 'comment'; }
    const c = s.peek()!;
    if (c === '"' || (c === "'" && !st.quote)) { s.next(); let x; while ((x = s.next())) { if (x === '"' || x === "'") { if (s.peek() === '"' || s.peek() === "'") s.next(); else break; } } st.quote = true; return 'string'; }
    if (s.match(/^(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?/)) { st.quote = true; return 'number'; }
    if (s.match(/^%[\w#?$!]*/)) { st.quote = true; return 'atom'; }
    const w = s.match(/^[A-Za-z_#?$][\w#?$!]*/) as RegExpMatchArray | null;
    if (w) { st.quote = true; if (KEY.test(w[0])) { st.quote = false; return 'keyword'; } return s.match(/^\s*\(/, false) ? 'function' : 'variableName'; }
    s.next(); st.quote = ')]}\'.'.includes(c); return /[-+*/\\^=<>~&|:.@']/.test(c) ? 'operator' : null;
  },
  languageData: { commentTokens: { line: '//', block: { open: '/*', close: '*/' } }, closeBrackets: { brackets: ['(', '[', '{', '"'] }, indentOnInput: /^\s*(?:end|endfunction|else|elseif|case|catch)$/ },
  tokenTable: { function: t.function(t.variableName) },
});
const OPENS = /^\s*(?:if|for|while|select|switch|try|function|classdef|properties|methods|enumeration|else|elseif|case|catch)\b/, SHUTS = /\bend(?:function)?\b\s*;?\s*(?:\/\/.*)?$/, OUT = /^\s*(?:end|endfunction|else|elseif|case|catch)\b/;
export const indent = indentService.of((cx, pos) => {
  const line = cx.lineAt(pos, 1); if (line.from === 0) return 0;
  let p = cx.lineAt(line.from - 1, -1); while (!p.text.trim() && p.from > 0) p = cx.lineAt(p.from - 1, -1);
  let d = /^\s*/.exec(p.text)![0].length; if (OPENS.test(p.text) && !SHUTS.test(p.text)) d += cx.unit; if (OUT.test(line.text)) d -= cx.unit; return Math.max(0, d);
});
export const colours = syntaxHighlighting(HighlightStyle.define([
  { tag: t.keyword, color: 'var(--c-key)', fontWeight: '600' }, { tag: t.comment, color: 'var(--c-com)', fontStyle: 'italic' }, { tag: t.string, color: 'var(--c-str)' },
  { tag: t.number, color: 'var(--c-num)' }, { tag: t.atom, color: 'var(--c-atom)' }, { tag: t.function(t.variableName), color: 'var(--c-fun)' }, { tag: t.operator, color: 'var(--c-op)' },
]));
