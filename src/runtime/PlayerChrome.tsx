import { fmt, playerLabels } from './playerLabels';
import type { NavOverride, Presenter, Project, PlayerSettings } from '../schema/types';
import type { Runtime } from '../engine/runtime';
import { useMemo, useState } from 'react';
import { slideMatches, slideSearchIndex } from './menuSearch';
import { groupByScene } from '../engine/scenes';
import { questionWantsSubmit } from '../engine/slideQuestion';

// Player chrome, split in two:
// - PlayerSideNav: the hamburger-toggled left drawer holding ONLY the
//   course menu (contents), out of the way until needed.
// - PlayerNavButtons: Back / Next / Submit, which live in the bottom bar
//   (settings.navPosition picks the left or right end of it).
// Applies to Preview and published players only - the editor is untouched.

// The presenter under the logo. With a bio or an email address the card
// opens to show them; the name is the control, so it needs no label of its
// own in any language.
function PresenterCard({ presenter }: { presenter: Presenter }) {
  const who = (
    <>
      {presenter.photo && <img className="player-presenter-photo" src={presenter.photo} alt="" />}
      <span className="player-presenter-who">
        <span className="player-presenter-name">{presenter.name}</span>
        {presenter.title?.trim() && <span className="player-presenter-title">{presenter.title}</span>}
      </span>
    </>
  );
  const bio = presenter.bio?.trim();
  const email = presenter.email?.trim();
  if (!bio && !email) return <div className="player-presenter"><div className="player-presenter-head">{who}</div></div>;
  return (
    <details className="player-presenter">
      <summary className="player-presenter-head">{who}</summary>
      <div className="player-presenter-more">
        {bio && bio.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}
        {email && <a href={`mailto:${email}`}>{email}</a>}
      </div>
    </details>
  );
}

export function PlayerSideNav({ runtime, project, slideIndex, settings, onNavigate }: {
  runtime: Runtime;
  project: Project;
  slideIndex: number;
  settings: PlayerSettings;
  onNavigate?: () => void;
}) {
  const [query, setQuery] = useState('');
  const L = playerLabels(settings);
  const index = useMemo(() => (settings.menu.search ? slideSearchIndex(project) : null), [project, settings.menu.search]);
  const slides = runtime.effectiveSlides().map((s, i) => ({ s, i })).filter(({ s }) => !s.menu?.hidden);
  const shown = index && query.trim() ? slides.filter(({ s }) => slideMatches(index, s.id, query)) : slides;
  // Scene headings only when the course has more than one scene.
  const groups = (project.scenes?.length ?? 0) > 1
    ? groupByScene(project, shown, ({ s }) => s.id)
    : [{ scene: null, items: shown }];
  return (
    <div className="player-sidenav-inner">
      {settings.logo && <img className="player-menu-logo" src={settings.logo} alt={settings.logoAlt ?? ''} />}
      {settings.presenter?.name.trim() && <PresenterCard presenter={settings.presenter} />}
      <div className="player-menu-head">
        <span>{L.contents}</span>
      </div>
      {index && (
        <div className="player-menu-search">
          <input
            type="search"
            className="player-menu-search-input"
            aria-label={L.searchCourse}
            placeholder={L.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query.trim() && <p className="player-menu-search-count" role="status">{shown.length === 0 ? L.noMatches : shown.length === 1 ? L.oneMatch : fmt(L.manyMatches, { n: shown.length })}</p>}
        </div>
      )}
      <div className="player-sidenav-list">
        {groups.map((g, gi) => {
          const items = g.items.map(({ s, i }) => (
            <button
              key={s.id}
              className={`player-menu-item ${i === slideIndex ? 'active' : ''}`}
              disabled={settings.menu.locked ? i > slideIndex && !runtime.slideVisited(s.id) : false}
              onClick={() => { runtime.enterSlide(s.id); onNavigate?.(); }}
            >
              {settings.menu.numbers !== false && <span className="player-menu-num">{i + 1}</span>}
              <span className="player-menu-label">{s.menu?.title?.trim() || s.name}</span>
            </button>
          ));
          if (!g.scene) return <div key={`g${gi}`}>{items}</div>;
          const headId = `player-scene-${gi}`;
          return (
            <div key={`g${gi}`} role="group" aria-labelledby={headId} className="player-menu-scene-group">
              <div id={headId} className="player-menu-scene">{g.scene.name}</div>
              {items}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PlayerNavButtons({ runtime, project, slideIndex, settings, onFinish }: {
  onFinish?: () => void;
  runtime: Runtime;
  project: Project;
  slideIndex: number;
  settings: PlayerSettings;
}) {
  const L = playerLabels(settings);
  const go = (dir: 1 | -1) => {
    if (runtime.pressNav(dir)) return;
    const next = runtime.neighborSlideId(runtime.currentSlide().id, dir);
    if (next) runtime.enterSlide(next);
  };
  // Merge the global button setting with this slide's optional override.
  // 'hide' drops the button here, 'show' forces it visible, 'disable' shows it
  // greyed out. Absent = inherit the course-wide PlayerSettings.
  const nav = runtime.currentSlide().nav;
  const shown = (which: 'next' | 'back' | 'submit') => {
    const o = nav?.[which];
    if (o === 'hide') return false;
    // A trigger set the button to Hidden (Storyline's state).
    if (runtime.isPlayerButtonHidden(which)) return false;
    if (o === 'show' || o === 'disable') return true;
    // A freeform question needs Submit even when the course hides it.
    if (which === 'submit' && questionWantsSubmit(runtime.currentSlide())) return true;
    return settings[which].show;
  };
  const forcedOff = (which: 'next' | 'back' | 'submit'): boolean => nav?.[which] === 'disable';
  // A finished freeform question has nothing left to submit (unless the
  // slide's own Submit triggers still have work to do).
  const here = runtime.currentSlide();
  const questionDone = questionWantsSubmit(here) && runtime.questionLocked() && !here.triggers.some((t) => t.event === 'onSubmit' && t.enabled !== false);
  const hasNext = runtime.neighborSlideId(runtime.currentSlide().id, 1) !== null;
  const nextLocked = shown('next') && hasNext && (forcedOff('next') || !runtime.isPlayerButtonEnabled('next'));
  return (
    <div className="player-navbar-buttons">
      {nextLocked && <span className="player-nav-reason" id="player-next-reason">{L.nextLocked}</span>}
      {shown('submit') && (
        <button
          className="player-chrome-btn accent"
          disabled={forcedOff('submit') || !runtime.isPlayerButtonEnabled('submit') || questionDone}
          onClick={() => runtime.submit()}
        >
          {settings.submit.label}
        </button>
      )}
      {shown('back') && (
        <button
          className="player-chrome-btn"
          data-nav="back"
          disabled={forcedOff('back') || (slideIndex === 0 && !runtime.hasNavTrigger(-1)) || !runtime.isPlayerButtonEnabled('back')}
          onClick={() => go(-1)}
        >
          {settings.back.label}
        </button>
      )}
      {shown('next') && onFinish && runtime.neighborSlideId(runtime.currentSlide().id, 1) === null && !runtime.hasNavTrigger(1) && !forcedOff('next') && runtime.isPlayerButtonEnabled('next') ? (
        // The last slide: Next has nowhere to go, so it ends the course.
        <button className="player-chrome-btn accent" onClick={onFinish}>{L.finish}</button>
      ) : shown('next') && (
        <button
          className="player-chrome-btn accent"
          disabled={forcedOff('next') || (runtime.neighborSlideId(runtime.currentSlide().id, 1) === null && !runtime.hasNavTrigger(1)) || !runtime.isPlayerButtonEnabled('next')}
          data-nav="next"
          aria-describedby={nextLocked ? 'player-next-reason' : undefined}
          onClick={() => go(1)}
        >
          {settings.next.label}
        </button>
      )}
    </div>
  );
}

// A NavOverride select used by the Slide ribbon. Exported here so the label
// wording (Default / Show / Disable / Hide) stays in one place.
export const NAV_OVERRIDE_OPTIONS: { value: '' | NavOverride; label: string }[] = [
  { value: '', label: 'Course default' },
  { value: 'show', label: 'Show' },
  { value: 'disable', label: 'Disable (grayed out)' },
  { value: 'hide', label: 'Hide' }
];
