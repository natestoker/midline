import { AskError } from './askTypes';
import { ServiceError } from './openai';

// Pictures and sound effects made by a service the author has an account
// with. As with the chat, Midline has no key of its own and no server in the
// middle: the description goes straight from the author's browser to the
// service, and nothing else from the course is sent.

export type PictureService = 'openai' | 'gemini' | 'openrouter';
export type PictureShape = 'wide' | 'square' | 'tall';

export interface PictureServiceInfo {
  id: PictureService;
  label: string;
  name: string;
  model: string; // used when the author leaves the model empty
  keysUrl: string;
  seeThrough: boolean; // can make a transparent background
}

export const PICTURE_SERVICES: readonly PictureServiceInfo[] = [
  { id: 'openai', label: 'OpenAI', name: 'OpenAI', model: 'gpt-image-2.6-flare', keysUrl: 'https://platform.openai.com/api-keys', seeThrough: true },
  { id: 'gemini', label: 'Google Gemini', name: 'Gemini', model: 'gemini-3.1-flash-image', keysUrl: 'https://aistudio.google.com/apikey', seeThrough: false },
  { id: 'openrouter', label: 'OpenRouter', name: 'OpenRouter', model: 'openai/gpt-image-2', keysUrl: 'https://openrouter.ai/keys', seeThrough: false }
];

export interface PictureRequest {
  service: PictureService;
  apiKey: string;
  model?: string;
  prompt: string;
  shape: PictureShape;
  seeThrough?: boolean;
}

const OPENAI_SIZE: Record<PictureShape, string> = { wide: '1536x1024', square: '1024x1024', tall: '1024x1536' };
const RATIO: Record<PictureShape, string> = { wide: '16:9', square: '1:1', tall: '9:16' };

// The request each service wants, apart from sending it so it can be tested.
export function pictureCall(r: PictureRequest): { url: string; headers: Record<string, string>; body: unknown } {
  const info = PICTURE_SERVICES.find((s) => s.id === r.service)!;
  const model = r.model?.trim() || info.model;
  const prompt = r.prompt.trim();
  const json = { 'Content-Type': 'application/json' };
  if (r.service === 'gemini') {
    return {
      url: `https://generativelanguage.googleapis.com/v1/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`,
      headers: { ...json, 'x-goog-api-key': r.apiKey },
      body: { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], responseFormat: { image: { aspectRatio: RATIO[r.shape] } } } }
    };
  }
  const headers = { ...json, Authorization: `Bearer ${r.apiKey}` };
  if (r.service === 'openrouter') return { url: 'https://openrouter.ai/api/v1/images', headers, body: { model, prompt, aspect_ratio: RATIO[r.shape] } };
  return {
    url: 'https://api.openai.com/v1/images/generations',
    headers,
    body: { model, prompt, size: OPENAI_SIZE[r.shape], ...(r.seeThrough ? { background: 'transparent', output_format: 'png' } : { output_format: 'jpeg' }) }
  };
}

// What the bytes are, whatever the service calls them.
export function pictureType(base64: string): string | null {
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('UklGR')) return 'image/webp';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  return null;
}

interface GeminiPart { text?: string; thought?: boolean; inlineData?: { data?: string }; inline_data?: { data?: string } }

// The picture in a reply, as a data URL.
export function readPicture(service: PictureService, reply: unknown): string {
  let data = '';
  let said = '';
  if (service === 'gemini') {
    const parts = (reply as { candidates?: { content?: { parts?: GeminiPart[] } }[] }).candidates?.[0]?.content?.parts ?? [];
    for (const p of parts) {
      if (p.thought) continue;
      data = p.inlineData?.data ?? p.inline_data?.data ?? data;
      if (p.text) said = p.text.trim();
    }
  } else {
    data = (reply as { data?: { b64_json?: string }[] }).data?.[0]?.b64_json ?? '';
  }
  if (!data) throw new AskError('unreadable', `No picture came back.${said ? ` The service said: ${said.slice(0, 300)}` : ' Try describing it another way.'}`);
  const type = pictureType(data);
  if (!type) throw new AskError('unreadable', 'The service sent a kind of picture Midline can\'t use. Try again, or pick another model.');
  return `data:${type};base64,${data}`;
}

async function failure(res: Response): Promise<ServiceError> {
  let detail = '';
  try {
    const body = await res.json() as { error?: { message?: string } | string; detail?: { message?: string } | string };
    const e = body.error ?? body.detail;
    detail = typeof e === 'string' ? e : e?.message ?? '';
  } catch { /* no readable body */ }
  return new ServiceError(res.status, detail);
}

export async function makePicture(r: PictureRequest, signal?: AbortSignal): Promise<string> {
  const call = pictureCall(r);
  const res = await fetch(call.url, { method: 'POST', headers: call.headers, body: JSON.stringify(call.body), signal });
  if (!res.ok) throw await failure(res);
  return readPicture(r.service, await res.json());
}

// ---- sound effects (ElevenLabs) ----------------------------------------------

export const SOUND_MAX_SECONDS = 30;
export const SOUND_KEYS_URL = 'https://elevenlabs.io/app/settings/api-keys';

export interface SoundRequest {
  apiKey: string;
  prompt: string;
  seconds?: number; // absent = the service picks a length that fits
  loop?: boolean;
}

export function soundCall(r: SoundRequest): { url: string; headers: Record<string, string>; body: unknown } {
  const seconds = r.seconds ? Math.min(SOUND_MAX_SECONDS, Math.max(0.5, r.seconds)) : undefined;
  return {
    url: 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128',
    headers: { 'Content-Type': 'application/json', 'xi-api-key': r.apiKey },
    body: { text: r.prompt.trim(), model_id: 'eleven_text_to_sound_v3', ...(seconds ? { duration_seconds: seconds } : {}), ...(r.loop ? { loop: true } : {}) }
  };
}

export async function makeSound(r: SoundRequest, signal?: AbortSignal): Promise<string> {
  const call = soundCall(r);
  const res = await fetch(call.url, { method: 'POST', headers: call.headers, body: JSON.stringify(call.body), signal });
  if (!res.ok) throw await failure(res);
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength < 100) throw new AskError('unreadable', 'No sound came back. Try describing it another way.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new AskError('unreadable', 'The sound could not be read.'));
    reader.readAsDataURL(new Blob([bytes], { type: 'audio/mpeg' }));
  });
}
