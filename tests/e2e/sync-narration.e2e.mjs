// Sync to narration: objects start when the narration first says their
// words, worked out from the slide's captions.
import { axeViolations, check, eq, finish, launch, editorPage, playerPage, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const VTT = `WEBVTT

00:00.000 --> 00:04.000
Welcome to forklift safety. Before every shift,

00:04.000 --> 00:08.000
check the brakes and test the horn.

00:08.000 --> 00:14.000
Then look at the tires. Worn tires are the most common cause of tipping.
`;
const text = (id, name, html, y, extra = {}) => ({ ...f.createBlock('text', 60, y), id, name, w: 600, h: 50, props: { ...f.createBlock('text', 0, 0).props, html }, ...extra });
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.slides = [
    { id: 's1', name: 'Checks', width: 960, height: 540, triggers: [], timeline: { duration: 14, autoAdvance: false, captionsVtt: VTT },
      layers: [{ id: 's1_base', name: 'Base layer', visibleByDefault: true, blocks: [
        text('title', 'Title', '<p><strong>Forklift safety</strong></p>', 40),
        text('brakes', 'Brakes line', '<p>Check the brakes</p>', 120),
        text('tires', 'Tires line', '<p>Look at the tires</p>', 200, { timing: { start: 2, animIn: { type: 'zoom', duration: 0.4, ease: 'power2.out' } } }),
        text('lunch', 'Lunch line', '<p>Lunch menu</p>', 280)
      ] }] },
    { id: 's2', name: 'Silent', width: 960, height: 540, triggers: [], timeline: { duration: 5, autoAdvance: false }, layers: [{ id: 's2_base', name: 'Base layer', visibleByDefault: true, blocks: [text('t2', 'Only', '<p>Check the brakes</p>', 40)] }] }
  ];
  return p;
};

const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1' }); }, make());
await ed.waitForTimeout(300);
const timing = (id) => ed.evaluate((x) => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.id === x).timing ?? null, id);
const past = () => ed.evaluate(() => window.__forgeStore.getState().past.length);
const dialog = ed.getByRole('dialog');

const btn = ed.locator('.tl-sync');
check('the timeline has a Sync button', await btn.isVisible());
await btn.click();
await dialog.locator('.sync-table').waitFor();
const cells = async () => dialog.locator('.sync-table tbody tr').evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('th, td')].slice(1, 4).map((c) => c.textContent)));
const rows = await cells();
eq('each matched object is listed with where it starts now', rows.map((r) => [r[0], r[1]]), [['Title', '0.0 s'], ['Brakes line', '0.0 s'], ['Tires line', '2.0 s']]);
check('the title stays at the start, and the others move to where their words are said', rows[0][2] === 'No change' && parseFloat(rows[1][2]) >= 3.5 && parseFloat(rows[1][2]) < 5.5 && parseFloat(rows[2][2]) >= 8 && parseFloat(rows[2][2]) < 10, JSON.stringify(rows));
check('each row shows the narration it matched', (await dialog.locator('.sync-heard').nth(1).innerText()) === 'check the brakes and test the horn.');
check('objects the narration never names are listed apart, with the reason', (await dialog.locator('.sync-missed').innerText()).includes('1 object was left alone') && await dialog.locator('.sync-missed li').evaluate((n) => n.textContent) === 'Lunch line: The narration never says its words.');
eq('the dialog passes axe', await axeViolations(ed, '[role="dialog"]'), []);
check('nothing has moved yet', (await timing('brakes')) === null && (await past()) === 0);
await dialog.getByLabel('Move Tires line').uncheck();
check('the button counts what will move', await dialog.getByRole('button', { name: 'Move 1 object' }).isVisible());
await dialog.getByLabel('Move Tires line').check();
await dialog.getByRole('button', { name: 'Move 2 objects' }).click();
await ed.waitForTimeout(300);
const b = await timing('brakes'), t = await timing('tires');
eq('the objects start with their words; one with no entrance fades in, one that had an entrance keeps it', [b.start === parseFloat(rows[1][2]), b.animIn, t.start === parseFloat(rows[2][2]), t.animIn.type], [true, { type: 'fade', duration: 0.5, ease: 'power2.out' }, true, 'zoom']);
eq('the title and the unmatched object are untouched', [await timing('title'), await timing('lunch')], [null, null]);
eq('as one undo step', await past(), 1);

// Run it again: everything is already in place.
await btn.click();
await dialog.locator('.sync-table').waitFor();
check('a second run has nothing to move', (await dialog.locator('.ai-status').innerText()).startsWith('Nothing to move.') && await dialog.getByRole('button', { name: 'Move 0 objects' }).isDisabled());
await dialog.getByRole('button', { name: 'Cancel' }).click();
const built = await ed.evaluate(() => window.__forgeStore.getState().project);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(200);
eq('Undo puts both back', [await timing('brakes'), (await timing('tires')).start], [null, 2]);

// A slide with no captions says what is needed.
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's2' }));
await ed.waitForTimeout(200);
await ed.keyboard.press('Control+k');
await ed.keyboard.type('Sync to narration');
await ed.waitForTimeout(200);
await ed.keyboard.press('Enter');
await dialog.waitFor();
check('with no captions it says to add them first', (await dialog.innerText()).includes('This slide has no captions'));
eq('that message passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await ed.context().close();

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, built);
const seen = (id) => pl.locator(`[data-block-id="${id}"]`).evaluate((n) => { const cs = getComputedStyle(n); return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.5; }).catch(() => false);
const pause = pl.getByRole('button', { name: 'Pause' });
if (await pause.count()) await pause.click();
const seek = (v) => pl.locator('.player-seek').evaluate((n, val) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(n, String(val)); n.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const max = Number(await pl.locator('.player-seek').getAttribute('max'));
await seek(max * (1 / 14));
await pl.waitForTimeout(400);
eq('one second in, the title shows and the later lines do not', [await seen('title'), await seen('brakes'), await seen('tires')], [true, false, false]);
await seek(max * (6.5 / 14));
await pl.waitForTimeout(700);
eq('once the brakes are spoken of, their line is there', [await seen('brakes'), await seen('tires')], [true, false]);
await seek(max * (12 / 14));
await pl.waitForTimeout(700);
eq('and the tires line follows its words', await seen('tires'), true);
await pl.context().close();

// ---- light theme ----------------------------------------------------------------
const light = await editorPage(browser, undefined, 'light');
await light.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1' }); }, make());
await light.waitForTimeout(300);
await light.locator('.tl-sync').click();
await light.locator('.sync-table').waitFor();
eq('light: the dialog passes axe', await axeViolations(light, '[role="dialog"]'), []);
await light.context().close();

await finish(browser);
