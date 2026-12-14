// Midline people: Midline's own character set. Every pose and face draws,
// each part takes its own color, every picture shares one frame, and poses
// and faces become the picture's states (made, replaced and left out).
import { midlinePeople as g, MIDLINE_VIEW, POSES as POSES_FOR_TEST, solveArm, UPPER_ARM, FOREARM } from '../src/editor/characters/midline';
import { applyCharacter, characterColorsFor, characterGenerators, characterPicture, characterStates, type CharacterChoice } from '../src/editor/characters/generators';
import { cleanChoice } from '../src/editor/characters/library';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };
const part = (svg: string, id: string) => {
  const start = svg.indexOf(`data-part="${id}"`);
  if (start < 0) return '';
  const next = svg.indexOf('data-part=', start + 10);
  return svg.slice(start, next < 0 ? undefined : next);
};
const svgOf = (src: string) => Buffer.from(src.split(',')[1], 'base64').toString('utf8');
const opts = (id: string) => g.slots.find((s) => s.id === id)!.options.map((o) => o.id);

// ---- the set ---------------------------------------------------------------------------
eq('Midline people comes first in the builder', characterGenerators()[0], { id: 'midline', name: 'Midline people' });
eq('its parts', g.slots.map((s) => s.label), ['Pose', 'Face', 'Hair', 'Brows', 'Nose', 'Mouth', 'Top', 'Neckline', 'Bottom', 'Facial hair', 'Glasses']);
eq('thirty-six poses', opts('pose'), ['standing', 'pointing', 'waving', 'armsCrossed', 'presenting', 'handsOnHips', 'thumbsUp', 'shrug', 'raisedHand', 'handsClasped', 'pointLeft', 'pointUpLeft', 'pointUp', 'pointDown', 'celebrate', 'clipboard', 'stop', 'peace', 'okSign', 'thumbsDown', 'fistPump', 'oneMoment', 'pointSelf', 'handOnHeart', 'facepalm', 'shh', 'handsUp', 'armsOpen', 'twoThumbs', 'pointRight', 'hipPoint', 'handToEar', 'headScratch', 'salute', 'mug', 'phone']);
eq('eleven faces', opts('expression'), ['neutral', 'happy', 'surprised', 'concerned', 'confused', 'angry', 'laughing', 'excited', 'wink', 'smirk', 'sad']);
eq('thirteen hair styles', opts('hair'), ['short', 'sidePart', 'pixie', 'bob', 'long', 'ponytail', 'bun', 'curly', 'coily', 'locs', 'buzz', 'receding', 'none']);
const faceOf = (parts: Record<string, string>) => part(g.render({ ...g.defaults(), parts: { ...g.defaults().parts, ...parts } }), 'face');
for (const id of ['brows', 'nose', 'mouth']) yes(`each ${id} style draws differently`, new Set(opts(id).map((o) => faceOf({ [id]: o, expression: 'neutral' }))).size === 4);
for (const expression of ['happy', 'laughing', 'excited', 'surprised']) yes(`full lips show on the ${expression} open mouth`, faceOf({ expression, mouth: 'full' }) !== faceOf({ expression, mouth: 'medium' }));
{
  // Each gesture hand draws something its own.
  const handOf = (pose: string) => g.render({ ...g.defaults(), parts: { ...g.defaults().parts, pose } });
  const gestures = ['stop', 'peace', 'okSign', 'thumbsDown', 'oneMoment'];
  const drawn = new Set(gestures.map(handOf));
  eq('each gesture pose draws differently', drawn.size, gestures.length);
}
{
  // Arms keep one length in every pose: an arm in the picture plane has its
  // full upper arm and forearm; one reaching toward the viewer may look
  // shorter, never longer.
  const src = POSES_FOR_TEST;
  const bad: string[] = [];
  for (const [id, pose] of Object.entries(src)) {
    for (const side of ['left', 'right'] as const) {
      const sh: [number, number] = side === 'left' ? [150, 262] : [250, 262];
      const a = solveArm(sh, pose[side]);
      const up = Math.hypot(a.elbow[0] - sh[0], a.elbow[1] - sh[1]);
      const fore = Math.hypot(a.wrist[0] - a.elbow[0], a.wrist[1] - a.elbow[1]);
      const ok = pose[side].fore ? up <= UPPER_ARM + 1 && fore <= FOREARM + 1 : Math.abs(up - UPPER_ARM) < 1 && Math.abs(fore - FOREARM) < 1;
      if (!ok) bad.push(`${id} ${side} ${Math.round(up)}/${Math.round(fore)}`);
    }
  }
  eq('every arm keeps its length', bad, []);
}
eq('a character saved in the removed Thinking pose draws Standing', g.render({ ...g.defaults(), parts: { ...g.defaults().parts, pose: 'thinking' } }), g.render({ ...g.defaults(), parts: { ...g.defaults().parts, pose: 'standing' } }));
yes('a character saved before face styles keeps its face', faceOf({ brows: undefined as unknown as string, nose: undefined as unknown as string, mouth: undefined as unknown as string }) === faceOf({ brows: 'natural', nose: 'line', mouth: 'medium' }));

// ---- every combination draws -----------------------------------------------------------
const base = g.defaults();
let bad = '';
for (const pose of opts('pose')) for (const expression of opts('expression')) for (const top of opts('top')) for (const bottom of opts('bottom')) {
  const svg = g.render({ ...base, parts: { ...base.parts, pose, expression, top, bottom } });
  if (/NaN|undefined/.test(svg) || !svg.includes('data-part="head"')) bad = `${pose}/${expression}/${top}/${bottom}`;
}
eq('every pose, face, top and bottom draws without gaps', bad, '');
for (const hair of opts('hair')) yes(`hair ${hair} draws`, !/NaN|undefined/.test(g.render({ ...base, parts: { ...base.parts, hair } })));

// ---- necklines -------------------------------------------------------------------------
eq('four necklines', opts('neckline'), ['crew', 'vneck', 'scoop', 'collar']);
const neckOf = (neckline: string, top = 'tshirt') => part(g.render({ ...base, parts: { ...base.parts, neckline, top } }), 'neck');
yes('each neckline draws differently', new Set(opts('neckline').map((n) => neckOf(n))).size === 4);
yes('a blazer has no neckline of its own', neckOf('vneck', 'blazer') === neckOf('scoop', 'blazer'));
yes('a character saved before necklines gets a crew neck', part(g.render({ ...base, parts: { ...base.parts, neckline: undefined as unknown as string } }), 'neck') === neckOf('crew'));

// ---- the far (darker) arm is behind the body unless it crosses the front ------------------
const order = (pose: string) => { const s = g.render({ ...base, parts: { ...base.parts, pose } }); return { far: part(s, 'farArm'), top: s.indexOf('data-part="top"'), farAt: s.indexOf('data-part="farArm"') }; };
for (const pose of ['standing', 'pointing', 'waving', 'presenting', 'handsOnHips']) {
  const o = order(pose);
  yes(`${pose}: the far arm is drawn behind the body`, o.far.includes('stroke=') && o.farAt < o.top);
}
for (const pose of ['armsCrossed']) yes(`${pose}: the far arm crosses in front`, !order(pose).far.includes('stroke='));

// ---- no outlines: shapes are filled, not stroked (except limbs and features) -------------
const s0 = g.render(base);
yes('no black outlines', !/stroke="#000000"/.test(s0) && !/stroke="#1b1b1b"/.test(s0));

// ---- Nathan's persona style ------------------------------------------------------------
for (const top of opts('top')) yes(`${top}: no light line on the shirt`, !part(g.render({ ...base, parts: { ...base.parts, top } }), 'top').includes('stroke="#ffffff"'));
yes('no white line along the jaw or ear', !part(s0, 'head').includes('stroke="#ffffff"'));
yes('the ear line is the nose line color', (part(s0, 'head').match(/M145 120 Q135 129 143 139" fill="none" stroke="(#[0-9a-f]{6})"/)?.[1] ?? 'x') === (/M214 112[^>]*stroke="(#[0-9a-f]{6})"/.exec(s0)?.[1] ?? 'y'));
yes('the side turned away is a darker tone of the top', (part(s0, 'top').match(/fill="#[0-9a-f]{6}"/g) ?? []).length >= 2);
yes('coily hair is one of the styles', opts('hair').includes('coily'));

yes('no loose echo strokes beside the hair or shoulder', !s0.includes('data-part="echo"') && !part(s0, 'hairBack').includes('fill='));

// ---- colors --------------------------------------------------------------------------------
const colored: CharacterChoice = { parts: { ...base.parts, top: 'blazer', bottom: 'skirt', glasses: 'round', facialHair: 'beard' }, colors: { skin: '#8d5524', hair: '#e3c07a', top: '#7c4dcc', shirt: '#fde68a', bottom: '#1f5f4a', shoes: '#e5484d', glasses: '#2f6fdf' } };
const sc = g.render(colored);
yes('skin colors the head', part(sc, 'head').includes('#8d5524'));
yes('and the bare legs under a skirt', part(sc, 'legs').includes('stroke="#8d5524"'));
yes('hair colors the hair', part(sc, 'hair').includes('#e3c07a') && !part(sc, 'top').includes('#e3c07a'));
yes('and the beard', part(sc, 'facialHair').includes('#e3c07a'));
yes('top colors the blazer and its sleeves', part(sc, 'top').includes('#7c4dcc') && part(sc, 'arms').includes('#7c4dcc'));
yes('shirt colors the shirt under the blazer', part(sc, 'top').includes('#fde68a'));
yes('bottom colors the skirt', part(sc, 'legs').includes('#1f5f4a'));
yes('shoes color the shoes', part(sc, 'legs').includes('fill="#e5484d"'));
yes('glasses color the frames', part(sc, 'glasses').includes('#2f6fdf'));
eq('Shirt only shows with a blazer, Glasses only with glasses',
  [characterColorsFor(g, base).map((c) => c.id), characterColorsFor(g, colored).map((c) => c.id)],
  [['skin', 'hair', 'top', 'bottom', 'shoes'], ['skin', 'hair', 'top', 'shirt', 'bottom', 'shoes', 'glasses']]);
yes('light hair still gets a visible brow', /stroke="#([0-9a-f]{6})" stroke-width="6"/.test(sc) && !part(sc, 'face').includes('stroke="#e3c07a"'));
yes('a color from a file that is not hex never reaches the markup', !g.render({ ...base, colors: { top: 'red"/><script>' } }).includes('script'));
eq('an unknown pose draws the standing pose', g.render({ ...base, parts: { ...base.parts, pose: '__proto__' } }), g.render(base));

// ---- one frame --------------------------------------------------------------------------
eq('every picture uses one frame', characterPicture(g, { ...base, parts: { ...base.parts, pose: 'presenting' } }).view, MIDLINE_VIEW);

// ---- states ----------------------------------------------------------------------------
const states = characterStates(g, base);
eq('every other pose and face is a state', Object.keys(states), ['Pointing', 'Waving', 'Arms crossed', 'Presenting', 'Hands on hips', 'Thumbs up', 'Shrug', 'Raised hand', 'Hands clasped', 'Pointing left', 'Pointing up left', 'Pointing up', 'Pointing down', 'Celebrating', 'Holding a clipboard', 'Stop', 'Peace sign', 'OK sign', 'Thumbs down', 'Fist pump', 'One finger up', 'Pointing at self', 'Hand on heart', 'Facepalm', 'Shh', 'Hands up', 'Arms open', 'Two thumbs up', 'Pointing right', 'Hand on hip, pointing', 'Listening', 'Scratching head', 'Salute', 'Holding a mug', 'On the phone', 'Neutral', 'Surprised', 'Concerned', 'Confused', 'Angry', 'Laughing', 'Excited', 'Wink', 'Smirk', 'Sad']);
yes('a state shows only its part changed', (() => {
  const w = svgOf(states.Waving);
  return w.includes(`viewBox="${MIDLINE_VIEW}"`) && w === svgOf(characterPicture(g, { ...base, parts: { ...base.parts, pose: 'waving' } }).src);
})());
eq('turned off, there are none', characterStates(g, { ...base, states: false }), {});

const block: { props: Record<string, unknown>; customStates?: Record<string, { src?: string; fill?: string }>; initialState?: string } = { props: { src: '' } };
const pic = characterPicture(g, base);
applyCharacter(block, g, base, pic.src, pic.view);
eq('the block gets its states', Object.keys(block.customStates ?? {}).length, 45);
eq('and remembers which it made', (block.props.character as { states: string[] }).states.length, 45);
block.customStates!.Mine = { fill: '#ff0000' };
block.customStates!.Waving.fill = '#00ff00';
block.initialState = 'custom:Neutral';
// Pick Neutral as the face: Neutral stops being a state and Happy becomes one.
const next = { ...base, parts: { ...base.parts, expression: 'neutral' } };
const pic2 = characterPicture(g, next);
applyCharacter(block, g, next, pic2.src, pic2.view);
yes('a new face swaps Neutral for Happy', Boolean(block.customStates!.Happy?.src) && !block.customStates!.Neutral);
eq('the author\'s own state stays', block.customStates!.Mine, { fill: '#ff0000' });
eq('a look added to a made state stays', block.customStates!.Waving.fill, '#00ff00');
eq('a start state that is gone goes back to Normal', block.initialState, undefined);
applyCharacter(block, g, { ...next, states: false }, pic2.src, pic2.view);
eq('turning states off keeps only the author\'s own', Object.keys(block.customStates ?? {}).sort(), ['Mine', 'Waving'].filter((n) => n === 'Mine'));

// ---- saved characters ------------------------------------------------------------------
eq('a saved Midline character keeps its parts', cleanChoice(g, { parts: { pose: 'waving', hair: 'bun', top: 'nope' }, colors: { top: '#123456' } }).parts,
  { ...base.parts, pose: 'waving', hair: 'bun' });

console.log(fails ? `\n${fails} FAILED` : '\nAll passed');
process.exit(fails ? 1 : 0);
