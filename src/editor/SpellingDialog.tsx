import { useMemo, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { collectText, repeatedWords, setText, type TextUnit } from '../publish/courseText';
import { Modal } from './Modal';

// Spelling (Storyline's F7). Every piece of course text in one list, with
// the browser's own spell checker switched on in the chosen language, so
// misspelt words get their usual underline and right-click suggestions.
// Words typed twice in a row are listed at the top, since spell checkers
// let those through. A change is saved when the field loses focus, one
// undo step each.

const LANGS: [string, string][] = [
  ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'],
  ['it', 'Italian'], ['pt-BR', 'Portuguese (Brazil)'], ['nl', 'Dutch'], ['sv', 'Swedish'], ['pl', 'Polish']
];

export function SpellingDialog() {
  const open = useUiStore((s) => s.tool === 'spelling');
  if (!open) return null;
  return <Inner />;
}

function Field({ unit, lang, onSave }: { unit: TextUnit; lang: string; onSave: (text: string) => void }) {
  if (unit.format === 'plain') {
    return (
      <textarea
        className="input sp-text"
        lang={lang}
        spellCheck
        rows={Math.min(6, Math.max(1, Math.ceil(unit.text.length / 70), unit.text.split('\n').length))}
        defaultValue={unit.text}
        aria-label={unit.where}
        onBlur={(e) => { if (e.target.value !== unit.text) onSave(e.target.value); }}
      />
    );
  }
  return (
    <div
      className="input sp-text sp-rich"
      lang={lang}
      spellCheck
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={unit.where}
      dangerouslySetInnerHTML={{ __html: unit.text }}
      onBlur={(e) => { const html = e.currentTarget.innerHTML; if (html !== unit.text) onSave(html); }}
    />
  );
}

function Inner() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const close = () => useUiStore.getState().setTool(null);
  const [lang, setLang] = useState(() => {
    const nav = typeof navigator !== 'undefined' ? navigator.language : 'en-US';
    return LANGS.find(([code]) => code === nav)?.[0] ?? LANGS.find(([code]) => nav.startsWith(code.split('-')[0]))?.[0] ?? 'en-US';
  });
  const [filter, setFilter] = useState('');
  // The list is read once when the dialog opens, so a saved edit doesn't
  // rebuild the field the author is moving to.
  const units = useMemo(() => collectText(project), []); // eslint-disable-line react-hooks/exhaustive-deps
  const repeats = repeatedWords(collectText(project));
  const shown = filter ? units.filter((u) => u.where.toLowerCase().includes(filter.toLowerCase()) || u.text.toLowerCase().includes(filter.toLowerCase())) : units;
  const save = (u: TextUnit, text: string) => mutate((p) => { setText(p, u.id, text); });

  return (
    <Modal title="Spelling" onClose={close} width="720px">
      <div className="fr sp">
        <div className="sp-head">
          <label className="field sp-lang">
            <span className="field-label">Language</span>
            <select className="input" value={lang} onChange={(e) => setLang(e.target.value)}>
              {LANGS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label className="field sp-filter">
            <span className="field-label">Show only</span>
            <input className="input" value={filter} placeholder="Slide 3, or a word" onChange={(e) => setFilter(e.target.value)} />
          </label>
        </div>
        <p className="fr-count">
          Misspelt words are underlined by your browser&apos;s spell checker; right-click one for suggestions. It needs that language&apos;s dictionary
          installed in the browser. Changes save when you leave a field.
        </p>
        {repeats.length > 0 && (
          <div className="sp-repeats" role="group" aria-label="Repeated words">
            <div className="sp-repeats-title">Repeated words ({repeats.length})</div>
            <ul className="fr-list">
              {repeats.map((r, i) => (
                <li key={i} className="fr-item">
                  <span className="fr-go" style={{ cursor: 'default' }}>
                    <span className="fr-where">{r.unit.where}</span>
                    <span className="fr-snippet">{r.snippet}</span>
                  </span>
                  <button type="button" className="btn btn-ghost" onClick={() => setFilter(r.unit.where)}>Show</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul className="sp-list" lang={lang}>
          {shown.map((u) => (
            <li key={u.id} className="sp-item">
              <span className="fr-where">{u.where}</span>
              <Field unit={u} lang={lang} onSave={(t) => save(u, t)} />
            </li>
          ))}
          {!shown.length && <li className="fr-count">No text matches.</li>}
        </ul>
        <div className="fr-foot">
          <button type="button" className="btn btn-accent" onClick={close}>Done</button>
        </div>
      </div>
    </Modal>
  );
}
