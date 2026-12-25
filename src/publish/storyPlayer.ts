// The player settings of a .story file (story/playerProps.xml), both ways.
//
// readPlayer turns them into Midline's PlayerSettings. writePlayer takes the
// settings as they came in and as they are now and changes only what differs,
// so everything Midline has no name for (and everything nobody touched) stays
// as Storyline wrote it.
//
// Storyline keeps most switches twice: as an <option> in <control_options>
// and as an element of its own after it, sometimes in two spellings. All of
// them are kept in step.
//
// Settings whose other values have never been seen in a real file are not
// written (Storyline refuses a whole file over one word it does not know):
// writePlayer names those, so the author can change them in Storyline.
import type { PlayerSettings } from '../schema/types';
import { defaultPlayerSettings } from '../schema/factory';
import { PLAYER_LANGUAGES } from '../runtime/playerLabels';
import { Edits, attrOf, innerOf, kidOf, readSpans, walkSpans, type Span } from './xmlSpans';

const xa = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const unxa = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');

// A renamed menu entry is stored with its number in front ("1.5 My title"),
// and Storyline shows what follows the first space, whatever that word is.
export const menuTitle = (stored: string): string => stored.trim().replace(/^\S+\s+/, '');
export const menuEntryName = (scene: number, slide: number, title: string): string => `${scene}.${slide} ${title}`;

type Kind = 'dark' | 'light';
const PAGE: Record<Kind, string> = { dark: '#282828', light: '#fbfbfb' };
// Where Storyline's stock light player differs from its dark one:
// group.color=dark|light, with /alpha when it is not 100.
const STOCK = (
  'HTML.htmlpage_bg_color=282828|fbfbfb HTML.preloader=ffffff|8c8c8c infopanel.link_text=b4b4b4|7d7d7d infopanelpopup.bio_text=b4b4b4|7d7d7d ' +
  'timer.duration=3c3c3c|dcdcdc timer.text=b4b4b4|7d7d7d window.inner=316300/0|316300 window.bg=222222|ffffff window.diva=4e4e4e|000000/0 ' +
  'window.divb=4e4e4e/0|000000/0 editor.slide_text=e2e2e2|ffffff editor.html_text=b4b4b4|545454 editor.btn_border=d3d3d3|214400 ' +
  'editor.btn_hover=444444|428e00 editor.btn_down=444444|2e5d00 editor.btn_bg=222222|3c7c00 listitem.scene_text=ffffff|2c2f30 ' +
  'listitem.selected_text=ffffff|5b6264 listitem.selected=212121|eaeaea listitem.text=b4b4b4|838282 listitem.viewed=555555|aaaaaa ' +
  'listitem.hover=212121|e8e8e8 glossary.text=b4b4b4|838282 glossary.hover=b4b4b4|8c8c8c glossary.heading_text=ffffff|2c2f30 resource.hover=404040|e8e8e8 ' +
  'tabs.hover=ffffff|272b2c tabs.selected=ffffff|272b2c tabs.text=b4b4b4|7d7d7d tabs.panel_bg=323232|fafafa tabs.bottom_border=313131|dfdfdf ' +
  'seekcontrol.btn_icon_color=b4b4b4|8c8c8c seekcontrol.seek_position=ffffff/20|ffffff/50 seekcontrol.seek_bg=3c3c3c|dcdcdc ' +
  'searchinput.text_active=f8f8f8|2c2f30 searchinput.search_text=aaaaaa|8e8e8e searchinput.icon=ffffff|3f4548 searchinput.bg=3c3c3c|eaeaea ' +
  'searchinput.bg_in_tab=545454|eaeaea scrollarea.button_bg=494949|c4c4c4 scrollarea.button_bg_hover=7b7b7b|adadad menu.bg=1b1b1b|fbfbfb ' +
  'menu.generic_shadow=000000/40|000000/20 logo.bg=ffffff/0|ffffff button.btn_icon_color=b4b4b4|7d7d7d button.btn_text=b4b4b4|7d7d7d ' +
  'button.btn_hover=ffffff|272b2c base.text=b4b4b4|7d7d7d base.text_hover=ffffff|272b2c base.text_selected=ffffff|272b2c base.menu_shade=1b1b1b|f7f7f7 ' +
  'base.border=282828|000000/0 base.bg=282828|fbfbfb base.slide_bg=282828|ffffff base.overlay_message=000000/85|000000/30 settings.panel_bg=303030|ffffff ' +
  'settings.panel_shadow=000000/40|000000/20 settings.toggle_border=575757|919191 settings.toggle_thumb_off=a2a2a2|585858 ' +
  'settings.toggle_track_on=4e4e4e|ffffff settings.toggle_track_off=303030|e8e8e8 volume.panel_bg=323232|ffffff volume.slider_bg=3c3c3c|dcdcdc ' +
  'volume.slider_shadow=000000/40|000000/20'
).split(' ');

// Every part of the file the settings live in, found once.
class PlayerXml {
  readonly root: Span | undefined;
  private options = new Map<string, Span>();
  private strings = new Map<string, Span>();
  readonly edits: Edits;
  constructor(readonly xml: string) {
    this.root = readSpans(xml).kids.find((s) => s.name === 'player');
    this.edits = new Edits(xml);
    const controls = kidOf(this.root, 'control_options');
    if (controls) walkSpans(controls, (s) => {
      const name = s.name === 'option' || s.name === 'listitem' ? attrOf(xml, s, 'name') : undefined;
      if (name && !this.options.has(name)) this.options.set(name, s);
    });
    for (const s of kidOf(kidOf(this.root, 'textlabels'), 'strings')?.kids ?? []) this.strings.set(attrOf(xml, s, 'id') ?? '', s);
  }
  option(name: string): string | undefined {
    const s = this.options.get(name);
    return s && attrOf(this.xml, s, 'value');
  }
  on(name: string): boolean { return this.option(name) === 'true'; }
  text(name: string): string {
    const s = kidOf(this.root, name);
    return s ? innerOf(this.xml, s).trim() : '';
  }
  label(id: string): string {
    const s = this.strings.get(id);
    return s ? unxa(innerOf(this.xml, s)) : '';
  }
  // One setting, everywhere it is kept. False when the file has no place for it.
  set(name: string, value: string, elements: string[] = []): boolean {
    const s = this.options.get(name);
    if (s && attrOf(this.xml, s, 'value') !== value) this.edits.attrs(s, { value: xa(value) });
    let found = !!s;
    for (const e of elements) found = this.setText(e, value) || found;
    return found;
  }
  addBefore(name: string, added: string, value: string): boolean {
    const s = this.options.get(name);
    if (s) this.edits.insert(s.start, `<option name="${added}" value="${value}"><options /><properties /></option>`);
    return !!s;
  }
  setText(name: string, value: string): boolean {
    const s = kidOf(this.root, name);
    if (!s) return false;
    if (innerOf(this.xml, s) !== value) this.edits.inner(s, value);
    return true;
  }
  setLabel(id: string, value: string): boolean {
    const s = this.strings.get(id);
    if (!s) return false;
    this.edits.inner(s, xa(value));
    const mod = kidOf(kidOf(this.root, 'textlabels'), 'Modified');
    if (mod && innerOf(this.xml, mod) !== 'true' && !this.labelled) this.edits.inner(mod, 'true');
    this.labelled = true;
    return true;
  }
  private labelled = false;
}

const hex = (rgb: string | undefined): string | undefined => (rgb && /^0x[0-9a-f]{6}$/i.test(rgb) ? `#${rgb.slice(2).toLowerCase()}` : undefined);
// The colors of the modern player's scheme, by "group.color".
function schemeOf(xml: string, root: Span | undefined): Map<string, Span> {
  const out = new Map<string, Span>();
  const scheme = kidOf(root, 'unifiedcolorscheme');
  if (scheme) walkSpans(scheme, (g) => {
    if (g.name !== 'color_group') return;
    for (const c of kidOf(g, 'group_colors')?.kids ?? []) {
      const colors = kidOf(kidOf(c, 'fill'), 'colors');
      if (colors) out.set(`${attrOf(xml, g, 'name')}.${attrOf(xml, c, 'name')}`, colors);
    }
  });
  return out;
}

// The course title the player shows, when the author typed one.
export function playerTitle(xml: string): string | undefined {
  const p = new PlayerXml(xml);
  const title = p.option('title_text');
  return p.text('IsUserDefinedTitle') === 'true' && title?.trim() ? unxa(title) : undefined;
}

// Before 0.2.211 the player spoke sixteen languages; the others were left out.
const FIRST_LANGUAGES = new Set(PLAYER_LANGUAGES.slice(0, 16).map((l) => l.code));
export function readPlayer(xml: string, before211 = false): PlayerSettings {
  const out = defaultPlayerSettings();
  const p = new PlayerXml(xml);
  if (!p.root) return out;
  const flow = p.text('MenuFlow') || p.option('flow') || 'free';
  out.menu = {
    show: p.option('sidebar_enabled') !== 'false' && p.option('outline') !== 'false',
    ...(flow.toLowerCase() !== 'free' ? { locked: true } : {}),
    ...(p.on('search') ? { search: true } : {}),
    ...(p.option('closed') === 'false' ? { open: true } : {}),
    ...(p.option('autonumber') === 'false' ? { numbers: false } : {})
  };
  out.titlePosition = p.option('title_enabled') === 'false' ? 'hidden' : 'top';
  if (p.on('volume')) out.volume = true;
  if (p.on('playbackSpeedControl')) out.speed = true;
  if (p.on('fullScreenToggle')) out.fullscreen = true;
  if (p.on('settings')) out.accessibilityMenu = true;
  if (p.option('closed_captions') === 'false') out.captionsButton = false;
  if (p.on('transcript')) out.notes = true;
  if (p.option('pauseplay') === 'false') out.playPause = false;
  // Storyline shows Replay whenever it shows the seekbar, whatever its own
  // option says (every real file keeps the two the same).
  if (p.on('replay') || p.option('seekbar') !== 'false') out.replay = true;
  if (p.option('seekbar') === 'false') out.seekbar = 'hidden';
  else if (p.on('readonly')) out.seekbar = 'readonly';
  else if (p.on('readonlyOnce')) out.seekbar = 'afterComplete';
  if (p.text('TimerFormat').toLowerCase() === 'none') out.timerFormat = 'none';
  if (p.text('righttoleft') === 'true') out.rtl = true;
  const nav = kidOf(p.root, 'navigationsettings');
  const resume = nav && kidOf(nav, 'resumesettings');
  const when = (resume && attrOf(xml, resume, 'restartresume'))?.toLowerCase();
  if (when === 'prompt' || when === 'never') out.resume = when;

  // Colors.
  const kind: Kind = p.text('themeKind') === 'light' ? 'light' : 'dark';
  out.chrome = kind;
  const scheme = schemeOf(xml, p.root);
  const color = (key: string) => { const c = scheme.get(key)?.kids[0]; return c && hex(attrOf(xml, c, 'rgb')); };
  // The author's own choices are listed apart, and win where the two differ.
  const own = kidOf(kidOf(p.root, 'customColors'), kind);
  const picked = (name: string) => { const c = kidOf(kidOf(kidOf(own, name), 'fill'), 'colors')?.kids[0]; return c && hex(attrOf(xml, c, 'rgb')); };
  const accent = picked('accent') ?? color('base.brandhighlight'), focus = color('accessibility.focus_rect'), page = picked('pageBackground') ?? color('HTML.htmlpage_bg_color');
  if (accent) out.accent = accent;
  if (focus) out.focusColor = focus;
  if (page && page !== PAGE[kind]) out.pageColor = page;

  // Captions: colors are #RRGGBBAA.
  const cap: NonNullable<PlayerSettings['captionStyle']> = {};
  if (p.option('placement') === 'top') cap.position = 'top';
  const text = /^#([0-9a-f]{6})/i.exec(p.option('color') ?? '')?.[1].toLowerCase();
  if (text && text !== 'ffffff') cap.color = `#${text}`;
  const box = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(p.option('backgroundColor') ?? '');
  if (box && box[0].toLowerCase() !== '#000000ff') { cap.background = `#${box[1].toLowerCase()}`; cap.opacity = Math.round((parseInt(box[2], 16) / 255) * 100) / 100; }
  if (Object.keys(cap).length) out.captionStyle = cap;

  // Words: the language, and the three buttons where the author renamed them.
  const labels = kidOf(p.root, 'textlabels');
  const said = (labels && attrOf(xml, labels, 'code')) || 'en';
  const known = (c: string) => PLAYER_LANGUAGES.find((l) => l.code.toLowerCase() === c.toLowerCase() && (!before211 || FIRST_LANGUAGES.has(l.code)));
  const lang = (before211 ? undefined : known(said)) ?? known(said.slice(0, 2));
  const code = lang?.code ?? said.slice(0, 2).toLowerCase();
  if (lang && code !== 'en') {
    out.language = code;
    out.next.label = lang.labels.next; out.back.label = lang.labels.back; out.submit.label = lang.labels.submit;
  }
  for (const [key, id, stock] of BUTTONS) {
    const said = p.label(id);
    if (said.trim() && (code !== 'en' || said.toUpperCase() !== stock)) out[key].label = said;
  }
  return out;
}
const BUTTONS = [['next', 'next', 'NEXT'], ['back', 'prev', 'PREV'], ['submit', 'submit', 'SUBMIT']] as const;

const bool = (v: unknown): string => (v ? 'true' : 'false');
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const swatch = (color: string): string => `<color rgb="0x${color.slice(1).toUpperCase()}" alpha="100" stop="0"><themecolor><srgbClr state="2" type="None" val="${color.toUpperCase()}" /></themecolor></color>`;
const isHex = (c: string | undefined): c is string => !!c && /^#[0-9a-f]{6}$/i.test(c);

// Settings only Midline's player has.
const OWN: [keyof PlayerSettings, string][] = [
  ['navPosition', 'the button position'], ['buttonHover', 'the button hover effect'], ['buttonEmphasis', 'the button emphasis'], ['buttonShape', 'the button shape'],
  ['buttonStyle', 'the button style'], ['font', 'the player font'], ['progressBar', 'the course progress bar'], ['swipe', 'swiping'], ['transcript', 'the Transcript tab'],
  ['tabs', 'your own tabs'], ['presenter', 'the presenter'], ['size', 'the player size']
];
// Settings the file has too, but whose other values Midline cannot write yet.
const ASK: [keyof PlayerSettings, string][] = [
  ['resume', 'what happens when a learner comes back'], ['logo', 'the logo'], ['language', 'the player language'], ['labels', 'the player text labels']
];

export function writePlayer(xml: string, was: PlayerSettings, now: PlayerSettings, title?: string): { xml: string; notes: string[] } {
  const p = new PlayerXml(xml);
  if (!p.root) return { xml, notes: [] };
  const notes: string[] = [], missing: string[] = [];
  const put = (what: string, before: unknown, after: unknown, write: () => boolean) => { if (!same(before, after) && !write()) missing.push(what); };
  const flag = (what: string, before: unknown, after: unknown, option: string, elements: string[] = []) => put(what, !!before, !!after, () => p.set(option, bool(after), elements));

  put('the menu', was.menu.show, now.menu.show, () => (now.menu.show ? p.set('sidebar_enabled', 'true') && p.set('outline', 'true') : p.set('outline', 'false')));
  put('the menu lock', !!was.menu.locked, !!now.menu.locked, () => p.set('flow', now.menu.locked ? 'restricted' : 'free', ['MenuFlow']));
  flag('search in the menu', was.menu.search, now.menu.search, 'search', ['searchboxinmenutab', 'SearchBoxInMenuTab']);
  put('the menu open at the start', !!was.menu.open, !!now.menu.open, () => p.set('closed', bool(!now.menu.open)));
  put('the numbers in the menu', was.menu.numbers !== false, now.menu.numbers !== false, () => p.set('autonumber', bool(now.menu.numbers !== false)));
  put('the course title', was.titlePosition === 'hidden', now.titlePosition === 'hidden', () => p.set('title_enabled', bool(now.titlePosition !== 'hidden')));
  flag('the volume control', was.volume, now.volume, 'volume', ['showvolumecontrol', 'ShowVolumeControl']);
  flag('the playback speed control', was.speed, now.speed, 'playbackSpeedControl', ['ShowPlaybackSpeedControl']);
  put('the full screen button', !!was.fullscreen, !!now.fullscreen, () => {
    // Files from before Storyline had this button list no option for it.
    const found = p.option('fullScreenToggle') !== undefined || p.addBefore('playbackSpeedControl', 'fullScreenToggle', bool(now.fullscreen));
    return p.set('fullScreenToggle', bool(now.fullscreen), ['ShowFullscreenControl']) && found;
  });
  flag('the accessibility menu', was.accessibilityMenu, now.accessibilityMenu, 'settings', ['showsettingscontrol', 'ShowSettingsControl']);
  flag('the captions button', was.captionsButton !== false, now.captionsButton !== false, 'closed_captions', ['showclosedcaptionscontrol', 'ShowClosedCaptionsControl']);
  flag('the Notes tab', was.notes, now.notes, 'transcript');
  flag('the play and pause button', was.playPause !== false, now.playPause !== false, 'pauseplay');
  put('the seekbar', was.seekbar ?? 'drag', now.seekbar ?? 'drag', () => {
    const mode = now.seekbar ?? 'drag';
    const ok = p.set('seekbar', bool(mode !== 'hidden'), ['showseekbar', 'ShowSeekBar']);
    p.set('replay', bool(mode !== 'hidden'));
    if (mode === 'hidden') return ok;
    const ro = p.set('readonly', bool(mode === 'readonly')), once = p.set('readonlyOnce', bool(mode === 'afterComplete'));
    return ok && ro && once;
  });
  if (!!was.replay !== !!now.replay && !!now.replay !== (now.seekbar !== 'hidden')) notes.push('Storyline shows its replay button whenever the seekbar shows, so your replay button setting is not in the Storyline file');
  put('right to left', !!was.rtl, !!now.rtl, () => p.setText('righttoleft', bool(now.rtl)));
  if (!same(was.timerFormat, now.timerFormat)) {
    if (now.timerFormat === 'none') { if (!p.setText('TimerFormat', 'none')) missing.push('the quiz clock'); }
    else if (!now.timerFormat || now.timerFormat === 'remaining') { if (!p.setText('TimerFormat', '')) missing.push('the quiz clock'); }
    else notes.push('the quiz clock format was changed here but not in the Storyline file; change it in Storyline under Player');
  }
  for (const [key, id, stock] of BUTTONS) {
    // An older project can lack a button's settings: that is no change.
    const label = now[key]?.label;
    if (label !== undefined) put(`the ${key} button's label`, was[key]?.label, label, () => p.setLabel(id, label.toUpperCase() === stock ? stock : label));
  }

  const a = was.captionStyle ?? {}, b = now.captionStyle ?? {};
  const groups = kidOf(kidOf(p.root, 'control_options'), 'optiongroups');
  const capNow = {
    placement: b.position ?? 'bottom',
    // Nothing set is Storyline's own look: white on a solid black box.
    backgroundColor: `${(b.background ?? '#000000').toUpperCase()}${Math.round((b.opacity ?? 1) * 255).toString(16).padStart(2, '0').toUpperCase()}`,
    color: `${(b.color ?? '#ffffff').toUpperCase()}FF`
  };
  const capChanged = !same([a.position, a.color, a.background, a.opacity], [b.position, b.color, b.background, b.opacity]);
  if (capChanged && groups && p.option('placement') === undefined && isHex(b.color ?? '#ffffff') && isHex(b.background ?? '#000000')) {
    // Files from before Storyline had caption styles have no place for them yet.
    const opt = (name: string, value: string) => `<option name="${name}" value="${value}"><options /><properties /></option>`;
    p.edits.insert(groups.closeStart, `<optiongroup name="ccOptions"><options>${opt('placement', capNow.placement)}${opt('backgroundColor', capNow.backgroundColor)}${opt('color', capNow.color)}${opt('textShadow', 'on')}</options></optiongroup>`);
  } else {
    put('the caption position', a.position ?? 'bottom', b.position ?? 'bottom', () => p.set('placement', capNow.placement));
    put('the caption text color', a.color ?? '#ffffff', b.color ?? '#ffffff', () => isHex(b.color ?? '#ffffff') && p.set('color', capNow.color));
    put('the caption box color', [a.background, a.opacity], [b.background, b.opacity], () => isHex(b.background ?? '#000000') && p.set('backgroundColor', capNow.backgroundColor));
  }
  if (!same(a.size, b.size)) notes.push('the caption size is a Midline setting and is not in the Storyline file');
  if (title !== undefined) {
    if (!p.set('title_text', title) || !p.setText('IsUserDefinedTitle', 'true')) missing.push('the course title');
  }

  // Colors. Going from the dark player to the light one (or back) swaps
  // every color Storyline's own two schemes differ in.
  const kindOf = (s: PlayerSettings): Kind => (s.chrome === 'light' ? 'light' : 'dark');
  const kind = kindOf(now), swap = kind !== kindOf(was);
  const scheme = schemeOf(xml, p.root);
  const next = new Map<string, string>();
  if (swap) {
    for (const row of STOCK) {
      const [key, pair] = row.split('=');
      const [rgb, alpha] = pair.split('|')[kind === 'dark' ? 0 : 1].split('/');
      next.set(key, `<color rgb="0x${rgb}" alpha="${alpha ?? '100'}" stop="0" />`);
    }
    next.set('menu.right_shadow', (kind === 'dark' ? [['0', '0'], ['30', '255']] : [['0', '0'], ['1', '89'], ['6', '255']]).map(([al, st]) => `<color rgb="0x000000" alpha="${al}" stop="${st}" />`).join(''));
    const span = kidOf(p.root, 'unifiedcolorscheme');
    if (span && p.setText('themeKind', kind)) p.edits.attrs(span, { name: kind === 'dark' ? 'Unified Dark' : 'Unified Light' });
    else missing.push('the light or dark player');
  }
  const accentNew = isHex(now.accent) && !same(was.accent, now.accent) ? now.accent : undefined;
  if (accentNew) next.set('base.brandhighlight', swatch(accentNew));
  if (!same(was.focusColor, now.focusColor)) next.set('accessibility.focus_rect', isHex(now.focusColor) ? swatch(now.focusColor) : '<color rgb="0xFFFF00" alpha="100" stop="0" />');
  const pageNew = isHex(now.pageColor) ? now.pageColor : undefined;
  if (pageNew ? swap || !same(was.pageColor, pageNew) : !!was.pageColor) next.set('HTML.htmlpage_bg_color', pageNew ? swatch(pageNew) : `<color rgb="0x${PAGE[kind].slice(1).toUpperCase()}" alpha="100" stop="0" />`);
  for (const [key, colors] of next) {
    const s = scheme.get(key);
    if (s) p.edits.inner(s, colors);
    else if (!swap) missing.push('a player color');
  }
  // The author's own colors are also listed per scheme.
  if (swap || accentNew || !same(was.pageColor, now.pageColor)) {
    const box = kidOf(kidOf(p.root, 'customColors'), kind);
    const old = (name: string) => { const s = kidOf(box, name); return s ? xml.slice(s.start, s.end) : ''; };
    const accent = accentNew ?? (swap && isHex(now.accent) ? now.accent : undefined);
    if (box) p.edits.inner(box,
      (accent ? `<accent name="brandhighlight"><fill type="linear" rotation="90"><colors>${swatch(accent)}</colors></fill></accent>` : old('accent')) +
      (pageNew ? `<pageBackground><fill rotation="0"><colors>${swatch(pageNew)}</colors></fill></pageBackground>` : ''));
  }

  const changed = (list: [keyof PlayerSettings, string][]) => list.filter(([k]) => !same(was[k], now[k])).map(([, what]) => what);
  const ask = [...changed(ASK), ...missing], own = changed(OWN);
  if (ask.length) notes.push(`${ask.join(', ')} changed here but not in the Storyline file; change it in Storyline under Player`);
  if (own.length) notes.push(`${own.join(', ')}: only Midline's player has this, so it is not in the Storyline file`);
  return { xml: p.edits.apply(), notes };
}
