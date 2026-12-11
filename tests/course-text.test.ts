import { collectText, setText, findInCourse, replaceInCourse, toCsv, translationsFromCsv, toXliff, translationsFromXliff, applyTranslations, parseCsvRows } from '../src/publish/courseText';
import { createDemoProject } from '../src/schema/factory';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const check = (name: string, ok: boolean, detail = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };

const mk = (): any => ({
  id: 'p', title: 'Safety basics', variables: [],
  slides: [{
    id: 's1', name: 'Welcome', notes: 'Say hello, then the safety rule.', width: 1, height: 1, triggers: [],
    layers: [{ id: 'l0', name: 'Base', blocks: [
      { id: 'b1', type: 'text', name: 'Title', props: { html: '<p>Wear a <b>hard hat</b> on site. Hats save lives &amp; time.</p>', align: 'left', fontFamily: 'Inter' } },
      { id: 'b2', type: 'button', props: { label: 'Start the course', variant: 'solid', href: 'https://example.com/hat' } },
      { id: 'b3', type: 'multipleChoice', name: 'Check', props: { question: 'Where is a hard hat needed?', choices: [{ id: 'c1', text: 'On site' }, { id: 'c2', text: 'At lunch' }], feedbackCorrect: 'Yes, on site.', feedbackIncorrect: 'No. On site.' } },
      { id: 'b4', type: 'code', props: { html: '<div>hat</div>', js: 'var hat = 1;' } },
      { id: 'g1', type: 'group', props: { blocks: [{ id: 'b5', type: 'image', props: { src: 'data:image/png;base64,hat', alt: 'A yellow hard hat', fit: 'cover' } }] } },
      { id: 'b6', type: 'fillBlank', props: { question: 'A hard ___ protects your head.', correctAnswers: ['hat', 'helmet'] } }
    ] }]
  }]
});

// ---- collecting
let p = mk();
const units = collectText(p);
eq('the course title, slide name and notes are units', units.slice(0, 3).map((u) => u.id), ['||title', 's1||name', 's1||notes']);
eq('rich text is marked as html', units.find((u) => u.id === 's1|b1|html')!.format, 'html');
check('style values, urls, image data and ids are left out', !units.some((u) => /left|Inter|solid|example\.com|data:|^c1$/.test(u.text)));
check('code blocks are left out entirely', !units.some((u) => u.blockId === 'b4'));
eq('a block inside a group is found', units.find((u) => u.blockId === 'b5')!.text, 'A yellow hard hat');
eq('choices are numbered for people', units.find((u) => u.id === 's1|b3|choices.1.text')!.where, 'Slide 1, Check: choice 2, text');
eq('accepted answers are included', units.filter((u) => u.blockId === 'b6').map((u) => u.text), ['A hard ___ protects your head.', 'hat', 'helmet']);

// ---- writing back
eq('setText writes a nested value', (setText(p, 's1|b3|choices.0.text', 'On the site'), p.slides[0].layers[0].blocks[2].props.choices[0].text), 'On the site');
eq('setText refuses a place that is gone', [setText(p, 's1|gone|label', 'x'), setText(p, 'nope||name', 'x'), setText(p, 's1|b2|variant.x', 'x')], [false, false, false]);

// ---- find
p = mk();
eq('find counts matches across the course', findInCourse(p, 'hat').reduce((n, m) => n + m.count, 0), 5);
eq('whole word leaves "Hats" alone', findInCourse(p, 'hat', { wholeWord: true }).reduce((n, m) => n + m.count, 0), 4);
eq('match case', findInCourse(p, 'Hats', { matchCase: true }).length, 1);
eq('markup is not searched', [findInCourse(p, 'b').reduce((n, m) => n + (m.unit.id === 's1|b1|html' ? m.count : 0), 0), findInCourse(p, 'amp').length], [0, 0]);
eq('an entity is searched as its character', findInCourse(p, 'lives & time').length, 1);
eq('a regex character is taken literally', findInCourse(p, '___').length, 1);
eq('nothing to find gives nothing', findInCourse(p, '').length, 0);

// ---- replace
eq('replace all returns the count', replaceInCourse(p, 'hard hat', 'helmet'), 3);
eq('rich text keeps its tags', p.slides[0].layers[0].blocks[0].props.html, '<p>Wear a <b>helmet</b> on site. Hats save lives &amp; time.</p>');
eq('the code block was not touched', p.slides[0].layers[0].blocks[3].props, { html: '<div>hat</div>', js: 'var hat = 1;' });
eq('the link was not touched', p.slides[0].layers[0].blocks[1].props.href, 'https://example.com/hat');
p = mk();
replaceInCourse(p, 'lives & time', 'A < B');
eq('a replacement is escaped inside rich text', p.slides[0].layers[0].blocks[0].props.html, '<p>Wear a <b>hard hat</b> on site. Hats save A &lt; B.</p>');
p = mk();
eq('replace in one place only', [replaceInCourse(p, 'site', 'location', {}, new Set(['s1|b3|feedbackCorrect'])), p.slides[0].layers[0].blocks[2].props.feedbackCorrect, p.slides[0].layers[0].blocks[2].props.feedbackIncorrect], [1, 'Yes, on location.', 'No. On site.']);
p = mk();
eq('a replacement with $ signs is literal', (replaceInCourse(p, 'At lunch', 'Costs $1 & $&'), p.slides[0].layers[0].blocks[2].props.choices[1].text), 'Costs $1 & $&');

// ---- CSV round trip
p = mk();
const csv = toCsv(collectText(p));
check('the CSV starts with a byte order mark and a header', csv.startsWith('﻿"id","where","format","source","translation"'));
const rows = parseCsvRows(csv);
eq('one row per unit plus the header', rows.length, collectText(p).length + 1);
// A translator fills some rows; Excel may re-save with semicolons.
const filled = rows.map((r, i) => (i === 0 ? r : [r[0], r[1], r[2], r[3], r[0] === 's1|b2|label' ? 'Commencer le cours' : r[0] === 's1|b1|html' ? '<p>Portez un <b>casque</b>, "toujours".</p>' : '']));
const back = filled.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\n');
const tr = translationsFromCsv(back);
eq('only filled rows come back', [...tr.keys()], ['s1|b1|html', 's1|b2|label']);
eq('applying them changes just those', [applyTranslations(p, tr), p.slides[0].layers[0].blocks[1].props.label, p.slides[0].layers[0].blocks[0].props.html, p.slides[0].name],
  [{ applied: 2, missing: [] }, 'Commencer le cours', '<p>Portez un <b>casque</b>, "toujours".</p>', 'Welcome']);
let threw = '';
try { translationsFromCsv('a,b\n1,2'); } catch (e: any) { threw = e.message; }
check('a CSV without the right columns is refused with a reason', threw.includes('"id" and "translation"'));
eq('a translation for a deleted block is reported', applyTranslations(mk(), new Map([['s1|zzz|label', 'x'], ['s1||name', 'Bienvenue']])), { applied: 1, missing: ['s1|zzz|label'] });

// ---- XLIFF round trip
p = mk();
const xl = toXliff(collectText(p), p.title, 'en', 'fr');
check('XLIFF 1.2 with languages', xl.includes('<xliff version="1.2"') && xl.includes('source-language="en"') && xl.includes('target-language="fr"'));
check('rich text is escaped in the source', xl.includes('&lt;b&gt;hard hat&lt;/b&gt;') && xl.includes('lives &amp;amp; time'));
const done = xl
  .replace(/(<trans-unit id="s1\|b2\|label"[\s\S]*?)<target><\/target>/, '$1<target>Commencer &amp; apprendre</target>')
  .replace(/(<trans-unit id="s1\|b1\|html"[\s\S]*?)<target><\/target>/, '$1<target><![CDATA[<p>Portez un <b>casque</b>.</p>]]></target>');
const xtr = translationsFromXliff(done);
eq('escaped and CDATA targets both read back', [xtr.get('s1|b2|label'), xtr.get('s1|b1|html'), xtr.size], ['Commencer & apprendre', '<p>Portez un <b>casque</b>.</p>', 2]);

// ---- the real demo course
const demo = createDemoProject();
const du = collectText(demo);
check('the demo course yields text', du.length > 20, String(du.length));
eq('ids are unique', new Set(du.map((u) => u.id)).size, du.length);
const copy = structuredClone(demo);
eq('writing every unit back unchanged changes nothing', (du.forEach((u) => setText(copy, u.id, u.text)), JSON.stringify(copy) === JSON.stringify(demo)), true);


// The presenter card in the player menu is course text too.
{
  const q = structuredClone(p);
  q.player = { ...q.player!, presenter: { name: 'Dana', title: 'Lead', bio: 'Hello', email: 'd@example.com' } };
  const got = collectText(q).filter((u) => u.id.startsWith('presenter|')).map((u) => [u.id, u.text]);
  eq('presenter name, job title and bio are listed, not the email', got, [['presenter||name', 'Dana'], ['presenter||title', 'Lead'], ['presenter||bio', 'Hello']]);
  eq('and can be written back', [setText(q, 'presenter||bio', 'Bonjour'), q.player!.presenter!.bio], [true, 'Bonjour']);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
