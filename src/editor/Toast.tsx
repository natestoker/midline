import { useEffect } from 'react';
import { useUiStore } from '../state/uiStore';
import { Lucide } from './lucide';

// One toast at a time, bottom-center. Used for "deleted · Undo" so a delete is
// never a dead end and never needs a confirm dialog.
export function Toast() {
  const toast = useUiStore((s) => s.toast);
  const setToast = useUiStore((s) => s.setToast);
  // The Publish window asks the same question, and its buttons are under this.
  const publishOpen = useUiStore((st) => st.publishOpen);
  useEffect(() => { if (publishOpen && toast?.stay) setToast(null); }, [publishOpen, toast, setToast]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.stay ? 25000 : 6000);
    return () => clearTimeout(t);
  }, [toast, setToast]);
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.message}</span>
      {toast.action && <button type="button" className="toast-action" onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}
      {toast.other && <button type="button" className="toast-action" onClick={() => { toast.other!.run(); setToast(null); }}>{toast.other.label}</button>}
      <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => setToast(null)}><Lucide name="x" size={14} /></button>
    </div>
  );
}
