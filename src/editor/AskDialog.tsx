import { useState } from 'react';
import { useUiStore } from '../state/uiStore';
import type { Asking } from './ask';
import { Modal } from './Modal';

export function AskDialog() {
  const asking = useUiStore((s) => s.asking);
  return asking ? <Ask key={asking.title + (asking.value ?? '')} q={asking} /> : null;
}

function Ask({ q }: { q: Asking }) {
  const [text, setText] = useState(q.value ?? '');
  const named = q.label !== undefined;
  const no = () => q.answer(null);
  return (
    // Escape stops here: a window under this one stays open.
    <div onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); no(); } }}>
      <Modal title={q.title} onClose={no} width="420px">
        <form className="notice" onSubmit={(e) => { e.preventDefault(); if (!named || text.trim()) q.answer(text); }}>
          {q.message && <p>{q.message}</p>}
          {named && (
            <label className="ask-field">{q.label}
              <input className="input" data-autofocus value={text} maxLength={120} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} />
            </label>
          )}
          <div className="notice-foot">
            <button type="button" className="btn" {...(named ? {} : { 'data-autofocus': true })} onClick={no}>Cancel</button>
            <button type="submit" className={`btn ${q.danger ? 'btn-danger' : 'btn-primary'}`} disabled={named && !text.trim()}>{q.yes}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
