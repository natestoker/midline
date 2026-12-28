import type { AnimType, Block, BlockType, Layer, Project, Slide, Trigger, Variable } from './types';
import {
  checklistDoneVariableName, createBlock, createLayer, createProject, createSlide, defaultPlayerSettings, dragDropVariableName,
  fillBlankVariableName, flashcardsDoneVariableName, mcVariableName, scenarioDoneVariableName,
  sequenceVariableName, sliderVariableName, timerDoneVariableName, uid
} from './factory';
import { FLUENT, type FluentIcon } from './demoIcons';

// Second sample course: Galactic Pizza Delivery Academy. A playful tour of
// the solar system (the facts are real) built to show what Midline does and
// that it all carries over to Storyline: a typed call sign shown back with
// %CallSign%, states (hover, visited, disabled), "when all are visited",
// motion paths, emphasis loops, cue points, a key press, tabs, a lightbox,
// flashcards, a slider driving layers, a timer race, a branching scenario,
// five graded question types, a checklist gate, a result slide and a
// certificate. Every block here has a Storyline form in storyExport.ts.
// Pictures are Microsoft's Fluent Emoji flat icons (MIT), see demoIcons.ts.

const INK = '#f4f1ff';     // text on the night sky
const MUTED = '#b9b3d9';   // secondary text
const SAUCE = '#ff6b3d';   // accent: tomato orange
const CHEESE = '#ffd23f';
const PANEL = '#ffffff';   // light console screens behind quiz blocks
const SKY: Slide['background'] = { type: 'gradient', from: '#0b1026', to: '#2b1752', angle: 160 };

export function createSpacePizzaProject(): Project {
  const project = createProject('Galactic Pizza Delivery Academy');
  project.theme = { accent: SAUCE, name: 'Night shift' };
  project.completion = { mode: 'viewedAndPassed', passingScore: 60, autoScore: true };
  // Icons bob and spin on many slides: Reduce motion gives learners a way to
  // stop them.
  project.player = { ...defaultPlayerSettings(), ...project.player, accessibilityMenu: true };
  const training = { id: uid('scn'), name: 'Flight school' };
  const exam = { id: uid('scn'), name: 'Delivery exam' };
  const grad = { id: uid('scn'), name: 'Graduation' };
  project.scenes = [training, exam, grad];

  // ---- helpers ----
  const blk = (type: BlockType, name: string, x: number, y: number, w: number, h: number, props?: Record<string, unknown>): Block => {
    const b = createBlock(type, x, y);
    b.name = name; b.w = w; b.h = h;
    if (props) b.props = { ...b.props, ...props } as Block['props'];
    return b;
  };
  const anim = (b: Block, type: AnimType, start: number, duration = 0.6, ease = 'power2.out'): Block => {
    b.timing = { start, animIn: { type, duration, ease } };
    return b;
  };
  const slide = (name: string, scene: { id: string }): Slide => {
    const s = createSlide(name);
    s.background = SKY;
    s.sceneId = scene.id;
    return s;
  };
  const title = (text: string, sub?: string): Block[] => {
    const t = blk('text', 'Title', 80, 36, 1120, 64, { html: `<b>${text}</b>`, fontSize: 34, align: 'left', color: INK });
    anim(t, 'rise', 0.1, 0.6, 'power3.out');
    if (!sub) return [t];
    const st = blk('text', 'Subtitle', 80, 96, 1120, 40, { html: sub, fontSize: 18, align: 'left', color: MUTED });
    anim(st, 'fade', 0.4);
    return [t, st];
  };
  const panel = (name: string, x: number, y: number, w: number, h: number): Block =>
    blk('shape', name, x, y, w, h, { kind: 'roundedRectangle', fill: PANEL, borderColor: CHEESE, borderWidth: 3, cornerRadius: 18 });
  const button = (name: string, label: string, x: number, y: number, w = 220, h = 54): Block =>
    blk('button', name, x, y, w, h, { label, variant: 'solid', fontSize: 18, fill: SAUCE, textColor: '#1a0f2e' });
  // A flat icon from Fluent Emoji (MIT). No alt text = decorative.
  const icon = (name: string, key: FluentIcon, x: number, y: number, size: number, alt = '', rotation = 0): Block => {
    const b = blk('image', name, x, y, size, size, { src: FLUENT[key], fit: 'contain', alt, credit: 'Fluent Emoji by Microsoft, MIT License' });
    if (rotation) b.rotation = rotation;
    return b;
  };
  // Twinkles: a scatter of sparkle and star icons that pop in and loop.
  const twinkles = (spots: [number, number, number][], start: number): Block[] =>
    spots.map(([x, y, size], i) => {
      const b = icon(`Twinkle ${i + 1}`, i % 3 === 0 ? 'sparkles' : i % 3 === 1 ? 'glowing_star' : 'star', x, y, size);
      anim(b, 'zoom', start + i * 0.15, 0.5, 'back.out(2)');
      b.emphasis = i % 2 ? 'pulse' : 'float';
      return b;
    });
  const boolVar = (name: string): Variable => {
    const v: Variable = { id: uid('var'), name, type: 'boolean', defaultValue: false };
    project.variables.push(v);
    return v;
  };
  // A note card: a rounded panel with a heading and body text, grouped so
  // it moves and animates as one object.
  const note = (name: string, x: number, y: number, w: number, h: number, heading: string, body: string): Block => {
    const g = blk('group', name, x, y, w, h, { blocks: [] });
    (g.props as { blocks: Block[] }).blocks = [
      blk('shape', 'Card', 0, 0, w, h, { kind: 'roundedRectangle', fill: '#1d1440', borderColor: CHEESE, borderWidth: 2, cornerRadius: 16 }),
      blk('text', 'Heading', 20, 16, w - 40, 36, { html: `<b>${heading}</b>`, fontSize: 22, align: 'left', color: CHEESE }),
      blk('text', 'Body', 20, 56, w - 40, h - 70, { html: body, fontSize: 17, align: 'left', color: INK, lineHeight: 1.4 })
    ];
    return g;
  };
  const trig = (t: Omit<Trigger, 'id' | 'conditions'> & { conditions?: Trigger['conditions'] }): Trigger =>
    ({ id: uid('trg'), conditions: [], ...t } as Trigger);
  const goNext = (s: Slide, b: Block) => s.triggers.push(trig({ event: 'onClick', sourceBlockId: b.id, actions: [{ type: 'nextSlide' }] }));
  // A layer with a note card and (optionally) a Continue button that moves on.
  const doneLayer = (s: Slide, name: string, heading: string, body: string, x: number, y: number, w = 400, withButton = true): Layer => {
    const layer = createLayer(name, false);
    const card = note(`${name} note`, x, y, w, 190, heading, body);
    anim(card, 'zoom', 0, 0.4, 'back.out(1.6)');
    layer.blocks.push(card);
    if (withButton) {
      const next = button(`${name} continue`, 'Continue', x, y + 206, 200, 52);
      anim(next, 'slide', 0.2);
      layer.blocks.push(next);
      goNext(s, next);
    }
    s.layers.push(layer);
    return layer;
  };
  // ===================== 1. Welcome =====================
  const s1 = slide('Welcome aboard', training);
  s1.timeline = { duration: 10, autoAdvance: false, cues: [{ id: uid('cue'), name: 'Nudge', time: 5 }] };
  const s1Stars = twinkles([[140, 60, 44], [610, 36, 34], [1190, 250, 40], [1010, 610, 36], [470, 630, 38], [50, 560, 30]], 0.2);
  const s1Ufo = anim(icon('Flying saucer', 'ufo', 1080, 40, 120), 'slide', 1.2, 0.8);
  s1Ufo.emphasis = 'float';
  const s1Moon = anim(icon('Moon', 'moon', 720, 520, 110), 'fade', 0.6);
  const s1Kicker = anim(blk('text', 'Kicker', 80, 150, 700, 36, { html: 'NOW HIRING · ANY PLANET', fontSize: 16, align: 'left', color: CHEESE, letterSpacing: 4, fontWeight: 700 }), 'fade', 0.3);
  const s1Title = anim(blk('text', 'Title', 80, 190, 720, 170, { html: '<b>Galactic Pizza Delivery Academy</b>', fontSize: 56, align: 'left', color: INK, lineHeight: 1.05 }), 'rise', 0.5, 0.9, 'power3.out');
  const s1Sub = anim(blk('text', 'Tagline', 80, 370, 640, 70, { html: 'Hot pies. Cold space. Zero excuses. Learn the solar system well enough to deliver anywhere in it.', fontSize: 20, align: 'left', color: MUTED }), 'fade', 1.1);
  const s1Start = anim(button('Start button', 'Start flight school', 80, 470, 260, 58), 'slide', 1.5);
  const s1Hint = anim(blk('text', 'Key hint', 360, 482, 300, 36, { html: 'or press <b>L</b> to launch', fontSize: 16, align: 'left', color: MUTED }), 'fade', 1.8);
  const s1Pizza = anim(icon('Flying pizza', 'pizza', 880, 190, 270, 'A slice of pizza flying through space'), 'zoom', 0.8, 0.8, 'back.out(1.4)');
  s1Pizza.motion = { preset: 'arc', vector: { x: -60, y: 90 }, depth: 0.35, start: 1.8, duration: 4, ease: 'sine.inOut', autoReverse: true, loop: true } as Block['motion'];
  s1.layers[0].blocks.push(...s1Stars, s1Moon, s1Ufo, s1Kicker, s1Title, s1Sub, s1Start, s1Hint, s1Pizza);
  goNext(s1, s1Start);
  s1.triggers.push(
    trig({ event: 'onKeyPress', key: 'l', actions: [{ type: 'nextSlide' }] }),
    trig({ event: 'onCuePoint', cueId: s1.timeline.cues![0].id, actions: [{ type: 'pulseBlock', blockId: s1Start.id, emphasis: 'bounce' }] })
  );

  // ===================== 2. Call sign =====================
  const callSign: Variable = { id: uid('var'), name: 'CallSign', type: 'string', defaultValue: 'Rookie' };
  project.variables.push(callSign);
  const s2 = slide('Pick a call sign', training);
  const s2Entry = anim(blk('textEntry', 'Call sign field', 80, 230, 520, 64, { placeholder: 'Type a call sign, like Captain Crust', fontSize: 22, variableId: callSign.id }), 'fade', 0.5);
  const s2BadgeBg = anim(blk('shape', 'Badge', 740, 170, 440, 300, { kind: 'roundedRectangle', fill: '#1d1440', borderColor: CHEESE, borderWidth: 3, cornerRadius: 24 }), 'flip', 0.6, 0.7);
  const s2BadgeStar = anim(icon('Badge astronaut', 'astronaut', 900, 186, 120, 'Astronaut courier'), 'popRotate', 1.1, 0.8, 'back.out(1.6)');
  const s2BadgeText = anim(blk('text', 'Badge text', 760, 315, 400, 140, { html: 'COURIER ID<br><b>Pilot %CallSign%</b>', fontSize: 30, align: 'center', color: INK, lineHeight: 1.3 }), 'fade', 1.2);
  const s2Note = anim(blk('text', 'Live note', 80, 320, 560, 80, { html: 'The badge reads the <b>CallSign</b> variable as you type. Save as Storyline keeps the variable and the live text.', fontSize: 16, align: 'left', color: MUTED }), 'fade', 0.8);
  const s2Go = anim(button('Lock it in', 'Lock it in', 80, 430), 'slide', 1);
  s2.layers[0].blocks.push(...title('Every courier needs a call sign', 'Customers rate you by name, so pick a good one.'), s2Entry, s2Note, s2Go, s2BadgeBg, s2BadgeStar, s2BadgeText);
  s2.timeline = { duration: 3, autoAdvance: false };
  goNext(s2, s2Go);

  // ===================== 3. Meet your ship =====================
  const s3 = slide('Meet your ship', training);
  // A big rocket, and four of its parts as clickable icons above it.
  const s3Rocket = anim(icon('Rocket', 'rocket', 170, 360, 290, 'The delivery rocket', -45), 'rise', 0.3, 0.8, 'power3.out');
  s3Rocket.emphasis = 'float';
  const parts: [Block, string, string][] = [
    [icon('Pizza radar', 'antenna', 90, 190, 96, 'Pizza radar'), 'Pizza radar', 'The radar smells pepperoni at 40,000 km. It is never wrong about anchovies.'],
    [icon('Oven bay', 'thermometer', 225, 190, 96, 'Oven bay'), 'Oven bay', 'Space is about -270 °C. The oven bay keeps every pie at a toasty 75 °C for the whole trip.'],
    [icon('Porthole', 'window', 360, 190, 96, 'Porthole'), 'Porthole', 'Your view of the stars. Also where customers see you wave as you arrive.'],
    [icon('Thrusters', 'fire', 495, 190, 96, 'Thrusters'), 'Thrusters', 'No air in space, so no propellers. Rockets push gas out the back to move forward.']
  ];
  const s3Parts: Block[] = [];
  const s3Labels: Block[] = [];
  parts.forEach(([pic, label, body], i) => {
    anim(pic, 'zoom', 0.5 + i * 0.12, 0.5, 'back.out(2)');
    pic.emphasis = 'pulse';
    pic.stateStyles = { hover: { emphasis: 'bounce' }, visited: { opacity: 0.45, emphasis: 'none' } };
    s3Labels.push(anim(blk('text', `${label} label`, pic.x - 22, 292, 140, 30, { html: label, fontSize: 15, align: 'center', color: MUTED }), 'fade', 0.7 + i * 0.12));
    const layer = createLayer(`About: ${label}`, false);
    // No entrance here: the Ship ready layer can be open at the same time,
    // and only the topmost layer's own timeline plays.
    layer.blocks.push(note(`${label} card`, 640, 220, 520, 190, label, body));
    s3.layers.push(layer);
    s3Parts.push(pic);
  });
  const s3Help = anim(blk('text', 'Instructions', 640, 160, 560, 50, { html: 'Click each part. A part you have seen stops pulsing and fades.', fontSize: 18, align: 'left', color: MUTED }), 'fade', 0.4);
  s3.layers[0].blocks.push(...title('Meet your delivery rocket', 'Four parts every courier should know.'), s3Rocket, ...s3Parts, ...s3Labels, s3Help);
  // Each part shows its own card and hides the others.
  for (const [shape, label] of parts) {
    const layer = s3.layers.find((l) => l.name === `About: ${label}`)!;
    const hide = s3.layers.filter((l) => l.name.startsWith('About:') && l !== layer).map((l) => ({ type: 'hideLayer' as const, layerId: l.id }));
    s3.triggers.push(trig({ event: 'onClick', sourceBlockId: shape.id, actions: [...hide, { type: 'showLayer', layerId: layer.id }] }));
  }
  const s3Ready = createLayer('Ship ready', false);
  const s3ReadyNote = anim(blk('text', 'Ready note', 640, 440, 520, 40, { html: '<b>All systems go.</b> Your rocket is ready.', fontSize: 22, align: 'left', color: '#3ddc97' }), 'fade', 0, 0.4);
  const s3Next = anim(button('Ship ready continue', 'Continue', 640, 500, 200, 52), 'slide', 0.2);
  s3Ready.blocks.push(s3ReadyNote, s3Next);
  s3.layers.push(s3Ready);
  goNext(s3, s3Next);
  s3.triggers.push(trig({ event: 'onStateAll', watchBlockIds: s3Parts.map((b) => b.id), watchState: 'visited', actions: [{ type: 'showLayer', layerId: s3Ready.id }] }));
  s3.timeline = { duration: 2, autoAdvance: false };

  // ===================== 4. Rules of the road (tabs + lightbox) =====================
  const handbook = createSlide('Pilot handbook');
  handbook.lightbox = true;
    handbook.background = { type: 'color', color: '#fff8e6' };
  handbook.layers[0].blocks.push(
    blk('text', 'Handbook title', 80, 60, 1120, 70, { html: '<b>Galactic Pizza: the fine print</b>', fontSize: 44, align: 'left', color: '#2b1752' }),
    blk('text', 'Handbook body', 80, 160, 860, 500, {
      html: '<p><b>Our guarantee:</b> 30 light-minutes or it is free. (Mars customers, please read that twice.)</p><p><b>Tipping:</b> accepted in any currency, including moon rocks.</p><p><b>Black holes:</b> we do not deliver past the event horizon. Nothing comes back, not even the pizza box.</p><p><b>Pineapple:</b> allowed on every planet. We do not take sides.</p>',
      fontSize: 28, align: 'left', color: '#2b1752', lineHeight: 1.45
    }),
    icon('Handbook book', 'open_book', 980, 150, 200),
    icon('Handbook pizza', 'pizza', 960, 400, 240)
  );
  const s4 = slide('Rules of the road', training);
  const s4Tabs = anim(blk('tabs', 'Flight rules', 90, 170, 740, 260, {
    layout: 'tabs', fontSize: 18,
    panels: [
      { id: uid('tab'), label: 'Space is cold', html: '<p>Deep space sits near <b>-270 °C</b>, just above absolute zero. An unboxed pizza freezes solid in minutes. Keep the oven bay closed.</p>' },
      { id: uid('tab'), label: 'Space is silent', html: '<p>Sound needs air to travel through. In space nobody can hear you shout <b>"PIZZA!"</b>, so ring the doorbell over the radio instead.</p>' },
      { id: uid('tab'), label: 'Space is big', html: '<p>Mars averages about <b>225 million km</b> from Earth. Even radio, at the speed of light, takes 3 to 22 minutes to get there.</p>' }
    ]
  }), 'fade', 0.4);
  const s4Book = anim(button('Handbook button', 'Open the pilot handbook', 900, 220, 300, 56), 'slide', 0.8);
  const s4BookNote = anim(blk('text', 'Handbook note', 900, 290, 300, 90, { html: 'Opens a lightbox slide over this one.', fontSize: 16, align: 'left', color: MUTED }), 'fade', 1);
  const s4Next = anim(button('Continue button', 'Continue', 900, 400, 200, 52), 'slide', 1.1);
  s4.layers[0].blocks.push(...title('Three rules of the road', 'Click each tab before you fly.'), anim(panel('Screen', 70, 150, 780, 300), 'fade', 0.3), s4Tabs, s4Book, s4BookNote, s4Next);
  s4.timeline = { duration: 3, autoAdvance: false };
  s4.triggers.push(trig({ event: 'onClick', sourceBlockId: s4Book.id, actions: [{ type: 'openLightbox', slideId: handbook.id }] }));
  goNext(s4, s4Next);

  // ===================== 5. Planet flashcards =====================
  const s5 = slide('Know your customers', training);
  const fc = anim(blk('flashcards', 'Planet cards', 80, 160, 1120, 190, {
    columns: 4, accent: CHEESE,
    cards: [
      ['Mercury', 'The smallest planet. A year there lasts just 88 Earth days.'],
      ['Venus', 'The hottest planet, about 465 °C. Its thick clouds trap the heat like a pizza oven.'],
      ['Earth', 'Headquarters. Still the only planet where pizza is known to exist.'],
      ['Mars', 'Red because of rusty iron dust. Home of Olympus Mons, the tallest volcano we know of.'],
      ['Jupiter', 'The biggest planet. Its Great Red Spot is a storm wider than Earth.'],
      ['Saturn', 'Rings of ice and rock. So light for its size it would float in a big enough bathtub.'],
      ['Uranus', 'Tipped over about 98 degrees, so it rolls around the Sun on its side.'],
      ['Neptune', 'The windiest planet. Gusts top 2,000 km/h. Hold on to the box.']
    ].map(([front, back]) => ({ id: uid('fc'), front, back }))
  }), 'fade', 0.4);
  const fcVar = boolVar(flashcardsDoneVariableName(fc.id));
  // The delivery zone to scale-ish: the Sun and eight planets in order.
  const sun = anim(icon('Sun', 'sun', -110, 400, 260), 'zoom', 0.6, 0.8, 'back.out(1.4)');
  sun.emphasis = 'glow';
  const planetLook: [string, number, string][] = [
    ['Mercury', 22, '#a7a1a0'], ['Venus', 38, '#e8c27a'], ['Earth', 40, '#3d8bff'], ['Mars', 30, '#d0542c'],
    ['Jupiter', 110, '#d9a066'], ['Saturn', 92, '#e6cf8f'], ['Uranus', 60, '#8fe3e8'], ['Neptune', 58, '#4a63e0']
  ];
  const strip: Block[] = [];
  let px = 190;
  planetLook.forEach(([name, d, fill], i) => {
    // Earth and Saturn have their own icons; the rest are flat discs.
    const pic = name === 'Earth' ? icon(name, 'globe', px, 530 - d / 2, d) : name === 'Saturn' ? icon(name, 'ringed_planet', px - 20, 530 - d / 2 - 20, d + 40) : null;
    const pl = anim(pic ?? blk('shape', name, px, 530 - d / 2, d, d, { kind: 'ellipse', fill, borderColor: fill, borderWidth: 0 }), 'zoom', 0.9 + i * 0.12, 0.5, 'back.out(2)');
    const lab = anim(blk('text', `${name} label`, px + d / 2 - 60, 600, 120, 30, { html: name, fontSize: 14, align: 'center', color: MUTED }), 'fade', 1 + i * 0.12);
    strip.push(pl, lab);
    px += d + 52;
  });
  s5.layers[0].blocks.push(...title('Know your customers', 'Flip all eight planets. Each one has a quirk that matters for delivery.'), fc, sun, ...strip);
  s5.timeline = { duration: 3, autoAdvance: false };
  const s5Done = createLayer('All cards flipped', false);
  const s5Next = anim(button('Cards continue', 'Ready for the exam', 980, 370, 220, 52), 'slide', 0);
  s5Done.blocks.push(s5Next);
  s5.layers.push(s5Done);
  goNext(s5, s5Next);
  s5.triggers.push(trig({ event: 'onVariableChange', watchVariableId: fcVar.id, conditions: [{ variableId: fcVar.id, operator: 'eq', value: true }], actions: [{ type: 'showLayer', layerId: s5Done.id }] }));

  // ===================== 6. Thrust slider =====================
  const s6 = slide('Set the thrust', training);
  const sl = anim(blk('slider', 'Thrust slider', 130, 270, 540, 60, { label: '', min: 0, max: 10, step: 1, defaultValue: 0, showValue: false }), 'fade', 0.4);
  const slVar: Variable = { id: uid('var'), name: sliderVariableName(sl.id), type: 'number', defaultValue: 0 };
  project.variables.push(slVar);
  // The label reads the slider's variable, so it shows the same in Storyline
  // (whose slider draws only the track and thumb).
  const slLabel = anim(blk('text', 'Thrust readout', 130, 222, 540, 40, { html: `<b>Launch thrust: %${slVar.name}%</b> / 10`, fontSize: 20, align: 'left', color: '#2b1752' }), 'fade', 0.5);
  // The rocket and its exhaust flame, grouped so they lift off together.
  const s6Ship = blk('group', 'Rocket', 960, 300, 200, 300, { blocks: [
    icon('Exhaust', 'fire', 70, 196, 60, '', 180),
    icon('Rocket body', 'rocket', 0, 0, 200, 'Delivery rocket', -45)
  ] });
  s6Ship.emphasis = 'shake';
  s6Ship.motion = { preset: 'line', vector: { x: 0, y: -560 }, start: 0, duration: 1.6, ease: 'power2.in', trigger: true };
  const low = createLayer('Too little thrust', false);
  low.blocks.push(note('Low note', 120, 400, 560, 160, 'Still on the launch pad', 'Not enough push to beat gravity. The customer is getting hungry.'));
  const high = createLayer('Too much thrust', false);
  high.blocks.push(note('High note', 120, 400, 560, 160, 'Congratulations, it is a flatbread now', 'That much force squashes the pie against the oven door. Ease off a little.'));
  const ok = createLayer('Just right', false);
  const okNote = note('Just right note', 120, 400, 560, 160, 'Smooth launch', 'Enough to reach orbit, gentle enough to keep the toppings on. Remember this setting.');
  const okGo = button('Thrust continue', 'Continue', 120, 580, 200, 52);
  ok.blocks.push(okNote, okGo);
  s6.layers.push(low, high, ok);
  goNext(s6, okGo);
  const show = (l: Layer) => [low, high, ok].map((x) => (x === l ? { type: 'showLayer' as const, layerId: x.id } : { type: 'hideLayer' as const, layerId: x.id }));
  s6.triggers.push(
    trig({ event: 'onVariableChange', watchVariableId: slVar.id, conditions: [{ variableId: slVar.id, operator: 'lt', value: 4 }], actions: show(low) }),
    trig({ event: 'onVariableChange', watchVariableId: slVar.id, conditions: [{ variableId: slVar.id, operator: 'gt', value: 7 }], actions: show(high) }),
    trig({ event: 'onVariableChange', watchVariableId: slVar.id, conditions: [{ variableId: slVar.id, operator: 'between', value: 4, value2: 7 }], actions: [...show(ok), { type: 'playMotion', blockId: s6Ship.id }] })
  );
  s6.layers[0].blocks.push(...title('Set the launch thrust', 'Drag the slider. Too little and you never leave. Too much and dinner gets squashed.'), anim(panel('Slider screen', 100, 205, 600, 140), 'fade', 0.3), slLabel, sl, s6Ship);
  s6.timeline = { duration: 2, autoAdvance: false };

  // ===================== 7. Exam: route order (sequence) =====================
  const s7 = slide('Plot the route', exam);
  const seq = blk('sequence', 'Route order', 140, 125, 1000, 545, {
    question: 'A multi-stop order just came in. Put the stops in order, closest to the Sun first.',
    items: ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn'].map((text) => ({ id: uid('seq'), text })),
    feedbackCorrect: 'Perfect route. My Very Easy Method Just Speeds Up Navigation.',
    feedbackIncorrect: 'Not quite. Try the old trick: My Very Easy Method Just Speeds Up Navigation.'
  });
  boolVar(sequenceVariableName(seq.id));
  s7.layers[0].blocks.push(...title('Exam 1 of 5: plot the route'), anim(icon('Comet', 'comet', 1110, 24, 76), 'slide', 0.3), panel('Screen', 120, 108, 1040, 580), seq);

  // ===================== 8. Exam: match the customer =====================
  const s8 = slide('Match the customer', exam);
  const mt = blk('matching', 'Customer match', 140, 125, 1000, 545, {
    question: 'Who ordered what? Match each customer note to the planet it came from.',
    pairs: [
      ['"Please bring it to the ring, not the planet."', 'Saturn'],
      ['"I live next to a storm bigger than Earth."', 'Jupiter'],
      ['"It has to survive 465 °C. Extra cheese, obviously."', 'Venus'],
      ['"Hold the box tight. It is windy here."', 'Neptune']
    ].map(([left, right]) => ({ id: uid('pair'), left, right })),
    feedbackCorrect: 'Every pizza found its planet.',
    feedbackIncorrect: 'Someone got the wrong pizza. Check the flashcard facts.'
  });
  // The matching block is drawn for a dark surface, so its screen is dark.
  const s8Screen = panel('Screen', 120, 108, 1040, 580);
  s8Screen.props = { ...s8Screen.props, fill: '#151033' } as Block['props'];
  s8.layers[0].blocks.push(...title('Exam 2 of 5: match the customer'), anim(icon('Alien customer', 'alien', 1110, 24, 76), 'bounceIn', 0.3), s8Screen, mt);

  // ===================== 9. Exam: speed round (timer + multiple choice) =====================
  const s9 = slide('Speed round', exam);
  const tm = blk('timer', 'Cooling timer', 1030, 40, 170, 70, { mode: 'countdown', seconds: 20, fontSize: 36, autoStart: true, color: CHEESE });
  const tmVar = boolVar(timerDoneVariableName(tm.id));
  const mc = blk('multipleChoice', 'Bathtub question', 140, 125, 1000, 545);
  const [a, b, c, d] = [uid('ch'), uid('ch'), uid('ch'), uid('ch')];
  mc.props = {
    question: 'Quick, before the pizza cools: which planet would float in a giant bathtub?',
    choices: [{ id: a, text: 'Mars' }, { id: b, text: 'Saturn' }, { id: c, text: 'Earth' }, { id: d, text: 'Mercury' }],
    correctChoiceIds: [b], allowMultiple: false,
    feedbackCorrect: 'Right. Saturn is less dense than water.',
    feedbackIncorrect: 'Saturn is the floater. It is less dense than water.'
  } as Block['props'];
  const mcVar = boolVar(mcVariableName(mc.id));
  const cold = createLayer('Pizza went cold', false);
  cold.blocks.push(anim(icon('Snowflake', 'snowflake', 560, 44, 56), 'spin', 0, 0.6), anim(blk('text', 'Cold note', 620, 46, 330, 56, { html: '<b>Brrr.</b> The pizza went lukewarm. You can still answer.', fontSize: 16, align: 'right', color: '#5ad1ff' }), 'bounceIn', 0, 0.5));
  s9.layers.push(cold);
  s9.triggers.push(trig({ event: 'onVariableChange', watchVariableId: tmVar.id, conditions: [{ variableId: tmVar.id, operator: 'eq', value: true }, { variableId: mcVar.id, operator: 'eq', value: false }], actions: [{ type: 'showLayer', layerId: cold.id }] }));
  s9.layers[0].blocks.push(...title('Exam 3 of 5: speed round'), anim(icon('Stopwatch', 'stopwatch', 960, 42, 64), 'zoom', 0.2), tm, panel('Screen', 120, 108, 1040, 580), mc);

  // ===================== 10. Exam: fill in the blank =====================
  const s10 = slide('Light speed', exam);
  const fb = blk('fillBlank', 'Sunlight question', 140, 150, 1000, 195, {
    question: 'Sunlight takes about ___ minutes to reach Earth. (Type a number.)',
    correctAnswers: ['8', 'eight', '8.3', '8 minutes'], caseSensitive: false, fontSize: 22,
    feedbackCorrect: 'Yes, about 8 minutes. The sunshine you see is already 8 minutes old.',
    feedbackIncorrect: 'It is about 8 minutes. Light is fast, but the Sun is 150 million km away.'
  });
  boolVar(fillBlankVariableName(fb.id));
  const s10Sun = icon('Sun', 'sun', 110, 460, 170);
  s10Sun.emphasis = 'glow';
  const s10Earth = icon('Earth', 'globe', 1080, 505, 80);
  const photon = blk('shape', 'Photon', 270, 535, 20, 20, { kind: 'ellipse', fill: CHEESE, borderColor: '#fff3b0', borderWidth: 2 });
  photon.motion = { preset: 'line', vector: { x: 800, y: 0 }, start: 0.5, duration: 5, ease: 'none', loop: true };
  const s10Dist = blk('text', 'Distance', 440, 580, 460, 30, { html: '150 million km', fontSize: 16, align: 'center', color: MUTED });
  s10.layers[0].blocks.push(...title('Exam 4 of 5: how fast is fast?'), panel('Screen', 120, 130, 1040, 230), fb, s10Sun, s10Earth, photon, s10Dist);
  s10.timeline = { duration: 6, autoAdvance: false };

  // ===================== 11. Exam: pack the cargo (drag and drop) =====================
  const s11 = slide('Pack the cargo', exam);
  const tRocky = uid('tgt'); const tGiant = uid('tgt');
  const dd = blk('dragDrop', 'Cargo sort', 140, 125, 1000, 545, {
    question: 'Rocky planets get the thin crust, giant planets get deep dish. Drag each order to the right oven.',
    targets: [{ id: tRocky, label: 'Rocky planets: thin crust' }, { id: tGiant, label: 'Giant planets: deep dish' }],
    items: [
      { id: uid('itm'), text: 'Mercury', targetId: tRocky },
      { id: uid('itm'), text: 'Jupiter', targetId: tGiant },
      { id: uid('itm'), text: 'Mars', targetId: tRocky },
      { id: uid('itm'), text: 'Neptune', targetId: tGiant },
      { id: uid('itm'), text: 'Venus', targetId: tRocky },
      { id: uid('itm'), text: 'Saturn', targetId: tGiant }
    ],
    feedbackCorrect: 'Sorted. The four inner planets are rocky; the four outer ones are giants.',
    feedbackIncorrect: 'Close. Mercury, Venus, Earth and Mars are rocky; the outer four are giants.'
  });
  boolVar(dragDropVariableName(dd.id));
  s11.layers[0].blocks.push(...title('Exam 5 of 5: pack the cargo'), anim(icon('Cargo box', 'package', 1110, 24, 76), 'drop', 0.3, 0.6, 'bounce.out'), panel('Screen', 120, 108, 1040, 580), dd);

  // ===================== 12. Customer complaint (scenario) =====================
  const s12 = slide('Customer complaint', exam);
  const [pa, pb, pc, pd] = [uid('psg'), uid('psg'), uid('psg'), uid('psg')];
  const sc = anim(blk('scenario', 'Zorp on Mars', 80, 160, 700, 380, {
    passages: [
      {
        id: pa, speaker: 'Zorp, Mars',
        text: '"I called in my order and it took 20 minutes just for you to say hello back. Twenty minutes! What kind of pizza place is this?"',
        choices: [
          { id: uid('cho'), label: 'Explain that radio takes up to 22 minutes to reach Mars', targetId: pb },
          { id: uid('cho'), label: 'Blame traffic in the asteroid belt', targetId: pc },
          { id: uid('cho'), label: 'Offer a free garlic knot and change the subject', targetId: pd }
        ]
      },
      { id: pb, speaker: 'Zorp, Mars', text: '"Light-speed lag? Huh. Nobody can beat physics. Five stars, and here is a moon rock for your trouble."', choices: [] },
      { id: pc, speaker: 'Zorp, Mars', text: '"The asteroid belt is past Mars. You did not fly through it. One star." (Try a better answer.)', choices: [{ id: uid('cho'), label: 'Try again', targetId: pa }] },
      { id: pd, speaker: 'Zorp, Mars', text: '"I will eat the knot, but I still do not understand the wait. Three stars." (There is a better answer.)', choices: [{ id: uid('cho'), label: 'Try again', targetId: pa }] }
    ]
  }), 'fade', 0.3);
  const scVar = boolVar(scenarioDoneVariableName(sc.id));
  // Zorp, wobbling impatiently.
  const zorp = icon('Zorp', 'alien', 880, 150, 240, 'Zorp, an impatient alien customer');
  const zorpUfo = anim(icon('Zorp ship', 'ufo', 1120, 110, 110), 'slide', 0.8);
  zorpUfo.emphasis = 'float';
  anim(zorp, 'drop', 0.4, 0.8, 'bounce.out');
  zorp.emphasis = 'wobble';
  s12.layers[0].blocks.push(...title('Bonus: handle a complaint', 'Not graded. Customers are part of the job.'), sc, zorpUfo, zorp);
  s12.timeline = { duration: 2, autoAdvance: false };
  doneLayer(s12, 'Five stars', 'Five-star service', 'Knowing the science calms customers down. Last step: the pre-flight check.', 830, 400, 370, true);
  s12.triggers.push(trig({ event: 'onVariableChange', watchVariableId: scVar.id, conditions: [{ variableId: scVar.id, operator: 'eq', value: true }], actions: [{ type: 'showLayer', layerId: s12.layers[s12.layers.length - 1].id }] }));

  // ===================== 13. Pre-flight checklist (state gate) =====================
  const s13 = slide('Pre-flight check', grad);
  const cl = anim(blk('checklist', 'Pre-flight', 90, 175, 600, 290, {
    title: 'Before every delivery',
    items: ['Pizza is in the oven bay', 'Box lid taped against zero gravity', 'Route plotted closest-first', 'Napkins packed (you never know)'].map((text) => ({ id: uid('cl'), text }))
  }), 'fade', 0.3);
  const clVar = boolVar(checklistDoneVariableName(cl.id));
  const s13Launch = anim(button('Launch button', 'Launch', 820, 300, 300, 80), 'zoom', 0.6, 0.5, 'back.out(1.6)');
  s13Launch.props = { ...s13Launch.props, fontSize: 28 } as Block['props'];
  s13Launch.initialState = 'disabled';
  s13Launch.stateStyles = { disabled: { fill: '#4a4170', textColor: '#9a94c0' }, hover: { emphasis: 'pulse' } };
  const s13Note = anim(blk('text', 'Gate note', 820, 400, 360, 80, { html: 'The Launch button starts Disabled and switches on when every box is ticked.', fontSize: 16, align: 'left', color: MUTED }), 'fade', 0.8);
  cl.scale = 1.3;
  const s13Ship = anim(icon('Waiting rocket', 'rocket', 900, 150, 140, '', -45), 'rise', 0.4);
  s13Ship.emphasis = 'float';
  s13.layers[0].blocks.push(...title('Pre-flight check', 'Tick every box to unlock the launch.'), anim(panel('Checklist screen', 70, 160, 640, 320), 'fade', 0.2), cl, s13Ship, s13Launch, s13Note);
  s13.timeline = { duration: 2, autoAdvance: false };
  s13.triggers.push(
    trig({ event: 'onVariableChange', watchVariableId: clVar.id, conditions: [{ variableId: clVar.id, operator: 'eq', value: true }], actions: [{ type: 'setState', blockId: s13Launch.id, state: 'normal' }, { type: 'pulseBlock', blockId: s13Launch.id, emphasis: 'bounce' }] }),
    trig({ event: 'onClick', sourceBlockId: s13Launch.id, actions: [{ type: 'nextSlide' }] })
  );

  // ===================== 14. Results =====================
  const s14 = slide('Exam results', grad);
  const res = anim(blk('results', 'Results', 290, 140, 700, 440, {
    heading: 'Delivery exam results',
    passMessage: 'Licensed to deliver. The galaxy is hungry.',
    failMessage: 'Not yet. Review the flashcards and try the exam again.',
    noScoreMessage: 'Answer the exam questions to see your score.',
    showPassMark: true, fontSize: 64, align: 'center',
    showReview: true, reviewLabel: 'Review answers', showRetry: true, retryLabel: 'Retake the exam'
  }), 'zoom', 0.3, 0.6, 'back.out(1.4)');
  const s14Stars = [
    ...twinkles([[170, 130, 40], [1080, 110, 34], [1120, 570, 42], [130, 560, 32]], 0.6),
    Object.assign(anim(icon('Trophy', 'trophy', 90, 280, 160), 'popRotate', 0.8, 0.7, 'back.out(1.6)'), { emphasis: 'float' as const }),
    anim(icon('Party popper', 'party_popper', 1030, 280, 160), 'zoom', 1, 0.6, 'back.out(1.8)')
  ];
  s14.layers[0].blocks.push(...s14Stars, res);
  s14.timeline = { duration: 2, autoAdvance: false };

  // ===================== 15. Certificate =====================
  const s15 = slide('Your license', grad);
  s15.timeline = { duration: 8, autoAdvance: false };
  const cert = anim(blk('shape', 'Certificate', 160, 80, 960, 520, { kind: 'roundedRectangle', fill: '#fff8e6', borderColor: CHEESE, borderWidth: 8, cornerRadius: 28 }), 'flip', 0.2, 0.8);
  const certHead = anim(blk('text', 'Certificate heading', 220, 120, 840, 50, { html: 'GALACTIC PIZZA DELIVERY ACADEMY', fontSize: 20, align: 'center', color: '#8a5a12', letterSpacing: 5, fontWeight: 700 }), 'fade', 0.8);
  const certName = anim(blk('text', 'Pilot name', 220, 180, 840, 80, { html: '<b>Pilot %CallSign%</b>', fontSize: 52, align: 'center', color: '#2b1752' }), 'rise', 1.1, 0.8, 'power3.out');
  const certBody = anim(blk('text', 'Certificate body', 260, 270, 760, 80, { html: 'is licensed to deliver hot pizza to all eight planets, the occasional moon, and anywhere the Wi-Fi reaches.', fontSize: 20, align: 'center', color: '#4a3b6b' }), 'fade', 1.5);
  const certScore = anim(blk('varDisplay', 'Score tile', 540, 370, 200, 120, { reference: 'Score', label: 'Exam score', suffix: '%', fontSize: 44, align: 'center', tile: true, color: '#c2451f' }), 'popRotate', 2, 0.7, 'back.out(1.6)');
  const certPizza = anim(icon('Seal', 'medal', 890, 380, 170, 'Gold medal'), 'popRotate', 2.3, 0.8, 'back.out(1.6)');
  certPizza.emphasis = 'float';
  const confetti = [
    icon('Confetti 1', 'confetti_ball', 30, 440, 110), icon('Confetti 2', 'party_popper', 40, 80, 110),
    icon('Confetti 3', 'party_popper', 1150, 60, 100), icon('Confetti 4', 'sparkles', 1150, 540, 80), icon('Confetti 5', 'pizza', 1150, 300, 80)
  ];
  confetti.forEach((c, i) => { anim(c, 'zoom', 2.6 + i * 0.15, 0.5, 'back.out(2.5)'); c.emphasis = 'tada'; });
  const finish = anim(button('Finish button', 'Clock out (finish course)', 490, 630, 300, 58), 'slide', 3);
  finish.emphasis = 'pulse';
  s15.layers[0].blocks.push(cert, certHead, certName, certBody, certScore, certPizza, ...confetti, finish);
  // Below the pass mark the license is held back: a modal layer covers the
  // certificate and sends the learner back to the exam.
  const notYet = createLayer('Not licensed yet', false);
  notYet.modal = true;
  const notYetNote = anim(note('Not yet note', 390, 220, 500, 190, 'Your license is waiting', 'Score 60% or more on the delivery exam to earn it, Pilot %CallSign%. The flashcards have every answer.'), 'zoom', 0, 0.4, 'back.out(1.6)');
  const notYetGo = anim(button('Back to exam', 'Back to the exam', 390, 430, 240, 54), 'slide', 0.2);
  notYet.blocks.push(notYetNote, notYetGo);
  s15.layers.push(notYet);
  s15.triggers.push(
    trig({ event: 'onTimelineStart', conditions: [{ variableId: '', score: true, operator: 'lt', value: 60 }], actions: [{ type: 'showLayer', layerId: notYet.id }] }),
    trig({ event: 'onClick', sourceBlockId: notYetGo.id, actions: [{ type: 'goToSlide', slideId: s7.id }] })
  );
  // Only a pass finishes the course; below the pass mark the button sends
  // the learner back to the exam.
  s15.triggers.push(
    trig({ event: 'onClick', sourceBlockId: finish.id, conditions: [{ variableId: '', score: true, operator: 'gte', value: 60 }], actions: [{ type: 'completeCourse' }] }),
    trig({ event: 'onClick', sourceBlockId: finish.id, conditions: [{ variableId: '', score: true, operator: 'lt', value: 60 }], actions: [{ type: 'goToSlide', slideId: s7.id }] })
  );

  // Quiz text is a fixed size; zoom it up to read well on a 1280 slide.
  for (const q of [seq, mt, mc, fb, dd]) q.scale = 1.15;
  project.slides = [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14, s15, handbook];
  // Layers with entrances get their own timeline, as in Storyline, so they
  // animate each time they open, even after the slide's timeline has ended.
  for (const sl of project.slides) {
    for (const layer of sl.layers.slice(1)) {
      if (!layer.timeline && layer.blocks.some((b) => b.timing?.animIn)) layer.timeline = { duration: 2, autoAdvance: false };
    }
  }
  return project;
}
