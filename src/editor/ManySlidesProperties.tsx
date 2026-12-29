import type { NavOverride, Slide, SlideBackground } from '../schema/types';
import { useProjectStore } from '../state/projectStore';
import { shared } from '../engine/manySlides';
import { slideMasters } from '../engine/masters';
import { sceneMap } from '../engine/scenes';
import { LOOKS } from '../shared/slideLooks';
import { MOTIONS } from '../shared/slideMotion';
import { TRANSITION_OPTIONS } from '../shared/transitions';
import { NAV_OVERRIDE_OPTIONS } from '../runtime/PlayerChrome';
import { SIZE_PRESETS } from './SlideProperties';
import { ColorInput, Field, ImagePicker, NumberInput, SelectInput } from './fields';
import { Section } from './Section';
import { onPicked, pickedToScene, restylePicked } from './manySlides';

// Inspect, Slide, with several slides picked: the settings that make sense on
// all of them. A setting the slides don't share reads "Different on each",
// and stays that way until one is picked.
const MIXED = '__mixed';

export function ManySlidesProperties({ slides }: { slides: Slide[] }) {
  const project = useProjectStore((s) => s.project);
  const masters = slideMasters(project);
  const scenes = project.scenes ?? [];
  const inScene = sceneMap(project);

  const pick = (label: string, read: (s: Slide) => string, options: { value: string; label: string }[], set: (v: string) => void, off = false) => {
    const now = shared(slides, read);
    const known = now.same && options.some((o) => o.value === now.value);
    return (
      <Field label={label}>
        <SelectInput ariaLabel={label} disabled={off} value={known ? now.value : MIXED}
          options={[...(known ? [] : [{ value: MIXED, label: now.same ? 'Custom' : 'Different on each' }]), ...options]}
          onChange={(v) => { if (v !== MIXED) set(v); }} />
      </Field>
    );
  };
  const nav = (label: string, which: 'next' | 'back' | 'submit') => pick(label, (s) => String(s.nav?.[which] ?? ''), NAV_OVERRIDE_OPTIONS, (v) => onPicked((s) => {
    const n: Record<string, unknown> = { ...(s.nav ?? {}) };
    if (v) n[which] = v as NavOverride; else delete n[which];
    s.nav = Object.keys(n).length ? (n as Slide['nav']) : undefined;
  }));
  const bg = shared(slides, (s) => s.background);
  const kind = shared(slides, (s) => s.background?.type ?? '');
  const setBg = (next: SlideBackground | undefined) => onPicked((s) => { s.background = next && { ...next }; });
  const patchBg = (patch: Partial<SlideBackground>) => onPicked((s) => { s.background = { ...(s.background ?? { type: 'color' }), ...patch } as SlideBackground; });
  const first = slides.find((s) => s.background)?.background;
  const translating = !!project.viewing;

  return (
    <div className="panel-scroll slide-props">
      <Section id="many.look" title="Look and motion" keywords="design style colors fonts theme restyle animation entrance motion" defaultOpen>
        <div className="insp-items">
          <div className="insp-grid">
            {pick('Look', (s) => s.look ?? '', [{ value: '', label: 'Course theme' }, ...LOOKS.map((l) => ({ value: l.id, label: l.name }))], (v) => restylePicked(v), translating)}
            <Field label="Entrances">
              <SelectInput ariaLabel="Entrances" disabled={translating} value="keep" options={MOTIONS.map((m) => ({ value: m.id, label: m.name }))} onChange={(v) => { if (v !== 'keep') restylePicked(null, v); }} />
            </Field>
          </div>
          <p className="hint">{translating ? 'Switch to the original language to change the look.' : 'A look changes colors and fonts. Nothing moves on the slides.'}</p>
        </div>
      </Section>

      <Section id="many.background" title="Background" keywords="color gradient image fill" defaultOpen>
        <div className="insp-items">
          <div className="insp-grid">
            {pick('Background', (s) => s.background?.type ?? '', [
              { value: '', label: 'None (theme or master)' }, { value: 'color', label: 'Color' }, { value: 'gradient', label: 'Gradient' }, { value: 'image', label: 'Image' }
            ], (v) => setBg(v === '' ? undefined
              : v === 'color' ? { type: 'color', color: first?.color ?? '#0b1f17' }
                : v === 'gradient' ? { type: 'gradient', from: first?.from ?? '#123b2b', to: first?.to ?? '#0b1210', angle: first?.angle ?? 135 }
                  : { type: 'image', src: first?.src ?? '', fit: first?.fit ?? 'cover' }))}
            {kind.same && kind.value === 'color' && <Field label="Fill"><ColorInput value={shared(slides, (s) => s.background?.color ?? '').same ? first?.color ?? '' : ''} onChange={(v) => patchBg({ color: v })} /></Field>}
            {kind.same && kind.value === 'gradient' && (
              <>
                <Field label="From"><ColorInput value={bg.same ? first?.from ?? '' : ''} onChange={(v) => patchBg({ from: v })} /></Field>
                <Field label="To"><ColorInput value={bg.same ? first?.to ?? '' : ''} onChange={(v) => patchBg({ to: v })} /></Field>
                {bg.same && <Field label="Angle"><NumberInput value={first?.angle ?? 135} step={15} onChange={(v) => patchBg({ angle: v })} /></Field>}
              </>
            )}
          </div>
          {kind.same && kind.value === 'image' && <ImagePicker src={bg.same ? first?.src ?? '' : ''} onChange={(src) => patchBg({ src })} />}
        </div>
      </Section>

      <Section id="many.slide" title="Slides" keywords="master transition revisit resume reset size width height scene" defaultOpen>
        <div className="insp-items">
          <div className="insp-grid">
            {masters.length > 0 && pick('Master', (s) => (masters.some((m) => m.id === s.masterId) ? s.masterId! : ''), [{ value: '', label: 'None' }, ...masters.map((m) => ({ value: m.id, label: m.name }))],
              (v) => onPicked((s) => { if (v) s.masterId = v; else delete s.masterId; }))}
            {pick('Transition', (s) => s.transition ?? '', [{ value: '', label: 'Course default' }, ...TRANSITION_OPTIONS],
              (v) => onPicked((s) => { s.transition = v === '' ? undefined : (v as Slide['transition']); if (!v || v === 'none') delete s.transitionSeconds; }))}
            {pick('When revisiting', (s) => s.revisit ?? 'reset', [{ value: 'reset', label: 'Reset to initial state' }, { value: 'resume', label: 'Resume saved state' }, { value: 'auto', label: 'Automatically decide' }],
              (v) => onPicked((s) => { s.revisit = v === 'reset' ? undefined : (v as Slide['revisit']); }))}
            {pick('Size', (s) => SIZE_PRESETS.find((z) => z.w === s.width && z.h === s.height)?.id ?? `${s.width}x${s.height}`, SIZE_PRESETS.map((z) => ({ value: z.id, label: z.label })),
              (v) => { const z = SIZE_PRESETS.find((x) => x.id === v); if (z) onPicked((s) => { s.width = z.w; s.height = z.h; }); })}
            {pick('Scene', (s) => inScene.get(s.id)?.id ?? '', [...(scenes.length ? [] : [{ value: '', label: 'No scenes yet' }]), ...scenes.map((s) => ({ value: s.id, label: s.name })), { value: '__new', label: 'New scene of these slides' }],
              (v) => { if (v) pickedToScene(v === '__new' ? null : v); })}
          </div>
        </div>
      </Section>

      <Section id="many.phone" title="Phone layout" keywords="mobile reflow fit responsive">
        <div className="insp-items">
          {pick('On a phone held upright', (s) => s.phoneLayout ?? '', [{ value: '', label: 'Auto' }, { value: 'reflow', label: 'One column (reflow)' }, { value: 'fit', label: 'Wide layout (fit to screen)' }],
            (v) => onPicked((s) => { s.phoneLayout = v === '' ? undefined : (v as 'reflow' | 'fit'); }))}
        </div>
      </Section>

      <Section id="many.buttons" title="Player buttons on these slides" keywords="next back submit navigation nav" defaultOpen>
        <div className="insp-items">
          <div className="insp-grid">
            {nav('Next button', 'next')}
            {nav('Back button', 'back')}
            {nav('Submit button', 'submit')}
          </div>
        </div>
      </Section>
    </div>
  );
}
