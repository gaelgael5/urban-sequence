/**
 * Exporte chaque fixture partagée (test/fixtures/roundtrip) en
 * PlantUML, pour la vérification par le vrai PlantUML en CI (critère
 * du ticket « Export PlantUML ») :
 *
 *   node --experimental-strip-types scripts/export-plantuml-fixtures.mjs <dossier>
 *   java -jar plantuml.jar -checkonly -failfast2 <dossier>/*.puml
 *
 * Une fixture d'échappement (caractères spéciaux PlantUML) est
 * ajoutée aux fixtures du parseur.
 */

import {
  mkdirSync, readFileSync, readdirSync, writeFileSync
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { toPlantUml } from '../src/convert/toPlantUml.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = join(ROOT, 'test/fixtures/roundtrip');

const out = process.argv[2];
if (!out) {
  console.error('usage : export-plantuml-fixtures.mjs <dossier de sortie>');
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const sources = readdirSync(FIXTURES)
  .filter((name) => name.endsWith('.mmd')).sort()
  .map((file) => [ basename(file, '.mmd'),
    readFileSync(join(FIXTURES, file), 'utf8') ]);
sources.push([ 'zz-echappement', 'sequenceDiagram\n'
  + '  participant A as Service "A" **gras**\n'
  + '  participant B as B <b>html</b>\n'
  + '  A->>B: **gras** //italique// --barré-- __souligné__ ~~vague~~\n'
  + '  B-->>A: retour\\nlittéral, guillemets "x", 50% <tag> & ; #\n'
  + '  Note over A,B: ligne 1<br/>ligne 2\n' ]);

for (const [ name, text ] of sources) {
  writeFileSync(join(out, name + '.puml'), toPlantUml(text));
}
console.log(`${ sources.length } diagrammes PlantUML écrits dans ${ out }`);
