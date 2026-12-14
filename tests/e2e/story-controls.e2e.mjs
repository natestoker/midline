// Check boxes and radio buttons round trip with Storyline. A Midline button
// drawn as a check box or radio button is saved as Storyline's own control
// (from a Storyline-made one), with its label, and radios with the same
// button set share Storyline's grpId. Opening the file brings them back as
// the same controls.
import { launch, editorPage, finish, check, eq } from './harness.mjs';
import { readFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');
const KEEP = process.env.KEEP_STORY;
const browser = await launch();
const ctl = (id, name, label, control, y, set) => ({ id, type: 'button', name, x: 120, y, w: 320, h: 40, ...(set ? { buttonSet: set } : {}), props: { label, variant: 'outline', fontSize: 20, control, textColor: '#1c211d' } });
const project = {
  id: 'ctl', title: 'Controls', variables: [{ id: 'v1', name: 'Agreed', type: 'boolean', defaultValue: false }],
  completion: { mode: 'allSlides' },
  player: { next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, menu: { show: false } },
  slides: [{ id: 's1', name: 'Choose', width: 960, height: 540, layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
    ctl('cb', 'Agree box', 'I agree & accept', 'checkbox', 100),
    ctl('r1', 'Yes radio', 'Yes', 'radio', 200, 'Answer'),
    ctl('r2', 'No radio', 'No', 'radio', 260, 'Answer'),
    { id: 't', type: 'text', name: 'Readout', x: 520, y: 100, w: 300, h: 40, props: { html: '<p>Agreed: %Agreed%</p>', fontSize: 20, align: 'left', color: '#1c211d' } }
  ] }], triggers: [{ id: 'tr', event: 'onClick', sourceBlockId: 'cb', conditions: [], actions: [{ type: 'setVariable', variableId: 'v1', value: true }] }] }]
};

const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const report = await ed.locator('.story-report').innerText();
check('no "saved as buttons" note', !/saved as buttons/.test(report), report);
if (KEEP) copyFileSync(await dl.path(), KEEP);
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
const slide = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).find((x) => x.includes('Agree box'));
check('the check box is a Storyline check box', /<checkBox g="[^"]+"[^>]*typeName="Agree box"/.test(slide));
eq('the radios are Storyline radio buttons in one set', [...slide.matchAll(/<radio g="[^"]+"[^>]*typeName="(Yes|No) radio"[^>]*grpId="([^"]+)"/g)].map((m) => [m[1], m[2]]), [['Yes', 'Answer'], ['No', 'Answer']]);
check('each control has five states', (slide.match(/<checkShapeState /g) ?? []).length === 5 && (slide.match(/<radioShapeState /g) ?? []).length === 10);
check('the label is the plain text', slide.includes('<plain>I agree &amp; accept</plain>') && slide.includes('<plain>Yes</plain>'));
check('the label is in the text, escaped for both levels', slide.includes('Span Text=&quot;I agree &amp;amp; accept&quot;') || slide.includes('Span Text="I agree &amp;amp; accept"'));
check('the label takes the block\'s size and color', /FontSize="20"[^&]*?ForegroundColor="#1C211D"/.test(slide.replace(/&quot;/g, '"')));
check('no placeholders are left', !slide.includes('@@'));
check('the click trigger is on the check box', /<checkBox g="[^"]+"[^>]*typeName="Agree box"[\s\S]*?<trigLst><trig [\s\S]*?event="OnClick"/.test(slide));

await ed.locator('.story-report .btn-accent').click();
await ed.waitForSelector('.story-report', { state: 'detached' });
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(await dl.path());
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project);
const bs = back.slides[0].layers[0].blocks.filter((b) => b.type === 'button');
eq('they come back as the same controls', bs.map((b) => [b.props.control, b.props.label, b.buttonSet ?? '']), [['checkbox', 'I agree & accept', ''], ['radio', 'Yes', 'Answer'], ['radio', 'No', 'Answer']]);
check('the click trigger comes back', back.slides[0].triggers.some((t) => t.event === 'onClick' && t.sourceBlockId === bs[0].id));
await browser.close(); finish();
