import { create } from 'zustand';
import { useProjectStore } from '../../state/projectStore';
import { useUiStore } from '../../state/uiStore';
import { tutorialById, type Now, type Seen } from './tutorials';

// Which tutorial is running and how far the author has got. Kept in this
// browser, never in the project.
const KEY = 'midline.tutorials';
interface Progress { done: string[]; at: Record<string, number> }

const load = (): Progress => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Progress>;
    const done = Array.isArray(v.done) ? v.done.filter((id) => tutorialById(id)) : [];
    const at = Object.fromEntries(Object.entries(v.at ?? {}).filter(([id, n]) => {
      const t = tutorialById(id);
      return t && Number.isInteger(n) && n > 0 && n < t.steps.length;
    }));
    return { done, at };
  } catch { return { done: [], at: {} }; }
};
const keep = (p: Progress) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private window */ } };

export const lookNow = (): Now => {
  const { project, selection } = useProjectStore.getState();
  const u = useUiStore.getState();
  return { project, selection, open: { preview: u.previewOpen, publish: u.publishOpen, report: u.tool === 'report' || (!!u.storyImportReport && !u.storyImportReport.saved), phone: u.phoneView } };
};

interface TutorialStore extends Progress {
  // step === the number of steps means the closing note is showing.
  running: { id: string; step: number } | null;
  start: Now | null; // the course when this step began
  seen: Seen;
  begin: (id: string, step?: number) => void;
  go: (step: number) => void;
  stop: () => void;
  see: (open: Seen) => void;
}

export const useTutorials = create<TutorialStore>((set, get) => ({
  ...load(),
  running: null,
  start: null,
  seen: { preview: false, publish: false, report: false, phone: false },
  begin: (id, step) => {
    if (!tutorialById(id)) return;
    set({ running: { id, step: 0 } });
    get().go(step ?? get().at[id] ?? 0);
  },
  go: (step) => {
    const id = get().running?.id;
    const t = id ? tutorialById(id) : undefined;
    if (!id || !t) return;
    const n = Math.max(0, Math.min(t.steps.length, step));
    const over = n === t.steps.length;
    const at = { ...get().at };
    if (over || n === 0) delete at[id]; else at[id] = n;
    const done = over && !get().done.includes(id) ? [...get().done, id] : get().done;
    keep({ done, at });
    const now = lookNow();
    set({ running: { id, step: n }, start: now, seen: now.open, at, done });
  },
  stop: () => set({ running: null, start: null }),
  see: (open) => {
    const s = get().seen;
    const seen = { preview: s.preview || open.preview, publish: s.publish || open.publish, report: s.report || open.report, phone: s.phone || open.phone };
    if (seen.preview !== s.preview || seen.publish !== s.publish || seen.report !== s.report || seen.phone !== s.phone) set({ seen });
  }
}));
