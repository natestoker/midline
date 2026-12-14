import { PropertiesRendererProps } from '../blockApi';
import type { SymbolProps } from '../../schema/types';
import { useProjectStore } from '../../state/projectStore';
import { overridableObjects, symbolInstances, symbolOf } from '../../engine/symbols';
import { blockDisplayName } from '../../shared/blockName';
import { openSymbol } from '../../editor/symbolNav';
import { htmlToPlain, plainIntoHtml } from './words';

// The inspector for a linked copy: which symbol it is, edit the symbol (all
// copies change), detach this one, and this copy's own words.
export function SymbolProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const project = useProjectStore((s) => s.project);
  const detach = useProjectStore((s) => s.detachSymbol);
  const props = block.props as SymbolProps;
  const symbol = symbolOf(project, block);
  if (!symbol) {
    return <p className="hint">This copy's symbol was deleted. Delete the copy, or undo to bring the symbol back.</p>;
  }
  const copies = symbolInstances(project, symbol.id).length;
  const words = overridableObjects(symbol);
  const setWord = (id: string, key: 'html' | 'label' | 'text', value: string | undefined) =>
    onUpdateProps((p: SymbolProps) => {
      const o = { ...(p.overrides ?? {}) };
      const next = { ...(o[id] ?? {}) };
      if (value === undefined) delete next[key]; else next[key] = value;
      if (Object.keys(next).length) o[id] = next; else delete o[id];
      p.overrides = Object.keys(o).length ? o : undefined;
    });
  return (
    <div className="props-group symbol-props">
      <div className="props-row">
        <label>Symbol</label>
        <div className="symbol-name">{symbol.name}</div>
      </div>
      <p className="hint">
        A linked copy. {copies === 1 ? 'It is the only copy.' : `Changes to the symbol show in all ${copies} copies.`}
      </p>
      <div className="field-row">
        <button className="btn" onClick={() => openSymbol(symbol.id)}>Edit symbol</button>
        <button className="btn" onClick={() => detach(block.id)} title="Make this copy plain objects of its own. Later changes to the symbol will not reach it.">Detach</button>
      </div>
      {words.length > 0 && (
        <div className="symbol-words">
          <div className="field-label">Words in this copy</div>
          {words.map(({ block: obj, key, value }) => {
            const own = props.overrides?.[obj.id]?.[key];
            const shown = key === 'html' ? htmlToPlain(own ?? value) : (own ?? value);
            const name = blockDisplayName(obj);
            return (
              <div className="symbol-word" key={obj.id}>
                <label className="field">
                  <span className="field-label">{name}</span>
                  <textarea
                    className="input textarea"
                    rows={key === 'html' ? 2 : 1}
                    value={shown}
                    onChange={(e) => {
                      const v = e.target.value;
                      setWord(obj.id, key, key === 'html' ? plainIntoHtml(value, v) : v);
                    }}
                  />
                </label>
                {own !== undefined && (
                  <button className="btn btn-ghost" aria-label={`Use the symbol's words for ${name}`} onClick={() => setWord(obj.id, key, undefined)}>
                    Use the symbol's words
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
