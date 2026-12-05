import { defineConfig } from 'vite';
import { resolve } from 'node:path';

import { versionDefine } from '../scripts/package-version.mjs';

// build du site de démonstration (GitHub Pages)
export default defineConfig({
  root: resolve(import.meta.dirname),
  base: './',
  define: versionDefine,
  build: {
    outDir: resolve(import.meta.dirname, '../dist-site'),
    emptyOutDir: true
  }
});
