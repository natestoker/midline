import { createContext, useContext, useState, type ReactNode } from 'react';
import { Lucide } from './lucide';

// "Find a setting": the inspector puts the search text here. A section whose
// title, summary or keywords don't match hides; one that matches opens.
export const SettingFilter = createContext('');

export function matchesSetting(query: string, ...texts: (string | undefined)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = texts.filter(Boolean).join(' ').toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}

// A collapsible inspector section. Closed, it shows a one-line summary of
// what is inside. Whether it is open is remembered per `id` in this browser.
export function Section({ id, title, summary, keywords, defaultOpen = false, children }: {
  id: string; title: string; summary?: string; keywords?: string; defaultOpen?: boolean; children: ReactNode;
}) {
  const filter = useContext(SettingFilter);
  const key = `elearnforge.section.${id}`;
  const [open, setOpen] = useState(() => {
    try { const v = localStorage.getItem(key); return v === null ? defaultOpen : v === '1'; } catch { return defaultOpen; }
  });
  if (filter.trim() && !matchesSetting(filter, title, summary, keywords)) return null;
  const shown = open || Boolean(filter.trim());
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* private mode */ }
  };
  return (
    <section className={`insp-fold${shown ? ' open' : ''}`} data-section={id}>
      <button type="button" className="insp-fold-head" aria-expanded={shown} onClick={toggle}>
        <Lucide name={shown ? 'chevron-up' : 'chevron-down'} size={14} />
        <span className="insp-fold-title">{title}</span>
        {!shown && summary && <span className="insp-fold-summary">{summary}</span>}
      </button>
      {shown && <div className="insp-fold-body">{children}</div>}
    </section>
  );
}
