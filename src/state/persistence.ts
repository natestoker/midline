import type { Project } from '../schema/types';
import { sourceView } from '../engine/languages';

// Persistence design note (open question #3 from the brief):
// IndexedDB autosave for "it just remembers", plus JSON export/import as the
// portable escape hatch. This file holds the open course; every course and
// its earlier versions are in library.ts.

// Storage names keep the product's first name (eLearnForge) so projects and
// settings saved before the rename to Midline are still found.
const DB_NAME = 'elearnforge';
const STORE = 'projects';
const CURRENT_KEY = 'current';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveProject(project: Project): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(sourceView(project), CURRENT_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadProject(): Promise<Project | null> {
  const db = await openDb();
  const result = await new Promise<Project | null>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(CURRENT_KEY);
    req.onsuccess = () => resolve((req.result as Project) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

let currentFileHandle: any | null = null;

// The editor hears about a finished or an odd save through these, so this
// file (also in the player) needs nothing from the editor.
let onSaved: (fileName: string) => void = () => {};
export function onProjectSaved(fn: (fileName: string) => void): void { onSaved = fn; }

// Desktop-style Save: the file handle persists in IndexedDB (handles are
// structured-cloneable), so after a reload Save still overwrites the same
// file instead of prompting again. The browser re-asks write permission on
// the first Save of a session - that request happens inside the Save click,
// which satisfies the user-gesture requirement.
const HANDLE_KEY = 'fileHandle';

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  const result = await new Promise<T | null>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

// Before the course library (0.2.238) one earlier course was kept here. It is
// moved into the library the first time that version runs.
const PREVIOUS_KEY = 'previous';
export const readPreviousCourse = (): Promise<Project | null> => idbGet<Project>(PREVIOUS_KEY);
export const clearPreviousCourse = (): Promise<void> => idbPut(PREVIOUS_KEY, null);

// The library notes which file belongs to which course (editor/courseLibrary.ts),
// so Save still lands on the right one after changing courses.
let onFile: (projectId: string, handle: unknown) => void = () => {};
export function onProjectFile(fn: (projectId: string, handle: unknown) => void): void { onFile = fn; }

export function setFileHandle(handle: unknown | null): void { rememberHandle(handle ?? null); }

function rememberHandle(handle: unknown | null): void {
  currentFileHandle = handle;
  idbPut(HANDLE_KEY, handle).catch(() => { /* remembering is best-effort */ });
}

// Project-folder mode: pick a folder ONCE and every Save writes
// <title>.midline.json into it silently - no picker at all. The
// directory handle persists in IndexedDB like the file handle.
const DIR_KEY = 'dirHandle';
let currentDirHandle: any | null = null;

export function folderModeAvailable(): boolean {
  return typeof window !== 'undefined'
    && 'showDirectoryPicker' in window
    && window.location.protocol !== 'file:';
}

export function hasProjectFolder(): boolean {
  return currentDirHandle !== null;
}

export async function chooseProjectFolder(): Promise<boolean> {
  if (!folderModeAvailable()) return false;
  try {
    const dir = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
    currentDirHandle = dir;
    idbPut(DIR_KEY, dir).catch(() => { /* best effort */ });
    // The folder becomes the save target; any previous single-file target
    // is superseded.
    rememberHandle(null);
    return true;
  } catch {
    return false; // cancelled or blocked
  }
}

// Called once at app start: restore the last session's file/folder handles
// so the first Save overwrites the same project file.
export async function restoreFileHandle(): Promise<void> {
  try {
    const h = await idbGet<unknown>(HANDLE_KEY);
    if (h && typeof (h as { createWritable?: unknown }).createWritable === 'function') {
      currentFileHandle = h;
    }
    const d = await idbGet<unknown>(DIR_KEY);
    if (d && typeof (d as { getFileHandle?: unknown }).getFileHandle === 'function') {
      currentDirHandle = d;
    }
  } catch { /* no stored handles */ }
}

export function resetFileHandle(): void {
  rememberHandle(null);
}

async function ensurePermission(handle: any): Promise<boolean> {
  const opts = { mode: 'readwrite' };
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  return (await handle.requestPermission(opts)) === 'granted';
}

function projectFileName(project: Project): string {
  return `${project.title.replace(/[^\w\- ]+/g, '').trim() || 'project'}.midline.json`;
}

export async function importProjectJsonWithPicker(): Promise<Project | null> {
  if (typeof window !== 'undefined' && 'showOpenFilePicker' in window) {
    try {
      const [handle] = await (window as any).showOpenFilePicker({
        types: [{
          description: 'Midline Project',
          accept: { 'application/json': ['.json', '.midline.json', '.elearnforge.json'] }
        }],
        multiple: false
      });
      const file = await handle.getFile();
      const project = await importProjectJson(file);
      // Only a file that opened becomes the one Save writes to.
      rememberHandle(handle);
      onFile(project.id, handle);
      return project;
    } catch (e: any) {
      if (e && (e.name === 'AbortError' || e instanceof NotAProject)) {
        throw e; // Cancelled, or the wrong kind of file: the caller says so
      }
      console.warn('File System Access API failed, falling back to classic file input:', e);
    }
  }
  return null;
}

// Save As: always prompt for a (new) file, then keep writing there. Plain
// Save (exportProjectJson) overwrites the current file silently once a
// handle exists - from a Save As or from loading via the file picker.
export async function exportProjectJsonAs(project: Project): Promise<void> {
  const prev = currentFileHandle;
  currentFileHandle = null;
  await exportProjectJson(project, true); // always ask for the new name
  // Cancelled the picker: keep saving to the previous file.
  if (!currentFileHandle) currentFileHandle = prev;
}

// True when Save will overwrite a known file rather than prompting.
export function hasFileHandle(): boolean {
  return currentFileHandle !== null;
}

export async function exportProjectJson(project: Project, forcePicker = false): Promise<void> {
  if (typeof window !== 'undefined' && 'showSaveFilePicker' in window && window.location.protocol !== 'file:') {
    try {
      if (currentFileHandle && !(await ensurePermission(currentFileHandle))) {
        currentFileHandle = null;
      }

      // Folder mode: no file target yet, but a project folder is set -
      // write <title>.midline.json into it, no picker. (Save As skips
      // this: it always asks for the name.)
      if (!currentFileHandle && currentDirHandle && !forcePicker) {
        if (await ensurePermission(currentDirHandle)) {
          rememberHandle(await currentDirHandle.getFileHandle(projectFileName(project), { create: true }));
        } else {
          currentDirHandle = null;
        }
      }

      if (!currentFileHandle) {
        rememberHandle(await (window as any).showSaveFilePicker({
          suggestedName: projectFileName(project),
          types: [{
            description: 'Midline Project',
            accept: { 'application/json': ['.json', '.midline.json', '.elearnforge.json'] }
          }]
        }));
      }

      const writable = await currentFileHandle.createWritable();
      await writable.write(JSON.stringify(sourceView(project), null, 2));
      await writable.close();
      onFile(project.id, currentFileHandle);
      onSaved(currentFileHandle.name ?? projectFileName(project));
      return;
    } catch (e: any) {
      if (e && e.name === 'AbortError') {
        return; // User cancelled
      }
      console.warn('File System Access API failed, falling back to download:', e);
      currentFileHandle = null;
    }
  }

  const blob = new Blob([JSON.stringify(sourceView(project), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.title.replace(/[^\w\- ]+/g, '').trim() || 'project'}.midline.json`;
  a.click();
  URL.revokeObjectURL(url);
  onSaved(`${a.download} in your downloads`);
}

// A file that is not a project, in words an author can use.
class NotAProject extends Error {}

export function importProjectJson(file: File): Promise<Project> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const p = JSON.parse(String(reader.result)) as Project;
        if (!p || !Array.isArray(p.slides) || p.slides.length === 0) {
          throw new NotAProject();
        }
        if (!Array.isArray(p.variables)) p.variables = [];
        resolve(p);
      } catch {
        reject(new NotAProject('This is not a Midline project. Projects are .json files made with File, Save. To open a Storyline or PowerPoint file, use Open Storyline or Import PPTX in the File menu.'));
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}
