// Opening Quizmaker's .quiz, and Storyline's own 360-degree picture. The files
// are made here from a course saved by Midline: the .quiz by giving its parts
// Quizmaker's names, the 360 picture by turning a picture object into one.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(e.message));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
let report = '';
const closeReport = async () => { await ed.waitForSelector('.story-report'); report = await ed.locator('.story-report').innerText(); await ed.locator('.story-report .btn-accent').click(); };
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await closeReport();
  return JSZip.loadAsync(bytes);
}
async function open(zip, name) {
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  await closeReport();
  return project();
}

// ---- a .quiz ----
const quizCourse = (() => {
  const p = f.createProject('Quiz');
  const slides = ['Q1', 'Q2', 'Q3', 'Q4'].map((name) => {
    const s = f.createSlide(name);
    const b = f.createBlock('multipleChoice', 80, 80);
    b.props = { ...b.props, question: `Question ${name}?`, choices: [{ id: `${name}a`, text: 'Yes' }, { id: `${name}b`, text: 'No' }], correctChoiceIds: [`${name}a`], allowMultiple: false };
    s.layers[0].blocks = [b];
    return s;
  });
  return { ...p, slides, banks: [{ id: 'bk', name: 'Default Question Bank', slideIds: slides.map((s) => s.id), draw: 0, shuffle: true }] };
})();

// Quizmaker keeps the order, the count and the locks away from the draw slide.
async function asQuiz(zip, { random, include, links }) {
  const names = Object.keys(zip.files).filter((n) => /^story\/slides\/[^/]+\.xml$/.test(n));
  const at = {};
  for (const n of names) at[n] = await zip.file(n).async('string');
  const draw = names.find((n) => /<bankSld [^>]*bankG=/.test(at[n]));
  const order = [...at[draw].matchAll(/<bankSld [^>]*sldG="([^"]+)"/g)].map((m) => m[1]);
  zip.file(draw, at[draw].replace(/<questionLst>[\s\S]*?<\/questionLst>/, '<questionLst />').replace(/ incCnt="[^"]*"/, ' incCnt="-1"').replace(/ rnd="[^"]*"/, ' rnd="false"'));
  for (const n of names) {
    const g = /<sld [^>]*?\bg="([^"]+)"/.exec(at[n])?.[1];
    const i = order.indexOf(g);
    if (i < 0) continue;
    zip.file(n, at[n].replace(/(<sld [^>]*?\blinkType=")[^"]*"/, `$1${links[i]}"`).replace(/<sld /, '<exSld ').replace(/<\/sld>\s*$/, '</exSld>').replace(/(<exSld [^>]*?\bname=")[^"]*"/, '$1"'));
  }
  let story = await zip.file('story/story.xml').async('string');
  story = story.replace(/<(\/?)story(?=[\s>])/g, '<$1quizmakerstory').replace(/<bankProps [^>]*>/g, `<bankProps rand="${random}" include="${include}" />`);
  zip.file('story/story.xml', story);
  return zip;
}
await set(quizCourse);
const plainZip = await save();
const bytes = await plainZip.generateAsync({ type: 'nodebuffer' });
const copy = () => JSZip.loadAsync(bytes);

const inOrder = await open(await asQuiz(await copy(), { random: false, include: -1, links: ['none', 'none', 'none', 'none'] }), 'My quiz.quiz');
eq('every question in order: plain slides, named after their question', inOrder.slides.map((s) => s.name).slice(0, 4), ['Question Q1?', 'Question Q2?', 'Question Q3?', 'Question Q4?']);
check('and no bank', !inOrder.banks?.length, inOrder.banks);
check('the report says a .quiz is saved as a new file', /Quizmaker file/.test(report), report);
check('so there is no Storyline file to save over', !inOrder.storySource);

const names = (p, ids) => (ids ?? []).map((id) => p.slides.find((s) => s.id === id)?.name.slice(9, 11));
const some = await open(await asQuiz(await copy(), { random: true, include: 2, links: ['none', 'blw', 'abv', 'none'] }), 'My quiz.quiz');
eq('a random draw of two is a bank', [some.banks.length, some.banks[0].draw, some.banks[0].shuffle], [1, 2, true]);
eq('in the same order', names(some, some.banks[0].slideIds), ['Q1', 'Q2', 'Q3', 'Q4']);
eq('with its locked pair', names(some, some.banks[0].linked), ['Q3']);
const ends = await open(await asQuiz(await copy(), { random: true, include: -1, links: ['abv', 'none', 'none', 'blw'] }), 'My quiz.quiz');
eq('questions locked to the top and the bottom keep their places', names(ends, ends.banks[0].locked), ['Q1', 'Q4']);
const endsBack = await open(await save(), 'Ends.story');
eq('and still do after saving as Storyline', names(endsBack, endsBack.banks[0].locked), ['Q1', 'Q4']);

// ---- Storyline's own 360-degree picture ----
const RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const room = f.createProject('Room');
const [one, two] = ['Room', 'Kitchen'].map((n) => f.createSlide(n));
const pic = f.createBlock('image', 100, 60);
Object.assign(pic, { w: 640, h: 360, name: 'Pano', props: { ...pic.props, src: RED, alt: 'A room', fit: 'fill' } });
one.layers[0].blocks = [pic];
await set({ ...room, slides: [one, two], banks: [] });
const roomZip = await save();
const part = 'story/slides/slide.xml';
let xml = await roomZip.file(part).async('string');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mark = (n, at, props, trig = '') => `<threeSixtyDegMediaMarker g="0000000${n}-1111-4111-8111-111111111111" navigationOrder="${n}" markerDataJson="${esc(JSON.stringify({ id: `m${n}`, xPos: at[0], yPos: at[1], zPos: at[2], props }))}"><trigLst>${trig}</trigLst></threeSixtyDegMediaMarker>`;
const label = (title, body) => ({ title: { innerHTML: `<p>${title}</p>` }, body: { innerHTML: `<p>${body}</p>` } });
// A hotspot's corners are measured from its origin and turned by a quaternion.
const corners = btoa(JSON.stringify({ points: [{ x: -50, y: -50, z: 0 }, { x: 50, y: -50, z: 0 }, { x: 50, y: 50, z: 0 }, { x: -50, y: 50, z: 0 }], origin: { x: 0, y: 0, z: 900 }, dragPoint: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 } }));
const markers = mark(1, [950, 0, 0], { type: 'normal', bgColor: '#123456', fgColor: '#ffffee', hasPanel: true, panel: label('Door', 'The way out.') })
  + mark(2, [0, 950, 0], { type: 'normal', panel: label('Lamp', '') }, '<trig><data event="OnClick" action="jumpToSlide" actSubType="next"><slide showNav="false" /></data></trig>')
  + mark(3, [1, 1, 1], { type: 'hotspot', hotspotData: corners, panel: label('Rug', '') });
// The last </pic>: its states hold copies of the picture.
const [whole, asset] = /<pic [^>]*?assetG="([^"]+)"[\s\S]*<\/pic>/.exec(xml);
xml = xml.replace(whole, whole.replace(/^<pic /, `<threesixtyimage panoG="${asset}" initialLat="0" initialLon="0" navType="free" `).replace(/<\/pic>$/, `<backingSlide><shapeLst>${markers}</shapeLst></backingSlide></threesixtyimage>`));
roomZip.file(part, xml);
const tour = await open(roomZip, 'Room.story');
const pano = tour.slides[0].layers[0].blocks.find((b) => b.type === 'panorama');
check('the picture comes in as a 360-degree picture', !!pano?.props.src.startsWith('data:image/png'), tour.slides[0].layers[0].blocks.map((b) => b.type));
eq('where it was, with the alt text the picture was saved with', [pano.x, pano.y, pano.w, pano.h, pano.props.alt], [100, 60, 640, 360, 'A room']);
eq('looking the way Storyline starts, a quarter across', pano.props.startView, { yaw: -90, pitch: 0, fov: 75 });
eq('its markers are pins', pano.props.pins.map((p) => [p.title, p.body, p.yaw, p.pitch]).filter((p) => p[0] !== 'Lamp'), [['Door', 'The way out.', -90, 0], ['Rug', '', 0, 0]]);
eq('one straight up', pano.props.pins[1].pitch, 90);
eq('that leads to the next slide', pano.props.pins[1].slideId, tour.slides[1].id);
eq('in the first marker\'s color', [pano.props.pinColor, pano.props.pinText], ['#123456', '#ffffee']);
check('the hotspot is in the report', /hotspot drawn on a 360-degree picture/.test(report), report);
const kept = structuredClone(tour);
kept.slides[1].name = 'Pantry';
await set(kept);
eq('renaming another slide leaves the 360 slide as Storyline had it', await (await save()).file(part).async('string'), xml);

const moved = structuredClone(tour);
const block = moved.slides[0].layers[0].blocks.find((b) => b.type === 'panorama');
block.x += 40;
await set(moved);
const movedXml = await (await save()).file(part).async('string');
check('moved, it is still Storyline\'s own object', /<threesixtyimage /.test(movedXml) && /<loc l="140" t="60" r="780" b="420"/.test(movedXml), report);
eq('with its markers untouched', movedXml.split('markerDataJson=').length - 1, 3);
check('and the report does not call it a web object', !/saved as web objects/.test(report), report);
block.props.pins[0].title = 'Way out';
await set(moved);
const edited = await (await save()).file(part).async('string');
check('a changed pin makes it a web object, and the report says so', /<web /.test(edited) && /saved as web objects/.test(report), report);

// Storyline's "next slide" stops at the end of a scene, so there Next is
// written as a jump to the first slide of the next scene.
const inScenes = ['a', 'a', 'b'].map((sceneId, i) => ({ ...f.createSlide(`Slide ${i + 1}`), sceneId }));
await set({ ...f.createProject('Scenes'), scenes: [{ id: 'a', name: 'First' }, { id: 'b', name: 'Second' }], slides: inScenes });
const scenes = await save();
const slideParts = await Promise.all(['slide', 'slide2', 'slide3'].map((n) => scenes.file(`story/slides/${n}.xml`).async('string')));
const nextOf = (xml) => /event="OnNextButtonClick"[^>]*actSubType="(\w+)"[^>]*><keyPress [^>]*\/><slide (?:jumpG="([^"]+)")?/.exec(xml);
eq('Next at the end of a scene jumps on', slideParts.map((x) => nextOf(x)[1]), ['next', 'spec', 'next']);
eq('to the first slide of the next scene', nextOf(slideParts[1])[2], /<sld g="([^"]+)"/.exec(slideParts[2])[1]);

// Type is sized by the slide's height: 24px is 18pt on any 540-high slide.
await ed.evaluate(() => {
  const { project, setProject } = window.__forgeStore.getState();
  const words = { id: 'fs1', type: 'text', name: 'Words', x: 20, y: 20, w: 400, h: 60, props: { html: '<p>Sized by height</p>', fontSize: 24 } };
  setProject({ ...project, storySource: undefined, slides: [{ ...project.slides[0], width: 720, height: 540, triggers: [], question: undefined, layers: [{ ...project.slides[0].layers[0], blocks: [words] }] }] });
});
const small = await save();
eq('a 4:3 slide is saved with the same points as a 16:9 one', /Sized by height[\s\S]*?FontSize=&quot;([\d.]+)/.exec(await small.file('story/slides/slide.xml').async('string'))[1], '18');
await open(small, 'Small.story');
eq('and reads back the same size', await ed.evaluate(() => { const p = window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props; return /font-size: ?(\d+)px/.exec(p.html)?.[1] ?? String(p.fontSize); }), '24');

eq('no page errors', errors, []);
await browser.close();
finish();
