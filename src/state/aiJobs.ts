import { askOnce, type Ask, type ModelImage } from '../assistant/ask';
import { explainError, isAbort, isReady, providerOf } from '../assistant/client';
import type { AltContext } from '../assistant/jobs';
import { collectText, htmlToPlain } from '../publish/courseText';
import { isMaster } from '../engine/masters';
import type { Block, Project, Slide } from '../schema/types';
import { useAssistantStore } from './assistantStore';
import { walkBlocks } from './projectStore';

// The AI jobs outside the chat (alt text, quiz questions, translation) use
// the service and key the author set up on the AI Assistant tab.

export function aiReady(): boolean {
  const { settings, apiKey } = useAssistantStore.getState();
  return isReady(settings, apiKey);
}

// The service's name, for "this is sent to ...".
export function aiName(): string {
  const { settings } = useAssistantStore.getState();
  return settings.provider === 'custom' ? 'your AI service' : providerOf(settings.provider).name;
}

export function aiAsk(): Ask {
  const { settings, apiKey } = useAssistantStore.getState();
  return (request, signal) => askOnce(settings, apiKey, request, signal ?? new AbortController().signal);
}

// What went wrong, for the author. Null when they stopped it themselves.
export function aiError(e: unknown): string | null {
  if (isAbort(e)) return null;
  return explainError(e, useAssistantStore.getState().settings.provider);
}

// The picture itself is the problem (not the service), so the next one may work.
export class PictureError extends Error {}

// A picture made small enough to send: at most 1024 px on its long side, as
// a JPEG on white. Throws when the browser may not read the picture (one
// linked from a site that does not allow it).
export async function modelImage(src: string): Promise<ModelImage> {
  const img = new Image();
  if (!src.startsWith('data:') && !src.startsWith('blob:')) img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new PictureError('The picture could not be loaded.'));
    img.src = src;
  });
  const w0 = img.naturalWidth || 512, h0 = img.naturalHeight || 512;
  const k = Math.min(1, 1024 / Math.max(w0, h0));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w0 * k));
  canvas.height = Math.max(1, Math.round(h0 * k));
  const g = canvas.getContext('2d');
  if (!g) throw new PictureError('The picture could not be read.');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  let url: string;
  try { url = canvas.toDataURL('image/jpeg', 0.85); } catch { throw new PictureError('The picture is linked from a site that does not let it be read. Add it to the course as a file and try again.'); }
  return { mediaType: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) };
}

function slideOf(project: Project, blockId: string): Slide | undefined {
  return project.slides.find((s) => s.layers.some((l) => walkBlocks(l.blocks).some((b) => b.id === blockId)));
}

export function altContextFor(project: Project, blockId: string): AltContext {
  const slide = slideOf(project, blockId);
  const nearby = collectText(project)
    .filter((u) => u.slideId === slide?.id && u.blockId && u.blockId !== blockId)
    .map((u) => (u.format === 'html' ? htmlToPlain(u.text) : u.text));
  return { courseTitle: project.title, slideName: slide?.name ?? '', nearby };
}

export interface MissingAlt { slide: Slide; number: number; block: Block }

// Every picture a screen reader will meet that has no description.
export function imagesMissingAlt(project: Project): MissingAlt[] {
  const out: MissingAlt[] = [];
  let n = 0;
  for (const slide of project.slides) {
    if (!isMaster(slide)) n++;
    for (const layer of slide.layers) {
      for (const b of walkBlocks(layer.blocks)) {
        if (b.type !== 'image') continue;
        const p = b.props as { src?: string; alt?: string };
        if (!p.src || String(p.alt ?? '').trim() || b.aria === 'exclude' || b.accLabel?.trim()) continue;
        out.push({ slide, number: isMaster(slide) ? 0 : n, block: b });
      }
    }
  }
  return out;
}

// The words of the course (or one slide) for the quiz writer to work from.
export function quizSource(project: Project, slideId?: string): string {
  const parts: string[] = [];
  let last = '';
  for (const u of collectText(project)) {
    if (u.slideIndex < 0) continue;
    if (slideId && u.slideId !== slideId) continue;
    if (/alt$/i.test(u.field)) continue;
    const text = (u.format === 'html' ? htmlToPlain(u.text) : u.text).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (u.slideId !== last) { parts.push(`\n## Slide ${u.slideIndex + 1}`); last = u.slideId; }
    parts.push(text);
  }
  return parts.join('\n').trim();
}
