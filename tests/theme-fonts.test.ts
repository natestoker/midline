import { themeFontVars } from '../src/shared/fonts';

// Course theme fonts: a heading and a body font for text with no font of its own.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

(async () => {
  eq('no theme fonts, no variables', themeFontVars(undefined, null), {});
  const vars = themeFontVars({ heading: 'Merriweather', body: 'Lato' }, null);
  eq('body variable names the font first', vars['--theme-body']?.startsWith("'Lato'"), true);
  eq('heading variable names the font first', vars['--theme-heading']?.startsWith("'Merriweather'"), true);
  eq('only the fonts set get a variable', Object.keys(themeFontVars({ body: 'Lato' }, null)), ['--theme-body']);

  if (fails) { console.log(`${fails} failed`); process.exit(1); }
})();
