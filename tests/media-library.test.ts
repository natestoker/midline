// The free media library: building the search, reading the answer, credits.
import { LIBRARIES, courseCredits, creditLine, creditsText, explainSearchError, licenseName, needsCredit, placeSize, readResults, searchUrl } from '../src/editor/mediaLibrary';
import { createBlock, createDemoProject } from '../src/schema/factory';
import type { Block, ImageProps, Project } from '../src/schema/types';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };

// ---- the search address ---------------------------------------------------------
const free = new URL(searchUrl('  safety helmet ', 'free'));
eq('the search goes to Openverse images', free.origin + free.pathname, 'https://api.openverse.org/v1/images/');
eq('the words are trimmed', free.searchParams.get('q'), 'safety helmet');
eq('no credit needed asks for CC0 and public domain only', free.searchParams.get('license'), 'cc0,pdm');
eq('page 1 by default', free.searchParams.get('page'), '1');
const credit = new URL(searchUrl('dog & cat', 'credit', 3));
eq('with credit adds BY and BY-SA, never NC or ND', credit.searchParams.get('license'), 'cc0,pdm,by,by-sa');
eq('special characters survive', credit.searchParams.get('q'), 'dog & cat');
eq('the page is passed on', credit.searchParams.get('page'), '3');

// ---- reading the answer -----------------------------------------------------------
const answer = {
  result_count: 2400, page_count: 120,
  results: [
    { id: 'a1', title: 'Red helmet', creator: 'Ana Ruiz', creator_url: 'https://example.org/ana', url: 'https://live.example.org/a1.jpg', thumbnail: 'https://api.openverse.org/v1/images/a1/thumb/', foreign_landing_url: 'https://example.org/p/a1', license: 'BY', license_version: '4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/', width: 4000, height: 3000 },
    { id: 'a2', title: '', creator: null, url: 'https://live.example.org/a2.png', license: 'cc0', license_version: '1.0' },
    { id: 'a3', title: 'No address', license: 'cc0' },
    { id: 'a4', title: 'Plain http', url: 'http://insecure.example.org/a4.jpg', license: 'cc0' },
    { id: 'a5', title: 'Script', url: 'javascript:alert(1)', license: 'cc0' },
    null, 'text'
  ]
};
const got = readResults(answer);
eq('only pictures with an id, a license and an https address are kept', got.hits.map((h) => h.id), ['a1', 'a2']);
eq('counts are read', [got.total, got.pages], [2400, 120]);
eq('the license is lower case', got.hits[0].license, 'by');
eq('a missing title and maker are filled in', [got.hits[1].title, got.hits[1].creator], ['Untitled', '']);
eq('without a thumbnail the picture itself is shown', got.hits[1].thumb, 'https://live.example.org/a2.png');
eq('an answer that is not an object gives nothing', readResults('oops'), { hits: [], total: 0, pages: 0 });
eq('an answer with no list gives nothing', readResults({ detail: 'Throttled' }).hits, []);

// ---- licenses and credits ---------------------------------------------------------
eq('license names', got.hits.map(licenseName), ['CC BY 4.0', 'CC0']);
eq('public domain mark', licenseName({ license: 'pdm', licenseVersion: '1.0' }), 'Public domain');
eq('which need a credit', ['cc0', 'pdm', 'by', 'by-sa'].map(needsCredit), [false, false, true, true]);
eq('a full credit line', creditLine(got.hits[0]), '"Red helmet" by Ana Ruiz, CC BY 4.0, https://example.org/p/a1');
eq('a credit with no maker or page', creditLine(got.hits[1]), '"Untitled", CC0');
yes('a throttled search says to wait', /Wait a minute/.test(explainSearchError(429)));
yes('no connection points at the other sites', /Other sites/.test(explainSearchError(0)));

// ---- size on the slide ----------------------------------------------------------
eq('a big photo is fitted into 60% of the slide', placeSize(4000, 3000, 960, 540), { w: 432, h: 324 });
eq('a small picture keeps its size', placeSize(200, 100, 960, 540), { w: 200, h: 100 });
eq('an unknown size gets a default box', placeSize(0, 0, 960, 540), { w: 384, h: 216 });

// ---- credits in the course --------------------------------------------------------
const pic = (id: string, name: string, c?: string): Block => {
  const b = { ...createBlock('image', 0, 0), id, name };
  b.props = { ...(b.props as ImageProps), credit: c };
  return b;
};
const group = { ...createBlock('group', 0, 0), id: 'g' };
group.props = { ...group.props, blocks: [pic('p4', 'In a group', 'D, CC0')] } as Block['props'];
const base = createDemoProject();
const p: Project = {
  ...base,
  slides: [
    { ...base.slides[0], id: 's1', name: 'Intro', layers: [{ id: 'l1', name: 'Base layer', visibleByDefault: true, blocks: [pic('p1', 'Helmet', 'A, CC BY 4.0'), pic('p2', 'Plain'), pic('p3', 'Twin', 'A, CC BY 4.0'), group] }] },
    { ...base.slides[0], id: 's2', name: '', layers: [{ id: 'l2', name: 'Base layer', visibleByDefault: true, blocks: [pic('p5', 'Again', 'A, CC BY 4.0'), pic('p6', 'Blank', '   ')] }] }
  ]
};
const rows = courseCredits(p);
eq('credits are listed by slide, once per slide, groups included, blanks left out', rows, [
  { slide: 'Intro', name: 'Helmet', credit: 'A, CC BY 4.0' },
  { slide: 'Intro', name: 'In a group', credit: 'D, CC0' },
  { slide: 'Untitled slide', name: 'Again', credit: 'A, CC BY 4.0' }
]);
eq('the text to copy has each credit once', creditsText(rows), 'A, CC BY 4.0\nD, CC0');

// ---- the list of sites ------------------------------------------------------------
yes('every site has an https address, what it has and its terms', LIBRARIES.every((l) => /^https:\/\//.test(l.url) && l.has.length > 3 && l.terms.length > 3));
eq('no site is listed twice', new Set(LIBRARIES.map((l) => l.url)).size, LIBRARIES.length);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
