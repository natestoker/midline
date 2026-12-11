import type { TableCell, TableProps } from '../../schema/types';

// Edits to a table's grid. Each one keeps rows and cols the same length,
// and never leaves a table with no row or no column.

export const MAX_ROWS = 40;
export const MAX_COLS = 12;

const blank = (): TableCell => ({ text: '' });

export function addRow(p: TableProps, at = p.rows.length): void {
  if (p.rows.length >= MAX_ROWS) return;
  p.rows.splice(at, 0, p.cols.map(blank));
}

export function removeRow(p: TableProps, at: number): void {
  if (p.rows.length <= 1) return;
  p.rows.splice(at, 1);
}

export function addCol(p: TableProps, at = p.cols.length): void {
  if (p.cols.length >= MAX_COLS) return;
  p.cols.splice(at, 0, 1);
  for (const row of p.rows) row.splice(at, 0, blank());
}

export function removeCol(p: TableProps, at: number): void {
  if (p.cols.length <= 1) return;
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
