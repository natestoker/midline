import type { PanoramaProps } from '../../schema/types';
import { PANORAMA_CSS, mountPanorama, type PanoramaConfig } from './mount';

export function panoramaConfig(p: PanoramaProps, more: Partial<PanoramaConfig> = {}): PanoramaConfig {
  return {
    src: p.src, alt: p.alt, view: p.startView, pins: p.pins.map(({ id, yaw, pitch, title, body, slideId }) => ({ id, yaw, pitch, title, body, ...(slideId ? { slide: slideId } : {}) })),
    zoom: p.allowZoom, spin: p.autoRotate, controls: p.showControls, pinColor: p.pinColor, pinText: p.pinText,
    seen: [], reduced: false, ...more
  };
}

// The start view as a flat picture, for the canvas, thumbnails and the
// picture Storyline shows in its editor. One at a time, and remembered: a
// browser only allows a few live 3D canvases.
const stills = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();
export function panoramaStill(p: PanoramaProps, w: number, h: number): Promise<string> {
  const v = p.startView;
  const key = [p.src.length, p.src.slice(-80), p.src.slice(0, 200), v.yaw, v.pitch, v.fov, Math.round(w), Math.round(h)].join('|');
  const had = stills.get(key);
  if (had) return had;
  const made = queue.then(() => new Promise<string>((resolve) => {
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;left:-9999px;top:0;width:${Math.max(40, w)}px;height:${Math.max(30, h)}px;visibility:hidden`;
    host.setAttribute('aria-hidden', 'true');
    const sheet = document.createElement('style');
    sheet.textContent = PANORAMA_CSS;
    host.appendChild(sheet);
    document.body.appendChild(host);
    const done = (src: string) => { clearTimeout(late); handle.destroy(); host.remove(); resolve(src); };
    const late = setTimeout(() => done(''), 15000);
    const handle = mountPanorama(host, panoramaConfig({ ...p, pins: [], showControls: false, autoRotate: false }), { onReady: () => setTimeout(() => done(handle.still()), 0) });
  }));
  queue = made;
  stills.set(key, made);
  if (stills.size > 40) stills.delete(stills.keys().next().value!);
  return made;
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

// The page a 360-degree picture becomes in a Storyline file: the same viewer,
// in a web object. It sets pano_<id>_done once every pin was opened.
// `bridge` is the script that gives it sl.set (publish/storyBridge.ts).
export function panoramaPage(p: PanoramaProps, src: string, bridge: string, doneVar: string): string {
  const config = panoramaConfig(p, { src, pins: p.pins.filter((x) => !x.slideId).map(({ id, yaw, pitch, title, body }) => ({ id, yaw, pitch, title, body })) });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.alt || '360-degree picture')}</title>
<style>html,body{margin:0;height:100%;overflow:hidden}#root{position:absolute;inset:0}${PANORAMA_CSS}</style></head><body><div id="root"></div>
<script>
${bridge}
var mount = ${mountPanorama.toString().replace(/<\/script/gi, '<\\/script')};
var C = ${js(config)};
C.reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
mount(document.getElementById('root'), C, { onSeen: function (id, seen) {
  if (seen.length < C.pins.length) return;
  sl.set(${js(doneVar)}, true);
} });
</script></body></html>`;
}
