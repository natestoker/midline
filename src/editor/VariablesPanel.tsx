import type { Variable } from '../schema/types';
import { useProjectStore, walkBlocks } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { Lucide } from './lucide';
import { uid } from '../schema/factory';
import { CheckboxInput, Field, NumberInput, SelectInput } from './fields';
import { randomRange, wholeNumber } from '../shared/randomVariable';
import { ValueInput } from './TriggersPanel';
import { variableOwner } from '../shared/variableLabel';
import { blockDisplayName } from '../shared/blockName';
import { useMemo } from 'react';
import { unusedVariables } from '../engine/unusedVariables';

export function VariablesPanel() {
  const variables = useProjectStore((s) => s.project.variables);
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);

  const unused = useMemo(() => unusedVariables(project), [project]);
  const withOwner = variables.map((v) => ({ v, owner: variableOwner(project, v) }));
  const mine = withOwner.filter((x) => !x.owner).map((x) => x.v);
  const owned = withOwner.filter((x): x is { v: Variable; owner: NonNullable<ReturnType<typeof variableOwner>> } => !!x.owner);

  const edit = (id: string, fn: (v: Variable) => void) =>
    mutate((p) => {
      const v = p.variables.find((vr) => vr.id === id);
      if (v) fn(v);
    });

  return (
    <div className="panel-scroll">
      <div className="panel-title-row">
        <h3 className="panel-title">Project variables</h3>
        <button
          className="btn btn-accent"
          onClick={() =>
            mutate((p) => {
              p.variables.push({
                id: uid('var'),
                name: `variable_${p.variables.length + 1}`,
                type: 'boolean',
                defaultValue: false
              });
            })
          }
        >
          <Lucide name="plus" size={14} /> Variable
        </button>
      </div>
      {unused.length > 0 && (
        <div className="vp-unused">
          <span className="hint">Not used anywhere: {unused.map((v) => v.name).join(', ')}</span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => { const ids = new Set(unused.map((v) => v.id)); mutate((p) => { p.variables = p.variables.filter((v) => !ids.has(v.id)); }); }}
          >
            Remove unused ({unused.length})
          </button>
        </div>
      )}

      {variables.length === 0 && (
        <p className="empty-note">
          A variable remembers something while the course plays: a name, a count, or whether a door was opened. Triggers can change it and check it. Quiz questions add their own.
        </p>
      )}

      {mine.length > 0 && <h4 className="panel-subtitle">Yours · {mine.length}</h4>}
      {mine.map((v) => (
        <div key={v.id} className="variable-card">
          <input
            className="input"
            type="text"
            aria-label="Variable name"
            value={v.name}
            onChange={(e) => edit(v.id, (vr) => { vr.name = e.target.value; })}
          />
          <div className="trigger-row">
            <SelectInput
              ariaLabel="Type"
              value={v.type}
              options={[
                { value: 'boolean', label: 'boolean' },
                { value: 'number', label: 'number' },
                { value: 'string', label: 'string' }
              ]}
              onChange={(t) =>
                edit(v.id, (vr) => {
                  vr.type = t as Variable['type'];
                  delete vr.random;
                  vr.defaultValue = t === 'boolean' ? false : t === 'number' ? 0 : '';
                })
              }
            />
            {v.type === 'number' && v.random ? null : (
              <ValueInput
                variable={v}
                value={v.defaultValue}
                onChange={(val) => edit(v.id, (vr) => { vr.defaultValue = val; })}
              />
            )}
            <button
              className="btn btn-ghost btn-icon btn-danger"
              title="Delete variable (you can undo)"
              aria-label={`Delete ${v.name}`}
              onClick={() => {
                mutate((p) => { p.variables = p.variables.filter((vr) => vr.id !== v.id); });
                useUiStore.getState().setToast({ message: `Variable "${v.name}" deleted`, action: { label: 'Undo', run: () => useProjectStore.getState().undo() } });
              }}
            >
              <Lucide name="trash-2" size={14} />
            </button>
          </div>
          {v.type === 'number' && (
            <CheckboxInput
              label="Random number each time the course opens"
              checked={!!v.random}
              onChange={(on) => edit(v.id, (vr) => { if (on) vr.random = { min: 1, max: 10 }; else delete vr.random; })}
            />
          )}
          {v.type === 'number' && v.random && (
            <div className="field-row">
              <Field label="From"><NumberInput value={v.random.min} onChange={(n) => edit(v.id, (vr) => { vr.random = { min: wholeNumber(n), max: vr.random?.max ?? 0 }; })} /></Field>
              <Field label="To"><NumberInput value={v.random.max} onChange={(n) => edit(v.id, (vr) => { vr.random = { min: vr.random?.min ?? 0, max: wholeNumber(n) }; })} /></Field>
            </div>
          )}
        </div>
      ))}

      {owned.length > 0 && <h4 className="panel-subtitle">Set by blocks · {owned.length}</h4>}
      {owned.map(({ v, owner }) => (
        <button
          key={v.id}
          type="button"
          className="variable-card var-owned"
          title="Select the block that sets this"
          onClick={() => {
            const sl = project.slides.find((s) => s.layers.some((l) => walkBlocks(l.blocks).some((b) => b.id === owner.block.id)));
            const layer = sl?.layers.find((l) => walkBlocks(l.blocks).some((b) => b.id === owner.block.id));
            if (sl && layer) { useProjectStore.getState().select({ slideId: sl.id, layerId: layer.id, blockId: owner.block.id, blockIds: [] }); useUiStore.getState().setRightTab('inspect'); }
          }}
        >
          <span className="var-owned-main"><b>{blockDisplayName(owner.block)} · {owner.what}</b><Lucide name="lock" size={12} /></span>
          <code>{v.name}</code>
          <span className="var-owned-type">{v.type} · starts {randomRange(v) ? 'at random' : String(v.defaultValue)}</span>
        </button>
      ))}
      {owned.length > 0 && <p className="hint">Block variables are read-only here and go when their block goes. Click one to select its block.</p>}

      <p className="hint">
        If you delete a variable that a trigger checks, that check never
        passes again.
      </p>
      <div className="divider" />
      <h4 className="panel-subtitle">Show a variable in text</h4>
      <p className="hint">
        Type <strong>%Name%</strong> in any text and learners see its value,
        such as "Slide %SlideNumber% of %TotalSlides%".
      </p>
      <details className="hint">
        <summary>Values that are always there</summary>
        <p>
          %SlideNumber%, %TotalSlides%, %SlideName%, %ProjectName%,
          %ProgressPercent%, %ViewedSlides%, %ScorePercent%, %Date%, %Time%
          and %RandomNumber%.
        </p>
        <p>
          Storyline's built-in variables work too, in text and in trigger
          conditions: %Project.Progress%, %Project.SlidesViewed%,
          %Scene.Progress%, %Scene.SlideNumber%, %Slide.ElapsedTime% (ms),
          %Question.Correct%, %Player.DisplayCaptions% and the rest of the
          Project, Scene, Menu and Slide list.
        </p>
      </details>
    </div>
  );
}
