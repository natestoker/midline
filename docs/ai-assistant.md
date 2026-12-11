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

### Small local models

The instructions and tool list come to about 8,000 tokens. Ollama gives a
model 4,000 tokens of context on a graphics card with less than 24 GB, so
at its default a local model never sees half of them. Raise the context
length to 16,000 or more: the slider in the Ollama app's settings, or
`OLLAMA_CONTEXT_LENGTH=16384` before `ollama serve` (on Windows,
`setx OLLAMA_CONTEXT_LENGTH 16384` and restart Ollama).

Small models also do better with one call than with a chain of them, and
they get names slightly wrong. So the assistant has:

- One-step tools for the common asks (below), listed first, with a worked
  example in each description and in the instructions.
- Slides named by number ("1" is the first), by name or by id, in every
  tool.
- A forgiving front door (`runTool` in `src/assistant/tools.ts`): tool
  names match regardless of case and dashes, common other field names are
  mapped (`slide_id` for `slide`, `border_color` for `color`, `answers` for
  `choices` ...), numbers sent as text are read, a lone value is made a
  list where a list is wanted, and arguments sent as a JSON string are
  parsed. A wrong tool name gets the nearest names back.
- Errors that say what a right call looks like: every refused call ends
  with the tool's fields and its example.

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

One-step tools (`src/assistant/recipes.ts`): `add_border`, `add_text`,
`restyle_text`, `add_button`, `add_reveal` (a button and a pop-up layer
with Close), `add_quiz_question` (a new multiple choice slide) and
`set_background`. Each picks sizes, places and styles itself from what the
slide and course already use.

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

## AI tools that are not a chat

Three jobs use the same service and key as the chat, each with one request
and no tools. They are on the row of buttons at the top of the AI Assistant
tab and in command search (Ctrl+K: "Write alt text with AI", "Write questions with AI", "Translate this course").

- **Alt text.** Lists every picture with no alt text. Each picture goes to
  the service (scaled to 1024 px at most, as a JPEG) with the words on its
  slide, and the description comes back into a box you can change. Nothing
  in the course changes until you choose Apply. A picture the AI calls
  decoration is left empty and hidden from screen readers. One picture can
  also be done from its own settings: Write with AI, under Alt text. The
  model must be one that can read pictures.
- **Quiz questions.** Reads the whole course, the open slide, or text you
  paste in, and writes multiple choice, multiple response, true or false and
  fill in the blank questions. You see each question and its answer key and
  untick the ones you do not want; the rest become question slides at the
  end of the course. A question whose answer key does not match its choices
  is dropped, and the dialog says so.
- **Translate.** In File > Translate. Type a language; the course text goes
  out in batches and comes back in place, as one undo step. A translation
  that comes back with its formatting tags or a %variable% changed is not
  used, and the result says how many were left. Have a speaker of the
  language read it before learners do. Player button labels are set in
  Course settings and are not touched.

## Code

| File | What |
| --- | --- |
| `src/assistant/tools.ts` | Tool definitions and the functions behind them (pure, over a `Project`) |
| `src/assistant/prompt.ts` | The instructions, built once from the event and action lists |
| `src/assistant/run.ts` | The loop: send, run the tool calls, send the results, repeat (at most 40 rounds) |
| `src/assistant/claude.ts` | Claude's message format and SDK calls |
| `src/assistant/openai.ts` | The OpenAI chat format, with plain `fetch` |
| `src/assistant/client.ts` | The list of services, saved settings and keys |
| `src/assistant/ask.ts`, `askTypes.ts` | One request with no tools (`askOnce`), and reading JSON out of a reply |
| `src/assistant/jobs.ts` | Alt text, quiz questions and translation: the prompts and the checks on what comes back |
| `src/state/aiJobs.ts` | Runs a job with the saved service; scales a picture for sending |
| `src/editor/AiDialogs.tsx`, `AltWithAi.tsx` | The alt text and quiz dialogs; the button on a picture |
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

The alt text, quiz and translation jobs were run only against the
stand-in. No real model has described a picture, written a question or
translated a course here, so the prompts in `jobs.ts` are untried.

The block files are shared with the player, which must not carry the AI
code. The image block gets its Write with AI button through
`src/blocks/image/altTool.ts`, which the editor fills in at startup.
