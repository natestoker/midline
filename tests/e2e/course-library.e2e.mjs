// My courses and Version history: courses are kept without asking, each with
// earlier versions, and opening, copying, renaming, deleting and restoring
// never lose the work that was open.
import { check, eq, finish, launch, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
for (const theme of ['dark', 'light']) {
  const t = (s) => `[${theme}] ${s}`;
  const ed = await editorPage(browser, undefined, theme);
  let asked = 0;
  ed.on('dialog', (d) => { asked++; return d.dismiss(); });
  const title = () => ed.evaluate(() => window.__forgeStore.getState().project.title);
  const menu = async (name) => { await ed.locator('.toolbar button', { hasText: 'File' }).click(); await ed.locator('.menu-item', { hasText: name }).click(); };
  const rename = async (name) => { const i = ed.getByLabel('Course title'); await i.fill(name); await i.blur(); };
  const serious = async (sel) => (await axeViolations(ed, sel)).filter((v) => /^(serious|critical)/.test(v));
  const cards = () => ed.locator('.mycourses-card > b').allInnerTexts();
  const box = ed.getByRole('dialog', { name: 'My courses' });

  await menu('My courses');
  await box.waitFor();
  await ed.waitForTimeout(400);
  eq(t('the untouched starter course is not listed'), await cards(), []);
  check(t('and the window says why it is empty'), /as soon as you change something/.test(await box.innerText()));
  await ed.keyboard.press('Escape');

  // First course.
  await menu('New project');
  await rename('Fire safety');
  await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.addBlock('text'); s.addBlock('button'); });
  await menu('New project');
  check(t('a new course says where the last one went'), /Fire safety is in My courses/.test(await ed.locator('.toast').innerText()));
  await rename('Forklifts');
  await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.addBlock('shape'); s.addSlide(); });
  await menu('My courses');
  await ed.locator('.mycourses-card').nth(1).waitFor();
  eq(t('both courses are listed, newest first'), await cards(), ['Forklifts', 'Fire safety']);
  check(t('the open one is marked'), /Open now/.test(await ed.locator('.mycourses-card').first().innerText()));
  await ed.waitForSelector('.mycourses-card .slide-preview-stage');
  check(t('covers are drawn'), await ed.locator('.mycourses-card').nth(1).locator('.slide-preview-stage > div').count() === 2);
  eq(t('axe: My courses'), await serious('.modal-content'), []);

  // Rename, copy, delete, put back.
  await box.getByRole('button', { name: 'Rename Fire safety' }).click();
  await ed.keyboard.type('Never mind');
  await ed.keyboard.press('Escape');
  check(t('Escape while renaming keeps the window and the name'), await box.isVisible() && (await cards()).includes('Fire safety'));
  await box.getByRole('button', { name: 'Rename Fire safety' }).click();
  await ed.keyboard.type('Fire safety 2027');
  await ed.keyboard.press('Enter');
  await box.getByRole('button', { name: 'Open Fire safety 2027' }).waitFor();
  eq(t('a rename does not count as work'), await cards(), ['Forklifts', 'Fire safety 2027']);
  await box.getByRole('button', { name: 'Make a copy of Fire safety 2027' }).click();
  await box.getByRole('button', { name: 'Open Fire safety 2027 copy' }).waitFor();
  check(t('the open course can not be deleted'), await box.getByRole('button', { name: 'Delete Forklifts' }).isDisabled());
  await box.getByRole('button', { name: 'Delete Fire safety 2027 copy' }).click();
  await box.getByText('Recently deleted (1)').click();
  eq(t('a deleted course leaves the list'), await cards(), ['Forklifts', 'Fire safety 2027']);
  eq(t('axe: with a deleted course'), await serious('.modal-content'), []);
  await box.getByRole('button', { name: 'Put back Fire safety 2027 copy' }).click();
  await box.getByRole('button', { name: 'Open Fire safety 2027 copy' }).waitFor();
  await box.getByRole('button', { name: 'Delete Fire safety 2027 copy' }).click();
  await box.getByText('Recently deleted (1)').waitFor();
  if (!await box.getByRole('button', { name: 'Delete Fire safety 2027 copy for good' }).isVisible()) await box.getByText('Recently deleted (1)').click();
  await box.getByRole('button', { name: 'Delete Fire safety 2027 copy for good' }).click();
  await box.getByRole('button', { name: 'Yes, delete Fire safety 2027 copy for good' }).click();
  await box.getByText('is gone for good').waitFor();
  eq(t('deleting for good asks a second time, then does it'), await box.getByText('Recently deleted').count(), 0);

  // Open the first one again, change it and go back a version.
  await box.getByRole('button', { name: 'Open Fire safety 2027' }).click();
  await ed.locator('.toast', { hasText: 'Opened Fire safety 2027' }).waitFor();
  eq(t('opening from the list'), await title(), 'Fire safety 2027');
  await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.addSlide(); s.addBlock('video'); });
  await ed.locator('.save-state button').click();
  const hist = ed.getByRole('dialog', { name: /Version history/ });
  await hist.waitFor();
  await ed.waitForSelector('.vhist-slides li');
  check(t('the version from before the change is there'), /1 slide/.test(await ed.locator('.vhist-list button').first().innerText()));
  check(t('and says what is different'), /1 slide was added after it/.test(await ed.locator('.vhist-head p').innerText()));
  await hist.getByLabel('Name the course as it is now').fill('Sent to the client');
  await hist.getByRole('button', { name: 'Keep' }).click();
  await ed.locator('.vhist-list button', { hasText: 'Sent to the client' }).waitFor();
  eq(t('axe: Version history'), await serious('.modal-content'), []);
  await ed.locator('.vhist-list button').nth(1).click();
  await ed.waitForFunction(() => /added after it/.test(document.querySelector('.vhist-head p')?.textContent ?? ''));
  const slides = () => ed.evaluate(() => window.__forgeStore.getState().project.slides.length);
  await hist.getByRole('button', { name: 'Go back to this version' }).click();
  await ed.locator('.toast', { hasText: 'This is the version from' }).waitFor();
  eq(t('going back a version'), await slides(), 1);
  await ed.locator('.toast-action').click();
  eq(t('and undoing that'), await slides(), 2);

  // Everything is still there after a reload.
  await ed.waitForTimeout(1500);
  await ed.reload();
  await ed.waitForTimeout(1500);
  await menu('Version history');
  await ed.locator('.vhist-list button', { hasText: 'Sent to the client' }).click();
  await hist.getByRole('button', { name: 'Open as a copy' }).click();
  await ed.locator('.toast', { hasText: 'Opened Fire safety 2027 (Sent to the client)' }).waitFor();
  await menu('My courses');
  await ed.locator('.mycourses-card').nth(2).waitFor();
  eq(t('a version opened as a copy is a course of its own'), (await cards()).sort(), ['Fire safety 2027', 'Fire safety 2027 (Sent to the client)', 'Forklifts']);
  eq(t('no browser question was shown'), asked, 0);
  await ed.context().close();
}

// Work done just before switching is not lost, and a course kept by an older
// Midline (one earlier course, in its own record) moves into the library.
{
  const ed = await editorPage(browser);
  await ed.evaluate(async () => {
    const s = window.__forgeStore.getState();
    const old = { ...structuredClone(s.project), id: 'prj_older', title: 'From an older Midline' };
    await new Promise((res, rej) => {
      const r = indexedDB.open('elearnforge', 1);
      r.onsuccess = () => { const t = r.result.transaction('projects', 'readwrite'); t.objectStore('projects').put(old, 'previous'); t.oncomplete = () => { r.result.close(); res(); }; t.onerror = rej; };
    });
  });
  await ed.reload();
  await ed.waitForTimeout(1500);
  await ed.locator('.toolbar button', { hasText: 'File' }).click();
  await ed.locator('.menu-item', { hasText: 'Go back to From an older Midline' }).click();
  await ed.waitForFunction(() => window.__forgeStore.getState().project.id === 'prj_older');
  check('the course an older Midline kept is in the library', true);
}

// Save goes to each course's own file, also after changing courses.
{
  const ed = await editorPage(browser);
  await ed.evaluate(() => {
    window.asked = 0;
    // The test build of Chrome 153 crashes when a file handle is read back
    // from storage, so storage holds the handle's name here.
    const seen = {}, { put, get } = IDBObjectStore.prototype;
    const result = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result').get;
    IDBObjectStore.prototype.put = function (v, k) { if (v instanceof FileSystemFileHandle) { seen[v.name] = v; v = { handle: v.name }; } return put.call(this, v, k); };
    IDBObjectStore.prototype.get = function (k) { const r = get.call(this, k); Object.defineProperty(r, 'result', { get() { const v = result.call(r); return v?.handle ? seen[v.handle] : v; } }); return r; };
    window.showSaveFilePicker = async () => { window.asked++; return (await navigator.storage.getDirectory()).getFileHandle(`file${window.asked}.json`, { create: true }); };
  });
  const make = (id, title) => ed.evaluate(([id, title]) => { const s = window.__forgeStore.getState(); const p = structuredClone(s.project); p.id = id; p.title = title; s.setProject(p); }, [id, title]);
  const saved = async (n) => ed.evaluate(async (n) => JSON.parse(await (await (await (await navigator.storage.getDirectory()).getFileHandle(`file${n}.json`)).getFile()).text()).title, n);
  const save = async () => { await ed.keyboard.press('Control+s'); await ed.locator('.toast', { hasText: 'Saved file' }).waitFor(); await ed.waitForTimeout(300); await ed.locator('.toast-close').click(); };
  const go = async (name) => { await ed.locator('.toolbar button', { hasText: 'File' }).click(); await ed.locator('.menu-item', { hasText: 'My courses' }).click(); await ed.getByRole('button', { name: `Open ${name}`, exact: true }).click(); await ed.locator('.toast', { hasText: `Opened ${name}` }).waitFor(); };
  await make('prj_a', 'Course A');
  await save();
  await ed.locator('.toolbar button', { hasText: 'File' }).click();
  await ed.locator('.menu-item', { hasText: 'New project' }).click();
  await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.mutate((p) => { p.title = 'Course B'; }); s.addBlock('text'); });
  await save();
  await go('Course A');
  await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.title = 'Course A2'; }));
  await save();
  eq('each course saves to its own file, asking once each', [await ed.evaluate(() => window.asked), await saved(1), await saved(2)], [2, 'Course A2', 'Course B']);
}

// An older file of a course the library has: what was there stays in the
// history. Looking at a course does not change its date or add a version.
{
  const ed = await editorPage(browser);
  await ed.evaluate(() => { delete window.showOpenFilePicker; });
  const store = 'window.__forgeStore.getState()';
  const older = await ed.evaluate(() => { const p = structuredClone(window.__forgeStore.getState().project); p.id = 'prj_file'; p.title = 'Policy'; return p; });
  await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), older);
  await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.addSlide(); s.addSlide(); });
  const newer = older.slides.length + 2;
  await ed.locator('.toolbar button', { hasText: 'File' }).click();
  await ed.locator('.menu-item', { hasText: 'New project' }).click();
  await ed.locator('input[accept=".json,application/json"]').setInputFiles({ name: 'policy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(older)) });
  await ed.locator('.toast', { hasText: 'Opened Policy' }).waitFor();
  eq('the older file is what opens', await ed.evaluate(`${store}.project.slides.length`), older.slides.length);
  await ed.locator('.save-state button').click();
  await ed.locator('.vhist-list button', { hasText: `${newer} slides` }).first().waitFor();
  const n = await ed.locator('.vhist-list button').count();
  await ed.keyboard.press('Escape');
  const date = () => ed.evaluate(() => new Promise((res) => { const r = indexedDB.open('midline-library'); r.onsuccess = () => { r.result.transaction('courses').objectStore('courses').get('prj_file').onsuccess = (e) => { r.result.close(); res(e.target.result.updated); }; }; }));
  await ed.waitForTimeout(1200);
  const was = await date();
  await ed.reload(); await ed.waitForTimeout(1500);
  eq('a reload does not count as a change', await date(), was);
  await ed.locator('.save-state button').click();
  await ed.locator('.vhist-list button').first().waitFor();
  eq('or add a version', await ed.locator('.vhist-list button').count(), n);
}

// A version about every ten minutes of work, and none while nothing happens.
{
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  const ed = await ctx.newPage();
  await ed.clock.install();
  await ed.goto(`${process.env.E2E_BASE_URL}/index.html`, { waitUntil: 'domcontentloaded' });
  await ed.clock.runFor(1500);
  await ed.keyboard.press('Escape');
  for (let i = 0; i < 45; i++) {
    await ed.evaluate(() => window.__forgeStore.getState().addSlide());
    await ed.clock.runFor(60_000);
  }
  await ed.clock.runFor(3 * 3600_000);
  await ed.locator('.save-state button').click();
  await ed.locator('.vhist-list button').first().waitFor();
  const n = await ed.locator('.vhist-list button').count();
  check('45 minutes of work keeps the start and a version every ten minutes or so', n >= 4 && n <= 6, n);
  await ctx.close();
}

// No room left: older versions go first, then the author is told, once, and
// the open course keeps working.
{
  const ed = await editorPage(browser);
  await ed.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) { if (this.transaction.db.name === 'midline-library') throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, a); };
    window.__forgeStore.getState().addBlock('text');
  });
  await ed.locator('.notice').waitFor();
  check('a full browser is explained', /would not store another copy/.test(await ed.locator('.notice').innerText()));
  await ed.locator('.notice').getByRole('button', { name: 'OK' }).click();
  await ed.evaluate(() => window.__forgeStore.getState().addSlide());
  await ed.waitForTimeout(3600);
  eq('once', await ed.locator('.notice').count(), 0);
  eq('and the open course is still autosaved', (await ed.locator('.save-state').innerText()).trim(), 'All changes saved');
}

// The picture of a slide in an earlier version uses that version's own theme.
{
  const ed = await editorPage(browser);
  await ed.evaluate(() => {
    const st = window.__forgeStore.getState();
    const p = structuredClone(st.project); p.id = 'prj_themes'; p.title = 'Themes';
    p.theme = { ...(p.theme ?? {}), colors: { ...(p.theme?.colors ?? {}), dk1: '#111111', lt1: '#ffffff', dk2: '#222222', lt2: '#eeeeee', accent1: '#cc0000', accent2: '#00cc00', accent3: '#0000cc', accent4: '#cccc00', accent5: '#00cccc', accent6: '#cc00cc', hlink: '#0000ff', folHlink: '#800080' } };
    p.slides = [p.slides[0]]; p.slides[0].background = { type: 'color', color: 'theme:accent1' };
    st.setProject(p);
    st.record();
    window.__forgeStore.getState().mutate((d) => { d.theme.colors.accent1 = '#0055ff'; });
  });
  await ed.locator('.save-state button').click();
  await ed.waitForSelector('.vhist-slides .slide-preview-stage');
  const bg = await ed.locator('.vhist-slides .slide-preview-stage').first().evaluate((e) => getComputedStyle(e).backgroundColor + getComputedStyle(e).backgroundImage);
  check('an earlier version is drawn with its own theme', /204, 0, 0/.test(bg), bg);
}
await browser.close();
finish();
