import type { Block, Model3dHotspot, Model3dProps, MultipleChoiceProps, Project, SequenceProps, ShapeProps } from '../types';
import { uid } from '../factory';
import { themeRef } from '../../shared/theme';
import { ACCENT, BODY, DARK, HEAD, PALE, PAPER, block, button, course, heading, is, layer, onClick, panel, picture, when, words } from './kit';
import { extinguisherModel } from './extinguisherModel';
import type { IconName } from './icons';

// Sample course: a workplace safety refresher in the Swiss poster look. Shows
// a 3D model with hotspots and camera views, putting steps in order, dragging
// real objects onto each other, and a graded quiz with a result slide.
export function createExtinguisherProject(): Project {
  const c = course('Fire Extinguisher Basics', 'swiss');
  const { project } = c;
  project.completion = { mode: 'viewedAndPassed', passingScore: 60, autoScore: true };
  const model = extinguisherModel();
  const viewer = (name: string, box: [number, number, number, number], props: Partial<Model3dProps>): Block => block('model3d', name, box, {
    src: model.src, format: 'glb', fileName: 'fire-extinguisher.glb', alt: 'A red fire extinguisher with a black hose',
    lighting: 'studio', startView: { yaw: 28, pitch: 8, zoom: 1.02 }, views: [], allowOrbit: true, allowZoom: true, autoRotate: false,
    animationAutoplay: false, animationLoop: false, showControls: false, hotspots: [], ...props
  } satisfies Partial<Model3dProps>);

  // ---- 1. Title ----
  const start = button('Start', [96, 560, 200, 60], { fontSize: 24 });
  const s1 = c.open('Fire extinguisher basics', [
    panel('Red side', [760, 0, 520, 720], ACCENT, { cornerRadius: 0 }),
    words('Kicker', 'FIVE-MINUTE REFRESHER', [96, 96, 560, 36], { fontSize: 18, fontWeight: 700, letterSpacing: 3 }),
    block('text', 'Title', [96, 150, 640, 260], { html: '<h1>Fire extinguisher basics</h1>', fontSize: 38, fontFamily: HEAD, color: DARK, lineHeight: 1.05 }),
    words('Subtitle', 'When to grab one, how to use it, and when to leave it on the wall.', [96, 430, 560, 90], { fontSize: 24 }),
    start,
    viewer('Extinguisher', [790, 40, 460, 640], { allowOrbit: false, allowZoom: false, autoRotate: true, autoRotateSpeed: 14 })
  ], { art: false, motion: 'cascade' });
  c.next(s1, start);

  // ---- 2. Fight or leave ----
  c.designed('Fight it or leave', 'versus', {
    title: 'You have a few seconds to decide',
    points: [
      { title: 'Fight it', body: 'It is no bigger than a wastebasket. Someone has called 911. You know how to use the extinguisher, and there is a way out behind you.' },
      { title: 'Leave', body: 'It is spreading, or the room is filling with smoke. It is between you and the door. Or you are just not sure. Close the door on your way out.' }
    ]
  }, 'sides');

  // ---- 3. The parts, in 3D ----
  const spot = (title: string, body: string, x: number, y: number, z: number): Model3dHotspot => ({ id: uid('hs'), title, body, position: model.at(x, y, z) });
  const m3 = viewer('Extinguisher', [56, 40, 640, 640], {
    startView: { yaw: 24, pitch: 10, zoom: 1.05 }, showControls: true, background: '#efefef',
    views: [
      { id: uid('view'), name: 'Gauge', yaw: 12, pitch: 8, zoom: 0.34, target: model.at(1, 42.4, 2) },
      { id: uid('view'), name: 'Pin and levers', yaw: 40, pitch: 14, zoom: 0.5, target: model.at(4, 44, 1) },
      { id: uid('view'), name: 'Label', yaw: 0, pitch: 0, zoom: 0.62, target: model.at(0, 19, 6) }
    ],
    hotspots: [
      spot('Pin', 'Stops the levers from closing by accident. A thin plastic tie holds it in, and it snaps when you pull.', 3.9, 42.4, 2.9),
      spot('Levers', 'Squeeze the top one down to spray. Let go and it stops.', 9.5, 48, 1),
      spot('Pressure gauge', 'The needle belongs in the green. If it has dropped into the red, tag the extinguisher and tell facilities.', 0, 42.2, 3.5),
      spot('Hose and nozzle', 'This is what you aim. Hold it near the end so it doesn\'t whip around.', -9.2, 14, 3.4),
      spot('Label', 'Letters for the kinds of fire it can fight, and the four steps in pictures.', 0, 20, 7.2)
    ],
    pinStyle: { color: '#0E0E0E', size: 'medium', label: 'number', popup: 'corner' }
  });
  const viewButtons = (m3.props as Model3dProps).views.map((v, i) => button(v.name, [752, 330 + i * 68, 320, 54], { variant: 'outline', fill: DARK, textColor: DARK }));
  const s3 = c.open('What the parts do', [
    m3,
    heading('What the parts do', [744, 96, 480, 110]),
    words('Instructions', 'Open all five pins. Drag to turn the extinguisher, or jump to a close-up:', [744, 216, 470, 96]),
    ...viewButtons
  ]);
  (m3.props as Model3dProps).views.forEach((v, i) => s3.triggers.push(onClick(viewButtons[i], { type: 'model3d', blockId: m3.id, op: 'goToView', viewId: v.id })));
  const seen = c.result(m3);
  const after = button('Next: how to use it', [752, 584, 320, 60]);
  const found = layer(s3, 'All five opened', [after]);
  c.next(s3, after);
  s3.triggers.push(when({ event: 'onVariableChange', watchVariableId: seen.id, conditions: [is(seen.id, 'eq', true)], actions: [{ type: 'showLayer', layerId: found.id }] }));

  // ---- 4. PASS ----
  c.designed('Remember PASS', 'steps', {
    title: 'Remember PASS',
    lead: 'Stand as far back as the label says, often six to eight feet. Keep the exit behind you.',
    points: [
      { title: 'Pull', body: 'Pull the pin. The plastic tie snaps.' },
      { title: 'Aim', body: 'Point the nozzle at the base of the fire. Spraying the flames does nothing.' },
      { title: 'Squeeze', body: 'Squeeze the levers slowly and evenly.' },
      { title: 'Sweep', body: 'Go side to side until it is out. Then watch it, because fires come back.' }
    ]
  });

  // ---- 5. Put PASS in order ----
  const order = block('sequence', 'PASS in order', [96, 140, 1060, 540], {
    question: 'A trash can is on fire in the break room. Your coworker is calling 911. What do you do, in order?',
    items: ['Pull the pin', 'Aim at the base of the fire', 'Squeeze the levers', 'Sweep side to side'].map((text) => ({ id: uid('seq'), text })),
    feedbackCorrect: 'That\'s it. Pull, aim, squeeze, sweep.',
    feedbackIncorrect: 'Think of the word PASS: pull, aim, squeeze, sweep.'
  } satisfies Partial<SequenceProps>, { scale: 1.6 });
  c.result(order);
  c.open('Put it in order', [heading('Your turn', [96, 50, 1000, 70]), order]);

  // ---- 6. Fire classes ----
  c.tiles('Letters on the label', {
    title: 'The letters tell you what it can put out',
    lead: 'Click each one to see what it covers.',
    hint: 'Which letters are on the one near your desk?',
    points: [
      { title: 'Class A', icon: 'wood', body: 'Wood, paper, cloth, trash. The everyday stuff.' },
      { title: 'Class B', icon: 'fuel', body: 'Gasoline, paint, solvents. Liquids that burn.' },
      { title: 'Class C', icon: 'laptop', body: 'Anything plugged in. Never use water on it.' },
      { title: 'Class D', icon: 'bolt', body: 'Metals such as magnesium. Mostly found in labs and machine shops.' },
      { title: 'Class K', icon: 'pan', body: 'Cooking oil and grease in commercial kitchens.' },
      { title: 'ABC', icon: 'extinguisher', body: 'Handles the first three. This is the one in most offices.' }
    ]
  });

  // ---- 7. Drag each fire to its class ----
  const zones: [string, string, string][] = [['A', 'Wood, paper, cloth', themeRef('accent4')], ['B', 'Liquids that burn', ACCENT], ['C', 'Plugged in', DARK], ['K', 'Cooking oil', '#8A6A00']];
  const targets = zones.map(([letter, what, fill], i) => block('shape', `Class ${letter}`, [96 + i * 278, 370, 254, 260], {
    kind: 'rectangle', fill: PALE, borderColor: fill, borderWidth: 4, cornerRadius: 0,
    text: { html: `<p><b>Class ${letter}</b><br>${what}</p>`, fontSize: 22, align: 'center', valign: 'bottom', color: DARK, fontFamily: BODY, inset: { bottom: 14 } }
  } satisfies Partial<ShapeProps>));
  const burning: [IconName, string, number][] = [['pan', 'A pan of hot oil', 3], ['wood', 'A stack of pallets', 0], ['laptop', 'A laptop on its charger', 2], ['fuel', 'Spilled gasoline', 1]];
  const items = burning.map(([icon, alt], i) => ({ ...picture(icon, [168 + i * 278, 190, 110, 110], alt), drag: { returnIfMissed: true, snap: true } }));
  const s7 = c.open('Which extinguisher?', [
    heading('What would you grab?', [96, 50, 1000, 60]),
    words('Instructions', 'Each of these is on fire. Drag it to the class of extinguisher you need, then press Submit.', [96, 112, 1060, 44]),
    ...targets,
    ...items
  ], { art: false });
  const note = (name: string, title: string, body: string, label: string) => {
    const go = button(label, [530, 440, 220, 56]);
    const l = layer(s7, name, [panel('Note', [310, 210, 660, 310], PAPER, { cornerRadius: 0, borderColor: DARK, borderWidth: 4 }), heading(title, [350, 236, 580, 60], { align: 'center' }), words('Feedback', body, [350, 306, 580, 120], { align: 'center' }), go], { modal: true });
    return { l, go };
  };
  const right = note('Right', 'All four are right', 'Oil is the one people miss. Water can make burning oil erupt, and an ABC extinguisher may not put it out.', 'Continue');
  const wrong = note('Not yet', 'Not quite', 'Pallets are wood, so A. Gasoline is a liquid, B. The laptop is plugged in, C. Hot oil needs K.', 'Continue');
  s7.triggers.push(onClick(right.go, { type: 'nextSlide' }), onClick(wrong.go, { type: 'nextSlide' }));
  s7.question = {
    kind: 'dragDrop', maxAttempts: 1, correctLayerId: right.l.id, incorrectLayerId: wrong.l.id,
    choices: items.map((b, i) => ({ blockId: b.id, targetId: targets[burning[i][2]].id })),
    drag: { returnTo: 'any', snap: 'center' }
  };
  s7.nav = { submit: 'show' };

  // ---- 8. One judgment call ----
  const ids = [uid('ch'), uid('ch'), uid('ch')];
  const mc = block('multipleChoice', 'Judgment call', [96, 170, 700, 480], {
    question: 'You\'ve emptied the extinguisher. The fire is smaller, but it\'s still burning. What now?',
    choices: [{ id: ids[0], text: 'Run and find a second extinguisher' }, { id: ids[1], text: 'Leave, close the door, and wait outside for the fire department' }, { id: ids[2], text: 'Throw a bucket of water on what\'s left' }],
    correctChoiceIds: [ids[1]],
    feedbackCorrect: 'Right. You get one try. After that it\'s the fire department\'s job.',
    feedbackIncorrect: 'You get one try. If an extinguisher doesn\'t finish it, leave and close the door behind you.'
  } satisfies Partial<MultipleChoiceProps>, { scale: 1.2 });
  c.result(mc);
  c.open('One try', [heading('It\'s still burning', [96, 70, 900, 70]), mc, picture('fire', [880, 210, 280, 280])]);

  // ---- 9. Results ----
  c.results('You know what to do. Now go find the extinguisher nearest your desk.', 'Have another look at PASS and the fire classes, then try again.');
  return project;
}
