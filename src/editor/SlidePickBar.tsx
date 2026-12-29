import { pickedSlides, useProjectStore } from '../state/projectStore';
import { realSlides } from '../engine/masters';
import { countText, deletePicked, duplicatePicked, letGo, pickedToScene, showPickedSettings } from './manySlides';
import { Lucide } from './lucide';

// What can be done with several slides picked together, over the slide list
// and in Story view.
export function SlidePickBar({ onSettings }: { onSettings?: () => void }) {
  const project = useProjectStore((s) => s.project);
  const selection = useProjectStore((s) => s.selection);
  const n = pickedSlides({ project, selection }).length;
  const all = n >= realSlides(project).length;
  return (
    <>
      <span className="sr-only" role="status">{n > 1 ? `${countText(n)} selected` : ''}</span>
      {n > 1 && (
        <div className="pick-bar" role="group" aria-label="Selected slides">
          <b>{countText(n)}</b>
          <button type="button" className="btn btn-ghost btn-icon" title="Look, background, transition and more" aria-label="Change the selected slides" onClick={() => { showPickedSettings(); onSettings?.(); }}><Lucide name="sliders-horizontal" size={14} /></button>
          <button type="button" className="btn btn-ghost btn-icon" title="New scene of these slides" aria-label="New scene of the selected slides" onClick={() => pickedToScene(null)}><Lucide name="library" size={14} /></button>
          <button type="button" className="btn btn-ghost btn-icon" title="Duplicate" aria-label="Duplicate the selected slides" onClick={duplicatePicked}><Lucide name="copy" size={14} /></button>
          <button type="button" className="btn btn-ghost btn-icon btn-danger" disabled={all} title={all ? 'A course needs at least one slide' : 'Delete (you can undo)'} aria-label="Delete the selected slides" onClick={deletePicked}><Lucide name="trash-2" size={14} /></button>
          <button type="button" className="btn btn-ghost btn-icon" title="Let go of the selection (Esc)" aria-label="Clear the slide selection" onClick={letGo}><Lucide name="x" size={14} /></button>
        </div>
      )}
    </>
  );
}
