// The feedback layers Midline makes for a slide's own question.
import type { Block, Layer, Project, Slide } from '../schema/types';
import { createBlock, createLayer, uid } from '../schema/factory';
import { feedbackMasters, feedbackSlot } from './masters';

// A feedback layer: a panel, a line of text and a button. The Correct
// layer's button moves on; the others close the layer so the learner can
// look again.
function feedbackLayer(slide: Slide, name: string, text: string, ok: boolean): { layer: Layer; trigger: Slide['triggers'][number] } {
  const layer = createLayer(name);
  layer.modal = true;
  const w = Math.min(560, slide.width - 80), h = 240;
  const x = Math.round((slide.width - w) / 2), y = Math.round((slide.height - h) / 2);
  const panel = createBlock('shape', x, y);
  Object.assign(panel, { w, h, name: `${name} panel`, aria: 'exclude' });
  panel.props = { kind: 'rectangle', fill: ok ? '#e6f6ee' : '#fdecea', borderColor: ok ? '#0e9f66' : '#d6453d', borderWidth: 2, cornerRadius: 12 } as Block['props'];
  const msg = createBlock('text', x + 28, y + 28);
  Object.assign(msg, { w: w - 56, h: 110, name: `${name} text` });
  msg.props = { html: `<p><strong>${name}</strong></p><p>${text}</p>`, fontSize: 22, align: 'left' } as Block['props'];
  const btn = createBlock('button', x + 28, y + h - 76);
  Object.assign(btn, { w: 180, h: 48, name: ok ? 'Continue' : 'Close' });
  btn.props = { label: ok ? 'Continue' : 'Close', variant: 'solid', fontSize: 18 } as Block['props'];
  layer.blocks.push(panel, msg, btn);
  const trigger = { id: uid('trg'), event: 'onClick' as const, sourceBlockId: btn.id, conditions: [], actions: [ok ? { type: 'nextSlide' as const } : { type: 'hideLayer' as const, layerId: layer.id }] };
  return { layer, trigger };
}

// With a feedback master the layer only carries its own words, placed where
// the master's "Feedback text" marker sits. The panel and the button come
// from the master.
function masteredFeedbackLayer(master: Slide, name: string, text: string): Layer {
  const layer = createLayer(name);
  layer.modal = true;
  layer.masterId = master.id;
  const slot = feedbackSlot(master);
  const msg = createBlock('text', slot?.x ?? 80, slot?.y ?? 80);
  Object.assign(msg, { w: slot?.w ?? 400, h: slot?.h ?? 110, name: `${name} text` });
  const like = (slot?.props ?? {}) as Record<string, unknown>;
  msg.props = { ...like, html: `<p><strong>${name}</strong></p><p>${text}</p>` } as Block['props'];
  layer.blocks.push(msg);
  return layer;
}

// Adds the Correct and Incorrect layers a question has none of, and a Try
// again layer when asked. A feedback master, if the course has one, gives them
// their look.
export function addFeedbackLayers(p: Project, s: Slide, want: { answers?: boolean; tryAgain?: boolean } = { answers: true }): void {
  const q = s.question;
  if (!q) return;
  const master = feedbackMasters(p)[0];
  const add = (key: 'correctLayerId' | 'incorrectLayerId' | 'tryAgainLayerId', name: string, text: string) => {
    if (q[key] && s.layers.some((l) => l.id === q[key])) return;
    if (master) {
      const l = masteredFeedbackLayer(master, name, text);
      s.layers.push(l);
      q[key] = l.id;
      return;
    }
    const f = feedbackLayer(s, name, text, key === 'correctLayerId');
    s.layers.push(f.layer);
    s.triggers.push(f.trigger);
    q[key] = f.layer.id;
  };
  if (want.answers) {
    add('correctLayerId', 'Correct', 'That is right.');
    add('incorrectLayerId', 'Incorrect', 'That is not right.');
  }
  if (want.tryAgain) add('tryAgainLayerId', 'Try again', 'That is not right. Have another go.');
}
