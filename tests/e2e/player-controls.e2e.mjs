// Learner controls (volume, speed, full screen, Notes tab, swipe) and the
// course-wide seekbar drag setting, the per-slide player features (seekbar
// shown / hidden, swipe, menu, notes), in the player and through Save as Storyline and back.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, demoProject, playerPage, editorPage, axeViolations } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const project = await demoProject((p) => {
  Object.assign(p.player, { volume: true, speed: true, fullscreen: true, notes: true, swipe: true, seekbar: 'afterComplete' });
  p.slides.forEach((s, i) => { s.timeline = { duration: 20, autoAdvance: false }; s.notes = `Notes for slide ${i + 1}.`; s.nav = { ...(s.nav ?? {}), next: 'show' }; });
  p.slides[1].timeline = { duration: 2, autoAdvance: false };
  p.slides[1].nav = { ...p.slides[1].nav, gestures: false };
  p.slides[2].nav = { ...p.slides[2].nav, seek: 'hide', menu: false, notes: false };
});
const page = await playerPage(browser, project, { viewport: { width: 1300, height: 800 } });
const heading = () => page.locator('main.player-main').getAttribute('aria-label');
const seconds = async () => Number((await page.locator('.player-time').innerText()).split('s')[0]);

check('volume, speed and full screen controls show', await page.getByLabel('Volume').isVisible() && await page.getByLabel('Playback speed').isVisible() && await page.getByRole('button', { name: 'Full screen' }).isVisible());
await page.getByRole('button', { name: 'Notes' }).click();
check('the Notes tab shows this slide\'s notes', (await page.locator('.player-info-panel').innerText()).includes('Notes for slide 1.'));
await page.keyboard.press('Escape');

// The menu button and the Notes tab float above the slide, never on it.
{
  const st = await page.locator('.player-stage').boundingBox();
  const overlaps = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    return b && b.x < st.x + st.width && b.x + b.width > st.x && b.y < st.y + st.height && b.y + b.height > st.y;
  };
  eq('the menu button and info tabs do not cover the slide', [await overlaps('.player-hamburger'), await overlaps('.player-info-tabs')], [false, false]);
}

// Speed: two seconds of wall time at 2x moves the clock about four seconds.
await page.locator('.player-play').click(); await page.waitForTimeout(150);
if (!(await page.locator('.player-play[aria-label="Pause"]').count())) { await page.locator('.player-play').click(); }
await page.getByLabel('Playback speed').selectOption('2');
const t0 = await seconds(); await page.waitForTimeout(2000); const t1 = await seconds();
check('at 2x the timeline runs about twice as fast', t1 - t0 > 3.2 && t1 - t0 < 4.8, `moved ${(t1 - t0).toFixed(2)}s`);
await page.getByLabel('Playback speed').selectOption('1');

// Volume slider and mute.
await page.getByLabel('Volume').fill('0.4');
await page.getByRole('button', { name: 'Mute' }).click();
check('mute shows as pressed', (await page.getByRole('button', { name: 'Unmute' }).getAttribute('aria-pressed')) === 'true');
await page.getByRole('button', { name: 'Unmute' }).click();

// Slide 1 has not played to the end, so its seekbar is locked.
check('the seekbar is locked before the slide has played', await page.getByLabel('Seek the slide timeline').isDisabled());
// Slide 2: a 2 second timeline unlocks the seekbar when it ends; swipe off.
await page.locator('[data-nav="next"]').click(); await page.waitForTimeout(300);
if (!(await page.locator('.player-play[aria-label="Pause"]').count())) { await page.locator('.player-play').click(); }
await page.waitForTimeout(2600);
check('the seekbar unlocks once the slide has played', await page.getByLabel('Seek the slide timeline').isEnabled());
const swipe = async (dx) => {
  const box = await page.locator('.player-stage-area').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.locator('.player-stage-area').dispatchEvent('pointerdown', { pointerType: 'touch', clientX: x, clientY: y, isPrimary: true });
  await page.locator('.player-stage-area').dispatchEvent('pointerup', { pointerType: 'touch', clientX: x + dx, clientY: y, isPrimary: true });
  await page.waitForTimeout(500);
};
const onTwo = await heading();
await swipe(-200);
eq('swipe is off on this slide', await heading(), onTwo);
await page.locator('[data-nav="next"]').click(); await page.waitForTimeout(500);

// Slide 3: no seekbar, no menu button, no notes tab.
eq('a hidden seekbar is gone', await page.getByLabel('Seek the slide timeline').count(), 0);
eq('the menu button is hidden on this slide', await page.locator('.player-hamburger').count(), 0);
eq('the Notes tab is hidden on this slide', await page.getByRole('button', { name: 'Notes' }).count(), 0);
check('the play button stays', await page.locator('.player-play').isVisible());
const onThree = await heading();
await swipe(260);
check('swipe right goes back', (await heading()) !== onThree && (await heading()) === onTwo, await heading());
await page.locator('[data-nav="next"]').click(); await page.waitForTimeout(500);
await page.locator('[data-nav="next"]').click(); await page.waitForTimeout(500);
const onFour = await heading();
await swipe(-260);
check('swipe left goes to the next slide', (await heading()) !== onFour, await heading());
eq('no axe violations in the player bar', (await axeViolations(page, '.player-chrome-bar')).map((v) => v.id ?? v), []);
await page.context().close();

// Save as Storyline and open it again: the per-slide settings come back.
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const path = await download.path();
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(path));
const xml = (await Promise.all(Object.keys(zip.files).filter((f) => /^story\/slides\/slide\w*\.xml$/.test(f)).map((f) => zip.file(f).async('string')))).join('');
check('a hidden seekbar is written as seek="false"', /<navData [^>]*menu="false"[^>]*notes="false"[^>]*seek="false"/.test(xml));
check('swipe off is written on both gestures', /<navData [^>]*prevGesture="false"[^>]*nextGesture="false"/.test(xml));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Player.story', mimeType: 'application/octet-stream', buffer: readFileSync(path) });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project);
const navOf = (name) => back.slides.find((s) => s.name === name)?.nav ?? {};
const names = project.slides.map((s) => s.name);
eq('slide 1 keeps its seekbar', navOf(names[0]).seek, undefined);
eq('slide 2 swipe off comes back', navOf(names[1]).gestures, false);
eq('slide 3 hidden seekbar, menu and notes come back', [navOf(names[2]).seek, navOf(names[2]).menu, navOf(names[2]).notes], ['hide', false, false]);

await browser.close();
finish();
