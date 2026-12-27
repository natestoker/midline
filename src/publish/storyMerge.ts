// Save as Storyline for a course that was opened from a .story file: the
// original file is the base, and only what the author changed is written
// into it.
//
//   slides not edited     their part of the file is not touched at all
//   slides edited         single objects, triggers and settings are changed in
//                         the slide's own XML (storySlidePatch.ts)
//   ... past patching     the slide's objects, triggers and layers are
//                         written new, in the file's own slide and layout
//   new and deleted       added to or taken out of the file
//
// Everything else in the file (masters, player, question banks, menu,
// translations, publish settings) stays as Storyline wrote it, whether or not
// Midline has a name for it.
import { tabOrderOf, writeTabOrder } from './storyFocus';
import { updateGuides } from './storyGuides';
import { BACKGROUND_OFF, hasBackground, playlistG, writeBackground } from './storyBackground';
import { randomRange } from '../shared/randomVariable';
import { blockDisplayName } from '../shared/blockName';
import { drawEntryXml, drawSlideXml, foldBanks, isDrawStub, patchDraw, writeBanks, type FoldedBanks } from './storyBanks';
import JSZip from 'jszip';
import type { Block, Project, Slide, StorySource } from '../schema/types';
import { sceneGroups } from '../engine/scenes';
import { audioAssets, pictureAsset, buildStory, drawTriggers, PANORAMA_AS_WEB, randomAttrs, partId, storyBlob, themeMasterXml, type QuizIds, type StoryExportResult, type StoryKeep, type StoryOriginalReport } from './storyExport';
import { importStory, type StoryImportResult } from './storyImport';
import { fingerprint, slidePrint, variablePrint } from './storyPrint';
import { patchSlide } from './storySlidePatch';
import { menuEntryName, menuTitle, unxa, writePlayer } from './storyPlayer';
import { readGlossary, writeGlossary, writeLogo, writeLogoAlt } from './storyPlayerParts';
import { defaultPlayerSettings } from '../schema/factory';
import { md5 } from './md5';
import { Edits, attrOf, innerOf, kidOf, readSpans, textOf, walkSpans, withAttr, type Span } from './xmlSpans';

const BOM = '\uFEFF';
const ZERO = '00000000-0000-0000-0000-000000000000';
// The layout ids Midline's own blank shell uses (storyExport.ts).
const SHELL_LAYER_LAYOUT = '24c85052-eec7-4a8e-81ec-40552db6ddd0';
const xa = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const guid = (): string => crypto.randomUUID();
const stripMarks = (xml: string) => xml.replace(/<!--\/?mt[^>]*-->/g, '').replace(/(<trig) mt="[^"]*"/g, '$1');

// A part of the package as text, written back only when it changed.
class Parts {
  private cache = new Map<string, string>();
  constructor(readonly zip: JSZip) {}
  has(path: string): boolean { return !!this.zip.file(path); }
  async read(path: string): Promise<string> {
    const hit = this.cache.get(path);
    if (hit !== undefined) return hit;
    const f = this.zip.file(path);
    const text = f ? (await f.async('string')).replace(/^\uFEFF/, '') : '';
    this.cache.set(path, text);
    return text;
  }
  async write(path: string, text: string): Promise<void> {
    if (this.has(path) && await this.read(path) === text) return;
    this.cache.set(path, text);
    this.zip.file(path, BOM + text, { createFolders: false });
  }
  bytes(path: string, data: Uint8Array): void { this.zip.file(path, data, { createFolders: false }); }
  remove(path: string): void { this.cache.delete(path); if (this.has(path)) this.zip.remove(path); }
}

interface Rel { type: string; target: string; id: string; raw: string }
const readRels = (xml: string): Rel[] => [...xml.matchAll(/<Relationship\s[^>]*?\/>/g)].map(([raw]) => {
  const at = (n: string) => new RegExp(`\\s${n}="([^"]*)"`).exec(raw)?.[1] ?? '';
  return { type: at('Type'), target: at('Target'), id: at('Id'), raw };
});
const relTag = (r: { type: string; target: string; id: string }) => `<Relationship Type="${r.type}" Target="${r.target}" Id="${r.id}" />`;
const NO_RELS = '<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
const addRels = (xml: string, rels: string[]) => (rels.length ? (xml || NO_RELS).replace(/<Relationships([^>]*?)\s*\/>/, '<Relationships$1></Relationships>').replace('</Relationships>', `${rels.join('')}</Relationships>`) : xml);
const relsPathOf = (part: string) => part.replace(/([^/]+)$/, '_rels/$1.rels');
const slideHasPanorama = (s: Slide) => JSON.stringify(s.layers).includes('"type":"panorama"'); // in a group too
const fileName = (path: string) => path.split('/').pop() ?? path;

function assertXml(xml: string, what: string): void {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(`${what} could not be written.`);
}

export async function saveOverStory(course: Project, original: Blob): Promise<StoryExportResult> {
  // Reading a file never sets a course transition, so one that is set was
  // picked here: it goes on every slide without its own.
  const everywhere = course.slideTransition && course.slideTransition !== 'none' ? course.slideTransition : undefined;
  const authored: Project = everywhere ? { ...course, slides: course.slides.map((s) => (s.transition || s.master ? s : { ...s, transition: everywhere })) } : course;
  const src = authored.storySource;
  if (!src) throw new Error('This course was not opened from a Storyline file.');
  const zip = await JSZip.loadAsync(await original.arrayBuffer());
  const parts = new Parts(zip);
  let story = await parts.read('story/story.xml');
  const storyRels = await parts.read('story/_rels/story.xml.rels');
  if (!story || !storyRels) throw new Error('The original is not a Storyline file.');

  const known = new Map(src.slides.map((s) => [s.id, s]));
  const slides = authored.slides.filter((s) => !s.master && !s.drawAgain);
  const changed = slides.filter((s) => known.has(s.id) && known.get(s.id)!.print !== slidePrint(s));
  const added = slides.filter((s) => !known.has(s.id));
  const nowIds = new Set(slides.map((s) => s.id));
  const removed = src.slides.filter((s) => !nowIds.has(s.id));
  const report: StoryOriginalReport = { fileName: src.fileName, same: slides.length - changed.length - added.length, patched: 0, rebuilt: [], added: added.length, removed: removed.length };
  const warnings: string[] = [];
  const varIds = new Map(src.variables.map((v) => [v.id, v.g]));
  for (const v of authored.variables) if (!varIds.has(v.id)) varIds.set(v.id, guid());
  let kept: string[] = [];
  // With the new slides, whose ids are the same wherever they are named.
  const slideIds = new Map([...src.slides, ...(src.banks ?? []).filter((b) => b.again)].map((s) => [s.id, s.g]));
  for (const s of authored.slides) if (!slideIds.has(s.id)) slideIds.set(s.id, guid());
  // Each question bank as one stand-in slide, as the file's scenes have it.
  const folded = foldBanks(authored, src, slideIds, guid);

  // Where each slide of the file lives.
  const slidePart = new Map<string, string>();
  for (const r of readRels(storyRels)) if (r.type === 'slide') slidePart.set(r.id, r.target.replace(/^\//, ''));
  const pathOf = (g: string) => slidePart.get(partId(g)) ?? '';

  // The background audio's playlist, which triggers name.
  const musicG = playlistG(story) ?? (authored.backgroundAudio?.tracks.length && !authored.backgroundAudio.off ? guid() : undefined);

  const newText = new Map<string, string>(); // slide part -> its new XML, marks and all sorted out
  if (changed.length || added.length) {
    // Read the file again, with the ids it had the first time, to know which
    // block was which object.
    const again = changed.length ? await importStory(original, src.fileName, src.seed, { splitWords: src.words !== 'inside', asBefore201: !src.since, asBefore202: (src.since ?? 0) < 202, asBefore203: (src.since ?? 0) < 203, asBefore205: (src.since ?? 0) < 205, asBefore206: (src.since ?? 0) < 206, asBefore208: (src.since ?? 0) < 208, asBefore210: (src.since ?? 0) < 210, asBefore211: (src.since ?? 0) < 211, asBefore213: (src.since ?? 0) < 213, asBefore214: (src.since ?? 0) < 214, asBefore216: (src.since ?? 0) < 216, asBefore217: (src.since ?? 0) < 217, asBefore218: (src.since ?? 0) < 218, asBefore225: (src.since ?? 0) < 225, asBefore226: (src.since ?? 0) < 226, asBefore227: (src.since ?? 0) < 227, asBefore228: (src.since ?? 0) < 228 }) : null;
    const { keep, project, ownArt } = keepFor(authored, src, story, again, new Set([...changed, ...added].map((s) => s.id)), varIds, slideIds, new Map(folded.draws.filter((d) => !d.again).flatMap((d) => d.members.map((id) => [id, d.g]))));
    keep.musicG = musicG;
    const built = await buildStory(project, keep);
    // Said below, if one really was: a moved 360-degree picture stays Storyline's own.
    warnings.push(...built.result.warnings.filter((w) => w !== PANORAMA_AS_WEB));
    let panoramaAsWeb = built.result.warnings.includes(PANORAMA_AS_WEB) && added.some((s) => slideHasPanorama(s));
    kept = built.result.kept;
    const out = new Parts(built.zip);
    const usedLayouts = await layoutsOf(parts, storyRels);

    const pending: { slide: Slide; path: string; xml: string; from: string }[] = [];
    for (const s of changed) {
      const g = known.get(s.id)!.g;
      const path = pathOf(g);
      const from = `story/slides/${built.slideFiles.get(s.id)}`;
      const was = again!.project.slides.find((x) => x.id === s.id);
      const matches = !!was && slidePrint(was) === known.get(s.id)!.print;
      const mine = await parts.read(path);
      const fresh = await out.read(from);
      let xml: string;
      try {
        if (!matches) throw new Error('this version of Midline reads the file differently from the one that opened it');
        const { inherited, tints } = again!.maps;
        // Artwork from the layout that was changed: that slide or layer gets
        // its own copy of all of it and hides the layout's.
        const own = layoutArtChanged(was!, s, inherited, tints);
        const r = patchSlide({ xml: mine, before: withoutInherited(was!, inherited), after: withoutInherited(s, inherited, own.layers, tints), fresh, maps: again!.maps });
        xml = own.layers.size ? hideLayoutArt(r.xml, new Set([...own.layers].map((id) => (id === s.layers[0].id ? known.get(s.id)!.g : again!.maps.layers.get(id) ?? '')))) : r.xml;
        assertXml(xml, `"${s.name}"`);
        report.patched++;
        if (own.names.length) warnings.push(`${s.name}: you changed ${own.names.map((n) => `"${n}"`).join(', ')} from the slide's layout, so this slide now has its own copy of the layout's artwork. The layout and your other slides are as they were`);
        if (own.tints) warnings.push(`${s.name}: the color a feedback layer puts over the slide comes from its layout, and what you changed on it is not in the saved file. Change it on the layout in Storyline`);
        for (const o of r.rewritten) warnings.push(`${s.name}: "${o}" was written new; the other objects on the slide are as Storyline saved them`);
      } catch (err) {
        xml = focusOrderOf(rebuildSlide(mine, stripMarks(fresh), usedLayouts, was ?? null, s), stripMarks(fresh), was ?? null, s);
        // Its own copies of the layout's artwork were written with it.
        if (ownArt.has(s.id)) xml = hideLayoutArt(xml, null);
        assertXml(xml, `"${s.name}"`);
        warnings.push(...new Set(keep.held.get(s.id) ?? []));
        report.rebuilt.push({ slide: s.name, why: err instanceof Error ? err.message : 'it could not be edited in place' });
      }
      if (slideHasPanorama(s) && xml.split('<web ').length > mine.split('<web ').length) panoramaAsWeb = true;
      pending.push({ slide: s, path, xml, from });
    }
    if (panoramaAsWeb) warnings.push(PANORAMA_AS_WEB);
    const taken = new Set(Object.keys(zip.files).filter((p) => p.startsWith('story/slides/')).map((p) => fileName(p).toLowerCase()));
    let k = src.slides.length + 1;
    for (const s of added) {
      while (taken.has(`slide${k.toString(16)}.xml`)) k++;
      const name = `slide${(k++).toString(16)}.xml`;
      const from = `story/slides/${built.slideFiles.get(s.id)}`;
      pending.push({ slide: s, path: `story/slides/${name}`, xml: layoutsIn(stripMarks(await out.read(from)), usedLayouts), from });
    }

    // Media the new XML names: reuse the file's own copy of the same bytes.
    const outStory = await out.read('story/story.xml');
    const mediaOut = new Map<string, { xml: string; path: string }>();
    const outDoc = readSpans(outStory);
    const outFiles = new Map(Object.keys(built.zip.files).filter((p) => p.startsWith('story/media/')).map((p) => [fileName(p).replace(/\.[^.]+$/, ''), p]));
    for (const m of kidOf(kidOf(outDoc.kids.find((x) => x.name === 'story'), 'mediaLst'), 'mediaLst')?.kids ?? []) {
      const g = attrOf(outStory, m, 'g') ?? '';
      mediaOut.set(g, { xml: textOf(outStory, m), path: outFiles.get(partId(g)) ?? '' });
    }
    const swap = await sameMedia(parts, story, built.zip, mediaOut);
    const addMedia = new Map<string, string>();
    const useMedia = (g: string) => {
      const m = mediaOut.get(g);
      if (!m || addMedia.has(g)) return;
      addMedia.set(g, m.xml);
      // A clip names its caption file.
      const cc = /ClosedCaptionsAssetGuid="([^"]+)"/.exec(m.xml)?.[1];
      if (cc) useMedia(cc);
    };
    const fileOut = new Map([...mediaOut].map(([g, m]) => [fileName(m.path), g]));
    for (const p of pending) {
      let xml = p.xml;
      for (const [from, to] of swap) xml = xml.split(from).join(to.g);
      const rels: Rel[] = [];
      for (const r of readRels(await out.read(relsPathOf(p.from)))) {
        const g = fileOut.get(fileName(r.target));
        if (g && swap.has(g)) {
          if (p.xml.includes(g)) rels.push({ ...r, target: `/${swap.get(g)!.path}` });
          continue;
        }
        // Captions are named by the slide or by the clip they go with.
        const used = !g ? xml.includes(r.id) || [...addMedia.values()].some((x) => x.includes(r.id)) : xml.includes(g) || [...mediaOut].some(([c, m]) => xml.includes(c) && m.xml.includes(`ClosedCaptionsAssetGuid="${g}"`));
        if (!used) continue;
        if (g) useMedia(g);
        rels.push(r);
      }
      const relsPath = relsPathOf(p.path);
      const have = await parts.read(relsPath);
      const targets = new Set(readRels(have).map((r) => r.target));
      const next = addRels(have, rels.filter((r) => !targets.has(r.target) || xml.includes(r.id)).map(relTag));
      if (next) await parts.write(relsPath, next);
      for (const r of rels) {
        const file = r.target.replace(/^\//, '');
        if (!parts.has(file)) parts.bytes(file, await built.zip.file(file)!.async('uint8array'));
      }
      newText.set(p.path, xml);
    }

    // story.xml and theme.xml both list every asset.
    if (addMedia.size) {
      const xml = [...addMedia.values()].join('');
      for (const g of addMedia.keys()) { const file = mediaOut.get(g)!.path; if (file && !parts.has(file)) parts.bytes(file, await built.zip.file(file)!.async('uint8array')); }
      story = intoList(story, ['story', 'mediaLst', 'mediaLst'], xml);
      const theme = await parts.read('story/theme/theme.xml');
      if (theme) await parts.write('story/theme/theme.xml', intoList(theme, [readSpans(theme).kids.find((s) => !s.name.startsWith('?'))!.name, 'assetLst', 'mediaLst'], xml));
    }
    // Variables the new XML brought along (an entry field's own, Score, a
    // model's, a built-in the file did not list).
    const have = new Set([...story.matchAll(/<var g="([^"]+)"/g)].map((m) => m[1]));
    const all = [...newText.values()].join('');
    const mine = new Set(keep.variables.values());
    const bring = [...outStory.matchAll(/<var g="([^"]+)"[^>]*\/>/g)].filter((m) => !have.has(m[1]) && !mine.has(m[1]) && all.includes(m[1])).map((m) => m[0]);
    if (bring.length) story = intoList(story, ['story', 'varLst'], bring.join(''));

    // A result slide added here brings its quiz.
    const quiz = /<quizLst>(<quiz [\s\S]*?<\/quiz>)<\/quizLst>/.exec(outStory)?.[1];
    const quizG = quiz && / g="([^"]+)"/.exec(quiz)?.[1];
    if (quiz && quizG && all.includes(quizG)) {
      const names = new Set([...story.matchAll(/<quiz [^>]*\sname="([^"]+)"/g)].map((m) => m[1]));
      let nth = 1;
      while (names.has(`Quiz${nth}`)) nth++;
      const vars = [...outStory.matchAll(/<var g="([^"]+)"[^>]*name="Quiz1\.[^>]*\/>/g)].filter((m) => !have.has(m[1])).map((m) => m[0]).join('');
      story = intoList(story, ['story', 'quizMgr', 'quizLst'], quiz.replace('name="Quiz1"', `name="Quiz${nth}"`));
      const listed = new Set([...story.matchAll(/<var g="([^"]+)"/g)].map((m) => m[1]));
      story = intoList(story, ['story', 'varLst'], [...vars.matchAll(/<var g="([^"]+)"[^>]*\/>/g)].filter((m) => !listed.has(m[1])).map((m) => m[0]).join(''));
      if (nth > 1) {
        story = story.replace(new RegExp(`(<var g="(?:${[...vars.matchAll(/<var g="([^"]+)"/g)].map((m) => m[1]).join('|')})"[^>]*name=")Quiz1\\.`, 'g'), `$1Quiz${nth}.`);
        for (const p of pending) if (added.includes(p.slide) && p.xml.includes(quizG)) newText.set(p.path, newText.get(p.path)!.split('Quiz1.').join(`Quiz${nth}.`));
      } else story = story.replace(/(<quizMgr [^>]*?lmsResultSlideG=")00000000-0000-0000-0000-000000000000"/, (_m, a: string) => `${a}${/resultSldG="([^"]+)"/.exec(quiz)?.[1] ?? ZERO}"`);
    }
    // File types the package has not held before.
    let types = await parts.read('[Content_Types].xml');
    const need = (await out.read('[Content_Types].xml')).matchAll(/<Default Extension="([^"]+)"[^>]*\/>/g);
    const exts = new Set(Object.keys(zip.files).map((p) => p.split('.').pop()!.toLowerCase()));
    for (const m of need) if (exts.has(m[1]) && !new RegExp(`<Default Extension="${m[1]}"`, 'i').test(types)) types = types.replace(/(<Default [^>]*\/>)(?!<Default)/, `$1${m[0]}`);
    for (const p of pending) if (added.includes(p.slide)) types = types.replace('</Types>', `<Override PartName="/${p.path}" ContentType="application/slide+xml" /></Types>`);
    await parts.write('[Content_Types].xml', types);
    await parts.write('story/_rels/story.xml.rels', addRels(await parts.read('story/_rels/story.xml.rels'), pending.filter((p) => added.includes(p.slide)).map((p) => relTag({ type: 'slide', target: `/${p.path}`, id: partId(keep.slides.get(p.slide.id)!) }))));

    const placed = placeSlides(story, folded);
    const renamed = !again || changed.some((s) => again.project.slides.find((x) => x.id === s.id)?.name !== s.name);
    if (placed !== story || renamed) await parts.write('docProps/summary.xml', summaryOf(await parts.read('docProps/summary.xml'), folded, placed));
    story = placed;
  } else {
    const next = placeSlides(story, folded);
    if (next !== story) { story = next; await parts.write('docProps/summary.xml', summaryOf(await parts.read('docProps/summary.xml'), folded, story)); }
  }

  // Question banks: their questions in story.xml, and the draw slides.
  const knownG = new Set(src.slides.map((s) => s.g));
  story = writeBanks(story, folded, knownG, partId, xa, guid);
  if (folded.draws.some((d) => d.isNew)) {
    const names = new Set(Object.keys(zip.files).filter((p) => p.startsWith('story/slides/')).map((p) => fileName(p).toLowerCase()));
    for (const path of newText.keys()) names.add(fileName(path).toLowerCase());
    const layouts = await layoutsOf(parts, storyRels);
    let k = 1;
    for (const d of folded.draws.filter((x) => x.isNew)) {
      while (names.has(`slide${k.toString(16)}.xml`)) k++;
      const path = `story/slides/slide${(k++).toString(16)}.xml`;
      const made = drawSlideXml(d, folded.ids, { layoutG: layouts.blank, triggers: drawTriggers(d.g), xa, width: authored.slides[0].width, height: authored.slides[0].height, guid });
      warnings.push(...made.notes);
      assertXml(made.xml, `The bank "${d.bank.name}"`);
      newText.set(path, made.xml);
      await parts.write('[Content_Types].xml', (await parts.read('[Content_Types].xml')).replace('</Types>', `<Override PartName="/${path}" ContentType="application/slide+xml" /></Types>`));
      await parts.write('story/_rels/story.xml.rels', addRels(await parts.read('story/_rels/story.xml.rels'), [relTag({ type: 'slide', target: `/${path}`, id: partId(d.g) })]));
    }
  }
  for (const d of folded.draws) {
    if (d.isNew || !d.changed) continue;
    const made = patchDraw(await parts.read(pathOf(d.g)), d, folded.ids, knownG, xa, guid);
    warnings.push(...made.notes);
    assertXml(made.xml, `The bank "${d.bank.name}"`);
    newText.set(pathOf(d.g), made.xml);
  }

  // Slides that are gone: the part, its relationship and its type go too.
  // Media only they used stays listed, as an unused asset does in Storyline.
  for (const s of [...removed, ...folded.gone]) {
    const path = pathOf(s.g);
    if (!path) continue;
    parts.remove(path);
    parts.remove(relsPathOf(path));
    const id = partId(s.g);
    let rels = await parts.read('story/_rels/story.xml.rels');
    for (const r of readRels(rels)) if (r.id === id) rels = rels.replace(r.raw, '');
    await parts.write('story/_rels/story.xml.rels', rels);
    await parts.write('[Content_Types].xml', (await parts.read('[Content_Types].xml')).replace(new RegExp(`<Override PartName="/${path.replace(/[.\\]/g, '\\$&')}"[^>]*/>`), ''));
    // A deleted result slide takes its quiz with it.
    for (const q of kidOf(kidOf(readSpans(story).kids.find((x) => x.name === 'story'), 'quizMgr'), 'quizLst')?.kids ?? []) {
      if (attrOf(story, q, 'resultSldG') !== s.g) continue;
      const e = new Edits(story);
      e.replace(q, '');
      story = e.apply();
      warnings.push('a result slide was deleted, so its quiz was taken out too; check Results in Storyline if other slides show its score');
      break;
    }
    story = story.split(`<item>${s.g}</item>`).join('').split(`="${s.g}"`).join(`="${ZERO}"`);
  }
  for (const [path, xml] of newText) await parts.write(path, xml);
  if (removed.length) {
    for (const path of slidePart.values()) {
      if (!parts.has(path)) continue;
      const text = await parts.read(path);
      let next = text;
      for (const s of removed) next = next.split(`="${s.g}"`).join(`="${ZERO}"`);
      if (next !== text) { await parts.write(path, next); warnings.push('a trigger that jumped to a deleted slide now has no slide to go to'); }
    }
  }

  // Variables: values and names in place, new ones added, deleted ones out
  // unless something in the file still reads them.
  story = await variablesOf(parts, story, authored, src, varIds);

  // Background audio, when it was changed here.
  const music = authored.backgroundAudio;
  if (src.background === undefined ? music : fingerprint(music ?? null) !== src.background) {
    if (!hasBackground(story) && (!music || music.off)) { if (music) warnings.push(BACKGROUND_OFF); }
    else {
      const fresh = (music?.tracks ?? []).filter((t) => src.background === undefined || !hasBackground(story) || !/^bgt_\d+$/.test(t.id));
      const made = await audioAssets(fresh);
      const clips = new JSZip();
      const listed = new Map<string, { xml: string; path: string }>();
      const assets = new Map<string, string>();
      fresh.forEach((t, i) => {
        const a = made[i];
        if (!a) { warnings.push(`background audio: "${t.name}" could not be read, so it was left out`); return; }
        clips.file(a.path, a.bytes, { createFolders: false });
        listed.set(a.g, a);
        assets.set(t.id, a.g);
      });
      const added = await addMedia(parts, story, clips, listed, { ext: 'mp3', type: 'audio/mp3' });
      story = added.story;
      for (const [id, g] of assets) if (added.same.has(g)) assets.set(id, added.same.get(g)!.g);
      // Ids from an older Midline say nothing about the file's own tracks.
      story = writeBackground(story, music, (t) => assets.get(t.id), guid, musicG);
    }
  }

  // The theme and pass mark, when they were changed here.
  if (authored.theme && fingerprint(themeCore(authored.theme)) !== src.theme) {
    for (const path of Object.keys(zip.files).filter((p) => /^story\/slideMasters\/[^/]+\.xml$/.test(p))) await parts.write(path, themeMasterXml(await parts.read(path), authored.theme));
  }
  const pass = authored.completion?.passingScore;
  if (src.passingScore !== undefined && pass !== undefined && pass !== src.passingScore) story = story.replace(/(<quiz [^>]*?passScore=")[^"]*"/, (_m, a: string) => `${a}${Math.round(pass)}"`);
  if (fingerprint(authored.resources ?? []) !== src.resources) warnings.push('the list under Resources was changed here but not in the Storyline file; change it in Storyline under Player');
  warnings.push(...await playerOf(parts, authored, src));
  story = await logoAndGlossary(parts, story, authored, src, warnings);
  story = updateGuides(story, slides, src.guides);
  if (src.player) story = menuEntries(story, folded.project, folded.ids);

  assertXml(story, 'The course');
  await parts.write('story/story.xml', story);
  return { blob: await storyBlob(zip), slides: slides.length, warnings: [...new Set(warnings)], kept, original: report };
}

const themeCore = (t: NonNullable<Project['theme']>) => ({ accent: t.accent, colors: t.colors, fonts: t.fonts });

// `own` names the layers that keep their copies, all but the tints.
function withoutInherited(slide: Slide, inherited: Set<string>, own: Set<string> = new Set(), tints: Set<string> = new Set()): Slide {
  return { ...slide, layers: slide.layers.map((l) => {
    const out = own.has(l.id) ? tints : inherited;
    return l.blocks.some((b) => out.has(b.id)) ? { ...l, blocks: l.blocks.filter((b) => !out.has(b.id)) } : l;
  }) };
}

// The artwork from a slide's layout that the author moved, changed, deleted,
// restacked, made an answer or gave a trigger, and the layers it is on. The
// slide's own part of the file has no object for it.
function layoutArtChanged(was: Slide, now: Slide, inherited: Set<string>, tints: Set<string> = new Set()): { layers: Set<string>; names: string[]; tints: boolean } {
  const print = (b: Block) => { const { locked: _l, editorHidden: _h, ...rest } = b; return fingerprint(rest); };
  const answers = (s: Slide) => new Set((s.question?.choices ?? []).flatMap((c) => [c.blockId, c.targetId]));
  const before = answers(was), after = answers(now);
  const oldTriggers = new Set(was.triggers.map((t) => fingerprint(t)));
  const newTriggers = JSON.stringify(now.triggers.filter((t) => !oldTriggers.has(fingerprint(t))));
  const out = { layers: new Set<string>(), names: [] as string[], tints: false };
  for (const l of was.layers) {
    const art = l.blocks.filter((b) => inherited.has(b.id));
    const on = now.layers.find((x) => x.id === l.id);
    if (!art.length || !on) continue;
    const left = new Map(on.blocks.map((b) => [b.id, b]));
    const touched = (b: Block) => !left.has(b.id) || print(b) !== print(left.get(b.id)!) || before.has(b.id) !== after.has(b.id) || newTriggers.includes(b.id);
    const changed = art.filter(touched);
    // The layout's artwork always sits under the slide's own objects.
    const order = on.blocks.filter((b) => inherited.has(b.id)).map((b) => b.id);
    const moved = on.blocks.slice(0, order.length).some((b, i) => b.id !== order[i]) || (!changed.length && order.some((id, i) => id !== art[i]?.id));
    if (changed.some((b) => tints.has(b.id))) out.tints = true;
    const list = changed.filter((b) => !tints.has(b.id));
    if (!list.length && !moved) continue;
    out.layers.add(l.id);
    out.names.push(...(list.length ? list : art.filter((b) => !tints.has(b.id))).map((b) => blockDisplayName(b)));
  }
  return out;
}

// Turns on "Hide background graphics" for the slide and the layers named, or
// for all of them that take artwork from a layout.
function hideLayoutArt(xml: string, only: Set<string> | null): string {
  const e = new Edits(xml);
  walkSpans(readSpans(xml), (s) => {
    if (s.name !== 'sld' && s.name !== 'bankSld' && s.name !== 'feedBackLayer') return;
    if (only && !only.has(attrOf(xml, s, 'g') ?? '')) return;
    e.attrs(s, { showMasterSp: 'true' });
  });
  return e.apply();
}

// The ids the file already has, and the project as it should be written:
// artwork a slide takes from its layout is not written on the slide again.
function keepFor(authored: Project, src: StorySource, story: string, again: StoryImportResult | null, only: Set<string>, variables: Map<string, string>, slides: Map<string, string>, jumps: Map<string, string>): { keep: StoryKeep; project: Project; ownArt: Set<string> } {
  const quizzes = new Map<string, QuizIds>();
  let mainQuiz: QuizIds | undefined;
  const slideOf = new Map(src.slides.map((s) => [s.g, s.id]));
  const lms = /lmsResultSlideG="([^"]+)"/.exec(story)?.[1];
  for (const [tag] of story.matchAll(/<quiz [^>]*>/g)) {
    const at = (n: string) => new RegExp(`\\s${n}="([^"]*)"`).exec(tag)?.[1] ?? ZERO;
    const q: QuizIds = { g: at('g'), resultSlideG: at('resultSldG'), score: at('scorePoints'), scorePct: at('scorePct'), pass: at('passPoints'), passPct: at('passPct') };
    const id = slideOf.get(q.resultSlideG);
    if (id) quizzes.set(id, q);
    if (!mainQuiz || q.resultSlideG === lms) mainQuiz = q;
  }
  const blocks = new Map<string, string>(), layers = new Map<string, string>(), paths = new Map<string, string>();
  if (again) {
    const used = new Set<string>();
    // A shape with words is two blocks here: the first carries the id.
    for (const [id, g] of again.maps.blocks) if (!used.has(g)) { used.add(g); blocks.set(id, g); }
    for (const [id, g] of again.maps.layers) layers.set(id, g);
    for (const [id, g] of again.maps.paths) paths.set(id, g);
  }
  // Copies of a layout's artwork are left out while they are as they came;
  // an author who changed one gets the slide's own copy written.
  const ownArt = new Set<string>(), newTint = new Set<string>();
  const inheritedOk = (s: Slide): boolean => {
    const was = again?.project.slides.find((x) => x.id === s.id);
    if (!was || !again) return false;
    const art = layoutArtChanged(was, s, again.maps.inherited, again.maps.tints);
    const ok = !art.layers.size && !art.tints && fingerprint(was.background) === fingerprint(s.background);
    if (!ok) ownArt.add(s.id);
    if (art.tints) newTint.add(s.id);
    return ok;
  };
  const project: Project = { ...authored, slides: authored.slides.map((s) => {
    if (!only.has(s.id) || !again) return s;
    // A feedback layer's tint stays the layout's unless it was changed.
    if (!inheritedOk(s)) return newTint.has(s.id) ? s : withoutInherited(s, again.maps.tints);
    const { background: _bg, ...rest } = withoutInherited(s, again.maps.inherited);
    return rest as Slide;
  }) };
  const keep: StoryKeep = {
    only, slides, layers, blocks, paths, jumps,
    variables,
    builtIns: new Map([...story.matchAll(/<var [^>]*>/g)].filter(([t]) => / type="builtIn"/.test(t)).map(([t]) => [/ name="([^"]+)"/.exec(t)?.[1] ?? '', / g="([^"]+)"/.exec(t)?.[1] ?? ''])),
    quizzes, ...(mainQuiz ? { mainQuiz } : {}),
    asWas: new Set(authored.slides.flatMap((s) => {
      const first = again?.project.slides.find((x) => x.id === s.id);
      if (!first) return [];
      const was = new Map(first.triggers.map((t) => [t.id, fingerprint(t)]));
      return [...s.triggers.filter((t) => was.get(t.id) === fingerprint(t)).map((t) => t.id), ...(s.question && fingerprint(s.question) === fingerprint(first.question) ? [s.id] : [])];
    })),
    held: new Map()
  };
  return { keep, project, ownArt };
}

// ---------- layouts ----------
interface Layouts { all: Set<string>; blank: string; question: string; layer: string }
// The file's own layouts for things Midline writes new: a blank one for a
// new slide, the Question one, and the one layers in this file use.
async function layoutsOf(parts: Parts, storyRels: string): Promise<Layouts> {
  const all = new Set<string>();
  let blank = '', question = '', feedback = '', any = '', bare = false;
  for (const master of Object.keys(parts.zip.files).filter((p) => /^story\/slideMasters\/[^/]+\.xml$/.test(p)).sort()) {
    const m = await parts.read(master);
    const forFeedback = /<master [^>]*\srole="Feedback"/i.test(m) || /<master [^>]*\sname="Feedback/i.test(m);
    for (const r of readRels(await parts.read(relsPathOf(master)))) {
      const t = await parts.read(r.target.replace(/^\//, ''));
      const tag = /<layout [^>]*>/.exec(t)?.[0];
      if (!tag) continue;
      const at = (n: string) => new RegExp(`\\s${n}="([^"]*)"`).exec(tag)?.[1] ?? '';
      const g = at('internalG') || at('g');
      all.add(g);
      any ||= g;
      const empty = !/<shapeLst>/.test(t);
      if (empty && forFeedback) feedback ||= g;
      // One that hides the master's artwork, where there is one.
      if (empty && !forFeedback && (!blank || (!bare && at('showMasterSp') === 'true'))) { blank = g; bare = at('showMasterSp') === 'true'; }
      if (at('name') === 'Question' && !forFeedback) question ||= g;
    }
  }
  // What this file's own layers use comes first.
  const seen = new Map<string, number>();
  for (const r of readRels(storyRels).filter((x) => x.type === 'slide')) {
    for (const m of (await parts.read(r.target.replace(/^\//, ''))).matchAll(/<(?:sldLayer|feedBackLayer) [^>]*?layoutG="([^"]+)"/g)) seen.set(m[1], (seen.get(m[1]) ?? 0) + 1);
  }
  const layer = all.has(SHELL_LAYER_LAYOUT) ? SHELL_LAYER_LAYOUT : [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (feedback || blank || any);
  return { all, blank: blank || any, question: question || blank || any, layer };
}
// Layout ids of Midline's shell that this file does not have, swapped for its own.
function layoutsIn(xml: string, l: Layouts): string {
  const doc = readSpans(xml);
  const e = new Edits(xml);
  walkSpans(doc, (s) => {
    const g = s.name === 'sld' || s.name === 'sldLayer' || s.name === 'feedBackLayer' ? attrOf(xml, s, 'layoutG') : undefined;
    if (!g || l.all.has(g)) return;
    e.attrs(s, { layoutG: s.name !== 'sld' ? l.layer : attrOf(xml, s, 'layoutType') === 'Quiz Questions' ? l.question : l.blank });
  });
  return e.apply();
}

// Puts the slide's focus order in, or takes it out when it was turned off here.
function focusOrderOf(xml: string, fresh: string, was: Slide | null, now: Slide): string {
  if (!now.focusOrder?.length && !was?.focusOrder?.length) return xml;
  return writeTabOrder(xml, now.focusOrder?.length ? tabOrderOf(fresh, partId) : undefined, partId) ?? xml;
}

// An edited slide that can't be patched: its objects, triggers and layers
// are written new, inside the slide the file already has.
function rebuildSlide(mine: string, fresh: string, l: Layouts, was: Slide | null, now: Slide): string {
  const f = layoutsIn(fresh, l);
  const a = readSpans(mine).kids[0], b = readSpans(f).kids[0];
  const e = new Edits(mine);
  for (const name of ['tmProps', 'shapeLst', 'trigLst', 'note', 'navData'] as const) {
    const x = kidOf(a, name), y = kidOf(b, name);
    if (name === 'note' && was && was.notes === now.notes) continue;
    if (name === 'navData' && was && fingerprint(was.nav) === fingerprint(now.nav)) continue;
    if (x && y) e.replace(x, textOf(f, y));
  }
  // A transition Midline doesn't know stays unless the author picked another.
  if (!was || was.transition !== now.transition || was.transitionSeconds !== now.transitionSeconds) {
    const x = kidOf(a, 'trans'), y = kidOf(b, 'trans');
    if (x && y) e.replace(x, textOf(f, y));
  }
  const la = kidOf(a, 'sldLayerLst'), lb = kidOf(b, 'sldLayerLst');
  if (la) e.replace(la, lb ? textOf(f, lb) : '');
  else if (lb) e.insert((kidOf(a, 'navData') ?? kidOf(a, 'trigLst')!).end, textOf(f, lb));
  const keepLayout = f.includes('layoutType="Quiz Questions"') === mine.includes('layoutType="Quiz Questions"');
  e.attrs(a, {
    name: xa(now.name), resetMode: attrOf(f, b, 'resetMode') ?? 'auto', advMode: attrOf(f, b, 'advMode') ?? 'user', hideToc: attrOf(f, b, 'hideToc') ?? 'false',
    layoutType: attrOf(f, b, 'layoutType') ?? 'Content', ...(keepLayout ? {} : { layoutG: attrOf(f, b, 'layoutG')! })
  });
  return e.apply();
}

// ---------- media ----------
async function sameMedia(parts: Parts, story: string, built: JSZip, mediaOut: Map<string, { xml: string; path: string }>): Promise<Map<string, { g: string; path: string }>> {
  const out = new Map<string, { g: string; path: string }>();
  if (!mediaOut.size) return out;
  const files = new Map(Object.keys(parts.zip.files).filter((p) => p.startsWith('story/media/')).map((p) => [fileName(p).replace(/\.[^.]+$/, ''), p]));
  const mine: { g: string; path: string }[] = [];
  const list = kidOf(kidOf(readSpans(story).kids.find((s) => s.name === 'story'), 'mediaLst'), 'mediaLst');
  for (const m of list?.kids ?? []) {
    const g = attrOf(story, m, 'g') ?? '';
    const path = files.get(partId(g));
    if (path) mine.push({ g, path });
  }
  const byHash = new Map<string, { g: string; path: string }>();
  for (const m of mine) byHash.set(md5(await parts.zip.file(m.path)!.async('uint8array')), m);
  for (const [g, m] of mediaOut) {
    // A clip with captions is its own entry: the captions may differ.
    if (!m.path || /hasClosedCaptions="true"/.test(m.xml)) continue;
    const hit = byHash.get(md5(await built.file(m.path)!.async('uint8array')));
    if (hit) out.set(g, hit);
  }
  return out;
}

// Bring course-wide media (music, the logo) into the file: listed in story.xml
// and the theme, named by both, unless the file has the same bytes already.
async function addMedia(parts: Parts, story: string, built: JSZip, listed: Map<string, { xml: string; path: string }>, kind: { ext: string; type: string }): Promise<{ story: string; same: Map<string, { g: string; path: string }> }> {
  const same = await sameMedia(parts, story, built, listed);
  const bring = [...listed].filter(([g]) => !same.has(g));
  if (!bring.length) return { story, same };
  const xml = bring.map(([, a]) => a.xml).join('');
  const theme = await parts.read('story/theme/theme.xml');
  if (theme) await parts.write('story/theme/theme.xml', intoList(theme, [readSpans(theme).kids.find((s) => !s.name.startsWith('?'))!.name, 'assetLst', 'mediaLst'], xml));
  for (const [, a] of bring) parts.bytes(a.path, await built.file(a.path)!.async('uint8array'));
  await parts.write('story/_rels/story.xml.rels', addRels(await parts.read('story/_rels/story.xml.rels'), bring.map(([, a]) => relTag({ type: 'media', target: `/${a.path}`, id: `R${guid().replace(/-/g, '').slice(0, 16)}` }))));
  const types = await parts.read('[Content_Types].xml');
  if (!new RegExp(`<Default Extension="${kind.ext}"`, 'i').test(types)) await parts.write('[Content_Types].xml', types.replace(/(<Default [^>]*\/>)(?!<Default)/, `$1<Default Extension="${kind.ext}" ContentType="${kind.type}" />`));
  return { story: intoList(story, ['story', 'mediaLst', 'mediaLst'], xml), same };
}

// Add elements at the end of a list found by its path of names.
function intoList(xml: string, path: string[], add: string): string {
  if (!add) return xml;
  let s: Span | undefined = readSpans(xml);
  for (const name of path) s = kidOf(s, name);
  if (!s) throw new Error(`The Storyline file has no ${path[path.length - 1]} to add to.`);
  const e = new Edits(xml);
  e.inner(s, innerOf(xml, s) + add);
  return e.apply();
}

// ---------- order, scenes and menu ----------
const groupsOf = (p: Project) => sceneGroups({ ...p, slides: p.slides.filter((s) => !s.master) });

function placeSlides(story: string, f: FoldedBanks): string {
  const p = f.project, src = f.src!, gs = f.ids;
  const groups = groupsOf(p);
  const sceneOf = new Map(src.scenes.filter((s) => s.id).map((s) => [s.id!, s]));
  const single = src.scenes.find((s) => s.id === null);
  const want = groups.map((g, i) => {
    const s = (g.scene && sceneOf.get(g.scene.id)) ?? (i === 0 ? single : undefined);
    // The file's own name stays unless it was changed here.
    return { g: s?.g ?? guid(), isNew: !s, name: s && (!g.scene || g.scene.name === s.name) ? null : g.scene?.name ?? 'Scene 1', ids: g.slides.map((x) => gs.get(x.id)!) };
  });
  const doc = readSpans(story);
  const list = kidOf(doc.kids.find((s) => s.name === 'story'), 'sceneLst');
  if (!list) return story;
  const known = new Set(src.slides.map((s) => partId(s.g)));
  const scenes = list.kids.map((s) => ({ el: s, g: attrOf(story, s, 'g') ?? '', ids: (kidOf(s, 'sldIdLst')?.kids ?? []).map((k) => innerOf(story, k)) }));
  const sig = (x: { g: string; ids: string[] }[]) => JSON.stringify(x.map((s) => [s.g, s.ids]));
  const names = want.some((w) => w.name !== null && !w.isNew);
  if (!names && sig(want.map((w) => ({ g: w.g, ids: w.ids.map(partId) }))) === sig(scenes.map((s) => ({ g: s.g, ids: s.ids.filter((x) => known.has(x)) })).filter((s) => s.ids.length))) return story;

  let out = '';
  const used = new Set<string>();
  for (const w of want) {
    const old = scenes.find((s) => s.g === w.g);
    used.add(w.g);
    if (!old) { out += `<scene g="${w.g}" verG="${guid()}" name="${xa(w.name ?? 'Scene')}" desc="" primaryId="${ZERO}" sceneType="scene" collapse="false"><sldIdLst>${w.ids.map((g) => `<sldId>${partId(g)}</sldId>`).join('')}</sldIdLst><localizedName /></scene>`; continue; }
    // Entries Midline does not know (a question draw) stay after the slide they followed.
    const ids = w.ids.map(partId);
    old.ids.forEach((x, i) => {
      if (known.has(x)) return;
      const before = old.ids.slice(0, i).reverse().find((y) => ids.includes(y));
      ids.splice(before ? ids.indexOf(before) + 1 : 0, 0, x);
    });
    const e = new Edits(story);
    const box = kidOf(old.el, 'sldIdLst');
    if (box) e.inner(box, ids.map((x) => `<sldId>${x}</sldId>`).join(''));
    if (w.name !== null) e.attrs(old.el, { name: xa(w.name) });
    const whole = e.apply();
    out += whole.slice(old.el.start, whole.length - (story.length - old.el.end));
  }
  // A scene Midline showed no slides from (only draws, or empty) stays; one
  // whose slides were all deleted or moved away goes.
  for (const s of scenes) if (!used.has(s.g) && !s.ids.some((x) => known.has(x))) out += textOf(story, s.el);
  const e = new Edits(story);
  e.inner(list, out);
  return menuOf(e.apply(), want, new Set(src.slides.map((s) => s.g)), new Set(src.scenes.map((s) => s.g)), new Set(f.draws.map((d) => d.g)));
}

// The menu keeps its entries, with their own titles and nesting. Deleted
// slides leave it, new ones go in after the slide they follow, and it is laid
// out again in story order only when slides moved.
function menuOf(story: string, want: { g: string; isNew: boolean; name: string | null; ids: string[] }[], oldSlides: Set<string>, oldScenes: Set<string>, draws: Set<string>): string {
  const doc = readSpans(story);
  const toc = kidOf(doc.kids.find((s) => s.name === 'story'), 'toc');
  const top = kidOf(toc, 'entryLst');
  if (!toc || !top) return story;
  interface Entry { el: Span | null; ref: string; kids: Entry[]; slide: boolean }
  const read = (list: Span | undefined): Entry[] => (list?.kids ?? []).map((el) => ({ el, ref: attrOf(story, el, 'refG') ?? '', kids: read(kidOf(el, 'entryLst')), slide: el.name === 'tocSlideEntry' || el.name === 'tocSlideDrawEntry' }));
  let tree = read(top);
  const nowSlides = new Set(want.flatMap((w) => w.ids)), nowScenes = new Set(want.map((w) => w.g));
  const prune = (list: Entry[]): Entry[] => list.flatMap((x) => {
    const kids = prune(x.kids);
    const dead = (x.slide && oldSlides.has(x.ref) && !nowSlides.has(x.ref)) || (oldScenes.has(x.ref) && !nowScenes.has(x.ref));
    return dead ? kids : [{ ...x, kids }];
  });
  tree = prune(tree);
  const flat = (list: Entry[]): Entry[] => list.flatMap((x) => [x, ...flat(x.kids)]);
  const orderNow = flat(tree).filter((x) => nowSlides.has(x.ref)).map((x) => x.ref);
  const orderWant = want.flatMap((w) => w.ids);
  const inOrder = JSON.stringify(orderNow) === JSON.stringify(orderWant.filter((g) => orderNow.includes(g)));
  const entry = (ref: string, slide: boolean): Entry => ({ el: null, ref, kids: [], slide });
  const sceneHome = new Map<string, string>();
  const homes = (list: Entry[], scene: string) => list.forEach((x) => { if (x.slide) sceneHome.set(x.ref, scene); homes(x.kids, nowScenes.has(x.ref) ? x.ref : scene); });
  homes(tree, '');
  const sameHomes = want.every((w) => w.ids.every((g) => !sceneHome.get(g) || sceneHome.get(g) === w.g));
  if (!inOrder || !sameHomes) {
    const by = new Map(flat(tree).map((x) => [x.ref, x]));
    const extra = tree.filter((x) => !nowScenes.has(x.ref) && !nowSlides.has(x.ref));
    tree = [...want.map((w) => ({ ...(by.get(w.g) ?? entry(w.g, false)), kids: w.ids.map((g) => ({ ...(by.get(g) ?? entry(g, true)), kids: [] })) })), ...extra];
  } else {
    const find = (list: Entry[], ref: string): { list: Entry[]; i: number } | null => {
      for (let i = 0; i < list.length; i++) { if (list[i].ref === ref) return { list, i }; const k = find(list[i].kids, ref); if (k) return k; }
      return null;
    };
    // A slide the menu had left out before stays out: only new ones go in.
    want.forEach((w, wi) => {
      let scene = find(tree, w.g);
      if (!scene && (w.isNew || w.ids.some((g) => !oldSlides.has(g)))) {
        const prev = wi > 0 ? find(tree, want[wi - 1].g) : null;
        const list = prev?.list ?? tree;
        list.splice(prev ? prev.i + 1 : 0, 0, entry(w.g, false));
        scene = find(tree, w.g);
      }
      w.ids.forEach((g, i) => {
        if (oldSlides.has(g) || find(tree, g)) return;
        const before = w.ids.slice(0, i).reverse().map((x) => find(tree, x)).find(Boolean);
        if (before) before.list.splice(before.i + 1, 0, entry(g, true));
        else scene!.list[scene!.i].kids.unshift(entry(g, true));
      });
    });
  }
  const write = (x: Entry): string => {
    const kids = x.kids.map(write).join('');
    if (!x.el && draws.has(x.ref)) return drawEntryXml(x.ref, guid);
    if (!x.el) { const n = x.slide ? 'tocSlideEntry' : 'tocSceneEntry'; return `<${n} g="${guid()}" verG="${guid()}" refG="${x.ref}" corG="${guid()}" expanded="true">${kids ? `<entryLst>${kids}</entryLst>` : '<entryLst />'}<localizedName /></${n}>`; }
    const list = kidOf(x.el, 'entryLst');
    if (!list) return textOf(story, x.el);
    return story.slice(x.el.start, list.start) + (kids ? `<entryLst>${kids}</entryLst>` : '<entryLst />') + story.slice(list.end, x.el.end);
  };
  const e = new Edits(story);
  e.replace(top, tree.length ? `<entryLst>${tree.map(write).join('')}</entryLst>` : '<entryLst />');
  return e.apply();
}

// Menu titles and slides left out of the menu, as set in Midline. Only
// entries that differ are touched.
function menuEntries(story: string, p: Project, gs: Map<string, string>): string {
  const tocOf = () => kidOf(readSpans(story).kids.find((s) => s.name === 'story'), 'toc');
  const entriesOf = (list: Span | undefined): Map<string, Span> => {
    const out = new Map<string, Span>();
    if (list) walkSpans(list, (s) => { if (s.name === 'tocSlideEntry' || s.name === 'tocSlideDrawEntry' || s.name === 'tocSceneEntry') out.set(attrOf(story, s, 'refG') ?? '', s); });
    return out;
  };
  let entries = entriesOf(kidOf(tocOf(), 'entryLst'));
  if (![...entries.values()].some((s) => s.name === 'tocSlideEntry')) return story;
  const apply = (fn: (e: Edits, toc: Span) => void) => {
    const e = new Edits(story);
    fn(e, tocOf()!);
    story = e.apply();
    entries = entriesOf(kidOf(tocOf(), 'entryLst'));
  };
  const homes = new Map((kidOf(readSpans(story).kids.find((s) => s.name === 'story'), 'sceneLst')?.kids ?? []).flatMap((s, scene) =>
    (kidOf(s, 'sldIdLst')?.kids ?? []).map((k, at) => [innerOf(story, k), { scene: attrOf(story, s, 'g') ?? '', name: (title: string) => xa(menuEntryName(scene + 1, at + 1, title)) }] as const)));
  let before: { g: string; scene: string } | null = null;
  for (const group of groupsOf(p)) for (const s of group.slides) {
    if (s.lightbox) continue;
    const g = gs.get(s.id);
    if (!g) continue;
    const home = homes.get(partId(g));
    if (isDrawStub(s)) { before = { g, scene: home?.scene ?? '' }; continue; }
    const scene = home?.scene ?? '', named = home?.name ?? ((title: string) => xa(menuEntryName(1, 1, title)));
    const el = entries.get(g);
    if (s.menu?.hidden) {
      if (el) apply((e, toc) => {
        const list = kidOf(el, 'entryLst');
        // What sat under it moves up into its place.
        e.replace(el, list ? innerOf(story, list) : '');
        const gone = kidOf(toc, 'deleted');
        const copy = `${story.slice(el.start, el.openEnd).replace(/\s*\/>$/, '>')}<entryLst /></tocSlideEntry>`;
        if (gone) e.inner(gone, innerOf(story, gone) + copy);
      });
      continue;
    }
    const title = s.menu?.title?.trim() ?? '';
    if (!el) {
      const at: Span | undefined = before && before.scene === scene ? entries.get(before.g) : undefined;
      const parent = entries.get(scene);
      const row = `<tocSlideEntry g="${guid()}" verG="${guid()}"${title ? ` name="${named(title)}"` : ''} refG="${g}" corG="${guid()}" expanded="true"><entryLst /><localizedName /></tocSlideEntry>`;
      const list = kidOf(parent, 'entryLst');
      if (at || list) apply((e, toc) => {
        if (at) e.insert(at.end, row);
        else e.inner(list!, row + innerOf(story, list!));
        const gone = kidOf(toc, 'deleted');
        const old = gone?.kids.filter((k) => attrOf(story, k, 'refG') === g) ?? [];
        for (const k of old) e.replace(k, '');
      });
    } else {
      // Compared as read, since Storyline writes some characters as codes.
      const was = menuTitle(unxa(attrOf(story, el, 'name') ?? ''));
      const shown = was !== s.name ? was : '';
      if (shown !== title) apply((e) => {
        const tag = story.slice(el.start, el.openEnd).replace(/\sname="[^"]*"/, '');
        const next = title ? tag.replace(/(\sverG="[^"]*")/, (m) => `${m} name="${named(title)}"`) : tag;
        e.replace({ ...el, end: el.openEnd }, next);
      });
    }
    before = { g, scene };
  }
  return story;
}

// What Storyline's Open dialog shows.
function summaryOf(xml: string, f: FoldedBanks, story: string): string {
  const p = f.project, src = f.src!, gs = f.ids;
  if (!xml) return xml;
  const doc = readSpans(xml);
  const root = doc.kids.find((s) => s.name === 'summary');
  const list = kidOf(root, 'scenes');
  if (!list) return xml;
  const slides = new Map<string, string>(), scenes = new Map<string, Span>();
  for (const s of list.kids) { scenes.set(attrOf(xml, s, 'g') ?? '', s); for (const k of kidOf(s, 'slides')?.kids ?? []) slides.set(attrOf(xml, k, 'g') ?? '', textOf(xml, k)); }
  const names = new Map([...story.matchAll(/<scene g="([^"]+)"[^>]*?\sname="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const home = new Map(readSpans(story).kids.find((s) => s.name === 'story')!.kids.find((s) => s.name === 'sceneLst')!.kids.flatMap((s) => (kidOf(s, 'sldIdLst')?.kids ?? []).map((k) => [innerOf(story, k), attrOf(story, s, 'g') ?? ''] as const)));
  const thumb = /thumbnail="([^"]*)"/.exec(xml)?.[1] ?? '';
  const known = groupsOf(p);
  const e = new Edits(xml);
  e.inner(list, known.filter((g) => g.slides.length).map((g) => {
    const sg = home.get(partId(gs.get(g.slides[0].id)!)) ?? '';
    const inner = g.slides.map((s) => {
      const id = gs.get(s.id)!;
      const old = slides.get(id);
      if (!old && isDrawStub(s) && !f.draws.some((d) => d.isNew && d.stub === s.id)) return '';
      return old && isDrawStub(s) ? old : old ? withAttr(old.slice(0, old.indexOf('>') + 1), 'name', xa(s.name)) + old.slice(old.indexOf('>') + 1) : `<slide name="${xa(s.name)}" g="${id}" verG="${guid()}" note="" thumbnail="${thumb}" />`;
    }).join('');
    return `<scene name="${names.get(sg) ?? ''}" g="${sg}"><slides>${inner}</slides></scene>`;
  }).join(''));
  let out = e.apply();
  const total = p.slides.filter((s) => !s.master).length - src.slides.length;
  out = out.replace(/slidecount="(\d+)"/, (_m, n: string) => `slidecount="${Math.max(1, Number(n) + total)}"`);
  // The start path ends with the first slide's part id.
  const first = known[0]?.slides[0], was = src.slides[0];
  if (first && was && gs.get(first.id) !== was.g) out = out.replace(`.${partId(was.g).slice(1)}"`, `.${partId(gs.get(first.id)!).slice(1)}"`);
  return out;
}

// ---------- variables and player ----------
async function variablesOf(parts: Parts, story: string, p: Project, src: StorySource, ids: Map<string, string>): Promise<string> {
  const was = new Map(src.variables.map((v) => [v.id, v]));
  const doc = readSpans(story);
  const list = kidOf(doc.kids.find((s) => s.name === 'story'), 'varLst');
  if (!list) return story;
  const byG = new Map(list.kids.map((s) => [attrOf(story, s, 'g') ?? '', s]));
  const e = new Edits(story);
  const typeOf = (t: string) => (t === 'boolean' ? 'bool' : t === 'number' ? 'num' : 'text');
  const valueOf = (v: Project['variables'][number]) => (v.type === 'boolean' ? (v.defaultValue ? 'True' : 'False') : String(v.defaultValue ?? ''));
  const randomOf = (v: Project['variables'][number]) => { const r = randomRange(v); return { isRandom: r ? 'true' : 'false', randomMin: String(r?.min ?? 0), randomMax: String(r?.max ?? 0) }; };
  const nameOf = (n: string) => xa(n.replace(/[^A-Za-z0-9_]/g, '_'));
  let extra = '';
  for (const v of p.variables) {
    const old = was.get(v.id);
    const el = old && byG.get(old.g);
    if (el) { if (old.print !== variablePrint(v)) e.attrs(el, { name: nameOf(v.name), dataType: typeOf(v.type), val: xa(valueOf(v)), ...randomOf(v) }); continue; }
    extra += `<var g="${ids.get(v.id) ?? guid()}" verG="${guid()}" name="${nameOf(v.name)}" dataType="${typeOf(v.type)}" val="${xa(valueOf(v))}" type="user" propPath="" ${randomAttrs(v)} defaultEmptyIfZero="false" />`;
  }
  const have = new Set(p.variables.map((v) => v.id));
  const lost = src.variables.filter((v) => !have.has(v.id));
  if (lost.length) {
    const texts = [innerOf(story, list) ? story.slice(0, list.start) + story.slice(list.end) : story];
    for (const path of Object.keys(parts.zip.files).filter((x) => /^story\/.*\.xml$/.test(x) && x !== 'story/story.xml')) texts.push(await parts.read(path));
    for (const v of lost) { const el = byG.get(v.g); if (el && !texts.some((t) => t.includes(v.g))) e.replace(el, ''); }
  }
  const out = e.apply();
  return intoList(out, ['story', 'varLst'], extra);
}

// The player's logo and glossary, when they were changed here. A course opened
// before Midline read them has no record: a logo or terms added here go in,
// and what the file has on its own stays.
async function logoAndGlossary(parts: Parts, story: string, p: Project, src: StorySource, warnings: string[]): Promise<string> {
  const path = 'story/playerProps.xml';
  const before = await parts.read(path);
  if (!before) return story;
  let xml = before;
  const missing: string[] = [];
  const put = (what: string, next: string | null) => { if (next === null) missing.push(what); else xml = next; };

  const logo = p.player?.logo, alt = p.player?.logoAlt;
  if ((logo ? fingerprint(logo) : '') !== (src.logo ?? '')) {
    if (!logo) put('the logo', writeLogo(xml, null));
    else {
      const pic = await pictureAsset(logo, 'Logo');
      if (!pic) warnings.push('the logo could not be read, so the one in the Storyline file was kept');
      else {
        const built = new JSZip();
        built.file(pic.path, pic.bytes, { createFolders: false });
        const next = writeLogo(xml, pic, alt);
        if (next !== null) {
          const added = await addMedia(parts, story, built, new Map([[pic.g, pic]]), { ext: 'png', type: 'image/png' });
          story = added.story;
          const g = added.same.get(pic.g)?.g;
          put('the logo', g ? next.replace(`<logo assetguid="${pic.g}"`, `<logo assetguid="${g}"`) : next);
        } else missing.push('the logo');
      }
    }
  } else if (logo && (alt ?? '') !== (src.player?.logoAlt ?? '')) put("the logo's description", writeLogoAlt(xml, alt));

  const mine = p.glossary ?? [];
  const shown = p.player?.glossaryTab !== false;
  if (src.glossary === undefined) {
    if (mine.length) {
      const theirs = readGlossary(xml).terms;
      put('the glossary', writeGlossary(xml, [...theirs, ...mine.filter((m) => !theirs.some((t) => t.term === m.term))], shown, guid));
    }
  } else if (fingerprint(mine) !== src.glossary || shown !== (src.player?.glossaryTab !== false)) {
    put('the glossary', writeGlossary(xml, mine, shown && mine.some((t) => t.term.trim()), guid));
  }
  if (missing.length) warnings.push(`${missing.join(' and ')} changed here but not in the Storyline file; change it in Storyline under Player`);
  if (xml !== before) { assertXml(xml, 'The player'); await parts.write(path, xml); }
  return story;
}

// The player: only what was changed here goes into the file. A course opened
// before Midline read the player settings has no record of them, so there only
// a read-only seekbar asked for here is written.
async function playerOf(parts: Parts, p: Project, src: StorySource): Promise<string[]> {
  const path = 'story/playerProps.xml';
  const xml = await parts.read(path);
  if (!xml) return [];
  const mode = p.player?.seekbar;
  if (!src.player) {
    if (mode === 'readonly' || mode === 'afterComplete') await parts.write(path, xml.replace(new RegExp(`(<option name="${mode === 'readonly' ? 'readonly' : 'readonlyOnce'}" value=")false"`), '$1true"'));
    return [];
  }
  const now = p.player ?? defaultPlayerSettings();
  // "Use the course accent" is a color of its own in Storyline.
  const accent = now.accent ?? p.theme?.accent;
  const title = p.title.trim() && p.title !== src.title ? p.title.trim() : undefined;
  const out = writePlayer(xml, src.player, { ...now, ...(accent ? { accent } : {}) }, title);
  if (out.xml !== xml) { assertXml(out.xml, 'The player'); await parts.write(path, out.xml); }
  return out.notes;
}
