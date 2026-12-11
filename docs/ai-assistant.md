# AI Assistant

The AI tab in the right panel is a chat that edits the open course. The
author says what they want; the assistant reads the course and changes it
through a fixed set of tools.

## Each author brings their own AI

Midline has no AI service, no key and no server of its own. In the setup
form the author picks a service and enters their own key for it. Requests
go from their browser straight to that service, and the service bills
their account.

| Service | Address | Notes |
| --- | --- | --- |
| Claude (Anthropic) | the Anthropic API, through `@anthropic-ai/sdk` | Models: Claude Opus 5.5 (default), Fable 5.2, Sonnet 5.5 |
| OpenAI | `https://api.openai.com/v1` | The author types the model name, or uses "List the models" |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | Gemini's OpenAI-compatible address |
| OpenRouter | `https://openrouter.ai/api/v1` | One key, many makers' models |
| A local model or another service | typed in by the author | Anything that speaks the OpenAI chat format. Ollama is `http://localhost:11434/v1`, LM Studio `http://localhost:1234/v1`. No key needed |

The model has to support tool calls. A model served on the author's own
computer has to accept requests from a web page: for Ollama that means
setting `OLLAMA_ORIGINS` to the address Midline is opened from.

## What is kept, and where

- The key: in the browser's session storage (gone when the tab closes), or
  local storage when "Remember the key on this computer" is ticked. One key
  per service. Never in the project, a published course, a review copy or
  an export.
- The choice of service, model and custom address: local storage.
- The chat: in memory only. A reload, or a change of service or model,
  starts a new one.

## What is sent

The author's message, a line saying which slide and object they have
open, the assistant's instructions, and whatever the tools return: slide
and object names, text, positions, triggers and variables. Embedded files
(pictures, audio, video stored as data) are replaced with a placeholder
such as `[embedded file, 240 KB]`.

## Tools

`get_course`, `get_slide` and `get_block_defaults` read. The rest change
the course: `add_slide`, `update_slide`, `duplicate_slide`,
`delete_slide`, `add_layer`, `update_layer`, `delete_layer`, `add_block`,
`update_block`, `delete_block`, `add_variable`, `update_variable`,
`delete_variable`, `add_trigger`, `update_trigger`, `delete_trigger`.

Each tool runs on a copy of the project. If it throws, the copy is
dropped, the course is untouched and the message goes back to the model
as an error. A trigger is checked with the same code the Triggers panel
uses, so one that names a missing object, layer, slide or variable is
refused. The first change of a turn records one undo step; later changes
in the same turn add none.

## Code

| File | What |
| --- | --- |
| `src/assistant/tools.ts` | Tool definitions and the functions behind them (pure, over a `Project`) |
| `src/assistant/prompt.ts` | The instructions, built once from the event and action lists |
| `src/assistant/run.ts` | The loop: send, run the tool calls, send the results, repeat (at most 40 rounds) |
| `src/assistant/claude.ts` | Claude's message format and SDK calls |
| `src/assistant/openai.ts` | The OpenAI chat format, with plain `fetch` |
| `src/assistant/client.ts` | The list of services, saved settings and keys |
| `src/state/assistantStore.ts` | The chat, and applying tools to the project store |
| `src/editor/AssistantPanel.tsx` | The panel |

A new event or action type has to be added to `EVENT_HELP` or
`ACTION_HELP` in `tools.ts`; the build fails until it is.

## Testing without an AI

- Claude: set `window.__midlineAssistant = async (request) => reply`. It
  answers in place of the API and no key is needed.
- Other services: point "A local model or another service" at an address
  the test answers (see `tests/e2e/ai-assistant.e2e.mjs`).

## Not tested

No real request has been made to any service. A made-up key was sent to
Claude's and Gemini's real addresses to check the request leaves the
browser in the right shape and the refusal is explained; Claude's reply
could not be read in the test browser because of the test machine's
network proxy, so that path was checked with curl instead.
