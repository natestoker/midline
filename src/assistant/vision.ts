import { baseUrlOf, modelOf, providerOf, type AssistantSettings } from './client';

// Pictures the author attaches to a chat message (a screenshot, a photo) to
// show what they mean. They live in memory with the conversation and go to
// the AI service with the message; they are never saved in the project,
// the browser's storage, or anything Midline publishes. Pictures that are
// part of the course still go to the AI only as placeholders.

export interface ChatImage {
  name: string;
  mediaType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
  data: string; // base64, no data: prefix
}

export const MAX_IMAGES = 5;
// Claude takes up to 5 MB a picture and reads about 1568 pixels on the long
// side; larger ones are scaled down before sending.
const MAX_SIDE = 1568;
const MAX_BYTES = 3.5 * 1024 * 1024;
const SENDABLE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

export const imageUrl = (im: ChatImage) => `data:${im.mediaType};base64,${im.data}`;

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('not a picture'));
    img.src = url;
  });
}

// A file the author picked, pasted or dropped, ready to send. Scaled down
// when it is large; other picture formats (SVG, BMP) are redrawn as PNG.
// Throws with a message for the author when it is not a picture.
export async function toChatImage(file: Blob, name = 'picture'): Promise<ChatImage> {
  if (!file.type.startsWith('image/')) throw new Error(`${name} is not a picture.`);
  const url = await readDataUrl(file);
  let img: HTMLImageElement;
  try { img = await loadImage(url); } catch { throw new Error(`${name} could not be opened as a picture.`); }
  const w = img.naturalWidth || 1;
  const h = img.naturalHeight || 1;
  const fits = SENDABLE.includes(file.type) && Math.max(w, h) <= MAX_SIDE && file.size <= MAX_BYTES;
  if (fits) return { name, mediaType: file.type as ChatImage['mediaType'], data: url.slice(url.indexOf(',') + 1) };
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  // Screenshots stay sharp as PNG; photos that would be too big go as JPEG.
  let out = canvas.toDataURL('image/png');
  let type: ChatImage['mediaType'] = 'image/png';
  if (out.length * 0.75 > MAX_BYTES) { out = canvas.toDataURL('image/jpeg', 0.88); type = 'image/jpeg'; }
  return { name, mediaType: type, data: out.slice(out.indexOf(',') + 1) };
}

// ---- can the chosen model see pictures? ----------------------------------------

export type Vision = 'yes' | 'no' | 'unknown';

// Model names that take pictures, and families known to read text only.
// Checked in that order, so "qwen3-vl" is a vision model and "qwen3:8b" not.
const SEES = /(vision|[-_.:]vl\b|[-_]vl[-_:]|\bvl[-_]|llava|moondream|minicpm-?v|gemma-?[34]|pixtral|qwen[0-9.]*-?vl|qwen-?omni|llama-?3\.2-?(11|90)b|llama-?4|mistral-small-?3\.[12]|mistral-medium|granite[0-9.]*-?vision|internvl|phi-?4-multimodal|kimi-vl|glm-?4\.[0-9]+v|gpt-4o|gpt-4\.1|gpt-4\.5|gpt-4-turbo|gpt-5|gpt-6|chatgpt-4o|claude|gemini|grok-?[2-9]-?vision|grok-4)/i;
const BLIND = /(^|\/)(qwen[23](\.5)?[:-](?!.*vl)|qwq|llama-?3(\.[13])?[:-]|llama-?3$|mistral[:-]?(7b|nemo|small-?2|small:22)|mixtral|deepseek|phi-?[34](?!-multimodal)|codellama|codestral|gpt-oss|gpt-3\.5|o1-mini|o3-mini|command-r|tinyllama|smollm|starcoder|granite-?3(\.[0-9])?-?(dense|moe|[0-9]+b|:))/i;

export function visionByName(settings: AssistantSettings): Vision {
  if (settings.provider === 'claude' || settings.provider === 'gemini') return 'yes';
  const model = modelOf(settings);
  if (!model) return 'unknown';
  if (settings.provider === 'openai' && /^(o1|o3|o4)(?!-mini)/i.test(model)) return 'yes';
  if (SEES.test(model)) return 'yes';
  if (BLIND.test(model)) return 'no';
  return 'unknown';
}

// Asks the service where it can say: OpenRouter lists what each model takes
// in, and Ollama lists a model's capabilities. Falls back to the name.
const asked = new Map<string, Promise<Vision>>();
export function checkVision(settings: AssistantSettings): Promise<Vision> {
  const byName = visionByName(settings);
  if (settings.provider !== 'openrouter' && settings.provider !== 'custom') return Promise.resolve(byName);
  const model = modelOf(settings);
  const base = baseUrlOf(settings);
  const key = `${settings.provider}|${base}|${model}`;
  let p = asked.get(key);
  if (!p) {
    p = (settings.provider === 'openrouter' ? openRouterVision(model) : ollamaVision(base, model)).then((v) => v ?? byName, () => byName);
    asked.set(key, p);
  }
  return p;
}

async function openRouterVision(model: string): Promise<Vision | null> {
  const res = await fetch('https://openrouter.ai/api/v1/models');
  if (!res.ok) return null;
  const body = await res.json() as { data?: { id?: string; architecture?: { input_modalities?: string[] } }[] };
  const m = body.data?.find((x) => x.id === model);
  const ins = m?.architecture?.input_modalities;
  return Array.isArray(ins) ? (ins.includes('image') ? 'yes' : 'no') : null;
}

// Ollama's own API sits beside its OpenAI one: http://host:11434/api/show.
async function ollamaVision(base: string, model: string): Promise<Vision | null> {
  let origin: string;
  try { origin = new URL(base).origin; } catch { return null; }
  const res = await fetch(`${origin}/api/show`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model }) });
  if (!res.ok) return null;
  const body = await res.json() as { capabilities?: string[] };
  return Array.isArray(body.capabilities) ? (body.capabilities.includes('vision') ? 'yes' : 'no') : null;
}

// What to tell the author when pictures are attached and the model cannot
// take them, with models that can for the service in use.
export function blindModelMessage(settings: AssistantSettings): string {
  const model = modelOf(settings) || 'This model';
  const p = providerOf(settings.provider);
  const tip = settings.provider === 'custom'
    ? 'In Ollama, qwen2.5vl, gemma3 and llama3.2-vision can (ollama pull qwen2.5vl).'
    : settings.provider === 'openrouter'
      ? 'On OpenRouter, pick a model whose page lists image input.'
      : settings.provider === 'openai' ? 'gpt-4.1 and gpt-5 models can.' : '';
  return `${model} cannot see pictures, so ${p.name === 'The AI service' ? 'it' : p.name} would not get them. Remove the pictures, or choose a model that takes images under Settings. ${tip}`.trim();
}

// A service error after sending pictures most likely means the model turned
// them down.
export function looksLikeImageRefusal(message: string): boolean {
  return /\b(image|images|vision|multimodal|image_url|modalit)/i.test(message);
}
