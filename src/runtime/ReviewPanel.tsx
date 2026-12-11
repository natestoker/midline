import { useEffect, useMemo, useState } from 'react';
import type { Project, ReviewComment, Slide } from '../schema/types';
import { blockAt, commentsFile, newId } from '../shared/reviewComments';

// The review copy of a course (like Review 360): reviewers read the
// earlier comments, add their own (pinned to a spot or for the whole
// slide), reply, and download their comments as a file for the author.
// Comments are kept in this browser until downloaded.

const NAME_KEY = 'midline.reviewer';
const storeKey = (projectId: string) => `midline.review.${projectId}`;

function loadMine(projectId: string): ReviewComment[] {
  try {
    const raw = localStorage.getItem(storeKey(projectId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

export interface ReviewState {
  comments: ReviewComment[]; // the course's own plus this reviewer's
  mine: ReviewComment[]; // what this reviewer added or replied to
  name: string;
  setName: (n: string) => void;
  pinning: boolean;
  setPinning: (on: boolean) => void;
  pending: { x: number; y: number; blockId?: string } | null;
  pinAt: (slide: Slide, x: number, y: number) => void;
  clearPin: () => void;
  add: (slideId: string, text: string) => void;
  reply: (commentId: string, text: string) => void;
  download: () => void;
}

export function useReview(project: Project, on: boolean): ReviewState {
  const [mine, setMine] = useState<ReviewComment[]>(() => (on ? loadMine(project.id) : []));
  const [name, setNameState] = useState(() => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } });
  const [pinning, setPinning] = useState(false);
  const [pending, setPending] = useState<{ x: number; y: number; blockId?: string } | null>(null);
  useEffect(() => {
    if (!on) return;
    try { localStorage.setItem(storeKey(project.id), JSON.stringify(mine)); } catch { /* storage full or blocked */ }
  }, [on, mine, project.id]);

  // The course's comments with this reviewer's replies folded in, then
  // this reviewer's new comments.
  const comments = useMemo(() => {
    const base = (project.comments ?? []).filter((c) => !c.resolved).map((c) => {
      const mineCopy = mine.find((m) => m.id === c.id);
      return mineCopy ? { ...c, replies: [...(c.replies ?? []), ...(mineCopy.replies ?? []).filter((r) => !(c.replies ?? []).some((x) => x.id === r.id))] } : c;
    });
    const fresh = mine.filter((m) => !(project.comments ?? []).some((c) => c.id === m.id));
    return [...base, ...fresh];
  }, [project.comments, mine]);

  const who = () => name.trim() || 'Reviewer';
  return {
    comments, mine, name, pinning, pending,
    setName: (n) => { setNameState(n); try { localStorage.setItem(NAME_KEY, n); } catch { /* ignore */ } },
    setPinning: (v) => { setPinning(v); if (!v) setPending(null); },
    pinAt: (slide, x, y) => { setPending({ x: Math.round(x), y: Math.round(y), blockId: blockAt(slide, x, y) }); setPinning(false); },
    clearPin: () => setPending(null),
    add: (slideId, text) => {
      if (!text.trim()) return;
      const c: ReviewComment = { id: newId('cm'), slideId, author: who(), text: text.trim(), at: new Date().toISOString(),
        ...(pending ? { x: pending.x, y: pending.y, ...(pending.blockId ? { blockId: pending.blockId } : {}) } : {}) };
      setMine((l) => [...l, c]);
      setPending(null);
    },
    reply: (commentId, text) => {
      if (!text.trim()) return;
      const r = { id: newId('re'), author: who(), text: text.trim(), at: new Date().toISOString() };
      setMine((l) => {
        const have = l.find((c) => c.id === commentId);
        if (have) return l.map((c) => (c.id === commentId ? { ...c, replies: [...(c.replies ?? []), r] } : c));
        const orig = (project.comments ?? []).find((c) => c.id === commentId);
        // Replying to a course comment carries a copy of it, so the
        // author's merge can match the reply up by id.
        return orig ? [...l, { ...orig, replies: [r] }] : l;
      });
    },
    download: () => {
      const blob = new Blob([JSON.stringify(commentsFile(project, mine), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const slug = (project.title || 'course').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'course';
      a.download = `${slug}-comments-${(name.trim() || 'reviewer').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };
}

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// Numbered pins over the slide, in slide pixels.
export function ReviewPins({ review, slideId }: { review: ReviewState; slideId: string }) {
  const here = review.comments.filter((c) => c.slideId === slideId);
  return (
    <>
      {here.map((c, i) => c.x !== undefined && c.y !== undefined && (
        <span key={c.id} className="review-pin" style={{ left: c.x, top: c.y }} aria-hidden="true">{i + 1}</span>
      ))}
      {review.pending && <span className="review-pin pending" style={{ left: review.pending.x, top: review.pending.y }} aria-hidden="true">+</span>}
    </>
  );
}

export function ReviewPanel({ review, slide, slideNumber }: { review: ReviewState; slide: Slide; slideNumber: number }) {
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const here = review.comments.filter((c) => c.slideId === slide.id);
  const mineCount = review.mine.length;
  return (
    <section className="review-panel" aria-label="Review comments">
      <div className="review-head">
        <h2>Comments on slide {slideNumber}</h2>
        <button type="button" className="review-btn" onClick={review.download} disabled={!review.mine.length}>
          Download my comments{mineCount ? ` (${mineCount})` : ''}
        </button>
      </div>
      <label className="review-field">
        <span>Your name</span>
        <input value={review.name} onChange={(e) => review.setName(e.target.value)} placeholder="So the author knows who wrote it" />
      </label>
      <ol className="review-list">
        {here.length === 0 && <li className="review-empty">No comments on this slide yet.</li>}
        {here.map((c, i) => (
          <li key={c.id} className="review-item">
            <div className="review-meta"><span className="review-num">{i + 1}</span> <strong>{c.author || 'Reviewer'}</strong> <span>{when(c.at)}</span>{c.x === undefined && <span> · whole slide</span>}</div>
            <p>{c.text}</p>
            {(c.replies ?? []).map((r) => (
              <div key={r.id} className="review-reply"><strong>{r.author || 'Reviewer'}</strong> <span>{when(r.at)}</span><p>{r.text}</p></div>
            ))}
            {replyTo === c.id ? (
              <div className="review-reply-box">
                <textarea aria-label={`Reply to comment ${i + 1}`} value={replyText} onChange={(e) => setReplyText(e.target.value)} rows={2} />
                <button type="button" className="review-btn accent" onClick={() => { review.reply(c.id, replyText); setReplyText(''); setReplyTo(null); }} disabled={!replyText.trim()}>Reply</button>
                <button type="button" className="review-btn" onClick={() => setReplyTo(null)}>Cancel</button>
              </div>
            ) : (
              <button type="button" className="review-link" onClick={() => { setReplyTo(c.id); setReplyText(''); }}>Reply</button>
            )}
          </li>
        ))}
      </ol>
      <div className="review-new">
        <label className="review-field">
          <span>New comment</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="What should change on this slide?" />
        </label>
        <div className="review-actions">
          <button type="button" className={`review-btn${review.pinning ? ' on' : ''}`} aria-pressed={review.pinning} onClick={() => review.setPinning(!review.pinning)}>
            {review.pending ? 'Move the pin' : review.pinning ? 'Click the slide…' : 'Pin to a spot'}
          </button>
          {review.pending && <button type="button" className="review-link" onClick={review.clearPin}>Remove pin</button>}
          <button type="button" className="review-btn accent" disabled={!text.trim()} onClick={() => { review.add(slide.id, text); setText(''); }}>Add comment</button>
        </div>
      </div>
      <p className="review-note">Your comments stay in this browser until you download them. Send the file to the course author.</p>
    </section>
  );
}
