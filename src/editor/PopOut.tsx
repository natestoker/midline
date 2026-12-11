// Shows its children in a browser window of their own, for a second
// monitor. The children stay part of the same React tree and the same
// stores, so nothing has to be kept in step: only styles, the theme and
// keyboard shortcuts are carried over to the new window.
import { ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface PopOutProps {
  name: string;          // window name, so a second click reuses the window
  title: string;
  width: number;
  height: number;
  onClose: () => void;   // the window was closed, or could not be opened
  onBlocked?: () => void; // the browser refused to open a window
  children: ReactNode;
}

const HEAD_MARK = 'data-popout-copy';

function copyHead(from: Document, to: Document) {
  to.head.querySelectorAll(`[${HEAD_MARK}]`).forEach((n) => n.remove());
  from.head.querySelectorAll('style, link[rel="stylesheet"]').forEach((n) => {
    const c = to.importNode(n, true) as HTMLElement;
    c.setAttribute(HEAD_MARK, '');
    to.head.appendChild(c);
  });
}

function copyRootLook(from: Document, to: Document) {
  const a = from.documentElement, b = to.documentElement;
  for (const name of ['data-theme', 'style', 'class', 'lang', 'dir']) {
    const v = a.getAttribute(name);
    if (v === null) b.removeAttribute(name); else b.setAttribute(name, v);
  }
  to.body.className = `${from.body.className} popout-body`.trim();
}

const typingIn = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
};

export function PopOut({ name, title, width, height, onClose, onBlocked, children }: PopOutProps) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  const blockedRef = useRef(onBlocked);
  closeRef.current = onClose;
  blockedRef.current = onBlocked;

  useEffect(() => {
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + window.outerHeight - height - 40));
    const w = window.open('', name, `popup=yes,width=${width},height=${height},left=${left},top=${top}`);
    if (!w) {
      blockedRef.current?.();
      closeRef.current();
      return;
    }
    const doc = w.document;
    doc.title = title;
    doc.body.replaceChildren();
    copyHead(document, doc);
    copyRootLook(document, doc);
    const el = doc.createElement('div');
    el.className = 'popout-root';
    doc.body.appendChild(el);

    // Keep the look in step: theme, accent and any style added later.
    const look = new MutationObserver(() => copyRootLook(document, doc));
    look.observe(document.documentElement, { attributes: true });
    look.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const head = new MutationObserver(() => copyHead(document, doc));
    head.observe(document.head, { childList: true });

    // Shortcuts (undo, delete, nudge ...) are handled in the main window.
    // Pass a key press on, unless the author is typing in a field here.
    const onKey = (e: KeyboardEvent) => {
      if (typingIn(e.target)) return;
      const copy = new KeyboardEvent('keydown', {
        key: e.key, code: e.code, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
        repeat: e.repeat, bubbles: true, cancelable: true
      });
      if (!document.body.dispatchEvent(copy)) e.preventDefault();
    };
    doc.addEventListener('keydown', onKey);

    let done = false;
    const gone = () => { if (!done) { done = true; closeRef.current(); } };
    w.addEventListener('pagehide', gone);
    const mainGone = () => { try { w.close(); } catch { /* already closed */ } };
    window.addEventListener('pagehide', mainGone);
    // Some browsers do not fire pagehide for a blank popup: watch for it.
    const watch = window.setInterval(() => { if (w.closed) gone(); }, 700);

    setHost(el);
    return () => {
      done = true;
      window.clearInterval(watch);
      look.disconnect();
      head.disconnect();
      window.removeEventListener('pagehide', mainGone);
      try { doc.removeEventListener('keydown', onKey); w.removeEventListener('pagehide', gone); w.close(); } catch { /* already closed */ }
      setHost(null);
    };
  }, [name, title, width, height]);

  return host ? createPortal(children, host) : null;
}
