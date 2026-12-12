// Entry point of the 3D engine bundle. Importing it installs the engine on
// window.__midlineThree. The editor imports it directly; published courses
// get it as an inline script only when they contain a 3D model.
import { REVISION } from 'three';
import { Viewer, modelParts, pickPoster, renderPoster, snapToSurface, surfaceSpots } from './viewer';
import type { MidlineThreeEngine } from './engineApi';

const engine: MidlineThreeEngine = {
  version: REVISION,
  createViewer: (container, look, opts) => new Viewer(container, look, opts),
  renderPoster,
  pickPoster,
  snapToSurface,
  surfaceSpots,
  modelParts
};

if (typeof window !== 'undefined' && !window.__midlineThree) window.__midlineThree = engine;

export default engine;
