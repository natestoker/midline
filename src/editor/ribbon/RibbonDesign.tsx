import { useProjectStore, useCurrentSlide } from '../../state/projectStore';
import { useUiStore } from '../../state/uiStore';
import { THEME_PRESETS } from '../../shared/theme';
import { applyThemePreset, themePresetInUse } from '../themePreset';
import { Lucide } from '../lucide';

// How the course looks: the slide's layout and the course's theme. Themes are
// shown as swatches with the slide still in view, so a click shows the result.
export function RibbonDesign() {
  const theme = useProjectStore((s) => s.project.theme);
  const slide = useCurrentSlide();
  const setTool = useUiStore((s) => s.setTool);
  const inUse = themePresetInUse(theme);
  return (
    <>
      <div className="ribbon-group">
        <div className="ribbon-items">
          <button className="rbn-course-btn" disabled={!!slide.master} title={slide.master ? 'Open a slide first: masters have no designs' : 'The same words in other layouts'} onClick={() => setTool('changeDesign')}>
            <Lucide name="layout-list" size={18} /><span>Change design</span>
          </button>
          <button className="rbn-course-btn" title="Add a slide with a layout already on it" onClick={() => setTool('newSlide')}>
            <Lucide name="panels-top-left" size={18} /><span>Ready-made slide</span>
          </button>
        </div>
        <span className="ribbon-group-title">Slide</span>
      </div>

      <div className="ribbon-group">
        <div className="ribbon-items">
          <div className="rbn-themes" role="group" aria-label="Course theme">
            {THEME_PRESETS.map((pr) => (
              <button key={pr.id} className={`rbn-theme${inUse === pr.id ? ' on' : ''}`} aria-pressed={inUse === pr.id}
                title={`${pr.name}: colors and fonts for the whole course (${pr.fonts.heading === pr.fonts.body ? pr.fonts.body : `${pr.fonts.heading} and ${pr.fonts.body}`})`}
                onClick={() => applyThemePreset(pr.id)}>
                <span className="rbn-theme-swatches" aria-hidden="true">
                  {([pr.colors.dk2, pr.colors.accent1, pr.colors.accent2, pr.colors.accent3, pr.colors.lt2]).map((c, i) => <i key={i} style={{ background: c }} />)}
                </span>
                <span>{pr.name}</span>
              </button>
            ))}
          </div>
          <button className="rbn-course-btn" title="Set each theme color, the fonts and the accent color" onClick={() => useUiStore.getState().setCourseSettings('theme')}>
            <Lucide name="sliders-horizontal" size={18} /><span>Edit theme</span>
          </button>
        </div>
        <span className="ribbon-group-title">Course theme</span>
      </div>
    </>
  );
}
