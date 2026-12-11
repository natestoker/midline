import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './editor/App';
import './editor/math';
import { loadEngine } from './three/loadEngine';
import './styles.css';
import './editor/editor-font.css';

// The 3D engine (three.js) loads before the editor draws, so model blocks
// can render on the first frame. See src/three/engine.ts.
loadEngine().catch((e) => console.error('Midline: the 3D engine did not load', e)).finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
