import { useEffect, useId, useRef, useState } from 'react';
import { realSlides } from '../engine/masters';
import { useProjectStore } from '../state/projectStore';
import { useUiStore, type CourseSettingsSection } from '../state/uiStore';
import { defaultPlayerSettings, uid } from '../schema/factory';
import type { BackgroundAudio, BackgroundTrack, PlayerSettings, PlayerTab, Presenter, Project, ThemeSlot } from '../schema/types';
import { THEME_PRESETS, THEME_SLOTS, THEME_SLOT_LABELS, themeColorsOf } from '../shared/theme';
import { GRADED_BLOCK_TYPES } from '../engine/scoring';
import { useFocusTrap } from '../shared/useFocusTrap';
import { ColorInput, SelectInput, TextInput } from './fields';
import { deriveAccent } from '../shared/accent';
import { EmphasisTriggerSection } from './GlobalSettings';
import { BanksEditor } from './BanksEditor';
import { QuizzesEditor } from './QuizzesEditor';
import { Lucide } from './lucide';
import { TRANSITION_OPTIONS } from '../shared/transitions';
import { GOOGLE_FONTS, SYSTEM_FONTS, ensureFont, fontStack } from '../shared/fonts';
import { LABEL_GROUPS, LABELS_EN, MORE_LANGUAGES, PLAYER_LANGUAGES, isRtlPlayer, languageLabels, type LabelKey } from '../runtime/playerLabels';

// One dialog for everything that belongs to the course as a whole: theme,
// player, resources, glossary and question banks. Settings apply as they
// change (each is one undo step), so the footer has a single Done button.

const TRANSITIONS = TRANSITION_OPTIONS;

const walk = (blocks: any[]): any[] => blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk(b.props.blocks)] : [b]));

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="cs-section">
      <h3 className="cs-label">{label}</h3>
      <div className="cs-card">{children}</div>
    </section>
  );
}

function Line({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  // The label wraps the control, so a select or input is named by its row.
  return (
    <label className="cs-line">
      <span className="cs-line-text">
        <b>{label}</b>
        {hint && <span>{hint}</span>}
      </span>
      <span className="cs-line-control">{children}</span>
    </label>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="cs-toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="cs-toggle-text"><b>{label}</b>{hint && <span>{hint}</span>}</span>
    </label>
  );
}

function Empty({ icon, title, body, children, example }: { icon: string; title: string; body: string; children: React.ReactNode; example?: React.ReactNode }) {
  return (
    <div className="cs-empty">
      <div className="cs-empty-main">
        <span className="cs-empty-icon"><Lucide name={icon} size={22} /></span>
        <h3>{title}</h3>
        <p>{body}</p>
        <div className="cs-empty-actions">{children}</div>
      </div>
      {example && <div className="cs-empty-example" aria-hidden="true">{example}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ theme
const THEME_FONT_OPTIONS = [
  { value: '', label: 'Default' },
  ...GOOGLE_FONTS.map((f) => ({ value: f.family, label: f.family })),
  ...SYSTEM_FONTS.map((f) => ({ value: f.family, label: `${f.family} (system)` }))
];
function ThemeSection() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const palette = project.theme?.palette ?? [];
  const setThemeFont = (role: 'heading' | 'body', family: string) => {
    if (family) ensureFont(family);
    mutate((p) => {
      const fonts = { ...p.theme?.fonts, [role]: family || undefined };
      if (!fonts.heading) delete fonts.heading;
      if (!fonts.body) delete fonts.body;
      p.theme = { accent: '#3ddc97', ...p.theme, fonts: fonts.heading || fonts.body ? fonts : undefined };
      if (family && GOOGLE_FONTS.some((g) => g.family === family) && !(p.fonts ?? []).includes(family)) {
        p.fonts = [...(p.fonts ?? []), family];
      }
    });
  };
  const colors = themeColorsOf(project.theme);
  const presetId = THEME_PRESETS.find((pr) => THEME_SLOTS.every((k) => pr.colors[k].toLowerCase() === colors[k].toLowerCase()))?.id ?? '';
  const applyPreset = (id: string) => {
    const pr = THEME_PRESETS.find((x) => x.id === id);
    if (!pr) return;
    ensureFont(pr.fonts.heading); ensureFont(pr.fonts.body);
    mutate((p) => {
      p.theme = { ...p.theme, accent: pr.colors.accent1.toLowerCase(), colors: { ...pr.colors }, name: pr.name, fonts: { ...pr.fonts } };
      const google = [pr.fonts.heading, pr.fonts.body].filter((f) => GOOGLE_FONTS.some((g) => g.family === f));
      if (google.length) p.fonts = [...new Set([...(p.fonts ?? []), ...google])];
    });
  };
  const setSlot = (slot: ThemeSlot, v: string) => mutate((p) => {
    const before = themeColorsOf(p.theme);
    const next = { ...before, [slot]: v.toUpperCase() };
    // The accent follows Accent 1 while the two are the same color.
    const accent = slot === 'accent1' && p.theme?.accent?.toLowerCase() === before.accent1.toLowerCase() ? v.toLowerCase() : p.theme?.accent ?? '#3ddc97';
    p.theme = { ...p.theme, accent, colors: next, name: undefined };
  });
  return (
    <>
      <Section label="Theme colors">
        <Line label="Preset" hint="Sets all twelve theme colors and both theme fonts.">
          <SelectInput
            ariaLabel="Theme preset"
            value={presetId}
            options={[{ value: '', label: project.theme?.colors ? 'Custom' : 'Choose a preset' }, ...THEME_PRESETS.map((pr) => ({ value: pr.id, label: pr.name }))]}
            onChange={applyPreset}
          />
        </Line>
        <p className="cs-hint">Objects that use a theme color change when you change it here. Saved to and opened from Storyline files.</p>
        <div className="cs-theme-colors">
          {THEME_SLOTS.map((slot) => (
            <div key={slot} className="cs-theme-slot">
              <span className="cs-theme-slot-name">{THEME_SLOT_LABELS[slot]}</span>
              <ColorInput themeRefs={false} themeMenu={false} ariaLabel={`Theme color ${THEME_SLOT_LABELS[slot]}`} value={colors[slot].toLowerCase()} onChange={(v) => setSlot(slot, v)} />
            </div>
          ))}
        </div>
      </Section>
      <Section label="Accent">
        <Line label="Accent color" hint="Recolors the editor and the player. Kept readable automatically.">
          <ColorInput
            themeRefs={false}
            ariaLabel="Accent color"
            value={project.theme?.accent ?? '#3ddc97'}
            onChange={(v) => mutate((p) => { p.theme = { ...p.theme, accent: v }; })}
          />
        </Line>
      </Section>
      <Section label="Brand colors">
        <div className="cs-line">
          <div className="cs-line-text"><b>Swatches</b><span>Shown in every color picker.</span></div>
          <div className="cs-swatches">
            {palette.map((c, i) => (
              <span key={i} className="cs-swatch" style={{ background: c }}>
                <input
                  type="color" aria-label={`Brand color ${i + 1}`} value={/^#[0-9a-fA-F]{6}$/.test(c) ? c : '#3ddc97'}
                  onChange={(e) => mutate((p) => { if (p.theme?.palette) p.theme.palette[i] = e.target.value; })}
                />
                <button
                  type="button" className="cs-swatch-x" aria-label={`Remove brand color ${c}`} title="Remove"
                  onClick={() => mutate((p) => { if (p.theme?.palette) p.theme.palette = p.theme.palette.filter((_, j) => j !== i); })}
                ><Lucide name="x" size={10} /></button>
              </span>
            ))}
            <button
              type="button" className="cs-swatch add" aria-label="Add a brand color" title="Add a brand color"
              onClick={() => mutate((p) => { p.theme = p.theme ?? { accent: '#3ddc97' }; p.theme.palette = [...(p.theme.palette ?? []), '#5b8def']; })}
            ><Lucide name="plus" size={14} /></button>
          </div>
        </div>
      </Section>
      <Section label="Fonts">
        <Line label="Heading font" hint="Used by headings in text boxes that have no font of their own.">
          <SelectInput value={project.theme?.fonts?.heading ?? ''} options={THEME_FONT_OPTIONS} onChange={(v) => setThemeFont('heading', v)} />
        </Line>
        <Line label="Body font" hint="Used by all other text in text boxes that have no font of their own.">
          <SelectInput value={project.theme?.fonts?.body ?? ''} options={THEME_FONT_OPTIONS} onChange={(v) => setThemeFont('body', v)} />
        </Line>
      </Section>
      <Section label="Slides">
        <Line label="Default slide transition" hint="A slide can override this in its own settings.">
          <SelectInput
            value={project.slideTransition ?? 'none'}
            options={TRANSITIONS}
            onChange={(v) => mutate((p) => { p.slideTransition = v === 'none' ? undefined : (v as 'fade'); })}
          />
        </Line>
      </Section>
    </>
  );
}

// ----------------------------------------------------------------- player
function PlayerPreview({ player, accent: picked, slideName, total }: { player: PlayerSettings; accent: string; slideName: string; total: number }) {
  const light = player.chrome === 'light';
  // As in the player: button fills use the accent made readable on dark.
  const accent = deriveAccent(picked)['--accent'];
  const text = light ? picked : accent;
  const radius = player.buttonShape === 'pill' ? 999 : player.buttonShape === 'square' ? 2 : 6;
  const outline = player.buttonStyle === 'outline';
  const btn = (label: string, primary: boolean) => (
    <span
      className={`cs-pv-btn player-chrome-btn${primary ? ' accent' : ''}`}
      style={{
        borderRadius: radius,
        background: primary && !outline ? accent : 'transparent',
        color: primary ? (outline ? text : '#06150d') : light ? '#333' : '#cfd6d1',
        borderColor: primary ? accent : light ? '#b9c2bc' : '#3b463f'
      }}
    >{label}</span>
  );
  const nav = (
    <span className="cs-pv-nav">
      {player.back.show && btn(player.back.label || 'Back', false)}
      {player.submit.show && btn(player.submit.label || 'Submit', true)}
      {player.next.show && btn(player.next.label || 'Next', true)}
    </span>
  );
  const caption = <span className="cs-pv-caption">{slideName} · 1 / {total}</span>;
  return (
    // The real player's effect classes, so the hover effect works under the
    // pointer here and the Next / Submit emphasis plays, without opening
    // Preview.
    <div
      className={`cs-pv${light ? '' : ' dark-scope'} btnfx-hover-${player.buttonHover ?? 'none'} btnfx-emph-${player.buttonEmphasis ?? 'none'}`}
      style={{ background: light ? '#eef1ee' : '#0d100e', ['--player-accent' as string]: accent, ...(player.font ? { fontFamily: fontStack(player.font) } : {}) } as React.CSSProperties}
      aria-hidden="true"
    >
      {player.titlePosition === 'top' && <div className="cs-pv-title" style={{ color: text }}>Course title</div>}
      <div className="cs-pv-stage" style={player.pageColor ? { background: player.pageColor } : undefined}>
        {player.menu.show && <span className="cs-pv-menu" style={{ borderColor: light ? '#b9c2bc' : '#3b463f' }}><Lucide name="layout-list" size={12} /></span>}
        <span className="cs-pv-slide" />
      </div>
      {player.progressBar && <div className="cs-pv-progress"><span style={{ background: accent }} /></div>}
      <div className="cs-pv-bar" style={{ color: light ? '#333' : '#cfd6d1', flexDirection: player.navPosition === 'left' ? 'row-reverse' : 'row' }}>
        {player.titlePosition !== 'hidden' && player.titlePosition !== 'top' ? caption : <span />}
        {nav}
      </div>
    </div>
  );
}

// The author's own player tabs: each opens a web page or a lightbox slide.
function CustomTabsSection({ player, set }: { player: PlayerSettings; set: (fn: (pl: PlayerSettings) => void) => void }) {
  const slides = useProjectStore((s) => s.project.slides);
  const lightboxes = slides.filter((x) => x.lightbox);
  const tabs = player.tabs ?? [];
  const update = (id: string, patch: Partial<PlayerTab>) => set((pl) => {
    const tb = pl.tabs?.find((x) => x.id === id);
    if (tb) Object.assign(tb, patch);
  });
  return (
    <Section label="Custom tabs">
      {tabs.map((tb, i) => (
        <div key={tb.id} className="cs-tab-row" role="group" aria-label={`Tab ${i + 1}`}>
          <TextInput ariaLabel={`Tab ${i + 1} label`} value={tb.label} onChange={(v) => update(tb.id, { label: v })} />
          <select className="input" aria-label={`Tab ${i + 1} opens`} value={tb.slideId !== undefined ? 'slide' : 'url'}
            onChange={(e) => update(tb.id, e.target.value === 'slide' ? { url: undefined, slideId: lightboxes[0]?.id ?? '' } : { slideId: undefined, url: 'https://' })}>
            <option value="url">A web page</option>
            <option value="slide" disabled={!lightboxes.length}>A lightbox slide</option>
          </select>
          {tb.slideId !== undefined
            ? (
              <select className="input" aria-label={`Tab ${i + 1} slide`} value={tb.slideId} onChange={(e) => update(tb.id, { slideId: e.target.value })}>
                {!lightboxes.some((x) => x.id === tb.slideId) && <option value={tb.slideId}>Choose a slide</option>}
                {lightboxes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            )
            : <TextInput ariaLabel={`Tab ${i + 1} address`} value={tb.url ?? ''} onChange={(v) => update(tb.id, { url: v })} />}
          <button type="button" className="cs-icon-btn danger" aria-label={`Remove tab ${tb.label || i + 1}`} title="Remove"
            onClick={() => set((pl) => { pl.tabs = (pl.tabs ?? []).filter((x) => x.id !== tb.id); if (!pl.tabs.length) pl.tabs = undefined; })}>
            <Lucide name="trash-2" size={15} />
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost cs-inline" onClick={() => set((pl) => { pl.tabs = [...(pl.tabs ?? []), { id: uid('tab'), label: 'New tab', url: 'https://' }]; })}>
        <Lucide name="plus" size={14} /> Add a tab
      </button>
      <p className="cs-note">Tabs sit beside Notes and Resources. A lightbox slide opens over the course; mark a slide as a lightbox in its slide settings.</p>
    </Section>
  );
}

function LogoLine({ logo, alt, onChange, onAlt }: { logo?: string; alt?: string; onChange: (v: string | undefined) => void; onAlt: (v: string | undefined) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const onFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => onChange(String(reader.result));
    reader.readAsDataURL(file);
  };
  return (
    <div className="cs-line">
      <div className="cs-line-text"><b>Logo</b><span>At the top of the course menu</span></div>
      <div className="cs-line-control cs-logo">
        <input ref={fileRef} type="file" accept="image/*" hidden aria-label="Logo image" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
        {logo && <img src={logo} alt="" className="cs-logo-img" />}
        <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>{logo ? 'Replace' : 'Add a logo'}</button>
        {logo && <button type="button" className="btn btn-ghost" onClick={() => onChange(undefined)}>Remove logo</button>}
        {logo && <label className="cs-field"><span>Description for screen readers</span><TextInput value={alt ?? ''} placeholder="Leave empty if it is decoration" onChange={(v) => onAlt(v || undefined)} /></label>}
      </div>
    </div>
  );
}

// The presenter card: shown in the course menu once there is a name.
function PresenterLines({ presenter, onChange }: { presenter?: Presenter; onChange: (v: Presenter | undefined) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const patch = (p: Partial<Presenter>) => {
    const next: Presenter = { name: '', ...presenter, ...p };
    (Object.keys(next) as (keyof Presenter)[]).forEach((k) => { if (k !== 'name' && !next[k]) delete next[k]; });
    // Nothing left: drop the setting instead of keeping an empty card.
    onChange(next.name || next.title || next.bio || next.email || next.photo ? next : undefined);
  };
  const onFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => patch({ photo: String(reader.result) });
    reader.readAsDataURL(file);
  };
  return (
    <>
      <Line label="Presenter name" hint="Shows a presenter card in the course menu">
        <TextInput value={presenter?.name ?? ''} onChange={(v) => patch({ name: v })} />
      </Line>
      {presenter && (
        <>
          <Line label="Presenter job title"><TextInput value={presenter.title ?? ''} onChange={(v) => patch({ title: v })} /></Line>
          <Line label="Presenter bio" hint="Learners open the card to read it">
            <textarea className="input textarea" rows={3} value={presenter.bio ?? ''} onChange={(e) => patch({ bio: e.target.value })} />
          </Line>
          <Line label="Presenter email"><TextInput value={presenter.email ?? ''} onChange={(v) => patch({ email: v })} /></Line>
          <div className="cs-line">
            <div className="cs-line-text"><b>Presenter photo</b></div>
            <div className="cs-line-control cs-logo">
              <input ref={fileRef} type="file" accept="image/*" hidden aria-label="Presenter photo image" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
              {presenter.photo && <img src={presenter.photo} alt="" className="cs-logo-img" />}
              <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>{presenter.photo ? 'Replace photo' : 'Add a photo'}</button>
              {presenter.photo && <button type="button" className="btn btn-ghost" onClick={() => patch({ photo: undefined })}>Remove photo</button>}
            </div>
          </div>
        </>
      )}
    </>
  );
}

function PlayerSection() {
  const mutate = useProjectStore((s) => s.mutate);
  const project = useProjectStore((s) => s.project);
  const player = project.player ?? defaultPlayerSettings();
  const set = (fn: (pl: PlayerSettings) => void) => mutate((p) => { p.player = p.player ?? defaultPlayerSettings(); fn(p.player); });
  const accent = player.accent ?? project.theme?.accent ?? '#3ddc97';
  // Caption look: undefined fields fall back to the default style, and an
  // all-default style is removed.
  const setCap = (patch: Partial<NonNullable<PlayerSettings['captionStyle']>>) => set((pl) => {
    const next: Record<string, unknown> = { ...(pl.captionStyle ?? {}), ...patch };
    Object.keys(next).forEach((k) => next[k] === undefined && delete next[k]);
    pl.captionStyle = Object.keys(next).length ? next : undefined;
  });
  const setPlayerFont = (family: string) => {
    if (family) ensureFont(family);
    mutate((p) => {
      p.player = p.player ?? defaultPlayerSettings();
      p.player.font = family || undefined;
      // Listing it with the course's fonts is what gets it loaded in a
      // published course.
      if (family && GOOGLE_FONTS.some((g) => g.family === family) && !(p.fonts ?? []).includes(family)) {
        p.fonts = [...(p.fonts ?? []), family];
      }
    });
  };
  const select = (value: string, options: [string, string][], onChange: (v: string) => void) => (
    <SelectInput value={value} options={options.map(([v, l]) => ({ value: v, label: l }))} onChange={onChange} />
  );
  return (
    <div className="cs-split">
      <div className="cs-split-main">
        <Section label="Navigation buttons">
          <div className="cs-navgrid" role="group" aria-label="Navigation buttons">
            <span className="cs-navgrid-h">Show</span><span className="cs-navgrid-h">Button</span><span className="cs-navgrid-h">Label learners see</span>
            {(['back', 'next', 'submit'] as const).map((key) => (
              <div key={key} className="cs-navrow">
                <input
                  type="checkbox" aria-label={`Show the ${key} button`} checked={player[key].show}
                  onChange={(e) => set((pl) => { pl[key] = { ...pl[key], show: e.target.checked }; })}
                />
                <span className="cs-navname">{key[0].toUpperCase() + key.slice(1)}</span>
                <TextInput ariaLabel={`Label for the ${key} button`} value={player[key].label} onChange={(v) => set((pl) => { pl[key] = { ...pl[key], label: v }; })} />
              </div>
            ))}
          </div>
        </Section>
        <Section label="Controls">
          <Toggle label="Menu button" hint="Opens the slide list" checked={player.menu.show} onChange={(v) => set((pl) => { pl.menu.show = v; })} />
          {player.menu.show && (
            <Toggle label="Lock menu" hint="View only, no jumping ahead" checked={player.menu.locked ?? false} onChange={(v) => set((pl) => { pl.menu.locked = v || undefined; })} />
          )}
          {player.menu.show && (
            <Toggle label="Search in the menu" hint="Finds slides by title, text and notes" checked={player.menu.search ?? false} onChange={(v) => set((pl) => { pl.menu.search = v || undefined; })} />
          )}
          {player.menu.show && (
            <Toggle label="Menu open at the start" hint="Not on phones, where it would cover the slide" checked={player.menu.open ?? false} onChange={(v) => set((pl) => { pl.menu.open = v || undefined; })} />
          )}
          {player.menu.show && (
            <Toggle label="Numbers in the menu" checked={player.menu.numbers ?? true} onChange={(v) => set((pl) => { pl.menu.numbers = v ? undefined : false; })} />
          )}
          <Toggle label="Play and pause button" hint="On slides with a timeline" checked={player.playPause ?? true} onChange={(v) => set((pl) => { pl.playPause = v ? undefined : false; })} />
          <Toggle label="Replay button" hint="On slides with a timeline; plays the slide from the start again" checked={player.replay ?? false} onChange={(v) => set((pl) => { pl.replay = v || undefined; })} />
          <Toggle label="Course progress bar" checked={player.progressBar ?? false} onChange={(v) => set((pl) => { pl.progressBar = v || undefined; })} />
          <Toggle label="Closed captions button" hint="Only on slides that have captions" checked={player.captionsButton ?? true} onChange={(v) => set((pl) => { pl.captionsButton = v; })} />
          <Toggle label="Volume" hint="Mute and a volume slider" checked={player.volume ?? false} onChange={(v) => set((pl) => { pl.volume = v || undefined; })} />
          <Toggle label="Playback speed" hint="0.75x to 2x, for the timeline and all media" checked={player.speed ?? false} onChange={(v) => set((pl) => { pl.speed = v || undefined; })} />
          <Toggle label="Full screen button" checked={player.fullscreen ?? false} onChange={(v) => set((pl) => { pl.fullscreen = v || undefined; })} />
          <Toggle label="Notes tab" hint="Shows each slide's notes" checked={player.notes ?? false} onChange={(v) => set((pl) => { pl.notes = v || undefined; })} />
          <Toggle label="Transcript tab" hint="The slide's captions as text, on slides that have captions" checked={player.transcript ?? false} onChange={(v) => set((pl) => { pl.transcript = v || undefined; })} />
          <label className="cs-field">
            <span>Seekbar</span>
            <select className="input" value={player.seekbar ?? 'drag'} onChange={(e) => set((pl) => { const v = e.target.value as NonNullable<typeof pl.seekbar>; pl.seekbar = v === 'drag' ? undefined : v; })}>
              <option value="drag">Learners can drag it</option>
              <option value="readonly">Read-only</option>
              <option value="afterComplete">Can drag once the slide has played</option>
              <option value="hidden">Hidden</option>
            </select>
          </label>
          <Toggle label="Swipe for Next and Back" hint="On touch screens" checked={player.swipe ?? false} onChange={(v) => set((pl) => { pl.swipe = v || undefined; })} />
          <Line label="When a learner comes back" hint="To a course with saved progress">{select(player.resume ?? 'always', [['always', 'Pick up where they left off'], ['prompt', 'Ask them'], ['never', 'Start over']], (v) => set((pl) => { pl.resume = v === 'always' ? undefined : (v as 'prompt'); }))}</Line>
        </Section>
        <Section label="Accessibility">
          <Toggle label="Accessibility menu" hint="Learners can turn keyboard shortcuts off, reduce motion and enlarge captions" checked={player.accessibilityMenu ?? false} onChange={(v) => set((pl) => { pl.accessibilityMenu = v || undefined; })} />
          <div className="cs-line">
            <div className="cs-line-text"><b>Focus outline color</b><span>The ring round whatever has keyboard focus</span></div>
            <div className="cs-line-control">
              <ColorInput themeRefs={false} ariaLabel="Focus outline color" value={player.focusColor ?? '#3ddc97'} onChange={(v) => set((pl) => { pl.focusColor = v.toLowerCase() === '#3ddc97' ? undefined : v; })} />
              {player.focusColor && <button type="button" className="btn btn-ghost" onClick={() => set((pl) => { pl.focusColor = undefined; })}>Default</button>}
            </div>
          </div>
        </Section>
        <CustomTabsSection player={player} set={set} />
        <Section label="Captions">
          <Line label="Caption position">{select(player.captionStyle?.position ?? 'bottom', [['bottom', 'Bottom of the slide'], ['top', 'Top of the slide']], (v) => setCap({ position: v === 'top' ? 'top' : undefined }))}</Line>
          <Line label="Caption size">{select(String(player.captionStyle?.size ?? 17), [['14', 'Small'], ['17', 'Medium'], ['22', 'Large'], ['28', 'Extra large']], (v) => setCap({ size: v === '17' ? undefined : Number(v) }))}</Line>
          <div className="cs-line">
            <div className="cs-line-text"><b>Text color</b></div>
            <div className="cs-line-control"><ColorInput themeRefs={false} ariaLabel="Caption text color" value={player.captionStyle?.color ?? '#ffffff'} onChange={(v) => setCap({ color: v.toLowerCase() === '#ffffff' ? undefined : v })} /></div>
          </div>
          <div className="cs-line">
            <div className="cs-line-text"><b>Caption box color</b></div>
            <div className="cs-line-control"><ColorInput themeRefs={false} ariaLabel="Caption box color" value={player.captionStyle?.background ?? '#000000'} onChange={(v) => setCap({ background: v.toLowerCase() === '#000000' ? undefined : v })} /></div>
          </div>
          <Line label="Caption box opacity">{select(String(player.captionStyle?.opacity ?? 0.78), [['0', 'None'], ['0.5', '50%'], ['0.78', '78%'], ['1', 'Solid']], (v) => setCap({ opacity: v === '0.78' ? undefined : Number(v) }))}</Line>
        </Section>
        <Section label="Appearance">
          <Line label="Chrome">{select(player.chrome ?? 'dark', [['dark', 'Dark'], ['light', 'Light'], ['minimal', 'Minimal']], (v) => set((pl) => { pl.chrome = v as 'dark'; }))}</Line>
          <div className="cs-line">
            <div className="cs-line-text"><b>Color behind the slide</b><span>{player.pageColor ? 'A color of its own.' : 'Goes with the chrome.'}</span></div>
            <div className="cs-line-control cs-accent-override">
              {player.pageColor
                ? <><ColorInput themeRefs={false} ariaLabel="Color behind the slide" value={player.pageColor} onChange={(v) => set((pl) => { pl.pageColor = v; })} /><button type="button" className="btn btn-ghost" onClick={() => set((pl) => { pl.pageColor = undefined; })}>Default</button></>
                : <button type="button" className="btn btn-ghost" onClick={() => set((pl) => { pl.pageColor = pl.chrome === 'light' ? '#ffffff' : '#282828'; })}>Pick a color</button>}
            </div>
          </div>
          <Line label="Player font" hint="For the buttons, menu and panels. Slides keep their own fonts">
            <SelectInput ariaLabel="Player font" value={player.font ?? ''} options={THEME_FONT_OPTIONS} onChange={setPlayerFont} />
          </Line>
          <Line label="Button shape">{select(player.buttonShape ?? 'rounded', [['rounded', 'Rounded'], ['pill', 'Pill'], ['square', 'Square']], (v) => set((pl) => { pl.buttonShape = v as 'rounded'; }))}</Line>
          <Line label="Button style">{select(player.buttonStyle ?? 'solid', [['solid', 'Solid'], ['outline', 'Outline']], (v) => set((pl) => { pl.buttonStyle = v as 'solid'; }))}</Line>
          <Line label="Hover effect">{select(player.buttonHover ?? 'none', [['none', 'None'], ['lift', 'Lift'], ['glow', 'Glow'], ['scale', 'Scale'], ['brightness', 'Brighten']], (v) => set((pl) => { pl.buttonHover = v === 'none' ? undefined : (v as 'lift'); }))}</Line>
          <Line label="Next / Submit emphasis">{select(player.buttonEmphasis ?? 'none', [['none', 'None'], ['pulse', 'Pulse'], ['glow', 'Glow']], (v) => set((pl) => { pl.buttonEmphasis = v === 'none' ? undefined : (v as 'pulse'); }))}</Line>
          {player.buttonEmphasis && player.buttonEmphasis !== 'none' && (
            <div className="cs-nested"><EmphasisTriggerSection player={player} mutate={mutate as (fn: (p: Project) => void, history?: boolean) => void} /></div>
          )}
          <Line label="Timed quiz clock">{select(player.timerFormat ?? 'remaining', [['remaining', 'Time left'], ['elapsed', 'Time used'], ['totalElapsed', 'Time used out of the limit'], ['none', 'Hidden']], (v) => set((pl) => { if (v === 'remaining') delete pl.timerFormat; else pl.timerFormat = v as 'elapsed' | 'totalElapsed' | 'none'; }))}</Line>
          <Line label="Button position">{select(player.navPosition ?? 'right', [['right', 'Bottom bar, right'], ['left', 'Bottom bar, left']], (v) => set((pl) => { pl.navPosition = v === 'right' ? undefined : 'left'; }))}</Line>
          <Line label="Player size">{select(player.size ?? 'fill', [['fill', 'Fill the window'], ['optimal', 'Never larger than the slide']], (v) => set((pl) => { pl.size = v === 'fill' ? undefined : 'optimal'; }))}</Line>
          <LogoLine logo={player.logo} alt={player.logoAlt} onChange={(v) => set((pl) => { pl.logo = v; if (!v) delete pl.logoAlt; })} onAlt={(v) => set((pl) => { pl.logoAlt = v; })} />
          <PresenterLines presenter={player.presenter} onChange={(v) => set((pl) => { pl.presenter = v; })} />
          <Line label="Course title">{select(player.titlePosition ?? 'bottom', [['bottom', 'Bottom bar'], ['top', 'Title bar above the slide'], ['hidden', 'Hidden']], (v) => set((pl) => { pl.titlePosition = v === 'bottom' ? undefined : (v as 'top'); }))}</Line>
          <div className="cs-line">
            <div className="cs-line-text"><b>Accent</b><span>{player.accent ? 'A color just for the player.' : 'Uses the course accent (Theme).'}</span></div>
            <div className="cs-line-control cs-accent-override">
              {player.accent
                ? <><ColorInput themeRefs={false} ariaLabel="Player accent color" value={player.accent} onChange={(v) => set((pl) => { pl.accent = v; })} /><button type="button" className="btn btn-ghost" onClick={() => set((pl) => { pl.accent = undefined; })}>Use course accent</button></>
                : <button type="button" className="btn btn-ghost" onClick={() => set((pl) => { pl.accent = project.theme?.accent ?? '#3ddc97'; })}>Use a different color</button>}
            </div>
          </div>
        </Section>
        <TextLabelsSection player={player} set={set} />
        <p className="cs-note">Triggers can also enable or disable Next, Back and Submit on a single slide.</p>
      </div>
      <aside className="cs-split-side">
        <h3 className="cs-label">Live preview</h3>
        <PlayerPreview player={player} accent={accent} slideName={project.slides[0]?.name ?? 'Slide'} total={realSlides(project).length} />
        <p className="cs-note">Updates as settings change. Point at the buttons to try the hover effect; the Next / Submit emphasis plays here all the time.</p>
        <button type="button" className="btn btn-ghost cs-pv-try" onClick={() => { useUiStore.getState().setCourseSettings(null); useUiStore.getState().setPreviewPhone(false); useUiStore.getState().setPreviewOpen(true, project.slides[0]?.id ?? null); }}>
          <Lucide name="play" size={13} /> Try it in Preview
        </button>
      </aside>
    </div>
  );
}

// ------------------------------------------------------------ text labels
// The player's own words: a language, plus the author's wording by key.
function TextLabelsSection({ player, set }: { player: PlayerSettings; set: (fn: (pl: PlayerSettings) => void) => void }) {
  const lang = player.language ?? 'en';
  const base = languageLabels(lang);
  const own = player.labels ?? {};
  const changed = Object.keys(own).filter((k) => own[k]?.trim()).length;
  const setLanguage = (code: string) => set((pl) => {
    const before = languageLabels(pl.language);
    const after = languageLabels(code);
    // Button labels still on the old language's words follow the new one;
    // wording the author typed stays.
    for (const k of ['next', 'back', 'submit'] as const) {
      if (!pl[k].label.trim() || pl[k].label === before[k] || pl[k].label === LABELS_EN[k]) pl[k] = { ...pl[k], label: after[k] };
    }
    pl.language = code === 'en' ? undefined : code;
  });
  const setLabel = (k: LabelKey, v: string) => set((pl) => {
    const next = { ...(pl.labels ?? {}) };
    if (v.trim()) next[k] = v; else delete next[k];
    pl.labels = Object.keys(next).length ? next : undefined;
  });
  return (
    <Section label="Text labels">
      <Line label="Player language" hint="The words the player shows and reads out: menu, controls, prompts and the printed results.">
        <SelectInput value={lang} options={[...PLAYER_LANGUAGES, ...MORE_LANGUAGES.filter((l) => l.code === lang)].map((l) => ({ value: l.code, label: l.name }))} onChange={setLanguage} />
      </Line>
      <Line label="Player direction" hint="Right to left mirrors the player for Arabic and Hebrew. Slides keep their own layout.">
        <SelectInput
          value={player.rtl === true ? 'rtl' : player.rtl === false ? 'ltr' : 'auto'}
          options={[
            { value: 'auto', label: `Follow the language (${isRtlPlayer({ language: player.language }) ? 'right to left' : 'left to right'})` },
            { value: 'ltr', label: 'Left to right' },
            { value: 'rtl', label: 'Right to left' }
          ]}
          onChange={(v) => set((pl) => { pl.rtl = v === 'rtl' ? true : v === 'ltr' ? false : undefined; })}
        />
      </Line>
      <details className="cs-labels">
        <summary>Change the wording{changed ? ` (${changed} changed)` : ''}</summary>
        <p className="cs-note">Leave a box empty to use the language's own wording. Words in braces, like {'{n}'}, are filled in by the player.</p>
        {LABEL_GROUPS.map((g) => (
          <div key={g.title} className="cs-labels-group" role="group" aria-label={g.title}>
            <h4 className="cs-labels-title">{g.title}</h4>
            {g.keys.filter((k) => !['next', 'back', 'submit'].includes(k)).map((k) => (
              <div key={k} className="cs-labels-row">
                <span className="cs-labels-en">{LABELS_EN[k]}</span>
                <TextInput ariaLabel={`Wording for "${LABELS_EN[k]}"`} value={own[k] ?? ''} placeholder={base[k]} onChange={(v) => setLabel(k, v)} />
              </div>
            ))}
          </div>
        ))}
      </details>
    </Section>
  );
}

// -------------------------------------------------------------- resources
function bytesOf(url: string): number | null {
  if (!url.startsWith('data:')) return null;
  const i = url.indexOf(',');
  return i < 0 ? null : Math.round((url.length - i - 1) * 0.75);
}
const fmt = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function ResourcesSection() {
  const resources = useProjectStore((s) => s.project.resources) ?? [];
  const mutate = useProjectStore((s) => s.mutate);
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);
  const update = (id: string, patch: Partial<{ title: string; url: string; description: string }>) =>
    mutate((p) => { const r = p.resources?.find((x) => x.id === id); if (r) Object.assign(r, patch); });
  const addLink = () => mutate((p) => { p.resources = [...(p.resources ?? []), { id: uid('res'), title: 'New resource', url: '' }]; });
  const pick = (id: string | null) => { target.current = id; fileRef.current?.click(); };
  const onFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      if (target.current) update(target.current, { url, title: file.name });
      else mutate((p) => { p.resources = [...(p.resources ?? []), { id: uid('res'), title: file.name, url }]; });
    };
    reader.readAsDataURL(file);
  };
  const input = <input ref={fileRef} type="file" hidden aria-label="Upload a resource file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />;
  if (!resources.length) {
    return (
      <>
        {input}
        <Empty
          icon="file-text" title="No resources yet"
          body="Give learners files and links to keep: a checklist, a policy, a page to report a problem. They open the list from the Resources button on any slide."
          example={<><b>Example · what learners see</b><div className="cs-ghost"><i>Phishing checklist (PDF)</i><span>212 KB</span></div><div className="cs-ghost"><i>Report a suspicious email</i><span>Link</span></div></>}
        >
          <button type="button" className="btn btn-accent" onClick={() => pick(null)}><Lucide name="upload" size={14} /> Upload a file</button>
          <button type="button" className="btn" onClick={addLink}><Lucide name="link" size={14} /> Add a link</button>
        </Empty>
      </>
    );
  }
  return (
    <>
      {input}
      <div className="cs-toolbar">
        <span className="cs-label">Shown in the player's Resources panel</span>
        <span className="cs-toolbar-actions">
          <button type="button" className="btn" onClick={() => pick(null)}><Lucide name="upload" size={14} /> Upload a file</button>
          <button type="button" className="btn" onClick={addLink}><Lucide name="link" size={14} /> Add a link</button>
        </span>
      </div>
      <div className="cs-list">
        {resources.map((r) => {
          const size = bytesOf(r.url);
          return (
            <div key={r.id} className="cs-item">
              <span className="cs-item-icon"><Lucide name={size !== null ? 'file-text' : 'link'} size={16} /></span>
              <div className="cs-item-fields">
                <label className="cs-field"><span>Title</span><TextInput value={r.title} onChange={(v) => update(r.id, { title: v })} /></label>
                {size !== null
                  ? <div className="cs-file"><span>Embedded file · {fmt(size)}</span><button type="button" className="btn btn-ghost" onClick={() => pick(r.id)}>Replace</button><button type="button" className="btn btn-ghost" onClick={() => update(r.id, { url: '' })}>Use a link instead</button></div>
                  : <label className="cs-field"><span>Link</span><TextInput value={r.url} onChange={(v) => update(r.id, { url: v })} /></label>}
                {size === null && <button type="button" className="btn btn-ghost cs-inline" onClick={() => pick(r.id)}>Upload a file instead</button>}
              </div>
              <button type="button" className="cs-icon-btn danger" aria-label={`Remove ${r.title}`} title="Remove"
                onClick={() => mutate((p) => { if (p.resources) p.resources = p.resources.filter((x) => x.id !== r.id); })}><Lucide name="trash-2" size={15} /></button>
            </div>
          );
        })}
      </div>
      <p className="cs-note">Files are embedded in the published course and count toward its size. Links need a connection.</p>
    </>
  );
}

// --------------------------------------------------------------- glossary
function GlossarySection() {
  const glossary = useProjectStore((s) => s.project.glossary) ?? [];
  const shown = useProjectStore((s) => s.project.player?.glossaryTab) !== false;
  const mutate = useProjectStore((s) => s.mutate);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const add = () => mutate((p) => { p.glossary = [...(p.glossary ?? []), { id: uid('gls'), term: '', definition: '' }]; });
  const update = (id: string, patch: Partial<{ term: string; definition: string }>) =>
    mutate((p) => { const g = p.glossary?.find((x) => x.id === id); if (g) Object.assign(g, patch); });
  const parsed = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^(.+?)\s*(?:\t|:| - | – | — )\s*(.+)$/.exec(l);
    return m ? { term: m[1].trim(), definition: m[2].trim() } : { term: l, definition: '' };
  });
  const importPaste = () => {
    mutate((p) => { p.glossary = [...(p.glossary ?? []), ...parsed.map((t) => ({ id: uid('gls'), ...t }))]; });
    setText(''); setPasting(false);
  };
  const pasteBox = pasting && (
    <div className="cs-card cs-paste">
      <label className="cs-field"><span>One term per line: "Term: definition" or "Term - definition"</span>
        <textarea className="input textarea" rows={5} value={text} autoFocus onChange={(e) => setText(e.target.value)} placeholder={'Phishing: A fake message that tries to trick you.\nSpoofing - Faking the sender of a message.'} />
      </label>
      <div className="cs-paste-actions">
        <span className="cs-note">{parsed.length} term{parsed.length === 1 ? '' : 's'} found</span>
        <button type="button" className="btn" onClick={() => { setPasting(false); setText(''); }}>Cancel</button>
        <button type="button" className="btn btn-accent" disabled={!parsed.length} onClick={importPaste}>Add {parsed.length || ''} term{parsed.length === 1 ? '' : 's'}</button>
      </div>
    </div>
  );
  if (!glossary.length) {
    return (
      <>
        <Empty
          icon="book-open" title="No terms yet"
          body="Define the words your learners might not know. They can open the list from the Glossary button on any slide."
          example={<><b>Example · what learners see</b><div className="cs-ghost col"><i>Phishing</i><span>A fake message that tries to trick you into giving something away.</span></div><div className="cs-ghost col"><i>Spoofing</i><span>Faking the sender of a message so it looks trustworthy.</span></div></>}
        >
          <button type="button" className="btn btn-accent" onClick={add}><Lucide name="plus" size={14} /> Add term</button>
          <button type="button" className="btn" onClick={() => setPasting(true)}>Paste a list</button>
        </Empty>
        {pasteBox}
      </>
    );
  }
  return (
    <>
      <div className="cs-toolbar">
        <label className="cs-check">
          <input type="checkbox" checked={shown} onChange={(e) => mutate((p) => { p.player ??= defaultPlayerSettings(); if (e.target.checked) delete p.player.glossaryTab; else p.player.glossaryTab = false; })} />
          <span>Show the Glossary button to learners</span>
        </label>
        <span className="cs-toolbar-actions">
          <button type="button" className="btn" onClick={add}><Lucide name="plus" size={14} /> Add term</button>
          <button type="button" className="btn" onClick={() => setPasting(true)}>Paste a list</button>
        </span>
      </div>
      {pasteBox}
      <div className="cs-list">
        {glossary.map((g) => (
          <div key={g.id} className="cs-item">
            <div className="cs-item-fields">
              <label className="cs-field"><span>Term</span><TextInput value={g.term} placeholder="For example, Phishing" onChange={(v) => update(g.id, { term: v })} /></label>
              <label className="cs-field"><span>Definition</span>
                <textarea className="input textarea" rows={2} value={g.definition} onChange={(e) => update(g.id, { definition: e.target.value })} />
              </label>
            </div>
            <button type="button" className="cs-icon-btn danger" aria-label={`Remove ${g.term || 'this term'}`} title="Remove"
              onClick={() => mutate((p) => { if (p.glossary) p.glossary = p.glossary.filter((x) => x.id !== g.id); })}><Lucide name="trash-2" size={15} /></button>
          </div>
        ))}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ pronunciation
function PronunciationSection() {
  const list = useProjectStore((s) => s.project.pronunciations) ?? [];
  const mutate = useProjectStore((s) => s.mutate);
  const [hearing, setHearing] = useState<string | null>(null);
  const [heard, setHeard] = useState<{ id: string; url: string } | null>(null);
  const [error, setError] = useState('');
  const add = () => mutate((p) => { p.pronunciations = [...(p.pronunciations ?? []), { id: uid('pron'), word: '', sayAs: '' }]; });
  const update = (id: string, patch: Partial<{ word: string; sayAs: string }>) =>
    mutate((p) => { const x = p.pronunciations?.find((y) => y.id === id); if (x) Object.assign(x, patch); }, false);
  const hear = async (id: string, sayAs: string) => {
    setHearing(id); setError('');
    try {
      const { previewVoice, lastUsedVoice, lastUsedSpeed } = await import('./audioBake');
      setHeard({ id, url: await previewVoice(lastUsedVoice(), undefined, lastUsedSpeed(), sayAs) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the voice.');
    } finally { setHearing(null); }
  };
  if (!list.length) {
    return (
      <Empty
        icon="audio-lines" title="No pronunciations yet"
        body="When the text-to-speech voice says a word wrong, spell it the way it sounds. Every narration you generate after that uses the new spelling. Captions and slide text keep the real word."
        example={<><b>Example</b><div className="cs-ghost"><i>SCORM</i><span>skorm</span></div><div className="cs-ghost"><i>Nguyen</i><span>win</span></div><div className="cs-ghost"><i>LMS</i><span>L M S</span></div></>}
      >
        <button type="button" className="btn btn-accent" onClick={add}><Lucide name="plus" size={14} /> Add a word</button>
      </Empty>
    );
  }
  return (
    <>
      <div className="cs-toolbar">
        <span className="cs-label">Used when you generate narration. Regenerate a slide's audio to hear a change.</span>
        <span className="cs-toolbar-actions">
          <button type="button" className="btn" onClick={add}><Lucide name="plus" size={14} /> Add a word</button>
        </span>
      </div>
      {error && <p className="cs-note" role="alert">{error}</p>}
      <div className="cs-list">
        {list.map((x, i) => (
          <div key={x.id} className="cs-item">
            <div className="cs-item-fields cs-pron-fields">
              <label className="cs-field"><span>Word or phrase</span><TextInput ariaLabel={`Word ${i + 1}`} value={x.word} onChange={(v) => update(x.id, { word: v })} /></label>
              <label className="cs-field"><span>Say it as</span><TextInput ariaLabel={`Word ${i + 1} sounds like`} value={x.sayAs} onChange={(v) => update(x.id, { sayAs: v })} /></label>
              {heard?.id === x.id && <audio src={heard.url} controls autoPlay aria-label={`How ${x.word} sounds`} />}
            </div>
            <button type="button" className="cs-icon-btn" aria-label={`Hear ${x.word || 'this word'}`} title="Hear it" disabled={!x.sayAs.trim() || hearing !== null}
              onClick={() => hear(x.id, x.sayAs)}><Lucide name="volume-2" size={15} /></button>
            <button type="button" className="cs-icon-btn danger" aria-label={`Remove ${x.word || 'this word'}`} title="Remove"
              onClick={() => mutate((p) => { if (p.pronunciations) { p.pronunciations = p.pronunciations.filter((y) => y.id !== x.id); if (!p.pronunciations.length) delete p.pronunciations; } })}><Lucide name="trash-2" size={15} /></button>
          </div>
        ))}
      </div>
      <p className="cs-note">Whole words only, upper or lower case. Spell it with ordinary letters, or with spaces between letters to have it spelled out (L M S).</p>
    </>
  );
}

// ------------------------------------------------------------------ banks
function BanksSection() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const banks = project.banks ?? [];
  const quizSlides = project.slides.filter((s) => !s.lightbox && !s.master && s.layers.some((l) => walk(l.blocks).some((b) => (GRADED_BLOCK_TYPES as readonly string[]).includes(b.type))));
  const newBank = (slideIds: string[]) => mutate((p) => { p.banks = [...(p.banks ?? []), { id: uid('bank'), name: `Bank ${(p.banks?.length ?? 0) + 1}`, slideIds, draw: 0, shuffle: slideIds.length > 1 }]; });
  if (!banks.length) {
    return (
      <Empty
        icon="shuffle" title="No question banks yet"
        body="A bank is a pool of slides. Each learner gets a random set from it, so every attempt is different. The score counts only the questions a learner was given."
        example={<><b>Example · a bank</b><div className="cs-ghost"><i>Red flags</i><span>draw 3 of 8</span></div></>}
      >
        <button type="button" className="btn btn-accent" onClick={() => newBank([])}><Lucide name="plus" size={14} /> New bank</button>
        {quizSlides.length > 0 && (
          <button type="button" className="btn" onClick={() => newBank(quizSlides.map((s) => s.id))}>
            Start from this course's {quizSlides.length} quiz slide{quizSlides.length === 1 ? '' : 's'}
          </button>
        )}
      </Empty>
    );
  }
  return <div className="cs-banks"><BanksEditor /></div>;
}

// ------------------------------------------------------------------ background audio
const readAudio = (f: File) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => no(r.error);
  r.readAsDataURL(f);
});

function BackgroundSection() {
  const bg = useProjectStore((s) => s.project.backgroundAudio);
  const mutate = useProjectStore((s) => s.mutate);
  const pick = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState('');
  const edit = (fn: (b: BackgroundAudio) => void) => mutate((p) => { if (p.backgroundAudio) fn(p.backgroundAudio); });
  const add = async (files: File[]) => {
    const tracks: BackgroundTrack[] = [];
    const bad: string[] = [];
    for (const f of files) {
      try { tracks.push({ id: uid('trk'), name: f.name.replace(/\.[^.]+$/, ''), src: await readAudio(f) }); } catch { bad.push(f.name); }
    }
    setFailed(bad.length ? `Could not read ${bad.join(', ')}.` : '');
    if (!tracks.length) return;
    mutate((p) => {
      if (p.backgroundAudio) p.backgroundAudio.tracks.push(...tracks);
      else p.backgroundAudio = { tracks, volume: 0.5, loop: true, fade: true, duck: true, pauseForVideo: true, autoplay: true };
    });
  };
  const move = (i: number, by: number) => edit((b) => { const [t] = b.tracks.splice(i, 1); b.tracks.splice(i + by, 0, t); });
  const picker = (
    <input ref={pick} type="file" accept="audio/*" multiple hidden aria-label="Add background tracks"
      onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void add(files); }} />
  );
  const button = <button type="button" className="btn btn-accent" onClick={() => pick.current?.click()}><Lucide name="plus" size={14} /> Add tracks</button>;
  if (!bg?.tracks.length) {
    return (
      <>
        <Empty
          icon="music" title="No background audio yet"
          body="Tracks here play behind the whole course and carry on from slide to slide. They can get quieter when a slide has its own audio."
          example={<><b>Example · a playlist</b><div className="cs-ghost"><i>Calm intro</i><span>2:10</span></div><div className="cs-ghost"><i>Soft piano</i><span>3:05</span></div></>}
        >{button}</Empty>
        {picker}
        {failed && <p className="cs-note" role="alert">{failed}</p>}
      </>
    );
  }
  return (
    <>
      <div className="cs-toolbar">
        <span className="cs-label">Tracks, in the order they play</span>
        <span className="cs-toolbar-actions">{button}</span>
      </div>
      {picker}
      {failed && <p className="cs-note" role="alert">{failed}</p>}
      <div className="cs-list">
        {bg.tracks.map((t, i) => (
          <div key={t.id} className="cs-item">
            <div className="cs-item-fields">
              <label className="cs-field"><span>Name</span><TextInput value={t.name} onChange={(v) => edit((b) => { b.tracks[i].name = v; })} /></label>
              <audio controls preload="metadata" src={t.src} aria-label={`Listen to ${t.name || 'this track'}`} />
            </div>
            <button type="button" className="cs-icon-btn" disabled={i === 0} aria-label={`Move ${t.name || 'this track'} up`} title="Move up" onClick={() => move(i, -1)}><Lucide name="arrow-up" size={15} /></button>
            <button type="button" className="cs-icon-btn" disabled={i === bg.tracks.length - 1} aria-label={`Move ${t.name || 'this track'} down`} title="Move down" onClick={() => move(i, 1)}><Lucide name="arrow-down" size={15} /></button>
            <button type="button" className="cs-icon-btn danger" aria-label={`Remove ${t.name || 'this track'}`} title="Remove"
              onClick={() => mutate((p) => { if (!p.backgroundAudio) return; p.backgroundAudio.tracks.splice(i, 1); if (!p.backgroundAudio.tracks.length) delete p.backgroundAudio; })}><Lucide name="trash-2" size={15} /></button>
          </div>
        ))}
      </div>
      <Section label="Playback">
        <Toggle label="Play background audio" hint="Turn off to keep the tracks without playing them" checked={!bg.off} onChange={(v) => edit((b) => { if (v) delete b.off; else b.off = true; })} />
        <Line label="Volume" hint={`${Math.round(bg.volume * 100)}%`}>
          <input type="range" min={0} max={100} step={5} value={Math.round(bg.volume * 100)} aria-label="Background audio volume" onChange={(e) => { const v = Number(e.target.value) / 100; edit((b) => { b.volume = v; }); }} />
        </Line>
        <Toggle label="Start with the course" hint="Turn off to start it with a trigger. Browsers may wait for the learner's first click." checked={bg.autoplay} onChange={(v) => edit((b) => { b.autoplay = v; })} />
        <Toggle label="Loop" hint="Start over after the last track" checked={bg.loop} onChange={(v) => edit((b) => { b.loop = v; })} />
        <Toggle label="Fade in and out" checked={bg.fade} onChange={(v) => edit((b) => { b.fade = v; })} />
        <Toggle label="Lower the volume when slide audio plays" checked={bg.duck} onChange={(v) => edit((b) => { b.duck = v; })} />
        <Toggle label="Pause while a video plays" hint="Only for videos with sound" checked={bg.pauseForVideo} onChange={(v) => edit((b) => { b.pauseForVideo = v; })} />
      </Section>
      <p className="cs-note">Learners can switch it off with Ctrl+Alt+A, or in the accessibility menu when the player shows one.</p>
    </>
  );
}

// ------------------------------------------------------------------ shell
const SECTIONS: { id: CourseSettingsSection; label: string; icon: string }[] = [
  { id: 'theme', label: 'Theme', icon: 'sliders-horizontal' },
  { id: 'player', label: 'Player', icon: 'app-window' },
  { id: 'resources', label: 'Resources', icon: 'file-text' },
  { id: 'glossary', label: 'Glossary', icon: 'book-open' },
  { id: 'pronunciation', label: 'Pronunciation', icon: 'audio-lines' },
  { id: 'audio', label: 'Background audio', icon: 'music' },
  { id: 'banks', label: 'Question banks', icon: 'shuffle' },
  { id: 'quizzes', label: 'Quizzes', icon: 'timer' }
];

export function CourseSettingsDialog() {
  const section = useUiStore((s) => s.courseSettings);
  const setSection = useUiStore((s) => s.setCourseSettings);
  const project = useProjectStore((s) => s.project);
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(ref, !!section);
  useEffect(() => {
    if (!section) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setSection(null); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [section, setSection]);
  if (!section) return null;
  const counts: Partial<Record<CourseSettingsSection, number>> = {
    resources: project.resources?.length ?? 0, glossary: project.glossary?.length ?? 0, pronunciation: project.pronunciations?.length ?? 0, audio: project.backgroundAudio?.tracks.length ?? 0, banks: project.banks?.length ?? 0, quizzes: project.quizzes?.length ?? 0
  };
  return (
    <div className="cs-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setSection(null); }}>
      <div className="cs-root" ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="cs-head">
          <div className="cs-head-text">
            <h2 id={titleId}>Course settings</h2>
            <p>{project.title} · {realSlides(project).length} slide{realSlides(project).length === 1 ? '' : 's'}</p>
          </div>
          <button type="button" className="cs-icon-btn" aria-label="Close" title="Close" onClick={() => setSection(null)}><Lucide name="x" size={18} /></button>
        </div>
        <div className="cs-main">
          <nav className="cs-nav" aria-label="Course settings sections">
            {SECTIONS.map((s) => (
              <button key={s.id} type="button" className={`cs-nav-item${section === s.id ? ' active' : ''}`} aria-current={section === s.id ? 'page' : undefined} onClick={() => setSection(s.id)}>
                <Lucide name={s.icon} size={16} /><span>{s.label}</span>
                {counts[s.id] !== undefined && <span className="cs-count">{counts[s.id]}</span>}
              </button>
            ))}
          </nav>
          <div className="cs-body" key={section}>
            {section === 'theme' && <ThemeSection />}
            {section === 'player' && <PlayerSection />}
            {section === 'resources' && <ResourcesSection />}
            {section === 'glossary' && <GlossarySection />}
            {section === 'pronunciation' && <PronunciationSection />}
            {section === 'audio' && <BackgroundSection />}
            {section === 'banks' && <BanksSection />}
            {section === 'quizzes' && <div className="cs-banks"><QuizzesEditor /></div>}
          </div>
        </div>
        <div className="cs-foot">
          <span>Changes apply as you make them · Ctrl+Z to undo</span>
          <button type="button" className="btn btn-accent cs-done" onClick={() => setSection(null)}>Done</button>
        </div>
      </div>
    </div>
  );
}
