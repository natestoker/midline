import { makePicture, pictureCall, readPicture, soundCall } from '../src/assistant/media';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const thrown = (run: () => unknown): string => { try { run(); return ''; } catch (e) { return (e as Error).message; } };
const PNG = 'iVBORw0KGgoAAA';
const base = { apiKey: 'k', prompt: ' a red kite ', shape: 'wide' as const };

const open = pictureCall({ ...base, service: 'openai', seeThrough: true });
eq('OpenAI: address and key', [open.url, open.headers.Authorization], ['https://api.openai.com/v1/images/generations', 'Bearer k']);
eq('OpenAI: a see-through picture is a PNG', open.body, { model: 'gpt-image-2.6-flare', prompt: 'a red kite', size: '1536x1024', background: 'transparent', output_format: 'png' });
eq('OpenAI: otherwise a JPEG', (pictureCall({ ...base, service: 'openai', model: 'mine' }).body as any), { model: 'mine', prompt: 'a red kite', size: '1536x1024', output_format: 'jpeg' });
const gem = pictureCall({ ...base, service: 'gemini', model: 'models/x-1', shape: 'tall' });
eq('Gemini: the key is a header, never in the address', [gem.url, gem.headers['x-goog-api-key']], ['https://generativelanguage.googleapis.com/v1/models/x-1:generateContent', 'k']);
eq('Gemini: the shape', (gem.body as any).generationConfig.responseFormat.image.aspectRatio, '9:16');
eq('OpenRouter', pictureCall({ ...base, service: 'openrouter', shape: 'square' }).body, { model: 'openai/gpt-image-2', prompt: 'a red kite', aspect_ratio: '1:1' });

eq('a picture is read', readPicture('openai', { data: [{ b64_json: PNG }] }), `data:image/png;base64,${PNG}`);
eq('Gemini: drafts it thought about are passed over', readPicture('gemini', { candidates: [{ content: { parts: [{ thought: true, inlineData: { data: '/9j/no' } }, { text: 'Here' }, { inlineData: { data: PNG } }] } }] }), `data:image/png;base64,${PNG}`);
eq('no picture says what the service said', thrown(() => readPicture('gemini', { candidates: [{ content: { parts: [{ text: 'I cannot draw that.' }] } }] })), 'No picture came back. The service said: I cannot draw that.');
eq('an unknown kind of file is refused', thrown(() => readPicture('openai', { data: [{ b64_json: 'PHN2Zz4' }] })).startsWith('The service sent a kind of picture'), true);

eq('a sound: length is kept in range', (soundCall({ apiKey: 'k', prompt: 'bell', seconds: 90 }).body as any).duration_seconds, 30);
eq('and left out when not set', soundCall({ apiKey: 'k', prompt: ' bell ' }).body, { text: 'bell', model_id: 'eleven_text_to_sound_v3' });

const real = globalThis.fetch;
globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: 'Bad key' } }), { status: 401 })) as typeof fetch;
void makePicture({ ...base, service: 'openai' }).catch((e) => e).then((err) => {
  globalThis.fetch = real;
  eq('a refusal keeps its number', err.status, 401);
  if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
  console.log('ALL PASSED');
});
