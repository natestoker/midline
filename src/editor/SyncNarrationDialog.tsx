import { useMemo, useState } from 'react';
import { useCurrentSlide, useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { applySync, planSync } from '../engine/syncNarration';
import { CheckboxInput } from './fields';
import { Modal } from './Modal';

// Sync to narration: start each object on the open slide when the narration
// first says its words. It reads the slide's captions, shows where every
// object would move to, and moves the ticked ones in one undo step.

const close = () => useUiStore.getState().setTool(null);
const secs = (t: number) => `${t.toFixed(1)} s`;
const WHY: Record<string, string> = {
  'no words': 'It has no words to listen for.',
  'not said': 'The narration never says its words.',
  locked: 'It is locked.'
};

export function SyncNarrationDialog() {
  const open = useUiStore((s) => s.tool === 'syncNarration');
  if (!open) return null;
  return <Inner />;
}

function Inner() {
  const slide = useCurrentSlide();
  const mutate = useProjectStore((s) => s.mutate);
  const hasCaptions = Boolean(slide.timeline?.captionsVtt?.trim());
  const rows = useMemo(() => planSync(slide), [slide]);
  const found = rows.filter((r) => r.to !== null);
  const missed = rows.filter((r) => r.to === null);
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [fade, setFade] = useState(true);
  const picks = found.filter((r) => !off[r.blockId] && Math.abs((r.to as number) - r.from) >= 0.05);
  const same = found.filter((r) => Math.abs((r.to as number) - r.from) < 0.05).length;

  const apply = () => {
    let n = 0;
    mutate((p) => {
      const s = p.slides.find((x) => x.id === slide.id);
      if (s) n = applySync(s, picks.map((r) => ({ blockId: r.blockId, to: r.to as number })), fade);
    });
    useUiStore.getState().setToast({ message: `${n} ${n === 1 ? 'object now starts' : 'objects now start'} with the narration. Ctrl+Z undoes it.` });
    close();
  };

  return (
    <Modal title="Sync to narration" onClose={close} width="720px">
      <div className="ai-job">
        {!slide.timeline ? (
          <p className="ai-lead" role="status">This slide has no timeline yet. Add narration to the slide first; then its objects can be timed to it.</p>
        ) : !hasCaptions ? (
          <p className="ai-lead" role="status">This slide has no captions, and the captions are how Midline knows what is said when. Open Captions in the Slide inspector and generate or paste them, then come back.</p>
        ) : found.length === 0 ? (
          <p className="ai-lead" role="status">The narration does not say the words of any object on this slide, so there is nothing to line up.</p>
        ) : (
          <>
            <p className="ai-lead">Each object below starts just before the narration first says its words. Untick any you want left where they are. Pictures are matched by their alt text.</p>
            <table className="sync-table">
              <thead>
                <tr><th scope="col">Move</th><th scope="col">Object</th><th scope="col">Starts now</th><th scope="col">Will start</th><th scope="col">Where the narration says it</th></tr>
              </thead>
              <tbody>
                {found.map((r) => {
                  const moves = Math.abs((r.to as number) - r.from) >= 0.05;
                  return (
                    <tr key={r.blockId} className={moves ? '' : 'same'}>
                      <td><input type="checkbox" aria-label={`Move ${r.name}`} disabled={!moves} checked={moves && !off[r.blockId]} onChange={(e) => setOff((o) => ({ ...o, [r.blockId]: !e.target.checked }))} /></td>
                      <th scope="row">{r.name}</th>
                      <td>{secs(r.from)}</td>
                      <td>{moves ? secs(r.to as number) : 'No change'}</td>
                      <td className="sync-heard">{r.heard}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {missed.length > 0 && (
              <details className="sync-missed">
                <summary>{missed.length} {missed.length === 1 ? 'object was' : 'objects were'} left alone</summary>
                <ul>{missed.map((r) => <li key={r.blockId}><strong>{r.name}</strong>: {WHY[r.why ?? 'not said']}</li>)}</ul>
              </details>
            )}
            <CheckboxInput label="Fade in objects that have no entrance animation" checked={fade} onChange={setFade} />
            <p className="ai-status" role="status">{picks.length ? `${picks.length} to move.` : 'Nothing to move.'}{same ? ` ${same} already ${same === 1 ? 'starts' : 'start'} in the right place.` : ''}</p>
          </>
        )}
        <div className="modal-actions">
          {found.length > 0 && hasCaptions && <button type="button" className="btn btn-accent" disabled={!picks.length} onClick={apply}>Move {picks.length} {picks.length === 1 ? 'object' : 'objects'}</button>}
          <button type="button" className="btn" onClick={close}>{found.length ? 'Cancel' : 'Close'}</button>
        </div>
      </div>
    </Modal>
  );
}
