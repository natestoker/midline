// Save as Storyline, then Open Storyline: what an imported course carries
// has to come back. A made-up project (nothing from a real course) with cue
// points, motion paths, state-change and emphasis triggers, pen shapes, a
// star, an arrow, a callout, shadows, see-through fills, text spacing, a
// styled button, a styled text field and resources is saved, checked as XML,
// and opened again.
import { createRequire } from 'node:module';
import { readFileSync, copyFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);

const star = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  const k = i % 2 === 0 ? 1 : 0.4;
  return { x: 50 + 50 * k * Math.cos(a), y: 50 + 50 * k * Math.sin(a) };
});
// A leaf: two corners joined by curves.
const leaf = [
  { x: 0, y: 50, h2: { x: 0, y: 10 } },
  { x: 100, y: 50, h1: { x: 60, y: 0 }, h2: { x: 60, y: 100 } },
  { x: 40, y: 90 }
];
const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% a made-up handout\n%%EOF\n').toString('base64');
// A 4x2 PNG: the left half the near-white of a JPEG background, the right red.
const zlib = createRequire(import.meta.url)('node:zlib');
const png = (() => {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.from([0, 0, 0, 4, 0, 0, 0, 2, 8, 2, 0, 0, 0]);
  const row = [0, 255, 254, 252, 255, 254, 252, 200, 0, 0, 200, 0, 0];
  const raw = Buffer.from([...row, ...row]);
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
})();
const shape = (id, name, x, y, w, h, props, more = {}) => ({ id, type: 'shape', name, x, y, w, h, props: { kind: 'rectangle', fill: '#117788', borderColor: 'transparent', borderWidth: 0, ...props }, ...more });

const project = {
  id: 'p', title: 'Round trip', variables: [{ id: 'v-done', name: 'AllDone', type: 'boolean', defaultValue: false }, { id: 'v-n', name: 'Count', type: 'number', defaultValue: 4 }, { id: 'v-amt', name: 'Amount', type: 'number', defaultValue: 0 }, { id: 'v-typed', name: 'Typed', type: 'text', defaultValue: '' }, { id: 'v-shown', name: 'Shown', type: 'text', defaultValue: '' }, { id: 'v-city', name: 'City', type: 'string', defaultValue: '' }],
  resources: [{ id: 'r1', title: 'Handout', url: pdf }, { id: 'r2', title: 'Midline', url: 'https://example.com/midline' }],
  slides: [{
    id: 's1', name: 'Everything', width: 960, height: 540, revisit: 'resume',
    timeline: { duration: 8, autoAdvance: false, cues: [{ id: 'c1', name: 'Go', time: 2.5 }] },
    triggers: [
      { id: 't1', event: 'onCuePoint', cueId: 'c1', conditions: [], actions: [{ type: 'playMotion', blockId: 'b-mover' }] },
      { id: 't2', event: 'onStateAll', watchBlockIds: ['b-card1', 'b-card2'], watchState: 'selected', conditions: [], actions: [{ type: 'setVariable', variableId: 'v-done', value: true }] },
      { id: 't2b', event: 'onStateAll', watchBlockIds: ['b-card1', 'b-card2'], watchState: 'visited', watchMode: 'any', conditions: [], actions: [{ type: 'setVariable', variableId: 'v-done', value: true }] },
      { id: 't-ic', event: 'onKeyPress', key: 'c', conditions: [{ variableId: 'v-city', operator: 'eqIgnoreCase', value: 'Paris' }], actions: [{ type: 'setVariable', variableId: 'v-done', value: true }] },
      { id: 't2c', event: 'onStateAll', watchBlockIds: ['b-card1', 'b-card2'], watchState: 'visited', watchMode: 'none', conditions: [], actions: [{ type: 'setVariable', variableId: 'v-done', value: false }] },
      { id: 't4', event: 'onClick', sourceBlockId: 'b-btn', conditionLogic: 'and', conditions: [{ variableId: '', blockId: 'b-card1', blockState: 'selected', operator: 'eq' }, { variableId: '', blockId: 'b-card2', blockState: 'selected', operator: 'ne' }], actions: [{ type: 'markCorrect' }, { type: 'setVariable', variableId: 'v-done', value: true }] },
      { id: 't8', event: 'onSubmit', conditions: [], actions: [{ type: 'setVariable', variableId: 'v-done', value: true }] },
      { id: 't13', event: 'onClick', sourceBlockId: 'b-pop', conditions: [], actions: [{ type: 'hideLayer', layerId: 'l2' }] },
      { id: 't12', event: 'onClick', sourceBlockId: 'b-arrow', conditionLogic: 'and', conditions: [{ variableId: 'v-n', operator: 'ne', value: 3 }, { variableId: 'v-n', operator: 'lte', value: 9 }, { variableId: 'v-n', operator: 'between', value: 2, value2: 8 }, { variableId: 'v-n', operator: 'gte', compareVariableId: 'v-amt' }], actions: [{ type: 'setVariable', variableId: 'v-done', value: true }] },
      { id: 't9', event: 'onClick', sourceBlockId: 'b-card2', conditions: [], actions: [{ type: 'mathVariable', variableId: 'v-n', op: 'multiply', value: 3 }, { type: 'mathVariable', variableId: 'v-n', op: 'divide', value: 2.5 }] },
      { id: 't10', event: 'onClick', sourceBlockId: 'b-star', conditions: [], actions: [{ type: 'openFile', resourceId: 'r2' }] },
      { id: 't11', event: 'onClick', sourceBlockId: 'b-leaf', conditions: [], actions: [{ type: 'openUrl', url: 'https://example.com/plan.pdf' }] },
      { id: 't14', event: 'onLoseFocus', sourceBlockId: 'b-name', conditions: [], actions: [{ type: 'mathVariable', variableId: 'v-shown', op: 'copy', fromVariableId: 'v-typed' }, { type: 'setVariable', variableId: 'v-done', value: true }] },
      { id: 't16', event: 'onClickOutside', sourceBlockId: 'b-pop', conditions: [], actions: [{ type: 'setVariable', variableId: 'v-done', value: true }] },
      { id: 't17', event: 'onClick', sourceBlockId: 'b-math', conditions: [], actions: [{ type: 'mathVariable', variableId: 'v-n', op: 'add', fromVariableId: 'v-amt' }, { type: 'mathVariable', variableId: 'v-n', op: 'subtract', fromVariableId: 'v-amt' }, { type: 'mathVariable', variableId: 'v-n', op: 'multiply', fromVariableId: 'v-amt' }, { type: 'mathVariable', variableId: 'v-n', op: 'divide', fromVariableId: 'v-amt' }, { type: 'mathVariable', variableId: 'v-n', op: 'add', value: 5 }] },
      { id: 't18', event: 'onDoubleClick', sourceBlockId: 'b-math', conditions: [], actions: [{ type: 'setVariable', variableId: 'v-done', value: true }] },
      { id: 't19', event: 'onRightClick', sourceBlockId: 'b-math', conditions: [], actions: [{ type: 'setVariable', variableId: 'v-done', value: false }] },
      { id: 't15', event: 'onClick', sourceBlockId: 'b-mail', conditions: [], actions: [{ type: 'sendEmail', to: 'team@example.com' }, { type: 'sendEmail', to: 'help@example.com', subject: 'A question & more', body: 'Hi there' }] },
      { id: 't15p', event: 'onDoubleClick', sourceBlockId: 'b-mail', conditions: [], actions: [{ type: 'printSlide' }] },
      { id: 't3', event: 'onHover', sourceBlockId: 'b-card1', conditions: [], actions: [{ type: 'pulseBlock', blockId: 'b-star', emphasis: 'pulse' }] }
    ],
    layers: [{
      id: 'l1', name: 'Base layer', visibleByDefault: true, blocks: [
        { id: 'b-text', type: 'text', name: 'Words', x: 40, y: 20, w: 420, h: 150, props: {
          html: '<p style="margin: 0px 0 6px;">SPACED HEADING</p><p style="margin: 4px 0 0px;"><span style="letter-spacing: 0px;">Plain words under it.</span></p><ul style="padding-left: 24px; margin: 0;"><li style="margin: 0px 0 0px;">A point</li></ul><ul style="padding-left: 24px; margin: 0; list-style-type: \'\u2B25\u2002\';"><li style="margin: 0px 0 0px;">A diamond point</li></ul>',
          fontSize: 19, fontFamily: 'Arial', color: '#222222', align: 'left', valign: 'top', lineHeight: 1.25, letterSpacing: 4, inset: { top: 3, right: 12, bottom: 5, left: 9 }
        } },
        shape('b-star', 'Star', 500, 20, 100, 100, { kind: 'star', nodes: star }),
        shape('b-leaf', 'Leaf', 620, 20, 120, 80, { nodes: leaf, fill: 'rgba(255, 255, 255, 0.5)' }),
        shape('b-arrow', 'Arrow', 760, 20, 60, 90, { kind: 'arrowDown' }),
        shape('b-bubble', 'Bubble', 500, 150, 200, 100, { kind: 'calloutRoundRect', tail: { x: -13, y: 5.6 }, fill: '#FFFFFF' }),
        shape('b-shadow', 'Shadowed', 740, 150, 120, 60, {}, { shadow: { color: '#AA5533', opacity: 0.5, blur: 4, distance: 6, angle: 45 } }),
        shape('b-rbubble', 'Square bubble', 880, 20, 120, 80, { kind: 'calloutRectangle', tail: { x: 20, y: 120 }, fill: '#FFFFFF' }),
        shape('b-smile', 'Smiley', 880, 150, 80, 80, { kind: 'smileyFace', fill: '#FFCC00' }),
        shape('b-xsign', 'X sign', 900, 300, 319, 138, {}),
        shape('b-equals', 'Equals', 900, 450, 319, 138, {}),
        shape('b-half', 'Half frame', 900, 600, 319, 138, {}),
        shape('b-cloud', 'Thought', 1300, 600, 358, 150, {}),
        { id: 'b-yt', type: 'video', name: 'Tour video', x: 1300, y: 300, w: 480, h: 270, props: { src: 'https://www.youtube.com/watch?v=tZ7ySrDVqOs&t=4', controls: true, autoplay: false, loop: false } },
        { id: 'b-web', type: 'code', name: 'Mini site', x: 1300, y: 780, w: 320, h: 200, props: { html: '', css: '', js: '', web: { kind: 'folder', name: 'mini', entry: 'index.html', files: { 'index.html': 'data:text/html;base64,' + Buffer.from('<p>Hi from the folder</p><script src="app.js"></script>').toString('base64'), 'app.js': 'data:text/javascript;base64,' + Buffer.from('document.title = "mini";').toString('base64') } } } },
        shape('b-zig', 'Zigzag', 300, 600, 200, 80, { nodes: [{ x: 0, y: 100 }, { x: 50, y: 0 }, { x: 100, y: 100 }], openPath: true, noFill: true, borderColor: '#223344', borderWidth: 3 }),
        shape('b-penline', 'Pen line', 520, 600, 200, 80, { borderColor: '#334455', borderWidth: 2 }),
        shape('b-vec', 'Vector piece', 740, 600, 100, 50, {}),
        shape('b-slide', 'Slide me', 40, 600, 300, 30, {}),
        shape('b-table', 'Table me', 400, 600, 300, 120, {}),
        shape('b-gauge', 'Gauge', 720, 600, 100, 30, {}, { initialState: 'disabled', stateStyles: { disabled: { fill: '#888888' } } }),
        shape('b-light', 'Light', 840, 600, 60, 30, {}, { initialState: 'custom:Fill 35', customStates: { 'Fill 35': { fill: '#ff3300' } } }),
        shape('b-mail', 'Mailer', 360, 600, 120, 40, {}),
        shape('b-math', 'Mather', 500, 600, 120, 40, {}),
        shape('b-mover', 'Mover', 40, 200, 80, 40, {}, { motion: { preset: 'line', vector: { x: 104.4, y: 0 }, start: 0, duration: 2, ease: 'power2.inOut', trigger: true } }),
        shape('b-auto', 'Auto mover', 40, 260, 80, 40, {}, { motion: { preset: 'line', vector: { x: -60, y: 20 }, start: 1.5, duration: 0.5, ease: 'none' } }),
        // Codex on #22: the block's own start is not added to the motion's, and an ease's parameters do not hide its direction.
        shape('b-late', 'Late mover', 160, 260, 80, 40, {}, { timing: { start: 4 }, motion: { preset: 'line', vector: { x: 5, y: -30 }, start: 1.5, duration: 1, ease: 'back.out(1.7)' } }),
        // Stacked and Storyline-less effects travel as a JavaScript trigger.
        shape('b-flashy', 'Flashy', 860, 260, 60, 40, {}, { timing: { start: 1, end: 6, animIn: { type: 'fade', duration: 0.5, ease: 'power2.out' }, animInStack: [{ type: 'spin', duration: 0.8, ease: 'power2.out' }], animOut: { type: 'zoomOut', duration: 0.4, ease: 'power2.in' } } }),
        shape('b-card1', 'Card one', 40, 330, 120, 60, {}, { states: { selected: { fill: '#00AA55' } } }),
        shape('b-card2', 'Card two', 180, 330, 120, 60, {}, { states: { selected: { fill: '#00AA55' } } }),
        { id: 'b-btn', type: 'button', name: 'Start', x: 340, y: 330, w: 140, h: 56, props: { label: 'START', variant: 'solid', fontSize: 19, fill: '#AAAAAA', textColor: '#222222', radius: 0, letterSpacing: 4, fontFamily: 'Arial Black', fontWeight: 900, decor: [{ x: 5, y: 5, w: 10, h: 90, fill: '#CC1133' }] },
          stateStyles: { hover: { fill: '#AAAAAA', borderColor: '#AAAAAA', textColor: '#FFFFFF', decor: [{ x: 5, y: 5, w: 90, h: 90, fill: '#CC1133', wipeIn: 'l', wipeOut: 'r', dur: 0.75 }] } } },
        { id: 'b-logo', type: 'image', name: 'Logo', x: 760, y: 420, w: 80, h: 40, props: { src: png, fit: 'fill', alt: 'Logo' } },
        { id: 'b-name', type: 'textEntry', name: 'NameField', x: 760, y: 400, w: 160, h: 50, props: { placeholder: 'Name', fontSize: 18, multiline: false, variableId: 'v-typed' } },
        { id: 'b-amt', type: 'textEntry', name: 'AmountField', x: 760, y: 330, w: 160, h: 50, props: { placeholder: 'Amount', fontSize: 18, multiline: false, numeric: true, variableId: 'v-amt' } },
        { id: 'b-entry', type: 'textEntry', name: 'Idea', x: 500, y: 330, w: 240, h: 50, props: { placeholder: 'Type your idea here', fontSize: 19, multiline: true, fill: '#FFF8E0', textColor: '#333333', fontFamily: 'Arial', borderColor: 'transparent', inset: { top: 1, right: 10, bottom: 4, left: 4 } } }
      ]
    }, {
      id: 'l2', name: 'Popup', visibleByDefault: false, hideOthers: true, revisit: 'resume', allowSeek: false, blockBase: true,
      blocks: [shape('b-pop', 'Pop', 300, 100, 200, 120, {})]
    }, {
      id: 'l3', name: 'Plain', visibleByDefault: false,
      blocks: [shape('b-plain', 'Plainly', 300, 100, 200, 120, {})]
    }]
  }]
};
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);

await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const path = await download.path();
if (process.env.STORY_OUT) copyFileSync(path, process.env.STORY_OUT);
await ed.waitForSelector('.story-report');
const report = (await ed.locator('.story-report').innerText()).toLowerCase();
check('the only things reported are the scoring mark and the scripted animations', /mark the answer right or wrong/.test(report) && /kept as javascript triggers/.test(report) && !/saved as a rectangle|execute javascript|condition storyline cannot|motion path that|extra shapes|kept only the first|no storyline match/.test(report), report.slice(0, 900));
check('a web folder is not reported as a converted block', !/code and timer blocks|code, slider and timer/.test(report), report);
await ed.locator('.story-report .btn-accent').click();

const zip = await JSZip.loadAsync(readFileSync(path));
const text = async (p) => (await zip.file(p).async('string')).replace(/^\uFEFF/, '');
const names = Object.keys(zip.files);
const xml = (await Promise.all(names.filter((f) => /^story\/slides\/slide\w*\.xml$/.test(f)).map(text))).join('');
check('a YouTube video is written as Storyline\'s own web video with its embed code', /<video [^>]*name="Web Video"[^>]*vidSrcType="online"/.test(xml) && /<embed>&lt;iframe [^<]*youtube-nocookie\.com\/embed\/tZ7ySrDVqOs/.test(xml), (xml.match(/<embed>[^<]{0,200}/) || [''])[0]);
const un = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const btnTrigs = () => /<roundRect [^>]*name="Start"[\s\S]*?<\/trigLst>/.exec(xml)?.[0] ?? '';
const g = (name) => new RegExp(`<\\w+ g="([^"]+)"[^>]*name="${name}"`).exec(xml)?.[1];

// Animations Storyline lacks: a JavaScript trigger on the object's start.
{
  const at = xml.indexOf('name="Flashy"');
  const rest = at < 0 ? '' : xml.slice(at);
  const fl = rest.slice(0, rest.search(/<animEffect \/>|<\/animEffect>/) + 14);
  const js = un(/event="OnStart" action="executeJavaScript"[\s\S]*?js="([^"]*)"/.exec(fl)?.[1] ?? '').replace(/&#xA;/g, '\n');
  check('the flashy shape gets a JavaScript trigger when it starts', js.startsWith('// Midline animation: '), fl.slice(0, 400));
  check('the script finds the shape by its Storyline id', /object\('[0-9A-Za-z]{8,12}'\)/.test(js), js.slice(0, 300));
  check('no native entrance runs beside the script', !/<entr>/.test(fl), fl.slice(-300));
}

// When revisiting and the layer properties.
check('the slide resumes when revisited', /<sld [^>]*name="Everything"[^>]*resetMode="n"/.test(xml), /<sld [^>]*>/.exec(xml)?.[0]);
const lay = (name) => new RegExp(`<sldLayer [^>]*name="${name}"[^>]*>`).exec(xml)?.[0] ?? '';
eq('Popup: hides others, resumes, no seeking, blocks the base', ['top', 'resetMode', 'seek', 'modal'].map((a) => new RegExp(`\\s${a}="([^"]*)"`).exec(lay('Popup'))?.[1]), ['true', 'n', 'n', 'true']);
eq('Plain: none of those', ['top', 'resetMode', 'seek', 'modal'].map((a) => new RegExp(`\\s${a}="([^"]*)"`).exec(lay('Plain'))?.[1]), ['false', 'y', 'auto', 'false']);

// Cue points and the triggers on them.
check('the cue is a timeline marker', /<markers nextId="2"><marker [^>]*t="2500" id="1" name="Go" \/><marker [^>]*t="1500" id="2"/.test(xml), /<markers[^>]*>.{0,300}/.exec(xml)?.[0]);
const move = /<data [^>]*event="OnTimelineEvent" action="Move"[\s\S]*?<\/data>/.exec(xml)?.[0] ?? '';
check('the cue trigger names its marker and repeats the time', /time="PT2\.5S" cuePoint="1"/.test(move), move.slice(-500));
// Motion paths.
const paths = [...xml.matchAll(/<linePath g="([^"]+)"[^>]*shapeG="([^"]+)" aniDur="PT([\d.]+)S"[^>]*easingDir="(\w+)" easingType="(\w+)" dir="(\w)"[\s\S]*?<loc l="0" t="0" r="([-\d.]+)" b="([-\d.]+)" \/>/g)];
eq('each moving block has a line path beside it', paths.map((m) => [m[2] === g('Mover') ? 'Mover' : m[2] === g('Auto mover') ? 'Auto' : m[2] === g('Late mover') ? 'Late' : '?', m[3], m[4], m[5], m[6], m[7], m[8]]), [['Mover', '2', 'inOut', 'cubic', 'r', '104.4', '0'], ['Auto', '0.5', 'none', 'lin', 'l', '-60', '20'], ['Late', '1', 'out', 'cubic', 'u', '5', '-30']]);
// Storyline calls the whole file corrupt for an easing code it doesn't know
// (quart, back, elastic, elas and expo were each opened in a real Storyline).
eq('every easing code saved is one Storyline opens', [...xml.matchAll(/easingType="(\w+)"/g)].map((m) => m[1]).filter((c) => !['lin', 'quad', 'cubic', 'quar', 'quin', 'bnce', 'sine', 'circ'].includes(c)), []);
check('the Move trigger points at the shape and its path', move.includes(`moveG="${g('Mover')}" motionPathG="${paths[0]?.[1]}"`));
check('a path that runs on the clock gets a trigger at its start time', new RegExp(`moveG="${g('Auto mover')}" motionPathG="${paths[1]?.[1]}" time="PT1\\.5S" cuePoint="2"`).test(xml));
check('a block that appears late still moves at the motion\'s own slide time', new RegExp(`moveG="${g('Late mover')}" motionPathG="${paths[2]?.[1]}" time="PT1\\.5S" cuePoint="2"`).test(xml));
// State change and emphasis.
const watch = /<data [^>]*event="OnStateChange"[\s\S]*?<\/data>/.exec(xml)?.[0] ?? '';
check('starting states are written as Storyline\'s initState', /name="Gauge"[^>]*initState="Disabled"/.test(xml) && /name="Light"[^>]*initState="Fill 35"/.test(xml));
check('"when these are all selected" lists both cards', / stateName="Selected"><stateLst><g>[^<]+<\/g><g>[^<]+<\/g><\/stateLst>/.test(watch) && watch.includes(`<g>${g('Card one')}</g>`) && watch.includes(`<g>${g('Card two')}</g>`), watch.slice(0, 700));
const emph = /<emphasisAnimationData ShapeGuid="([^"]+)" EmphasisAnimationGuid="([^"]+)" \/><frame/.exec(xml);
check('the emphasis trigger names the star and an animation the star owns', Boolean(emph) && emph[1] === g('Star') && new RegExp(`<star g="${emph[1]}"[\\s\\S]*?<animEffect><emphAnims><teeterEmphasisAnimation g="${emph[2]}"`).test(xml));
// The player's buttons.
check('the default Previous trigger uses the player Previous button id (else Storyline shows "unassigned")', /<trig g="ae475cc5-601c-414e-82c1-df8dc7d39471"[^>]*name="Previous"[\s\S]*?NavigationIntent="Previous"[\s\S]*?<frame actionG="ae475cc5-601c-414e-82c1-df8dc7d39471"/.test(xml));
check('a Submit-button trigger is a slide click on the player Submit button', /<data enabled="true" event="OnClick" action="adjustVar"[^>]*NavigationIntent="Unspecified"[\s\S]*?<frame actionG="ded656e9-96d2-4bb0-825c-2290fa8c4a2b" restore="true" \/>/.test(xml));
// Object-state conditions.
const cond = /<data [^>]*event="OnClick" action="adjustVar"[\s\S]*?<\/data><condLst>([\s\S]*?)<\/condLst>/.exec(btnTrigs())?.[1] ?? '';
check('"is selected" and "is not selected" are state conditions on the right objects', new RegExp(`dataType="state" andOr="and"><shapeState shapeG="${g('Card one')}" op="eq" name="Selected" />[\\s\\S]*dataType="state" andOr="and"><shapeState shapeG="${g('Card two')}" op="noteq" name="Selected" />`).test(cond), cond.slice(0, 700));
// Ladder of 2026-12-09: Storyline opened op="mult" and op="div".
check('multiply and divide are Storyline variable math, not JavaScript', new RegExp(`varG="[^"]+" op="mult" varVal1="" useVar="false" dblVal="3"`).test(xml) && /op="div" varVal1="" useVar="false" dblVal="2\.5"/.test(xml));
check('Open file on a web resource is Jump to URL/file', new RegExp(`action="jumpToFileUrl"[\\s\\S]{0,400}open="https://example\\.com/midline"`).test(xml), /action="jumpToFileUrl"[\s\S]{0,500}/.exec(xml)?.[0]);
check('the scoring mark writes no trigger of its own', !/Midline action with no Storyline equivalent/.test(xml));
// Shapes.
check('the star keeps its points and depth', /<prstGeom><star vertexSet="false" radius="0\.4" points="5" \/>/.test(xml), /<prstGeom><star[^>]*>/.exec(xml)?.[0]);
const merged = /<mergedShape [^>]*name="Leaf"[^>]*mergeAction="exclude" fromFreeformImport="true">[\s\S]*?<pathPoints>([\s\S]*?)<\/pathPoints><pathTypes>([^<]+)</.exec(xml);
eq('a pen shape is a merged-shape path: a start, two curves, closed on the last point', merged ? [...Buffer.from(merged[2], 'base64')] : null, [0, 3, 3, 3, 3, 3, 0x83]);
check('its points are EMU from the top left', Boolean(merged) && merged[1].startsWith('<pt x="0" y="508000" /><pt x="0" y="101600" />') && merged[1].includes('<pt x="1524000" y="508000" />'), merged?.[1].slice(0, 200));
check('a see-through fill keeps its alpha', /name="Leaf"[\s\S]{0,2500}?<srgbClr val="FFFFFF" \/><alpha val="50000" \/>/.test(xml));
check('the arrow is a down arrow with its text document (Storyline refuses it without one)', /<downArrow [^>]*name="Arrow"[^>]*>[\s\S]*?<text>&lt;Document[\s\S]*?<\/text><propBag>[\s\S]*?<prstGeom><downArrow vertexSet="true" cx="0\.36002" cy="0\.5" \/>/.test(xml));
const bubble = /<roundRectCallout [^>]*name="Bubble"[\s\S]*?<loc l="500" t="150" r="700" b="([\d.]+)" \/>[\s\S]*?<v x="([-\d.]+)" y="([-\d.]+)" \/>/.exec(xml);
check('the callout has a set alignment and defTextShadow (Storyline refuses it without)', /<roundRectCallout [^>]*name="Bubble"[^>]*horzAlign="[lcr]" vertAlign="[tmb]" textDir="not" defTextShadow="false">/.test(xml), /<roundRectCallout [^>]*name="Bubble"[^>]*>/.exec(xml)?.[0]);
eq('the callout is its body alone, with the tip from its top left', bubble ? [bubble[1], bubble[2], bubble[3]] : null, ['220', '-0.13', '0.08']);
check('a rectangle callout is a rectCallout with its tip', /<rectCallout [^>]*name="Square bubble"[^>]*defTextShadow="false">[\s\S]*?<prstGeom><rectCallout vertexSet="true" showV="true"><v x="0\.2" y="1\.714" \/>/.test(xml), /<rectCallout [^>]*name="Square bubble"[^>]*>/.exec(xml)?.[0]);
const smile = /<mergedShape [^>]*name="Smiley"[\s\S]*?<pathTypes>([^<]+)</.exec(xml);
eq('a smiley is a freeform with its eyes and mouth as extra outlines', smile ? [...Buffer.from(smile[1], 'base64')].filter((t) => t === 0).length : null, 4);
check('nothing was saved as a plain rectangle', !report.includes('saved as a rectangle'), report);
check('the shadow is written', /name="Shadowed"[\s\S]{0,3000}?<shdw sz="100" blur="4" angle="45" dist="6"><preset val="none" mode="offBr" \/><clr><srgbClr val="AA5533" \/><alpha val="50000" \/><\/clr><\/shdw>/.test(xml));
// A shape with no words is decorative; text keeps its reading entry.
check('a text-less shape is hidden from screen readers', /<mergedShape [^>]*name="Leaf"[^>]*acc="false"/.test(xml));
check('a text box stays readable', /<textBox [^>]*name="Words"[^>]*acc="true"/.test(xml));
// Text.
const words = un(/<textBox [^>]*name="Words"[\s\S]*?<text>([\s\S]*?)<\/text>/.exec(xml)?.[1] ?? '');
check('letter spacing is on the runs, in points', /Text="SPACED HEADING[^"]*"><Style [^>]*Spacing="3"/.test(words) && /Text="Plain words under it\.[^"]*"><Style (?![^>]*Spacing=)/.test(words), words.slice(0, 900));
check('paragraph spacing is in points', /SpacingBefore="0" SpacingAfter="4\.5"/.test(words) && /SpacingBefore="3" SpacingAfter="0"/.test(words));
check('the list keeps its indent', /LeadingMargin="36"/.test(words));
check('a diamond bullet is saved as Wingdings "w", a dot as Arial', /Text="A diamond point"[\s\S]*?/.test(words) && /BulletChar="w" BulletFont="Wingdings"/.test(words) && /BulletChar="\u2022" BulletFont="Arial"/.test(words), words.slice(0, 300));
check('line spacing is a multiple of single', /LineSpacingRule="Multiple" LineSpacing="21\.7\d*"/.test(words), /LineSpacing="[^"]+"/.exec(words)?.[0]);
check('a box with its own margins keeps them (no added padding)', /<textBox [^>]*name="Words"[\s\S]*?<textMargin l="9" t="3" r="12" b="5" \/>/.test(xml));
// Button and text field.
const btn = /<roundRect [^>]*name="Start"[\s\S]*?<\/roundRect>/.exec(xml)?.[0] ?? '';
const bar = /<state [^>]*name="Normal"[\s\S]*?<shapeLst><roundRect [\s\S]*?<\/roundRect><rect [^>]*name="Rectangle"[^>]*acc="false"[\s\S]*?<srgbClr val="CC1133" \/>[\s\S]*?<loc l="7" t="2\.8" r="21" b="53\.2" \/>/.test(xml.slice(xml.search(/<roundRect [^>]*name="Start"/)));
check('the button\'s accent bar is a shape inside its Normal state', /^<roundRect [^>]*initState="Normal"/.test(btn) && bar, btn.slice(0, 300));
const hov = /<state [^>]*name="Hover"[\s\S]*?<\/state>/.exec(xml.slice(xml.search(/<roundRect [^>]*name="Start"/)))?.[0] ?? '';
check('the hover state draws its wide bar with a wipe in from the left and out to the right', /<rect [^>]*name="Rectangle"[\s\S]*?<loc l="7" t="2\.8" r="133" b="53\.2" \/><animEffect><entr><wipe dur="PT0\.75S" [^>]*wd="l" \/><\/entr><exit><wipe dur="PT0\.75S" [^>]*wd="r" \/><\/exit><\/animEffect>/.test(hov), hov.slice(0, 400));
check('a see-through copy carries the white label above the bar', /<\/rect><roundRect [^>]*zOrder="2"[\s\S]*?<noFill \/><noLine \/>[\s\S]*?ForegroundColor=&quot;#FFFFFF&quot;/.test(hov));
check('a border the colour of the fill is not drawn on hover (it made the button grow)', !/<roundRect [^>]*zOrder="0"[\s\S]*?<solidLine>/.test(hov.split('</roundRect>')[0]));
check('Arial Black is not bolded on top', !/FontFamily=&quot;Arial Black&quot;[^/]*FontIsBold=&quot;True&quot;/.test(btn));
check('the button keeps its square corners, font and spacing', /<roundRect vertexSet="true" radius="0" \/>/.test(btn) && /FontFamily="Arial Black"/.test(un(btn)) && /Spacing="3"/.test(un(btn)), un(btn).slice(0, 400));
const field = /<textEntry [^>]*name="Idea"[\s\S]*?<\/textEntry>/.exec(xml)?.[0] ?? '';
check('the text field keeps its fill, no line, font, colour and margins', field.includes('<srgbClr val="FFF8E0" />') && field.includes('<noLine />') && /FontFamily="Arial"[^>]*ForegroundColor="#333333"/.test(un(field)) && field.includes('<textMargin l="4" t="1" r="10" b="4" />'), un(field).slice(0, 600));
// A numeric entry: the same field with numeric="true", on its number
// variable, which starts blank (as in a Storyline-made numeric question).
{
  const st = await text('story/story.xml');
  const amtVar = /<var g="([^"]+)"[^>]*name="Amount"[^>]*>/.exec(st);
  const amt = /<textEntry [^>]*name="AmountField"[^>]*>/.exec(xml)?.[0] ?? '';
  check('a numeric field is saved as Storyline numeric entry on its number variable', amt.includes('numeric="true"') && !!amtVar && amt.includes(`createVarG="${amtVar[1]}"`), amt.slice(0, 300));
  check('its variable starts blank', !!amtVar && /dataType="num" val=""/.test(amtVar[0]) && amtVar[0].includes('defaultEmptyIfZero="true"'), amtVar?.[0]);
  check('no warning about numeric entry', !/numeric entry/.test(report), report);
  // A field's own "loses focus" trigger goes after its built-in one, and a
  // variable copied from another is Storyline's useVar form, not JavaScript.
  const typedG = /<var g="([^"]+)"[^>]*name="Typed"/.exec(st)?.[1];
  const shownG = /<var g="([^"]+)"[^>]*name="Shown"/.exec(st)?.[1];
  const field = /<textEntry [^>]*name="NameField"[\s\S]*?<\/textEntry>/.exec(xml)?.[0] ?? '';
  check('the field\'s lose-focus trigger is saved after its built-in one', /<\/textEntryTrig><trig [^>]*><data enabled="true" event="OnLostFocus"/.test(field), field.slice(0, 200));
  check('clicks outside is saved on the object\'s layer, naming the object in clickLst', /<sldLayer [^>]*>[\s\S]*event="OnClicksOutSide"[^>]*>[\s\S]*?<clickLst><g>[0-9a-f-]{36}<\/g><\/clickLst>/.test(xml), (xml.match(/event="OnClicksOutSide"/g) || []).length);
  check('math by another variable is Storyline\'s own form', ['add', 'minus', 'mult', 'div'].every((op) => new RegExp(`var1G="[0-9a-f-]{36}" op="${op}" varVal1="" useVar="true"`).test(xml)) && /op="add" varVal1="" useVar="false" dblVal="5"/.test(xml), '');
  check('print slide is Storyline\'s own action', /action="PrintSlide" actSubType="me"/.test(xml));
  check('send email is Storyline\'s own action: a plain address, or a mailto link with its subject and body', xml.includes('action="sendEmail"') && xml.includes('email="team@example.com"') && xml.includes('email="mailto:help@example.com?subject=A%20question%20%26%20more&amp;body=Hi%20there"'), (xml.match(/email="[^"]+"/g) || []).join(' '));
  check('copying a variable is saved as Storyline\'s own assignment', !!typedG && !!shownG && field.includes(`varG="${shownG}" var1G="${typedG}" op="ass" varVal1="" useVar="true"`), field.slice(field.indexOf('</textEntryTrig>'), field.indexOf('</textEntryTrig>') + 900));
}
// Resources.
const props = await text('story/playerProps.xml');
const item = /<item guid="[^"]+" url="Handout\.pdf" originalurl="[^"]*" title="Handout">[\s\S]*?<AssetGuid>([^<]+)<\/AssetGuid><\/item>/.exec(props);
const story = await text('story/story.xml');
const rels = await text('story/_rels/story.xml.rels');
const bin = item ? /<media g="([^"]+)"[^>]*type="Unknown" displayName="Handout\.unknown"/.exec(story)?.[1] : null;
check('a packed resource is an item with an asset', Boolean(item) && bin === item[1]);
// (a web object's zip is a .bin too, but the slide lists it, not story.xml)
const binFile = names.find((f) => /^story\/media\/R\w+\.bin$/.test(f) && rels.includes(`Target="/${f}"`));
check('its file is in the package and story.xml points at it', Boolean(binFile) && rels.includes(`Target="/${binFile}"`) && (await text('[Content_Types].xml')).includes('Extension="bin"'), binFile);
check('a web link is an item with only a url', /<item guid="[^"]+" url="https:\/\/example\.com\/midline"[^>]*title="Midline">/.test(props));
check('every GUID a trigger points at exists', [...xml.matchAll(/(?:setStateG|moveG|motionPathG|ShapeGuid)="([^"]+)"/g)].every((m) => xml.includes(` g="${m[1]}"`)));

// Open what was just saved, after setting the picture's transparent colour
// (Storyline's Set Transparent Color) to a near-white a shade off its own.
const slideFile = names.find((f) => /^story\/slides\/slide\.xml$/.test(f));
// The leaf's link becomes a file on the author's computer, the way a
// Storyline author's Jump to file is saved.
const withKey = (await zip.file(slideFile).async('string')).replace(/(<pic [^>]*name="Logo"[^>]*?) assetG=/, '$1 clrKey="FFFFFEFA" assetG=')
  .replace('open="https://example.com/plan.pdf"', 'open="C:\\Users\\someone\\Docs\\Plan.pdf"')
  // "Hide this layer" pointing at the slide master's copy of the layer, as a
  // client course's feedback layers do.
  .replace(/(action="hideSubSlide" actSubType=")[^"]*("(?:(?!<\/trig>).)*?<sldLayer )showG="[^"]+" hideG="[^"]+"/gs, '$1me$2hideG="0f0f0f0f-0000-4000-8000-000000000000"');
// A Storyline freeform: the Shadowed rectangle rewritten as <freeForm> with a
// closed triangle in <pts> (points 0 to 1), the way Storyline draws one.
const withFree = withKey.replace(/<rect (g="[^"]+"[^>]*name="Shadowed"[^>]*>)([\s\S]*?)<\/rect>/, (_, head, body) => `<freeForm ${head}${body}<pts><pt x="0" y="1" /><pt x="1" y="1" /><pt x="0.5" y="0" /><pt x="0" y="1" /></pts></freeForm>`);
check('the test file now has a freeform', withFree.includes('<freeForm ') && withFree !== withKey);
// Storyline presets Midline draws as outlines, with the settings and box
// (319 x 138) of a test file published from Storyline.
const asPreset = (xml, name, tag, geom) => xml.replace(new RegExp(`<rect (g="[^"]+"[^>]*name="${name}"[^>]*>)([\\s\\S]*?)<\\/rect>`), (_, head, body) => `<${tag} ${head}<prstGeom>${geom}</prstGeom>${body}</${tag}>`);
const withShapes0 = asPreset(asPreset(asPreset(asPreset(withFree, 'Thought', 'cloudCallout', '<cloudCallout vertexSet="false"><v x="0.9" y="1.15" /></cloudCallout>'), 'X sign', 'multiply', '<multiply vertexSet="false" cy="0.3" />'), 'Equals', 'equal', '<equal vertexSet="false" equalH="0.5" spaceH="0.125" />'), 'Half frame', 'halfFrame', '<halfFrame vertexSet="false" cx="0.34" cy="0.34" />');
// An open Storyline freeform: three points, not back on the first.
const withShapes = withShapes0.replace(/<rect (g="[^"]+"[^>]*name="Pen line"[^>]*>)([\s\S]*?)<\/rect>/, (_, head, body) => `<freeForm ${head}${body}<pts><pt x="0" y="0.5" /><pt x="0.5" y="0" /><pt x="1" y="1" /></pts></freeForm>`);
check('a 3 px outline is saved 3 wide at scale 1, as Storyline draws it', /name="Zigzag"[\s\S]*?<lineStyle w="3" scale="1" [^>]*><arrow scale="1">/.test(withShapes0));
// A piece of a picture imported into Storyline as vectors: its outline in
// <points> (any units) and GDI+ types in <types>, scaled to its box. This
// diamond is four straight sides, the last point closing the figure.
const withVector = (xml) => xml.replace(/<rect (g="[^"]+"[^>]*name="Vector piece"[^>]*>)([\s\S]*?)<\/rect>/, (_, head, body) => `<importedVector ${head}${body}<points><point x="800" y="500" /><point x="810" y="505" /><point x="800" y="510" /><point x="790" y="505" /></points><types>${btoa(String.fromCharCode(0, 1, 1, 0x81))}</types><fillMode>Winding</fillMode></importedVector>`);
check('an open line is saved as a figure Storyline leaves open', (() => { const m = /name="Zigzag"[\s\S]*?<pathTypes>([^<]+)<\/pathTypes>/.exec(withShapes0); return !!m && [...atob(m[1])].map((c) => c.charCodeAt(0)).join(',') === '0,1,1'; })());
check('the test file now has multiply, equal and half frame', ['<multiply g=', '<equal g=', '<halfFrame g='].every((t) => withShapes.includes(t)));
check('the test hide trigger now names a layer that is not in the file', withKey.includes('actSubType="me"') && withKey.includes('hideG="0f0f0f0f-'));
check('the test link became a local file', withKey.includes('Docs\\Plan.pdf'));
check('the test picture took the transparent colour', withKey.includes('clrKey="FFFFFEFA"'));
// A Storyline slider on the Count variable (it also carries a prstGeom),
// with a "when the slider moves" trigger that sets AllDone.
const storyVars = await zip.file('story/story.xml').async('string');
const gOf = (name) => new RegExp(`<var g="([^"]+)"[^>]*name="${name}"`).exec(storyVars)?.[1];
// Its look sits on each state's inner slider, as Storyline writes a styled
// slider: green thumb with a 12 px dark outline, no track; Hover is lighter.
const innerSlider = (thumb) => `<slider g="00000000-0000-4000-8000-00000000b00${thumb.length}" name="Slider" style="def" action="drag"><bG><solidFill><clr><srgbClr val="${thumb}" /></clr></solidFill><solidLine><clr><srgbClr val="020B06" /></clr></solidLine><lineStyle w="12" scale="1" /></bG><loc l="0" t="0" r="291" b="36" /><prstGeom><slider vertexSet="false" /></prstGeom><track start="0" end="100"><bg><noFill /><noLine /><lineStyle w="1" scale="1" /></bg></track><ticks step="1" style="none" /></slider>`;
const sliderStates = `<stateLst><state name="Normal"><shapeLst>${innerSlider('3DFF8A')}</shapeLst></state><state name="Hover"><shapeLst>${innerSlider('A0FFC8')}</shapeLst></state></stateLst>`;
const withSlider = (xml) => xml.replace(/<rect (g="[^"]+"[^>]*name="Slide me"[^>]*?)( varG="[^"]*")?>([\s\S]*?)<\/rect>/, (_, head, _v, body) => `<slider ${head} varG="${gOf('Count')}">${body.replace(/<bG[\s>][\s\S]*?<\/bG>/, '<bG />').replace(/<stateLst \/>|<stateLst>[\s\S]*?<\/stateLst>/, sliderStates).replace(/<trigLst \/>|<trigLst>[\s\S]*?<\/trigLst>/, `<trigLst><trig g="00000000-0000-4000-8000-00000000a001" type="user"><data enabled="true" event="OnSliderMoves" action="adjustVar" actSubType="next"><other varG="${gOf('AllDone')}" op="ass" varVal1="" useVar="false" dblVal="0" boolVal="True" /></data><condLst /></trig></trigLst>`)}<track start="2" end="9" /><ticks step="1" /></slider>`);
// A "when variable changes" trigger on a variable the file no longer lists
// (deleted in Storyline): it must not come back watching every variable.
const withDeadVar = (xml) => xml.replace(/(<rect g="[^"]+"[^>]*name="Mather"[\s\S]*?<trigLst>)/, `$1<trig g="00000000-0000-4000-8000-00000000a002" type="user"><data enabled="true" event="OnVariableValueChange" action="adjustVar" actSubType="next"><other varChangeG="73e4c9cf-43f4-4fd3-80f0-27a01fd1ef23" varG="${gOf('AllDone')}" op="ass" varVal1="" useVar="false" dblVal="0" boolVal="True" /></data><condLst /></trig>`);
// A Storyline table (as Storyline writes one): two columns, a header row,
// cells with their own fill and text.
const cellDoc = (t, bold, color) => `<Document><Content><Block><Style Justification="${bold ? 'Center' : 'Left'}" /><Span Text="${t}"><Style FontSize="12" FontIsBold="${bold ? 'True' : 'False'}" ForegroundColor="${color}" /></Span></Block></Content></Document>`.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cellXml = (t, bold, color, fill) => `<tableCell rowSpan="1" columnSpan="1" text="${cellDoc(t, bold, color)}"><style verticalAlign="Middle"><background><fillColor><srgbClr val="${fill}" /></fillColor></background><topBorder dashType="Solid" weight="2"><themeColor><srgbClr val="AABBCC" /></themeColor></topBorder><margins l="8" t="5" r="8" b="5" /></style></tableCell>`;
const tableXmlOf = `<table bandedRows="true" headerRow="true"><columns><tableColumn width="200" /><tableColumn width="100" /></columns><rows><tableRow height="40"><cells>${cellXml('Phase', true, '#FFFFFF', '235280')}${cellXml('Size', true, '#FFFFFF', '235280')}</cells></tableRow><tableRow height="40"><cells>${cellXml('Early', false, '#235280', 'FFFFFF')}${cellXml('2 mm', false, '#235280', 'FFFFFF')}</cells></tableRow><tableRow height="40"><cells>${cellXml('Late', false, '#235280', 'EEF2FA')}${cellXml('5 mm', false, '#235280', 'EEF2FA')}</cells></tableRow></rows></table>`;
const withTable = (xml) => xml.replace(/<rect (g="[^"]+"[^>]*name="Table me"[^>]*?)>([\s\S]*?)<\/rect>/, (_, head, body) => `<table ${head}>${body.replace(/<prstGeom>[\s\S]*?<\/prstGeom>/, '')}<prstGeom><tableShapeRenderer vertexSet="false" /></prstGeom>${tableXmlOf}</table>`);
zip.file(slideFile, withTable(withDeadVar(withSlider(withVector(withShapes)))));
const keyed = await zip.generateAsync({ type: 'nodebuffer' });
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Round trip.story', mimeType: 'application/octet-stream', buffer: keyed });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project);
const s = back.slides[0];
check('an ignore-case text test is saved as Storyline\'s eqIgnore', /op="eqIgnore" strVal1="Paris"/.test(xml));
check('and comes back as ignore case', s.triggers.some((t) => t.conditions?.some((c) => c.operator === 'eqIgnoreCase' && c.value === 'Paris')));
{
  const amtBack = s.layers.flatMap((l) => l.blocks).find((b) => b.name === 'AmountField');
  check('the numeric field comes back numeric, on the Amount variable', amtBack?.props.numeric === true && back.variables.find((v) => v.id === amtBack?.props.variableId)?.name === 'Amount', JSON.stringify(amtBack?.props));
}
const blocks = s.layers[0].blocks;
const by = (name) => blocks.find((b) => b.name === name);
{
  const vn = (id) => back.variables.find((v) => v.id === id)?.name;
  const outside = s.triggers.filter((t) => t.event === 'onClickOutside');
  const pop = s.layers.flatMap((l) => l.blocks).find((b) => b.name === 'Pop');
  eq('clicks outside comes back on the pop-up', outside.map((t) => [t.sourceBlockId === pop?.id, t.actions[0]?.type]), [[true, 'setVariable']]);
  const maths = s.triggers.filter((t) => t.event === 'onClick' && t.sourceBlockId === by('Mather')?.id).flatMap((t) => t.actions);
  eq('math by a variable comes back', maths.map((a) => a.type === 'mathVariable' ? [a.op, !!a.fromVariableId] : [a.type, a.delta]), [['add', true], ['subtract', true], ['multiply', true], ['divide', true], ['adjustVariable', 5]]);
  eq('double-click and right-click come back', s.triggers.filter((t) => t.sourceBlockId === by('Mather')?.id && t.event !== 'onClick').map((t) => t.event).sort(), ['onDoubleClick', 'onRightClick']);
  const dead = s.triggers.filter((t) => t.event === 'onVariableChange' && !t.watchVariableId);
  eq('a "variable changes" trigger on a deleted variable comes back switched off', dead.map((t) => t.enabled), [false]);
  const mails = s.triggers.filter((t) => t.sourceBlockId === by('Mailer')?.id).flatMap((t) => t.actions).filter((a) => a.type === 'sendEmail');
  eq('print slide comes back', s.triggers.filter((t) => t.sourceBlockId === by('Mailer')?.id).flatMap((t) => t.actions).filter((a) => a.type === 'printSlide').length, 1);
  eq('the two emails come back with address, subject and body', mails.map((a) => [a.to, a.subject, a.body]), [['team@example.com', undefined, undefined], ['help@example.com', 'A question & more', 'Hi there']]);
  eq('starting states come back: Disabled and a named state', [by('Gauge')?.initialState, by('Light')?.initialState], ['disabled', 'custom:Fill 35']);
  {
    const sl = by('Slide me');
    eq('a Storyline slider keeps its thumb and track colors, and its hover color, and comes in bare', [sl?.props.bare, sl?.props.look], [true, { thumb: '#3DFF8A', thumbLine: '#020B06', thumbLineWidth: 12, track: 'transparent', hover: { thumb: '#A0FFC8' } }]);
  }
  {
    // Storyline's player draws a cloud callout as the cloud alone (no tail
    // bubbles): its outline starts at the top bump, 60.2% across and 1.6% down.
    const cl = by('Thought');
    const n0 = cl?.props.nodes?.[0];
    check('a cloud callout comes in as Storyline\'s cloud outline, with no tail', cl?.props.kind === 'cloud' && cl.props.nodes?.length > 20 && Math.abs(n0.x - 60.2) < 0.1 && Math.abs(n0.y - 1.6) < 0.1 && !cl.props.tail, JSON.stringify(cl?.props).slice(0, 300));
  }
  {
    // A folder web object goes out as Storyline's <web> with the folder
    // zipped inside, and comes back as the same web object.
    const w = by('Mini site');
    const back = w?.props.web;
    eq('a folder web object comes back as a web object with its files', [w?.type, back?.kind, back?.entry, Object.keys(back?.files ?? {}).sort(), back?.files?.['app.js'] ? Buffer.from(back.files['app.js'].split(',')[1], 'base64').toString() : ''], ['code', 'folder', 'index.html', ['app.js', 'index.html'], 'document.title = "mini";']);
  }
  {
    // A YouTube video goes out as Storyline's own web video (an embed code)
    // and comes back as a video block playing the same video.
    const yt = by('Tour video');
    eq('a YouTube video comes back as a video of the same YouTube video', [yt?.type, /youtube(-nocookie)?\.com\/embed\/tZ7ySrDVqOs/.test(yt?.props.src ?? ''), yt?.props.autoplay], ['video', true, false]);
  }
  const tbl = by('Table me');
  eq('a Storyline table comes in as a table with its cells, header and fills', [tbl?.type, tbl?.props.headerRow, tbl?.props.banded, tbl?.props.cols, tbl?.props.rows?.map((r) => r.map((cc) => [cc.text, !!cc.bold, cc.fill, cc.color]))],
    ['table', true, true, [200, 100], [[['Phase', true, '#235280', '#FFFFFF'], ['Size', true, '#235280', '#FFFFFF']], [['Early', false, '#FFFFFF', '#235280'], ['2 mm', false, '#FFFFFF', '#235280']], [['Late', false, '#EEF2FA', '#235280'], ['5 mm', false, '#EEF2FA', '#235280']]]]);
  eq('the table takes its colors and border from the cells', [tbl?.props.headerFill, tbl?.props.fill, tbl?.props.bandFill, tbl?.props.borderColor], ['#235280', '#FFFFFF', '#EEF2FA', '#AABBCC']);
  const sl = by('Slide me');
  eq('a Storyline slider comes back as a slider on its variable, with its range', [sl?.type, vn(sl?.props.variableId), sl?.props.min, sl?.props.max], ['slider', 'Count', 2, 9]);
  check('its "slider moves" trigger is a "Count changes" trigger', s.triggers.some((t) => t.event === 'onVariableChange' && t.watchVariableId === sl?.props.variableId && t.enabled !== false && t.actions.some((a) => a.type === 'setVariable' && vn(a.variableId) === 'AllDone')), JSON.stringify(s.triggers.filter((t) => t.event === 'onVariableChange')));
  const f = by('NameField');
  eq('the text field still writes Typed', vn(f?.props.variableId), 'Typed');
  // Storyline triggers hold one action each, so the two come back as two.
  const lf = s.triggers.filter((t) => t.sourceBlockId === f?.id);
  eq('its lose-focus actions come back, and the built-in trigger makes none', lf.map((t) => t.event + ' ' + t.actions.map((a) => a.type === 'mathVariable' ? `copy ${vn(a.fromVariableId)} to ${vn(a.variableId)}` : `${a.type} ${vn(a.variableId)} ${a.value}`).join()), ['onLoseFocus copy Typed to Shown', 'onLoseFocus setVariable AllDone true']);
}
const near = (a, b, tol = 0.1) => Math.abs(a - b) <= tol;
eq('the slide still resumes when revisited', s.revisit, 'resume');
const popup = s.layers.find((l) => l.name === 'Popup');
eq('the Popup layer keeps its properties', [popup?.hideOthers, popup?.revisit, popup?.allowSeek, popup?.blockBase, popup?.modal], [true, 'resume', false, true, undefined]);
const plain = s.layers.find((l) => l.name === 'Plain');
eq('the Plain layer has none', [plain?.hideOthers, plain?.revisit, plain?.allowSeek, plain?.blockBase], [undefined, undefined, undefined, undefined]);
eq('the cue comes back at its time', (s.timeline?.cues ?? []).map((c) => c.time), [1.5, 2.5]);
const cueAt = (t) => s.timeline.cues.find((c) => c.time === t)?.id;
check('the cue trigger plays the path again', s.triggers.some((t) => t.event === 'onCuePoint' && t.cueId === cueAt(2.5) && t.actions.some((a) => a.type === 'playMotion' && a.blockId === by('Mover')?.id)));
const mm = by('Mover')?.motion;
check('the mover keeps its path', Boolean(mm) && near(mm.vector.x, 104.4) && mm.duration === 2 && mm.ease === 'power2.inOut', JSON.stringify(mm));
const am = by('Auto mover')?.motion;
check('the clock-driven path keeps its move and easing', Boolean(am) && near(am.vector.x, -60) && near(am.vector.y, 20) && am.ease === 'none', JSON.stringify(am));
const all = s.triggers.find((t) => t.event === 'onStateAll' && !t.watchMode);
eq('the any and none state triggers come back with their modes', s.triggers.filter((t) => t.event === 'onStateAll' && t.watchMode).map((t) => [t.watchMode, t.watchState, t.watchBlockIds?.length]).sort(), [['any', 'visited', 2], ['none', 'visited', 2]]);
eq('the state trigger watches both cards for Selected', [all?.watchBlockIds?.map((id) => blocks.find((b) => b.id === id)?.name).sort(), all?.watchState], [['Card one', 'Card two'], 'selected']);
const gated = s.triggers.find((t) => t.event === 'onClick' && t.conditions.length === 2);
eq('the state conditions come back', gated?.conditions.map((c) => [blocks.find((b) => b.id === c.blockId)?.name, c.blockState, c.operator]), [['Card one', 'selected', 'eq'], ['Card two', 'selected', 'ne']]);
check('the Submit-button trigger comes back', s.triggers.some((t) => t.event === 'onSubmit' && t.actions.some((a) => a.type === 'setVariable')));
check('the default Previous does not come back as a trigger of its own', !s.triggers.some((t) => t.event === 'onBack'));
check('the hover still emphasizes the star', s.triggers.some((t) => t.event === 'onHover' && t.actions.some((a) => a.type === 'pulseBlock' && a.blockId === by('Star')?.id)));
eq('the star is a star with ten nodes', [by('Star')?.props.kind, by('Star')?.props.nodes?.length], ['star', 10]);
const lf = by('Leaf')?.props;
check('the leaf keeps its outline and its see-through fill', lf?.nodes?.length === 3 && near(lf.nodes[1].h1.x, 60, 0.5) && near(lf.nodes[1].h1.y, 0, 0.5) && /rgba\(255, 255, 255, 0\.5\)/.test(lf.fill), JSON.stringify(lf).slice(0, 400));
const bb = by('Bubble');
check('the callout keeps its size and tail', bb?.props.kind === 'calloutRoundRect' && near(bb.h, 100, 0.5) && near(bb.props.tail.x, -13) && near(bb.props.tail.y, 5.6), JSON.stringify([bb?.h, bb?.props.tail]));
const sh = by('Shadowed')?.shadow;
check('the shadow comes back', Boolean(sh) && sh.color === '#AA5533' && sh.opacity === 0.5 && sh.blur === 4 && sh.distance === 6 && sh.angle === 45, JSON.stringify(sh));
const w = by('Words')?.props;
check('the text keeps its spacing, margins and line height', w?.letterSpacing === 4 && near(w.lineHeight, 1.25, 0.02) && JSON.stringify(w.inset) === JSON.stringify({ top: 3, right: 12, bottom: 5, left: 9 }), JSON.stringify([w?.letterSpacing, w?.lineHeight, w?.inset]));
check('paragraph gaps and the list indent come back', /margin: 0px 0 6px;/.test(w?.html ?? '') && /margin: 4px 0 0px;/.test(w.html) && /<ul style="padding-left: 24px;/.test(w.html) && /letter-spacing: 0px;/.test(w.html), w?.html);
const en = by('Idea')?.props;
check('the text field keeps its look', en?.fill === '#FFF8E0' && en.borderColor === 'transparent' && en.textColor === '#333333' && /Arial/.test(en.fontFamily ?? '') && JSON.stringify(en.inset) === JSON.stringify({ top: 1, right: 10, bottom: 4, left: 4 }), JSON.stringify(en));
check('a symbol-font bullet comes back as its diamond', /list-style-type: '\u2B25/.test(w?.html ?? ''), w?.html);
const alpha = await ed.evaluate(async (src) => {
  const bmp = await createImageBitmap(await (await fetch(src)).blob());
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  return [d[3], d[(c.width - 1) * 4 + 3]];
}, by('Logo')?.props.src);
eq('the near-white half turns see-through and the red half stays', alpha, [0, 255]);
const ft = by('Flashy')?.timing;
eq('the scripted animations come back as animations', [ft?.animIn?.type, ft?.animInStack?.map((a) => a.type), ft?.animOut?.type], ['fade', ['spin'], 'zoomOut']);
check('and not as a JavaScript trigger', !s.triggers.some((t) => t.sourceBlockId === by('Flashy')?.id));
{
  // Storyline's own names: noteq, lte, btw, and dataType="var" against another variable.
  const xml = Object.keys(zip.files).filter((f) => /^story\/slides\/slide\d*\.xml$/.test(f));
  const all = (await Promise.all(xml.map((f) => zip.file(f).async('string')))).join('');
  check('not equal, at most and between are written as Storyline writes them', /op="noteq"[^>]*floatVal1="3"/.test(all) && /op="lte"[^>]*floatVal1="9"/.test(all) && /op="btw"[^>]*floatVal1="2" floatVal2="8"/.test(all));
  check('a comparison with another variable is written against that variable', /op="gte"[^>]*dataType="var"/.test(all));
  const conds = s.triggers.find((t) => t.event === 'onClick' && t.sourceBlockId === by('Arrow')?.id)?.conditions ?? [];
  const amt = back.variables.find((v) => v.name === 'Amount')?.id;
  eq('the conditions come back unchanged', conds.map((c) => [c.operator, c.value, c.value2, c.compareVariableId === amt ? 'Amount' : c.compareVariableId]), [['ne', 3, undefined, undefined], ['lte', 9, undefined, undefined], ['between', 2, 8, undefined], ['gte', undefined, undefined, 'Amount']]);
}
eq('"hide this layer" hides the layer the button is on', s.triggers.filter((t) => t.event === 'onClick' && t.sourceBlockId === s.layers.find((l) => l.name === 'Popup')?.blocks.find((b) => b.name === 'Pop')?.id).flatMap((t) => t.actions).map((a) => [a.type, s.layers.find((l) => l.id === a.layerId)?.name]), [['hideLayer', 'Popup']]);
{
  // Every corner Storyline published for these shapes, in pixels.
  const published = {
    'X sign': [[183.41, 24.6], [159.5, 48.51], [135.59, 24.6], [115.1, 45.09], [139.01, 69], [115.1, 92.91], [135.59, 113.4], [159.5, 89.49], [183.41, 113.4], [203.9, 92.91], [179.99, 69], [203.9, 45.09]],
    Equals: [[272.74, 25.88], [46.25, 25.88], [46.25, 60.38], [272.74, 60.38], [272.74, 112.13], [46.25, 112.13], [46.25, 77.63], [272.74, 77.63]],
    'Half frame': [[46.92, 117.7], [46.92, 46.92], [210.54, 46.92], [319, 0], [0, 0], [0, 138]]
  };
  for (const [name, corners] of Object.entries(published)) {
    const b = by(name);
    const pts = [b?.props.nodes ?? [], ...(b?.props.rings ?? [])].flat().map((n) => [(n.x * b.w) / 100, (n.y * b.h) / 100]);
    const worst = Math.max(...corners.map(([x, y]) => Math.min(...pts.map(([px, py]) => Math.hypot(px - x, py - y)))));
    check(`a Storyline ${name.toLowerCase()} comes back with Storyline's corners (worst ${worst.toFixed(2)} px)`, pts.length === corners.length && worst < 0.1);
  }
}
eq('a piece of an imported vector picture comes back as its outline', by('Vector piece')?.props.nodes?.map((n) => [Math.round(n.x), Math.round(n.y)]), [[50, 0], [100, 50], [50, 100], [0, 50]]);
eq('the outline comes back 3 px wide', by('Zigzag')?.props.borderWidth, 3);
eq('an open line comes back open, through the same points', [by('Zigzag')?.props.openPath, by('Zigzag')?.props.nodes?.map((n) => [Math.round(n.x), Math.round(n.y)])], [true, [[0, 100], [50, 0], [100, 100]]]);
eq('an open Storyline freeform comes back as an open line', [by('Pen line')?.props.openPath, by('Pen line')?.props.noFill, by('Pen line')?.props.nodes], [true, true, [{ x: 0, y: 50 }, { x: 50, y: 0 }, { x: 100, y: 100 }]]);
eq('a closed Storyline freeform comes back as its outline', by('Shadowed')?.props.nodes, [{ x: 0, y: 100 }, { x: 100, y: 100 }, { x: 50, y: 0 }]);
eq('multiply and divide come back as variable math', s.triggers.filter((t) => t.event === 'onClick' && t.sourceBlockId === by('Card two')?.id).flatMap((t) => t.actions).map((a) => [a.type, a.op, a.value]), [['mathVariable', 'multiply', 3], ['mathVariable', 'divide', 2.5]]);
const leafActs = s.triggers.filter((t) => t.sourceBlockId === by('Leaf')?.id).flatMap((t) => t.actions);
const slot = (back.resources ?? []).find((r) => r.title === 'Plan.pdf');
check('a jump to a local file comes back as Open file on an empty Resources entry', leafActs.length === 1 && leafActs[0].type === 'openFile' && slot?.id === leafActs[0].resourceId && slot.url === '', JSON.stringify([leafActs, slot]));
check('the web resource comes back as Open URL', s.triggers.filter((t) => t.sourceBlockId === by('Star')?.id).flatMap((t) => t.actions).some((a) => a.type === 'openUrl' && a.url === 'https://example.com/midline'));
eq('both resources come back, plus the file waiting to be attached', (back.resources ?? []).map((r) => [r.title, r.url.slice(0, 20)]), [['Handout', 'data:application/pdf'], ['Midline', 'https://example.com/'], ['Plan.pdf', '']]);

await browser.close();
finish();
