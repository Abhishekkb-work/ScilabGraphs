import { useEffect, useState } from 'react';
import { setPrefs, toast, use } from './store.ts';
import { active } from './link.ts';
import { exportAll } from './actions.ts';
import { saved } from './saved.ts';
import { canPick, folder, names, pickFolder, plainName, saveAll, saveOne, type Kinds } from './device.ts';
import { Dialog, Icon } from './ui.tsx';

export function SaveDevice({ onClose }: { onClose: () => void }) {
  const d = active()!, path = d.path ?? d.name, pick = canPick(), mirror = use(s => s.prefs.mirror), stored = use(s => s.files.some(f => !f.dir)), conn = use(s => s.conn);
  const [name, setName] = useState(plainName(d.name)), [k, setK] = useState<Kinds>({ sce: true, txt: true }), [dir, setDir] = useState<Awaited<ReturnType<typeof pickFolder>>>(null), [all, setAll] = useState(false), [bad, setBad] = useState(''), [taken, setTaken] = useState<string[]>([]), [busy, setBusy] = useState(false);
  useEffect(() => { if (pick) folder().then(f => f && setDir(f)); saved.get<Kinds>('device-kinds').then(x => x && setK(x)); }, []);
  const base = plainName(name), list = names(path, base, k), script = names(path, 'x', { sce: true, txt: false })[0].slice(1); const fresh = () => { setBad(''); setTaken([]); };
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); if (!all && !base) return setBad('Enter a file name.'); if (!k.sce && !k.txt) return setBad('Choose at least one file type.');
    let to = dir; if (pick && !to) { to = await pickFolder(); if (!to) return; setDir(to); }
    setBusy(true); saved.set('device-kinds', k); if (all && !pick) { await exportAll(); return onClose(); }
    const r = all ? await saveAll(to!, k, taken.length > 0) : await saveOne(to, path, base, d.text, k, taken.length > 0); setBusy(false);
    if (r.ok) { toast(r.text); onClose(); } else if (r.taken) setTaken(r.taken); else setBad(r.error!);
  };
  return <Dialog title="Save to this device" onClose={onClose}><form onSubmit={go}>
    {stored && conn !== 'offline' && <div className="pick" role="radiogroup" aria-label="What to save">{[false, true].map(v => <button type="button" key={String(v)} role="radio" aria-checked={all === v} onClick={() => { setAll(v); fresh(); }}>{v ? 'All my files' : 'This file'}</button>)}</div>}
    {!all && <label>File name<input autoFocus value={name} onChange={e => { setName(e.target.value); fresh(); }} aria-invalid={!!bad && !base} /></label>}
    {(!all || pick) && <fieldset><legend>Save as</legend><label className="check"><input type="checkbox" checked={k.sce} onChange={e => { setK({ ...k, sce: e.target.checked }); fresh(); }} /><span>{all ? 'Scilab script' : `Scilab script (${script})`}</span></label><label className="check"><input type="checkbox" checked={k.txt} onChange={e => { setK({ ...k, txt: e.target.checked }); fresh(); }} /><span>Plain text (.txt)</span></label></fieldset>}
    {pick ? <div className="where"><Icon name="files" size={20} /><div><b>{dir ? dir.name : 'No folder chosen yet'}</b><small>{dir ? 'Folder on this device' : 'You choose it when you save.'}</small></div><button type="button" onClick={async () => { const f = await pickFolder(); if (f) { setDir(f); fresh(); } }}>{dir ? 'Change folder' : 'Choose folder'}</button></div>
      : <p className="hint">{all ? 'This browser cannot write to a folder, so your files are downloaded together as one .zip.' : "This browser cannot write to a folder directly, so the files go to its download location. To be asked for the place each time, turn that on in your browser's download settings."}</p>}
    {pick && <label className="check"><input type="checkbox" checked={mirror} onChange={e => setPrefs({ mirror: e.target.checked })} /><span>Update the copies whenever I save<small>Ctrl+S then also writes to this folder.</small></span></label>}
    {taken.length > 0 && <p className="bad" role="alert">{taken.slice(0, 4).join(', ')}{taken.length > 4 ? ` and ${taken.length - 4} more` : ''} already exist{taken.length === 1 ? 's' : ''} in {dir?.name}. Replace {taken.length === 1 ? 'it' : 'them'}?</p>}{bad && <p className="bad" role="alert">{bad}</p>}
    {!all && !bad && !taken.length && base && list.length > 0 && <p className="hint">Saves {list.join(' and ')}.</p>}
    <div className="row end"><button type="button" onClick={onClose}>Cancel</button><button className={taken.length ? 'danger' : 'primary'} disabled={busy}>{busy ? 'Saving' : taken.length ? 'Replace' : pick || all ? 'Save' : 'Download'}</button></div>
  </form></Dialog>;
}
