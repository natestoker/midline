// Which addresses count as a link in text, and what is made of them.
import { linkAddress, linkedParts, slideLink, slideLinksIn, wordsAt } from '../src/shared/links';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

eq('a web address stays as typed', linkAddress(' https://example.com/a?b=1#c '), 'https://example.com/a?b=1#c');
eq('an address with no scheme gets one', ['www.example.com', 'example.com/page', 'example.com:8080/x'].map(linkAddress), ['https://www.example.com', 'https://example.com/page', 'https://example.com:8080/x']);
eq('an email address gets mailto', ['me@example.com', 'mailto:me@example.com?subject=Hi'].map(linkAddress), ['mailto:me@example.com', 'mailto:me@example.com?subject=Hi']);
eq('anything else is no link', ['', null, 'javascript:alert(1)', 'java\nscript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'file:///C:/a.pdf', '#top', '/page', './page', 'hello'].map(linkAddress), Array(11).fill(null));
eq('a slide link is no address', linkAddress('#slide:next'), null);
eq('a slide link names a slide, the next one or the previous one', ['#slide:next', '#slide:previous', '#slide:sld_1', '#slide:', '#next', null].map(slideLink), ['next', 'previous', { slideId: 'sld_1' }, null, null, null]);
eq('they are found anywhere in a block', slideLinksIn([{ props: { html: '<p>#slide:x <a href="#slide:next">a</a></p>', text: { html: '<a style="color: red" href="#slide:s2">b</a>' } } }, null, 3]), ['next', { slideId: 's2' }]);
eq('a link beside plain text is found too', slideLinksIn({ props: { title: 'a', links: [{ id: 'l', words: 'a', to: '#slide:s2' }, { id: 'm', words: 'a', to: 'https://x.com' }] } }), [{ slideId: 's2' }]);
eq('words are found whole first, then anywhere', [wordsAt('category cat', { words: 'cat' }), wordsAt('category', { words: 'cat' }), wordsAt('dog', { words: 'cat' }), wordsAt('dog', { words: ' ' })], [9, 0, -1, -1]);
eq('nth picks a later place', [wordsAt('cat cat cat', { words: 'cat', nth: 1 }), wordsAt('cat', { words: 'cat', nth: 1 })], [4, -1]);
eq('a label is cut at its links', linkedParts('Read this', 'See the guide or go on.', [{ words: 'go on', to: '#slide:next' }, { words: 'guide', to: 'example.com' }, { words: 'Read', to: 'me@example.com' }]),
  { title: [{ text: 'Read', to: 'mailto:me@example.com' }, { text: ' this' }], body: [{ text: 'See the ' }, { text: 'guide', to: 'https://example.com' }, { text: ' or ' }, { text: 'go on', to: '#slide:next' }, { text: '.' }] });
eq('a bad address, lost words and overlaps are left out', linkedParts('', 'one two three', [{ words: 'one two', to: 'example.com' }, { words: 'two three', to: 'example.org' }, { words: 'three', to: 'javascript:alert(1)' }, { words: 'four', to: 'example.com' }]).body, [{ text: 'one two', to: 'https://example.com' }, { text: ' three' }]);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
