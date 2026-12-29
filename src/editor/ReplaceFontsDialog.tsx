import { useMemo, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { fontsInCourse, replaceFont } from '../publish/fonts';
import { GOOGLE_FONTS, SYSTEM_FONTS, ensureFont } from '../shared/fonts';
import { Modal } from './Modal';

// The arrow beside Course > Replace fonts: every font the course uses, each with a picker to
// swap it for another everywhere at once (Storyline's Replace Fonts).
// One undo step per replacement.
export function ReplaceFontsDialog() {
  const open = useUiStore((s) => s.tool === 'fonts');
  if (!open) return null;
  return <Inner />;
}

function Inner() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const close = () => useUiStore.getState().setTool(null);
  const used = useMemo(() => fontsInCourse(project), [project]);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [done, setDone] = useState('');
  const options = useMemo(() => [...SYSTEM_FONTS, ...GOOGLE_FONTS].map((f) => f.family), []);

  const replace = (from: string) => {
    const to = picks[from];
    if (!to) return;
    let n = 0;
    ensureFont(to);
    mutate((p) => {
      n = replaceFont(p, from, to);
      if (n && GOOGLE_FONTS.some((g) => g.family === to)) p.fonts = [...new Set([...(p.fonts ?? []), to])];
    });
    setDone(n ? `Replaced ${from} with ${to} in ${n} ${n === 1 ? 'place' : 'places'}. Ctrl+Z undoes it.` : `Nothing used ${from}.`);
  };

  return (
    <Modal title="Replace fonts" onClose={close} width="620px">
      <div className="fr">
        <p className="fr-count" role="status">
          {done || (used.length ? 'Fonts used in this course. Pick a new font for one and replace it everywhere.' : 'This course only uses the default fonts.')}
        </p>
        {used.length > 0 && (
          <ul className="fr-list">
            {used.map((f) => (
              <li key={f.family} className="fr-item rf-item">
                <span className="rf-name" style={{ fontFamily: `'${f.family}'` }}>{f.family}</span>
                <span className="rf-count">{f.count} {f.count === 1 ? 'place' : 'places'}</span>
                <select
                  className="input rf-select"
                  aria-label={`Replace ${f.family} with`}
                  value={picks[f.family] ?? ''}
                  onChange={(e) => setPicks((p) => ({ ...p, [f.family]: e.target.value }))}
                >
                  <option value="">Replace with...</option>
                  {options.filter((o) => o.toLowerCase() !== f.family.toLowerCase()).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
                <button type="button" className="btn btn-ghost" aria-label={`Replace ${f.family}`} disabled={!picks[f.family]} onClick={() => replace(f.family)}>Replace</button>
              </li>
            ))}
          </ul>
        )}
        <div className="fr-foot">
          <button type="button" className="btn" onClick={close}>Close</button>
        </div>
      </div>
    </Modal>
  );
}
