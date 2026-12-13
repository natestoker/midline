// Scenes: group slides in the Slides panel, jump to a scene from a trigger,
// see scene headings in the player menu, and keep scenes through the
// Storyline round trip.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const text = (id, html) => { const b = f.createBlock('text', 40, 40); return { ...b, id, name: id, w: 400, h: 80, props: { ...b.props, html } }; };
const button = (id) => { const b = f.createBlock('button', 40, 200); return { ...b, id, name: id }; };
const slide = (id, extra = {}, blocks = [text(`t-${id}`, `<p>On ${id}</p>`)]) => ({
  id, name: id, width: 960, height: 540, triggers: [],
  layers: [{ id: `base-${id}`, name: 'Base layer', visibleByDefault: true, blocks }],
  ...extra
});

// ---- the editor --------------------------------------------------------------
const ed = await editorPage(browser);
const plain = f.createDemoProject();
plain.slides = [slide('Welcome'), slide('Goals'), slide('Lesson'), slide('Wrap up')];
plain.banks = [];
await ed.evaluate((p) => { window.__forgeStore.getState().setProject(p); window.__forgeStore.getState().select({ slideId: 'Lesson', blockId: null }); }, plain);
await ed.waitForTimeout(300);
const store = (fn) => ed.evaluate(fn);
const shape = () => store(() => {
  const p = window.__forgeStore.getState().project;
  let cur = p.scenes?.[0]?.id; const out = [];
  for (const s of p.slides) { if (s.sceneId) cur = s.sceneId; const name = p.scenes?.find((x) => x.id === cur)?.name ?? null; const last = out[out.length - 1]; if (last && last[0] === name) last[1].push(s.name); else out.push([name, [s.name]]); }
  return out;
});
eq('no scene headers before any scene', await ed.locator('.scene-header').count(), 0);
await ed.getByRole('button', { name: 'New scene' }).click();
await ed.waitForTimeout(200);
eq('New scene splits at the selected slide', await shape(), [['Scene 1', ['Welcome', 'Goals']], ['Scene 2', ['Lesson', 'Wrap up']]]);
eq('two scene headers show', await ed.locator('.scene-header').count(), 2);
check('each header counts its slides', (await ed.locator('.scene-header').first().innerText()).includes('2 slides'));

await ed.getByRole('button', { name: 'Rename scene Scene 2' }).click();
await ed.getByLabel('Scene name').fill('Lesson one');
await ed.getByLabel('Scene name').press('Enter');
eq('renaming a scene saves it', (await shape())[1][0], 'Lesson one');

await ed.getByRole('button', { name: 'Collapse scene Lesson one' }).click();
eq('collapsing hides its slides', await ed.locator('.slide-item').count(), 2);
eq('and the button says so', await ed.getByRole('button', { name: 'Expand scene Lesson one' }).getAttribute('aria-expanded'), 'false');
await ed.getByRole('button', { name: 'Expand scene Lesson one' }).click();
eq('expanding shows them again', await ed.locator('.slide-item').count(), 4);
eq('the Slides panel has no axe violations', await axeViolations(ed, '.slides-list'), []);

// Deleting a scene's first slide keeps the rest of that scene together.
await ed.evaluate(() => window.__forgeStore.getState().deleteSlide('Lesson'));
eq('deleting a scene opener keeps its scene', await shape(), [['Scene 1', ['Welcome', 'Goals']], ['Lesson one', ['Wrap up']]]);
await ed.getByRole('button', { name: 'Remove scene Lesson one' }).click();
eq('removing a scene keeps its slides', await shape(), [['Scene 1', ['Welcome', 'Goals', 'Wrap up']]]);

// Go to scene in the trigger editor.
const scened = f.createDemoProject();
scened.banks = [];
scened.scenes = [{ id: 'sc-a', name: 'Basics' }, { id: 'sc-b', name: 'Practice' }];
scened.slides = [slide('One', { sceneId: 'sc-a' }, [button('go')]), slide('Two'), slide('Three', { sceneId: 'sc-b' }), slide('Four')];
await ed.evaluate((p) => { window.__forgeStore.getState().setProject(p); window.__forgeStore.getState().select({ slideId: 'One', blockId: null }); }, scened);
await ed.waitForTimeout(300);
await ed.evaluate(() => {
  const s = window.__forgeStore.getState();
  s.mutate((p) => { p.slides[0].triggers.push({ id: 'tg', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'goToScene', sceneId: 'sc-b' }] }); });
});
await ed.getByRole('tab', { name: /Triggers/ }).click().catch(() => {});
await ed.waitForTimeout(300);
const trigText = (await ed.locator('[class*="tp-"]').first().innerText()).toLowerCase();
check('the trigger reads as go to scene Practice', /go to scene[\s\S]*practice/.test(trigText), trigText.slice(0, 300));

// ---- the player ---------------------------------------------------------------
scened.slides[0].triggers = [{ id: 'tg', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'goToScene', sceneId: 'sc-b' }] }];
scened.player = { ...f.defaultPlayerSettings(), menu: { show: true } };
const pl = await playerPage(browser, scened);
await pl.locator('[data-block-id="go"]').click();
await pl.waitForTimeout(500);
check('Go to scene lands on the scene\'s first slide', await pl.getByText('On Three').isVisible());
const menuBtn = pl.getByRole('button', { name: /menu|contents/i }).first();
if (await menuBtn.count()) await menuBtn.click();
await pl.waitForTimeout(300);
eq('the menu shows one heading per scene', await pl.locator('.player-menu-scene').allTextContents(), ['Basics', 'Practice']);
eq('each heading groups its slides', await pl.locator('[role="group"][aria-labelledby]').count(), 2);
eq('the menu has no axe violations', await axeViolations(pl, '.player-sidenav-inner'), []);
await pl.context().close();

// ---- Storyline round trip -----------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), scened);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const read = async (p) => (await zip.file(p).async('string')).replace(/^﻿/, '');
const story = await read('story/story.xml');
const scenes = [...story.matchAll(/<scene g="([^"]+)"[^>]* name="([^"]*)"[^>]*><sldIdLst>(.*?)<\/sldIdLst>/g)].map((m) => [m[1], m[2], (m[3].match(/<sldId>/g) ?? []).length]);
eq('story.xml has both scenes with their slides', scenes.map((s) => [s[1], s[2]]), [['Basics', 2], ['Practice', 2]]);
check('the first scene keeps the id the story names as primary', story.includes(`pG="${scenes[0][0]}"`));
eq('the menu tree has a scene entry each', (story.match(/<tocSceneEntry /g) ?? []).length, 2);
eq('and every slide once', (story.match(/<tocSlideEntry /g) ?? []).length, 4);
const summary = await read('docProps/summary.xml');
eq('the summary lists the scenes too', [...summary.matchAll(/<scene name="([^"]*)"/g)].map((m) => m[1]), ['Basics', 'Practice', 'Question Bank 1']);
const slidesXml = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map(read))).join('');
const threeG = /<sld [^>]*g="([^"]+)"[^>]*name="Three"/.exec(slidesXml)?.[1] ?? /<sld [^>]*name="Three"[^>]*g="([^"]+)"/.exec(slidesXml)?.[1];
check('Go to scene is written as a jump to its first slide', !!threeG && slidesXml.includes(`jumpG="${threeG}"`), threeG);

await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Scenes.story', mimeType: 'application/octet-stream', buffer: readFileSync(file) });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
eq('scenes come back on import', await shape(), [['Basics', ['One', 'Two']], ['Practice', ['Three', 'Four']]]);

// Storyline's own Jump to scene (action jumpToScene, scene@jumpG) opens as Go to scene.
const oneFile = Object.keys(zip.files).find((n) => /^story\/slides\/slide\w*\.xml$/.test(n) && zip.files[n] && n);
let patched = false;
for (const n of Object.keys(zip.files).filter((x) => /^story\/slides\/slide\w*\.xml$/.test(x))) {
  const x = await read(n);
  if (!x.includes(`jumpG="${threeG}"`)) continue;
  zip.file(n, x.replace(/action="jumpToSlide" actSubType="spec"([\s\S]*?)<slide jumpG="[^"]+" showNav="false" \/><scene \/>/, `action="jumpToScene" actSubType="spec"$1<slide showNav="false" /><scene jumpG="${scenes[1][0]}" />`));
  patched = true;
}
check('the test file now uses Jump to scene', patched && !!oneFile);
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Scenes2.story', mimeType: 'application/octet-stream', buffer: await zip.generateAsync({ type: 'nodebuffer' }) });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
eq('Jump to scene opens as Go to scene Practice', await ed.evaluate(() => {
  const p = window.__forgeStore.getState().project;
  const a = p.slides[0].triggers.flatMap((t) => t.actions).find((x) => x.type === 'goToScene');
  return a ? p.scenes.find((sc) => sc.id === a.sceneId)?.name : null;
}), 'Practice');

// Storyline's "Jump to next scene" has no target: actSubType="next", an empty <scene />.
for (const n of Object.keys(zip.files).filter((x) => /^story\/slides\/slide\w*\.xml$/.test(x))) {
  const x = await read(n);
  if (x.includes('action="jumpToScene"')) zip.file(n, x.replace(/action="jumpToScene" actSubType="spec"([\s\S]*?)<scene jumpG="[^"]+" \/>/, 'action="jumpToScene" actSubType="next"$1<scene />'));
}
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Scenes3.story', mimeType: 'application/octet-stream', buffer: await zip.generateAsync({ type: 'nodebuffer' }) });
await ed.waitForSelector('.story-report');
const nextReport = await ed.locator('.story-report').innerText();
await ed.locator('.story-report .btn-accent').click();
eq('Jump to next scene, from the first scene, opens as Go to scene Practice', await ed.evaluate(() => {
  const p = window.__forgeStore.getState().project;
  const a = p.slides[0].triggers.flatMap((t) => t.actions).find((x) => x.type === 'goToScene');
  return a ? p.scenes.find((sc) => sc.id === a.sceneId)?.name : null;
}), 'Practice');
check('and the report does not call it missing', !/scene it jumps to was not found/.test(nextReport), nextReport.slice(0, 300));

await browser.close();
finish();
