import type { ToolOutcome } from './tools';

// One turn of the assistant: send the author's message, run the tools the
// model asks for, send the results back, and repeat until it has finished.
// The loop does not know which AI service is on the other end; a Dialect
// turns it into that service's requests and messages (M is its message).

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
  // Set when the service sent arguments that could not be read.
  error?: string;
}

export interface ToolResult {
  id: string;
  name: string;
  content: string;
  isError: boolean;
}

export interface ModelReply<M> {
  // What the model said to the author, in order.
  texts: string[];
  calls: ToolCall[];
  // tools: it wants the calls run. again: send the conversation back as it
  // is. refused: it declined. cut: the reply ran out of room.
  end: 'done' | 'tools' | 'again' | 'refused' | 'cut';
  // The model's message, whole, to keep in the conversation.
  message: M;
}

export interface Dialect<M> {
  // The author's message, with what they are looking at.
  user(text: string, context: string): M;
  // One request with the whole conversation so far.
  send(messages: M[], signal: AbortSignal): Promise<ModelReply<M>>;
  // The answers to a reply's tool calls, as the messages that carry them.
  results(results: ToolResult[]): M[];
}

export interface TurnHost {
  // Runs a tool on the course. Throws when it cannot do what was asked.
  runTool(name: string, input: unknown): ToolOutcome;
  // The model said something to the author.
  onText(text: string): void;
  // A tool ran (or could not).
  onStep(note: string, ok: boolean): void;
}

export interface TurnResult<M> {
  // done: the model finished. refused: it declined the request. cut: the
  // reply ran out of room. limit: too many rounds of tools.
  status: 'done' | 'refused' | 'cut' | 'limit';
  // The conversation to keep for the next turn. Only `done` extends it; any
  // other ending keeps the conversation as it was before this turn, so what
  // is sent next is always something the model has already seen in full.
  messages: M[];
}

// Small models sometimes undo their own work or tidy up unasked. A delete
// only runs when the author's own message asks for one.
const isDelete = (name: string) => /^delete/i.test(String(name ?? '').replace(/[^a-z]/gi, ''));
export function asksToDelete(text: string): boolean {
  return /\b(delete|deletes|deleting|remove|removing|clear|erase|get rid|drop|clean ?up|replace|take (it |them |that |this )?(out|off|away)|strip|trash|cut)\b/i.test(text);
}

// A turn that needs more rounds than this has gone wrong somewhere.
export const MAX_ROUNDS = 40;

export async function runTurn<M>(history: M[], userText: string, context: string, dialect: Dialect<M>, host: TurnHost, signal: AbortSignal): Promise<TurnResult<M>> {
  const messages: M[] = [...history, dialect.user(userText, context)];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const reply = await dialect.send(messages, signal);
    for (const t of reply.texts) if (t.trim()) host.onText(t.trim());
    if (reply.end === 'refused') return { status: 'refused', messages: history };
    if (reply.end === 'cut') return { status: 'cut', messages: history };

    // Everything the model sent goes back as it came (its reasoning
    // included); services refuse a conversation that has been trimmed.
    messages.push(reply.message);
    if (reply.end === 'again') continue;
    if (reply.end !== 'tools' || reply.calls.length === 0) return { status: 'done', messages };

    // Every call gets an answer.
    const results: ToolResult[] = [];
    for (const call of reply.calls) {
      try {
        if (call.error) throw new Error(call.error);
        if (isDelete(call.name) && !asksToDelete(userText)) throw new Error(`Not done: ${call.name} deletes, and the author's message did not ask for anything to be deleted or removed. Do not delete what you just made; finish the request and stop.`);
        const out = host.runTool(call.name, call.input);
        host.onStep(out.note, true);
        results.push({ id: call.id, name: call.name, content: out.result, isError: false });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        host.onStep(message, false);
        results.push({ id: call.id, name: call.name, content: message, isError: true });
      }
    }
    messages.push(...dialect.results(results));
    if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
  }
  return { status: 'limit', messages: history };
}
