import { tut } from './tutorials/targets';
import { useEffect, useRef, useState } from 'react';
import { type SaveState, useUiStore, RibbonTab } from '../state/uiStore';
import { Toolbar } from './Toolbar';
import { Lucide } from './lucide';
import { RibbonInsert } from './ribbon/RibbonInsert';
import { RibbonDesign } from './ribbon/RibbonDesign';
import { RibbonFormat } from './ribbon/RibbonFormat';
import { RibbonAnimations } from './ribbon/RibbonAnimations';
import { RibbonView } from './ribbon/RibbonView';
import { RibbonObject } from './ribbon/RibbonObject';
import { selectedIds, useProjectStore } from '../state/projectStore';

const TABS: { id: RibbonTab; label: string; contextual?: boolean }[] = [
  { id: 'insert', label: 'Insert' },
  { id: 'design', label: 'Design' },
  { id: 'arrange', label: 'Arrange' },
  { id: 'animate', label: 'Animate' },
  { id: 'view', label: 'View' },
  // Shows only while something is selected.
  { id: 'format', label: 'Format', contextual: true }
];

export function Ribbon({ saveState }: { saveState: SaveState }) {
  const storedTab = useUiStore((s) => s.ribbonTab);
  const setTab = useUiStore((s) => s.setRibbonTab);
  const selectedId = useProjectStore((s) => { const ids = selectedIds(s.selection); return ids.length === 1 ? ids[0] : null; });
  // Only a single object opens the Format tab by itself; with several, the
  // author stays on the tab they were on.
  const blockCount = useProjectStore((s) => s.project.slides.reduce((n, sl) => n + sl.layers.reduce((m, l) => m + l.blocks.length, 0), 0));
  const hasObject = useProjectStore((s) => selectedIds(s.selection).length > 0);
  const activeTab: RibbonTab = storedTab === 'format' && !hasObject ? 'arrange' : storedTab;
  // Clicking an object that was already on the slide opens its Format tab.
  // Not when the selection came from adding an object (the author is still
  // on Insert; a new text box is the exception, it opens for typing), and
  // not from Animate, where they are working on that object.
  const seen = useRef({ id: null as string | null, count: blockCount });
  useEffect(() => {
    const prev = seen.current;
    seen.current = { id: selectedId, count: blockCount };
    if (!selectedId || selectedId === prev.id) return;
    const cur = useUiStore.getState().ribbonTab;
    if (blockCount <= prev.count) {
      if (cur === 'insert' || cur === 'arrange' || cur === 'view') setTab('format');
      return;
    }
    // A text box that was just added: show its font and size, and let the
    // author type straight away.
    const added = useProjectStore.getState().project.slides.flatMap((sl) => sl.layers.flatMap((l) => l.blocks)).find((b) => b.id === selectedId);
    // Not when a dialog added it (the picture credits box, say): that dialog
    // keeps the keyboard, and Escape must still close it.
    if (added?.type === 'text' && cur === 'insert' && !useUiStore.getState().tool) {
      setTab('format');
      useUiStore.getState().setEditNewTextId(selectedId);
    }
  }, [selectedId, blockCount, setTab]);
  const collapsed = useUiStore((s) => s.ribbonCollapsed);
  const toggleCollapsed = useUiStore((s) => s.toggleRibbonCollapsed);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => { setMoreOpen(false); }, [activeTab]);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    // Natural width of the groups vs the room there is (ignoring the More
    // button's own reserve, so the answer doesn't flip-flop).
    const measure = () => {
      // Measure the groups themselves: a tab may wrap them in a flex-1 row
      // that is always as wide as the shelf, which made every wide window
      // look full (More showed with half the shelf empty).
      const groups = Array.from(el.querySelectorAll<HTMLElement>('.ribbon-group'))
        .filter((g) => !g.parentElement?.closest('.ribbon-group'));
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      const pad = parseFloat(getComputedStyle(el).paddingLeft) + parseFloat(getComputedStyle(el).paddingRight);
      const need = groups.length
        ? groups.reduce((w, g) => w + g.offsetWidth, 0) + gap * (groups.length - 1) + pad + 8
        : Array.from(el.children).reduce((w, c) => w + (c as HTMLElement).offsetWidth, 0) + 24;
      setOverflow(need > (el.parentElement?.clientWidth ?? el.clientWidth));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el.parentElement ?? el);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [activeTab, collapsed]);

  return (
    <div className="ribbon">
      {/* Top bar with file actions, title, preview/publish */}
      <Toolbar saveState={saveState} />

      {/* Tab headers; clicking a tab while collapsed re-expands the shelf */}
      <section aria-label="Ribbon" data-part="ribbon" className="ribbon-part">
      <div className="ribbon-tabs">
        {TABS.filter((tab) => !tab.contextual || hasObject).map((tab) => (
          <button
            key={tab.id}
            {...tut(`tab-${tab.id}`)}
            className={`ribbon-tab ${tab.contextual ? 'contextual ' : ''}${activeTab === tab.id ? 'active' : ''}`}
            aria-pressed={activeTab === tab.id}
            onClick={() => {
              setTab(tab.id);
              if (collapsed) toggleCollapsed();
            }}
          >
            {tab.label}
          </button>
        ))}
        <button
          className="ribbon-collapse-btn"
          onClick={toggleCollapsed}
          title={collapsed ? 'Expand the ribbon' : 'Collapse the ribbon (tabs stay)'}
          aria-expanded={!collapsed}
        >
          <Lucide name={collapsed ? 'chevron-down' : 'chevron-up'} size={15} />
        </button>
      </div>

      {/* Ribbon body content. When the window is too narrow for a tab, the
          groups that don't fit are cut off and a More button drops the whole
          shelf open over the canvas, wrapped onto extra rows. */}
      {!collapsed && (
        <div className="ribbon-shelf">
          <div ref={bodyRef} className={`ribbon-body${overflow ? ' has-more' : ''}${overflow && moreOpen ? ' more-open' : ''}`}>
            {activeTab === 'insert' && <RibbonInsert />}
            {activeTab === 'design' && <RibbonDesign />}
            {activeTab === 'arrange' && <RibbonFormat />}
            {activeTab === 'animate' && <RibbonAnimations />}
            {activeTab === 'view' && <RibbonView />}
            {activeTab === 'format' && <RibbonObject />}
          </div>
          {overflow && (
            <button className="ribbon-more" {...tut('ribbon-more')} aria-expanded={moreOpen} title="Show the commands that don't fit" onClick={() => setMoreOpen((v) => !v)}>
              <Lucide name={moreOpen ? 'chevron-up' : 'chevron-down'} size={14} /> More
            </button>
          )}
        </div>
      )}
      </section>
    </div>
  );
}
