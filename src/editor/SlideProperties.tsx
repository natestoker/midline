import { isSymbolSlide, symbolInstances } from '../engine/symbols';
import { phoneLayoutFor } from '../runtime/phoneLayout';
import { useState } from 'react';
import { useCurrentSlide, useProjectStore } from '../state/projectStore';
import { Row, Field, NumberInput, SelectInput, TextInput, CheckboxInput, ImagePicker, ColorInput } from './fields';
import { Slide, NavOverride, SlideBackground } from '../schema/types';
import { NAV_OVERRIDE_OPTIONS } from '../runtime/PlayerChrome';
import { BakeNarration } from './BakeNarration';
import { VoiceRecorder } from './VoiceRecorder';
import { Modal } from './Modal';
import { TRANSITION_OPTIONS, transitionPace } from '../shared/transitions';
import { planMorph } from '../engine/morph';
import { Section } from './Section';
import { useUiStore } from '../state/uiStore';
import { FocusOrderSection } from './FocusOrderSection';
import { QuestionSection } from './QuestionSection';
import { CaptionsSection } from './CaptionsSection';
import { isFeedbackMaster, masterUseCount, masterUsers, realSlides, slideMasters } from '../engine/masters';


// Slide size presets. 9:16 is for phone-first (portrait) courses.
export const SIZE_PRESETS = [
  { id: '16x9', label: '16:9 (1280 x 720)', w: 1280, h: 720 },
  { id: '4x3', label: '4:3 (960 x 720)', w: 960, h: 720 },
  { id: '9x16', label: '9:16 portrait (720 x 1280)', w: 720, h: 1280 },
  { id: '1x1', label: '1:1 square (1080 x 1080)', w: 1080, h: 1080 }
];

export function SlideProperties() {
  const slide = useCurrentSlide();
  const mutate = useProjectStore((s) => s.mutate);
  const allSlides = useProjectStore((s) => s.project.slides);
  const project = useProjectStore((s) => s.project);
  const masters = slideMasters(project);
  const [audioOpen, setAudioOpen] = useState(false);

  if (!slide) return null;

  const hasCaptions = Boolean(slide.timeline?.captionsVtt);
  const bg = slide.background;
  const patchBg = (patch: Partial<SlideBackground>) =>
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      if (s) s.background = { ...(s.background ?? { type: 'color' }), ...patch } as SlideBackground;
    });
  const setBgType = (t: string) =>
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      if (!s) return;
      if (t === '') { s.background = undefined; return; }
      const prev = s.background;
      if (t === 'color') s.background = { type: 'color', color: prev?.color ?? '#0b1f17' };
      else if (t === 'gradient') s.background = { type: 'gradient', from: prev?.from ?? '#123b2b', to: prev?.to ?? '#0b1210', angle: prev?.angle ?? 135 };
      else s.background = { type: 'image', src: prev?.src ?? '', fit: prev?.fit ?? 'cover' };
    });
  const setNav = (which: 'next' | 'back' | 'submit' | 'seek' | 'gestures' | 'menu' | 'notes', v: string) =>
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      if (!s) return;
      const nav: Record<string, unknown> = { ...(s.nav ?? {}) };
      if (v === '') delete nav[which];
      else if (v === 'off') nav[which] = false;
      else nav[which] = v as NavOverride;
      s.nav = Object.keys(nav).length ? (nav as Slide['nav']) : undefined;
    });
  const setMenu = (patch: NonNullable<Slide['menu']>) =>
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      if (!s) return;
      const menu = { ...s.menu, ...patch };
      s.menu = menu.title || menu.hidden ? { ...(menu.title ? { title: menu.title } : {}), ...(menu.hidden ? { hidden: true } : {}) } : undefined;
    });

  return (
    <div className="panel-scroll slide-props">
      <Section id="slide.slide" title="Slide" keywords="name design layout transition lightbox width height size revisit resume reset master layout background" defaultOpen>
        <div className="insp-items">
          <div className="insp-grid">
            <Field label="Name">
              <TextInput
                value={slide.name}
                onChange={(v) => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s) s.name = v; })}
              />
            </Field>
            {!slide.master && (
              <button type="button" className="btn" onClick={() => useUiStore.getState().setTool('changeDesign')}>Change design</button>
            )}
            {isSymbolSlide(slide) ? (
              <p className="hint" data-master-note>
                This is a symbol. Its base-layer objects, their states and their triggers show in every copy, and changing them here changes every copy. A copy can have its own words, position and size.
                {' '}{(() => { const n = symbolInstances(project, slide.id).length; return n ? `${n} cop${n === 1 ? 'y' : 'ies'} placed.` : 'No copies placed yet: place one from Insert, Symbol.'; })()}
              </p>
            ) : isFeedbackMaster(slide) ? (
              <p className="hint" data-master-note>
                This is a feedback master: the shared look of feedback layers. A layer that uses it shows these objects under its own. The text box named "Feedback text" only marks where each layer's words go and is not shown. "Hide layer: Base layer" on a button here closes whichever layer is showing it.
                {' '}{(() => { const n = masterUseCount(project, slide.id); return n ? `${n} slide${n === 1 ? ' uses' : 's use'} it.` : 'No layer uses it yet: pick it in a layer\'s options, or add feedback layers to a question.'; })()}
              </p>
            ) : slide.master ? (
              <p className="hint" data-master-note>
                This is a slide master. Its objects, background and triggers show on every slide that uses it, under the slide's own objects.
                {' '}{(() => { const n = masterUseCount(project, slide.id); return n ? `${n} slide${n === 1 ? ' uses' : 's use'} it.` : 'No slide uses it yet: open a slide and pick it under Master.'; })()}
              </p>
            ) : null}
            {slide.master && !isSymbolSlide(slide) && masterUseCount(project, slide.id) > 0 && (
              <div className="master-users" aria-label="Slides that use this master" role="group">
                {realSlides(project).map((x, i) => masterUsers(project, slide.id).includes(x) && (
                  <button key={x.id} type="button" className="btn btn-ghost" title="Go to this slide"
                    onClick={() => useProjectStore.getState().select({ slideId: x.id, layerId: x.layers[0].id, blockId: null, blockIds: [] })}>
                    {i + 1}. {x.name}
                  </button>
                ))}
              </div>
            )}
            {!slide.master && (
              <Field label="Master">
                <SelectInput
                  ariaLabel="Slide master"
                  value={masters.some((m) => m.id === slide.masterId) ? slide.masterId! : ''}
                  options={[{ value: '', label: masters.length ? 'None' : 'None (add one in the slide list)' }, ...masters.map((m) => ({ value: m.id, label: m.name }))]}
                  onChange={(v) => mutate((p) => { const s = p.slides.find((sl) => sl.id === slide.id); if (s) { if (v) s.masterId = v; else delete s.masterId; } })}
                />
                {masters.length > 0 && realSlides(project).length > 1 && (
                  <button className="btn btn-ghost" title="Give every slide in the course this slide's master setting"
                    onClick={() => mutate((p) => { for (const s of p.slides) if (!s.master) { if (slide.masterId) s.masterId = slide.masterId; else delete s.masterId; } })}>
                    Use on all slides
                  </button>
                )}
              </Field>
            )}
            {!slide.master && <Field label="Transition">
              <SelectInput
                value={slide.transition ?? ''}
                options={[{ value: '', label: 'Course default' }, ...TRANSITION_OPTIONS]}
                onChange={(v) => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s) { s.transition = v === '' ? undefined : (v as Slide['transition']); if (!v || v === 'none') delete s.transitionSeconds; } })}
              />
            </Field>}
            {!slide.master && slide.transition && slide.transition !== 'none' && <Field label="Seconds">
              <NumberInput ariaLabel="Transition length in seconds" min={0} max={10} step={0.1}
                value={slide.transitionSeconds ?? transitionPace(slide.transition)}
                onChange={(v) => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s) s.transitionSeconds = Math.max(0, Math.min(10, Number.isFinite(v) ? v : 0)); })}
              />
            </Field>}
            {!slide.master && !slide.lightbox && <MorphHint slide={slide} />}
            {!slide.lightbox && !slide.master && (
              <Field label="When revisiting">
                <SelectInput
                  ariaLabel="When revisiting"
                  value={slide.revisit ?? 'reset'}
                  options={[
                    { value: 'reset', label: 'Reset to initial state' },
                    { value: 'resume', label: 'Resume saved state' },
                    { value: 'auto', label: 'Automatically decide' }
                  ]}
                  onChange={(v) => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s) s.revisit = v === 'reset' ? undefined : (v as Slide['revisit']); })}
                />
              </Field>
            )}
            {!slide.master && <Field label="Lightbox">
              <label className="checkbox tiny" title="Show this slide as a popup over another slide (Triggers: Open lightbox). It is left out of Next, Back, the menu and completion.">
                <input
                  type="checkbox"
                  checked={!!slide.lightbox}
                  onChange={(e) => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s) s.lightbox = e.target.checked || undefined; })}
                />
                <span>Use as lightbox</span>
              </label>
            </Field>}
            <Field label="Size">
              <SelectInput
                value={SIZE_PRESETS.find((z) => z.w === slide.width && z.h === slide.height)?.id ?? ''}
                options={[{ value: '', label: 'Custom' }, ...SIZE_PRESETS.map((z) => ({ value: z.id, label: z.label }))]}
                onChange={(v) => { const z = SIZE_PRESETS.find((x) => x.id === v); if (z) mutate((p) => { const s = p.slides.find((sl) => sl.id === slide.id); if (s) { s.width = z.w; s.height = z.h; } }); }}
              />
            </Field>
            <Row>
            <Field label="Width">
              <NumberInput
                value={slide.width} min={320}
                onChange={(v) => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s) s.width = v; })}
              />
            </Field>
            <Field label="Height">
              <NumberInput
                value={slide.height} min={240}
                onChange={(v) => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s) s.height = v; })}
              />
            </Field>
            </Row>
            {allSlides.some((s) => s.width !== slide.width || s.height !== slide.height) && (
              <button type="button" className="btn btn-ghost" title="Give every slide this width and height. Objects keep their positions."
                onClick={() => mutate((p) => { p.slides.forEach((s) => { s.width = slide.width; s.height = slide.height; }); })}>
                Use this size on every slide
              </button>
            )}
          </div>
        </div>
      </Section>

      {!slide.master && <Section id="slide.phone-layout" title="Phone layout" keywords="mobile reflow fit responsive" defaultOpen>
        <div className="insp-items">
          <Field label="On a phone held upright">
            <SelectInput
              value={slide.phoneLayout ?? ''}
              options={[
                { value: '', label: `Auto (${phoneLayoutFor({ ...slide, phoneLayout: undefined }).mode === 'reflow' ? 'one column' : 'wide layout'})` },
                { value: 'reflow', label: 'One column (reflow)' },
                { value: 'fit', label: 'Wide layout (fit to screen)' }
              ]}
              onChange={(v) => mutate((p) => { const s = p.slides.find((sl) => sl.id === slide.id); if (s) s.phoneLayout = v === '' ? undefined : (v as 'reflow' | 'fit'); })}
            />
          </Field>
          <p className="hint">Auto: {phoneLayoutFor({ ...slide, phoneLayout: undefined }).reason}. One column shows the blocks top to bottom at readable sizes. Press Phone in the status bar to see it as you work, change the order or leave objects out.</p>
        </div>
      </Section>}

      <Section id="slide.background" title="Background" keywords="color gradient image fill" defaultOpen>
        <div className="insp-items">
          <div className="insp-grid">
            <Field label="Background">
              <SelectInput
                value={bg?.type ?? ''}
                options={[
                  { value: '', label: !slide.master && masters.some((m) => m.id === slide.masterId && m.background) ? "The master's" : 'None (theme)' },
                  { value: 'color', label: 'Color' },
                  { value: 'gradient', label: 'Gradient' },
                  { value: 'image', label: 'Image' }
                ]}
                onChange={setBgType}
              />
            </Field>
            {bg?.type === 'color' && (
              <Field label="Fill"><ColorInput value={bg.color ?? ''} onChange={(v) => patchBg({ color: v })} /></Field>
            )}
            {bg?.type === 'gradient' && (
              <>
                <Field label="From"><ColorInput value={bg.from ?? ''} onChange={(v) => patchBg({ from: v })} /></Field>
                <Field label="To"><ColorInput value={bg.to ?? ''} onChange={(v) => patchBg({ to: v })} /></Field>
                <Field label="Angle"><NumberInput value={bg.angle ?? 135} step={15} onChange={(v) => patchBg({ angle: v })} /></Field>
              </>
            )}
            {bg?.type === 'image' && (
              <Field label="Fit">
                <SelectInput
                  value={bg.fit ?? 'cover'}
                  options={[{ value: 'cover', label: 'Cover' }, { value: 'contain', label: 'Contain' }, { value: 'tile', label: 'Tile' }]}
                  onChange={(v) => patchBg({ fit: v as SlideBackground['fit'] })}
                />
              </Field>
            )}
          </div>
          {bg?.type === 'image' && (
            <ImagePicker src={bg.src ?? ''} onChange={(src) => patchBg({ src })} />
          )}
        </div>
      </Section>

      {!slide.master && <Section id="slide.timeline" title="Timeline" keywords="duration auto-advance captions length" defaultOpen>
        <div className="insp-items">
          {!slide.timeline ? (
            <button className="btn" onClick={() => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s) s.timeline = { duration: 10, autoAdvance: false }; })}>
              Add Timeline
            </button>
          ) : (
            <>
              <Field label="Duration (s)">
                <NumberInput
                  value={slide.timeline.duration} min={1}
                  onChange={(v) => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s?.timeline) s.timeline.duration = Math.max(1, v); })}
                />
              </Field>
              <CheckboxInput
                label="Auto-advance"
                checked={slide.timeline.autoAdvance}
                onChange={(v) => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s?.timeline) s.timeline.autoAdvance = v; })}
              />
              <button className="btn btn-ghost btn-danger" onClick={() => mutate((p) => { const s = p.slides.find(sl => sl.id === slide.id); if (s) s.timeline = undefined; })}>
                Remove timeline
              </button>
              <span className={`cc-badge ${hasCaptions ? 'on' : 'off'}`} title={hasCaptions ? 'This slide has closed captions - they play over the stage and the CC button shows in the player.' : 'No captions yet. Open Captions below to generate them from the slide\'s sound, or bake narration from notes (Audio).'}>
                <b>CC</b> {hasCaptions ? 'on this slide' : 'none yet'}
              </span>
            </>
          )}
        </div>
      </Section>}

      {!slide.master && <Section id="slide.player-buttons-on-this-slide" title="Player buttons on this slide" keywords="next back submit navigation nav seekbar seek swipe gestures menu notes" defaultOpen>
        <div className="insp-items">
          <div className="insp-grid">
            <Field label="Next button">
              <SelectInput value={slide.nav?.next ?? ''} options={NAV_OVERRIDE_OPTIONS} onChange={(v) => setNav('next', v)} />
            </Field>
            <Field label="Back button">
              <SelectInput value={slide.nav?.back ?? ''} options={NAV_OVERRIDE_OPTIONS} onChange={(v) => setNav('back', v)} />
            </Field>
            <Field label="Submit button">
              <SelectInput value={slide.nav?.submit ?? ''} options={NAV_OVERRIDE_OPTIONS} onChange={(v) => setNav('submit', v)} />
            </Field>
            <Field label="Seekbar">
              <SelectInput value={slide.nav?.seek ?? ''} options={[{ value: '', label: 'Shown' }, { value: 'hide', label: 'Hidden' }]} onChange={(v) => setNav('seek', v)} />
            </Field>
            <Field label="Swipe">
              <SelectInput value={slide.nav?.gestures === false ? 'off' : ''} options={[{ value: '', label: 'Course setting' }, { value: 'off', label: 'Off on this slide' }]} onChange={(v) => setNav('gestures', v)} />
            </Field>
            <Field label="Menu tab">
              <SelectInput value={slide.nav?.menu === false ? 'off' : ''} options={[{ value: '', label: 'Course setting' }, { value: 'off', label: 'Hidden on this slide' }]} onChange={(v) => setNav('menu', v)} />
            </Field>
            <Field label="Notes tab">
              <SelectInput value={slide.nav?.notes === false ? 'off' : ''} options={[{ value: '', label: 'Course setting' }, { value: 'off', label: 'Hidden on this slide' }]} onChange={(v) => setNav('notes', v)} />
            </Field>
          </div>
        </div>
      </Section>}

      {!slide.master && !slide.lightbox && <Section id="slide.menu" title="Course menu" keywords="menu title name hide sidebar outline contents" defaultOpen={Boolean(slide.menu)}>
        <div className="insp-items">
          <Field label="Title in the menu">
            <TextInput value={slide.menu?.title ?? ''} placeholder={slide.name} onChange={(v) => setMenu({ title: v || undefined })} />
          </Field>
          <CheckboxInput label="Show this slide in the menu" checked={!slide.menu?.hidden} onChange={(v) => setMenu({ hidden: v ? undefined : true })} />
        </div>
      </Section>}

      {!slide.master && <QuestionSection slide={slide} />}

      {!slide.master && <FocusOrderSection slide={slide} />}

      {!slide.master && <CaptionsSection slide={slide} />}

      {!slide.master && <Section id="slide.notes" title="Speaker notes" keywords="notes speaker script narration words say" defaultOpen>
        <textarea
          className="input textarea"
          rows={5}
          aria-label="Speaker notes"
          placeholder="Notes for this slide. Learners see them on the Notes tab if it is on, and Bake narration reads them aloud."
          value={slide.notes ?? ''}
          onChange={(e) => mutate((p) => { const sl = p.slides.find((x) => x.id === slide.id); if (sl) sl.notes = e.target.value || undefined; })}
        />
      </Section>}

      {!slide.master && <Section id="slide.audio" title="Audio" keywords="narration voice sound record" defaultOpen>
        <div className="insp-items">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
            <button
              className="btn"
              title="Bake speaker notes into narration, or record your own - the voice model and controls open in a dialog"
              onClick={() => setAudioOpen(true)}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
              <span className="text-xs">Narration</span>
            </button>
            {slide.timeline?.narrationSrc && <span className="hint" style={{ fontSize: 10 }}>Narration set</span>}
            {slide.timeline?.narrationSrc && <button type="button" className="btn" title="Change the narration's volume, cut rumble and quiet the background" onClick={() => useUiStore.getState().setTool('audioEditNarration')}>Edit audio</button>}
          </div>
        </div>
      </Section>}

      {audioOpen && (
        <Modal title={`Narration - ${slide.name}`} onClose={() => setAudioOpen(false)} width="min(860px, 92vw)">
          <BakeNarration slideId={slide.id} />
          <div className="divider" />
          <h3 className="panel-subtitle">Record your own</h3>
          <VoiceRecorder
            onRecorded={(dataUrl) =>
              mutate((p) => {
                const s = p.slides.find((sl) => sl.id === slide.id);
                if (!s) return;
                if (!s.timeline) s.timeline = { duration: 10, autoAdvance: false };
                s.timeline.narrationSrc = dataUrl;
              })
            }
          />
        </Modal>
      )}
    </div>
  );
}

// Says what Morph will do coming into this slide from the one before it.
function MorphHint({ slide }: { slide: Slide }) {
  const courseDefault = useProjectStore((s) => s.project.slideTransition);
  const before = useProjectStore((s) => { const list = s.project.slides.filter((x) => !x.master && !x.lightbox); const i = list.findIndex((x) => x.id === slide.id); return i > 0 ? list[i - 1] : null; });
  if ((slide.transition ?? courseDefault) !== 'morph') return null;
  const plan = planMorph(before, slide);
  const n = plan.moves.length, kept = plan.same.length;
  const from = before?.name ? `"${before.name}"` : 'the slide before';
  return (
    <p className="hint morph-hint" role="status">
      {!before ? 'Morph needs a slide before this one. As the first slide, everything fades in.'
        : n ? `Coming from ${from}, ${n} ${n === 1 ? 'object moves' : 'objects move'} to ${n === 1 ? 'its' : 'their'} new place${kept ? `, ${kept} ${kept === 1 ? 'stays' : 'stay'} put` : ''} and the rest fade in.`
          : `Nothing here matches ${from} yet, so everything fades in.`}
      {' '}Objects match when they are the same kind with the same name, or are unchanged copies. In the course it compares with whichever slide the learner came from.
    </p>
  );
}
