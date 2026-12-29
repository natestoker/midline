import { BackgroundMusic } from './backgroundMusic';
import { waitsForSound } from '../blocks/video/playback';
import { buttonStateStyles } from '../schema/buttonLooks';
import { focusSorted } from '../shared/focusOrder';
import { gainOf, trimOf } from '../blocks/video/edit';
import { resolveMasters } from '../engine/masters';
import { authoredSlideId, authoredTriggerId, expandDraws } from '../engine/redraws';
import { MORPH_EASE, moveFrames, planLayerMorph, planMorph, type MorphPlan } from '../engine/morph';
import { LAYER_SECONDS, transitionPace } from '../shared/transitions';
import { printHtml, questionLabel, resultsPrintHtml } from './printResults';
import { contrast, deriveAccent, parseHex } from '../shared/accent';
import { liveModels } from '../blocks/model3d/shared';
import { Scaled } from '../shared/Scaled';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { inLanguage, languageName, ownName, sourceCode } from '../engine/languages';
import type { Random } from '../engine/shuffleAnswers';
import { isCompact } from '../tracking/adapter';
import { askedLanguage, firstLanguage, rememberLanguage, seededRandom } from './startLanguage';
import { textPropsOf } from '../shared/shapeText';
import type { Project, Slide } from '../schema/types';
import { swipeDirection } from './swipe';
import { Runtime, SLIDE_AREA_ID } from '../engine/runtime';
import { createForge, runAuthorJs, runConsoleInput, setJsLogSink, type JsLogEntry } from '../engine/forge';
import { createSlApi } from './slApi';
import { readyForStoryScripts, screenRect } from './storyDom';
import { scriptsOn, StoryPage } from '../shared/storyPage';
import { JsConsole } from './JsConsole';
import { WhyPanel } from './WhyPanel';
import { useFocusTrap } from '../shared/useFocusTrap';
import { Lightbox } from './Lightbox';
import { BlockFx } from './BlockFx';
import { BLOCKS } from '../blocks/registry';
import { blockStateAt, styleFor, timelineDuration } from '../engine/timeline';
import { ownTiming, paragraphStarts } from '../shared/paragraphs';
import { motionEnd, motionOffsetAt, motionRunTime } from '../engine/motionPath';
import { objectInk, slideBackgroundStyle } from '../shared/background';
import { TimelineClock, playbackPrefs } from './TimelineClock';
import { TimedMedia } from './TimedMedia';
import { PlayerNavButtons, PlayerSideNav } from './PlayerChrome';
import { accessibilityFor, takesKeyboard } from './accessibility';
import { comboOf } from '../shared/keyCombo';
import { NO_ZOOM, cameraAt } from '../engine/zoomRegion';
import { isBackdrop, isDecorative, isPlainNextButton, phoneLayoutFor, reflowFontScale, reflowOrder, reflowPanel } from './phoneLayout';
import { blockAccessibleName, blockDisplayName } from '../shared/blockName';
import { motionReduced, runEmphasis, setReducedMotion } from '../blocks/emphasis';
import type { Emphasis } from '../blocks/emphasis';
import { gsap } from 'gsap';
import type { StateStyle } from '../schema/types';
import { defaultPlayerSettings } from '../schema/factory';
import { ensureFont, ensureEmbeddedFonts, fontStack, themeFontVars } from '../shared/fonts';
import { resolveThemeRefs } from '../shared/theme';
import { shadowStyle } from '../shared/shadow';
import { audioTranscripts, captionCss, cueAt, cueTime, parseVtt } from './captions';
import { fmt, noticeText, playerLabels, type Labels, isRtlPlayer } from './playerLabels';
import { ReviewPanel, ReviewPins, useReview } from './ReviewPanel';

// Standalone runtime module (per brief): takes Project JSON plus a variable
// store, renders current slide/layer/block state, wires triggers, re-renders
// on state change. No SCORM wrapper in v1; this is where it bolts on later.

import type { TrackingAdapter } from '../tracking/adapter';


// Learner accessibility choices, remembered per browser.
// textSize scales the words in text and question blocks (1 = as authored);
// textSpacing applies WCAG 1.4.12's spacing (Storyline's Accessible Text).
interface A11yPrefs { backgroundAudio: boolean; keyShortcuts: boolean; reduceMotion: boolean; bigCaptions: boolean; textSize: number; textSpacing: boolean }
export const TEXT_SIZES = [1, 1.25, 1.5, 2];
const A11Y_KEY = 'midline.a11y';
const A11Y_DEFAULTS: A11yPrefs = { backgroundAudio: true, keyShortcuts: true, reduceMotion: false, bigCaptions: false, textSize: 1, textSpacing: false };
function systemReducedMotion(): boolean {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}
function loadA11yPrefs(): A11yPrefs {
  const base = { ...A11Y_DEFAULTS, reduceMotion: systemReducedMotion() };
  try {
    const saved = JSON.parse(localStorage.getItem(A11Y_KEY) ?? 'null');
    const out = saved && typeof saved === 'object' ? { ...base, ...saved } : base;
    if (!TEXT_SIZES.includes(out.textSize)) out.textSize = 1;
    return out;
  } catch { return base; }
}

function tellVideo(msg: { done?: boolean; slide?: number; of?: number; name?: string }) {
  try { window.parent?.postMessage({ source: 'midline-video', ...msg }, '*'); } catch { /* no page around it */ }
}

interface PlayerProps {
  project: Project;
  adapter?: TrackingAdapter;
  startSlideId?: string;
  debug?: boolean; // Preview only: show the live variable/state inspector and the Why? panel.
  review?: boolean; // the review copy: a comments panel beside the slide
  video?: boolean; // Publish to video: no player frame; tells the page around it where it is
  onOpenTrigger?: (slideId: string, triggerId: string) => void; // Why? panel: jump to a trigger in the editor
  language?: string | null; // Preview only: the language to open in; null = the original
}

type Resume = Parameters<Runtime['restoreState']>[0];

// What the player needs to offer the course's other languages.
interface LanguageMenu {
  options: { code: string | null; name: string }[]; // null = the original
  code: string | null;
  // Tracking knows the course by one title, whatever the language.
  title: string;
  // The place to pick up from after a change of language. `offer`: it is
  // saved progress the learner has not answered the resume question about.
  carry?: { resume: Resume; offer: boolean; focus: boolean };
  // An address with ?lang= in it wins over the language saved with progress.
  pinned: boolean;
  random: () => Random;
  onChange: (code: string | null, carry: NonNullable<LanguageMenu['carry']>) => void;
}

// A course in several languages plays as one course at a time: changing
// language starts the player again with the other one, in the same place.
export function Player({ language, ...props }: PlayerProps) {
  const { project, debug, video } = props;
  const languages = video ? undefined : project.languages;
  const [state, setState] = useState<{ code: string | null; carry?: LanguageMenu['carry'] }>(() => ({
    code: debug ? language ?? null : firstLanguage(project)
  }));
  // The same shuffle in every language, so answers keep their places.
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 32));
  const [pinned] = useState(() => !debug && askedLanguage(project) !== undefined);
  // Background audio plays on through a change of language.
  const [music] = useState(() => new BackgroundMusic());
  useEffect(() => { music.load(project.backgroundAudio); }, [music, project.backgroundAudio]);
  useEffect(() => () => music.end(), [music]);
  const code = languages?.some((l) => l.code === state.code) ? state.code : null;
  const course = useMemo(() => inLanguage(project, code), [project, code]);
  if (!languages?.length) return <CoursePlayer {...props} project={course} music={music} />;
  const menu: LanguageMenu = {
    options: [{ code: null, name: ownName(languageName(sourceCode(project))) }, ...languages.map((l) => ({ code: l.code, name: ownName(l.name) }))],
    code, title: project.title, carry: state.carry, pinned,
    random: () => seededRandom(seed),
    onChange: (next, carry) => {
      if (!debug) rememberLanguage(project, next);
      setState({ code: next, carry });
    }
  };
  return <CoursePlayer key={code ?? ''} {...props} project={course} menu={menu} music={music} />;
}

function CoursePlayer({ project: authored, adapter, startSlideId: startAt, debug, review: reviewOn, video: videoMode, onOpenTrigger, menu, music }: Omit<PlayerProps, 'language'> & { menu?: LanguageMenu; music: BackgroundMusic }) {
  // Slide masters are folded into the slides that use them before anything
  // plays, so a published file carries each master's artwork once.
  // Theme color references become hex here too, so everything the player
  // draws (and so the published course) shows the theme's current colors.
  const project = useMemo(() => resolveThemeRefs(expandDraws(resolveMasters(authored)), authored.theme), [authored]);
  const review = useReview(authored, !!reviewOn);
  // Preview opened on a master starts on the first slide that uses it.
  const startSlideId = authored.slides.find((s) => s.id === startAt)?.master
    ? authored.slides.find((s) => !s.master && s.masterId === startAt)?.id
    : startAt;
  // One Preview panel at a time: Live values or Why?.
  const [debugPanel, setDebugPanel] = useState<null | 'values' | 'why' | 'console'>(null);
  // Preview's JavaScript console collects from the start, so output from a
  // slide's load triggers is there when the author opens it.
  const [jsLog, setJsLog] = useState<JsLogEntry[]>([]);
  useEffect(() => {
    if (!debug) return;
    setJsLogSink((e) => setJsLog((l) => [...l.slice(-199), e]));
    return () => setJsLogSink(null);
  }, [debug]);
  const jsErrors = jsLog.filter((e) => e.kind === 'error').length;
  // Saved progress waiting on the learner's answer ("Resume" setting = ask).
  const [pendingResume, setPendingResume] = useState<Parameters<Runtime['restoreState']>[0] | null>(null);
  // While the learner hasn't answered the resume prompt, saving writes the
  // stored progress back unchanged, so leaving early never wipes it.
  const heldResumeRef = useRef<Parameters<Runtime['restoreState']>[0] | null>(null);
  heldResumeRef.current = pendingResume;
  const resumeToSave = (): Resume => {
    const r = heldResumeRef.current ?? runtime.exportResume();
    return menu && isCompact(r) ? { ...r, lg: menu.code ?? '' } : r;
  };
  const changeLanguage = (code: string | null) => {
    const r = resumeToSave();
    menu?.onChange(code, { resume: isCompact(r) ? { ...r, lg: code ?? '' } : r, offer: !!heldResumeRef.current, focus: true });
  };
  const showInspector = debugPanel === 'values';
  const runtime = useMemo(() => {
    const rt = new Runtime(project, menu?.random());
    if (debug) rt.enableWhy();
    if (menu?.carry && !menu.carry.offer) rt.restoreState(menu.carry.resume);
    else if (startSlideId && project.slides.some((s) => s.id === startSlideId)) {
      rt.enterSlide(startSlideId);
    }
    return rt;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  // Make the course's fonts available: Google families and any typefaces
  // embedded from an imported PowerPoint.
  useEffect(() => {
    (project.fonts ?? []).forEach((f) => ensureFont(f));
    if (project.player?.font) ensureFont(project.player.font);
    ensureEmbeddedFonts(project.embeddedFonts);
  }, [project.fonts, project.embeddedFonts, project.player?.font]);

  // Tracking wiring lives here, once, regardless of publish target.
  useEffect(() => {
    if (!adapter) return;
    // Order matters: initialize first (it writes baseline status like
    // 'incomplete'), then subscribe (flushes buffered construction events,
    // which may include 'completed'), then restore position.
    // After a change of language the session is already open.
    const carry = menu?.carry;
    const resume = carry ? (carry.offer ? carry.resume : null) : adapter.initialize(menu?.title ?? project.title);
    const off = runtime.onTrack((e) => adapter.handle(e));
    // Course settings > Player > Resume: pick up (default), ask, or start over.
    const resumeMode = project.player?.resume ?? 'always';
    const offer = (r: NonNullable<typeof resume>) => {
      if (resumeMode === 'never') return;
      // Left off in another language: open that one.
      const was = isCompact(r) ? r.lg : undefined;
      if (menu && !carry && !menu.pinned && was !== undefined && was !== (menu.code ?? '') && menu.options.some((o) => (o.code ?? '') === was)) {
        menu.onChange(was || null, { resume: r, offer: resumeMode === 'prompt', focus: false });
        return;
      }
      if (resumeMode === 'prompt') { heldResumeRef.current = r; setPendingResume(r); }
      else runtime.restoreState(r);
    };
    if (resume) offer(resume);
    // Hosts that deliver resume data asynchronously (xAPI State API): apply it
    // only if nothing local was restored and the learner hasn't started yet.
    let alive = true;
    if (!resume && adapter.loadResume) {
      adapter.loadResume().then((remote) => {
        if (alive && remote && runtime.viewedCount() <= 1) offer(remote);
      });
    }
    const save = () => adapter.saveResume(resumeToSave());
    const onVis = () => { if (document.visibilityState === 'hidden') save(); };
    const onHide = () => { save(); adapter.terminate(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      alive = false;
      off();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runtime, adapter]);
  useSyncExternalStore(runtime.subscribe, runtime.getVersion, runtime.getVersion);

  const slide = runtime.currentSlide();
  const containerRef = useRef<HTMLDivElement>(null);
  const stageAreaRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const sizeCapRef = useRef(2);
  sizeCapRef.current = videoMode ? 8 : project.player?.size === 'optimal' ? 1 : 2;
  // A phone held upright: narrow and taller than wide. Measured on the player
  // itself, not the window, so the editor's phone preview behaves the same.
  const [narrow, setNarrow] = useState(false);
  // A phone on its side: short and wide. The controls move to a side rail so
  // the slide gets the full height.
  const [rail, setRail] = useState(false);
  const [fitHintOff, setFitHintOff] = useState(() => { try { return sessionStorage.getItem('elearnforge.fitHint') === '1'; } catch { return false; } });

  useEffect(() => {
    const el = stageAreaRef.current;
    if (!el) return;
    const measure = () => {
      // A video is the slide and nothing else: no margin around it.
      const pad = videoMode ? 0 : window.innerWidth < 640 ? 8 : 32;
      // The area's own padding (room kept for the menu button and the
      // Resources / Glossary tabs) is not space the slide can use.
      const cs = getComputedStyle(el);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const s = Math.min(
        (el.clientWidth - padX - pad) / slide.width,
        (el.clientHeight - padY - pad) / slide.height
      );
      // "Optimal size" never enlarges the slide past its authored size.
      setScale(Math.max(0.1, Math.min(s, sizeCapRef.current)));
      const box = containerRef.current;
      if (box) {
        setNarrow(!videoMode && box.clientWidth < 600 && box.clientHeight > box.clientWidth);
        setRail(box.clientHeight < 480 && box.clientWidth > box.clientHeight && box.clientWidth < 1000);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [slide.width, slide.height]);

  // Position and total in the order this learner steps through (question
  // banks drawn, lightbox slides left out).
  const slideIndex = Math.max(0, runtime.slidePosition(slide.id));
  const slideTotal = runtime.effectiveSlides().length;

  // Exit course action: save progress, tell the host the session is over,
  // then close the window. Browsers only allow close() on windows a script
  // opened (an LMS pop-up usually is), so the course also swaps to an end
  // screen that works either way.
  const [exited, setExited] = useState(false);
  const [finished, setFinished] = useState(false);
  // Timed quizzes: check the clocks a few times a second and redraw the
  // readout once a second.
  const timed = runtime.hasTimedQuiz();
  const [, setClockBeat] = useState(0);
  useEffect(() => {
    if (!timed) return;
    // Redraw only when the second shown changes.
    const id = window.setInterval(() => {
      runtime.tickQuizTimers();
      const t = runtime.quizTimer();
      setClockBeat(t ? Math.ceil(t.leftMs / 1000) : -1);
    }, 250);
    return () => window.clearInterval(id);
  }, [runtime, timed]);

  // Screen readers: when the slide changes, move focus to a hidden heading
  // naming the new slide so it is announced and keyboard users start at the
  // top of it. Not on first load, so the course doesn't grab focus on open.
  const slideHeadingRef = useRef<HTMLElement>(null);
  const firstSlideRef = useRef(true);
  const L = useMemo(() => playerLabels(project.player), [project.player]);
  const [announcedSlide, setAnnouncedSlide] = useState('');
  useEffect(() => {
    if (firstSlideRef.current) { firstSlideRef.current = false; return; }
    slideHeadingRef.current?.focus({ preventScroll: true });
    setAnnouncedSlide(fmt(L.slideOf, { name: slide.name, n: slideIndex + 1, total: slideTotal }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.id]);
  const exitCourse = () => {
    try {
      adapter?.saveResume(resumeToSave());
      adapter?.terminate();
    } catch (err) {
      console.warn('Midline exit failed to reach the host', err);
    }
    setExited(true);
    if (adapter?.leave?.()) return;
    try { window.close(); } catch { /* not allowed; the end screen covers it */ }
  };

  // Keyboard triggers. Ignored while the learner is typing and on key repeat.
  // With Ctrl or Alt held only a trigger on that very combination runs, so
  // browser shortcuts keep working; Cmd is always the browser's. When a trigger takes the
  // key, the browser's own action (scrolling on Space and arrows) is skipped.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      // The learner turned keyboard shortcuts off (WCAG 2.1.4).
      if (a11yMenuRef.current && !a11yRef.current.keyShortcuts) return;
      if (runtime.keyPress(e.ctrlKey || e.altKey ? '' : e.key, comboOf(e))) e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [runtime]);

  // Timeline clock: one per slide visit. Narration audio drives the time
  // when present; otherwise requestAnimationFrame does. t flows down into
  // the stateless per-block state math, so scrubbing is always safe.
  const allBlocks = slide.layers.flatMap((l) => l.blocks);
  const configuredDuration = timelineDuration(slide.timeline, allBlocks);
  const hasTimeline = configuredDuration > 0;
  // Narration metadata overrides the configured duration once it loads.
  const [audioDuration, setAudioDuration] = useState<number | null>(null);
  const duration = audioDuration ?? configuredDuration;
  const [t, setT] = useState(0);
  const scripts = useMemo(() => scriptsOn(slide).join('\n'), [slide]);
  const readsSeekbar = scripts.includes('progressBar');
  const drawsOnPage = scripts.includes('.slide-content');
  const asStoryline = scripts.includes('data-model-id');
  const timedMediaRef = useRef<TimedMedia>(new TimedMedia());
  const clockRef = useRef<TimelineClock | null>(null);
  const pulseRef = useRef<Map<string, () => void>>(new Map());
  const motionTweenRef = useRef<Map<string, gsap.core.Tween>>(new Map());
  // Slide-clock time each non-base layer was revealed at (its clock's zero).
  const layerRevealRef = useRef<Map<string, number>>(new Map());
  // Where each "resume when revisited" layer's own timeline stood when it
  // last closed, for this visit to the slide.
  const layerSavedTRef = useRef<Map<string, number>>(new Map());
  // Own-timeline layers: a second clock drives the ACTIVE layer (topmost
  // visible layer with layer.timeline). While it runs, the chrome seekbar and
  // play button control it, and its media sync against it.
  const layerClockRef = useRef<TimelineClock | null>(null);
  const layerMediaRef = useRef<TimedMedia>(new TimedMedia());
  const pausedBaseRef = useRef(false);
  const [layerT, setLayerT] = useState(0);
  const [layerPlaying, setLayerPlaying] = useState(false);
  const [layerDuration, setLayerDuration] = useState(0);
  // Find a block anywhere in the course by id (motion lookup for playMotion).
  const findBlockOnSlide = (id: string) => {
    const walk = (blocks: typeof project.slides[number]['layers'][number]['blocks']): (typeof blocks)[number] | undefined => {
      for (const b of blocks) {
        if (b.id === id) return b;
        const kids = (b as { children?: typeof blocks }).children;
        if (kids) { const f = walk(kids); if (f) return f; }
      }
      return undefined;
    };
    for (const s of project.slides) for (const l of s.layers) { const f = walk(l.blocks); if (f) return f; }
    return undefined;
  };

  // Handle trigger actions that touch live player objects: audio playback,
  // the timeline clock, and one-shot emphasis pulses.
  useEffect(() => {
    return runtime.onEffect((action) => {
      if (action.type === 'playAudio' || action.type === 'pauseAudio' || action.type === 'stopMedia') {
        // Audio and video blocks alike (the action names predate video).
        const el = document.querySelector(`[data-block-id="${action.blockId}"] :is(audio, video)`) as HTMLMediaElement | null;
        if (el) {
          if (action.type === 'playAudio') el.play().catch(() => {});
          else { el.pause(); if (action.type === 'stopMedia') el.currentTime = trimOf(el).start; }
        }
      } else if (action.type === 'setFocus') {
        // Focus the block's own control when it has one (a text field, a
        // button), otherwise the block itself, so a screen reader reads it.
        const wrap = document.querySelector(`[data-block-id="${action.blockId}"]`) as HTMLElement | null;
        if (wrap) {
          const inner = wrap.querySelector<HTMLElement>('input, textarea, select, button, a[href], video[controls], audio[controls], [tabindex]:not([tabindex="-1"])');
          const target = inner ?? wrap;
          if (!inner && !wrap.hasAttribute('tabindex')) wrap.setAttribute('tabindex', '-1');
          // After React has applied this event's changes (a block just shown).
          window.setTimeout(() => target.focus(), 0);
        }
      } else if (action.type === 'backgroundAudio') {
        music.act(action.op);
      } else if (action.type === 'pauseTimeline') {
        clockRef.current?.pause();
      } else if (action.type === 'resumeTimeline') {
        clockRef.current?.play();
      } else if (action.type === 'seekTimeline') {
        clockRef.current?.seek(action.seconds);
      } else if (action.type === 'executeJs') {
        readyForStoryScripts(stageAnimRef.current, [action.code, ...scriptsOn(runtime.currentSlide())]);
        runAuthorJs(action.code, createForge(runtime), gsap, createSlApi({ runtime, stage: () => stageAnimRef.current, sourceBlockId: action.sourceBlockId }));
      } else if (action.type === 'exitCourse') {
        exitCourse();
      } else if (action.type === 'printSlide') {
        window.print();
      } else if (action.type === 'printResults') {
        printHtml(resultsPrintHtml(project, runtime.scoreOf(action.quizId), runtime.questionResults(action.quizId), new Date(), runtime.quizById(action.quizId)));
      } else if (action.type === 'restartTimeline') {
        clockRef.current?.seek(0);
        clockRef.current?.play();
        runtime.timelineStarted();
      } else if (action.type === 'model3d') {
        const m = liveModels.get(action.blockId);
        if (m) {
          switch (action.op) {
            case 'goToView': m.goToView(action.viewId); break;
            case 'rotate': m.rotate(action.degrees ?? 90); break;
            case 'playAnimation': m.play(action.clip); break;
            case 'pauseAnimation': m.pause(); break;
            case 'autoRotateOn': m.autoRotate(true); break;
            case 'autoRotateOff': m.autoRotate(false); break;
            case 'reset': m.reset(); break;
          }
        }
      } else if (action.type === 'pulseBlock') {
        const el = document.querySelector(`[data-block-id="${action.blockId}"] .block-fx`) as HTMLElement | null;
        if (el) {
          pulseRef.current.get(action.blockId)?.();
          const stop = runEmphasis(el, action.emphasis);
          pulseRef.current.set(action.blockId, stop);
          // Auto-stop a one-shot pulse after a moment.
          window.setTimeout(() => { stop(); pulseRef.current.delete(action.blockId); }, 1600);
        }
      } else if (action.type === 'playMotion') {
        // Send the block travelling along its path now. Only meaningful for a
        // trigger-driven motion (auto motion already moves on the clock). We
        // tween the FX layer so it composes with the wrapper's timeline state,
        // linearly, letting motionOffsetAt apply the path's own easing.
        const blk = findBlockOnSlide(action.blockId);
        const el = document.querySelector(`[data-block-id="${action.blockId}"] .block-fx`) as HTMLElement | null;
        if (blk?.motion && el) {
          const m = blk.motion;
          const easeFn = gsap.parseEase(m.ease) ?? ((n: number) => n);
          const prev = motionTweenRef.current.get(action.blockId);
          prev?.progress(1).kill();
          // Relative start point: this run starts where the last one left
          // the object, so each play moves it further.
          const base = m.relativeStart
            ? { x: Number(gsap.getProperty(el, 'x')) || 0, y: Number(gsap.getProperty(el, 'y')) || 0, r: Number(gsap.getProperty(el, 'rotation')) || 0 }
            : { x: 0, y: 0, r: 0 };
          const place = (o: { x: number; y: number; angle: number }) => gsap.set(el, { x: base.x + o.x, y: base.y + o.y, rotation: base.r + o.angle });
          if (motionReduced()) {
            // Reduce motion: no travel, the object lands where the path ends.
            place(motionEnd(m));
            return;
          }
          const run = motionRunTime(m);
          const proxy = { p: 0 };
          const tw = gsap.to(proxy, {
            p: 1, duration: Math.max(0.05, run), ease: 'none',
            repeat: m.loop ? -1 : 0,
            onUpdate: () => place(motionOffsetAt({ ...m, loop: false }, m.start + proxy.p * run, easeFn))
          });
          motionTweenRef.current.set(action.blockId, tw);
        }
      }
    });
  }, [runtime]);
  const prevTRef = useRef(0);
  const stageAnimRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = () => setIsFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  // "Media completes" and "loses focus" triggers. Media 'ended' doesn't
  // bubble, so it is caught on the way down (capture) at the stage.
  useEffect(() => {
    const stage = stageAnimRef.current;
    if (!stage) return;
    const idOf = (e: Event) => (e.target as HTMLElement | null)?.closest?.('[data-block-id]')?.getAttribute('data-block-id');
    const onEnded = (e: Event) => { const id = idOf(e); if (id) runtime.mediaEnded(id); };
    const onFocusOut = (e: FocusEvent) => {
      const id = idOf(e);
      if (!id) return;
      // Focus moving inside the same block (between two of its fields) isn't leaving it.
      const to = (e.relatedTarget as HTMLElement | null)?.closest?.('[data-block-id]')?.getAttribute('data-block-id');
      if (to !== id) runtime.blockLostFocus(id);
    };
    // "Clicks outside": every block the click landed in, caught on the way
    // down so it runs before the click's own triggers.
    const onClickAny = (e: MouseEvent) => {
      const ids: string[] = [];
      for (let el = (e.target as HTMLElement | null)?.closest?.('[data-block-id]') as HTMLElement | null; el; el = el.parentElement?.closest?.('[data-block-id]') as HTMLElement | null) {
        const id = el.getAttribute('data-block-id'); if (id) ids.push(id);
      }
      // Where on the slide, for objects that let clicks through (no
      // triggers of their own). Keyboard clicks (detail 0) have no point.
      const r = stage.getBoundingClientRect();
      const sc = r.width / (slide.width || 1);
      runtime.clickedOnSlide(ids, e.detail && !stage.classList.contains('reflow') && sc ? { x: (e.clientX - r.left) / sc, y: (e.clientY - r.top) / sc } : undefined);
    };
    stage.addEventListener('ended', onEnded, true);
    stage.addEventListener('focusout', onFocusOut);
    stage.addEventListener('click', onClickAny, true);
    return () => { stage.removeEventListener('ended', onEnded, true); stage.removeEventListener('focusout', onFocusOut); stage.removeEventListener('click', onClickAny, true); };
  }, [runtime, slide.id, slide.width]);
  const [playing, setPlaying] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [downId, setDownId] = useState<string | null>(null);
  // Freeform drag (drag over / drop on triggers). Pointer drags track the
  // start point; the keyboard picks a block up and steps between its targets.
  const reviewInfo = runtime.reviewInfo();
  const dragRef = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const suppressClick = useRef<string | null>(null);
  const [kbDrag, setKbDrag] = useState<{ id: string; i: number; origin: { x: number; y: number } } | null>(null);
  const [dragMsg, setDragMsg] = useState('');
  // Most blocks ignore the pointer (pointer-events: none), so hit testing
  // goes by rect: the topmost block under the point, preferring one that a
  // drag trigger names.
  const dropTargetAt = (x: number, y: number, self: string): string | null => {
    const hosts = Array.from(document.querySelectorAll<HTMLElement>('.player-stage [data-block-id]'));
    const under = hosts.filter((el) => {
      const id = el.getAttribute('data-block-id');
      if (!id || id === self || el.closest(`[data-block-id="${self}"]`)) return false;
      if (el.closest('[inert]') || getComputedStyle(el).visibility === 'hidden') return false;
      const r = screenRect(el);
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }).map((el) => el.getAttribute('data-block-id')!);
    if (!under.length) return null;
    const named = runtime.dragTargets(self);
    for (let i = under.length - 1; i >= 0; i--) if (named.includes(under[i])) return under[i];
    return under[under.length - 1];
  };
  useEffect(() => { setKbDrag(null); setDragMsg(''); dragRef.current = null; }, [slide.id]);
  // Intersect triggers: measure the watched objects on screen every frame
  // (drags, motion paths and entrances all move them) and let the runtime
  // run the triggers of pairs that start or stop overlapping. A hidden or
  // not yet shown object overlaps nothing.
  const watchesOverlap = runtime.hasIntersectTriggers();
  useEffect(() => {
    if (!watchesOverlap) return;
    const measure = (id: string) => {
      // "Enters the slide" triggers watch the slide's own area.
      if (id === SLIDE_AREA_ID) {
        const st = stageAnimRef.current?.getBoundingClientRect();
        return st ? { x: st.left, y: st.top, w: st.width, h: st.height } : null;
      }
      const el = document.querySelector<HTMLElement>(`.player-stage [data-block-id="${id}"]`);
      if (!el || el.closest('[inert]')) return null;
      let node: HTMLElement | null = el;
      while (node && !node.classList.contains('player-stage')) {
        const cs = getComputedStyle(node);
        if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.01) return null;
        node = node.parentElement;
      }
      const r = screenRect(el);
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    };
    runtime.setRectSource(measure);
    let raf = 0;
    const tick = () => { runtime.updateIntersections(); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); runtime.setRectSource(null); };
  }, [runtime, slide.id, watchesOverlap]);
  const nameOf = (id: string) => { const b = slide.layers.flatMap((l) => l.blocks).find((x) => x.id === id); return b ? blockDisplayName(b) : 'the object'; };
  const dragKey = (e: React.KeyboardEvent, id: string): boolean => {
    const targets = runtime.dragTargets(id);
    if (!kbDrag || kbDrag.id !== id) {
      if (e.key !== 'Enter' && e.key !== ' ') return false;
      e.preventDefault();
      setKbDrag({ id, i: -1, origin: runtime.dragOffsetOf(id) ?? { x: 0, y: 0 } });
      setDragMsg(`Picked up ${nameOf(id)}. ${targets.length ? `Arrow keys move it between ${targets.length} target${targets.length === 1 ? '' : 's'}; Enter drops it, Escape puts it back.` : 'It has no targets; Escape puts it back.'}`);
      return true;
    }
    const step = (d: number) => {
      if (!targets.length) return;
      const i = (kbDrag.i + d + targets.length) % targets.length;
      setKbDrag({ ...kbDrag, i });
      runtime.dragMove(id, runtime.centreOffset(id, targets[i]), targets[i]);
      setDragMsg(`Over ${nameOf(targets[i])}`);
    };
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); step(1); return true; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); step(kbDrag.i < 0 ? 0 : -1); return true; }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const target = kbDrag.i >= 0 ? targets[kbDrag.i] : null;
      setKbDrag(null);
      runtime.dropBlock(id, target);
      // A question's item can be sent back (a wrong target, when only the
      // right one takes it).
      const bounced = Boolean(target) && runtime.isQuestionDrag(id) && runtime.droppedTarget(id) !== target;
      setDragMsg(bounced ? `${nameOf(id)} went back to its start` : target ? `Dropped ${nameOf(id)} on ${nameOf(target)}` : `Dropped ${nameOf(id)}`);
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      runtime.dragMove(id, kbDrag.origin, null);
      setKbDrag(null);
      setDragMsg(`${nameOf(id)} put back`);
      return true;
    }
    return false;
  };
  // Course settings > Player can have the menu open from the start; on a
  // phone it would cover the slide, so there it always starts closed.
  const [navOpenRaw, setNavOpen] = useState(() => Boolean(project.player?.menu.open) && window.innerWidth >= 900);
  // A slide that turns the menu off hides an open menu too (there is no
  // button there to close it); it comes back open on the next slide.
  const menuOn = (project.player?.menu.show ?? true) && slide.nav?.menu !== false;
  const navOpen = navOpenRaw && menuOn;
  const [ccOn, setCcOn] = useState(true);
  // Player.DisplayCaptions reads this.
  useEffect(() => { runtime.setCaptionsOn(ccOn); }, [runtime, ccOn]);
  const [infoPanel, setInfoPanel] = useState<'resources' | 'glossary' | 'notes' | 'transcript' | null>(null);
  // Learner playback controls (Course settings > Player turns them on).
  const [rate, setRate] = useState(playbackPrefs.rate);
  const [volume, setVolume] = useState(playbackPrefs.volume);
  const [muted, setMuted] = useState(playbackPrefs.muted);
  // Learner accessibility choices (Course settings > Player > Accessibility
  // menu). Kept in the browser so they follow the learner between courses.
  const [a11y, setA11yState] = useState<A11yPrefs>(loadA11yPrefs);
  const [a11yOpen, setA11yOpen] = useState(false);
  const a11yRef = useRef(a11y);
  a11yRef.current = a11y;
  const setA11y = (patch: Partial<A11yPrefs>) => setA11yState((cur) => {
    const next = { ...cur, ...patch };
    try { localStorage.setItem(A11Y_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });
  // A change to the system's reduce-motion setting counts right away, menu or
  // not. Not saved: it is the system's choice, not one made in this menu.
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const q = matchMedia('(prefers-reduced-motion: reduce)');
    const follow = () => setA11yState((cur) => ({ ...cur, reduceMotion: q.matches }));
    q.addEventListener?.('change', follow);
    return () => q.removeEventListener?.('change', follow);
  }, []);
  const a11yMenuRef = useRef(false);
  // Without the menu the learner can't switch anything, so only the
  // system's own reduce-motion choice applies.
  const reduceMotionNow = project.player?.accessibilityMenu ? a11y.reduceMotion : systemReducedMotion();
  // Autoplay media starts muted so browsers let it play; once the learner
  // touches Mute, their choice reaches autoplay media as well.
  const muteChosenRef = useRef(false);
  const firstMuteRef = useRef(muted);
  if (muted !== firstMuteRef.current) muteChosenRef.current = true;
  const [isFull, setIsFull] = useState(false);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  // Speed and volume reach every clock and every audio or video element,
  // including ones that start later (caught by their 'play' event).
  useEffect(() => {
    playbackPrefs.rate = rate; playbackPrefs.volume = volume; playbackPrefs.muted = muted;
    clockRef.current?.applyPrefs();
    layerClockRef.current?.applyPrefs();
    const apply = (el: HTMLMediaElement) => {
      if (el.playbackRate !== rate) el.playbackRate = rate;
      // A video's own volume (Edit video) scales the learner's setting.
      const vol = Math.max(0, Math.min(1, volume * gainOf(el)));
      if (el.volume !== vol) el.volume = vol;
      // Muted by the author: it stays so until the learner uses its own controls.
      if (el.dataset.muted) { if (muted) el.muted = true; }
      else if (el.muted !== muted && (!el.autoplay || muteChosenRef.current) && !(waitsForSound(el) && !muted)) el.muted = muted;
    };
    const root = containerRef.current;
    root?.querySelectorAll<HTMLMediaElement>('audio, video').forEach(apply);
    const onPlay = (e: Event) => { if (e.target instanceof HTMLMediaElement) apply(e.target); };
    root?.addEventListener('play', onPlay, true);
    return () => root?.removeEventListener('play', onPlay, true);
  }, [rate, volume, muted, slide.id]);
  // Background audio follows what the slide is doing and the learner's own
  // volume, mute and on/off choices.
  const hasMusic = Boolean(project.backgroundAudio && !project.backgroundAudio.off && project.backgroundAudio.tracks.length);
  useEffect(() => {
    if (!hasMusic) return;
    if (exited) { music.end(); return; }
    const tick = () => {
      const media = [...(containerRef.current?.querySelectorAll<HTMLMediaElement>('audio, video') ?? [])].filter((el) => !el.paused && !el.ended && !el.muted && el.volume > 0);
      music.tick({
        slideAudio: Boolean(clockRef.current?.isSpeaking || layerClockRef.current?.isSpeaking) || media.some((el) => el.tagName === 'AUDIO'),
        slideVideo: media.some((el) => el.tagName === 'VIDEO'),
        volume: playbackPrefs.volume, muted: playbackPrefs.muted, allowed: a11yRef.current.backgroundAudio
      });
    };
    tick();
    const id = window.setInterval(tick, 100);
    // Storyline's own shortcut for it.
    const onKey = (e: KeyboardEvent) => {
      music.gesture();
      if (e.repeat || !e.ctrlKey || !e.altKey || e.code !== 'KeyA') return;
      if (a11yMenuRef.current && !a11yRef.current.keyShortcuts) return;
      e.preventDefault();
      setA11y({ backgroundAudio: !a11yRef.current.backgroundAudio });
    };
    document.addEventListener('pointerup', music.gesture, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('pointerup', music.gesture, true);
      document.removeEventListener('keydown', onKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [music, hasMusic, exited]);
  // For buttonEmphasisTrigger === 'timelineEnd': a slide with no timeline has
  // nothing to wait for, so it counts as already "ended".
  const [timelineEnded, setTimelineEnded] = useState(!hasTimeline);
  // Slides whose timeline has played to the end, for seekbar 'afterComplete'.
  const completedSlidesRef = useRef(new Set<string>());
  if (timelineEnded && hasTimeline) completedSlidesRef.current.add(slide.id);
  const resources = project.resources ?? [];
  // A term added but not yet named stays out of the learner's list.
  const glossary = (project.player?.glossaryTab === false ? [] : project.glossary ?? []).filter((g) => g.term.trim());

  // Captions for the current slide (auto-baked from narration, or authored).
  const cues = useMemo(() => parseVtt(slide.timeline?.captionsVtt), [slide.timeline?.captionsVtt]);
  const activeCue = ccOn && cues.length ? cueAt(cues, t) : null;

  useEffect(() => {
    setT(0);
    prevTRef.current = 0;
    setAudioDuration(null);
    setTimelineEnded(!hasTimeline);
    clockRef.current?.dispose();
    clockRef.current = null;
    if (!hasTimeline) return;
    timedMediaRef.current.reset();
    const clock = new TimelineClock({
      duration: configuredDuration,
      onDuration: setAudioDuration,
      narrationSrc: slide.timeline?.narrationSrc,
      onTick: (tt) => {
        const prev = prevTRef.current;
        prevTRef.current = tt;
        setT(tt);
        timedMediaRef.current.sync(tt, clockRef.current?.isPlaying ?? true);
        // 3D camera moves follow the slide clock; a backward step or a big
        // leap is a seek, replay or resume.
        const jumped = tt < prev || tt - prev > 0.5;
        for (const m of liveModels.values()) m.timeline?.(tt, jumped);
        // Threshold crossings feed the onBlockEnters / onAnimationComplete
        // trigger events. Forward motion only; scrubbing back re-arms them.
        if (tt > prev) {
          const entered: string[] = [];
          const animDone: string[] = [];
          const exited: string[] = [];
          for (const bl of allBlocks) {
            if (!bl.timing) continue;
            const s = bl.timing.start;
            if (prev < s && tt >= s) entered.push(bl.id);
            const e = bl.timing.end;
            if (e !== undefined && prev < e && tt >= e) exited.push(bl.id);
            const aIn = bl.timing.animIn;
            if (aIn && aIn.type !== 'none') {
              const done = s + aIn.duration + Math.max(0, ...(paragraphStarts(bl) ?? []));
              if (prev < done && tt >= done) animDone.push(bl.id);
            }
          }
          // A cue at 0 s is never crossed from below, so it fires on the
          // first forward tick from the start instead.
          const cues = (slide.timeline?.cues ?? []).filter((c) => (prev < c.time || (c.time <= 0 && prev <= 0)) && tt >= c.time).map((c) => c.id);
          runtime.timelineCrossings(entered, animDone, cues, [prev, tt], exited);
        }
      },
      onPlayState: (pl) => {
        setPlaying(pl);
        timedMediaRef.current.sync(clockRef.current?.time ?? 0, pl);
      },
      onEnd: () => {
        runtime.timelineEnded(allBlocks.filter((bl) => bl.timing?.end === undefined).map((bl) => bl.id));
        setTimelineEnded(true);
        if (slide.timeline?.autoAdvance) {
          const next = runtime.neighborSlideId(slide.id, 1);
          if (next) runtime.enterSlide(next);
          else if (videoMode) tellVideo({ done: true });
        }
      }
    });
    clockRef.current = clock;
    // A slide set to resume picks its timeline up where the learner left it
    // (a finished timeline stays finished, so its end triggers don't rerun).
    const from = runtime.resumeTime();
    const sid = slide.id;
    const done = () => { runtime.noteSlideTime(sid, clock.time); clock.dispose(); };
    if (from) {
      prevTRef.current = from;
      clock.seek(from);
      if (from >= configuredDuration - 0.01) {
        setTimelineEnded(true);
        runtime.timelineStarted();
        return done;
      }
    }
    clock.play();
    runtime.timelineStarted();
    return done;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.id, hasTimeline]);
  // Hold the slide while the resume question is up.
  useEffect(() => { if (pendingResume) clockRef.current?.pause(); }, [pendingResume, slide.id]);

  // GSAP slide transition: animate the stage in whenever the slide changes.
  // A slide's own `transition` overrides the course-wide default when set -
  // the general slide-overrides-global pattern (same as slideTransition
  // itself being the fallback for everything else).
  const effectiveTransition = reduceMotionNow ? 'none' : slide.transition ?? project.slideTransition ?? 'none';
  // New slide: forget layer reveal times so its layers start fresh clocks.
  useEffect(() => { layerRevealRef.current.clear(); layerSavedTRef.current.clear(); }, [slide.id]);

  // The ACTIVE own-timeline layer: the topmost visible layer that has one.
  // Its clock starts at 0 when it appears; the chrome seekbar/play button
  // drive it while it's up; layer.pauseBase freezes the base clock meanwhile.
  const activeTlLayer =
    [...slide.layers].reverse().find((l) => l.id !== slide.layers[0]?.id && l.timeline && runtime.isLayerVisible(l.id)) ?? null;
  const activeTlLayerId = activeTlLayer?.id ?? null;

  useEffect(() => {
    layerClockRef.current?.dispose();
    layerClockRef.current = null;
    layerMediaRef.current.reset();
    setLayerT(0);
    setLayerPlaying(false);
    if (!activeTlLayerId) {
      // Layer closed: resume the base timeline if we paused it.
      if (pausedBaseRef.current) { clockRef.current?.play(); pausedBaseRef.current = false; }
      return;
    }
    const layer = slide.layers.find((l) => l.id === activeTlLayerId);
    const lt = layer?.timeline;
    if (!layer || !lt) return;
    if (layer.pauseBase && clockRef.current?.isPlaying) {
      clockRef.current.pause();
      pausedBaseRef.current = true;
    }
    const clock = new TimelineClock({
      duration: Math.max(1, lt.duration || 1),
      narrationSrc: lt.narrationSrc,
      onTick: (tt) => { setLayerT(tt); layerMediaRef.current.sync(tt, layerClockRef.current?.isPlaying ?? true); },
      onPlayState: (pl) => { setLayerPlaying(pl); layerMediaRef.current.sync(layerClockRef.current?.time ?? 0, pl); },
      // The layer stays up at its end frame until hidden; its own "timeline
      // ends" triggers fire now.
      onEnd: () => { runtime.layerTimelineEnded(activeTlLayerId); },
      onDuration: (d) => setLayerDuration(d)
    });
    layerClockRef.current = clock;
    setLayerDuration(Math.max(1, lt.duration || 1));
    const saved = layer.revisit === 'resume' ? layerSavedTRef.current.get(layer.id) : undefined;
    if (saved !== undefined && saved > 0) {
      clock.seek(saved);
      // A layer that had already played to its end stays on its last frame.
      if (saved < clock.duration - 0.01) clock.play();
    } else {
      clock.play();
    }
    return () => {
      if (layer.revisit === 'resume') layerSavedTRef.current.set(layer.id, clock.time);
      clock.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTlLayerId, slide.id]);

  // Publish to video: the page recording this course hears which slide is
  // showing, and when the last one has finished.
  useEffect(() => {
    if (!videoMode) return;
    const list = project.slides.filter((s) => !s.master && !s.lightbox);
    tellVideo({ slide: list.findIndex((s) => s.id === slide.id) + 1, of: list.length, name: slide.name });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.id, videoMode]);

  // Morph: before the new slide is painted, objects that were also on the
  // slide just left start from where they were, and the rest fade in. Web
  // Animations sit on top of the block's own styles and leave nothing
  // behind, so timeline effects and states are untouched.
  const morphFromRef = useRef<Slide | null>(null);
  // A slide's own transition can carry its own length.
  const transitionSeconds = slide.transition ? slide.transitionSeconds : undefined;
  const playMorph = (within: HTMLElement, plan: MorphPlan, seconds: number, phoneColumn: boolean): Animation[] => {
    const timing: KeyframeAnimationOptions = { duration: seconds * 1000, easing: MORPH_EASE };
    const find = (id: string) => within.querySelector<HTMLElement>(`.player-block[data-block-id="${CSS.escape(id)}"]`);
    const running: Animation[] = [];
    for (const m of plan.moves) {
      const el = find(m.id);
      if (!el?.animate) continue;
      // The phone column has no places to move between: everything fades.
      running.push(phoneColumn ? el.animate([{ opacity: 0 }, {}], { ...timing, id: 'morph-in' }) : el.animate(moveFrames(m), { ...timing, id: 'morph-move' }));
    }
    for (const id of plan.fresh) {
      const el = find(id);
      if (el?.animate) running.push(el.animate([{ opacity: 0 }, {}], { ...timing, id: 'morph-in' }));
    }
    return running;
  };
  useLayoutEffect(() => {
    const from = morphFromRef.current;
    morphFromRef.current = slide;
    const stage = stageAnimRef.current;
    if (!stage || effectiveTransition !== 'morph') return;
    const running = playMorph(stage, planMorph(from, slide), transitionSeconds ?? transitionPace('morph'), stage.classList.contains('reflow'));
    return () => { running.forEach((a) => a.cancel()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.id, effectiveTransition]);

  // A layer's own transition plays each time the layer is shown.
  const shownLayers = slide.layers.slice(1).filter((l) => runtime.isLayerVisible(l.id)).map((l) => l.id);
  const layersBeforeRef = useRef<{ slide: string; ids: string[] }>({ slide: '', ids: [] });
  useLayoutEffect(() => {
    const was = layersBeforeRef.current.slide === slide.id ? layersBeforeRef.current.ids : [];
    layersBeforeRef.current = { slide: slide.id, ids: shownLayers };
    const stage = stageAnimRef.current;
    if (!stage || reduceMotionNow) return;
    for (const l of slide.layers) {
      if (!l.transition || !shownLayers.includes(l.id) || was.includes(l.id)) continue;
      const el = stage.querySelector<HTMLElement>(`.player-layer[data-layer-id="${CSS.escape(l.id)}"]`);
      if (!el?.animate) continue;
      const seconds = l.transitionSeconds ?? LAYER_SECONDS;
      if (l.transition === 'morph') playMorph(el, planLayerMorph(slide, l.id), seconds, stage.classList.contains('reflow'));
      else el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: seconds * 1000, easing: 'ease-out', id: 'layer-in' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.id, shownLayers.join('|')]);

  useEffect(() => {
    const el = stageAnimRef.current;
    const kind = effectiveTransition;
    if (!el || kind === 'none' || kind === 'morph') return;
    const secs = transitionSeconds ?? transitionPace(kind);
    if (kind === 'fade') gsap.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: secs, ease: 'power2.out' });
    else if (kind === 'slide') gsap.fromTo(el, { xPercent: 4, autoAlpha: 0 }, { xPercent: 0, autoAlpha: 1, duration: secs, ease: 'power3.out' });
    else if (kind === 'slideLeft') gsap.fromTo(el, { xPercent: 8, autoAlpha: 0 }, { xPercent: 0, autoAlpha: 1, duration: secs, ease: 'power3.out' });
    else if (kind === 'slideRight') gsap.fromTo(el, { xPercent: -8, autoAlpha: 0 }, { xPercent: 0, autoAlpha: 1, duration: secs, ease: 'power3.out' });
    else if (kind === 'slideUp') gsap.fromTo(el, { yPercent: 8, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: secs, ease: 'power3.out' });
    else if (kind === 'slideDown') gsap.fromTo(el, { yPercent: -8, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: secs, ease: 'power3.out' });
    else if (kind === 'blur') gsap.fromTo(el, { autoAlpha: 0, filter: 'blur(12px)' }, { autoAlpha: 1, filter: 'blur(0px)', duration: secs, ease: 'power2.out', clearProps: 'filter' });
    // Wipes and the circle reveal the new slide with a growing clip.
    else if (kind === 'wipeLeft') gsap.fromTo(el, { clipPath: 'inset(0% 0% 0% 100%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: secs, ease: 'power2.inOut', clearProps: 'clipPath' });
    else if (kind === 'wipeRight') gsap.fromTo(el, { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: secs, ease: 'power2.inOut', clearProps: 'clipPath' });
    else if (kind === 'wipeUp') gsap.fromTo(el, { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: secs, ease: 'power2.inOut', clearProps: 'clipPath' });
    else if (kind === 'wipeDown') gsap.fromTo(el, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: secs, ease: 'power2.inOut', clearProps: 'clipPath' });
    else if (kind === 'splitHorizontal') gsap.fromTo(el, { clipPath: 'inset(0% 50% 0% 50%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: secs, ease: 'power2.inOut', clearProps: 'clipPath' });
    else if (kind === 'splitVertical') gsap.fromTo(el, { clipPath: 'inset(50% 0% 50% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: secs, ease: 'power2.inOut', clearProps: 'clipPath' });
    else if (kind === 'box') gsap.fromTo(el, { clipPath: 'inset(50% 50% 50% 50%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: secs, ease: 'power2.inOut', clearProps: 'clipPath' });
    else if (kind === 'diamond') gsap.fromTo(el, { clipPath: 'polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%)' }, { clipPath: 'polygon(50% -50%, 150% 50%, 50% 150%, -50% 50%)', duration: secs, ease: 'power2.inOut', clearProps: 'clipPath' });
    // Clock and blinds reveal through a mask whose gradient stop moves.
    else if (kind === 'clock' || kind === 'blinds') {
      const state = { p: 0 };
      const paint = () => {
        const mask = kind === 'clock'
          ? `conic-gradient(#000 ${state.p * 360}deg, transparent ${state.p * 360}deg)`
          : `repeating-linear-gradient(to bottom, #000 0, #000 ${state.p * 12.5}%, transparent ${state.p * 12.5}%, transparent 12.5%)`;
        el.style.maskImage = mask;
        el.style.setProperty('-webkit-mask-image', mask);
      };
      const clear = () => { el.style.maskImage = ''; el.style.removeProperty('-webkit-mask-image'); };
      paint();
      const tween = gsap.to(state, { p: 1, duration: secs, ease: 'power1.inOut', onUpdate: paint, onComplete: clear });
      return () => { tween.kill(); clear(); };
    }
    // Cover: the new slide slides all the way in over the old one.
    else if (kind === 'cover') gsap.fromTo(el, { xPercent: 100 }, { xPercent: 0, duration: secs, ease: 'power3.out', clearProps: 'transform' });
    else if (kind === 'newsflash') gsap.fromTo(el, { scale: 0.05, rotation: -360, autoAlpha: 0 }, { scale: 1, rotation: 0, autoAlpha: 1, duration: secs, ease: 'power2.out', transformOrigin: 'center', clearProps: 'transform' });
    else if (kind === 'circle') gsap.fromTo(el, { clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)', duration: secs, ease: 'power2.inOut', clearProps: 'clipPath' });
    else if (kind === 'zoom') gsap.fromTo(el, { scale: 0.96, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: secs, ease: 'power2.out', transformOrigin: 'center' });
    else if (kind === 'zoomOut') gsap.fromTo(el, { scale: 1.06, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: secs, ease: 'power2.out', transformOrigin: 'center' });
    else if (kind === 'flip') gsap.fromTo(el, { rotationY: 90, autoAlpha: 0 }, { rotationY: 0, autoAlpha: 1, duration: secs, ease: 'power3.out', transformOrigin: 'center', transformPerspective: 900 });
    // Page flip: pivots on the LEFT edge (the spine), like a page turning.
    // A tight perspective (vs. the ~900-1600 used elsewhere) is what makes
    // the rotation actually foreshorten into a curl instead of reading as a
    // flat card spinning - the closer the vanishing point, the more the far
    // edge visibly narrows and bends as it rotates. Four keyframes trace the
    // profile of a real page: it lifts off the spine (heavy skew, near
    // edge-on, dark - angled away from the light), arcs through edge-on at
    // its most extreme narrow/dark point, then opens back up and flattens
    // with a little overshoot instead of snapping flat. A soft moving shadow
    // riding along the curling edge (a temporary overlay, removed after) is
    // what actually sells "paper" - the transform alone still reads as
    // plastic without it.
    else if (kind === 'pageFlip') {
      // The vanishing point has to sit AT the spine (the same point the page
      // rotates around), not at the element's own center - otherwise a wide
      // slide rotating around its left edge swings its far (right) edge
      // behind the camera's near plane and the whole thing clips to
      // nothing mid-turn. GSAP's per-element transformPerspective always
      // centers on the element, so the true CSS `perspective` +
      // `perspective-origin` has to go on the parent stage area instead.
      const area = stageAreaRef.current;
      gsap.set(el, { transformOrigin: 'left center' });
      if (area) gsap.set(area, { perspective: 900, perspectiveOrigin: '0% 50%' });
      const shade = document.createElement('div');
      shade.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:20;opacity:0;background:linear-gradient(90deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.15) 35%, rgba(0,0,0,0) 65%);';
      el.appendChild(shade);
      let tl = gsap.timeline({
        onComplete: () => { shade.remove(); if (area) gsap.set(area, { clearProps: 'perspective,perspectiveOrigin' }); },
      })
        .set(el, { rotationY: -78, scaleX: 0.5, skewY: 30, autoAlpha: 0.4, filter: 'brightness(0.45)' })
        .to(shade, { opacity: 1, duration: 0.001 }, 0)
        .to(el, { rotationY: -45, scaleX: 0.7, skewY: 18, autoAlpha: 0.7, filter: 'brightness(0.6)', duration: 0.22, ease: 'power1.in' })
        .to(el, { rotationY: -15, scaleX: 0.9, skewY: 6, autoAlpha: 0.92, filter: 'brightness(0.85)', duration: 0.22, ease: 'power1.out' })
        .to([el, shade], { rotationY: 0, scaleX: 1, skewY: 0, autoAlpha: 1, filter: 'brightness(1)', opacity: 0, duration: 0.26, ease: 'back.out(1.7)' })
        .set(el, { clearProps: 'transform,filter' });
      if (transitionSeconds) tl.duration(transitionSeconds);
      // Cleanup if slide changes before animation completes
      return () => { tl.kill(); shade.remove(); if (area) gsap.set(area, { clearProps: 'perspective,perspectiveOrigin' }); };
    }
  }, [slide.id, effectiveTransition]);

  const phone = narrow ? phoneLayoutFor(slide) : null;
  const reflow = phone?.mode === 'reflow' && !runtime.getLightbox();
  // Zoom regions on the base layer move the camera along the slide timeline.
  const camera = !reflow && hasTimeline ? cameraAt(slide, t, duration, { instant: reduceMotionNow }) : NO_ZOOM;
  // A hotspot question takes clicks anywhere on the slide (not in the phone
  // reflow, where keyboard and tap picks of its areas still work).
  const hotspotOpen = !reflow && runtime.hotspotOpen();
  const themeFonts = useMemo(() => themeFontVars(project.theme?.fonts), [project.theme?.fonts?.body, project.theme?.fonts?.heading]) as React.CSSProperties;
  const hotspotMark = runtime.hotspotMark();
  // In the phone column an entrance plays when its block scrolls into view
  // (and the timeline has reached it), not while it sits below the fold.
  // Blocks that come into view together are staggered top to bottom.
  const [seen, setSeen] = useState<Map<string, number>>(() => new Map());
  const revealObserver = useRef<IntersectionObserver | null>(null);
  useEffect(() => {
    setSeen(new Map());
    const root = stageAreaRef.current;
    if (!reflow || !root) return;
    const mark = (els: Element[]) => {
      const ids = els
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .map((el) => (el as HTMLElement).dataset.blockId)
        .filter((id): id is string => Boolean(id));
      if (!ids.length) return;
      setSeen((prev) => {
        const fresh = ids.filter((id) => !prev.has(id));
        if (!fresh.length) return prev;
        const next = new Map(prev);
        fresh.forEach((id, n) => next.set(id, n * 90));
        return next;
      });
    };
    const blocks = () => [...root.querySelectorAll('.player-block.rf-enter')];
    if (typeof IntersectionObserver === 'undefined') { mark(blocks()); return; }
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting);
        hit.forEach((e) => io.unobserve(e.target));
        mark(hit.map((e) => e.target));
      },
      { root, rootMargin: '0px 0px -8% 0px' }
    );
    revealObserver.current = io;
    blocks().forEach((el) => io.observe(el));
    return () => { io.disconnect(); revealObserver.current = null; };
  }, [reflow, slide.id]);
  const settings = project.player ?? defaultPlayerSettings();
  a11yMenuRef.current = Boolean(settings.accessibilityMenu);
  const a11yOn: A11yPrefs = settings.accessibilityMenu ? a11y : { ...A11Y_DEFAULTS, reduceMotion: reduceMotionNow };
  // GSAP emphasis and motion paths read this; CSS animation reads the class.
  useEffect(() => { setReducedMotion(a11yOn.reduceMotion); }, [a11yOn.reduceMotion]);
  const swipeOn = Boolean(settings.swipe) && slide.nav?.gestures !== false;
  // Swipe triggers listen even where swipe navigation is off.
  const swipeListen = swipeOn || runtime.hasSwipeTriggers();
  const notesShown = Boolean(settings.notes && slide.notes?.trim() && slide.nav?.notes !== false);
  // Transcript: this slide's captions as plain text, when it has any.
  // Audio clips with their own transcript show it whether or not the
  // captions are listed: the author wrote it to be read.
  const clips = slide.layers.flatMap((l) => audioTranscripts(l.blocks));
  const lines = settings.transcript ? cues : [];
  const transcriptShown = lines.length > 0 || clips.length > 0;
  // The author's own tabs; one pointing at a deleted slide or with no
  // address is left off.
  const customTabs = (settings.tabs ?? []).filter((tb) => tb.label.trim() && (tb.url?.trim() || project.slides.some((x) => x.id === tb.slideId && x.lightbox)));
  const openTab = (tb: NonNullable<typeof settings.tabs>[number]) => {
    if (tb.slideId) runtime.openLightbox(tb.slideId);
    else if (tb.url) window.open(tb.url, '_blank', 'noopener');
  };
  const playerAccent = settings.accent ?? project.theme?.accent ?? '#3ddc97';
  // Whether the Next/Submit emphasis animation is actually allowed to run
  // right now. 'always' (or unset) matches the old always-on behavior;
  // 'timelineEnd' waits for this slide's clock to finish; 'variable' checks
  // a course-variable condition live (re-evaluated on every runtime change,
  // since useSyncExternalStore above already re-renders this component then).
  const emphasisTrigger = settings.buttonEmphasisTrigger ?? 'always';
  const emphasisActive =
    emphasisTrigger === 'timelineEnd' ? timelineEnded
    : emphasisTrigger === 'variable' ? Boolean(settings.buttonEmphasisCondition && runtime.checkCondition(settings.buttonEmphasisCondition))
    : true;
  const chromeClass =
    `player chrome-${settings.chrome ?? 'dark'} btn-shape-${settings.buttonShape ?? 'rounded'} btn-fill-${settings.buttonStyle ?? 'solid'}` +
    ` btnfx-hover-${settings.buttonHover ?? 'none'} btnfx-emph-${emphasisActive ? (settings.buttonEmphasis ?? 'none') : 'none'}` +
    (settings.font ? ' has-player-font' : '') +
    (navOpen ? ' nav-open' : '') + (rail ? ' rail' : '') + (narrow ? ' phone' : '') +
    (a11yOn.reduceMotion ? ' reduce-motion' : '') + (a11yOn.bigCaptions ? ' big-captions' : '') +
    (a11yOn.textSize > 1 ? ' learner-text' : '') + (a11yOn.textSpacing ? ' learner-spacing' : '') +
    (videoMode ? ' player-video' : '') + (debug ? ' debug' : '');

  // Live state inspector (Preview only). Reads straight from the runtime on
  // every render - useSyncExternalStore above re-renders us on any state
  // change, so these values track the running course in real time. Variables
  // list the whole course; block states are scoped to the current slide and
  // limited to blocks that can actually change state (interactive or with
  // authored state styles), which is what an author wants to watch.
  const snapVars = runtime.getSnapshot().variables;
  const inspectorVars = debug
    ? project.variables.map((v) => ({
        id: v.id,
        name: v.name,
        type: v.type,
        value: snapVars[v.id] ?? v.defaultValue
      }))
    : [];
  const inspectorBlocks = debug
    ? slide.layers.flatMap((l) => l.blocks)
        .filter((b) => runtime.blockHasInteractionTrigger(b.id) || Boolean(b.stateStyles))
        .map((b) => ({
          id: b.id,
          name: b.name || b.type,
          state: runtime.getBlockState(b.id)
        }))
    : [];

  // Why? panel: a click on a disabled object, or on one under a layer that
  // blocks the slide, never reaches a trigger. Find what was under the
  // pointer by position (inert layers are skipped by hit testing) and log it.
  const noteBlockedClick = (stage: HTMLElement, x: number, y: number) => {
    const under = [...stage.querySelectorAll<HTMLElement>('[data-block-id]')].filter((el) => {
      const r = screenRect(el);
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    const top = under[under.length - 1];
    const id = top?.dataset.blockId;
    if (!id || !runtime.blockHasInteractionTrigger(id)) return;
    if (top.closest('[inert]')) {
      const modal = slide.layers.reduce<string | undefined>((acc, l, i) => ((l.modal || l.blockBase) && i > 0 && runtime.isLayerVisible(l.id) ? l.id : acc), undefined);
      runtime.noteBlockedClick(id, 'layer', modal);
    } else if (runtime.getBlockState(id) === 'disabled') {
      runtime.noteBlockedClick(id, 'disabled');
    }
  };

  return (
    <div className={chromeClass} ref={containerRef} lang={settings.language && settings.language !== 'en' ? settings.language : undefined} dir={isRtlPlayer(settings) ? 'rtl' : undefined} style={{ ['--player-accent' as string]: playerAccent, ['--learner-text' as string]: a11yOn.textSize, ...(settings.focusColor ? { ['--player-focus' as string]: settings.focusColor } : {}), ...(settings.pageColor ? { ['--player-page' as string]: settings.pageColor } : {}), ...(settings.font ? { ['--player-font' as string]: fontStack(settings.font) } : {}), ...deriveAccent(playerAccent) } as React.CSSProperties}>
      {pendingResume && !exited && (
        <ResumePrompt
          labels={L}
          onResume={() => { runtime.restoreState(pendingResume); setPendingResume(null); }}
          onRestart={() => { setPendingResume(null); clockRef.current?.play(); }}
        />
      )}
      {exited && (
        <div className="player-exit" role="dialog" aria-label={L.courseEnded}>
          <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: 'var(--player-accent)' }}><circle cx="12" cy="12" r="10" /><path d="m8.5 12.5 2.5 2.5 4.5-5" /></svg>
          <h2>{finished ? L.finishedCourse : L.exitedCourse}</h2>
          {finished && runtime.getScore() !== null && <p className="player-exit-score">{fmt(L.yourScore, { score: runtime.getScore()! })}</p>}
          <p>{L.progressSaved}</p>
        </div>
      )}
      <div className="player-body">
        {/* Navigation sidebar: hamburger-toggled, animates its width, and
            navOpen persists for the whole run (state lives on Player, which
            never remounts between slides). */}
        <nav
          className={`player-sidenav ${navOpen ? 'open' : ''}`}
          aria-label={L.courseMenu}
          {...(!navOpen ? ({ inert: '', 'aria-hidden': true } as Record<string, unknown>) : {})}
        >
          <PlayerSideNav
            runtime={runtime}
            project={project}
            slideIndex={slideIndex}
            settings={settings}
          />
        </nav>
        <main className="player-main" ref={slideHeadingRef} tabIndex={-1} aria-label={fmt(L.slideOf, { name: slide.name, n: slideIndex + 1, total: slideTotal })}>
          <h1 className="sr-only">{fmt(L.slideOf, { name: slide.name, n: slideIndex + 1, total: slideTotal })}</h1>
          {/* A live region is what screen readers reliably speak when the slide changes; focus alone was silent in Orca. Empty on first load. */}
          {announcedSlide && <div className="sr-only" role="alert" key={slide.id}>{announcedSlide}</div>}
          <div className="sr-only player-drag-status" aria-live="assertive">{dragMsg}</div>
          {/* Submit pressed on a freeform question with no answer given. */}
          <div className={`player-question-notice${runtime.questionNotice() ? ' on' : ''}`} role="status">{noticeText(L, runtime.questionNotice())}</div>
          {timed && <QuizClock runtime={runtime} labels={L} format={settings.timerFormat ?? 'remaining'} />}
          {narrow && (
            <div className="player-topbar" aria-hidden="true">
              <span className="player-topbar-title">{project.title}</span>
              <span className="player-topbar-pos">{fmt(L.shortOf, { n: slideIndex + 1, total: slideTotal })} · {slide.name}</span>
            </div>
          )}
          {menuOn && <button
            className="player-hamburger"
            aria-label={navOpen ? L.hideNav : L.showNav}
            aria-expanded={navOpen}
            onClick={() => setNavOpen((o) => !o)}
          >
            <span /><span /><span />
          </button>}
          {debug && (
            <button
              className={`player-inspector-btn ${showInspector ? 'on' : ''}`}
              onClick={() => setDebugPanel((v) => (v === 'values' ? null : 'values'))}
              aria-pressed={showInspector}
              title="Watch variables and block states change as the course runs"
            >
              Live values
            </button>
          )}
          {debug && (
            <button
              className={`player-why-btn ${debugPanel === 'why' ? 'on' : ''}`}
              onClick={() => setDebugPanel((v) => (v === 'why' ? null : 'why'))}
              aria-pressed={debugPanel === 'why'}
              title="See which triggers ran after each click, and why the others didn't"
            >
              Why?
            </button>
          )}
          {debug && (
            <button
              className={`player-console-btn ${debugPanel === 'console' ? 'on' : ''}`}
              onClick={() => setDebugPanel((v) => (v === 'console' ? null : 'console'))}
              aria-pressed={debugPanel === 'console'}
              title="See what Execute JavaScript triggers print, and run your own"
            >
              Console{jsErrors > 0 && <span className="player-console-badge" aria-label={`${jsErrors} error${jsErrors === 1 ? '' : 's'}`}>{jsErrors}</span>}
            </button>
          )}
          {(resources.length > 0 || glossary.length > 0 || notesShown || transcriptShown || customTabs.length > 0 || menu) && (
            <div className="player-info-tabs">
              {menu && (
                <select className="player-info-btn player-language" aria-label={L.language} value={menu.code ?? ''} autoFocus={menu.carry?.focus} onChange={(e) => changeLanguage(e.target.value || null)}>
                  {menu.options.map((o) => <option key={o.code ?? ''} value={o.code ?? ''} lang={o.code ?? undefined}>{o.name}</option>)}
                </select>
              )}
              {transcriptShown && (
                <button className="player-info-btn" onClick={() => setInfoPanel((v) => (v === 'transcript' ? null : 'transcript'))} aria-pressed={infoPanel === 'transcript'}>
                  {L.transcript}
                </button>
              )}
              {customTabs.map((tb) => (
                <button key={tb.id} className="player-info-btn" onClick={() => openTab(tb)}>
                  {tb.label}
                </button>
              ))}
              {notesShown && (
                <button className="player-info-btn" onClick={() => setInfoPanel((v) => (v === 'notes' ? null : 'notes'))} aria-pressed={infoPanel === 'notes'}>
                  {L.notes}
                </button>
              )}
              {resources.length > 0 && (
                <button className="player-info-btn" onClick={() => setInfoPanel((v) => (v === 'resources' ? null : 'resources'))} aria-pressed={infoPanel === 'resources'}>
                  {L.resources}
                </button>
              )}
              {glossary.length > 0 && (
                <button className="player-info-btn" onClick={() => setInfoPanel((v) => (v === 'glossary' ? null : 'glossary'))} aria-pressed={infoPanel === 'glossary'}>
                  {L.glossary}
                </button>
              )}
            </div>
          )}
          {infoPanel && (
            <InfoPanelShell label={L[infoPanel]} onClose={() => setInfoPanel(null)}>
              <div className="player-info-panel-head">
                <span>{L[infoPanel]}</span>
                <button className="player-info-close" aria-label={L.close} onClick={() => setInfoPanel(null)}>×</button>
              </div>
              <div className="player-info-panel-body">
                {infoPanel === 'resources' && resources.map((r) => (
                  <a key={r.id} className="player-resource" href={r.url || undefined} target="_blank" rel="noopener noreferrer" download={r.url.startsWith('data:') ? r.title : undefined}>
                    <span className="player-resource-title">{r.title}</span>
                    {r.description && <span className="player-resource-desc">{r.description}</span>}
                  </a>
                ))}
                {infoPanel === 'notes' && (notesShown
                  ? <div className="player-notes">{(slide.notes ?? '').split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}</div>
                  : <p className="player-notes-empty">{L.noNotes}</p>)}
                {infoPanel === 'transcript' && (transcriptShown
                  ? <div className="player-transcript">
                      {lines.map((c, i) => <p key={i} className="player-transcript-line"><span className="player-transcript-time">{cueTime(c.start)}</span><span>{c.text.replace(/<[^>]+>/g, '')}</span></p>)}
                      {clips.map((c) => <section key={c.id}><h2>{c.name}</h2>{c.text.split(/\n+/).filter((x) => x.trim()).map((para, i) => <p key={i}>{para}</p>)}</section>)}
                    </div>
                  : <p className="player-notes-empty">{L.noCaptions}</p>)}
                {infoPanel === 'glossary' && glossary.map((g) => (
                  <div key={g.id} className="player-glossary-term">
                    <div className="player-glossary-word">{g.term}</div>
                    <div className="player-glossary-def">{g.definition}</div>
                  </div>
                ))}
              </div>
            </InfoPanelShell>
          )}
          {settings.titlePosition === 'top' && (
            <div className="player-titlebar">
              <span className="player-titlebar-title">{project.title}</span>
              <span className="player-titlebar-slide">{slide.name} ({slideIndex + 1}/{slideTotal})</span>
            </div>
          )}
          <div
            className={`player-stage-area${reflow ? ' reflow' : ''}${!narrow && !rail && !reflow && !videoMode && (slide.nav?.menu !== false || resources.length > 0 || glossary.length > 0 || notesShown || transcriptShown || customTabs.length > 0) ? ' clear-top' : ''}`}
            ref={stageAreaRef}
            // Swipes reach the player instead of scrolling the page: sideways
            // always, up and down only when a trigger listens for them (and
            // never in the scrolling phone column).
            style={swipeListen ? { touchAction: runtime.hasSwipeTriggers(['up', 'down']) && !reflow ? 'none' : 'pan-y' } : undefined}
            onPointerCancel={swipeListen ? () => { swipeRef.current = null; } : undefined}
            onPointerDown={swipeListen ? (e) => { if (e.pointerType !== 'mouse') swipeRef.current = { x: e.clientX, y: e.clientY }; } : undefined}
            onPointerUp={swipeListen ? (e) => {
              const st = swipeRef.current; swipeRef.current = null;
              if (!st || e.pointerType === 'mouse') return;
              const dir = swipeDirection(e.clientX - st.x, e.clientY - st.y);
              if (!dir) return;
              // A swipe trigger whose conditions pass replaces the default.
              if (runtime.swipe(dir)) return;
              if (!swipeOn || (dir !== 'left' && dir !== 'right')) return;
              // Swipe left = Next. Press the player's own button, so a locked
              // or hidden button can't be swiped past.
              const btn = containerRef.current?.querySelector<HTMLButtonElement>(`.player-chrome-bar [data-nav="${dir === 'left' ? 'next' : 'back'}"]:not([disabled])`);
              btn?.click();
            } : undefined}
          >
        <div
          className={`player-stage${reflow ? ' reflow' : ''}${reviewOn && review.pinning ? ' review-pinning' : ''}`}
          // A right-to-left player keeps each slide as it was laid out;
          // right-to-left text is set per text box.
          dir={isRtlPlayer(settings) ? 'ltr' : undefined}
          ref={stageAnimRef}
          onPointerDownCapture={reviewOn && review.pinning ? (e) => e.stopPropagation() : debug ? (e) => noteBlockedClick(e.currentTarget, e.clientX, e.clientY) : undefined}
          onPointerLeave={(e) => { if (e.pointerType === 'mouse') runtime.mouseLeftSlide(); }}
          onClickCapture={reviewOn && review.pinning ? (e) => {
            // Review copy: the next click on the slide places the pin.
            const r = e.currentTarget.getBoundingClientRect();
            e.stopPropagation(); e.preventDefault();
            review.pinAt(slide, (e.clientX - r.left) / scale, (e.clientY - r.top) / scale);
          } : hotspotOpen ? (e) => {
            // A hotspot question takes a pointer click anywhere on the slide.
            // Keyboard clicks (detail 0) go on to the focused area as usual.
            if (e.detail === 0) return;
            const r = e.currentTarget.getBoundingClientRect();
            e.stopPropagation();
            runtime.hotspotClick((e.clientX - r.left) / scale, (e.clientY - r.top) / scale);
          } : undefined}
          style={reflow ? { ...slideBackgroundStyle(slide.background), ...reflowBackdrop(slide), ...themeFonts } : {
            width: slide.width,
            height: slide.height,
            transform: `scale(${scale})`,
            ...slideBackgroundStyle(slide.background),
            ...themeFonts
          }}
        >
        {/* Storyline's seekbar as its scripts read it: the fill's width and
            the length in ms. Only for slides with a script that looks for it. */}
        {readsSeekbar && (
          <div hidden>
            <input type="range" data-ref="progressBar" readOnly tabIndex={-1} min={0} max={Math.round(duration * 1000)} step={1} value={Math.round(Math.min(t, duration) * 1000)} />
            <div data-ref="progressBarFill" style={{ width: `${duration > 0 ? (Math.min(t, duration) / duration) * 100 : 0}%` }} />
          </div>
        )}
        {reviewOn && !reflow && <ReviewPins review={review} slideId={slide.id} />}
                {hotspotMark && !reflow && (
          <div className="player-hotspot-mark" aria-hidden="true" style={{ left: hotspotMark.x, top: hotspotMark.y }} />
        )}
        {reviewInfo && (
          <div className="player-review-banner" role="status">
            <span className="player-review-count">Review {reviewInfo.index + 1} of {reviewInfo.total}</span>
            {reviewInfo.results.map((q) => (
              <span key={q.blockId} className={`player-review-result ${q.result}`}>
                {reviewInfo.results.length > 1 ? `${questionLabel(project, q)}: ` : ''}{q.result === 'correct' ? 'Correct' : q.result === 'incorrect' ? 'Incorrect' : 'Not answered'}
              </span>
            ))}
          </div>
        )}
        <div
          className={`player-camera${reflow ? ' reflow' : ''}`}
          style={camera.scale !== 1 ? { transform: `scale(${camera.scale.toFixed(4)}) translate(${(-camera.x).toFixed(2)}px, ${(-camera.y).toFixed(2)}px)`, ...slideBackgroundStyle(slide.background) } : undefined}
          data-zoom={camera.scale !== 1 ? camera.scale.toFixed(3) : undefined}
        >
        <StoryPage.Provider value={asStoryline && !reflow}>
        {slide.layers.map((layer, layerIndex) => {
          const layerVisible = runtime.isLayerVisible(layer.id);
          // Topmost visible modal layer: everything under it is dimmed and inert.
          // A layer that only blocks the base (Storyline's "prevent clicking")
          // makes the layers under it inert without the dimming.
          const modalIndex = slide.layers.reduce((acc, l, i) => ((l.modal || l.blockBase) && i > 0 && runtime.isLayerVisible(l.id) ? i : acc), -1);
          const dims = modalIndex > 0 && Boolean(slide.layers[modalIndex].modal);
          // "Hide objects on base layer" while such a layer shows. Kept in the
          // page (inert, invisible) so base media and timing carry on.
          const baseHidden = layerIndex === 0 && slide.layers.some((l, i) => i > 0 && l.hideBase && runtime.isLayerVisible(l.id));
          // Layers have their own clock, Storyline-style: it starts the moment
          // the layer is revealed (a hidden layer shown by a hotspot at t=5
          // plays its entrances THEN, not "already played at t=0"). Track the
          // reveal time per layer; hiding a layer resets it, so re-showing
          // replays its animations. The base layer stays on the slide clock.
          const reveals = layerRevealRef.current;
          if (layerIndex > 0) {
            if (layerVisible && !reveals.has(layer.id)) reveals.set(layer.id, layer.visibleByDefault ? 0 : t);
            else if (!layerVisible && reveals.has(layer.id)) reveals.delete(layer.id);
          }
          // Three clocks a layer can be on: the base slide clock (base layer),
          // its OWN TimelineClock (layer.timeline; the active one ticks, others
          // hold at 0), or the reveal-offset shim (plain layers).
          const ownTl = layerIndex > 0 ? layer.timeline : undefined;
          const layerClockT = ownTl
            ? (layer.id === activeTlLayerId ? layerT : 0)
            : layerIndex === 0 ? t : Math.max(0, t - (reveals.get(layer.id) ?? 0));
          const layerDur = ownTl
            ? Math.max(layer.id === activeTlLayerId ? layerDuration : 0, ownTl.duration || 1)
            : duration;
          // Everything on screen up to this layer, for words that take their
          // color from what is under them.
          const drawn = slide.layers.slice(0, layerIndex + 1).filter((l, i) => i === layerIndex || (!(i === 0 && baseHidden) && runtime.isLayerVisible(l.id))).flatMap((l) => l.blocks);
          return layerVisible ? (
            <div
              key={layer.id}
              className="player-layer slide-layer"
              data-layer-id={layer.id}
              style={baseHidden ? { visibility: 'hidden' } : undefined}
              {...(layerIndex < modalIndex || baseHidden || runtime.getLightbox() ? ({ inert: '', 'aria-hidden': true } as Record<string, unknown>) : {})}
            >
              {layerIndex === modalIndex && dims && <div className="player-modal-backdrop" />}
              {(reflow ? reflowOrder(layer.blocks).filter((b) => !isDecorative(b, slide) && !(settings.next.show && isPlainNextButton(b, slide, runtime.neighborSlideId(slide.id, 1)))) : focusSorted(layer.blocks, slide.focusOrder)).map((block) => {
                if (!runtime.isBlockVisible(block.id)) return null;
                // A zoom region only moves the camera; it draws nothing.
                if (block.type === 'zoomRegion') return null;
                // A custom focus order moves blocks in the page; their place
                // in the stack stays with z-index.
                const stackAt = slide.focusOrder?.length && !reflow ? layer.blocks.indexOf(block) + 1 : undefined;
                const def = BLOCKS[block.type];
                const pState = runtime.getBlockState(block.id);
                if (pState === 'hidden') return null;
                const disabled = pState === 'disabled';
                const acc = accessibilityFor(block);
                const control = block.type === 'button' ? (block.props as { control?: 'checkbox' | 'radio' }).control : undefined;
                // An answer to this slide's freeform question (pick one or pick
                // many). It reads as a radio button or check box, and stops
                // taking clicks once the question is finished.
                const choice = runtime.choiceRole(block.id);
                const choiceOpen = Boolean(choice) && !runtime.questionLocked();
                const answerMark = runtime.choiceIsRight(block.id);
                const clickable = !disabled && (runtime.blockHasInteractionTrigger(block.id) || choiceOpen || Boolean(block.stateStyles?.selected || block.stateStyles?.visited || block.buttonSet || control));
                // Check boxes, radio buttons and button set members say whether
                // they are on; a set member with no Selected look gets an outline.
                const toggles = clickable && Boolean(control || block.buttonSet || block.stateStyles?.selected);
                const on = pState === 'selected';
                const tState = hasTimeline || ownTl ? blockStateAt(layerClockT, ownTiming(block), layerDur, block.motion, a11yOn.reduceMotion) : null;
                const attachedAudio = block.audio?.src;
                const timedMedia = (hasTimeline || ownTl) && block.timing &&
                  (block.type === 'audio' || block.type === 'video' || Boolean(attachedAudio));
                // Effective style: persistent state first, transient pointer
                // states layered on top when interactive.
                // A button with no Hover, Down or Disabled look of its own gets
                // the default ones, the same that Save as Storyline writes.
                const looks = buttonStateStyles(block);
                let stateStyle: StateStyle | undefined =
                  pState.startsWith('custom:') ? block.customStates?.[pState.slice(7)]
                    : pState !== 'normal' ? looks?.[pState as 'selected' | 'visited' | 'disabled' | 'hover' | 'down'] : undefined;
                if (clickable && downId === block.id && looks?.down) stateStyle = looks.down;
                else if (clickable && hoverId === block.id && looks?.hover && pState === 'normal') stateStyle = looks.hover;
                const draggable = !reflow && !disabled && runtime.isDragSource(block.id);
                const dragOff = runtime.dragOffsetOf(block.id);
                const entrance = reflow && Boolean(block.timing?.animIn || block.timing?.animInStack?.length);
                const place = { x: block.x + (dragOff?.x ?? 0), y: block.y + (dragOff?.y ?? 0) };
                const timedStyle = tState ? styleFor(tState) : {};
                const revealed = seen.has(block.id) && (!tState || tState.present);
                return (
                  <div
                    key={block.id}
                    data-block-id={block.id}
                    data-model-id={block.storyId}
                    data-acc-text={block.storyId ? acc.label ?? block.accLabel : undefined}
                    className={`player-block ${block.storyId ? 'slide-object ' : ''}${clickable ? 'clickable' : ''}${(block.buttonSet || choice) && on && !block.stateStyles?.selected && !control ? ' set-selected' : ''}${answerMark === true ? ' q-right' : answerMark === false && (on || !choice) ? ' q-wrong' : ''}${draggable ? ' draggable' : ''}${kbDrag?.id === block.id ? ' dragging' : ''}${entrance ? ` rf-enter${revealed ? ' in' : ''}` : ''}`}
                    ref={entrance && !seen.has(block.id) ? (el) => { if (el) revealObserver.current?.observe(el); } : undefined}
                    style={reflow ? {
                      // One column: natural height, full width. Timed blocks fade
                      // in on schedule without shifting the layout.
                      ...(tState ? { ...(entrance ? {} : { opacity: tState.present ? tState.opacity : 0 }), pointerEvents: tState.present ? undefined : 'none' as const, visibility: tState.present ? undefined : 'hidden' as const } : {}),
                      ...(entrance && revealed ? { transitionDelay: `${seen.get(block.id) ?? 0}ms` } : {}),
                      ...(block.type === 'image' || block.type === 'video' ? { aspectRatio: `${block.w} / ${block.h}` } : {}),
                      ...(textPropsOf(block) ? { zoom: reflowFontScale(textPropsOf(block)!.fontSize ?? 16) } : {}),
                      ...((panel) => (panel ? { background: panel, padding: 12, borderRadius: 8 } : {}))(reflowPanel(block, slide, inkOn)),
                      ...(block.type === 'button' ? { minHeight: 48 } : {}),
                      ...(disabled ? { cursor: 'default' } : {})
                    } : {
                      left: place.x, top: place.y, width: block.w, height: block.h,
                      ...objectInk(block, drawn),
                      ...(stackAt !== undefined ? { zIndex: kbDrag?.id === block.id ? 999 : stackAt } : {}),
                      ...(draggable ? { touchAction: 'none' as const } : {}),
                      ...timedStyle,
                      // Storyline places an object with its transform.
                      ...(asStoryline ? { left: 0, top: 0, transform: `translate(${place.x}px, ${place.y}px)${timedStyle.transform ? ` ${timedStyle.transform}` : ''}` } : {}),
                      ...(stateStyle?.opacity !== undefined ? { opacity: stateStyle.opacity } : {}),
                      ...(disabled ? { cursor: 'default' } : {})
                    }}
                    tabIndex={clickable || draggable ? 0 : undefined}
                    role={choice ? choice : control && clickable ? control : clickable || draggable ? 'button' : undefined}
                    aria-checked={choice || (control && clickable) ? on : undefined}
                    aria-pressed={toggles && !control && !choice ? on : undefined}
                    aria-roledescription={draggable ? 'draggable' : undefined}
                    aria-disabled={disabled || (choice && !choiceOpen) || undefined}
                    aria-description={answerMark === true ? (choice ? L.correctAnswer : L.placedCorrectly) : answerMark === false && (on || !choice) ? (choice ? L.notCorrectAnswer : L.notPlacedCorrectly) : undefined}
                    aria-hidden={(acc.hidden && !draggable && !choice && !clickable && !takesKeyboard(block, (id) => runtime.blockHasInteractionTrigger(id))) || undefined}
                    aria-label={acc.label ?? ((clickable || draggable || choice) ? blockAccessibleName(block) : undefined)}
                    onKeyDown={
                      clickable || draggable
                        ? (e) => {
                            if (draggable && dragKey(e, block.id)) return;
                            if (!clickable) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              runtime.clickBlock(block.id);
                            }
                          }
                        : undefined
                    }
                    onPointerEnter={() => { setHoverId(block.id); runtime.hoverBlock(block.id); }}
                    onPointerLeave={() => { setHoverId((h) => (h === block.id ? null : h)); setDownId((d) => (d === block.id ? null : d)); runtime.leaveBlock(block.id); }}
                    onPointerDown={(e) => {
                      if (clickable) setDownId(block.id);
                      if (draggable && e.button === 0) {
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        const o = runtime.dragOffsetOf(block.id) ?? { x: 0, y: 0 };
                        dragRef.current = { id: block.id, sx: e.clientX, sy: e.clientY, ox: o.x, oy: o.y, moved: false };
                      }
                    }}
                    onPointerMove={draggable ? (e) => {
                      const d = dragRef.current;
                      if (!d || d.id !== block.id) return;
                      const dx = (e.clientX - d.sx) / scale;
                      const dy = (e.clientY - d.sy) / scale;
                      if (!d.moved && Math.hypot(dx, dy) < 4) return;
                      d.moved = true;
                      runtime.dragMove(block.id, { x: d.ox + dx, y: d.oy + dy }, dropTargetAt(e.clientX, e.clientY, block.id));
                    } : undefined}
                    onPointerUp={(e) => {
                      setDownId((d) => (d === block.id ? null : d));
                      const d = dragRef.current;
                      if (d && d.id === block.id) {
                        dragRef.current = null;
                        if (d.moved) { suppressClick.current = block.id; runtime.dropBlock(block.id, dropTargetAt(e.clientX, e.clientY, block.id)); }
                      }
                    }}
                    onClick={clickable ? () => { if (suppressClick.current === block.id) { suppressClick.current = null; return; } runtime.clickBlock(block.id); } : () => { suppressClick.current = null; }}
                    onDoubleClick={() => runtime.doubleClickBlock(block.id)}
                    onContextMenu={(e) => {
                      // Only swallow the browser menu when a trigger wants it.
                      if (!runtime.hasRightClickTrigger(block.id)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      runtime.rightClickBlock(block.id);
                    }}
                  >
                    {/* FX layer: GSAP emphasis writes transform HERE, on an
                        element React does not re-style every tick, so the
                        timeline transform on the wrapper never fights it. */}
                    <BlockFx emphasis={stateStyle?.emphasis ?? block.emphasis}>
                      <div
                        style={{ width: '100%', height: '100%', ...shadowStyle(block, stateStyle) }}
                        ref={(el) => {
                          if (timedMedia) {
                            // Media on an own-timeline layer syncs to the
                            // LAYER clock, not the base one.
                            (ownTl ? layerMediaRef : timedMediaRef).current.register(
                              block.id,
                              el?.querySelector('audio, video') ?? null,
                              block.timing!.start
                            );
                          }
                        }}
                      >
                        <Scaled scale={block.scale}><def.Runtime block={block} runtime={runtime} stateStyle={stateStyle} t={hasTimeline || ownTl ? layerClockT : undefined} tState={tState} /></Scaled>
                        {/* Block-attached audio (Add/Bake audio) rides the
                            same pipeline as audio blocks: TimedMedia drives
                            it when the block has a timeline bar; otherwise it
                            plays when the block appears. playAudio triggers
                            find it via the data-block-id query above. */}
                        {attachedAudio && (
                          <audio src={attachedAudio} preload="auto" autoPlay={!timedMedia} style={{ display: 'none' }} />
                        )}
                      </div>
                    </BlockFx>
                  </div>
                );
              })}
            </div>
          ) : null;
        })}
        </StoryPage.Provider>
        </div>
      </div>
      {/* Where Storyline scripts draw over the slide (lines between two
          objects, say). Not scaled: they work in screen pixels there. New for
          each slide, so a drawing leaves with its slide. */}
      {drawsOnPage && !reflow && (
        <div className="player-script-page">
          <div key={slide.id} className="slide-content" style={{ width: slide.width * scale, height: slide.height * scale }} />
        </div>
      )}
      {runtime.getLightbox() && <Lightbox runtime={runtime} slide={runtime.getLightbox()!} stageW={slide.width} stageH={slide.height} stageScale={reflow ? 1 : scale} />}
      {phone?.mode === 'fit' && !fitHintOff && (
        <div className="player-fit-hint" role="status">
          <span>{L.fitHint} <b>{L.fitHintTurn}</b>{L.fitHintPinch}</span>
          <button type="button" aria-label={L.dismiss} onClick={() => { setFitHintOff(true); try { sessionStorage.setItem('elearnforge.fitHint', '1'); } catch { /* private mode */ } }}>×</button>
        </div>
      )}
      {activeCue && (
        <div className="player-captions" aria-live="polite" style={captionCss(settings.captionStyle)}>
          <span>{activeCue.text}</span>
        </div>
      )}
      </div>
          <div className="player-chrome-bar slim" role="region" aria-label={L.courseControls}>
            {settings.progressBar && (
              <div className="player-course-progress" title={fmt(L.progressOf, { n: slideIndex + 1, total: slideTotal })}>
                <div className="player-course-progress-fill" style={{ width: `${((slideIndex + 1) / slideTotal) * 100}%` }} />
              </div>
            )}
            {(settings.navPosition ?? 'right') === 'left' && (
              <PlayerNavButtons runtime={runtime} project={project} slideIndex={slideIndex} settings={settings} onFinish={() => { setFinished(true); exitCourse(); }} />
            )}
            {(hasTimeline || activeTlLayerId) && (() => {
              // While an own-timeline layer is up, the transport reflects and
              // controls THAT layer's clock (Storyline behavior); otherwise
              // the base slide timeline.
              const onLayer = Boolean(activeTlLayerId);
              const uiT = onLayer ? layerT : t;
              const uiDur = onLayer ? Math.max(0.1, layerDuration) : duration;
              const uiPlaying = onLayer ? layerPlaying : playing;
              const uiClock = () => (onLayer ? layerClockRef.current : clockRef.current);
              // Per slide the seekbar is shown or hidden; whether it can be
              // dragged is a course-wide setting, as in Storyline.
              const seekMode = settings.seekbar === 'hidden' ? 'hide' : slide.nav?.seek ?? 'show';
              const seekDrag = settings.seekbar ?? 'drag';
              const seekLocked = seekDrag === 'readonly' || (seekDrag === 'afterComplete' && !completedSlidesRef.current.has(slide.id))
                || (onLayer && activeTlLayer?.allowSeek === false);
              return (
              <div className="player-controls">
                {onLayer && (
                  <span className="player-layer-chip" title="The seekbar is on this layer's timeline while the layer is open">
                    ⏱ {activeTlLayer!.name}
                  </span>
                )}
                {settings.playPause !== false && <button
                  className="player-play"
                  onClick={() => (uiPlaying ? uiClock()?.pause() : uiClock()?.play())}
                  aria-label={uiPlaying ? L.pause : L.play}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">{uiPlaying ? <><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></> : <path d="M8 5v14l11-7z" />}</svg>
                </button>}
                {settings.replay && <button className="player-play player-replay" onClick={() => { uiClock()?.seek(0); uiClock()?.play(); }} aria-label={L.replay} title={L.replay}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 4v6h6" /><path d="M4.6 14a8 8 0 1 0 1.6-7.8L4 10" /></svg>
                </button>}
                {seekMode !== 'hide' && <input
                  className="player-seek"
                  disabled={seekLocked}
                  aria-label={L.seek}
                  aria-valuetext={fmt(L.seekValue, { t: uiT.toFixed(1), d: uiDur.toFixed(1) })}
                  type="range"
                  min={0}
                  max={uiDur}
                  step={0.05}
                  value={Math.min(uiT, uiDur)}
                  onChange={(e) => uiClock()?.seek(Number(e.target.value))}
                />}
                <span className="player-time">
                  {uiT.toFixed(1)}s / {uiDur.toFixed(1)}s
                </span>
                {(settings.captionsButton ?? true) && cues.length > 0 && (
                  <button
                    className={`player-cc ${ccOn ? 'on' : ''}`}
                    onClick={() => setCcOn((c) => !c)}
                    aria-pressed={ccOn}
                    title={ccOn ? L.hideCaptions : L.showCaptions}
                  >
                    CC
                  </button>
                )}
              </div>
              );
            })()}
            {!(hasTimeline || activeTlLayerId) && !narrow && (
              // No timeline on this slide: keep the transport's place so the bar
              // does not change shape from slide to slide.
              <div className="player-controls idle" aria-hidden="true">
                <span className="player-play"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z" /></svg></span>
                <span className="player-seek-idle" />
              </div>
            )}
            {(settings.volume || settings.speed || settings.fullscreen || settings.accessibilityMenu) && (
              <div className="player-extras">
                {settings.accessibilityMenu && (
                  <div className="player-a11y">
                    <button className={`player-extra-btn${a11yOpen ? ' on' : ''}`} aria-expanded={a11yOpen} aria-controls="player-a11y-panel" aria-label={L.a11ySettings} title={L.a11ySettings} onClick={() => setA11yOpen((o) => !o)}>
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="16" cy="4" r="1" /><path d="m18 19 1-7-6 1" /><path d="m5 8 3-3 5.5 3-2.36 3.5" /><path d="M4.24 14.5a5 5 0 0 0 6.88 6" /><path d="M13.76 17.5a5 5 0 0 0-6.88-6" /></svg>
                    </button>
                    {a11yOpen && (
                      <div id="player-a11y-panel" className="player-a11y-panel" role="group" aria-label={L.a11ySettings} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setA11yOpen(false); } }}>
                        <label><input type="checkbox" checked={a11y.keyShortcuts} onChange={(e) => setA11y({ keyShortcuts: e.target.checked })} /> {L.keyShortcuts}</label>
                        <label><input type="checkbox" checked={a11y.reduceMotion} onChange={(e) => setA11y({ reduceMotion: e.target.checked })} /> {L.reduceMotion}</label>
                        <label><input type="checkbox" checked={a11y.bigCaptions} onChange={(e) => setA11y({ bigCaptions: e.target.checked })} /> {L.largerCaptions}</label>
                        <label className="player-a11y-select">{L.textSize}
                          <select value={a11y.textSize} onChange={(e) => setA11y({ textSize: Number(e.target.value) })}>
                            {TEXT_SIZES.map((n) => <option key={n} value={n}>{Math.round(n * 100)}%</option>)}
                          </select>
                        </label>
                        <label><input type="checkbox" checked={a11y.textSpacing} onChange={(e) => setA11y({ textSpacing: e.target.checked })} /> {L.textSpacing}</label>
                        {hasMusic && <label><input type="checkbox" checked={a11y.backgroundAudio} onChange={(e) => setA11y({ backgroundAudio: e.target.checked })} /> {L.backgroundAudio}</label>}
                      </div>
                    )}
                  </div>
                )}
                {settings.volume && (
                  <>
                    <button className={`player-extra-btn${muted ? ' on' : ''}`} onClick={() => setMuted((m) => !m)} aria-pressed={muted} aria-label={muted ? L.unmute : L.mute} title={muted ? L.unmute : L.mute}>
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z" />{muted ? <><line x1="22" y1="9" x2="16" y2="15" /><line x1="16" y1="9" x2="22" y2="15" /></> : <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />}</svg>
                    </button>
                    <input className="player-volume" type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label={L.volume} aria-valuetext={`${Math.round((muted ? 0 : volume) * 100)}%`} onChange={(e) => { const v = Number(e.target.value); setVolume(v); setMuted(v === 0); }} />
                  </>
                )}
                {settings.speed && (
                  <select className="player-speed" aria-label={L.speed} value={String(rate)} onChange={(e) => setRate(Number(e.target.value))}>
                    {[0.75, 1, 1.25, 1.5, 2].map((r) => <option key={r} value={String(r)}>{r}x</option>)}
                  </select>
                )}
                {settings.fullscreen && typeof document !== 'undefined' && document.fullscreenEnabled && (
                  <button className="player-extra-btn" aria-label={isFull ? L.exitFullScreen : L.fullScreen} title={isFull ? L.exitFullScreen : L.fullScreen} onClick={() => {
                    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                    else containerRef.current?.requestFullscreen().catch(() => {});
                  }}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{isFull ? <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" /> : <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />}</svg>
                  </button>
                )}
              </div>
            )}
            {(settings.titlePosition ?? 'bottom') === 'bottom' && (
              <div className="player-hud">
                <span className="player-hud-title">{project.title}</span>
                <span className="player-hud-slide">
                  {slide.name} ({slideIndex + 1}/{slideTotal})
                </span>
              </div>
            )}
            {(settings.navPosition ?? 'right') === 'right' && (
              <div style={{ marginLeft: 'auto' }}>
                <PlayerNavButtons runtime={runtime} project={project} slideIndex={slideIndex} settings={settings} onFinish={() => { setFinished(true); exitCourse(); }} />
              </div>
            )}
          </div>
        </main>
        {reviewOn && (
          <aside className="player-dock review-dock" aria-label="Review">
            <ReviewPanel review={review} slide={slide} slideNumber={slideIndex + 1} />
          </aside>
        )}
        {debug && debugPanel && (
          // Preview panels dock beside the slide, which shrinks to fit,
          // instead of covering it.
          <aside className="player-dock" aria-label="Preview tools">
            {debugPanel === 'console' && (
              <JsConsole entries={jsLog} onRun={(code) => runConsoleInput(code, createForge(runtime), gsap, createSlApi({ runtime, stage: () => stageAnimRef.current }))} onClear={() => setJsLog([])} onClose={() => setDebugPanel(null)} />
            )}
            {debugPanel === 'why' && (
              <WhyPanel project={project} runtime={runtime} onClose={() => setDebugPanel(null)} onOpenTrigger={onOpenTrigger && ((slideId, triggerId) => onOpenTrigger(authoredSlideId(authored, slideId), authoredTriggerId(authored, triggerId)))} />
            )}
            {showInspector && (
              <div className="player-inspector" role="dialog" aria-label="State inspector">
                <div className="player-inspector-head">
                  <span>Live values</span>
                  <button className="player-info-close" aria-label="Close" onClick={() => setDebugPanel(null)}>×</button>
                </div>
                <div className="player-inspector-body">
                  <div className="player-inspector-section">Variables</div>
                  {inspectorVars.length === 0 && <div className="player-inspector-empty">No variables.</div>}
                  {inspectorVars.map((v) => (
                    <div key={v.id} className="player-inspector-row">
                      <span className="player-inspector-name" title={v.name}>%{v.name}%</span>
                      <span className={`player-inspector-val val-${v.type}`}>
                        {typeof v.value === 'boolean' ? (v.value ? 'true' : 'false') : String(v.value)}
                      </span>
                    </div>
                  ))}
                  <div className="player-inspector-section">Block states — {slide.name}</div>
                  {inspectorBlocks.length === 0 && <div className="player-inspector-empty">No stateful blocks on this slide.</div>}
                  {inspectorBlocks.map((b) => (
                    <div key={b.id} className="player-inspector-row">
                      <span className="player-inspector-name" title={b.id}>{b.name}</span>
                      <span className={`player-inspector-val state-${b.state}`}>{b.state}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}


// Asks a returning learner whether to pick up where they left off. The
// slide behind it waits (its timeline is paused) until they answer.
function ResumePrompt({ labels: L, onResume, onRestart }: { labels: Labels; onResume: () => void; onRestart: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref);
  useEffect(() => { ref.current?.querySelector<HTMLButtonElement>('button')?.focus(); }, []);
  return (
    <div className="player-resume-backdrop">
      <div className="player-resume" ref={ref} role="dialog" aria-modal="true" aria-labelledby="player-resume-title">
        <h2 id="player-resume-title">{L.welcomeBack}</h2>
        <p>{L.resumeQuestion}</p>
        <div className="player-resume-actions">
          <button className="player-chrome-btn accent" onClick={onResume}>{L.resume}</button>
          <button className="player-chrome-btn" onClick={onRestart}>{L.startOver}</button>
        </div>
      </div>
    </div>
  );
}

// The Resources / Glossary side panel: closes on Escape, keeps keyboard focus
// inside while open and returns it to the button that opened it.
function InfoPanelShell({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="player-info-panel" ref={ref} role="dialog" aria-label={label}>
      {children}
    </div>
  );
}

const clockText = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

// A timed quiz's clock, and the word that its time ran out. The readout is
// a timer (not announced as it ticks); "one minute left" and "time is up"
// are spoken once each.
function QuizClock({ runtime, labels, format }: { runtime: Runtime; labels: Labels; format: 'remaining' | 'elapsed' | 'totalElapsed' | 'none' }) {
  const timer = runtime.quizTimer();
  const up = runtime.timeUp();
  const low = Boolean(timer && timer.leftMs <= 60000 && timer.limitMs > 60000);
  const used = timer ? clockText(Math.floor(timer.elapsedMs / 1000) * 1000) : '';
  const shown = !timer ? '' : format === 'elapsed' ? used : format === 'totalElapsed' ? `${used} / ${clockText(timer.limitMs)}` : clockText(timer.leftMs);
  const name = !timer ? '' : fmt(format === 'remaining' ? labels.timeLeft : labels.timeUsed, { time: shown });
  return (
    <>
      {timer && format !== 'none' && (
        <div className={`player-quiz-timer${low ? ' low' : ''}`} role="timer" aria-label={`${timer.name}. ${name}`}>
          <span aria-hidden="true">{shown}</span>
        </div>
      )}
      <div className="sr-only player-quiz-timer-say" role="status">{low ? labels.oneMinuteLeft : ''}</div>
      <div className={`player-time-up${up ? ' on' : ''}`} role="alert">{up ? `${up.name}: ${labels.timeUp}` : ''}</div>
    </>
  );
}

const inkOn = (ink: string, on: string): number => {
  const a = parseHex(ink), b = parseHex(on);
  return a && b ? contrast(a, b) : 21;
};

/* Phone column: a picture that covers the whole slide is left out of the
   column, so paint it behind the column instead. Keeps white text readable. */
function reflowBackdrop(slide: Slide): React.CSSProperties {
  const base = slide.layers[0];
  const pic = base?.blocks.find((b) => b.type === 'image' && isBackdrop(b, slide));
  const src = pic ? (pic.props as { src?: string }).src : undefined;
  if (!src) return {};
  return { backgroundImage: `url("${src.replace(/"/g, '%22')}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
}
