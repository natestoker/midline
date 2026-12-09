import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { resolve } from 'path';
import { existsSync, readFileSync } from 'fs';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
// Single-file builds sidestep every server MIME-type quirk: all JS and CSS
// are inlined, so index.html and player.html are fully self-contained.
// The plugin supports one entry per build, so we build twice, switched by
// FORGE_ENTRY. Build order matters: player FIRST, because the editor build
// bakes the finished player.html in as a string (the publish pipeline
// embeds project JSON into it and wraps it per target).
//
// The 3D engine (three.js plus src/three/viewer.ts) is a third build,
// FORGE_ENTRY=engine, run before the other two. It writes
// dist/three-engine.js, a plain script that installs window.__midlineThree.
// The player never bundles three; the editor bakes the engine in as a string
// and the publish step adds it only to courses that contain a 3D model.
const entry = process.env.FORGE_ENTRY === 'player' ? 'player' : process.env.FORGE_ENTRY === 'engine' ? 'engine' : 'main';

function forgePlayerHtml(): Plugin {
  const virtualId = 'virtual:player-html';
  const resolvedId = '\0' + virtualId;
  return {
    name: 'forge-player-html',
    resolveId(id) {
      return id === virtualId ? resolvedId : undefined;
    },
    load(id) {
      if (id !== resolvedId) return undefined;
      const path = resolve(__dirname, 'dist/player.html');
      if (existsSync(path)) {
        return `export default ${JSON.stringify(readFileSync(path, 'utf-8'))};`;
      }
      // Dev mode / player not built yet: publish is disabled in the UI.
      return 'export default "";';
    }
  };
}

function forgeThreeEngine(): Plugin {
  const virtualId = 'virtual:three-engine';
  const resolvedId = '\0' + virtualId;
  return {
    name: 'forge-three-engine',
    resolveId(id) {
      return id === virtualId ? resolvedId : undefined;
    },
    load(id) {
      if (id !== resolvedId) return undefined;
      const path = resolve(__dirname, 'dist/three-engine.js');
      return existsSync(path)
        ? `export default ${JSON.stringify(readFileSync(path, 'utf-8'))};`
        : 'export default "";';
    }
  };
}

// The release number shown in the editor (src/version.ts).
const pkgVersion = (JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8')) as { version: string }).version;

const engineConfig = defineConfig({
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    emptyOutDir: true,
    lib: {
      entry: resolve(__dirname, 'src/three/engine.ts'),
      formats: ['iife'],
      name: 'MidlineThreeEngine',
      fileName: () => 'three-engine.js'
    }
  }
});

const appConfig = defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkgVersion) },
  plugins: [react(), viteSingleFile(), forgePlayerHtml(), forgeThreeEngine()],
  css: {
    postcss: {
      plugins: [
        tailwindcss(),
        autoprefixer(),
      ],
    },
  },
  build: {
    emptyOutDir: false,
    rollupOptions: {
      input: resolve(__dirname, entry === 'player' ? 'player.html' : 'index.html'),
      // kokoro-js is loaded from a CDN at runtime (see audioBake); never bundle it.
      external: [/^https:\/\/cdn\.jsdelivr\.net\/npm\/kokoro-js/]
    }
  }
});

export default entry === 'engine' ? engineConfig : appConfig;
