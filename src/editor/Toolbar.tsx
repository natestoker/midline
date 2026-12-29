import { tut, type TutTarget } from './tutorials/targets';
import { BrandMark } from './BrandMark';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from './icons';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import {
  chooseProjectFolder, exportProjectJson, exportProjectJsonAs, folderModeAvailable,
  importProjectJson, importProjectJsonWithPicker, resetFileHandle
} from '../state/persistence';
import { createProject } from '../schema/factory';
import { PublishDialog } from './PublishDialog';
import { rememberLayout } from '../engine/resumeKeys';
import { importPptx } from '../publish/pptxImport';
import { importStory } from '../publish/storyImport';
import { rememberOriginal } from '../state/storyOriginals';
import { saveAsStory } from './saveStory';

import { notify, notifyFailure, openFailure } from './notify';
import { courseOpened, goBackToPreviousCourse } from './courseLibrary';
import { Lucide } from './lucide';
import { IssuesPill } from './IssuesPill';
import type { SaveState } from '../state/uiStore';
// Toolbar layout principle: the bar itself holds only the always-on editing
// actions (Insert, Undo/Redo); everything project-level lives in two menus -
// File (open/save/import) and Run (preview/publish/export) - so new targets
// can be added without widening the bar.

// The one dropdown pattern for every toolbar menu: opens on click, closes on
// outside click, Escape, or item selection (items call close()).
// `main`: the button does this in one click, and an arrow beside it opens the menu.
function ToolbarMenu({ label, name, title, accent, align = 'left', menuClass, main, children }: {
  label: ReactNode;
  name: TutTarget;
  main?: { run: () => void; menuName: string };
  title?: string;
  accent?: boolean;
  align?: 'left' | 'right';
  menuClass?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className={`menu-anchor${main ? ' split-btn' : ''}`} ref={ref}>
      {main && <button {...tut(name)} className="btn btn-icon-label" title={title} onClick={() => { setOpen(false); main.run(); }}>{label}</button>}
      {main && <button className="btn split-arrow" aria-label={main.menuName} title={main.menuName} aria-expanded={open} onClick={() => setOpen((o) => !o)}><span className="menu-caret">{'\u25BE'}</span></button>}
      {!main && <button
        {...tut(name)}
        className={`btn btn-icon-label ${accent ? 'btn-accent' : ''}`}
        title={title}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {label} <span className="menu-caret">{'▾'}</span>
      </button>}
      {open && (
        <div className={`menu ${align === 'right' ? 'menu-right' : ''} ${menuClass ?? ''}`}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const noteLines = (w: string[]) => (w.length > 12 ? [...w.slice(0, 12), `${w.length - 12} more`] : w);

export function Toolbar({ saveState }: { saveState: SaveState }) {
  const openComments = useProjectStore((st) => (st.project.comments ?? []).filter((c) => !c.resolved).length);
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const setProject = useProjectStore((s) => s.setProject);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const canUndo = useProjectStore((s) => s.past.length > 0);
  const canRedo = useProjectStore((s) => s.future.length > 0);
  const setPreviewOpen = useUiStore((s) => s.setPreviewOpen);
  const addBlock = useProjectStore((s) => s.addBlock);
  const selection = useProjectStore((s) => s.selection);
  const fileRef = useRef<HTMLInputElement>(null);
  const publishOpen = useUiStore((s) => s.publishOpen);
  const setPublishOpen = useUiStore((s) => s.setPublishOpen);
  const previousCourse = useUiStore((s) => s.previousCourse);
  const pptxRef = useRef<HTMLInputElement>(null);
  const storyRef = useRef<HTMLInputElement>(null);
  const questionsRef = useRef<HTMLInputElement>(null);
  // The command search asks for the Publish dialog with an event.
  useEffect(() => {
    const on = () => setPublishOpen(true);
    window.addEventListener('midline:publish', on);
    return () => window.removeEventListener('midline:publish', on);
  }, [setPublishOpen]);

  const onPptx = async (file: File) => {
    try {
      const { project: imported, warnings } = await importPptx(file);
      resetFileHandle();
      setProject(imported);
      if (warnings.length) notify(`${file.name} is open`, 'A few things came in differently:', noteLines(warnings));
      else courseOpened(file.name);
    } catch (err) {
      openFailure(file.name, 'PowerPoint file (.pptx)', err);
    }
  };

  const onStory = async (file: File) => {
    try {
      // A report still showing (from a save, or the last open) is about
      // another file: close it now, so the next report is this file's.
      useUiStore.getState().setStoryImportReport(null);
      useUiStore.getState().setToast({ message: `Opening ${file.name}…` });
      const { project: imported, warnings } = await importStory(file, file.name);
      const kept = imported.storySource ? rememberOriginal(imported.storySource.hash, file) : undefined;
      // Save must not land on the file of the course that was open before.
      resetFileHandle();
      setProject(imported);
      // Storyline slides often stack many layers. Start with only the base
      // layer showing on the canvas; the eye in the Layers panel brings one back.
      useUiStore.setState({ hiddenLayerIds: Object.fromEntries(imported.slides.flatMap((s) => s.layers.slice(1).map((l) => [l.id, true]))) });
      // The report says the course is open, so the original is stored by then.
      await kept;
      useUiStore.getState().setStoryImportReport({ fileName: file.name, slides: imported.slides.length, warnings });
    } catch (err) {
      openFailure(file.name, 'Storyline file', err);
    }
  };

  // A file dropped on the slide that is not a picture, video or sound.
  const openDropped = useRef<(f: File) => void>(() => {});
  openDropped.current = (file) => {
    if (/\.(story|quiz)$/i.test(file.name)) void onStory(file);
    else if (/\.pptx$/i.test(file.name)) void onPptx(file);
    else if (/\.json$/i.test(file.name)) void onProjectFile(file);
    else notify(`${file.name} can't go on a slide`, 'Midline takes pictures, video and audio here, and opens Storyline (.story), PowerPoint (.pptx) and Midline (.json) files. To give learners a document, add it in Course settings, Resources.');
  };
  useEffect(() => {
    const on = (e: Event) => openDropped.current((e as CustomEvent<File>).detail);
    // Anywhere else in the window, a dropped file would replace the editor.
    const stay = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files') || (e.target as HTMLElement | null)?.closest?.('input[type="file"]')) return;
      e.preventDefault();
      if (e.type === 'dragover') e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('midline:open-file', on);
    window.addEventListener('dragover', stay);
    window.addEventListener('drop', stay);
    return () => { window.removeEventListener('midline:open-file', on); window.removeEventListener('dragover', stay); window.removeEventListener('drop', stay); };
  }, []);

  const onProjectFile = async (file: File) => {
    try {
      const loaded = await importProjectJson(file);
      resetFileHandle();
      setProject(rememberLayout(loaded));
      courseOpened(loaded.title);
    } catch (err) {
      openFailure(file.name, 'Midline project', err);
    }
  };

  const saveStoryboard = async () => {
    try {
      const { downloadStoryboard } = await import('../publish/wordStoryboard');
      const name = await downloadStoryboard(project);
      useUiStore.getState().setToast({ message: `Saved ${name}` });
    } catch (err) {
      notifyFailure('The Word storyboard could not be made', err instanceof Error ? err.message : 'Try again.');
    }
  };

  const saveStory = () => saveAsStory(project);

  const loadFromPicker = async () => {
    try {
      const loaded = await importProjectJsonWithPicker();
      if (loaded) {
        setProject(rememberLayout(loaded));
        courseOpened(loaded.title);
      } else {
        fileRef.current?.click();
      }
    } catch (err: any) {
      if (err && err.name === 'AbortError') return; // User cancelled
      openFailure('That file', 'Midline project', err);
    }
  };

  return (
    <header className="toolbar" aria-label="Top bar" data-part="top">
      <div className="brand">
        <BrandMark />
        <span className="brand-name">Midline</span>
        <span className="brand-stage" title="Alpha: an early release. Expect rough edges, and keep a copy of your project file.">Alpha</span>
        <input
          className="input title-input"
          aria-label="Course title"
          title="Course title"
          value={project.title}
          onChange={(e) => mutate((p) => { p.title = e.target.value; }, false)}
          onBlur={() => useProjectStore.getState().record()}
        />
        <span className={`save-state ${saveState}`} role="status">
          <button
            type="button"
            title={saveState === 'error' ? 'This browser could not autosave. Use File > Save to keep a copy of your project.' : 'Your work is saved in this browser automatically. Click for earlier versions.'}
            onClick={() => useUiStore.getState().openHistory()}
          >{saveState === 'saving' ? 'Saving' : saveState === 'error' ? 'Not saved' : 'All changes saved'}</button>
        </span>
        <IssuesPill />
        <button type="button" className="report-btn" {...tut('report')} onClick={() => useUiStore.getState().setTool('report')} title="Everything to fix or check before you publish, by issue or by slide">
          <Lucide name="list-checks" size={13} />Report
        </button>
        <button type="button" className="comments-btn" onClick={() => useUiStore.getState().setTool('comments')} title="Review comments: send a review copy, bring reviewers' comments in, reply and resolve" aria-label={`Comments${openComments ? `, ${openComments} open` : ''}`}>
          <Lucide name="message-square" size={13} />Comments{openComments ? <span className="report-count">{openComments}</span> : null}
        </button>
      </div>

      <div className="toolbar-group">
        <button className="cmdk-open" {...tut('search')} onClick={() => useUiStore.getState().setTool('palette')} title="Search every command (Ctrl+K)" aria-label="Search commands">
          <Lucide name="search" size={14} /><span>Search commands</span><kbd>Ctrl K</kbd>
        </button>
        <button className="iconbtn" disabled={!canUndo} onClick={undo} title={canUndo ? 'Undo (Ctrl+Z)' : 'Nothing to undo'} aria-label="Undo"><Lucide name="undo-2" size={18} /></button>
        <button className="iconbtn" disabled={!canRedo} onClick={redo} title={canRedo ? 'Redo (Ctrl+Y)' : 'Nothing to redo'} aria-label="Redo"><Lucide name="redo-2" size={18} /></button>
      </div>

      <div className="toolbar-group toolbar-right">
        <ToolbarMenu name="help" label={<><Lucide name="circle-help" size={15} /> Help</>} align="right" title="Tutorials, keyboard shortcuts and the Welcome window">
          {(close) => (
            <>
              <button className="menu-item" title="Short lessons you follow in the editor (F1)" onClick={() => { close(); useUiStore.getState().setTool('tutorials'); }}>
                <Lucide name="book-open" size={15} /> Tutorials
              </button>
              <button className="menu-item" title="Every keyboard shortcut in the editor (Shift+?)" onClick={() => { close(); useUiStore.getState().setTool('shortcuts'); }}>
                <Lucide name="keyboard" size={15} /> Keyboard shortcuts
              </button>
              <button className="menu-item" title="Tutorials, sample courses and links" onClick={() => { close(); useUiStore.getState().setWelcomeOpen(true); }}>
                <Lucide name="app-window" size={15} /> Welcome window
              </button>
            </>
          )}
        </ToolbarMenu>
        <ToolbarMenu name="course" label={<><Lucide name="settings" size={15} /> Course</>} align="right" title="Theme, player, resources, glossary and question banks"
          main={{ menuName: 'Change the whole course', run: () => useUiStore.getState().setCourseSettings('theme') }}>
          {(close) => (
            <>
              <button className="menu-item" title="Find and replace text across the course (Ctrl+H)" onClick={() => { close(); useUiStore.getState().setTool('find'); }}>
                <Lucide name="search" size={15} /> Find and replace
              </button>
              <button className="menu-item" title="Read through all the course text with the spell checker on (F7)" onClick={() => { close(); useUiStore.getState().setTool('spelling'); }}>
                <Lucide name="list-checks" size={15} /> Spelling
              </button>
              <button className="menu-item" title="Swap one font for another across the course" onClick={() => { close(); useUiStore.getState().setTool('fonts'); }}>
                <Lucide name="type" size={15} /> Replace fonts
              </button>
              <button className="menu-item" title="Change attempts, points, shuffle or feedback on many questions at once" onClick={() => { close(); useUiStore.getState().setTool('questions'); }}>
                <Lucide name="sliders-horizontal" size={15} /> Question settings
              </button>
              <button className="menu-item" title="Add languages to the course, and export, import or translate the text" onClick={() => { close(); useUiStore.getState().setTool('translate'); }}>
                <Lucide name="globe" size={15} /> Languages and translation
              </button>
            </>
          )}
        </ToolbarMenu>
        <ToolbarMenu name="file" label={<><Icon.file /> File</>} align="right" title="New, open, save and import">
          {(close) => (
            <>
              <div className="menu-head">Courses</div>
              <button
                className="menu-item"
                onClick={() => {
                  close();
                  resetFileHandle();
                  setProject(createProject());
                  courseOpened('a new course', 'Started');
                }}
              >
                <Icon.file /> New project
              </button>
              <button className="menu-item" title="Every course in this browser: open, rename, copy or delete" onClick={() => { close(); useUiStore.getState().setTool('courses'); }}>
                <Lucide name="layout-grid" size={15} /> My courses
              </button>
              <button
                className="menu-item"
                title="Six ready-made courses to open and take apart"
                onClick={() => { close(); useUiStore.getState().setWelcomeOpen(true); }}
              >
                <Icon.sparkles /> Sample courses
              </button>
              <button className="menu-item" title="Earlier versions of this course, to look at or go back to" onClick={() => { close(); useUiStore.getState().openHistory(); }}>
                <Lucide name="history" size={15} /> Version history
              </button>
              {previousCourse && (
                <button className="menu-item" title="The course that was open before this one. This one stays in My courses." onClick={() => { close(); void goBackToPreviousCourse(); }}>
                  <Lucide name="undo-2" size={15} /> <span className="menu-clip">Go back to {previousCourse}</span>
                </button>
              )}
              <div className="menu-head">Save</div>
              <button
                className="menu-item"
                title="Overwrites the current file; prompts only if there is no file yet"
                onClick={() => { void exportProjectJson(project); close(); }}
              >
                <Icon.save /> Save <kbd>Ctrl+S</kbd>
              </button>
              <button
                className="menu-item"
                title="Always prompts for a new file, which becomes the current file"
                onClick={() => { void exportProjectJsonAs(project); close(); }}
              >
                <Icon.save /> Save as...
              </button>
              {folderModeAvailable() && (
                <button
                  className="menu-item"
                  title="Pick a folder once; Save then writes <title>.midline.json there with no prompts at all"
                  onClick={async () => {
                    close();
                    if (await chooseProjectFolder()) void exportProjectJson(project);
                  }}
                >
                  <Icon.load /> Set project folder...
                </button>
              )}
              <div className="menu-head">Open or import</div>
              <button className="menu-item" onClick={() => { close(); void loadFromPicker(); }}>
                <Icon.load /> Open project (.json)
              </button>
              <button className="menu-item" onClick={() => { close(); storyRef.current?.click(); }}>
                <Lucide name="upload" size={15} /> Open Storyline (.story, .quiz)
              </button>
              <button className="menu-item" onClick={() => { close(); pptxRef.current?.click(); }}>
                <Icon.pptx /> Import PPTX
              </button>
              <button className="menu-item" title="Add question slides from an Excel workbook or a CSV file" onClick={() => { close(); questionsRef.current?.click(); }}>
                <Lucide name="file-text" size={15} /> Import questions (Excel, CSV)
              </button>
              <div className="menu-head">Take it elsewhere</div>
              <button className="menu-item" onClick={() => { close(); void saveStory(); }}>
                <Lucide name="package" size={15} /> Save as Storyline (.story)
              </button>
              <button className="menu-item" title="A Word document of every slide's text, answers, notes and triggers, for review" onClick={() => { close(); void saveStoryboard(); }}>
                <Lucide name="file-text" size={15} /> Word storyboard
              </button>
            </>
          )}
        </ToolbarMenu>
        <div className="toolbar-divider" />
        <ToolbarMenu name="preview" label={<><Icon.play /> Preview</>} align="right" title="Play from this slide (Ctrl+Enter)"
          main={{ menuName: 'Preview options', run: () => { useUiStore.getState().setPreviewPhone(false); setPreviewOpen(true, selection.slideId); } }}>
          {(close) => (
            <>
              <button className="menu-item" onClick={() => { useUiStore.getState().setPreviewPhone(false); setPreviewOpen(true); close(); }}>
                <Icon.play /> Preview from the start
              </button>
              <button className="menu-item" onClick={() => { useUiStore.getState().setPreviewPhone(true); setPreviewOpen(true, selection.slideId); close(); }}>
                <Lucide name="app-window" size={15} /> Phone: this slide
              </button>
            </>
          )}
        </ToolbarMenu>
        <button className="btn btn-accent" {...tut('publish')} onClick={() => setPublishOpen(true)} title="Package the course for SCORM / web">
          Publish
        </button>
        <input
          ref={questionsRef}
          type="file"
          accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-label="Questions file"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            const { parseQuestions, parseQuestionRows, questionSlides, xlsxRows } = await import('../publish/questionImport');
            let parsed: { questions: import('../publish/questionImport').ImportedQuestion[]; warnings: string[] };
            try {
              parsed = /\.xlsx$/i.test(file.name) ? parseQuestionRows(await xlsxRows(await file.arrayBuffer())) : parseQuestions(await file.text());
            } catch (err) {
              openFailure(file.name, 'workbook or CSV file', err);
              return;
            }
            const { questions, warnings } = parsed;
            if (questions.length) {
              const ps = useProjectStore.getState();
              const first = ps.project.slides[0];
              const { slides, variables } = questionSlides(questions, { width: first?.width ?? 1280, height: first?.height ?? 720 }, ps.project.slides.filter((x) => !x.master).length + 1);
              ps.mutate((p) => { p.slides.push(...slides); p.variables.push(...variables); });
              ps.select({ slideId: slides[0].id, layerId: slides[0].layers[0].id, blockId: null, blockIds: [] });
            }
            const msg = `Added ${questions.length} question ${questions.length === 1 ? 'slide' : 'slides'} from ${file.name}.`;
            if (warnings.length) notify(questions.length ? 'Questions added' : 'No questions added', msg, noteLines(warnings));
            else useUiStore.getState().setToast({ message: msg });
          }}
        />
        <input
          ref={storyRef}
          type="file"
          accept=".story,.quiz"
          aria-label="Storyline file"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) await onStory(file);
            e.target.value = '';
          }}
        />
        <input
          ref={pptxRef}
          type="file"
          accept=".pptx"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) await onPptx(file);
            e.target.value = '';
          }}
        />
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            await onProjectFile(file);
            e.target.value = '';
          }}
        />
      </div>
      {publishOpen && <PublishDialog onClose={() => setPublishOpen(false)} />}
    </header>
  );
}
