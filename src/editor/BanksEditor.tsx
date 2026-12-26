import type { BankDraw, BankGroup } from '../schema/types';
import { addRedraw } from './addRedraw';
import { drawsAgain, redrawBank, redrawMembers } from '../engine/redraws';
import { uid } from '../schema/factory';
import { useProjectStore } from '../state/projectStore';
import { CheckboxInput, Field, NumberInput, TextInput } from './fields';
import { Lucide } from './lucide';
import { bankWant } from '../engine/banks';

// Question banks: pick which slides belong to a pool, how many each learner
// gets, and whether they come in random order. The draw is made per learner
// when the course starts and is saved with their progress.
export function BanksEditor() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const banks = project.banks ?? [];
  const shown = project.slides.filter((s) => !s.lightbox && !s.master);
  const slides = shown.filter((s) => !drawsAgain(s));
  const select = useProjectStore((s) => s.select);

  const edit = (id: string, fn: (b: NonNullable<typeof project.banks>[number]) => void, history = true) =>
    mutate((p) => { const b = p.banks?.find((x) => x.id === id); if (b) fn(b); }, history);
  const editGroup = (bankId: string, groupId: string, fn: (g: BankGroup) => void, history = true) =>
    edit(bankId, (b) => { const g = b.groups?.find((x) => x.id === groupId); if (g) fn(g); }, history);

  const editDraw = (slideId: string, fn: (d: BankDraw) => void, history = true) =>
    mutate((p) => { const s = p.slides.find((x) => x.id === slideId); if (s?.drawAgain) fn(s.drawAgain); }, history);

  return (
    <div>
      <p className="hint">
        A bank is a pool of slides. Each learner gets a random selection from it, so two people
        taking the course see different questions. The score counts only the questions a learner
        was given, and a resumed course shows the same ones.
      </p>
      {banks.length === 0 && <p className="empty-note">No banks yet.</p>}
      {banks.map((bank) => {
        const members = new Set(bank.slideIds);
        const liveIds = bank.slideIds.filter((id) => slides.some((s) => s.id === id));
        const inCourse = liveIds.length;
        const groups = bank.groups ?? [];
        return (
          <div key={bank.id} className="variable-card bank-card">
            <div className="trigger-row">
              <TextInput ariaLabel="Bank name" value={bank.name} onChange={(v) => edit(bank.id, (b) => { b.name = v; }, false)} />
              <button
                type="button" className="btn btn-ghost btn-icon btn-danger" title="Delete this bank (its slides stay in the course)" aria-label="Delete bank"
                onClick={() => mutate((p) => {
                  p.banks = (p.banks ?? []).filter((b) => b.id !== bank.id);
                  // Its further draws have nothing left to draw from.
                  p.slides = p.slides.filter((s) => s.drawAgain?.bankId !== bank.id);
                })}
              ><Lucide name="trash-2" size={14} /></button>
            </div>
            {groups.length === 0 ? (
              <>
                <Field label="Slides each learner gets">
                  <NumberInput value={bank.draw} min={0} max={Math.max(inCourse, 1)} onChange={(v) => edit(bank.id, (b) => { b.draw = Math.max(0, Math.floor(v)); }, false)} />
                </Field>
                <p className="hint">0 means all {inCourse} of them. Now: {bank.draw > 0 && bank.draw < inCourse ? `${bank.draw} of ${inCourse}` : `all ${inCourse}`}.</p>
              </>
            ) : (
              <p className="hint bank-total">Each learner gets {bankWant(bank, liveIds)} of {inCourse}: the count from each group below, plus slides in no group.</p>
            )}
            <div className="bank-groups">
              {groups.map((g) => {
                const size = g.slideIds.filter((id) => liveIds.includes(id)).length;
                return (
                  <div key={g.id} className="trigger-row bank-group">
                    <TextInput ariaLabel="Group name" value={g.name} onChange={(v) => editGroup(bank.id, g.id, (x) => { x.name = v; }, false)} />
                    <span className="hint">draw</span>
                    <NumberInput ariaLabel={`Slides drawn from ${g.name}`} value={g.draw} min={0} max={Math.max(size, 1)} onChange={(v) => editGroup(bank.id, g.id, (x) => { x.draw = Math.max(0, Math.floor(v)); }, false)} />
                    <span className="hint">of {size}</span>
                    <button
                      type="button" className="btn btn-ghost btn-icon btn-danger" title="Delete this group (its slides stay in the bank)" aria-label={`Delete group ${g.name}`}
                      onClick={() => edit(bank.id, (b) => { b.groups = (b.groups ?? []).filter((x) => x.id !== g.id); if (!b.groups.length) b.groups = undefined; })}
                    ><Lucide name="trash-2" size={14} /></button>
                  </div>
                );
              })}
              <button
                type="button" className="btn btn-sm"
                title="Draw a set number from each group, like a Storyline slide that draws from several banks"
                onClick={() => edit(bank.id, (b) => { b.groups = [...(b.groups ?? []), { id: uid('grp'), name: `Group ${(b.groups?.length ?? 0) + 1}`, slideIds: [], draw: 0 }]; })}
              >+ Add group</button>
              {groups.length > 0 && <p className="hint">Pick each slide's group in the list. Slides in no group are always given; locked slides too.</p>}
            </div>
            <CheckboxInput label="Show them in random order" checked={bank.shuffle} onChange={(v) => edit(bank.id, (b) => { b.shuffle = v; })} />
            <p className="hint">The padlock beside a slide locks it in place: every learner gets it, at that spot. The chain keeps a slide right after the one above it, wherever that one comes up.</p>
            <div className="check-list bank-slides">
              {slides.map((s) => {
                const owner = banks.find((o) => o.id !== bank.id && o.slideIds.includes(s.id));
                return (
                  <label key={s.id} className="check-item" title={owner ? `Already in ${owner.name}` : undefined}>
                    <input
                      type="checkbox"
                      disabled={!!owner}
                      checked={members.has(s.id)}
                      onChange={(e) => edit(bank.id, (b) => {
                        const set = new Set(b.slideIds);
                        if (e.target.checked) set.add(s.id); else set.delete(s.id);
                        b.slideIds = project.slides.filter((x) => set.has(x.id)).map((x) => x.id);
                      })}
                    />
                    {shown.indexOf(s) + 1}. {s.name}{owner ? ` (in ${owner.name})` : ''}{bank.never?.includes(s.id) ? ' (only in later draws)' : ''}
                    {members.has(s.id) && groups.length > 0 && (
                      <select
                        className="input bank-group-pick"
                        aria-label={`Group for ${s.name}`}
                        value={groups.find((g) => g.slideIds.includes(s.id))?.id ?? ''}
                        onClick={(e) => e.preventDefault()}
                        onChange={(e) => { const to = e.target.value; edit(bank.id, (b) => {
                          for (const g of b.groups ?? []) {
                            g.slideIds = g.slideIds.filter((id) => id !== s.id);
                            if (g.id === to) g.slideIds = b.slideIds.filter((id) => id === s.id || g.slideIds.includes(id));
                          }
                        }); }}
                      >
                        <option value="">No group</option>
                        {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                      </select>
                    )}
                    {members.has(s.id) && s.id !== liveIds[0] && (
                      <button
                        type="button"
                        className={`btn btn-ghost btn-icon bank-link${bank.linked?.includes(s.id) ? ' on' : ''}`}
                        aria-pressed={!!bank.linked?.includes(s.id)}
                        aria-label={`Keep ${s.name} after the slide above`}
                        title="Kept together: this slide always follows the one above it in the bank"
                        onClick={(e) => { e.preventDefault(); edit(bank.id, (b) => {
                          const set = new Set(b.linked ?? []);
                          if (set.has(s.id)) set.delete(s.id); else set.add(s.id);
                          b.linked = set.size ? b.slideIds.filter((id) => set.has(id)) : undefined;
                        }); }}
                      ><Lucide name="link" size={13} /></button>
                    )}
                    {members.has(s.id) && (
                      <button
                        type="button"
                        className={`btn btn-ghost btn-icon bank-lock${bank.locked?.includes(s.id) ? ' on' : ''}`}
                        aria-pressed={!!bank.locked?.includes(s.id)}
                        aria-label={`Lock ${s.name} in place`}
                        title="Locked: every learner gets this slide, at this place in the bank"
                        onClick={(e) => { e.preventDefault(); edit(bank.id, (b) => {
                          const set = new Set(b.locked ?? []);
                          if (set.has(s.id)) set.delete(s.id); else set.add(s.id);
                          b.locked = set.size ? b.slideIds.filter((id) => set.has(id)) : undefined;
                        }); }}
                      ><Lucide name={bank.locked?.includes(s.id) ? 'lock' : 'lock-open'} size={13} /></button>
                    )}
                  </label>
                );
              })}
            </div>
            {!!bank.never?.length && (
              <button type="button" className="btn btn-sm" onClick={() => edit(bank.id, (b) => { delete b.never; })}>Let the first draw give every slide</button>
            )}
            <div className="question-head">Draw again later in the course</div>
            {shown.filter((s) => s.drawAgain?.bankId === bank.id).map((s) => {
              const again = s.drawAgain!;
              const size = redrawMembers(project, s).length;
              const at = shown.indexOf(s) + 1;
              // Set up in Storyline with questions that always or never show.
              const special = !!(again.groups?.length || again.locked?.length || again.never?.length);
              return (
                <div key={s.id} className="bank-again" data-draw={s.id}>
                  <div className="trigger-row">
                    <button type="button" className="btn btn-ghost btn-sm bank-again-name" title="Show this slide" onClick={() => select({ slideId: s.id })}>{at}. {s.name}</button>
                    <span className="hint">draw</span>
                    <NumberInput ariaLabel={`Slides drawn at slide ${at}`} value={again.groups?.length ? bankWant(redrawBank(project, s)!, redrawMembers(project, s).map((x) => x.id)) : again.draw} min={0} max={Math.max(size, 1)}
                      onChange={(v) => editDraw(s.id, (d) => { d.draw = Math.max(0, Math.floor(v)); delete d.groups; }, false)} />
                    <span className="hint">of {size}</span>
                    <button
                      type="button" className="btn btn-ghost btn-icon btn-danger" title="Delete this draw (the bank and its slides stay)" aria-label={`Delete the draw at slide ${at}`}
                      onClick={() => mutate((p) => { p.slides = p.slides.filter((x) => x.id !== s.id); })}
                    ><Lucide name="trash-2" size={14} /></button>
                  </div>
                  <CheckboxInput label="Show these in random order" checked={again.shuffle} onChange={(v) => editDraw(s.id, (d) => { d.shuffle = v; })} />
                  {special && (
                    <p className="hint">
                      Some questions always or never show in this draw.{' '}
                      <button type="button" className="btn btn-sm" onClick={() => editDraw(s.id, (d) => { delete d.groups; delete d.locked; delete d.never; })}>Treat them all alike</button>
                    </p>
                  )}
                </div>
              );
            })}
            <button
              type="button" className="btn btn-sm" disabled={!inCourse}
              title="Adds a slide that gives each learner another selection from this bank"
              onClick={() => mutate((p) => addRedraw(p, bank.id))}
            >+ Draw from this bank again</button>
            <p className="hint">This adds a slide after the bank. Drag it to where the questions should come up. Each draw picks from the whole bank, so a learner can get the same question twice, and answers it fresh.</p>
          </div>
        );
      })}
      <button
        type="button" className="btn btn-accent"
        onClick={() => mutate((p) => { p.banks = [...(p.banks ?? []), { id: uid('bank'), name: `Bank ${(p.banks?.length ?? 0) + 1}`, slideIds: [], draw: 0, shuffle: false }]; })}
      >+ New bank</button>
    </div>
  );
}
