import { useEffect } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Keeps keyboard focus inside a dialog while it is open and hands focus back
// to whatever had it before when the dialog closes. On open, focus moves to
// the control marked data-autofocus, else the first one (or the dialog itself
// if it has none). When nothing had
// focus before (a dialog shown on page load), `fallback` names where focus
// goes on close, so a screen reader is not left on the page body.
export function useFocusTrap(ref: RefObject<HTMLElement>, active = true, fallback?: () => HTMLElement | null): void {
  useEffect(() => {
    const root = ref.current;
    if (!active || !root) return;
    const previous = document.activeElement as HTMLElement | null;
    const items = () => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
    (root.querySelector<HTMLElement>('[data-autofocus]') ?? items()[0] ?? root).focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      // A dialog opened on top of this one keeps its own focus.
      const over = document.activeElement?.closest('[role="dialog"]');
      if (over && over !== root && !root.contains(over) && !over.contains(root)) return;
      const list = items();
      if (!list.length) { e.preventDefault(); root.focus(); return; }
      const first = list[0];
      const last = list[list.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (current === first || !root.contains(current))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (current === last || !root.contains(current))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const back = previous && previous !== document.body && document.contains(previous) ? previous : null;
      if (back) { back.focus({ preventScroll: true }); return; }
      // The dialog is still mounted during cleanup; focus once it is gone.
      if (fallback) requestAnimationFrame(() => fallback()?.focus({ preventScroll: true }));
    };
  }, [ref, active]);
}
