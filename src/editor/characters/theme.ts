// Character pictures that use course theme colors (a top in Accent 2, say)
// follow the theme: when the theme's colors change, every such picture and
// its pose and face states are drawn again with the new colors. Skin tones
// never come from the theme, so they never change here.
//
// The picture itself is a fixed SVG data URL (the player and a .story only
// see that), so following the theme means redrawing it in the editor.
import type { Block, ImageProps, Project } from '../../schema/types';
import { themeColorsOf } from '../../shared/theme';
import { useProjectStore, walkBlocks } from '../../state/projectStore';
import { applyCharacter, characterView, loadCharacterGenerators, resolveCharacterColors, svgDataUrl, svgDocument, usesThemeColors, type CharacterChoice, type CharacterGenerator } from './generators';

// The viewBox of a picture's SVG, so a redraw keeps its frame.
export function pictureView(src: string): string | null {
  try {
    const svg = new TextDecoder().decode(Uint8Array.from(atob(src.split(',')[1] ?? ''), (c) => c.charCodeAt(0)));
    return /viewBox="([^"]+)"/.exec(svg)?.[1] ?? null;
  } catch {
    return null;
  }
}

// The character pictures in a project that use a theme color.
export function themedCharacterBlocks(project: Project): Block[] {
  return project.slides.flatMap((s) => s.layers.flatMap((l) => walkBlocks(l.blocks)))
    .filter((b) => b.type === 'image' && (b.props as ImageProps).character && usesThemeColors((b.props as ImageProps).character!));
}

// Draws one character picture again with the project's theme. Returns false
// when its generator isn't loaded.
export function redrawCharacter(b: Block, gens: Map<string, CharacterGenerator>, theme: Project['theme']): boolean {
  const p = b.props as ImageProps;
  const rec = p.character;
  const gen = rec && gens.get(rec.generator);
  if (!rec || !gen) return false;
  const choice: CharacterChoice = { parts: { ...rec.parts }, colors: { ...rec.colors }, flip: rec.flip, ...(rec.states && !rec.states.length ? { states: false } : {}) };
  const markup = gen.render(resolveCharacterColors(gen, choice, theme));
  const view = pictureView(p.src) ?? characterView(gen, markup);
  applyCharacter(b, gen, choice, svgDataUrl(svgDocument(markup, view, choice.flip)), view, theme);
  return true;
}

// Redraws every themed character in a project (a draft). Returns how many.
export function rethemeCharacters(project: Project, gens: Map<string, CharacterGenerator>): number {
  let n = 0;
  for (const b of themedCharacterBlocks(project)) if (redrawCharacter(b, gens, project.theme)) n++;
  return n;
}

const themeKey = (p: Project) => JSON.stringify(themeColorsOf(p.theme));

// Watches the open project: when its theme colors change (and it is the same
// project), themed characters are redrawn. The redraw is not an undo step
// of its own: undoing the theme change brings the old colors back and the
// characters are redrawn again. Returns the unsubscribe function.
export function watchCharacterTheme(): () => void {
  let id = useProjectStore.getState().project.id;
  let key = themeKey(useProjectStore.getState().project);
  let run = 0;
  return useProjectStore.subscribe((s) => {
    const p = s.project;
    if (p.id !== id) { id = p.id; key = themeKey(p); return; }
    const k = themeKey(p);
    if (k === key) return;
    key = k;
    const blocks = themedCharacterBlocks(p);
    if (!blocks.length) return;
    const mine = ++run;
    void loadCharacterGenerators(blocks.map((b) => (b.props as ImageProps).character!.generator)).then((gens) => {
      // A newer theme change, or another project, wins.
      if (mine !== run || useProjectStore.getState().project.id !== id) return;
      useProjectStore.getState().mutate((draft) => { rethemeCharacters(draft, gens); }, false);
    });
  });
}
