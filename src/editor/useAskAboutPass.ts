import { useEffect, useRef } from 'react';
import { answerPass, asksAboutPass } from '../engine/scoring';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';

export const sayPass = (mustPass: boolean) => useProjectStore.getState().mutate((p) => answerPass(p, mustPass));

// Asks once, when the first scored question goes into a course. The Publish
// window asks again if this was passed over.
export function useAskAboutPass(): void {
  const id = useProjectStore((s) => s.project.id);
  const open = useProjectStore((s) => asksAboutPass(s.project));
  const was = useRef({ id, open });
  useEffect(() => {
    const before = was.current;
    was.current = { id, open };
    if (!open || before.open || before.id !== id) return;
    useUiStore.getState().setToast({
      message: 'Do learners have to pass the questions to complete this course?',
      stay: true,
      action: { label: 'Yes, 80%', run: () => sayPass(true) },
      other: { label: 'No', run: () => sayPass(false) }
    });
  }, [id, open]);
}
