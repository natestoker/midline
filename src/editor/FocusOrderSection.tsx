// Slide inspector: custom focus order (Storyline's Focus Order dialog). The
// list shows each layer's top-level objects in the order Tab and screen
// readers reach them; Move earlier / Move later reorder within a layer.
import type { Block, Slide } from '../schema/types';
import { useProjectStore } from '../state/projectStore';
import { blockDisplayName } from '../shared/blockName';
import { focusSorted } from '../shared/focusOrder';
import { CheckboxInput } from './fields';
import { Section } from './Section';
import { Lucide } from './lucide';

// Every top-level block id on the slide, layer by layer, in focus order.
function fullOrder(slide: Slide): string[] {
  return slide.layers.flatMap((l) => focusSorted(l.blocks, slide.focusOrder).map((b) => b.id));
}

export function FocusOrderSection({ slide }: { slide: Slide }) {
  const mutate = useProjectStore((s) => s.mutate);
  const custom = Boolean(slide.focusOrder?.length);
  const setOrder = (order: string[] | undefined) => mutate((p) => {
    const s = p.slides.find((x) => x.id === slide.id);
    if (s) s.focusOrder = order;
  });
  const move = (layerBlocks: Block[], id: string, d: -1 | 1) => {
    const inLayer = focusSorted(layerBlocks, slide.focusOrder).map((b) => b.id);
    const i = inLayer.indexOf(id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= inLayer.length) return;
    [inLayer[i], inLayer[j]] = [inLayer[j], inLayer[i]];
    const others = fullOrder(slide).filter((x) => !inLayer.includes(x));
    // Keep layers together: this layer's new order where it was.
    const firstAt = fullOrder(slide).findIndex((x) => inLayer.includes(x));
    setOrder([...others.slice(0, firstAt), ...inLayer, ...others.slice(firstAt)]);
  };
  return (
    <Section id="slide.focus-order" title="Focus order" keywords="tab order reading order screen reader accessibility keyboard focus" summary={custom ? 'Custom' : 'Stacking order'}>
      <CheckboxInput label="Custom focus order" checked={custom} onChange={(v) => setOrder(v ? fullOrder({ ...slide, focusOrder: undefined }) : undefined)} />
      <p className="hint">{custom ? 'Tab and screen readers go through each layer in this order. Objects added later come after these.' : 'Tab and screen readers follow the stacking order (bottom to top). Turn this on to set your own order.'}</p>
      {custom && slide.layers.map((layer) => {
        const list = focusSorted(layer.blocks, slide.focusOrder);
        if (!list.length) return null;
        return (
          <div key={layer.id} className="focus-order-layer">
            {slide.layers.length > 1 && <div className="focus-order-head">{layer.name}</div>}
            <ol className="focus-order-list" aria-label={`Focus order, ${layer.name}`}>
              {list.map((b, i) => {
                const name = blockDisplayName(b);
                return (
                  <li key={b.id} className="focus-order-row">
                    <span className="focus-order-num">{i + 1}</span>
                    <span className="focus-order-name">{name}{b.aria === 'exclude' ? ' (hidden from screen readers)' : ''}</span>
                    <button type="button" className="focus-order-btn" aria-label={`Move ${name} earlier`} disabled={i === 0} onClick={() => move(layer.blocks, b.id, -1)}><Lucide name="arrow-up" size={13} /></button>
                    <button type="button" className="focus-order-btn" aria-label={`Move ${name} later`} disabled={i === list.length - 1} onClick={() => move(layer.blocks, b.id, 1)}><Lucide name="arrow-down" size={13} /></button>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </Section>
  );
}
