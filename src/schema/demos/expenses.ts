import type { Project, Slide } from '../types';
import { uid } from '../factory';
import { buildSimulation, type SimAction, type SimMode, type SimStep } from '../../shared/simulation';
import { BODY, DARK, DEEP, HEAD, PALE, block, button, course, onClick, panel, picture, words } from './kit';

// Sample course: software training in the Soft pastel look. Shows a screen
// simulation three ways (watch it, try it, do it alone) made by the same code
// as Insert > Screen simulation. The app, Penny, is made up and drawn here.

const PLUM = '#5B4B8A', LINE = '#D9CFEA', SOFT = '#EFE7FB', GRAY = '#5C5570';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const t = (x: number, y: number, s: string, size = 18, fill = '#3A3350', more = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${more}>${esc(s)}</text>`;
const box = (x: number, y: number, w: number, h: number, fill: string, stroke = fill, r = 10) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
const bold = 'font-weight="700"';
const mid = 'text-anchor="middle" font-weight="700"';

function app(title: string, body: string): string {
  const nav = ['Home', 'Reports', 'Cards', 'Help'].map((n, i) => (i === 1 ? box(16, 100 + i * 52, 188, 42, '#ffffff33', 'none') : '') + t(40, 128 + i * 52, n, 18, '#ffffff', i === 1 ? bold : '')).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" font-family="Segoe UI, Helvetica, Arial, sans-serif"><rect width="1280" height="720" fill="#FBF9FE"/><rect width="220" height="720" fill="${PLUM}"/>`
    + `<circle cx="44" cy="48" r="18" fill="#F7C873"/>${t(44, 55, 'P', 20, '#3A3350', mid)}${t(74, 56, 'Penny', 24, '#ffffff', bold)}${nav}`
    + `<rect x="220" width="1060" height="84" fill="#ffffff"/><path d="M220 84H1280" stroke="${LINE}" stroke-width="2"/>${t(256, 53, title, 26, '#3A3350', bold)}<circle cx="1230" cy="42" r="20" fill="#F29CB7"/>${t(1230, 48, 'JR', 15, '#3A3350', mid)}${body}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}
const line = (y: number, name: string, when: string, sum: string, state: string, fill: string) => `<path d="M256 ${y + 52}H1240" stroke="${LINE}" stroke-width="2"/>${t(280, y + 32, name, 18, '#3A3350', bold)}${t(640, y + 32, when, 18, GRAY)}${t(840, y + 32, sum)}${box(1040, y + 9, 130, 34, fill, fill, 17)}${t(1105, y + 32, state, 16, '#3A3350', mid)}`;
const list = (more = '') => box(256, 170, 984, 330, '#ffffff', LINE) + t(280, 206, 'Report', 15, GRAY) + t(640, 206, 'Date', 15, GRAY) + t(840, 206, 'Total', 15, GRAY) + t(1060, 206, 'Status', 15, GRAY) + `<path d="M256 222H1240" stroke="${LINE}" stroke-width="2"/>${more}`;
const OLD = (y: number) => line(y, 'Team lunch', 'Oct 2', '$61.75', 'Paid', '#CDEBDD') + line(y + 54, 'Printer paper', 'Sep 18', '$23.10', 'Paid', '#CDEBDD');
const NEW_BUTTON = box(1060, 104, 180, 48, PLUM) + t(1150, 135, 'New report', 18, '#ffffff', mid);
const form = (name: string, receipt: boolean) => t(256, 136, 'Report name', 17, '#3A3350', bold) + box(256, 150, 560, 52, '#ffffff', '#8A7FA8') + t(272, 183, name, 20)
  + t(256, 256, 'Receipts', 17, '#3A3350', bold)
  + (receipt ? box(256, 272, 984, 74, '#ffffff', LINE) + box(274, 286, 38, 46, '#F7C873') + t(334, 316, 'Blue Door Cafe', 19, '#3A3350', bold) + t(640, 316, 'Oct 14', 18, GRAY) + t(1130, 316, '$84.20', 19, '#3A3350', bold)
    : `<rect x="256" y="272" width="984" height="150" rx="10" fill="${SOFT}" stroke="#8A7FA8" stroke-width="2" stroke-dasharray="8 7"/>` + t(748, 318, 'No receipts yet', 18, GRAY, 'text-anchor="middle"') + box(648, 344, 200, 50, PLUM) + t(748, 376, 'Add receipt', 18, '#ffffff', mid))
  + t(940, 486, 'Total', 18, GRAY) + t(1010, 487, receipt ? '$84.20' : '$0.00', 26, '#3A3350', bold)
  + box(940, 510, 300, 56, receipt ? PLUM : '#D5CFE0') + t(1090, 545, 'Submit for approval', 18, receipt ? '#ffffff' : '#5C5570', mid);

interface Screen { src: string; alt: string; action: SimAction; box: [number, number, number, number]; target: string; text?: string; say: string; task: string }
const SCREENS: Screen[] = [
  { src: app('Reports', NEW_BUTTON + list(OLD(222))), alt: 'Penny, an expense app. The Reports page lists two old reports, with a New report button at the top right.', action: 'click', box: [1060, 104, 180, 48], target: 'New report', say: 'Go to Reports and click New report.', task: 'You\'re back from Denver. Start an expense report.' },
  { src: app('New report', form('', false)), alt: 'An empty report with a name box, an Add receipt button and a total of zero.', action: 'type', box: [256, 150, 560, 52], target: 'Report name', text: 'Denver trip', say: 'Give it a name you\'ll know later. Type Denver trip.', task: 'Name the report Denver trip.' },
  { src: app('New report', form('Denver trip', false)), alt: 'The report is named Denver trip. It has no receipts yet.', action: 'click', box: [648, 344, 200, 50], target: 'Add receipt', say: 'Click Add receipt. Penny reads the date and amount from the photo.', task: 'You have a receipt from the Blue Door Cafe. Add it.' },
  { src: app('New report', form('Denver trip', true)), alt: 'The report now has one receipt, from Blue Door Cafe, for $84.20.', action: 'click', box: [940, 510, 300, 56], target: 'Submit for approval', say: 'Check the total against your receipt, then click Submit for approval.', task: 'The total matches your receipt. Send it to your manager.' }
];
const DONE = app('Reports', NEW_BUTTON + list(line(222, 'Denver trip', 'Oct 16', '$84.20', 'Sent', '#FBE3B5') + OLD(276)));

export function createExpensesProject(): Project {
  const c = course('Your First Expense Report', 'soft');
  const { project } = c;
  project.completion = { mode: 'viewedAndPassed', passingScore: 75, autoScore: true };
  const scenes = ['Start here', 'Watch it', 'Try it', 'On your own'].map((name) => ({ id: uid('scn'), name }));
  project.scenes = scenes;
  const into = (i: number, ...slides: Slide[]) => slides.forEach((s) => { s.sceneId = scenes[i].id; });

  // ---- Title ----
  const start = button('Let\'s go', [90, 520, 200, 62], { fontSize: 24, fontFamily: HEAD, radius: 31 });
  const s1 = c.open('Your first expense report', [
    block('text', 'Title', [90, 130, 600, 230], { html: '<h1>Your first expense report</h1>', fontSize: 40, color: DEEP, fontFamily: HEAD, lineHeight: 1.1 }),
    words('Subtitle', 'Three clicks and a bit of typing. Watch it once, try it with help, then do one on your own.', [90, 376, 540, 120], { fontSize: 25 }),
    start,
    { ...panel('Shadow card', [716, 176, 480, 330], PALE, { cornerRadius: 24 }), rotation: 4 },
    { ...block('image', 'The app', [700, 170, 500, 282], { src: SCREENS[3].src, fit: 'cover', alt: 'The Penny expense app with a report ready to send', look: { corners: [0.06, 0.06] } }), rotation: -3, shadow: { color: '#5B4B8A', opacity: 0.25, blur: 24, distance: 10, angle: 90 } },
    { ...picture('receipt', [1010, 400, 150, 150]), rotation: 10 },
    { ...picture('plane', [690, 440, 120, 120]) }
  ], { motion: 'cascade' });
  c.next(s1, start);
  into(0, s1);

  into(0, c.designed('Before you start', 'cards', {
    title: 'Have these three things ready',
    points: [
      { title: 'The receipt', icon: 'receipt', body: 'A photo is fine if the date, the place and the total are readable.' },
      { title: 'The trip dates', icon: 'calendar', body: 'You have 30 days from the day you get home.' },
      { title: 'How you paid', icon: 'card', body: 'Company card charges show up in Penny by themselves. Your own card needs a receipt.' }
    ]
  }));

  const steps = (mode: SimMode): SimStep[] => SCREENS.map((s) => ({
    id: uid('stp'), src: s.src, w: 1280, h: 720, action: s.action, target: s.target, text: s.text,
    box: { x: s.box[0] / 1280, y: s.box[1] / 720, w: s.box[2] / 1280, h: s.box[3] / 720 }, say: mode === 'test' ? s.task : s.say
  }));
  const simulate = (scene: number, mode: SimMode) => {
    const { slides, variables } = buildSimulation(steps(mode), mode, { width: 1280, height: 720 });
    slides.forEach((s, i) => { const screen = s.layers[0].blocks[0]; screen.props = { ...screen.props, alt: SCREENS[i].alt } as typeof screen.props; });
    project.slides.push(...slides);
    project.variables.push(...variables);
    into(scene, ...slides);
    return slides;
  };
  // A page between two rounds.
  const between = (scene: number, name: string, title: string, body: string, label: string) => {
    const go = button(label, [490, 470, 300, 64], { fontSize: 24, fontFamily: HEAD, radius: 32 });
    const s = c.open(name, [
      block('text', 'Title', [190, 190, 900, 110], { html: `<h1>${title}</h1>`, fontSize: 36, align: 'center', color: DEEP, fontFamily: HEAD, lineHeight: 1.15 }),
      words('Text', body, [290, 310, 700, 120], { fontSize: 26, align: 'center' }), go
    ], { motion: 'pop' });
    s.triggers.push(onClick(go, { type: 'nextSlide' }));
    into(scene, s);
  };

  between(1, 'Watch it once', 'Watch it once', 'The pointer does the work. It takes about 20 seconds, and you can pause it.', 'Play it');
  simulate(1, 'view');
  between(2, 'Now you try', 'Now you try', 'The instructions stay on screen. If you click the wrong spot, the right one lights up.', 'Start');
  simulate(2, 'try');
  between(3, 'On your own', 'Now on your own', 'Same trip, no hints. Each step counts toward your score.', 'I\'m ready');
  simulate(3, 'test');
  const sent = c.open('Sent', [
    { ...block('image', 'Screen', [0, 0, 1280, 720], { src: DONE, fit: 'fill', alt: 'The Reports page. Denver trip is at the top of the list, marked Sent.' }) },
    panel('Note', [390, 530, 640, 130], '#FFFFFF', { cornerRadius: 24, borderColor: PLUM, borderWidth: 3 }),
    words('Note text', 'That\'s it. Your manager gets an email, and the money usually lands with your next paycheck.', [420, 540, 580, 110], { align: 'center', valign: 'center', fontSize: 22, color: DARK, fontFamily: BODY })
  ], { art: false });
  into(3, sent, c.results('You\'re set. Do your real one while it\'s fresh.', 'One more round will do it. Go back to "Now you try" if you want the hints.'));
  return project;
}
