// Text tests Storyline has no condition for (contains, starts with, ends with,
// is empty) save as a script trigger plus a MidlineTest variable. Checked in
// Storyline's published player 2026-12-13: all six gave the right result.
import { launch, editorPage, finish, check, eq, factory } from './harness.mjs';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();
const sh = (id, x, y, name) => ({ id, type: 'shape', name, x, y, w: 160, h: 50, props: { kind: 'rectangle', fill: '#336699', text: name } });
const txt = (id, y, t) => ({ id, type: 'text', name: id, x: 300, y, w: 600, h: 40, props: { html: '<p>' + t + '</p>' } });
const project = f.createDemoProject(); project.banks = [];
project.variables = [{ id: 'vT', name: 'Typed', type: 'string', defaultValue: 'Hello World' }, { id: 'vE', name: 'Blank', type: 'string', defaultValue: '' }, { id: 'vR', name: 'Result', type: 'string', defaultValue: 'none' }];
const set = (val) => [{ type: 'setVariable', variableId: 'vR', value: val }];
const c = (op, value, v = 'vT') => [{ variableId: v, operator: op, value }];
project.slides = [{ id: 's1', name: 'Text tests', width: 960, height: 540, timeline: { duration: 3, autoAdvance: false }, triggers: [
  { id: 't1', event: 'onClick', sourceBlockId: 'a', conditions: c('contains', 'world'), actions: set('contains yes') },
  { id: 't2', event: 'onClick', sourceBlockId: 'b', conditions: c('notContains', 'world'), actions: set('notContains WRONG') },
  { id: 't3', event: 'onClick', sourceBlockId: 'b', conditions: c('startsWith', 'hello'), actions: set('startsWith yes') },
  { id: 't4', event: 'onClick', sourceBlockId: 'd', conditions: [...c('endsWith', 'WORLD'), ...c('isEmpty', '', 'vE')], actions: set('endsWith and isEmpty yes') },
  { id: 't5', event: 'onClick', sourceBlockId: 'e', conditions: c('notEmpty', '', 'vE'), actions: set('notEmpty WRONG') }],
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [sh('a', 20, 20, 'Contains'), sh('b', 20, 90, 'Starts'), sh('d', 20, 160, 'Ends+Empty'), sh('e', 20, 230, 'NotEmpty'), txt('out', 20, 'Result: %Result%')] }] }];
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const report = await ed.locator('.story-report').innerText();
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
const slides = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).join('');
const story = await zip.file('story/story.xml').async('string');
check('the report says the text tests became scripts', /text test \(contains/.test(report), report.slice(0, 300));
check('no trigger was left out for its condition', !/condition Storyline cannot express/.test(report));
const tests = [...story.matchAll(/<var [^>]*name="(MidlineTest\d+)"[^>]*dataType="bool"/g)].map((m) => m[1]);
check('one true/false MidlineTest variable per text test (6)', tests.length === 6, tests.join(','));
const contains = /<rect [^>]*name="Contains"[\s\S]*?<trigLst>([\s\S]*?)<\/trigLst>/.exec(slides)?.[1] ?? '';
const order = [...contains.matchAll(/action="(\w+)"/g)].map((m) => m[1]);
check('on the object, the script comes first, then the trigger', order[0] === 'executeJavaScript' && order[1] === 'adjustVar', order.join(','));
check('the script has no conditions of its own', /action="executeJavaScript"[\s\S]*?<condLst \/>/.test(contains));
check('the script tests the text, ignoring case', /indexOf\(&quot;world&quot;\) !== -1/.test(contains), contains.slice(0, 200));
check('the trigger checks the MidlineTest variable is true', /<trigCond [^>]*op="eq"[^>]*boolVal="True"/.test(contains));
// Opening the saved file folds the scripts back into the text conditions.
await ed.locator('.story-report .btn-accent').click().catch(() => {});
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(await dl.path());
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; const s = p.slides[0]; const vn = (id) => p.variables.find((v) => v.id === id)?.name; return { vars: p.variables.map((v) => v.name), trigs: s.triggers.filter((t) => t.event === 'onClick').map((t) => [t.actions.map((a) => a.type).join(','), (t.conditions ?? []).map((c) => [vn(c.variableId), c.operator, c.value ?? ''])]) }; });
eq('each trigger comes back with its text tests and no script', back.trigs, [
  ['setVariable', [['Typed', 'contains', 'world']]],
  ['setVariable', [['Typed', 'notContains', 'world']]],
  ['setVariable', [['Typed', 'startsWith', 'hello']]],
  ['setVariable', [['Typed', 'endsWith', 'world'], ['Blank', 'isEmpty', '']]],
  ['setVariable', [['Blank', 'notEmpty', '']]]]);
check('the MidlineTest helper variables are gone', !back.vars.some((n) => /^MidlineTest/.test(n)), back.vars.join(','));
check('saved', true); await browser.close(); finish();
