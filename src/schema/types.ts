// Core data model. Matches the v1 architecture brief with two clarifications:
// - triggers live on Slide (Storyline-style slide triggers)
// - variables live on Project (project-scoped variables)

export type BlockType =
  | 'text' | 'image' | 'statement' | 'multipleChoice'
  | 'button' | 'hotspot' | 'shape' | 'video' | 'audio' | 'textEntry'
  | 'code' | 'matching' | 'group'
  | 'fillBlank' | 'progress' | 'timer' | 'dragDrop' | 'tabs'
  | 'flashcards' | 'sequence' | 'slider' | 'checklist' | 'varDisplay'
  | 'labeledGraphic' | 'scenario' | 'results' | 'likert' | 'marker' | 'table' | 'cursor' | 'zoomRegion' | 'model3d' | 'panorama'
  | 'symbol';

export type TextAnim = 'none' | 'fadeIn' | 'typewriter' | 'wordsUp' | 'lettersUp' | 'blurIn';

export interface TextProps {
  html: string;
  fontSize: number;
  align: 'left' | 'center' | 'right';
  color?: string; // absent = stage default
  bold?: boolean; // legacy; superseded by fontWeight (bold = 700)
  fontWeight?: number; // 100..900; absent = 400 (or 700 if bold is set)
  fontFamily?: string; // Google font family name; absent = JetBrains Mono
  textAnim?: TextAnim;  // GSAP entrance animation for the text itself
  valign?: 'top' | 'center' | 'bottom'; // vertical alignment in the box
  scroll?: boolean; // show a scrollbar when text overflows the box
  // Line height multiplier. Default 1.35; PPTX import writes the deck's
  // real spacing (single spacing = 1.2) so layouts match PowerPoint.
  lineHeight?: number;
  letterSpacing?: number; // px; 0 = normal
  // Internal margins (space between the box edge and the text), in px, per
  // side. Absent sides = 0. PowerPoint calls this the internal text margin.
  inset?: { top?: number; right?: number; bottom?: number; left?: number };
  // Autofit, as in Storyline's text box options. 'shrink' makes the text
  // smaller until it fits the box; 'grow' makes the box taller (in the
  // editor) to fit the text. Absent = the box keeps its size.
  autofit?: 'shrink' | 'grow';
  columns?: number; // 2..4 newspaper columns; absent = one
  columnGap?: number; // px between columns; absent = 24
  // Text direction: turned a quarter turn either way, or letters stacked
  // one above the other. Absent = horizontal.
  direction?: 'rot90' | 'rot270' | 'stacked';
  rtl?: boolean; // right-to-left text (Arabic, Hebrew)
}

export interface ImageProps {
  src: string;
  fit: 'cover' | 'contain' | 'fill'; // fill = stretch to the box (Storyline's own behaviour)
  alt: string;
  // Clip the image to a shape. 'clipKind' uses a preset (star, hexagon...);
  // 'clipNodes' is a custom vector path from the pen tool (same editing
  // engine as custom shapes). 'clipPoints' is the legacy pen polygon
  // ("x,y x,y ...", 0..100 space) kept for old projects.
  clipKind?: ShapeKind;
  clipNodes?: PathNode[];
  clipPoints?: string;
  // Crop, flip, rounded corners and color changes. The file in src stays as
  // it is (see blocks/image/look.ts).
  look?: PictureLook;
  // Who made the picture and its license, for the author's credits list.
  // Not shown to the learner.
  credit?: string;
  // A picture placeholder from a template: the author swaps in a real picture
  // by double-clicking it or dropping a file on it. Editor hint only; the
  // player shows the picture like any other image.
  placeholder?: boolean;
  // Set on a character made in Insert > Image > Character: the generator and
  // the parts picked, so the Character dialog can reopen it. The picture in
  // src is what plays; the player never reads this.
  // states lists the state names the builder made (poses and faces), so a
  // later edit replaces those and keeps the author's own.
  character?: { generator: string; parts: Record<string, string>; colors: Record<string, string>; flip?: boolean; states?: string[] };
}

export interface PictureLook {
  crop?: VideoCrop;            // what is cut off each side
  flipH?: boolean;
  flipV?: boolean;
  corners?: [number, number];  // rounded corners, as a fraction of the shorter side: top left and bottom right, then the other two
  // grayscale: gray. color: black to the color. dark and light: Storyline's
  // theme presets, from black to a pale tint of the color, or from a deep
  // shade of it to white. preset is the name Storyline gave it, when it has one.
  recolor?: { kind: 'grayscale' | 'color' | 'dark' | 'light'; color?: string; preset?: string };
  brightness?: number;         // -100..100, 0 = as it is
  contrast?: number;           // -100..100, 0 = as it is
  blend?: { mode: 'multiply' | 'overlay'; color: string }; // a color laid over the picture
}

// One anchor of an editable vector path (0..100 space, stretched to the
// block like preset geometry). h1 is the incoming Bezier handle, h2 the
// outgoing one; both absent = a straight corner point. smooth keeps the
// handles mirrored while editing (Illustrator's smooth/corner distinction).
export interface PathNode {
  x: number;
  y: number;
  h1?: { x: number; y: number };
  h2?: { x: number; y: number };
  smooth?: boolean;
}

export interface StatementProps {
  heading: string;
  body: string;
  imageSrc?: string;
}

export interface Choice {
  id: string;
  text: string;
}

export interface MultipleChoiceProps {
  question: string;
  choices: Choice[];
  correctChoiceIds: string[];
  allowMultiple: boolean;
  feedbackCorrect: string;
  feedbackIncorrect: string;
  // Show the choices in a new random order each time the slide is entered.
  shuffle?: boolean;
  // Attempts allowed for this question; overrides Publish > Max attempts.
  // 0 = unlimited, absent = use the course setting.
  maxAttempts?: number;
  // Score by choice: each choice is worth choicePoints[id] (can be
  // negative). The question is right once the most it can earn is earned.
  scoreByChoice?: boolean;
  choicePoints?: Record<string, number>;
  // Feedback for a single choice, shown when the learner picked it.
  choiceFeedback?: Record<string, string>;
  // A survey question: no right answer, not scored. feedbackCorrect is the
  // message shown after Submit.
  survey?: boolean;
}

export interface MatchPair { id: string; left: string; right: string; }
export interface MatchingProps {
  question: string;
  pairs: MatchPair[];        // left items matched to right items
  feedbackCorrect: string;
  feedbackIncorrect: string;
  // 'connect' (default): click a left item, then a right one.
  // 'dropdown': each left item has a list of the right items.
  layout?: 'connect' | 'dropdown';
  maxAttempts?: number;
}

export interface ButtonProps {
  label: string;
  variant: 'solid' | 'outline';
  fontSize: number;
  fill?: string;      // absent = theme mint
  textColor?: string; // absent = auto contrast
  // Imported Storyline look (all optional; absent = Midline's own style).
  radius?: number;          // px; absent = 10
  letterSpacing?: number;   // px
  fontFamily?: string;
  fontWeight?: number;      // absent = 600
  // Extra shapes drawn inside the button, in percent of its box (a
  // Storyline styled button's Normal state can hold more than one shape).
  decor?: { x: number; y: number; w: number; h: number; fill: string }[];
  // Draw as a check box or radio button: a box or circle that shows the
  // Selected state, with the label beside it. A check box toggles; a radio
  // button selects (put radios in a button set so one turns the others off).
  control?: 'checkbox' | 'radio';
}

export interface HotspotProps {
  // Invisible click region at runtime. showHint draws a subtle pulse so
  // learners can discover it; off by default for true hidden hotspots.
  showHint: boolean;
  tooltip: string;
  // 'oval' clicks only inside the ellipse that fits the box. 'freeform'
  // clicks only inside the outline in `nodes`. Absent = the whole rectangle.
  shape?: 'rect' | 'oval' | 'freeform';
  // The freeform outline: anchors and Bezier handles in the block's 0..100
  // space, drawn with the pen tool (the same model as a custom shape).
  nodes?: PathNode[];
}

export type ShapeKind =
  | 'rectangle' | 'roundedRectangle' | 'ellipse' | 'triangle' | 'rightTriangle'
  | 'diamond' | 'pentagon' | 'hexagon' | 'star' | 'arrowRight' | 'arrowLeft'
  | 'arrowUp' | 'arrowDown' | 'chevron' | 'parallelogram' | 'trapezoid'
  | 'octagon' | 'plus' | 'heart' | 'lightningBolt' | 'smileyFace' | 'cloud'
  | 'sun' | 'moon' | 'heptagon' | 'decagon' | 'dodecagon' | 'database'
  | 'flowchartDocument' | 'flowchartTerminator' | 'explosion' | 'scrollHorizontal'
  | 'calloutRectangle' | 'calloutRoundRect' | 'calloutEllipse' | 'leftRightArrow'
  | 'upDownArrow' | 'quadArrow' | 'stripedRightArrow' | 'notchedRightArrow';

export interface ShapeProps {
  // Editable vector path from the pen tool (anchors + Bezier handles).
  // When set, the shape renders this path instead of its preset kind.
  nodes?: PathNode[];
  // More outlines of the same shape, from Merge shapes: holes and separate
  // pieces. Drawn together with `nodes` by the even-odd rule, so an outline
  // inside another is a hole. Only read when `nodes` is set.
  rings?: PathNode[][];
  // Legacy pen polygon ("x,y x,y ...", 0..100 space) from before the vector
  // engine; renders as straight segments (or a Catmull-Rom curve when
  // smooth). Superseded by nodes; migrated the first time it's re-edited.
  points?: string;
  smooth?: boolean;
  // Callout kinds only: where the tail points, in the same 0..100 space
  // (values outside 0..100 reach beyond the block, PowerPoint-style).
  // Absent = the classic default tail.
  tail?: { x: number; y: number };
  kind: ShapeKind;
  fill: string;
  openPath?: boolean;  // `nodes` are an open line (Storyline's open freeform): no closing segment, no fill
  noFill?: boolean;    // render with no fill (transparent) while keeping `fill`
  borderColor: string;
  borderWidth: number; // 0 = no border
  cornerRadius: number;
  // Legacy soft shadow flag (pre-v6.3). Migrated to Block.shadow on read.
  shadow?: boolean;
  isLine?: boolean;
  // Legacy line arrows (v6 and earlier): a fixed triangle at start/end.
  // Superseded by lineStart/lineEnd; the renderer migrates on the fly.
  arrow?: 'none' | 'start' | 'end' | 'both';
  // PowerPoint-style line ends: independent head/tail type and size.
  // lineStart draws at the line's first point, lineEnd at its second.
  lineStart?: LineEnd;
  lineEnd?: LineEnd;
  // Words typed into the shape, with the settings a text box has. Absent =
  // a plain shape. Lines and open paths never have any.
  text?: TextProps;
}

export type LineEndType = 'none' | 'triangle' | 'stealth' | 'open' | 'oval' | 'diamond';
export type LineEndSize = 'sm' | 'md' | 'lg';
export interface LineEnd {
  type: LineEndType;
  size?: LineEndSize; // default md; scales with the line width like PowerPoint
}

export interface VideoProps {
  src: string;
  controls: boolean;
  autoplay: boolean;
  // What starts it when autoplay is off: a click on the picture, or only a
  // trigger. Absent (older courses): the controls, a trigger or the timeline.
  startOn?: 'click' | 'trigger';
  // true: never heard. false: plays with its sound. Absent: muted when it
  // autoplays, heard otherwise.
  muted?: boolean;
  loop: boolean;
  // Still frame shown before playback (data URL or URL).
  poster?: string;
  // Clicking the picture plays or pauses it (Storyline 3.110). Only used
  // when the controls are hidden; the browser's controls already do this.
  pauseOnClick?: boolean;
  // Raw WebVTT caption text. Stored as text (not a data: URL) so it stays
  // serializable in the project and dodges the browser's CORS restriction on
  // <track> data URLs - the renderer wraps it in a Blob URL on the fly.
  captionsVtt?: string;
  captionsLabel?: string; // track label, e.g. "English"
  captionsLang?: string;  // BCP-47, e.g. "en"
  // Edits kept beside the file (Edit video): the file itself is not changed.
  trimStart?: number;   // seconds into the file where playing starts
  trimEnd?: number;     // seconds into the file where it stops
  volume?: number;      // 0..1; absent = full
  brightness?: number;  // percent; absent = 100
  contrast?: number;    // percent; absent = 100
  crop?: VideoCrop;
}

// Fractions of the frame cut from each side (0..1). ar is the file's own
// width over height, kept so the cropped picture keeps its shape.
export interface VideoCrop { l: number; t: number; r: number; b: number; ar?: number }

export interface AudioProps {
  src: string;
  controls: boolean;
  autoplay: boolean;
  label?: string;    // shown on the canvas/timeline (e.g. "Narration")
  hideInPlayer?: boolean; // narration-style: audible but no visible element
  // The words an AI voice was given to make this clip. For the author only:
  // left out of published courses.
  voiceScript?: string;
  // The script as it was when the voice said it, so the words of this clip
  // are known for certain. Gone once the sound is replaced or edited. For
  // the author only, like voiceScript.
  spoken?: string;
  // The words of the clip, for learners to read (the player's Transcript tab).
  transcript?: string;
}

export interface TextEntryProps {
  // Writes the learner's input into the bound text variable on change.
  placeholder: string;
  fontSize: number;
  multiline: boolean;
  // Numeric entry (Storyline's numeric field): only numbers can be typed,
  // and the variable holds a number (0 while empty).
  numeric?: boolean;
  // Write into this variable instead of the block's own txt_<id>_value one
  // (Storyline's text entry fields are bound to an author variable, which
  // other text then shows as %Name%).
  variableId?: string;
  // Imported Storyline look (absent = Midline's own field style).
  fill?: string;
  textColor?: string;
  fontFamily?: string;
  borderColor?: string; // 'transparent' = no line
  inset?: { top: number; right: number; bottom: number; left: number };
}

export interface CodeProps {
  // A Rise-style code block: author HTML/CSS/JS runs inside the published
  // course. JS executes IIFE-wrapped with `forge` (variables/completion
  // API) and `gsap` in scope. Never executed on the authoring canvas.
  html: string;
  css: string;
  js: string;
  // A web object instead of the code above (Storyline: Insert > Web
  // Object): a web page at an address, or a folder of files packed into the
  // course (shared/webFolder.ts). Shown in a frame.
  web?: { kind: 'url'; url: string } | { kind: 'folder'; name: string; entry: string; files: Record<string, string> };
  // Let the web object reach the course page (same origin: its storage,
  // cookies and the player). Off by default: it runs locked down.
  webTrusted?: boolean;
}

// A linked copy of a symbol (Flash's symbols, Figma's components). The
// symbol itself is a slide with masterKind 'symbol' (see engine/symbols.ts);
// its base-layer objects and their triggers show in every copy, so editing
// the symbol changes them all. The player, checks and exporters never see a
// copy: resolveMasters turns each into a plain group first.
export interface SymbolProps {
  symbolId: string;
  // The symbol's size when this copy last matched it. The copy's own w and h
  // over these give its scale, and they move together when the symbol grows.
  baseW: number;
  baseH: number;
  // This copy's own words, by the id of the object in the symbol.
  overrides?: Record<string, SymbolOverride>;
}
export interface SymbolOverride { html?: string; label?: string; text?: string }

export interface GroupProps {
  blocks: Block[];
  // Scrolling panel, as in Storyline: the group's box is a viewport and the
  // learner scrolls its children vertically. Children keep their own sizes.
  scroll?: boolean;
  panelFill?: string;
  panelBorder?: string;
}

// A mouse pointer that travels across the slide and clicks, for showing
// where to click in software. The block sits where the pointer ends.
export type CursorStyle = 'arrow' | 'hand' | 'ibeam' | 'dot';
export interface CursorProps {
  style: CursorStyle;
  color: string;
  outline: string;
  // Where it starts, in slide px from where it ends.
  fromX: number;
  fromY: number;
  duration: number;      // seconds on the way
  bend: number;          // how far the path bows, percent of its length
  click: 'none' | 'single' | 'double';
  clickColor: string;
  clickSound: boolean;
}

// A zoom region: while it is on the timeline the player zooms in to the
// box. It draws nothing itself. Only regions on the base layer count.
export interface ZoomRegionProps {
  transition: number;    // seconds to zoom in, and to zoom back out
}

// A table: rows of cells with an optional header row and header column.
// It is a real <table> in the player, so a screen reader reads it as one.
export interface TableCell {
  // Merged cells: this one covers that many columns and rows, to the right
  // and down. The cells it covers stay in the grid, unseen.
  colSpan?: number;
  rowSpan?: number;
  text: string;
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  fill?: string;  // this cell only; absent = the table's colors
  color?: string;
}
export interface TableProps {
  // Says what the table is. Read by screen readers; shown above the table
  // when showCaption is on.
  caption?: string;
  showCaption?: boolean;
  rows: TableCell[][];
  cols: number[];        // column widths as weights, one per column
  headerRow: boolean;
  headerCol: boolean;
  banded: boolean;       // every other body row tinted
  fontSize: number;      // slide px
  cellPad: number;       // slide px
  textColor: string;
  fill: string;
  headerFill: string;
  headerText: string;
  bandFill: string;
  borderColor: string;
  borderWidth: number;   // 0 = no lines
}

// A marker, as in Storyline: a small round icon that opens a label (title
// and text) beside it, on click or on hover. The block's box is the icon;
// the label floats outside it. Opening it sets mk_{blockId}_done.
export type MarkerIcon = 'plus' | 'info' | 'question' | 'pin' | 'star' | 'dot' | 'number' | 'none' | 'image';
export type MarkerLabelPos = 'auto' | 'tr' | 'tl' | 'br' | 'bl';
export interface MarkerProps {
  title: string;
  body: string;
  icon: MarkerIcon;
  iconSrc?: string;        // icon 'image': a picture fills the circle
  iconNumber?: number;     // icon 'number': 1 to 10
  color: string;           // the circle
  iconColor: string;       // the glyph on it
  openOn: 'click' | 'hover';
  labelPos: MarkerLabelPos;
  labelW: number;          // slide px
  labelH?: number;         // slide px; absent = fit the text
  labelFill: string;
  labelBorder: string;
  labelText: string;       // text color in the label
  fontSize?: number;       // label text, slide px
  pulse?: boolean;         // a soft ring until first opened
  links?: WordLink[];      // words of the title or text that are links
}
// A link on some words of plain text. `to` is a web or email address, or a
// slide link ("#slide:next", "#slide:<id>"). `nth` picks a later place where
// the same words appear (0 is the first one); without it the link goes on the
// first place where they stand as whole words.
export interface WordLink { id: string; words: string; to: string; nth?: number }

// A 360-degree picture (equirectangular, 2 to 1) the learner looks around in.
// Angles are degrees: yaw 0 is the middle of the picture and grows to the
// right, pitch 0 is the horizon and grows upward, fov is how much of the
// height is in view. Opening every pin sets pano_{blockId}_done.
export interface PanoramaProps {
  src: string;
  alt: string;
  startView: { yaw: number; pitch: number; fov: number };
  pins: { id: string; yaw: number; pitch: number; title: string; body: string; slideId?: string }[]; // slideId: a click goes there instead of opening a popup
  allowZoom: boolean;
  autoRotate: boolean;
  showControls: boolean;
  pinColor: string;
  pinText: string;
}

// Likert scale survey: statements rated on one shared scale. Not scored; each
// statement is reported as its own neutral likert interaction.
export interface LikertStatement { id: string; text: string }
export interface LikertProps {
  question: string;
  statements: LikertStatement[];
  scale: string[];
  // Shown after Submit.
  message?: string;
}

// Fill-in-the-blank: a prompt (use ___ to show the blank) and an input the
// learner types into; scored against acceptable answers on Check. Sets
// fb_{blockId}_correct like MC's variable.
export interface FillBlankProps {
  question: string;
  correctAnswers: string[]; // any match passes
  caseSensitive?: boolean;
  fontSize: number;
  feedbackCorrect: string;
  feedbackIncorrect: string;
  // When set, the answer is a number checked against this rule and
  // correctAnswers is ignored.
  numeric?: NumericRule;
  maxAttempts?: number;
  // Word bank (Storyline's Word Bank question): when set, learners drag or
  // pick a word into the blank instead of typing. The bank holds the first
  // accepted answer plus these other words, shuffled.
  wordBank?: string[];
  // A survey question (short answer, or how many with numeric): any answer
  // is accepted and recorded, not scored.
  survey?: boolean;
  // With survey: an essay, a large box for a long answer (Storyline's Essay
  // survey question). Sent to the LMS as long-fill-in.
  essay?: boolean;
}

export type NumericOp = 'eq' | 'ne' | 'between' | 'gt' | 'gte' | 'lt' | 'lte';
// between is inclusive of both a and b.
export interface NumericRule { op: NumericOp; a: number; b?: number; }

// Progress widget: a bar or ring driven by course progress (viewed slides)
// or a 0..100 number variable.
export interface ProgressProps {
  labelStyle?: LabelStyle;
  source: 'course' | 'variable';
  variableId?: string;
  color?: string;      // absent = player accent
  showLabel: boolean;
  shape: 'bar' | 'ring';
}

// Timer widget: counts up, or down from `seconds`. A countdown sets
// timer_{blockId}_done = true at zero so triggers can react.
export interface TimerProps {
  mode: 'countup' | 'countdown';
  seconds: number;
  fontSize: number;
  autoStart: boolean;
  color?: string;
}

// Drag-and-drop: draggable items each belong to a target (drop zone).
// Learners drag items into zones; scored on Check. Sets dd_{blockId}_correct.
export interface DragDropItem { id: string; text: string; targetId: string }
export interface DragDropTarget { id: string; label: string }
export interface DragDropProps {
  question: string;
  items: DragDropItem[];
  targets: DragDropTarget[];
  feedbackCorrect: string;
  feedbackIncorrect: string;
  maxAttempts?: number;
}

// Tabs / accordion: a set of labeled panels of HTML content. 'tabs' shows a
// tab strip with one panel visible; 'accordion' stacks expandable sections.
export interface TabPanel { id: string; label: string; html: string }
export interface TabsProps {
  labelStyle?: LabelStyle;
  layout: 'tabs' | 'accordion';
  panels: TabPanel[];
  accent?: string;
  fontSize: number;
}

// Flashcards: a grid of flip cards (Rise-style). Flipping every card once
// sets fc_{blockId}_done so triggers can gate progress on it.
export interface Flashcard { id: string; front: string; back: string }
export interface FlashcardsProps {
  cards: Flashcard[];
  columns: number; // grid columns; rows follow from the card count
  accent?: string; // card back color; absent = theme mint
}

// Sequence: put the steps in order. Items are STORED in the correct order;
// the runtime shuffles them for the learner. Scored on Check into
// seq_{blockId}_correct.
export interface SequenceItem { id: string; text: string }
export interface SequenceProps {
  question: string;
  items: SequenceItem[];
  feedbackCorrect: string;
  feedbackIncorrect: string;
  // 'arrows' (default): move rows up and down. 'dropdown': pick a position
  // number for each item.
  layout?: 'arrows' | 'dropdown';
  maxAttempts?: number;
  // A ranking survey: the learner's order is recorded, not scored.
  survey?: boolean;
}

// Slider: a labeled range input. Every change writes the number variable
// slider_{blockId}_value, so triggers can react with gt/lt/between.
// Text style for a widget's label; every field optional (absent = default).
export interface LabelStyle {
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  italic?: boolean;
  color?: string;
}

export interface SliderLook {
  thumb?: string; thumbLine?: string; thumbLineWidth?: number;
  track?: string; trackLine?: string; trackLineWidth?: number;
  // Pictures (data URLs) drawn on the thumb and the track, as Storyline does
  // with a picture fill. In a state, '' means its color shows and not the
  // picture that Normal has.
  thumbImage?: string; trackImage?: string;
}
export interface SliderProps {
  labelStyle?: LabelStyle;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  showValue: boolean;
  // 'dial' draws a knob the learner turns, as in Storyline. Absent = bar.
  kind?: 'bar' | 'dial';
  // Dial only: how far the knob turns from min to max, in degrees, centered
  // on 12 o'clock (Storyline's rotation, 150 to 360). Absent = 270.
  sweep?: number;
  // Dial only: knob and arc color. Absent = the course accent.
  color?: string;
  // Dial only: a picture that turns as the knob, in place of the drawn one
  // (Storyline's Convert to Dial on a picture). It fills the block and turns
  // about its center by the pointer's angle plus knobTurn degrees, so
  // knobTurn is the picture's turn when the pointer is at 12 o'clock.
  knobImage?: string;
  knobTurn?: number;
  // Dial only: a shape that turns as the knob, with the words on it
  // (Storyline's Convert to Dial on a shape). Turned like knobImage.
  knobShape?: ShapeProps;
  // Writes this course variable instead of slider_{blockId}_value, and
  // starts from its value (Storyline binds sliders and dials this way).
  variableId?: string;
  // Bar only: its own artwork, as a Storyline slider has. The thumb is the
  // knob the learner drags; line widths are slide pixels. Absent = the
  // browser's slider in Midline's colors.
  // hover and disabled hold what changes in those states (Storyline's
  // Hover and Disabled states of a slider).
  // states: the same for its other states, by state ('selected', 'visited',
  // 'down', or 'custom:' and the author's own name).
  look?: SliderLook & { hover?: SliderLook; disabled?: SliderLook; states?: Record<string, SliderLook> };
  // Bar only: just the track and thumb, with no label row or min and max
  // under it (how Storyline draws a slider).
  bare?: boolean;
}

// Checklist: tick items off; all checked sets cl_{blockId}_done (and
// unchecking clears it), the classic "confirm the steps" gate.
export interface ChecklistItem { id: string; text: string }
export interface ChecklistProps {
  labelStyle?: LabelStyle;
  title: string;
  items: ChecklistItem[];
}

// Labeled graphic (Rise-style): an image with numbered marker pins; clicking
// a pin opens a popup card. Opening every pin once sets lg_{blockId}_done.
export interface GraphicMarker {
  id: string;
  x: number; // percent 0..100 of block width
  y: number; // percent 0..100 of block height
  title: string;
  body: string;
}
export interface LabeledGraphicProps {
  src: string;             // background image; empty = neutral surface
  fit: 'cover' | 'contain';
  markers: GraphicMarker[];
}

// 3D model: a glTF / GLB, OBJ, STL or FBX file rendered with three.js.
// Positions and views are in model space (the model centred on the origin
// and scaled to radius 1), so they hold when the block is resized.
export interface Model3dHotspot {
  id: string;
  title: string;
  body: string;
  position: [number, number, number];
  // false: clicking it runs its triggers only, no title and text popup.
  // Absent = the popup shows.
  popup?: boolean;
  // Plays when the learner clicks the hotspot (a data URL or an address).
  audio?: string;
  // Set when the position came from somewhere that cannot see the model (the
  // AI assistant): the editor moves it onto the surface, then clears this.
  snap?: boolean;
  // Set by the AI assistant: the named part of the model (as the engine
  // lists them) the hotspot belongs on. The editor puts it on that part's
  // surface, then clears this.
  part?: string;
}
// How the hotspot pins look, for the whole model. Absent fields = the
// defaults: mint, medium, circle, numbered.
export interface Model3dPinStyle {
  color?: string;
  size?: 'small' | 'medium' | 'large';
  shape?: 'circle' | 'square' | 'diamond';
  // name = a small dot with the hotspot's name beside it; numberName = the
  // numbered pin with the name beside it.
  label?: 'number' | 'name' | 'numberName' | 'plus' | 'dot';
  popup?: 'beside' | 'corner';                   // where a hotspot's popup opens; absent = beside its pin
  // How learners see which hotspots they have opened: a check on each opened
  // pin, a count ("2 of 5 viewed"), both, or neither. Absent = both.
  viewed?: 'both' | 'check' | 'count' | 'off';
}
// yaw and pitch in degrees; zoom is the camera's distance (1 frames the
// whole model, smaller is closer: 0.45 to 3 looking at the centre). target
// is a point in model space the camera looks at and turns round; with one,
// zoom goes down to 0.08, so a view can close in on one part.
export interface Model3dView { yaw: number; pitch: number; zoom: number; target?: [number, number, number] }
export interface Model3dNamedView extends Model3dView {
  id: string;
  name: string;
  // Set when the AI assistant made the view to face this hotspot: the editor
  // finds a camera angle the model does not block, then clears this.
  aim?: string;
}
// A camera move on the slide timeline: at `at` seconds the camera flies to a
// saved view over `duration` seconds. viewId '' = the start view.
export interface Model3dCameraMove { id: string; at: number; viewId: string; duration: number }
export interface Model3dProps {
  src: string;                                    // data URL or URL; empty = placeholder
  format?: 'glb' | 'gltf' | 'obj' | 'stl' | 'fbx'; // absent = sniffed from the file
  fileName?: string;
  alt: string;                                    // what the model shows, for screen readers
  color?: string;                                 // OBJ / STL material colour
  lighting: 'studio' | 'soft' | 'dramatic' | 'flat';
  exposure?: number;                              // 1 = normal
  background?: string;                            // absent = transparent
  startView: Model3dView;
  views: Model3dNamedView[];                      // named camera views for triggers
  cameraMoves?: Model3dCameraMove[];              // timed on the slide clock; absent = none
  allowOrbit: boolean;
  allowZoom: boolean;
  allowPan?: boolean;                             // slide it side to side and up and down; absent = off
  autoRotate: boolean;
  autoRotateSpeed?: number;                       // degrees per second; absent = 20
  animation?: string;                             // clip name; absent = the first clip
  animationAutoplay: boolean;
  animationLoop: boolean;
  showControls: boolean;                          // reset view and pause buttons in the player
  showNavCube?: boolean;                          // a view cube (and zoom buttons) for learners
  allowLargeView?: boolean;                       // learners can open the model in a large window
  hotspots: Model3dHotspot[];
  pinStyle?: Model3dPinStyle;
}

// Branching scenario: passages of dialogue/story, each with choice buttons
// jumping to another passage (or ending). Reaching an ending sets
// sc_{blockId}_done; the chosen path is reported for tracking.
export interface ScenarioChoice { id: string; label: string; targetId: string } // targetId '' = end
export interface ScenarioPassage {
  id: string;
  speaker?: string;
  text: string;
  choices: ScenarioChoice[]; // empty = ending passage
}
export interface ScenarioProps {
  passages: ScenarioPassage[]; // passages[0] is the start
}

// Score / value display: a stat tile showing one live reference - a project
// variable by name or a built-in (Score, ProgressPercent, SlideNumber...).
// The player re-renders on every runtime change, so it tracks live.
export interface VarDisplayProps {
  labelStyle?: LabelStyle;
  reference: string;   // variable name or built-in reference name
  label: string;       // caption under the value; empty = value only
  prefix?: string;     // e.g. "$"
  suffix?: string;     // e.g. "%", "pts"
  fontSize: number;    // value size; the caption scales from it
  color?: string;      // value color; absent = theme mint
  align: 'left' | 'center' | 'right';
  tile: boolean;       // true = card with border; false = bare text
}

// Results: the learner's score against the pass mark, with a pass or fail
// message. Reads the course score (from Calculate from answers or a Set score
// trigger) and the pass mark from Publish settings, so there is nothing to wire.
export interface ResultsProps {
  labelStyle?: LabelStyle;
  // The quiz this card shows (Project.quizzes). Absent = the course score.
  quizId?: string;
  heading: string;
  passMessage: string;
  failMessage: string;
  noScoreMessage: string; // shown until a score exists
  showPassMark: boolean;
  fontSize: number;       // score size
  align: 'left' | 'center' | 'right';
  // Buttons under the score, as on a Storyline results slide.
  showReview?: boolean;   // walk the questions again, read only
  showRetry?: boolean;    // reset results and go back to the first question
  showPrint?: boolean;    // print the results
  reviewLabel?: string;
  retryLabel?: string;
  printLabel?: string;
  // A Storyline result slide opened in Midline: the slide draws its own
  // score text and shows its own pass / fail layers, so this card draws
  // nothing. It still makes the slide the quiz's result slide (Save as
  // Storyline writes Storyline's result object here, pointing at these
  // layers, and the score is reported from this slide).
  quiet?: boolean;
  passLayerId?: string;
  failLayerId?: string;
}

export type BlockProps =
  | TextProps | ImageProps | StatementProps | MultipleChoiceProps
  | ButtonProps | HotspotProps | ShapeProps | VideoProps | AudioProps
  | MatchingProps
  | TextEntryProps | CodeProps | GroupProps | SymbolProps
  | FillBlankProps | ProgressProps | TimerProps | DragDropProps | TabsProps
  | FlashcardsProps | SequenceProps | SliderProps | ChecklistProps | VarDisplayProps
  | LabeledGraphicProps | ScenarioProps | ResultsProps | LikertProps | MarkerProps | TableProps | CursorProps | ZoomRegionProps | Model3dProps | PanoramaProps;

// One entry per EFFECT; direction is an option, not a separate animation.
// Legacy per-direction values (slideUp, wipeUp, flipX...) still parse -
// normalizeAnimSpec() in engine/timeline maps them onto these.
export type AnimType =
  | 'none' | 'fade'
  | 'slide'   // directional slide + fade (direction, distance)
  | 'rise'    // PowerPoint-style Rise: long decelerating travel (direction up/down, distance)
  | 'wipe'    // directional reveal (direction)
  | 'flip'    // 3D flip (direction picks the axis: up/down = X, left/right = Y)
  | 'zoom' | 'zoomOut'
  | 'blur'    // resolves from a blur (distance = max blur radius in px)
  | 'spin' | 'bounceIn' | 'popRotate'
  | 'grow'     // scales up from nothing
  | 'stretch'  // unfolds horizontally
  | 'collapse' // unfolds vertically
  | 'drop'     // falls in from above (distance; pair with a bounce ease)
  | 'swivel'   // full Y-axis turn while fading in
  | 'whipIn'   // fast angled swing-in (direction left/right, distance)
  | 'flyCorner' // slides in diagonally from a corner (direction = the corner)
  | 'roll';    // rolls in from the side with a spin (direction left/right)

// Legacy stored values from projects saved before the consolidation.
export type LegacyAnimType =
  | 'slideUp' | 'slideDown' | 'slideLeft' | 'slideRight'
  | 'wipeUp' | 'flipX' | 'flipY';

export type AnimDirection =
  | 'up' | 'down' | 'left' | 'right'
  | 'upLeft' | 'upRight' | 'downLeft' | 'downRight'; // corners (fly-in)

export interface AnimSpec {
  type: AnimType | LegacyAnimType;
  duration: number; // seconds
  ease: string;     // GSAP ease name, e.g. 'power2.out'
  direction?: AnimDirection; // slide/rise/wipe/flip; each type has a default
  distance?: number;         // px travel for slide/rise (defaults per type)
}

export interface BlockTiming {
  start: number;      // seconds into the slide timeline
  end?: number;       // absent = stays until the timeline ends
  animIn?: AnimSpec;
  animOut?: AnimSpec;
  // Additional entrance/exit effects that play TOGETHER with animIn/animOut
  // (e.g. fade + spin + zoom). Each has its own duration/ease, all anchored to
  // the block's start (entrances) or end (exits). Composited by the timeline.
  animInStack?: AnimSpec[];
  animOutStack?: AnimSpec[];
  // The words come in one paragraph at a time, each with animIn: when each
  // one starts, in seconds after `start` (see shared/paragraphs.ts).
  paragraphs?: number[];
}

// A block travelling along a curve over the slide timeline. Stored as a
// preset + one control vector (px offset of the draggable handle from the
// block's authored position); the polyline is generated on demand.
export interface MotionPath {
  // curve: a smooth line through `points`; freeform: straight segments
  // through them (Storyline's Curve and Freeform paths).
  preset: 'line' | 'arc' | 'circle' | 'curve' | 'freeform';
  vector: { x: number; y: number };
  // curve / freeform: the points after the start, as px offsets from the
  // block's authored position. The last one is also kept in `vector`.
  points?: { x: number; y: number }[];
  // arc: how far it bows, as a fraction of the chord (start to end). Positive
  // bows to the right of the direction of travel on screen (clockwise side),
  // negative to the left. Missing = 0.2, Midline's default arc.
  depth?: number;
  // Turn the object to follow the path's direction (Orient shape to path).
  orient?: boolean;
  // Travel the path from its end back to its start.
  reverse?: boolean;
  // Go to the end, then come back the same way (doubles the time).
  autoReverse?: boolean;
  // Triggered paths: each play starts from wherever the object is now, so
  // playing it again moves it further (Relative start point).
  relativeStart?: boolean;
  start: number;    // seconds into the slide timeline
  duration: number; // seconds to traverse the path
  ease: string;
  loop?: boolean;
  // When true the block does NOT travel automatically on the timeline; it
  // waits at its start position until a `playMotion` trigger fires. Lets an
  // author drive movement from a click/variable instead of the clock.
  trigger?: boolean;
}

export interface Block {
  id: string;
  type: BlockType;
  name?: string; // author label; falls back to a humanized type
  // What Change design made of it: 'title', 'item-2-body', or 'decor' for a
  // panel or number it drew. Lets the next design read the slide exactly.
  role?: string;
  // A picture that a design cropped to fill a place: its size and fit before,
  // so another design can show all of it again.
  uncropped?: { w: number; h: number; fit: ImageProps['fit']; clipKind?: ShapeKind };
  // Flip cards, pins and questions that Change design made from the words on
  // a slide: those words as they were, links and bold included, one entry for
  // each card. Used to put them back while the card still says the same.
  madeFrom?: { points: { title?: string; body: string[] }[]; picture?: { w: number; h: number; props: ImageProps } };
  // The object's id in a course Storyline publishes (data-model-id), when it
  // came from a .story file. Scripts there find objects by it. Never saved back.
  storyId?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  props: BlockProps;
  timing?: BlockTiming; // absent = visible for the whole slide (v1/v2 projects)
  // Content zoom, 1 = normal. The block keeps its box; what is drawn inside
  // is scaled. Used for quiz blocks on large slides, whose text is a fixed size.
  scale?: number;
  // Visual overrides per interactive state (Storyline model). Defined
  // states also switch behavior on: a 'selected' style makes clicks
  // toggle selection; a 'visited' style marks the block after first click.
  stateStyles?: Partial<Record<StyledState, StateStyle>>;
  // Screen-reader exposure. Default (undefined) = auto: exposed only if the
  // block carries text/alt; decorative blocks stay hidden. 'include'/'exclude'
  // force it. accLabel overrides the announced text.
  aria?: 'auto' | 'include' | 'exclude';
  accLabel?: string;
  // Audio attached to the block (an uploaded file or a Kokoro bake). Plays
  // through the same file-based pipeline as audio blocks: on a timeline it
  // follows the slide clock from the block's start; otherwise it plays when
  // the block appears. playAudio/pauseAudio triggers target it too.
  audio?: { src: string };
  // Looping attention animation (GSAP), independent of the timeline.
  emphasis?: 'none' | 'pulse' | 'bounce' | 'shake' | 'float' | 'wobble' | 'tada' | 'heartbeat' | 'glow';
  // Grouping: blocks sharing a groupId select and move together. (Deprecated, migrated to type: 'group')
  groupId?: string;
  // Timeline authoring visibility (eye icon toggle)
  editorHidden?: boolean;
  // Authoring lock (timeline padlock): a locked block can be selected and
  // inspected but not moved, resized, nudged, deleted, or retimed until
  // unlocked. Editor-only concept; the player ignores it.
  locked?: boolean;
  // Rotation in degrees, clockwise, around the block center. Rendered in
  // the editor and the player alike.
  rotation?: number;
  // PowerPoint-style shadow (outer or inner). Replaces the old boolean
  // ShapeProps.shadow, which migrates to a default spec on read.
  shadow?: ShadowSpec;
  // PowerPoint-style reflection: a mirrored, fading copy below the block.
  reflection?: ReflectionSpec;
  // A colored light around the outline, and edges that fade out over this
  // many px (Storyline's Glow and Soft Edges).
  glow?: GlowSpec;
  softEdge?: number;
  // Travels along a curve over the slide timeline (see MotionPath).
  motion?: MotionPath;
  // The author's own states by name, each with its look. A trigger sets one
  // as `custom:<name>`.
  customStates?: Record<string, StateStyle>;
  // The state it starts in each time its slide starts (Storyline's initial
  // state): a gauge that starts Disabled, a light that starts at "Fill 35".
  // Absent = normal. Hidden starts are blockVisible, not this.
  initialState?: Exclude<BlockState, 'hidden' | 'hover' | 'down'>;
  // Freeform drag (Storyline's drop triggers): when a trigger drags this
  // block over or drops it on another object, the learner can drag it.
  // returnIfMissed sends it back when dropped anywhere but a named target;
  // snap centres it on the target it is dropped on.
  drag?: { returnIfMissed?: boolean; snap?: boolean };
  // Button set (Storyline's): clicking one member selects it and returns the
  // others on the slide with the same set name to Normal.
  buttonSet?: string;
}

export interface GlowSpec {
  color: string;   // hex
  opacity: number; // 0..1
  size: number;    // px it reaches past the outline
}

// A mirrored reflection hugging one edge of the block (CSS -webkit-box-reflect).
export interface ReflectionSpec {
  opacity: number;  // 0..1 strength nearest the block
  size: number;     // 0..1 fraction of the reflection that is visible before fading out
  distance: number; // px gap between the block and its reflection
  // Which edge the mirrored copy attaches to. Absent = 'below' (the classic
  // PowerPoint/dock reflection), for projects saved before this was added.
  direction?: 'below' | 'above' | 'left' | 'right';
}

// PowerPoint shadow model: dir/dist polar offset, blur, color+alpha.
// angle is degrees clockwise from +x (PowerPoint's dir / 60000).
export interface ShadowSpec {
  inner?: boolean;   // inner shadow instead of the default outer
  color: string;     // hex
  opacity: number;   // 0..1
  blur: number;      // px
  distance: number;  // px
  angle: number;     // deg
  spread?: number;   // px, used where box-shadow renders (rect bodies)
}

export interface Layer {
  id: string;
  name: string;
  visibleByDefault: boolean;
  // Modal layer (the lightbox equivalent): while it is showing, the slide
  // behind it is dimmed and can't be clicked or tabbed to.
  modal?: boolean;
  // Authoring lock for the whole layer (see Block.locked).
  locked?: boolean;
  blocks: Block[];
  // A feedback master (a master slide of kind 'feedback') whose objects show
  // under this layer's own. Not used on the base layer.
  masterId?: string;
  // Own timeline (Storyline-style). It starts from 0 the moment the layer is
  // revealed; while the layer is up, the player's seekbar/play controls drive
  // THIS timeline and the layer's blocks schedule against it. narrationSrc
  // makes the layer's audio the clock, exactly like the slide timeline.
  timeline?: SlideTimeline;
  // While this layer is visible, pause the base timeline (resumes on hide).
  pauseBase?: boolean;
  // Storyline's layer properties. hideOthers: showing this layer hides every
  // other non-base layer. hideBase: the base layer's objects are hidden while
  // this layer shows. blockBase: layers under this one can't be clicked or
  // tabbed to, like a modal layer but without dimming them.
  hideOthers?: boolean;
  hideBase?: boolean;
  blockBase?: boolean;
  // How the layer comes in when it is shown, and over how many seconds
  // (absent = 0.5). Absent transition = it is simply there. Morph moves what
  // is also on the base layer to its place here; the rest fades in.
  transition?: LayerTransition;
  transitionSeconds?: number;
  // Storyline's "When revisiting": 'resume' picks the layer's own timeline
  // up where it was when the layer last closed; absent or 'reset' starts it
  // from 0 every time it is shown.
  revisit?: 'reset' | 'resume';
  // false locks the seekbar while this layer's own timeline drives it
  // (Storyline's "Allow seeking" box). Absent = the course seekbar setting.
  allowSeek?: boolean;
  // The layer's own narration script (separate from the slide's speaker
  // notes), baked into layer.timeline.narrationSrc.
  notes?: string;
}

export type VariableValue = string | number | boolean;

export interface Variable {
  id: string;
  name: string;
  type: 'boolean' | 'number' | 'string';
  defaultValue: VariableValue;
  // Numbers only: start at a random whole number from min to max each time the
  // course is opened, instead of at defaultValue (shared/randomVariable.ts).
  random?: { min: number; max: number };
}

export type TriggerEvent =
  | 'onClick' | 'onSlideLoad' | 'onVariableChange' | 'onTimelineEnd' | 'onTimelineStart'
  | 'onBlockEnters'        // the block's timeline bar starts (enters the frame)
  | 'onAnimationComplete'  // the block's animate-in finishes
  | 'onBlockExits'         // the block's timeline bar ends (it leaves, or the slide timeline ends)
  | 'onStateAll'           // every watched block reached the watched state
  | 'onHover'              // pointer enters the source block
  | 'onMouseLeave'         // pointer leaves the source block
  | 'onDoubleClick'        // source block double-clicked
  | 'onCuePoint'           // the timeline playhead crosses a named cue
  | 'onSubmit'             // the player Submit button
  | 'onKeyPress'           // a keyboard key (Trigger.key) is pressed on this slide
  | 'onNext'               // the player Next button; replaces going to the next slide
  | 'onBack'               // the player Back button; replaces going to the previous slide
  | 'onDragOver'           // the source block is dragged over targetBlockId
  | 'onDropOn'             // the source block is dropped on targetBlockId
  | 'onIntersect'          // the source block starts to overlap targetBlockId
  | 'onIntersectEnd'       // the source block stops overlapping targetBlockId
  | 'onEntersSlide'        // the source block moves onto the slide's visible area (Storyline: object enters the slide)
  | 'onLayerShown'         // a layer (Trigger.layerId) is shown
  | 'onMediaEnd'           // the source audio or video block plays to its end
  | 'onLoseFocus'          // keyboard focus leaves the source block (a text field, say)
  | 'onRightClick'         // source block right-clicked (or long-pressed on touch)
  | 'onClickOutside'       // a click lands anywhere on the slide outside the source block
  | 'onMouseLeaveSlide'    // the pointer leaves the slide
  | 'onSwipe'              // a touch swipe on the slide (Trigger.swipeDir); replaces swipe navigation
  | 'onTimelineTime';      // the slide timeline reaches Trigger.time seconds

// Persistent block states an author or trigger can set. hover/down are
// transient pointer states handled by the player, never stored here.
// Hover and Down can also be set by a trigger (Storyline does this), which
// holds the look until another state is set.
// A custom state is `custom:<name>`, styled by Block.customStates[name]
// (Storyline lets authors add their own states, "Checked" or "Not met").
export type BlockState = 'normal' | 'selected' | 'visited' | 'disabled' | 'hidden' | 'hover' | 'down' | `custom:${string}`;
export type TransientState = 'hover' | 'down';
export type StyledState = Exclude<BlockState, 'normal' | 'hidden' | `custom:${string}`> | TransientState;

export interface StateStyle {
  fill?: string;
  borderColor?: string;
  textColor?: string;
  opacity?: number;
  // Looping attention animation that runs while this state is active (e.g. a
  // button that pulses on hover). Overrides the block's base emphasis for the
  // duration of the state; clears back to it when the state ends.
  emphasis?: 'none' | 'pulse' | 'bounce' | 'shake' | 'float' | 'wobble' | 'tada' | 'heartbeat' | 'glow';
  // A styled button's own shapes for this state, drawn in place of its
  // decor (a hover bar that wipes across). Box in percent of the button;
  // wipeIn / wipeOut name the side a wipe starts from / travels to.
  decor?: StateDecor[];
  // A picture's own picture for this state (a character's pose or face),
  // shown in place of ImageProps.src. Storyline keeps a picture per state
  // the same way.
  src?: string;
  // A picture's look in this state, in place of ImageProps.look ({} = none).
  look?: PictureLook;
  // The glow in this state. Absent = the block's own, null = none.
  glow?: GlowSpec | null;
}

export interface StateDecor {
  x: number; y: number; w: number; h: number; fill: string;
  wipeIn?: WipeSide; wipeOut?: WipeSide; dur?: number;
}
export type WipeSide = 'l' | 'r' | 't' | 'b';

export type ConditionOperator =
  | 'eq' | 'ne' | 'gt' | 'lt' | 'gte' | 'lte' | 'contains'
  | 'notContains' | 'startsWith' | 'endsWith' | 'between' | 'isEmpty' | 'notEmpty'
  // Text equal / not equal ignoring case (Storyline's eqIgnore / noteqIgnore).
  | 'eqIgnoreCase' | 'neIgnoreCase';

export interface Condition {
  variableId: string;
  // Block-state condition: when blockId is set, the condition tests the
  // block's CURRENT STATE (blockState, default 'visited') instead of a
  // variable - "hotspot 1 is visited". operator 'ne' negates ("is not").
  blockId?: string;
  blockState?: BlockState;
  // Score condition: when true, the condition tests the course score (0 to
  // 100, 0 before anything is scored) with a number operator and `value`.
  // This is how a result slide shows its pass or fail layer.
  score?: boolean;
  // With score: one quiz's score (Project.quizzes) instead of the course's.
  quizId?: string;
  // Built-in condition: the name of a Storyline built-in variable
  // (Project.Progress, Slide.ElapsedTime ...; see engine/builtins.ts),
  // compared with `value` like a variable. variableId is '' then.
  builtIn?: string;
  // Older v1 projects stored { equals }. The runtime and UI treat a missing
  // operator as 'eq' with `value` falling back to `equals` for migration.
  operator?: ConditionOperator;
  value?: VariableValue;
  value2?: VariableValue; // upper bound for 'between'
  // Compare with another variable's current value instead of `value`
  // (Storyline's "Score >= PassMark": dataType="var").
  compareVariableId?: string;
  equals?: VariableValue;
}

export type Action =
  | { type: 'showLayer'; layerId: string }
  | { type: 'hideLayer'; layerId: string }
  | { type: 'showBlock'; blockId: string }
  | { type: 'hideBlock'; blockId: string }
  | { type: 'goToSlide'; slideId: string }
  | { type: 'goToScene'; sceneId: string }
  | { type: 'setVariable'; variableId: string; value: VariableValue }
  | { type: 'adjustVariable'; variableId: string; delta: number }
  | { type: 'completeCourse' }
  | { type: 'setScore'; score: number }
  | { type: 'setState'; blockId: string; state: BlockState }
  // `hidden` takes the button off the player bar (Storyline's Hidden state)
  // rather than greying it out; it only applies while `enabled` is false.
  | { type: 'setPlayerButton'; button: 'next' | 'back' | 'submit'; enabled: boolean; hidden?: boolean }
  | { type: 'playAudio'; blockId: string }
  | { type: 'pauseAudio'; blockId: string }
  // playAudio / pauseAudio work on video blocks too; stop also rewinds.
  | { type: 'stopMedia'; blockId: string }
  // The course's background audio. Stop goes back to the first track.
  | { type: 'backgroundAudio'; op: BackgroundAudioOp }
  // Move keyboard focus (and the screen reader) to a block.
  | { type: 'setFocus'; blockId: string }
  // Storyline's other variable operations. multiply, divide and modulus use
  // `value`; random picks a whole number from `value` to `max` inclusive;
  // toggle flips a true/false variable; copy takes `fromVariableId`'s value.
  | { type: 'mathVariable'; variableId: string; op: VariableMathOp; value?: number; max?: number; fromVariableId?: string }
  | { type: 'pulseBlock'; blockId: string; emphasis: 'pulse' | 'bounce' | 'shake' | 'float' }
  | { type: 'playMotion'; blockId: string }
  | { type: 'pauseTimeline' }
  | { type: 'resumeTimeline' }
  | { type: 'seekTimeline'; seconds: number }
  | { type: 'openUrl'; url: string }
  | { type: 'openFile'; resourceId: string }    // open a file packed under Resources (Storyline: Jump to file)
  // Opens the learner's mail app with a new message (a mailto: link).
  | { type: 'sendEmail'; to: string; subject?: string; body?: string }
  | { type: 'toggleBlock'; blockId: string }
  | { type: 'restartTimeline' }
  | { type: 'nextSlide' }          // the slide after this one (no-op on the last)
  | { type: 'prevSlide' }          // the slide before this one (no-op on the first)
  | { type: 'restartSlide' }       // re-enter this slide: layers, states and timeline start over
  | { type: 'resetBlock'; blockId: string }       // back to its authored visibility and state
  | { type: 'resetVariable'; variableId: string } // back to its default value
  | { type: 'executeJs'; code: string; sourceBlockId?: string } // run author JavaScript (forge, gsap and Storyline's API in scope); sourceBlockId is set by the runtime, never saved
  | { type: 'exitCourse' }
  // Grade the question on this slide. For questions built from ordinary
  // blocks and triggers (a Storyline freeform question, say), which have no
  // quiz block to do it. One question per slide.
  | { type: 'markCorrect' }
  | { type: 'markIncorrect' }
  // Grade this slide's freeform question (Slide.question) now, as the
  // player's Submit does. For an author's own Submit button.
  | { type: 'submitQuestion' }
  | { type: 'resetQuiz'; quizId?: string }             // reset results: forget every answer, attempt and the score (a "Play again" button)
  | { type: 'submitResults'; quizId?: string }         // score the quiz now from the answers given so far (Storyline's Submit results)
  | { type: 'reviewResults'; quizId?: string }         // walk the question slides again, read only, each showing how it was answered
  | { type: 'printResults'; quizId?: string }          // print the score and each question's result
  | { type: 'printSlide' }                              // print the page as it is (Storyline: Print slide)
  | { type: 'openLightbox'; slideId: string }  // show a lightbox slide as a popup over this one
  | { type: 'closeLightbox' }
  // Drive a 3D model block. goToView takes viewId (absent = the start view);
  // rotate turns the model by `degrees` around its vertical axis; play takes
  // an optional clip name.
  | { type: 'model3d'; blockId: string; op: Model3dOp; viewId?: string; degrees?: number; clip?: string };

export type Model3dOp = 'goToView' | 'rotate' | 'playAnimation' | 'pauseAnimation' | 'autoRotateOn' | 'autoRotateOff' | 'reset';        // save progress, end the session, close the window if allowed

export type ActionType = Action['type'];

// Audio that plays behind the whole course, across slides (Storyline's
// Background audio): the tracks in order.
export interface BackgroundTrack { id: string; name: string; src: string }
export interface BackgroundAudio {
  tracks: BackgroundTrack[];
  volume: number;          // 0..1
  loop: boolean;           // start over after the last track
  fade: boolean;           // fade in and out
  duck: boolean;           // quieter while slide audio plays
  pauseForVideo: boolean;  // wait while a video with sound plays
  autoplay: boolean;       // start with the course; otherwise a trigger does
  off?: boolean;           // keep the tracks, play nothing
}
export type BackgroundAudioOp = 'play' | 'pause' | 'stop';

export type SwipeDir = 'left' | 'right' | 'up' | 'down';

// add, subtract, multiply, divide and modulus use `value`, or the value of
// fromVariableId when it is set ("add Bonus to Score").
export type VariableMathOp = 'add' | 'subtract' | 'multiply' | 'divide' | 'modulus' | 'random' | 'toggle' | 'copy';

export interface Trigger {
  id: string;
  event: TriggerEvent;
  sourceBlockId?: string; // for onClick
  hotspotId?: string;     // onClick on a 3D model: which of its hotspots
  watchVariableId?: string; // for onVariableChange; undefined = any variable
  watchBlockIds?: string[]; // onStateAll
  watchState?: BlockState;  // onStateAll
  // onStateAll: 'all' (absent) fires when every watched block is in
  // watchState; 'any' when one of them changes into it; 'none' when, after
  // one of them changes, none is in it (Storyline's all / any / none).
  watchMode?: 'any' | 'none';
  cueId?: string;           // onCuePoint
  layerId?: string;         // onLayerShown, or onTimelineEnd on a layer: which layer
  key?: string;             // onKeyPress: a KeyboardEvent.key value ('Enter', ' ', 'ArrowRight', 'a'), or one with modifiers ('Ctrl+Shift+a'; see shared/keyCombo.ts)
  swipeDir?: SwipeDir;      // onSwipe: which way the finger moved
  time?: number;            // onTimelineTime: seconds into the slide timeline
  targetBlockId?: string;   // onDragOver / onDropOn: the drop target; onIntersect / onIntersectEnd: the other object
  // Authoring switch: false skips the trigger in the player without deleting
  // it. Absent = on.
  enabled?: boolean;
  conditions: Condition[];
  // How the conditions combine. 'and' (default) requires all; 'or' requires
  // any one. Absent = 'and' for older projects.
  conditionLogic?: 'and' | 'or';
  actions: Action[];
}

export interface Slide {
  id: string;
  name: string;
  // The template this slide was made from (or saved as), so the Templates
  // list can say how many slides use each one, like Storyline's layout usage.
  templateId?: string;
  width: number;
  height: number;
  layers: Layer[]; // layers[0] is always the base layer
  // On a phone held upright: reflow the blocks into one column, or keep the
  // 16:9 stage scaled to fit. Absent = decide from the slide's content.
  phoneLayout?: 'reflow' | 'fit';
  // A lightbox slide is shown as a popup over another slide (openLightbox
  // action). It is left out of Next/Back, the menu and completion.
  lightbox?: boolean;
  // A slide master: its objects, background and triggers show on every
  // slide that names it in masterId. Masters sit after the real slides in
  // Project.slides and are never played on their own (see engine/masters.ts).
  master?: boolean;
  // The master this slide takes its backdrop objects from.
  masterId?: string;
  // On a master: 'feedback' makes it a feedback master, the shared design of
  // feedback layers. Layers use one with Layer.masterId. 'symbol' makes it a
  // symbol: its base-layer objects are placed as linked copies (SymbolProps).
  masterKind?: 'feedback' | 'symbol';
  triggers: Trigger[];
  timeline?: SlideTimeline; // absent = static slide, no clock or controls
  notes?: string;           // speaker notes (PPTX import lands here)
  // The course menu: a title of its own there (absent = the slide's name),
  // or left out of the list. A slide left out still plays in Next and Back.
  menu?: { title?: string; hidden?: boolean };
  // Storyline's "When revisiting". Absent or 'reset': the slide starts from
  // its authored state on every visit. 'resume': it comes back the way the
  // learner left it (object states, shown and hidden objects and layers,
  // answers, timeline position). 'auto': resume when the slide has something
  // to work on, reset otherwise.
  revisit?: 'auto' | 'reset' | 'resume';
  // Custom focus order: top-level block ids in the order Tab and screen
  // readers take them (within each layer). Absent = stacking order.
  focusOrder?: string[];
  // The one-column phone layout: top-level block ids in the author's order
  // (absent = top to bottom as on the slide), and ids left out of the column.
  phoneOrder?: string[];
  phoneHidden?: string[];
  // The scene this slide starts or belongs to (see Project.scenes).
  sceneId?: string;
  // Author-only alignment guides (Illustrator/PowerPoint style): a fixed
  // line at `pos` (slide px) that blocks snap to while dragging/resizing.
  // Never rendered in the player.
  guides?: GuideLine[];
  // Per-slide override of the GSAP entrance transition (Project.slideTransition
  // is the course-wide default). Absent = inherit the course default; this
  // is the general pattern for slide-level settings that can override a
  // global one without needing to be set everywhere.
  transition?: SlideTransition;
  // How long that transition takes, in seconds. Absent = its own pace.
  transitionSeconds?: number;
  // Per-slide override of the global player nav buttons (PlayerSettings.next /
  // back / submit). Absent per button = inherit the global setting. 'hide'
  // removes the button on this slide, 'disable' shows it greyed out, 'show'
  // forces it visible even when hidden globally. This is how you e.g. block
  // Next on a gate slide without touching the course-wide chrome.
  nav?: SlideNavOverride;
  // Slide backdrop behind all layers. Absent = the theme's neutral surface.
  // Lets an author set a colour/gradient/image without dropping a full-bleed
  // graphic on the base layer.
  background?: SlideBackground;
  // A freeform question: this slide's own objects are the answers (see
  // SlideQuestion). One per slide, graded on Submit.
  question?: SlideQuestion;
  // The answers of a Storyline pick question that this slide's triggers grade:
  // the objects of each answer, and whether learners get them in random places
  // (Storyline's Shuffle answers).
  answerShuffle?: { answers: string[][]; on: boolean };
  // The design look on this slide alone (shared/slideLooks.ts).
  look?: string;
  // A further draw from a question bank: this slide has no objects of its own
  // and stands for the questions the learner gets here (engine/redraws.ts).
  drawAgain?: BankDraw;
}

// Storyline's "Convert to freeform": any slide becomes a graded question
// whose answers are objects already on it.
//  pickOne / pickMany: the learner selects choices; right when exactly the
//    correct ones are selected.
//  dragDrop: the learner drags each choice; right when every choice with a
//    targetId sits on it and the rest sit on no target.
//  textEntry: the text typed in a text entry block matches an answer.
//  shortcutKey: pressing the key is right, any other key is wrong; graded
//    on the key press, with no Submit.
//  hotspot: the learner clicks anywhere on the slide; right when the click
//    lands in a choice marked correct. A click outside every choice is a
//    wrong answer. Keyboard users pick a choice area like pick one.
export type SlideQuestionKind = 'pickOne' | 'pickMany' | 'dragDrop' | 'textEntry' | 'shortcutKey' | 'hotspot';
export interface SlideQuestionChoice {
  blockId: string;
  correct?: boolean;   // pickOne, pickMany, hotspot
  targetId?: string;   // dragDrop: the object this one belongs on
  points?: number;     // pickOne, pickMany, hotspot with scoreByChoice
  feedbackLayerId?: string; // a layer shown when this choice was picked
}
// Drag and drop options, after Storyline's Drag & Drop Options dialog.
// free: stays where it was let go. center: every item on the target's
// center. stackOffset: a small fan (the default). stackRandom: a loose pile.
// tile: side by side inside the target.
export type DropSnap = 'free' | 'center' | 'stackOffset' | 'stackRandom' | 'tile';
export interface SlideDragOptions {
  // Show the drag items one at a time, in choice order.
  oneAtATime?: boolean;
  // An item goes back to its start unless it lands on: any target (the
  // default), or its own correct target. never: it stays where it was let go.
  returnTo?: 'any' | 'correct' | 'never';
  snap?: DropSnap;
  // A target holds one item: a second one sends the first back.
  onePerTarget?: boolean;
  // When an item's Drop Correct / Drop Incorrect state shows: at Submit
  // (the default, as in Storyline) or as soon as it is dropped.
  dropStates?: 'submit' | 'drop';
}
export interface SlideQuestion {
  kind: SlideQuestionKind;
  drag?: SlideDragOptions;   // dragDrop
  // pickOne, pickMany, dragDrop: the choices trade places at random, once for
  // each learner (Storyline's Shuffle answers).
  shuffle?: boolean;
  choices: SlideQuestionChoice[];
  entryBlockId?: string;     // textEntry: the text entry block
  answers?: string[];        // textEntry: accepted answers
  caseSensitive?: boolean;   // textEntry
  key?: string;              // shortcutKey: the right key (KeyboardEvent.key)
  // Attempts allowed. Absent = the course setting, 0 = unlimited.
  maxAttempts?: number;
  // Score by choice (pickOne, pickMany, hotspot): each choice's points.
  scoreByChoice?: boolean;
  // Points for a right answer when not scored by choice. Absent = the
  // course's points per question. 0 = not scored: it adds nothing to the
  // score or to the most there is (Storyline's corPts="0", as on a rating
  // question).
  points?: number;
  // Feedback layers, shown after grading. tryAgain shows on a wrong answer
  // while attempts are left (falling back to incorrect).
  correctLayerId?: string;
  incorrectLayerId?: string;
  tryAgainLayerId?: string;
  // No feedback (Storyline's Feedback: None): Submit grades the answer and
  // goes to the next slide; no layer shows.
  noFeedback?: boolean;
}

export interface SlideBackground {
  type: 'color' | 'gradient' | 'image';
  color?: string;                          // type 'color'
  from?: string; to?: string; angle?: number; // type 'gradient' (deg)
  src?: string; fit?: 'cover' | 'contain' | 'tile'; // type 'image'
}

export type NavOverride = 'show' | 'hide' | 'disable';
export interface SlideNavOverride {
  next?: NavOverride;
  back?: NavOverride;
  submit?: NavOverride;
  // Storyline's per-slide player features. seek: the seekbar on this slide
  // (absent = shown). Read-only is course-wide (PlayerSettings.seekbar), as
  // in Storyline, not per slide. gestures:
  // false turns off swiping to the next or previous slide. menu, notes:
  // false hides that player tab while this slide shows.
  seek?: 'show' | 'hide';
  gestures?: boolean;
  menu?: boolean;
  notes?: boolean;
}

// Sentinel target meaning "the object this trigger fires on" (its
// sourceBlockId) - the Storyline "this object" convenience. Block ids are
// always "blk_..." so this string never collides with a real one. The runtime
// resolves it to the trigger's source when the action runs.
export const SELF_TARGET = 'self';

export type SlideTransition =
  | 'none' | 'fade' | 'slide' | 'slideLeft' | 'slideRight' | 'slideUp'
  | 'zoom' | 'zoomOut' | 'flip' | 'pageFlip'
  | 'slideDown' | 'wipeLeft' | 'wipeRight' | 'wipeUp' | 'circle' | 'blur'
  | 'wipeDown' | 'box' | 'diamond' | 'splitHorizontal' | 'splitVertical'
  | 'clock' | 'blinds' | 'cover' | 'newsflash'
  // Objects on both slides glide to their new place and size.
  | 'morph';

export type LayerTransition = 'fade' | 'morph';

export interface GuideLine {
  id: string;
  axis: 'h' | 'v'; // 'h' = horizontal line at y=pos; 'v' = vertical line at x=pos
  pos: number;
}

export interface CuePoint {
  id: string;
  name: string;
  time: number; // seconds into the slide timeline
}

export interface SlideTimeline {
  duration: number;       // seconds; ignored when narration drives the clock
  narrationSrc?: string;  // slide audio; its length becomes the duration
  autoAdvance: boolean;   // go to the next slide when the timeline ends
  // Named markers on the timeline for planning; an onCuePoint trigger fires
  // when the playhead crosses one (forward only), Storyline-style.
  cues?: CuePoint[];
  // WebVTT captions shown over the stage during playback, synced to the slide
  // clock. Auto-generated when narration is baked from the speaker notes, or
  // pasted/edited by the author.
  captionsVtt?: string;
}

export interface PlayerButton {
  show: boolean;
  label: string;
}

export interface Presenter {
  name: string;
  title?: string;
  bio?: string;
  email?: string;
  photo?: string; // image data URL or address
}

export interface PlayerSettings {
  // How a timed quiz shows its clock: time left (default), time used, time
  // used out of the limit, or not at all. Storyline's Timer format.
  timerFormat?: 'remaining' | 'elapsed' | 'totalElapsed' | 'none';
  next: PlayerButton;
  back: PlayerButton;
  submit: PlayerButton;
  // locked = view-only (no jumping); search = a box above the slide list
  // that finds slides by title, text and notes.
  // open = the list is open when the course starts (not on a phone).
  // numbers: false leaves out the number in front of each slide.
  menu: { show: boolean; locked?: boolean; search?: boolean; open?: boolean; numbers?: boolean };
  // Where Back/Next/Submit sit in the bottom bar. Default right.
  navPosition?: 'left' | 'right';
  // Course title placement. 'bottom' (default) in the chrome bar HUD;
  // 'top' shows a title bar above the stage; 'hidden' removes it.
  titlePosition?: 'bottom' | 'top' | 'hidden';
  // Hover effect on the nav buttons (Back/Next/Submit).
  buttonHover?: 'none' | 'lift' | 'glow' | 'scale' | 'brightness';
  // Looping attention animation on the ENABLED accent buttons (Next/Submit).
  buttonEmphasis?: 'none' | 'pulse' | 'glow';
  // When the emphasis above actually turns on. Absent/'always' = on the
  // whole time the button is enabled (today's behavior). 'timelineEnd' waits
  // for the current slide's timeline to finish playing (slides with no
  // timeline count as already "ended"). 'variable' waits for a condition on
  // one course variable.
  buttonEmphasisTrigger?: 'always' | 'timelineEnd' | 'variable';
  buttonEmphasisCondition?: Condition; // used when buttonEmphasisTrigger === 'variable'
  // Chrome styling.
  accent?: string;        // player accent (buttons, progress) - defaults to theme
  chrome?: 'dark' | 'light' | 'minimal';
  buttonShape?: 'rounded' | 'pill' | 'square';
  buttonStyle?: 'solid' | 'outline';
  // Typeface for the player's own words: buttons, menu, title, panels.
  // Absent = the player's standard font. Slide content keeps its own fonts.
  font?: string;
  progressBar?: boolean;  // show a course progress bar in the chrome
  // Show the CC (closed-captions) toggle in the player controls when the
  // current slide has captions. Absent = true (shown whenever captions
  // exist); set false to hide the button and always show captions on, or to
  // keep the transport bar minimal.
  captionsButton?: boolean;
  // Learner controls, all off unless switched on: a volume control, a
  // playback speed menu, a full screen button, a Notes tab showing the
  // slide's notes, and swiping left or right on a touch screen for Next and
  // Back.
  volume?: boolean;
  speed?: boolean;
  fullscreen?: boolean;
  notes?: boolean;
  swipe?: boolean;
  // Whether learners can drag the seekbar, for the whole course (Storyline
  // has no per-slide setting for this). 'drag' (default) always;
  // 'readonly' never; 'afterComplete' once the slide's timeline has played
  // to the end, on that visit or a later one. 'hidden' leaves it out.
  seekbar?: 'drag' | 'readonly' | 'afterComplete' | 'hidden';
  // The play and pause button (absent = shown), and a button that plays the
  // slide from the start again (absent = not shown).
  playPause?: boolean;
  replay?: boolean;
  // The color behind the slide. Absent = the chrome's own.
  pageColor?: string;
  // Storyline's player accessibility options. focusColor tints the outline
  // round whatever has keyboard focus (absent = the default green).
  // accessibilityMenu adds a learner Accessibility button: keyboard
  // shortcuts on or off, reduce motion, and larger captions, remembered in
  // the browser.
  focusColor?: string;
  // Player text labels: a language for the player's own words (menu,
  // controls, prompts) plus the author's overrides by key (playerLabels.ts).
  language?: string;
  labels?: Partial<Record<string, string>>;
  // Lay the player out right to left. Absent = follow the language
  // (Arabic and Hebrew are right to left).
  rtl?: boolean;
  accessibilityMenu?: boolean;
  // Closed caption look. Every field optional; absent = white 17px text on
  // a 78% black box at the bottom of the slide.
  captionStyle?: CaptionStyle;
  // A Transcript tab listing the current slide's captions as plain text.
  transcript?: boolean;
  // The author's own tabs beside Notes / Resources: each opens a web page or
  // shows a lightbox slide.
  tabs?: PlayerTab[];
  // A logo (image data URL or address) at the top of the course menu.
  logo?: string;
  // What the logo shows, for screen readers. Absent = decoration.
  logoAlt?: string;
  // false keeps the glossary's terms in the course without showing them to
  // learners, as when its tab is off in Storyline.
  glossaryTab?: false;
  // The presenter, shown in the course menu under the logo: a photo, a
  // name, a job title, and a bio and email address the learner can open.
  presenter?: Presenter;
  // What happens when a learner comes back to a course with saved progress.
  // 'always' (default) picks up where they left off, 'prompt' asks first,
  // 'never' starts over.
  resume?: 'always' | 'prompt' | 'never';
  // 'fill' (default) scales the slide to fill the window, up to twice its
  // size; 'optimal' never enlarges it past its authored size.
  size?: 'fill' | 'optimal';
}

export interface PlayerTab {
  id: string;
  label: string;
  url?: string;      // opens in a new window
  slideId?: string;  // a lightbox slide shown over the course
}

export interface CaptionStyle {
  position?: 'bottom' | 'top';
  size?: number;        // px at slide scale
  color?: string;       // text
  background?: string;  // box colour
  opacity?: number;     // box opacity 0..1
}

export type CompletionMode = 'allSlides' | 'slideCount' | 'explicit' | 'passed' | 'viewedAndPassed';

// What SCORM 1.2's single lesson_status says, as Storyline's LMS reporting
// pairs it: the first word when the learner finishes (or passes), the
// second when they fail. 'incomplete' as the second word leaves a failing
// learner at incomplete so they can try again.
export type Scorm12StatusPair = 'passed-incomplete' | 'passed-failed' | 'completed-incomplete' | 'completed-failed';

// A quiz: the questions on its slides, scored together.
export interface Quiz {
  id: string;
  name: string;
  slideIds: string[];
  // Percent needed to pass. Absent = the course pass mark.
  passingScore?: number;
  // Seconds allowed, counted from the first visit to one of its slides.
  // When it runs out the questions lock, unanswered ones count as wrong and
  // the learner goes to resultSlideId. Absent or 0 = not timed.
  timeLimit?: number;
  resultSlideId?: string;
  // A blended quiz (Storyline's result slide that tracks other result
  // slides): the quizzes whose questions it scores together, by id. When
  // set, slideIds is ignored and the score is the points earned over the
  // points possible across all of them. It cannot be timed.
  blend?: string[];
}

// A word the voice mispronounces and a respelling it says right.
export interface Pronunciation { id: string; word: string; sayAs: string }

export interface CompletionSettings {
  // The quiz whose score goes to the LMS and decides pass or fail. Absent
  // (or a deleted quiz) = every question in the course.
  quizId?: string;
  // allSlides: complete when every slide has been viewed.
  // explicit: complete only via a completeCourse trigger action.
  // passed: complete once the score reaches passingScore.
  // viewedAndPassed: every slide viewed AND the score reaches passingScore.
  // slideCount: complete once slidesToView different slides have been seen.
  mode: CompletionMode;
  // The author has said whether passing the quiz completes the course, so
  // Midline stops asking.
  passAsked?: boolean;
  slidesToView?: number;
  // SCORM 1.2 status words. Absent = passed/failed when finishing depends
  // on the score, otherwise completed (the behavior before this setting).
  scorm12Status?: Scorm12StatusPair;
  // SCORM 2004 edition written in the manifest. Absent = 4th; some older
  // LMSes only take 3rd or 2nd. The runtime calls are the same in all three,
  // but 2nd edition keeps only 4,000 characters of resume data.
  scorm2004Edition?: 2 | 3 | 4;
  // Percent (0-100) needed to pass. Absent = 80, the old SCORM 2004 default.
  passingScore?: number;
  // When true, the score is the percent of graded questions (multiple choice,
  // fill-in, drag-drop, sequence, matching) currently answered correctly, kept
  // up to date as the learner answers. When false/absent the score only
  // changes through the Set score trigger action.
  autoScore?: boolean;
  // How many times a learner may answer each graded question. Absent or 0 =
  // unlimited. After the last attempt the question locks.
  maxAttempts?: number;
  // Points a correct answer is worth, for text that shows points
  // (%ScorePoints%, %PassPoints%, %MaxPoints%). Absent = 10. The score that
  // is reported stays a percentage.
  pointsPerQuestion?: number;
  // Keep two decimals of the score percent instead of rounding it to a whole
  // one: Storyline's "round score up" switched off (roundUpScorePercent="false").
  // Two of three right is then 66.66%, which fails a 67% pass mark. Absent =
  // round, so two of three is 67%. Set when a Storyline file has it off.
  exactScore?: boolean;
}

// A question bank: a pool of slides of which each learner sees a random
// subset (and optionally in a random order). The draw is made when the course
// starts and saved with the learner's progress, so a resumed session sees the
// same questions.
export interface QuestionBank {
  id: string;
  name: string;
  slideIds: string[];
  draw: number;      // how many slides each learner gets; 0 (or >= pool size) = all of them
  shuffle: boolean;  // present the drawn slides in random order
  // Slides every learner gets, kept at their own place in the bank's order
  // (Storyline's "lock in place"): the draw and the shuffle only move the
  // others around them.
  locked?: string[];
  // Slides that stay right after the slide above them in the bank, wherever
  // the shuffle puts it (Storyline's lock to the question above).
  linked?: string[];
  // Groups inside the bank, each with its own draw count, mixed together
  // (Storyline: one draw slide pulling from several banks). Slides in no
  // group are always given. With groups, `draw` above is not used.
  groups?: BankGroup[];
  // Slides of the bank that this draw never gives. They are only met in a
  // further draw from the bank (Slide.drawAgain).
  never?: string[];
}

// The settings of a further draw. They mean what they mean on the bank, whose
// slides it draws from.
export interface BankDraw extends Pick<QuestionBank, 'draw' | 'shuffle' | 'locked' | 'linked' | 'groups' | 'never'> {
  bankId: string;
}

export interface BankGroup {
  id: string;
  name: string;
  slideIds: string[];
  draw: number;      // 0 (or >= the group's size) = all of them
}

// How hard the Compress buttons in the Publish dialog squeeze media.
export type MediaQuality = 'high' | 'standard' | 'small';

// A scene (Storyline's grouping of slides). Scenes are runs of consecutive
// slides: a slide belongs to the scene named by its sceneId, and a slide
// without one stays in the scene of the slide before it. A course with no
// scenes is one scene.
export interface Scene {
  id: string;
  name: string;
}

// One review comment and its replies. x and y are slide pixels when the
// comment is pinned to a spot; blockId is the object under the pin.
export interface ReviewReply { id: string; author: string; text: string; at: string }
export interface ReviewComment {
  id: string;
  slideId: string;
  blockId?: string;
  x?: number;
  y?: number;
  author: string;
  text: string;
  at: string; // ISO time
  resolved?: boolean;
  replies?: ReviewReply[];
}

// Where an imported course came from. The .story file itself stays out of the
// project (it can be hundreds of MB): it is kept in this browser under its
// hash. What is here says which slide, variable and scene is which in that
// file and what each looked like when it came in, so Save as Storyline can put
// back everything that was not edited exactly as Storyline wrote it (see
// publish/storyMerge.ts).
export interface StorySource {
  // Fingerprint of the background audio as it came in. Absent = the file was
  // opened before Midline read it.
  background?: string;
  hash: string;     // SHA-256 of the file
  fileName: string;
  seed: string;     // the id seed of the import (schema/factory.ts withSeededIds)
  // How a shape with words came in: 'inside' = one block. Absent = opened
  // before 0.2.200, as a shape and a text block over it.
  words?: 'inside';
  // Set from 0.2.201 on: explosions, script comments and the reasons on
  // unconverted triggers come in the newer way. The file is read again at save
  // the way it was first read, or an edited slide could not be matched to it.
  // 202 adds crops, flips and color changes on pictures, 203 transitions and
  // links in text, 205 shuffled answers, every drag option and question banks,
  // 206 the attempts of a question made in Form view, 208 random numbers and
  // how a video starts and sounds, 213 links to slides, glows, soft edges and
  // reflections, 214 glows on text and on single states, 216 the focus order,
  // triggers on the background audio and how low a reflection sits, 217 links
  // in a marker's words and further draws from one question bank, 218 the focus
  // order of layers, how a marker opens, slides locked together in a bank and
  // a slider's pictures for single states, 225 the master's artwork where the
  // layout lets it through and slides that hide their layout's artwork, 226 the
  // icon and label place of a marker, Which Word and Likert surveys, and
  // Storyline's own 360-degree pictures, and type sized by the slide's height, 227 the words of a
  // Likert scale, 228 the message it thanks the learner with.
  since?: 201 | 202 | 203 | 205 | 206 | 208 | 210 | 211 | 213 | 214 | 216 | 217 | 218 | 225 | 226 | 227 | 228;
  slides: { id: string; g: string; print: string }[]; // in story order
  variables: { id: string; g: string; print: string }[];
  scenes: { id: string | null; g: string; name: string }[]; // id null: the one scene of a course without scenes
  theme: string;
  resources: string;
  // The course's drawing guides as they came in, in slide px. Absent = opened
  // before 0.2.221, or none of them were read.
  guides?: { axis: 'h' | 'v'; pos: number }[];
  passingScore?: number;
  // Question banks: the draw slide and the bank scene each one came from (from
  // 0.2.205 on). `again` marks a further draw: its id and name are those of the
  // slide that stands for it.
  banks?: { id: string; g: string; bankG: string; name: string; slideIds: string[]; print: string; again?: boolean }[];
  // The player settings and course title as they came in (from 0.2.204 on).
  // Absent: the course was opened before Midline read them, so what is in the
  // file is left alone.
  // Its logo is left out, so the picture isn't kept twice.
  player?: PlayerSettings;
  title?: string;
  // Fingerprints of the logo and the glossary's terms as they came in ('' = no
  // logo). Absent: opened before 0.2.215, which did not read them.
  logo?: string;
  glossary?: string;
}

export interface Project {
  backgroundAudio?: BackgroundAudio;
  id: string;
  storySource?: StorySource;
  title: string;
  slides: Slide[];
  scenes?: Scene[];
  banks?: QuestionBank[];
  // Quizzes: named sets of question slides, each with its own score, pass
  // mark and (optionally) time limit, as Storyline's result slides track.
  // Absent = one score over every question in the course.
  quizzes?: Quiz[];
  variables: Variable[];
  completion?: CompletionSettings; // absent in v1 projects -> allSlides
  // The slides in order, each with its scored questions ([slide id, question
  // ids...]), as they were when this project was first opened in a version
  // that saves resume keys. Reads learners' older progress (engine/resumeKeys.ts).
  resumeBase?: string[][];
  // Accessibility warnings only a person can judge that the author looked at
  // and marked as fine (keys from publish/accessChecks.ts). For the author
  // only: left out of published courses.
  reviewed?: string[];
  // accent: default color for new shapes/buttons. colors: the named theme
  // colors (Storyline's Text/Background dark and light 1 and 2, Accent 1 to
  // 6, hyperlink and followed hyperlink); any color in the project can point
  // at one ("theme:accent1", "theme:accent1/3" for a tint or shade, see
  // shared/theme.ts). Absent in older projects. palette: extra brand colors
  // offered as one-click swatches in every color picker.
  // fonts: the theme's heading and body fonts (Storyline's theme fonts).
  // Text with no font of its own uses body; its headings use heading. A
  // font family of "theme:heading" or "theme:body" follows them.
  // look: the design look applied to the whole course (shared/slideLooks.ts).
  theme?: { accent: string; colors?: Partial<ThemeColors>; look?: string; name?: string; palette?: string[]; fonts?: ThemeFonts };
  player?: PlayerSettings;
  fonts?: string[]; // google font families used (for publish <link>s)
  // Fonts embedded from an imported PowerPoint: family name + a data-URL
  // font file, emitted as @font-face so the deck's own typeface renders even
  // if it isn't a Google font.
  embeddedFonts?: { family: string; dataUrl: string; weight?: number; italic?: boolean }[];
  // GSAP transition when entering a slide - the course-wide default. A
  // slide's own `transition` (Slide.transition) overrides this if set.
  slideTransition?: SlideTransition;
  // Reusable slide layouts saved by the author. Inserting one clones the
  // stored slide with fresh ids. Travels inside the project file.
  templates?: SlideTemplate[];
  // Course-level handouts learners can download, shown in the player's
  // Resources panel.
  resources?: ResourceItem[];
  // Course-level glossary terms, shown in the player's Glossary panel.
  // How the text-to-speech voice should say words it gets wrong.
  pronunciations?: Pronunciation[];
  // Review comments (like Review 360): left by reviewers in a review copy
  // of the course, or by the author, pinned to a slide and a spot on it.
  comments?: ReviewComment[];
  glossary?: GlossaryTerm[];
  // Reusable text styles (like paragraph/heading styles): capture a text
  // block's look once and apply it to others. Travels in the project file.
  textStyles?: TextStyle[];
  // The course's other languages; the project itself is the original one.
  // Read and written through engine/languages.ts.
  languages?: CourseLanguage[];
  // Editor only: the language the project is switched to right now, with the
  // original's values. Never in a saved or published file.
  viewing?: { code: string; source: Record<string, unknown> };
  // Which language a learner starts in. Absent = the original; 'browser' =
  // the one their browser asks for, when the course has it.
  startLanguage?: 'browser';
  // Compress quality in the Publish dialog. Absent = 'standard'.
  mediaQuality?: MediaQuality;
  // Compress every picture and audio file in the published copy at this
  // level. Absent = publish media as authored. The project keeps its
  // originals either way.
  publishQuality?: MediaQuality;
}

// One more language of the course: what is different in it, by slot
// (engine/languages.ts). null = this language has none.
export interface CourseLanguage {
  code: string; // "es", "pt-BR"
  name: string;
  values: Record<string, unknown>;
  // The original text each translation was made from, to tell when it has
  // changed since.
  seen?: Record<string, string>;
}

export interface ThemeFonts { heading?: string; body?: string }
export type ThemeSlot = 'dk1' | 'lt1' | 'dk2' | 'lt2' | 'accent1' | 'accent2' | 'accent3' | 'accent4' | 'accent5' | 'accent6' | 'hlink' | 'folHlink';
export type ThemeColors = Record<ThemeSlot, string>;

// A named, reusable text style. Applying it copies these props onto a text
// block and wraps its content in `tag`.
export interface TextStyle {
  id: string;
  name: string;
  tag?: 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  fontFamily?: string;
  fontSize: number;
  color?: string;
  fontWeight?: number;
  bold?: boolean;
  align: 'left' | 'center' | 'right';
  valign?: 'top' | 'center' | 'bottom';
  lineHeight?: number;
  letterSpacing?: number;
  inset?: { top?: number; right?: number; bottom?: number; left?: number };
}

export interface SlideTemplate {
  id: string;
  name: string;
  slide: Slide; // snapshot; cloned with new ids on insert
}

export interface ResourceItem {
  id: string;
  title: string;
  url: string;       // external URL or an embedded data: URL
  description?: string;
}

export interface GlossaryTerm {
  id: string;
  term: string;
  definition: string;
}
