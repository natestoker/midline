import { askName } from './ask';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { realSlides } from '../engine/masters';
import { isSymbolSlide } from '../engine/symbols';

// Open a symbol on its own stage to edit it, remembering where the author
// was so "Back to slide" can return there.
export function openSymbol(symbolId: string): void {
  const store = useProjectStore.getState();
  const symbol = store.project.slides.find((s) => s.id === symbolId);
  if (!isSymbolSlide(symbol)) return;
  const here = store.project.slides.find((s) => s.id === store.selection.slideId);
  if (here && !isSymbolSlide(here)) {
    const { slideId, layerId, blockId } = store.selection;
    useUiStore.getState().setSymbolReturn({ slideId, layerId, blockId });
  }
  store.select({ slideId: symbol!.id, layerId: symbol!.layers[0].id, blockId: null, blockIds: [] });
}

// Leave the symbol for the slide the author came from (or the first slide).
export function leaveSymbol(): void {
  const store = useProjectStore.getState();
  const back = useUiStore.getState().symbolReturn;
  const p = store.project;
  const to = (back && p.slides.find((s) => s.id === back.slideId)) || realSlides(p)[0];
  if (!to) return;
  const layer = to.layers.find((l) => l.id === back?.layerId) ?? to.layers[0];
  store.select({ slideId: to.id, layerId: layer.id, blockId: back?.slideId === to.id ? back.blockId : null, blockIds: [] });
  useUiStore.getState().setSymbolReturn(null);
}

// Turn the selection into a symbol, asking for its name.
export async function saveSelectionAsSymbol(): Promise<void> {
  const name = await askName('Save as a symbol', 'Name', 'Symbol');
  if (name === null) return;
  const id = useProjectStore.getState().saveAsSymbol(name);
  if (id) useUiStore.getState().setToast({ message: `Saved as symbol "${name.trim() || 'Symbol'}". Place copies from Insert, Symbol.` });
}
