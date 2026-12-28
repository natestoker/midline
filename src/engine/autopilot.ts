import type { Block, Project, Slide, Trigger } from '../schema/types';
import { resolveMasters } from './masters';
import { authoredSlideId, drawsAgain, expandDraws } from './redraws';
import { Runtime } from './runtime';
import { gradedBlockIds, GRADED_BLOCK_TYPES, slideQuestionId } from './scoring';
import { questionWantsSubmit } from './slideQuestion';
import { defaultPlayerSettings, dragDropVariableName, fillBlankVariableName, mcVariableName, sequenceVariableName } from '../schema/factory';
import { slideLinksIn } from '../shared/links';
import { withoutKeys } from '../tracking/adapter';

// Test course: a self-QA autopilot. It plays the course on the real runtime,
// the way a learner would, twice: once answering every question right and
// once answering every question wrong. Each run presses Next, clicks the
// buttons that lead on, answers questions and submits, and lets timelines
// end. Then it checks what an LMS would care about: did the course complete,
// what score did it report, does resume put the learner back where they
// were, and does the resume data fit SCORM 1.2. Anything that would leave a
// learner stuck is reported with the slide it happened on.
//
// It is a model of the learner, not a browser: no media plays, no pixels are
// drawn, and author JavaScript does not run. Pure: reads the project, never
// changes it.
//
// The idea is CourseCraft's "Course Autopilot" (github.com/ad1-kamath/coursecraft,
// MIT or Apache-2.0). The code is Midline's own.

export type AutopilotMode = 'pass' | 'fail';

export interface AutopilotRun {
  mode: AutopilotMode;
  path: string[];            // slide ids in the order visited
  completed: boolean;
  score: number | null;
  endedOn: string;           // slide id where the run stopped
  ending: 'finished' | 'stuck' | 'loop' | 'exited';
}

export type AutopilotIssueKind = 'stuck' | 'loop' | 'noCompletion' | 'passNotCompleted' | 'failCompleted' | 'resume' | 'suspend' | 'unreached';

export interface AutopilotIssue {
  kind: AutopilotIssueKind;
  sev: 'error' | 'warn';
  slideId?: string;
  title: string;
  detail: string;
}

export interface AutopilotReport {
  runs: AutopilotRun[];
  issues: AutopilotIssue[];
  reached: string[];
  suspendChars: number;
}

const MAX_STEPS = 600;
const SCORM12_SUSPEND_CAP = 4096;

function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
}

// The variable a question block sets when answered, which feedback and
// gating triggers often watch.
const ANSWER_VARIABLE: Record<string, (id: string) => string> = {
  multipleChoice: mcVariableName,
  fillBlank: fillBlankVariableName,
  dragDrop: dragDropVariableName,
  sequence: sequenceVariableName
};

const forward = (t: Trigger) => t.actions.some((a) => a.type === 'goToSlide' || a.type === 'goToScene' || a.type === 'nextSlide' || a.type === 'completeCourse' || a.type === 'showLayer' || a.type === 'setPlayerButton');

function play(project: Project, mode: AutopilotMode): { run: AutopilotRun; rt: Runtime } {
  const rt = new Runtime(project);
  const settings = project.player ?? defaultPlayerSettings();
  const graded = new Set(gradedBlockIds(project));
  const path: string[] = [];
  const visits = new Map<string, number>();
  const answered = new Set<string>();
  const clicked = new Set<string>(); // slideId:blockId already tried
  let exited = false;
  rt.onEffect((a) => { if (a.type === 'exitCourse') exited = true; });

  const slideOf = (): Slide => rt.currentSlide();
  const nextShown = (s: Slide) => {
    const o = s.nav?.next;
    if (o === 'hide') return false;
    if (o === 'show' || o === 'disable') return true;
    return settings.next.show;
  };
  const nextUsable = (s: Slide) => nextShown(s) && s.nav?.next !== 'disable' && rt.isPlayerButtonEnabled('next');
  // Only what a learner can reach: a visible modal layer makes the layers
  // under it inert in the player, so their blocks are out of reach.
  const visibleBlocks = (s: Slide) => {
    const modalIndex = s.layers.reduce((acc, l, i) => ((l.modal || l.blockBase) && i > 0 && rt.isLayerVisible(l.id) ? i : acc), -1);
    const baseHidden = s.layers.some((l, i) => i > 0 && l.hideBase && rt.isLayerVisible(l.id));
    return s.layers.filter((l, i) => i >= modalIndex && !(i === 0 && baseHidden) && rt.isLayerVisible(l.id)).flatMap((l) => walk(l.blocks))
      .filter((b) => rt.isBlockVisible(b.id) && rt.getBlockState(b.id) !== 'hidden' && rt.getBlockState(b.id) !== 'disabled');
  };
  // Submit as the player shows it: course setting, slide override, and
  // whether a trigger has disabled it.
  const submitUsable = (s: Slide) => {
    const o = s.nav?.submit;
    const shown = o === 'hide' ? false : o === 'show' || o === 'disable' ? true : settings.submit.show || questionWantsSubmit(s);
    return shown && o !== 'disable' && rt.isPlayerButtonEnabled('submit') && !rt.isPlayerButtonHidden('submit');
  };

  // Answer every question on the slide, right or wrong.
  const answer = (s: Slide) => {
    const right = mode === 'pass';
    for (const b of visibleBlocks(s)) {
      if (!(GRADED_BLOCK_TYPES as readonly string[]).includes(b.type) || answered.has(b.id) || !graded.has(b.id)) continue;
      answered.add(b.id);
      rt.reportInteraction(b.id, right ? 'autopilot: right answer' : 'autopilot: wrong answer', right);
      const v = ANSWER_VARIABLE[b.type];
      if (v) rt.setVariableByName(v(b.id), right);
    }
    // A freeform question: give it a right or a wrong answer the way a
    // learner would. Submit (the player's, or the author's own button)
    // grades it.
    if (s.question && graded.has(slideQuestionId(s.id)) && !answered.has(slideQuestionId(s.id))) {
      answered.add(slideQuestionId(s.id));
      if (rt.answerQuestion(right)) {
        const own = s.triggers.find((tr) => tr.enabled !== false && tr.sourceBlockId && tr.event === 'onClick' && tr.actions.some((a) => a.type === 'submitQuestion'));
        if (own?.sourceBlockId && visibleBlocks(s).some((b) => b.id === own.sourceBlockId)) {
          clicked.add(`${s.id}:${own.sourceBlockId}`);
          rt.clickBlock(own.sourceBlockId);
        }
      }
      return;
    }
    // A slide graded by its own triggers: click whatever marks it right
    // (pass) or wrong (fail).
    const want = right ? 'markCorrect' : 'markIncorrect';
    if (graded.has(slideQuestionId(s.id)) && !answered.has(slideQuestionId(s.id))) {
      const t = s.triggers.find((tr) => tr.enabled !== false && tr.sourceBlockId && tr.event === 'onClick' && tr.actions.some((a) => a.type === want));
      if (t?.sourceBlockId) {
        answered.add(slideQuestionId(s.id));
        clicked.add(`${s.id}:${t.sourceBlockId}`);
        rt.clickBlock(t.sourceBlockId);
      }
    }
  };

  let steps = 0;
  let ending: AutopilotRun['ending'] = 'finished';
  while (steps++ < MAX_STEPS) {
    const s = slideOf();
    if (path[path.length - 1] !== s.id) {
      path.push(s.id);
      visits.set(s.id, (visits.get(s.id) ?? 0) + 1);
      if ((visits.get(s.id) ?? 0) > 6) { ending = 'loop'; break; }
      rt.timelineStarted();
      if (slideOf().id !== s.id) continue;
    }
    if (exited) { ending = 'exited'; break; }

    answer(s);
    if (slideOf().id !== s.id) continue;
    if (submitUsable(s)) {
      rt.submit();
      if (slideOf().id !== s.id) continue;
    }
    rt.timelineEnded();
    if (slideOf().id !== s.id) continue;
    // Layers that are up play to their end too.
    for (const l of s.layers.slice(1)) {
      if (rt.isLayerVisible(l.id) && s.triggers.some((t) => t.event === 'onTimelineEnd' && t.layerId === l.id)) rt.layerTimelineEnded(l.id);
      if (slideOf().id !== s.id) break;
    }
    if (slideOf().id !== s.id) continue;
    if (s.timeline?.autoAdvance) {
      const nx = rt.neighborSlideId(s.id, 1);
      if (nx) { rt.enterSlide(nx); continue; }
    }

    // Next, the way the player's button does it.
    if (nextUsable(s)) {
      if (rt.pressNav(1)) { if (slideOf().id !== s.id) continue; }
      else {
        const nx = rt.neighborSlideId(s.id, 1);
        if (nx) { rt.enterSlide(nx); continue; }
      }
    }

    // Click something that leads on: a jump first, then anything that
    // shows a layer or unlocks Next. Each object is tried once per slide.
    // A 3D model hotspot is its own target: "blockId#hotspotId".
    const candidates = s.triggers
      .filter((t) => t.enabled !== false && t.event === 'onClick' && t.sourceBlockId && forward(t))
      .map((t) => (t.hotspotId ? `${t.sourceBlockId}#${t.hotspotId}` : t.sourceBlockId!))
      .filter((id, i, all) => all.indexOf(id) === i)
      .filter((id) => !clicked.has(`${s.id}:${id}`) && visibleBlocks(s).some((b) => b.id === id.split('#')[0]));
    const jumpy = (key: string) => {
      const [id, hs] = key.split('#');
      return s.triggers.some((t) => t.sourceBlockId === id && (t.hotspotId ?? undefined) === (hs ?? undefined) && t.actions.some((a) => a.type === 'goToSlide' || a.type === 'nextSlide'));
    };
    candidates.sort((a, b) => Number(jumpy(b)) - Number(jumpy(a)));
    if (candidates.length) {
      clicked.add(`${s.id}:${candidates[0]}`);
      const [id, hs] = candidates[0].split('#');
      if (hs) rt.clickHotspot(id, hs); else rt.clickBlock(id);
      continue;
    }

    // Then a link in the words on show that leads to a slide.
    const link = slideLinksIn(visibleBlocks(s)).find((to) => !clicked.has(`${s.id}:link:${JSON.stringify(to)}`));
    if (link) {
      clicked.add(`${s.id}:link:${JSON.stringify(link)}`);
      rt.followSlideLink(link);
      continue;
    }

    // Then a drop that leads on, as a learner dragging an object onto its target.
    const drop = s.triggers.find((t) => t.enabled !== false && t.event === 'onDropOn' && t.sourceBlockId && t.targetBlockId && forward(t)
      && !clicked.has(`${s.id}:drop:${t.id}`) && visibleBlocks(s).some((b) => b.id === t.sourceBlockId));
    if (drop) {
      clicked.add(`${s.id}:drop:${drop.id}`);
      rt.dropBlock(drop.sourceBlockId!, drop.targetBlockId!);
      continue;
    }

    // Nothing left to do here.
    const last = rt.neighborSlideId(s.id, 1) === null;
    ending = last || rt.isCompleted() ? 'finished' : 'stuck';
    break;
  }
  if (steps >= MAX_STEPS) ending = 'loop';
  return {
    rt,
    run: { mode, path, completed: rt.isCompleted(), score: rt.getScore(), endedOn: slideOf().id, ending }
  };
}

export function runAutopilot(authored: Project, target: string = 'scorm12'): AutopilotReport {
  const project = expandDraws(resolveMasters(authored));
  const issues: AutopilotIssue[] = [];
  const name = (id: string) => {
    const i = project.slides.findIndex((s) => s.id === id);
    return i < 0 ? 'a deleted slide' : `slide ${i + 1}, ${project.slides[i].name}`;
  };
  const scored = gradedBlockIds(project).length > 0;
  const modes: AutopilotMode[] = scored ? ['pass', 'fail'] : ['pass'];
  const results = modes.map((m) => play(project, m));
  const runs = results.map((r) => r.run);

  for (const r of runs) {
    const who = r.mode === 'pass' ? 'answering everything right' : 'answering everything wrong';
    if (r.ending === 'stuck') {
      issues.push({
        kind: 'stuck', sev: 'error', slideId: r.endedOn,
        title: `Stuck on ${name(r.endedOn)}`,
        detail: `While ${who}, nothing on this slide led anywhere: Next was hidden or locked, and no button moved on.`
      });
    } else if (r.ending === 'loop') {
      issues.push({
        kind: 'loop', sev: 'warn', slideId: r.endedOn,
        title: `Went round in circles near ${name(r.endedOn)}`,
        detail: `While ${who}, the autopilot kept coming back to the same slides without finishing. Check the jumps out of this slide.`
      });
    }
  }
  const pass = runs.find((r) => r.mode === 'pass')!;
  const fail = runs.find((r) => r.mode === 'fail');
  const mode = project.completion?.mode ?? 'allSlides';
  if (!pass.completed && pass.ending !== 'stuck' && pass.ending !== 'loop') {
    issues.push({
      kind: scored ? 'passNotCompleted' : 'noCompletion', sev: 'error', slideId: pass.endedOn,
      title: scored ? 'A learner who gets everything right never completes' : 'The course never reports completion',
      detail: `The run reached ${name(pass.endedOn)} and stopped there. Completion is set to "${mode}". Check that rule, or add a Complete course trigger.`
    });
  }
  if (fail && fail.completed && (mode === 'passed' || mode === 'viewedAndPassed')) {
    issues.push({
      kind: 'failCompleted', sev: 'error', slideId: fail.endedOn,
      title: 'A learner who gets everything wrong still completes',
      detail: `Completion is set to "${mode}", but the wrong-answer run reported completion with a score of ${fail.score ?? 0}%.`
    });
  }

  // Resume: save halfway through the right-answer run, reopen, and check the
  // learner lands where they left off with the same score.
  const half = Math.max(0, Math.floor(pass.path.length / 2) - 1);
  const midway = new Runtime(project);
  for (const id of pass.path.slice(1, half + 1)) midway.enterSlide(id);
  const saved = midway.exportResume();
  const reopened = new Runtime(project);
  reopened.restoreState(saved);
  if (reopened.currentSlide().id !== midway.currentSlide().id) {
    issues.push({
      kind: 'resume', sev: 'error', slideId: midway.currentSlide().id,
      title: 'Resume puts the learner on the wrong slide',
      detail: `Saved on ${name(midway.currentSlide().id)}, reopened on ${name(reopened.currentSlide().id)}.`
    });
  }
  const finalSaved = results[0].rt.exportResume();
  const finalReopen = new Runtime(project);
  finalReopen.restoreState(finalSaved);
  if (finalReopen.getScore() !== results[0].rt.getScore()) {
    issues.push({
      kind: 'resume', sev: 'error', slideId: pass.endedOn,
      title: 'The score changes after a resume',
      detail: `It was ${results[0].rt.getScore() ?? 'not set'} before closing and ${finalReopen.getScore() ?? 'not set'} after reopening.`
    });
  }
  const suspendChars = JSON.stringify(withoutKeys(finalSaved)).length;
  if (target === 'scorm12' && suspendChars > SCORM12_SUSPEND_CAP) {
    issues.push({
      kind: 'suspend', sev: 'warn',
      title: 'Resume data is over the SCORM 1.2 limit',
      detail: `At the end of the course it is ${suspendChars.toLocaleString()} characters; SCORM 1.2 keeps 4,096. Some LMSs cut it off.`
    });
  }

  const reached = [...new Set(runs.flatMap((r) => r.path))];
  // Question banks draw per learner: judge each run against its own draw.
  const drawn = new Set(results.flatMap((r) => r.rt.effectiveSlides().map((s) => s.id)));
  // An open course menu lets the learner reach any slide, so only courses
  // without one (or with a locked one) get these warnings.
  const menuOpen = !!project.player?.menu?.show && !project.player.menu.locked;
  for (const s of menuOpen ? [] : project.slides) {
    if (s.lightbox || reached.includes(s.id) || !drawn.has(s.id)) continue;
    issues.push({
      kind: 'unreached', sev: 'warn', slideId: s.id,
      title: `Never reached ${name(s.id)}`,
      detail: 'Neither run got here by Next or by clicking. It may be on a branch the autopilot did not take.'
    });
  }

  // What happened on a copy made for a further draw is said about the slide the
  // author can open.
  if (authored.slides.some(drawsAgain)) for (const is of issues) if (is.slideId) is.slideId = authoredSlideId(authored, is.slideId);
  return { runs, issues, reached, suspendChars };
}
