import { SYSTEM_PROMPT } from './prompt';
import { TOOLS } from './tools';
import type { Dialect, ModelReply } from './run';
import { AskError, type AskRequest } from './askTypes';

// Any service that speaks the OpenAI chat format: OpenAI itself, Google
// Gemini, OpenRouter, and local models served by Ollama or LM Studio. Plain
// fetch, so nothing more is bundled into the editor for it.

export type ChatPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export interface ChatMsg {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | ChatPart[] | null;
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
  // Services add fields of their own (a model's reasoning, say); they are
  // kept and sent back untouched.
  [extra: string]: unknown;
}

export class ServiceError extends Error {
  // local: the service runs on this computer (Ollama, LM Studio).
  constructor(public status: number, message: string, public local = false) { super(message); }
}

// A service on this computer: Ollama and LM Studio by default.
export function isLocalService(baseUrl: string): boolean {
  try { return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(baseUrl.trim()).hostname); } catch { return false; }
}

// A model's reasoning from earlier steps, sent back each step, fills a small
// local model's context fast (Qwen3 8B thinks about 1,500 tokens a step
// against 16,384 in all). Services on this computer do not need it back, so
// it is left out for them; services elsewhere may (Gemini's signatures).
const REASONING = ['reasoning', 'reasoning_content', 'thinking'];
export function forLocalModel(messages: ChatMsg[]): ChatMsg[] {
  return messages.map((m) => {
    if (m.role !== 'assistant' || !REASONING.some((k) => k in m)) return m;
    const out = { ...m };
    for (const k of REASONING) delete out[k];
    return out;
  });
}

const tools = TOOLS.map(({ name, description, input_schema }) => ({ type: 'function', function: { name, description, parameters: input_schema } }));

function join(baseUrl: string, path: string): string {
  return `${baseUrl.trim().replace(/\/+$/, '')}/${path}`;
}

function headers(apiKey: string): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) };
}

async function failure(res: Response, local = false): Promise<ServiceError> {
  let detail = '';
  try {
    const body = await res.json() as { error?: { message?: string } | string } | { error?: { message?: string } }[];
    const err = Array.isArray(body) ? body[0]?.error : body.error;
    detail = typeof err === 'string' ? err : err?.message ?? '';
  } catch { /* no readable body */ }
  return new ServiceError(res.status, detail, local);
}

export function readChatReply(body: unknown): ModelReply<ChatMsg> {
  const choice = (body as { choices?: { message?: ChatMsg; finish_reason?: string }[] }).choices?.[0];
  if (!choice?.message) throw new ServiceError(0, 'The service answered, but not with a message.');
  const message: ChatMsg = { ...choice.message, role: 'assistant' };
  const calls = (message.tool_calls ?? []).map((c) => {
    try {
      return { id: c.id, name: c.function.name, input: c.function.arguments ? JSON.parse(c.function.arguments) as unknown : {} };
    } catch {
      return { id: c.id, name: c.function.name, input: {}, error: 'The arguments were not valid JSON. Send them again.' };
    }
  });
  const end = choice.finish_reason === 'content_filter' ? 'refused'
    : choice.finish_reason === 'length' ? 'cut'
      : calls.length ? 'tools' : 'done';
  return { texts: typeof message.content === 'string' && message.content ? [message.content] : [], calls, end, message };
}

export function chatDialect(baseUrl: string, apiKey: string, model: string): Dialect<ChatMsg> {
  return {
    // With pictures the content becomes a list of parts, the way the chat
    // format carries them (OpenAI, Gemini, OpenRouter and Ollama all read it).
    user: (text, context, images = []) => images.length
      ? { role: 'user', content: [{ type: 'text' as const, text: `${text}\n\n${context}`.trim() }, ...images.map((im) => ({ type: 'image_url' as const, image_url: { url: `data:${im.mediaType};base64,${im.data}` } }))] }
      : { role: 'user', content: `${text}\n\n${context}` },
    send: async (messages, signal) => {
      const local = isLocalService(baseUrl);
      const res = await fetch(join(baseUrl, 'chat/completions'), {
        method: 'POST',
        headers: headers(apiKey),
        signal,
        body: JSON.stringify({ model, messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...(local ? forLocalModel(messages) : messages)], tools })
      });
      if (!res.ok) throw await failure(res, local);
      return readChatReply(await res.json());
    },
    // One message per result here.
    results: (results) => results.map((r) => ({ role: 'tool' as const, tool_call_id: r.id, content: r.isError ? `Error: ${r.content}` : r.content }))
  };
}

// One question with no tools. Pictures go as data URLs, the way the chat
// format carries them.
export async function chatAsk(baseUrl: string, apiKey: string, model: string, req: AskRequest, signal: AbortSignal): Promise<string> {
  const user = req.images?.length
    ? [{ type: 'text', text: req.text }, ...req.images.map((im) => ({ type: 'image_url', image_url: { url: `data:${im.mediaType};base64,${im.data}` } }))]
    : req.text;
  const res = await fetch(join(baseUrl, 'chat/completions'), {
    method: 'POST',
    headers: headers(apiKey),
    signal,
    body: JSON.stringify({ model, messages: [{ role: 'system', content: req.system }, { role: 'user', content: user }] })
  });
  if (!res.ok) throw await failure(res);
  const reply = readChatReply(await res.json());
  if (reply.end === 'refused') throw new AskError('refused', 'The AI declined this request.');
  if (reply.end === 'cut') throw new AskError('cut', 'The answer was cut short before it finished. Try asking for less at once.');
  return reply.texts.join('\n');
}

// The models the service offers, for the model field's suggestions.
export async function listModels(baseUrl: string, apiKey: string): Promise<string[]> {
  const res = await fetch(join(baseUrl, 'models'), { headers: headers(apiKey) });
  if (!res.ok) throw await failure(res);
  const body = await res.json() as { data?: { id?: string }[] };
  return (body.data ?? []).map((m) => String(m.id ?? '').replace(/^models\//, '')).filter(Boolean).sort();
}

export function explainServiceError(e: unknown, name: string): string | null {
  if (e instanceof ServiceError) {
    const said = e.message ? ` It said: ${e.message}` : '';
    if (e.status === 401 || e.status === 403) return `${name} did not accept that API key. Check the key under Settings and try again.${said}`;
    if (e.status === 404) return `${name} does not know that model or address. Check both under Settings, where List the models shows the names it offers you.${said}`;
    if (e.status === 429) return `${name} says you have hit a limit or run out of credit. Wait a minute, or check your account there.${said}`;
    // A model on this computer that stops partway is most often out of room:
    // the request plus its reply outgrew its context length.
    if (e.status >= 500 && e.local) return `The model on your computer stopped partway. Most often that means the conversation outgrew its memory (its context length). Ask for less at once, start a new chat, or give the model a longer context length (in Ollama: Settings, Context length).${said}`;
    if (e.status >= 500) return `${name} is busy or having trouble right now. Try again in a moment.${said}`;
    return `${name} turned the request down.${said}`;
  }
  // fetch itself failed: no connection, a wrong address, or a server that
  // does not let a web page call it.
  if (e instanceof TypeError) return `Could not reach ${name.replace(/^The /, 'the ')}. Check your connection and the address under Settings. A model running on your own computer (Ollama, LM Studio) must be running and set to accept requests from this site (for Ollama, set OLLAMA_ORIGINS and restart it), and the browser may ask you to allow local network access.`;
  return null;
}
