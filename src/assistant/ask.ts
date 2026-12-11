import { baseUrlOf, modelOf, type AssistantSettings } from './client';
import { claudeAsk } from './claude';
import { chatAsk } from './openai';

// One question, one answer: no tools and no conversation. The jobs that
// are not a chat use this (alt text for a picture, quiz questions, a
// translation). It goes to the same service, with the same key, as the
// assistant's chat.

import { AskError, type AskRequest } from './askTypes';
export { AskError, type AskRequest, type ModelImage } from './askTypes';

export type Ask = (request: AskRequest, signal?: AbortSignal) => Promise<string>;

export async function askOnce(settings: AssistantSettings, apiKey: string, request: AskRequest, signal: AbortSignal): Promise<string> {
  const text = settings.provider === 'claude'
    ? await claudeAsk(apiKey, modelOf(settings), request, signal)
    : await chatAsk(baseUrlOf(settings), apiKey, modelOf(settings), request, signal);
  if (!text.trim()) throw new AskError('empty', 'The AI sent back an empty answer. Try again.');
  return text.trim();
}

// The JSON in a reply. Models often wrap it in a code fence or add a line
// before it, so this reads from the first bracket to its match.
export function readJson(text: string): unknown {
  const start = text.search(/[[{]/);
  if (start >= 0) {
    const open = text[start];
    const close = open === '{' ? '}' : ']';
    let depth = 0;
    let quoted = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '\\') i++;
        else if (c === '"') quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === open) depth++;
      else if (c === close && --depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch { break; }
      }
    }
  }
  throw new AskError('unreadable', 'The AI answered in a form Midline could not read. Try again.');
}
