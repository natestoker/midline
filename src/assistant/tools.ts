import { RANDOM_MAX } from '../shared/randomVariable';
import { canHoldText, htmlHasContent, newShapeText } from '../shared/shapeText';
import type { ShapeProps } from '../schema/types';
import type {
  Action, ActionType, Block, BlockType, Layer, Model3dHotspot, Model3dNamedView, Model3dProps, Model3dView, Project, Slide, Trigger, TriggerEvent, Variable, VariableValue
} from '../schema/types';
import {
  blockResultVariable, cloneSlideFresh, createBlock, createLayer, createSlide, DEFAULT_BLOCK_SIZE, defaultProps, uid
} from '../schema/factory';
import { describeTrigger } from '../engine/describeTrigger';
import { slideTriggerIssues } from '../engine/validate';
import { adoptNeighbourScene, pinScenes, pruneScenes } from '../engine/scenes';
import { keepMastersLast, realSlides } from '../engine/masters';
import { findSlide, RECIPE_RUN, RECIPE_TOOLS } from './recipes';

// The tools the AI Assistant edits a course with. Each one is a plain
// function over a Project, so it runs the same in the editor (inside one
// store mutation) and in a unit test. A tool that cannot do what it was
// asked throws; the message goes back to the model, which can correct
// itself, and the project is left as it was.

export interface ToolDef {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
  // Read-only tools never change the project.
  readOnly?: boolean;
}

export interface ToolOutcome {
  // What goes back to the model.
  result: string;
  // One short line for the author, shown in the chat as the step is done.
  note: string;
  // The slide the tool touched, so the editor can show it afterwards.
  slideId?: string;
}

// ---- reference lists ---------------------------------------------------------
// Record types, so a new event or action fails the build until it is listed.

export const EVENT_HELP: Record<TriggerEvent, string> = {
  onClick: 'sourceBlockId is clicked; hotspotId? (one hotspot on a 3D model sourceBlockId)',
  onDoubleClick: 'sourceBlockId is double-clicked',
  onRightClick: 'sourceBlockId is right-clicked',
  onClickOutside: 'the learner clicks anywhere outside sourceBlockId',
  onHover: 'the pointer enters sourceBlockId',
  onMouseLeave: 'the pointer leaves sourceBlockId',
  onBlockEnters: 'sourceBlockId appears on the timeline',
  onBlockExits: 'sourceBlockId leaves the timeline (its bar ends, or the slide timeline ends if it stays to the end)',
  onAnimationComplete: 'sourceBlockId finishes its entrance animation',
  onMediaEnd: 'the audio or video block sourceBlockId plays to its end',
  onLoseFocus: 'keyboard focus leaves sourceBlockId',
  onDragOver: 'sourceBlockId is dragged over targetBlockId',
  onDropOn: 'sourceBlockId is dropped on targetBlockId',
  onIntersect: 'sourceBlockId starts to overlap targetBlockId',
  onIntersectEnd: 'sourceBlockId stops overlapping targetBlockId',
  onEntersSlide: 'sourceBlockId moves onto the slide area (from off the slide)',
  onSlideLoad: 'the slide loads',
  onTimelineStart: 'the slide timeline starts',
  onTimelineEnd: 'the slide timeline ends (or the timeline of layerId)',
  onTimelineTime: 'the timeline reaches `time` seconds',
  onCuePoint: 'the timeline crosses the cue cueId',
  onSubmit: 'the player Submit button is pressed',
  onNext: 'the player Next button is pressed; replaces going to the next slide',
  onBack: 'the player Back button is pressed; replaces going to the previous slide',
  onKeyPress: 'the key `key` is pressed (a KeyboardEvent.key value; put Ctrl+, Alt+ or Shift+ in front, in that order, for a combination such as Ctrl+Shift+a)',
  onSwipe: 'a touch swipe in swipeDir (left, right, up, down)',
  onMouseLeaveSlide: 'the pointer leaves the slide',
  onLayerShown: 'the layer layerId is shown',
  onVariableChange: 'watchVariableId changes (any variable when left out)',
  onStateAll: 'every block in watchBlockIds is in watchState (watchMode any: one of them becomes it; none: none of them is in it)'
};

export const ACTION_HELP: Record<ActionType, string> = {
  showLayer: 'layerId',
  hideLayer: 'layerId',
  showBlock: 'blockId',
  hideBlock: 'blockId',
  toggleBlock: 'blockId',
  setState: 'blockId, state (normal, selected, visited, disabled, hidden, hover, down)',
  resetBlock: 'blockId',
  pulseBlock: 'blockId, emphasis (pulse, bounce, shake, float)',
  playMotion: 'blockId',
  model3d: 'blockId (a 3D model block), op (goToView, rotate, playAnimation, pauseAnimation, autoRotateOn, autoRotateOff, reset), viewId? (for goToView; left out = start view; how close it comes is the view\'s zoom), degrees? (for rotate), clip?',
  goToSlide: 'slideId',
  goToScene: 'sceneId',
  nextSlide: '',
  prevSlide: '',
  restartSlide: '',
  openLightbox: 'slideId (a slide marked as a lightbox)',
  closeLightbox: '',
  openUrl: 'url',
  openFile: 'resourceId',
  sendEmail: 'to, subject?, body?',
  completeCourse: '',
  exitCourse: '',
  submitResults: 'quizId?',
  reviewResults: 'quizId?',
  resetQuiz: 'quizId?',
  printResults: 'quizId?',
  printSlide: '',
  markCorrect: '',
  markIncorrect: '',
  submitQuestion: '',
  setVariable: 'variableId, value',
  adjustVariable: 'variableId, delta (a number to add; negative subtracts)',
  resetVariable: 'variableId',
  mathVariable: 'variableId, op (add, subtract, multiply, divide, modulus, random, toggle, copy), value? or fromVariableId? (add/subtract/multiply/divide/modulus by another variable), max?',
  setScore: 'score (0 to 100)',
  playAudio: 'blockId (an audio or video block)',
  pauseAudio: 'blockId',
  stopMedia: 'blockId',
  backgroundAudio: 'op (play, pause, stop): the course background audio',
  pauseTimeline: '',
  resumeTimeline: '',
  seekTimeline: 'seconds',
  restartTimeline: '',
  setPlayerButton: 'button (next, back, submit), enabled (true or false), hidden?',
  setFocus: 'blockId',
  executeJs: 'code'
};

const BLOCK_TYPES = Object.keys(DEFAULT_BLOCK_SIZE) as BlockType[];
// A group holds other blocks; the assistant edits the members, not the box.
const ADDABLE: BlockType[] = BLOCK_TYPES.filter((t) => t !== 'group' && t !== 'symbol');
const CONDITION_OPS = ['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'contains', 'notContains', 'startsWith', 'endsWith', 'between', 'isEmpty', 'notEmpty', 'eqIgnoreCase', 'neIgnoreCase'];
// Arrays in block props whose items each need an id of their own.
const ID_LISTS = new Set(['choices', 'pairs', 'targets', 'items', 'cards', 'statements', 'markers', 'passages', 'panels', 'hotspots', 'views', 'pins']);

// ---- tool definitions --------------------------------------------------------

const str = (description: string) => ({ type: 'string', description });
const num = (description: string) => ({ type: 'number', description });
const TRIGGER_SCHEMA = {
  type: 'object',
  description: 'A trigger: when `event` happens, and the conditions pass, run the actions in order.',
  properties: {
    event: { type: 'string', enum: Object.keys(EVENT_HELP) },
    sourceBlockId: str('The block the event happens to, for block events.'),
    hotspotId: str('onClick on a 3D model: run only when this hotspot (an id from the model\'s props.hotspots) is clicked.'),
    targetBlockId: str('onDragOver, onDropOn, onIntersect, onIntersectEnd: the other block.'),
    layerId: str('onLayerShown: which layer.'),
    watchVariableId: str('onVariableChange: which variable.'),
    watchBlockIds: { type: 'array', items: { type: 'string' }, description: 'onStateAll: the blocks to watch.' },
    watchState: str('onStateAll: the state they must all be in, such as visited.'),
    watchMode: { type: 'string', enum: ['any', 'none'], description: 'onStateAll: leave out for all; any = when one of them becomes watchState; none = when none of them is in it.' },
    key: str('onKeyPress: the key.'),
    time: num('onTimelineTime: seconds.'),
    swipeDir: { type: 'string', enum: ['left', 'right', 'up', 'down'] },
    cueId: str('onCuePoint: the cue.'),
    conditionLogic: { type: 'string', enum: ['and', 'or'] },
    conditions: {
      type: 'array',
      description: 'Each tests a variable ({variableId, operator, value}), a block state ({blockId, blockState, operator eq or ne}) or the score ({score: true, operator, value}).',
      items: { type: 'object' }
    },
    actions: {
      type: 'array',
      description: 'Each is {type, ...its fields}. See the action list in your instructions.',
      items: { type: 'object', properties: { type: { type: 'string', enum: Object.keys(ACTION_HELP) } }, required: ['type'] }
    }
  },
  required: ['event', 'actions']
};

const SLIDE_ID = str('The slide id. Its number in the course (1 is the first) or its exact name also work.');

const CORE_TOOLS: ToolDef[] = [
  {
    name: 'get_course', readOnly: true,
    description: 'The course at a glance: every slide with its id, name, layers and counts, plus the variables, scenes and quizzes. Call this first when you need ids or do not know the course yet.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'get_slide', readOnly: true,
    description: 'One slide in full: its layers, every block with position, size and props, its triggers (each with a plain sentence saying what it does), notes and background. Read a slide before you change it. Example: {slide_id: "2"}.',
    input_schema: { type: 'object', properties: { slide_id: SLIDE_ID }, required: ['slide_id'] }
  },
  {
    name: 'get_block_defaults', readOnly: true,
    description: 'The default size and props of a block type. Shows which props a type has and what shape they take. Call it before adding a type you have not used in this conversation.',
    input_schema: { type: 'object', properties: { type: { type: 'string', enum: ADDABLE } }, required: ['type'] }
  },
  {
    name: 'add_slide',
    description: 'Add a blank slide. Returns its id and the id of its base layer. Example: {name: "Why it matters", after_slide_id: "3"}.',
    input_schema: {
      type: 'object',
      properties: {
        name: str('The slide title shown in the slide list and the course menu.'),
        after_slide_id: str('Put it after this slide. Left out, it goes at the end.'),
        notes: str('Speaker notes; also the narration script.'),
        background_color: str('A hex color such as #ffffff.')
      },
      required: ['name']
    }
  },
  {
    name: 'update_slide',
    description: 'Change a slide: its name, notes, background color, place in the course, or its timeline.',
    input_schema: {
      type: 'object',
      properties: {
        slide_id: SLIDE_ID,
        name: str('New title.'),
        notes: str('New speaker notes.'),
        background_color: str('A hex color.'),
        position: num('Move it to this place in the course, counted from 1.'),
        timeline_seconds: num('Give the slide a timeline this many seconds long (0 removes it).'),
        auto_advance: { type: 'boolean', description: 'Go to the next slide when the timeline ends.' }
      },
      required: ['slide_id']
    }
  },
  {
    name: 'duplicate_slide',
    description: 'Copy a slide with everything on it. The copy goes right after the original and gets new ids.',
    input_schema: { type: 'object', properties: { slide_id: str('The slide to copy.') }, required: ['slide_id'] }
  },
  {
    name: 'delete_slide',
    description: 'Delete a slide and everything on it. The course keeps at least one slide.',
    input_schema: { type: 'object', properties: { slide_id: SLIDE_ID }, required: ['slide_id'] }
  },
  {
    name: 'add_layer',
    description: 'Add a layer to a slide. A layer is hidden until a showLayer trigger shows it. Returns its id.',
    input_schema: {
      type: 'object',
      properties: {
        slide_id: SLIDE_ID,
        name: str('The layer name.'),
        modal: { type: 'boolean', description: 'Block clicks on what is underneath while it shows.' },
        hide_others: { type: 'boolean', description: 'Hide the other layers when this one shows.' }
      },
      required: ['slide_id', 'name']
    }
  },
  {
    name: 'update_layer',
    description: 'Rename a layer or change how it shows.',
    input_schema: {
      type: 'object',
      properties: {
        layer_id: str('The layer id.'), name: str('New name.'),
        modal: { type: 'boolean' }, hide_others: { type: 'boolean' },
        visible_by_default: { type: 'boolean', description: 'Show it when the slide loads.' }
      },
      required: ['layer_id']
    }
  },
  {
    name: 'delete_layer',
    description: 'Delete a layer and the blocks on it. The base layer cannot be deleted.',
    input_schema: { type: 'object', properties: { layer_id: str('The layer id.') }, required: ['layer_id'] }
  },
  {
    name: 'add_block',
    description: 'Put a block (an object: text, button, shape, image, a quiz question ...) on a slide. Positions and sizes are slide pixels from the top-left corner. Props you leave out keep their defaults. Returns the block id, and the result variable for types that have one. Example, a green border around a 1280 by 720 slide: type shape, x 0, y 0, w 1280, h 720, props {kind: "rectangle", noFill: true, borderColor: "#22c55e", borderWidth: 8}.',
    input_schema: {
      type: 'object',
      properties: {
        slide_id: SLIDE_ID,
        layer_id: str('The layer to put it on. Left out, the base layer.'),
        type: { type: 'string', enum: ADDABLE },
        name: str('A short label for the block, shown in the timeline and in trigger sentences.'),
        x: num('Left edge.'), y: num('Top edge.'), w: num('Width. Left out, the default for the type.'), h: num('Height.'),
        props: { type: 'object', description: 'Props to set, by name. See get_block_defaults.' }
      },
      required: ['slide_id', 'type', 'x', 'y']
    }
  },
  {
    name: 'update_block',
    description: 'Change a block: move or resize it, rename it, or set props. Only the props you name change; a prop set to null is removed. Example: {block_id: "blk_abc", props: {color: "#ffffff", fontSize: 40}}. 3D model views: zoom is the camera\'s distance, 1 frames the whole model, smaller is closer, bigger is farther (0.45 to 3 looking at the centre). For a close-up of one part give the view facing: "<hotspot id>" and zoom 0.15 to 0.5 (0.3 is a good close-up; 0.08 is the closest). A hotspot can give part: "<part name>" (from the model\'s named parts) instead of a position, and it goes on that part.',
    input_schema: {
      type: 'object',
      properties: {
        block_id: str('The block id.'),
        name: str('New label.'),
        x: num('Left edge.'), y: num('Top edge.'), w: num('Width.'), h: num('Height.'),
        rotation: num('Degrees clockwise.'),
        props: { type: 'object', description: 'Props to change, by name.' },
        acc_label: str('What a screen reader says for the block (alt text for an image goes in props.alt).'),
        timing: {
          type: 'object',
          description: 'When the block shows on the slide timeline, and how it comes in: {start, end?, animIn?: {type, duration, direction?}, animOut?}. Animation types include fade, slide, rise, wipe, zoom, grow, drop, bounceIn. Gives the slide a timeline if it has none.',
          properties: { start: num('Seconds.'), end: num('Seconds.'), animIn: { type: 'object' }, animOut: { type: 'object' } },
          required: ['start']
        }
      },
      required: ['block_id']
    }
  },
  {
    name: 'put_hotspots_on_model',
    description: 'Move hotspots on a 3D model (model3d) block onto the model\'s surface, each to the nearest point of the surface, and point the views that look at them at their new places. Use it when hotspots float off the model ("put the hotspots back on the model"). get_slide says which hotspots are off the surface. Example: {block_id: "blk_abc"} does every hotspot; add hotspot_ids for some.',
    input_schema: {
      type: 'object',
      properties: {
        block_id: str('The 3D model block id.'),
        hotspot_ids: { type: 'array', items: { type: 'string' }, description: 'Only these hotspots. Left out, all of them.' }
      },
      required: ['block_id']
    }
  },
  {
    name: 'delete_block',
    description: 'Delete a block. Triggers that pointed at it will need fixing or deleting too. Example: {block_id: "blk_abc"}.',
    input_schema: { type: 'object', properties: { block_id: str('The block id.') }, required: ['block_id'] }
  },
  {
    name: 'add_variable',
    description: 'Add a course variable. Returns its id, which triggers and conditions use. Text can show a variable as %Name%.',
    input_schema: {
      type: 'object',
      properties: {
        name: str('Letters, digits and underscores; no spaces.'),
        type: { type: 'string', enum: ['boolean', 'number', 'string'] },
        default_value: { description: 'The starting value, of the same type.' },
        random_min: num('Numbers only, with random_max: start at a random whole number from this...'),
        random_max: num('...to this, drawn each time the course opens.')
      },
      required: ['name', 'type']
    }
  },
  {
    name: 'update_variable',
    description: 'Rename a variable or change its starting value.',
    input_schema: {
      type: 'object',
      properties: { variable_id: str('The variable id.'), name: str('New name.'), default_value: { description: 'New starting value.' } },
      required: ['variable_id']
    }
  },
  {
    name: 'delete_variable',
    description: 'Delete a variable. Refused while a trigger still uses it.',
    input_schema: { type: 'object', properties: { variable_id: str('The variable id.') }, required: ['variable_id'] }
  },
  {
    name: 'add_trigger',
    description: 'Add a trigger to a slide. Every id it names must exist on that slide (blocks, layers) or in the course (slides, variables). Returns the trigger id and a sentence saying what it does. Example: {slide_id: "2", trigger: {event: "onClick", sourceBlockId: "blk_abc", actions: [{type: "showLayer", layerId: "lay_xyz"}]}}.',
    input_schema: { type: 'object', properties: { slide_id: SLIDE_ID, trigger: TRIGGER_SCHEMA }, required: ['slide_id', 'trigger'] }
  },
  {
    name: 'update_trigger',
    description: 'Replace a trigger with a new definition (send the whole trigger, not only the changed parts).',
    input_schema: {
      type: 'object',
      properties: { slide_id: SLIDE_ID, trigger_id: str('The trigger id.'), trigger: TRIGGER_SCHEMA },
      required: ['slide_id', 'trigger_id', 'trigger']
    }
  },
  {
    name: 'delete_trigger',
    description: 'Delete a trigger.',
    input_schema: { type: 'object', properties: { slide_id: SLIDE_ID, trigger_id: str('The trigger id.') }, required: ['slide_id', 'trigger_id'] }
  }
];

// The one-step recipe tools come right after get_course, so a small model
// sees them before the general add_block / set_props tools.
export const TOOLS: ToolDef[] = [CORE_TOOLS[0], ...RECIPE_TOOLS, ...CORE_TOOLS.slice(1)];

// ---- helpers -----------------------------------------------------------------

type Input = Record<string, unknown>;

function fail(message: string): never { throw new Error(message); }

function text(input: Input, key: string, required = true): string | undefined {
  const v = input[key];
  if (v === undefined || v === null) { if (required) fail(`${key} is required.`); return undefined; }
  if (typeof v !== 'string') fail(`${key} must be text.`);
  return v as string;
}

function number(input: Input, key: string, required = false): number | undefined {
  const v = input[key];
  if (v === undefined || v === null) { if (required) fail(`${key} is required.`); return undefined; }
  // Small models often send numbers as text ("8").
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) fail(`${key} must be a number, for example 40.`);
  return n;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
}

function slideOf(project: Project, id: string | undefined): Slide {
  // Small models often pass "slide 1" or a slide name instead of the id.
  return project.slides.find((s) => s.id === id) ?? findSlide(project, id);
}

function findLayer(project: Project, id: string | undefined): { slide: Slide; layer: Layer } {
  for (const slide of project.slides) {
    const layer = slide.layers.find((l) => l.id === id);
    if (layer) return { slide, layer };
  }
  return fail(`There is no layer with the id ${id}.`);
}

function findBlock(project: Project, id: string | undefined): { slide: Slide; layer: Layer; block: Block } {
  for (const slide of project.slides) {
    for (const layer of slide.layers) {
      const block = walk(layer.blocks).find((b) => b.id === id);
      if (block) return { slide, layer, block };
    }
  }
  return fail(`There is no block with the id ${id}. Call get_slide for the ids.`);
}

function label(b: Block): string { return b.name || b.type; }

// Embedded files (data URLs) run to megabytes; the model gets a stub.
const EMBEDDED = '[embedded file';
function clean(value: unknown): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('data:')) return `${EMBEDDED}, ${Math.max(1, Math.round(value.length * 0.75 / 1024))} KB]`;
    return value.length > 6000 ? `${value.slice(0, 6000)} [cut: ${value.length} characters in all]` : value;
  }
  if (Array.isArray(value)) return value.map(clean);
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)]));
  return value;
}

// Items in a block's lists (choices, cards, panels ...) each need an id.
function fillIds(value: unknown): void {
  if (Array.isArray(value)) { value.forEach(fillIds); return; }
  if (!isObject(value)) return;
  for (const [key, v] of Object.entries(value)) {
    if (ID_LISTS.has(key) && Array.isArray(v)) {
      for (const item of v) if (isObject(item) && !item.id) item.id = uid(key.slice(0, 3));
    }
    fillIds(v);
  }
}

// The camera turn and tilt that look straight at a point from outside, the
// same angles the viewer uses (yaw round the vertical axis from +z, pitch up).
export function viewFacing(p: [number, number, number]): { yaw: number; pitch: number } {
  const [x, y, z] = p;
  const r = Math.hypot(x, y, z) || 1;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return { yaw: round1((Math.atan2(x, z) * 180) / Math.PI), pitch: round1((Math.asin(Math.max(-1, Math.min(1, y / r))) * 180) / Math.PI) };
}

// Zoom is the camera's distance: 1 frames the whole model, smaller is
// closer. These match the viewer (three/viewer.ts).
export const ZOOM_MIN_CENTRE = 0.45;
export const ZOOM_MIN_FOCUS = 0.08;
export const ZOOM_MAX = 3;
const FACING_ZOOM = 0.3;
function checkZoom(v: Model3dView & { name?: string }): void {
  const name = v.name ? `View "${v.name}"` : 'A view';
  if (typeof v.zoom !== 'number' || !Number.isFinite(v.zoom)) fail(`${name} needs a zoom number (1 frames the whole model; smaller is closer).`);
  // A view facing a hotspot is a close-up even before the hotspot settles
  // (one placed by part sits at the centre until the editor moves it).
  const focused = !!(v as { aim?: unknown }).aim || (Array.isArray(v.target) && v.target.some((n) => Math.abs(n) > 1e-4));
  if (v.zoom > ZOOM_MAX) fail(`${name}: zoom ${v.zoom} is farther than the camera goes (${ZOOM_MAX}). Zoom is the camera's distance: 1 frames the whole model, smaller numbers are closer, bigger are farther.`);
  if (v.zoom < (focused ? ZOOM_MIN_FOCUS : ZOOM_MIN_CENTRE)) {
    fail(focused
      ? `${name}: zoom ${v.zoom} is closer than the camera goes (${ZOOM_MIN_FOCUS}). Use ${ZOOM_MIN_FOCUS} to 0.5 for a close-up.`
      : `${name}: zoom ${v.zoom} is closer than the camera can go while it looks at the model's centre (${ZOOM_MIN_CENTRE}), so it would not change anything. To close in on a part, give the view facing: "<hotspot id>" and a zoom from 0.15 to 0.5 (0.3 is a good close-up); the camera then looks at that hotspot.`);
  }
}

function applyProps(block: Block, props: unknown): void {
  if (props === undefined || props === null) return;
  if (!isObject(props)) fail('props must be an object of prop names and values.');
  const target = block.props as unknown as Record<string, unknown>;
  // 3D hotspots: the assistant cannot see the model, so its positions are
  // guesses. Mark new or moved ones for the editor to put on the surface.
  const before = block.type === 'model3d' ? new Map(((target.hotspots as Model3dHotspot[] | undefined) ?? []).map((h) => [h.id, JSON.stringify(h.position)])) : null;
  const placedBefore = new Map(block.type === 'model3d' ? ((target.hotspots as Model3dHotspot[] | undefined) ?? []).filter((h) => isObject(h) && asVec3(h.position)).map((h) => [h.id, asVec3(h.position)!]) : []);
  const viewsBefore = new Set(block.type === 'model3d' ? ((target.views as Model3dNamedView[] | undefined) ?? []).map((v) => JSON.stringify(v)) : []);
  let words: Record<string, unknown> | null = null;
  for (const [key, value] of Object.entries(props)) {
    if (block.type === 'group' && key === 'blocks') fail('Change the blocks inside a group one at a time, by their own ids.');
    if (typeof value === 'string' && value.startsWith(EMBEDDED)) continue; // the stub get_slide showed; the file stays
    if (typeof value === 'string' && /^\s*javascript:/i.test(value)) fail(`${key} cannot be a javascript: link.`);
    if (value === null) delete target[key];
    // Words in a shape: plain words or only some of the settings will do; the
    // rest stays as it was, or starts as when an author types in the shape.
    else if (block.type === 'shape' && key === 'text') {
      if (!canHoldText(block)) fail('A line cannot hold words. Add a text block next to it.');
      if (typeof value !== 'string' && !isObject(value)) fail('text must be an object like {html: "<p>Words</p>", fontSize: 24, align: "center"}.');
      const patch = typeof value === 'string' ? { html: /<[a-z]/i.test(value) ? value : `<p>${value.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>` } : (value as Record<string, unknown>);
      words = { ...(words ?? {}), ...patch };
    } else target[key] = value;
  }
  if (words) {
    // After the other props, so new words start readable on the new fill.
    const p = block.props as ShapeProps;
    p.text = { ...(typeof p.text?.html === 'string' ? p.text : newShapeText(p)), ...words };
    if (!htmlHasContent(String(p.text.html ?? ''))) delete p.text;
  }
  fillIds(target);
  // A hotspot can name a part of the model instead of (or as well as) giving
  // a position: the editor puts it on that part. Until then it sits at the
  // centre, so views can face it in the same call.
  if (block.type === 'model3d' && Array.isArray(target.hotspots) && 'hotspots' in props) {
    for (const h of target.hotspots as (Model3dHotspot & { part?: unknown })[]) {
      if (!isObject(h)) fail('Each hotspot must be an object like {id, title, body, part or position}.');
      if (h.part !== undefined && typeof h.part !== 'string') fail(`Hotspot ${String(h.id)}: part must be the name of a part of the model.`);
      // Every hotspot needs a place: a position of three numbers ({x, y, z}
      // is taken too), its old place when it had one, or the centre until the
      // editor puts it on its part. A hotspot with none stopped the model
      // from showing ("position is not iterable").
      const pos = asVec3(h.position);
      if (pos) h.position = pos;
      else if (typeof h.part === 'string') h.position = [0, 0, 0];
      else if (h.position === undefined && placedBefore.has(h.id)) h.position = [...placedBefore.get(h.id)!];
      else fail(`Hotspot ${String(h.id)}${h.title ? ` ("${h.title}")` : ''} needs a place on the model: give it part: "<part name>" (from the model's named parts in get_slide) or position: [x, y, z] (three numbers; the model fits a ball of radius 1). Nothing was changed.`);
    }
  }
  // A view can face a hotspot instead of giving yaw and pitch: it looks at
  // the hotspot and turns round it, so a small zoom is a real close-up. The
  // editor then picks an angle the model does not block (aim).
  if (block.type === 'model3d' && Array.isArray(target.views)) {
    const hs = (target.hotspots as Model3dHotspot[] | undefined) ?? [];
    for (const v of target.views as (Model3dNamedView & { facing?: unknown })[]) {
      if (!isObject(v) || v.facing === undefined) continue;
      // By id; a small model may give the hotspot's title or part instead.
      const loose = (x: unknown) => String(x ?? '').toLowerCase().replace(/[\s_.-]+/g, '');
      const h = hs.find((x) => x.id === v.facing)
        ?? hs.find((x) => loose((x as { part?: unknown }).part) === loose(v.facing) || loose(x.title) === loose(v.facing));
      if (!h) fail(`View ${String(v.name ?? v.id)}: facing names no hotspot. The hotspots are: ${hs.map((x) => `${x.id} (${x.title})`).join(', ') || 'none'}.`);
      if (!Array.isArray(h.position)) fail(`Hotspot ${h.id} has no position. Give it position [x, y, z] or part: "<part name>".`);
      Object.assign(v, viewFacing(h.position), { zoom: typeof v.zoom === 'number' ? v.zoom : FACING_ZOOM, target: [...h.position], aim: h.id });
      delete v.facing;
    }
  }
  if (block.type === 'model3d') {
    // Only the views this call sets or changes: one left as it was is not
    // this request's business.
    const views = [
      ...(Array.isArray(target.views) ? (target.views as Model3dNamedView[]).filter((v) => !viewsBefore.has(JSON.stringify(v))) : []),
      ...(isObject(target.startView) && isObject((props as Record<string, unknown>).startView) ? [{ ...(target.startView as unknown as Model3dView), name: 'start view' }] : [])
    ];
    for (const v of views) if (isObject(v)) checkZoom(v as Model3dView & { name?: string });
  }
  if (before && Array.isArray(target.hotspots)) {
    for (const h of target.hotspots as Model3dHotspot[]) {
      if (!isObject(h) || !Array.isArray(h.position)) continue;
      if (typeof h.part === 'string' || before.get(h.id) !== JSON.stringify(h.position)) h.snap = true;
    }
  }
}

// Three finite numbers, from [x, y, z] or {x, y, z}; else null.
function asVec3(v: unknown): [number, number, number] | null {
  const arr = Array.isArray(v) ? v : isObject(v) ? [v.x, v.y, v.z] : null;
  if (!arr || arr.length !== 3) return null;
  const n = arr.map((x) => (typeof x === 'string' && x.trim() !== '' ? Number(x) : x));
  return n.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (n as [number, number, number]) : null;
}

function checkValue(type: Variable['type'], v: unknown, what: string): VariableValue {
  if (type === 'boolean' && typeof v === 'boolean') return v;
  if (type === 'number' && typeof v === 'number' && Number.isFinite(v)) return v;
  if (type === 'string' && typeof v === 'string') return v;
  return fail(`${what} must be a ${type === 'string' ? 'text' : type} value.`);
}

function buildTrigger(project: Project, slide: Slide, raw: unknown, id: string): Trigger {
  if (!isObject(raw)) fail('trigger must be an object.');
  const event = raw.event as TriggerEvent;
  if (!(event in EVENT_HELP)) fail(`${String(raw.event)} is not an event. The events are: ${Object.keys(EVENT_HELP).join(', ')}.`);
  if (!Array.isArray(raw.actions) || raw.actions.length === 0) fail('A trigger needs at least one action.');
  const actions = raw.actions.map((a, i) => {
    if (!isObject(a) || !((a.type as string) in ACTION_HELP)) {
      fail(`Action ${i + 1}: ${isObject(a) ? String(a.type) : 'that'} is not an action type. The types are: ${Object.keys(ACTION_HELP).join(', ')}.`);
    }
    return { ...a } as unknown as Action;
  });
  const conditions = (Array.isArray(raw.conditions) ? raw.conditions : []).map((c, i) => {
    if (!isObject(c)) fail(`Condition ${i + 1} must be an object.`);
    if (c.operator !== undefined && !CONDITION_OPS.includes(c.operator as string)) fail(`Condition ${i + 1}: ${String(c.operator)} is not an operator. Use one of ${CONDITION_OPS.join(', ')}.`);
    return { variableId: '', ...c } as Trigger['conditions'][number];
  });
  const t: Trigger = { id, event, conditions, actions };
  const copy = (key: keyof Trigger, kind: 'string' | 'number') => {
    const v = raw[key];
    if (v === undefined || v === null || v === '') return;
    if (typeof v !== kind) fail(`${key} must be ${kind === 'string' ? 'text' : 'a number'}.`);
    (t as unknown as Record<string, unknown>)[key] = v;
  };
  (['sourceBlockId', 'targetBlockId', 'layerId', 'watchVariableId', 'watchState', 'key', 'cueId', 'swipeDir', 'hotspotId'] as const).forEach((k) => copy(k, 'string'));
  if (t.hotspotId) {
    const src = walk(slide.layers.flatMap((l) => l.blocks)).find((b) => b.id === t.sourceBlockId);
    if (event !== 'onClick') fail('hotspotId goes with the onClick event only.');
    if (!src || src.type !== 'model3d') fail('hotspotId needs sourceBlockId to be a 3D model block on this slide.');
    const hs = (src.props as Model3dProps).hotspots;
    if (!hs.some((h) => h.id === t.hotspotId)) fail(`${src.name || 'That model'} has no hotspot "${t.hotspotId}". Its hotspots are: ${hs.map((h) => `${h.id} (${h.title})`).join(', ') || 'none'}. Add the hotspot first (update_block with props.hotspots, each {id, title, body, part or position}), then its trigger.`);
  }
  copy('time', 'number');
  if (Array.isArray(raw.watchBlockIds)) t.watchBlockIds = raw.watchBlockIds.map(String);
  if (raw.conditionLogic === 'or') t.conditionLogic = 'or';
  if (event === 'onTimelineTime' && t.time === undefined) fail('onTimelineTime needs `time`, in seconds.');
  if (event === 'onSwipe' && !t.swipeDir) fail('onSwipe needs swipeDir.');
  for (const [i, a] of actions.entries()) {
    if (a.type === 'setVariable') {
      const v = project.variables.find((x) => x.id === a.variableId);
      if (v) checkValue(v.type, a.value, `Action ${i + 1}: the value for ${v.name}`);
    }
    if (a.type === 'pulseBlock') {
      // The effect is what plays. Without one the trigger reads "(undefined)"
      // and does nothing, so default it and refuse an unknown name.
      const kinds = ['pulse', 'bounce', 'shake', 'float'];
      const em = a.emphasis as unknown;
      if (em === undefined || em === null || em === '') (a as { emphasis: string }).emphasis = 'pulse';
      else if (!kinds.includes(String(em))) fail(`Action ${i + 1}: ${String(em)} is not an emphasis. Use one of ${kinds.join(', ')}.`);
    }
    if (a.type === 'executeJs' && typeof a.code !== 'string') fail(`Action ${i + 1}: executeJs needs code.`);
    if (a.type === 'openUrl' && (typeof a.url !== 'string' || !/^(https?:|mailto:)/i.test(a.url))) fail(`Action ${i + 1}: openUrl needs an http, https or mailto address.`);
  }
  // The same check the Triggers panel runs: everything it names must exist.
  const issues = slideTriggerIssues({ ...slide, triggers: [t] }, project);
  if (issues.length) {
    fail(`The trigger was not saved. ${issues.map((x) => (x.index !== undefined ? `${x.part} ${x.index + 1}: ` : '') + x.message).join(' ')} Ids must come from this slide (get_slide) or the course (get_course).`);
  }
  return t;
}

function slideSummary(project: Project, s: Slide, n: number | null): Record<string, unknown> {
  const blocks = s.layers.flatMap((l) => walk(l.blocks));
  return {
    ...(n !== null ? { number: n } : { master: true }),
    id: s.id, name: s.name,
    ...(s.lightbox ? { lightbox: true } : {}),
    ...(s.sceneId ? { scene: project.scenes?.find((x) => x.id === s.sceneId)?.name } : {}),
    layers: s.layers.map((l, i) => ({ id: l.id, name: l.name, ...(i === 0 ? { base: true } : {}) })),
    blocks: blocks.length,
    blockTypes: [...new Set(blocks.map((b) => b.type))],
    triggers: s.triggers.length
  };
}

// ---- the tools ---------------------------------------------------------------

type Run = (project: Project, input: Input) => ToolOutcome;

// After a hotspot trigger, or after views go onto a model: the model's
// hotspots that have no click trigger yet. Qwen3 8B added two of three
// triggers and called the job done; seeing what is left helps it finish.
function untriggered(slide: Slide, block: Block): string {
  if (block.type !== 'model3d') return '';
  const p = block.props as Model3dProps;
  if (!p.views?.length || !p.hotspots?.length) return '';
  const wired = new Set(slide.triggers.filter((t) => t.sourceBlockId === block.id && t.hotspotId).map((t) => t.hotspotId));
  const left = p.hotspots.filter((h) => !wired.has(h.id));
  return left.length ? ` Hotspots on this model with no click trigger yet: ${left.map((h) => `${h.id} (${h.title})`).join(', ')}. If the author asked for clicks to move the camera, add those triggers too.` : '';
}

const RUN: Record<string, Run> = {
  ...(RECIPE_RUN as Record<string, Run>),
  get_course: (project) => {
    const real = realSlides(project);
    const out = {
      title: project.title,
      accent: project.theme?.accent,
      slides: project.slides.map((s) => slideSummary(project, s, s.master ? null : real.indexOf(s) + 1)),
      variables: project.variables.map((v) => ({ id: v.id, name: v.name, type: v.type, default: v.defaultValue })),
      ...(project.scenes?.length ? { scenes: project.scenes } : {}),
      ...(project.quizzes?.length ? { quizzes: project.quizzes.map((q) => ({ id: q.id, name: q.name, slideIds: q.slideIds })) } : {})
    };
    return { result: JSON.stringify(out), note: 'Looked over the course' };
  },

  get_slide: (project, input) => {
    const s = slideOf(project, text(input, 'slide_id'));
    const out = {
      id: s.id, name: s.name, width: s.width, height: s.height,
      ...(s.notes ? { notes: s.notes } : {}),
      ...(s.background ? { background: s.background } : {}),
      ...(s.timeline ? { timeline: { duration: s.timeline.duration, autoAdvance: s.timeline.autoAdvance, cues: s.timeline.cues } } : {}),
      ...(s.question ? { question: s.question } : {}),
      layers: s.layers.map((l, i) => ({
        id: l.id, name: l.name, ...(i === 0 ? { base: true } : { visibleByDefault: l.visibleByDefault }),
        ...(l.modal ? { modal: true } : {}),
        blocks: l.blocks.map((b) => ({ id: b.id, type: b.type, ...(b.name ? { name: b.name } : {}), x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), ...(b.rotation ? { rotation: b.rotation } : {}), ...(b.timing ? { timing: b.timing } : {}), props: b.props }))
      })),
      triggers: s.triggers.map((t) => ({ says: describeTrigger(t, s, project), ...t }))
    };
    let result = JSON.stringify(clean(out));
    if (result.length > 120000) result = `${result.slice(0, 120000)} [cut: this slide is too large to show in full]`;
    return { result, note: `Read "${s.name}"`, slideId: s.id };
  },

  get_block_defaults: (_project, input) => {
    const type = text(input, 'type') as BlockType;
    if (!ADDABLE.includes(type)) fail(`${type} is not a block type. The types are: ${ADDABLE.join(', ')}.`);
    return { result: JSON.stringify({ type, ...DEFAULT_BLOCK_SIZE[type], props: defaultProps(type) }), note: `Checked how a ${type} block is set up` };
  },

  add_slide: (project, input) => {
    const slide = createSlide(text(input, 'name')!);
    const first = realSlides(project)[0];
    if (first) { slide.width = first.width; slide.height = first.height; }
    const notes = text(input, 'notes', false);
    if (notes) slide.notes = notes;
    const bg = text(input, 'background_color', false);
    if (bg) slide.background = { type: 'color', color: bg };
    const afterId = text(input, 'after_slide_id', false);
    pinScenes(project);
    if (afterId) {
      const after = slideOf(project, afterId);
      project.slides.splice(project.slides.indexOf(after) + 1, 0, slide);
      if (after.sceneId) slide.sceneId = after.sceneId;
    } else {
      project.slides.push(slide);
      const last = realSlides(project).filter((s) => s.id !== slide.id).pop();
      if (last?.sceneId) slide.sceneId = last.sceneId;
    }
    keepMastersLast(project);
    pruneScenes(project);
    return { result: JSON.stringify({ slide_id: slide.id, base_layer_id: slide.layers[0].id, width: slide.width, height: slide.height }), note: `Added the slide "${slide.name}"`, slideId: slide.id };
  },

  update_slide: (project, input) => {
    const s = slideOf(project, text(input, 'slide_id'));
    const name = text(input, 'name', false);
    if (name !== undefined) s.name = name;
    const notes = text(input, 'notes', false);
    if (notes !== undefined) s.notes = notes;
    const bg = text(input, 'background_color', false);
    if (bg) s.background = { type: 'color', color: bg };
    const seconds = number(input, 'timeline_seconds');
    if (seconds !== undefined) {
      if (seconds <= 0) delete s.timeline;
      else s.timeline = { autoAdvance: false, ...s.timeline, duration: seconds };
    }
    if (typeof input.auto_advance === 'boolean') {
      if (!s.timeline) fail('The slide has no timeline. Set timeline_seconds as well.');
      s.timeline.autoAdvance = input.auto_advance;
    }
    const position = number(input, 'position');
    if (position !== undefined) {
      if (s.master) fail('A master slide has no place in the course order.');
      const real = realSlides(project);
      const to = Math.max(1, Math.min(real.length, Math.round(position)));
      pinScenes(project);
      project.slides.splice(project.slides.indexOf(s), 1);
      project.slides.splice(to - 1, 0, s);
      keepMastersLast(project);
      adoptNeighbourScene(project, s.id);
      pruneScenes(project);
    }
    return { result: 'Done.', note: `Changed the slide "${s.name}"`, slideId: s.id };
  },

  duplicate_slide: (project, input) => {
    const src = slideOf(project, text(input, 'slide_id'));
    const { slide, newVariables } = cloneSlideFresh(src, project.variables);
    slide.name = `${src.name} copy`;
    project.slides.splice(project.slides.indexOf(src) + 1, 0, slide);
    project.variables.push(...newVariables);
    return { result: JSON.stringify({ slide_id: slide.id, note: 'Every id on the copy is new. Call get_slide for them.' }), note: `Copied the slide "${src.name}"`, slideId: slide.id };
  },

  delete_slide: (project, input) => {
    const s = slideOf(project, text(input, 'slide_id'));
    if (!s.master && realSlides(project).length <= 1) fail('The course needs at least one slide.');
    pinScenes(project);
    project.slides = project.slides.filter((x) => x.id !== s.id);
    if (s.master) for (const x of project.slides) {
      if (x.masterId === s.id) delete x.masterId;
      for (const l of x.layers) if (l.masterId === s.id) delete l.masterId;
    }
    for (const q of project.quizzes ?? []) q.slideIds = q.slideIds.filter((id) => id !== s.id);
    pruneScenes(project);
    return { result: `Deleted the slide "${s.name}". Triggers on other slides that went to it now point nowhere; fix or delete them.`, note: `Deleted the slide "${s.name}"` };
  },

  add_layer: (project, input) => {
    const s = slideOf(project, text(input, 'slide_id'));
    const layer = createLayer(text(input, 'name')!);
    if (input.modal === true) layer.modal = true;
    if (input.hide_others === true) layer.hideOthers = true;
    s.layers.push(layer);
    return { result: JSON.stringify({ layer_id: layer.id }), note: `Added the layer "${layer.name}" to "${s.name}"`, slideId: s.id };
  },

  update_layer: (project, input) => {
    const { slide, layer } = findLayer(project, text(input, 'layer_id'));
    const name = text(input, 'name', false);
    if (name !== undefined) layer.name = name;
    if (typeof input.modal === 'boolean') layer.modal = input.modal;
    if (typeof input.hide_others === 'boolean') layer.hideOthers = input.hide_others;
    if (typeof input.visible_by_default === 'boolean') {
      if (slide.layers[0] === layer) fail('The base layer always shows.');
      layer.visibleByDefault = input.visible_by_default;
    }
    return { result: 'Done.', note: `Changed the layer "${layer.name}"`, slideId: slide.id };
  },

  delete_layer: (project, input) => {
    const { slide, layer } = findLayer(project, text(input, 'layer_id'));
    if (slide.layers[0] === layer) fail('The base layer cannot be deleted.');
    slide.layers.splice(slide.layers.indexOf(layer), 1);
    return { result: `Deleted the layer "${layer.name}" and the blocks on it.`, note: `Deleted the layer "${layer.name}"`, slideId: slide.id };
  },

  add_block: (project, input) => {
    const s = slideOf(project, text(input, 'slide_id'));
    const type = text(input, 'type') as BlockType;
    if (!ADDABLE.includes(type)) fail(`${type} is not a block type. The types are: ${ADDABLE.join(', ')}.`);
    // A flat slide hotspot given a 3D position or a model part: the author
    // meant a hotspot on the 3D model (Qwen3 8B mixed the two up).
    const model = type === 'hotspot' && isObject(input.props) && ('part' in input.props || (Array.isArray(input.props.position) && input.props.position.length === 3))
      ? s.layers.flatMap((l) => l.blocks).find((b) => b.type === 'model3d') : undefined;
    if (model) fail(`A hotspot block is a flat clickable area on the slide, not a hotspot on the 3D model. To add hotspots to the model, call update_block on ${model.id} with props.hotspots, for example {block_id: "${model.id}", props: {hotspots: [{id: "hCochlea", title: "Cochlea", body: "One sentence about it.", part: "cochlea"}]}}.`);
    const layerId = text(input, 'layer_id', false);
    const layer = layerId ? s.layers.find((l) => l.id === layerId) ?? fail(`"${s.name}" has no layer with the id ${layerId}.`) : s.layers[0];
    const block = createBlock(type, number(input, 'x', true)!, number(input, 'y', true)!);
    const w = number(input, 'w'); const h = number(input, 'h');
    if (w !== undefined) block.w = Math.max(1, w);
    if (h !== undefined) block.h = Math.max(1, h);
    const name = text(input, 'name', false);
    if (name) block.name = name;
    const accent = project.theme?.accent;
    if (accent && type === 'shape') Object.assign(block.props, { fill: accent, borderColor: accent });
    if (accent && type === 'button') Object.assign(block.props, { fill: accent });
    applyProps(block, input.props);
    layer.blocks.push(block);
    const variable = blockResultVariable(block);
    if (variable) project.variables.push(variable);
    return {
      result: JSON.stringify({ block_id: block.id, w: block.w, h: block.h, ...(variable ? { result_variable: { id: variable.id, name: variable.name, type: variable.type } } : {}) }),
      note: `Added ${/^[aeiou]/.test(type) ? 'an' : 'a'} ${type} block${name ? ` "${name}"` : ''} to "${s.name}"`,
      slideId: s.id
    };
  },

  put_hotspots_on_model: (project, input) => {
    const { slide, block } = findBlock(project, text(input, 'block_id'));
    if (block.type !== 'model3d') fail(`${label(block)} is a ${block.type} block, not a 3D model.`);
    const p = block.props as Model3dProps;
    const howToAdd = `This tool only moves hotspots that exist. To add hotspots, call update_block with props.hotspots, for example {block_id: "${block.id}", props: {hotspots: [{id: "hCochlea", title: "Cochlea", body: "One sentence about it.", part: "cochlea"}]}} (part: one of the model's named parts, if it has them).`;
    if (!p.hotspots.length) fail(`${label(block)} has no hotspots yet. ${howToAdd}`);
    const ids = Array.isArray(input.hotspot_ids) ? (input.hotspot_ids as unknown[]).map(String) : null;
    const unknown = ids?.filter((id) => !p.hotspots.some((h) => h.id === id)) ?? [];
    if (unknown.length) fail(`${label(block)} has no hotspot ${unknown.join(', ')}. Its hotspots are: ${p.hotspots.map((h) => `${h.id} (${h.title})`).join(', ')}. ${howToAdd}`);
    const picked = p.hotspots.filter((h) => !ids || ids.includes(h.id));
    // One with no place at all cannot go to "the nearest point": it needs a
    // part or a position first.
    const lost = picked.filter((h) => !asVec3(h.position) && typeof h.part !== 'string');
    if (lost.length) fail(`${lost.length === 1 ? 'This hotspot has' : 'These hotspots have'} no place on ${label(block)} yet: ${lost.map((h) => `${h.id} (${h.title})`).join(', ')}. Give each one part: "<part name>" or position: [x, y, z] with update_block, for example {block_id: "${block.id}", props: {hotspots: [...all the hotspots, each {id, title, body, part}]}}. Then call this again if any still float.`);
    for (const h of picked) h.snap = true;
    return {
      result: `Marked ${picked.length} hotspot${picked.length === 1 ? '' : 's'} to go on the surface of ${label(block)}.`,
      note: `Put ${picked.length === 1 ? `"${picked[0].title}"` : `${picked.length} hotspots`} on the model`,
      slideId: slide.id
    };
  },

  update_block: (project, input) => {
    const { slide, block } = findBlock(project, text(input, 'block_id'));
    for (const key of ['x', 'y', 'w', 'h'] as const) {
      const v = number(input, key);
      if (v !== undefined) block[key] = key === 'w' || key === 'h' ? Math.max(1, v) : v;
    }
    const rotation = number(input, 'rotation');
    if (rotation !== undefined) { if (rotation) block.rotation = rotation; else delete block.rotation; }
    const name = text(input, 'name', false);
    if (name !== undefined) block.name = name;
    const acc = text(input, 'acc_label', false);
    if (acc !== undefined) { if (acc) block.accLabel = acc; else delete block.accLabel; }
    applyProps(block, input.props);
    if (input.timing !== undefined && input.timing !== null) {
      if (!isObject(input.timing)) fail('timing must be an object.');
      const start = number(input.timing, 'start', true)!;
      const end = number(input.timing, 'end');
      const anim = (key: 'animIn' | 'animOut') => {
        const a = (input.timing as Input)[key];
        if (a === undefined || a === null) return undefined;
        if (!isObject(a) || typeof a.type !== 'string') fail(`${key} needs a type, such as fade.`);
        return { duration: 0.5, ease: 'power2.out', ...a } as NonNullable<Block['timing']>['animIn'];
      };
      const animIn = anim('animIn'); const animOut = anim('animOut');
      block.timing = { start: Math.max(0, start), ...(end !== undefined ? { end } : {}), ...(animIn ? { animIn } : {}), ...(animOut ? { animOut } : {}) };
      const needed = Math.max(end ?? 0, start + (animIn?.duration ?? 0) + 1);
      if (!slide.timeline) slide.timeline = { duration: Math.max(5, Math.ceil(needed)), autoAdvance: false };
      else if (slide.timeline.duration < needed && !slide.timeline.narrationSrc) slide.timeline.duration = Math.ceil(needed);
    }
    const left = isObject(input.props) && 'views' in input.props ? untriggered(slide, block) : '';
    return { result: 'Done.' + left, note: `Changed "${label(block)}" on "${slide.name}"`, slideId: slide.id };
  },

  delete_block: (project, input) => {
    const { slide, layer, block } = findBlock(project, text(input, 'block_id'));
    const drop = (blocks: Block[]): Block[] => blocks.filter((b) => b.id !== block.id).map((b) => {
      if (b.type === 'group') (b.props as { blocks: Block[] }).blocks = drop((b.props as { blocks: Block[] }).blocks);
      return b;
    });
    layer.blocks = drop(layer.blocks);
    const broken = slideTriggerIssues(slide, project).length;
    return { result: `Deleted "${label(block)}" from "${slide.name}".${broken ? ' Some triggers on this slide pointed at it; call get_slide, then fix or delete them.' : ''}`, note: `Deleted "${label(block)}" from "${slide.name}"`, slideId: slide.id };
  },

  add_variable: (project, input) => {
    const name = text(input, 'name')!.trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) fail('A variable name is letters, digits and underscores, and does not start with a digit.');
    if (project.variables.some((v) => v.name.toLowerCase() === name.toLowerCase())) fail(`There is already a variable named ${name}.`);
    const type = text(input, 'type') as Variable['type'];
    if (!['boolean', 'number', 'string'].includes(type)) fail('type must be boolean, number or string.');
    const fallback = type === 'boolean' ? false : type === 'number' ? 0 : '';
    const defaultValue = input.default_value === undefined || input.default_value === null ? fallback : checkValue(type, input.default_value, 'default_value');
    const variable: Variable = { id: uid('var'), name, type, defaultValue };
    if (input.random_min !== undefined || input.random_max !== undefined) {
      if (type !== 'number') fail('Only a number variable can start at a random number.');
      const ends = [Number(input.random_min), Number(input.random_max)];
      if (!ends.every((n) => Number.isInteger(n) && n >= 0 && n <= RANDOM_MAX)) fail('random_min and random_max are both needed, as whole numbers from 0.');
      variable.random = { min: Math.min(...ends), max: Math.max(...ends) };
    }
    project.variables.push(variable);
    return { result: JSON.stringify({ variable_id: variable.id }), note: `Added the variable ${name}` };
  },

  update_variable: (project, input) => {
    const id = text(input, 'variable_id');
    const v = project.variables.find((x) => x.id === id) ?? fail(`There is no variable with the id ${id}.`);
    const name = text(input, 'name', false)?.trim();
    if (name !== undefined) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) fail('A variable name is letters, digits and underscores, and does not start with a digit.');
      if (project.variables.some((x) => x !== v && x.name.toLowerCase() === name.toLowerCase())) fail(`There is already a variable named ${name}.`);
      v.name = name;
    }
    if (input.default_value !== undefined && input.default_value !== null) { v.defaultValue = checkValue(v.type, input.default_value, 'default_value'); delete v.random; }
    return { result: 'Done.', note: `Changed the variable ${v.name}` };
  },

  delete_variable: (project, input) => {
    const id = text(input, 'variable_id');
    const v = project.variables.find((x) => x.id === id) ?? fail(`There is no variable with the id ${id}.`);
    const users = project.slides.filter((s) => s.triggers.some((t) =>
      t.watchVariableId === id || t.conditions.some((c) => c.variableId === id) ||
      t.actions.some((a) => (a as { variableId?: string }).variableId === id || (a as { fromVariableId?: string }).fromVariableId === id)));
    if (users.length) fail(`${v.name} is still used by triggers on: ${users.map((s) => s.name).join(', ')}. Change or delete those first.`);
    project.variables = project.variables.filter((x) => x.id !== id);
    return { result: `Deleted the variable ${v.name}.`, note: `Deleted the variable ${v.name}` };
  },

  add_trigger: (project, input) => {
    const s = slideOf(project, text(input, 'slide_id'));
    const t = buildTrigger(project, s, input.trigger, uid('trg'));
    s.triggers.push(t);
    const says = describeTrigger(t, s, project);
    const src = t.hotspotId ? s.layers.flatMap((l) => l.blocks).find((b) => b.id === t.sourceBlockId) : undefined;
    const left = src ? untriggered(s, src) : '';
    return { result: JSON.stringify({ trigger_id: t.id, says }) + left, note: `Added a trigger on "${s.name}": ${says}`, slideId: s.id };
  },

  update_trigger: (project, input) => {
    const s = slideOf(project, text(input, 'slide_id'));
    const id = text(input, 'trigger_id');
    const at = s.triggers.findIndex((t) => t.id === id);
    if (at < 0) fail(`"${s.name}" has no trigger with the id ${id}.`);
    const t = buildTrigger(project, s, input.trigger, id!);
    if (s.triggers[at].enabled === false) t.enabled = false;
    s.triggers[at] = t;
    const says = describeTrigger(t, s, project);
    return { result: JSON.stringify({ says }), note: `Changed a trigger on "${s.name}": ${says}`, slideId: s.id };
  },

  delete_trigger: (project, input) => {
    const s = slideOf(project, text(input, 'slide_id'));
    const id = text(input, 'trigger_id');
    const t = s.triggers.find((x) => x.id === id) ?? fail(`"${s.name}" has no trigger with the id ${id}.`);
    const says = describeTrigger(t, s, project);
    s.triggers = s.triggers.filter((x) => x.id !== id);
    return { result: `Deleted the trigger on "${s.name}" that said: ${says}`, note: `Deleted a trigger on "${s.name}": ${says}`, slideId: s.id };
  }
};

export function isReadOnly(name: string): boolean {
  return TOOLS.find((t) => t.name === name)?.readOnly === true;
}

// Runs one tool on the project (changing it in place). Throws when the tool
// cannot do what was asked.
export function runTool(project: Project, name: string, input: unknown): ToolOutcome {
  const tool = toolNamed(name);
  const args = fixArgs(tool, input);
  // A missing slide is left to the tool, whose message lists the slides.
  const missing = (tool.input_schema.required ?? []).filter((k) => k !== 'slide' && k !== 'slide_id' && (args[k] === undefined || args[k] === null || args[k] === ''));
  try {
    if (missing.length) fail(`${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} required.`);
    return RUN[tool.name](project, args);
  } catch (e) {
    // Tell the model what a right call looks like, so it can try again.
    throw new Error(`${(e as Error).message} ${callHelp(tool)}`);
  }
}

// ---- a forgiving front door --------------------------------------------------
// Small local models get tool names and field names slightly wrong. Fix the
// safe cases instead of failing, and when it does fail, say what is right.

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function toolNamed(name: string): ToolDef {
  const want = norm(String(name ?? ''));
  const hit = TOOLS.find((t) => norm(t.name) === want);
  if (hit && RUN[hit.name]) return hit;
  const near = TOOLS.map((t) => ({ t, d: distance(norm(t.name), want) })).sort((a, b) => a.d - b.d).slice(0, 3).map((x) => x.t.name);
  return fail(`There is no tool named ${name}. Did you mean ${near.join(', ')}? The tools are: ${TOOLS.map((t) => t.name).join(', ')}.`);
}

// Other names models use for a field.
const ALIASES: Record<string, string[]> = {
  slide: ['slide_id', 'slideid', 'slide_number', 'slidenumber', 'slide_index', 'slidename', 'slide_name', 'page'],
  slide_id: ['slide', 'slideid', 'slide_number', 'slidenumber', 'slide_index', 'id'],
  block_id: ['block', 'blockid', 'id', 'object_id'],
  layer_id: ['layer', 'layerid'],
  text: ['content', 'words', 'body', 'html', 'message'],
  color: ['colour', 'border_color', 'bordercolor', 'background', 'background_color', 'fill'],
  width: ['border_width', 'borderwidth', 'thickness', 'stroke_width', 'size'],
  label: ['text', 'button_text', 'buttontext', 'title', 'name'],
  button_label: ['label', 'button_text', 'buttontext', 'button'],
  goes_to: ['target', 'destination', 'action', 'link', 'url', 'go_to', 'goto', 'to'],
  question: ['prompt', 'text', 'stem'],
  choices: ['answers', 'options'],
  correct: ['correct_answer', 'correct_answers', 'answer', 'right', 'correct_choice', 'correct_choices', 'correct_index'],
  after_slide: ['after', 'after_slide_id', 'position'],
  after_slide_id: ['after', 'after_slide'],
  font_size: ['fontsize', 'size'],
  type: ['block_type', 'blocktype', 'kind']
};

function fixArgs(tool: ToolDef, input: unknown): Input {
  let raw: unknown = input;
  // Some models send the arguments as a JSON string.
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = {}; } }
  if (!isObject(raw)) return {};
  const props = tool.input_schema.properties;
  const out: Input = {};
  const spare: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const exact = Object.keys(props).find((p) => p === k || norm(p) === norm(k));
    if (exact) out[exact] = v; else spare[norm(k)] = v;
  }
  for (const p of Object.keys(props)) {
    if (out[p] !== undefined) continue;
    const alias = (ALIASES[p] ?? []).map(norm).find((a) => spare[a] !== undefined);
    if (alias) { out[p] = spare[alias]; delete spare[alias]; }
  }
  // A lone value where a list is wanted: "correct": 1 -> [1].
  for (const [p, def] of Object.entries(props)) {
    if ((def as { type?: string }).type === 'array' && out[p] !== undefined && !Array.isArray(out[p])) {
      const v = out[p];
      out[p] = typeof v === 'string' && v.includes(',') ? v.split(',').map((x) => x.trim()).filter(Boolean) : [v];
    }
  }
  return out;
}

function callHelp(tool: ToolDef): string {
  const req = new Set(tool.input_schema.required ?? []);
  const fields = Object.keys(tool.input_schema.properties).map((k) => (req.has(k) ? `${k} (required)` : k));
  const example = /Example[^:]*: (\{.*\})\.?\s*$/.exec(tool.description)?.[1];
  return `${tool.name} takes: ${fields.join(', ') || 'nothing'}.${example ? ` A right call looks like ${example}.` : ''}`;
}

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}
