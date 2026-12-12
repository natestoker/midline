import Anthropic from '@anthropic-ai/sdk';
import { SYSTEM_PROMPT } from './prompt';
import { TOOLS } from './tools';
import type { Dialect, ModelReply } from './run';
import { AskError, type AskRequest } from './askTypes';

// Claude, through Anthropic's own SDK.

export type ClaudeMsg = Anthropic.Beta.Messages.BetaMessageParam;
export type ClaudeReply = Anthropic.Beta.Messages.BetaMessage;

export const CLAUDE_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2 (most capable, costs more)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (faster, costs less)' }
];

export interface ClaudeRequest {
  model: string;
  system: string;
  tools: { name: string; description: string; input_schema: unknown }[];
  messages: ClaudeMsg[];
}

// Tests can answer Claude requests here in place of the API. No key is
// needed then.
declare global { interface Window { __midlineAssistant?: (request: ClaudeRequest) => Promise<ClaudeReply> } }

export function hasStandIn(): boolean {
  return typeof window !== 'undefined' && typeof window.__midlineAssistant === 'function';
}

const tools = TOOLS.map(({ name, description, input_schema }) => ({ name, description, input_schema }));

// Reads Claude's reply into what the loop needs.
export function readClaudeReply(reply: ClaudeReply): ModelReply<ClaudeMsg> {
  const texts = reply.content.flatMap((b) => (b.type === 'text' ? [b.text] : []));
  const calls = reply.content.flatMap((b) => (b.type === 'tool_use' ? [{ id: b.id, name: b.name, input: b.input }] : []));
  const end = reply.stop_reason === 'refusal' ? 'refused'
    : reply.stop_reason === 'max_tokens' || reply.stop_reason === 'model_context_window_exceeded' ? 'cut'
      : reply.stop_reason === 'pause_turn' ? 'again'
        : reply.stop_reason === 'tool_use' && calls.length ? 'tools' : 'done';
  return { texts, calls, end, message: { role: 'assistant', content: reply.content as Anthropic.Beta.Messages.BetaContentBlockParam[] } };
}

export function claudeDialect(apiKey: string, model: string): Dialect<ClaudeMsg> {
  let request: (messages: ClaudeMsg[], signal: AbortSignal) => Promise<ClaudeReply>;
  if (hasStandIn()) {
    request = (messages) => window.__midlineAssistant!({ model, system: SYSTEM_PROMPT, tools, messages: structuredClone(messages) });
  } else {
    // The SDK refuses to run in a browser unless told to, because a key in a
    // web page is usually a key anyone can read. Here it is the author's own
    // key, typed into their own copy of the editor, and it goes nowhere but
    // api.anthropic.com.
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    // If Claude declines a request for policy reasons, let the API retry it
    // on the model's default fallback. Dropped for the rest of the
    // conversation if the API turns the option down.
    let fallbacks = true;
    request = async (messages, signal) => {
      const create = () => client.beta.messages.create({
        model,
        max_tokens: 16000,
        system: SYSTEM_PROMPT,
        tools: tools as Anthropic.Beta.Messages.BetaToolUnion[],
        messages,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        // Caches the conversation so far; each round of tools resends it.
        cache_control: { type: 'ephemeral' },
        ...(fallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {})
      }, { signal });
      try {
        return await create();
      } catch (e) {
        if (fallbacks && e instanceof Anthropic.BadRequestError) {
          fallbacks = false;
          return await create();
        }
        throw e;
      }
    };
  }
  return {
    // Pictures first, then the words: Claude reads them in that order. An
    // empty text block is refused, so a message of pictures alone has none.
    user: (text, context, images = []) => ({
      role: 'user',
      content: [
        ...images.map((im) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: im.mediaType, data: im.data } })),
        ...(text.trim() ? [{ type: 'text' as const, text }] : []),
        { type: 'text' as const, text: context }
      ]
    }),
    send: async (messages, signal) => readClaudeReply(await request(messages, signal)),
    // Claude takes every result in one message.
    results: (results) => [{
      role: 'user',
      content: results.map((r) => ({ type: 'tool_result' as const, tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) }))
    }]
  };
}

// One question with no tools: alt text, quiz questions, a translation.
export async function claudeAsk(apiKey: string, model: string, req: AskRequest, signal: AbortSignal): Promise<string> {
  const content: Anthropic.Beta.Messages.BetaContentBlockParam[] = [
    ...(req.images ?? []).map((im) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: im.mediaType, data: im.data } })),
    { type: 'text' as const, text: req.text }
  ];
  const messages: ClaudeMsg[] = [{ role: 'user', content }];
  let reply: ClaudeReply;
  if (hasStandIn()) {
    reply = await window.__midlineAssistant!({ model, system: req.system, tools: [], messages: structuredClone(messages) });
  } else {
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    const create = (fallbacks: boolean) => client.beta.messages.create({
      model,
      max_tokens: 16000,
      system: req.system,
      messages,
      thinking: { type: 'adaptive' },
      output_config: { effort: req.effort ?? 'medium' },
      ...(fallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {})
    }, { signal });
    try {
      reply = await create(true);
    } catch (e) {
      // The API may turn the fallback option down; ask again without it.
      if (!(e instanceof Anthropic.BadRequestError)) throw e;
      reply = await create(false);
    }
  }
  if (reply.stop_reason === 'refusal') throw new AskError('refused', 'The AI declined this request.');
  if (reply.stop_reason === 'max_tokens' || reply.stop_reason === 'model_context_window_exceeded') throw new AskError('cut', 'The answer was cut short before it finished. Try asking for less at once.');
  return reply.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n');
}

export function isClaudeAbort(e: unknown): boolean {
  return e instanceof Anthropic.APIUserAbortError;
}

// What went wrong, in words an author can act on. Null when the error is
// not one of the SDK's.
export function explainClaudeError(e: unknown): string | null {
  if (e instanceof Anthropic.AuthenticationError) return 'Claude did not accept that API key. Check the key under Settings and try again.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'That API key is not allowed to use this model. Pick another model under Settings, or check the key in the Claude Console.';
  if (e instanceof Anthropic.RateLimitError) return 'Your API key has hit its rate limit. Wait a minute and try again.';
  if (e instanceof Anthropic.APIConnectionTimeoutError) return 'Claude took too long to answer. Try again.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach Claude. Check your internet connection and try again.';
  if (e instanceof Anthropic.InternalServerError) return 'Claude is busy or having trouble right now. Try again in a moment.';
  if (e instanceof Anthropic.APIError) return `Claude turned the request down: ${e.message}`;
  return null;
}
