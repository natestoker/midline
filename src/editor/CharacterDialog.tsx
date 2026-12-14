// Character builder (Insert > Image > Character, Edit character on a
// picture made here, or a double-click on one). Mix and match a body, face,
// hair, facial hair and glasses from a character generator (Open Peeps built
// in), pick a color per part, then place it as a picture. The picture remembers its
// parts in ImageProps.character so it can be changed later. Save to library
// keeps a character under a name for any slide or course (the Saved tab).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from './Modal';
import { useUiStore } from '../state/uiStore';
import { useCurrentSlide, useProjectStore, walkBlocks } from '../state/projectStore';
import type { Block, ImageProps, Slide } from '../schema/types';
import {
  applyCharacter, characterColor, characterColorsFor, characterGenerators, characterPicture, characterView, loadCharacterGenerator, resolveCharacterColors, svgDataUrl, svgDocument,
  type CharacterChoice, type CharacterGenerator
} from './characters/generators';
import { cleanChoice, nextCharacterName, useCharacterLibrary, type SavedCharacter } from './characters/library';
import { CharacterCredit } from './CharacterSection';
import { SaveCharacterForm, SavedCharacters } from './SavedCharacters';
import { placeSize } from './mediaLibrary';
import { THEME_SLOTS, THEME_SLOT_SHORT, isThemeRef, parseThemeRef, refHex, themeColorsOf, themeRef } from '../shared/theme';

export function CharacterDialog() {
  const tool = useUiStore((s) => s.tool);
  if (tool !== 'character' && tool !== 'characterEdit') return null;
  return <Inner editing={tool === 'characterEdit'} />;
}

// The selected picture, when it is a character.
function useEditedBlock(editing: boolean): Block | null {
  const slide = useCurrentSlide();
  const blockId = useProjectStore((s) => s.selection.blockId);
  if (!editing) return null;
  const b = slide.layers.flatMap((l) => walkBlocks(l.blocks)).find((x) => x.id === blockId && x.type === 'image');
  return b && (b.props as ImageProps).character ? b : null;
}

// Character pictures are sized by height: about two thirds of the slide for
// a full body, half for head and shoulders.
export function characterSize(viewBox: string, slideW: number, slideH: number): { w: number; h: number } {
  const [, , vw, vh] = viewBox.split(/\s+/).map(Number);
  const h = Math.round(slideH * (vh / vw > 1.4 ? 0.7 : 0.5));
  const w = Math.round((h * vw) / vh);
  return placeSize(w, h, slideW, slideH);
}

// Adds a character picture to the middle of a slide. Used by the builder
// and by command search (insert a saved character in one step).
export function addCharacterBlock(gen: CharacterGenerator, choice: CharacterChoice, slide: Pick<Slide, 'width' | 'height'>, view?: string, src?: string) {
  const theme = useProjectStore.getState().project.theme;
  if (!view || !src) ({ view, src } = characterPicture(gen, choice, theme));
  const size = characterSize(view, slide.width, slide.height);
  useProjectStore.getState().addBlock('image', (b) => {
    b.name = 'Character';
    b.w = size.w;
    b.h = size.h;
    const p = b.props as ImageProps;
    p.fit = 'contain';
    p.alt = '';
    p.credit = gen.credit;
    applyCharacter(b, gen, choice, src!, view!, theme);
  }, { x: slide.width / 2, y: slide.height / 2 });
}

// Inserts a saved character on the current slide (command search).
export async function insertSavedCharacter(id: string): Promise<boolean> {
  const saved = useCharacterLibrary.getState().characters.find((c) => c.id === id);
  if (!saved) return false;
  const gen = await loadCharacterGenerator(saved.generator);
  if (!gen) return false;
  const ps = useProjectStore.getState();
  const slide = ps.project.slides.find((s) => s.id === ps.selection.slideId) ?? ps.project.slides[0];
  if (!slide) return false;
  addCharacterBlock(gen, cleanChoice(gen, saved), slide);
  return true;
}

export const SAVED_TAB = 'saved';

// The character set picked last, so the builder opens on it next time.
// Midline people the first time.
const SET_KEY = 'midline.characterSet';
function lastSet(): string {
  const ids = characterGenerators().map((g) => g.id);
  try {
    const v = localStorage.getItem(SET_KEY);
    if (v && ids.includes(v)) return v;
  } catch { /* storage off */ }
  return ids[0] ?? 'midline';
}
function rememberSet(id: string) {
  try { localStorage.setItem(SET_KEY, id); } catch { /* storage off */ }
}

function Inner({ editing }: { editing: boolean }) {
  const close = () => useUiStore.getState().setTool(null);
  const slide = useCurrentSlide();
  const edited = useEditedBlock(editing);
  const start = edited ? (edited.props as ImageProps).character! : null;
  const [genId, setGenId] = useState(start?.generator ?? lastSet());
  const [gen, setGen] = useState<CharacterGenerator | null>(null);
  const [choice, setChoice] = useState<CharacterChoice | null>(start ? { parts: { ...start.parts }, colors: { ...start.colors }, flip: start.flip, ...(start.states && !start.states.length ? { states: false } : {}) } : null);
  const [slotId, setSlotId] = useState(() => (useUiStore.getState().characterSaved ? SAVED_TAB : 'pose'));
  const library = useCharacterLibrary((s) => s.characters);
  const [saveName, setSaveName] = useState(() => nextCharacterName(useCharacterLibrary.getState().characters));
  const [failed, setFailed] = useState(false);
  // A saved character from another set, used once that set has loaded.
  const pending = useRef<SavedCharacter | null>(null);

  useEffect(() => {
    let live = true;
    loadCharacterGenerator(genId).then((g) => {
      if (!live) return;
      if (!g) { setFailed(true); return; }
      setGen(g);
      setSlotId((cur) => (cur === SAVED_TAB ? cur : g.slots[0].id));
      const saved = pending.current?.generator === g.id ? pending.current : null;
      pending.current = null;
      setChoice((c) => (saved ? cleanChoice(g, saved) : c && start?.generator === g.id ? c : g.defaults()));
    }).catch(() => live && setFailed(true));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genId]);

  const theme = useProjectStore((s) => s.project.theme);
  const markup = useMemo(() => (gen && choice ? gen.render(resolveCharacterColors(gen, choice, theme)) : ''), [gen, choice, theme]);
  const view = useMemo(() => (gen && markup ? characterView(gen, markup) : '0 0 850 1200'), [gen, markup]);

  if (failed) {
    return <Modal title="Character" onClose={close} width="520px"><p className="media-note">The character parts could not be loaded.</p></Modal>;
  }
  if (!gen || !choice) {
    return <Modal title="Character" onClose={close} width="520px"><p className="media-note">Loading characters...</p></Modal>;
  }

  const onSaved = slotId === SAVED_TAB;
  const slot = gen.slots.find((s) => s.id === slotId) ?? gen.slots[0];
  const set = (fn: (c: CharacterChoice) => void) => setChoice((c) => { const n = { parts: { ...c!.parts }, colors: { ...c!.colors }, flip: c!.flip, states: c!.states }; fn(n); return n; });
  const step = (dir: 1 | -1) => {
    const i = slot.options.findIndex((o) => o.id === choice.parts[slot.id]);
    const next = slot.options[(i + dir + slot.options.length) % slot.options.length];
    set((c) => { c.parts[slot.id] = next.id; });
  };
  const current = slot.options.find((o) => o.id === choice.parts[slot.id]);

  const place = () => {
    const svg = svgDocument(markup, view, choice.flip);
    const src = svgDataUrl(svg);
    const store = useProjectStore.getState();
    if (edited) {
      const [, , vw, vh] = view.split(/\s+/).map(Number);
      store.updateBlock(edited.id, (b) => {
        const p = b.props as ImageProps;
        // A character from another set takes that set's credit.
        p.credit = gen.credit;
        applyCharacter(b, gen, choice, src, view, theme);
        // Keep the height and follow the new outline's width.
        if (vw && vh) b.w = Math.round((b.h * vw) / vh);
      });
    } else {
      addCharacterBlock(gen, choice, slide, view, src);
    }
    close();
  };

  const saveToLibrary = () => {
    const lib = useCharacterLibrary.getState();
    const saved = lib.save(saveName, gen.id, choice);
    const ui = useUiStore.getState();
    ui.setToast({ message: useCharacterLibrary.getState().kept ? `Saved "${saved.name}" to your character library` : 'This browser did not keep the character. Try Export in the Saved tab.' });
    setSaveName(nextCharacterName(useCharacterLibrary.getState().characters));
  };

  let lastGroup: string | undefined;
  const gens = characterGenerators();
  return (
    <Modal title={edited ? 'Edit character' : 'Character'} onClose={close} width="900px">
      <div className="char-dlg">
        <div className="char-side">
          <div className="char-preview" aria-label="Preview" role="img"
            dangerouslySetInnerHTML={{ __html: svgDocument(markup, view, choice.flip) }} />
          <div className="char-row">
            <button type="button" className="btn" onClick={() => setChoice({ ...gen.random(), states: choice.states })}>Random</button>
            <label className="char-check"><input type="checkbox" checked={!!choice.flip} onChange={(e) => set((c) => { c.flip = e.target.checked || undefined; })} /> Mirror</label>
          </div>
          {gen.stateSlots?.length ? (
            <label className="char-check char-states">
              <input type="checkbox" checked={choice.states !== false} onChange={(e) => set((c) => { c.states = e.target.checked ? undefined : false; })} />
              {' '}Add every {gen.stateSlots.map((id) => gen.slots.find((s) => s.id === id)?.label.toLowerCase()).filter(Boolean).join(' and ')} as a state
            </label>
          ) : null}
          <SaveCharacterForm name={saveName} onName={setSaveName} onSave={saveToLibrary} />
          <div className="char-color-list">
          {characterColorsFor(gen, choice).map((col) => {
            // A theme color is kept as the reference, so it follows the
            // course theme. Skin only offers the character's own tones.
            const raw = choice.colors[col.id];
            const ref = !col.skin && isThemeRef(raw) ? raw : null;
            const value = ref ? refHex(parseThemeRef(ref)!, theme).toLowerCase() : characterColor(gen, choice, col.id);
            return (
              <fieldset key={col.id} className="char-colors">
                <legend>{col.label}</legend>
                {col.swatches.map((sw) => (
                  <button key={sw} type="button" className={`char-swatch${!ref && value === sw ? ' on' : ''}`} style={{ background: sw }}
                    aria-label={`${col.label} ${sw}`} aria-pressed={!ref && value === sw}
                    onClick={() => set((c) => { c.colors[col.id] = sw; })} />
                ))}
                <input type="color" aria-label={`${col.label}, any color`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'}
                  onChange={(e) => set((c) => { c.colors[col.id] = e.target.value; })} />
                {!col.skin && (
                  <span className="char-theme-swatches" role="group" aria-label={`${col.label}, theme colors`}>
                    {THEME_SLOTS.filter((sl) => sl !== 'hlink' && sl !== 'folHlink').map((sl) => {
                      const r = themeRef(sl);
                      return (
                        <button key={sl} type="button" className={`char-swatch char-swatch-theme${ref === r ? ' on' : ''}`}
                          style={{ background: themeColorsOf(theme)[sl] }} title={`Theme: ${THEME_SLOT_SHORT[sl]}`}
                          aria-label={`${col.label} theme ${THEME_SLOT_SHORT[sl]}`} aria-pressed={ref === r}
                          onClick={() => set((c) => { c.colors[col.id] = r; })} />
                      );
                    })}
                  </span>
                )}
              </fieldset>
            );
          })}
          </div>
          <CharacterCredit gen={gen} />
        </div>
        <div className="char-main">
          {gens.length > 1 && (
            <label className="char-gen">Characters from
              <select className="input input-inline char-gen-select" value={genId} onChange={(e) => { setGen(null); setChoice(null); setGenId(e.target.value); rememberSet(e.target.value); }}>
                {gens.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
          )}
          <div className="tabs" role="tablist" aria-label="Character parts">
            {gen.slots.map((s) => (
              <button key={s.id} type="button" role="tab" id={`char-tab-${s.id}`} aria-selected={!onSaved && s.id === slot.id} aria-controls="char-panel"
                className={`tab${!onSaved && s.id === slot.id ? ' active' : ''}`} onClick={() => setSlotId(s.id)}>{s.label}</button>
            ))}
            <button type="button" role="tab" id="char-tab-saved" aria-selected={onSaved} aria-controls="char-panel"
              className={`tab${onSaved ? ' active' : ''}`} onClick={() => setSlotId(SAVED_TAB)}>Saved{library.length ? ` (${library.length})` : ''}</button>
          </div>
          {onSaved ? (
            <div id="char-panel" role="tabpanel" aria-labelledby="char-tab-saved" className="char-saved-panel">
              <SavedCharacters gen={gen} onUse={(c) => {
                if (c.generator === gen.id) { setChoice({ ...cleanChoice(gen, c), states: choice.states }); return; }
                pending.current = c;
                setGen(null); setChoice(null); setGenId(c.generator); rememberSet(c.generator);
              }} />
            </div>
          ) : <>
          <div className="char-row">
            <button type="button" className="btn" aria-label={`Previous ${slot.label.toLowerCase()}`} onClick={() => step(-1)}>&lsaquo;</button>
            <span className="char-current">{current?.label ?? ''}</span>
            <button type="button" className="btn" aria-label={`Next ${slot.label.toLowerCase()}`} onClick={() => step(1)}>&rsaquo;</button>
          </div>
          <div id="char-panel" role="tabpanel" aria-labelledby={`char-tab-${slot.id}`} className="char-grid">
            {slot.options.map((o) => {
              const head = o.group && o.group !== lastGroup ? <h3 key={`g-${o.group}`} className="char-group">{o.group}</h3> : null;
              lastGroup = o.group;
              const trial = { ...choice, parts: { ...choice.parts, [slot.id]: o.id } };
              for (const hide of slot.thumbHide ?? []) trial.parts[hide] = '';
              const tv = slot.thumbView ? slot.thumbView(trial, o.id) : view;
              const on = choice.parts[slot.id] === o.id;
              return [head,
                <button key={o.id} type="button" className={`char-opt${on ? ' on' : ''}`} aria-pressed={on} title={o.label} aria-label={o.label}
                  onClick={() => set((c) => { c.parts[slot.id] = o.id; })}>
                  <span dangerouslySetInnerHTML={{ __html: svgDocument(gen.render(resolveCharacterColors(gen, trial, theme)), tv) }} />
                </button>];
            })}
          </div>
          </>}
          <div className="modal-actions">
            <button type="button" className="btn" onClick={close}>Cancel</button>
            <button type="button" className="btn btn-accent" onClick={place}>{edited ? 'Save changes' : 'Add to this slide'}</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
