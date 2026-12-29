// Widgets with no color of their own can be read on a dark slide, on a white
// one, and on a panel that is unlike its slide: in the player and the editor.
import { check, demoProject, editorPage, eq, factory, finish, launch, playerPage } from './harness.mjs';

const KINDS = ['tabs', 'accordion', 'dragDrop', 'sequence', 'fillBlank', 'likert', 'slider', 'checklist', 'progress', 'ring', 'timer', 'matching', 'statement'];
const { createBlock } = await factory();
// Each on its own; `card` puts a filled shape under every one.
const project = (color, card) => demoProject((p) => {
  const s = p.slides[0];
  Object.assign(s, { width: 1960, height: 1110, background: { type: 'color', color }, triggers: [] });
  delete s.timeline; delete s.masterId;
  s.layers = [s.layers[0]];
  s.layers[0].blocks = KINDS.flatMap((k, i) => {
    const at = { x: 20 + (i % 5) * 385, y: 20 + Math.floor(i / 5) * 360, w: 365, h: 340 };
    const b = { ...createBlock({ accordion: 'tabs', ring: 'progress' }[k] ?? k, 0, 0), ...at, id: `k_${k}` };
    if (k === 'accordion') b.props.layout = 'accordion';
    if (k === 'ring') b.props.shape = 'ring';
    const under = { ...createBlock('shape', 0, 0), ...at, id: `u_${k}` };
    Object.assign(under.props, { fill: card, kind: 'rectangle' });
    return card ? [under, b] : [b];
  });
});

// Words under 4.5 to 1 against the nearest background, or the panel's color.
const faint = (page, scope, ground) => page.evaluate(({ scope, ground, kinds }) => {
  const rgba = (c) => { const v = /rgba?\(([^)]+)\)/.exec(c)?.[1].split(/[ ,/]+/).map(Number); return v && [v[0], v[1], v[2], v[3] ?? 1]; };
  const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const g = [1, 3, 5].map((i) => parseInt(ground.slice(i, i + 2), 16)).concat(1);
  const bad = [];
  let seen = 0;
  for (const k of kinds) {
    const el = document.querySelector(`${scope} [data-block-id="k_${k}"]`);
    if (!el) { bad.push(`${k}: not drawn`); continue; }
    const walk = document.createTreeWalker(el, 4);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement;
      if (!n.textContent.trim() || !e.offsetWidth || e.closest(':disabled, .sr-only')) continue;
      seen++;
      const chain = [];
      let x = e;
      for (; x !== el; x = x.parentElement) { const c = rgba(getComputedStyle(x).backgroundColor); if (c?.[3]) { chain.push(c); if (c[3] === 1) break; } }
      let base = x === el ? g : chain.pop();
      while (chain.length) base = over(chain.pop(), base);
      const [a, b] = [lum(over(rgba(getComputedStyle(e).color), base)), lum(base)].sort((m, n) => n - m);
      if ((a + 0.05) / (b + 0.05) < 4.5) bad.push(`${k}: "${n.textContent.trim().slice(0, 20)}" ${((a + 0.05) / (b + 0.05)).toFixed(1)}`);
    }
  }
  return seen > 30 ? bad : [`only ${seen} words found`];
}, { scope, ground, kinds: KINDS });

const browser = await launch();
for (const [name, color, card] of [['dark slide', '#123c73', null], ['white slide', '#ffffff', null], ['white panels on a dark slide', '#130f26', '#ffffff'], ['dark panels on a white slide', '#ffffff', '#123c73']]) {
  const p = await project(color, card);
  const page = await playerPage(browser, p);
  await page.waitForSelector('[data-block-id="k_tabs"]');
  eq(`${name}: the player`, await faint(page, '.player-stage', card ?? color), []);
  if (name === 'dark slide') {
    // Marked rows keep their own light card.
    const row = page.locator('[data-block-id="k_checklist"] .cl-row').first();
    await row.click();
    check('a ticked row stays readable', await row.evaluate((r) => getComputedStyle(r).backgroundColor === 'rgb(255, 255, 255)'));
    await page.locator('[data-block-id="k_sequence"] .seq-check').click();
    await page.waitForSelector('[data-block-id="k_sequence"] :is(.ok, .no)');
    eq('and so do steps marked right or wrong', (await faint(page, '.player-stage', color)).filter((x) => /^(seq|check)/.test(x)), []);
  }
  await page.context().close();
  const ed = await editorPage(browser);
  await ed.evaluate((q) => window.__forgeStore.getState().setProject(q), p);
  await ed.waitForSelector('.stage [data-block-id="k_tabs"]');
  eq(`${name}: the editor`, await faint(ed, '.stage', card ?? color), []);
  await ed.context().close();
}
await browser.close();
finish();
