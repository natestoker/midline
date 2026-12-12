// Hiding the layers panel leaves a labelled Layers bar that brings it back.
// Before, the only way back was an unlabelled icon in the Slides header.
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.addLayer(s.project.slides[0].id); });
await ed.waitForTimeout(200);
await ed.getByRole('button', { name: 'Hide the layers panel' }).click();
const bar = ed.getByRole('button', { name: 'Show the layers panel' });
check('a Layers bar stays after hiding the panel', (await bar.count()) === 1 && /Layers/.test(await bar.textContent()), await bar.textContent().catch(() => ''));
eq('the layer list is gone', await ed.locator('.layers-list').count(), 0);
await bar.click();
eq('the bar brings the layer list back', await ed.locator('.layers-list').count(), 1);
await ed.reload(); await ed.waitForSelector('.slides-list');
eq('it stays shown after a reload', await ed.evaluate(() => localStorage.getItem('elearnforge.layersCollapsed')), '0');
await browser.close();
finish();
