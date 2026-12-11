import { MAX_COLS, MAX_ROWS, addCol, addRow, parseGrid, pasteGrid, removeCol, removeRow } from '../src/blocks/table/tableOps';
import { createBlock } from '../src/schema/factory';
import { collectText } from '../src/publish/courseText';
import type { TableProps } from '../src/schema/types';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const fresh = () => createBlock('table', 0, 0).props as TableProps;
const shape = (p: TableProps) => [p.rows.length, p.cols.length, p.rows.every((r) => r.length === p.cols.length)];

let p = fresh();
eq('a new table is 3 by 3 with a header row', [...shape(p), p.headerRow], [3, 3, true, true]);
addRow(p, 1);
addCol(p, 0);
eq('adding a row and a column keeps every row the same length', shape(p), [4, 4, true]);
eq('the new column went in first', [p.rows[0][0].text, p.rows[0][1].text], ['', 'Column 1']);
removeCol(p, 0);
removeRow(p, 1);
eq('and removing them puts it back', [...shape(p), p.rows[0][0].text], [3, 3, true, 'Column 1']);

p = fresh();
removeRow(p, 0); removeRow(p, 0); removeRow(p, 0); removeRow(p, 0);
removeCol(p, 0); removeCol(p, 0); removeCol(p, 0); removeCol(p, 0);
eq('a table never loses its last row or column', shape(p), [1, 1, true]);
for (let i = 0; i < 60; i++) { addRow(p); addCol(p); }
eq('and stops growing at the limits', shape(p), [MAX_ROWS, MAX_COLS, true]);

eq('tabs split cells and line breaks split rows', parseGrid('a\tb\r\nc\td\r\n'), [['a', 'b'], ['c', 'd']]);
eq('a quoted cell keeps its line break and doubled quotes', parseGrid('"one\ntwo"\t"say ""hi"""\nx\ty'), [['one\ntwo', 'say "hi"'], ['x', 'y']]);
eq('an empty cell in the middle stays', parseGrid('a\t\tc'), [['a', '', 'c']]);

p = fresh();
p.rows[1][1].bold = true;
eq('a paste that fits drops nothing', pasteGrid(p, 1, 1, [['x', 'y'], ['z', 'w']]), 0);
eq('it lands at the cell it was pasted in', [p.rows[1][1].text, p.rows[2][2].text, p.rows[0][0].text], ['x', 'w', 'Column 1']);
eq('and keeps that cell\'s formatting', p.rows[1][1].bold, true);
eq('a paste past the edge grows the table', [pasteGrid(p, 2, 2, [['a', 'b', 'c'], ['d', 'e', 'f']]), ...shape(p)], [0, 4, 5, true]);
const wide = [Array.from({ length: 20 }, (_, i) => `c${i}`)];
eq('cells past the limit are counted, not lost silently', pasteGrid(p, 0, 0, wide), 20 - MAX_COLS);

// Find and replace and translation read the cells and the caption.
p = fresh();
p.caption = 'Quarterly totals';
p.rows[1][0].text = 'North';
const proj: any = { title: 'T', slides: [{ id: 's', name: 'S', layers: [{ id: 'l', name: 'Base', blocks: [{ ...createBlock('table', 0, 0), props: p }] }], triggers: [] }], variables: [] };
const texts = collectText(proj).map((t) => t.text);
eq('cell text and the caption are course text', [texts.includes('North'), texts.includes('Quarterly totals'), texts.includes('Column 1')], [true, true, true]);

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
