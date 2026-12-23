import { useEffect, useRef, type ReactNode } from 'react';

const P: Record<string, string> = {
  menu: 'M4 7h16M4 12h16M4 17h16', play: 'M8 5v14l11-7z', stop: 'M7 7h10v10H7z', close: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  files: 'M4 6h6l2 2h8v11H4z', code: 'M9 7l-5 5 5 5M15 7l5 5-5 5', console: 'M5 7l5 5-5 5M12 17h7', plot: 'M4 4v16h16M7 15l4-5 3 3 5-7', blocks: 'M4 8h6v8H4zM14 4h6v6h-6zM14 14h6v6h-6zM10 12h2V7h2M12 12v5h2',
  more: 'M6 12h.01M12 12h.01M18 12h.01', help: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01', vars: 'M4 5h16v14H4zM4 10h16M10 5v14', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.200 16.200l2.200 2.200M5.600 18.400l2.200-2.200M16.200 7.800l2.200-2.200',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400', moon: 'M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z', device: 'M4 5h16v11H4zM9 20h6M12 16v4M12 7.500v5M9.500 10.500l2.500 2.500 2.500-2.500',
  box: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9', undo: 'M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10', redo: 'M15 7l5 5-5 5M20 12H10a5 5 0 0 0 0 10', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', up: 'M12 16V5M7 9l5-5 5 5M5 20h14', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M20 20l-4.500-4.500', rotate: 'M19 12a7 7 0 1 1-2-5M19 4v4h-4', flip: 'M12 4v16M9 8l-5 8h5zM15 8l5 8h-5z', info: 'M12 11v6M12 7h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', back: 'M14 6l-6 6 6 6', edit: 'M5 19l1-4L16 5l3 3L9 18z', history: 'M12 7v5l3 2M4 12a8 8 0 1 0 3-6M4 4v4h4',
};
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' || name === 'stop' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>;
}
export function IconButton({ icon, label, onClick, disabled, pressed, keys }: { icon: string; label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; keys?: string }) {
  return <button type="button" className="ib" aria-label={label} title={keys ? `${label} (${keys})` : label} onClick={onClick} disabled={disabled} aria-pressed={pressed}><Icon name={icon} /></button>;
}
/** A modal window that uses the browser's own dialog, which handles focus and Escape. text: mostly reading, so the keyboard must be able to scroll it. */
export function Dialog({ title, onClose, children, wide, side, text }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; side?: boolean; text?: boolean }) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = r.current!, before = document.activeElement as HTMLElement | null; d.showModal(); return () => { d.close(); before?.focus?.(); }; }, []);
  return <dialog ref={r} className={side ? 'drawer' : wide ? 'wide' : ''} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }} onMouseDown={e => { if (e.target === r.current) onClose(); }}>
    <div className="dlg"><header><h2>{title}</h2><IconButton icon="close" label="Close" onClick={onClose} /></header><div className="dlgbody" tabIndex={text ? 0 : undefined}>{children}</div></div>
  </dialog>;
}
/** Tabs with arrow-key movement. */
export function Tabs<T extends string>({ items, value, onChange, label }: { items: { id: T; text: string; count?: number }[]; value: T; onChange: (v: T) => void; label: string }) {
  const move = (e: React.KeyboardEvent, i: number) => {
    const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!k) return; e.preventDefault();
    const n = items[(i + k + items.length) % items.length]; onChange(n.id); (e.currentTarget.parentElement!.children[items.indexOf(n)] as HTMLElement).focus();
  };
  return <div role="tablist" aria-label={label} className="tabs">{items.map((t, i) => <button key={t.id} role="tab" id={`tab-${t.id}`} aria-selected={t.id === value} aria-controls={`panel-${t.id}`} tabIndex={t.id === value ? 0 : -1} onClick={() => onChange(t.id)} onKeyDown={e => move(e, i)}>{t.text}{t.count ? <span className="count">{t.count}</span> : null}</button>)}</div>;
}
export { flat, num, size } from './data.ts';
