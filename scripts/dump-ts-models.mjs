/**
 * Écrit le modèle (getModel) de chaque fixture partagée en JSON,
 * pour le test de parité du parseur Python
 * (python/tests/test_parity.py). Les identifiants générés étant
 * déterministes des deux côtés, les JSON doivent être identiques.
 *
 * Usage :
 *   node --experimental-strip-types scripts/dump-ts-models.mjs <dossier>
 */

import {
  mkdirSync, readFileSync, readdirSync, writeFileSync
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseSequence } from '../src/model/parse.ts';
import { SequenceDocument } from '../src/model/document.ts';
import { emptyExtend } from '../src/model/extend.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = join(ROOT, 'test/fixtures/roundtrip');

const out = process.argv[2];
if (!out) {
  console.error('usage : dump-ts-models.mjs <dossier de sortie>');
  process.exit(2);
}
mkdirSync(out, { recursive: true });

let count = 0;
for (const file of readdirSync(FIXTURES)
  .filter((name) => name.endsWith('.mmd')).sort()) {
  const text = readFileSync(join(FIXTURES, file), 'utf8');
  const parsed = parseSequence(text);
  if (!parsed.ok) {
    throw new Error(`${ file } : ${ JSON.stringify(parsed.error) }`);
  }
  const model = new SequenceDocument(parsed, emptyExtend()).getModel();
  writeFileSync(
    join(out, basename(file, '.mmd') + '.json'),
    JSON.stringify(model, null, 2));
  count++;
}
console.log(`${ count } modèles écrits dans ${ out }`);
