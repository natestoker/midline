import { bankWant } from '../engine/banks';
import { redrawBank, redrawMembers } from '../engine/redraws';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';

// What the canvas shows on a slide that stands for a further draw from a
// question bank: it has no objects of its own to edit.
export function DrawAgainCard({ slideId }: { slideId: string }) {
  const project = useProjectStore((s) => s.project);
  const slide = project.slides.find((s) => s.id === slideId);
  const bank = slide && redrawBank(project, slide);
  const ids = slide ? redrawMembers(project, slide).map((s) => s.id) : [];
  return (
    <div className="draw-again">
      <div className="draw-again-card" onPointerDown={(e) => e.stopPropagation()}>
        <strong>{bank ? `Draws ${bankWant(bank, ids)} of ${ids.length} from "${bank.name}"` : 'The question bank was deleted'}</strong>
        <p>{bank ? 'Learners get these questions here. Edit the questions on their own slides.' : 'Learners skip this slide. You can delete it.'}</p>
        {bank && <button type="button" className="btn" onClick={() => useUiStore.getState().setCourseSettings('banks')}>Open question banks</button>}
      </div>
    </div>
  );
}
