// Feedback masters: one shared look for feedback layers. The master's
// objects sit under each layer's own, and its Close button closes whichever
// layer shows it.
import { Runtime } from '../src/engine/runtime';
import { composeSlide, feedbackBlocksFor, feedbackMasters, feedbackSlot, masterCopyId, masterOf, masterUseCount, masterUsers, resolveMasters, slideMasters, FEEDBACK_SLOT_NAME } from '../src/engine/masters';
import { runChecks } from '../src/publish/checks';
import { useProjectStore } from '../src/state/projectStore';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const shape = (id: string, extra: any = {}) => ({ id, type: 'shape', name: id, x: 0, y: 0, w: 100, h: 40, props: {}, ...extra });
const text = (id: string, html: string, name = id) => ({ id, type: 'text', name, x: 10, y: 20, w: 300, h: 40, props: { html } });
const make = (): any => ({
  id: 'p', title: 'Feedback', variables: [],
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' } },
  slides: [
    {
      id: 'q', name: 'q', width: 960, height: 540, masterId: 'sm',
      triggers: [{ id: 'own', event: 'onClick', sourceBlockId: 'ask', conditions: [], actions: [{ type: 'showLayer', layerId: 'ok' }] }],
      layers: [
        { id: 'q_base', name: 'Base layer', visibleByDefault: true, blocks: [shape('ask')] },
        { id: 'ok', name: 'Correct', visibleByDefault: false, modal: true, masterId: 'fm', blocks: [text('okText', '<p>Right</p>')] },
        { id: 'no', name: 'Incorrect', visibleByDefault: false, masterId: 'fm', blocks: [text('noText', '<p>Wrong</p>')] },
        { id: 'plain', name: 'Help', visibleByDefault: false, blocks: [shape('help')] }
      ]
    },
    { id: 'two', name: 'two', width: 960, height: 540, triggers: [], layers: [{ id: 'two_base', name: 'Base layer', visibleByDefault: true, blocks: [shape('b2')] }, { id: 'gone', name: 'Old', visibleByDefault: false, masterId: 'deleted', blocks: [] }] },
    { id: 'sm', name: 'Brand', width: 960, height: 540, master: true, triggers: [], layers: [{ id: 'sm_base', name: 'Base layer', visibleByDefault: true, blocks: [shape('logo')] }] },
    {
      id: 'fm', name: 'Feedback master 1', width: 960, height: 540, master: true, masterKind: 'feedback',
      triggers: [
        { id: 'close', event: 'onClick', sourceBlockId: 'closeBtn', conditions: [], actions: [{ type: 'hideLayer', layerId: 'fm_base' }] },
        { id: 'slotTrig', event: 'onClick', sourceBlockId: 'slot', conditions: [], actions: [{ type: 'nextSlide' }] }
      ],
      layers: [{ id: 'fm_base', name: 'Base layer', visibleByDefault: true, blocks: [shape('panel'), text('slot', '<p>Words go here</p>', FEEDBACK_SLOT_NAME), shape('closeBtn')] }]
    }
  ]
});

const p = make();
eq('a feedback master is listed apart from slide masters', [feedbackMasters(p).map((s: any) => s.id), slideMasters(p).map((s: any) => s.id)], [['fm'], ['sm']]);
eq('a slide cannot take a feedback master as its slide master', masterOf({ ...p, slides: p.slides.map((s: any) => (s.id === 'q' ? { ...s, masterId: 'fm' } : s)) }, { ...p.slides[0], masterId: 'fm' })?.id, undefined);
eq('the marker text box is left out of what a layer shows', feedbackBlocksFor(p.slides[3]).map((b: any) => b.id), ['panel', 'closeBtn']);
eq('and it says where the words go', [feedbackSlot(p.slides[3])?.x, feedbackSlot(p.slides[3])?.y], [10, 20]);

const c = composeSlide(p, p.slides[0]);
eq('the base layer gets the slide master', c.layers[0].blocks.map((b: any) => b.id), ['logo@q', 'ask']);
eq('a feedback layer gets the master under its own text', c.layers[1].blocks.map((b: any) => b.id), ['panel@ok', 'closeBtn@ok', 'okText']);
eq('each layer has its own copies', c.layers[2].blocks.map((b: any) => b.id), ['panel@no', 'closeBtn@no', 'noText']);
eq('a layer without a feedback master is left alone', c.layers[3].blocks.map((b: any) => b.id), ['help']);
eq('the layer keeps its own settings and loses the pointer', [c.layers[1].modal, (c.layers[1] as any).masterId, c.layers[1].id], [true, undefined, 'ok']);
const trig = (id: string) => c.triggers.find((t: any) => t.id === id) as any;
eq('Close on the master hides the layer that shows it', [trig(masterCopyId('close', 'ok')).sourceBlockId, trig(masterCopyId('close', 'ok')).actions[0].layerId, trig(masterCopyId('close', 'no')).actions[0].layerId], ['closeBtn@ok', 'ok', 'no']);
eq('a trigger on the marker does not come along', c.triggers.some((t: any) => t.id.startsWith('slotTrig')), false);
eq('the slide\'s own triggers come first', c.triggers[0].id, 'own');
eq('composing twice gives the same object', composeSlide(p, p.slides[0]) === c, true);
const p2 = { ...p, slides: p.slides.map((s: any) => (s.id === 'fm' ? { ...s, layers: [{ ...s.layers[0], blocks: [...s.layers[0].blocks, shape('badge')] }] } : s)) };
eq('a change to the master shows on the layers', composeSlide(p2, p2.slides[0]).layers[1].blocks.map((b: any) => b.id), ['panel@ok', 'closeBtn@ok', 'badge@ok', 'okText']);

eq('use is counted by slide', [masterUseCount(p, 'fm'), masterUsers(p, 'fm').map((s: any) => s.id), masterUseCount(p, 'sm')], [1, ['q'], 1]);

const r = resolveMasters(p);
eq('the course as played has no masters', r.slides.map((s: any) => s.id), ['q', 'two']);
eq('a pointer at a deleted feedback master is dropped', (r.slides[1].layers[1] as any).masterId, undefined);

// In the runtime: showing the layer, then Close.
const rt = new Runtime(r as any);
rt.clickBlock('ask');
eq('the layer shows', rt.isLayerVisible('ok'), true);
rt.clickBlock('closeBtn@ok');
eq('Close from the master closes it', rt.isLayerVisible('ok'), false);

// Checks point a finding on a master copy back at the master.
const bad = make();
bad.slides[3].layers[0].blocks.push({ id: 'pic', type: 'image', name: 'pic', x: 0, y: 0, w: 50, h: 50, props: { src: 'data:image/png;base64,AAAA', alt: '' } });
const found = runChecks(bad, 'web').flatMap((ch: any) => [ch.fix, ...(ch.items ?? [])]).filter((x: any) => x && String(x.blockId ?? '').startsWith('pic'));
eq('a finding on a feedback master object opens the master', [...new Set(found.map((x: any) => `${x.slideId}/${x.blockId}`))], found.length ? ['fm/pic'] : []);

// The store.
const st = useProjectStore;
st.getState().setProject(make());
st.getState().addFeedbackMaster();
const made = st.getState().project.slides.find((s: any) => s.masterKind === 'feedback' && s.id !== 'fm') as any;
eq('New feedback master makes a panel, a marker and a Close button', [made.master, made.name, made.layers[0].blocks.map((b: any) => b.name), made.triggers[0].actions[0]], [true, 'Feedback master 2', ['Feedback panel', FEEDBACK_SLOT_NAME, 'Close'], { type: 'hideLayer', layerId: made.layers[0].id }]);
eq('masters stay last', st.getState().project.slides.slice(-3).every((s: any) => s.master), true);
st.getState().deleteSlide('fm');
eq('deleting a feedback master clears the layers that used it', st.getState().project.slides[0].layers.map((l: any) => l.masterId), [undefined, undefined, undefined, undefined]);

if (fails) { console.error(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
