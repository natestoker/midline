// The script behind an AI voice and the course's drawing guides: read from a
// .story file, used in the editor, and saved back over the original.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { check, eq, finish, launch, editorPage, axeViolations } from './harness.mjs';

const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(e.message));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
// A stand-in for the voice model, which can't be downloaded here.
await ed.evaluate(() => {
  window.__ttsSaid = [];
  window.__midlineTts = { generate: async (text) => { window.__ttsSaid.push(text); return { audio: new Float32Array(2400).map((_, i) => Math.sin(i / 5) * 0.3), sampling_rate: 24000 }; } };
});
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
const partsOf = async (bytes) => {
  const parts = {};
  for (const [name, file] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!file.dir) parts[name] = await file.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return parts;
};
const differ = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]);
const closeReport = async () => { await ed.waitForSelector('.story-report'); await ed.locator('.story-report .btn-accent').click(); };
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await closeReport();
  return bytes;
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Voice.story', mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}
const tone = () => {
  const b = Buffer.alloc(44 + 16000);
  b.write('RIFF', 0); b.writeUInt32LE(16036, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(16000, 40);
  return `data:audio/wav;base64,${b.toString('base64')}`;
};
const SCRIPT = 'Welcome aboard. Safety & care come first.';
const guide = (axis, pos) => ({ id: `${axis}${pos}`, axis, pos });
const lines = (s) => (s.guides ?? []).map((g) => `${g.axis}${g.pos}`);
const setIn = (parts) => /<guideLst>[\s\S]*?<\/guideLst>/.exec(parts['story/story.xml'])?.[0];

const slide = (id, guides, blocks = []) => ({ id, title: id, name: id, width: 960, height: 540, triggers: [], guides, timeline: { duration: 5, autoAdvance: false }, layers: [{ id: `${id}-base`, name: 'base', visible: true, visibleByDefault: true, blocks }] });
await set({
  id: 'p', title: 'Voice', variables: [],
  slides: [
    slide('One', [guide('v', 192), guide('h', 300)], [{ id: 'vo', type: 'audio', name: 'Welcome', x: 20, y: 20, w: 240, h: 44, timing: { start: 0, end: 1 }, props: { src: tone(), controls: false, autoplay: true, label: 'Welcome', hideInPlayer: true } }]),
    slide('Two', [guide('v', 192)])
  ]
});
const plain = await save();
eq('a new file gets the guides every slide has', setIn(await partsOf(plain)), '<guideLst><vert><guide pos="-288" /></vert><horz /></guideLst>');

// The script as Storyline keeps it, inside the clip's entry in story.xml.
const zip = await JSZip.loadAsync(plain);
const story = await zip.file('story/story.xml').async('string');
const spoken = `<aiAudioTts text="${SCRIPT.replace('&', '&amp;')}" generateCaptions="true" stability="0.5" speed="1" similarityBoost="0.75" style="0" speakerBoost="true" voiceId="abc" modelId="m" publicVoiceId="" publicOwnerId="" publicVoiceName="" checksum="" />`;
zip.file('story/story.xml', story.replace(/(<audio g="[^>]*>)(<langAltText \/>)?/, (_m, a, b = '') => `${a}${b}${spoken}`).replace(/<guideLst>.*?<\/guideLst>/s, '<guideLst><vert><guide pos="-288" /><guide pos="288" /></vert><horz><guide pos="-162" /></horz></guideLst>'), { createFolders: false });
const made = await zip.generateAsync({ type: 'nodebuffer' });
const first = await partsOf(made);
check('the test file holds a script', first['story/story.xml'].includes(spoken));

const opened = await open(made);
const voiceOf = (p) => p.slides[0].layers[0].blocks.find((b) => b.type === 'audio');
eq('the script comes in with the audio', voiceOf(opened).props.voiceScript, SCRIPT);
eq('every slide gets the guides', opened.slides.map(lines), [['v192', 'v768', 'h108'], ['v192', 'v768', 'h108']]);
eq('saved with no edits, every part is identical', differ(first, await partsOf(await save())), []);

// ---- guides ----
await ed.evaluate((id) => window.__forgeStore.getState().select({ slideId: id }), opened.slides[0].id);
await ed.getByRole('button', { name: 'View', exact: true }).click();
await ed.getByRole('button', { name: '+ H guide' }).click();
eq('a guide on one slide only leaves the file alone', differ(first, await partsOf(await save())), []);
await ed.getByRole('button', { name: 'Use on every slide' }).click();
eq('the other slide gets it too', lines((await project()).slides[1]), ['v192', 'v768', 'h108', 'h270']);
const second = await partsOf(await save());
eq('now only story.xml changes', differ(first, second), ['story/story.xml']);
eq('and only its guides', second['story/story.xml'].replace(/<guideLst>.*?<\/guideLst>/s, '') === first['story/story.xml'].replace(/<guideLst>.*?<\/guideLst>/s, ''), true);
eq('measured from the middle', setIn(second), '<guideLst><vert><guide pos="-288" /><guide pos="288" /></vert><horz><guide pos="-162" /><guide pos="0" /></horz></guideLst>');

// ---- the script ----
await set(opened);
await ed.evaluate(([s, b]) => { window.__forgeStore.getState().select({ slideId: s }); window.__forgeStore.getState().select({ blockId: b, blockIds: [] }); }, [opened.slides[0].id, voiceOf(opened).id]);
const box = ed.getByLabel('Voice script');
await box.waitFor();
eq('the inspector shows it', await box.inputValue(), SCRIPT);
await box.fill('Hello again.');
eq('editing only the script changes nothing in the file', differ(first, await partsOf(await save())), []);
await ed.getByRole('button', { name: 'Make audio from the script' }).click();
eq('the voice settings pass axe', await axeViolations(ed, '.bake-narration'), []);
if (process.env.SHOTS) await ed.screenshot({ path: `${process.env.SHOTS}/voice-script.png` });
await ed.getByRole('button', { name: 'Make and replace the audio' }).click();
await ed.waitForFunction((was) => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.type === 'audio').props.src !== was, voiceOf(opened).props.src);
eq('the voice reads the new script', await ed.evaluate(() => window.__ttsSaid.join(' ')), 'Hello again.');
const third = await open(await save());
eq('new audio does not come back with the old script', voiceOf(third).props.voiceScript, undefined);
check('and it is the new clip', voiceOf(third).props.src !== voiceOf(opened).props.src);

// ---- a published course ----
const dir = mkdtempSync(join(tmpdir(), 'voice-script-'));
const out = join(dir, 'packager.cjs');
await build({
  entryPoints: ['src/publish/packager.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error',
  plugins: [{
    name: 'virtual', setup(b) {
      b.onResolve({ filter: /^virtual:/ }, (a) => ({ path: a.path, namespace: 'v' }));
      b.onLoad({ filter: /.*/, namespace: 'v' }, () => ({ contents: 'export default "<html><head></head></html>";', loader: 'js' }));
    }
  }]
});
const html = require(out).buildPublishedHtml(opened, 'web');
rmSync(dir, { recursive: true, force: true });
check('a published course has the audio without the script', html.includes(opened.title) && !html.includes('Welcome aboard') && !html.includes('voiceScript'));

eq('no errors', errors, []);
await browser.close();
finish();
