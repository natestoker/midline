import type { Quiz } from '../schema/types';
import { uid } from '../schema/factory';
import { useProjectStore } from '../state/projectStore';
import { CheckboxInput, Field, NumberInput, SelectInput, TextInput } from './fields';
import { Lucide } from './lucide';
import { expandDraws, redrawMembers } from '../engine/redraws';
import { gradedBlockIds, quizRefName, quizSlideIds } from '../engine/scoring';

// True when quiz `from` adds up the quiz `target`, directly or through
// another blended quiz.
function reaches(quizzes: Quiz[], from: Quiz, target: string, seen = new Set<string>()): boolean {
  if (seen.has(from.id)) return false;
  seen.add(from.id);
  return (from.blend ?? []).some((id) => id === target || reaches(quizzes, quizzes.find((q) => q.id === id) ?? { id, name: '', slideIds: [] }, target, seen));
}

// Quizzes: named sets of question slides, each with its own score, pass
// mark and (optionally) time limit, the way Storyline's result slides track
// them. With none, the course has one score over every question.
export function QuizzesEditor() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const quizzes = project.quizzes ?? [];
  const slides = project.slides.filter((s) => !s.lightbox && !s.master);
  const hasQuestion = new Set(slides.filter((s) => gradedBlockIds(project, new Set(s.drawAgain ? redrawMembers(project, s).map((x) => x.id) : [s.id])).length > 0).map((s) => s.id));
  // With further draws from a question bank written out, as learners get them.
  const played = expandDraws(project);
  const live = new Set(played.slides.filter((s) => !s.lightbox && !s.master).map((s) => s.id));
  const coursePass = project.completion?.passingScore ?? 80;

  const edit = (id: string, fn: (q: Quiz) => void, history = true) =>
    mutate((p) => { const q = p.quizzes?.find((x) => x.id === id); if (q) fn(q); }, history);
  const add = () => mutate((p) => {
    const taken = new Set((p.quizzes ?? []).filter((q) => !q.blend).flatMap((q) => q.slideIds));
    const n = (p.quizzes?.length ?? 0) + 1;
    // The first quiz starts with every question slide; later ones start empty.
    const slideIds = n === 1 ? p.slides.filter((s) => hasQuestion.has(s.id) && !taken.has(s.id)).map((s) => s.id) : [];
    p.quizzes = [...(p.quizzes ?? []), { id: uid('quiz'), name: `Quiz ${n}`, slideIds }];
  });
  const reported = quizzes.some((q) => q.id === project.completion?.quizId) ? project.completion!.quizId! : '';

  return (
    <div>
      <p className="hint">
        A quiz is a set of question slides scored together. Give a course two or more to keep, say, a
        pretest and a final exam apart: each has its own score, pass mark and time limit, and a
        results card, a trigger condition or a text reference can read any one of them. With no
        quizzes the course has one score over every question.
      </p>
      {quizzes.length === 0 && <p className="empty-note">No quizzes yet.</p>}
      {quizzes.length > 0 && (
        <Field label="The score sent to the LMS">
          <SelectInput
            ariaLabel="The score sent to the LMS"
            value={reported}
            options={[{ value: '', label: 'Every question in the course' }, ...quizzes.map((q) => ({ value: q.id, label: q.name }))]}
            onChange={(v) => mutate((p) => { if (v) p.completion = { ...(p.completion ?? { mode: 'allSlides' as const }), quizId: v }; else if (p.completion) delete p.completion.quizId; })}
          />
        </Field>
      )}
      {quizzes.map((quiz) => {
        const members = new Set(quiz.slideIds);
        const blended = quiz.blend !== undefined;
        const count = gradedBlockIds(played, new Set(quizSlideIds(played, played.quizzes!.find((q) => q.id === quiz.id)!).filter((id) => live.has(id)))).length;
        const timed = !blended && (quiz.timeLimit ?? 0) > 0;
        // Quizzes this one can add up: not itself, and not one that already
        // counts this one (directly or through another), so no loop forms.
        const canBlend = quizzes.filter((o) => o.id !== quiz.id && !reaches(quizzes, o, quiz.id));
        const ownPass = typeof quiz.passingScore === 'number';
        return (
          <div key={quiz.id} className="variable-card bank-card quiz-card">
            <div className="trigger-row">
              <TextInput ariaLabel="Quiz name" value={quiz.name} onChange={(v) => edit(quiz.id, (q) => { q.name = v; }, false)} />
              <button
                type="button" className="btn btn-ghost btn-icon btn-danger" title="Delete this quiz (its slides stay in the course)" aria-label={`Delete ${quiz.name}`}
                onClick={() => mutate((p) => {
                  p.quizzes = (p.quizzes ?? []).filter((q) => q.id !== quiz.id);
                  if (!p.quizzes.length) delete p.quizzes;
                  if (p.completion?.quizId === quiz.id) delete p.completion.quizId;
                })}
              ><Lucide name="trash-2" size={14} /></button>
            </div>
            <p className="hint">{count} question{count === 1 ? '' : 's'}. In text: %{quizRefName(quiz)}.ScorePercent%, %{quizRefName(quiz)}.PassPercent%.</p>
            <Field label="Scores">
              <SelectInput
                ariaLabel={`${quiz.name} scores`}
                value={blended ? 'blend' : 'slides'}
                options={[{ value: 'slides', label: 'Its own question slides' }, { value: 'blend', label: 'Other quizzes added together (blended)' }]}
                onChange={(v) => edit(quiz.id, (q) => {
                  if (v === 'blend') { q.blend = []; q.slideIds = []; delete q.timeLimit; }
                  else delete q.blend;
                })}
              />
            </Field>
            <CheckboxInput label="Its own pass mark" checked={ownPass} onChange={(v) => edit(quiz.id, (q) => { if (v) q.passingScore = coursePass; else delete q.passingScore; })} />
            {ownPass
              ? <Field label="Pass mark (%)"><NumberInput ariaLabel={`${quiz.name} pass mark`} value={quiz.passingScore!} min={0} max={100} onChange={(v) => edit(quiz.id, (q) => { q.passingScore = Math.max(0, Math.min(100, Math.round(v))); }, false)} /></Field>
              : <p className="hint">Uses the course pass mark ({coursePass}%).</p>}
            {blended && (
              <>
                <div className="question-head">Quizzes it adds up</div>
                {canBlend.length === 0 && <p className="empty-note">Add another quiz first.</p>}
                <div className="check-list bank-slides">
                  {canBlend.map((o) => (
                    <label key={o.id} className="check-item">
                      <input
                        type="checkbox"
                        checked={(quiz.blend ?? []).includes(o.id)}
                        onChange={(e) => edit(quiz.id, (q) => {
                          const set = new Set(q.blend ?? []);
                          if (e.target.checked) set.add(o.id); else set.delete(o.id);
                          q.blend = quizzes.filter((x) => set.has(x.id)).map((x) => x.id);
                        })}
                      />
                      {o.name}
                    </label>
                  ))}
                </div>
                <p className="hint">
                  The score is the points earned over the points possible across every quiz ticked here, the way
                  Storyline's result slide that tracks other result slides works. Submitting or retrying it does the
                  same to each of them.
                </p>
              </>
            )}
            {!blended && <CheckboxInput label="Timed" checked={timed} onChange={(v) => edit(quiz.id, (q) => { if (v) q.timeLimit = 600; else delete q.timeLimit; })} />}
            {timed && (
              <>
                <Field label="Time allowed (minutes)">
                  <NumberInput ariaLabel={`${quiz.name} time allowed in minutes`} value={Math.round(((quiz.timeLimit ?? 0) / 60) * 100) / 100} min={0.1} max={600} step={0.5} onChange={(v) => edit(quiz.id, (q) => { q.timeLimit = Math.max(6, Math.round(v * 60)); }, false)} />
                </Field>
                <Field label="When time runs out, go to">
                  <SelectInput
                    ariaLabel={`${quiz.name}: when time runs out, go to`}
                    value={slides.some((s) => s.id === quiz.resultSlideId) ? quiz.resultSlideId! : ''}
                    options={[{ value: '', label: 'Stay on the slide' }, ...slides.map((s, i) => ({ value: s.id, label: `${i + 1}. ${s.name}` }))]}
                    onChange={(v) => edit(quiz.id, (q) => { if (v) q.resultSlideId = v; else delete q.resultSlideId; })}
                  />
                </Field>
                <p className="hint">
                  The clock starts on the first of the quiz's slides the learner opens and stops at the slide chosen
                  here. When it runs out the questions lock and anything unanswered counts as wrong. A time limit
                  shuts out learners who need longer, so use one only where the time is the point of the test.
                </p>
              </>
            )}
            {!blended && <div className="question-head">Slides</div>}
            {!blended && <div className="check-list bank-slides">
              {slides.map((s, i) => {
                const owner = quizzes.find((o) => o.id !== quiz.id && !o.blend && o.slideIds.includes(s.id));
                return (
                  <label key={s.id} className="check-item" title={owner ? `Already in ${owner.name}` : undefined}>
                    <input
                      type="checkbox"
                      disabled={!!owner}
                      checked={members.has(s.id)}
                      onChange={(e) => edit(quiz.id, (q) => {
                        const set = new Set(q.slideIds);
                        if (e.target.checked) set.add(s.id); else set.delete(s.id);
                        q.slideIds = project.slides.filter((x) => set.has(x.id)).map((x) => x.id);
                      })}
                    />
                    {i + 1}. {s.name}{hasQuestion.has(s.id) ? '' : ' (no question)'}{owner ? ` (in ${owner.name})` : ''}
                  </label>
                );
              })}
            </div>}
          </div>
        );
      })}
      <button type="button" className="btn" onClick={add}>+ Add quiz</button>
    </div>
  );
}
