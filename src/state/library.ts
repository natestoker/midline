import type { Project, Slide } from '../schema/types';
import { sourceView } from '../engine/languages';
import { realSlides, resolveMasters } from '../engine/masters';
import { uid } from '../schema/factory';

// The course library: every course this browser has worked on, with its
// earlier versions. It has a database of its own, so the autosave record of
// the open course (persistence.ts) stays as it was and either one can fail
// without taking the other along.
//
// Long strings (pictures, sound, video, packed web pages) are stored once,
// under a hash of what is in them, and a course or a version only names the
// ones it uses. Sixty versions of a course with 40 MB of pictures then take
// 40 MB and a little text, not 2.4 GB.
const DB = 'midline-library';
const COURSES = 'courses', DATA = 'data', VERSIONS = 'versions', VDATA = 'versionData', MEDIA = 'media', FILES = 'files';

export interface CourseMeta {
  id: string;
  title: string;
  slides: number;
  created: number;
  updated: number;
  deletedAt?: number;
  sig: string;
  cover: Packed;
  media: string[];
}
export interface VersionMeta {
  key: string;
  courseId: string;
  at: number;
  title: string;
  slides: number;
  // Given by the author. A named version is never thinned out.
  name?: string;
  // Why Midline kept it, when that says more than the time does.
  note?: string;
  sig: string;
  media: string[];
}
export interface Packed { body: Uint8Array | string; media: string[] }

export const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
export const DELETED_DAYS = 30;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      for (const s of [COURSES, DATA, VERSIONS, VDATA, MEDIA, FILES]) {
        if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const ask = <T,>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

// Runs `work` in one transaction: all of it is stored, or none of it.
async function tx<T>(stores: string[], mode: IDBTransactionMode, work: (s: (name: string) => IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    const t = db.transaction(stores, mode);
    const done = new Promise<void>((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new Error('Storage stopped'));
    });
    done.catch(() => { /* reported below */ });
    let out: T;
    try { out = await work((n) => t.objectStore(n)); } catch (e) {
      try { t.abort(); } catch { /* already over */ }
      // The transaction knows the real reason (no room), the request may not.
      await done.catch((why) => { throw why ?? e; });
      throw e;
    }
    await done;
    return out;
  } finally { db.close(); }
}

// ---- Packing ----

const BIG = 2048;
const REF = 'midline-media:';
const REF_RE = /^midline-media:[0-9a-f]{26,64}$/;

// Without a secure page the browser has no digest: two 53-bit hashes and the
// length tell the few thousand media files of one library apart.
function plainHash(s: string): string {
  const one = (seed: number) => {
    let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
  };
  return one(0) + one(77) + s.length.toString(16).padStart(8, '0');
}
async function hashOf(s: string): Promise<string> {
  if (!globalThis.crypto?.subtle) return plainHash(s);
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Hashes already worked out. Only what the last few packings used is kept, so
// the pictures of a course that was closed can leave memory.
let known = new Map<string, string>();
let older = new Map<string, string>();

function bigStrings(value: unknown, out: Set<string>): void {
  if (typeof value === 'string') { if (value.length >= BIG) out.add(value); return; }
  if (!value || typeof value !== 'object') return;
  for (const v of Array.isArray(value) ? value : Object.values(value)) bigStrings(v, out);
}

async function squeeze(text: string): Promise<Uint8Array | string> {
  if (typeof CompressionStream === 'undefined') return text;
  const s = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function unsqueeze(body: Uint8Array | string): Promise<string> {
  if (typeof body === 'string') return body;
  const s = new Blob([body as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).text();
}

interface Pack { packed: Packed; media: Map<string, string>; sig: string }

export async function pack(project: Project): Promise<Pack> {
  const found = new Set<string>();
  bigStrings(project, found);
  const used = new Map<string, string>();
  for (const s of found) used.set(s, known.get(s) ?? older.get(s) ?? await hashOf(s));
  if ([...used.keys()].some((s) => !known.has(s))) { older = known; known = used; }
  const text = JSON.stringify(project, (_k, v) => (typeof v === 'string' && v.length >= BIG ? REF + used.get(v) : v));
  const media = new Map([...used].map(([s, h]) => [h, s]));
  // The layout note rememberLayout adds on opening is not a change.
  const note = project.resumeBase ? `,"resumeBase":${JSON.stringify(project.resumeBase)}` : '';
  return { packed: { body: await squeeze(text), media: [...media.keys()] }, media, sig: await hashOf(note ? text.replace(note, () => '') : text) };
}

export async function unpack(p: Packed, media: Map<string, string>): Promise<Project> {
  return JSON.parse(await unsqueeze(p.body), (_k, v) =>
    typeof v === 'string' && REF_RE.test(v) ? media.get(v.slice(REF.length)) ?? '' : v) as Project;
}

async function readMedia(hashes: string[]): Promise<Map<string, string>> {
  if (!hashes.length) return new Map();
  return tx([MEDIA], 'readonly', async (s) => {
    const got = await Promise.all(hashes.map((h) => ask<string | undefined>(s(MEDIA).get(h))));
    return new Map(hashes.flatMap((h, i) => (got[i] === undefined ? [] : [[h, got[i]!] as [string, string]])));
  });
}
async function putMedia(store: IDBObjectStore, media: Map<string, string>): Promise<void> {
  await Promise.all([...media].map(async ([h, s]) => { if ((await ask(store.getKey(h))) === undefined) await ask(store.put(s, h)); }));
}

// The first slide on its own, ready to draw: master and symbols folded in.
function coverOf(project: Project): Project {
  const first = realSlides(project)[0] ?? project.slides[0];
  const one = resolveMasters({ ...project, slides: [first, ...project.slides.filter((s) => s.master)] });
  const slide: Slide = { ...one.slides[0], triggers: [], timeline: undefined };
  const { id, title, theme, player, quizzes, variables, fonts, embeddedFonts } = project;
  return { id, title, theme, player: player?.accent ? { accent: player.accent } : undefined, quizzes, variables, fonts, embeddedFonts, slides: [slide] } as Project;
}

// ---- Courses ----

export async function saveCourse(open: Project, now = Date.now()): Promise<void> {
  const project = sourceView(open);
  const [main, cover] = [await pack(project), await pack(coverOf(project))];
  await tx([COURSES, DATA, MEDIA], 'readwrite', async (s) => {
    const was = await ask<CourseMeta | undefined>(s(COURSES).get(project.id));
    // Opened and not changed: its date stays.
    if (was && was.sig === main.sig && !was.deletedAt) return;
    await putMedia(s(MEDIA), new Map([...main.media, ...cover.media]));
    const meta: CourseMeta = {
      id: project.id, title: project.title || 'Untitled course', slides: realSlides(project).length,
      created: was?.created ?? now, updated: now, sig: main.sig, cover: cover.packed,
      media: [...new Set([...main.packed.media, ...cover.packed.media])]
    };
    await ask(s(DATA).put(main.packed, project.id));
    await ask(s(COURSES).put(meta, project.id));
  });
}

// A file of a course the library already has may be an older copy. What the
// library had goes into the history before the file takes its place.
export async function keepBefore(incoming: Project, note: string): Promise<void> {
  const had = await courseMeta(incoming.id);
  if (!had || had.sig === (await pack(sourceView(incoming))).sig) return;
  const p = await readCourse(incoming.id);
  if (p) await keepVersion(p, { note });
}

// Newest first. `deleted` lists the ones waiting to be removed instead.
export async function listCourses(deleted = false): Promise<CourseMeta[]> {
  const all = await tx([COURSES], 'readonly', (s) => ask<CourseMeta[]>(s(COURSES).getAll()));
  return all.filter((c) => !!c.deletedAt === deleted).sort((a, b) => (deleted ? b.deletedAt! - a.deletedAt! : b.updated - a.updated));
}
export const courseMeta = (id: string): Promise<CourseMeta | undefined> =>
  tx([COURSES], 'readonly', (s) => ask<CourseMeta | undefined>(s(COURSES).get(id)));

export async function readCover(c: CourseMeta): Promise<Project> {
  return unpack(c.cover, await readMedia(c.cover.media));
}

export async function readCourse(id: string): Promise<Project | null> {
  const p = await tx([DATA], 'readonly', (s) => ask<Packed | undefined>(s(DATA).get(id)));
  return p ? unpack(p, await readMedia(p.media)) : null;
}

async function patchCourse(id: string, change: (c: CourseMeta) => CourseMeta): Promise<void> {
  await tx([COURSES], 'readwrite', async (s) => {
    const c = await ask<CourseMeta | undefined>(s(COURSES).get(id));
    if (c) await ask(s(COURSES).put(change(c), id));
  });
}
export async function renameCourse(id: string, title: string): Promise<void> {
  const p = await readCourse(id);
  if (!p) return;
  const at = (await courseMeta(id))?.updated;
  await saveCourse({ ...p, title }, at);
}
export async function duplicateCourse(source: Project, title: string): Promise<Project> {
  const p: Project = { ...source, id: uid('prj'), title };
  await saveCourse(p);
  return p;
}

// Deleting only hides a course for 30 days. sweep() removes it after that.
export const deleteCourse = (id: string, now = Date.now()): Promise<void> => patchCourse(id, (c) => ({ ...c, deletedAt: now }));
export const undeleteCourse = (id: string): Promise<void> => patchCourse(id, ({ deletedAt: _gone, ...c }) => c);

const versionRange = (id: string) => IDBKeyRange.bound(`${id}/`, `${id}/\uffff`);

export async function removeCourse(id: string): Promise<void> {
  await tx([COURSES, DATA, VERSIONS, VDATA, FILES], 'readwrite', async (s) => {
    await Promise.all([
      ...[COURSES, DATA, FILES].map((n) => ask(s(n).delete(id))),
      ...[VERSIONS, VDATA].map((n) => ask(s(n).delete(versionRange(id))))
    ]);
  });
  await dropUnusedMedia();
}

// Once per session: courses deleted 30 days ago go for good.
export async function sweep(now = Date.now()): Promise<void> {
  for (const c of await listCourses(true)) if (now - c.deletedAt! > DELETED_DAYS * DAY) await removeCourse(c.id);
}

async function dropUnusedMedia(): Promise<void> {
  await tx([COURSES, VERSIONS, MEDIA], 'readwrite', async (s) => {
    const [courses, versions, keys] = await Promise.all([
      ask<CourseMeta[]>(s(COURSES).getAll()), ask<VersionMeta[]>(s(VERSIONS).getAll()), ask(s(MEDIA).getAllKeys())
    ]);
    const used = new Set([...courses, ...versions].flatMap((x) => x.media));
    await Promise.all((keys as string[]).filter((k) => !used.has(k)).map((k) => ask(s(MEDIA).delete(k))));
  });
}

// ---- Versions ----

// Which automatic versions to let go: everything from the last hour stays,
// then one an hour for a day, one a day for 30 days, one a week after that,
// and never more than `cap`. The newest of each stretch is the one kept.
export function thin(versions: VersionMeta[], now: number, cap = 60): string[] {
  const autos = versions.filter((v) => !v.name).sort((a, b) => b.at - a.at);
  const seen = new Set<string>();
  const kept: VersionMeta[] = [];
  const gone: string[] = [];
  for (const v of autos) {
    const age = now - v.at;
    const slot = age < HOUR ? `v${v.at}` : age < DAY ? `h${Math.floor(v.at / HOUR)}` : age < 30 * DAY ? `d${Math.floor(v.at / DAY)}` : `w${Math.floor(v.at / (7 * DAY))}`;
    if (seen.has(slot) || kept.length >= cap) gone.push(v.key);
    else { seen.add(slot); kept.push(v); }
  }
  return gone;
}

// Keeps the course as it is now. An automatic version that would repeat the
// newest one is skipped. A name given to an unchanged course goes on it.
export async function keepVersion(open: Project, opts: { name?: string; note?: string; now?: number; cap?: number } = {}): Promise<void> {
  const { name, note, now = Date.now(), cap } = opts;
  const project = sourceView(open);
  const { packed, media, sig } = await pack(project);
  const removed = await tx([VERSIONS, VDATA, MEDIA], 'readwrite', async (s) => {
    const all = (await ask<VersionMeta[]>(s(VERSIONS).getAll(versionRange(project.id)))).sort((a, b) => b.at - a.at);
    const last = all[0];
    if (last?.sig === sig && (!name || !last.name)) {
      if (name) await ask(s(VERSIONS).put({ ...last, name }, last.key));
      return 0;
    }
    let at = now;
    while (all.some((v) => v.at === at)) at++;
    const key = `${project.id}/${String(at).padStart(15, '0')}`;
    const meta: VersionMeta = { key, courseId: project.id, at, title: project.title || 'Untitled course', slides: realSlides(project).length, name, note, sig, media: packed.media };
    await putMedia(s(MEDIA), media);
    await ask(s(VDATA).put(packed, key));
    await ask(s(VERSIONS).put(meta, key));
    const gone = thin([meta, ...all], now, cap);
    await Promise.all(gone.flatMap((k) => [ask(s(VERSIONS).delete(k)), ask(s(VDATA).delete(k))]));
    return gone.length;
  });
  if (removed) await dropUnusedMedia();
}

export async function listVersions(id: string): Promise<VersionMeta[]> {
  const all = await tx([VERSIONS], 'readonly', (s) => ask<VersionMeta[]>(s(VERSIONS).getAll(versionRange(id))));
  return all.sort((a, b) => b.at - a.at);
}
export async function readVersion(key: string): Promise<Project | null> {
  const p = await tx([VDATA], 'readonly', (s) => ask<Packed | undefined>(s(VDATA).get(key)));
  return p ? unpack(p, await readMedia(p.media)) : null;
}
export async function nameVersion(key: string, name: string | undefined): Promise<void> {
  await tx([VERSIONS], 'readwrite', async (s) => {
    const v = await ask<VersionMeta | undefined>(s(VERSIONS).get(key));
    if (v) await ask(s(VERSIONS).put({ ...v, name: name || undefined }, key));
  });
}

// Out of room: keep the ten newest automatic versions of each course.
export async function makeRoom(now = Date.now()): Promise<void> {
  await tx([VERSIONS, VDATA], 'readwrite', async (s) => {
    const all = await ask<VersionMeta[]>(s(VERSIONS).getAll());
    for (const id of new Set(all.map((v) => v.courseId))) {
      await Promise.all(thin(all.filter((v) => v.courseId === id), now, 10).flatMap((k) => [ask(s(VERSIONS).delete(k)), ask(s(VDATA).delete(k))]));
    }
  });
  await dropUnusedMedia();
}

// ---- The file each course is saved to ----

export async function rememberCourseFile(id: string, handle: unknown): Promise<void> {
  await tx([FILES], 'readwrite', async (s) => { if (handle) await ask(s(FILES).put(handle, id)); else await ask(s(FILES).delete(id)); });
}
export const courseFile = (id: string): Promise<unknown> => tx([FILES], 'readonly', (s) => ask<unknown>(s(FILES).get(id)));
