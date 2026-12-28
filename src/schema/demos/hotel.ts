import type { Block, Layer, Project, ShapeProps, Slide } from '../types';
import { characterPicture } from '../../editor/characters/generators';
import { midlinePeople } from '../../editor/characters/midline';
import { themeRef } from '../../shared/theme';
import { ACCENT, BODY, DARK, DEEP, HEAD, PAPER, block, button, course, heading, is, layer, onClick, panel, picture, when, words } from './kit';

// Sample course: a branching story in the Comic look. Shows choices that lead
// to different slides, a variable that remembers how each one went (her
// patience), a character whose face and pose change, and three endings.

const YELLOW = ACCENT;
const RED = themeRef('accent2');
const INK = { borderColor: DARK, borderWidth: 4 };

const GUEST = { hair: 'bob', top: 'blazer', bottom: 'pants' };
const guest = (pose: string, expression: string): string => {
  const d = midlinePeople.defaults();
  return characterPicture(midlinePeople, {
    ...d,
    parts: { ...d.parts, ...GUEST, pose, expression },
    colors: { ...d.colors, skin: '#bf8561', hair: '#341e09', top: '#662d91', shirt: '#f3f1f0', bottom: '#353535', shoes: '#17242a' }
  }).src;
};

// The lobby at night, drawn for this course.
const LOBBY = (() => {
  const keys = Array.from({ length: 12 }, (_, i) => `<g transform="translate(${470 + (i % 4) * 58} ${96 + Math.floor(i / 4) * 62})"><rect width="46" height="50" fill="#7a4a26" stroke="#14110F" stroke-width="3"/></g>`).join('');
  const stars = [[92, 96], [150, 150], [118, 214], [214, 92], [246, 186]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#FFF1B8"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="560" viewBox="0 0 760 560"><rect width="760" height="560" fill="#1FA3E0"/>`
    + `<path d="M0 0H760V330H0Z" fill="#8fd2f2"/><path d="M0 330H760V346H0Z" fill="#14110F"/><path d="M0 346H760V560H0Z" fill="#E8352E"/>`
    + `<path d="M0 420L760 400V412L0 434ZM0 500L760 472V486L0 516Z" fill="#c4261f"/>`
    + `<rect x="60" y="62" width="220" height="190" fill="#1B2A6B" stroke="#14110F" stroke-width="6"/>${stars}<path d="M190 118a34 34 0 1 0 28 52a28 28 0 1 1-28-52Z" fill="#FFD400"/><path d="M170 62V252M60 157H280" stroke="#14110F" stroke-width="5"/>`
    + `<rect x="456" y="82" width="254" height="198" fill="#a5672f" stroke="#14110F" stroke-width="6"/>${keys}`
    + `<circle cx="368" cy="108" r="42" fill="#fff" stroke="#14110F" stroke-width="6"/><path d="M368 108L350 90M368 108L345 128" stroke="#14110F" stroke-width="6" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
})();

export function createHotelProject(): Project {
  const c = course('The Overbooked Hotel', 'comic');
  const { project } = c;
  project.completion = { mode: 'explicit' };
  const patience = c.variable('Patience', 'number', 60);

  const FACES = { calm: guest('standing', 'neutral'), waiting: guest('handsOnHips', 'concerned'), pleased: guest('handOnHeart', 'happy'), annoyed: guest('armsCrossed', 'angry'), puzzled: guest('shrug', 'confused') };
  type Face = keyof typeof FACES;
  const person = (face: Face, box: [number, number, number, number]): Block => ({
    ...block('image', 'Ms. Calloway', box, { src: FACES[face], fit: 'contain', alt: 'Ms. Calloway, a guest in a purple blazer', credit: midlinePeople.credit }),
    customStates: { Pleased: { src: FACES.pleased }, Annoyed: { src: FACES.annoyed }, Puzzled: { src: FACES.puzzled } }
  });
  const bubble = (name: string, html: string): Block => block('shape', name, [330, 120, 380, 170], {
    kind: 'calloutRoundRect', fill: '#FFFFFF', ...INK, cornerRadius: 16, tail: { x: -14, y: 74 },
    text: { html: `<p>${html}</p>`, fontSize: 24, align: 'center', valign: 'center', color: DARK, fontFamily: BODY, fontWeight: 700, inset: { left: 14, right: 14, top: 8, bottom: 8 } }
  } satisfies Partial<ShapeProps>);

  // ---- Title ----
  const start = button('Take the night shift', [90, 480, 290, 64], { fontSize: 26, fill: YELLOW, textColor: DARK, fontFamily: HEAD });
  const s1 = c.open('The overbooked hotel', [
    panel('Night', [40, 40, 1200, 640], DEEP, { cornerRadius: 4, ...INK }),
    picture('stars', [930, 90, 60, 60]), picture('stars', [1120, 260, 50, 50]), picture('moon', [1070, 80, 110, 110]),
    { ...picture('hotel', [700, 200, 440, 440]) },
    block('text', 'Title', [90, 120, 560, 190], { html: '<h1>The overbooked hotel</h1>', fontSize: 42, color: YELLOW, fontFamily: HEAD, lineHeight: 1.05 }),
    words('Subtitle', 'It\'s 11:40 p.m. You\'re on the front desk, every room is taken, and a guest just walked in with a reservation.', [90, 330, 560, 120], { fontSize: 25, color: PAPER }),
    { ...block('shape', 'No rooms', [610, 60, 270, 190], { kind: 'explosion', fill: RED, ...INK, text: { html: '<p>No rooms!</p>', fontSize: 34, align: 'center', valign: 'center', color: '#FFFFFF', fontFamily: HEAD } } satisfies Partial<ShapeProps>), rotation: -8 },
    start
  ], { art: false, motion: 'pop' });
  c.next(s1, start);

  // A moment at the desk: the picture on the left, her words in a bubble, and
  // what you can say on the right.
  interface Reply { say: string; change: number; face: 'Pleased' | 'Annoyed' | 'Puzzled'; answer: string; go: string; to?: () => Slide | 'again' }
  const later: (() => void)[] = [];
  const desk = (name: string, caption: string, line: string, face: Face, replies: Reply[]): Slide => {
    const her = person(face, [60, 170, 300, 510]);
    const said = bubble('Her words', line);
    const picks = replies.map((r, i): Block => block('shape', `Reply: ${r.say}`, [782, 226 + i * 142, 430, 126], {
      kind: 'roundedRectangle', fill: PAPER, ...INK, borderWidth: 3, cornerRadius: 10,
      text: { html: `<p>"${r.say}"</p>`, fontSize: 20, align: 'left', valign: 'center', color: DARK, fontFamily: BODY, fontWeight: 700, inset: { left: 18, right: 18 } }
    } satisfies Partial<ShapeProps>));
    picks.forEach((b) => { b.stateStyles = { hover: { fill: YELLOW } }; b.shadow = { color: '#14110F', opacity: 1, blur: 0, distance: 6, angle: 45 }; });
    const frame = panel('Frame', [40, 100, 706, 580], PAPER, { cornerRadius: 0, ...INK });
    const s = c.open(name, [
      frame,
      { ...block('image', 'Lobby', [44, 104, 698, 572], { src: LOBBY, fit: 'cover', alt: '', credit: 'Drawn for Midline (MPL-2.0)' }), aria: 'exclude' as const },
      block('shape', 'Caption', [40, 30, 706, 60], { kind: 'rectangle', fill: YELLOW, ...INK, cornerRadius: 0, text: { html: `<p>${caption}</p>`, fontSize: 21, align: 'left', valign: 'center', color: DARK, fontFamily: BODY, fontWeight: 700, inset: { left: 16, right: 12 } } } satisfies Partial<ShapeProps>),
      her,
      said,
      words('Patience label', '<b>Her patience</b>', [774, 30, 300, 36], { fontSize: 20 }),
      block('progress', 'Patience', [782, 68, 430, 30], { source: 'variable', variableId: patience.id, showLabel: false, shape: 'bar', color: '#C4261F' }),
      heading('What do you say?', [774, 128, 440, 70]),
      ...picks
    ], { art: false, fill: themeRef('lt2') });
    s.nav = { next: 'hide', back: 'hide' };
    replies.forEach((r, i) => {
      const go = button(r.go, [782, 420, 260, 60], { fontSize: 24, fill: YELLOW, textColor: DARK, fontFamily: HEAD });
      const l: Layer = layer(s, `Reply ${i + 1}`, [
        panel('Cover', [762, 110, 480, 570], themeRef('lt2'), { cornerRadius: 0 }),
        words('You said', `<b>You said:</b> "${r.say}"`, [774, 200, 450, 190], { fontSize: 22 }),
        { ...bubble('Her answer', r.answer), timing: { start: 0, animIn: { type: 'grow', duration: 0.4, ease: 'back.out(1.6)' } } },
        go
      ], { timeline: { duration: 1.5, autoAdvance: false }, blockBase: true });
      s.triggers.push(onClick(picks[i],
        { type: 'hideBlock', blockId: said.id },
        { type: 'adjustVariable', variableId: patience.id, delta: r.change },
        { type: 'setState', blockId: her.id, state: `custom:${r.face}` },
        { type: 'showLayer', layerId: l.id }));
      later.push(() => {
        const to = r.to?.();
        s.triggers.push(onClick(go, ...(to === 'again'
          ? [{ type: 'hideLayer' as const, layerId: l.id }, { type: 'setState' as const, blockId: picks[i].id, state: 'disabled' as const }, { type: 'showBlock' as const, blockId: said.id }]
          : [to ? { type: 'goToSlide' as const, slideId: to.id } : { type: 'nextSlide' as const }])));
      });
    });
    return s;
  };

  const first = desk('A tired guest', '11:40 p.m. The hotel is full. Your screen is sure about it.',
    'Calloway. Two nights, king bed. I booked in March.', 'calm', [
      { say: 'I\'m sorry. You have a reservation and we gave your room away. I\'ll fix it.', change: 10, face: 'Pleased', answer: 'Okay. Thank you for not pretending. How?', go: 'Fix it' },
      { say: 'The system overbooks sometimes. There\'s not much I can do.', change: -25, face: 'Annoyed', answer: 'I\'m not talking to the system. I\'m talking to you.', go: 'Keep going' },
      { say: 'Did you call ahead to confirm?', change: -35, face: 'Puzzled', answer: 'Was I supposed to? You sent me a confirmation.', go: 'Keep going' }
    ]);
  desk('Where will she sleep?', 'The Marlow, two blocks away, has one king bed left.',
    'So where am I sleeping tonight?', 'waiting', [
      { say: 'At the Marlow, two blocks away. We\'re paying for the room and your taxi.', change: 15, face: 'Pleased', answer: 'And they know I\'m coming? Good. I can live with that.', go: 'Call the taxi' },
      { say: 'I can give you 20% off your next stay.', change: -15, face: 'Annoyed', answer: 'My next stay? I need a bed tonight.', go: 'Try something else', to: () => 'again' },
      { say: 'You could try the hotels out by the airport.', change: -60, face: 'Annoyed', answer: 'You want me to go and look for one? At midnight?', go: 'Uh-oh', to: () => bad }
    ]);
  const third = desk('One more thing', '11:52 p.m. The taxi is outside with its lights on.',
    'And tomorrow? I still have a second night here.', 'waiting', [
      { say: 'Your room is ready from noon. We\'ll bring your bags back, and here\'s my direct number.', change: 15, face: 'Pleased', answer: 'You thought of the bags. Good night, then.', go: 'Wave goodbye' },
      { say: 'Just check in again when you get back.', change: -15, face: 'Annoyed', answer: 'So I get to stand in this line twice.', go: 'Wave goodbye' }
    ]);

  // ---- Three endings ----
  const ending = (name: string, title: string, face: Face, stars: number, review: string, fill: string): Slide => {
    const why = button('See what mattered', [500, 570, 280, 60], { fontSize: 24, fill: YELLOW, textColor: DARK, fontFamily: HEAD });
    const again = button('Try again', [800, 570, 200, 60], { fontSize: 24, fill: PAPER, textColor: DARK, fontFamily: HEAD });
    const s = c.open(name, [
      panel('Background', [40, 40, 1200, 640], fill, { cornerRadius: 4, ...INK }),
      panel('Card', [470, 210, 700, 330], PAPER, { cornerRadius: 4, ...INK }),
      { ...person(face, [90, 110, 330, 560]) },
      heading(title, [470, 80, 720, 110], { fontSize: 36, color: '#FFFFFF' }),
      words('Review heading', '<b>Her review, two days later</b>', [500, 230, 640, 40], { fontSize: 20 }),
      ...Array.from({ length: stars }, (_, i) => picture('stars', [506 + i * 54, 276, 46, 46], i ? '' : `${stars} out of 5 stars`, `Star ${i + 1}`)),
      words('Review', `"${review}"`, [500, 336, 640, 190], { fontSize: 25 }),
      why, again
    ], { art: false, fill: themeRef('lt2'), motion: 'pop' });
    s.nav = { next: 'hide', back: 'hide' };
    later.push(() => s.triggers.push(
      onClick(why, { type: 'goToSlide', slideId: debrief.id }),
      onClick(again, { type: 'resetVariable', variableId: patience.id }, { type: 'goToSlide', slideId: first.id })));
    return s;
  };
  const good = ending('Ending: she came back', 'She came back', 'pleased', 5, 'They lost my room, then had another one, a taxi and a plan in about ten minutes. I\'ve had worse service from hotels that did have my room.', DEEP);
  const fair = ending('Ending: she slept', 'She slept, at least', 'waiting', 3, 'It worked out in the end. I just wish I hadn\'t had to pull every answer out of them.', '#0F6A96');
  const bad = ending('Ending: she walked out', 'She walked out', 'annoyed', 1, 'Midnight. Sidewalk. Confirmation email in my hand.', '#B3221C');
  const debrief = c.designed('What mattered', 'comic', {
    title: 'What mattered at the desk',
    points: [
      { title: 'Own it', body: 'She doesn\'t care whose fault it was. Say sorry and fix it.' },
      { title: 'Tonight first', body: 'A discount next month is no use to somebody holding a suitcase.' },
      { title: 'Be exact', body: 'Which hotel, how far, who\'s paying, how she gets there.' },
      { title: 'Think ahead', body: 'Answer tomorrow\'s question before she has to ask it.' }
    ]
  }, 'pop');
  later.forEach((f) => f());

  // Her patience picks the ending as the taxi pulls away.
  const leave = third.triggers.filter((t) => t.actions.some((a) => a.type === 'nextSlide'));
  third.triggers = third.triggers.filter((t) => !leave.includes(t));
  for (const t of leave) {
    const to = (slide: Slide, ...conditions: ReturnType<typeof is>[]) => when({ event: 'onClick', sourceBlockId: t.sourceBlockId, conditions, actions: [{ type: 'goToSlide', slideId: slide.id }] });
    third.triggers.push(to(good, is(patience.id, 'gte', 80)), to(fair, is(patience.id, 'gte', 40), is(patience.id, 'lt', 80)), to(bad, is(patience.id, 'lt', 40)));
  }
  debrief.triggers.push(when({ event: 'onSlideLoad', actions: [{ type: 'completeCourse' }] }));
  debrief.nav = { back: 'hide', next: 'hide' };
  return project;
}
