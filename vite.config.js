import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { concatModules, stripDevOnly } from './build/concat-modules.js';
import { pageLayout } from './build/page-layout.js';
import { OUTSIDE } from './build/module-map.js';

// numbers shared with the co-op server, visible to the game code as `SHARED`
const sharedConfig = JSON.stringify(fileURLToPath(new URL('./src/shared/config.js', import.meta.url)).replace(/\\/g, '/'));

// `npm run dev`       -> http://localhost:5175/mohas-roham.html (source maps point at src/**)
// `npm run build`     -> dist/mohas-roham.html, ONE self-contained file (everything inlined), opens from disk too
// `npm run build:web` -> dist-web/, the page and its files for a web server: published to GitHub Pages and copied
//                        into the co-op server image (the two layouts: build/page-layout.js)
export default defineConfig(({ mode }) => { const web = mode === 'web'; return {
  base: './',
  plugins: [
    concatModules({
      'virtual:trollgen': { dir: 'src/trollgen', header: 'const global = window;\n', outside: OUTSIDE.trollgen },
      'virtual:game': { dir: 'src/game', header: `import * as SHARED from ${sharedConfig};\n`, outside: OUTSIDE.game },
    }),
    stripDevOnly(),
    web ? viteSingleFile({ useRecommendedBuildConfig: false, inlinePattern: ['**/*.css'], deleteInlinedFiles: true }) : viteSingleFile(),
    pageLayout({ web }),
  ],
  server: { port: 5175, strictPort: true },
  preview: { port: 5176, strictPort: true },
  build: {
    outDir: web ? 'dist-web' : 'dist',
    emptyOutDir: true,
    target: 'es2020',
    ...(web && { assetsInlineLimit: 0, chunkSizeWarningLimit: 2000, modulePreload: { polyfill: false } }),
    // three.js on its own: it stays in the cache of the browser when the game changes
    rollupOptions: { input: 'mohas-roham.html', ...(web && { output: { codeSplitting: { groups: [{ name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/ }] } } }) },
  },
}; });
