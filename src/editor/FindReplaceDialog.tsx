import { useEffect, useMemo, useRef, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { findInCourse, replaceInCourse, type Match } from '../publish/courseText';
import { Modal } from './Modal';

// Find and replace across every slide's text (Ctrl+H): titles, body text,
// buttons, questions, choices, feedback, alt text and notes. Code blocks,
// links and variable names are never searched. Replace all is one undo step.
export function FindReplaceDialog() {
  const open = useUiStore((s) => s.tool === 'find');
  if (!open) return null;
  return <Inner />;
}

function Inner() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const select = useProjectStore((s) => s.select);
  const close = () => useUiStore.getState().setTool(null);
  const [find, setFind] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [done, setDone] = useState('');
  // The dialog's focus trap lands on Close first; move to the Find field.
  const findRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = window.setTimeout(() => findRef.current?.focus(), 40); return () => window.clearTimeout(t); }, []);
  const opts = { matchCase, wholeWord };
  const matches: Match[] = useMemo(() => findInCourse(project, find, { matchCase, wholeWord }), [project, find, matchCase, wholeWord]);
  const total = matches.reduce((n, m) => n + m.count, 0);

  const goTo = (m: Match) => {
    if (m.unit.slideIndex < 0) return;
    const slide = project.slides[m.unit.slideIndex];
    select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: m.unit.blockId, blockIds: m.unit.blockId ? [m.unit.blockId] : [] });
    useUiStore.getState().setRightTab('inspect');
  };
  const replace = (only?: Set<string>) => {
    let n = 0;
    mutate((p) => { n = replaceInCourse(p, find, replacement, opts, only); });
    setDone(n ? `Replaced ${n} ${n === 1 ? 'match' : 'matches'}. Ctrl+Z undoes it.` : 'Nothing to replace.');
  };

  return (
    <Modal title="Find and replace" onClose={close} width="620px">
      <div className="fr">
        <label className="field">
          <span className="field-label">Find</span>
          <input className="input" ref={findRef} value={find} onChange={(e) => { setFind(e.target.value); setDone(''); }} />
        </label>
        <label className="field">
          <span className="field-label">Replace with</span>
          <input className="input" value={replacement} onChange={(e) => setReplacement(e.target.value)} />
        </label>
        <div className="fr-opts">
          <label className="checkbox tiny"><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /><span>Match case</span></label>
          <label className="checkbox tiny"><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /><span>Whole words only</span></label>
        </div>
        <p className="fr-count" role="status">
          {done || (!find ? 'Searches slide text, questions, feedback, alt text and notes. Code blocks and links are left alone.'
            : total ? `${total} ${total === 1 ? 'match' : 'matches'} in ${matches.length} ${matches.length === 1 ? 'place' : 'places'}` : 'No matches')}
        </p>
        {matches.length > 0 && (
          <ul className="fr-list">
            {matches.slice(0, 200).map((m) => (
              <li key={m.unit.id} className="fr-item">
                <button type="button" className="fr-go" onClick={() => goTo(m)} disabled={m.unit.slideIndex < 0} title="Show this on the slide">
                  <span className="fr-where">{m.unit.where}{m.count > 1 ? ` (${m.count})` : ''}</span>
                  <span className="fr-snippet">{m.snippet}</span>
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => replace(new Set([m.unit.id]))}>Replace</button>
              </li>
            ))}
          </ul>
        )}
        <div className="fr-foot">
          <button type="button" className="btn" onClick={close}>Close</button>
          <button type="button" className="btn btn-accent" disabled={!total} onClick={() => replace()}>Replace all{total ? ` (${total})` : ''}</button>
        </div>
      </div>
    </Modal>
  );
}
