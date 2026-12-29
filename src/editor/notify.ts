import { useUiStore } from '../state/uiStore';

// Messages that must be read, shown in the editor's own window (NoticeDialog)
// instead of the browser's alert box.
export function notify(title: string, message: string, lines?: string[]): void {
  useUiStore.getState().setToast(null);
  useUiStore.getState().setNotice({ title, message, lines });
}

// Something the author asked for did not happen. Also logged, so a failure
// can be found afterwards (the browser suites fail on this line).
export function notifyFailure(title: string, message: string): void {
  console.error(`[Midline] ${title}: ${message}`);
  notify(title, message);
}

// A file that would not open: say which file and what to try, not what the
// zip or JSON reader said.
export function openFailure(fileName: string, kind: string, err: unknown): void {
  const raw = err instanceof Error ? err.message : '';
  const unreadable = !raw || /zip|central directory|JSON|token|corrupt|unexpected|undefined|null/i.test(raw);
  notifyFailure(`${fileName} could not be opened`, unreadable
    ? `It is not a ${kind}, or the file is damaged or only partly downloaded. Check that it opens in the program that made it, save it there again, and try once more.`
    : raw);
}
