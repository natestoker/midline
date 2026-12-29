import type { Block, GroupProps, MultipleChoiceProps, Project, ShapeProps } from '../types';
import { uid } from '../factory';
import { themeRef } from '../../shared/theme';
import { ACCENT, BODY, DARK, DEEP, HEAD, PALE, PAPER, block, button, course, heading, layer, onClick, panel, picture, words } from './kit';
import type { IconName } from './icons';

// Sample course: food allergies for cafe and restaurant staff, on a
// chalkboard. Shows click to reveal, a winding road, sorting by drag and drop,
// and a question bank that gives each learner three questions out of six.
export function createAllergensProject(): Project {
  const c = course('Allergies on the Menu', 'chalkboard');
  const { project } = c;
  project.completion = { mode: 'viewedAndPassed', passingScore: 70, autoScore: true };
  const CHALK = { borderColor: DARK, borderWidth: 3 };

  // ---- 1. Title ----
  const start = button('Clock in', [510, 470, 260, 66], { fontSize: 28, fontFamily: HEAD });
  const row: IconName[] = ['milk', 'egg', 'fish', 'shrimp', 'chestnut', 'peanuts', 'wheat', 'beans', 'bagel'];
  const s1 = c.open('Allergies on the menu', [
    { ...panel('Board', [70, 50, 1140, 610], PAPER, { ...CHALK, cornerRadius: 10 }) },
    words('Kicker', 'TODAY\'S SPECIAL', [240, 84, 800, 46], { align: 'center', fontSize: 28, color: DEEP, letterSpacing: 4 }),
    block('text', 'Title', [140, 136, 1000, 160], { html: '<h1>Allergies on the menu</h1>', fontSize: 52, align: 'center', color: DARK, fontFamily: HEAD, lineHeight: 1.1 }),
    words('Subtitle', 'Nine foods cause most serious reactions. Know where they hide, and what to do when a guest says "I\'m allergic."', [240, 310, 800, 130], { align: 'center', fontSize: 30 }),
    start,
    ...row.map((icon, i) => picture(icon, [172 + i * 106, 562, 76, 76]))
  ], { art: true, motion: 'cascade' });
  c.next(s1, start);

  // ---- 2. The nine ----
  c.tiles('The big nine', {
    title: 'The big nine, and where they hide',
    lead: 'U.S. law calls these the major allergens. Click each one.',
    hint: 'Start with the one you serve the most of.',
    points: [
      { title: 'Milk', icon: 'milk', body: 'Butter on the toast. Cream in the soup. Most chocolate. Ask what the pan was greased with.' },
      { title: 'Eggs', icon: 'egg', body: 'Mayonnaise, fresh pasta, meringue, and the shine on a brioche bun.' },
      { title: 'Fish', icon: 'fish', body: 'Worcestershire sauce and Caesar dressing usually have anchovies in them.' },
      { title: 'Shellfish', icon: 'shrimp', body: 'Shrimp, crab, lobster. Also any fries that share a fryer with them.' },
      { title: 'Tree nuts', icon: 'chestnut', body: 'Pesto, marzipan, almond milk, and the topping on the green beans.' },
      { title: 'Peanuts', icon: 'peanuts', body: 'Satay sauce, some chili, some brownies. Peanuts are legumes, so this is a separate allergy from tree nuts.' },
      { title: 'Wheat', icon: 'wheat', body: 'Soy sauce, gravy, and the crumbs that hold a crab cake together.' },
      { title: 'Soy', icon: 'beans', body: 'Tofu, miso, many veggie burgers, and a lot of store-bought bread.' },
      { title: 'Sesame', icon: 'bagel', body: 'Tahini, so also hummus. It joined the list in 2023, and older menus may not mention it.' }
    ]
  });

  // ---- 3. What to do ----
  c.designed('When a guest tells you', 'road', {
    title: 'When a guest says "I\'m allergic"',
    points: [
      { title: 'Stop and write it down', body: 'On the ticket, in capitals. Don\'t rely on memory.' },
      { title: 'Ask the kitchen', body: '"I think so" is not an answer.' },
      { title: 'Start clean', body: 'Washed hands, new gloves, clean board, clean pan.' },
      { title: 'Carry it yourself', body: 'On its own, and say what it is when you set it down.' }
    ]
  });

  // ---- 4. Sort the order ----
  const plate = (name: string, x: number, fill: string): Block => block('shape', name, [x, 334, 540, 346], {
    kind: 'roundedRectangle', fill: PALE, borderColor: fill, borderWidth: 4, cornerRadius: 24,
    text: { html: `<p><b>${name}</b></p>`, fontSize: 28, align: 'center', valign: 'bottom', color: DARK, fontFamily: BODY, lineHeight: 1.15, inset: { bottom: 8 } }
  } satisfies Partial<ShapeProps>);
  const no = plate('Has milk in it', 80, themeRef('accent2'));
  const yes = plate('No milk', 660, themeRef('accent5'));
  const dishes: [IconName, string, Block][] = [['croissant', 'Butter croissant', no], ['coffee', 'Black coffee', yes], ['spaghetti', 'Pasta with parmesan', no], ['grapes', 'Bowl of grapes', yes], ['salad', 'Oil and vinegar salad', yes]];
  const cards = dishes.map(([icon, label], i): Block => ({
    ...block('group', label, [66 + i * 234, 176, 212, 136], {
      blocks: [
        panel('Card', [0, 0, 212, 136], PAPER, { ...CHALK, borderWidth: 2, cornerRadius: 12 }),
        picture(icon, [70, 10, 72, 72]),
        words('Label', label, [4, 86, 204, 44], { fontSize: 22, align: 'center', valign: 'center' })
      ]
    } satisfies GroupProps),
    accLabel: label, drag: { returnIfMissed: true, snap: true }
  }));
  const s4 = c.open('Sort the order', [
    heading('Table 4 can\'t have milk', [66, 36, 1100, 70]),
    words('Instructions', 'Drag each item to the side it belongs on, then press Submit.', [66, 108, 1100, 50], { fontSize: 26 }),
    no, yes, ...cards
  ], { art: true });
  const note = (name: string, title: string, body: string) => {
    const go = button('Continue', [530, 440, 220, 60], { fontSize: 24, fontFamily: HEAD });
    const l = layer(s4, name, [panel('Note', [290, 200, 700, 330], PALE, { ...CHALK, cornerRadius: 12 }), heading(title, [330, 226, 620, 64], { align: 'center' }), words('Feedback', body, [330, 300, 620, 130], { align: 'center', fontSize: 27 }), go], { modal: true });
    s4.triggers.push(onClick(go, { type: 'nextSlide' }));
    return l;
  };
  const right = note('Right', 'Table 4 can eat', 'Butter and parmesan are both milk. You\'d be surprised how often butter gets forgotten.');
  const wrong = note('Not yet', 'Check the butter', 'The croissant is full of butter and parmesan is cheese, so both have milk. The other three don\'t.');
  s4.question = {
    kind: 'dragDrop', maxAttempts: 1, correctLayerId: right.id, incorrectLayerId: wrong.id,
    choices: cards.map((b, i) => ({ blockId: b.id, targetId: dishes[i][2].id })),
    drag: { returnTo: 'any', snap: 'tile' }
  };
  s4.nav = { submit: 'show' };

  // ---- 5 to 10. The question bank ----
  const ask = (name: string, icon: IconName, question: string, choices: string[], correct: number, yesText: string, noText: string) => {
    const list = choices.map((text) => ({ id: uid('ch'), text }));
    const mc = block('multipleChoice', name, [80, 130, 760, 520], {
      question, choices: list, correctChoiceIds: [list[correct].id], feedbackCorrect: yesText, feedbackIncorrect: noText
    } satisfies Partial<MultipleChoiceProps>, { scale: 1.3 });
    c.result(mc);
    return c.open(name, [heading('Quick check', [80, 40, 900, 70]), mc, picture(icon, [920, 240, 260, 260])], { art: true });
  };
  const pool = [
    ask('The soup', 'shrimp', 'A guest is allergic to shellfish. You\'re not sure what\'s in the soup. What do you say?',
      ['"It should be fine."', '"Let me check with the kitchen."', '"You could pick out the shrimp."'], 1,
      'Right. Then come back with a real answer.', 'Guessing is how people get hurt. Go and ask the kitchen.'),
    ask('Picked off', 'peanuts', 'You take the peanuts off a finished salad. Is it safe for a guest with a peanut allergy?',
      ['Yes, once they\'re all gone', 'No, it has to be made again'], 1,
      'Right. Traces stay behind, and traces are enough.', 'Traces stay on the leaves, and traces are enough. Make a new one.'),
    ask('Hidden fish', 'fish', 'Which of these usually has fish in it?',
      ['Ketchup', 'Yellow mustard', 'Worcestershire sauce'], 2,
      'Yes, anchovies. It\'s in a lot of burgers and Bloody Marys.', 'It\'s Worcestershire sauce. Most brands are made with anchovies.'),
    ask('Hummus', 'bagel', 'A guest with a sesame allergy orders the hummus. What\'s the problem?',
      ['The tahini', 'The chickpeas', 'The lemon'], 0,
      'Right. Tahini is ground sesame.', 'It\'s the tahini. Tahini is ground sesame.'),
    ask('A bad reaction', 'cook', 'A guest\'s lips are swelling and they can\'t catch their breath. What comes first?',
      ['Bring them water and wait a minute', 'Find out which dish it was', 'Call 911 and ask if they carry epinephrine'], 2,
      'Right. Call first, and stay with them until help arrives.', 'Call 911 first. Ask about epinephrine, and stay with them. The dish can wait.'),
    ask('Next order up', 'cook', 'You just plated a peanut noodle dish. The next ticket says PEANUT ALLERGY. What now?',
      ['Wipe your gloves on a towel', 'Wash up, change gloves, and get a clean board and pan', 'Make it on the other end of the same board'], 1,
      'Right. Clean everything that touched the last dish.', 'A towel just moves it around. Wash up, change gloves, and start with clean tools.')
  ];
  project.banks = [{ id: uid('bnk'), name: 'Allergy questions', slideIds: pool.map((s) => s.id), draw: 3, shuffle: true }];

  c.results('Nice work. Table 4 is in good hands.', 'Go back over the big nine, then have another go. You\'ll get different questions.');
  return project;
}
