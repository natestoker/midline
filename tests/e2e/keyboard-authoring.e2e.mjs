// Building a slide without the mouse, and the first minutes with a text box,
// a new slide and undo. Each check is a place where walking whole jobs in the
// editor fell short (0.2.235).
import { launch, editorPage, check, eq, finish, axeViolations } from './harness.mjs';
const browser = await launch();
const ed = await editorPage(browser, { width: 1440, height: 900 }, 'light');
const st = (f, a) => ed.evaluate(new Function('a', `const s = window.__forgeStore.getState(); const slide = s.project.slides.find((x) => x.id === s.selection.slideId); return (${f})`), a);
const key = async (k) => { await ed.keyboard.press(k); await ed.waitForTimeout(80); };
await ed.evaluate(() => { const s = window.__forgeStore.getState(); while (s.project.slides.length && window.__forgeStore.getState().project.slides.length > 3) s.deleteSlide(window.__forgeStore.getState().project.slides[3].id); });

// A new slide goes after the selected one and is on screen in the list.
await ed.locator('.slide-item').first().click();
await key('Control+m');
eq('Ctrl+M adds a slide after the selected one', await st('s.project.slides.findIndex((x) => x.id === s.selection.slideId)'), 1);
eq('and leaves the rest', await st('s.project.slides.length'), 4);

// Typing replaces the prompt in a new text box; Escape keeps the words.
await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
await ed.locator('.ribbon').getByRole('button', { name: 'Text', exact: true }).click();
await ed.waitForTimeout(150);
await ed.keyboard.type('Ladders');
const bar = await ed.locator('.rte-toolbar button').first().boundingBox();
check('the text toolbar is full size at any zoom', bar.height >= 24 && bar.height <= 28, JSON.stringify(bar));
check('and stays inside the canvas', await ed.evaluate(() => { const b = document.querySelector('.rte-toolbar').getBoundingClientRect(), a = document.querySelector('.canvas-area').getBoundingClientRect(); return b.left >= a.left && b.right <= a.right && b.top >= a.top; }));
await key('Escape');
eq('typing replaced the prompt, and Escape kept the words', await st('slide.layers[0].blocks[0].props.html'), 'Ladders');
check('Escape put the text box down but kept it selected', !(await ed.locator('.rte-toolbar').count()) && await st('!!s.selection.blockId'));
const mid = await st('({ x: slide.layers[0].blocks[0].x * 2 + slide.layers[0].blocks[0].w, y: slide.layers[0].blocks[0].y * 2 + slide.layers[0].blocks[0].h, w: slide.width, h: slide.height })');
eq('a new object lands in the middle of the slide', [mid.x, mid.y], [mid.w, mid.h]);

// Two of the same do not hide each other.
await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
await ed.locator('.ribbon').getByRole('button', { name: 'Button', exact: true }).click();
await ed.locator('.ribbon').getByRole('button', { name: 'Button', exact: true }).click();
check('a second button steps aside from the first', await st('Math.abs(slide.layers[0].blocks[1].y - slide.layers[0].blocks[2].y) >= slide.layers[0].blocks[1].h'));

// Objects by keyboard: Tab goes through them and then leaves the slide.
await key('Escape');
await ed.locator('.stage').focus();
const names = [];
for (let i = 0; i < 3; i++) { await key('Tab'); names.push(await st('slide.layers[0].blocks.findIndex((b) => b.id === s.selection.blockId)')); }
eq('Tab steps through the objects', names, [0, 1, 2]);
await key('ArrowRight');
check('arrow keys move the one it is on', await st('slide.layers[0].blocks[2].x % 24 !== slide.layers[0].blocks[1].x % 24'));
await key('Shift+Tab'); await key('Shift+Tab');
await key('Enter');
check('Enter types in a text box', await ed.locator('.text-block.editing').count() === 1);
await key('Escape');
await key('Tab'); await key('Tab'); await key('Tab');
check('Tab leaves the slide after the last object', await ed.evaluate(() => !document.activeElement.classList.contains('stage')));

// Select all, delete, one undo.
await ed.locator('.stage').focus();
await key('Control+a');
eq('Ctrl+A selects the layer', await st('[s.selection.blockId, ...(s.selection.blockIds ?? [])].filter(Boolean).length'), 3);
await key('Delete');
eq('Delete removes them all', await st('slide.layers[0].blocks.length'), 0);
await key('Control+z');
eq('and one undo brings them all back', await st('slide.layers[0].blocks.length'), 3);
await key('Control+y');
eq('Ctrl+Y does it again', await st('slide.layers[0].blocks.length'), 0);
await key('Control+z');

// Undo works while a checkbox has the focus.
await ed.locator('.ribbon-tab', { hasText: 'View' }).click();
const before = await st('s.past.length');
await ed.evaluate(() => { const c = document.createElement('input'); c.type = 'checkbox'; c.id = 'probe'; document.querySelector('.statusbar').append(c); c.focus(); });
await key('Control+z');
eq('undo works from a checkbox', await st('s.past.length'), before - 1);
await ed.evaluate(() => document.getElementById('probe').remove());

// The slide list by keyboard.
await ed.locator('.slide-item').first().click();
await key('ArrowDown');
eq('Down goes to the next slide', await st('s.project.slides.findIndex((x) => x.id === s.selection.slideId)'), 1);
await key('Alt+ArrowDown');
eq('Alt+Down moves it', await st('s.project.slides.findIndex((x) => x.id === s.selection.slideId)'), 2);
check('and focus stays on it', await ed.evaluate(() => document.activeElement.classList.contains('active')));
await key('PageUp');
eq('Page Up goes back one', await st('s.project.slides.findIndex((x) => x.id === s.selection.slideId)'), 1);

// Its right-click menu.
await ed.locator('.slide-item').first().click({ button: 'right' });
eq('right-click has a menu', await ed.locator('.slide-menu [role=menuitem]').count(), 10);
eq('the slide menu passes axe', await axeViolations(ed, '.slide-menu'), []);
await ed.getByRole('menuitem', { name: /^Duplicate/ }).click();
eq('Duplicate from the menu', await st('s.project.slides.length'), 5);
await key('Control+Enter');
await ed.waitForTimeout(500);
check('Ctrl+Enter previews', await ed.locator('.preview-overlay').count() === 1);
await key('Escape');
eq('the editor has no serious axe problem', (await axeViolations(ed)).filter((v) => /^(serious|critical)/.test(v)), []);

// Small window: Publish is reachable and the title readable.
await ed.setViewportSize({ width: 1024, height: 768 });
await ed.waitForTimeout(300);
const small = await ed.evaluate(() => ({ pub: [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.trim() === 'Publish').getBoundingClientRect().right, title: document.querySelector('.title-input').getBoundingClientRect().width }));
check('at 1024 wide Publish is on screen and the title shows', small.pub <= 1024 && small.title >= 78, JSON.stringify(small));

await browser.close();
finish();
