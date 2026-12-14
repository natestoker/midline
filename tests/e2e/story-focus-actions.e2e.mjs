// Set focus, close lightbox and reset object: Storyline's own actions.
// SetFocus (object in setFocusShapeGuid) and CloseWindow ("Close lightbox"
// in Storyline's English text) are the names in Storyline's program files;
// a reset becomes a change of state back to the object's starting state.
import { launch, editorPage, finish, check, eq, factory } from './harness.mjs';
import { readFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();
const sh = (id, x, y, name, extra = {}) => ({ id, type: 'shape', name, x, y, w: 160, h: 50, props: { kind: 'rectangle', fill: '#336699', text: name }, ...extra });
const project = f.createDemoProject(); project.banks = [];
project.variables = [];
project.slides = [{ id: 's1', name: 'Actions', width: 960, height: 540, timeline: { duration: 3, autoAdvance: false }, triggers: [
  { id: 't1', event: 'onClick', sourceBlockId: 'bFocus', conditions: [], actions: [{ type: 'setFocus', blockId: 'target' }] },
  { id: 't2', event: 'onClick', sourceBlockId: 'bClose', conditions: [], actions: [{ type: 'closeLightbox' }] },
  { id: 't4', event: 'onClick', sourceBlockId: 'bScore', conditions: [], actions: [{ type: 'setScore', score: 85 }] },
  { id: 't5', event: 'onStateAll', watchBlockIds: ['bFocus', 'bClose'], watchState: 'selected', watchMode: 'any', conditions: [], actions: [{ type: 'setState', blockId: 'target', state: 'disabled' }] },
  { id: 't6', event: 'onStateAll', watchBlockIds: ['bFocus', 'bClose'], watchState: 'selected', watchMode: 'none', conditions: [], actions: [{ type: 'setState', blockId: 'target', state: 'normal' }] },
  { id: 't3', event: 'onClick', sourceBlockId: 'bReset', conditions: [], actions: [{ type: 'resetBlock', blockId: 'gated' }, { type: 'resetBlock', blockId: 'target' }] }],
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
    sh('bFocus', 20, 20, 'Focus it'), sh('bClose', 20, 90, 'Close it'), sh('bReset', 20, 160, 'Reset it'), sh('bScore', 20, 230, 'Score it'),
    sh('target', 300, 20, 'Target', { stateStyles: { disabled: { fill: '#999999' } } }),
    sh('gated', 300, 120, 'Gated', { initialState: 'disabled', stateStyles: { disabled: { opacity: 0.5 } } })] }] }];
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const report = await ed.locator('.story-report').innerText();
const path = await dl.path();
if (process.env.STORY_OUT) copyFileSync(path, process.env.STORY_OUT);
const zip = await JSZip.loadAsync(readFileSync(path));
const slides = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).join('');
check('nothing was left out or kept as a note', !/trigger was left out|has no Storyline action/.test(report), report.slice(0, 400));
const gOf = (name) => { const m = new RegExp(`<rect [^>]*name="${name}"[^>]*\\bg="([^"]+)"|<rect [^>]*\\bg="([^"]+)"[^>]*name="${name}"`).exec(slides); return m?.[1] ?? m?.[2]; };
const trigsOf = (name) => new RegExp(`<rect [^>]*name="${name}"[\\s\\S]*?<trigLst>([\\s\\S]*?)</trigLst>`).exec(slides)?.[1] ?? '';
const focus = trigsOf('Focus it');
check('set focus is Storyline\'s SetFocus on the target', /action="SetFocus"/.test(focus) && focus.includes(`setFocusShapeGuid="${gOf('Target')}"`), focus.slice(0, 400));
check('close lightbox is Storyline\'s CloseWindow', /action="CloseWindow"/.test(trigsOf('Close it')));
const reset = trigsOf('Reset it');
check('reset puts the gated object back to Disabled', reset.includes(`setStateG="${gOf('Gated')}" setStateName="Disabled"`), reset.slice(0, 500));
check('reset puts a plain object back to Normal', reset.includes(`setStateG="${gOf('Target')}" setStateName="Normal"`));
const gatedXml = new RegExp(`<rect [^>]*name="Gated"[\\s\\S]*?</stateLst>`).exec(slides)?.[0] ?? '';
const disabledState = /<state [^>]*name="Disabled"[\s\S]*?<\/state>/.exec(gatedXml)?.[0] ?? '';
check('a 50% faded Disabled look saves as a half see-through fill', /<solidFill><clr><srgbClr val="[0-9A-F]{6}" \/><alpha val="50000" \/>/.test(disabledState), disabledState.slice(0, 300));
const watchTrigs = [...slides.matchAll(/<trig [\s\S]*?<\/trig>/g)].map((m) => m[0]).filter((x) => /event="OnStateChange"/.test(x) && x.includes(`setStateG="${gOf('Target')}"`));
eq('"any" and "none" state triggers keep their choice next to a change of state', watchTrigs.map((x) => [/setStateName="(\w+)"/.exec(x)[1], /stateInclude="(\w+)"/.exec(x)[1]]).sort(), [['Disabled', 'any'], ['Normal', 'none']]);
const score = trigsOf('Score it');
check('set score is a script that calls SetScore(85, 100, 0)', /action="executeJavaScript"/.test(score) && score.includes('api.SetScore(85, 100, 0);'), score.slice(0, 600));
// Opening the saved file brings all three back.
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; const s = p.slides[0]; const all = s.layers.flatMap((l) => l.blocks); const nm = (id) => all.find((b) => b.id === id)?.name; return s.triggers.filter((t) => t.event === 'onClick').map((t) => [nm(t.sourceBlockId), t.actions.map((a) => a.type + (a.blockId ? ':' + nm(a.blockId) : '') + (a.state ? ':' + a.state : '') + (a.score != null ? ':' + a.score : '')).join(',')]).sort(); });
const backWatch = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].triggers.filter((t) => t.event === 'onStateAll').map((t) => t.watchMode ?? 'all').sort());
eq('"any" and "none" come back too', backWatch, ['any', 'none']);
// Storyline has no reset action: a reset is saved as a change of state to
// the object's starting state, one Storyline trigger per object, and comes
// back as those changes of state (the same thing when played).
eq('the actions come back', back, [['Close it', 'closeLightbox'], ['Focus it', 'setFocus:Target'], ['Reset it', 'setState:Gated:disabled'], ['Reset it', 'setState:Target:normal'], ['Score it', 'setScore:85']]);
await browser.close(); finish();
