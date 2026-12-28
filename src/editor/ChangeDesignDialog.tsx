import { useEffect, useMemo, useRef, useState } from 'react';
import type { Slide } from '../schema/types';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { ensureFont, fontStack } from '../shared/fonts';
import { SLIDE_DESIGNS, designSlide, noRoomFor, readSlide, suggestedFamily, whyNoDesign, type DesignFamily, type DesignInfo, type Measure } from '../shared/slideDesigns';
import { LOOKS, baked, courseLook, lookById, lookFonts, lookTheme, restyle, restyleCourse, themeOfSlide, type Look } from '../shared/slideLooks';
import { MOTIONS, applyMotion } from '../shared/slideMotion';
import { themeColorsOf } from '../shared/theme';
import { plainSlide } from '../shared/slideInteractions';
import { Modal } from './Modal';
import { SlidePreview } from './SlidePreview';
import { SelectInput } from './fields';
import { textMeasurer } from './measureText';
import { playEntrances } from './playEntrances';

// Change design: the slide on the stage, with its own words and pictures, in
// other layouts, as an interaction, in another look and with other motion.
export function ChangeDesignDialog() {
  const open = useUiStore((s) => s.tool === 'changeDesign');
  if (!open) return null;
  return <Inner />;
}

const TABS: { id: DesignFamily; label: string }[] = [
  { id: 'title', label: 'Title slides' },
  { id: 'content', label: 'Slides with points' },
  { id: 'picture', label: 'With pictures' },
  { id: 'interactive', label: 'Interactive' },
  { id: 'idea', label: 'Ideas' }
];

interface Card { id: string; name: string; about?: string; slide: Slide | null; fits: boolean }

// A gallery picture can't be clicked open, so it shows the first point open.
const opened = (slide: Slide, was: Slide): Slide => {
  const old = new Set(was.layers.map((l) => l.id));
  const first = slide.layers.findIndex((l, i) => i > 0 && !old.has(l.id));
  return first < 0 ? slide : { ...slide, layers: slide.layers.map((l, i) => (i === first ? { ...l, visibleByDefault: true } : l)) };
};

function Inner() {
  const project = useProjectStore((s) => s.project);
  const slideId = useProjectStore((s) => s.selection.slideId);
  const slide = project.slides.find((s) => s.id === slideId);
  const close = () => useUiStore.getState().setTool(null);
  const blocked = !slide ? 'Pick a slide first.'
    : project.viewing ? 'You\'re looking at a translation. Switch to the original language to change the design.'
      : slide.master ? whyNoDesign(slide) : null;
  const no = blocked ?? whyNoDesign(slide!, project);
  const [family, setFamily] = useState<DesignFamily>(() => (slide && !no ? suggestedFamily(slide) : 'title'));
  const [lookId, setLookId] = useState(slide?.look ?? '');
  const [motion, setMotion] = useState('keep');
  const [rolled, setRolled] = useState<(Card & { look?: Look; motion: string }) | null>(null);
  // Measured again once the fonts are in.
  const [fonts, setFonts] = useState(0);
  // A translation belongs to its text box, so a list stays one box in a
  // course with more languages, and words don't move into cards.
  const many = !!project.languages?.length;
  const grid = useRef<HTMLDivElement>(null);
  const look = lookById(lookId);

  const make = (info: DesignInfo | null, l: Look | undefined, move: string, measure: Measure): Slide | null => {
    const own = slide!;
    const theme = l ? lookTheme(l) : project.theme;
    const style = (l ?? courseLook(project.theme))?.style;
    let next: Slide;
    if (info) {
      const r = designSlide(own, info.id, theme, measure, { splitLists: !many, style });
      if (!r) return null;
      next = r.slide;
      if (!r.fits) next = { ...next, name: '\u0000' };
    } else next = l || own.look ? restyle(own, themeOfSlide(own, project), theme, style, measure) : own;
    next = applyMotion(next, move);
    if (l) return baked(next, l);
    const { look: _was, ...plain } = next;
    return plain;
  };
  const card = (info: DesignInfo, l: Look | undefined, move: string, measure: Measure): Card => {
    const s = make(info, l, move, measure);
    const fits = !!s && s.name !== '\u0000';
    return { id: info.id, name: info.name, about: info.about, slide: s && { ...s, name: slide!.name }, fits };
  };
  const consumes = (id: string) => ['flip', 'accordion', 'pins', 'match', 'order'].includes(id);

  const content = useMemo(() => (slide && !no ? readSlide(slide, { splitLists: !many }) : null), [slide, no, many]);
  const cards = useMemo<Card[]>(() => {
    if (!slide || blocked) return [];
    const { measure, done } = textMeasurer();
    try {
      const mine: Card[] = lookId !== (slide.look ?? '') || motion !== 'keep' ? [{ id: 'own', name: 'Your layout', about: 'Nothing moves', slide: make(null, look, motion, measure), fits: true }] : [];
      if (no) return mine;
      return [...mine, ...SLIDE_DESIGNS.filter((d) => d.family === family && !noRoomFor(d, content!)).map((d): Card => (
        many && consumes(d.id) ? { id: d.id, name: d.name, about: 'Not in a course with translations', slide: null, fits: false } : card(d, look, motion, measure)
      ))];
    } finally { done(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide, blocked, no, family, lookId, motion, project.theme, many, content, fonts]);

  useEffect(() => {
    let on = true;
    // The looks' names are written in their own fonts, so all of them load.
    for (const l of LOOKS) lookFonts(l).forEach((f) => ensureFont(f));
    const wanted = look ? [look.fonts.heading, look.fonts.body] : [];
    void Promise.allSettled([document.fonts?.ready, ...wanted.flatMap((f) => [document.fonts?.load(`400 20px '${f}'`), document.fonts?.load(`700 20px '${f}'`)])]).then(() => { if (on) setFonts((n) => n + 1); });
    // A font whose stylesheet is still on its way reports here.
    const late = () => setFonts((n) => n + 1);
    document.fonts?.addEventListener('loadingdone', late);
    return () => { on = false; document.fonts?.removeEventListener('loadingdone', late); };
  }, [family, look]);

  // A new motion plays once in every picture.
  useEffect(() => {
    if (motion === 'keep' || motion === 'none') return;
    const t = setTimeout(() => { for (const c of cards) if (c.slide) play(c.id, c.slide); }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion]);
  const play = (id: string, s: Slide) => playEntrances(grid.current?.querySelector(`[data-design="${id}"] .slide-preview-stage`), s);

  const use = (c: Card, l = look) => {
    if (!c.slide) return;
    useProjectStore.getState().applyDesign(c.slide, l && lookFonts(l));
    close();
    useUiStore.getState().setToast({ message: c.id === 'own' ? 'Look changed' : `Design changed to ${c.name}`, action: { label: 'Undo', run: () => useProjectStore.getState().undo() } });
  };
  const wholeCourse = () => {
    if (!look) return;
    const { measure, done } = textMeasurer();
    try { useProjectStore.getState().applyLook(restyleCourse(project, look, measure)); } finally { done(); }
    close();
    useUiStore.getState().setToast({ message: `The whole course is now in ${look.name}`, action: { label: 'Undo', run: () => useProjectStore.getState().undo() } });
  };

  const roll = () => {
    if (!slide || no || !content) return;
    const { measure, done } = textMeasurer();
    try {
      // Questions grade the learner, so chance never adds one.
      const open = SLIDE_DESIGNS.filter((d) => !noRoomFor(d, content) && d.id !== 'match' && d.id !== 'order' && !(many && consumes(d.id)) && (content.items.length < 2 || d.family !== 'title') && d.id !== rolled?.id);
      const any = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
      for (let i = 0; i < 12; i++) {
        const l = any(LOOKS.filter((x) => x.id !== rolled?.look?.id)), move = any(MOTIONS.slice(1, -1)).id;
        const c = card(any(open), l, move, measure);
        if (c.fits) { setRolled({ ...c, look: l, motion: move }); return; }
      }
    } finally { done(); }
  };
  useEffect(() => {
    if (!rolled?.slide) return;
    const t = setTimeout(() => play(rolled.id, rolled.slide!), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolled]);

  const swatches = (l: Look | undefined) => { const c = l ? l.colors : themeColorsOf(project.theme); return [c.lt1, c.accent1, c.accent2, c.dk2]; };
  const missing = content && !no ? SLIDE_DESIGNS.filter((d) => d.family === family).map((d) => ({ d, why: noRoomFor(d, content) })).filter((x) => x.why) : [];
  const stays = slide && !no && content && slide.layers.length > 1 && plainSlide(slide).slide.layers.length > 1;

  return (
    <Modal title="Change design" onClose={close} width="1080px">
      {blocked ? <p className="hint">{blocked}</p> : (
        <div ref={grid}>
          <div className="cd-looks" role="group" aria-label="Look">
            {[undefined, ...LOOKS].map((l) => (
              <button key={l?.id ?? 'mine'} type="button" className="cd-look" aria-pressed={(l?.id ?? '') === lookId} onClick={() => { setLookId(l?.id ?? ''); setRolled(null); }}>
                <span className="cd-swatches" aria-hidden="true">{swatches(l).map((c, i) => <span key={i} style={{ background: c }} />)}</span>
                <span className="cd-look-name" style={l ? { fontFamily: fontStack(l.fonts.heading) } : undefined}>{l?.name ?? 'My theme'}</span>
              </button>
            ))}
          </div>
          <div className="cd-bar">
            {!no && (
              <div className="cd-tabs" role="group" aria-label="Kind of design">
                {TABS.map((t) => (
                  <button key={t.id} type="button" className="btn" aria-pressed={!rolled && family === t.id} onClick={() => { setFamily(t.id); setRolled(null); }}>{t.label}</button>
                ))}
              </div>
            )}
            <div className="cd-side">
              <label className="cd-motion"><span>Motion</span>
                <SelectInput ariaLabel="Motion" value={motion} options={MOTIONS.map((m) => ({ value: m.id, label: m.name }))} onChange={(v) => { setMotion(v); setRolled(null); }} />
              </label>
              {!no && <button type="button" className="btn" onClick={roll}>Surprise me</button>}
            </div>
          </div>
          {no && <p className="hint">{no} You can still pick a look above. It changes colors and fonts, and nothing moves.</p>}

          {rolled?.slide ? (
            <div className="cd-rolled" data-design={rolled.id}>
              <div className="ns-thumb" style={{ aspectRatio: `${rolled.slide.width} / ${rolled.slide.height}` }}><SlidePreview slide={opened(rolled.slide, slide!)} /></div>
              <p className="cd-rolled-name" aria-live="polite">{rolled.name}, {rolled.look?.name}, {MOTIONS.find((m) => m.id === rolled.motion)?.name.toLowerCase()}</p>
              <div className="cd-rolled-actions">
                <button type="button" className="btn btn-accent" onClick={() => use(rolled, rolled.look)}>Use this one</button>
                <button type="button" className="btn" onClick={roll}>Try another</button>
                <button type="button" className="btn btn-ghost" onClick={() => setRolled(null)}>Back to all designs</button>
              </div>
            </div>
          ) : (
            <>
              {!cards.length && !no && <p className="hint">These need two or more points on the slide, such as a list or a few short headings with text under them. Try Title slides or With pictures instead.</p>}
              <div className="ns-grid cd-grid">
                {cards.map((c) => (
                  <div key={c.id} className="ns-card" data-design={c.id} onMouseEnter={() => { if (c.slide) play(c.id, c.slide); }}>
                    {c.slide && <div className="ns-thumb" style={{ aspectRatio: `${c.slide.width} / ${c.slide.height}` }}><SlidePreview slide={opened(c.slide, slide!)} /></div>}
                    <button type="button" className="ns-name" disabled={!c.fits} onClick={() => use(c)}>{c.name}</button>
                    {(c.slide && !c.fits) ? <span className="ns-about">Too much text for this one</span> : c.about && <span className="ns-about">{c.about}</span>}
                  </div>
                ))}
              </div>
              {cards.length > 0 && missing.length > 0 && <p className="hint">Not shown: {missing.map((x) => `${x.d.name} (${x.why!.charAt(0).toLowerCase()}${x.why!.slice(1)})`).join(', ')}.</p>}
              {stays && <p className="hint">The other layers on this slide stay as they are, because they do more than open words with a click.</p>}
            </>
          )}
          {look && !rolled && (
            <div className="cd-course">
              <span>A design you pick here changes this slide only.</span>
              <button type="button" className="btn" onClick={wholeCourse}>Use {look.name} on the whole course</button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
