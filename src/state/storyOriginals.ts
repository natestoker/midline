// The .story files courses were opened from, kept in this browser so Save as
// Storyline can put back everything the author did not change. They can be
// hundreds of MB, so they live in a database of their own, not in the
// project, and only the last few are kept. The browser may refuse the space:
// then the file is only remembered until the tab closes.
const DB = 'midline-story-originals';
const STORE = 'files';
const KEEP = 4;
interface Kept { blob: Blob; at: number }

const inTab = new Map<string, Blob>();

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function use<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function rememberOriginal(hash: string, blob: Blob): Promise<void> {
  inTab.clear();
  inTab.set(hash, blob);
  try {
    const keys = (await use('readonly', (s) => s.getAllKeys())) as string[];
    const ages = await Promise.all(keys.filter((k) => k !== hash).map(async (k) => ({ k, at: (await use<Kept | undefined>('readonly', (s) => s.get(k)))?.at ?? 0 })));
    for (const { k } of ages.sort((a, b) => b.at - a.at).slice(KEEP - 1)) await use('readwrite', (s) => s.delete(k));
    await use('readwrite', (s) => s.put({ blob, at: Date.now() } satisfies Kept, hash));
  } catch { /* no room, or storage is off: the tab still has it */ }
}

export async function findOriginal(hash: string): Promise<Blob | null> {
  const here = inTab.get(hash);
  if (here) return here;
  try {
    return (await use<Kept | undefined>('readonly', (s) => s.get(hash)))?.blob ?? null;
  } catch { return null; }
}

// Is this file the one the course came from?
export async function isOriginal(blob: Blob, hash: string): Promise<boolean> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('') === hash;
}
