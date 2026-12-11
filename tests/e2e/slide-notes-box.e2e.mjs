// The Slide inspector has a Speaker notes box that edits the slide's notes.
import { axeViolations, check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
const project = async () => ed.evaluate(() => window.__forgeStore.getState().project);

await ed.getByRole('tab', { name: /Inspect/ }).click();
await ed.getByRole('button', { name: /Inspect slide/i }).click().catch(() => {});
const box = ed.getByLabel('Speaker notes', { exact: true });
await box.waitFor();
await box.fill('Welcome everyone. This is what I say.');
eq('typing in the box sets the slide notes', (await project()).slides[0].notes, 'Welcome everyone. This is what I say.');
await box.fill('');
eq('clearing the box removes the notes', (await project()).slides[0].notes, undefined);
eq('the notes box has no accessibility violations', (await axeViolations(ed, '.sidebar-right')).length, 0);

await browser.close();
finish();
