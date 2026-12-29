import { BrandMark } from './BrandMark';
import { Lucide } from './lucide';
import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../shared/useFocusTrap';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { createDemoProject, createProject } from '../schema/factory';
import { createSpacePizzaProject } from '../schema/demoSpacePizza';
import { resetFileHandle } from '../state/persistence';
import { TutorialList } from './tutorials/TutorialList';
import { tutorialById } from './tutorials/tutorials';

// First-run welcome: tutorials and ways to start, shown once (localStorage
// flag), reopenable any time from the toolbar Help menu. Also home to the
// creator links - this is a free tool, the coffee link keeps it alive.

export const WELCOME_SEEN_KEY = 'elearnforge.welcomed';

// Whether this browser had a course saved when the editor opened. Set at boot.
export const savedWork = { found: false };

export function Welcome() {
  const setOpen = useUiStore((s) => s.setWelcomeOpen);
  const setProject = useProjectStore((s) => s.setProject);

  // First visit: the editor holds only the sample course, so a blank course
  // replaces nothing of the author's and needs no question.
  const [firstVisit] = useState(() => { try { return !localStorage.getItem(WELCOME_SEEN_KEY); } catch { return false; } });
  const untouched = () => firstVisit && !savedWork.found && useProjectStore.getState().past.length === 0;
  const startBlank = () => {
    if (!untouched() && !confirm('Start a blank course? This replaces the current project.')) return;
    resetFileHandle();
    setProject(createProject());
    close();
  };

  // A lesson about building starts on an empty course when nobody has worked
  // on this one yet. Otherwise it runs in the course that is open.
  const startTutorial = (id: string) => {
    if (tutorialById(id)?.blank && untouched()) { resetFileHandle(); setProject(createProject()); }
    close();
  };

  const close = () => {
    try { localStorage.setItem(WELCOME_SEEN_KEY, '1'); } catch { /* ignore */ }
    setOpen(false);
  };
  const ref = useRef<HTMLDivElement>(null);
  // Shown on first load, when nothing had focus: on close, focus goes to the
  // open ribbon tab, the top of the editor.
  useFocusTrap(ref, true, () => document.querySelector<HTMLElement>('.ribbon-tab.active') ?? document.querySelector<HTMLElement>('.ribbon-tab'));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="welcome-backdrop" onClick={close}>
      <div className="welcome" ref={ref} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Welcome to Midline">
        <button className="cs-icon-btn welcome-close" onClick={close} aria-label="Close" title="Close"><Lucide name="x" size={18} /></button>
        <div className="welcome-head">
          <BrandMark />
          <h1>Welcome to Midline</h1>
          <p>Build interactive courses in your browser. Everything stays on your machine.</p>
          <p className="welcome-stage"><span className="brand-stage">Alpha</span> An early release. Expect rough edges, and save a copy of your project file as you go.</p>
        </div>
        <section className="welcome-tutorials" aria-labelledby="welcome-tutorials-title">
          <h2 id="welcome-tutorials-title">Learn by building something</h2>
          <p>Each tutorial runs in the editor while you work. You can stop halfway and find them again under Help.</p>
          <TutorialList onStart={startTutorial} />
        </section>
        <div className="welcome-actions">
          <button
            className="btn btn-ghost"
            title="Replaces the current project with the 6-slide sample course"
            onClick={() => {
              if (confirm('Load the demo course? This replaces the current project.')) {
                resetFileHandle();
                setProject(createDemoProject());
                close();
              }
            }}
          >
            Explore the demo course
          </button>
          <button
            className="btn btn-ghost"
            title="Replaces the current project with a 16-slide course about the solar system"
            onClick={() => {
              if (confirm('Load the Galactic Pizza demo? This replaces the current project.')) {
                resetFileHandle();
                setProject(createSpacePizzaProject());
                close();
              }
            }}
          >
            Try Galactic Pizza
          </button>
          <button className={`btn ${firstVisit ? 'btn-accent' : 'btn-ghost'}`} title="An empty slide, ready to build on" onClick={startBlank}>Start a blank course</button>
          {!firstVisit && <button className="btn btn-accent" onClick={close}>Back to my course</button>}
        </div>
        <div className="welcome-foot">
          <span>Made by Nathan Stoker.</span>
          <a href="https://www.youtube.com/@NathanStoker" target="_blank" rel="noopener noreferrer" title="Tutorials and updates on YouTube">
            <Lucide name="play" size={12} /> YouTube @NathanStoker
          </a>
          <a href="https://buymeacoffee.com/natestokerz" target="_blank" rel="noopener noreferrer" title="If Midline saved you money on authoring tools, keep it caffeinated">
            Buy me a coffee
          </a>
        </div>
      </div>
    </div>
  );
}
