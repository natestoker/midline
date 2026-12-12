import type { ToolOutcome } from './tools';
import type { ChatImage } from './vision';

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
  // The author's message, with what they are looking at, and any pictures
  // they attached to it.
  user(text: string, context: string, images?: ChatImage[]): M;
  // One request with the whole conversation so far.
  send(messages: M[], signal: AbortSignal): Promise<ModelReply<M>>;
  // The answers to a reply's tool calls, as the messages that carry them.
  results(results: ToolResult[]): M[];
}

export interface TurnHost {
  // Runs a tool on the course. Throws when it cannot do what was asked.
  // May be async: the editor measures 3D models between calls.
  runTool(name: string, input: unknown): ToolOutcome | Promise<ToolOutcome>;
  // The model said something to the author.
  onText(text: string): void;
  // A tool ran (or could not).
  onStep(note: string, ok: boolean): void;
}

export interface TurnResult<M> {
  // done: the model finished. refused: it declined the request. cut: the
  // reply ran out of room. limit: too many rounds of tools. stuck: it kept
  // sending a step that failed the same way.
  status: 'done' | 'refused' | 'cut' | 'limit' | 'stuck' | 'empty';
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

// "Shall I continue with the rest?": the model stopped partway and asked.
export function asksToContinue(text: string): boolean {
  return /\?\s*$/.test(text.trim()) && /\b(continue|carry on|keep going|proceed|go on|the rest|remaining|other slides|every slide|all (the )?slides|next slides?)\b/i.test(text);
}

// A turn that needs more rounds than this has gone wrong somewhere.
export const MAX_ROUNDS = 40;
// A step that fails the same way this many times is not going to work: the
// model hears so, and one more try ends the turn. Small models otherwise
// repeat a failing step until the round limit (Qwen3 8B did, 19 rounds).
export const MAX_SAME_FAILURE = 3;

export async function runTurn<M>(history: M[], userText: string, context: string, dialect: Dialect<M>, host: TurnHost, signal: AbortSignal, images: ChatImage[] = []): Promise<TurnResult<M>> {
  const messages: M[] = [...history, dialect.user(userText, context, images)];

  let ranTool = false;
  let nudges = 0;
  let empties = 0;
  // How often each tool has failed with each message this turn.
  const failures = new Map<string, number>();
  // Steps that failed in earlier rounds, not yet told to the model again.
  // Qwen3 8B sent views and triggers before the hotspots they pointed at,
  // then added the hotspots and stopped; it needs to hear the rest can go now.
  let failedBefore: string[] = [];
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const reply = await dialect.send(messages, signal);
    for (const t of reply.texts) if (t.trim()) host.onText(t.trim());
    if (reply.end === 'refused') return { status: 'refused', messages: history };
    if (reply.end === 'cut') return { status: 'cut', messages: history };

    // Everything the model sent goes back as it came (its reasoning
    // included); services refuse a conversation that has been trimmed.
    messages.push(reply.message);
    if (reply.end === 'again') continue;
    if (reply.end !== 'tools' || reply.calls.length === 0) {
      // A small model that did part of the job and asks to carry on: say yes,
      // a few times at most, instead of leaving the author to type it.
      if (reply.end === 'done' && ranTool && nudges < 3 && asksToContinue(reply.texts.join(' '))) {
        nudges++;
        messages.push(dialect.user('Yes, continue. Finish every remaining slide or item now, and do not ask again.', context));
        continue;
      }
      // An empty reply: no words and no steps. Qwen3 8B sometimes thinks
      // through the whole request and then sends nothing. Ask once more.
      if (reply.end === 'done' && !reply.texts.some((t) => t.trim())) {
        if (empties++ < 1) {
          messages.push(dialect.user('Your reply was empty. Do the request now with tool calls, or say in one sentence what you cannot do.', context));
          continue;
        }
        return { status: 'empty', messages };
      }
      return { status: 'done', messages };
    }

    // Every call gets an answer.
    const results: ToolResult[] = [];
    for (const call of reply.calls) {
      try {
        if (call.error) throw new Error(call.error);
        if (isDelete(call.name) && !asksToDelete(userText)) throw new Error(`Not done: ${call.name} deletes, and the author's message did not ask for anything to be deleted or removed. Do not delete what you just made; finish the request and stop.`);
        const out = await host.runTool(call.name, call.input);
        ranTool = true;
        host.onStep(out.note, true);
        results.push({ id: call.id, name: call.name, content: out.result, isError: false });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        const key = `${call.name}\n${message}`;
        const times = (failures.get(key) ?? 0) + 1;
        failures.set(key, times);
        if (times > MAX_SAME_FAILURE) return { status: 'stuck', messages: history };
        host.onStep(message, false);
        results.push({ id: call.id, name: call.name, content: times === MAX_SAME_FAILURE ? `${message} This step has now failed ${times} times the same way. Do not send it again: do something else, or tell the author what you could not do.` : message, isError: true });
      }
    }
    const ok = results.filter((r) => !r.isError);
    if (ok.length && failedBefore.length) {
      const last = ok[ok.length - 1];
      last.content += ` Earlier in this request ${failedBefore.length === 1 ? 'this step' : `these ${failedBefore.length} steps`} failed: ${failedBefore.join('; ')}. If they failed because something they needed did not exist yet, send them again now.`;
      failedBefore = [];
    }
    failedBefore.push(...results.filter((r) => r.isError).map((r) => `${r.name} (${r.content.split('. ')[0].slice(0, 120)})`));
    failedBefore = [...new Set(failedBefore)].slice(-8);
    messages.push(...dialect.results(results));
    if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
  }
  return { status: 'limit', messages: history };
}
