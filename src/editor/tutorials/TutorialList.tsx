import { Lucide } from '../lucide';
import { Modal } from '../Modal';
import { useUiStore } from '../../state/uiStore';
import { TUTORIALS } from './tutorials';
import { useTutorials } from './tutorialStore';

// The tutorials as cards: in the Welcome window, and in Help > Tutorials.
export function TutorialList({ onStart }: { onStart: (id: string) => void }) {
  const done = useTutorials((s) => s.done);
  const at = useTutorials((s) => s.at);
  const begin = useTutorials((s) => s.begin);
  return (
    <ul className="tut-list">
      {TUTORIALS.map((t) => {
        const step = at[t.id];
        const state = step ? `Continue at step ${step + 1} of ${t.steps.length}` : done.includes(t.id) ? 'Done. Take it again' : `${t.steps.length} steps`;
        return (
          <li key={t.id} className={`tut-card${step ? ' going' : ''}`}>
            <button type="button" className="tut-card-main" data-tutorial={t.id} onClick={() => { onStart(t.id); begin(t.id); }}>
              <span className="tut-card-title">{t.title}</span>
              <span className="tut-card-about">{t.about}</span>
              <span className="tut-card-state">{done.includes(t.id) && !step && <Lucide name="check" size={12} />}{state}</span>
            </button>
            {!!step && <button type="button" className="tut-over" aria-label={`Start over: ${t.title}`} onClick={() => { onStart(t.id); begin(t.id, 0); }}>Start over</button>}
          </li>
        );
      })}
    </ul>
  );
}

// Help > Tutorials (and F1).
export function TutorialsDialog() {
  const open = useUiStore((s) => s.tool === 'tutorials');
  if (!open) return null;
  const close = () => useUiStore.getState().setTool(null);
  return (
    <Modal title="Tutorials" onClose={close} width="min(860px, 92vw)">
      <p className="hint tut-lead">Each one runs in the editor while you work, in the course you have open. Stop whenever you like and pick it up here later.</p>
      <TutorialList onStart={close} />
    </Modal>
  );
}
