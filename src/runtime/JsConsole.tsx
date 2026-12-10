import { useEffect, useRef, useState } from 'react';
import type { JsLogEntry } from '../engine/forge';

// Preview only. Shows what Execute JavaScript triggers print and the errors
// they throw, and runs a line typed by the author with `forge` and `gsap` in
// scope, the same as the course's own scripts.
export function JsConsole({ entries, onRun, onClear, onClose }: {
  entries: JsLogEntry[];
  onRun: (code: string) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [entries.length]);
  const run = () => {
    const c = code.trim();
    if (!c) return;
    onRun(c);
    setHistory((h) => [...h, c].slice(-50));
    setHi(-1);
    setCode('');
  };
  return (
    <div className="player-inspector player-console" role="dialog" aria-label="JavaScript console">
      <div className="player-inspector-head">
        <span>Console</span>
        <span className="player-console-actions">
          <button type="button" className="player-console-clear" onClick={onClear} disabled={!entries.length}>Clear</button>
          <button className="player-info-close" aria-label="Close" onClick={onClose}>×</button>
        </span>
      </div>
      <ol className="player-console-log" ref={listRef} aria-live="polite">
        {entries.length === 0 && <li className="player-console-empty">Nothing yet. console.log in an Execute JavaScript trigger shows here, and so do its errors.</li>}
        {entries.map((e, i) => (
          <li key={i} className={`player-console-line con-${e.kind}`}>
            <span className="player-console-mark" aria-hidden="true">{e.kind === 'input' ? '>' : e.kind === 'result' ? '<' : e.kind === 'error' ? '!' : e.kind === 'warn' ? '?' : ' '}</span>
            <span className="sr-only">{e.kind === 'error' ? 'Error: ' : e.kind === 'warn' ? 'Warning: ' : e.kind === 'input' ? 'You ran: ' : e.kind === 'result' ? 'Result: ' : ''}</span>
            <span className="player-console-text">{e.text}</span>
          </li>
        ))}
      </ol>
      <div className="player-console-input">
        <textarea
          rows={2}
          spellCheck={false}
          aria-label="Run JavaScript"
          placeholder={'forge.getVariable("Score")'}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation(); // keep the course's key triggers out of it
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(); }
            else if (e.key === 'ArrowUp' && !code.includes('\n') && history.length) {
              e.preventDefault();
              const n = hi < 0 ? history.length - 1 : Math.max(0, hi - 1);
              setHi(n); setCode(history[n]);
            } else if (e.key === 'ArrowDown' && hi >= 0) {
              e.preventDefault();
              const n = hi + 1;
              if (n >= history.length) { setHi(-1); setCode(''); } else { setHi(n); setCode(history[n]); }
            }
          }}
        />
        <button type="button" className="player-console-run" onClick={run} disabled={!code.trim()}>Run</button>
      </div>
    </div>
  );
}
