// Motion paths: curve and freeform paths, orient to path, reverse, auto
// reverse and relative start, in the player and the editor, and the line
// path options in and out of Storyline.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const box = (id, name, x, y, extra = {}) => ({ id, type: 'shape', name, x, y, w: 60, h: 30, props: { kind: 'rectangle', fill: '#336699', borderColor: 'transparent', borderWidth: 0, cornerRadius: 0 }, ...extra });
const btn = { id: 'go', type: 'button', name: 'Go', x: 800, y: 460, w: 120, h: 50, props: { label: 'Go' } };
const project = {
  id: 'p', title: 'Paths', variables: [], completion: { mode: 'allSlides' },
  slides: [{
    id: 's1', name: 'Paths', width: 960, height: 540,
    timeline: { duration: 3 },
    triggers: [{ id: 't1', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'playMotion', blockId: 'step' }] }],
    layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
      box('corner', 'Corner', 100, 100, { motion: { preset: 'freeform', vector: { x: 200, y: 200 }, points: [{ x: 200, y: 0 }, { x: 200, y: 200 }], start: 0, duration: 0.6, ease: 'none', orient: true } }),
      box('back', 'Back and forth', 100, 400, { motion: { preset: 'line', vector: { x: 300, y: 0 }, start: 0, duration: 0.4, ease: 'none', autoReverse: true } }),
      box('step', 'Stepper', 500, 100, { motion: { preset: 'line', vector: { x: 50, y: 0 }, start: 0, duration: 0.2, ease: 'none', trigger: true, relativeStart: true } }),
      btn
    ] }]
  }]
};

// ---- the player ----------------------------------------------------------------------
const pl = await playerPage(browser, project);
await pl.waitForTimeout(1500);
const stage = await pl.locator('.player-stage').boundingBox();
const k = stage.width / 960;
const centerOf = async (id) => { const fx = pl.locator(`[data-block-id="${id}"] .block-fx`); const b = await ((await fx.count()) ? fx.first() : pl.locator(`[data-block-id="${id}"]`)).boundingBox(); return { x: (b.x + b.width / 2 - stage.x) / k, y: (b.y + b.height / 2 - stage.y) / k, w: b.width / k, h: b.height / k }; };
let c = await centerOf('corner');
check('a freeform path ends at its last point', Math.abs(c.x - 330) < 4 && Math.abs(c.y - 315) < 4, JSON.stringify(c));
check('orient to path: the box turned a quarter turn on the second leg', Math.abs(c.w - 30) < 3 && Math.abs(c.h - 60) < 3, JSON.stringify(c));
c = await centerOf('back');
check('auto reverse brings the box home', Math.abs(c.x - 130) < 4, JSON.stringify(c));
const s0 = await centerOf('step');
await pl.locator('[data-block-id="go"]').click();
await pl.waitForTimeout(500);
await pl.locator('[data-block-id="go"]').click();
await pl.waitForTimeout(500);
const s2 = await centerOf('step');
check('relative start: two plays move it twice as far', Math.abs(s2.x - s0.x - 100) < 4, JSON.stringify([s0, s2]));
await pl.context().close();

// ---- the editor ----------------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); }, { ...project, slides: [{ ...project.slides[0], layers: [{ ...project.slides[0].layers[0], blocks: [box('plain', 'Plain', 200, 200)] }] }] });
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's1', layerId: 'base', blockId: 'plain' }));
await ed.waitForTimeout(200);
await ed.locator('.tab', { hasText: 'Animate' }).first().click();
await ed.waitForTimeout(200);
const pathSelect = ed.locator('.field', { hasText: 'Path' }).locator('select').first();
await pathSelect.selectOption('curve');
await ed.waitForTimeout(200);
eq('a curve starts with three points to drag', await ed.locator('.motion-handle').count(), 3);
const h = ed.locator('.motion-handle').first();
const hb = await h.boundingBox();
const before = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].motion.points[0]);
await ed.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
await ed.mouse.down();
await ed.mouse.move(hb.x + hb.width / 2 + 40, hb.y + hb.height / 2 + 30, { steps: 4 });
await ed.mouse.up();
const after = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].motion.points[0]);
check('dragging a point moves that point', after.x > before.x + 10 && after.y > before.y + 10, JSON.stringify([before, after]));
await ed.getByRole('button', { name: 'Add point' }).click();
eq('Add point adds one at the end', await ed.locator('.motion-handle').count(), 4);
await ed.getByLabel('Orient to path (turn with the path)').check();
await ed.getByLabel('Reverse path direction').check();
const m = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].motion);
eq('the options are saved and the last point is the endpoint', [m.preset, m.points.length, m.orient, m.reverse, JSON.stringify(m.vector) === JSON.stringify(m.points[3])], ['curve', 4, true, true, true]);
await ed.screenshot({ path: '/tmp/motion-editor.png' });

// ---- Storyline: line path options out and back in ---------------------------------------
const lineProject = { ...project, slides: [{ ...project.slides[0], layers: [{ ...project.slides[0].layers[0], blocks: [
  box('step', 'Stepper', 500, 100, { motion: { preset: 'line', vector: { x: 50, y: 0 }, start: 0, duration: 0.5, ease: 'none', trigger: true, relativeStart: true, orient: true, reverse: true, autoReverse: true } }),
  box('arcy', 'Arcy', 100, 300, { motion: { preset: 'arc', vector: { x: 150, y: -130 }, start: 0, duration: 1.5, ease: 'none' } }),
  box('shallow', 'Shallow', 400, 300, { motion: { preset: 'arc', vector: { x: 200, y: 0 }, depth: -0.1, start: 0, duration: 1.5, ease: 'none' } }),
  box('roundy', 'Roundy', 700, 250, { motion: { preset: 'circle', vector: { x: 60, y: 80 }, start: 0, duration: 2, ease: 'none', loop: true } }),
  box('curvy', 'Curvy', 100, 100, { motion: { preset: 'curve', vector: { x: 100, y: 0 }, points: [{ x: 50, y: 40 }, { x: 100, y: 0 }], start: 0, duration: 1, ease: 'none' } }),
  box('zig', 'Zig', 300, 100, { motion: { preset: 'freeform', vector: { x: 120, y: -40 }, points: [{ x: 40, y: 60 }, { x: 80, y: -20 }, { x: 120, y: -40 }], start: 0, duration: 1, ease: 'none', trigger: true } }),
  btn
] }], triggers: [...project.slides[0].triggers, { id: 't2', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'playMotion', blockId: 'zig' }] }] }] };
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), lineProject);
await ed.waitForTimeout(200);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
const rep = await ed.locator('.story-report').innerText();
// The report's own header says "saved differently or left out", so look only at
// the items about motion paths.
check('curve and freeform paths are not scripts or left out any more', !rep.includes('curved and freeform motion paths') && !rep.split('\n').some((l) => /motion path/i.test(l) && /left out|script/i.test(l)), rep.slice(0, 400));
await ed.locator('.story-report .btn-accent').click();
const buf = readFileSync(await dl.path());
const zip = await JSZip.loadAsync(buf);
const xml = await zip.file('story/slides/slide.xml').async('string');
const lp = /<linePath [^>]*>/.exec(xml)?.[0] ?? '';
eq('the line path carries reverse, auto reverse, relative start and orient', ['reverse', 'autoReverse', 'relativeStart', 'orientShape'].map((a) => new RegExp(`\\s${a}="([^"]*)"`).exec(lp)?.[1]), ['true', 'true', 'true', 'true']);
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Paths.story', mimeType: 'application/octet-stream', buffer: buf });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(400);
const back = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.name === 'Stepper')?.motion);
eq('and they come back in', back && [back.preset, back.reverse, back.autoReverse, back.relativeStart, back.orient], ['line', true, true, true, true]);
// An arc is a native arcPath: a box as long as the chord and a fifth as deep, turned to the chord.
const ap = /<arcPath [^>]*>/.exec(xml)?.[0] ?? '';
const al = /<arcPath [\s\S]*?<loc l="([-\d.]+)" t="([-\d.]+)" r="([-\d.]+)" b="([-\d.]+)" \/>/.exec(xml);
check('an arc is written as a native arcPath', ap.includes('name="Arc Motion Path"') && ap.includes('dir="d"'), ap);
const rotDeg = Number(/\srot="([-\d.]+)"/.exec(ap)?.[1]);
check('its turn is the angle of the chord', Math.abs(rotDeg - Math.atan2(-130, 150) * 180 / Math.PI) < 0.01, String(rotDeg));
const chord = Math.hypot(150, -130);
check('its box is the chord long and a fifth as deep', Math.abs((al[3] - al[1]) - chord) < 0.01 && Math.abs((al[4] - al[2]) - chord * 0.2) < 0.01, al?.slice(1).join(','));
const arcBack = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.name === 'Arcy')?.motion);
const sl = /<arcPath [^>]*name="Arc Motion Path"[^>]*shapeG="([^"]+)"[\s\S]*?<loc l="([-\d.]+)" t="([-\d.]+)" r="([-\d.]+)" b="([-\d.]+)" \/>/g;
const boxes = [...xml.matchAll(sl)].map((m) => ({ w: m[4] - m[2], h: m[5] - m[3] }));
check('a shallower arc bowing the other way keeps its depth, signed, in the box', boxes.some((b) => Math.abs(b.w - 200) < 0.01 && Math.abs(b.h + 20) < 0.01), JSON.stringify(boxes));
const shallowBack = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.name === 'Shallow')?.motion);
check('and comes back as an arc with that depth, not a curve', shallowBack && shallowBack.preset === 'arc' && Math.abs(shallowBack.depth + 0.1) < 1e-4 && !shallowBack.points, JSON.stringify(shallowBack));
check('the arc comes back as an arc to the same end', arcBack && arcBack.preset === 'arc' && Math.abs(arcBack.vector.x - 150) < 0.1 && Math.abs(arcBack.vector.y + 130) < 0.1, JSON.stringify(arcBack));
// A circle is a native circle path: a box the circle's size, turned so its
// "down" points from the object to the far side, and a loop is Storyline's own
// "move again when the path completes" trigger on the object.
const cp = /<shapePath [^>]*shapeType="cir"[^>]*>[\s\S]*?<loc l="([-\d.]+)" t="([-\d.]+)" r="([-\d.]+)" b="([-\d.]+)" \/>/.exec(xml);
const cpRot = Number(/\srot="([-\d.]+)"/.exec(cp?.[0] ?? '')?.[1]);
check('a circle is written as a native circle path', Boolean(cp) && cp[0].includes('name="Circle Motion Path"'), cp?.[0]?.slice(0, 300));
check('its box is the circle and its turn points down at the far side', cp && Math.abs((cp[3] - cp[1]) - 100) < 0.01 && Math.abs((cp[4] - cp[2]) - 100) < 0.01 && Math.abs((+cp[1] + +cp[3]) / 2 - 30) < 0.01 && Math.abs((+cp[2] + +cp[4]) / 2 - 40) < 0.01 && Math.abs(cpRot - (Math.atan2(-60, 80) * 180 / Math.PI + 360)) < 0.01, `${cp?.slice(1).join(',')} rot ${cpRot}`);
const cpG = /<shapePath [^>]*g="([^"]+)"[^>]*shapeType="cir"/.exec(xml)?.[1];
check('a looping path gets a Move trigger when its own animation completes', Boolean(cpG) && new RegExp(`event="OnAnimationComplete" action="Move"[\\s\\S]*?motionPathG="${cpG}" animationG="${cpG}"`).test(xml));
const roundBack = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.name === 'Roundy')?.motion);
check('the circle comes back as a looping circle to the same far side', roundBack && roundBack.preset === 'circle' && roundBack.loop === true && Math.abs(roundBack.vector.x - 60) < 0.1 && Math.abs(roundBack.vector.y - 80) < 0.1, JSON.stringify(roundBack));
const roundTrigs = await ed.evaluate(() => { const s = window.__forgeStore.getState().project.slides[0]; const id = s.layers[0].blocks.find((b) => b.name === 'Roundy')?.id; return s.triggers.filter((t) => t.sourceBlockId === id).map((t) => t.event); });
check('and the loop trigger is not kept as a trigger', !roundTrigs.includes('onAnimationComplete'), JSON.stringify(roundTrigs));
const cuP = /<customPath [^>]*pathType="curve"[^>]*>[\s\S]*?<\/customPath>/.exec(xml)?.[0] ?? '';
check('the curve is a native Storyline curve path', cuP.includes('name="Curve Motion Path"') && !xml.includes('// Midline motion: '), cuP.slice(0, 200));
const cuLoc = /<loc l="([^"]*)" t="([^"]*)" r="([^"]*)" b="([^"]*)"/.exec(cuP)?.slice(1).map(Number);
const cuPts = [...cuP.matchAll(/<pt x="([^"]*)" y="([^"]*)" \/>/g)].map((m) => [+m[1], +m[2]]);
eq('its box goes round the object and every point', cuLoc, [0, 0, 100, 40]);
eq('its points start at the object, as fractions of the box', cuPts, [[0, 0], [0.5, 1], [1, 0]]);
const zigP = /<customPath [^>]*pathType="free"[^>]*>/.exec(xml)?.[0] ?? '';
const zigG = / g="([^"]*)"/.exec(zigP)?.[1];
check('a triggered freeform path is a native freeform path that a Move trigger plays', Boolean(zigG) && new RegExp(`action="Move"[\\s\\S]{0,800}?motionPathG="${zigG}"`).test(xml), zigP.slice(0, 200));
const curvyBack = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.name === 'Curvy')?.motion);
eq('the curve comes back as a curve', curvyBack && [curvyBack.preset, curvyBack.points?.length], ['curve', 2]);
const curvyTrigs = await ed.evaluate(() => { const s = window.__forgeStore.getState().project.slides[0]; const id = s.layers[0].blocks.find((b) => b.name === 'Curvy')?.id; return s.triggers.filter((t) => t.sourceBlockId === id).length; });
eq('and it plays when the slide starts, as arcs and circles do', curvyTrigs, 1);
const zigBack = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.name === 'Zig')?.motion);
check('the freeform path comes back with its points and its trigger start', zigBack && zigBack.preset === 'freeform' && zigBack.trigger === true && zigBack.points.length === 3 && Math.abs(zigBack.points[0].x - 40) < 0.01 && Math.abs(zigBack.points[2].y + 40) < 0.01, JSON.stringify(zigBack));

// Circle paths from Storyline (shapePath shapeType="cir"): an ellipse the size
// of the box, turned rot, starting at its top and going round clockwise.
// Made by turning the saved arc paths into circle paths.
let circledDone = 0;
const circled = xml.replace(/<arcPath ([^>]*?) dir="d">([\s\S]*?)<\/arcPath>/g, (all, attrs, body, off) => {
  const round = !circledDone++;
  const loc = round ? '<loc l="0" t="0" r="100" b="100" />' : '<loc l="0" t="0" r="120" b="60" />';
  return `<shapePath ${attrs.replace(/ rot="[^"]*"/, ' rot="-1"').replace(/easingDir="[^"]*"/, 'easingDir="none"').replace(/easingType="[^"]*"/, 'easingType="quad"')} shapeType="cir">${body.replace(/<loc [^>]*\/>/, loc)}</shapePath>`;
});
const zip2 = await JSZip.loadAsync(buf);
zip2.file('story/slides/slide.xml', circled);
const buf2 = await zip2.generateAsync({ type: 'nodebuffer' });
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Circles.story', mimeType: 'application/octet-stream', buffer: buf2 });
await ed.waitForSelector('.story-report');
const rep2 = await ed.locator('.story-report').innerText();
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(400);
const circ = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.filter((b) => b.motion).map((b) => [b.name, b.motion]));
const roundOne = circ.find(([n]) => n === 'Arcy')?.[1];
check('a round circle path comes in as a circle whose far side is straight down', roundOne && roundOne.preset === 'circle' && Math.abs(roundOne.vector.x) < 0.01 && Math.abs(roundOne.vector.y - 100) < 0.01, JSON.stringify(circ));
const oval = circ.find(([n]) => n === 'Shallow')?.[1];
check('an oval one comes in as a closed curve round the oval', oval && oval.preset === 'curve' && oval.points.length === 24 && Math.abs(oval.points[5].x - 60) < 1 && Math.abs(oval.points[5].y - 30) < 1 && Math.hypot(oval.points[23].x, oval.points[23].y) < 1e-6, JSON.stringify(oval));
check('and the report says so', rep2.includes('oval motion path was kept as a closed curve'), rep2.slice(0, 400));
// easingDir="none" plays at an even speed in Storyline whatever easingType says
// (published as "linear"), so it comes in with no easing.
check('a path with easing direction none comes in with no easing', roundOne && roundOne.ease === 'none', roundOne && roundOne.ease);

await browser.close();
finish();
