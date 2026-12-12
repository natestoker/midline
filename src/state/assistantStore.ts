import { create } from 'zustand';
import type { Project } from '../schema/types';
import {
  createDialect, explainError, isAbort, isReady, loadKey, loadSettings, saveKey, saveSettings, type AssistantSettings
} from '../assistant/client';
import { runTurn } from '../assistant/run';
import { isReadOnly, runTool, type ToolOutcome } from '../assistant/tools';
import { partsReport, settleModels, surfaceReport } from '../assistant/surface';
import { getEngine } from '../three/engineApi';
import { blindModelMessage, looksLikeImageRefusal, type ChatImage } from '../assistant/vision';
import { keepMastersLast, realSlides } from '../engine/masters';
import { blockDisplayName } from '../shared/blockName';
import { reconcileSelection, useProjectStore, walkBlocks } from './projectStore';

// The AI Assistant's chat. Kept in a store so the conversation survives the
// author switching to another tab of the right panel and back. It is never
// saved: a reload starts a new chat.

export type ChatPart = { kind: 'text'; text: string } | { kind: 'step'; note: string; ok: boolean };

export interface ChatItem {
  id: number;
  role: 'user' | 'assistant';
  parts: ChatPart[];
  // assistant only
  state?: 'working' | 'done' | 'stopped' | 'error';
  // A line under the reply: an error, or why the turn ended early.
  notice?: string;
  // user only: pictures attached to the message. In memory only, like the
  // rest of the chat; never saved.
  images?: ChatImage[];
  // The project as this turn left it, when the turn changed it. While the
  // editor still shows exactly this, one Undo takes the whole turn back.
  after?: Project;
}

interface AssistantStore {
  items: ChatItem[];
  busy: boolean;
  // Which AI service, model and address; and the key for that service.
  settings: AssistantSettings;
  apiKey: string;
  remember: boolean;
  // Saves the setup. `key` undefined keeps the saved key; '' forgets it.
  setup: (settings: AssistantSettings, key: string | undefined, remember: boolean) => void;
  ask: (text: string, images?: ChatImage[]) => Promise<void>;
  stop: () => void;
  newChat: () => void;
  undoTurn: (id: number) => void;
}

// What the model has been sent and has said, in its service's own message
// format. Not shown; only resent.
let history: unknown[] = [];
let abort: AbortController | null = null;
let nextId = 1;

// What the author is looking at, sent along with each message.
function editorContext(): string {
  const { project, selection } = useProjectStore.getState();
  const slide = project.slides.find((s) => s.id === selection.slideId) ?? project.slides[0];
  const real = realSlides(project);
  const where = slide.master ? `the master slide "${slide.name}"` : `slide ${real.indexOf(slide) + 1} of ${real.length}, "${slide.name}"`;
  const ids = [selection.blockId, ...(selection.blockIds ?? [])].filter((x, i, a): x is string => !!x && a.indexOf(x) === i);
  const blocks = slide.layers.flatMap((l) => walkBlocks(l.blocks)).filter((b) => ids.includes(b.id));
  const layer = slide.layers.find((l) => l.id === selection.layerId);
  const picked = blocks.length
    ? ` Selected: ${blocks.map((b) => `the ${b.type} block "${blockDisplayName(b)}" (id ${b.id})`).join(', ')}.`
    : ' Nothing is selected.';
  const onLayer = layer && layer !== slide.layers[0] ? ` They are working on the layer "${layer.name}" (id ${layer.id}).` : '';
  return `[From Midline, not the author: the course is "${project.title}". The author has ${where} open (id ${slide.id}, ${slide.width} by ${slide.height}).${onLayer}${picked}]`;
}

// The context, plus the named parts of any 3D model on the open slide: a
// model that cannot see the scene places hotspots far better by part.
async function editorContextWithParts(): Promise<string> {
  const base = editorContext();
  const { project, selection } = useProjectStore.getState();
  const slide = project.slides.find((s) => s.id === selection.slideId) ?? project.slides[0];
  const parts = await partsReport([slide], getEngine()).catch(() => '');
  return parts ? `${base.slice(0, -1)} ${parts}]` : base;
}

export const useAssistantStore = create<AssistantStore>((set, get) => {
  const patch = (id: number, fn: (item: ChatItem) => ChatItem) =>
    set((s) => ({ items: s.items.map((x) => (x.id === id ? fn(x) : x)) }));

  return {
    items: [],
    busy: false,
    settings: loadSettings(),
    apiKey: loadKey(loadSettings().provider).key,
    remember: loadKey(loadSettings().provider).remembered,

    setup: (settings, key, remember) => {
      const was = get().settings;
      const kept = loadKey(settings.provider);
      const apiKey = key === undefined ? kept.key : key.trim();
      saveKey(settings.provider, apiKey, remember);
      saveSettings(settings);
      // A conversation cannot move between services or models: each keeps
      // it in its own form, reasoning included. A change starts a new chat.
      if (settings.provider !== was.provider || settings.models[settings.provider] !== was.models[was.provider] || settings.customUrl !== was.customUrl) get().newChat();
      set({ settings, apiKey, remember });
    },

    newChat: () => {
      abort?.abort();
      history = [];
      set({ items: [], busy: false });
    },

    stop: () => abort?.abort(),

    undoTurn: (id) => {
      const item = get().items.find((x) => x.id === id);
      const ps = useProjectStore.getState();
      if (!item?.after || ps.project !== item.after) return;
      ps.undo();
      patch(id, (x) => ({ ...x, after: undefined, notice: 'Undone.' }));
    },

    ask: async (text, images = []) => {
      const question = text.trim();
      const { apiKey, settings, busy } = get();
      if ((!question && !images.length) || busy || !isReady(settings, apiKey)) return;
      const userId = nextId++;
      const id = nextId++;
      set((s) => ({
        busy: true,
        items: [...s.items, { id: userId, role: 'user', parts: [{ kind: 'text', text: question }], ...(images.length ? { images } : {}) }, { id, role: 'assistant', parts: [], state: 'working' }]
      }));
      const add = (part: ChatPart) => patch(id, (x) => ({ ...x, parts: [...x.parts, part] }));

      const controller = new AbortController();
      abort = controller;
      let changed = false;
      let failedSteps = 0;
      let lastSlideId: string | undefined;

      const runOne = async (name: string, input: unknown): Promise<ToolOutcome> => {
        const ps = useProjectStore.getState();
        const engine = getEngine();
        if (isReadOnly(name)) {
          const out = runTool(ps.project, name, input);
          // Reading a slide with a 3D model: say which hotspots float.
          const slide = name === 'get_slide' ? ps.project.slides.find((s) => s.id === out.slideId) : undefined;
          const report = slide ? (await Promise.all([surfaceReport([slide], engine), partsReport([slide], engine)].map((p) => p.catch(() => '')))).filter(Boolean).join('\n\n') : '';
          return report ? { ...out, result: `${out.result}\n\n${report}` } : out;
        }
        // Work on a copy: a tool that fails leaves the course untouched.
        const draft = structuredClone(ps.project);
        let out = runTool(draft, name, input);
        keepMastersLast(draft);
        // Hotspots the assistant placed blind go on the model's surface now,
        // in the same step, so it hears where they landed.
        const settled = await settleModels(draft, engine).catch(() => [] as string[]);
        if (settled.length) out = { ...out, result: `${out.result} ${settled.join(' ')}` };
        // The whole turn is one undo step: only its first change is recorded.
        useProjectStore.setState((s) => ({
          project: draft,
          dirty: s.dirty + 1,
          selection: reconcileSelection(s.selection, draft),
          ...(changed ? {} : { past: [...s.past.slice(-99), ps.project], future: [] })
        }));
        changed = true;
        if (out.slideId) lastSlideId = out.slideId;
        return out;
      };

      const finish = (state: ChatItem['state'], notice?: string) => {
        const ps = useProjectStore.getState();
        // Show the author the slide that was worked on last.
        const slide = changed && lastSlideId ? ps.project.slides.find((s) => s.id === lastSlideId) : undefined;
        if (slide && ps.selection.slideId !== slide.id) ps.select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null, blockIds: [] });
        patch(id, (x) => ({ ...x, state, notice, after: changed ? useProjectStore.getState().project : undefined }));
        if (abort === controller) abort = null;
        set({ busy: false });
      };

      try {
        const result = await runTurn(history, question, await editorContextWithParts(), createDialect(settings, apiKey), {
          runTool: runOne,
          onText: (t) => add({ kind: 'text', text: t }),
          onStep: (note, ok) => { if (!ok) failedSteps++; add({ kind: 'step', note, ok }); }
        }, controller.signal, images);
        history = result.messages;
        // A small model can say it made changes when every step failed.
        const nothing = !changed && failedSteps > 0 && result.status === 'done'
          ? 'Nothing in the course changed: every step the AI tried failed. Ask again in other words, or for less at once.' : undefined;
        finish('done', nothing ?? (
          result.status === 'refused' ? 'The AI declined this request.'
            : result.status === 'cut' ? 'The reply was cut short before it finished. Try asking for less at once.'
              : result.status === 'limit' ? 'Stopped after a long run of steps. Check the course, then ask for what is left.'
                : result.status === 'empty' ? 'The AI sent back an empty reply twice. Ask again, perhaps for less at once, or try a larger model.'
                : result.status === 'stuck' ? 'Stopped: the AI kept trying a step that did not work. Check the course, then ask again in other words or for less at once.'
                  : undefined));
      } catch (e) {
        const kept = changed ? ' The changes made so far are still in the course; Undo takes them back.' : '';
        if (isAbort(e) || controller.signal.aborted) finish('stopped', `Stopped.${kept}`);
        else {
          const said = explainError(e, settings.provider);
          // Pictures sent to a model that turned them down: say so plainly.
          const pictures = images.length && looksLikeImageRefusal(said) ? ` ${blindModelMessage(settings)}` : '';
          finish('error', `${said}${pictures}${kept}`);
        }
      }
    }
  };
});
