import JSZip from 'jszip';
import { googleFontsHref } from '../shared/fonts';
import type { Block, Project } from '../schema/types';
import type { PublishTarget } from '../tracking';
import { shownLanguage, sourceView } from '../engine/languages';
import { completionNeedsPass, passingScoreOf } from '../engine/scoring';
import { activityIdFor, aiccFiles, cmi5Xml, scorm12Manifest, scorm2004Manifest, tincanXml } from './manifests';
import { storylineReadme, storylineSnippet } from './storylineSnippet';
import { riseReadme, riseSnippet } from './riseSnippet';
// Baked at build time by the forgePlayerHtml vite plugin: the fully built,
// single-file player.html as a string. Empty in dev mode.
import playerHtml from 'virtual:player-html';
// The 3D engine (three.js), built separately as a plain script. Only courses
// with a 3D model carry it, so every other course stays its old size.
import threeEngineJs from 'virtual:three-engine';

export interface PublishResult {
  filename: string;
  blob: Blob;
}

export function publishAvailable(): boolean {
  return playerHtml.length > 0;
}

// Embed the project JSON and the publish flag into the player HTML. The
// JSON goes into an inert script tag; '<' is escaped so learner content
// containing "</script>" can never break out of the tag.
export function buildPublishedHtml(project: Project, target: PublishTarget | 'rise', opts: { review?: boolean; video?: boolean } = {}): string {
  // Where the course was opened from is the author's business, not the learner's.
  // A video is one language, the one shown; a course carries them all.
  const course = opts.video ? shownLanguage(project) : sourceView(project);
  // So are the scripts given to AI voices, and the warnings they reviewed.
  const json = JSON.stringify({ ...course, storySource: undefined, reviewed: undefined }, (key, value) => (key === 'voiceScript' || key === 'spoken' ? undefined : value)).replace(/</g, '\\u003c');
  // Preload any Google fonts the project uses so published text renders in
  // the chosen face without a flash (the app also lazy-loads them, but the
  // link here covers the very first paint).
  const fontLink = project.fonts && project.fonts.length
    ? `<link rel="stylesheet" href="${googleFontsHref(project.fonts)}">\n`
    : '';
  // Fonts embedded from an imported PowerPoint travel with the course as
  // @font-face data URLs so the deck's own typeface renders offline.
  const embeddedCss = (project.embeddedFonts ?? [])
    .map((f) =>
      `@font-face{font-family:'${f.family}';src:url(${f.dataUrl});` +
      `font-weight:${f.weight ?? 400};font-style:${f.italic ? 'italic' : 'normal'};font-display:swap;}`
    )
    .join('');
  const embeddedStyle = embeddedCss ? `<style>${embeddedCss}</style>\n` : '';
  // '</script' inside the engine would end the tag early; '<\/' is the same
  // string to JavaScript.
  const engine = usesThree(project) && threeEngineJs
    ? `<script>${threeEngineJs.replace(/<\/(script)/gi, '<\\/$1')}</script>\n`
    : '';
  const inject =
    fontLink +
    embeddedStyle +
    engine +
    `<script>window.FORGE_PUBLISH = { target: ${JSON.stringify(target)}${opts.review ? ', review: true' : ''}${opts.video ? ', video: true' : ''} };</script>\n` +
    `<script id="forge-project" type="application/json">${json}</script>\n`;
  // Insert right after <head> opens so the flag exists before the app boots.
  const marker = /<head>/i;
  if (marker.test(playerHtml)) return playerHtml.replace(marker, (m) => `${m}\n${inject}`);
  return inject + playerHtml;
}

// The review copy: one HTML file with the comments panel, no LMS. The
// course's open comments travel with it so reviewers see the thread.
export function buildReviewHtml(project: Project): Blob {
  return new Blob([buildPublishedHtml(project, 'web', { review: true })], { type: 'text/html' });
}

export function reviewFilename(project: Project): string {
  return `${slugFile(project.title)}-review.html`;
}

// Does any slide hold a 3D model (inside groups too)?
export function usesThree(project: Project): boolean {
  const has = (blocks: Block[]): boolean => blocks.some((b) =>
    b.type === 'model3d' || (b.type === 'group' && has((b.props as { blocks: Block[] }).blocks)));
  return project.slides.some((s) => s.layers.some((l) => has(l.blocks)));
}

// Size of the 3D engine a course with a model carries (bytes).
export function threeEngineBytes(): number {
  return threeEngineJs.length > 0 ? threeEngineJs.length : 700_000;
}

function slugFile(title: string): string {
  const s = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'course';
}

export async function buildPackage(project: Project, target: PublishTarget | 'rise'): Promise<PublishResult> {
  const base = slugFile(project.title);
  // Rise rides the storyline adapter: same postMessage contract, different
  // receiving end (the code block snippet instead of an SL trigger).
  const html = buildPublishedHtml(project, target === 'rise' ? 'storyline' : target);

  if (target === 'web') {
    return {
      filename: `${base}.html`,
      blob: new Blob([html], { type: 'text/html' })
    };
  }

  const zip = new JSZip();
  zip.file('index.html', html);

  switch (target) {
    case 'scorm12':
      zip.file('imsmanifest.xml', scorm12Manifest(project.title, manifestPassMark(project)));
      break;
    case 'scorm2004':
      zip.file('imsmanifest.xml', scorm2004Manifest(project.title, manifestPassMark(project), project.completion?.scorm2004Edition ?? 4));
      break;
    case 'xapi':
      zip.file('tincan.xml', tincanXml(project.title, activityIdFor(project.title)));
      break;
    case 'cmi5':
      zip.file('cmi5.xml', cmi5Xml(project.title, activityIdFor(project.title), {
        needsPass: completionNeedsPass(project), masteryScore: manifestPassMark(project)
      }));
      break;
    case 'aicc':
      for (const [name, text] of Object.entries(aiccFiles(project.title, manifestPassMark(project)))) zip.file(name, text);
      break;
    case 'storyline':
      zip.file('storyline-bridge.js', storylineSnippet(project));
      zip.file('README.txt', storylineReadme(project));
      break;
    case 'rise':
      // Rise's Code Block takes a ZIP upload and refuses one with no
      // index.html at its root ("Your ZIP file must contain an index.html
      // file"), so the course stays as index.html. The older route (host the
      // course yourself and paste a snippet that iframes it) is kept in a
      // folder for people who need it.
      zip.file('README.txt', riseReadme(project));
      zip.file('hosted-option/rise-code-block.html', riseSnippet(project));
      break;
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return { filename: packageFilename(project, target), blob };
}

// The file a publish will produce, so the dialog can show it up front.
export function packageFilename(project: Project, target: PublishTarget | 'rise'): string {
  const base = slugFile(project.title);
  if (target === 'web') return `${base}.html`;
  const suffix =
    target === 'scorm12' ? 'scorm12' :
    target === 'scorm2004' ? 'scorm2004' :
    target === 'xapi' ? 'xapi' :
    target === 'cmi5' ? 'cmi5' :
    target === 'aicc' ? 'aicc' :
    target === 'rise' ? 'rise-code-block' : 'storyline-webobject';
  return `${base}-${suffix}.zip`;
}

// Size of the player runtime that every package carries (bytes).
export function playerRuntimeBytes(): number {
  // The dev server has no baked player; use the size of a current build.
  return playerHtml.length > 0 ? playerHtml.length : 490_000;
}

export function downloadBlob(result: PublishResult): void {
  const url = URL.createObjectURL(result.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Pass mark to declare in the manifest. Only when the author asked for one
// (a pass-gated completion rule, or an explicit pass mark): declaring a
// mastery score hands pass/fail to the LMS, which would change how existing
// score-reporting courses are graded.
function manifestPassMark(project: Project): number | undefined {
  const explicit = typeof project.completion?.passingScore === 'number';
  return completionNeedsPass(project) || explicit ? passingScoreOf(project) : undefined;
}
