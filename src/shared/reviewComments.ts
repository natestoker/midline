// Review comments: merging a reviewer's file into the project, the file
// format, and finding the object under a pin. Shared by the editor and the
// review copy of the player.
import type { Project, ReviewComment, Slide } from '../schema/types';

export const COMMENTS_FILE_KIND = 'midline-review-comments';

export interface CommentsFile {
  kind: typeof COMMENTS_FILE_KIND;
  version: 1;
  projectId: string;
  title: string;
  comments: ReviewComment[];
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function commentsFile(project: Pick<Project, 'id' | 'title'>, comments: ReviewComment[]): CommentsFile {
  return { kind: COMMENTS_FILE_KIND, version: 1, projectId: project.id, title: project.title, comments };
}

// Read a reviewer's file. Throws with a plain message when it isn't one.
export function parseCommentsFile(text: string): CommentsFile {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('That file is not a comments file (it is not JSON).'); }
  const f = data as Partial<CommentsFile>;
  if (!f || f.kind !== COMMENTS_FILE_KIND || !Array.isArray(f.comments)) throw new Error('That file is not a Midline comments file.');
  const comments = f.comments.filter((c): c is ReviewComment =>
    !!c && typeof c.id === 'string' && typeof c.slideId === 'string' && typeof c.text === 'string');
  return { kind: COMMENTS_FILE_KIND, version: 1, projectId: String(f.projectId ?? ''), title: String(f.title ?? ''), comments };
}

// Merge comments by id. Replies join by id too; a comment resolved on
// either side stays resolved. Returns the merged list and how many comments
// and replies were new.
export function mergeComments(mine: ReviewComment[], theirs: ReviewComment[]): { comments: ReviewComment[]; added: number; replies: number } {
  const out = mine.map((c) => ({ ...c, replies: c.replies ? [...c.replies] : undefined }));
  const byId = new Map(out.map((c) => [c.id, c]));
  let added = 0, replies = 0;
  for (const c of theirs) {
    const have = byId.get(c.id);
    if (!have) {
      const copy = { ...c, replies: c.replies ? [...c.replies] : undefined };
      out.push(copy); byId.set(c.id, copy); added++; replies += c.replies?.length ?? 0;
      continue;
    }
    if (c.resolved) have.resolved = true;
    for (const r of c.replies ?? []) {
      if (!(have.replies ?? []).some((x) => x.id === r.id)) { have.replies = [...(have.replies ?? []), r]; replies++; }
    }
  }
  return { comments: out, added, replies };
}

// The topmost object under a point (on layers showing at the start) on the slide, for a pin.
export function blockAt(slide: Slide, x: number, y: number): string | undefined {
  let hit: string | undefined;
  for (const layer of slide.layers) {
    if (layer !== slide.layers[0] && !layer.visibleByDefault) continue;
    for (const b of layer.blocks) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) hit = b.id;
    }
  }
  return hit;
}

// Plain text summary for a copy button or a report.
export function commentsText(project: Project): string {
  const lines: string[] = [];
  project.slides.forEach((s, i) => {
    const list = (project.comments ?? []).filter((c) => c.slideId === s.id);
    if (!list.length) return;
    lines.push(`Slide ${i + 1}: ${s.name}`);
    for (const c of list) {
      lines.push(`- ${c.resolved ? '[resolved] ' : ''}${c.author || 'Reviewer'}: ${c.text}`);
      for (const r of c.replies ?? []) lines.push(`  - ${r.author || 'Reviewer'}: ${r.text}`);
    }
    lines.push('');
  });
  return lines.join('\n').trim();
}
