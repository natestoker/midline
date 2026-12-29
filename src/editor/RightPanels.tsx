import { tut } from './tutorials/targets';
// The Inspect, Triggers, Variables and AI panels. Each one can be a tab, sit
// below the tabs so two show at once, or be in a browser window of its own.
import { ReactNode, useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { RIGHT_TABS, useUiStore, type RightTab } from '../state/uiStore';
import { AssistantPanel } from './AssistantPanel';
import { InspectPanel } from './InspectPanel';
import { PopOut } from './PopOut';
import { TriggersPanel } from './TriggersPanel';
import { VariablesPanel } from './VariablesPanel';

export const PANEL_NAMES: Record<RightTab, string> = { inspect: 'Inspect', triggers: 'Triggers', variables: 'Variables', assistant: 'AI Assistant' };
const SHORT: Record<RightTab, string> = { ...PANEL_NAMES, assistant: 'AI' };

const body = (tab: RightTab): ReactNode =>
  tab === 'triggers' ? <TriggersPanel /> : tab === 'variables' ? <VariablesPanel /> : tab === 'assistant' ? <AssistantPanel /> : <InspectPanel />;

// The tab on show: the chosen one, or the first left when that one is
// below or in a window.
export const shownTab = (tab: RightTab, places: Record<RightTab, string>): RightTab | null =>
  places[tab] === 'tab' ? tab : RIGHT_TABS.find((t) => places[t] === 'tab') ?? null;

function ArrangeMenu({ tab }: { tab: RightTab }) {
  const placePanel = useUiStore((s) => s.placePanel);
  const place = useUiStore((s) => s.panelPlaces[tab]);
  const swapped = useUiStore((s) => s.panelsSwapped);
  const swapPanels = useUiStore((s) => s.swapPanels);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!open || !el) return;
    const doc = el.ownerDocument;
    const down = (e: PointerEvent) => { if (!el.contains(e.target as Node)) setOpen(false); };
    doc.addEventListener('pointerdown', down, true);
    el.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    return () => doc.removeEventListener('pointerdown', down, true);
  }, [open]);
  const name = PANEL_NAMES[tab];
  const items: [string, () => void][] = [
    ...(place !== 'tab' ? [[`Put ${name} back in the tabs`, () => placePanel(tab, 'tab')] as [string, () => void]] : []),
    ...(place !== 'below' ? [[`Show ${name} below the tabs`, () => placePanel(tab, 'below')] as [string, () => void]] : []),
    ...(place !== 'window' ? [[`Open ${name} in its own window`, () => placePanel(tab, 'window')] as [string, () => void]] : []),
    [swapped ? 'Move these panels to the right' : 'Move these panels to the left', swapPanels]
  ];
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) return;
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const at = all.indexOf(e.target as HTMLButtonElement);
    if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); }
    else if (e.key === 'ArrowDown') all[(at + 1) % all.length]?.focus();
    else if (e.key === 'ArrowUp') all[(at - 1 + all.length) % all.length]?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div className="panel-arrange" ref={box} onKeyDown={onKey}>
      <button type="button" className="panel-collapse-btn arrange" aria-haspopup="menu" aria-expanded={open} aria-label={`Move the ${name} panel`} title="Move this panel" onClick={() => setOpen(!open)}>{'\u22ef'}</button>
      {open && (
        <div className="panel-arrange-menu" role="menu" aria-label={`Move the ${name} panel`}>
          {items.map(([label, run]) => <button key={label} type="button" role="menuitem" className="menu-item" onClick={() => { setOpen(false); run(); }}>{label}</button>)}
        </div>
      )}
    </div>
  );
}

// Panels that are in windows of their own. They stay open while the side
// panel is hidden, so they are not part of it.
export function PoppedPanels() {
  const places = useUiStore((s) => s.panelPlaces);
  const placePanel = useUiStore((s) => s.placePanel);
  const setToast = useUiStore((s) => s.setToast);
  return (
    <>
      {RIGHT_TABS.filter((t) => places[t] === 'window').map((t) => (
        <PopOut key={t} name={`midline-${t}`} title={`${PANEL_NAMES[t]} - Midline`} width={400} height={760}
          onClose={() => placePanel(t, 'tab')}
          onBlocked={() => setToast({ message: 'The browser blocked the new window. Allow pop-ups for this page and try again.' })}>
          <div className="sidebar-right popped-panel">
            <div className="panel-strip"><button type="button" className="btn btn-sm" onClick={() => placePanel(t, 'tab')}>Put it back in the editor</button></div>
            {body(t)}
          </div>
        </PopOut>
      ))}
    </>
  );
}

export function RightPanels({ onHide }: { onHide: () => void }) {
  const rightTab = useUiStore((s) => s.rightTab);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const places = useUiStore((s) => s.panelPlaces);
  const triggerCount = useProjectStore((s) => s.project.slides.find((sl) => sl.id === s.selection.slideId)?.triggers.length ?? 0);
  const variableCount = useProjectStore((s) => s.project.variables.length);
  const counts: Partial<Record<RightTab, number>> = { triggers: triggerCount, variables: variableCount };
  const shown = shownTab(rightTab, places);
  const below = RIGHT_TABS.find((t) => places[t] === 'below');
  return (
    <>
      <div className="panel-strip">
        {shown && <ArrangeMenu tab={shown} />}
        <button className="panel-collapse-btn right" onClick={onHide} title="Hide this panel">{'›'}</button>
      </div>
      {shown && (
        <div className="panel-part">
          <div className="rtabs" role="tablist" aria-label="Right panel">
            {RIGHT_TABS.filter((t) => places[t] === 'tab').map((id) => (
              <button key={id} {...tut(`rtab-${id}`)} role="tab" aria-selected={shown === id} aria-label={id === 'assistant' ? 'AI Assistant' : undefined} title={id === 'assistant' ? 'AI Assistant' : undefined} className={`rtab${shown === id ? ' active' : ''}`} onClick={() => setRightTab(id)}>
                {SHORT[id]}{counts[id] !== undefined && <span className="rtab-count">{counts[id]}</span>}
              </button>
            ))}
          </div>
          {body(shown)}
        </div>
      )}
      {below && (
        <section className="panel-part below" aria-label={PANEL_NAMES[below]}>
          <div className="panel-part-head"><b>{PANEL_NAMES[below]}</b><ArrangeMenu tab={below} /></div>
          {body(below)}
        </section>
      )}
      {!shown && !below && <p className="hint panel-empty">Every panel is in its own window. Close one to bring it back.</p>}
    </>
  );
}
