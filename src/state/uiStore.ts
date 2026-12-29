import type { Asking } from '../editor/ask';
import type { StyleClip } from '../editor/formatPainter';
import { create } from 'zustand';
import type { StoryOriginalReport } from '../publish/storyExport';

// Editor-only state. Deliberately separate from the project store: nothing in
// here is part of the document, so it never touches undo history or saves.

export type RibbonTab = 'insert' | 'design' | 'arrange' | 'animate' | 'view' | 'format';
// The right panel: the inspector (selected block, or the slide when nothing
// is selected), or the slide's triggers, or the project's variables.
export type RightTab = 'inspect' | 'triggers' | 'variables' | 'assistant';
export const RIGHT_TABS: RightTab[] = ['inspect', 'triggers', 'variables', 'assistant'];
// Where a right-hand panel is: among the tabs, below them, or in a window.
export type PanelPlace = 'tab' | 'below' | 'window';
const ALL_TABS: Record<RightTab, PanelPlace> = { inspect: 'tab', triggers: 'tab', variables: 'tab', assistant: 'tab' };
const LAYOUT_KEY = 'midline.panelLayout';
// Windows are not reopened with the page: a browser only allows one after a click.
const savedLayout = (): { below: RightTab | null; swapped: boolean } => {
  try {
    const v = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '{}') as { below?: unknown; swapped?: unknown };
    return { below: RIGHT_TABS.find((t) => t === v.below) ?? null, swapped: v.swapped === true };
  } catch { return { below: null, swapped: false }; }
};
const keepLayout = (places: Record<RightTab, PanelPlace>, swapped: boolean) => {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify({ below: RIGHT_TABS.find((t) => places[t] === 'below') ?? null, swapped })); } catch { /* ignore */ }
};
// What the Inspect tab shows: the selected object, the slide, or the course.
export type InspectScope = 'object' | 'slide' | 'course';

export type CourseSettingsSection = 'theme' | 'player' | 'resources' | 'glossary' | 'pronunciation' | 'banks' | 'quizzes' | 'audio';

// Autosave status shown in the toolbar. 'error' means the browser refused
// the save (private window, full disk), so the author should save a file.
export type SaveState = 'saved' | 'saving' | 'error';
export type ThemeChoice = 'system' | 'light' | 'dark';
const THEME_KEY = 'midline.theme';

// Dialogs opened from the keyboard or the command search: find and replace
// (Ctrl+H), translate, and the command search itself (Ctrl+K).
export type Tool = 'courses' | 'history' | 'find' | 'newSlide' | 'changeDesign' | 'translate' | 'palette' | 'report' | 'fonts' | 'questions' | 'shortcuts' | 'tutorials' | 'spelling' | 'comments' | 'aiAlt' | 'aiQuiz' | 'aiPicture' | 'aiSound' | 'syncNarration' | 'audioEdit' | 'audioEditNarration' | 'mediaLibrary' | 'videoEdit' | 'screenRecord' | 'simulation' | 'publishVideo' | 'character' | 'characterEdit';

// What the pen editor draws: a custom shape, a picture's clip, or a
// hotspot's click area.
export type PenMode = 'shape' | 'imageClip' | 'hotspot';

interface ToastAction { label: string; run: () => void }

interface UiStore {
  // Format painter: the copied look, and the block it came from while the
  // painter waits for the next click.
  styleClip: StyleClip | null;
  painterSourceId: string | null;
  setStyleClip: (c: StyleClip | null) => void;
  setPainterSourceId: (id: string | null) => void;
  tool: Tool | null;
  setTool: (t: Tool | null) => void;
  // The Character builder opens on its Saved tab (saved characters) when set.
  characterSaved: boolean;
  openCharacterLibrary: () => void;
  // Editor color theme. 'system' follows the operating system. An editor
  // setting only: it is never saved in the project or published.
  theme: ThemeChoice;
  setTheme: (t: ThemeChoice) => void;
  hiddenLayerIds: Record<string, boolean>; // editor-only eye toggle
  ribbonTab: RibbonTab;
  rightTab: RightTab;
  inspectScope: InspectScope;
  setInspectScope: (s: InspectScope) => void;
  setRightTab: (tab: RightTab) => void;
  panelPlaces: Record<RightTab, PanelPlace>;
  placePanel: (tab: RightTab, place: PanelPlace) => void;
  panelsSwapped: boolean; // slides and layers on the right, the other panels on the left
  swapPanels: () => void;
  resetPanels: () => void;
  snapEnabled: boolean;
  setSnapEnabled: (on: boolean) => void;
  timelineSnap: boolean;
  setTimelineSnap: (on: boolean) => void;
  panelSizes: { left: number; right: number; timeline: number };
  setPanelSize: (key: 'left' | 'right' | 'timeline', px: number) => void;
  collapsed: { left: boolean; right: boolean; timeline: boolean };
  // The timeline is shown in a browser window of its own (not saved).
  timelinePopped: boolean;
  setTimelinePopped: (on: boolean) => void;
  toggleCollapsed: (key: 'left' | 'right' | 'timeline') => void;
  // Office-style ribbon collapse: the tab row stays, the shelf hides.
  ribbonCollapsed: boolean;
  toggleRibbonCollapsed: () => void;
  // Collapse the layers half of the left sidebar down to its header.
  layersCollapsed: boolean;
  toggleLayersCollapsed: () => void;
  // Story view: the slide-graph overview (branching like Storyline).
  storyViewOpen: boolean;
  setStoryViewOpen: (open: boolean) => void;
  // Visible layout grid on the stage (snap is separate - snapEnabled).
  showGrid: boolean;
  toggleShowGrid: () => void;
  // First-run welcome / quick tour; reopenable from the toolbar Help button.
  // What the last Storyline import could not convert, shown once after it opens.
  storyImportReport: { fileName: string; slides: number; warnings: string[]; kept?: string[]; saved?: boolean; original?: StoryOriginalReport; needsOriginal?: string } | null;
  setStoryImportReport: (r: { fileName: string; slides: number; warnings: string[]; kept?: string[]; saved?: boolean; original?: StoryOriginalReport; needsOriginal?: string } | null) => void;
  // A text box that was just added from Insert: its canvas opens it for typing.
  editNewTextId: string | null;
  setEditNewTextId: (id: string | null) => void;
  // Where "Back to slide" goes after editing a symbol (editor/symbolNav.ts).
  symbolReturn: { slideId: string; layerId: string; blockId: string | null } | null;
  setSymbolReturn: (r: { slideId: string; layerId: string; blockId: string | null } | null) => void;
  // A message that must be read (editor/notify.ts).
  notice: { title: string; message: string; lines?: string[] } | null;
  // A question waiting for an answer (editor/ask.ts).
  asking: Asking | null;
  setAsking: (q: Asking | null) => void;
  setNotice: (n: { title: string; message: string; lines?: string[] } | null) => void;
  // Title of the course that was open before this one (editor/courseLibrary.ts).
  previousCourse: string | null;
  // Whose versions the Version history window lists; null = the open course.
  historyCourse: string | null;
  openHistory: (courseId?: string) => void;
  setPreviousCourse: (title: string | null) => void;
  // stay: a question, so it waits longer than a notice does.
  toast: { message: string; action?: ToastAction; other?: ToastAction; stay?: boolean } | null;
  setToast: (t: UiStore['toast']) => void;
  // Canvas zoom: 'fit' follows the window, 'manual' holds manualScale.
  // canvasScale is what the canvas is actually showing (it reports back).
  zoomMode: 'fit' | 'manual';
  manualScale: number;
  canvasScale: number;
  setZoom: (mode: 'fit' | 'manual', scale?: number) => void;
  setCanvasScale: (s: number) => void;
  welcomeOpen: boolean;
  // Which section of the Course settings dialog is open (null = closed).
  courseSettings: CourseSettingsSection | null;
  setCourseSettings: (s: CourseSettingsSection | null) => void;
  setWelcomeOpen: (open: boolean) => void;
  // Pen editor: draw/edit a custom polygon for a shape block or an image clip.
  penEditor: { blockId: string; mode: PenMode } | null;
  openPenEditor: (blockId: string, mode: PenMode) => void;
  closePenEditor: () => void;
  publishOpen: boolean;
  setPublishOpen: (open: boolean) => void;
  previewOpen: boolean;
  previewPhone: boolean;
  // The phone view beside the slide.
  phoneView: boolean;
  setPhoneView: (v: boolean) => void;
  setPreviewPhone: (v: boolean) => void;
  previewStartSlideId: string | null;
  toggleLayerHidden: (layerId: string) => void;
  soloLayer: (layerId: string, allLayerIds: string[]) => void;
  showAllLayers: () => void;
  setRibbonTab: (tab: RibbonTab) => void;
  setPreviewOpen: (open: boolean, startSlideId?: string | null) => void;
  // Editor timeline playhead (seconds). null = no scrub preview; the canvas
  // shows every block at rest. Transient, never saved.
  scrubT: number | null;
  setScrubT: (t: number | null) => void;
  // A trigger the Triggers panel should open and show (set by the Publish
  // checks' "Open trigger" button). The panel clears it once handled.
  focusTriggerId: string | null;
  // Triggers tab: the whole slide or just the selected object, and whether
  // the list is grouped by the object each trigger belongs to.
  triggerScope: 'slide' | 'object';
  setTriggerScope: (s: 'slide' | 'object') => void;
  triggerGroup: boolean;
  setTriggerGroup: (on: boolean) => void;
  setFocusTriggerId: (id: string | null) => void;
  // 3D model hotspots: the model whose canvas is in "add hotspot" mode
  // (clicks on it drop pins), and the hotspot picked for editing.
  m3dPlacing: string | null;
  setM3dPlacing: (blockId: string | null) => void;
  // The model being turned live on the slide (Turn), to look round it and
  // save views. Off while placing hotspots, which turns it live anyway.
  m3dTurning: string | null;
  setM3dTurning: (blockId: string | null) => void;
  m3dHotspotId: string | null;
  setM3dHotspotId: (id: string | null) => void;
}

export const useUiStore = create<UiStore>((set) => ({
  styleClip: null,
  painterSourceId: null,
  setStyleClip: (c) => set({ styleClip: c }),
  setPainterSourceId: (id) => set({ painterSourceId: id }),
  tool: null,
  setTool: (t) => set(t === 'character' || t === 'characterEdit' || t === null ? { tool: t, characterSaved: false } : { tool: t }),
  characterSaved: false,
  openCharacterLibrary: () => set({ tool: 'character', characterSaved: true }),
  theme: (() => {
    try { const t = localStorage.getItem(THEME_KEY); return t === 'light' || t === 'dark' ? t : 'system'; }
    catch { return 'system' as ThemeChoice; }
  })(),
  setTheme: (t) => {
    try { localStorage.setItem(THEME_KEY, t); } catch { /* ignore */ }
    set({ theme: t });
  },
  hiddenLayerIds: {},
  ribbonTab: 'insert',
  rightTab: 'inspect',
  inspectScope: 'slide',
  setInspectScope: (s) => set({ inspectScope: s }),
  setRightTab: (tab) => set({ rightTab: tab }),
  panelPlaces: (() => { const { below } = savedLayout(); return below ? { ...ALL_TABS, [below]: 'below' } : ALL_TABS; })(),
  placePanel: (tab, place) =>
    set((s) => {
      const places = { ...s.panelPlaces, [tab]: place };
      // Only one panel fits below the tabs: the one there goes back to them.
      if (place === 'below') RIGHT_TABS.forEach((t) => { if (t !== tab && places[t] === 'below') places[t] = 'tab'; });
      keepLayout(places, s.panelsSwapped);
      return { panelPlaces: places, ...(place === 'tab' ? { rightTab: tab } : {}) };
    }),
  panelsSwapped: savedLayout().swapped,
  swapPanels: () => set((s) => { keepLayout(s.panelPlaces, !s.panelsSwapped); return { panelsSwapped: !s.panelsSwapped }; }),
  resetPanels: () => { keepLayout(ALL_TABS, false); set({ panelPlaces: ALL_TABS, panelsSwapped: false }); },
  snapEnabled: true,
  timelineSnap: true,
  panelSizes: (() => {
    // The timeline's default height follows the window: about six rows on a
    // 900px-tall window, never under 180 (three rows), or 140 in a
    // short window, where the slide needs the room more.
    const h = typeof window !== 'undefined' ? window.innerHeight : 900;
    const timeline = Math.round(Math.min(320, Math.max(h < 800 ? 140 : 180, h * 0.28)));
    try { return { left: 240, right: 320, timeline, ...JSON.parse(localStorage.getItem('elearnforge.panels') ?? '{}') }; }
    catch { return { left: 240, right: 320, timeline }; }
  })(),
  publishOpen: false,
  setPublishOpen: (open) => set({ publishOpen: open }),
  previewOpen: false,
  previewPhone: false,
  phoneView: (() => { try { return localStorage.getItem('midline.phoneView') === '1'; } catch { return false; } })(),
  setPhoneView: (v) => { try { localStorage.setItem('midline.phoneView', v ? '1' : '0'); } catch { /* private mode */ } set({ phoneView: v }); },
  setPreviewPhone: (v) => set({ previewPhone: v }),
  previewStartSlideId: null,
  collapsed: (() => {
    try { return { left: false, right: false, timeline: false, ...JSON.parse(localStorage.getItem('elearnforge.collapsed') ?? '{}') }; }
    catch { return { left: false, right: false, timeline: false }; }
  })(),
  toggleLayerHidden: (layerId) =>
    set((s) => ({
      hiddenLayerIds: { ...s.hiddenLayerIds, [layerId]: !s.hiddenLayerIds[layerId] }
    })),
  // Isolate: hide every layer on the canvas except this one, so overlapping
  // layers stop occluding each other while you work.
  soloLayer: (layerId, allLayerIds) =>
    set(() => ({
      hiddenLayerIds: Object.fromEntries(allLayerIds.map((id) => [id, id !== layerId]))
    })),
  showAllLayers: () => set(() => ({ hiddenLayerIds: {} })),
  setRibbonTab: (tab) => set({ ribbonTab: tab }),
  setSnapEnabled: (on) => set({ snapEnabled: on }),
  setTimelineSnap: (on) => set({ timelineSnap: on }),
  setPanelSize: (key, px) =>
    set((s) => {
      const sizes = { ...s.panelSizes, [key]: px };
      try { localStorage.setItem('elearnforge.panels', JSON.stringify(sizes)); } catch { /* ignore */ }
      return { panelSizes: sizes };
    }),
  penEditor: null,
  openPenEditor: (blockId, mode) => set({ penEditor: { blockId, mode } }),
  closePenEditor: () => set({ penEditor: null }),
  toggleCollapsed: (key) =>
    set((s) => {
      const collapsed = { ...s.collapsed, [key]: !s.collapsed[key] };
      try { localStorage.setItem('elearnforge.collapsed', JSON.stringify(collapsed)); } catch { /* ignore */ }
      return { collapsed };
    }),
  setPreviewOpen: (open, startSlideId = null) => set({ previewOpen: open, previewStartSlideId: open ? startSlideId : null }),
  ribbonCollapsed: (() => {
    try { return localStorage.getItem('elearnforge.ribbonCollapsed') === '1'; } catch { return false; }
  })(),
  toggleRibbonCollapsed: () =>
    set((s) => {
      const v = !s.ribbonCollapsed;
      try { localStorage.setItem('elearnforge.ribbonCollapsed', v ? '1' : '0'); } catch { /* ignore */ }
      return { ribbonCollapsed: v };
    }),
  layersCollapsed: (() => {
    try { return localStorage.getItem('elearnforge.layersCollapsed') === '1'; } catch { return false; }
  })(),
  toggleLayersCollapsed: () =>
    set((s) => {
      const v = !s.layersCollapsed;
      try { localStorage.setItem('elearnforge.layersCollapsed', v ? '1' : '0'); } catch { /* ignore */ }
      return { layersCollapsed: v };
    }),
  storyViewOpen: false,
  setStoryViewOpen: (open) => set({ storyViewOpen: open }),
  showGrid: (() => {
    try { return localStorage.getItem('elearnforge.showGrid') === '1'; } catch { return false; }
  })(),
  toggleShowGrid: () =>
    set((s) => {
      const v = !s.showGrid;
      try { localStorage.setItem('elearnforge.showGrid', v ? '1' : '0'); } catch { /* ignore */ }
      return { showGrid: v };
    }),
  courseSettings: null,
  setCourseSettings: (s) => set({ courseSettings: s }),
  storyImportReport: null,
  setStoryImportReport: (r) => set({ storyImportReport: r }),
  editNewTextId: null,
  setEditNewTextId: (id) => set({ editNewTextId: id }),
  symbolReturn: null,
  setSymbolReturn: (r) => set({ symbolReturn: r }),
  notice: null,
  asking: null,
  setAsking: (q) => set({ asking: q }),
  setNotice: (n) => set({ notice: n }),
  previousCourse: null,
  historyCourse: null,
  openHistory: (id) => set({ tool: 'history', historyCourse: id ?? null }),
  setPreviousCourse: (title) => set({ previousCourse: title }),
  toast: null,
  setToast: (t) => set({ toast: t }),
  timelinePopped: false,
  setTimelinePopped: (on) => set({ timelinePopped: on }),
  zoomMode: 'fit',
  manualScale: 1,
  canvasScale: 1,
  setZoom: (mode, scale) => set((s) => ({ zoomMode: mode, manualScale: scale ?? s.manualScale })),
  setCanvasScale: (c) => set((s) => (Math.abs(s.canvasScale - c) < 0.001 ? s : { canvasScale: c })),
  welcomeOpen: false,
  setWelcomeOpen: (open) => set({ welcomeOpen: open }),
  scrubT: null,
  setScrubT: (t) => set({ scrubT: t }),
  focusTriggerId: null,
  triggerScope: 'slide',
  setTriggerScope: (s) => set({ triggerScope: s }),
  triggerGroup: false,
  setTriggerGroup: (on) => set({ triggerGroup: on }),
  setFocusTriggerId: (id) => set({ focusTriggerId: id }),
  m3dPlacing: null,
  setM3dPlacing: (blockId) => set(blockId ? { m3dPlacing: blockId, m3dTurning: null } : { m3dPlacing: null }),
  m3dTurning: null,
  setM3dTurning: (blockId) => set(blockId ? { m3dTurning: blockId, m3dPlacing: null } : { m3dTurning: null }),
  m3dHotspotId: null,
  setM3dHotspotId: (id) => set({ m3dHotspotId: id })
}));

// Test hook, like __forgeStore: lets Playwright open Preview on a slide.
if (typeof window !== 'undefined') {
  (window as unknown as { __uiStore?: typeof useUiStore }).__uiStore = useUiStore;
}
