import { buildSite, resolvePath, type WebFolder } from '../src/shared/webFolder';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const txt = (mime: string, s: string) => `data:${mime};base64,${b64(s)}`;
const unb = (u: string) => Buffer.from(u.slice(u.indexOf(',') + 1), 'base64').toString('utf8');

eq('a sibling path', resolvePath('index.html', 'css/site.css'), 'css/site.css');
eq('up a folder', resolvePath('css/site.css', '../img/a.png?v=2#x'), 'img/a.png');
eq('leaving the folder is refused', resolvePath('index.html', '../secret.txt'), null);
eq('web addresses and data URLs are left alone', [resolvePath('a.html', 'https://x.org/a.js'), resolvePath('a.html', 'data:image/png;base64,AA'), resolvePath('a.html', '//cdn.x/a.js')], [null, null, null]);
eq('encoded names are decoded', resolvePath('index.html', 'my%20pic.png'), 'my pic.png');

const png = 'data:image/png;base64,iVBORw0KGgo=';
const site: WebFolder = {
  name: 'quiz', entry: 'index.html',
  files: {
    'index.html': txt('text/html', '<!doctype html><link rel="stylesheet" href="css/site.css"><img src=\'img/logo.png\' alt="Logo"><a href="#top">top</a><script src="js/app.js"></script>'),
    'css/site.css': txt('text/css', 'body { background: url(../img/bg.png) } @import "more.css";'),
    'css/more.css': txt('text/css', 'h1 { color: red }'),
    'js/app.js': txt('text/javascript', 'fetch("data/q.json"); var mode = "click"; // été'),
    'js/data/q.json': txt('application/json', '{"q":1}'),
    'img/logo.png': png,
    'img/bg.png': png,
    'img/unused.png': png
  }
};
const built = buildSite(site);
eq('the page keeps its own markup', built.html.startsWith('<!doctype html><link rel="stylesheet" href="data:text/css;'), true);
eq('a picture becomes its data URL', built.html.includes(`src='${png}'`), true);
eq('in-page links stay', built.html.includes('href="#top"'), true);
const css = /href="(data:text\/css[^"]+)"/.exec(built.html)![1];
eq('the stylesheet is rewritten too: url() and @import', [unb(css).includes(`url(${png})`), /@import "data:text\/css/.test(unb(css))], [true, true]);
const js = /src="(data:text\/javascript[^"]+)"/.exec(built.html)![1];
eq('a quoted path in a script becomes the file, other strings stay, text stays UTF-8', [/fetch\("data:application\/json/.test(unb(js)), unb(js).includes('"click"'), unb(js).includes('été')], [true, true, true]);
eq('the files reached are counted, the unused one is not', [...built.used].sort(), ['css/more.css', 'css/site.css', 'img/bg.png', 'img/logo.png', 'index.html', 'js/app.js', 'js/data/q.json']);

const rs = buildSite({ name: 'r', entry: 'index.html', files: { 'index.html': txt('text/html', '<img srcset="img/a.png 1x, img/b.png 2x" src="img/a.png"><source srcset=\'img/b.png 640w\'>'), 'img/a.png': png, 'img/b.png': png } });
eq('srcset candidates become data URLs and keep their descriptors', [rs.html.includes(`srcset="${png} 1x, ${png} 2x"`), rs.html.includes(`srcset='${png} 640w'`)], [true, true]);

// Two pages linking to each other: no endless loop.
const loop = buildSite({ name: 'l', entry: 'a.html', files: { 'a.html': txt('text/html', '<a href="b.html">b</a>'), 'b.html': txt('text/html', '<a href="a.html">a</a>') } });
eq('pages that link to each other still build', /href="data:text\/html/.test(loop.html), true);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
