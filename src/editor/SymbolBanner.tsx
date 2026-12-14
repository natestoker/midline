import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { symbolInstances } from '../engine/symbols';
import { leaveSymbol } from './symbolNav';
import { Lucide } from './lucide';

// Shown over the stage while a symbol is open: what is being edited, how many
// copies follow it, and the way back to the slide.
export function SymbolBanner() {
  const project = useProjectStore((s) => s.project);
  const slideId = useProjectStore((s) => s.selection.slideId);
  const back = useUiStore((s) => s.symbolReturn);
  const symbol = project.slides.find((s) => s.id === slideId);
  if (!symbol) return null;
  const n = symbolInstances(project, symbol.id).length;
  const backTo = back && project.slides.find((s) => s.id === back.slideId);
  return (
    <div className="symbol-banner" role="status">
      <Lucide name="component" size={14} />
      <span className="symbol-banner-text">
        Editing symbol <strong>{symbol.name}</strong>. {n === 0 ? 'No copies placed yet.' : n === 1 ? 'Changes show in its 1 copy.' : `Changes show in all ${n} copies.`} Only the base layer is part of the symbol.
      </span>
      <button className="btn" onClick={leaveSymbol}>{backTo ? `Back to ${backTo.name}` : 'Back to the slides'}</button>
    </div>
  );
}
