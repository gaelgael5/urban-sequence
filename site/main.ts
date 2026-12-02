/**
 * Entrée de la livraison STATIQUE (GitHub Pages) : le composant
 * construit est embarqué dans le bundle du site, avec sa feuille de
 * style.
 *
 * La livraison FastAPI (demo/index.html) charge au contraire le
 * module et le CSS servis par `urban_sequence.mount` : c'est le
 * chemin d'intégration réel d'un hôte.
 */

// @ts-expect-error — artefact construit par `npm run build`, requis
// avant le build du site (le script build:site enchaîne les deux)
import * as mod from '../dist/urban-sequence.js';
import '../dist/urban-sequence.css';
// @ts-expect-error — module JS sans types, logique partagée du site
import { wire } from './demo.js';

wire(mod, { fixturesBase: import.meta.env.BASE_URL });
