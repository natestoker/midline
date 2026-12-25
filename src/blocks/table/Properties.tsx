import { useState } from 'react';
import type { PropertiesRendererProps } from '../blockApi';
import type { TableProps } from '../../schema/types';
import { CheckboxInput, ColorInput, Field, NumberInput, SelectInput, TextInput } from '../../editor/fields';
import { Modal } from '../../editor/Modal';
import { MAX_COLS, MAX_ROWS, addCol, addRow, coveredCells, mergeCells, mergeTarget, parseGrid, pasteGrid, removeCol, removeRow, spanOf, splitCell } from './tableOps';

export function TableProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const p = block.props as TableProps;
  const set = (fn: (t: TableProps) => void) => onUpdateProps((t: TableProps) => fn(t));
  const [editing, setEditing] = useState(false);
  return (
    <>
      <button className="btn btn-primary" onClick={() => setEditing(true)}>Edit cells</button>
      <p className="hint">{p.rows.length} rows by {p.cols.length} columns. Paste from a spreadsheet inside Edit cells.</p>

      <Field label="Caption">
        <TextInput value={p.caption ?? ''} placeholder="What this table shows" onChange={(v) => set((t) => { t.caption = v; })} />
      </Field>
      <CheckboxInput label="Show the caption above the table" checked={!!p.showCaption} onChange={(v) => set((t) => { t.showCaption = v; })} />
      <p className="hint">Screen readers read the caption either way.</p>

      <CheckboxInput label="First row is a header" checked={p.headerRow} onChange={(v) => set((t) => { t.headerRow = v; })} />
      <CheckboxInput label="First column is a header" checked={p.headerCol} onChange={(v) => set((t) => { t.headerCol = v; })} />
      <CheckboxInput label="Banded rows" checked={p.banded} onChange={(v) => set((t) => { t.banded = v; })} />

      <Field label="Text size">
        <NumberInput ariaLabel="Text size" value={p.fontSize} min={8} max={72} onChange={(v) => set((t) => { t.fontSize = Math.max(8, Math.min(72, v || 8)); })} />
      </Field>
      <Field label="Cell padding">
        <NumberInput ariaLabel="Cell padding" value={p.cellPad} min={0} max={40} onChange={(v) => set((t) => { t.cellPad = Math.max(0, Math.min(40, v || 0)); })} />
      </Field>
      <Field label="Border width">
        <NumberInput ariaLabel="Border width" value={p.borderWidth} min={0} max={8} onChange={(v) => set((t) => { t.borderWidth = Math.max(0, Math.min(8, v || 0)); })} />
      </Field>

      <h4 className="panel-subtitle">Colors</h4>
      <Field label="Text"><ColorInput ariaLabel="Text color" value={p.textColor} onChange={(v) => set((t) => { t.textColor = v; })} /></Field>
      <Field label="Cells"><ColorInput ariaLabel="Cell color" value={p.fill} onChange={(v) => set((t) => { t.fill = v; })} /></Field>
      <Field label="Header"><ColorInput ariaLabel="Header color" value={p.headerFill} onChange={(v) => set((t) => { t.headerFill = v; })} /></Field>
      <Field label="Header text"><ColorInput ariaLabel="Header text color" value={p.headerText} onChange={(v) => set((t) => { t.headerText = v; })} /></Field>
      <Field label="Banded rows"><ColorInput ariaLabel="Banded row color" value={p.bandFill} onChange={(v) => set((t) => { t.bandFill = v; })} /></Field>
      <Field label="Border"><ColorInput ariaLabel="Border color" value={p.borderColor} onChange={(v) => set((t) => { t.borderColor = v; })} /></Field>

      {editing && <CellEditor p={p} set={set} onClose={() => setEditing(false)} />}
    </>
  );
}

const ALIGNS = [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }];

function CellEditor({ p, set, onClose }: { p: TableProps; set: (fn: (t: TableProps) => void) => void; onClose: () => void }) {
  const [at, setAt] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [note, setNote] = useState('');
  const covered = coveredCells(p);
  const near = { r: Math.min(at.r, p.rows.length - 1), c: Math.min(at.c, p.cols.length - 1) };
  const { r, c } = covered.get(`${near.r},${near.c}`) ?? near;
  const span = spanOf(p, r, c);
  const cell = p.rows[r]?.[c] ?? { text: '' };

  const onPaste = (e: React.ClipboardEvent, pr: number, pc: number) => {
    const text = e.clipboardData.getData('text/plain');
    // One plain value pastes into the box as usual.
    if (!/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return;
    e.preventDefault();
    const grid = parseGrid(text);
    let dropped = 0;
    set((t) => { dropped = pasteGrid(t, pr, pc, grid); });
    setNote(dropped
      ? `Pasted. ${dropped} cells did not fit: a table holds up to ${MAX_ROWS} rows and ${MAX_COLS} columns.`
      : `Pasted ${grid.length} rows.`);
  };

  return (
    <Modal title="Edit table cells" onClose={onClose} width="min(920px, 94vw)">
      <div className="table-edit-bar">
        <button className="btn" disabled={p.rows.length >= MAX_ROWS} onClick={() => set((t) => addRow(t, r + span.rows))}>Add row below</button>
        <button className="btn" disabled={p.cols.length >= MAX_COLS} onClick={() => set((t) => addCol(t, c + span.cols))}>Add column to the right</button>
        <button className="btn btn-danger" disabled={p.rows.length <= 1} onClick={() => set((t) => removeRow(t, r))}>Delete row {r + 1}</button>
        <button className="btn btn-danger" disabled={p.cols.length <= 1} onClick={() => set((t) => removeCol(t, c))}>Delete column {c + 1}</button>
        <button className="btn" disabled={!mergeTarget(p, r, c, 'right')} title="Join this cell with the one to its right" onClick={() => set((t) => { mergeCells(t, r, c, 'right'); })}>Merge right</button>
        <button className="btn" disabled={!mergeTarget(p, r, c, 'down')} title="Join this cell with the one below it" onClick={() => set((t) => { mergeCells(t, r, c, 'down'); })}>Merge down</button>
        <button className="btn" disabled={span.rows * span.cols < 2} title="Undo the merge; the words stay in the first cell" onClick={() => set((t) => splitCell(t, r, c))}>Split cell</button>
      </div>

      <div className="table-edit-scroll">
        <table className="table-edit-grid">
          <thead>
            <tr>
              <td />
              {p.cols.map((w, ci) => (
                <th key={ci} scope="col">
                  <span className="table-edit-head">Column {ci + 1}</span>
                  <input
                    className="input input-number" type="number" min={0.2} max={10} step={0.1} value={w}
                    aria-label={`Column ${ci + 1} relative width`} title="Relative width"
                    onChange={(e) => { const v = Number(e.target.value); if (v > 0) set((t) => { t.cols[ci] = Math.min(10, Math.max(0.2, v)); }); }}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.rows.map((row, ri) => (
              <tr key={ri}>
                <th scope="row" className="table-edit-head">{ri + 1}</th>
                {p.cols.map((_, ci) => (covered.has(`${ri},${ci}`) ? null :
                  <td key={ci} rowSpan={spanOf(p, ri, ci).rows} colSpan={spanOf(p, ri, ci).cols} className={ri === r && ci === c ? 'current' : undefined}>
                    <textarea
                      className="input textarea" rows={2}
                      aria-label={`Row ${ri + 1}, column ${ci + 1}`}
                      value={row[ci]?.text ?? ''}
                      onFocus={() => setAt({ r: ri, c: ci })}
                      onPaste={(e) => onPaste(e, ri, ci)}
                      onChange={(e) => { const v = e.target.value; set((t) => { t.rows[ri][ci] = { ...(t.rows[ri][ci] ?? { text: '' }), text: v }; }); }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="hint" role="status">{note || 'Copy cells in Excel or Google Sheets and paste into any cell here. Rows and columns are added as needed.'}</p>

      <h3 className="panel-subtitle">Row {r + 1}, column {c + 1}</h3>
      <div className="table-edit-cell">
        <CheckboxInput label="Bold" checked={!!cell.bold} onChange={(v) => set((t) => { t.rows[r][c].bold = v || undefined; })} />
        <label className="table-edit-inline">Align
          <SelectInput ariaLabel="Cell alignment" value={cell.align ?? 'left'} options={ALIGNS}
            onChange={(v) => set((t) => { t.rows[r][c].align = v === 'left' ? undefined : (v as 'center' | 'right'); })} />
        </label>
        <CheckboxInput label="Own fill color" checked={cell.fill !== undefined} onChange={(v) => set((t) => { t.rows[r][c].fill = v ? '#fff4c2' : undefined; })} />
        {cell.fill !== undefined && <ColorInput ariaLabel="Cell fill color" value={cell.fill} onChange={(v) => set((t) => { t.rows[r][c].fill = v; })} />}
        <CheckboxInput label="Own text color" checked={cell.color !== undefined} onChange={(v) => set((t) => { t.rows[r][c].color = v ? '#1c211d' : undefined; })} />
        {cell.color !== undefined && <ColorInput ariaLabel="Cell text color" value={cell.color} onChange={(v) => set((t) => { t.rows[r][c].color = v; })} />}
      </div>

      <div className="modal-actions">
        <button className="btn btn-primary" onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}
