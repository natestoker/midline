import {
  describeThemeRef, parseThemeRef, resolveColor, resolveThemeRefs, themeColorsOf, themeCssColor, themeRef, variantHex, variantSteps,
  realFont, cssRefOf, STORYLINE_THEME_COLORS
} from '../src/shared/theme';
import { fontStack } from '../src/shared/fonts';
import { themeMasterXml, themeTokensToXml } from '../src/publish/storyExport';
import type { Project } from '../src/schema/types';

// Theme colors and theme fonts by reference, as Storyline's theme works.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const near = (name: string, got: string, want: string, tol = 2) => {
  const ch = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const ok = /^#[0-9A-F]{6}$/i.test(got) && ch(got).every((v, i) => Math.abs(v - ch(want)[i]) <= tol);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${got}\n   want ${want}`);
};

const theme: Project['theme'] = { accent: '#2f9e6e', colors: { ...STORYLINE_THEME_COLORS, accent1: '#2F9E6E' }, fonts: { heading: 'Montserrat', body: 'Lato' } };

// References.
eq('a plain reference', parseThemeRef('theme:accent1'), { slot: 'accent1', row: 0 });
eq('a reference with a tint or shade row', parseThemeRef('theme:dk1/3'), { slot: 'dk1', row: 3 });
eq('an unknown slot is not a reference', parseThemeRef('theme:accent9'), null);
eq('a hex is not a reference', parseThemeRef('#2f9e6e'), null);
eq('themeRef writes row 0 without a suffix', [themeRef('lt2'), themeRef('accent6', 5)], ['theme:lt2', 'theme:accent6/5']);

// Office / Storyline tints and shades.
eq('a mid color: three lighter, two darker', variantSteps('#4F81BD'), [0.8, 0.6, 0.4, -0.25, -0.5]);
eq('black gets lighter steps', variantSteps('#000000'), [0.5, 0.35, 0.25, 0.15, 0.05]);
eq('white gets darker steps', variantSteps('#FFFFFF'), [-0.05, -0.15, -0.25, -0.35, -0.5]);
near('white, Darker 25% (Storyline ",08")', variantHex('#FFFFFF', 3), '#BFBFBF');
near('black, Lighter 35% (Storyline ",07", default text)', variantHex('#000000', 2), '#595959');
near('Office blue, Lighter 80%', variantHex('#4F81BD', 1), '#DBE5F1');
near('Office blue, Darker 25%', variantHex('#4F81BD', 4), '#376092');
near('Office blue, Darker 50%', variantHex('#4F81BD', 5), '#244061');
eq('row 0 is the color itself', variantHex('#4f81bd', 0), '#4F81BD');
eq('describe a reference', describeThemeRef({ slot: 'accent1', row: 2 }, theme), 'Accent 1, Lighter 60%');

// Resolving.
eq('resolveColor turns a reference into hex', resolveColor('theme:accent1', theme), '#2F9E6E');
eq('resolveColor leaves plain colors alone', resolveColor('rgba(0,0,0,0.5)', theme), 'rgba(0,0,0,0.5)');
const block = { id: 'b1', props: { fill: 'theme:accent1', borderColor: '#000000', stateStyles: { hover: { fill: 'theme:accent1/4' } }, html: '<p style="color: var(--mt-accent2, #000000)">x</p>' } };
const r = resolveThemeRefs(block, theme);
eq('a block\'s references become the theme\'s colors', [r.props.fill, r.props.stateStyles.hover.fill], ['#2F9E6E', variantHex('#2F9E6E', 4)]);
eq('rich text keeps the reference and refreshes its fallback', r.props.html, '<p style="color: var(--mt-accent2, #C0504D)">x</p>');
eq('the authored block is not changed', block.props.fill, 'theme:accent1');
const plain = { id: 'b2', props: { fill: '#123456', nested: { a: [1, 2] } } };
eq('a block with no references comes back as the same object', resolveThemeRefs(plain, theme) === plain, true);
eq('resolving twice gives the same object (stable for selectors)', resolveThemeRefs(block, theme) === r, true);
const recolored = resolveThemeRefs(block, { ...theme!, colors: { ...theme!.colors!, accent1: '#AA0000' } });
eq('changing the theme recolors what uses it', recolored.props.fill, '#AA0000');
eq('rich text form', themeCssColor({ slot: 'accent1', row: 1 }, theme), `var(--mt-accent1-1, ${variantHex('#2F9E6E', 1)})`);
eq('rich text reference is read back', cssRefOf('var(--mt-accent1-1, #D5F0E3)'), { slot: 'accent1', row: 1 });

// Older projects: only an accent and a palette.
const legacy: Project['theme'] = { accent: '#3ddc97', palette: ['#5b8def'] };
eq('an older project gets Storyline\'s colors with its accent as Accent 1', themeColorsOf(legacy).accent1, '#3ddc97');
eq('an older project keeps the rest of the defaults', themeColorsOf(legacy).dk2, '#1F497D');
eq('no theme at all still resolves', resolveColor('theme:accent2', undefined), '#C0504D');

// Fonts.
eq('heading font reference names the theme variable', fontStack('theme:heading').startsWith('var(--theme-heading'), true);
eq('body font reference names the theme variable', fontStack('theme:body').startsWith('var(--theme-body'), true);
eq('realFont', [realFont('theme:heading', theme), realFont('theme:body', theme), realFont('Arial', theme)], ['Montserrat', 'Lato', 'Arial']);
eq('realFont with no theme fonts is Storyline\'s default', realFont('theme:body', undefined), 'Open Sans');

// .story writing.
const shapes = '<solidFill><clr><srgbClr val="MT~accent1~0" /></clr></solidFill><solidLine><clr><srgbClr val="MT~lt1~3" /></clr></solidLine>';
eq('shape colors become scheme colors with the picker variant', themeTokensToXml(shapes, theme),
  '<solidFill><clr><schemeClr val="accent1" /></clr></solidFill><solidLine><clr><schemeClr val="lt1" /><grad val="8" /></clr></solidLine>');
eq('text colors become "slot,NN"', themeTokensToXml('ForegroundColor=&quot;#MT~dk1~2&quot; LinkColor=&quot;#MT~accent2~0&quot;', theme),
  'ForegroundColor=&quot;dk1,07&quot; LinkColor=&quot;accent2,00&quot;');
eq('a scheme color with alpha keeps its hex', themeTokensToXml('<srgbClr val="MT~accent1~0" /><alpha val="50000" />', theme), '<srgbClr val="2F9E6E" /><alpha val="50000" />');
const master = '<master><clrLst name="Office"><dk1><srgbClr val="000000" /></dk1><lt1><srgbClr val="FFFFFF" /></lt1><accent1><srgbClr val="4F81BD" /></accent1><folHlink><srgbClr val="800080" /></folHlink><correct><srgbClr val="275114" /></correct></clrLst><fonts name="Open Sans" major="Open Sans" minor="Open Sans" /></master>';
const out = themeMasterXml(master, theme);
eq('the master gets the theme colors', /<accent1><srgbClr val="2F9E6E" \/><\/accent1>/.test(out), true);
eq('Storyline\'s extra slots are kept', /<correct><srgbClr val="275114" \/><\/correct>/.test(out), true);
eq('the master gets the theme fonts', /<fonts name="Lato" major="Montserrat" minor="Lato" \/>/.test(out), true);
eq('no theme fonts: the shell\'s fonts stay', /major="Open Sans"/.test(themeMasterXml(master, legacy)), true);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
