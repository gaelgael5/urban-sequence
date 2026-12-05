import { defineConfig } from 'vite';
import { resolve } from 'node:path';

import { packageVersion, versionDefine } from './scripts/package-version.mjs';
import { exportCapabilities } from './src/export/capabilities.ts';

// Le module construit doit se charger dans une page vierge, sans
// bundler ni déclaration préalable (cas d'un hôte qui sert le paquet
// via urban_sequence.mount) : `process.env.NODE_ENV` est remplacé à
// la compilation, React tourne en mode production. Gardé par
// scripts/smoke-package.mjs.
// Capacités d'export (standard urban-*) écrites à côté du module :
// export-capabilities.json, recopié dans le paquet Python — même
// source que getExportCapabilities(), vérifié par smoke-package.mjs.
const exportCapabilitiesFile = {
  name: 'urban-sequence-export-capabilities',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'export-capabilities.json',
      source: JSON.stringify(exportCapabilities(packageVersion), null, 2) + '\n'
    });
  }
};

export default defineConfig({
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    ...versionDefine
  },
  plugins: [ exportCapabilitiesFile ],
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
