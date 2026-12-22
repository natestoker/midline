// Words inside a shape are treated as text everywhere a text box is.
import { asTextBlock, canHoldText, newShapeText, textPropsOf, wordsShare } from '../src/shared/shapeText';
import { applyStyle, copyStyle } from '../src/editor/formatPainter';
import { lowContrastText } from '../src/publish/contrastCheck';
import { collectText, replaceInCourse } from '../src/publish/courseText';
import { joinWords } from '../src/publish/storyJoinWords';
import { runTool } from '../src/assistant/tools';
import { createDemoProject } from '../src/schema/factory';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const words = (html: string, more: any = {}) => ({ html, fontSize: 18, align: 'center', valign: 'center', color: '#ffffff', ...more });
const shape = (id: string, props: any = {}): any => ({ id, name: id, type: 'shape', x: 0, y: 0, w: 200, h: 100, props: { kind: 'rectangle', fill: '#115566', borderColor: 'transparent', borderWidth: 0, ...props } });
const course = (...blocks: any[]): any => ({ id: 'p', title: 't', variables: [], slides: [{ id: 's1', name: 'One', width: 960, height: 540, triggers: [], layers: [{ id: 'l', name: 'Base', visibleByDefault: true, blocks }] }] });

eq('a line and an open path hold no words', [canHoldText(shape('a')), canHoldText(shape('b', { isLine: true })), canHoldText(shape('c', { openPath: true }))], [true, false, false]);
eq('a stray string from an older project is not words', textPropsOf(shape('a', { text: 'Old label' })), undefined);
eq('a callout keeps its words above the tail', [wordsShare(shape('a', { kind: 'calloutRectangle' }).props), asTextBlock(shape('a', { kind: 'calloutRectangle' }), words('x') as any).h], [0.7, 70]);
eq('new words show on the fill', [newShapeText(shape('a').props).color, newShapeText(shape('a', { fill: '#ffffff' }).props).color], ['#f2f5f9', undefined]);

const a = shape('a', { text: words('<p>Read this</p>', { fontFamily: 'Lato', bold: true }) });
eq('find, replace and translation list them once', collectText(course(a)).filter((u) => u.text === 'Read this' || /Read this/.test(u.text)).length, 1);
const p = course(structuredClone(a));
eq('replace changes them', [replaceInCourse(p, 'Read', 'Open'), p.slides[0].layers[0].blocks[0].props.text.html], [1, '<p>Open this</p>']);
eq('the contrast check judges them on their own fill', [lowContrastText(course(a)).length, lowContrastText(course(shape('b', { fill: '#eeeeee', text: words('<p>Pale</p>') }))).map((f) => f.blockId)], [0, ['b']]);

const b = shape('b', { fill: '#ffffff', text: words('<p>Mine</p>', { color: '#000000' }) });
applyStyle(b, copyStyle(a));
eq('the format painter copies the look and leaves the words', [b.props.fill, b.props.text.color, b.props.text.fontFamily, b.props.text.html], ['#115566', '#ffffff', 'Lato', '<p>Mine</p>']);

const twin = course(shape('box'), { id: 'w', name: 'box text', type: 'text', x: 0, y: 0, w: 200, h: 100, props: words('<p>Twin</p>') });
const joined = joinWords(twin, () => false).slides[0].layers[0].blocks;
eq('an older shape and the text over it are saved as one', [joined.length, (joined[0].props as any).text?.html], [1, '<p>Twin</p>']);

const demo = createDemoProject();
demo.slides[0].layers[0].blocks.push(shape('mine'));
const props = () => demo.slides[0].layers[0].blocks.find((x) => x.id === 'mine')!.props as any;
runTool(demo, 'update_block', { block_id: 'mine', props: { text: 'From the assistant' } });
eq('the assistant can type into a shape with a plain string', [/From the assistant/.test(props().text?.html), props().text?.align], [true, 'center']);
runTool(demo, 'update_block', { block_id: 'mine', props: { text: { fontSize: 30 } } });
eq('and change one setting without losing the words', [/From the assistant/.test(props().text?.html), props().text?.fontSize], [true, 30]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
