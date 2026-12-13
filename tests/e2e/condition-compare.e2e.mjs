// The trigger panel's "Compare with" choice: a condition against another
// variable ("Score is at least PassMark"), picked the way an author would.
import { check, eq, finish, launch, editorPage, factory } from './harness.mjs';
const f = await factory();

const browser = await launch();
const ed = await editorPage(browser);
const project = f.createDemoProject();
project.variables.push(
  { id: 'v-score', name: 'Score', type: 'number', defaultValue: 0 },
  { id: 'v-pass', name: 'PassMark', type: 'number', defaultValue: 8 },
  { id: 'v-flag', name: 'Flag', type: 'boolean', defaultValue: false }
);
const s = project.slides[0];
s.triggers = [{ id: 'tg', event: 'onSlideLoad', conditions: [{ variableId: '' }], actions: [{ type: 'setVariable', variableId: 'v-flag', value: true }] }];
await ed.evaluate((p) => { const st = window.__forgeStore.getState(); st.setProject(p); st.select({ slideId: p.slides[0].id, blockId: null }); }, project);
await ed.waitForTimeout(300);
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.waitForTimeout(300);
await ed.locator('.tp-summary').first().click();
await ed.waitForTimeout(200);
await ed.locator('.tp-chip', { hasText: 'choose variable' }).first().click();
await ed.getByLabel('What to test').selectOption({ label: 'Score' });
await ed.getByLabel('Comparison').selectOption('gte');
const options = await ed.getByLabel('Compare with').locator('option').allTextContents();
eq('Compare with offers a value or the other number variables only', options, ['a value', 'the variable PassMark']);
await ed.getByLabel('Compare with').selectOption({ label: 'the variable PassMark' });
await ed.waitForTimeout(200);
check('the value box goes away once a variable is picked', (await ed.getByLabel('Value').count()) === 0);
const cond = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].triggers[0].conditions[0]);
eq('the condition saves the other variable', await cond().then((c) => [c.variableId, c.operator, c.compareVariableId]), ['v-score', 'gte', 'v-pass']);
check('the summary reads Score at least PassMark', /Score.*PassMark/.test(await ed.locator('.tp-chip', { hasText: 'PassMark' }).first().textContent()));
if (process.env.SHOT) await ed.screenshot({ path: process.env.SHOT });
await ed.getByLabel('Comparison').selectOption('between');
await ed.waitForTimeout(200);
check('switching to between drops the other variable and asks for two values', !(await cond()).compareVariableId && (await ed.getByLabel('Upper value').count()) === 1);
await browser.close();
finish();
