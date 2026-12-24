import type { Action, Block, Condition, Model3dProps, Project, Slide, Trigger } from '../schema/types';
import { SELF_TARGET } from '../schema/types';
import { blockDisplayName } from '../shared/blockName';
import { variableLabel } from '../shared/variableLabel';

// One plain sentence for a trigger, for the Triggers panel and anywhere else
// a trigger is listed:
//   "Show layer Feedback when Submit is clicked, if Score is at least 80."
// Names only, never ids. A target that is missing reads as "(not chosen)" or
// "(deleted ...)", so a broken trigger still reads as a sentence. Pure and
// framework-free; no em dashes, since authors read this text.

const KEY_NAMES: Record<string, string> = {
  ' ': 'Space', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', ArrowUp: 'Up arrow',
  ArrowDown: 'Down arrow', Enter: 'Enter', Escape: 'Escape'
};

function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
}

function quote(v: unknown): string {
  return typeof v === 'string' ? `"${v}"` : String(v);
}

function list(parts: string[], joiner: string): string {
  if (parts.length <= 1) return parts.join('');
  if (parts.length === 2) return `${parts[0]} ${joiner} ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')} ${joiner} ${parts[parts.length - 1]}`;
}

function makeNames(slide: Slide, project: Project) {
  const blocks = new Map(slide.layers.flatMap((l) => walk(l.blocks)).map((b) => [b.id, b] as const));
  const blockName = (id: string | undefined): string => {
    if (!id) return '(no block chosen)';
    if (id === SELF_TARGET) return 'this block';
    const b = blocks.get(id);
    return b ? blockDisplayName(b) : '(deleted block)';
  };
  const layerName = (id: string | undefined): string => {
    if (!id) return '(no layer chosen)';
    const l = slide.layers.find((x) => x.id === id);
    return l ? l.name : '(deleted layer)';
  };
  const slideName = (id: string | undefined): string => {
    if (!id) return '(no slide chosen)';
    const i = project.slides.findIndex((s) => s.id === id);
    return i < 0 ? '(deleted slide)' : `slide ${i + 1}, ${project.slides[i].name}`;
  };
  const varName = (id: string | undefined): string => {
    if (!id) return '(no variable chosen)';
    const v = project.variables.find((x) => x.id === id);
    return v ? variableLabel(project, v) : '(deleted variable)';
  };

  const sceneName = (id: string | undefined): string => {
    if (!id) return '(no scene chosen)';
    const sc = project.scenes?.find((x) => x.id === id);
    return sc ? `scene ${sc.name}` : '(deleted scene)';
  };

  const viewName = (blockId: string | undefined, viewId: string | undefined): string => {
    if (!viewId) return 'its start view';
    const views = (blocks.get(blockId ?? '')?.props as { views?: { id: string; name: string }[] } | undefined)?.views;
    const v = views?.find((x) => x.id === viewId);
    return v ? `the view ${v.name}` : '(deleted view)';
  };

  return { blockName, layerName, slideName, sceneName, varName, viewName };
}

// One condition as words: "Score is at least 80". Shared with the Preview
// "Why?" panel, which lists the conditions that held a trigger back.
export function describeCondition(c: Condition, slide: Slide, project: Project): string {
  const { blockName, varName } = makeNames(slide, project);
  const value = c.value ?? c.equals;
  const q = (x: unknown) => (c.compareVariableId && x === value ? varName(c.compareVariableId) : quote(x as never));
  if (c.blockId) {
    return `${blockName(c.blockId)} ${c.operator === 'ne' ? 'is not' : 'is'} ${c.blockState ?? 'visited'}`;
  }
  const quiz = c.score && c.quizId ? project.quizzes?.find((q) => q.id === c.quizId) : undefined;
  const subject = c.builtIn ? c.builtIn : c.score ? (c.quizId ? `the score of ${quiz ? quiz.name : 'a deleted quiz'}` : 'the score') : varName(c.variableId);
  switch (c.operator ?? 'eq') {
    case 'eq': return `${subject} is ${q(value)}`;
    case 'ne': return `${subject} is not ${q(value)}`;
    case 'gt': return `${subject} is more than ${q(value)}`;
    case 'lt': return `${subject} is less than ${q(value)}`;
    case 'gte': return `${subject} is at least ${q(value)}`;
    case 'lte': return `${subject} is at most ${q(value)}`;
    case 'eqIgnoreCase': return `${subject} is ${q(value)} (ignoring case)`;
    case 'neIgnoreCase': return `${subject} is not ${q(value)} (ignoring case)`;
    case 'contains': return `${subject} contains ${q(value)}`;
    case 'notContains': return `${subject} does not contain ${q(value)}`;
    case 'startsWith': return `${subject} starts with ${q(value)}`;
    case 'endsWith': return `${subject} ends with ${q(value)}`;
    case 'between': return `${subject} is between ${q(value)} and ${quote(c.value2)}`;
    case 'isEmpty': return `${subject} is empty`;
    case 'notEmpty': return `${subject} is not empty`;
    default: return `${subject} ${String(c.operator)} ${q(value)}`;
  }
}

// One action as a phrase ("show layer Valve detail"). Used inside
// describeTrigger and on its own where an action is listed alone.
export function describeAction(a: Action, slide: Slide, project: Project): string {
  const { blockName, layerName, slideName, sceneName, varName, viewName } = makeNames(slide, project);
  const quizWords = (id?: string): string => (id ? ` of ${project.quizzes?.find((q) => q.id === id)?.name ?? 'a deleted quiz'}` : '');
  const action = (a: Action): string => {
    switch (a.type) {
      case 'showLayer': return `show layer ${layerName(a.layerId)}`;
      case 'hideLayer': return `hide layer ${layerName(a.layerId)}`;
      case 'showBlock': return `show ${blockName(a.blockId)}`;
      case 'hideBlock': return `hide ${blockName(a.blockId)}`;
      case 'toggleBlock': return `show or hide ${blockName(a.blockId)}`;
      case 'setState': return `change the state of ${blockName(a.blockId)} to ${a.state.replace(/^custom:/, '')}`;
      case 'resetBlock': return `reset ${blockName(a.blockId)}`;
      case 'pulseBlock': return `emphasize ${blockName(a.blockId)} (${a.emphasis})`;
      case 'playMotion': return `play the motion path of ${blockName(a.blockId)}`;
      case 'goToSlide': return `go to ${slideName(a.slideId)}`;
      case 'goToScene': return `go to ${sceneName(a.sceneId)}`;
      case 'nextSlide': return 'go to the next slide';
      case 'prevSlide': return 'go to the previous slide';
      case 'restartSlide': return 'restart this slide';
      case 'openLightbox': return `open ${slideName(a.slideId)} as a lightbox`;
      case 'closeLightbox': return 'close the lightbox';
      case 'openUrl': return a.url ? `open ${a.url}` : 'open a link (no address set)';
      case 'openFile': {
        const r = project.resources?.find((x) => x.id === a.resourceId);
        return r ? `open the file "${r.title}"${r.url ? '' : ' (no file attached)'}` : 'open a file (none chosen)';
      }
      case 'sendEmail': return a.to?.trim() ? `start an email to ${a.to.trim()}${a.subject ? ` with the subject "${a.subject}"` : ''}` : 'start an email (no address set)';
      case 'completeCourse': return 'complete the course';
      case 'exitCourse': return 'exit the course';
      case 'resetQuiz': return `reset the results${quizWords(a.quizId)}`;
      case 'submitResults': return `submit the results${quizWords(a.quizId)}`;
      case 'reviewResults': return `review the results${quizWords(a.quizId)}`;
      case 'printResults': return `print the results${quizWords(a.quizId)}`;
      case 'printSlide': return 'print the slide';
      case 'backgroundAudio': return `${a.op} the background audio`;
      case 'markCorrect': return "mark this slide's question correct";
      case 'markIncorrect': return "mark this slide's question incorrect";
      case 'submitQuestion': return "submit this slide's question";
      case 'setVariable': return `set ${varName(a.variableId)} to ${quote(a.value)}`;
      case 'adjustVariable': return a.delta < 0 ? `subtract ${-a.delta} from ${varName(a.variableId)}` : `add ${a.delta} to ${varName(a.variableId)}`;
      case 'resetVariable': return `reset ${varName(a.variableId)}`;
      case 'mathVariable': {
        const v = varName(a.variableId);
        const by = a.fromVariableId ? varName(a.fromVariableId) : String(a.value ?? 0);
        switch (a.op) {
          case 'add': return `add ${by} to ${v}`;
          case 'subtract': return `subtract ${by} from ${v}`;
          case 'multiply': return `multiply ${v} by ${by}`;
          case 'divide': return `divide ${v} by ${by}`;
          case 'modulus': return `set ${v} to the remainder after dividing it by ${by}`;
          case 'random': return `set ${v} to a random whole number from ${a.value ?? 0} to ${a.max ?? a.value ?? 0}`;
          case 'toggle': return `switch ${v} between true and false`;
          case 'copy': return `set ${v} to the value of ${varName(a.fromVariableId)}`;
          default: return `change ${v}`;
        }
      }
      case 'setScore': return `set the score to ${a.score}`;
      case 'playAudio': return `play ${blockName(a.blockId)}`;
      case 'pauseAudio': return `pause ${blockName(a.blockId)}`;
      case 'stopMedia': return `stop ${blockName(a.blockId)}`;
      case 'setFocus': return `move focus to ${blockName(a.blockId)}`;
      case 'pauseTimeline': return 'pause the timeline';
      case 'resumeTimeline': return 'resume the timeline';
      case 'seekTimeline': return `jump the timeline to ${a.seconds}s`;
      case 'restartTimeline': return 'restart the timeline';
      case 'setPlayerButton': return `${a.enabled ? 'enable' : a.hidden ? 'hide' : 'disable'} the ${a.button === 'next' ? 'Next' : a.button === 'back' ? 'Back' : 'Submit'} button`;
      case 'executeJs': return 'run JavaScript';
      case 'model3d': {
        const m = blockName(a.blockId);
        switch (a.op) {
          case 'goToView': return `move the camera on ${m} to ${viewName(a.blockId, a.viewId)}`;
          case 'rotate': { const deg = a.degrees ?? 90; return `turn ${m} ${Math.abs(deg)} degrees to the ${deg < 0 ? 'left' : 'right'}`; }
          case 'playAnimation': return `play the animation of ${m}`;
          case 'pauseAnimation': return `pause the animation of ${m}`;
          case 'autoRotateOn': return `start ${m} turning on its own`;
          case 'autoRotateOff': return `stop ${m} turning on its own`;
          case 'reset': return `reset ${m} to its start view`;
          default: return `control ${m}`;
        }
      }
      default: return String((a as { type: string }).type);
    }
  };

  return action(a);
}

export function describeTrigger(trigger: Trigger, slide: Slide, project: Project): string {
  const { blockName, layerName, slideName, sceneName, varName, viewName } = makeNames(slide, project);

  const action = (a: Action): string => describeAction(a, slide, project);

  const when = (): string => {
    const t = trigger;
    const src = blockName(t.sourceBlockId);
    switch (t.event) {
      case 'onClick': {
        if (!t.hotspotId) return `when ${src} is clicked`;
        const src3d = slide.layers.flatMap((l) => walk(l.blocks)).find((b) => b.id === t.sourceBlockId);
        const hs = src3d?.type === 'model3d' ? (src3d.props as Model3dProps).hotspots.find((h) => h.id === t.hotspotId) : undefined;
        return hs ? `when hotspot "${hs.title}" on ${src} is clicked` : `when a deleted hotspot on ${src} is clicked`;
      }
      case 'onDoubleClick': return `when ${src} is double-clicked`;
      case 'onDragOver': return `when ${src} is dragged over ${blockName(t.targetBlockId)}`;
      case 'onDropOn': return `when ${src} is dropped on ${blockName(t.targetBlockId)}`;
      case 'onIntersect': return `when ${src} starts to overlap ${blockName(t.targetBlockId)}`;
      case 'onIntersectEnd': return `when ${src} stops overlapping ${blockName(t.targetBlockId)}`;
      case 'onEntersSlide': return `when ${src} enters the slide`;
      case 'onHover': return `when the pointer moves over ${src}`;
      case 'onMouseLeave': return `when the pointer leaves ${src}`;
      case 'onBlockEnters': return `when ${src} enters on the timeline`;
      case 'onBlockExits': return `when ${src}'s timeline ends`;
      case 'onAnimationComplete': return `when ${src} finishes animating in`;
      case 'onSlideLoad': return 'when the slide loads';
      case 'onTimelineStart': return 'when the timeline starts';
      case 'onTimelineEnd': return t.layerId ? `when the ${layerName(t.layerId)} layer's timeline ends` : 'when the timeline ends';
      case 'onSubmit': return 'when Submit is pressed';
      case 'onNext': return 'when Next is pressed';
      case 'onBack': return 'when Back is pressed';
      case 'onKeyPress': return t.key ? `when the ${KEY_NAMES[t.key] ?? t.key.toUpperCase()} key is pressed` : 'when a key is pressed (no key chosen)';
      case 'onLayerShown': return `when layer ${layerName(t.layerId)} is shown`;
      case 'onMediaEnd': return `when ${src} finishes playing`;
      case 'onLoseFocus': return `when ${src} loses focus`;
      case 'onRightClick': return `when ${src} is right-clicked`;
      case 'onClickOutside': return `when the learner clicks outside ${src}`;
      case 'onMouseLeaveSlide': return 'when the pointer leaves the slide';
      case 'onSwipe': return `when the learner swipes ${t.swipeDir ?? 'left'}`;
      case 'onTimelineTime': return `when the timeline reaches ${Number((t.time ?? 0).toFixed(2))}s`;
      case 'onCuePoint': {
        const cue = (slide.timeline?.cues ?? []).find((c) => c.id === t.cueId)
          ?? slide.layers.flatMap((l) => l.timeline?.cues ?? []).find((c) => c.id === t.cueId);
        return cue ? `when the timeline reaches cue ${cue.name}` : `when the timeline reaches a cue ${t.cueId ? '(deleted cue)' : '(no cue chosen)'}`;
      }
      case 'onVariableChange': return t.watchVariableId ? `when ${varName(t.watchVariableId)} changes` : 'when any variable changes';
      case 'onStateAll': {
        const ids = t.watchBlockIds ?? [];
        const names = ids.length ? list(ids.map(blockName), 'and') : '(no blocks chosen)';
        const st = t.watchState ?? 'selected';
        if (t.watchMode === 'any') return ids.length === 1 ? `when ${names} becomes ${st}` : `when any of ${list(ids.map(blockName), 'or')} becomes ${st}`;
        if (t.watchMode === 'none') return ids.length === 1 ? `when ${names} is no longer ${st}` : `when none of ${list(ids.map(blockName), 'or')} is ${st}`;
        return `when ${names} ${ids.length === 1 ? 'is' : 'are all'} ${st}`;
      }
      default: return `on ${String(t.event)}`;
    }
  };

  const condition = (c: Condition): string => describeCondition(c, slide, project);

  const actions = trigger.actions.length ? list(trigger.actions.map(action), 'and') : 'do nothing (no action chosen)';
  const conds = trigger.conditions.length
    ? `, if ${list(trigger.conditions.map(condition), trigger.conditionLogic === 'or' ? 'or' : 'and')}`
    : '';
  const sentence = `${actions} ${when()}${conds}.`;
  const text = sentence.charAt(0).toUpperCase() + sentence.slice(1);
  return trigger.enabled === false ? `Off: ${text}` : text;
}
