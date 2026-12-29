import { tut } from './tutorials/targets';
import { textPropsOf } from '../shared/shapeText';
import { useEffect, useState } from 'react';
import { realSlides } from '../engine/masters';
import type { ReactNode } from 'react';
import type { BlockState, ConditionOperator, Model3dOp, Model3dProps, SwipeDir, VariableMathOp } from '../schema/types';
import type {
  Action, ActionType, Block, Slide, Trigger, TriggerEvent, Variable, VariableValue
} from '../schema/types';
import { useCurrentSlide, useProjectStore, walkBlocks } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { uid } from '../schema/factory';
import { SELF_TARGET } from '../schema/types';
import { slideTriggerIssues } from '../engine/validate';
import { describeTrigger } from '../engine/describeTrigger';
import { SelectInput } from './fields';
import { variableLabel } from '../shared/variableLabel';
import { MODIFIERS, browserKeeps, joinKey, keyComboLabel, splitKey, storylineKeeps } from '../shared/keyCombo';
import { Lucide } from './lucide';
import { BUILT_INS, builtInDef } from '../engine/builtins';

// Triggers panel. Each trigger reads as a sentence: WHEN <source> <event>,
// IF <conditions>, THEN <actions>. Every part is a chip; clicking a chip opens
// a picker tray under the trigger, so nothing is squeezed into a narrow
// dropdown. Collapsed, a trigger is one line.

// Operators offered per variable type. String variables get contains;
// number variables get the comparison set; booleans stay with =/not =.
const OPERATORS: { value: ConditionOperator; label: string; types: string[] }[] = [
  { value: 'eq', label: '=', types: ['boolean', 'number', 'string'] },
  { value: 'ne', label: 'not =', types: ['boolean', 'number', 'string'] },
  { value: 'gt', label: '>', types: ['number'] },
  { value: 'lt', label: '<', types: ['number'] },
  { value: 'gte', label: '>=', types: ['number'] },
  { value: 'lte', label: '<=', types: ['number'] },
  { value: 'between', label: 'between', types: ['number'] },
  { value: 'eqIgnoreCase', label: '= (ignore case)', types: ['string'] },
  { value: 'neIgnoreCase', label: 'not = (ignore case)', types: ['string'] },
  { value: 'contains', label: 'contains', types: ['string'] },
  { value: 'notContains', label: "doesn't contain", types: ['string'] },
  { value: 'startsWith', label: 'starts with', types: ['string'] },
  { value: 'endsWith', label: 'ends with', types: ['string'] },
  { value: 'isEmpty', label: 'is empty', types: ['boolean', 'number', 'string'] },
  { value: 'notEmpty', label: 'is not empty', types: ['boolean', 'number', 'string'] }
];

function blockLabel(b: Block, max = 60): string {
  const short = (s: string) => (s.length > max ? `${s.slice(0, max)}...` : s);
  if (b.name && b.name.trim()) return short(b.name.trim());
  switch (b.type) {
    case 'text': {
      const div = document.createElement('div');
      div.innerHTML = (b.props as { html: string }).html;
      return `Text: ${short(div.textContent || 'empty')}`;
    }
    case 'image':
      return `Image: ${short((b.props as { alt: string }).alt || 'untitled')}`;
    case 'statement':
      return `Statement: ${short((b.props as { heading: string }).heading)}`;
    case 'multipleChoice':
      return `Question: ${short((b.props as { question: string }).question)}`;
    default: {
      const words = textPropsOf(b)?.html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      return words ? `Shape: ${short(words)}` : `${b.type.charAt(0).toUpperCase()}${b.type.slice(1)} block`;
    }
  }
}

function blockIcon(type: string): string {
  switch (type) {
    case 'text': case 'statement': return 'type';
    case 'image': return 'image';
    case 'button': return 'rectangle-horizontal';
    case 'multipleChoice': case 'matching': case 'fillBlank': case 'dragDrop': case 'sequence': return 'circle-help';
    case 'audio': return 'audio-lines';
    case 'video': return 'play';
    case 'textEntry': return 'text-cursor-input';
    case 'hotspot': return 'mouse-pointer-click';
    case 'code': return 'code';
    case 'slider': return 'sliders-horizontal';
    case 'checklist': return 'list-checks';
    case 'model3d': return 'box';
    default: return 'box';
  }
}

function slideBlocks(slide: Slide): { block: Block; layerName: string }[] {
  return slide.layers.flatMap((l) => l.blocks.map((block) => ({ block, layerName: l.name })));
}

function defaultValueFor(v: Variable | undefined): VariableValue {
  if (!v) return '';
  return v.type === 'boolean' ? true : v.type === 'number' ? 0 : '';
}

function coerce(v: Variable | undefined, raw: string): VariableValue {
  if (!v) return raw;
  if (v.type === 'boolean') return raw === 'true';
  if (v.type === 'number') return Number(raw);
  return raw;
}

function ValueInput({ variable, value, onChange, label = 'Value' }: {
  variable: Variable | undefined;
  value: VariableValue;
  onChange: (v: VariableValue) => void;
  label?: string;
}) {
  if (variable?.type === 'boolean') {
    return (
      <SelectInput
        ariaLabel={label}
        value={String(value)}
        options={[{ value: 'true', label: 'true' }, { value: 'false', label: 'false' }]}
        onChange={(raw) => onChange(raw === 'true')}
      />
    );
  }
  if (variable?.type === 'number') {
    return (
      <input
        className="input"
        aria-label={label}
        type="number"
        value={Number(value)}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    );
  }
  return (
    <input
      className="input"
      aria-label={label}
      type="text"
      value={String(value)}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

// Keys a trigger can listen for: values are KeyboardEvent.key.
const KEY_OPTIONS = [
  { value: 'Enter', label: 'Enter' },
  { value: ' ', label: 'Space' },
  { value: 'ArrowLeft', label: 'Left arrow' },
  { value: 'ArrowRight', label: 'Right arrow' },
  { value: 'ArrowUp', label: 'Up arrow' },
  { value: 'ArrowDown', label: 'Down arrow' },
  { value: 'Escape', label: 'Escape' },
  ...'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => ({ value: c, label: c.toUpperCase() })),
  ...'0123456789'.split('').map((c) => ({ value: c, label: c }))
];

const SWIPE_DIRS: { value: SwipeDir; label: string; icon: string }[] = [
  { value: 'left', label: 'Swipe left', icon: 'arrow-left' },
  { value: 'right', label: 'Swipe right', icon: 'arrow-right' },
  { value: 'up', label: 'Swipe up', icon: 'arrow-up' },
  { value: 'down', label: 'Swipe down', icon: 'arrow-down' }
];

// ---- events -----------------------------------------------------------------

interface EventDef { label: string; short: string; icon: string; scope: 'block' | 'slide' }

const EVENTS: Record<TriggerEvent, EventDef> = {
  onClick: { label: 'is clicked', short: 'clicked', icon: 'mouse-pointer-click', scope: 'block' },
  onHover: { label: 'is hovered', short: 'hovered', icon: 'pointer', scope: 'block' },
  onMouseLeave: { label: 'is un-hovered', short: 'un-hovered', icon: 'pointer', scope: 'block' },
  onDoubleClick: { label: 'is double-clicked', short: 'double-clicked', icon: 'mouse-pointer-2', scope: 'block' },
  onBlockEnters: { label: 'enters the frame', short: 'enters the frame', icon: 'play', scope: 'block' },
  onBlockExits: { label: 'leaves the frame (its timeline ends)', short: 'leaves the frame', icon: 'square', scope: 'block' },
  onAnimationComplete: { label: 'finishes animating in', short: 'finishes animating', icon: 'activity', scope: 'block' },
  onMediaEnd: { label: 'finishes playing (audio or video)', short: 'finishes playing', icon: 'video', scope: 'block' },
  onLoseFocus: { label: 'loses focus', short: 'loses focus', icon: 'text-cursor-input', scope: 'block' },
  onRightClick: { label: 'is right-clicked', short: 'right-clicked', icon: 'mouse-pointer-2', scope: 'block' },
  onClickOutside: { label: 'has a click outside it', short: 'clicked outside', icon: 'mouse-pointer-click', scope: 'block' },
  onDragOver: { label: 'is dragged over', short: 'dragged over', icon: 'move', scope: 'block' },
  onDropOn: { label: 'is dropped on', short: 'dropped on', icon: 'move', scope: 'block' },
  onIntersect: { label: 'starts to overlap', short: 'overlaps', icon: 'copy', scope: 'block' },
  onIntersectEnd: { label: 'stops overlapping', short: 'stops overlapping', icon: 'copy', scope: 'block' },
  onEntersSlide: { label: 'enters the slide', short: 'enters the slide', icon: 'copy', scope: 'block' },
  onSlideLoad: { label: 'loads', short: 'loads', icon: 'presentation', scope: 'slide' },
  onTimelineStart: { label: 'timeline starts', short: 'timeline starts', icon: 'play', scope: 'slide' },
  onTimelineEnd: { label: 'timeline ends', short: 'timeline ends', icon: 'timer', scope: 'slide' },
  onSubmit: { label: 'Submit is pressed', short: 'Submit pressed', icon: 'check', scope: 'slide' },
  onKeyPress: { label: 'a key is pressed', short: 'key pressed', icon: 'keyboard', scope: 'slide' },
  onNext: { label: 'Next is pressed', short: 'Next pressed', icon: 'skip-forward', scope: 'slide' },
  onBack: { label: 'Back is pressed', short: 'Back pressed', icon: 'skip-back', scope: 'slide' },
  onLayerShown: { label: 'a layer is shown', short: 'layer shown', icon: 'layers', scope: 'slide' },
  onCuePoint: { label: 'timeline reaches a cue', short: 'reaches a cue', icon: 'flag', scope: 'slide' },
  onTimelineTime: { label: 'timeline reaches a time', short: 'reaches a time', icon: 'timer', scope: 'slide' },
  onSwipe: { label: 'is swiped (touch)', short: 'swiped', icon: 'hand', scope: 'slide' },
  onMouseLeaveSlide: { label: 'the mouse leaves the slide', short: 'mouse leaves', icon: 'pointer', scope: 'slide' },
  onVariableChange: { label: 'a variable changes', short: 'variable changes', icon: 'variable', scope: 'slide' },
  onStateAll: { label: 'blocks all reach a state', short: 'blocks reach a state', icon: 'list-checks', scope: 'slide' }
};
const BLOCK_EVENTS = (Object.keys(EVENTS) as TriggerEvent[]).filter((e) => EVENTS[e].scope === 'block');
const SLIDE_EVENTS = (Object.keys(EVENTS) as TriggerEvent[]).filter((e) => EVENTS[e].scope === 'slide');

// ---- actions ----------------------------------------------------------------

type Param =
  | 'block' | 'audio' | 'layer' | 'slide' | 'variable' | 'value' | 'delta' | 'score'
  | 'state' | 'button' | 'enabled' | 'emphasis' | 'seconds' | 'url' | 'code' | 'lightbox' | 'math' | 'email' | 'resource' | 'scene' | 'quiz'
  | 'musicOp' | 'model' | 'modelOp' | 'modelView' | 'degrees';

interface ActionDef { verb: string; icon: string; group: string; params: Param[] }

const G_BLOCKS = 'Layers and blocks';
const G_NAV = 'Navigation';
const G_VARS = 'Variables and score';
const G_MEDIA = 'Timeline and media';
const G_PLAYER = 'Player and code';

const ACTIONS: Record<ActionType, ActionDef> = {
  showLayer: { verb: 'show layer', icon: 'layers', group: G_BLOCKS, params: ['layer'] },
  hideLayer: { verb: 'hide layer', icon: 'layers', group: G_BLOCKS, params: ['layer'] },
  showBlock: { verb: 'show block', icon: 'eye', group: G_BLOCKS, params: ['block'] },
  hideBlock: { verb: 'hide block', icon: 'eye-off', group: G_BLOCKS, params: ['block'] },
  toggleBlock: { verb: 'toggle block', icon: 'eye', group: G_BLOCKS, params: ['block'] },
  setState: { verb: 'set state of', icon: 'box', group: G_BLOCKS, params: ['block', 'state'] },
  resetBlock: { verb: 'reset block', icon: 'rotate-ccw', group: G_BLOCKS, params: ['block'] },
  pulseBlock: { verb: 'emphasize', icon: 'activity', group: G_BLOCKS, params: ['block', 'emphasis'] },
  playMotion: { verb: 'play motion path of', icon: 'activity', group: G_BLOCKS, params: ['block'] },
  goToSlide: { verb: 'go to slide', icon: 'arrow-right', group: G_NAV, params: ['slide'] },
  goToScene: { verb: 'go to scene', icon: 'arrow-right', group: G_NAV, params: ['scene'] },
  nextSlide: { verb: 'go to next slide', icon: 'skip-forward', group: G_NAV, params: [] },
  prevSlide: { verb: 'go to previous slide', icon: 'skip-back', group: G_NAV, params: [] },
  restartSlide: { verb: 'restart this slide', icon: 'rotate-ccw', group: G_NAV, params: [] },
  openLightbox: { verb: 'open lightbox', icon: 'maximize', group: G_NAV, params: ['lightbox'] },
  closeLightbox: { verb: 'close lightbox', icon: 'x', group: G_NAV, params: [] },
  openUrl: { verb: 'open URL', icon: 'link', group: G_NAV, params: ['url'] },
  openFile: { verb: 'open file', icon: 'file-text', group: G_NAV, params: ['resource'] },
  sendEmail: { verb: 'send email to', icon: 'mail', group: G_NAV, params: ['email'] },
  completeCourse: { verb: 'complete course', icon: 'circle-check', group: G_NAV, params: [] },
  exitCourse: { verb: 'exit course', icon: 'log-out', group: G_NAV, params: [] },
  submitResults: { verb: 'submit results', icon: 'circle-check', group: G_VARS, params: ['quiz'] },
  reviewResults: { verb: 'review results', icon: 'eye', group: G_VARS, params: ['quiz'] },
  resetQuiz: { verb: 'reset results', icon: 'rotate-ccw', group: G_VARS, params: ['quiz'] },
  printResults: { verb: 'print results', icon: 'file-text', group: G_VARS, params: ['quiz'] },
  printSlide: { verb: 'print slide', icon: 'file-text', group: G_VARS, params: [] },
  markCorrect: { verb: "mark this slide's question correct", icon: 'circle-check', group: G_VARS, params: [] },
  markIncorrect: { verb: "mark this slide's question incorrect", icon: 'x', group: G_VARS, params: [] },
  submitQuestion: { verb: "submit this slide's question", icon: 'circle-check', group: G_VARS, params: [] },
  setVariable: { verb: 'set variable', icon: 'variable', group: G_VARS, params: ['variable', 'value'] },
  adjustVariable: { verb: 'adjust variable', icon: 'variable', group: G_VARS, params: ['variable', 'delta'] },
  resetVariable: { verb: 'reset variable', icon: 'rotate-ccw', group: G_VARS, params: ['variable'] },
  mathVariable: { verb: 'change variable', icon: 'variable', group: G_VARS, params: ['variable', 'math'] },
  setScore: { verb: 'set score', icon: 'hash', group: G_VARS, params: ['score'] },
  playAudio: { verb: 'play media', icon: 'volume-2', group: G_MEDIA, params: ['audio'] },
  pauseAudio: { verb: 'pause media', icon: 'volume-x', group: G_MEDIA, params: ['audio'] },
  stopMedia: { verb: 'stop media', icon: 'square', group: G_MEDIA, params: ['audio'] },
  backgroundAudio: { verb: 'background audio', icon: 'music', group: G_MEDIA, params: ['musicOp'] },
  pauseTimeline: { verb: 'pause timeline', icon: 'pause', group: G_MEDIA, params: [] },
  resumeTimeline: { verb: 'resume timeline', icon: 'play', group: G_MEDIA, params: [] },
  seekTimeline: { verb: 'seek timeline to', icon: 'timer', group: G_MEDIA, params: ['seconds'] },
  restartTimeline: { verb: 'restart timeline', icon: 'rotate-ccw', group: G_MEDIA, params: [] },
  model3d: { verb: '3D model', icon: 'box', group: G_MEDIA, params: ['model', 'modelOp'] },
  setPlayerButton: { verb: 'player button', icon: 'sliders-horizontal', group: G_PLAYER, params: ['button', 'enabled'] },
  setFocus: { verb: 'set focus to', icon: 'text-cursor', group: G_PLAYER, params: ['block'] },
  executeJs: { verb: 'run JavaScript', icon: 'code', group: G_PLAYER, params: ['code'] }
};
const ACTION_ORDER = Object.keys(ACTIONS) as ActionType[];

const MATH_OPS: { value: VariableMathOp; label: string }[] = [
  { value: 'add', label: 'Add' },
  { value: 'subtract', label: 'Subtract' },
  { value: 'multiply', label: 'Multiply by' },
  { value: 'divide', label: 'Divide by' },
  { value: 'modulus', label: 'Remainder after dividing by' },
  { value: 'random', label: 'Random whole number' },
  { value: 'toggle', label: 'Toggle true / false' },
  { value: 'copy', label: 'Copy from another variable' }
];

// The operations that make sense for a variable of this type.
function mathOpsFor(type: string | undefined): { value: VariableMathOp; label: string }[] {
  return MATH_OPS.filter((o) => o.value === 'copy' || (o.value === 'toggle' ? type === 'boolean' : type === 'number'));
}

// The chips an action shows. Most are fixed; a 3D model action adds the view
// or the angle its operation needs.
function paramsFor(a: Action): Param[] {
  if (a.type !== 'model3d') return ACTIONS[a.type].params;
  if (a.op === 'goToView') return ['model', 'modelOp', 'modelView'];
  if (a.op === 'rotate') return ['model', 'modelOp', 'degrees'];
  return ['model', 'modelOp'];
}

const MODEL_OPS: { op: Model3dOp; label: string }[] = [
  { op: 'goToView', label: 'move the camera to a view' },
  { op: 'rotate', label: 'turn the model' },
  { op: 'playAnimation', label: 'play its animation' },
  { op: 'pauseAnimation', label: 'pause its animation' },
  { op: 'autoRotateOn', label: 'start turning on its own' },
  { op: 'autoRotateOff', label: 'stop turning on its own' },
  { op: 'reset', label: 'reset it to the start view' }
];

const STATES: BlockState[] = ['normal', 'hover', 'down', 'selected', 'visited', 'disabled', 'hidden'];
const EMPHASES = ['pulse', 'bounce', 'shake', 'float'] as const;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---- small pieces ----------------------------------------------------------

function Chip(props: {
  icon?: string; children: ReactNode; active?: boolean; error?: boolean; dashed?: boolean;
  chevron?: boolean; onClick: () => void; title?: string; strong?: boolean; expanded?: boolean;
}) {
  return (
    <button
      type="button"
      className={`tp-chip${props.active ? ' active' : ''}${props.error ? ' err' : ''}${props.dashed ? ' dashed' : ''}${props.strong ? ' strong' : ''}`}
      onClick={props.onClick}
      title={props.title}
      aria-expanded={props.expanded}
    >
      {props.icon && <Lucide name={props.icon} size={14} className="tp-chip-icon" />}
      <span className="tp-chip-text">{props.children}</span>
      {props.chevron && <Lucide name="chevron-down" size={12} className="tp-chip-chev" />}
    </button>
  );
}

interface TrayOption { label: string; icon?: string; selected?: boolean; danger?: boolean; group?: string; pick: () => void }

type Open = { tid: string; field: string; i?: number };

export function TriggersPanel() {
  const slide = useCurrentSlide();
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const focusTriggerId = useUiStore((s) => s.focusTriggerId);
  const setFocusTriggerId = useUiStore((s) => s.setFocusTriggerId);

  const [expanded, setExpanded] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const scopeSetting = useUiStore((s) => s.triggerScope);
  const setScope = useUiStore((s) => s.setTriggerScope);
  const grouped = useUiStore((s) => s.triggerGroup);
  const setGrouped = useUiStore((s) => s.setTriggerGroup);
  const selectedBlockId = useProjectStore((s) => s.selection.blockId);

  const blocks = slideBlocks(slide);
  // "This object" needs a selected object on this slide; otherwise the list
  // shows the whole slide.
  const selBlock = blocks.find(({ block }) => block.id === selectedBlockId)?.block ?? null;
  const objectMode = scopeSetting === 'object' && !!selBlock;
  const canReorder = !objectMode && !grouped;
  // Media actions work on audio and video blocks.
  const audioBlocks = blocks.filter(({ block }) => block.type === 'audio' || block.type === 'video');
  const modelBlocks = blocks.filter(({ block }) => block.type === 'model3d');
  const variables = project.variables;
  const slideIndex = project.slides.findIndex((s) => s.id === slide.id);

  // Leaving the slide closes any open picker; a link from the Publish checks
  // opens the trigger it points at.
  useEffect(() => { setOpen(null); }, [slide.id]);
  useEffect(() => {
    if (focusTriggerId && slide.triggers.some((t) => t.id === focusTriggerId)) {
      setExpanded(focusTriggerId);
      setFocusTriggerId(null);
    }
  }, [focusTriggerId, slide, setFocusTriggerId]);

  const issues = slideTriggerIssues(slide, project);
  const issuesByTrigger = new Map<string, typeof issues>();
  for (const is of issues) issuesByTrigger.set(is.triggerId, [...(issuesByTrigger.get(is.triggerId) ?? []), is]);

  const edit = (triggerId: string, fn: (t: Trigger) => void, history = true) =>
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      const t = s?.triggers.find((tr) => tr.id === triggerId);
      if (t) fn(t);
    }, history);

  const blockById = (id: string) => blocks.find(({ block }) => block.id === id)?.block;

  // "This object" resolves to the trigger's own source block at run time.
  const blockOptions = (t: Trigger, from = blocks): { value: string; label: string; icon: string }[] => {
    const opts = from.map(({ block, layerName }) => ({
      value: block.id, label: `${blockLabel(block)} (${layerName})`, icon: blockIcon(block.type)
    }));
    return t.sourceBlockId ? [{ value: SELF_TARGET, label: 'This object (the source)', icon: 'rotate-cw' }, ...opts] : opts;
  };

  // ---- creating ---------------------------------------------------------------

  const newAction = (type: ActionType): Action => {
    switch (type) {
      case 'showLayer': case 'hideLayer': return { type, layerId: '' };
      case 'showBlock': case 'hideBlock': case 'toggleBlock': case 'resetBlock': case 'playMotion': case 'setFocus':
        return { type, blockId: '' };
      case 'goToSlide': return { type, slideId: '' };
      case 'goToScene': return { type, sceneId: project.scenes?.[0]?.id ?? '' };
      case 'openLightbox': return { type, slideId: '' };
      case 'setVariable': return { type, variableId: '', value: '' };
      case 'adjustVariable': return { type, variableId: '', delta: 1 };
      case 'resetVariable': return { type, variableId: '' };
      case 'setScore': return { type, score: 100 };
      case 'setState': return { type, blockId: '', state: 'selected' };
      case 'setPlayerButton': return { type, button: 'next', enabled: false };
      case 'playAudio': case 'pauseAudio': case 'stopMedia':
        return { type, blockId: audioBlocks.length === 1 ? audioBlocks[0].block.id : '' };
      case 'mathVariable': return { type, variableId: '', op: 'multiply', value: 2 };
      case 'pulseBlock': return { type, blockId: '', emphasis: 'pulse' };
      case 'model3d': return { type, blockId: modelBlocks.length === 1 ? modelBlocks[0].block.id : '', op: 'goToView' };
      case 'backgroundAudio': return { type, op: 'play' };
      case 'seekTimeline': return { type, seconds: 0 };
      case 'openUrl': return { type, url: 'https://' };
      case 'openFile': return { type, resourceId: project.resources?.[0]?.id ?? '' };
      case 'sendEmail': return { type, to: '' };
      case 'executeJs': return { type, code: '// forge.setVariable("name", value); forge.nextSlide();\n' };
      case 'closeLightbox': return { type };
      case 'completeCourse': case 'exitCourse': case 'resetQuiz': case 'submitResults': case 'reviewResults': case 'printResults': case 'printSlide': case 'markCorrect': case 'markIncorrect': case 'submitQuestion': case 'pauseTimeline': case 'resumeTimeline':
      case 'restartTimeline': case 'nextSlide': case 'prevSlide': case 'restartSlide':
        return { type };
    }
  };

  const addTrigger = (preset?: 'slide' | 'layer' | 'audio') => {
    const id = uid('trg');
    const firstBlock = objectMode && selBlock ? selBlock.id : blocks[0]?.block.id;
    const t: Trigger = {
      id,
      event: preset === 'audio' || !firstBlock ? 'onSlideLoad' : 'onClick',
      sourceBlockId: preset === 'audio' || !firstBlock ? undefined : firstBlock,
      conditions: [],
      actions: []
    };
    let next: Open | null = { tid: id, field: 'addAct' };
    if (preset === 'slide') { t.actions = [newAction('goToSlide')]; next = { tid: id, field: 'ap:slide', i: 0 }; }
    if (preset === 'layer') {
      // With one layer above the base there is only one answer, so pick it.
      const others = slide.layers.slice(1);
      t.actions = [others.length === 1 ? { type: 'showLayer', layerId: others[0].id } : newAction('showLayer')];
      next = others.length === 1 ? null : { tid: id, field: 'ap:layer', i: 0 };
    }
    if (preset === 'audio') {
      t.actions = [newAction('playAudio')];
      if (audioBlocks.length !== 1) next = { tid: id, field: 'ap:audio', i: 0 };
      else next = { tid: id, field: 'addAct' };
    }
    mutate((p) => { p.slides.find((sl) => sl.id === slide.id)?.triggers.push(t); });
    setExpanded(id);
    setOpen(next);
  };

  const move = (tid: string, dir: -1 | 1) =>
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      const i = s?.triggers.findIndex((t) => t.id === tid) ?? -1;
      if (!s || i < 0 || i + dir < 0 || i + dir >= s.triggers.length) return;
      const [t] = s.triggers.splice(i, 1);
      s.triggers.splice(i + dir, 0, t);
    });

  const duplicate = (tid: string) => {
    const copyId = uid('trg');
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      const i = s?.triggers.findIndex((t) => t.id === tid) ?? -1;
      if (!s || i < 0) return;
      const copy = structuredClone(s.triggers[i]);
      copy.id = copyId;
      s.triggers.splice(i + 1, 0, copy);
    });
    setExpanded(copyId);
    setOpen(null);
  };

  const remove = (tid: string) => {
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      if (s) s.triggers = s.triggers.filter((t) => t.id !== tid);
    });
    setOpen(null);
  };

  const toggleOpen = (tid: string, field: string, i?: number) =>
    setOpen((o) => (o && o.tid === tid && o.field === field && o.i === i ? null : { tid, field, i }));

  // ---- labels -------------------------------------------------------------------

  const subjectName = (t: Trigger): { name: string; icon: string; bad: boolean } => {
    if (EVENTS[t.event].scope === 'slide') return { name: 'This slide', icon: 'presentation', bad: false };
    if (!t.sourceBlockId) return { name: 'choose block…', icon: 'box', bad: true };
    const b = blockById(t.sourceBlockId);
    if (b && t.hotspotId) {
      const hs = b.type === 'model3d' ? (b.props as Model3dProps).hotspots.find((h) => h.id === t.hotspotId) : undefined;
      return hs ? { name: `Hotspot "${hs.title}" on ${blockLabel(b)}`, icon: 'map-pin', bad: false } : { name: `deleted hotspot on ${blockLabel(b)}`, icon: 'triangle-alert', bad: true };
    }
    return b ? { name: blockLabel(b), icon: blockIcon(b.type), bad: false } : { name: 'deleted block', icon: 'triangle-alert', bad: true };
  };

  // What a parameter chip shows, and whether it is empty or points at
  // something that no longer exists.
  const paramText = (t: Trigger, a: Action, p: Param): { text: string; empty?: boolean; deleted?: boolean } => {
    const anyA = a as unknown as Record<string, unknown>;
    switch (p) {
      case 'block': case 'audio': {
        const id = anyA.blockId as string;
        if (!id) return { text: 'choose…', empty: true };
        if (id === SELF_TARGET) return { text: 'this object' };
        const b = blockById(id);
        return b ? { text: blockLabel(b) } : { text: 'deleted block', deleted: true };
      }
      case 'layer': {
        const id = anyA.layerId as string;
        if (!id) return { text: 'choose…', empty: true };
        const l = slide.layers.find((x) => x.id === id);
        return l ? { text: l.name } : { text: 'deleted layer', deleted: true };
      }
      case 'slide': {
        const id = anyA.slideId as string;
        if (!id) return { text: 'choose…', empty: true };
        const i = project.slides.findIndex((x) => x.id === id);
        return i >= 0 ? { text: `${i + 1}. ${project.slides[i].name}` } : { text: 'deleted slide', deleted: true };
      }
      case 'scene': {
        const id = String(anyA.sceneId ?? '');
        if (!id) return { text: 'choose…', empty: true };
        const sc = project.scenes?.find((x) => x.id === id);
        return sc ? { text: sc.name } : { text: 'deleted scene', deleted: true };
      }
      case 'quiz': {
        const id = anyA.quizId as string | undefined;
        if (!id) return { text: 'of every question', empty: !project.quizzes?.length };
        const qz = project.quizzes?.find((x) => x.id === id);
        return qz ? { text: `of ${qz.name}` } : { text: 'deleted quiz', deleted: true };
      }
      case 'lightbox': {
        const id = anyA.slideId as string;
        if (!id) return { text: 'choose…', empty: true };
        const i = project.slides.findIndex((x) => x.id === id);
        return i >= 0 && project.slides[i].lightbox ? { text: project.slides[i].name } : { text: 'deleted lightbox', deleted: true };
      }
      case 'variable': {
        const id = anyA.variableId as string;
        if (!id) return { text: 'choose…', empty: true };
        const v = variables.find((x) => x.id === id);
        return v ? { text: variableLabel(project, v) } : { text: 'deleted variable', deleted: true };
      }
      case 'value': {
        const v = anyA.value as VariableValue;
        const vr = variables.find((x) => x.id === (anyA.variableId as string));
        if (!vr) return { text: 'value', empty: true };
        return { text: `= ${typeof v === 'string' ? `"${v}"` : String(v)}` };
      }
      case 'delta': { const d = Number(anyA.delta); return { text: `by ${d >= 0 ? '+' : ''}${d}` }; }
      case 'score': return { text: `${Number(anyA.score)}%` };
      case 'state': return { text: `to ${String(anyA.state).replace(/^custom:/, '')}` };
      case 'button': return { text: `${String(anyA.button)} button` };
      case 'enabled': return { text: anyA.enabled ? 'enabled' : 'disabled' };
      case 'emphasis': return { text: String(anyA.emphasis) };
      case 'seconds': return { text: `${Number(anyA.seconds)}s` };
      case 'url': { const u = String(anyA.url ?? ''); return u.length > 2 && u !== 'https://' ? { text: u } : { text: 'enter URL…', empty: true }; }
      case 'resource': {
        const id = String(anyA.resourceId ?? '');
        if (!id) return { text: 'choose file…', empty: true };
        const r = project.resources?.find((x) => x.id === id);
        return r ? { text: r.title } : { text: 'deleted file', deleted: true };
      }
      case 'code': return { text: 'edit code' };
      case 'email': { const to = String(anyA.to ?? '').trim(); return to ? { text: to } : { text: 'enter address…', empty: true }; }
      case 'math': {
        const m = a as Extract<Action, { type: 'mathVariable' }>;
        const from = variables.find((x) => x.id === m.fromVariableId);
        const by = m.fromVariableId ? (from ? variableLabel(project, from) : 'deleted variable') : String(m.value ?? 0);
        switch (m.op) {
          case 'add': return { text: `plus ${by}`, deleted: !!m.fromVariableId && !from };
          case 'subtract': return { text: `minus ${by}`, deleted: !!m.fromVariableId && !from };
          case 'multiply': return { text: `times ${by}`, deleted: !!m.fromVariableId && !from };
          case 'divide': return { text: `divided by ${by}`, deleted: !!m.fromVariableId && !from };
          case 'modulus': return { text: `remainder after dividing by ${by}`, deleted: !!m.fromVariableId && !from };
          case 'random': return { text: `random ${m.value ?? 0} to ${m.max ?? m.value ?? 0}` };
          case 'toggle': return { text: 'toggle true/false' };
          case 'copy': return from ? { text: `= ${variableLabel(project, from)}` } : { text: m.fromVariableId ? 'deleted variable' : 'choose variable…', empty: !m.fromVariableId, deleted: !!m.fromVariableId };
          default: return { text: 'choose…', empty: true };
        }
      }
      case 'model': {
        const id = anyA.blockId as string;
        if (!id) return { text: 'choose model…', empty: true };
        const b = blockById(id);
        return b ? { text: blockLabel(b) } : { text: 'deleted model', deleted: true };
      }
      case 'musicOp': return { text: String(anyA.op ?? 'play') };
      case 'modelOp': return { text: MODEL_OPS.find((m) => m.op === anyA.op)?.label ?? 'choose…' };
      case 'modelView': {
        const id = anyA.viewId as string | undefined;
        if (!id) return { text: 'start view' };
        const b = blockById(anyA.blockId as string);
        const v = (b?.props as Model3dProps | undefined)?.views?.find((x) => x.id === id);
        return v ? { text: v.name } : { text: 'deleted view', deleted: true };
      }
      case 'degrees': return { text: `by ${Number(anyA.degrees ?? 90)} degrees` };
    }
  };

  const actionSummary = (t: Trigger, a: Action | undefined): string => {
    if (!a) return 'no actions yet';
    const def = ACTIONS[a.type];
    const ps = paramsFor(a);
    const first = ps[0] ? paramText(t, a, ps[0]) : null;
    const rest = ps[1] ? paramText(t, a, ps[1]) : null;
    return [def.verb, first && !first.empty ? first.text : '', rest && !rest.empty ? rest.text : ''].filter(Boolean).join(' ');
  };

  const condLabel = (c: Trigger['conditions'][number]): { text: string; bad: boolean } => {
    if (c.blockId) {
      const b = blockById(c.blockId);
      if (!b) return { text: 'deleted block', bad: true };
      return { text: `${blockLabel(b)} ${c.operator === 'ne' ? 'is not' : 'is'} ${c.blockState ?? 'visited'}`, bad: false };
    }
    const v = variables.find((x) => x.id === c.variableId);
    const bi = c.builtIn ? builtInDef(c.builtIn) : undefined;
    if (c.builtIn && !bi) return { text: 'unknown built-in', bad: true };
    if (!v && !c.score && !bi) return { text: c.variableId ? 'deleted variable' : 'choose variable…', bad: true };
    const cq = c.score && c.quizId ? project.quizzes?.find((x) => x.id === c.quizId) : undefined;
    if (c.score && c.quizId && !cq) return { text: 'deleted quiz', bad: true };
    const vname = bi ? bi.name : c.score ? (cq ? `${cq.name} score` : 'Quiz score') : variableLabel(project, v!);
    const op = c.operator ?? 'eq';
    const opLabel = OPERATORS.find((o) => o.value === op)?.label ?? op;
    const val = (x: VariableValue | undefined) => (typeof x === 'string' ? `"${x}"` : String(x ?? ''));
    const value = c.value !== undefined ? c.value : c.equals;
    if (op === 'isEmpty' || op === 'notEmpty') return { text: `${vname} ${opLabel}`, bad: false };
    if (op === 'between') return { text: `${vname} between ${val(c.value)} and ${val(c.value2)}`, bad: false };
    if (c.compareVariableId) {
      const other = variables.find((x) => x.id === c.compareVariableId);
      return other ? { text: `${vname} ${opLabel} ${variableLabel(project, other)}`, bad: false } : { text: `${vname} ${opLabel} a deleted variable`, bad: true };
    }
    return { text: `${vname} ${opLabel} ${val(value)}`, bad: false };
  };

  // ---- trays --------------------------------------------------------------------

  const setAction = (tid: string, i: number, patch: Record<string, unknown>, history = true) =>
    edit(tid, (t) => { Object.assign(t.actions[i], patch); }, history);

  // A picker is either a list of options (single or multi) or a small form.
  const renderTray = (t: Trigger, o: Open): ReactNode => {
    const close = () => setOpen(null);
    const list = (title: string, options: TrayOption[], opts?: { keepOpen?: boolean; note?: string }) => (
      <Tray title={title} onClose={close}>
        {options.length === 0 && <p className="tp-tray-note">{opts?.note ?? 'Nothing to choose from yet.'}</p>}
        {options.map((op, idx) => (
          <div key={idx}>
            {op.group && (idx === 0 || options[idx - 1].group !== op.group) && <div className="tp-tray-group">{op.group}</div>}
            <button
              type="button"
              className={`tp-opt${op.selected ? ' sel' : ''}${op.danger ? ' danger' : ''}`}
              onClick={() => { if (!opts?.keepOpen) close(); op.pick(); }}
            >
              {op.icon && <Lucide name={op.icon} size={14} className="tp-opt-icon" />}
              <span className="tp-opt-label">{op.label}</span>
              {op.selected && <Lucide name="check" size={14} className="tp-opt-check" />}
            </button>
          </div>
        ))}
      </Tray>
    );

    switch (o.field) {
      case 'subject': {
        const opts: TrayOption[] = [
          {
            label: 'This slide', icon: 'presentation', selected: EVENTS[t.event].scope === 'slide',
            pick: () => edit(t.id, (x) => {
              if (EVENTS[x.event].scope !== 'slide') { x.event = 'onSlideLoad'; x.sourceBlockId = undefined; }
            })
          },
          ...blocks.flatMap(({ block, layerName }) => [{
            label: `${blockLabel(block)} (${layerName})`, icon: blockIcon(block.type),
            selected: EVENTS[t.event].scope === 'block' && t.sourceBlockId === block.id && !t.hotspotId,
            pick: () => edit(t.id, (x) => {
              if (EVENTS[x.event].scope !== 'block') { x.event = 'onClick'; x.key = undefined; x.cueId = undefined; x.watchVariableId = undefined; }
              x.sourceBlockId = block.id;
              x.hotspotId = undefined;
            })
          },
          // A 3D model's hotspots are sources of their own (clicks only).
          ...(block.type === 'model3d' ? (block.props as Model3dProps).hotspots : []).map((h) => ({
            label: `Hotspot "${h.title}" on ${blockLabel(block)}`, icon: 'map-pin',
            selected: t.sourceBlockId === block.id && t.hotspotId === h.id,
            pick: () => edit(t.id, (x) => {
              x.event = 'onClick'; x.key = undefined; x.cueId = undefined; x.watchVariableId = undefined;
              x.sourceBlockId = block.id;
              x.hotspotId = h.id;
            })
          }))])
        ];
        return list('Choose source', opts);
      }
      case 'event': {
        const keys = EVENTS[t.event].scope === 'block' ? BLOCK_EVENTS : SLIDE_EVENTS;
        return list('Choose event', keys.map((k) => ({
          label: EVENTS[k].label, icon: EVENTS[k].icon, selected: t.event === k,
          pick: () => edit(t.id, (x) => {
            x.event = k;
            if (k !== 'onClick') x.hotspotId = undefined;
            if (k === 'onKeyPress') x.key = x.key ?? 'Enter'; else x.key = undefined;
            if (k !== 'onCuePoint') x.cueId = undefined;
            if (k === 'onCuePoint') x.cueId = x.cueId ?? slide.timeline?.cues?.[0]?.id;
            if (k !== 'onVariableChange') x.watchVariableId = undefined;
            if (k === 'onSwipe') x.swipeDir = x.swipeDir ?? 'left'; else x.swipeDir = undefined;
            if (k === 'onTimelineTime') x.time = x.time ?? 1; else x.time = undefined;
            if (k === 'onLayerShown') x.layerId = x.layerId ?? slide.layers[1]?.id; else x.layerId = undefined;
            if (k === 'onStateAll') { x.watchState = x.watchState ?? 'selected'; x.watchBlockIds = x.watchBlockIds ?? []; }
          })
        })));
      }
      case 'key': {
        const { key, mods } = splitKey(t.key ?? 'Enter');
        const other = key && !KEY_OPTIONS.some((k) => k.value === key) ? [{ value: key, label: keyComboLabel(key) }] : [];
        return (
          <>
            <div className="tp-mods" role="group" aria-label="Held together with">
              <span className="tp-form-and">Hold</span>
              {MODIFIERS.map((m) => (
                <label key={m} className="checkbox tiny">
                  <input type="checkbox" checked={mods.includes(m)}
                    onChange={(e) => edit(t.id, (x) => { x.key = joinKey(key, e.target.checked ? [...mods, m] : mods.filter((y) => y !== m)); }, false)} /> {m}
                </label>
              ))}
            </div>
            {browserKeeps(t.key ?? '') && <p className="tp-tray-note">Browsers keep {keyComboLabel(t.key ?? '')} for themselves, so a course never sees it. Pick another combination.</p>}
            {storylineKeeps(t.key ?? '') && <p className="tp-tray-note">Storyline opens its AI Assistant on {keyComboLabel(t.key ?? '')}, even while you preview a course there. If this course goes to Storyline, pick another combination.</p>}
            {list('Choose key', [...other, ...KEY_OPTIONS].map((k) => ({
              label: k.label, icon: 'keyboard', selected: key === k.value,
              pick: () => edit(t.id, (x) => { x.key = joinKey(k.value, mods); })
            })))}
          </>
        );
      }
      case 'swipe':
        return list('Swipe direction', SWIPE_DIRS.map((d) => ({
          label: d.label, icon: d.icon, selected: (t.swipeDir ?? 'left') === d.value,
          pick: () => edit(t.id, (x) => { x.swipeDir = d.value; })
        })));
      case 'time':
        return (
          <Tray title="Timeline time" onClose={close}>
            <div className="tp-form">
              <input className="input" type="number" min={0} step={0.1} aria-label="Seconds into the timeline" value={t.time ?? 0}
                onChange={(e) => edit(t.id, (x) => { x.time = Math.max(0, Number(e.target.value) || 0); }, false)} />
              <span className="tp-form-and">seconds</span>
            </div>
            {!slide.timeline && <p className="tp-tray-note">This slide has no timeline yet, so this trigger never fires.</p>}
          </Tray>
        );
      case 'cue': {
        const cues = slide.timeline?.cues ?? [];
        return list('Choose cue', cues.map((c) => ({
          label: `${c.name} (${c.time.toFixed(1)}s)`, icon: 'flag', selected: t.cueId === c.id,
          pick: () => edit(t.id, (x) => { x.cueId = c.id; })
        })), { note: 'Add a cue on the timeline ruler first (right-click the ruler).' });
      }
      case 'dropTarget':
        return list(t.event === 'onIntersect' || t.event === 'onIntersectEnd' ? 'Other object' : 'Drop target', blocks.filter(({ block }) => block.id !== t.sourceBlockId).map(({ block, layerName }) => ({
          label: `${blockLabel(block)} (${layerName})`, icon: blockIcon(block.type), selected: t.targetBlockId === block.id,
          pick: () => edit(t.id, (x) => { x.targetBlockId = block.id; })
        })));
      case 'watchLayer':
        return list('Which layer', slide.layers.slice(1).map((l) => ({
          label: l.name, icon: 'layers', selected: t.layerId === l.id, pick: () => edit(t.id, (x) => { x.layerId = l.id; })
        })), { note: 'Add a layer in the Layers panel first.' });
      case 'watchVar':
        return list('Watch variable', [
          { label: 'Any variable', icon: 'variable', selected: !t.watchVariableId, pick: () => edit(t.id, (x) => { x.watchVariableId = undefined; }) },
          ...variables.map((v) => ({
            label: variableLabel(project, v), icon: 'variable', selected: t.watchVariableId === v.id,
            pick: () => edit(t.id, (x) => { x.watchVariableId = v.id; })
          }))
        ]);
      case 'watchBlocks':
        return list('Blocks to watch', blocks.map(({ block, layerName }) => ({
          label: `${blockLabel(block)} (${layerName})`, icon: blockIcon(block.type),
          selected: t.watchBlockIds?.includes(block.id),
          pick: () => edit(t.id, (x) => {
            const set = new Set(x.watchBlockIds ?? []);
            if (set.has(block.id)) set.delete(block.id); else set.add(block.id);
            x.watchBlockIds = [...set];
          })
        })), { keepOpen: true });
      case 'watchMode':
        return list('Which of the blocks', ([[undefined, 'all of them are in the state'], ['any', 'any of them changes to it'], ['none', 'none of them is in it']] as const).map(([m, label]) => ({
          label, selected: t.watchMode === m, pick: () => edit(t.id, (x) => { x.watchMode = m; })
        })));
      case 'watchState':
        return list('When they reach state', (['selected', 'visited', 'disabled', 'hidden', 'normal'] as BlockState[]).map((s) => ({
          label: s, selected: (t.watchState ?? 'selected') === s, pick: () => edit(t.id, (x) => { x.watchState = s; })
        })));
      case 'cond': {
        const ci = o.i ?? 0;
        const c = t.conditions[ci];
        if (!c) return null;
        // The score behaves like a number variable in this form.
        const bi = c.builtIn ? builtInDef(c.builtIn) : undefined;
        const variable = bi ? ({ id: '', name: bi.name, type: bi.type, defaultValue: bi.type === 'number' ? 0 : bi.type === 'boolean' ? false : '' } as Variable)
          : c.score ? ({ id: '', name: 'Quiz score', type: 'number', defaultValue: 0 } as Variable) : variables.find((v) => v.id === c.variableId);
        const subject = c.builtIn ? `bi:${c.builtIn}` : c.score ? `score:${c.quizId ?? ''}` : c.blockId ? `blk:${c.blockId}` : `var:${c.variableId}`;
        return (
          <Tray title="Edit condition" onClose={close}>
            <div className="tp-form">
              <SelectInput
                ariaLabel="What to test"
                value={subject}
                options={[
                  ...(c.variableId || c.blockId || c.score || c.builtIn ? [] : [{ value: 'var:', label: 'Choose…' }]),
                  { value: 'score:', label: project.quizzes?.length ? 'Course score (percent)' : 'Quiz score (percent)' },
                  ...(project.quizzes ?? []).map((qz) => ({ value: `score:${qz.id}`, label: `${qz.name} score (percent)` })),
                  ...variables.map((v) => ({ value: `var:${v.id}`, label: variableLabel(project, v) })),
                  ...BUILT_INS.map((b) => ({ value: `bi:${b.name}`, label: `${b.name}: ${b.label}` })),
                  ...blocks.map(({ block, layerName }) => ({ value: `blk:${block.id}`, label: `state of ${blockLabel(block)} (${layerName})` }))
                ]}
                onChange={(raw) => edit(t.id, (x) => {
                  const cc = x.conditions[ci];
                  cc.score = undefined;
                  delete cc.quizId;
                  delete cc.builtIn;
                  if (raw.startsWith('bi:')) {
                    const def = builtInDef(raw.slice(3));
                    cc.builtIn = raw.slice(3); cc.variableId = ''; cc.blockId = undefined; cc.blockState = undefined;
                    cc.operator = def?.type === 'number' ? 'gte' : 'eq';
                    cc.value = def?.type === 'number' ? 0 : def?.type === 'boolean' ? true : ''; cc.value2 = undefined; delete cc.equals;
                  } else if (raw.startsWith('score:')) {
                    cc.score = true; if (raw.length > 6) cc.quizId = raw.slice(6); cc.variableId = ''; cc.blockId = undefined; cc.blockState = undefined;
                    cc.operator = 'gte'; cc.value = 80; cc.value2 = undefined; delete cc.equals;
                  } else if (raw.startsWith('blk:')) {
                    cc.blockId = raw.slice(4); cc.blockState = cc.blockState ?? 'visited'; cc.variableId = '';
                    cc.operator = cc.operator === 'ne' ? 'ne' : 'eq'; cc.value = undefined; cc.value2 = undefined; delete cc.equals;
                  } else {
                    const nv = variables.find((v) => v.id === raw.slice(4));
                    cc.variableId = raw.slice(4); cc.blockId = undefined; cc.blockState = undefined;
                    cc.value = defaultValueFor(nv); delete cc.equals;
                  }
                })}
              />
              {c.blockId ? (
                <div className="tp-form-row">
                  <SelectInput
                    value={c.operator === 'ne' ? 'ne' : 'eq'}
                    options={[{ value: 'eq', label: 'is' }, { value: 'ne', label: 'is not' }]}
                    onChange={(v) => edit(t.id, (x) => { x.conditions[ci].operator = v as ConditionOperator; })}
                  />
                  <SelectInput
                    value={c.blockState ?? 'visited'}
                    options={(['visited', 'selected', 'normal', 'disabled', 'hidden'] as const).map((s) => ({ value: s, label: s }))}
                    onChange={(v) => edit(t.id, (x) => { x.conditions[ci].blockState = v as BlockState; })}
                  />
                </div>
              ) : (
                <>
                  <SelectInput
                    ariaLabel="Comparison"
                    value={c.operator ?? 'eq'}
                    options={OPERATORS.filter((op) => op.types.includes(variable?.type ?? 'string')).map((op) => ({ value: op.value, label: op.label }))}
                    onChange={(v) => edit(t.id, (x) => { x.conditions[ci].operator = v as ConditionOperator; if (v === 'between' || v === 'isEmpty' || v === 'notEmpty') delete x.conditions[ci].compareVariableId; })}
                  />
                  {variable && c.operator !== 'isEmpty' && c.operator !== 'notEmpty' && c.operator !== 'between' && (
                    <SelectInput
                      ariaLabel="Compare with"
                      value={c.compareVariableId ?? ''}
                      options={[{ value: '', label: 'a value' }, ...variables.filter((x) => x.id !== variable.id && x.type === variable.type).map((x) => ({ value: x.id, label: `the variable ${variableLabel(project, x)}` }))]}
                      onChange={(v) => edit(t.id, (x) => { if (v) x.conditions[ci].compareVariableId = v; else delete x.conditions[ci].compareVariableId; })}
                    />
                  )}
                  {c.operator !== 'isEmpty' && c.operator !== 'notEmpty' && !(c.compareVariableId && c.operator !== 'between') && (
                    <div className="tp-form-row">
                      <ValueInput
                        variable={variable}
                        value={(c.value !== undefined ? c.value : c.equals) ?? ''}
                        onChange={(v) => edit(t.id, (x) => { x.conditions[ci].value = v; delete x.conditions[ci].equals; }, false)}
                      />
                      {c.operator === 'between' && (
                        <>
                          <span className="tp-form-and">and</span>
                          <ValueInput
                            variable={variable}
                            label="Upper value"
                            value={c.value2 ?? ''}
                            onChange={(v) => edit(t.id, (x) => { x.conditions[ci].value2 = v; }, false)}
                          />
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
              <button type="button" className="tp-opt danger" onClick={() => { edit(t.id, (x) => { x.conditions.splice(ci, 1); }); close(); }}>
                <Lucide name="x" size={14} className="tp-opt-icon" /><span className="tp-opt-label">Remove condition</span>
              </button>
            </div>
          </Tray>
        );
      }
      case 'actType':
      case 'addAct': {
        const idx = o.field === 'addAct' ? t.actions.length : (o.i ?? 0);
        const current = o.field === 'actType' ? t.actions[idx]?.type : undefined;
        return list(o.field === 'addAct' ? 'Add action' : 'Choose action', ACTION_ORDER.map((k) => ({
          label: cap(ACTIONS[k].verb), icon: ACTIONS[k].icon, group: ACTIONS[k].group, selected: current === k,
          pick: () => {
            edit(t.id, (x) => { x.actions[idx] = newAction(k); });
            const first = ACTIONS[k].params.filter((p) => p !== 'quiz' || project.quizzes?.length)[0];
            setOpen(first ? { tid: t.id, field: `ap:${first}`, i: idx } : null);
          }
        })));
      }
      default:
        break;
    }

    if (o.field.startsWith('ap:')) {
      const p = o.field.slice(3) as Param;
      const ai = o.i ?? 0;
      const a = t.actions[ai];
      if (!a) return null;
      const anyA = a as unknown as Record<string, unknown>;
      switch (p) {
        case 'block': case 'audio': {
          const from = p === 'audio' && audioBlocks.length ? audioBlocks : blocks;
          return list(p === 'audio' ? 'Choose audio' : 'Choose block', blockOptions(t, from).map((b) => ({
            label: b.label, icon: b.icon, selected: anyA.blockId === b.value, pick: () => setAction(t.id, ai, { blockId: b.value })
          })));
        }
        case 'layer':
          return list('Choose layer', slide.layers.map((l) => ({
            label: l.name, icon: 'layers', selected: anyA.layerId === l.id, pick: () => setAction(t.id, ai, { layerId: l.id })
          })));
        case 'slide':
          return list('Choose slide', realSlides(project).map((s, i) => ({
            label: `${i + 1}. ${s.name}`, icon: 'presentation', selected: anyA.slideId === s.id, pick: () => setAction(t.id, ai, { slideId: s.id })
          })));
        case 'scene':
          return list('Choose scene', (project.scenes ?? []).map((sc) => ({
            label: sc.name, icon: 'library', selected: anyA.sceneId === sc.id, pick: () => setAction(t.id, ai, { sceneId: sc.id })
          })), { note: 'No scenes yet. In the Slides panel, choose New scene to start one.' });
        case 'quiz':
          return list('Choose quiz', [
            { label: 'Every question in the course', icon: 'list-checks', selected: !anyA.quizId, pick: () => edit(t.id, (x) => { delete (x.actions[ai] as { quizId?: string }).quizId; }) },
            ...(project.quizzes ?? []).map((qz) => ({ label: qz.name, icon: 'timer', selected: anyA.quizId === qz.id, pick: () => setAction(t.id, ai, { quizId: qz.id }) }))
          ], { note: 'Set up quizzes in Course settings, Quizzes.' });
        case 'lightbox':
          return list('Choose lightbox', project.slides.filter((s) => s.lightbox).map((s) => ({
            label: s.name, icon: 'maximize', selected: anyA.slideId === s.id, pick: () => setAction(t.id, ai, { slideId: s.id })
          })), { note: 'No lightbox slides yet. On the Slide tab, tick "Use as lightbox" for a slide.' });
        case 'variable':
          return list('Choose variable', variables.map((v) => ({
            label: variableLabel(project, v), icon: 'variable', selected: anyA.variableId === v.id,
            pick: () => edit(t.id, (x) => {
              const act = x.actions[ai] as unknown as Record<string, unknown>;
              act.variableId = v.id;
              if (act.type === 'setVariable') act.value = defaultValueFor(v);
              if (act.type === 'mathVariable' && !mathOpsFor(v.type).some((o) => o.value === act.op)) {
                const op = mathOpsFor(v.type)[0].value;
                act.op = op;
                if (op === 'copy') act.fromVariableId = variables.find((o) => o.id !== v.id)?.id ?? '';
              }
            })
          })), { note: 'No variables yet. Create one in the Variables tab.' });
        case 'state': {
          // The target's own states (imported from Storyline) come after the built-in ones.
          const target = blocks.find(({ block }) => block.id === (anyA.blockId === SELF_TARGET ? t.sourceBlockId : anyA.blockId))?.block;
          const custom = Object.keys(target?.customStates ?? {}).map((n) => `custom:${n}` as BlockState);
          return list('Set state to', [...STATES, ...custom].map((s) => ({ label: s.startsWith('custom:') ? s.slice(7) : s, selected: anyA.state === s, pick: () => setAction(t.id, ai, { state: s }) })));
        }
        case 'button':
          return list('Player button', (['next', 'back', 'submit'] as const).map((b) => ({ label: b, selected: anyA.button === b, pick: () => setAction(t.id, ai, { button: b }) })));
        case 'enabled':
          return list('Set to', [
            { label: 'enabled', selected: anyA.enabled === true, pick: () => setAction(t.id, ai, { enabled: true }) },
            { label: 'disabled', selected: anyA.enabled === false, pick: () => setAction(t.id, ai, { enabled: false }) }
          ]);
        case 'model':
          return list('Choose 3D model', modelBlocks.map(({ block, layerName }) => ({
            label: `${blockLabel(block)} (${layerName})`, icon: 'box', selected: anyA.blockId === block.id,
            pick: () => setAction(t.id, ai, { blockId: block.id, viewId: undefined })
          })), { note: 'No 3D models on this slide yet. Insert one from the Media group.' });
        case 'musicOp':
          return list('Background audio', (['play', 'pause', 'stop'] as const).map((op) => ({ label: op, selected: anyA.op === op, pick: () => setAction(t.id, ai, { op }) })),
            project.backgroundAudio?.tracks.length ? {} : { note: 'No tracks yet. Add them in Course settings, Background audio.' });
        case 'modelOp':
          return list('What it does', MODEL_OPS.map((m) => ({
            label: m.label, selected: anyA.op === m.op,
            pick: () => setAction(t.id, ai, m.op === 'rotate' ? { op: m.op, degrees: Number(anyA.degrees ?? 90) || 90 } : { op: m.op })
          })));
        case 'modelView': {
          const b = blockById(anyA.blockId as string);
          const views = (b?.props as Model3dProps | undefined)?.views ?? [];
          return list('Camera view', [
            { label: 'Start view', selected: !anyA.viewId, pick: () => setAction(t.id, ai, { viewId: undefined }) },
            ...views.map((v) => ({ label: v.name, selected: anyA.viewId === v.id, pick: () => setAction(t.id, ai, { viewId: v.id }) }))
          ], { note: '' });
        }
        case 'degrees':
          return (
            <Tray title="Turn by (degrees, negative turns left)" onClose={close}>
              <div className="tp-form">
                <input className="input" type="number" step={15} value={Number(anyA.degrees ?? 90)} onChange={(e) => setAction(t.id, ai, { degrees: Number(e.target.value) || 0 }, false)} />
                <p className="tp-tray-note">Save more camera views from the model's Format panel.</p>
              </div>
            </Tray>
          );
        case 'emphasis':
          return list('Emphasis', EMPHASES.map((e) => ({ label: e, selected: anyA.emphasis === e, pick: () => setAction(t.id, ai, { emphasis: e }) })));
        case 'value': {
          const v = variables.find((x) => x.id === anyA.variableId);
          return (
            <Tray title="New value" onClose={close}>
              <div className="tp-form">
                <ValueInput variable={v} value={anyA.value as VariableValue} onChange={(val) => setAction(t.id, ai, { value: val }, v?.type === 'boolean')} />
              </div>
            </Tray>
          );
        }
        case 'delta':
          return (
            <Tray title="Adjust by" onClose={close}>
              <div className="tp-form">
                <input className="input" type="number" value={Number(anyA.delta)} onChange={(e) => setAction(t.id, ai, { delta: Number(e.target.value) || 0 }, false)} />
              </div>
            </Tray>
          );
        case 'score':
          return (
            <Tray title="Score (0-100)" onClose={close}>
              <div className="tp-form">
                <input className="input" type="number" min={0} max={100} value={Number(anyA.score)} onChange={(e) => setAction(t.id, ai, { score: Number(e.target.value) || 0 }, false)} />
              </div>
            </Tray>
          );
        case 'seconds':
          return (
            <Tray title="Jump to (seconds)" onClose={close}>
              <div className="tp-form">
                <input className="input" type="number" step={0.1} min={0} value={Number(anyA.seconds)} onChange={(e) => setAction(t.id, ai, { seconds: Number(e.target.value) || 0 }, false)} />
              </div>
            </Tray>
          );
        case 'math': {
          const m = a as Extract<Action, { type: 'mathVariable' }>;
          const others = variables.filter((v) => v.id !== m.variableId);
          const target = variables.find((v) => v.id === m.variableId);
          const ops = target ? mathOpsFor(target.type) : MATH_OPS;
          return (
            <Tray title="Change it how" onClose={close}>
              <div className="tp-form">
                <select className="input" aria-label="Operation" value={m.op} onChange={(e) => {
                  const op = e.target.value as VariableMathOp;
                  setAction(t.id, ai, op === 'random' ? { op, value: 1, max: 10, fromVariableId: undefined } : op === 'copy' ? { op, fromVariableId: others[0]?.id ?? '' } : op === 'toggle' ? { op, fromVariableId: undefined } : { op, fromVariableId: m.op === 'copy' ? undefined : m.fromVariableId });
                }}>
                  {ops.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                {(m.op === 'add' || m.op === 'subtract' || m.op === 'multiply' || m.op === 'divide' || m.op === 'modulus') && (
                  <>
                    <select className="input" aria-label="By what" value={m.fromVariableId ?? ''} onChange={(e) => setAction(t.id, ai, { fromVariableId: e.target.value || undefined })}>
                      <option value="">a number</option>
                      {others.filter((v) => v.type === 'number').map((v) => <option key={v.id} value={v.id}>{variableLabel(project, v)}</option>)}
                    </select>
                    {!m.fromVariableId && <input className="input" type="number" aria-label="By" value={Number(m.value ?? 0)} onChange={(e) => setAction(t.id, ai, { value: Number(e.target.value) || 0 }, false)} />}
                  </>
                )}
                {m.op === 'random' && (
                  <>
                    <input className="input" type="number" aria-label="From" value={Number(m.value ?? 0)} onChange={(e) => setAction(t.id, ai, { value: Number(e.target.value) || 0 }, false)} />
                    <span className="tp-form-and">to</span>
                    <input className="input" type="number" aria-label="To" value={Number(m.max ?? 0)} onChange={(e) => setAction(t.id, ai, { max: Number(e.target.value) || 0 }, false)} />
                  </>
                )}
                {m.op === 'copy' && (
                  <select className="input" aria-label="Copy from" value={m.fromVariableId ?? ''} onChange={(e) => setAction(t.id, ai, { fromVariableId: e.target.value })}>
                    <option value="" disabled>Choose a variable</option>
                    {others.map((v) => <option key={v.id} value={v.id}>{variableLabel(project, v)}</option>)}
                  </select>
                )}
              </div>
            </Tray>
          );
        }
        case 'url':
          return (
            <Tray title="URL to open" onClose={close}>
              <div className="tp-form">
                <input className="input" value={String(anyA.url ?? '')} placeholder="https://example.com" onChange={(e) => setAction(t.id, ai, { url: e.target.value }, false)} />
              </div>
            </Tray>
          );
        case 'resource': {
          const files = project.resources ?? [];
          const addFile = (file: File) => {
            const reader = new FileReader();
            reader.onload = () => {
              const id = uid('res');
              mutate((p) => { p.resources = [...(p.resources ?? []), { id, title: file.name, url: String(reader.result) }]; });
              setAction(t.id, ai, { resourceId: id });
            };
            reader.readAsDataURL(file);
          };
          return (
            <Tray title="File to open" onClose={close}>
              <div className="tp-form">
                <select className="input" aria-label="File to open" value={String(anyA.resourceId ?? '')} onChange={(e) => setAction(t.id, ai, { resourceId: e.target.value })}>
                  <option value="" disabled>{files.length ? 'Choose a file' : 'No files yet'}</option>
                  {files.map((r) => <option key={r.id} value={r.id}>{r.title}{r.url ? '' : ' (no file)'}</option>)}
                </select>
                <label className="btn btn-sm">
                  <Lucide name="upload" size={14} /> Add a file
                  <input type="file" hidden aria-label="Add a file to open" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addFile(f); }} />
                </label>
                <p className="tp-tray-note">The file is packed into the course and listed under Course settings, Resources. PDFs and pictures open in a new tab; other files download.</p>
              </div>
            </Tray>
          );
        }
        case 'email':
          return (
            <Tray title="Email" onClose={close}>
              <div className="tp-form">
                <input className="input" type="email" aria-label="Email to" value={String(anyA.to ?? '')} placeholder="help@example.com" onChange={(e) => setAction(t.id, ai, { to: e.target.value }, false)} />
                <input className="input" aria-label="Email subject" value={String(anyA.subject ?? '')} placeholder="Subject (optional)" onChange={(e) => setAction(t.id, ai, { subject: e.target.value || undefined }, false)} />
                <textarea className="input textarea" rows={3} aria-label="Email message" value={String(anyA.body ?? '')} placeholder="Message (optional)" onChange={(e) => setAction(t.id, ai, { body: e.target.value || undefined }, false)} />
                <p className="tp-tray-note">Opens the learner's own mail app with this message ready to send. Nothing is sent for them.</p>
              </div>
            </Tray>
          );
        case 'code':
          return (
            <Tray title="JavaScript" onClose={close}>
              <div className="tp-form">
                <textarea
                  className="input textarea tp-code"
                  rows={7}
                  spellCheck={false}
                  value={String(anyA.code ?? '')}
                  placeholder={'forge.setVariable("score", 10);'}
                  onChange={(e) => setAction(t.id, ai, { code: e.target.value }, false)}
                />
                <p className="tp-tray-note">
                  Runs in the published course and in Preview, not on the editor canvas. Available:
                  forge.setVariable, getVariable, goToSlide, nextSlide, prevSlide, complete, and gsap.
                  Storyline's JavaScript API works too: getVar, setVar, object('name') with x, y,
                  rotation, opacity, state and click(), showLayer, jumpToSlide, update and the rest.
                  Errors go to the browser console and never stop the course.
                </p>
              </div>
            </Tray>
          );
      }
    }
    return null;
  };

  // ---- render --------------------------------------------------------------------

  const isOpen = (tid: string, field: string, i?: number) => !!open && open.tid === tid && open.field === field && open.i === i;
  const errCount = issuesByTrigger.size;

  // One trigger card. `ti` is its place in the slide's run order.
  const renderCard = (t: Trigger) => {
    const ti = slide.triggers.indexOf(t);
      const ex = expanded === t.id;
      const subj = subjectName(t);
      const ev = EVENTS[t.event];
      const myIssues = issuesByTrigger.get(t.id) ?? [];
      const err = myIssues.length > 0;
      const enabled = t.enabled !== false;
      const a0 = t.actions[0];
      const extra = t.actions.length > 1 ? `  +${t.actions.length - 1}` : '';
      return (
        <div key={t.id} className={`tp-card${err ? ' err' : ''}${ex ? ' open' : ''}`}>
          <button type="button" className="tp-summary" aria-expanded={ex} title={describeTrigger(t, slide, project)} onClick={() => { setExpanded(ex ? null : t.id); setOpen(null); }}>
            <Lucide name={err ? 'triangle-alert' : ev.icon} size={15} className={`tp-sum-icon${err ? ' err' : enabled ? ' on' : ''}`} />
            {grouped ? (
              <span className={`tp-sum-text tp-tree${enabled ? '' : ' off'}`}>
                <span className="tp-tree-when">When {t.sourceBlockId ? ev.short : t.event === 'onSlideLoad' ? 'the slide loads' : ev.label}</span>
                {t.actions.length ? t.actions.map((a, ai) => (
                  <span key={ai} className="tp-tree-act">{ACTIONS[a.type].verb}{ACTIONS[a.type].params[0] ? ` ${paramText(t, a, ACTIONS[a.type].params[0]).text}` : ''}</span>
                )) : <span className="tp-tree-act">no actions yet</span>}
              </span>
            ) : (
              <span className={`tp-sum-text${enabled ? '' : ' off'}`}>
                <strong>{subj.name}</strong> {ev.short} → {actionSummary(t, a0)}{extra}
              </span>
            )}
            {t.conditions.length > 0 && <span className="tp-tag" title="Has conditions">IF</span>}
            {!enabled && <span className="tp-tag solid">OFF</span>}
            <Lucide name={ex ? 'chevron-up' : 'chevron-down'} size={14} className="tp-sum-chev" />
          </button>
          {err && !ex && <div className="tp-err-line">{myIssues[0].message}{myIssues.length > 1 ? ` (+${myIssues.length - 1} more)` : ''}</div>}

          {ex && (
            <div className="tp-body">
              <p className={`tp-sentence${err ? ' err' : ''}`} aria-live="polite">
                {describeTrigger(t, slide, project)}
                {err && <span className="tp-sentence-why">{myIssues.map((x) => x.message).join(' ')}</span>}
              </p>
              <div className="tp-row">
                <span className="tp-word">WHEN</span>
                <div className="tp-chips">
                  <Chip icon={subj.icon} strong error={subj.bad} active={isOpen(t.id, 'subject')} onClick={() => toggleOpen(t.id, 'subject')}>{subj.name}</Chip>
                  <Chip chevron active={isOpen(t.id, 'event')} onClick={() => toggleOpen(t.id, 'event')}>{ev.label}</Chip>
                  {t.event === 'onKeyPress' && (
                    <Chip icon="keyboard" chevron active={isOpen(t.id, 'key')} onClick={() => toggleOpen(t.id, 'key')}>
                      {keyComboLabel(t.key ?? 'Enter')}
                    </Chip>
                  )}
                  {t.event === 'onSwipe' && (
                    <Chip icon="hand" chevron active={isOpen(t.id, 'swipe')} onClick={() => toggleOpen(t.id, 'swipe')}>
                      {SWIPE_DIRS.find((d) => d.value === (t.swipeDir ?? 'left'))?.label}
                    </Chip>
                  )}
                  {t.event === 'onTimelineTime' && (
                    <Chip icon="timer" chevron active={isOpen(t.id, 'time')} onClick={() => toggleOpen(t.id, 'time')}>
                      {`at ${(t.time ?? 0).toFixed(1)}s`}
                    </Chip>
                  )}
                  {t.event === 'onCuePoint' && (() => {
                    const c = slide.timeline?.cues?.find((x) => x.id === t.cueId);
                    return (
                      <Chip icon="flag" chevron error={!c} active={isOpen(t.id, 'cue')} onClick={() => toggleOpen(t.id, 'cue')}>
                        {c ? `${c.name} (${c.time.toFixed(1)}s)` : 'choose cue…'}
                      </Chip>
                    );
                  })()}
                  {(t.event === 'onDragOver' || t.event === 'onDropOn' || t.event === 'onIntersect' || t.event === 'onIntersectEnd') && (() => {
                    const tb = t.targetBlockId ? blockById(t.targetBlockId) : null;
                    const meet = t.event === 'onIntersect' || t.event === 'onIntersectEnd';
                    return (
                      <Chip icon={meet ? 'copy' : 'move'} chevron error={!tb} active={isOpen(t.id, 'dropTarget')} onClick={() => toggleOpen(t.id, 'dropTarget')}>
                        {tb ? blockLabel(tb) : t.targetBlockId ? 'deleted block' : meet ? 'choose object…' : 'choose target…'}
                      </Chip>
                    );
                  })()}
                  {t.event === 'onLayerShown' && (() => {
                    const l = slide.layers.find((x) => x.id === t.layerId);
                    return (
                      <Chip icon="layers" chevron error={!l} active={isOpen(t.id, 'watchLayer')} onClick={() => toggleOpen(t.id, 'watchLayer')}>
                        {l ? l.name : 'choose layer…'}
                      </Chip>
                    );
                  })()}
                  {t.event === 'onVariableChange' && (
                    <Chip icon="variable" chevron active={isOpen(t.id, 'watchVar')} onClick={() => toggleOpen(t.id, 'watchVar')}>
                      {(() => { const wv = variables.find((v) => v.id === t.watchVariableId); return wv ? variableLabel(project, wv) : 'any variable'; })()}
                    </Chip>
                  )}
                  {t.event === 'onStateAll' && (
                    <>
                      <Chip icon="list-checks" chevron error={!(t.watchBlockIds?.length)} active={isOpen(t.id, 'watchBlocks')} onClick={() => toggleOpen(t.id, 'watchBlocks')}>
                        {t.watchBlockIds?.length ? `${t.watchBlockIds.length} block${t.watchBlockIds.length === 1 ? '' : 's'}` : 'choose blocks…'}
                      </Chip>
                      <Chip chevron active={isOpen(t.id, 'watchMode')} onClick={() => toggleOpen(t.id, 'watchMode')}>{t.watchMode === 'any' ? 'any of them' : t.watchMode === 'none' ? 'none of them' : 'all of them'}</Chip>
                      <Chip chevron active={isOpen(t.id, 'watchState')} onClick={() => toggleOpen(t.id, 'watchState')}>→ {t.watchState ?? 'selected'}</Chip>
                    </>
                  )}
                </div>
              </div>

              <div className="tp-row">
                <span className="tp-word">IF</span>
                <div className="tp-chips center">
                  {t.conditions.map((c, ci) => {
                    const lab = condLabel(c);
                    return (
                      <span key={ci} className="tp-cond">
                        {ci > 0 && (
                          <button
                            type="button"
                            className="tp-joiner"
                            title="Switch between all conditions (AND) and any condition (OR)"
                            onClick={() => edit(t.id, (x) => { x.conditionLogic = x.conditionLogic === 'or' ? undefined : 'or'; })}
                          >{t.conditionLogic === 'or' ? 'OR' : 'AND'}</button>
                        )}
                        <Chip icon="split" error={lab.bad} active={isOpen(t.id, 'cond', ci)} onClick={() => toggleOpen(t.id, 'cond', ci)}>{lab.text}</Chip>
                      </span>
                    );
                  })}
                  <Chip
                    icon="plus" dashed
                    onClick={() => {
                      if (variables.length === 0 && blocks.length === 0) return;
                      const ci = t.conditions.length;
                      edit(t.id, (x) => {
                        const v = variables[0];
                        if (v) x.conditions.push({ variableId: v.id, operator: 'eq', value: defaultValueFor(v) });
                        else x.conditions.push({ variableId: '', blockId: blocks[0].block.id, blockState: 'visited', operator: 'eq' });
                      });
                      setOpen({ tid: t.id, field: 'cond', i: ci });
                    }}
                    title={variables.length === 0 && blocks.length === 0 ? 'Add a block or a variable first' : undefined}
                  >{t.conditions.length ? 'Condition' : 'Add condition (optional)'}</Chip>
                </div>
              </div>

              {t.actions.map((a, ai) => {
                const def = ACTIONS[a.type];
                const issue = myIssues.find((x) => x.part === 'action' && x.index === ai && x.missing === 'deleted');
                return (
                  <div key={ai} className="tp-row action">
                    <span className="tp-word">{ai ? 'AND' : 'THEN'}</span>
                    <div className="tp-chips">
                      <Chip icon={def.icon} strong active={isOpen(t.id, 'actType', ai)} onClick={() => toggleOpen(t.id, 'actType', ai)}>{def.verb}</Chip>
                      {paramsFor(a).filter((p) => p !== 'quiz' || project.quizzes?.length || (a as { quizId?: string }).quizId).map((p) => {
                        const pt = paramText(t, a, p);
                        return (
                          <Chip
                            key={p}
                            chevron={p !== 'code'}
                            dashed={pt.empty}
                            error={pt.deleted}
                            icon={pt.deleted ? 'triangle-alert' : undefined}
                            active={isOpen(t.id, `ap:${p}`, ai)}
                            onClick={() => toggleOpen(t.id, `ap:${p}`, ai)}
                          >
                            {pt.deleted ? <s>{pt.text}</s> : pt.text}
                          </Chip>
                        );
                      })}
                    </div>
                    <button type="button" className="tp-x" aria-label="Remove action" title="Remove action" onClick={() => { edit(t.id, (x) => { x.actions.splice(ai, 1); }); setOpen(null); }}>
                      <Lucide name="x" size={14} />
                    </button>
                    {issue && <div className="tp-row-err">{issue.message}</div>}
                  </div>
                );
              })}
              <div className="tp-row">
                <span className="tp-word">{t.actions.length ? '' : 'THEN'}</span>
                <div className="tp-chips">
                  <Chip icon="plus" dashed active={isOpen(t.id, 'addAct')} onClick={() => toggleOpen(t.id, 'addAct')}>Add action</Chip>
                </div>
              </div>

              {open && open.tid === t.id && renderTray(t, open)}

              <div className="tp-foot">
                <button type="button" className="tp-switch" role="switch" aria-checked={enabled} onClick={() => edit(t.id, (x) => { x.enabled = enabled ? false : undefined; })}>
                  <span className={`tp-switch-track${enabled ? ' on' : ''}`}><span className="tp-switch-knob" /></span>
                  {enabled ? 'Enabled' : 'Disabled'}
                </button>
                <span className="tp-foot-gap" />
                <button type="button" className="tp-icon-btn" aria-label="Move up (triggers run top to bottom)" title={canReorder ? 'Move up. Triggers run top to bottom.' : 'Show the whole slide, not grouped, to change the order.'} disabled={!canReorder || ti === 0} onClick={() => move(t.id, -1)}><Lucide name="chevron-up" size={14} /></button>
                <button type="button" className="tp-icon-btn" aria-label="Move down (triggers run top to bottom)" title={canReorder ? 'Move down. Triggers run top to bottom.' : 'Show the whole slide, not grouped, to change the order.'} disabled={!canReorder || ti === slide.triggers.length - 1} onClick={() => move(t.id, 1)}><Lucide name="chevron-down" size={14} /></button>
                <button type="button" className="tp-icon-btn" aria-label="Duplicate trigger" title="Duplicate" onClick={() => duplicate(t.id)}><Lucide name="copy" size={14} /></button>
                <button type="button" className="tp-icon-btn danger" aria-label="Delete trigger" title="Delete" onClick={() => remove(t.id)}><Lucide name="trash-2" size={14} /></button>
              </div>
            </div>
          )}
        </div>
      );
  };

  // Triggers that act on a block (show, hide, state, audio...), test it in a
  // condition or watch its state.
  // Showing or hiding the layer the block sits on counts too (Codex, #17).
  const layerOf = (id: string) => slide.layers.find((l) => walkBlocks(l.blocks).some((b) => b.id === id))?.id;
  const touches = (t: Trigger, id: string) =>
    t.actions.some((a) => 'blockId' in a && (a.blockId === id || (a.blockId === SELF_TARGET && t.sourceBlockId === id))) ||
    t.actions.some((a) => (a.type === 'showLayer' || a.type === 'hideLayer') && a.layerId === layerOf(id)) ||
    t.conditions.some((c) => c.blockId === id) ||
    (t.watchBlockIds ?? []).includes(id);

  const visible = objectMode && selBlock
    ? slide.triggers.filter((t) => t.sourceBlockId === selBlock.id || touches(t, selBlock.id))
    : slide.triggers;

  type Group = { key: string; title: string; icon: string; items: Trigger[] };
  const groups: Group[] = [];
  if (objectMode && selBlock) {
    groups.push({ key: 'own', title: `On ${blockLabel(selBlock, 40)}`, icon: blockIcon(selBlock.type), items: visible.filter((t) => t.sourceBlockId === selBlock.id) });
    groups.push({ key: 'acts', title: 'Acting on it from elsewhere', icon: 'arrow-up-right', items: visible.filter((t) => t.sourceBlockId !== selBlock.id) });
  } else {
    for (const { block } of blocks) {
      const items = visible.filter((t) => t.sourceBlockId === block.id);
      if (items.length) groups.push({ key: block.id, title: blockLabel(block, 40), icon: blockIcon(block.type), items });
    }
    const orphan = visible.filter((t) => t.sourceBlockId && !blocks.some(({ block }) => block.id === t.sourceBlockId));
    if (orphan.length) groups.push({ key: 'missing', title: 'Object deleted', icon: 'triangle-alert', items: orphan });
    const slideLevel = visible.filter((t) => !t.sourceBlockId);
    if (slideLevel.length) groups.push({ key: 'slide', title: 'Slide and player', icon: 'presentation', items: slideLevel });
  }

  return (
    <div className="tp-root">
      <div className="tp-head">
        <div className="tp-head-row">
          <Lucide name="zap" size={14} className="tp-zap" />
          <span className="tp-label">Triggers</span>
          <span className="tp-count">{objectMode ? `${visible.length} of ${slide.triggers.length}` : slide.triggers.length}</span>
          {errCount > 0 && (
            <span className="tp-badge-err">
              <Lucide name="triangle-alert" size={11} />{errCount === 1 ? '1 issue' : `${errCount} issues`}
            </span>
          )}
          <button type="button" className="tp-add" {...tut('trigger-add')} onClick={() => addTrigger()}>
            <Lucide name="plus" size={13} className="tp-add-icon" />Add
          </button>
        </div>
        <div className="tp-scope">{slide.master ? `Master · ${slide.name}` : slide.name === `Slide ${slideIndex + 1}` ? slide.name : `Slide ${slideIndex + 1} · ${slide.name}`}</div>
        <div className="tp-view">
          <div className="tp-seg" role="group" aria-label="Show triggers for">
            <button type="button" aria-pressed={!objectMode} className={!objectMode ? 'on' : ''} onClick={() => setScope('slide')}>Whole slide</button>
            <button
              type="button" aria-pressed={objectMode} className={objectMode ? 'on' : ''}
              disabled={!selBlock}
              title={selBlock ? undefined : 'Select an object on the slide first'}
              onClick={() => setScope('object')}
            >This object</button>
          </div>
          <label className="checkbox tiny tp-group-toggle">
            <input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} />
            <span>Group by object</span>
          </label>
        </div>
      </div>

      <div className="tp-list">
        {slide.triggers.length === 0 && (
          <div className="tp-empty">
            <div className="tp-empty-icon"><Lucide name="zap" size={18} className="tp-zap" /></div>
            <div className="tp-empty-title">No triggers on this slide yet</div>
            <p className="tp-empty-text">Triggers make the slide respond to the learner: jump to a slide, show a layer, set a variable.</p>
            <button type="button" className="tp-primary" onClick={() => addTrigger()}>
              <Lucide name="plus" size={14} />Add trigger
            </button>
            <div className="tp-label tp-presets-label">Or start from</div>
            <div className="tp-presets">
              <button type="button" className="tp-preset" onClick={() => addTrigger('slide')}><Lucide name="mouse-pointer-click" size={14} />Click → go to slide</button>
              <button type="button" className="tp-preset" {...tut('trigger-show-layer')} onClick={() => addTrigger('layer')}><Lucide name="layers" size={14} />Click → show layer</button>
              <button type="button" className="tp-preset" onClick={() => addTrigger('audio')}><Lucide name="volume-2" size={14} />Slide loads → play audio</button>
            </div>
          </div>
        )}

        {objectMode && visible.length === 0 && (
          <p className="tp-scope-empty">Nothing on this slide is triggered by or acts on {selBlock ? blockLabel(selBlock, 40) : 'this object'} yet.</p>
        )}
        {grouped || objectMode
          ? groups.filter((g) => g.items.length).map((g) => (
            <section key={g.key} className="tp-group" aria-label={g.title}>
              <h4 className="tp-group-head"><Lucide name={g.icon} size={13} />{g.title}<span className="tp-count">{g.items.length}</span></h4>
              {g.items.map(renderCard)}
            </section>
          ))
          : visible.map(renderCard)}
      </div>
    </div>
  );
}

function Tray({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="tp-tray">
      <div className="tp-tray-head">
        <span className="tp-tray-title">{title}</span>
        <button type="button" className="tp-icon-btn" aria-label="Close picker" onClick={onClose}><Lucide name="x" size={13} /></button>
      </div>
      <div className="tp-tray-body">{children}</div>
    </div>
  );
}

// Small helper reused by the variables panel to coerce typed defaults.
export { coerce as coerceVariableValue, defaultValueFor as defaultVariableValue, ValueInput };
