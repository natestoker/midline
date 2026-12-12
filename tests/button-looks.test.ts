// Default Hover, Down and Disabled looks for buttons, shared by Midline's
// player and Save as Storyline.
import { buttonStateStyles, defaultButtonLooks, mixHex } from '../src/schema/buttonLooks';
import { withButtonStates } from '../src/publish/storyExport';
import { useProjectStore } from '../src/state/projectStore';
import { TEXT_ON_DARK } from '../src/schema/buttonLooks';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

eq('mixing halfway to black halves each channel', mixHex('#808080', '#000000', 0.5), '#404040');
const light = defaultButtonLooks({ label: 'Go', variant: 'solid', fontSize: 16, fill: '#3ddc97' } as any);
eq('a light solid button darkens on hover and more when pressed', [light.hover.fill, light.down.fill], [mixHex('#3ddc97', '#000000', 0.12), mixHex('#3ddc97', '#000000', 0.25)]);
const dark = defaultButtonLooks({ label: 'Go', variant: 'solid', fontSize: 16, fill: '#1c2a5a' } as any);
eq('a dark solid button lightens on hover', dark.hover.fill, mixHex('#1c2a5a', '#ffffff', 0.18));
eq('disabled fades toward grey with grey words', [light.disabled.fill, light.disabled.textColor], [mixHex('#3ddc97', '#c8cdca', 0.7), '#5f6662']);
const outline = defaultButtonLooks({ label: 'Go', variant: 'outline', fontSize: 16, fill: '#3ddc97' } as any);
eq('an outline button changes its colour (border and words) only', Object.keys(outline.hover), ['fill']);

const btn = (extra: any = {}, props: any = {}) => ({ id: 'b', name: 'b', type: 'button', x: 0, y: 0, w: 100, h: 40, props: { label: 'b', variant: 'solid', fontSize: 16, ...props }, ...extra });
const own = buttonStateStyles(btn({ stateStyles: { hover: { fill: '#ff0000' } } }) as any)!;
eq('a look the author set wins; the others are filled in', [own.hover!.fill, Boolean(own.down), Boolean(own.disabled)], ['#ff0000', true, true]);
eq('check boxes and radio buttons keep their own looks', buttonStateStyles(btn({}, { control: 'checkbox' }) as any), undefined);
eq('other blocks are left alone', buttonStateStyles({ ...btn(), type: 'shape' } as any), undefined);
eq('with no fill the theme accent is used', defaultButtonLooks({ label: 'x', variant: 'solid', fontSize: 16 } as any, '#123456').down.fill, mixHex('#123456', '#000000', 0.25));

const project: any = { id: 'p', title: 'T', variables: [], theme: { accent: '#2f9e6e' }, slides: [{ id: 's', name: 'S', width: 960, height: 540, triggers: [], layers: [{ id: 'l', name: 'Base', visibleByDefault: true, blocks: [btn(), { id: 'g', name: 'g', type: 'group', x: 0, y: 0, w: 10, h: 10, props: { blocks: [{ ...btn(), id: 'inner' }] } }] }] }] };
const out = withButtonStates(project);
const blocks = out.slides[0].layers[0].blocks;
eq('Save as Storyline gives every button the three states, in groups too', [Object.keys(blocks[0].stateStyles!).sort(), Object.keys((blocks[1].props as any).blocks[0].stateStyles).sort()], [['disabled', 'down', 'hover'], ['disabled', 'down', 'hover']]);
eq('the course being edited is not changed', project.slides[0].layers[0].blocks[0].stateStyles, undefined);

// New text on a dark slide starts light; on a light slide it keeps the default.
{
  const st = useProjectStore;
  const slide = (id: string, color: string): any => ({ id, name: id, width: 960, height: 540, background: { type: 'color', color }, triggers: [], layers: [{ id: `${id}l`, name: 'Base', visibleByDefault: true, blocks: [] }] });
  st.getState().setProject({ id: 'p', title: 'T', variables: [], slides: [slide('dark', '#0b1220'), slide('light', '#ffffff')] } as any);
  st.getState().select({ slideId: 'dark', layerId: 'darkl' } as any);
  st.getState().addBlock('text');
  st.getState().select({ slideId: 'light', layerId: 'lightl' } as any);
  st.getState().addBlock('text');
  const colors = st.getState().project.slides.map((s) => (s.layers[0].blocks[0]?.props as any)?.color);
  eq('new text on a dark slide is light; on a light slide it has no colour of its own', colors, [TEXT_ON_DARK, undefined]);
}

if (fails) { console.log(`${fails} failed`); process.exit(1); }
