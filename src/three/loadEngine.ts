// Puts the 3D engine on window.__midlineThree in the editor. A production
// build runs the same engine script that published courses carry (baked in
// as a string), so the editor does not bundle three a second time. The dev
// server has no baked engine and imports the module instead.
import engineJs from 'virtual:three-engine';

// The engine script as text, for Save as Storyline, which puts a copy in
// each 3D model's web object. The dev server has none baked in, so it reads
// dist/three-engine.js from the last build.
export async function engineSource(): Promise<string> {
  if (engineJs) return engineJs;
  try {
    const r = await fetch('/dist/three-engine.js');
    return r.ok ? await r.text() : '';
  } catch { return ''; }
}

export function loadEngine(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  window.__midlineEngineSource = engineSource;
  if (window.__midlineThree) return Promise.resolve();
  if (import.meta.env.DEV) return import('./engine').then(() => undefined);
  if (!engineJs) return Promise.resolve();
  const s = document.createElement('script');
  s.textContent = engineJs;
  document.head.appendChild(s);
  return Promise.resolve();
}
