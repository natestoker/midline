import { languageStatus, sourceView } from '../engine/languages';
import { accessibilityFor } from '../runtime/accessibility';
import { phoneLayoutFor } from '../runtime/phoneLayout';
import { resolveMasters } from '../engine/masters';
import { drawsAgain, expandDraws, redrawBank, redrawMembers } from '../engine/redraws';
import { bankWant } from '../engine/banks';
import { sceneGroups } from '../engine/scenes';
import type { Block, GroupProps, MarkerProps, Project, Slide } from '../schema/types';
import { GRADED_BLOCK_TYPES, blendParts, gradedBlockIds, completionNeedsPass, isBlended, passingScoreOf, quizSlideIds } from '../engine/scoring';
import { projectTriggerIssues } from '../engine/validate';
import { logicFindings } from '../engine/logicGuard';
import { questionProblems } from '../engine/slideQuestion';
import type { TriggerIssue } from '../engine/validate';
import { encodeResume } from '../tracking/adapter';
import { KEY_SIZE } from '../engine/resumeKeys';
import type { CompactResume } from '../tracking/adapter';
import { isCompressible } from './compress';
import { contrast, parseHex } from '../shared/accent';
import { lowContrastText } from './contrastCheck';
import { accessChecks } from './accessChecks';
import { canFix, type FixOp } from './accessFixes';
import { resolveThemeRefs } from '../shared/theme';
import { blockDisplayName } from '../shared/blockName';
import { labelText, linkAddress, slideLink, slideLinksIn, wordsAt } from '../shared/links';
import { hasPosition } from '../blocks/model3d/shared';

// Pre-publish checks and a size estimate, shown in the Publish dialog.
// Errors block publishing (the course would be broken); warnings do not.

// A question, or something with a click trigger; a group counts for what is in it.
function usedByLearner(b: Block, s: Slide): boolean {
  if ((GRADED_BLOCK_TYPES as readonly string[]).includes(b.type) || b.type === 'textEntry' || b.type === 'hotspot') return true;
  if (s.triggers.some((t) => t.sourceBlockId === b.id && t.event === 'onClick')) return true;
  return b.type === 'group' && (b.props as GroupProps).blocks.some((x) => usedByLearner(x, s));
}

export type Severity = 'error' | 'warn' | 'pass';

export interface Check {
  sev: Severity;
  title: string;
  detail?: string;
  // Where the Fix button takes the author.
  fix?: { label: string; slideId: string; blockId?: string; triggerId?: string };
  // When one check covers several objects, each of them, so a list can show
  // and fix them one at a time. `label` is the object's name for people.
  // op: the one-click fix for that object, only when the answer is certain.
  // review: the key that marks it as fine, when only the author can say.
  items?: { slideId: string; blockId: string; label: string; triggerId?: string; op?: FixOp; review?: string }[];
  // The same for a check about the whole course.
  op?: FixOp;
  opLabel?: string;
  review?: string;
  // A dialog or a Course settings page that helps with it.
  tool?: { id: 'aiAlt'; label: string };
  settings?: { section: 'quizzes'; label: string };
  // A "Compress" button: the project path of the media file to shrink.
  compress?: { path: (string | number)[]; mime: string };
}

export interface SizePart { label: string; bytes: number; color: string }

export const SIZE_LIMIT_BYTES = 100 * 1024 * 1024;
const BIG_MEDIA_BYTES = 10 * 1024 * 1024;
const SCORM12_SUSPEND_CAP = 4096;
// SCORM 2004 2nd edition; 3rd and 4th keep 64,000.
const SCORM2004_2ND_SUSPEND_CAP = 4000;

function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) =>
    b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]
  );
}
// The words Insert puts in, as long as nobody changed them.
const SAMPLE_WORDS: Partial<Record<Block['type'], string>> = {
  multipleChoice: 'Which option is correct?', matching: 'Match each item to its pair.', fillBlank: 'The capital of France is ___.',
  dragDrop: 'Drag each item to the correct group.', sequence: 'Put the steps in the correct order.', statement: 'A statement heading'
};
function hasSampleWords(b: Block): boolean {
  const p = b.props as { question?: string; heading?: string; html?: string };
  if (b.type === 'text') return (p.html ?? '').replace(/<[^>]+>/g, '').trim() === 'Type your text here';
  const words = SAMPLE_WORDS[b.type];
  return !!words && (p.question ?? p.heading) === words;
}
const slideBlocks = (s: Slide) => s.layers.flatMap((l) => walk(l.blocks));

export interface Media { kind: 'media' | 'image' | 'font' | 'model'; bytes: number; slideIndex: number | null; mime: string; path: (string | number)[] }

// Every embedded file travels as a data URL inside the project JSON, so the
// size of the package is mostly the length of those strings.
export function collectMedia(project: Project): { media: Media[]; dataBytes: number } {
  const media: Media[] = [];
  let dataBytes = 0;
  const visit = (v: unknown, slideIndex: number | null, path: (string | number)[], inModel = false) => {
    if (typeof v === 'string') {
      if (v.startsWith('data:')) {
        const mime = v.slice(5, v.indexOf(';') > 0 ? v.indexOf(';') : v.indexOf(',')) || 'application/octet-stream';
        const kind = inModel && !mime.startsWith('image/') ? 'model'
          : mime.startsWith('image/') ? 'image' : mime.startsWith('audio/') || mime.startsWith('video/') ? 'media' : mime.includes('font') ? 'font' : 'media';
        media.push({ kind, bytes: v.length, slideIndex, mime, path });
        dataBytes += v.length;
      }
      return;
    }
    if (Array.isArray(v)) { v.forEach((x, i) => visit(x, slideIndex, [...path, i], inModel)); return; }
    if (v && typeof v === 'object') {
      const model = inModel || (v as { type?: unknown }).type === 'model3d';
      for (const [k, x] of Object.entries(v)) visit(x, slideIndex, [...path, k], model);
    }
  };
  project.slides.forEach((s, i) => visit(s, i, ['slides', i]));
  for (const [k, v] of Object.entries(project)) if (k !== 'slides') visit(v, null, [k]);
  return { media, dataBytes };
}

export function sizeEstimate(shown: Project, runtimeBytes: number, engineBytes = 0): { parts: SizePart[]; total: number } {
  const project = sourceView(shown);
  const { media, dataBytes } = collectMedia(project);
  const sum = (k: Media['kind']) => media.filter((m) => m.kind === k).reduce((a, m) => a + m.bytes, 0);
  const json = JSON.stringify(project).length;
  const parts: SizePart[] = [
    { label: 'Video and audio', bytes: sum('media'), color: '#3dd97a' },
    { label: 'Images', bytes: sum('image'), color: '#6fb3f2' },
    { label: 'Fonts', bytes: sum('font'), color: '#c79bf2' },
    { label: 'Player runtime', bytes: runtimeBytes, color: '#f2b84b' },
    ...(sum('model') || engineBytes ? [{ label: '3D models and engine', bytes: sum('model') + engineBytes, color: '#f28b6f' }] : []),
    { label: 'Slides and data', bytes: Math.max(0, json - dataBytes), color: '#8a919c' }
  ];
  return { parts, total: parts.reduce((a, p) => a + p.bytes, 0) };
}

export const formatBytes = (n: number): string =>
  n <= 0 ? '0 KB' : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

// Which slides a learner can get to, starting from slide 1.
export function unreachableSlides(authored: Project): Slide[] {
  const project = resolveMasters(authored);
  const slides = project.slides;
  const player = project.player;
  if (player?.menu?.show && !player.menu.locked) return [];
  const idx = new Map(slides.map((s, i) => [s.id, i]));
  const seen = new Set<number>([0]);
  const queue = [0];
  const anyScript = (s: Slide) => s.triggers.some((t) => t.actions.some((a) => a.type === 'executeJs'));
  while (queue.length) {
    const i = queue.shift()!;
    const s = slides[i];
    const next: number[] = [];
    const nextBtn = s.nav?.next !== 'hide' && (s.nav?.next === 'show' || player?.next?.show !== false);
    const backBtn = s.nav?.back !== 'hide' && (s.nav?.back === 'show' || player?.back?.show !== false);
    if (nextBtn || s.timeline?.autoAdvance) next.push(i + 1);
    if (backBtn) next.push(i - 1);
    for (const t of s.triggers) for (const a of t.actions) {
      if (a.type === 'goToSlide' && idx.has(a.slideId)) next.push(idx.get(a.slideId)!);
      if (a.type === 'goToScene') {
        const first = sceneGroups(project).find((g) => g.scene?.id === a.sceneId)?.slides[0];
        if (first && idx.has(first.id)) next.push(idx.get(first.id)!);
      }
      if (a.type === 'nextSlide') next.push(i + 1);
      if (a.type === 'prevSlide') next.push(i - 1);
    }
    for (const to of slideLinksIn(s.layers)) {
      if (to === 'next') next.push(i + 1);
      else if (to === 'previous') next.push(i - 1);
      else if (idx.has(to.slideId)) next.push(idx.get(to.slideId)!);
    }
    // Author scripts can go anywhere; assume they do rather than cry wolf.
    if (anyScript(s)) slides.forEach((_, k) => next.push(k));
    for (const n of next) if (n >= 0 && n < slides.length && !seen.has(n)) { seen.add(n); queue.push(n); }
  }
  return slides.filter((_, i) => !seen.has(i));
}

function suspendEstimate(authored: Project): number {
  const project = expandDraws(authored);
  const graded = gradedBlockIds(project).length;
  const state: CompactResume = {
    v: 2,
    si: project.slides.length - 1,
    n: [project.slides.length, graded],
    vw: '1'.repeat(project.slides.length),
    // Worst case: every question answered and every variable off its default.
    an: '1'.repeat(graded),
    at: '1'.repeat(graded),
    sc: 100,
    vr: Object.fromEntries(project.variables.map((v) => [v.name, v.type === 'string' ? 'xxxxxxxxxx' : v.type === 'number' ? 99999 : !v.defaultValue]))
  };
  return JSON.stringify(state).length;
}

// The keys that carry progress into a changed course go first when space runs
// out (see encodeResume).
function republishNote(authored: Project, used: number): string {
  const project = expandDraws(authored);
  const keys = KEY_SIZE * (project.slides.length + gradedBlockIds(project).length) + 60;
  return used + keys > 4000 ? ' If you change the slides and publish again, learners who are partway through may keep only their current slide and score.' : '';
}

// How many slides each learner's run holds: lightbox slides and the bank
// slides a learner isn't drawn are not in it.
export function learnerSlideCount(authored: Project): number {
  const project = expandDraws(resolveMasters(authored));
  const lightbox = new Set(project.slides.filter((s) => s.lightbox).map((s) => s.id));
  const exists = new Set(project.slides.map((s) => s.id));
  const claimed = new Set<string>();
  let left = 0;
  for (const bank of project.banks ?? []) {
    const members = bank.slideIds.filter((id) => exists.has(id) && !lightbox.has(id) && !claimed.has(id));
    members.forEach((id) => claimed.add(id));
    const want = bankWant(bank, members);
    left += members.length - Math.min(members.length, want);
  }
  return Math.max(1, project.slides.length - lightbox.size - left);
}

export function runChecks(open: Project, target: string): Check[] {
  const authored = sourceView(open);
  // Checks read the course the way it plays: masters folded into slides.
  // Theme color references are read as the colors they show.
  const project = resolveThemeRefs(resolveMasters(authored), authored.theme);
  const out: Check[] = [];
  const n = (i: number) => i + 1;
  const slideNo = (id: string) => n(project.slides.findIndex((s) => s.id === id));
  const tracked = target === 'scorm12' || target === 'scorm2004' || target === 'xapi' || target === 'cmi5' || target === 'aicc';
  const mode = project.completion?.mode ?? 'allSlides';

  // Zoom regions that can never zoom.
  project.slides.forEach((slide, i) => {
    const onBase = (slide.layers[0]?.blocks ?? []).filter((b) => b.type === 'zoomRegion');
    const elsewhere = slide.layers.slice(1).flatMap((l) => l.blocks).filter((b) => b.type === 'zoomRegion');
    if (onBase.length && !slide.timeline) {
      out.push({ sev: 'warn', title: `Slide ${n(i)}: the zoom region never plays`, detail: 'A zoom region follows the slide timeline, and this slide has none. Give the slide a timeline length, or delete the zoom region.', fix: { label: 'Go to slide', slideId: slide.id, blockId: onBase[0].id } });
    }
    if (elsewhere.length) {
      out.push({ sev: 'warn', title: `Slide ${n(i)}: a zoom region is on a layer`, detail: 'Zoom regions only work on the base layer. Move it there, or delete it.', fix: { label: 'Go to slide', slideId: slide.id, blockId: elsewhere[0].id } });
    }
  });

  // 1. Triggers that point at things that no longer exist.
  const issues: TriggerIssue[] = projectTriggerIssues(project);
  const byTrigger = new Map<string, TriggerIssue[]>();
  for (const is of issues) byTrigger.set(is.triggerId, [...(byTrigger.get(is.triggerId) ?? []), is]);
  const shown = [...byTrigger.entries()].slice(0, 6);
  for (const [tid, list] of shown) {
    const deleted = list.find((x) => x.missing === 'deleted');
    const first = deleted ?? list[0];
    const slide = project.slides.find((s) => s.id === first.slideId)!;
    out.push({
      sev: deleted ? 'error' : 'warn',
      title: deleted ? `Trigger points at a deleted ${first.kind}` : 'Trigger is missing a target',
      detail: `Slide ${slideNo(slide.id)} · ${first.message}`,
      fix: { label: 'Open trigger', slideId: slide.id, triggerId: tid }
    });
  }
  // A trigger with nothing in it. Not onNext and onBack: an empty one there
  // holds the learner on the slide, which some authors want.
  const empty = project.slides.flatMap((s) => s.triggers.filter((t) => t.enabled !== false && !t.actions.length && t.event !== 'onNext' && t.event !== 'onBack' && !byTrigger.has(t.id)).map((t) => ({ s, t })));
  if (empty.length) {
    out.push({
      sev: 'warn',
      title: empty.length === 1 ? 'A trigger does nothing' : `${empty.length} triggers do nothing`,
      detail: `Slide ${slideNo(empty[0].s.id)} · It has no action yet. Add one, or delete the trigger.`,
      fix: { label: 'Open trigger', slideId: empty[0].s.id, triggerId: empty[0].t.id }
    });
  }
  if (byTrigger.size > shown.length) {
    out.push({ sev: 'warn', title: `${byTrigger.size - shown.length} more triggers need attention`, detail: 'Fix the ones above, then check again.' });
  }

  // 1b. Logic Guard: triggers that are valid but won't do what was meant.
  const logic = logicFindings(project);
  for (const f of logic.slice(0, 8)) {
    out.push({
      sev: 'warn',
      title: f.title,
      detail: f.detail,
      fix: { label: f.triggerId ? 'Open trigger' : 'Go to slide', slideId: f.slideId, triggerId: f.triggerId }
    });
  }
  if (logic.length > 8) {
    out.push({ sev: 'warn', title: `${logic.length - 8} more trigger logic warnings`, detail: 'Fix the ones above, then check again.' });
  }

  // 1c. Freeform questions (Slide.question) that can't be answered or graded.
  project.slides.forEach((slide, i) => {
    if (!slide.question) return;
    const problems = questionProblems(slide);
    if (problems.length) {
      out.push({ sev: 'warn', title: `Slide ${i + 1}: the question is not ready`, detail: `${problems.map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join('. ')}. Open the slide's Question settings.`, fix: { label: 'Go to slide', slideId: slide.id } });
    }
    const ownSubmit = slide.triggers.some((t) => t.enabled !== false && t.actions.some((a) => a.type === 'submitQuestion'));
    if (slide.question.kind !== 'shortcutKey' && !ownSubmit && (slide.nav?.submit === 'hide' || slide.nav?.submit === 'disable')) {
      out.push({ sev: 'warn', title: `Slide ${i + 1}: the question can't be submitted`, detail: 'The Submit button is off on this slide and no object submits the question. Show Submit, or give an object the action "submit this slide\'s question".', fix: { label: 'Go to slide', slideId: slide.id } });
    }
  });

  // 1c. "Number of slides viewed" asking for more than a learner can see.
  if (tracked && mode === 'slideCount') {
    const can = learnerSlideCount(project);
    const want = project.completion?.slidesToView ?? can;
    if (want > can) out.push({ sev: 'warn', title: 'Slides to view is more than a learner sees', detail: `Completion asks for ${want} slides, but each learner gets ${can} (lightbox slides and undrawn bank slides don't count). The course will complete after ${can}.` });
  }

  // 1d. Objects still as they came from Insert: no file chosen, or the sample
  // words still there. Easy to miss, since the editor fills the gap.
  const NEEDS_FILE: Partial<Record<Block['type'], string>> = { image: 'picture', video: 'video', audio: 'sound', model3d: '3D model', panorama: '360 picture' };
  const listed = (title: string, detail: string, found: { s: Slide; b: Block }[]) => {
    if (!found.length) return;
    out.push({
      sev: 'warn', title, detail: `${found.slice(0, 3).map((f) => `Slide ${slideNo(f.s.id)}: ${blockDisplayName(f.b)}`).join(', ')}${found.length > 3 ? ` and ${found.length - 3} more` : ''}. ${detail}`,
      fix: { label: 'Go to object', slideId: found[0].s.id, blockId: found[0].b.id },
      items: found.map((f) => ({ slideId: f.s.id, blockId: f.b.id, label: blockDisplayName(f.b) }))
    });
  };
  const objects = project.slides.filter((s) => !s.master).flatMap((s) => slideBlocks(s).map((b) => ({ s, b })));
  const noFile = objects.filter(({ b }) => NEEDS_FILE[b.type] && !(b.props as { src?: string }).src);
  listed(noFile.length === 1 ? `A ${NEEDS_FILE[noFile[0].b.type]} has no file` : `${noFile.length} pictures, videos or sounds have no file`, 'Learners see nothing there. Add the file, or delete the object.', noFile);
  const sample = objects.filter(({ b }) => hasSampleWords(b));
  listed(sample.length === 1 ? 'An object still has its sample words' : `${sample.length} objects still have their sample words`, 'Learners would read them as they are.', sample);

  // 1e. A button nothing is wired to. Quiet about anything that could be on
  // purpose: check boxes, button sets, a selected look, a group with the
  // trigger, quiz answers, and buttons that author code finds by itself.
  const idle: { s: Slide; b: Block }[] = [];
  for (const s of project.slides) {
    if (s.master) continue;
    const wired = JSON.stringify([s.triggers, s.question ?? null]);
    if (wired.includes('"type":"executeJs"') || slideBlocks(s).some((b) => b.type === 'code')) continue;
    const look = (blocks: Block[], inWired: boolean) => blocks.forEach((b) => {
      const on = inWired || wired.includes(`"${b.id}"`);
      if (b.type === 'button' && !on && !b.buttonSet && !(b.props as { control?: unknown }).control && !b.stateStyles?.selected) idle.push({ s, b });
      const kids = b.type === 'group' ? (b.props as { blocks: Block[] }).blocks : [];
      look(kids, on);
    });
    s.layers.forEach((l) => look(l.blocks, false));
  }
  listed(idle.length === 1 ? 'A button does nothing' : `${idle.length} buttons do nothing`, 'Give it a trigger, so something happens when a learner clicks it.', idle);

  // 2. Images with no alt text. A picture with no words is treated as
  // decorative: the player hides it from screen readers and Storyline gets
  // acc="false", so nothing is flagged. Authors add alt text where it matters.
  let decorative = 0;
  let described = 0;
  for (const s of project.slides) {
    for (const b of slideBlocks(s)) {
      if (b.type !== 'image' || !(b.props as { src?: string }).src) continue;
      if (accessibilityFor(b).hidden) decorative++;
      else described++;
    }
  }
  if (decorative + described > 0) {
    out.push({ sev: 'pass', title: decorative ? `${described} image${described === 1 ? ' has' : 's have'} alt text, ${decorative} treated as decorative` : 'All images have alt text' });
  }

  // 2a. 3D models and 360-degree pictures with no description. The model is a picture a screen
  // reader cannot see; the description is all it has to say.
  const noDesc: { slide: Slide; block: Block }[] = [];
  for (const s of project.slides) {
    for (const b of slideBlocks(s)) {
      const p = b.props as { src?: string; alt?: string };
      if ((b.type === 'model3d' || b.type === 'panorama') && p.src && !p.alt?.trim() && b.aria !== 'exclude' && !b.accLabel?.trim()) noDesc.push({ slide: s, block: b });
    }
  }
  if (noDesc.length) {
    out.push({
      sev: 'warn',
      title: `${noDesc.length} ${noDesc.every((x) => x.block.type === 'model3d') ? '3D model' : noDesc.every((x) => x.block.type === 'panorama') ? '360-degree picture' : '3D model or 360-degree picture'}${noDesc.length === 1 ? '' : 's'} without a description`,
      detail: noDesc.slice(0, 3).map((x) => `Slide ${slideNo(x.slide.id)}`).join(', ') + `. Say what ${noDesc.length === 1 ? 'it shows' : 'each one shows'}, for screen reader users.`,
      fix: { label: 'Add a description', slideId: noDesc[0].slide.id, blockId: noDesc[0].block.id }
    });
  }

  // 2a2. 3D hotspots with no place on the model (an AI step that left the
  // position out). They are not shown, so learners can never open them.
  const unplaced: { slide: Slide; block: Block; n: number }[] = [];
  for (const s of project.slides) {
    for (const b of slideBlocks(s)) {
      if (b.type !== 'model3d') continue;
      const hs = (b.props as { hotspots?: { position?: unknown }[] }).hotspots ?? [];
      const n = hs.filter((h) => !hasPosition(h)).length;
      if (n) unplaced.push({ slide: s, block: b, n });
    }
  }
  if (unplaced.length) {
    const n = unplaced.reduce((t, x) => t + x.n, 0);
    out.push({
      sev: 'warn',
      title: `${n} 3D hotspot${n === 1 ? ' has' : 's have'} no place on the model`,
      detail: unplaced.slice(0, 3).map((x) => `Slide ${slideNo(x.slide.id)}`).join(', ') + '. They are not shown, so learners cannot open them. Delete them and add them again on the model, or ask the AI assistant to put them on their parts.',
      fix: { label: 'Go to the model', slideId: unplaced[0].slide.id, blockId: unplaced[0].block.id }
    });
  }

  // 2b. Videos with no captions (WCAG 1.2.2).
  const noCaptions: { slide: Slide; block: Block }[] = [];
  for (const s of project.slides) {
    for (const b of slideBlocks(s)) {
      const v = b.props as { src?: string; captionsVtt?: string };
      if (b.type === 'video' && v.src && !v.captionsVtt?.trim()) noCaptions.push({ slide: s, block: b });
    }
  }
  if (noCaptions.length) {
    out.push({
      sev: 'warn',
      title: `${noCaptions.length} video${noCaptions.length === 1 ? '' : 's'} without captions`,
      detail: noCaptions.slice(0, 3).map((x) => `Slide ${slideNo(x.slide.id)}`).join(', ') + '. Captions are needed for learners who are deaf or hard of hearing.',
      fix: { label: 'Add captions', slideId: noCaptions[0].slide.id, blockId: noCaptions[0].block.id }
    });
  }

  // 2b2. Narrated slides with no captions (WCAG 1.2.2). Narration is the
  // slide's own narration or a hidden audio track on its timeline; a short
  // sound effect on a visible audio object is not counted.
  const silent = project.slides.filter((s) => !s.timeline?.captionsVtt?.trim() && (
    Boolean(s.timeline?.narrationSrc) ||
    (s.layers[0]?.blocks ?? []).some((b) => b.type === 'audio' && b.timing && (b.props as { src?: string; hideInPlayer?: boolean }).src && (b.props as { hideInPlayer?: boolean }).hideInPlayer)
  ));
  if (silent.length) {
    out.push({
      sev: 'warn',
      title: `${silent.length} narrated slide${silent.length === 1 ? ' has' : 's have'} no captions`,
      detail: silent.slice(0, 3).map((x) => `Slide ${slideNo(x.id)}`).join(', ') + '. Captions are needed for learners who are deaf or hard of hearing. Open the slide\'s Captions settings to generate them from the narration.',
      fix: { label: 'Go to slide', slideId: silent[0].id }
    });
  }

  // 2c. Clickable objects a screen reader can only call "Hotspot".
  const unnamed: { slide: Slide; block: Block }[] = [];
  for (const s of project.slides) {
    const sources = new Set(s.triggers.filter((t) => t.sourceBlockId && /^on(Click|DoubleClick)$/.test(t.event)).map((t) => t.sourceBlockId!));
    for (const b of slideBlocks(s)) {
      if (!sources.has(b.id) || b.aria === 'exclude') continue;
      const text = b.type === 'button' ? String((b.props as { label?: string }).label ?? '').trim()
        : b.type === 'image' ? String((b.props as { alt?: string }).alt ?? '').trim() : '';
      if (!b.name?.trim() && !b.accLabel?.trim() && !text) unnamed.push({ slide: s, block: b });
    }
  }
  if (unnamed.length) {
    out.push({
      sev: 'warn',
      title: `${unnamed.length} clickable object${unnamed.length === 1 ? ' has' : 's have'} no name`,
      detail: unnamed.slice(0, 3).map((x) => `Slide ${slideNo(x.slide.id)}`).join(', ') + '. A screen reader can only say "' + (unnamed[0].block.type === 'hotspot' ? 'Hotspot' : unnamed[0].block.type) + '". Give each a Name or a screen-reader label.',
      fix: { label: 'Name it', slideId: unnamed[0].slide.id, blockId: unnamed[0].block.id }
    });
  }

  // Sound that starts by itself needs a way to stop it (WCAG 1.4.2).
  const music = project.backgroundAudio;
  if (music?.tracks.length && !music.off && music.autoplay && !project.player?.volume && !project.player?.accessibilityMenu) {
    out.push({
      sev: 'warn',
      title: 'Background audio has no visible off switch',
      detail: 'It starts with the course, and the player shows neither a volume control nor the accessibility menu. Turn one on under Course settings, Player, so learners can stop it.',
      op: { kind: 'player', set: { volume: true } },
      opLabel: 'Show the volume control'
    });
  }

  // 3. Big embedded files.
  // Media is counted where it is stored (a master's picture once), and the
  // path has to be one into the project the author is editing.
  const { media } = collectMedia(authored);
  for (const m of media.filter((x) => x.bytes >= BIG_MEDIA_BYTES).slice(0, 3)) {
    out.push({
      sev: 'warn',
      title: 'Large media file',
      detail: `${m.mime} ${m.slideIndex !== null ? (authored.slides[m.slideIndex]?.master ? `on the master "${authored.slides[m.slideIndex].name}"` : `on slide ${n(m.slideIndex)}`) : 'in the course settings'} is ${formatBytes(m.bytes)}. Large files slow the course and can hit LMS upload limits.`,
      compress: isCompressible(m.mime) ? { path: m.path, mime: m.mime } : undefined
    });
  }

  // 4. Completion and scoring.
  const graded = gradedBlockIds(project).length;
  const autoScore = !!project.completion?.autoScore;
  const hasSetScore = project.slides.some((s) => s.triggers.some((t) => t.actions.some((a) => a.type === 'setScore')));
  const needsScore = completionNeedsPass(project) || (tracked && autoScore);
  if (mode === 'explicit') {
    const where = project.slides.findIndex((s) => s.triggers.some((t) => t.actions.some((a) => a.type === 'completeCourse')));
    const viaJs = project.slides.some((s) => s.triggers.some((t) => t.actions.some((a) => a.type === 'executeJs' && /complete\s*\(/.test(a.code))));
    const inCode = project.slides.some((s) => slideBlocks(s).some((b) => b.type === 'code' && /complete\s*\(/.test(String((b.props as { js?: string }).js ?? ''))));
    if (where >= 0) out.push({ sev: 'pass', title: `"Complete course" action found on slide ${n(where)}` });
    else if (viaJs || inCode) out.push({ sev: 'pass', title: 'Completion is called from custom code' });
    else out.push({ sev: 'error', title: 'Nothing ever completes the course', detail: 'Completion is set to an explicit trigger but no "Complete course" action exists. Add one, or pick a different completion rule.' });
  }
  if (completionNeedsPass(project)) {
    if (!autoScore && !hasSetScore) {
      out.push({ sev: 'error', title: 'The score is never set', detail: 'This completion rule needs a score. Turn on Calculate from answers, or add a Set score trigger.' });
    }
    if (autoScore && graded === 0) {
      out.push({ sev: 'error', title: 'No scored questions in the course', detail: 'Calculate from answers needs at least one question block. Add one, or use a Set score trigger.' });
    }
    if (passingScoreOf(project) === 0) out.push({ sev: 'warn', title: 'Pass mark is 0%', detail: 'Every attempt will pass.' });
  }
  if (autoScore && graded > 0 && needsScore) out.push({ sev: 'pass', title: `Score comes from ${graded} scored question${graded === 1 ? '' : 's'}` });

  // 4b. Question banks.
  const seenInBank = new Map<string, string>();
  for (const bank of project.banks ?? []) {
    const live = bank.slideIds.filter((id) => project.slides.some((s) => s.id === id));
    if (live.length === 0) out.push({ sev: 'warn', title: `Question bank "${bank.name}" is empty`, detail: 'Add slides to it or delete it.' });
    else if (!bank.groups?.length && bank.draw > live.length) out.push({ sev: 'warn', title: `"${bank.name}" draws ${bank.draw} but has only ${live.length} slides`, detail: 'Learners will get all of them.' });
    for (const g of bank.groups ?? []) {
      const inGroup = g.slideIds.filter((id) => live.includes(id)).length;
      if (!inGroup) out.push({ sev: 'warn', title: `Group "${g.name}" in "${bank.name}" has no slides`, detail: 'Pick slides for it or delete it.' });
      else if (g.draw > inGroup) out.push({ sev: 'warn', title: `Group "${g.name}" in "${bank.name}" draws ${g.draw} but has only ${inGroup} slides`, detail: 'Learners will get all of them.' });
    }
    for (const id of live) {
      const first = seenInBank.get(id);
      if (first) out.push({ sev: 'warn', title: `A slide is in two banks ("${first}" and "${bank.name}")`, detail: 'It counts for the first bank only.', fix: { label: 'Go to slide', slideId: id } });
      else seenInBank.set(id, bank.name);
    }
  }
  for (const slide of project.slides.filter(drawsAgain)) {
    const bank = redrawBank(project, slide);
    const size = redrawMembers(project, slide).length;
    const fix = { label: 'Go to slide', slideId: slide.id };
    if (!bank) out.push({ sev: 'warn', title: `"${slide.name}" draws from a question bank that was deleted`, detail: 'Learners skip it. Delete the slide.', fix });
    else if (!size) out.push({ sev: 'warn', title: `"${slide.name}" has no questions to draw`, detail: `Learners skip it. Add slides to the bank "${bank.name}".`, fix });
    else if (!bank.groups?.length && bank.draw > size) out.push({ sev: 'warn', title: `"${slide.name}" draws ${bank.draw} but there are only ${size} slides to draw from`, detail: 'Learners will get all of them.', fix });
    if (slide.layers.some((l) => l.blocks.length) || slide.triggers.length) out.push({ sev: 'warn', title: `Objects or triggers on "${slide.name}" never show`, detail: 'This slide stands for questions from a bank. Put them on a slide of their own.', fix });
  }
  if ((project.banks ?? []).some((b) => bankWant(b, b.slideIds) < b.slideIds.length)) {
    out.push({ sev: 'pass', title: 'Question banks draw a random selection per learner', detail: 'The score counts only the questions each learner is given.' });
  }

  // 4c. Quizzes.
  const quizIds = new Set((project.quizzes ?? []).map((q) => q.id));
  const played = expandDraws(project);
  for (const quiz of project.quizzes ?? []) {
    const live = quizSlideIds(played, played.quizzes!.find((q) => q.id === quiz.id)!);
    const blended = isBlended(quiz);
    if (blended && blendParts(project, quiz).length < quiz.blend!.length) out.push({ sev: 'warn', title: `Blended quiz "${quiz.name}" counts a quiz that was deleted`, detail: 'Its score leaves that quiz out. Check what it adds up in Course settings, Quizzes.' });
    if (gradedBlockIds(played, new Set(live)).length === 0) out.push({ sev: 'warn', title: `Quiz "${quiz.name}" has no scored questions`, detail: blended ? 'The quizzes it adds up have no questions. Pick them in Course settings, Quizzes, or delete it.' : 'Pick its question slides in Course settings, Quizzes, or delete it.' });
    if (!blended && (quiz.timeLimit ?? 0) > 0 && !(quiz.resultSlideId && project.slides.some((s) => s.id === quiz.resultSlideId))) {
      out.push({ sev: 'warn', title: `"${quiz.name}" is timed but has nowhere to go when time runs out`, detail: 'The learner stays on a locked question. Choose a slide in Course settings, Quizzes.' });
    }
  }
  if (project.completion?.quizId && !quizIds.has(project.completion.quizId)) {
    out.push({ sev: 'warn', title: 'The quiz sent to the LMS was deleted', detail: 'The score counts every question until you choose another in Course settings, Quizzes.' });
  }
  for (const slide of project.slides) {
    for (const b of slide.layers.flatMap((l) => l.blocks)) {
      const quizId = b.type === 'results' ? (b.props as { quizId?: string }).quizId : undefined;
      if (quizId && !quizIds.has(quizId)) out.push({ sev: 'warn', title: `A results card on "${slide.name}" shows a deleted quiz`, detail: 'It shows the course score instead. Choose a quiz in its settings.', fix: { label: 'Go to slide', slideId: slide.id } });
    }
  }

  // 5. SCORM 1.2 suspend data.
  if (target === 'scorm12') {
    const used = suspendEstimate(project);
    const sev: Severity = used > SCORM12_SUSPEND_CAP ? 'warn' : used > SCORM12_SUSPEND_CAP * 0.75 ? 'warn' : 'pass';
    out.push({
      sev,
      title: sev === 'pass' ? 'Resume data fits SCORM 1.2 limits' : 'SCORM 1.2 caps resume data at 4,096 characters',
      detail: `This course would use about ${used.toLocaleString()} of 4,096 characters in the worst case.${sev === 'warn' ? ' Beyond the cap, variable values are dropped on resume; position and score are kept.' : ''}${republishNote(project, used)}`
    });
  }

  if (target === 'scorm2004' && project.completion?.scorm2004Edition === 2) {
    const used = suspendEstimate(project);
    const sev: Severity = used > SCORM2004_2ND_SUSPEND_CAP * 0.75 ? 'warn' : 'pass';
    out.push({
      sev,
      title: sev === 'pass' ? 'Resume data fits SCORM 2004 2nd edition limits' : 'SCORM 2004 2nd edition caps resume data at 4,000 characters',
      detail: `This course would use about ${used.toLocaleString()} of 4,000 characters in the worst case.${sev === 'warn' ? ' Beyond the cap, variable values are dropped on resume; position and score are kept.' : ''}${republishNote(project, used)}`
    });
  }

  // 6. Navigation and fonts.
  const slideIds = new Set(project.slides.map((s) => s.id));
  const deadLinks = project.slides.filter((s) => slideLinksIn(s.layers).some((to) => typeof to === 'object' && !slideIds.has(to.slideId)));
  if (deadLinks.length) {
    out.push({
      sev: 'warn',
      title: `${deadLinks.length} slide${deadLinks.length === 1 ? ' has' : 's have'} a link to a deleted slide`,
      detail: deadLinks.slice(0, 3).map((s) => `${slideNo(s.id)}. ${s.name}`).join(', ') + '. Clicking those words does nothing.',
      fix: { label: 'Go to slide', slideId: deadLinks[0].id }
    });
  }
  // Links in a marker's label whose words are gone, or that lead nowhere.
  const loose = project.slides.filter((s) => s.layers.some((l) => walk(l.blocks).some((b) => {
    const p = b.props as MarkerProps;
    return b.type === 'marker' && !!p.links?.some((x) => wordsAt(labelText(p.title, p.body), x) < 0 || !(slideLink(x.to) || linkAddress(x.to)));
  })));
  if (loose.length) {
    out.push({
      sev: 'warn',
      title: `${loose.length} slide${loose.length === 1 ? ' has' : 's have'} a marker link that does not work`,
      detail: loose.slice(0, 3).map((s) => `${slideNo(s.id)}. ${s.name}`).join(', ') + '. Its words are not in the label, or it has no address.',
      fix: { label: 'Go to slide', slideId: loose[0].id }
    });
  }
  const lost = unreachableSlides(project);
  if (lost.length) {
    out.push({
      sev: 'warn',
      title: `${lost.length} slide${lost.length === 1 ? '' : 's'} can't be reached`,
      detail: lost.slice(0, 3).map((s) => `${slideNo(s.id)}. ${s.name}`).join(', ') + '. Next is hidden, there is no menu, and no trigger goes there.',
      fix: { label: 'Go to slide', slideId: lost[0].id }
    });
  } else {
    out.push({ sev: 'pass', title: project.slides.length === 1 ? 'The slide can be reached' : `All ${project.slides.length} slides reachable from slide 1` });
  }
  // Phones: say how many slides stay as a scaled 16:9 stage instead of reflowing.
  const fit = project.slides.filter((s) => !s.lightbox).map((s, i) => ({ s, i, d: phoneLayoutFor(s) })).filter((x) => x.d.mode === 'fit');
  if (fit.length) {
    out.push({
      sev: 'pass',
      title: `${fit.length} slide${fit.length === 1 ? '' : 's'} keep${fit.length === 1 ? 's' : ''} the wide layout on phones`,
      detail: fit.slice(0, 4).map((x) => `Slide ${x.i + 1}: ${x.d.reason}`).join(' · ') + (fit.length > 4 ? ' · …' : '') + '. Other slides reflow into one column. Change it per slide in the Slide inspector.',
      fix: { label: 'Go to slide', slideId: fit[0].s.id }
    });
  } else {
    out.push({ sev: 'pass', title: 'Every slide reflows into one column on phones' });
  }
  // Left out of the column by the author, yet a learner has to use it.
  const missed = project.slides.filter((s) => phoneLayoutFor(s).mode === 'reflow').flatMap((s) => s.layers.flatMap((l) => l.blocks)
    .filter((b) => s.phoneHidden?.includes(b.id) && usedByLearner(b, s))
    .map((b) => ({ s, b })));
  if (missed.length) {
    out.push({
      sev: 'warn',
      title: `${missed.length} thing${missed.length === 1 ? '' : 's'} learners use ${missed.length === 1 ? 'is' : 'are'} left out on phones`,
      detail: missed.slice(0, 3).map(({ s, b }) => `${slideNo(s.id)}. ${blockDisplayName(b)}`).join(', ') + '. Someone on a phone could miss it or get stuck. Press Phone in the status bar to show it again.',
      fix: { label: 'Go to slide', slideId: missed[0].s.id }
    });
  }
  const fonts = (project.fonts?.length ?? 0) + new Set((project.embeddedFonts ?? []).map((f) => f.family)).size;
  if (fonts > 0) out.push({ sev: 'pass', title: `${fonts} font ${fonts === 1 ? 'family' : 'families'} included` });

  // Caption colours the author picked: text on the caption box. Only judged
  // when the box is mostly opaque, since a see-through box sits on unknown
  // slide content.
  const cap = project.player?.captionStyle;
  if (cap && (cap.color || cap.background) && (cap.opacity ?? 0.78) >= 0.5) {
    const fg = parseHex(cap.color ?? '#ffffff');
    const bg = parseHex(cap.background ?? '#000000');
    const ratio = fg && bg ? contrast(fg, bg) : 21;
    if (ratio < 4.5) out.push({ sev: 'warn', title: 'Caption text is hard to read', detail: `The caption text and box colors have a contrast of ${ratio.toFixed(1)}:1; 4.5:1 is the minimum. Change them in Course settings > Player > Captions.` });
  }

  // Learner text on a solid fill it is hard to read against (WCAG 1.4.3).
  const low = lowContrastText(project);
  if (low.length) {
    const label = (f: { slideId: string; blockId: string; ratio: number; need: number }) => {
      const b = project.slides.find((s) => s.id === f.slideId)?.layers.flatMap((l) => l.blocks).find((x) => x.id === f.blockId);
      return `Slide ${slideNo(f.slideId)} · ${b?.name || (b?.type === 'button' ? 'button' : 'text')} (${f.ratio}:1, needs ${f.need}:1)`;
    };
    out.push({
      sev: 'warn',
      title: low.length === 1 ? 'Text is hard to read against its background' : `${low.length} texts are hard to read against their background`,
      detail: `${label(low[0])}. Text needs a contrast of 4.5:1 with what is behind it (3:1 when large). Fix darkens or lightens the text just enough and leaves what is behind it alone.`,
      fix: { label: 'Go to text', slideId: low[0].slideId, blockId: low[0].blockId },
      items: low.map((f) => ({ slideId: f.slideId, blockId: f.blockId, label: label(f), op: f.fixable ? { kind: 'contrast', slideId: f.slideId, blockId: f.blockId, behind: f.behind, need: f.need } : undefined }))
    });
  }

  out.push(...accessChecks(project, authored));

  if (project !== authored) {
    // Masters with things that only work on a real slide.
    for (const m of authored.slides.filter((x) => x.master)) {
      const graded = slideBlocks(m).some((b) => (GRADED_BLOCK_TYPES as readonly string[]).includes(b.type));
      if (m.question || graded) out.push({ sev: 'warn', title: `Master "${m.name}" holds a question`, detail: 'A question on a master is not scored. Put the question on the slides themselves.', fix: { label: 'Go to master', slideId: m.id } });
    }
    // A finding about an object or trigger that comes from a master opens
    // the master, where the author can change it.
    const home = (slideId: string, id: string | undefined): { slideId: string; id: string | undefined } => {
      if (!id || !id.includes('@')) return { slideId, id };
      const sl = authored.slides.find((x) => x.id === slideId);
      if (id.endsWith(`@${slideId}`)) return sl?.masterId ? { slideId: sl.masterId, id: id.slice(0, -slideId.length - 1) } : { slideId, id };
      // A feedback master's copy carries the layer's id instead.
      const ly = sl?.layers.find((l) => l.masterId && id.endsWith(`@${l.id}`));
      return ly?.masterId ? { slideId: ly.masterId, id: id.slice(0, -ly.id.length - 1) } : { slideId, id };
    };
    for (const c of out) {
      if (c.fix) {
        const b = home(c.fix.slideId, c.fix.blockId);
        const t = home(c.fix.slideId, c.fix.triggerId);
        const slideId = b.slideId !== c.fix.slideId ? b.slideId : t.slideId;
        c.fix = { ...c.fix, slideId, blockId: b.id, triggerId: t.id };
      }
      if (c.items) {
        const seen = new Set<string>();
        c.items = c.items.map((it) => { const h = home(it.slideId, it.blockId); return { ...it, slideId: h.slideId, blockId: h.id!, op: h.id === it.blockId ? it.op : undefined }; })
          .filter((it) => { const k = `${it.slideId}/${it.blockId}`; if (seen.has(k)) return false; seen.add(k); return true; });
      }
    }
  }

  // No Fix button for something the author's own slides don't hold (it comes
  // from a master or a symbol, and a change there reaches other slides).
  for (const c of out) for (const it of c.items ?? []) if (it.op && !canFix(authored, it.op)) delete it.op;

  // Languages with text still to translate.
  for (const l of authored.languages ?? []) {
    const { units, missing, changed } = languageStatus(authored, l.code);
    const name = l.name;
    const texts = (k: number) => `${k} ${k === 1 ? 'text' : 'texts'}`;
    if (!missing.length && !changed.length) { out.push({ sev: 'pass', title: `${name} is fully translated` }); continue; }
    const parts = [
      missing.length ? `${missing.length} of ${texts(units.length)} ${missing.length === 1 ? 'has' : 'have'} no translation and will show in the original language` : '',
      changed.length ? `${texts(changed.length)} changed after ${changed.length === 1 ? 'it was' : 'they were'} translated` : ''
    ].filter(Boolean);
    const at = (missing[0] ?? changed[0]).slideId;
    out.push({ sev: 'warn', title: `${name} is not finished`, detail: `${parts.join('. ')}. Translate the rest from the arrow beside Course, Languages and translation.`, ...(at ? { fix: { label: 'Go to slide', slideId: at } } : {}) });
  }

  const order: Record<Severity, number> = { error: 0, warn: 1, pass: 2 };
  return out.map((c, i) => ({ c, i })).sort((a, b) => order[a.c.sev] - order[b.c.sev] || a.i - b.i).map((x) => x.c);
}
