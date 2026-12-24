import type { Project } from '../schema/types';
import { collectText } from '../publish/courseText';

// Plain, lower-case text per slide (title, on-slide text and notes) for the
// course menu's search box.
export function slideSearchIndex(project: Project): Map<string, string> {
  const out = new Map<string, string>();
  const add = (id: string, text: string) => out.set(id, `${out.get(id) ?? ''} ${text}`);
  for (const s of project.slides) add(s.id, `${s.name} ${s.menu?.title ?? ''} ${s.notes ?? ''}`);
  for (const u of collectText(project)) if (u.slideId) add(u.slideId, u.format === 'html' ? htmlText(u.text) : u.text);
  for (const [id, text] of out) out.set(id, text.replace(/\s+/g, ' ').toLowerCase());
  return out;
}

function htmlText(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

// Every word of the query has to appear somewhere on the slide.
export function slideMatches(index: Map<string, string>, slideId: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = index.get(slideId) ?? '';
  return words.every((w) => text.includes(w));
}
