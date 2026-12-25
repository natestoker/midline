import type { TableCell, TableProps } from '../../schema/types';

// Edits to a table's grid. Each one keeps rows and cols the same length,
// and never leaves a table with no row or no column.

export const MAX_ROWS = 40;
export const MAX_COLS = 12;

const blank = (): TableCell => ({ text: '' });

// ---- merged cells ---------------------------------------------------------

export interface Spot { r: number; c: number }

// How many rows and columns a cell takes, kept inside the table.
export function spanOf(p: TableProps, r: number, c: number): { rows: number; cols: number } {
  const cell = p.rows[r]?.[c];
  const fit = (n: number | undefined, room: number) => Math.max(1, Math.min(Math.floor(n ?? 1) || 1, room));
  return { rows: fit(cell?.rowSpan, p.rows.length - r), cols: fit(cell?.colSpan, p.cols.length - c) };
}

// Each covered cell ("row,column") with the cell that covers it. The first
// merge wins where two would overlap.
export function coveredCells(p: TableProps): Map<string, Spot> {
  const out = new Map<string, Spot>();
  for (let r = 0; r < p.rows.length; r++) for (let c = 0; c < p.cols.length; c++) {
    if (out.has(`${r},${c}`)) continue;
    const s = spanOf(p, r, c);
    for (let y = r; y < r + s.rows; y++) for (let x = c; x < c + s.cols; x++) if (y !== r || x !== c) out.set(`${y},${x}`, { r, c });
  }
  return out;
}

const setSpan = (cell: TableCell, rows: number, cols: number) => {
  if (rows > 1) cell.rowSpan = rows; else delete cell.rowSpan;
  if (cols > 1) cell.colSpan = cols; else delete cell.colSpan;
};

// The cell a merge to the right or below would take in, or null when there
// is none or its edges don't line up.
export function mergeTarget(p: TableProps, r: number, c: number, way: 'right' | 'down'): Spot | null {
  const s = spanOf(p, r, c);
  const at = way === 'right' ? { r, c: c + s.cols } : { r: r + s.rows, c };
  if (at.r >= p.rows.length || at.c >= p.cols.length || coveredCells(p).has(`${at.r},${at.c}`)) return null;
  const o = spanOf(p, at.r, at.c);
  return (way === 'right' ? o.rows === s.rows : o.cols === s.cols) ? at : null;
}

// Words of both cells are kept, one under the other.
export function mergeCells(p: TableProps, r: number, c: number, way: 'right' | 'down'): boolean {
  const at = mergeTarget(p, r, c, way);
  if (!at) return false;
  const a = p.rows[r][c], b = p.rows[at.r][at.c], s = spanOf(p, r, c), o = spanOf(p, at.r, at.c);
  a.text = [a.text, b.text].filter((t) => t.trim()).join('\n');
  b.text = '';
  setSpan(b, 1, 1);
  if (way === 'right') setSpan(a, s.rows, s.cols + o.cols); else setSpan(a, s.rows + o.rows, s.cols);
  return true;
}

export function splitCell(p: TableProps, r: number, c: number): void {
  const cell = p.rows[r]?.[c];
  if (cell) setSpan(cell, 1, 1);
}

export function addRow(p: TableProps, at = p.rows.length): void {
  if (p.rows.length >= MAX_ROWS) return;
  // A cell merged across the new row grows over it.
  p.rows.forEach((row, r) => row.forEach((cell, c) => { const s = spanOf(p, r, c); if (r < at && r + s.rows > at) cell.rowSpan = s.rows + 1; }));
  p.rows.splice(at, 0, p.cols.map(blank));
}

export function removeRow(p: TableProps, at: number): void {
  if (p.rows.length <= 1) return;
  // A merge that reaches over the row shrinks; one that starts in it carries
  // on from the next row.
  const covered = coveredCells(p);
  p.rows.forEach((row, r) => row.forEach((cell, c) => {
    const s = spanOf(p, r, c);
    if (covered.has(`${r},${c}`) || s.rows < 2 || r > at || r + s.rows <= at) return;
    if (r < at) setSpan(cell, s.rows - 1, s.cols);
    else { p.rows[r + 1][c] = { ...cell }; setSpan(p.rows[r + 1][c], s.rows - 1, s.cols); }
  }));
  p.rows.splice(at, 1);
}

export function addCol(p: TableProps, at = p.cols.length): void {
  if (p.cols.length >= MAX_COLS) return;
  p.rows.forEach((row, r) => row.forEach((cell, c) => { const s = spanOf(p, r, c); if (c < at && c + s.cols > at) cell.colSpan = s.cols + 1; }));
  p.cols.splice(at, 0, 1);
  for (const row of p.rows) row.splice(at, 0, blank());
}

export function removeCol(p: TableProps, at: number): void {
  if (p.cols.length <= 1) return;
  const covered = coveredCells(p);
  p.rows.forEach((row, r) => row.slice().forEach((cell, c) => {
    const s = spanOf(p, r, c);
    if (covered.has(`${r},${c}`) || s.cols < 2 || c > at || c + s.cols <= at) return;
    if (c < at) setSpan(cell, s.rows, s.cols - 1);
    else { row[c + 1] = { ...cell }; setSpan(row[c + 1], s.rows, s.cols - 1); }
  }));
  p.cols.splice(at, 1);
  for (const row of p.rows) row.splice(at, 1);
}

// Text copied from a spreadsheet: rows split on line breaks, cells on tabs.
// A quoted cell may hold line breaks and doubled quotes.
export function parseGrid(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const src = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Paste a grid with its top left at (r, c), adding rows and columns as it
// needs them, up to the limits. Returns how many cells did not fit.
export function pasteGrid(p: TableProps, r: number, c: number, grid: string[][]): number {
  let dropped = 0;
  // A pasted value needs a cell of its own, so merges it lands on are split.
  const wide = Math.max(0, ...grid.map((l) => l.length));
  for (const [k, by] of coveredCells(p)) {
    const [y, x] = k.split(',').map(Number);
    if (y >= r && y < r + grid.length && x >= c && x < c + wide) splitCell(p, by.r, by.c);
  }
  grid.forEach((line, dr) => {
    line.forEach((text, dc) => {
      const rr = r + dr, cc = c + dc;
      while (p.rows.length <= rr && p.rows.length < MAX_ROWS) addRow(p);
      while (p.cols.length <= cc && p.cols.length < MAX_COLS) addCol(p);
      if (rr >= p.rows.length || cc >= p.cols.length) { dropped++; return; }
      p.rows[rr][cc] = { ...p.rows[rr][cc], text };
    });
  });
  return dropped;
}
