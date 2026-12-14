// Groups round trip with Storyline. A Midline group of plain objects is
// saved as Storyline's own group (a <group> naming its children, which
// follow it with zOrder starting again at 0), carrying its button set, alt
// text and triggers; a grouped answer is the question's choice itself.
// Opening the file brings each group back as a Midline group. A question's
// own points (0 = not scored, as on a rating question) go both ways.
import { launch, editorPage, playerPage, finish, check, eq } from './harness.mjs';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const box = (id, name, x, y, fill) => ({ id, type: 'shape', name, x, y, w: 300, h: 60, props: { kind: 'rectangle', fill, stroke: '#1c211d', strokeWidth: 1 }, stateStyles: { selected: { fill: '#ffd400' } } });
const label = (id, t, x, y) => ({ id, type: 'text', name: t, x, y, w: 260, h: 40, props: { html: `<p>${t}</p>`, fontSize: 20, align: 'left', color: '#1c211d' } });
const group = (id, name, x, y, alt, kids) => ({ id, type: 'group', name, x, y, w: 300, h: 60, buttonSet: 'Pick One', accLabel: alt, props: { blocks: kids } });
const project = {
  id: 'grp', title: 'Groups', variables: [{ id: 'v1', name: 'Clicked', type: 'number', defaultValue: 0 }],
  completion: { mode: 'allSlides', autoScore: true, passingScore: 80 },
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, menu: { show: false } },
  slides: [
    { id: 's1', name: 'Planets', width: 960, height: 540, layers: [
      { id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
        label('q', 'Which planet is red?', 40, 30),
        group('gA', 'Answer A Group', 40, 120, 'Answer A: Mars', [box('bA', 'Answer A Button', 0, 0, '#ffffff'), label('tA', 'Mars', 20, 10)]),
        group('gB', 'Answer B Group', 40, 200, 'Answer B: Venus', [box('bB', 'Answer B Button', 0, 0, '#ffffff'), label('tB', 'Venus', 20, 10)]),
        label('count', 'Clicks: %Clicked%', 40, 300)] },
      { id: 'ok', name: 'Correct', visibleByDefault: false, blocks: [label('okt', 'Right', 500, 120)] },
      { id: 'no', name: 'Incorrect', visibleByDefault: false, blocks: [label('not', 'Wrong', 500, 120)] }],
      question: { kind: 'pickOne', choices: [{ blockId: 'gA', correct: true }, { blockId: 'gB' }], correctLayerId: 'ok', incorrectLayerId: 'no' },
      triggers: [{ id: 't1', event: 'onClick', sourceBlockId: 'gA', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v1', delta: 1 }] }] },
    { id: 's2', name: 'Rating', width: 960, height: 540, layers: [
      { id: 'b2', name: 'Base layer', visibleByDefault: true, blocks: [box('r1', 'Sure', 40, 100, '#ffffff'), box('r2', 'Unsure', 40, 200, '#ffffff')] },
      { id: 'thx', name: 'Thanks', visibleByDefault: false, blocks: [label('tht', 'Thanks', 500, 120)] }],
      question: { kind: 'pickOne', choices: [{ blockId: 'r1', correct: true }, { blockId: 'r2', correct: true }], correctLayerId: 'thx', incorrectLayerId: 'thx', points: 0 },
      triggers: [] },
    { id: 's3', name: 'Moving card', width: 960, height: 540, layers: [
      { id: 'b3', name: 'Base layer', visibleByDefault: true, blocks: [
        { ...group('gM', 'Card Group', 60, 200, '', [box('mBox', 'Card', 0, 0, '#9fd3ff'), label('mT', 'Moves as one', 20, 10)]), buttonSet: undefined, accLabel: undefined, motion: { preset: 'line', vector: { x: 500, y: 0 }, duration: 2, start: 0 } },
        box('again', 'Again', 60, 420, '#ffd43b')] }],
      // Playing the group's path again names the group's own path.
      triggers: [{ id: 'tAgain', event: 'onClick', sourceBlockId: 'again', conditions: [], actions: [{ type: 'playMotion', blockId: 'gM' }] }] }
  ]
};

// Midline's player: the group is the answer; the click trigger on it runs.
const pl = await playerPage(browser, project);
await pl.locator('[data-block-id="gA"]').click();
await pl.waitForTimeout(300);
check('the click trigger on the group runs', await pl.getByText('Clicks: 1').isVisible());
const yellow = await pl.locator('[data-child-id="bA"]').evaluate((el) => /ffd400|255, 212, 0/i.test(el.innerHTML));
check('a selected group shows its button\'s Selected look', yellow);
const plain = await pl.locator('[data-child-id="bB"]').evaluate((el) => /ffd400|255, 212, 0/i.test(el.innerHTML));
check('the other answer stays in its Normal look', !plain);

// Save as Storyline.
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const report = await ed.locator('.story-report').innerText();
check('no "grouped answer saved as its first object" note', !/grouped answer/.test(report));
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
const slides = await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')));
const one = slides.find((x) => x.includes('Which planet'));
const groups = [...one.matchAll(/<group [^>]*>[\s\S]*?<\/group>/g)].map((m) => m[0]);
eq('two Storyline groups on the slide', groups.length, 2);
const ga = groups.find((x) => x.includes('typeName="Answer A Group"'));
check('the group keeps its button set', /grpId="Pick One"/.test(ga));
check('the group keeps its alt text', ga.includes('<alt>Answer A: Mars</alt>'));
check('the click trigger is on the group', /<trig [^>]*>[\s\S]*event="OnClick"/.test(ga));
const kids = [...ga.match(/<childLst>([\s\S]*?)<\/childLst>/)[1].matchAll(/<g>([^<]+)<\/g>/g)].map((m) => m[1]);
eq('the group names its two objects', kids.length, 2);
const at = (g) => one.search(new RegExp(`<\\w+ g="${g}"`));
const zOf = (g) => one.match(new RegExp(`<\\w+ g="${g}"[^>]*?zOrder="(\\d+)"`))[1];
check('its objects follow it in order', one.indexOf(ga) < at(kids[0]) && at(kids[0]) < at(kids[1]));
eq('their zOrder starts again at 0', [zOf(kids[0]), zOf(kids[1])], ['0', '1']);
const gaG = ga.match(/<group g="([^"]+)"/)[1];
check('the grouped answer is the question\'s choice', new RegExp(`<intrFreeChoice [^>]*shpG="${gaG}"`).test(one));
const three = slides.find((x) => x.includes('typeName="Card Group"'));
const gm = three.match(/<group g="([^"]+)"/)[1];
const paths = [...three.matchAll(/<linePath [^>]*shapeG="([^"]+)"/g)].map((m) => m[1]);
eq('one motion path on the moving card, aimed at its group', paths, [gm]);
check('the path comes after the group\'s objects', three.search(/<linePath /) > three.indexOf('Moves as one'));
const pathG3 = /<linePath g="([^"]+)"/.exec(three)?.[1];
const groupG3 = /<group g="([^"]+)"[^>]*typeName="Card Group"/.exec(three)?.[1];
check('"play the path" on the group moves the group along its own path', !!pathG3 && !!groupG3 && three.includes(`moveG="${groupG3}" motionPathG="${pathG3}"`));
check('no note says a path was not saved', !/path that was not saved/.test(report), report);
const two = slides.find((x) => x.includes('typeName="Sure"'));
check('the rating question is worth 0 points', /corPts="0"/.test(two));
check('the graded question is worth the course\'s 10', /corPts="10"/.test(one));

// Open it again.
await ed.locator('.story-report .btn-accent').click();
await ed.waitForSelector('.story-report', { state: 'detached' });
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(await dl.path());
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project);
check('the opened file replaced the course', back.id !== 'grp' || back.slides[0].id !== 's1');
const s1 = back.slides[0];
const gs = s1.layers[0].blocks.filter((b) => b.type === 'group');
eq('the groups come back as groups', gs.map((g) => [g.name, g.buttonSet, g.accLabel, g.props.blocks.length]), [['Answer A Group', 'Pick One', 'Answer A: Mars', 2], ['Answer B Group', 'Pick One', 'Answer B: Venus', 2]]);
eq('the question\'s choices are the groups', s1.question?.choices.map((c) => gs.find((g) => g.id === c.blockId)?.name), ['Answer A Group', 'Answer B Group']);
check('the click trigger comes back on the group', s1.triggers.some((t) => t.event === 'onClick' && t.sourceBlockId === gs[0].id && t.actions.some((a) => a.type === 'adjustVariable')));
const s3 = back.slides[2].layers[0].blocks;
eq('the moving group comes back as one group with its path', s3.filter((b) => b.type === 'group').map((b) => [b.type, b.motion?.preset, Math.round(b.motion?.vector?.x ?? 0), b.type === 'group' ? b.props.blocks.filter((c) => c.motion).length : -1]), [['group', 'line', 500, 0]]);
eq('the rating question keeps its 0 points', back.slides[1].question?.points, 0);
check('the graded question uses the course points', back.slides[0].question?.points === undefined);
await browser.close(); finish();
