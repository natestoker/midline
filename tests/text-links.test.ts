// Which addresses count as a link in text, and what is made of them.
import { linkAddress, slideLink, slideLinksIn } from '../src/shared/links';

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
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
