import type { Block, SliderProps } from '../src/schema/types';
import { canBecomeDial, toDial, toShape } from '../src/blocks/slider/convert';
import { barLook } from '../src/blocks/slider/bar';
import { ownTiming, paragraphStarts, startOfParagraph } from '../src/shared/paragraphs';
import { timelineDuration } from '../src/engine/timeline';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `${JSON.stringify(got)} not ${JSON.stringify(want)}`); };
const fade = { type: 'fade', duration: 0.5, ease: 'power2.out' };
const make = (type: string, props: object, more: object = {}) => ({ id: 'b', type, x: 0, y: 0, w: 100, h: 100, props, ...more }) as unknown as Block;

// ---- paragraphs ----
const text = make('text', { html: '<p>a</p><p>b</p>' }, { timing: { start: 1, animIn: fade, paragraphs: [0, 2] } });
eq('text by paragraph gives its starts', paragraphStarts(text), [0, 2]);
eq('a paragraph with no start of its own takes the last one', startOfParagraph([0, 2], 5), 2);
eq('the text box itself has no entrance then', ownTiming(text)?.animIn, undefined);
eq('without an entrance there is nothing to do by paragraph', paragraphStarts(make('text', { html: '<p>a</p>' }, { timing: { start: 0, paragraphs: [0] } })), null);
const card = make('shape', { kind: 'rectangle', fill: '#ffffff', borderWidth: 0, text: { html: '<p>a</p>' } }, { timing: { start: 1, animIn: fade, paragraphs: [3] } });
eq('a filled shape still comes in first', ownTiming(card)?.animIn, fade);
eq('the last paragraph counts in the length of the slide', timelineDuration({ duration: 5 }, [{ ...text, timing: { ...text.timing!, paragraphs: [0, 40] } }]) >= 41, true);

// ---- slider looks ----
const look = { thumb: '#111111', hover: { thumb: '#222222' }, disabled: { thumb: '#333333' }, states: { selected: { thumb: '#444444' }, down: { track: '#555555' } } };
const vars = (state?: never) => { const s = barLook({ look } as unknown as SliderProps, state).style as Record<string, string>; return [s['--thumb'], s['--thumb-hover'], s['--track-down']]; };
eq('Normal, with Hover and Down under the pointer', vars(), ['#111111', '#222222', '#555555']);
eq('Selected wins over Hover', vars('selected' as never).slice(0, 2), ['#444444', '#444444']);
eq('so does Disabled', vars('disabled' as never).slice(0, 2), ['#333333', '#333333']);
eq('a state with no look of its own is the Normal one', vars('visited' as never)[0], '#111111');

// ---- dials ----
const shape = make('shape', { kind: 'ellipse', fill: '#ffffff' }, { rotation: 30 });
toDial(shape);
eq('a shape becomes a dial standing as it was placed', [shape.type, (shape.props as SliderProps).knobTurn, shape.rotation ?? null], ['slider', 165, null]);
toShape(shape);
eq('and turns back', [shape.type, shape.rotation, (shape.props as { kind: string }).kind], ['shape', 30, 'ellipse']);
eq('a line cannot be a dial', canBecomeDial(make('shape', { kind: 'line', isLine: true })), false);
eq('nor can an empty picture', canBecomeDial(make('image', { src: '' })), false);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
if (fails) process.exit(1);
