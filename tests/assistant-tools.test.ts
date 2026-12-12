import { createDemoProject, createProject } from '../src/schema/factory';
import { ACTION_HELP, EVENT_HELP, isReadOnly, runTool, TOOLS } from '../src/assistant/tools';
import { asksToContinue, asksToDelete, MAX_ROUNDS, runTurn, type Dialect, type TurnHost } from '../src/assistant/run';
import { claudeDialect, readClaudeReply, type ClaudeMsg as Msg, type ClaudeReply as Reply } from '../src/assistant/claude';
import { chatDialect, explainServiceError, readChatReply, ServiceError, type ChatMsg } from '../src/assistant/openai';
import { baseUrlOf, isReady, modelOf, PROVIDERS, type AssistantSettings } from '../src/assistant/client';
import { SYSTEM_PROMPT } from '../src/assistant/prompt';
import { slideTriggerIssues } from '../src/engine/validate';
import type { Block, Project } from '../src/schema/types';

// The AI Assistant's tools, and the loop that runs them for Claude.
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
const json = (p: Project, name: string, input: unknown) => JSON.parse(runTool(p, name, input).result);

// ---- the tool list -----------------------------------------------------------
eq('every tool has a description and an object schema', TOOLS.filter((t) => !t.description || t.input_schema.type !== 'object').map((t) => t.name), []);
eq('tool names are unique', new Set(TOOLS.map((t) => t.name)).size, TOOLS.length);
eq('the look-up tools are read-only', TOOLS.filter((t) => t.readOnly).map((t) => t.name), ['get_course', 'find', 'get_slide', 'get_block_defaults']);
eq('a changing tool is not read-only', isReadOnly('add_block'), false);
yes('the prompt lists every event and action', Object.keys(EVENT_HELP).concat(Object.keys(ACTION_HELP)).every((k) => SYSTEM_PROMPT.includes(`- ${k}`)));
throws('an unknown tool is refused', () => runTool(createProject(), 'format_disk', {}), 'no tool named');

// ---- reading -----------------------------------------------------------------
const demo = createDemoProject();
const before = JSON.stringify(demo);
const course = json(demo, 'get_course', {});
eq('get_course lists every slide in order', course.slides.map((s: { id: string }) => s.id), demo.slides.map((s) => s.id));
eq('slides are numbered from 1', course.slides[0].number, 1);
eq('variables come with their ids', course.variables.length, demo.variables.length);
const first = json(demo, 'get_slide', { slide_id: demo.slides[0].id });
eq('get_slide gives the blocks of each layer', first.layers[0].blocks.length, demo.slides[0].layers[0].blocks.length);
const withTriggers = demo.slides.find((s) => s.triggers.length)!;
yes('each trigger comes with a sentence', json(demo, 'get_slide', { slide_id: withTriggers.id }).triggers[0].says.length > 5);
eq('reading changes nothing', JSON.stringify(demo), before);
throws('a wrong slide id says so', () => runTool(demo, 'get_slide', { slide_id: 'nope' }), 'no slide "nope"');
eq('defaults show the props of a type', Object.keys(json(demo, 'get_block_defaults', { type: 'multipleChoice' }).props).includes('correctChoiceIds'), true);
throws('group is not a type to add', () => runTool(demo, 'get_block_defaults', { type: 'group' }), 'not a block type');

// An embedded picture is megabytes of text; the model gets a stub.
const pic = createProject();
const big = `data:image/png;base64,${'A'.repeat(400000)}`;
const picId = json(pic, 'add_block', { slide_id: pic.slides[0].id, type: 'image', x: 10, y: 10, props: { src: big, alt: 'A chart' } }).block_id;
const shown = runTool(pic, 'get_slide', { slide_id: pic.slides[0].id }).result;
yes('an embedded file is not sent', shown.length < 2000 && shown.includes('[embedded file'));
runTool(pic, 'update_block', { block_id: picId, props: { src: '[embedded file, 293 KB]', alt: 'Sales by month' } });
const picBlock = pic.slides[0].layers[0].blocks[0];
eq('sending the stub back keeps the file', [(picBlock.props as { src: string }).src === big, (picBlock.props as { alt: string }).alt], [true, 'Sales by month']);

// ---- slides and layers -------------------------------------------------------
const p = createProject('Fire safety');
const s1 = p.slides[0].id;
const added = json(p, 'add_slide', { name: 'Exits', notes: 'Know your way out.', background_color: '#102030' });
eq('add_slide appends', p.slides.map((s) => s.name), ['Slide 1', 'Exits']);
eq('with notes, background and a base layer', [p.slides[1].notes, p.slides[1].background?.color, p.slides[1].layers[0].id === added.base_layer_id], ['Know your way out.', '#102030', true]);
runTool(p, 'add_slide', { name: 'Welcome', after_slide_id: s1 });
eq('after_slide_id places it', p.slides.map((s) => s.name), ['Slide 1', 'Welcome', 'Exits']);
runTool(p, 'update_slide', { slide_id: added.slide_id, name: 'Find the exits', position: 1 });
eq('update_slide renames and moves', p.slides.map((s) => s.name), ['Find the exits', 'Slide 1', 'Welcome']);
runTool(p, 'update_slide', { slide_id: s1, timeline_seconds: 8, auto_advance: true });
eq('a timeline can be set', p.slides[1].timeline, { autoAdvance: true, duration: 8 });
throws('auto advance needs a timeline', () => runTool(p, 'update_slide', { slide_id: added.slide_id, auto_advance: true }), 'no timeline');
const layerId = json(p, 'add_layer', { slide_id: s1, name: 'More detail', modal: true }).layer_id;
eq('add_layer adds a hidden layer', p.slides[1].layers.map((l) => [l.name, l.visibleByDefault, !!l.modal]), [['Base layer', true, false], ['More detail', false, true]]);
throws('the base layer stays', () => runTool(p, 'delete_layer', { layer_id: p.slides[1].layers[0].id }), 'cannot be deleted');
runTool(p, 'update_layer', { layer_id: layerId, name: 'Details', hide_others: true });
eq('update_layer renames', [p.slides[1].layers[1].name, p.slides[1].layers[1].hideOthers], ['Details', true]);

// ---- blocks ------------------------------------------------------------------
const btn = json(p, 'add_block', { slide_id: s1, type: 'button', name: 'More', x: 100, y: 500, w: 200, props: { label: 'Tell me more' } });
const base = () => p.slides.find((s) => s.id === s1)!.layers[0].blocks;
eq('add_block places it with its props', [base()[0].x, base()[0].y, base()[0].w, base()[0].name, (base()[0].props as { label: string }).label], [100, 500, 200, 'More', 'Tell me more']);
yes('props left out keep their defaults', (base()[0].props as { variant?: string }).variant === 'solid');
const txt = json(p, 'add_block', { slide_id: s1, layer_id: layerId, type: 'text', x: 80, y: 80, props: { html: '<p>Stay low under smoke.</p>' } });
eq('layer_id puts it on that layer', p.slides[1].layers[1].blocks.map((b) => b.id), [txt.block_id]);
throws('a layer from another slide is refused', () => runTool(p, 'add_block', { slide_id: added.slide_id, layer_id: layerId, type: 'text', x: 0, y: 0 }), 'has no layer');
throws('x and y are needed', () => runTool(p, 'add_block', { slide_id: s1, type: 'text', x: 5 }), 'y is required');
throws('a javascript: link is refused', () => runTool(p, 'add_block', { slide_id: s1, type: 'image', x: 0, y: 0, props: { src: 'javascript:alert(1)' } }), 'javascript:');
eq('a refused block is not left behind', base().length, 1);
runTool(p, 'update_block', { block_id: btn.block_id, x: 120, props: { label: 'More detail', variant: null }, acc_label: 'Open more detail' });
eq('update_block changes only what is named', [base()[0].x, base()[0].y, (base()[0].props as { label: string }).label, 'variant' in base()[0].props, base()[0].accLabel], [120, 500, 'More detail', false, 'Open more detail']);
runTool(p, 'update_block', { block_id: txt.block_id, timing: { start: 1.5, animIn: { type: 'fade' } } });
const timed = p.slides[1].layers[1].blocks[0];
eq('timing sets the entrance', [timed.timing?.start, timed.timing?.animIn?.type, timed.timing?.animIn?.duration], [1.5, 'fade', 0.5]);

// A question block registers its result variable, as the Insert tab does.
const q = createProject();
const mc = json(q, 'add_block', {
  slide_id: q.slides[0].id, type: 'multipleChoice', x: 100, y: 100,
  props: { question: 'What do you do first?', choices: [{ id: 'a', text: 'Raise the alarm' }, { text: 'Collect your coat' }], correctChoiceIds: ['a'] }
});
eq('a question block gets its result variable', [q.variables.length, q.variables[0].id === mc.result_variable.id, q.variables[0].type], [1, true, 'boolean']);
const choices = (q.slides[0].layers[0].blocks[0].props as { choices: { id: string; text: string }[] }).choices;
eq('a choice sent without an id is given one', [choices[0].id, choices[1].id.length > 0, new Set(choices.map((c) => c.id)).size], ['a', true, 2]);

// ---- variables and triggers --------------------------------------------------
const seen = json(p, 'add_variable', { name: 'seenDetail', type: 'boolean' }).variable_id;
eq('add_variable defaults by type', p.variables.find((v) => v.id === seen)?.defaultValue, false);
throws('a second variable of the same name is refused', () => runTool(p, 'add_variable', { name: 'SeenDetail', type: 'number' }), 'already a variable');
throws('names have no spaces', () => runTool(p, 'add_variable', { name: 'seen detail', type: 'boolean' }), 'letters, digits');
throws('the default matches the type', () => runTool(p, 'add_variable', { name: 'count', type: 'number', default_value: 'three' }), 'must be a number');

const trig = json(p, 'add_trigger', {
  slide_id: s1,
  trigger: { event: 'onClick', sourceBlockId: btn.block_id, actions: [{ type: 'showLayer', layerId }, { type: 'setVariable', variableId: seen, value: true }] }
});
const slide1 = () => p.slides.find((s) => s.id === s1)!;
eq('add_trigger saves it', [slide1().triggers.length, slide1().triggers[0].id === trig.trigger_id, slide1().triggers[0].conditions], [1, true, []]);
yes('and says what it does, by name', trig.says.includes('More') && trig.says.includes('Details'));
eq('the saved trigger passes the editor check', slideTriggerIssues(slide1(), p), []);
throws('a block that is not on the slide is refused', () => runTool(p, 'add_trigger', { slide_id: s1, trigger: { event: 'onClick', sourceBlockId: 'blk_nope', actions: [{ type: 'nextSlide' }] } }), 'not saved');
throws('so is a layer from nowhere', () => runTool(p, 'add_trigger', { slide_id: s1, trigger: { event: 'onSlideLoad', actions: [{ type: 'showLayer', layerId: 'lyr_nope' }] } }), 'not saved');
throws('an unknown action type is named', () => runTool(p, 'add_trigger', { slide_id: s1, trigger: { event: 'onSlideLoad', actions: [{ type: 'explode' }] } }), 'explode is not an action type');
throws('an unknown event is named', () => runTool(p, 'add_trigger', { slide_id: s1, trigger: { event: 'onWhenever', actions: [{ type: 'nextSlide' }] } }), 'onWhenever is not an event');
throws('a trigger needs an action', () => runTool(p, 'add_trigger', { slide_id: s1, trigger: { event: 'onSlideLoad', actions: [] } }), 'at least one action');
throws('a value of the wrong type is refused', () => runTool(p, 'add_trigger', { slide_id: s1, trigger: { event: 'onSlideLoad', actions: [{ type: 'setVariable', variableId: seen, value: 'yes' }] } }), 'must be a boolean');
throws('openUrl takes a web address only', () => runTool(p, 'add_trigger', { slide_id: s1, trigger: { event: 'onSlideLoad', actions: [{ type: 'openUrl', url: 'javascript:alert(1)' }] } }), 'http');
eq('refused triggers are not saved', slide1().triggers.length, 1);
runTool(p, 'update_trigger', {
  slide_id: s1, trigger_id: trig.trigger_id,
  trigger: { event: 'onClick', sourceBlockId: btn.block_id, conditions: [{ variableId: seen, operator: 'eq', value: false }], actions: [{ type: 'showLayer', layerId }] }
});
eq('update_trigger replaces it and keeps its id', [slide1().triggers[0].id, slide1().triggers[0].actions.length, slide1().triggers[0].conditions.length], [trig.trigger_id, 1, 1]);
throws('a variable in use cannot be deleted', () => runTool(p, 'delete_variable', { variable_id: seen }), 'still used by triggers');
yes('deleting a block warns about its triggers', runTool(p, 'delete_block', { block_id: btn.block_id }).result.includes('triggers'));
runTool(p, 'delete_trigger', { slide_id: s1, trigger_id: trig.trigger_id });
runTool(p, 'delete_variable', { variable_id: seen });
eq('then the trigger and the variable can go', [slide1().triggers.length, p.variables.length], [0, 0]);

// ---- copying and deleting slides ---------------------------------------------
const copy = json(demo, 'duplicate_slide', { slide_id: withTriggers.id });
const made = demo.slides.find((s) => s.id === copy.slide_id)!;
const ids = (bs: Block[]): string[] => bs.flatMap((b) => [b.id, ...(b.type === 'group' ? ids((b.props as { blocks: Block[] }).blocks) : [])]);
eq('a copied slide sits after the original with new ids', [demo.slides.indexOf(made) - demo.slides.indexOf(withTriggers), ids(made.layers[0].blocks).some((id) => ids(withTriggers.layers[0].blocks).includes(id))], [1, false]);
eq('and its triggers still point at its own blocks', slideTriggerIssues(made, demo), []);
const one = createProject();
throws('the last slide stays', () => runTool(one, 'delete_slide', { slide_id: one.slides[0].id }), 'at least one slide');
runTool(p, 'delete_slide', { slide_id: s1 });
eq('delete_slide removes it', p.slides.map((s) => s.name), ['Find the exits', 'Welcome']);

// ---- the loop ----------------------------------------------------------------
const reply = (stop: Reply['stop_reason'], content: unknown[]): Reply => ({ id: 'msg', type: 'message', role: 'assistant', model: 'test', stop_reason: stop, content } as unknown as Reply);
const use = (id: string, name: string, input: unknown) => ({ type: 'tool_use', id, name, input });
const say = (text: string) => ({ type: 'text', text });

// Claude's own message shapes, with the request answered by a script.
function scripted(next: (messages: Msg[]) => Reply): Dialect<Msg> {
  const real = claudeDialect('no-key', 'test');
  return { user: real.user, results: real.results, send: async (messages) => readClaudeReply(next(messages)) };
}

async function loop() {
  const lp = createProject('Loop');
  const sent: Msg[][] = [];
  const texts: string[] = [];
  const steps: [string, boolean][] = [];
  const script: Reply[] = [
    reply('tool_use', [{ type: 'thinking', thinking: '', signature: 'sig' }, say('Adding a slide.'), use('t1', 'add_slide', { name: 'Intro' }), use('t2', 'get_slide', { slide_id: 'missing' })]),
    reply('end_turn', [say('Added the Intro slide.')])
  ];
  const host: TurnHost = {
    runTool: (name, input) => runTool(lp, name, input),
    onText: (t) => texts.push(t),
    onStep: (note, ok) => steps.push([note, ok])
  };
  const quiet: TurnHost = { ...host, onStep: () => {}, onText: () => {} };
  const signal = () => new AbortController().signal;
  const r = await runTurn([], 'Add an intro slide', '[context]', scripted((m) => { sent.push(structuredClone(m)); return script[sent.length - 1]; }), host, signal());
  eq('the turn ends when Claude is done', r.status, 'done');
  eq('the tool ran on the course', lp.slides.map((s) => s.name), ['Slide 1', 'Intro']);
  eq('the author message carries the editor context', (sent[0][0].content as { text: string }[]).map((b) => b.text), ['Add an intro slide', '[context]']);
  const back = sent[1][2].content as { type: string; tool_use_id: string; is_error?: boolean }[];
  eq('both results go back in one message, in order', [sent[1].length, back.map((b) => b.tool_use_id), back.map((b) => !!b.is_error)], [3, ['t1', 't2'], [false, true]]);
  eq('what Claude sent is returned whole, thinking included', (sent[1][1].content as { type: string }[]).map((b) => b.type), ['thinking', 'text', 'tool_use', 'tool_use']);
  eq('the author sees the words and the steps', [texts, steps.map((s) => s[1])], [['Adding a slide.', 'Added the Intro slide.'], [true, false]]);
  eq('the conversation is kept for the next turn', r.messages.length, 4);

  // A second turn builds on the first.
  const r2 = await runTurn(r.messages, 'Thanks', '[context]', scripted((m) => { sent.push(structuredClone(m)); return reply('end_turn', [say('Any time.')]); }), host, signal());
  eq('the next turn resends the first, unchanged', [sent[2].length, JSON.stringify(sent[2].slice(0, 4)) === JSON.stringify(r.messages)], [5, true]);
  eq('and adds to it', r2.messages.length, 6);

  // A small model that deletes what the author did not ask it to.
  const dv = createProject('Guard');
  const dsteps: [string, boolean][] = [];
  const dhost: TurnHost = { runTool: (name, input) => runTool(dv, name, input), onText: () => {}, onStep: (note, ok) => dsteps.push([note, ok]) };
  let n = 0;
  const unasked = [
    reply('tool_use', [use('a1', 'add_variable', { name: 'Score', type: 'number', default_value: 0 })]),
    reply('tool_use', [use('a2', 'delete_variable', { variable_id: '__last__' })]),
    reply('end_turn', [say('Done.')])
  ];
  await runTurn([], 'add a variable called Score that starts at 0', '[c]', scripted(() => {
    const r = unasked[n++];
    for (const b of r.content as { type: string; input?: { variable_id?: string } }[]) if (b.input?.variable_id === '__last__') b.input.variable_id = dv.variables[dv.variables.length - 1].id;
    return r;
  }), dhost, signal());
  eq('an unasked delete is refused and the variable stays', [dv.variables.some((v) => v.name === 'Score'), dsteps[1][1], dsteps[1][0].startsWith('Not done: delete_variable deletes')], [true, false, true]);
  eq('asking to remove lets a delete run', [asksToDelete('remove the Score variable'), asksToDelete('get rid of slide 3'), asksToDelete('add a score')], [true, true, false]);

  // A model that stops partway and asks to carry on is told yes, and finishes.
  const cv = createProject('Continue');
  let cn = 0;
  const askScript = [
    reply('tool_use', [use('c1', 'add_slide', { name: 'One' })]),
    reply('end_turn', [say('I added slide One. Would you like me to continue with the remaining slides?')]),
    reply('tool_use', [use('c2', 'add_slide', { name: 'Two' })]),
    reply('end_turn', [say('Done, both slides are added.')])
  ];
  const cSent: Msg[][] = [];
  const crun = await runTurn([], 'add slides One and Two', '[ctx]', scripted((m) => { cSent.push(structuredClone(m)); return askScript[cn++]; }), { ...quiet, runTool: (n, i) => runTool(cv, n, i) }, signal());
  eq('it carries on when the model asks to', [crun.status, cv.slides.map((s) => s.name).filter((n) => n === 'One' || n === 'Two')], ['done', ['One', 'Two']]);
  eq('the yes is sent as the author', JSON.stringify(cSent[2][cSent[2].length - 1]).includes('Yes, continue'), true);
  eq('a closing question that is not about continuing is left alone', [asksToContinue('Done. Want another color?'), asksToContinue('Shall I continue with the other slides?'), asksToContinue('I did the rest of the slides.')], [false, true, false]);

  // Endings that are not "done" leave the conversation as it was.
  for (const stop of ['refusal', 'max_tokens'] as const) {
    const x = await runTurn(r.messages, 'Do something', '[context]', scripted(() => reply(stop, [say('Partly')])), host, signal());
    eq(`${stop} keeps the earlier conversation`, [x.status, x.messages === r.messages], [stop === 'refusal' ? 'refused' : 'cut', true]);
  }
  let rounds = 0;
  const forever = await runTurn([], 'Loop', '[context]', scripted(() => { rounds++; return reply('tool_use', [use(`t${rounds}`, 'get_course', {})]); }), quiet, signal());
  eq('a turn that never ends is stopped', [forever.status, rounds], ['limit', MAX_ROUNDS]);

  // Stop: the request in flight is abandoned and nothing is added.
  const controller = new AbortController();
  let stopped = '';
  try {
    await runTurn([], 'Go', '[context]', scripted(() => { controller.abort(); return reply('tool_use', [use('t9', 'get_course', {})]); }), quiet, controller.signal);
  } catch (e) { stopped = (e as Error).name; }
  eq('Stop ends the turn after the step in hand', stopped, 'AbortError');

  // ---- another AI service (the OpenAI chat format) ---------------------------
  const op = createProject('Other');
  const bodies: { model: string; messages: ChatMsg[]; tools: { type: string; function: { name: string; parameters: unknown } }[] }[] = [];
  const headersSeen: Record<string, string>[] = [];
  const urls: string[] = [];
  const answers = [
    { choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, reasoning_content: 'kept', tool_calls: [
      { id: 'c1', type: 'function', function: { name: 'add_slide', arguments: '{"name":"Welcome"}' } },
      { id: 'c2', type: 'function', function: { name: 'add_slide', arguments: '{"name": oops' } }
    ] } }] },
    { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Added a Welcome slide.' } }] }
  ];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: { body: string; headers: Record<string, string> }) => {
    urls.push(url); headersSeen.push(init.headers); bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify(answers[bodies.length - 1]), { status: 200 });
  }) as unknown as typeof fetch;
  const said: string[] = [];
  const oSteps: boolean[] = [];
  const o = await runTurn<ChatMsg>([], 'Add a welcome slide', '[context]', chatDialect('https://ai.example/v1/', 'key-123', 'some-model'), { runTool: (n, i) => runTool(op, n, i), onText: (t) => said.push(t), onStep: (_n, ok) => oSteps.push(ok) }, signal());
  eq('another service: the request goes to its chat address with the key', [urls[0], headersSeen[0].Authorization, bodies[0].model], ['https://ai.example/v1/chat/completions', 'Bearer key-123', 'some-model']);
  eq('the instructions lead and every tool is offered as a function', [bodies[0].messages[0].role, bodies[0].tools.length, bodies[0].tools[0].type, typeof bodies[0].tools[0].function.parameters], ['system', TOOLS.length, 'function', 'object']);
  eq('the tool ran, and the unreadable call did not', [op.slides.map((s) => s.name), oSteps], [['Slide 1', 'Welcome'], [true, false]]);
  const second = bodies[1].messages;
  eq('each result goes back as its own tool message', second.slice(-2).map((m) => [m.role, m.tool_call_id]), [['tool', 'c1'], ['tool', 'c2']]);
  yes('the failed one says what was wrong', String(second[second.length - 1].content).startsWith('Error: The arguments were not valid JSON'));
  eq('the model\'s message is sent back whole, extras included', second[second.length - 3].reasoning_content, 'kept');
  eq('the reply reaches the author and the turn is done', [said, o.status, o.messages.length], [['Added a Welcome slide.'], 'done', 5]);

  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: 'Incorrect API key provided.' } }), { status: 401 })) as unknown as typeof fetch;
  let err: unknown;
  try { await runTurn<ChatMsg>([], 'Hi', '[c]', chatDialect('https://ai.example/v1', 'bad', 'm'), quiet, signal()); } catch (e) { err = e; }
  eq('a refused key is a service error with its status', [err instanceof ServiceError, (err as ServiceError).status], [true, 401]);
  yes('and is explained with what the service said', explainServiceError(err, 'OpenAI')?.includes('did not accept that API key') && explainServiceError(err, 'OpenAI')?.includes('Incorrect API key provided.'));
  yes('a failed connection is explained too', explainServiceError(new TypeError('Failed to fetch'), 'The AI service')?.includes('Could not reach'));
  globalThis.fetch = realFetch;
  eq('a reply cut for length, or filtered, ends the turn that way', [readChatReply({ choices: [{ finish_reason: 'length', message: { role: 'assistant', content: 'Half' } }] }).end, readChatReply({ choices: [{ finish_reason: 'content_filter', message: { role: 'assistant', content: '' } }] }).end], ['cut', 'refused']);

  // ---- which service, and whether it is ready to use -------------------------
  const set = (x: Partial<AssistantSettings>): AssistantSettings => ({ provider: 'claude', models: {}, customUrl: 'http://localhost:11434/v1', ...x });
  eq('Claude needs only a key, and has a default model', [isReady(set({}), ''), isReady(set({}), 'k'), modelOf(set({}))], [false, true, 'claude-opus-5-5']);
  eq('a Claude model that is not on the list falls back to the default', modelOf(set({ models: { claude: 'gpt-something' } })), 'claude-opus-5-5');
  eq('other services need a key and a model name', [isReady(set({ provider: 'openai' }), 'k'), isReady(set({ provider: 'openai', models: { openai: 'a-model' } }), ''), isReady(set({ provider: 'openai', models: { openai: 'a-model' } }), 'k')], [false, false, true]);
  eq('a local model needs an address and a model, but no key', [isReady(set({ provider: 'custom', models: { custom: 'llama' } }), ''), isReady(set({ provider: 'custom', models: { custom: 'llama' }, customUrl: 'localhost' }), '')], [true, false]);
  eq('each service keeps its own model', modelOf(set({ provider: 'gemini', models: { openai: 'a', gemini: 'b' } })), 'b');
  eq('the address is the service\'s own, or the one typed in', [baseUrlOf(set({ provider: 'openrouter' })), baseUrlOf(set({ provider: 'custom', customUrl: ' http://localhost:1234/v1 ' }))], ['https://openrouter.ai/api/v1', 'http://localhost:1234/v1']);
  eq('every service but Claude and custom has an address; all have a name', [PROVIDERS.filter((x) => !x.baseUrl).map((x) => x.id), PROVIDERS.every((x) => x.label && x.name)], [['claude', 'custom'], true]);
}

// ---- 3D hotspots the assistant places are marked to go onto the surface ----
{
  const p = createProject();
  const sid = p.slides[0].id;
  const m = json(p, 'add_block', { slide_id: sid, type: 'model3d', x: 100, y: 100, props: { hotspots: [{ id: 'h1', title: 'Valve', body: '', position: [0, 0, 3] }] } }).block_id;
  const hs = () => (p.slides[0].layers[0].blocks.find((b) => b.id === m)!.props as { hotspots: { id: string; snap?: boolean; position: number[] }[] }).hotspots;
  eq('a hotspot the assistant adds is marked to snap onto the model', hs()[0].snap, true);
  // The editor snaps it and clears the mark; a later edit that keeps the
  // position leaves it alone, and moving it marks it again.
  hs()[0].position = [0, 0, 0.58]; delete hs()[0].snap;
  runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h1', title: 'Inlet valve', body: '', position: [0, 0, 0.58] }] } });
  eq('renaming it keeps its place unmarked', [hs()[0].snap, hs()[0].position], [undefined, [0, 0, 0.58]]);
  runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h1', title: 'Inlet valve', body: '', position: [1, 1, 1] }] } });
  eq('moving it marks it again', hs()[0].snap, true);

  // A view facing a hotspot, and a trigger for that one hotspot.
  runTool(p, 'update_block', { block_id: m, props: { hotspots: [{ id: 'h1', title: 'Inlet valve', body: '', position: [1, 0, 0] }], views: [{ id: 'v1', name: 'Valve view', facing: 'h1', zoom: 0.5 }] } });
  const views = (p.slides[0].layers[0].blocks.find((b) => b.id === m)!.props as { views: unknown[] }).views;
  eq('a view facing a hotspot looks at it: angles, a focus point, and a mark for the editor to aim it', views[0], { id: 'v1', name: 'Valve view', zoom: 0.5, yaw: 90, pitch: 0, target: [1, 0, 0], aim: 'h1' });
  throws('facing a hotspot that is not there is refused', () => runTool(p, 'update_block', { block_id: m, props: { views: [{ id: 'v2', name: 'X', facing: 'nope' }] } }), 'facing names no hotspot');
  const r = json(p, 'add_trigger', { slide_id: sid, trigger: { event: 'onClick', sourceBlockId: m, hotspotId: 'h1', actions: [{ type: 'model3d', blockId: m, op: 'goToView', viewId: 'v1' }] } });
  eq('a trigger can be for one hotspot', p.slides[0].triggers.find((t) => t.id === r.trigger_id)?.hotspotId, 'h1');
  yes('and its sentence names the hotspot', String(r.says).includes('hotspot "Inlet valve"'));
  throws('a hotspot the model does not have is refused, with the ones it has', () => runTool(p, 'add_trigger', { slide_id: sid, trigger: { event: 'onClick', sourceBlockId: m, hotspotId: 'h9', actions: [{ type: 'model3d', blockId: m, op: 'reset' }] } }), 'h1 (Inlet valve)');
}

loop().then(() => {
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
});

// A pulse trigger with no effect named still pulses: the effect defaults, and a bad one is refused.
{
  const p = createDemoProject();
  const sl = p.slides[0];
  const blk = sl.layers[0].blocks[0];
  const r = runTool(p, 'add_trigger', { slide_id: sl.id, trigger: { event: 'onSlideLoad', actions: [{ type: 'pulseBlock', blockId: blk.id }] } });
  const t = sl.triggers[sl.triggers.length - 1];
  eq('a pulse with no effect named gets pulse', (t.actions[0] as { emphasis: string }).emphasis, 'pulse');
  yes('and the sentence has no undefined', !r.result.includes('undefined'));
  try { runTool(p, 'add_trigger', { slide_id: sl.id, trigger: { event: 'onSlideLoad', actions: [{ type: 'pulseBlock', blockId: blk.id, emphasis: 'sparkle' }] } }); yes('an unknown effect is refused', false); } catch (e) { yes('an unknown effect is refused', (e as Error).message.includes('not an emphasis')); }
}
