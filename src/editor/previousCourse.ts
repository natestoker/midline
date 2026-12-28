import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { readPreviousCourse, resetFileHandle, savePreviousCourse } from '../state/persistence';
import type { Project } from '../schema/types';

// The editor holds one course at a time, and opening another one used to end
// the first for good: no question, no undo, and the autosave overwritten a
// second later. The course that was open is now kept, and File > Go back to
// brings it back (which keeps the one just left, so it works both ways).

const isBlank = (p: Project) => p.slides.length === 1 && p.slides[0].layers.every((l) => !l.blocks.length) && !p.variables.length;

let previous: Project | null = null;

function keep(p: Project): void {
  previous = p;
  useUiStore.getState().setPreviousCourse(p.title || 'Untitled course');
  savePreviousCourse(p).catch(() => { /* kept for this session at least */ });
}

// Started once the last session is restored. `seedId` is the sample course a
// first visit starts with: nothing of the author's until it is edited.
export function watchPreviousCourse(seedId: string | null): () => void {
  readPreviousCourse().then((p) => {
    if (p && !previous) { previous = p; useUiStore.getState().setPreviousCourse(p.title || 'Untitled course'); }
  }).catch(() => { /* none kept */ });
  return useProjectStore.subscribe((s, before) => {
    if (s.project.id === before.project.id) return;
    if (isBlank(before.project) || (before.project.id === seedId && !before.past.length)) return;
    keep(before.project);
  });
}

export function goBackToPreviousCourse(): void {
  if (!previous) return;
  const p = previous;
  // The next Save asks where, so it can't land on the other course's file.
  resetFileHandle();
  useProjectStore.getState().setProject(p);
  useUiStore.getState().setToast({ message: `Back in ${p.title || 'Untitled course'}` });
}

// After a file opens: say so, and offer the way back.
export function courseOpened(name: string): void {
  const kept = useUiStore.getState().previousCourse;
  useUiStore.getState().setToast(kept
    ? { message: `Opened ${name}. ${kept} is kept under File.`, action: { label: 'Go back', run: goBackToPreviousCourse } }
    : { message: `Opened ${name}` });
}
