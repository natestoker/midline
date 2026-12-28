import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { applyFixes, type FixOp } from '../publish/accessFixes';
import type { Check } from '../publish/checks';

// Every fix a check offers: its own, or one for each object it lists.
export const fixesOf = (c: Check): FixOp[] => (c.op ? [c.op] : (c.items ?? []).flatMap((i) => (i.op ? [i.op] : [])));

// Runs one-click fixes as a single undo step and says so, with Undo.
export function runFixes(ops: FixOp[], done?: string): void {
  let n = 0;
  useProjectStore.getState().mutate((p) => { n = applyFixes(p, ops); });
  const after = useProjectStore.getState().project;
  useUiStore.getState().setToast(n
    ? {
      message: done ?? (n === 1 ? 'Fixed.' : `Fixed ${n}.`),
      // Only while it is still the last change: later work is not undone.
      action: { label: 'Undo', run: () => { const s = useProjectStore.getState(); if (s.project === after) s.undo(); else useUiStore.getState().setToast({ message: 'The course has changed since. Use Undo in the toolbar.' }); } }
    }
    : { message: 'That object is no longer there.' });
}
