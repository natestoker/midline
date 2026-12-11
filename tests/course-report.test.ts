import { buildCourseReport, filterReport, reportJson, reportMarkdown } from '../src/publish/courseReport';
import { createDemoProject } from '../src/schema/factory';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const check = (name: string, ok: boolean, detail = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };
const blk = (id: string, type: string, props: any = {}) => ({ id, type, name: id, props, x: 0, y: 0, w: 10, h: 10 }) as any;
const slide = (id: string, blocks: any[] = [], extra: any = {}) => ({ id, name: id, width: 1, height: 1, triggers: [], layers: [{ id: 'base_' + id, name: 'base', visibleByDefault: true, blocks }], ...extra });
const p = { id: 'p', title: 'Safety Basics', variables: [], slides: [
  slide('intro', [blk('pic1', 'button', { label: 'Go', textColor: '#cccccc', fill: '#ffffff' }), blk('pic2', 'button', { label: 'Back', textColor: '#cccccc', fill: '#ffffff' })]),
  slide('stuck', [], { nav: { next: 'hide' } }),
  slide('end')
] } as any;

const r = buildCourseReport(p, 'scorm12', new Date('2026-12-04T12:00:00Z'));
eq('stats', r.stats, { slides: 3, objects: 2, triggers: 0, assets: 0 });
eq('buckets are in order', [...new Set(r.items.map((i) => i.bucket))], ['fix', 'check', 'ok']);
const stuck = r.items.find((i) => i.source === 'Test course' && i.title.startsWith('Stuck'));
eq('Test course findings come in, with their slide', [stuck?.bucket, stuck?.where], ['fix', 'Slide 2, stuck']);
const alt = r.items.filter((i) => i.group === '2 texts are hard to read against their background');
eq('a check about several objects becomes one finding each', alt.map((i) => [i.blockId, i.where]), [['pic1', 'Slide 1, intro'], ['pic2', 'Slide 1, intro']]);
eq('a slide the checks call unreachable is not reported twice', r.items.filter((i) => i.where === 'Slide 3, end' && i.bucket !== 'ok').map((i) => i.source), ['Publish checks']);
eq('search by slide name', filterReport(r.items, 'stuck').every((i) => /stuck/i.test(i.title + i.where + (i.detail ?? '') + i.group)), true);
eq('an empty search keeps everything', filterReport(r.items, '  ').length, r.items.length);
const md = reportMarkdown(r);
check('markdown has the title and the three sections', md.startsWith('# Course report: Safety Basics') && md.includes('## Fix before publishing') && md.includes('## Check in Preview') && md.includes('## Nothing to do'), md.slice(0, 300));
check('markdown names where each finding is', md.includes('(Slide 2, stuck)'));
const js = JSON.parse(reportJson(r));
eq('json carries the items and the test runs', [Array.isArray(js.items), Array.isArray(js.testCourse.runs), js.title], [true, true, 'Safety Basics']);
const demo = buildCourseReport(createDemoProject());
eq('the demo course has nothing to fix', demo.items.filter((i) => i.bucket === 'fix').map((i) => i.title), []);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
