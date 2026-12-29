import { useUiStore } from '../state/uiStore';

// A question in the editor's own window (AskDialog) instead of the browser's
// prompt and confirm boxes. Things that undo brings back are not asked about:
// they happen, and the message that follows has an Undo button.
export interface Asking {
  title: string;
  message?: string;
  // A name to type, with what it starts as. Without it, a yes or no question.
  label?: string;
  value?: string;
  yes: string;
  danger?: boolean;
  answer: (value: string | null) => void;
}

const ask = (q: Omit<Asking, 'answer'>) => new Promise<string | null>((resolve) => {
  useUiStore.getState().asking?.answer(null);
  useUiStore.getState().setAsking({ ...q, answer: (v) => { useUiStore.getState().setAsking(null); resolve(v); } });
});
// The trimmed name, or null when the author backs out or leaves it empty.
export const askName = async (title: string, label: string, value: string, yes = 'Save') => (await ask({ title, label, value, yes }))?.trim() || null;
export const askFirst = async (title: string, message: string, yes: string) => (await ask({ title, message, yes, danger: true })) !== null;
