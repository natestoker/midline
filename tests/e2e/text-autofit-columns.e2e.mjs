// Text box options from Storyline: autofit (shrink text, or grow the box),
// columns, text direction and right-to-left, in the player, the editor and
// Save as Storyline.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const long = '<p>' + 'A sentence that runs on and on to fill the box. '.repeat(10) + '</p>';
const t = (id, x, y, w, h, props) => ({ id, type: 'text', name: id, x, y, w, h, props: { html: long, fontSize: 22, align: 'left', ...props } });
const project = {
  id: 'p', title: 'Text options', variables: [], completion: { mode: 'allSlides' },
  slides: [{ id: 's1', name: 'Text', width: 1280, height: 720, triggers: [], layers: [{ id: 'l1', name: 'Base layer', visibleByDefault: true, blocks: [
    t('shrink', 40, 40, 360, 160, { autofit: 'shrink' }),
    t('plain', 40, 240, 360, 160, {}),
    t('cols', 440, 40, 800, 200, { columns: 3, columnGap: 30, html: '<p>One two three four five six seven eight nine ten eleven twelve.</p>' }),
    t('side', 440, 280, 80, 300, { direction: 'rot90', html: '<p>Sideways</p>' }),
    t('down', 560, 280, 80, 300, { direction: 'rot270', html: '<p>Upwards</p>' }),
    t('stack', 680, 280, 60, 300, { direction: 'stacked', html: '<p>ABC</p>' }),
    t('rtl', 780, 280, 400, 80, { rtl: true, html: '<p>שלום world</p>' }),
    t('grow', 40, 440, 360, 40, { autofit: 'grow' })
  ] }] }]
};

// ---- the player ---------------------------------------------------------
{
  const page = await playerPage(browser, project);
  await page.waitForTimeout(600);
  const fit = await page.evaluate(() => {
    const o = document.querySelector('[data-block-id="shrink"] .text-block'), i = o.querySelector('.text-content');
    const p = document.querySelector('[data-block-id="plain"] .text-block');
    return { zoom: Number(i.style.zoom || 1), fits: o.scrollHeight <= o.clientHeight + 1, plainOver: p.scrollHeight > p.clientHeight + 1 };
  });
  check('Shrink text on overflow makes the words smaller', fit.zoom < 1 && fit.zoom > 0.2, String(fit.zoom));
  check('and then they fit the box', fit.fits);
  check('the same text with no autofit still spills over', fit.plainOver);
  const st = (id, sel, keys) => page.evaluate(([id, sel, keys]) => { const c = getComputedStyle(document.querySelector(`[data-block-id="${id}"] ${sel}`)); return Object.fromEntries(keys.map((k) => [k, c[k]])); }, [id, sel, keys]);
  eq('columns are set on the text', await st('cols', '.text-content', ['columnCount', 'columnGap']), { columnCount: '3', columnGap: '30px' });
  eq('Rotate 90 runs the text top to bottom', await st('side', '.text-block', ['writingMode', 'transform']), { writingMode: 'vertical-rl', transform: 'none' });
  const down = await st('down', '.text-block', ['writingMode', 'transform']);
  check('Rotate 270 is the same turned over', down.writingMode === 'vertical-rl' && /matrix\(-1/.test(down.transform), JSON.stringify(down));
  eq('Stacked keeps letters upright', await st('stack', '.text-block', ['writingMode', 'textOrientation']), { writingMode: 'vertical-rl', textOrientation: 'upright' });
  eq('right-to-left text', (await st('rtl', '.text-block', ['direction'])).direction, 'rtl');
  eq('the slide has no axe violations', await axeViolations(page, '.player-stage'), []);
  await page.context().close();
}

// ---- the editor: grow, the options, and Save as Storyline ------------------
const ed = await editorPage(browser, { width: 1600, height: 1000 });
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', blockId: 'grow' }); }, project);
await ed.waitForTimeout(800);
const h = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.id === 'grow').h);
check('Resize box to fit text makes the box taller in the editor', h > 120, String(h));
eq('the options show for a text box', await ed.getByLabel('Autofit').inputValue(), 'grow');
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's1', blockId: 'plain' }));
await ed.waitForTimeout(200);
await ed.getByLabel('Text direction').selectOption('rot90');
await ed.getByLabel('Right-to-left text (Arabic, Hebrew)').check();
eq('the choices are saved on the block', await ed.evaluate(() => { const p = window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.id === 'plain').props; return [p.direction, p.rtl]; }), ['rot90', true]);
eq('the inspector has no axe violations', await axeViolations(ed, '.inspect-panel, .properties, aside'), []);

await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const path = await dl.path();
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').innerText();
check('the report names stacked text, shrink and columns', /stacked text/.test(report) && /shrink on overflow/.test(report) && /columns/.test(report), report);
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(path));
const xml = await zip.file('story/slides/slide.xml').async('string');
const box = (name) => new RegExp(`<textBox [^>]*name="${name}"[^>]*>`).exec(xml)?.[0] ?? '';
check('Rotate 90 is written as textDir', /textDir="rot90"/.test(box('side')), box('side'));
check('Rotate 270 is written as textDir', /textDir="rot270"/.test(box('down')), box('down'));
check('right-to-left is written', /rtl="true"/.test(box('rtl')), box('rtl'));
check('a growing box is written as autofit resize', /autoFit="resize"/.test(box('grow')), box('grow'));
check('a shrinking box is a fixed box', /autoFit="none"/.test(box('shrink')), box('shrink'));

await browser.close();
finish();
