import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { clearPreviousCourse, onProjectFile, readPreviousCourse, setFileHandle } from '../state/persistence';
import * as lib from '../state/library';
import { createDemoProject } from '../schema/factory';
import { rememberLayout } from '../engine/resumeKeys';
import { ensureEmbeddedFonts, ensureFont } from '../shared/fonts';
import { notify } from './notify';
import type { Project } from '../schema/types';

// Keeps the open course in the library (state/library.ts) while the author
// works, and moves between courses. The author never has to file anything:
// a course is in My courses from its first change, and an earlier version is
// kept when it is opened, every ten minutes of work, and before anything
// replaces it.

const SAVE_AFTER = 3000;
const VERSION_EVERY = 10 * lib.MINUTE;
const OTHER_COPY = 'Before another copy was opened';
const BACK_KEY = 'midline.previousCourse';
const titleOf = (p: { title: string }) => p.title || 'Untitled course';

const isBlank = (p: Project) => p.slides.length === 1 && p.slides[0].layers.every((l) => !l.blocks.length) && !p.variables.length;

// The course a first visit starts with, whatever ids it was given.
const shape = (p: Project) => {
  const { resumeBase: _gone, ...rest } = p;
  const ids = new Map<string, number>();
  return JSON.stringify(rest).replace(/\b[a-z]{2,6}_[a-z0-9]{6,}\b/g, (id) => { if (!ids.has(id)) ids.set(id, ids.size); return `#${ids.get(id)}`; });
};
const isStarter = (p: Project) => { const demo = createDemoProject(); return p.title === demo.title && p.slides.length === demo.slides.length && shape(p) === shape(demo); };

let opened: { project: Project; edited: boolean; ready: boolean; versionAt: number };
// The course left last, for File > Go back. Also kept here in case the
// browser refuses the storage.
let back: { id: string; project?: Project } | null = null;
// Why the next replacement of the open course happens, for its history.
let replaceNote: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let refused = false;
// One write at a time, in order.
let queue: Promise<void> = Promise.resolve();

function write(job: () => Promise<void>): Promise<void> {
  queue = queue.then(job).catch(async (first) => {
    try { if (first?.name !== 'QuotaExceededError') throw first; await lib.makeRoom(); await job(); } catch (err) {
      console.warn('[Midline] The course library could not be written:', err);
      if (refused) return;
      refused = true;
      notify('My courses is not being kept', 'This browser would not store another copy, usually because it is out of room or is a private window. The course you have open still works. Use File, Save to keep it as a file, and delete courses you no longer need in File, My courses.');
    }
  });
  return queue;
}

// Everything asked for so far is stored.
export const librarySettled = (): Promise<void> => queue;

function begin(project: Project, untouchedSample = false): void {
  opened = { project, edited: false, ready: !untouchedSample && !isBlank(project), versionAt: Date.now() };
}

export function keepNow(): Promise<void> {
  clearTimeout(timer); timer = undefined;
  if (!opened?.edited && !opened?.ready) return queue;
  const p = useProjectStore.getState().project;
  if (isBlank(p)) return queue;
  return write(() => lib.saveCourse(p));
}

// Dated when it was asked for, however long the writes before it take.
function keepVersion(p: Project, note?: string): void {
  const now = Date.now();
  void write(() => lib.keepVersion(p, { note, now }));
}

function setBack(p: Project): void {
  back = { id: p.id, project: p };
  useUiStore.getState().setPreviousCourse(titleOf(p));
  try { localStorage.setItem(BACK_KEY, p.id); } catch { /* this session only */ }
}

function leave(p: Project): void {
  if (timer) { clearTimeout(timer); timer = undefined; }
  if (isBlank(p) || (!opened.edited && !opened.ready)) return;
  setBack(p);
  void write(() => lib.saveCourse(p));
  if (opened.edited) keepVersion(p);
}

// A deleted course is no place to go back to.
export function forgetCourse(id: string): void {
  if (back?.id !== id) return;
  back = null;
  useUiStore.getState().setPreviousCourse(null);
  try { localStorage.removeItem(BACK_KEY); } catch { /* ignore */ }
}

let nextIsSample = false;
// The next course set is one of Midline's own: not the author's until changed.
export function openingSample(): void { nextIsSample = true; }

// Started once the last session is restored. `fresh` means nothing was: the
// editor holds the sample course a first visit starts with.
export function startLibrary(fresh: boolean): () => void {
  const store = useProjectStore;
  begin(store.getState().project, fresh || isStarter(store.getState().project));
  if (opened.ready) void keepNow();
  onProjectFile((id, handle) => { void write(() => lib.rememberCourseFile(id, handle).catch(() => { /* Save asks again next time */ })); });
  void write(async () => {
    const old = await readPreviousCourse().catch(() => null);
    if (old) {
      if (!(await lib.courseMeta(old.id))) await lib.saveCourse(old);
      await clearPreviousCourse();
    }
    let id = old?.id;
    try { id = localStorage.getItem(BACK_KEY) ?? id; } catch { /* none */ }
    const meta = id && !back ? await lib.courseMeta(id) : undefined;
    if (meta && !meta.deletedAt && meta.id !== store.getState().project.id) { back = { id: meta.id }; useUiStore.getState().setPreviousCourse(meta.title); }
    await lib.sweep();
  });

  const stop = store.subscribe((s, before) => {
    if (s.project === before.project) return;
    const sample = nextIsSample;
    if (s.project.id !== before.project.id) {
      nextIsSample = false;
      leave(before.project);
      begin(s.project, sample);
      if (opened.ready) {
        const p = s.project;
        void write(() => lib.keepBefore(p, OTHER_COPY));
        void keepNow();
      }
      return;
    }
    if (s.past !== before.past && !s.past.length && !s.future.length) {
      // Another copy of the same course took its place.
      const note = replaceNote; replaceNote = undefined;
      const p = before.project;
      if (!isBlank(p)) keepVersion(p, note ?? OTHER_COPY);
      begin(s.project);
      void keepNow();
      return;
    }
    // Text boxes that fit themselves to their words change a course nobody has
    // touched. Every change by the author can be undone; these can't.
    if (!opened.edited && !s.past.length) return;
    if (!opened.edited) {
      opened.edited = true;
      const p = opened.project;
      if (!isBlank(p)) keepVersion(p);
      // Asks the browser not to clear this storage when it runs low. Firefox
      // shows a question for it, so it is not asked there.
      if (!/firefox/i.test(navigator.userAgent)) void navigator.storage?.persist?.().catch(() => false);
    }
    if (Date.now() - opened.versionAt > VERSION_EVERY) {
      opened.versionAt = Date.now();
      const p = before.project;
      keepVersion(p);
    }
    // Not put off by further changes, so a long stretch of work is kept too.
    timer ??= setTimeout(() => void keepNow(), SAVE_AFTER);
  });
  const hide = () => { if (document.visibilityState === 'hidden' && timer) void keepNow(); };
  document.addEventListener('visibilitychange', hide);
  return () => { stop(); document.removeEventListener('visibilitychange', hide); clearTimeout(timer); };
}

// Opens a course from the library in place of the current one, with the file
// it was last saved to. False when it is no longer there.
export async function openCourse(id: string): Promise<boolean> {
  if (id === useProjectStore.getState().project.id) return true;
  await queue;
  let p: Project | null = null, file: unknown = null;
  try { p = await lib.readCourse(id); file = await lib.courseFile(id); } catch { /* storage is off */ }
  p ??= back?.id === id ? back.project ?? null : null;
  if (!p) return false;
  setFileHandle(file ?? null);
  useProjectStore.getState().setProject(rememberLayout(p));
  return true;
}

export async function goBackToPreviousCourse(): Promise<void> {
  if (!back) return;
  const { id } = back;
  if (await openCourse(id)) useUiStore.getState().setToast({ message: `Back in ${titleOf(useProjectStore.getState().project)}` });
  else notify('That course is no longer here', 'It is not in this browser any more. If you saved it as a file, open it with File, Open project.');
}

// After a course opens: say so, and offer the way back.
export function courseOpened(name: string, verb = 'Opened'): void {
  const kept = back && back.id !== useProjectStore.getState().project.id ? useUiStore.getState().previousCourse : null;
  useUiStore.getState().setToast(kept
    ? { message: `${verb} ${name}. ${kept} is in My courses.`, action: { label: 'Go back', run: () => void goBackToPreviousCourse() } }
    : { message: `${verb} ${name}` });
}

// Puts an earlier version back. The course as it is now goes into the history.
export function restoreVersion(version: Project, when: string): void {
  const now = useProjectStore.getState().project;
  const swap = (p: Project, note: string) => { replaceNote = note; useProjectStore.getState().setProject(p); };
  swap(version, `Before going back to ${when}`);
  useUiStore.getState().setToast({ message: `This is the version from ${when}`, action: { label: 'Undo', run: () => swap(now, `The version from ${when}`) } });
}

// A cover or an earlier version is drawn in its own fonts.
export function loadFontsOf(p: Project): void {
  (p.fonts ?? []).forEach((f) => ensureFont(f));
  ensureEmbeddedFonts(p.embeddedFonts);
}

export const nameThisVersion = (name: string): Promise<void> => write(() => lib.keepVersion(useProjectStore.getState().project, { name }));

// "Today, 3:15 PM" where a full date would only be noise.
export function whenText(at: number, now = Date.now()): string {
  const d = new Date(at), today = new Date(now);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / lib.DAY);
  if (days === 0) return `today, ${time}`;
  if (days === 1) return `yesterday, ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) })}, ${time}`;
}
