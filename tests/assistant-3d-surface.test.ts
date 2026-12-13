// The AI assistant and 3D models: what zoom means in a view (and that a
// close-up has a focus point the camera turns round), hotspots put on the
// model's surface between the assistant's steps, the surface check it reads,
// and pictures attached to a chat message.
import { createProject } from '../src/schema/factory';
import { runTool } from '../src/assistant/tools';
import { settleModels, surfaceReport } from '../src/assistant/surface';
import { lerpView, moveTarget } from '../src/blocks/model3d/cameraTrack';
import { surfaceSpots, snapToSurface } from '../src/three/viewer';
import { placedHotspots } from '../src/blocks/model3d/shared';
import { runChecks } from '../src/publish/checks';
import { visionByName, blindModelMessage, looksLikeImageRefusal, type ChatImage } from '../src/assistant/vision';
import { claudeDialect } from '../src/assistant/claude';
import { chatDialect } from '../src/assistant/openai';
import { runTurn, type Dialect } from '../src/assistant/run';
import type { AssistantSettings } from '../src/assistant/client';
import type { Model3dProps, Project } from '../src/schema/types';
import type { SurfaceSpot, Vec3 } from '../src/three/engineApi';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, got: unknown) => eq(name, !!got, true);
const throws = (name: string, fn: () => unknown, part: string) => {
  let message = '';
  try { fn(); } catch (e) { message = (e as Error).message; }
  eq(name, message.includes(part), true);
  if (!message.includes(part)) console.log('   message was:', message || '(nothing thrown)');
};

// An OBJ cube, side 2, centred: after Midline scales it to radius 1 its
// faces sit at 1/sqrt(3) = 0.577 from the centre.
const CUBE = `v -1 -1 -1\nv 1 -1 -1\nv 1 1 -1\nv -1 1 -1\nv -1 -1 1\nv 1 -1 1\nv 1 1 1\nv -1 1 1
f 1 3 2\nf 1 4 3\nf 5 6 7\nf 5 7 8\nf 1 2 6\nf 1 6 5\nf 4 7 3\nf 4 8 7\nf 1 5 8\nf 1 8 4\nf 2 3 7\nf 2 7 6\n`;
const cubeSrc = `data:text/plain;base64,${Buffer.from(CUBE).toString('base64')}`;
const F = 1 / Math.sqrt(3);

function modelProject(): { p: Project; m: string } {
  const p = createProject();
  const m = JSON.parse(runTool(p, 'add_block', { slide_id: p.slides[0].id, type: 'model3d', x: 100, y: 100, props: { src: cubeSrc, format: 'obj' } }).result).block_id;
  return { p, m };
}
const propsOf = (p: Project, m: string) => p.slides[0].layers[0].blocks.find((b) => b.id === m)!.props as Model3dProps;

async function main() {
// ---- zoom ---------------------------------------------------------------------
{
  const { p, m } = modelProject();
  runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h1', title: 'Front', body: '', position: [0, 0, 0.9] }], views: [{ id: 'v1', name: 'Close', facing: 'h1' }] } });
  const v = propsOf(p, m).views[0];
  eq('a view facing a hotspot is a close-up by default, looking at the hotspot', [v.zoom, v.target, v.yaw, v.pitch, v.aim], [0.3, [0, 0, 0.9], 0, 0, 'h1']);
  throws('a zoom too close for a centred view is refused, and says how to close in', () => runTool(p, 'update_block', { block_id: m, props: { views: [{ id: 'v2', name: 'Near', yaw: 0, pitch: 0, zoom: 0.2 }] } }), 'give the view facing');
  throws('zoom is explained as distance when it is too far', () => runTool(p, 'update_block', { block_id: m, props: { views: [{ id: 'v2', name: 'Far', yaw: 0, pitch: 0, zoom: 8 }] } }), 'smaller numbers are closer');
  throws('a focused view has a closest zoom too', () => runTool(p, 'update_block', { block_id: m, props: { views: [{ id: 'v2', name: 'Very', facing: 'h1', zoom: 0.01 }] } }), '0.08');
  // (A refused call's changes are thrown away by the editor, which runs each tool on a copy.)
  propsOf(p, m).views = propsOf(p, m).views.filter((x) => x.id === 'v1');
  // A view saved long ago with a zoom the camera ignores does not block other
  // changes; only views the call sets are checked.
  propsOf(p, m).views.push({ id: 'old', name: 'Old', yaw: 0, pitch: 0, zoom: 0.2 });
  runTool(p, 'update_block', { block_id: m, props: { alt: 'A cube' } });
  eq('an old view is not this call\'s business', propsOf(p, m).alt, 'A cube');

  // The camera track slides the focus point across with the rest.
  const half = lerpView({ yaw: 0, pitch: 0, zoom: 1 }, { yaw: 90, pitch: 0, zoom: 0.3, target: [0, 0, 1] }, 0.5);
  eq('a camera move slides toward the focus point', [half.zoom, half.target], [0.65, [0, 0, 0.5]]);
  eq('a move to a focused view goes to its focus point', moveTarget({ ...propsOf(p, m), views: [{ id: 'a', name: 'A', yaw: 1, pitch: 2, zoom: 0.3, target: [0, 0, 1] }] }, { id: 'x', at: 0, viewId: 'a', duration: 1 }), { yaw: 1, pitch: 2, zoom: 0.3, target: [0, 0, 1] });
}

// ---- the surface, with the real engine code on a cube ---------------------------
const look = { src: cubeSrc, format: 'obj' as const, lighting: 'flat' as const };
const near = (a: number[], b: number[], tol = 0.01) => a.every((x, i) => Math.abs(x - b[i]) < tol);
const spots = await surfaceSpots(look, [[0, 0, 0.9], [0, 0, F], [0.3, 0.2, 0.1]]);
yes('a point floating in front lands on the front face', near(spots[0]!.position, [0, 0, F]));
yes('and says how far off it was', Math.abs(spots[0]!.gap - (0.9 - F)) < 0.01);
yes('a point on the surface is 0 off', spots[1]!.gap < 0.005);
yes('a point inside goes to the nearest face', near(spots[2]!.position, [0.3, 0.2, F]) || near(spots[2]!.position, [F, 0.2, 0.1]));
yes('the aim for a front-face spot looks from the front', Math.abs(spots[0]!.aim.yaw) < 1 && Math.abs(spots[0]!.aim.pitch) < 1);
const snapped = await snapToSurface(look, [[0, 0.9, 0], [0, F, 0]]);
eq('snapping keeps a point already on the surface where it is', snapped[1], [0, F, 0]);
yes('and moves one above the top to the top', near(snapped[0]!, [0, F, 0]));

// ---- between the assistant's steps --------------------------------------------
const engine = { surfaceSpots };
{
  const { p, m } = modelProject();
  runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h1', title: 'Front', body: '', position: [0, 0, 0.9] }, { id: 'h2', title: 'Top', body: '', position: [0, F, 0] }], views: [{ id: 'v1', name: 'Front close-up', facing: 'h1' }] } });
  const lines = await settleModels(p, engine);
  const pr = propsOf(p, m);
  yes('the floating hotspot is on the surface', near(pr.hotspots[0].position, [0, 0, F]));
  eq('the marks are gone', [pr.hotspots.some((h) => h.snap), pr.views.some((v) => v.aim)], [false, false]);
  yes('the view facing it follows it', near(pr.views[0].target!, [0, 0, F]));
  yes('and looks from an angle that sees it', Math.abs(pr.views[0].yaw) < 1);
  yes('the assistant hears which hotspot moved and how far', lines.join(' ').includes('"Front" (0.32 off)') && lines.join(' ').includes('1 more were on it already'));
  yes('and that the view looks from a clear angle', lines.join(' ').includes('The view "Front close-up" looks'));

  // A hotspot left floating (from before this fix), found and fixed in one request.
  pr.hotspots[1].position = [0.2, 1.1, 0];
  const report = await surfaceReport(p.slides, engine);
  yes('get_slide hears which hotspot floats, by how much', report.includes('1 of 2 hotspots float') && report.includes('h2 "Top"') && report.includes('put_hotspots_on_model'));
  const out = runTool(p, 'put_hotspots_on_model', { block_id: m });
  eq('put_hotspots_on_model marks them all', propsOf(p, m).hotspots.map((h) => h.snap), [true, true]);
  yes('and says so', out.note.includes('2 hotspots'));
  await settleModels(p, engine);
  yes('then they are on the model', near(propsOf(p, m).hotspots[1].position, [0.2, F, 0]));
  yes('and the report agrees', (await surfaceReport(p.slides, engine)).includes('all 2 hotspots are on the model'));
  throws('a hotspot it does not have is refused with the ones it has', () => runTool(p, 'put_hotspots_on_model', { block_id: m, hotspot_ids: ['h9'] }), 'h1 (Front)');
  eq('without the engine nothing is settled and the marks stay', [await settleModels(p, null), await surfaceReport(p.slides, null)], [[], '']);
}

// ---- hotspots with no place ------------------------------------------------------
// Nathan asked to "readd hotspots and definitions": the AI wrote 15 hotspots
// with no position, and the model stopped showing ("position is not iterable").
{
  const { p, m } = modelProject();
  runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h1', title: 'Front', body: '', position: [0, 0, F] }] } });
  throws('a new hotspot with no position and no part is refused, and says what to give', () => runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h1', title: 'Front', body: '' }, { id: 'hCochlea', title: 'Cochlea', body: 'Hears.' }] } }), 'needs a place on the model');
  throws('so is one whose position is not three numbers', () => runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h2', title: 'Odd', body: '', position: 'top' }] } }), 'position: [x, y, z]');
  // (A refused call's changes are thrown away by the editor; put h1 back.)
  propsOf(p, m).hotspots = [{ id: 'h1', title: 'Front', body: '', position: [0, 0, F] }];
  runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h1', title: 'Front face', body: 'New words' }, { id: 'h2', title: 'Top', body: '', position: { x: 0, y: '0.5', z: 0 } }, { id: 'h3', title: 'Side', body: '', part: 'side' }] } });
  const hs = propsOf(p, m).hotspots;
  eq('an existing hotspot rewritten without a position keeps its place', [hs[0].title, hs[0].position], ['Front face', [0, 0, F]]);
  eq('a position given as {x, y, z} is taken as three numbers', hs[1].position, [0, 0.5, 0]);
  eq('a hotspot with a part starts at the centre until it goes on its part', hs[2].position, [0, 0, 0]);

  // A project saved with hotspots that have no place (before this fix).
  const pr = propsOf(p, m);
  pr.hotspots = [{ id: 'h1', title: 'Front', body: '', position: [0, 0, F] }, { id: 'hLost', title: 'Cochlea', body: '' } as unknown as Model3dProps['hotspots'][number]];
  runTool(p, 'update_block', { block_id: m, props: { alt: 'An ear' } });
  eq('other changes to the model still work', propsOf(p, m).alt, 'An ear');
  const report = await surfaceReport(p.slides, engine);
  yes('get_slide says which hotspots have no place and how to give one', report.includes('hLost "Cochlea"') && report.includes('no place on the model') && report.includes('the other 1 hotspots are on the model'));
  throws('put_hotspots_on_model cannot place one with no place, and says so', () => runTool(p, 'put_hotspots_on_model', { block_id: m }), 'hLost (Cochlea)');
  const lines = await settleModels(p, engine);
  eq('settling skips it without failing', Array.isArray(lines), true);
  eq('the surface check gives no spot for a point that is not three numbers', await surfaceSpots(look, [undefined as unknown as Vec3, [0, 0, 0.9]]).then((r) => [r[0], !!r[1]]), [null, true]);
  eq('the player and editor views draw only placed hotspots', placedHotspots(propsOf(p, m)).map((h) => h.id), ['h1']);
  const issue = runChecks(p, 'web').find((c) => c.title.includes('no place on the model'));
  yes('the Issues list warns about it', issue && issue.sev === 'warn' && issue.title.startsWith('1 3D hotspot has'));
  // Giving it a part fixes it.
  runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h1', title: 'Front', body: '', position: [0, 0, F] }, { id: 'hLost', title: 'Cochlea', body: '', part: 'cochlea' }] } });
  eq('then it has a place', placedHotspots(propsOf(p, m)).length, 2);
  eq('and the warning is gone', runChecks(p, 'web').some((c) => c.title.includes('no place on the model')), false);
}

// ---- pictures in the chat ----------------------------------------------------------
{
  const set = (provider: AssistantSettings['provider'], model = ''): AssistantSettings => ({ provider, models: { [provider]: model }, customUrl: 'http://localhost:11434/v1' });
  eq('Claude and Gemini models see pictures', [visionByName(set('claude')), visionByName(set('gemini'))], ['yes', 'yes']);
  eq('Qwen3 8B in Ollama does not; vision models there do', ['qwen3:8b', 'qwen2.5vl:7b', 'qwen3-vl:8b', 'gemma3:12b', 'llama3.2-vision', 'llava:13b'].map((x) => visionByName(set('custom', x))), ['no', 'yes', 'yes', 'yes', 'yes', 'yes']);
  eq('OpenAI and OpenRouter names', [visionByName(set('openai', 'gpt-5-mini')), visionByName(set('openai', 'gpt-3.5-turbo')), visionByName(set('openrouter', 'meta-llama/llama-3.3-70b-instruct')), visionByName(set('openrouter', 'some/new-model'))], ['yes', 'no', 'no', 'unknown']);
  yes('the message for a model that cannot see pictures names it and what to do', blindModelMessage(set('custom', 'qwen3:8b')).includes('qwen3:8b cannot see pictures') && blindModelMessage(set('custom', 'qwen3:8b')).includes('qwen2.5vl'));
  yes('a service error about images is spotted', looksLikeImageRefusal('model does not support image input') && !looksLikeImageRefusal('Incorrect API key'));

  const pic: ChatImage = { name: 'shot.png', mediaType: 'image/png', data: 'iVBORw0KGgo=' };
  const c = claudeDialect('k', 'claude-opus-5-5').user('Make it look like this', '[ctx]', [pic]) as { content: { type: string; source?: { data: string } }[] };
  eq('Claude gets the picture first, then the words', c.content.map((b) => b.type), ['image', 'text', 'text']);
  eq('as base64', c.content[0].source?.data, 'iVBORw0KGgo=');
  const empty = claudeDialect('k', 'claude-opus-5-5').user('', '[ctx]', [pic]) as { content: { type: string }[] };
  eq('a picture with no words sends no empty text block', empty.content.map((b) => b.type), ['image', 'text']);
  const o = chatDialect('https://x/v1', 'k', 'm').user('Like this', '[ctx]', [pic]);
  eq('the chat format carries it as an image_url data URL', Array.isArray(o.content) && o.content.map((x) => x.type), ['text', 'image_url']);
  eq('without pictures the message is plain text as before', chatDialect('https://x/v1', 'k', 'm').user('Hi', '[ctx]').content, 'Hi\n\n[ctx]');

  // The loop sends the pictures with the first message only, and waits for
  // a tool that runs async (the editor's surface step).
  const sent: unknown[][] = [];
  let n = 0;
  const dialect: Dialect<unknown> = {
    user: (text, context, images) => ({ text, images: images ?? [] }),
    send: async (messages) => {
      sent.push(structuredClone(messages));
      return n++ === 0
        ? { texts: [], calls: [{ id: 'a', name: 'get_course', input: {} }], end: 'tools', message: { said: 'call' } }
        : { texts: ['Done.'], calls: [], end: 'done', message: { said: 'done' } };
    },
    results: (r) => [{ results: r.map((x) => x.content) }]
  };
  const turn = await runTurn([], 'Look', '[ctx]', dialect, {
    runTool: async () => { await new Promise((r) => setTimeout(r, 5)); return { result: 'measured', note: 'n' }; },
    onText: () => {}, onStep: () => {}
  }, new AbortController().signal, [pic]);
  eq('the turn finishes after an async tool', turn.status, 'done');
  eq('the first message carries the picture', (sent[0][0] as { images: ChatImage[] }).images.map((x) => x.name), ['shot.png']);
  eq('and the async result went back', (sent[1][2] as { results: string[] }).results, ['measured']);
}

// Pictures never reach the project.
{
  const { p } = modelProject();
  yes('nothing about chat pictures is in the project', !JSON.stringify(p).includes('iVBORw0KGgo='));
}

}
void (null as unknown as SurfaceSpot | Vec3);
main().then(() => {
  if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
  console.log('\nall passed');
}, (e) => { console.log('FAIL threw', e); process.exit(1); });
