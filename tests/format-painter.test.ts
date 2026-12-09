// Format painter: the look travels, content and layout don't.
import { applyStyle, copyStyle } from '../src/editor/formatPainter';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const shapeA: any = { id: 'a', type: 'shape', x: 1, y: 2, w: 100, h: 50, name: 'A',
  props: { kind: 'ellipse', fill: '#ff0000', borderColor: '#000000', borderWidth: 3, cornerRadius: 12, lineEnd: { type: 'triangle' } },
  shadow: { color: '#000', opacity: 0.5, blur: 8, distance: 4, angle: 45 }, stateStyles: { hover: { fill: '#00ff00' } } };
const shapeB: any = { id: 'b', type: 'shape', x: 300, y: 300, w: 20, h: 20, name: 'B', reflection: { opacity: 0.3, size: 0.5, distance: 0 },
  props: { kind: 'star', fill: '#ffffff', borderColor: '#cccccc', borderWidth: 0, cornerRadius: 0, noFill: true } };
const button: any = { id: 'c', type: 'button', x: 0, y: 0, w: 10, h: 10, props: { label: 'Go', variant: 'solid', fontSize: 16, fill: '#123456' } };
const text: any = { id: 'd', type: 'text', x: 0, y: 0, w: 10, h: 10, props: { html: '<p>Hi</p>', fontSize: 20, align: 'left', color: '#222222', fontFamily: 'Lato' } };

const clip = copyStyle(shapeA);
const n = applyStyle(shapeB, clip);
eq('shape to shape: fill, border, corner, line end and shadow', [shapeB.props.fill, shapeB.props.borderColor, shapeB.props.borderWidth, shapeB.props.cornerRadius, shapeB.props.lineEnd, shapeB.shadow?.blur], ['#ff0000', '#000000', 3, 12, { type: 'triangle' }, 8]);
eq('the kind, size and position stay', [shapeB.props.kind, shapeB.x, shapeB.w], ['star', 300, 20]);
eq('looks the source lacks are cleared on the same type', [shapeB.props.noFill, shapeB.reflection], [undefined, undefined]);
eq('state looks come along on the same type', shapeB.stateStyles, { hover: { fill: '#00ff00' } });
check(n > 0);

applyStyle(button, clip);
eq('shape to button: fill only where the button has it, no corner radius or line ends', [button.props.fill, 'cornerRadius' in button.props, 'lineEnd' in button.props, button.props.label], ['#ff0000', false, false, 'Go']);
eq('state looks stay with their own type', button.stateStyles, undefined);

applyStyle(button, copyStyle(text));
eq('text to button: font size and family travel, color does not (buttons use textColor)', [button.props.fontSize, button.props.fontFamily ?? null, 'color' in button.props], [20, 'Lato', false]);
const text2: any = { id: 'e', type: 'text', x: 0, y: 0, w: 10, h: 10, props: { html: '<p>Other</p>', fontSize: 12, align: 'center' } };
applyStyle(text2, copyStyle(text));
eq('text to text: type settings move, the words do not', [text2.props.fontSize, text2.props.align, text2.props.color, text2.props.fontFamily, text2.props.html], [20, 'left', '#222222', 'Lato', '<p>Other</p>']);
eq('the copied look is a copy, not shared', (shapeB.props.lineEnd === shapeA.props.lineEnd), false);

// Codex on #38: a type's optional looks.
const freshBtn: any = { id: 'f', type: 'button', x: 0, y: 0, w: 10, h: 10, props: { label: 'New', variant: 'solid', fontSize: 16 } };
applyStyle(freshBtn, copyStyle(shapeA));
eq('a shape fill reaches a new button that has no fill of its own yet', freshBtn.props.fill, '#ff0000');
const custom: any = { id: 'g', type: 'button', x: 0, y: 0, w: 10, h: 10, props: { label: 'Mine', variant: 'solid', fontSize: 16, fill: '#00ff00' } };
applyStyle(custom, copyStyle(freshBtn2()));
eq('a default button clears a custom button fill back to the theme', 'fill' in custom.props, false);
function freshBtn2(): any { return { id: 'h', type: 'button', x: 0, y: 0, w: 10, h: 10, props: { label: 'Plain', variant: 'solid', fontSize: 16 } }; }
const shapeC: any = { id: 'i', type: 'shape', x: 0, y: 0, w: 10, h: 10, props: { kind: 'rect', fill: '#123123', borderColor: '#000', borderWidth: 1, cornerRadius: 2 } };
applyStyle(shapeC, copyStyle(freshBtn2()));
eq('shape fill (required) stays when a button without fill is painted on', shapeC.props.fill, '#123123');

function check(ok: boolean) { if (!ok) { fails++; console.log('FAIL something changed'); } else console.log('ok   something changed'); }
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
