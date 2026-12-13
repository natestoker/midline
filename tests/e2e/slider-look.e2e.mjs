// Slider looks in the player: Normal, Hover (as CSS variables the hover rule
// uses) and Disabled. A disabled slider can't be moved, as in Storyline.
import { launch, playerPage, finish, check, eq } from './harness.mjs';

// A 1 x 1 red PNG.
const PIX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const look = { thumb: '#3DFF8A', thumbLine: '#020B06', thumbLineWidth: 12, track: 'transparent', hover: { thumb: '#A0FFC8' }, disabled: { thumb: '#888888' } };
const slider = (id, more = {}) => ({ id, type: 'slider', name: id, x: 60, y: 60, w: 400, h: 60, props: { label: '', min: 0, max: 10, step: 1, defaultValue: 5, showValue: false, bare: true, look }, ...more });
const project = {
  id: 'p', title: 'Sliders', variables: [],
  slides: [{ id: 's1', name: 'One', width: 960, height: 540, triggers: [], layers: [{ id: 'b', name: 'Base layer', visibleByDefault: true, blocks: [
    slider('Live'), slider('Off', { y: 200, initialState: 'disabled' }),
    slider('Pic', { y: 320, props: { min: 0, max: 10, step: 1, defaultValue: 5, showValue: false, bare: true, look: { thumb: '#ffffff', thumbImage: PIX, trackImage: PIX } } })
  ] }] }]
};
const browser = await launch();
const page = await playerPage(browser, project);
const info = await page.evaluate(() => ['Live', 'Off'].map((n) => {
  const i = document.querySelector(`input[aria-label="${n}"]`);
  const st = i ? getComputedStyle(i) : null;
  return i && [i.disabled, st.getPropertyValue('--thumb').trim(), st.getPropertyValue('--thumb-hover').trim()];
}));
eq('a live slider has its thumb color and its hover color', info[0], [false, '#3DFF8A', '#A0FFC8']);
eq('a slider starting Disabled is disabled, in its Disabled color, with no hover change', info[1], [true, '#888888', '#888888']);
const pic = await page.evaluate(() => getComputedStyle(document.querySelector('input[aria-label="Pic"]')).getPropertyValue('--thumb-img'));
check('a thumb picture is drawn on the thumb', pic.includes('data:image/png;base64,iVBOR'), pic.slice(0, 60));
const trackPic = await page.evaluate(() => getComputedStyle(document.querySelector('input[aria-label="Pic"]')).getPropertyValue('--track-img'));
check('a track picture is drawn on the track', trackPic.includes('data:image/png;base64,iVBOR'), trackPic.slice(0, 60));
const off = page.locator('input[aria-label="Off"]');
await off.focus().catch(() => {});
await page.keyboard.press('ArrowRight');
check('a disabled slider does not move', (await off.inputValue()) === '5', await off.inputValue());
const live = page.locator('input[aria-label="Live"]');
await live.focus();
await page.keyboard.press('ArrowRight');
check('a live slider moves', (await live.inputValue()) === '6', await live.inputValue());
await browser.close();
finish();
