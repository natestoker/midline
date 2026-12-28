import { BrandMark } from './BrandMark';
import { Lucide } from './lucide';
import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../shared/useFocusTrap';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { createDemoProject, createProject } from '../schema/factory';
import { createSpacePizzaProject } from '../schema/demoSpacePizza';
import { resetFileHandle } from '../state/persistence';

// First-run welcome: a 60-second orientation shown once (localStorage flag),
// reopenable any time from the toolbar Help button. Also home to the
// creator links - this is a free tool, the coffee link keeps it alive.

export const WELCOME_SEEN_KEY = 'elearnforge.welcomed';

// Whether this browser had a course saved when the editor opened. Set at boot.
export const savedWork = { found: false };

const STEPS = [
  {
    icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
    title: 'Insert blocks',
    body: 'Text, media, quizzes, drag and drop, scenarios and more on the Insert tab.'
  },
  {
    icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M4 15c3-6 6 1 9-2 2-2 1-5-1-4-1 .6-1 3 .5 4.5 1.4 1.4 4 1.8 6.5.5" /></svg>,
    title: 'Animate on the timeline',
    body: 'Entrances, exits and motion paths, set on the Animate tab.'
  },
  {
    icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M13 3L5 13.5h5.5L11 21l8-10.5h-5.5z" /></svg>,
    title: 'Wire triggers & variables',
    body: 'When a learner clicks, do something: jump, show a layer, set a score.'
  },
  {
    icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M8 5.5v13l10.5-6.5z" /></svg>,
    title: 'Preview & publish',
    body: 'Test in the real player, then publish SCORM, xAPI or a web file.'
  }
];

export function Welcome() {
  const setOpen = useUiStore((s) => s.setWelcomeOpen);
  const setProject = useProjectStore((s) => s.setProject);

  // First visit: the editor holds only the sample course, so a blank course
  // replaces nothing of the author's and needs no question.
  const [firstVisit] = useState(() => { try { return !localStorage.getItem(WELCOME_SEEN_KEY); } catch { return false; } });
  const startBlank = () => {
    const untouched = firstVisit && !savedWork.found && useProjectStore.getState().past.length === 0;
    if (!untouched && !confirm('Start a blank course? This replaces the current project.')) return;
    resetFileHandle();
    setProject(createProject());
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
        <div className="welcome-steps">
          {STEPS.map((s, i) => (
            <div key={s.title} className={`welcome-step${i === 0 ? ' lead' : ''}`}>
              <span className="welcome-step-num">{i + 1}</span>
              {i === 0 && <span className="welcome-step-tag">Start here</span>}
              <b>{s.title}</b>
              <p>{s.body}</p>
            </div>
          ))}
        </div>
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
