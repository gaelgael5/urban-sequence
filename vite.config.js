import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Le module construit doit se charger dans une page vierge, sans
// bundler ni déclaration préalable (cas d'un hôte qui sert le paquet
// via urban_sequence.mount) : `process.env.NODE_ENV` est remplacé à
// la compilation, React tourne en mode production. Gardé par
// scripts/smoke-package.mjs.
export default defineConfig({
  define: {
    'process.env.NODE_ENV': JSON.stringify('production')
  },
  build: {
    lib: {
      entry: resolve(import.meta.dirname, 'src/index.ts'),
      name: 'UrbanSequence',
      fileName: 'urban-sequence',
      cssFileName: 'urban-sequence',
      formats: [ 'es' ]
    },
    sourcemap: true
  }
});
