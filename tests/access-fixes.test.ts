import { runChecks, type Check } from '../src/publish/checks';
import { applyFixes, type FixOp } from '../src/publish/accessFixes';
import { namesColorOnly, readBackwards, saysNothing, smallText } from '../src/publish/accessChecks';
import { lowContrastText } from '../src/publish/contrastCheck';
import { addLanguage, enterLanguage, languageStatus, translateInto } from '../src/engine/languages';
import { createDemoProject } from '../src/schema/factory';

// The one-click accessibility fixes: each clears its own finding, and what
// only the author can judge never gets one.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string, type: string, props: any, y = 100, extra: any = {}) => ({ id, name: id, type, x: 100, y, w: 400, h: 60, props, ...extra });
const text = (id: string, html: string, y = 100, extra: any = {}, more: any = {}) => blk(id, 'text', { html, fontSize: 20, align: 'left', ...extra }, y, more);
const mk = (blocks: any[], slide: any = {}, extra: any = {}) => ({ id: 'p', title: 't', variables: [], ...extra, slides: [{ id: 's1', name: 'One', width: 960, height: 540, triggers: [], layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks }], ...slide }] }) as any;
const find = (p: any, re: RegExp): Check | undefined => runChecks(p, 'web').find((c) => c.sev !== 'pass' && re.test(c.title));
const ops = (c?: Check): FixOp[] => (c?.op ? [c.op] : (c?.items ?? []).flatMap((i) => (i.op ? [i.op] : [])));
// Fix everything a check offers, and say whether the check is gone.
const cures = (name: string, start: any, re: RegExp) => {
  let p = start;
  const c = find(p, re);
  eq(`${name}: found, with a fix`, [!!c, ops(c).length > 0], [true, true]);
  applyFixes(p, ops(c));
  // The store hands out new objects after a change; so does this.
  p = structuredClone(p);
  eq(`${name}: the fix clears it`, find(p, re)?.title, undefined);
  return p;
};
const block = (p: any, id: string) => p.slides[0].layers[0].blocks.find((b: any) => b.id === id);

// ---- contrast ----
let p = cures('faint text', mk([text('a', '<p>Hello</p>', 100, { color: '#bbbbbb' })]), /hard to read/);
eq('the new color is a gray, not black', /^#(..)\1\1$/.test(block(p, 'a').props.color) && block(p, 'a').props.color !== '#000000', true);
p = cures('a faint span', mk([text('a', '<p>Hi <span style="color:#ffee00; background-color:#eeeeee">x</span></p>')]), /hard to read/);
eq('only the span changed', [block(p, 'a').props.color, /background-color:#eeeeee/.test(block(p, 'a').props.html)], [undefined, true]);
p = cures('text on a gradient', mk([text('a', '<p>Hi</p>', 100, { color: '#888888' })], { background: { type: 'gradient', from: '#ffffff', to: '#dddddd' } }), /hard to read/);
const both = find(mk([text('a', '<p>Hi</p>', 100, { color: '#888888' })], { background: { type: 'gradient', from: '#000000', to: '#ffffff' } }), /hard to read/);
eq('no color reads on black to white: a warning with no fix', [!!both, ops(both).length], [true, 0]);
p = cures('a theme color', mk([text('a', '<p>Hi <span style="color: var(--mt-accent3, #9BBB59)">x</span></p>', 100, { color: 'theme:accent6' })]), /hard to read/);
eq('it stays a theme color', [/^theme:accent6\/\d$/.test(block(p, 'a').props.color), /var\(--mt-accent3-\d, #/.test(block(p, 'a').props.html)], [true, true]);

// Another language carries the same colors.
p = mk([text('a', '<p><span style="color:#ffee00">Hello</span></p>')]);
addLanguage(p, 'es');
translateInto(p, 'es', new Map([['s1|a|html', '<p><span style="color:#ffee00">Hola</span></p>']]));
const before = languageStatus(p, 'es').changed.length;
enterLanguage(p, 'es');
applyFixes(p, ops(find(p, /hard to read/)));
eq('fixed while Spanish is open: still Spanish', [p.viewing?.code, /Hola/.test(block(p, 'a').props.html), /ffee00/.test(block(p, 'a').props.html)], ['es', true, false]);
eq('the original is fixed and the translation is not out of date', [lowContrastText(runLang(p)).length, languageStatus(p, 'es').changed.length], [0, before]);
function runLang(x: any) { const c = structuredClone(x); applyFixes(c, []); return c.viewing ? { ...c, slides: c.slides } : c; }

// ---- keyboard ----
const hover = (event: string, actions: any[]) => ({ id: `t_${event}`, event, sourceBlockId: 'a', conditions: [], actions });
const layers = [{ id: 'base', name: 'Base', visibleByDefault: true, blocks: [text('a', '<p>Term</p>')] }, { id: 'tip', name: 'Tip', visibleByDefault: false, blocks: [] }];
p = cures('hover with a leave', mk([], { layers: structuredClone(layers), triggers: [hover('onHover', [{ type: 'showLayer', layerId: 'tip' }]), hover('onMouseLeave', [{ type: 'hideLayer', layerId: 'tip' }])] }), /need.* a mouse/);
eq('a click and a focus-leave join the hover', p.slides[0].triggers.map((t: any) => t.event), ['onHover', 'onClick', 'onLoseFocus', 'onMouseLeave']);
p = cures('double-click', mk([], { layers: structuredClone(layers), triggers: [hover('onDoubleClick', [{ type: 'showLayer', layerId: 'tip' }])] }), /need.* a mouse/);
eq('a double-click becomes a click', p.slides[0].triggers.map((t: any) => t.event), ['onClick']);
const adds = find(mk([], { layers, triggers: [hover('onHover', [{ type: 'adjustVariable', variableId: 'v', delta: 1 }])] }), /need.* a mouse/);
eq('an action that would count twice is only a warning', [!!adds, ops(adds).length], [true, 0]);
eq('an object that only changes its own look is fine', find(mk([], { layers, triggers: [hover('onHover', [{ type: 'setState', blockId: 'self', state: 'selected' }])] }), /a mouse/), undefined);

// ---- reading order ----
p = cures('a title added last', mk([text('body', '<p>Body</p>', 200), text('title', '<h1>Title</h1>', 20)]), /out of order/);
eq('top to bottom now', [p.slides[0].focusOrder, p.slides[0].layers[0].blocks.map((b: any) => b.id)], [['title', 'body'], ['body', 'title']]);
const sl = mk([]).slides[0];
eq('side by side is left alone', readBackwards([text('r', '<p>R</p>', 200, {}, { x: 500 }), text('l', '<p>L</p>', 20, {}, { x: 20 })] as any, sl), null);
eq('an object that comes in later is read later', readBackwards([text('b', '<p>B</p>', 200), text('late', '<p>L</p>', 20, {}, { timing: { start: 4 } })] as any, sl), null);

// ---- small text ----
p = cures('small text with room', mk([text('a', '<p>Tiny</p>', 100, { fontSize: 7 })]), /very small/);
eq('raised to the least readable size', block(p, 'a').props.fontSize, 11);
eq('no room: no fix', smallText(text('a', `<p>${'word '.repeat(200)}</p>`, 100, { fontSize: 7 }) as any, sl), { need: 11, fits: false });
eq('a 1280 slide needs 14', smallText(text('a', '<p>x</p>', 100, { fontSize: 13 }) as any, { ...sl, width: 1280, height: 720 })?.need, 14);

// ---- the player ----
const vtt = 'WEBVTT\n\n00:00.000 --> 00:02.000\nHi';
p = cures('captions with no transcript', mk([text('a', '<p>x</p>')], { timeline: { duration: 5, autoAdvance: false, captionsVtt: vtt } }), /no transcript/);
eq('the player keeps its buttons', [p.player.transcript, p.player.next.show], [true, true]);
cures('no pause button', mk([text('a', '<p>x</p>')], { timeline: { duration: 5, autoAdvance: false } }, { player: { playPause: false } }), /can't pause/);
cures('endless motion', mk([text('a', '<p>x</p>', 100, {}, { emphasis: 'pulse' })]), /never stops moving/);
cures('music', mk([], {}, { backgroundAudio: { tracks: [{ id: 'm', name: 'm', src: 'x' }], volume: 1, loop: true, autoplay: true } }), /off switch/);
cures('a video that starts itself', mk([blk('v', 'video', { src: 'x', autoplay: true, controls: false, loop: true, captionsVtt: vtt })]), /can't be paused/);

// ---- audio transcripts ----
p = cures('a clip an AI voice read', mk([blk('c', 'audio', { src: 'x', controls: true, autoplay: false, voiceScript: 'New draft', spoken: 'What it says' })]), /no transcript/);
eq('it gets the words that were spoken, not a later draft', block(p, 'c').props.transcript, 'What it says');
const clip = find(mk([blk('c', 'audio', { src: 'x', controls: true, autoplay: false, voiceScript: 'Maybe' })]), /no transcript/);
eq('a clip whose words are not known gets no fix', [!!clip, ops(clip).length], [true, 0]);

// ---- only the author knows: never a fix ----
const judged: [string, any, RegExp][] = [
  ['a large picture', mk([{ ...blk('i', 'image', { src: 'x', alt: '', fit: 'contain' }), h: 300 }]), /no alt text/],
  ['a video with no captions', mk([blk('v', 'video', { src: 'x', autoplay: false, controls: true })]), /without captions/],
  ['a direction by color', mk([text('a', '<p>Click the green button to go on.</p>')]), /by its color/],
  ['a click here link', mk([text('a', '<p>For more, <a href="https://x.y">click here</a>.</p>')]), /where it leads/],
  ['a field with no label', mk([blk('f', 'textEntry', { placeholder: '', fontSize: 16, multiline: false })]), /no label/],
  ['a timed quiz', mk([], {}, { quizzes: [{ id: 'q', name: 'Q', slideIds: [], timeLimit: 60 }] }), /time limit/]
];
for (const [name, proj, re] of judged) { const c = find(proj, re); eq(`${name}: a warning with no fix`, [!!c, ops(c).length], [true, 0]); }
eq('color words that name no object pass', [namesColorOnly('The red team wins'), namesColorOnly('Select Start to begin'), !!namesColorOnly('Correct answers are shown in green')], [null, null, true]);
eq('labels that say nothing', ['Click here', 'Read more', 'Here.', 'Start the course', 'Read the policy'].map(saysNothing), [true, true, true, false, false]);

// ---- This is fine ----
p = judged[2][1];
const key = find(p, /by its color/)!.items![0].review!;
applyFixes(p, [{ kind: 'review', key }]);
eq('marked as fine: gone from the list, kept as a pass', [find(p, /by its color/), runChecks(p, 'web').some((c) => c.sev === 'pass' && /marked as fine/.test(c.title))], [undefined, true]);
block(p, 'a').props.html = '<p>Click the red button to go on.</p>';
eq('new words bring the warning back', !!find(p, /by its color/), true);
applyFixes(p, [{ kind: 'unreview' }]);
eq('Check again forgets the marks', p.reviewed, undefined);

// ---- objects borrowed from a master ----
const master = { ...mk([text('m', '<p>Footer</p>', 100, { color: '#cccccc' })]).slides[0], id: 'mast', master: true };
p = mk([text('a', '<p>x</p>', 300)], { masterId: 'mast' });
p.slides.push(master);
const shared = find(p, /hard to read/);
eq('text on a master is a warning that opens the master, with no fix', [shared?.items?.[0].slideId, ops(shared).length], ['mast', 0]);

eq('the demo course has nothing to fix', runChecks(createDemoProject(), 'web').filter((c) => c.sev !== 'pass').map((c) => c.title), []);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
