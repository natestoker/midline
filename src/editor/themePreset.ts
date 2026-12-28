import { useProjectStore } from '../state/projectStore';
import type { Project } from '../schema/types';
import { THEME_PRESETS, THEME_SLOTS, themeColorsOf } from '../shared/theme';
import { GOOGLE_FONTS, ensureFont } from '../shared/fonts';

// The ready-made themes, shared by the Design tab and Course settings > Theme
// so both apply the same thing and agree on which one is in use.

// The preset whose twelve colors the course has now, or '' for a custom set.
export function themePresetInUse(theme: Project['theme']): string {
  const colors = themeColorsOf(theme);
  return THEME_PRESETS.find((pr) => THEME_SLOTS.every((k) => pr.colors[k].toLowerCase() === colors[k].toLowerCase()))?.id ?? '';
}

// One undo step: colors, accent and both theme fonts.
export function applyThemePreset(id: string): void {
  const pr = THEME_PRESETS.find((x) => x.id === id);
  if (!pr) return;
  ensureFont(pr.fonts.heading); ensureFont(pr.fonts.body);
  useProjectStore.getState().mutate((p) => {
    p.theme = { ...p.theme, accent: pr.colors.accent1.toLowerCase(), colors: { ...pr.colors }, name: pr.name, fonts: { ...pr.fonts } };
    const google = [pr.fonts.heading, pr.fonts.body].filter((f) => GOOGLE_FONTS.some((g) => g.family === f));
    if (google.length) p.fonts = [...new Set([...(p.fonts ?? []), ...google])];
  });
}
