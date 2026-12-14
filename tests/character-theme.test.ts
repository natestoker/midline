// Character colors from the course theme: a color other than skin may be a
// theme reference, drawn with the theme's hex and redrawn when the theme
// changes. Skin tones never come from the theme. Shoes sit in front of the
// legs.
import { midlinePeople as g } from '../src/editor/characters/midline';
import { openPeeps } from '../src/editor/characters/openPeeps';
import { characterPicture, resolveCharacterColors, usesThemeColors, type CharacterChoice } from '../src/editor/characters/generators';
import { cleanChoice } from '../src/editor/characters/library';
import { rethemeCharacters, themedCharacterBlocks } from '../src/editor/characters/theme';
import { STORYLINE_THEME_COLORS } from '../src/shared/theme';
import type { Project } from '../src/schema/types';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };
const svgOf = (src: string) => Buffer.from(src.split(',')[1], 'base64').toString('utf8');

// ---- skin is never a theme color --------------------------------------------------------
eq('skin is marked as skin in both sets', [g, openPeeps].map((x) => x.colors.filter((c) => c.skin).map((c) => c.id)), [['skin'], ['skin']]);

// ---- references resolve to the theme's hex -----------------------------------------------
const theme: Project['theme'] = { accent: '#2f9e6e', colors: { ...STORYLINE_THEME_COLORS, accent2: '#AA3311', accent4: '#224466' } };
const base = g.defaults();
const themed: CharacterChoice = { ...base, colors: { ...base.colors, top: 'theme:accent2', bottom: 'theme:accent4', skin: 'theme:accent1' } };
eq('a choice with a theme color says so', usesThemeColors(themed), true);
eq('a plain choice does not', usesThemeColors(base), false);
const r = resolveCharacterColors(g, themed, theme);
eq('top and bottom take the theme hex', [r.colors.top, r.colors.bottom], ['#aa3311', '#224466']);
eq('a theme color on skin is dropped, so skin keeps its own tone', r.colors.skin, undefined);
const pic = svgOf(characterPicture(g, themed, theme).src);
yes('the picture is drawn in the theme color', pic.includes('fill="#aa3311"'));
yes('no reference reaches the picture', !pic.includes('theme:'));

// ---- saved characters keep theme colors, never on skin ----------------------------------
const kept = cleanChoice(g, { parts: base.parts, colors: { top: 'theme:accent2', skin: 'theme:accent1', hair: 'theme:nope' } });
eq('a saved theme color is kept', kept.colors.top, 'theme:accent2');
yes('a saved theme color on skin is not', kept.colors.skin !== 'theme:accent1');
yes('a reference to no slot is not', kept.colors.hair !== 'theme:nope');

// ---- a theme change redraws themed characters --------------------------------------------
const block = (id: string, colors: Record<string, string>) => ({
  id, type: 'image', x: 0, y: 0, w: 100, h: 200,
  props: { src: characterPicture(g, { ...base, colors }, theme).src, fit: 'contain', character: { generator: 'midline', parts: { ...base.parts }, colors, states: [] } }
});
const project = {
  id: 'p', theme,
  slides: [{ id: 's', layers: [{ id: 'l', blocks: [block('a', { ...base.colors, top: 'theme:accent2' }), block('b', { ...base.colors, top: '#123456' })] }] }]
} as unknown as Project;
eq('only themed characters are found', themedCharacterBlocks(project).map((b) => b.id), ['a']);
project.theme = { ...theme!, colors: { ...theme!.colors, accent2: '#00CC88' } };
const before = (project.slides[0].layers[0].blocks[1].props as { src: string }).src;
eq('one character is redrawn', rethemeCharacters(project, new Map([['midline', g]])), 1);
yes('its picture takes the new theme color', svgOf((project.slides[0].layers[0].blocks[0].props as { src: string }).src).includes('fill="#00cc88"'));
eq('the character still names the theme color', (project.slides[0].layers[0].blocks[0].props as { character: { colors: Record<string, string> } }).character.colors.top, 'theme:accent2');
eq('a character in plain colors is left alone', (project.slides[0].layers[0].blocks[1].props as { src: string }).src, before);

// ---- shoes are in front of the legs ------------------------------------------------------
const svg = g.render({ ...base, colors: { ...base.colors, shoes: '#e5484d' } });
const legs = svg.slice(svg.indexOf('data-part="legs"'));
yes('shoes are drawn after the legs (in front)', legs.lastIndexOf('fill="#e5484d"') > legs.lastIndexOf('M139 474'));

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
