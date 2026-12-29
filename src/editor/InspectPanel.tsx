import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { masterUseCount, realSlides } from '../engine/masters';
import { pickedSlides, selectedIds, useProjectStore, useSelectedBlock } from '../state/projectStore';
import { useUiStore, type CourseSettingsSection, type InspectScope } from '../state/uiStore';
import { BLOCKS } from '../blocks/registry';
import { runChecks } from '../publish/checks';
import { courseStats } from '../publish/courseReport';
import { BlockPanel } from './BlockPanel';
import { SlideProperties } from './SlideProperties';
import { ManySlidesProperties } from './ManySlidesProperties';
import { countText } from './manySlides';
import { SettingFilter, matchesSetting } from './Section';
import { Lucide } from './lucide';
import type { Block, Project } from '../schema/types';
import { defaultPlayerSettings } from '../schema/factory';

// The Inspect tab: one place for the selected object, the slide and the
// course, switched at the top (Xogogy's inspector). "Find a setting" filters
// the sections below it. Counts for the whole course sit at the foot.

const SCOPES: [InspectScope, string][] = [['object', 'Object'], ['slide', 'Slide'], ['course', 'Course']];

function layerNameOf(project: Project, slideId: string | null, blockId: string | null): string | null {
  const slide = project.slides.find((s) => s.id === slideId);
  if (!slide || !blockId) return null;
  const has = (blocks: Block[]): boolean => blocks.some((b) => b.id === blockId || (b.type === 'group' && has((b.props as { blocks: Block[] }).blocks)));
  return slide.layers.find((l) => has(l.blocks))?.name ?? null;
}

export function InspectPanel() {
  const scope = useUiStore((s) => s.inspectScope);
  const setScope = useUiStore((s) => s.setInspectScope);
  const selection = useProjectStore((s) => s.selection);
  const project = useProjectStore((s) => s.project);
  const updateBlock = useProjectStore((s) => s.updateBlock);
  const block = useSelectedBlock();
  const many = selectedIds(selection).length;
  const hasObject = many > 0;
  const [query, setQuery] = useState('');
  // Object without a selection falls back to the slide.
  const shown: InspectScope = scope === 'object' && !hasObject ? 'slide' : scope;
  const slide = project.slides.find((s) => s.id === selection.slideId);
  const deferred = useDeferredValue(project);
  const stats = useMemo(() => courseStats(deferred), [deferred]);

  const picked = pickedSlides({ project, selection });
  const manySlides = picked.length > 1;

  let heading = '';
  let sub = '';
  if (shown === 'object') {
    if (many >= 2) { heading = `${many} objects`; sub = 'Selected together'; }
    else if (block) {
      const label = BLOCKS[block.type]?.label ?? block.type;
      heading = block.name || label;
      const layer = layerNameOf(project, selection.slideId, block.id);
      sub = [label, layer && (/layer$/i.test(layer) ? layer : `${layer} layer`)].filter(Boolean).join(' · ');
    }
  } else if (shown === 'slide') {
    const at = project.slides.findIndex((s) => s.id === slide?.id);
    heading = manySlides ? countText(picked.length) : slide?.name || 'Slide';
    const total = realSlides(project).length;
    sub = manySlides ? 'A change here goes on all of them' : slide?.master ? `Slide master · used by ${masterUseCount(project, slide.id)} of ${total}` : `Slide ${at + 1} of ${total}${slide ? ` · ${slide.width} × ${slide.height}` : ''}`;
  } else {
    heading = project.title || 'Course';
    sub = 'Settings for the whole course';
  }

  return (
    <div className="inspect">
      <div className="insp-scope" role="group" aria-label="Inspect">
        {SCOPES.map(([id, label]) => (
          <button
            key={id} type="button"
            className={`insp-scope-btn${shown === id ? ' on' : ''}`}
            aria-pressed={shown === id}
            aria-label={`Inspect ${label.toLowerCase()}`}
            disabled={id === 'object' && !hasObject}
            title={id === 'object' && !hasObject ? 'Select something on the slide first' : undefined}
            onClick={() => setScope(id)}
          >{label}</button>
        ))}
      </div>
      <div className="insp-head">
        <div className="insp-head-text">
          <div className="insp-head-name" title={heading}>{heading}</div>
          {sub && <div className="insp-head-sub">{sub}</div>}
        </div>
        {shown === 'object' && block && many < 2 && (
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            style={block.locked ? { color: 'var(--danger)' } : undefined}
            aria-label={block.locked ? 'Unlock' : 'Lock'}
            title={block.locked ? 'Unlock (allow moving and editing on canvas)' : 'Lock (prevent canvas edits)'}
            onClick={() => updateBlock(block.id, (b) => { b.locked = b.locked ? undefined : true; })}
          >
            <Lucide name={block.locked ? 'lock' : 'lock-open'} size={15} />
          </button>
        )}
      </div>
      <div className="insp-find">
        <Lucide name="search" size={14} />
        <input
          type="search"
          className="insp-find-input"
          placeholder="Find a setting"
          aria-label="Find a setting"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
        />
      </div>
      <SettingFilter.Provider value={query}>
        <div className="insp-body">
          {shown === 'object' ? <BlockPanel /> : shown === 'slide' ? (manySlides ? <ManySlidesProperties slides={picked} /> : <SlideProperties />) : <CourseCards query={query} />}
        </div>
      </SettingFilter.Provider>
      <div className="insp-foot" aria-label="Course counts">
        <span>{stats.slides} {stats.slides === 1 ? 'slide' : 'slides'}</span>
        <span>{stats.objects} {stats.objects === 1 ? 'object' : 'objects'}</span>
        <span>{stats.triggers} {stats.triggers === 1 ? 'trigger' : 'triggers'}</span>
        <span>{stats.assets} media</span>
      </div>
    </div>
  );
}

// Keeps the switcher in step with the canvas: picking an object shows it,
// clearing the selection goes back to the slide.
export function useInspectFollowsSelection() {
  const blockId = useProjectStore((s) => s.selection.blockId);
  const count = useProjectStore((s) => selectedIds(s.selection).length);
  const setScope = useUiStore((s) => s.setInspectScope);
  useEffect(() => {
    const scope = useUiStore.getState().inspectScope;
    if (count > 0) setScope('object');
    else if (scope === 'object') setScope('slide');
  }, [blockId, count, setScope]);
}

type Card = { id: string; title: string; status: string; ok: boolean; keywords: string; open: () => void };

const COMPLETION: Record<string, string> = {
  allSlides: 'Complete when every slide is viewed',
  explicit: 'Complete from a trigger',
  passed: 'Complete on a pass',
  viewedAndPassed: 'Complete when viewed and passed'
};

function CourseCards({ query }: { query: string }) {
  const project = useProjectStore((s) => s.project);
  const ui = useUiStore.getState;
  const deferred = useDeferredValue(project);
  const issues = useMemo(() => runChecks(deferred, 'web').filter((c) => c.sev !== 'pass' && !c.compress).length, [deferred]);
  const settings = (s: CourseSettingsSection) => () => ui().setCourseSettings(s);
  const player = project.player ?? defaultPlayerSettings();
  const buttons = (['back', 'next', 'submit'] as const).filter((k) => player[k].show).map((k) => player[k].label);
  const banks = project.banks?.length ?? 0;
  const quizzes = project.quizzes?.length ?? 0;
  const timedQuizzes = (project.quizzes ?? []).filter((q) => (q.timeLimit ?? 0) > 0).length;
  const res = project.resources?.length ?? 0;
  const terms = project.glossary?.length ?? 0;
  const c = project.completion;

  const cards: Card[] = [
    {
      id: 'completion', title: 'Completion and reporting', ok: Boolean(c),
      status: c ? `${COMPLETION[c.mode] ?? c.mode}${c.mode === 'passed' || c.mode === 'viewedAndPassed' ? ` · pass mark ${c.passingScore ?? 80}%` : ''}` : 'Not set up: every slide viewed',
      keywords: 'scorm xapi cmi5 lms tracking score pass publish',
      open: () => window.dispatchEvent(new Event('midline:publish'))
    },
    {
      id: 'player', title: 'Player', ok: true,
      status: `${buttons.length ? buttons.join(', ') : 'No buttons'}${player.menu?.show ? ' · menu on' : ''}`,
      keywords: 'buttons next back submit menu chrome hover emphasis seekbar',
      open: settings('player')
    },
    {
      id: 'theme', title: 'Theme', ok: true,
      status: `Accent ${project.theme?.accent ?? 'default'}${project.theme?.palette?.length ? ` · ${project.theme.palette.length} theme colors` : ''}`,
      keywords: 'colour color accent palette fonts transition',
      open: settings('theme')
    },
    {
      id: 'audio', title: 'Background audio', ok: true,
      status: project.backgroundAudio?.tracks.length ? `${project.backgroundAudio.tracks.length} track${project.backgroundAudio.tracks.length === 1 ? '' : 's'}${project.backgroundAudio.off ? ' · off' : ''}` : 'None',
      keywords: 'music soundtrack playlist sound volume',
      open: settings('audio')
    },
    {
      id: 'banks', title: 'Question banks', ok: true,
      status: banks ? `${banks} bank${banks === 1 ? '' : 's'}` : 'None',
      keywords: 'quiz questions draw random',
      open: settings('banks')
    },
    {
      id: 'quizzes', title: 'Quizzes', ok: true,
      status: quizzes ? `${quizzes} quiz${quizzes === 1 ? '' : 'zes'}${timedQuizzes ? ` · ${timedQuizzes} timed` : ''}` : 'One score for the course',
      keywords: 'quiz several result score pass mark timer time limit pretest exam',
      open: settings('quizzes')
    },
    {
      id: 'resources', title: 'Resources and glossary', ok: true,
      status: `${res} resource${res === 1 ? '' : 's'} · ${terms} term${terms === 1 ? '' : 's'}`,
      keywords: 'handouts files links glossary terms',
      open: settings('resources')
    },
    {
      id: 'variables', title: 'Variables', ok: true,
      status: `${project.variables.length} variable${project.variables.length === 1 ? '' : 's'}`,
      keywords: 'variables values number text true false',
      open: () => ui().setRightTab('variables')
    },
    {
      id: 'report', title: 'Course report', ok: issues === 0,
      status: issues ? `${issues} thing${issues === 1 ? '' : 's'} to look at` : 'Nothing to fix',
      keywords: 'issues checks accessibility test autopilot problems',
      open: () => ui().setTool('report')
    }
  ];
  const visible = cards.filter((k) => matchesSetting(query, k.title, k.status, k.keywords));

  return (
    <div className="panel-scroll insp-cards">
      {visible.map((k) => (
        <button key={k.id} type="button" className="insp-card" data-card={k.id} onClick={k.open}>
          <span className="insp-card-title">{k.title}</span>
          <span className={`insp-card-status${k.ok ? '' : ' warn'}`}>
            <span className="insp-card-dot" aria-hidden="true" />{k.status}
          </span>
          <Lucide name="chevron-right" size={14} />
        </button>
      ))}
      {!visible.length && <p className="hint">No course setting matches "{query}".</p>}
    </div>
  );
}
