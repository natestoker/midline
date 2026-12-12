// The AI Assistant: setting up a service with the author's own key, a turn
// that edits the course through tools, one Undo for the turn, errors, and
// Claude's own message format. No real AI is called: the "service" is
// answered here (a routed address, and the Claude stand-in hook).
import { axeViolations, check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const store = () => ed.evaluate(() => { const s = window.__forgeStore.getState(); return { past: s.past.length, slideId: s.selection.slideId }; });

// ---- a pretend AI service at https://ai.test/v1 ------------------------------
const requests = [];
let answers = [];
let status = 200;
await ed.route('https://ai.test/v1/**', async (route) => {
  const req = route.request();
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (req.url().endsWith('/models')) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'tiny-model' }, { id: 'big-model' }] }) });
  requests.push({ auth: req.headers().authorization ?? null, body: req.postDataJSON() });
  if (status !== 200) return route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Incorrect API key provided.' } }) });
  await new Promise((r) => setTimeout(r, 150));
  return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(answers.shift()) });
});
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const tools = (...calls) => ({ choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: calls } }] });
const words = (content) => ({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] });

// ---- first open: nothing is set up, and nothing is supplied ------------------
await ed.getByRole('tab', { name: 'AI Assistant' }).click();
await ed.getByRole('heading', { name: 'Set up the assistant' }).waitFor();
check('the setup says Midline supplies no AI of its own', await ed.locator('.as-settings').innerText().then((t) => t.includes('Midline does not supply one')));
const service = ed.getByLabel('AI service', { exact: true });
eq('the author picks the service', await service.locator('option').allInnerTexts(), ['Claude (Anthropic)', 'OpenAI', 'Google Gemini', 'OpenRouter (many models, one key)', 'A local model or another service']);
// Free options fill the form in one tap.
await ed.getByRole('button', { name: 'Ollama on this computer' }).click();
eq('Ollama fills in the local address and a model', [await service.inputValue(), await ed.getByLabel('Address').inputValue(), await ed.getByLabel('Model', { exact: true }).inputValue()], ['custom', 'http://localhost:11434/v1', 'qwen3:8b']);
await ed.getByRole('button', { name: 'Gemini free tier' }).click();
eq('Gemini free tier picks Gemini and a model Google offers new accounts', [await service.inputValue(), await ed.getByLabel('Model', { exact: true }).inputValue()], ['gemini', 'gemini-3.5-flash-lite']);
await ed.getByLabel('Model', { exact: true }).fill('gemini-2.5-flash-lite');
await ed.getByText('no longer offers gemini-2.5-flash-lite to new accounts').waitFor();
check('a retired Gemini model says what will be used instead', await ed.getByText('Midline will use gemini-3.5-flash-lite instead').isVisible());
await ed.getByRole('button', { name: 'OpenRouter free models' }).click();
eq('OpenRouter free picks a free model', [await service.inputValue(), await ed.getByLabel('Model', { exact: true }).inputValue()], ['openrouter', 'openrouter/free']);
await service.selectOption('claude');
const start = ed.getByRole('button', { name: 'Save and start' });
check('it cannot start without a key', await start.isDisabled());
if (process.env.SHOT) await ed.locator('.sidebar-right').screenshot({ path: process.env.SHOT.replace('.png', '-setup.png') });

// A key typed for OpenAI, not remembered: kept for this tab only.
await service.selectOption('openai');
await ed.getByLabel('API key', { exact: true }).fill('sk-test-openai');
check('a service that needs a model name asks for one', await start.isDisabled());
await ed.getByLabel('Model', { exact: true }).fill('some-model');
check('with a key and a model it can start', await start.isEnabled());
eq('the setup form passes axe', await axeViolations(ed, '.as-settings'), []);

// A local or other service: an address, no key.
await service.selectOption('custom');
await ed.getByLabel('Address', { exact: true }).fill('https://ai.test/v1');
await ed.getByRole('button', { name: 'List the models' }).click();
await ed.getByText('2 models found').waitFor();
eq('the service is asked for its models', await ed.locator('datalist option').evaluateAll((o) => o.map((x) => x.value)), ['big-model', 'tiny-model']);
await ed.getByLabel('Model', { exact: true }).fill('tiny-model');
await start.click();
await ed.locator('.as-root').waitFor();
eq('nothing is kept that was not asked for', await ed.evaluate(() => [localStorage.getItem('midline.assistant.key.openai'), sessionStorage.getItem('midline.assistant.key.openai'), localStorage.getItem('midline.assistant.key.custom')]), [null, null, null]);
eq('the choice of service is remembered', await ed.evaluate(() => { const s = JSON.parse(localStorage.getItem('midline.assistant.settings')); return { provider: s.provider, customUrl: s.customUrl, some: s.models.openai, tiny: s.models.custom }; }), { provider: 'custom', customUrl: 'https://ai.test/v1', some: 'some-model', tiny: 'tiny-model' });

// ---- a turn that edits the course --------------------------------------------
const before = await project();
const pastBefore = (await store()).past;
answers = [
  tools(call('c1', 'get_course', {})),
  tools(call('c2', 'add_slide', { name: 'Welcome aboard', notes: 'Say hello.' })),
  null, // filled in once the new slide's id is known
  words('I added a Welcome aboard slide with a heading and a Start button that goes to the next slide.')
];
// The third answer needs the id the second tool returned; read it from the
// request that carries that result.
await ed.unroute('https://ai.test/v1/**');
await ed.route('https://ai.test/v1/**', async (route) => {
  const req = route.request();
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  const body = req.postDataJSON();
  requests.push({ auth: req.headers().authorization ?? null, body });
  if (status !== 200) return route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Incorrect API key provided.' } }) });
  let answer = answers.shift();
  if (answer === null) {
    const made = JSON.parse(body.messages[body.messages.length - 1].content);
    answer = tools(
      call('c3', 'add_block', { slide_id: made.slide_id, type: 'text', name: 'Heading', x: 80, y: 80, w: 900, h: 90, props: { html: '<h1>Welcome aboard</h1>', fontSize: 56 } }),
      call('c4', 'add_block', { slide_id: made.slide_id, type: 'button', name: 'Start', x: 80, y: 560, props: { label: 'Start' } }),
      call('c5', 'add_trigger', { slide_id: made.slide_id, trigger: { event: 'onClick', sourceBlockId: 'blk_wrong', actions: [{ type: 'nextSlide' }] } })
    );
  }
  await new Promise((r) => setTimeout(r, 150));
  return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(answer) });
});

const box = ed.getByLabel('Message to the assistant');
await box.fill('Add a welcome slide with a start button');
await box.press('Enter');
check('while it works there is a Stop button', await ed.getByRole('button', { name: 'Stop' }).waitFor().then(() => true));
await ed.getByText('I added a Welcome aboard slide').waitFor();
const after = await project();
const made = after.slides.find((s) => s.name === 'Welcome aboard');
eq('the slide was added at the end, with its notes', [after.slides.length - before.slides.length, after.slides.indexOf(made) === after.slides.length - 1, made?.notes], [1, true, 'Say hello.']);
eq('with the heading and the button on it', made.layers[0].blocks.map((b) => [b.type, b.name, b.x, b.y]), [['text', 'Heading', 80, 80], ['button', 'Start', 80, 560]]);
eq('a trigger that names a missing block is not saved', made.triggers.length, 0);
const steps = await ed.locator('.as-step').allInnerTexts();
eq('each step is shown, and the failed one is marked', [steps.length, steps[1], await ed.locator('.as-step.bad').count()], [5, 'Added the slide "Welcome aboard"', 1]);
eq('the editor moves to the slide that was worked on', (await store()).slideId, made.id);
eq('the whole turn is one undo step', (await store()).past - pastBefore, 1);
const first = requests[0];
eq('a local service is sent no key', first.auth, null);
eq('the request names the model and offers the tools', [first.body.model, first.body.tools.length > 15, first.body.messages[0].role], ['tiny-model', true, 'system']);
check('the message says which slide is open', first.body.messages[1].content.includes('Add a welcome slide with a start button') && first.body.messages[1].content.includes(`(id ${before.slides[0].id}`));
const last = requests[requests.length - 1].body.messages;
check('the failed step went back to the model as an error', last.some((m) => m.role === 'tool' && m.tool_call_id === 'c5' && m.content.startsWith('Error: The trigger was not saved')));
if (process.env.SHOT) await ed.locator('.sidebar-right').screenshot({ path: process.env.SHOT });
eq('the chat passes axe', await axeViolations(ed, '.as-root'), []);

// One Undo takes the turn back.
await ed.getByRole('button', { name: 'Undo these changes' }).click();
eq('Undo these changes removes everything the turn did', (await project()).slides.map((s) => s.name), before.slides.map((s) => s.name));
eq('and the button goes once it is used', await ed.getByRole('button', { name: 'Undo these changes' }).count(), 0);

// A second turn carries the first.
answers = [words('You are welcome.')];
await box.fill('Thanks');
await ed.getByRole('button', { name: 'Send' }).click();
await ed.getByText('You are welcome.').waitFor();
const second = requests[requests.length - 1].body.messages;
eq('the next message is sent with the conversation so far', [second.filter((m) => m.role === 'user').length, second[second.length - 1].content.startsWith('Thanks')], [2, true]);

// A small local model: one-step tool, slide by number, near-miss field names,
// a number sent as text, and a misspelt tool name it then corrects.
answers = [
  tools(call('s1', 'add-boarder', { slide_id: '1', border_color: '#ff0000', thickness: '10' })),
  tools(call('s2', 'Add_Border', { slide_id: '1', border_color: '#ff0000', thickness: '10' })),
  words('I put a red border around slide 1.')
];
await box.fill('add a border around slide 1');
await ed.getByRole('button', { name: 'Send' }).click();
await ed.getByText('I put a red border around slide 1.').waitFor();
const bordered = (await project()).slides[0].layers[0].blocks.find((b) => b.name === 'Border');
eq('a sloppy small-model call still draws the border', [bordered?.props.borderColor, bordered?.props.borderWidth, bordered?.props.noFill], ['#ff0000', 10, true]);
const smallMsgs = requests[requests.length - 1].body.messages;
check('a misspelt tool name gets the nearest names back', smallMsgs.some((m) => m.role === 'tool' && m.tool_call_id === 's1' && m.content.includes('Did you mean add_border')));
check('the border shows on the canvas', await ed.locator(`[data-block-id="${bordered?.id}"]`).count() === 1);
if (process.env.SHOT2) await ed.screenshot({ path: process.env.SHOT2 });

// The service turns the key down.
status = 401;
await box.fill('Add another slide');
await box.press('Enter');
await ed.locator('.as-notice.bad').waitFor();
const notice = await ed.locator('.as-notice.bad').innerText();
check('a refused key is explained, with what the service said', notice.includes('did not accept that API key') && notice.includes('Incorrect API key provided.'), notice);
check('and the composer is ready again', await ed.getByRole('button', { name: 'Send' }).count() === 1);
status = 200;

// ---- Claude, in its own message format ---------------------------------------
await ed.evaluate(() => {
  const seen = [];
  window.__seen = seen;
  const script = [
    { stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: 'Adding a score variable.' }, { type: 'tool_use', id: 'tu1', name: 'add_variable', input: { name: 'bonusPoints', type: 'number', default_value: 5 } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'There is now a bonusPoints variable that starts at 5.' }] }
  ];
  window.__midlineAssistant = async (request) => { seen.push(request); return { id: 'm', type: 'message', role: 'assistant', model: request.model, ...script[seen.length - 1] }; };
});
await ed.getByRole('button', { name: 'Assistant settings' }).click();
await ed.getByLabel('AI service', { exact: true }).selectOption('claude');
eq('Claude offers its models to choose from', await ed.getByLabel('Model', { exact: true }).locator('option').count(), 3);
await ed.getByRole('button', { name: 'Done' }).click();
eq('changing the service starts a new chat', await ed.locator('.as-msg').count(), 0);
await ed.getByRole('button', { name: 'Add a title slide for this course' }).waitFor();
await box.fill('Add a bonus points variable that starts at 5');
await box.press('Enter');
await ed.getByText('There is now a bonusPoints variable').waitFor();
eq('Claude\'s tool call changed the course', (await project()).variables.filter((v) => v.name === 'bonusPoints').map((v) => [v.type, v.defaultValue]), [['number', 5]]);
const seen = await ed.evaluate(() => window.__seen);
eq('Claude gets the default model, the instructions and the tools', [seen[0].model, seen[0].system.includes('Midline'), seen[0].tools.some((t) => t.name === 'add_trigger')], ['claude-opus-5-5', true, true]);
eq('its reply goes back whole, then the result in one message', [seen[1].messages[1].content.map((b) => b.type), seen[1].messages[2].content.map((b) => [b.type, b.tool_use_id])], [['thinking', 'text', 'tool_use'], [['tool_result', 'tu1']]]);

// The chat survives a trip to another tab, and Ctrl+K finds the assistant.
await ed.getByRole('tab', { name: /Triggers/ }).click();
await ed.keyboard.press('Control+k');
await ed.keyboard.type('assistant');
await ed.waitForTimeout(200);
await ed.keyboard.press('Enter');
await ed.locator('.as-root').waitFor();
eq('Ctrl+K opens the assistant with the chat still there', await ed.locator('.as-msg').count(), 2);

// Nothing about the assistant is in the project.
check('no key or chat is saved in the course', !JSON.stringify(await project()).includes('sk-test') && !JSON.stringify(await project()).includes('bonus points variable that'));

await browser.close();
finish();
