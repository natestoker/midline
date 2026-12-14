// Inspector section for a picture made in the Character builder: a color
// per part (skin, hair, clothes ...) and the artist's credit. Changing a
// color redraws the picture's SVG, so the canvas, Preview, the published
// course and Save as Storyline (which redraws it as a PNG) all show it.
import { useEffect, useState } from 'react';
import { nextCharacterName, useCharacterLibrary } from './characters/library';
import { SaveCharacterForm } from './SavedCharacters';
import type { Block, ImageProps } from '../schema/types';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { ColorInput, Field } from './fields';
import {
  applyCharacter, characterColor, characterColorsFor, characterView, loadCharacterGenerator, svgDataUrl, svgDocument,
  type CharacterChoice, type CharacterGenerator
} from './characters/generators';

// Short credit with a link to the artist, shown wherever an author picks or
// edits a character. Editor only: Open Peeps is CC0, so published courses
// need no credit.
export function CharacterCredit({ gen }: { gen: Pick<CharacterGenerator, 'name' | 'credit' | 'creditUrl'> }) {
  return (
    <p className="media-note char-credit">
      {gen.credit}. Free to use, no credit needed.
      {gen.creditUrl && <> Like these characters? <a href={gen.creditUrl} target="_blank" rel="noopener noreferrer">Visit {gen.name} to support the artist</a>.</>}
    </p>
  );
}

// The viewBox of a picture's current SVG, so a color change keeps the frame.
function currentView(src: string): string | null {
  try {
    const svg = new TextDecoder().decode(Uint8Array.from(atob(src.split(',')[1] ?? ''), (c) => c.charCodeAt(0)));
    return /viewBox="([^"]+)"/.exec(svg)?.[1] ?? null;
  } catch {
    return null;
  }
}

// Redraws a character picture for new colors. Exported for tests.
export function recolorCharacter(gen: CharacterGenerator, props: ImageProps, colors: Record<string, string>): { src: string; colors: Record<string, string>; view: string; choice: CharacterChoice } {
  const rec = props.character!;
  const choice: CharacterChoice = { parts: { ...rec.parts }, colors, flip: rec.flip, ...(rec.states && !rec.states.length ? { states: false } : {}) };
  const markup = gen.render(choice);
  const view = currentView(props.src) ?? characterView(gen, markup);
  return { src: svgDataUrl(svgDocument(markup, view, choice.flip)), colors, view, choice };
}

// Recolors a character block: its picture and every pose and face state.
export function recolorCharacterBlock(gen: CharacterGenerator, b: Block, colors: Record<string, string>) {
  const p = b.props as ImageProps;
  if (!p.character) return;
  const next = recolorCharacter(gen, p, colors);
  applyCharacter(b, gen, next.choice, next.src, next.view);
}

export function CharacterSection({ block }: { block: Block }) {
  const props = block.props as ImageProps;
  const rec = props.character!;
  const [gen, setGen] = useState<CharacterGenerator | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveName, setSaveName] = useState(() => nextCharacterName(useCharacterLibrary.getState().characters));
  useEffect(() => {
    let live = true;
    loadCharacterGenerator(rec.generator).then((g) => { if (live) { if (g) setGen(g); else setFailed(true); } }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [rec.generator]);

  if (failed) return <p className="media-note">The character parts could not be loaded.</p>;
  if (!gen) return <p className="media-note">Loading character...</p>;

  const choice: CharacterChoice = { parts: rec.parts, colors: rec.colors, flip: rec.flip };
  const setColor = (id: string, value: string) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(value)) return;
    useProjectStore.getState().updateBlock(block.id, (b) => {
      const p = b.props as ImageProps;
      if (!p.character) return;
      recolorCharacterBlock(gen, b, { ...p.character.colors, [id]: value.toLowerCase() });
    });
  };
  const reset = () => {
    useProjectStore.getState().updateBlock(block.id, (b) => {
      if (!(b.props as ImageProps).character) return;
      recolorCharacterBlock(gen, b, { ...gen.defaults().colors });
    });
  };

  return (
    <>
      {characterColorsFor(gen, choice).map((col) => (
        <Field key={col.id} label={col.label}>
          <ColorInput ariaLabel={`${col.label} color`} value={characterColor(gen, choice, col.id)} onChange={(v) => setColor(col.id, v)} />
        </Field>
      ))}
      {gen.id === 'openPeeps' && (
        <p className="media-note">Open Peeps draws the clothes on each body as one shape, so the shirt and pants share one color, and dark clothes follow Lines. Some bare arms that are not fully outlined follow Clothes.</p>
      )}
      {rec.states && rec.states.length > 0 && (
        <p className="media-note char-state-note">
          {rec.states.length} states: {rec.states.join(', ')}. Set one with a Change state trigger, or pick where it starts under States.
        </p>
      )}
      <div className="char-row">
        <button type="button" className="btn" onClick={reset}>Reset colors</button>
        <button type="button" className="btn" onClick={() => useUiStore.getState().setTool('characterEdit')}>Edit character</button>
      </div>
      <SaveCharacterForm name={saveName} onName={setSaveName} onSave={() => {
        const saved = useCharacterLibrary.getState().save(saveName, rec.generator, choice);
        const ui = useUiStore.getState();
        ui.setToast({
          message: useCharacterLibrary.getState().kept ? `Saved "${saved.name}" to your character library` : 'This browser did not keep the character.',
          action: { label: 'Show saved', run: () => ui.openCharacterLibrary() }
        });
        setSaveName(nextCharacterName(useCharacterLibrary.getState().characters));
      }} />
      <CharacterCredit gen={gen} />
    </>
  );
}
