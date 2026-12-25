import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { TableProps } from '../../schema/types';
import { coveredCells, spanOf } from './tableOps';

// The table itself, shared by the editor canvas and the player. A real
// <table>: header cells carry a scope, and the caption names it.
export function TableView({ props, live }: { props: TableProps; live: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  // When the rows are taller than the box the table scrolls, and a region
  // that scrolls has to be reachable from the keyboard.
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = host.current;
    if (!el || !live) return;
    const check = () => setScrolls(el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [live, props]);

  const total = props.cols.reduce((a, b) => a + Math.max(0.1, b), 0) || 1;
  const line = props.borderWidth > 0 ? `${props.borderWidth}px solid ${props.borderColor}` : 'none';
  const caption = props.caption?.trim();
  const covered = coveredCells(props);
  return (
    <div
      ref={host}
      className={`table-block${live ? ' live' : ''}`}
      style={{ fontSize: props.fontSize, color: props.textColor }}
      {...(live && scrolls ? { tabIndex: 0, role: 'group', 'aria-label': caption || 'Table' } : {})}
    >
      <table style={{ background: props.fill }}>
        {caption && <caption className={props.showCaption ? undefined : 'table-block-sr'}>{caption}</caption>}
        <colgroup>
          {props.cols.map((w, i) => <col key={i} style={{ width: `${(Math.max(0.1, w) / total) * 100}%` }} />)}
        </colgroup>
        <tbody>
          {props.rows.map((row, r) => {
            const headRow = props.headerRow && r === 0;
            const band = props.banded && !headRow && (r - (props.headerRow ? 1 : 0)) % 2 === 1;
            return (
              <tr key={r}>
                {props.cols.map((_, c) => {
                  if (covered.has(`${r},${c}`)) return null;
                  const cell = row[c] ?? { text: '' };
                  const { rows: tall, cols: wide } = spanOf(props, r, c);
                  const span = { ...(tall > 1 ? { rowSpan: tall } : {}), ...(wide > 1 ? { colSpan: wide } : {}) };
                  const headCol = props.headerCol && c === 0;
                  const head = headRow || headCol;
                  const style: CSSProperties = {
                    padding: props.cellPad,
                    border: line,
                    textAlign: cell.align ?? 'left',
                    fontWeight: cell.bold || head ? 700 : 400,
                    background: cell.fill ?? (head ? props.headerFill : band ? props.bandFill : undefined),
                    color: cell.color ?? (head ? props.headerText : undefined)
                  };
                  return head
                    ? <th key={c} {...span} scope={headRow ? (wide > 1 ? 'colgroup' : 'col') : tall > 1 ? 'rowgroup' : 'row'} style={style}>{cell.text}</th>
                    : <td key={c} {...span} style={style}>{cell.text}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
