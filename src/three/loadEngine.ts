// Puts the 3D engine on window.__midlineThree in the editor. A production
// build runs the same engine script that published courses carry (baked in
// as a string), so the editor does not bundle three a second time. The dev
// server has no baked engine and imports the module instead.
import engineJs from 'virtual:three-engine';

export function loadEngine(): Promise<void> {
  if (typeof window === 'undefined' || window.__midlineThree) return Promise.resolve();
  if (import.meta.env.DEV) return import('./engine').then(() => undefined);
  if (!engineJs) return Promise.resolve();
  const s = document.createElement('script');
  s.textContent = engineJs;
  document.head.appendChild(s);
  return Promise.resolve();
}
