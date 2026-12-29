// The author's saved characters: the Save to library form (builder and
// inspector) and the Saved tab of the Character builder, with use, rename,
// delete, Export and Import. The library itself is characters/library.ts.
import { askFirst } from './ask';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useUiStore } from '../state/uiStore';
import { useProjectStore } from '../state/projectStore';
import { characterGenerators, characterView, loadCharacterGenerator, resolveCharacterColors, svgDocument, type CharacterGenerator } from './characters/generators';
import { cleanChoice, libraryFile, useCharacterLibrary, type SavedCharacter } from './characters/library';

export function SaveCharacterForm({ name, onName, onSave }: { name: string; onName: (v: string) => void; onSave: () => void }) {
  return (
    <form className="char-save" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <label className="char-save-label" htmlFor="char-save-name">Save to your library</label>
      <div className="char-row">
        <input id="char-save-name" className="input" value={name} maxLength={60} aria-label="Character name"
          onChange={(e) => onName(e.target.value)} />
        <button type="submit" className="btn">Save to library</button>
      </div>
    </form>
  );
}

function download(text: string, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// The generator a saved character was made with (each loads on first use).
function useGenerator(id: string, current: CharacterGenerator): CharacterGenerator | null {
  const [gen, setGen] = useState<CharacterGenerator | null>(id === current.id ? current : null);
  useEffect(() => {
    if (id === current.id) { setGen(current); return; }
    let live = true;
    loadCharacterGenerator(id).then((g) => { if (live) setGen(g); }).catch(() => {});
    return () => { live = false; };
  }, [id, current]);
  return gen;
}

function Thumb({ gen, saved }: { gen: CharacterGenerator | null; saved: SavedCharacter }) {
  const theme = useProjectStore((s) => s.project.theme);
  const html = useMemo(() => {
    if (!gen) return '';
    const choice = cleanChoice(gen, saved);
    const markup = gen.render(resolveCharacterColors(gen, choice, theme));
    return svgDocument(markup, characterView(gen, markup), choice.flip);
  }, [gen, saved, theme]);
  return <span className="char-saved-thumb" dangerouslySetInnerHTML={{ __html: html }} />;
}

function SavedCard({ current, saved, onUse }: { current: CharacterGenerator; saved: SavedCharacter; onUse: () => void }) {
  const gen = useGenerator(saved.generator, current);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(saved.name);
  const lib = useCharacterLibrary.getState;
  const commit = () => { lib().rename(saved.id, draft); setEditing(false); };
  return (
    <li className="char-saved">
      <button type="button" className="char-opt" aria-label={`Use ${saved.name}`} title={`Use ${saved.name}`} onClick={onUse}>
        <Thumb gen={gen} saved={saved} />
      </button>
      {editing ? (
        <input className="input char-saved-name" value={draft} maxLength={60} aria-label={`New name for ${saved.name}`} autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(saved.name); setEditing(false); }
          }} />
      ) : <span className="char-saved-name" title={saved.name}>{saved.name}</span>}
      <span className="char-saved-set">{SET_NAMES()[saved.generator] ?? saved.generator}</span>
      <div className="char-saved-actions">
        <button type="button" className="btn char-mini" aria-label={`Rename ${saved.name}`} onClick={() => { setDraft(saved.name); setEditing(true); }}>Rename</button>
        <button type="button" className="btn char-mini" aria-label={`Delete ${saved.name}`}
          onClick={async () => { if (await askFirst(`Delete "${saved.name}"?`, 'It leaves your character library for good. Pictures of it already on slides stay.', 'Delete')) lib().remove(saved.id); }}>Delete</button>
      </div>
    </li>
  );
}

const SET_NAMES = () => Object.fromEntries(characterGenerators().map((g) => [g.id, g.name]));

// Every saved character, from any set: using one from another set switches
// the builder to that set.
export function SavedCharacters({ gen, onUse }: { gen: CharacterGenerator; onUse: (c: SavedCharacter) => void }) {
  const all = useCharacterLibrary((s) => s.characters);
  const known = SET_NAMES();
  const mine = all.filter((c) => c.generator in known);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = (message: string) => useUiStore.getState().setToast({ message });
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const n = useCharacterLibrary.getState().importText(await file.text());
    toast(n ? `Added ${n} saved ${n === 1 ? 'character' : 'characters'}` : 'No characters found in that file.');
  };
  return (
    <>
      <p className="media-note">Characters you save are kept in this browser for every course. Click one to use it, then add it to the slide. Export makes a file you can import on another computer or share with your team.</p>
      {mine.length ? (
        <ul className="char-grid char-saved-grid" aria-label="Saved characters">
          {mine.map((c) => <SavedCard key={c.id} current={gen} saved={c} onUse={() => onUse(c)} />)}
        </ul>
      ) : (
        <p className="media-note char-saved-empty">No saved characters yet. Build one, then choose Save to library.</p>
      )}
      <div className="char-row">
        <button type="button" className="btn" disabled={!all.length} onClick={() => download(libraryFile(all), 'midline-characters.json')}>Export</button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Import</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden aria-label="Import saved characters"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void importFile(f); }} />
      </div>
    </>
  );
}
