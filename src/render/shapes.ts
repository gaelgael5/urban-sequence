/**
 * Formes des six types de participants de Mermaid 11
 * (`participant A@{ "type" : "database" }`) : symboles de la notation
 * UML (robustesse) dessinés au-dessus de la boîte, à la place où se
 * dessine une icône de l'hôte. Trait à la couleur du texte
 * (`currentColor`), accent à la sélection et au survol comme les
 * icônes.
 */

import type { ParticipantShape } from '../model/document.ts';
import type { PreparedIcon } from './icons.ts';

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.5" '
  + 'stroke-linecap="round" stroke-linejoin="round"';

function shape(body: string): PreparedIcon {
  return { viewBox: '0 0 24 24', body: `<g ${ STROKE }>${ body }</g>` };
}

export const PARTICIPANT_SHAPES: Readonly<Record<ParticipantShape, PreparedIcon>> = {
  // trait vertical relié à un cercle
  boundary: shape('<path d="M3 6v12M3 12h5"/><circle cx="15" cy="12" r="7"/>'),
  // cercle surmonté d'une flèche
  control: shape('<circle cx="12" cy="13" r="8"/><path d="M14 2.5 10.5 5 14 7.5"/>'),
  // cercle posé sur un trait
  entity: shape('<circle cx="12" cy="10" r="7.5"/><path d="M4 17.5h16"/>'),
  // cylindre debout
  database: shape('<ellipse cx="12" cy="5.5" rx="8" ry="3"/>'
    + '<path d="M4 5.5v13c0 1.66 3.58 3 8 3s8-1.34 8-3v-13"/>'),
  // deux boîtes empilées
  collections: shape('<rect x="3" y="7" width="14" height="14" rx="1"/>'
    + '<path d="M7 7V3h14v14h-4"/>'),
  // cylindre couché
  queue: shape('<path d="M6 6h12a3 6 0 0 1 0 12H6a3 6 0 0 1 0-12z"/>'
    + '<path d="M18 6a3 6 0 0 0 0 12"/>')
};
