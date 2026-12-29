import { symbolSlides } from '../engine/symbols';
import { openSymbol, saveSelectionAsSymbol } from './symbolNav';
import { armPainter, copySelectedStyle, pasteStyle } from './formatPainter';
import { makeDial, makeScrollPanel, makeTrueFalse } from '../schema/factory';
import { SAMPLES } from '../schema/demos';
import { openSample } from './SampleCourses';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MERGE_OPS } from './mergeShapes';
import { mergeSelected } from './mergeAction';
import { pickedSlides, useProjectStore } from '../state/projectStore';
import { countText, deletePicked, duplicatePicked, pickAllSlides, pickedToScene, showPickedSettings } from './manySlides';
import { RIGHT_TABS, useUiStore, type CourseSettingsSection, type RibbonTab, type RightTab, type ThemeChoice } from '../state/uiStore';
import { PANEL_NAMES } from './RightPanels';
import { BLOCKS } from '../blocks/registry';
import type { BlockType } from '../schema/types';
import { exportProjectJson } from '../state/persistence';
import { useFocusTrap } from '../shared/useFocusTrap';
import { Lucide } from './lucide';
import { useCharacterLibrary } from './characters/library';
import { insertSavedCharacter } from './CharacterDialog';
import { TUTORIALS } from './tutorials/tutorials';
import { useTutorials } from './tutorials/tutorialStore';

// Ctrl+K: type what you want to do. Lists the editor's commands by name so
// nobody has to know which tab something lives on.
interface Command { id: string; label: string; group: string; hint?: string; keys?: string; words?: string; run: () => void }

// Other names people use for a block, searched but not shown.
const ALSO: Partial<Record<BlockType, string>> = {
  multipleChoice: 'quiz question multiple choice true false', dragDrop: 'drag and drop sort', matching: 'match pairs',
  fillBlank: 'fill in the blank cloze', textEntry: 'text entry input field', tabs: 'tabs accordion', varDisplay: 'score variable value',
  labeledGraphic: 'labeled graphic markers hotspots', scenario: 'scenario branching conversation', statement: 'statement callout quote',
  image: 'picture photo', video: 'movie', audio: 'sound narration', shape: 'rectangle circle', results: 'results score slide', sequence: 'sequence order steps',
  likert: 'likert survey rating scale agree',
  marker: 'marker icon popup label tooltip info',
  cursor: 'mouse cursor pointer click software demo screen',
  zoomRegion: 'zoom region magnify pan camera close up',
  table: 'table grid rows columns cells spreadsheet',
  model3d: '3d model three gltf glb obj stl fbx object cad hotspot pin',
  panorama: '360 degree image picture photo panorama vr sphere equirectangular tour hotspot pin'
};

function buildCommands(): Command[] {
  const ps = useProjectStore.getState();
  const ui = useUiStore.getState();
  const out: Command[] = [];
  const add = (group: string, label: string, run: () => void, extra: Partial<Command> = {}) =>
    out.push({ id: `${group}:${label}`, label, group, run, ...extra });

  (Object.keys(BLOCKS) as BlockType[]).filter((t) => t !== 'group' && t !== 'symbol').forEach((t) =>
    add('Insert', `Insert ${BLOCKS[t].label.toLowerCase()}`, () => { ui.setRibbonTab('insert'); ps.addBlock(t); }, { words: ALSO[t] }));

  add('Insert', 'Insert true/false question', () => { ui.setRibbonTab('insert'); ps.addBlock('multipleChoice', makeTrueFalse); }, { words: 'quiz true false yes no' });
  add('Insert', 'Insert scrolling panel', () => { ui.setRibbonTab('insert'); ps.addBlock('group', makeScrollPanel); }, { words: 'scroll panel overflow long text' });
  add('Insert', 'Insert dial', () => { ui.setRibbonTab('insert'); ps.addBlock('slider', makeDial); }, { words: 'dial knob rotate turn slider' });
  add('Slides', 'Add a slide', () => ps.addSlide());
  add('Slides', 'Add a slide from a template', () => ui.setTool('newSlide'), { words: 'ready made layout title section cards steps quote timeline question reveal popup new' });
  add('Slides', 'Change design of this slide', () => ui.setTool('changeDesign'), { hint: 'The same words in other layouts', words: 'layout redesign restyle arrange cards steps title split' });
  add('Slides', 'Add a slide master', () => ps.addMaster(), { words: 'master layout background logo every slide template' });
  add('Slides', 'Add a feedback master', () => ps.addFeedbackMaster(), { words: 'feedback master correct incorrect try again layer look shared' });
  const group = pickedSlides(ps).length;
  if (group > 1) {
    add('Slides', `Duplicate ${countText(group)}`, duplicatePicked, { words: 'copy selected slides' });
    add('Slides', `Delete ${countText(group)}`, deletePicked, { words: 'remove selected slides' });
    add('Slides', `Change the look, background or transition of ${countText(group)}`, showPickedSettings, { words: 'restyle selected slides master size buttons colors fonts' });
    add('Slides', `New scene of ${countText(group)}`, () => pickedToScene(null), { words: 'move selected slides' });
  } else add('Slides', 'Duplicate this slide', () => ps.duplicateSlide(ps.selection.slideId));
  add('Slides', 'Select all slides', pickAllSlides, { hint: 'Then move, copy, delete or restyle them together. Ctrl or Shift and click picks some.', words: 'multiple several many bulk every slide' });
  ps.project.slides.forEach((s, i) =>
    add('Go to slide', s.master ? `Master: ${s.name || 'Untitled'}` : `Slide ${i + 1}: ${s.name || 'Untitled'}`, () => ps.select({ slideId: s.id, layerId: s.layers[0].id, blockId: null, blockIds: [] })));

  add('Edit', 'Undo', () => ps.undo(), { keys: 'Ctrl+Z' });
  add('Edit', 'Redo', () => ps.redo(), { keys: 'Ctrl+Shift+Z' });
  add('Edit', 'Find and replace', () => ui.setTool('find'), { keys: 'Ctrl+H' });
  add('Edit', 'Spelling', () => ui.setTool('spelling'), { keys: 'F7', hint: 'Check spelling and repeated words across the course' });
  add('Edit', 'Replace fonts', () => ui.setTool('fonts'), { words: 'font typeface swap' });
  add('Edit', 'Question settings', () => ui.setTool('questions'), { hint: 'Attempts, points, shuffle and feedback on many questions at once', words: 'quiz bulk all questions attempts tries points shuffle feedback' });
  // What people call these is rarely what the control says.
  const inspect = () => { if (ui.collapsed.right) ui.toggleCollapsed('right'); ui.setRightTab('inspect'); };
  const selected = ps.selection.blockId;
  if (selected) {
    add('Edit', 'Text size, font and color', () => ui.setRibbonTab('format'), { hint: 'Format tab, for the selected object', words: 'bigger smaller larger increase decrease text letters words bold italic underline highlight center font colour style' });
    add('Edit', 'Fill, outline and shadow', () => ui.setRibbonTab('format'), { hint: 'Format tab, for the selected object', words: 'color colour background border line shape opacity transparent round corners effects' });
    add('Edit', 'Rename or resize the selected object', inspect, { words: 'name size width height position move alt text rotate' });
    add('Edit', 'Animate the selected object', () => ui.setRibbonTab('animate'), { words: 'animation entrance exit fade fly in motion path effect appear' });
  }
  add('Edit', 'Slide background, size and transition', () => { ps.select({ blockId: null, blockIds: [] }); inspect(); ui.setInspectScope('slide'); }, { words: 'color colour image picture gradient width height aspect ratio notes' });
  add('Edit', 'Copy selected blocks', () => ps.copyBlocks());
  add('Edit', 'Paste blocks', () => ps.pasteBlocks());
  add('Edit', 'Duplicate selected blocks', () => ps.duplicateBlocks());
  add('Edit', 'Group selected blocks', () => ps.groupBlocks(), { keys: 'Ctrl+G' });
  add('Edit', 'Ungroup', () => ps.ungroupBlocks(), { keys: 'Ctrl+Shift+G' });
  add('Edit', 'Save selection as symbol', () => saveSelectionAsSymbol(), { hint: 'Reuse the selected objects anywhere; change the symbol and every copy changes', words: 'symbol movie clip component reuse reusable library linked copy instance master' });
  for (const sym of symbolSlides(ps.project)) {
    add('Insert', `Symbol: ${sym.name}`, () => ps.insertSymbol(sym.id), { hint: 'Place a linked copy on this slide', words: 'symbol movie clip component reuse copy instance' });
    add('Edit', `Edit symbol: ${sym.name}`, () => openSymbol(sym.id), { words: 'symbol movie clip component' });
  }

  add('Arrange', 'Bring to front', () => ps.selection.blockId && ps.moveBlockZ(ps.selection.blockId, 'front'));
  add('Arrange', 'Send to back', () => ps.selection.blockId && ps.moveBlockZ(ps.selection.blockId, 'back'));
  ([['left', 'Align left'], ['hcenter', 'Align center'], ['right', 'Align right'], ['top', 'Align top'], ['vcenter', 'Align middle'], ['bottom', 'Align bottom']] as const)
    .forEach(([edge, label]) => add('Arrange', `${label} on the slide`, () => ps.alignBlocks(edge, 'stage')));

  add('Course', 'Preview the course', () => { ui.setPreviewPhone(false); ui.setPreviewOpen(true); });
  add('Course', 'Preview this slide', () => { ui.setPreviewPhone(false); ui.setPreviewOpen(true, ps.selection.slideId); });
  add('View', ui.phoneView ? 'Hide the phone view' : 'Show the phone view', () => ui.setPhoneView(!ui.phoneView), { hint: 'This slide on a phone, beside your work', words: 'mobile column responsive order leave out' });
  add('Course', 'Preview this slide on a phone', () => { ui.setPreviewPhone(true); ui.setPreviewOpen(true, ps.selection.slideId); });
  SAMPLES.forEach((d) => add('Course', `Open sample course: ${d.title}`, () => { openSample(d); }, { hint: d.about, words: `load demo example ${d.words}` }));
  add('Course', 'Publish', () => window.dispatchEvent(new CustomEvent('midline:publish')));
  add('Course', 'Publish to video', () => ui.setTool('publishVideo'), { hint: 'The course playing start to finish, as a video file', words: 'video mp4 webm movie export record course youtube share' });
  add('Course', 'Word storyboard', () => { void import('../publish/wordStoryboard').then((m) => m.downloadStoryboard(useProjectStore.getState().project)); }, { hint: 'Every slide\'s text, answers, notes and triggers as a .docx for review' });
  add('Course', 'Languages and translation', () => ui.setTool('translate'), { hint: 'Add a language, export and import text as Word, CSV or XLIFF, or translate it with AI', words: 'language ai machine translation localize' });
  add('Slides', 'Edit this slide\'s narration audio', () => ui.setTool('audioEditNarration'), { hint: 'Volume, rumble, background noise, fades', words: 'audio editor volume louder quieter normalize noise silence trim cleanup narration' });
  add('Insert', 'Record the screen', () => ui.setTool('screenRecord'), { hint: 'A screen, window or tab, added as a video', words: 'screen recording screencast capture record software demo simulation video window tab microphone' });
  add('Edit', 'Edit the selected video', () => ui.setTool('videoEdit'), { hint: 'Trim, crop, volume, brightness, contrast', words: 'video editor trim cut crop volume quieter brightness contrast clip shorten' });
  add('View', ui.timelinePopped ? 'Bring the timeline back into the editor' : 'Open the timeline in its own window', () => ui.setTimelinePopped(!ui.timelinePopped), { hint: 'For a second monitor', words: 'undock dock pop out popout detach float separate window second monitor screen timeline' });
  RIGHT_TABS.forEach((t) => {
    const place = ui.panelPlaces[t], name = PANEL_NAMES[t], words = 'undock dock pop out popout detach float separate window monitor panel layout workspace split';
    if (place !== 'tab') add('View', `Put the ${name} panel back in the tabs`, () => ui.placePanel(t, 'tab'), { words });
    if (place !== 'below') add('View', `Show the ${name} panel below the tabs`, () => ui.placePanel(t, 'below'), { hint: 'Two panels at once', words });
    if (place !== 'window') add('View', `Open the ${name} panel in its own window`, () => ui.placePanel(t, 'window'), { hint: 'For a second monitor', words });
  });
  add('View', 'Swap the side panels', () => ui.swapPanels(), { hint: 'Slides on one side, settings on the other', words: 'dock left right move panels layout workspace' });
  add('View', 'Reset the panel layout', () => ui.resetPanels(), { words: 'dock default panels workspace' });
  MERGE_OPS.forEach((m) => add('Arrange', `Merge shapes: ${m.label.toLowerCase()}`, () => { const problem = mergeSelected(m.op); if (problem) ui.setToast({ message: problem }); }, { hint: m.hint, words: 'merge shapes boolean union combine fragment intersect subtract join cut weld punch' }));
  add('Insert', 'Character', () => ui.setTool('character'), { hint: 'Build a person from a body, face, hair and glasses', words: 'character person people illustrated pose expression avatar open peeps' });
  add('Insert', 'Saved characters', () => ui.openCharacterLibrary(), { hint: 'Characters you saved to your library, for any slide or course', words: 'character library saved reuse my characters cast person people avatar export import' });
  useCharacterLibrary.getState().characters.forEach((c) => add('Insert', `Saved character: ${c.name}`, () => { void insertSavedCharacter(c.id); }, { hint: 'Add it to this slide', words: 'character library saved reuse person avatar' }));
  add('Insert', 'Free media library', () => ui.setTool('mediaLibrary'), { hint: 'Search free pictures, and other free sites', words: 'content library stock photo picture image icon illustration character video music openverse unsplash pexels credits attribution' });
  add('Slides', 'Sync to narration', () => ui.setTool('syncNarration'), { hint: 'Start each object when the narration says its words', words: 'sync animations timing narration captions audio voice over align timeline' });
  add('Course', 'Write alt text with AI', () => ui.setTool('aiAlt'), { hint: 'A description for every picture that has none, for you to check', words: 'alt text image description accessibility screen reader ai generate' });
  add('Insert', 'Screen simulation', () => ui.setTool('simulation'), { hint: 'Slides that show a task in some software, let learners try it, or test them', words: 'software step by step view try test mode screenshots capture demo' });
  add('Insert', 'Make a picture with AI', () => ui.setTool('aiPicture'), { hint: 'With your own OpenAI, Gemini or OpenRouter account', words: 'image generate illustration photo dall-e gpt' });
  add('Insert', 'Make a sound effect with AI', () => ui.setTool('aiSound'), { hint: 'With your own ElevenLabs account', words: 'audio generate noise sfx' });
  add('Course', 'Write questions with AI', () => ui.setTool('aiQuiz'), { hint: 'Questions from the course\'s own text, for you to check', words: 'quiz question generate ai assessment knowledge check' });
  add('Help', 'Tutorials', () => ui.setTool('tutorials'), { keys: 'F1', words: 'learn how to lesson guide tour getting started help' });
  TUTORIALS.forEach((t) => add('Help', `Tutorial: ${t.title}`, () => useTutorials.getState().begin(t.id), { hint: t.about, words: 'learn how to lesson guide tour help' }));
  add('Help', 'Keyboard shortcuts', () => ui.setTool('shortcuts'), { keys: 'Shift+?', words: 'keys hotkeys help' });
  add('Edit', 'Format painter', () => armPainter(), { hint: 'Copy the selected object\'s look, then click another object', words: 'copy style format look paint' });
  add('Edit', 'Copy style', () => copySelectedStyle(), { keys: 'Ctrl+Shift+C', words: 'format painter look' });
  add('Edit', 'Paste style', () => pasteStyle(), { keys: 'Ctrl+Shift+V', words: 'format painter look' });
  add('Course', 'Course report', () => ui.setTool('report'), { hint: 'Everything to fix or check before publishing', words: 'issues checks accessibility test autopilot qa' });
  add('Course', 'Review comments', () => ui.setTool('comments'), { hint: 'Send a review copy, bring comments in, reply and resolve', words: 'review 360 reviewer feedback comment notes sme' });
  add('Course', 'Story view', () => ui.setStoryViewOpen(true), { hint: 'The whole course as a map' });
  add('Course', 'My courses', () => ui.setTool('courses'), { hint: 'Every course in this browser: open, rename, copy or delete', words: 'library recent open switch projects list home dashboard' });
  add('Course', 'Version history', () => ui.openHistory(), { hint: 'Look at or go back to an earlier version', words: 'versions restore revert earlier backup undo snapshot recover lost' });
  add('Course', 'Save project file', () => { void exportProjectJson(ps.project); }, { keys: 'Ctrl+S' });
  ([['theme', 'Course theme: colors, fonts and accent color'], ['player', 'Player settings and button labels'], ['resources', 'Resources'], ['glossary', 'Glossary'], ['pronunciation', 'Pronunciation: how the voice says a word'], ['banks', 'Question banks']] as [CourseSettingsSection, string][])
    .forEach(([sec, label]) => add('Course settings', label, () => ui.setCourseSettings(sec)));
  add('Course settings', 'Background audio', () => ui.setCourseSettings('audio'), { words: 'music soundtrack playlist song loop sound' });
  add('Course settings', 'Pass marks and time limits', () => ui.setCourseSettings('quizzes'), { words: 'several quizzes quiz timer timed exam pretest score' });

  ([['insert', 'Insert tab'], ['design', 'Design tab'], ['arrange', 'Arrange tab'], ['animate', 'Animate tab'], ['view', 'View tab']] as [RibbonTab, string][])
    .forEach(([tab, label]) => add('Show', label, () => ui.setRibbonTab(tab)));
  ([['inspect', 'Inspector'], ['triggers', 'Triggers for this slide'], ['variables', 'Variables']] as [RightTab, string][])
    .forEach(([tab, label]) => add('Show', label, () => ui.setRightTab(tab)));
  add('Show', 'AI Assistant', () => { if (ui.collapsed.right) ui.toggleCollapsed('right'); ui.setRightTab('assistant'); }, { hint: 'Ask Claude to change the course for you', words: 'ai claude chat assistant generate write build copilot' });
  add('Show', ui.showGrid ? 'Hide the layout grid' : 'Show the layout grid', () => ui.toggleShowGrid());
  add('Show', ui.snapEnabled ? 'Turn off snap to grid' : 'Turn on snap to grid', () => ui.setSnapEnabled(!ui.snapEnabled));
  add('Show', 'Welcome window', () => ui.setWelcomeOpen(true));
  ([['system', 'Editor theme: follow the system'], ['light', 'Editor theme: light'], ['dark', 'Editor theme: dark']] as [ThemeChoice, string][])
    .forEach(([t, label]) => add('Show', label, () => ui.setTheme(t)));
  return out;
}

// Words people type around the one that matters ("make the text bigger").
const FILLER = new Set(['a', 'an', 'the', 'my', 'this', 'that', 'to', 'of', 'in', 'on', 'for', 'with', 'i', 'how', 'do', 'can', 'want', 'make', 'some', 'is']);
function searchWords(q: string): string[] {
  const all = q.toLowerCase().split(/[\s?.,]+/).filter(Boolean);
  const kept = all.filter((w) => !FILLER.has(w));
  return kept.length ? kept : all;
}

// Every word typed must appear; matches at the start of a word rank first.
// For one word, adding something is wanted more often than the rest.
function score(cmd: Command, words: string[]): number {
  const hay = `${cmd.label} ${cmd.group} ${cmd.hint ?? ''} ${cmd.words ?? ''}${cmd.group === 'Insert' ? ' add put new' : ''}`.toLowerCase();
  let s = cmd.group === 'Insert' && words.length === 1 ? 1.5 : 0;
  for (const w of words) {
    const i = hay.indexOf(w);
    if (i < 0) return -1;
    s += i === 0 ? 3 : hay[i - 1] === ' ' ? 2 : 1;
    if (cmd.label.toLowerCase().includes(w)) s += 1;
  }
  // A lesson about a thing comes after the thing itself.
  if (cmd.label.startsWith('Tutorial: ')) s = Math.max(0, s - words.length - 0.5);
  return s;
}

export function CommandPalette() {
  const open = useUiStore((s) => s.tool === 'palette');
  if (!open) return null;
  return <Inner />;
}

function Inner() {
  const close = () => useUiStore.getState().setTool(null);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  useFocusTrap(ref);
  const commands = useMemo(buildCommands, []);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const shown = useMemo(() => {
    const words = searchWords(q);
    if (!words.length) return commands.filter((c) => c.group !== 'Insert' && c.group !== 'Go to slide').slice(0, 12);
    return commands.map((c) => ({ c, s: score(c, words) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).slice(0, 30).map((x) => x.c);
  }, [q, commands]);
  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const run = (c: Command | undefined) => { if (!c) return; close(); c.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(shown.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(shown[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  };

  return (
    <div className="cmdk-backdrop" onPointerDown={close}>
      <div className="cmdk" ref={ref} role="dialog" aria-modal="true" aria-label="Search commands" onPointerDown={(e) => e.stopPropagation()}>
        <div className="cmdk-input-row">
          <Lucide name="search" size={16} />
          <input
            className="cmdk-input" autoFocus value={q} placeholder="What do you want to do?"
            role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-autocomplete="list"
            aria-activedescendant={shown[active] ? `cmdk-${active}` : undefined} aria-label="Search commands"
            onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="cmdk-list" id="cmdk-list" role="listbox" aria-label="Commands" ref={listRef}>
          {shown.map((c, i) => (
            <li key={c.id} id={`cmdk-${i}`} role="option" aria-selected={i === active} className={`cmdk-item${i === active ? ' on' : ''}`}
              onPointerMove={() => setActive(i)} onClick={() => run(c)}>
              <span className="cmdk-label">{c.label}{c.hint && <em>{c.hint}</em>}</span>
              <span className="cmdk-group">{c.keys ? <kbd>{c.keys}</kbd> : c.group}</span>
            </li>
          ))}
          {!shown.length && <li className="cmdk-empty" role="option" aria-selected="false" aria-disabled="true">Nothing matches "{q}". Try one word, such as quiz, picture, font or timer.</li>}
        </ul>
      </div>
    </div>
  );
}
