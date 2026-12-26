import type { Action, Block, BlockType, Layer, MultipleChoiceProps, ShapeProps, Slide, Trigger, Variable } from '../schema/types';
import { blockResultVariable, createBlock, createLayer, createSlide, uid } from '../schema/factory';
import { THEME_BODY_FONT, THEME_HEADING_FONT, themeRef } from './theme';

// Ready-made slides for Add a slide > From a template. Every color and font
// is a theme reference, so a slide takes the course's own look and follows it
// when the theme changes. They are drawn on a 1280 by 720 slide and scaled to
// the size the course uses.

export interface SlideTemplateInfo {
  id: string;
  name: string;
  about: string;
  group: 'Content' | 'Interactive' | 'Question';
}

export const SLIDE_TEMPLATES: readonly SlideTemplateInfo[] = [
  { id: 'title', name: 'Title', about: 'Course title, a line under it and a Start button', group: 'Content' },
  { id: 'section', name: 'Section start', about: 'A number and a heading on a color', group: 'Content' },
  { id: 'text', name: 'Heading and text', about: 'A heading with a list under it', group: 'Content' },
  { id: 'picture', name: 'Text and picture', about: 'Text on the left, a picture on the right', group: 'Content' },
  { id: 'columns', name: 'Two columns', about: 'Two topics side by side, such as do and don\'t', group: 'Content' },
  { id: 'cards', name: 'Three cards', about: 'Three short points in boxes', group: 'Content' },
  { id: 'steps', name: 'Steps', about: 'Four numbered steps in a row', group: 'Content' },
  { id: 'number', name: 'Big number', about: 'One figure and what it means', group: 'Content' },
  { id: 'quote', name: 'Quote', about: 'A quote and who said it', group: 'Content' },
  { id: 'summary', name: 'Key points', about: 'What to remember, at the end of a topic', group: 'Content' },
  { id: 'reveal', name: 'Click to learn more', about: 'Three buttons, each showing its own layer', group: 'Interactive' },
  { id: 'popup', name: 'Pop-up', about: 'A button that opens a box over the slide', group: 'Interactive' },
  { id: 'question', name: 'Multiple choice', about: 'A question with four answers and feedback', group: 'Question' },
  { id: 'scenario', name: 'Picture question', about: 'A picture of a situation with a question beside it', group: 'Question' }
];

const DARK = themeRef('dk1');
const PAPER = themeRef('lt1');
const ACCENT = themeRef('accent1');
const PALE = themeRef('lt2');

type Box = [x: number, y: number, w: number, h: number];

function block(type: BlockType, name: string, [x, y, w, h]: Box, props: object): Block {
  const b = createBlock(type, x, y);
  return { ...b, name, w, h, props: { ...b.props, ...props } as Block['props'] };
}

const heading = (html: string, box: Box, more: object = {}): Block =>
  block('text', 'Heading', box, { html: `<h2>${html}</h2>`, fontSize: 44, fontWeight: 700, color: DARK, fontFamily: THEME_HEADING_FONT, lineHeight: 1.2, ...more });
const words = (name: string, html: string, box: Box, more: object = {}): Block =>
  block('text', name, box, { html, fontSize: 24, color: DARK, fontFamily: THEME_BODY_FONT, ...more });
const panel = (name: string, box: Box, fill: string, more: Partial<ShapeProps> = {}): Block =>
  block('shape', name, box, { fill, borderColor: fill, borderWidth: 0, cornerRadius: 12, ...more });
const button = (label: string, box: Box, more: object = {}): Block =>
  block('button', label, box, { label, fontSize: 22, fill: ACCENT, fontFamily: THEME_BODY_FONT, ...more });
const picture = (box: Box): Block => block('image', 'Picture', box, { fit: 'cover', placeholder: true });

const onClick = (blockId: string, action: Action): Trigger =>
  ({ id: uid('trg'), event: 'onClick', sourceBlockId: blockId, conditions: [], actions: [action] });

interface Parts { blocks: Block[]; layers?: Layer[]; triggers?: Trigger[]; background?: string }

const CHOICES = ['The right answer', 'A common mistake', 'Another likely answer', 'One more answer'];

function quiz(box: Box): Block {
  const choices = CHOICES.map((text) => ({ id: uid('ch'), text }));
  const props: Partial<MultipleChoiceProps> = {
    question: 'Type the question here',
    choices,
    correctChoiceIds: [choices[0].id],
    feedbackCorrect: 'That\'s right. Say why here.',
    feedbackIncorrect: 'Not quite. Point to what to look at again.'
  };
  return block('multipleChoice', 'Question', box, props);
}

const BUILD: Record<string, () => Parts> = {
  title: () => {
    const start = button('Start', [96, 520, 200, 60], { fill: PAPER, textColor: ACCENT });
    return {
      background: ACCENT,
      blocks: [
        heading('Course title', [96, 210, 1000, 150], { html: '<h1>Course title</h1>', fontSize: 72, color: PAPER, valign: 'bottom' }),
        words('Subtitle', '<p>One line on what learners will be able to do</p>', [96, 380, 900, 90], { fontSize: 28, color: PAPER }),
        start
      ],
      triggers: [onClick(start.id, { type: 'nextSlide' })]
    };
  },
  section: () => ({
    background: ACCENT,
    blocks: [
      words('Section number', '<p>1</p>', [96, 180, 300, 170], { fontSize: 120, fontWeight: 700, color: PAPER, fontFamily: THEME_HEADING_FONT, lineHeight: 1.1 }),
      heading('Section heading', [96, 360, 1000, 90], { fontSize: 56, color: PAPER }),
      words('Section text', '<p>What this part covers</p>', [96, 460, 900, 80], { fontSize: 26, color: PAPER })
    ]
  }),
  text: () => ({
    blocks: [
      panel('Accent bar', [96, 84, 72, 8], ACCENT, { cornerRadius: 4 }),
      heading('Heading', [96, 108, 1088, 80]),
      words('Text', '<ul><li>First point</li><li>Second point</li><li>Third point</li></ul>', [96, 216, 1088, 400], { fontSize: 28 })
    ]
  }),
  picture: () => ({
    blocks: [
      heading('Heading', [96, 120, 500, 130]),
      words('Text', '<p>Say what the picture shows and why it matters.</p>', [96, 270, 500, 330]),
      picture([680, 0, 600, 720])
    ]
  }),
  columns: () => ({
    blocks: [
      heading('Heading', [96, 72, 1088, 80]),
      ...(['Do', 'Don\'t'] as const).flatMap((t, i) => {
        const x = 96 + i * 560;
        return [
          panel(`${t} panel`, [x, 184, 528, 440], PALE),
          panel(`${t} bar`, [x, 184, 528, 10], themeRef(i ? 'accent2' : 'accent1'), { cornerRadius: 0 }),
          words(`${t} heading`, `<h3>${t}</h3>`, [x + 32, 218, 464, 56], { fontSize: 32, fontWeight: 700, fontFamily: THEME_HEADING_FONT }),
          words(`${t} text`, '<ul><li>First point</li><li>Second point</li></ul>', [x + 32, 288, 464, 304])
        ];
      })
    ]
  }),
  cards: () => ({
    blocks: [
      heading('Heading', [96, 72, 1088, 80]),
      ...[1, 2, 3].flatMap((n) => {
        const x = 96 + (n - 1) * 372;
        return [
          panel(`Card ${n}`, [x, 200, 344, 400], PALE),
          panel(`Card ${n} dot`, [x + 32, 232, 56, 56], themeRef(`accent${n}` as 'accent1'), { kind: 'ellipse' }),
          words(`Card ${n} heading`, `<h3>Point ${n}</h3>`, [x + 32, 312, 280, 48], { fontSize: 28, fontWeight: 700, fontFamily: THEME_HEADING_FONT }),
          words(`Card ${n} text`, '<p>One or two sentences.</p>', [x + 32, 368, 280, 200], { fontSize: 22 })
        ];
      })
    ]
  }),
  steps: () => ({
    blocks: [
      heading('How to do it', [96, 72, 1088, 80]),
      panel('Line', [160, 276, 960, 6], PALE, { cornerRadius: 3 }),
      ...[1, 2, 3, 4].flatMap((n) => {
        const x = 96 + (n - 1) * 280;
        return [
          panel(`Step ${n} circle`, [x + 84, 239, 80, 80], ACCENT, { kind: 'ellipse' }),
          words(`Step ${n} number`, `<p>${n}</p>`, [x + 84, 239, 80, 80], { fontSize: 34, fontWeight: 700, align: 'center', valign: 'center', color: PAPER }),
          words(`Step ${n} heading`, `<h3>Step ${n}</h3>`, [x, 348, 248, 44], { fontSize: 26, fontWeight: 700, align: 'center', fontFamily: THEME_HEADING_FONT }),
          words(`Step ${n} text`, '<p>What to do</p>', [x, 400, 248, 180], { fontSize: 22, align: 'center' })
        ];
      })
    ]
  }),
  number: () => ({
    blocks: [
      words('Number', '<p>75%</p>', [96, 170, 1088, 220], { fontSize: 170, fontWeight: 700, align: 'center', valign: 'center', color: ACCENT, fontFamily: THEME_HEADING_FONT, lineHeight: 1.1 }),
      heading('What the number means', [96, 410, 1088, 70], { align: 'center', fontSize: 36 }),
      words('Source', '<p>Where it comes from</p>', [96, 490, 1088, 60], { align: 'center', fontSize: 20 })
    ]
  }),
  quote: () => ({
    background: PALE,
    blocks: [
      panel('Accent bar', [140, 200, 10, 260], ACCENT, { cornerRadius: 5 }),
      words('Quote', '<p>Type the quote here. Keep it to a sentence or two.</p>', [190, 190, 920, 220], { fontSize: 42, valign: 'center', fontFamily: THEME_HEADING_FONT, lineHeight: 1.3 }),
      words('Name', '<p>Name, role</p>', [190, 420, 920, 50])
    ]
  }),
  summary: () => ({
    blocks: [
      panel('Side panel', [0, 0, 420, 720], ACCENT, { cornerRadius: 0 }),
      heading('Key points', [64, 260, 312, 200], { color: PAPER, valign: 'center' }),
      ...[1, 2, 3].flatMap((n) => {
        const y = 130 + (n - 1) * 160;
        return [
          words(`Point ${n} number`, `<p>${n}</p>`, [484, y, 72, 72], { fontSize: 48, fontWeight: 700, color: ACCENT, fontFamily: THEME_HEADING_FONT, lineHeight: 1.1 }),
          words(`Point ${n}`, '<p>Something to remember</p>', [572, y + 4, 612, 120], { fontSize: 28 })
        ];
      })
    ]
  }),
  reveal: () => {
    const buttons = [1, 2, 3].map((n) => button(`Topic ${n}`, [96, 200 + (n - 1) * 104, 320, 80]));
    const layers = buttons.map((_, i): Layer => ({
      ...createLayer(`Topic ${i + 1}`),
      hideOthers: true,
      blocks: [
        panel('Panel', [464, 200, 720, 400], PALE),
        words('Topic heading', `<h3>Topic ${i + 1}</h3>`, [504, 232, 640, 56], { fontSize: 32, fontWeight: 700, fontFamily: THEME_HEADING_FONT }),
        words('Topic text', `<p>What learners read when they pick topic ${i + 1}.</p>`, [504, 300, 640, 270])
      ]
    }));
    return {
      blocks: [heading('Click each topic to learn more', [96, 72, 1088, 80]), ...buttons],
      layers,
      triggers: buttons.map((b, i) => onClick(b.id, { type: 'showLayer', layerId: layers[i].id }))
    };
  },
  popup: () => {
    const open = button('Tell me more', [96, 500, 260, 64]);
    const close = button('Close', [840, 470, 160, 56]);
    const layer: Layer = {
      ...createLayer('Pop-up'),
      modal: true,
      blocks: [
        panel('Box', [240, 150, 800, 420], PAPER),
        words('Pop-up heading', '<h3>More about this</h3>', [280, 186, 720, 60], { fontSize: 32, fontWeight: 700, fontFamily: THEME_HEADING_FONT }),
        words('Pop-up text', '<p>Extra detail for learners who want it.</p>', [280, 256, 720, 190]),
        close
      ]
    };
    return {
      blocks: [
        heading('Heading', [96, 120, 1088, 80]),
        words('Text', '<p>The main point, in a few sentences.</p>', [96, 220, 1000, 250], { fontSize: 28 }),
        open
      ],
      layers: [layer],
      triggers: [onClick(open.id, { type: 'showLayer', layerId: layer.id }), onClick(close.id, { type: 'hideLayer', layerId: layer.id })]
    };
  },
  question: () => ({ blocks: [quiz([240, 80, 800, 560])] }),
  scenario: () => ({ blocks: [picture([0, 0, 540, 720]), quiz([600, 80, 620, 560])] })
};

// A new slide from a template, with the variables its question needs. Ids are
// fresh every time.
export function buildTemplateSlide(id: string, size = { width: 1280, height: 720 }): { slide: Slide; variables: Variable[] } | null {
  const info = SLIDE_TEMPLATES.find((t) => t.id === id);
  if (!info) return null;
  const parts = BUILD[id]();
  const slide = createSlide(info.name);
  slide.width = size.width;
  slide.height = size.height;
  slide.background = { type: 'color', color: parts.background ?? PAPER };
  slide.layers[0].blocks = parts.blocks;
  slide.layers.push(...(parts.layers ?? []));
  slide.triggers = parts.triggers ?? [];
  const sx = size.width / 1280;
  const sy = size.height / 720;
  const s = Math.min(sx, sy);
  const all = slide.layers.flatMap((l) => l.blocks);
  if (sx !== 1 || sy !== 1) for (const b of all) fitBlock(b, sx, sy, s);
  return { slide, variables: all.map(blockResultVariable).filter((v): v is Variable => !!v) };
}

function fitBlock(b: Block, sx: number, sy: number, s: number): void {
  b.x = Math.round(b.x * sx);
  b.w = Math.round(b.w * sx);
  b.y = Math.round(b.y * sy);
  b.h = Math.round(b.h * sy);
  const p = b.props as { fontSize?: number; cornerRadius?: number };
  if (b.type === 'multipleChoice') { b.scale = s; return; }
  if (p.fontSize) p.fontSize = Math.max(8, Math.round(p.fontSize * s));
  if (p.cornerRadius) p.cornerRadius = Math.round(p.cornerRadius * s);
}
