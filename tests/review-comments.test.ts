import { blockAt, commentsFile, commentsText, mergeComments, parseCommentsFile } from '../src/shared/reviewComments';
import type { ReviewComment } from '../src/schema/types';
import { createDemoProject } from '../src/schema/factory';

// Review comments: the file, merging a reviewer's file, and pins.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const c = (id: string, extra: Partial<ReviewComment> = {}): ReviewComment => ({ id, slideId: 's1', author: 'Ana', text: `note ${id}`, at: '2026-12-10T10:00:00Z', ...extra });
const mine = [c('a'), c('b', { replies: [{ id: 'r1', author: 'Author', text: 'Fixed', at: 'x' }] })];
const theirs = [c('b', { resolved: true, replies: [{ id: 'r1', author: 'Author', text: 'Fixed', at: 'x' }, { id: 'r2', author: 'Ana', text: 'Thanks', at: 'y' }] }), c('c')];
const m = mergeComments(mine, theirs);
eq('new comments and replies are counted', [m.added, m.replies], [1, 1]);
eq('a comment is not doubled', m.comments.map((x) => x.id), ['a', 'b', 'c']);
eq('replies join by id', m.comments[1].replies?.map((r) => r.id), ['r1', 'r2']);
eq('resolved on either side stays resolved', m.comments[1].resolved, true);
eq('merging does not change the original list', mine[1].replies?.length, 1);
eq('merging the same file twice adds nothing', mergeComments(m.comments, theirs).added + mergeComments(m.comments, theirs).replies, 0);

const p = createDemoProject();
const file = JSON.stringify(commentsFile(p, [c('z', { slideId: p.slides[0].id })]));
const back = parseCommentsFile(file);
eq('the file reads back', [back.projectId, back.comments.length], [p.id, 1]);
let err = '';
try { parseCommentsFile('{"kind":"other"}'); } catch (e) { err = (e as Error).message; }
eq('another kind of file is refused', err, 'That file is not a Midline comments file.');
try { parseCommentsFile('nope'); } catch (e) { err = (e as Error).message; }
eq('a file that is not JSON is refused', err, 'That file is not a comments file (it is not JSON).');
eq('broken entries are dropped', parseCommentsFile(JSON.stringify({ kind: 'midline-review-comments', comments: [{ id: 1 }, c('ok')] })).comments.map((x) => x.id), ['ok']);

const s = p.slides[0];
const top = [...s.layers[0].blocks].reverse()[0];
eq('a pin finds the object under it', blockAt(s, top.x + 1, top.y + 1) !== undefined, true);
eq('a pin off every object finds none', blockAt(s, -50, -50), undefined);

p.comments = [c('t1', { slideId: s.id, replies: [{ id: 'r', author: 'Author', text: 'Done', at: 'x' }] }), c('t2', { slideId: s.id, resolved: true })];
eq('comments as text', commentsText(p).split('\n'), [`Slide 1: ${s.name}`, '- Ana: note t1', '  - Author: Done', '- [resolved] Ana: note t2']);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
