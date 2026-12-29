import { blockDisplayName } from '../shared/blockName';
import { copySelectedStyle, pasteStyle, watchPainter } from './formatPainter';
import { realSlides } from '../engine/masters';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { watchCharacterTheme } from './characters/theme';
import { useProjectStore } from '../state/projectStore';
import { type SaveState, useUiStore } from '../state/uiStore';
import { rememberLayout } from '../engine/resumeKeys';
import { loadProject, restoreFileHandle, saveProject, onProjectSaved, exportProjectJson, exportProjectJsonAs } from '../state/persistence';
import { Ribbon } from './Ribbon';
import { goToPart } from './parts';
import { SlidesPanel } from './SlidesPanel';
import { LayersPanel } from './LayersPanel';
import { useInspectFollowsSelection } from './InspectPanel';
import { APP_VERSION, versionLabel } from '../version';
import { StoryView } from './StoryView';
import { StoryImportReport } from './StoryImportReport';
import { AskDialog } from './AskDialog';
import { NoticeDialog } from './NoticeDialog';
import { startLibrary } from './courseLibrary';
import { CoursesDialog } from './CoursesDialog';
import { HistoryDialog } from './HistoryDialog';
import { DesktopGate } from './DesktopGate';
import { Welcome, WELCOME_SEEN_KEY, savedWork } from './Welcome';
import { PhonePane } from './PhonePane';
import { EditorCanvas } from './EditorCanvas';
import { TimelinePanel } from './TimelinePanel';
import { Splitter } from './Splitter';
import { PopOut } from './PopOut';
import { PenEditor } from './PenEditor';
import { CourseSettingsDialog } from './CourseSettingsDialog';
import { FindReplaceDialog } from './FindReplaceDialog';
import { ReplaceFontsDialog } from './ReplaceFontsDialog';
import { ChangeDesignDialog } from './ChangeDesignDialog';
import { NewSlideDialog } from './NewSlideDialog';
import { AiMediaDialogs } from './AiMediaDialogs';
import { SimulationDialog } from './SimulationDialog';
import { QuestionSettingsDialog } from './QuestionSettingsDialog';
import { ShortcutsDialog } from './ShortcutsDialog';
import { LanguagePicker, LanguageStrip } from './LanguageBar';
import { sourceView } from '../engine/languages';
import { TranslateDialog } from './TranslateDialog';
import { AiAltDialog, AiQuizDialog } from './AiDialogs';
import { AltWithAi } from './AltWithAi';
import { SyncNarrationDialog } from './SyncNarrationDialog';
import { AudioEditDialog } from './AudioEditDialog';
import { VideoEditDialog } from './VideoEditDialog';
import { ScreenRecordDialog } from './ScreenRecordDialog';
import { PublishVideoDialog } from './PublishVideoDialog';
import { PoppedPanels, RightPanels } from './RightPanels';
import { MediaLibraryDialog } from './MediaLibraryDialog';
import { CharacterDialog } from './CharacterDialog';
import { altTextTool } from '../blocks/image/altTool';

// The player shares the block files and must not carry the AI code, so the
// editor hands the image block its "Write with AI" button here.
altTextTool.Component = AltWithAi;
import { SpellingDialog } from './SpellingDialog';
import { CourseReport } from './CourseReport';
import { CommentsDialog } from './CommentsDialog';
import { CommandPalette } from './CommandPalette';
import { TutorialBar, tutorialKey } from './tutorials/TutorialBar';
import { TutorialsDialog } from './tutorials/TutorialList';
import { tut } from './tutorials/targets';
import { Toast } from './Toast';
import { useAskAboutPass } from './useAskAboutPass';
import { Lucide } from './lucide';
import { ensureFont, ensureEmbeddedFonts } from '../shared/fonts';
import { deriveAccent } from '../shared/accent';
import { Player } from '../runtime/Player';

export function App() {
  const dirty = useProjectStore((s) => s.dirty);
  const previewOpen = useUiStore((s) => s.previewOpen);
  const previewStartSlideId = useUiStore((s) => s.previewStartSlideId);
  const panelSizes = useUiStore((s) => s.panelSizes);
  const collapsed = useUiStore((s) => s.collapsed);
  const toggleCollapsed = useUiStore((s) => s.toggleCollapsed);
  const timelinePopped = useUiStore((s) => s.timelinePopped);
  const setTimelinePopped = useUiStore((s) => s.setTimelinePopped);
  const setToast = useUiStore((s) => s.setToast);
  useAskAboutPass();
  // A dialog opened from the popped-out timeline shows in this window:
  // ask the browser to bring it forward (it may decline).
  const openTool = useUiStore((s) => s.tool);
  useEffect(() => { if (timelinePopped && openTool) window.focus(); }, [timelinePopped, openTool]);
  const panelsSwapped = useUiStore((s) => s.panelsSwapped);
  useInspectFollowsSelection();
  // Characters in theme colors follow a change of theme.
  useEffect(() => watchCharacterTheme(), []);
  const storyViewOpen = useUiStore((s) => s.storyViewOpen);
  const welcomeOpen = useUiStore((s) => s.welcomeOpen);
  const fonts = useProjectStore((s) => s.project.fonts);
  const embeddedFonts = useProjectStore((s) => s.project.embeddedFonts);
  useEffect(() => { (fonts ?? []).forEach((f) => ensureFont(f)); }, [fonts]);
  useEffect(() => { ensureEmbeddedFonts(embeddedFonts); }, [embeddedFonts]);
  // The course accent (Home > Course theme) also colors the editor itself.
  const themeAccent = useProjectStore((s) => s.project.theme?.accent);
  // Editor theme: System follows the OS and tracks it live.
  const themeChoice = useUiStore((s) => s.theme);
  const [systemLight, setSystemLight] = useState(() => {
    try { return window.matchMedia('(prefers-color-scheme: light)').matches; } catch { return false; }
  });
  useEffect(() => {
    let mq: MediaQueryList;
    try { mq = window.matchMedia('(prefers-color-scheme: light)'); } catch { return; }
    const on = (e: MediaQueryListEvent) => setSystemLight(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const resolvedTheme: 'light' | 'dark' = themeChoice === 'system' ? (systemLight ? 'light' : 'dark') : themeChoice;
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  }, [resolvedTheme]);
  useEffect(() => {
    const vars = deriveAccent(themeAccent, undefined, resolvedTheme);
    const root = document.documentElement;
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    return () => { Object.keys(vars).forEach((k) => root.style.removeProperty(k)); };
  }, [themeAccent, resolvedTheme]);
  const setPreviewOpen = useUiStore((s) => s.setPreviewOpen);
  // With no timeline anywhere in the course the panel is one row, and the slide
  // gets the space. Decided for the course, not the slide, so the slide does
  // not change size when the author moves between slides.
  const courseHasTimeline = useProjectStore((s) => s.project.slides.some((sl) => sl.timeline || sl.layers.some((l) => l.timeline)));

  const [booted, setBooted] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const saveTimer = useRef<number>();

  // Boot: restore the last autosave if there is one, and the last session's
  // save-file handle so Save keeps overwriting the same file after a reload.
  useEffect(() => {
    void restoreFileHandle();
    onProjectSaved((name) => useUiStore.getState().setToast({ message: `Saved ${name}` }));
    let stopWatching = () => {};
    loadProject()
      .then((p) => { savedWork.found = !!p; if (p) useProjectStore.getState().setProject(rememberLayout(p)); })
      .catch(() => { /* fresh profile or blocked IDB; demo project stands */ })
      .finally(() => { setBooted(true); stopWatching = startLibrary(!savedWork.found); });
    // First visit: show the 60-second orientation once.
    try {
      if (!localStorage.getItem(WELCOME_SEEN_KEY)) useUiStore.getState().setWelcomeOpen(true);
    } catch { /* ignore */ }
    return () => stopWatching();
  }, []);

  // Autosave: debounce project changes into IndexedDB.
  useEffect(() => {
    if (!booted) return;
    setSaveState('saving');
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveProject(useProjectStore.getState().project)
        .then(() => setSaveState('saved'))
        .catch(() => setSaveState('error'));
    }, 800);
    return () => window.clearTimeout(saveTimer.current);
  }, [dirty, booted]);

  useEffect(() => watchPainter(), []);

  // Global undo/redo keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // A checkbox, radio button, slider or color box holds no text, so undo
      // there means the course.
      const typing = t && ((t.tagName === 'INPUT' && !/^(checkbox|radio|range|color|button|file)$/.test((t as HTMLInputElement).type)) || t.tagName === 'TEXTAREA' || t.isContentEditable);
      // Ctrl/Cmd+S saves to the project file (Shift = Save As), replacing the
      // browser's own save dialog. Works even while typing in a field - Save
      // should always win. The keydown is a user gesture, so first-time Save
      // is allowed to open the file picker.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const project = useProjectStore.getState().project;
        if (e.shiftKey) void exportProjectJsonAs(project);
        else void exportProjectJson(project);
        return;
      }
      // Ctrl+K: command search. Ctrl+H: find and replace. Both work while
      // typing in a field, and both replace a browser shortcut.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'h')) {
        e.preventDefault();
        const ui = useUiStore.getState();
        const want = e.key.toLowerCase() === 'k' ? 'palette' : 'find';
        ui.setTool(ui.tool === want ? null : want);
        return;
      }
      // F7: spelling, as in Storyline and Office.
      if (e.key === 'F7' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        const ui = useUiStore.getState();
        ui.setTool(ui.tool === 'spelling' ? null : 'spelling');
        return;
      }
      // F6: the next part of the editor; Shift+F6 the one before.
      if (e.key === 'F6' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const ui = useUiStore.getState();
        if (ui.tool || ui.previewOpen || ui.storyViewOpen || ui.welcomeOpen || document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        goToPart(e.shiftKey ? -1 : 1);
        return;
      }
      // F1: the tutorials, or to and from the one that is running.
      if (e.key === 'F1' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        tutorialKey();
        return;
      }
      // Shift+? opens the keyboard shortcuts list.
      if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const ui = useUiStore.getState();
        ui.setTool(ui.tool === 'shortcuts' ? null : 'shortcuts');
        return;
      }
      // Ctrl+Shift+C / V: copy and paste an object's look (PowerPoint keys).
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !typing && (e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 'v')) {
        e.preventDefault();
        if (e.key.toLowerCase() === 'c') copySelectedStyle(); else pasteStyle();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        if (e.shiftKey) useProjectStore.getState().redo();
        else useProjectStore.getState().undo();
      }
      // Ctrl+Y: redo, as in Office and Storyline.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'y' && !typing) {
        e.preventDefault();
        useProjectStore.getState().redo();
      }
      const ui = useUiStore.getState();
      const free = !ui.tool && !ui.previewOpen && !ui.storyViewOpen && !ui.welcomeOpen && !document.querySelector('[role="dialog"]');
      // Ctrl+Enter: preview from this slide. Ctrl+M: new slide after this one.
      if (free && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && !typing) {
        if (e.key === 'Enter') { e.preventDefault(); ui.setPreviewPhone(false); setPreviewOpen(true, useProjectStore.getState().selection.slideId); }
        if (e.key.toLowerCase() === 'm') { e.preventDefault(); useProjectStore.getState().addSlide(); }
      }
      // Page Up and Page Down: the slide before or after.
      if (free && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && (e.key === 'PageDown' || e.key === 'PageUp')) {
        const st = useProjectStore.getState();
        const real = realSlides(st.project);
        const to = real[real.findIndex((s) => s.id === st.selection.slideId) + (e.key === 'PageDown' ? 1 : -1)];
        e.preventDefault();
        if (to) st.select({ slideId: to.id, layerId: to.layers[0].id, blockId: null, blockIds: [] });
      }
      if (e.key === 'Escape') {
        useUiStore.getState().setPainterSourceId(null);
        setPreviewOpen(false);
        useUiStore.getState().setStoryViewOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPreviewOpen]);

  const phoneView = useUiStore((s) => s.phoneView);

  return (
    <div className="app bg-background text-on-surface font-body-sm overflow-hidden h-screen flex flex-col">
      <Ribbon saveState={saveState} />
      <TutorialBar />
      <div className={`workspace flex-1 flex overflow-hidden${panelsSwapped ? ' swapped' : ''}`}>
        {collapsed.left ? (
          <button className="panel-rail left" {...tut('rail-left')} onClick={() => toggleCollapsed('left')} title="Show slides & layers">
            <span className="rail-label">Slides / Layers</span>
          </button>
        ) : (
          <>
            <aside aria-label="Slides and layers" data-part="slides" className="sidebar-left bg-surface-container-low border-r border-outline-variant" style={{ width: panelSizes.left }}>
              <button className="panel-collapse-btn" onClick={() => toggleCollapsed('left')} title="Hide this panel">{'\u2039'}</button>
              <SlidesPanel />
              <LayersPanel />
            </aside>
            <Splitter target="left" />
          </>
        )}
        <main aria-label="Slide" data-part="slide" className="center flex-1 bg-surface flex flex-col relative overflow-hidden technical-grid">
          <LanguageStrip />
          <EditorCanvas />
          {!collapsed.timeline && !timelinePopped && courseHasTimeline && <Splitter target="timeline" />}
          {timelinePopped ? (
            <>
              <div className="timeline-away">
                <span>The timeline is in its own window.</span>
                <button type="button" className="btn" onClick={() => setTimelinePopped(false)}>Bring it back</button>
              </div>
              <PopOut
                name="midline-timeline" title="Timeline - Midline" width={1100} height={380}
                onClose={() => setTimelinePopped(false)}
                onBlocked={() => setToast({ message: 'The browser blocked the new window. Allow pop-ups for this page and try again.' })}
              >
                <TimelinePanel onDock={() => setTimelinePopped(false)} />
              </PopOut>
            </>
          ) : collapsed.timeline ? (
            <button className="panel-rail bottom" {...tut('rail-timeline')} onClick={() => toggleCollapsed('timeline')} title="Show timeline">
              <span className="rail-label">Timeline</span>
            </button>
          ) : (
            <TimelinePanel maxHeight={courseHasTimeline ? panelSizes.timeline : undefined} onCollapse={() => toggleCollapsed('timeline')} onPopOut={() => setTimelinePopped(true)} />
          )}
        </main>
        {phoneView && !previewOpen && <PhonePane />}
        {collapsed.right ? (
          <button className="panel-rail right" {...tut('rail-right')} onClick={() => toggleCollapsed('right')} title="Show the block panel">
            <span className="rail-label">Block / Triggers</span>
          </button>
        ) : (
          <>
            <Splitter target="right" />
            <aside aria-label="Settings" data-part="settings" className="sidebar-right bg-surface-container-low border-l border-outline-variant" style={{ width: panelSizes.right }}>
              <RightPanels onHide={() => toggleCollapsed('right')} />
            </aside>
          </>
        )}
      </div>

      <PoppedPanels />
      <StatusBar saveState={saveState} />

      {welcomeOpen && <Welcome />}
      {storyViewOpen && <StoryView />}
      {previewOpen && <PreviewModal startSlideId={previewStartSlideId} onClose={() => setPreviewOpen(false)} />}
      <PenEditor />
      <CourseSettingsDialog />
      <FindReplaceDialog />
      <ReplaceFontsDialog />
      <NewSlideDialog />
      <ChangeDesignDialog />
      <AiMediaDialogs />
      <SimulationDialog />
      <QuestionSettingsDialog />
      <ShortcutsDialog />
      <TutorialsDialog />
      <TranslateDialog />
      <AiAltDialog />
      <AiQuizDialog />
      <SyncNarrationDialog />
      <AudioEditDialog />
      <VideoEditDialog />
      <ScreenRecordDialog />
      <PublishVideoDialog />
      <MediaLibraryDialog />
      <CharacterDialog />
      <SpellingDialog />
      <CourseReport />
      <CommentsDialog />
      <CommandPalette />
      <StoryImportReport />
      <CoursesDialog />
      <HistoryDialog />
      <NoticeDialog />
      <AskDialog />
      <Toast />
      <DesktopGate />
    </div>
  );
}

function StatusBar({ saveState }: { saveState: SaveState }) {
  const project = useProjectStore((s) => s.project);
  const selection = useProjectStore((s) => s.selection);
  const slideIdx = project.slides.findIndex((sl) => sl.id === selection.slideId);
  const slide = project.slides[slideIdx];
  const block = slide?.layers.flatMap((l) => l.blocks).find((b) => b.id === selection.blockId);
  const canvasScale = useUiStore((s) => s.canvasScale);
  const zoomMode = useUiStore((s) => s.zoomMode);
  const setZoom = useUiStore((s) => s.setZoom);
  const phoneView = useUiStore((s) => s.phoneView);
  return (
    <footer className="statusbar" aria-label="Status bar" data-part="status">
      <div className="statusbar-side">
        <span>{slide?.master ? `Master · ${slide.name}` : `Slide ${slideIdx + 1} of ${realSlides(project).length}`}</span>
        <span>Project · {project.title}</span>
        <LanguagePicker />
        <span className="status-version" title={`Midline ${APP_VERSION}`}>Midline {versionLabel()}</span>
      </div>
      <div className="statusbar-side">
        <span role="status">{block ? `Selected · ${blockDisplayName(block)}` : ''}</span>
        {slide && <span>{slide.width} × {slide.height}</span>}
        <span className="status-views" role="group" aria-label="Views">
          <button type="button" {...tut('story-view')} title="See the whole course as a map" onClick={() => useUiStore.getState().setStoryViewOpen(true)}><Lucide name="git-fork" size={13} />Story View</button>
          <button type="button" {...tut('phone')} title="Show this slide on a phone, beside your work" aria-pressed={phoneView} onClick={() => useUiStore.getState().setPhoneView(!phoneView)}><Lucide name="smartphone" size={13} />Phone</button>
        </span>
        <span className="status-zoom" role="group" aria-label="Zoom">
          <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => setZoom('manual', Math.max(0.1, Math.round((canvasScale - 0.1) * 10) / 10))}><Lucide name="minus" size={13} /></button>
          <span className="status-zoom-value">{Math.round(canvasScale * 100)}%</span>
          <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => setZoom('manual', Math.min(3, Math.round((canvasScale + 0.1) * 10) / 10))}><Lucide name="plus" size={13} /></button>
          <button type="button" className={`status-zoom-fit${zoomMode === 'fit' ? ' on' : ''}`} aria-pressed={zoomMode === 'fit'} title="Fit the slide to the window" onClick={() => setZoom('fit')}>Fit</button>
        </span>
      </div>
    </footer>
  );
}

// The device sizes Preview shows, in CSS pixels, held upright.
const DEVICES = { phone: { w: 390, h: 844, label: 'Phone' }, tablet: { w: 820, h: 1180, label: 'Tablet' } } as const;

// A device at its real size, scaled down as a whole to fit the window. The
// player inside measures its own box, which a transform does not change, so
// it lays out exactly as it would on the device: nothing is cut off and the
// layout is the one a learner on that device gets.
function DeviceFrame({ kind, turned, children }: { kind: 'phone' | 'tablet'; turned: boolean; children: ReactNode }) {
  const d = DEVICES[kind];
  const w = turned ? d.h : d.w;
  const h = turned ? d.w : d.h;
  const areaRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const aw = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      const ah = el.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0) - 28;
      setFit(Math.max(0.1, Math.min(1, aw / w, ah / h)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);
  return (
    <div className="preview-device-area" ref={areaRef}>
      <div className="preview-device-box" style={{ width: w * fit, height: h * fit }}>
        <div className={`preview-phone-frame ${kind}`} style={{ width: w, height: h, transform: `scale(${fit})` }}>{children}</div>
      </div>
      <div className="preview-device-label">
        {d.label} {turned ? 'on its side' : 'upright'} · {w} × {h}{fit < 1 ? ` · shown at ${Math.round(fit * 100)}%` : ''}
      </div>
    </div>
  );
}

function PreviewModal({ onClose, startSlideId }: { onClose: () => void; startSlideId: string | null }) {
  // Snapshot the project once on open so authoring edits mid-preview cannot
  // desync a live runtime.
  const [snapshot] = useState(() => structuredClone(sourceView(useProjectStore.getState().project)));
  // Opens in the language being worked in.
  const [language] = useState(() => useProjectStore.getState().project.viewing?.code ?? null);
  const phone = useUiStore((s) => s.previewPhone);
  const setPhone = useUiStore((s) => s.setPreviewPhone);
  // Tablet is a local choice: a tablet frame around the same player.
  const [tablet, setTablet] = useState(false);
  // Turned on its side: the same device, width and height swapped.
  const [turned, setTurned] = useState(false);
  const device = phone ? 'phone' : tablet ? 'tablet' : 'desktop';
  const pick = (d: 'desktop' | 'tablet' | 'phone') => { setPhone(d === 'phone'); setTablet(d === 'tablet'); };
  // Why? panel link: close Preview and open that trigger in the Triggers tab.
  const openTrigger = (slideId: string, triggerId: string) => {
    const slide = useProjectStore.getState().project.slides.find((s) => s.id === slideId);
    if (!slide || !slide.triggers.some((t) => t.id === triggerId)) return;
    useProjectStore.getState().select({ slideId, layerId: slide.layers[0].id, blockId: null, blockIds: [] });
    useUiStore.getState().setRightTab('triggers');
    useUiStore.getState().setFocusTriggerId(triggerId);
    onClose();
  };
  const player = <Player project={snapshot} language={language} startSlideId={startSlideId ?? undefined} debug onOpenTrigger={openTrigger} />;
  return (
    <div className="preview-overlay dark-scope" style={deriveAccent(snapshot.theme?.accent) as unknown as CSSProperties}>
      <div className="preview-chrome">
        <span>Preview</span>
        <span className="preview-actions">
          <span className="preview-devices" role="group" aria-label="Preview size">
            {(['desktop', 'tablet', 'phone'] as const).map((d) => (
              <button key={d} className="btn btn-ghost" aria-pressed={device === d} onClick={() => pick(d)}>{d === 'desktop' ? 'Desktop' : d === 'tablet' ? 'Tablet' : 'Phone'}</button>
            ))}
          </span>
          {device !== 'desktop' && (
            <button className="btn btn-ghost" aria-pressed={turned} onClick={() => setTurned((t) => !t)} title="Turn the device between upright and on its side">
              Rotate
            </button>
          )}
          <button className="btn btn-ghost" onClick={onClose}>Close (Esc)</button>
        </span>
      </div>
      {device === 'desktop'
        ? player
        : <DeviceFrame kind={device} turned={turned}>{player}</DeviceFrame>}
    </div>
  );
}
