/**
 * Version du paquet, lue dans package.json (seule source), pour les
 * configurations Vite / Vitest : `define` la remplace dans le code
 * (__URBAN_SEQUENCE_VERSION__, rendue par getExportCapabilities).
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export const packageVersion = JSON.parse(
  readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

export const versionDefine = {
  __URBAN_SEQUENCE_VERSION__: JSON.stringify(packageVersion)
};
