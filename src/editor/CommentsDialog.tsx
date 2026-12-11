import { useMemo, useRef, useState } from 'react';
import type { ReviewComment } from '../schema/types';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { commentsText, mergeComments, newId, parseCommentsFile } from '../shared/reviewComments';
import { buildReviewHtml, publishAvailable, reviewFilename } from '../publish/packager';
import { Modal } from './Modal';
import { Lucide } from './lucide';

// Review comments (like Review 360). Send a review copy, bring the
// reviewers' files back in, then work through the comments slide by slide:
// reply, resolve, or jump to the object a pin points at.

const NAME_KEY = 'midline.reviewer';

export function CommentsDialog() {
  const open = useUiStore((s) => s.tool === 'comments');
  if (!open) return null;
  return <CommentsBody />;
}

function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function CommentsBody() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const select = useProjectStore((s) => s.select);
  const currentSlideId = useProjectStore((s) => s.selection.slideId);
  const close = () => useUiStore.getState().setTool(null);
  const [show, setShow] = useState<'open' | 'resolved' | 'all'>('open');
  const [note, setNote] = useState('');
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } });
  const fileRef = useRef<HTMLInputElement>(null);
  const comments = project.comments ?? [];
  const who = () => name.trim() || 'Author';
  const openCount = comments.filter((c) => !c.resolved).length;

  const setComments = (fn: (list: ReviewComment[]) => ReviewComment[]) => mutate((p) => {
    const next = fn(p.comments ?? []);
    p.comments = next.length ? next : undefined;
  });

  const groups = useMemo(() => project.slides.map((s, i) => ({
    slide: s, n: i + 1,
    list: comments.filter((c) => c.slideId === s.id && (show === 'all' || (show === 'open' ? !c.resolved : !!c.resolved)))
  })).filter((g) => g.list.length), [project.slides, comments, show]);
  const orphans = comments.filter((c) => !project.slides.some((s) => s.id === c.slideId));

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    let added = 0, replies = 0;
    const problems: string[] = [];
    let list = comments;
    for (const f of Array.from(files)) {
      try {
        const parsed = parseCommentsFile(await f.text());
        if (parsed.projectId && parsed.projectId !== project.id) problems.push(`${f.name} was made for another course ("${parsed.title}") and was skipped`);
        else { const m = mergeComments(list, parsed.comments); list = m.comments; added += m.added; replies += m.replies; }
      } catch (err) {
        problems.push(`${f.name}: ${err instanceof Error ? err.message : 'could not be read'}`);
      }
    }
    if (added || replies) setComments(() => list);
    setNote([`${added} new ${added === 1 ? 'comment' : 'comments'} and ${replies} new ${replies === 1 ? 'reply' : 'replies'} added.`, ...problems].join(' '));
    if (fileRef.current) fileRef.current.value = '';
  };

  const go = (c: ReviewComment) => {
    const slide = project.slides.find((s) => s.id === c.slideId);
    if (!slide) return;
    const onSlide = c.blockId && slide.layers.some((l) => l.blocks.some((b) => b.id === c.blockId));
    const layer = slide.layers.find((l) => l.blocks.some((b) => b.id === c.blockId)) ?? slide.layers[0];
    select({ slideId: slide.id, layerId: layer.id, blockId: onSlide ? c.blockId! : null, blockIds: onSlide ? [c.blockId!] : [] });
    close();
  };

  const objectName = (c: ReviewComment) => {
    if (!c.blockId) return null;
    for (const s of project.slides) for (const l of s.layers) {
      const b = l.blocks.find((x) => x.id === c.blockId);
      if (b) return b.name || b.type;
    }
    return 'a deleted object';
  };

  const sendCopy = () => {
    if (!publishAvailable()) { setNote('The review copy needs the published player, which this build does not have.'); return; }
    save(buildReviewHtml(project), reviewFilename(project));
    setNote('Review copy saved. Send the file to your reviewers; they open it in a browser, comment, and send back the file it gives them.');
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(commentsText(project)); setNote('Comments copied as text.'); }
    catch { setNote('The browser blocked the clipboard.'); }
  };

  const item = (c: ReviewComment) => (
    <li key={c.id} className={`cm-item${c.resolved ? ' resolved' : ''}`}>
      <div className="cm-meta">
        <strong>{c.author || 'Reviewer'}</strong> <span>{when(c.at)}</span>
        {c.x !== undefined ? <span> · pinned{objectName(c) ? ` on ${objectName(c)}` : ''}</span> : <span> · whole slide</span>}
        {c.resolved && <span className="cm-tag">Resolved</span>}
      </div>
      <p className="cm-text">{c.text}</p>
      {(c.replies ?? []).map((r) => (
        <div key={r.id} className="cm-reply"><strong>{r.author || 'Reviewer'}</strong> <span>{when(r.at)}</span><p>{r.text}</p></div>
      ))}
      {replyTo === c.id && (
        <div className="cm-reply-box">
          <textarea className="input" aria-label="Your reply" rows={2} value={replyText} onChange={(e) => setReplyText(e.target.value)} autoFocus />
          <div className="cm-row">
            <button type="button" className="btn btn-sm btn-accent" disabled={!replyText.trim()} onClick={() => {
              setComments((l) => l.map((x) => (x.id === c.id ? { ...x, replies: [...(x.replies ?? []), { id: newId('re'), author: who(), text: replyText.trim(), at: new Date().toISOString() }] } : x)));
              setReplyTo(null); setReplyText('');
            }}>Reply</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setReplyTo(null)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="cm-row">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(c)}><Lucide name="map-pin" size={13} />Go to {c.blockId ? 'object' : 'slide'}</button>
        {replyTo !== c.id && <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setReplyTo(c.id); setReplyText(''); }}>Reply</button>}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setComments((l) => l.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved || undefined } : x)))}>
          {c.resolved ? 'Reopen' : 'Resolve'}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" aria-label={`Delete the comment from ${c.author || 'Reviewer'}`} onClick={() => setComments((l) => l.filter((x) => x.id !== c.id))}>Delete</button>
      </div>
    </li>
  );

  const current = project.slides.find((s) => s.id === currentSlideId) ?? project.slides[0];
  return (
    <Modal title="Review comments" onClose={close} width="760px">
      <div className="cm-root">
        <div className="cm-steps">
          <button type="button" className="btn btn-accent" onClick={sendCopy}><Lucide name="mail" size={14} />Save a review copy</button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}><Lucide name="upload" size={14} />Bring in reviewer comments</button>
          <input ref={fileRef} type="file" accept=".json,application/json" multiple hidden aria-label="Reviewer comments files" onChange={(e) => importFiles(e.target.files)} />
          <button type="button" className="btn btn-ghost" onClick={copy} disabled={!comments.length}><Lucide name="copy" size={14} />Copy as text</button>
        </div>
        {note && <p className="cm-note" role="status">{note}</p>}
        <div className="cm-bar">
          <div className="cr-seg" role="group" aria-label="Which comments">
            {(['open', 'resolved', 'all'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={show === k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>
                {k === 'open' ? `Open (${openCount})` : k === 'resolved' ? `Resolved (${comments.length - openCount})` : 'All'}
              </button>
            ))}
          </div>
          <label className="cm-name">Your name <input className="input" value={name} onChange={(e) => { setName(e.target.value); try { localStorage.setItem(NAME_KEY, e.target.value); } catch { /* ignore */ } }} placeholder="Author" /></label>
        </div>
        {groups.length === 0 && <p className="cm-empty">{comments.length ? 'Nothing here.' : 'No comments yet. Save a review copy and send it to your reviewers, or add a comment below.'}</p>}
        {groups.map((g) => (
          <section key={g.slide.id} className="cm-group" aria-label={`Slide ${g.n}: ${g.slide.name}`}>
            <h3 className="cm-slide">Slide {g.n}: {g.slide.name}</h3>
            <ol className="cm-list">{g.list.map(item)}</ol>
          </section>
        ))}
        {orphans.length > 0 && show !== 'resolved' && (
          <section className="cm-group" aria-label="Deleted slides">
            <h3 className="cm-slide">On slides that were deleted</h3>
            <ol className="cm-list">{orphans.map(item)}</ol>
          </section>
        )}
        {current && (
          <div className="cm-new">
            <label className="field-label" htmlFor="cm-new-text">Add a comment on slide {project.slides.indexOf(current) + 1}: {current.name}</label>
            <textarea id="cm-new-text" className="input" rows={2} value={text} onChange={(e) => setText(e.target.value)} />
            <button type="button" className="btn btn-sm btn-accent" disabled={!text.trim()} onClick={() => {
              setComments((l) => [...l, { id: newId('cm'), slideId: current.id, author: who(), text: text.trim(), at: new Date().toISOString() }]);
              setText('');
            }}>Add comment</button>
          </div>
        )}
      </div>
    </Modal>
  );
}
