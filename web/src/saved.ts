// Browser storage: unsaved work, copies of opened files and edits made offline.
const open = new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('focus', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open;
  return new Promise((ok, no) => { const r = f(db.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
export const saved = {
  get: <T,>(k: string) => tx<T | undefined>('readonly', s => s.get(k)).catch(() => undefined),
  set: (k: string, v: unknown) => tx('readwrite', s => s.put(v, k)).then(() => true, () => false),
  del: (k: string) => tx('readwrite', s => s.delete(k)).catch(() => undefined),
  keys: (prefix: string) => tx('readonly', s => s.getAllKeys(IDBKeyRange.bound(prefix, prefix + '\uffff'))).then(k => k.map(String), () => [] as string[]),
  clear: () => tx('readwrite', s => s.clear()).catch(() => undefined),
};
