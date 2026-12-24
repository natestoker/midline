// Slide inspector: freeform question (Storyline's Convert to Freeform). The
// slide's own objects become the answers; the player grades them on Submit.
import { useEffect, useState } from 'react';
import type { Block, DropSnap, Layer, Slide, SlideDragOptions, SlideQuestion, SlideQuestionKind } from '../schema/types';
import { useProjectStore, selectedIds } from '../state/projectStore';
import { blockDisplayName } from '../shared/blockName';
import { createBlock, createLayer, uid } from '../schema/factory';
import { QUESTION_KINDS, keyLabel, isAnswerKey, questionOf, questionProblems } from '../engine/slideQuestion';
import { CheckboxInput, Field, NumberInput, SelectInput, TextArea } from './fields';
import { Section } from './Section';
import { feedbackMasters, feedbackSlot } from '../engine/masters';

const ATTEMPT_OPTIONS = [
  { value: '', label: 'Course setting' }, { value: '0', label: 'Unlimited' },
  { value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }, { value: '5', label: '5' }
];

// A feedback layer: a panel, a line of text and a button. The Correct
// layer's button moves on; the others close the layer so the learner can
// look again.
function feedbackLayer(slide: Slide, name: string, text: string, ok: boolean): { layer: Layer; trigger: Slide['triggers'][number] } {
  const layer = createLayer(name);
  layer.modal = true;
  const w = Math.min(560, slide.width - 80), h = 240;
  const x = Math.round((slide.width - w) / 2), y = Math.round((slide.height - h) / 2);
  const panel = createBlock('shape', x, y);
  Object.assign(panel, { w, h, name: `${name} panel`, aria: 'exclude' });
  panel.props = { kind: 'rectangle', fill: ok ? '#e6f6ee' : '#fdecea', borderColor: ok ? '#0e9f66' : '#d6453d', borderWidth: 2, cornerRadius: 12 } as Block['props'];
  const msg = createBlock('text', x + 28, y + 28);
  Object.assign(msg, { w: w - 56, h: 110, name: `${name} text` });
  msg.props = { html: `<p><strong>${name}</strong></p><p>${text}</p>`, fontSize: 22, align: 'left' } as Block['props'];
  const btn = createBlock('button', x + 28, y + h - 76);
  Object.assign(btn, { w: 180, h: 48, name: ok ? 'Continue' : 'Close' });
  btn.props = { label: ok ? 'Continue' : 'Close', variant: 'solid', fontSize: 18 } as Block['props'];
  layer.blocks.push(panel, msg, btn);
  const trigger = { id: uid('trg'), event: 'onClick' as const, sourceBlockId: btn.id, conditions: [], actions: [ok ? { type: 'nextSlide' as const } : { type: 'hideLayer' as const, layerId: layer.id }] };
  return { layer, trigger };
}

// With a feedback master the layer only carries its own words, placed where
// the master's "Feedback text" marker sits. The panel and the button come
// from the master.
function masteredFeedbackLayer(master: Slide, name: string, text: string): Layer {
  const layer = createLayer(name);
  layer.modal = true;
  layer.masterId = master.id;
  const slot = feedbackSlot(master);
  const msg = createBlock('text', slot?.x ?? 80, slot?.y ?? 80);
  Object.assign(msg, { w: slot?.w ?? 400, h: slot?.h ?? 110, name: `${name} text` });
  const like = (slot?.props ?? {}) as Record<string, unknown>;
  msg.props = { ...like, html: `<p><strong>${name}</strong></p><p>${text}</p>` } as Block['props'];
  layer.blocks.push(msg);
  return layer;
}

const SNAP_OPTIONS = [
  { value: 'stackOffset', label: 'Stacks, each a little lower' },
  { value: 'stackRandom', label: 'Stacks in a loose pile' },
  { value: 'tile', label: 'Sits side by side in the target' },
  { value: 'center', label: 'Sits on the target\'s center' },
  { value: 'free', label: 'Stays where it was let go' }
];
const RETURN_OPTIONS = [
  { value: 'any', label: 'Unless it lands on a target' },
  { value: 'correct', label: 'Unless it lands on its right target' },
  { value: 'never', label: 'Never' }
];
const STATE_OPTIONS = [
  { value: 'submit', label: 'After Submit' },
  { value: 'drop', label: 'As soon as it is dropped' }
];

export function QuestionSection({ slide }: { slide: Slide }) {
  const mutate = useProjectStore((s) => s.mutate);
  const selection = useProjectStore((s) => s.selection);
  const defaultPoints = useProjectStore((s) => s.project.completion?.pointsPerQuestion ?? 10);
  const q = slide.question;
  const clean = questionOf(slide);
  const [listening, setListening] = useState(false);
  const edit = (fn: (q: SlideQuestion, s: Slide) => void) => mutate((p) => {
    const s = p.slides.find((x) => x.id === slide.id);
    if (s?.question) fn(s.question, s);
  });
  const setKind = (kind: string) => mutate((p) => {
    const s = p.slides.find((x) => x.id === slide.id);
    if (!s) return;
    if (!kind) { delete s.question; return; }
    // Changing type keeps the objects but not what made them right.
    const choices = (s.question?.choices ?? []).map((c) => ({ blockId: c.blockId }));
    s.question = { ...(s.question ?? {}), kind: kind as SlideQuestionKind, choices: kind === 'textEntry' || kind === 'shortcutKey' ? [] : choices };
    if (kind === 'textEntry' && !s.question.entryBlockId) {
      const field = s.layers[0].blocks.find((b) => b.type === 'textEntry');
      if (field) s.question.entryBlockId = field.id;
    }
  });
  // The next key pressed becomes the answer.
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setListening(false); return; }
      if (!isAnswerKey(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      edit((x) => { x.key = e.key.length === 1 ? e.key.toLowerCase() : e.key; });
      setListening(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening]);

  const base = slide.layers[0]?.blocks ?? [];
  const layers = slide.layers.slice(1);
  const layerOptions = [{ value: '', label: 'None' }, ...layers.map((l) => ({ value: l.id, label: l.name }))];
  const kindDef = QUESTION_KINDS.find((k) => k.value === q?.kind);
  const pick = q?.kind === 'pickOne' || q?.kind === 'pickMany' || q?.kind === 'hotspot';
  const areas = q?.kind === 'hotspot';
  const choiceOf = (id: string) => q?.choices.find((c) => c.blockId === id);
  const toggleChoice = (id: string, on: boolean) => edit((x) => {
    x.choices = x.choices.filter((c) => c.blockId !== id);
    if (on) {
      x.choices.push({ blockId: id });
      // Keep the answers in the order the objects stack on the slide.
      const order = base.map((b) => b.id);
      x.choices.sort((a, b) => order.indexOf(a.blockId) - order.indexOf(b.blockId));
      // An object can't be both dragged and dropped on.
      for (const c of x.choices) if (c.targetId === id) delete c.targetId;
    }
  });
  const setCorrect = (id: string, on: boolean) => edit((x) => {
    for (const c of x.choices) {
      if (c.blockId === id) { if (on) c.correct = true; else delete c.correct; }
      else if (on && x.kind === 'pickOne') delete c.correct;
    }
  });
  const setTarget = (id: string, targetId: string) => edit((x) => {
    const c = x.choices.find((y) => y.blockId === id);
    if (!c) return;
    if (targetId) c.targetId = targetId; else delete c.targetId;
  });
  const picked = selectedIds(selection).filter((id) => base.some((b) => b.id === id));
  const useSelected = () => edit((x) => {
    const order = base.map((b) => b.id);
    for (const id of picked) if (!x.choices.some((c) => c.blockId === id)) x.choices.push({ blockId: id });
    x.choices.sort((a, b) => order.indexOf(a.blockId) - order.indexOf(b.blockId));
  });
  const addFeedback = () => mutate((p) => {
    const s = p.slides.find((x) => x.id === slide.id);
    if (!s?.question) return;
    const has = (id?: string) => Boolean(id && s.layers.some((l) => l.id === id));
    const fm = feedbackMasters(p)[0];
    if (fm) {
      if (!has(s.question.correctLayerId)) { const l = masteredFeedbackLayer(fm, 'Correct', 'That is right.'); s.layers.push(l); s.question.correctLayerId = l.id; }
      if (!has(s.question.incorrectLayerId)) { const l = masteredFeedbackLayer(fm, 'Incorrect', 'That is not right.'); s.layers.push(l); s.question.incorrectLayerId = l.id; }
      return;
    }
    if (!has(s.question.correctLayerId)) {
      const f = feedbackLayer(s, 'Correct', 'That is right.', true);
      s.layers.push(f.layer); s.triggers.push(f.trigger); s.question.correctLayerId = f.layer.id;
    }
    if (!has(s.question.incorrectLayerId)) {
      const f = feedbackLayer(s, 'Incorrect', 'That is not right.', false);
      s.layers.push(f.layer); s.triggers.push(f.trigger); s.question.incorrectLayerId = f.layer.id;
    }
  });
  const setDrag = (fn: (d: SlideDragOptions) => void) => edit((x) => {
    const d = { ...(x.drag ?? {}) };
    fn(d);
    if (Object.keys(d).length) x.drag = d; else delete x.drag;
  });
  const hasLook = (b: Block | undefined, name: string) => Object.keys(b?.customStates ?? {}).some((k) => k.toLowerCase() === name);
  const needLooks = q?.kind === 'dragDrop' && q.choices.some((c) => { const b = base.find((y) => y.id === c.blockId); return !hasLook(b, 'drop correct') || !hasLook(b, 'drop incorrect'); });
  // A green and a red look, on every drag item that has no look yet.
  const addDropLooks = () => mutate((p) => {
    const s = p.slides.find((x) => x.id === slide.id);
    if (!s?.question) return;
    for (const c of s.question.choices) {
      const b = s.layers[0].blocks.find((y) => y.id === c.blockId);
      if (!b) continue;
      const looks = { ...(b.customStates ?? {}) };
      if (!hasLook(b, 'drop correct')) looks['Drop Correct'] = { fill: '#1f9d55', borderColor: '#14713c', textColor: '#ffffff' };
      if (!hasLook(b, 'drop incorrect')) looks['Drop Incorrect'] = { fill: '#c53030', borderColor: '#9b2424', textColor: '#ffffff' };
      b.customStates = looks;
    }
  });
  const problems = questionProblems(slide);
  const entryFields = base.filter((b) => b.type === 'textEntry');
  const dragIds = new Set(q?.kind === 'dragDrop' ? q.choices.map((c) => c.blockId) : []);
  const summary = !q ? 'None' : `${kindDef?.label ?? ''}${problems.length ? ', needs attention' : ''}`;
  const haveBoth = Boolean(clean?.correctLayerId && layers.some((l) => l.id === clean.correctLayerId) && clean?.incorrectLayerId && layers.some((l) => l.id === clean.incorrectLayerId));

  return (
    <Section id="slide.question" title="Question" keywords="freeform convert quiz pick one pick many drag drop snap tile stack one at a time return drop correct incorrect states capacity text entry shortcut key choices correct answer shuffle random order feedback attempts submit graded score" summary={summary}>
      <Field label="Question type">
        <SelectInput ariaLabel="Question type" value={q?.kind ?? ''} options={[{ value: '', label: 'Not a question' }, ...QUESTION_KINDS.map((k) => ({ value: k.value, label: k.label }))]} onChange={setKind} />
      </Field>
      {!q && <p className="hint">Turn this slide into a graded question that uses its own objects as the answers, like Storyline's Convert to Freeform.</p>}
      {!q && slide.answerShuffle && (
        <>
          <CheckboxInput label="Shuffle the answers" checked={slide.answerShuffle.on} onChange={(v) => mutate((p) => { const s = p.slides.find((x) => x.id === slide.id); if (s?.answerShuffle) s.answerShuffle.on = v; })} />
          <p className="hint">This slide's triggers grade its {slide.answerShuffle.answers.length} answers. Shuffled, they trade places for each learner.</p>
        </>
      )}
      {q && <p className="hint">{kindDef?.hint} {q.kind === 'shortcutKey' ? 'It is graded as soon as a key is pressed.' : 'It is graded when the learner presses Submit, which shows on this slide.'}</p>}

      {q && (pick || q.kind === 'dragDrop') && (
        <>
          <div className="question-head">{areas ? 'Areas' : pick ? 'Choices' : 'Drag items'}</div>
          {areas && <p className="hint">Tick the objects that are areas (hotspots work well), and mark the ones a click should land in. A click anywhere else is wrong.</p>}
          {!base.length && <p className="hint">Add objects to the base layer first.</p>}
          <ul className="question-list" aria-label={areas ? 'Areas' : pick ? 'Choices' : 'Drag items'}>
            {base.map((b) => {
              const name = blockDisplayName(b);
              const c = choiceOf(b.id);
              const isTarget = q.kind === 'dragDrop' && q.choices.some((x) => x.targetId === b.id);
              return (
                <li key={b.id} className={`question-row${c ? ' on' : ''}`}>
                  <label className="question-row-name">
                    <input type="checkbox" checked={Boolean(c)} disabled={isTarget} aria-label={areas ? `${name} is an area` : pick ? `${name} is a choice` : `${name} is a drag item`} onChange={(e) => toggleChoice(b.id, e.target.checked)} />
                    <span>{name}{isTarget ? ' (drop target)' : ''}</span>
                  </label>
                  {c && pick && (
                    <label className="question-row-right">
                      <input type={q.kind === 'pickOne' ? 'radio' : 'checkbox'} name={`q-right-${slide.id}`} checked={Boolean(c.correct)} aria-label={`${name} is correct`} onChange={(e) => setCorrect(b.id, e.target.checked)} />
                      <span>Correct</span>
                    </label>
                  )}
                  {c && pick && q.scoreByChoice && (
                    <input
                      className="input question-row-points" type="number" step={1}
                      aria-label={`Points for ${name}`} title="Points (can be negative)"
                      value={c.points ?? 0}
                      onChange={(e) => { const n = Number(e.target.value); edit((x) => { const cc = x.choices.find((y) => y.blockId === b.id); if (cc) cc.points = Number.isFinite(n) ? n : 0; }); }}
                    />
                  )}
                  {c && pick && (
                    <select
                      className="input question-row-layer"
                      aria-label={`Layer to show when ${name} is picked`}
                      value={c.feedbackLayerId ?? ''}
                      onChange={(e) => { const v = e.target.value; edit((x) => { const cc = x.choices.find((y) => y.blockId === b.id); if (cc) { if (v) cc.feedbackLayerId = v; else delete cc.feedbackLayerId; } }); }}
                    >
                      <option value="">No layer of its own</option>
                      {layers.map((l) => <option key={l.id} value={l.id}>Show {l.name}</option>)}
                    </select>
                  )}
                  {c && q.kind === 'dragDrop' && (
                    <select className="input question-row-target" aria-label={`${name} belongs on`} value={c.targetId ?? ''} onChange={(e) => setTarget(b.id, e.target.value)}>
                      <option value="">No target (stays put)</option>
                      {base.filter((t) => t.id !== b.id && !dragIds.has(t.id)).map((t) => <option key={t.id} value={t.id}>{blockDisplayName(t)}</option>)}
                    </select>
                  )}
                </li>
              );
            })}
          </ul>
          {q.kind === 'dragDrop' && (
            <>
              <div className="question-head">Drag and drop options</div>
              <div className="insp-grid">
                <Field label="A dropped item">
                  <SelectInput ariaLabel="A dropped item" value={q.drag?.snap ?? 'stackOffset'} options={SNAP_OPTIONS} onChange={(v) => setDrag((d) => { if (v === 'stackOffset') delete d.snap; else d.snap = v as DropSnap; })} />
                </Field>
                <Field label="Goes back to its start">
                  <SelectInput ariaLabel="Goes back to its start" value={q.drag?.returnTo ?? 'any'} options={RETURN_OPTIONS} onChange={(v) => setDrag((d) => { if (v === 'any') delete d.returnTo; else d.returnTo = v as 'correct' | 'never'; })} />
                </Field>
                <Field label="Correct and incorrect looks show">
                  <SelectInput ariaLabel="Correct and incorrect looks show" value={q.drag?.dropStates ?? 'submit'} options={STATE_OPTIONS} onChange={(v) => setDrag((d) => { if (v === 'submit') delete d.dropStates; else d.dropStates = 'drop'; })} />
                </Field>
              </div>
              <CheckboxInput label="Show the drag items one at a time" checked={Boolean(q.drag?.oneAtATime)} onChange={(v) => setDrag((d) => { if (v) d.oneAtATime = true; else delete d.oneAtATime; })} />
              <CheckboxInput label="Each target holds one item" checked={Boolean(q.drag?.onePerTarget)} onChange={(v) => setDrag((d) => { if (v) d.onePerTarget = true; else delete d.onePerTarget; })} />
              {q.choices.length > 0 && (needLooks
                ? <button type="button" className="btn" onClick={addDropLooks}>Add correct and incorrect looks</button>
                : <p className="hint">Every drag item has a Drop Correct and a Drop Incorrect look.</p>)}
              <p className="hint">A drag item with states named Drop Correct, Drop Incorrect or Drag Over (as Storyline names them) changes to them by itself. A second item on a full target sends the first one back.</p>
            </>
          )}
          {!areas && <CheckboxInput label="Shuffle the answers" checked={Boolean(q.shuffle)} onChange={(v) => edit((x) => { if (v) x.shuffle = true; else delete x.shuffle; })} />}
          {pick && (
            <CheckboxInput
              label="Score by choice"
              checked={Boolean(q.scoreByChoice)}
              onChange={(v) => edit((x) => {
                if (!v) { delete x.scoreByChoice; return; }
                x.scoreByChoice = true;
                // Start from the answer key: right choices 10 points, the rest 0.
                for (const c of x.choices) if (typeof c.points !== 'number') c.points = c.correct ? 10 : 0;
              })}
            />
          )}
          {pick && q.scoreByChoice && <p className="hint">Each picked choice earns its points (negative takes points away). Partial points count toward the score, and the question is right once it earns the most it can.</p>}
          {picked.some((id) => !choiceOf(id)) && <button type="button" className="btn" onClick={useSelected}>{pick ? 'Use selected objects as choices' : 'Use selected objects as drag items'}</button>}
        </>
      )}

      {q?.kind === 'textEntry' && (
        <>
          <Field label="Answer field">
            <SelectInput ariaLabel="Answer field" value={q.entryBlockId ?? ''} options={[{ value: '', label: entryFields.length ? 'Choose a field' : 'No text entry on this slide' }, ...entryFields.map((b) => ({ value: b.id, label: blockDisplayName(b) }))]} onChange={(v) => edit((x) => { if (v) x.entryBlockId = v; else delete x.entryBlockId; })} />
          </Field>
          <Field label="Accepted answers (one per line)">
            <TextArea rows={3} value={(q.answers ?? []).join('\n')} onChange={(v) => edit((x) => { x.answers = v.split('\n'); })} />
          </Field>
          <CheckboxInput label="Capital letters matter" checked={Boolean(q.caseSensitive)} onChange={(v) => edit((x) => { if (v) x.caseSensitive = true; else delete x.caseSensitive; })} />
        </>
      )}

      {q?.kind === 'shortcutKey' && (
        <div className="question-key">
          <span>Right key: <strong>{keyLabel(q.key)}</strong></span>
          <button type="button" className="btn" aria-pressed={listening} onClick={() => setListening((v) => !v)}>{listening ? 'Press a key (Esc cancels)' : 'Set key'}</button>
        </div>
      )}

      {q && (
        <>
          <div className="question-head">Feedback</div>
          <div className="insp-grid">
            <Field label="Attempts">
              <SelectInput ariaLabel="Attempts" value={typeof q.maxAttempts === 'number' ? String(q.maxAttempts) : ''} options={ATTEMPT_OPTIONS} onChange={(v) => edit((x) => { if (v === '') delete x.maxAttempts; else x.maxAttempts = Number(v); })} />
            </Field>
            {!q.scoreByChoice && (
              <Field label="Points (0 = not scored)">
                <NumberInput ariaLabel="Points" min={0} value={q.points ?? defaultPoints} onChange={(v) => edit((x) => { const n = Math.max(0, Math.round(v)); if (n === (defaultPoints)) delete x.points; else x.points = n; })} />
              </Field>
            )}
            <CheckboxInput label="No feedback: Submit goes to the next slide" checked={Boolean(q.noFeedback)} onChange={(v) => edit((x) => { if (v) x.noFeedback = true; else delete x.noFeedback; })} />
            {!q.noFeedback && <>
            <Field label="Correct layer">
              <SelectInput ariaLabel="Correct layer" value={q.correctLayerId ?? ''} options={layerOptions} onChange={(v) => edit((x) => { if (v) x.correctLayerId = v; else delete x.correctLayerId; })} />
            </Field>
            <Field label="Incorrect layer">
              <SelectInput ariaLabel="Incorrect layer" value={q.incorrectLayerId ?? ''} options={layerOptions} onChange={(v) => edit((x) => { if (v) x.incorrectLayerId = v; else delete x.incorrectLayerId; })} />
            </Field>
            <Field label="Try again layer">
              <SelectInput ariaLabel="Try again layer" value={q.tryAgainLayerId ?? ''} options={layerOptions} onChange={(v) => edit((x) => { if (v) x.tryAgainLayerId = v; else delete x.tryAgainLayerId; })} />
            </Field>
            </>}
          </div>
          {!haveBoth && !q.noFeedback && <button type="button" className="btn" onClick={addFeedback}>Add feedback layers</button>}
          <p className="hint">The try again layer shows after a wrong answer while attempts are left. To use your own Submit button, give it the trigger action "submit this slide's question".</p>
          {problems.length > 0 && (
            <ul className="question-problems" aria-label="Question problems">
              {problems.map((m) => <li key={m}>This question is not ready: {m}.</li>)}
            </ul>
          )}
        </>
      )}
    </Section>
  );
}
