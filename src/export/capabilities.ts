/**
 * Ce que urban-sequence sait exporter (standard d'export urban-*,
 * version 1 — contrat : import_export.standard). Statique : ne dépend
 * ni du document, ni de l'écran. Source unique : la méthode
 * getExportCapabilities() la rend, et le build l'écrit dans
 * `export-capabilities.json` (paquet Python, fichier identique).
 *
 * Aucune dépendance au navigateur ici : vite.config.js importe ce
 * module pour écrire le fichier jumeau.
 */

import type {
  ExportCapabilities,
  ExportFormat,
  ExportOptionSpec
} from '../contract/exportTypes.ts';

/** Bornes de la densité du PNG (le standard demande au moins 1 à 4). */
export const SCALE_MIN = 1;
export const SCALE_MAX = 4;

/** Bornes de la marge des formats dessinés, en px. */
export const MARGIN_MAX = 200;

/** Côté et surface maximum d'un PNG, en pixels (limites du canvas des
 * navigateurs) : au-delà, EXPORT_FAILED plutôt qu'un PNG tronqué. */
export const PNG_MAX_SIDE = 16384;
export const PNG_MAX_AREA = 16384 * 16384;

const MARGIN: ExportOptionSpec = {
  id: 'margin',
  label: 'Marge autour du dessin (px)',
  type: 'number',
  default: 20,
  min: 0,
  max: MARGIN_MAX
};

const BACKGROUND: ExportOptionSpec = {
  id: 'background',
  label: 'Couleur de fond (« transparent » permis)',
  type: 'string',
  default: '#ffffff'
};

const THEME: ExportOptionSpec = {
  id: 'theme',
  label: 'Couleurs',
  type: 'enum',
  default: 'light',
  values: [
    { id: 'light', label: 'Claires (apparence par défaut du composant)' },
    { id: 'current', label: 'Thème de l’hôte (variables --urban-sequence-*)' }
  ]
};

const SCALE: ExportOptionSpec = {
  id: 'scale',
  label: 'Densité (facteur appliqué aux dimensions du dessin)',
  type: 'number',
  default: 2,
  min: SCALE_MIN,
  max: SCALE_MAX
};

const WITH_IDS: ExportOptionSpec = {
  id: 'withIds',
  label: 'Garder les identifiants en commentaires',
  type: 'boolean',
  default: false
};

const WITH_TYPES: ExportOptionSpec = {
  id: 'withTypes',
  label: 'Types de participants d’après l’icône (Mermaid 11 : database, queue…)',
  type: 'boolean',
  default: false
};

const DIAGRAM = [ { id: 'diagram', label: 'Diagramme de séquence' } ];

const FORMATS: ExportFormat[] = [
  {
    id: 'svg',
    label: 'SVG',
    mediaType: 'image/svg+xml',
    extension: 'svg',
    output: 'text',
    genres: DIAGRAM,
    versions: [ { id: '1.1', label: 'SVG 1.1' } ],
    scope: 'document',
    options: [ MARGIN, BACKGROUND, THEME ]
  },
  {
    id: 'png',
    label: 'PNG',
    mediaType: 'image/png',
    extension: 'png',
    output: 'binary',
    genres: DIAGRAM,
    versions: [ { id: '1.2', label: 'PNG 1.2' } ],
    scope: 'document',
    options: [ SCALE, MARGIN, BACKGROUND, THEME ]
  },
  {
    id: 'mermaid',
    label: 'Mermaid',
    mediaType: 'text/plain',
    extension: 'mmd',
    output: 'text',
    genres: [ { id: 'sequenceDiagram', label: 'Diagramme de séquence' } ],
    versions: [
      { id: '11', label: 'Mermaid 11' },
      { id: '10', label: 'Mermaid 10' }
    ],
    scope: 'document',
    options: [ WITH_IDS, WITH_TYPES ]
  },
  {
    id: 'plantuml',
    label: 'PlantUML',
    mediaType: 'text/plain',
    extension: 'puml',
    output: 'text',
    genres: [ { id: 'sequence', label: 'Diagramme de séquence' } ],
    versions: [ { id: '1.2023+', label: 'PlantUML 1.2023 et suivantes' } ],
    scope: 'document',
    options: [ WITH_IDS ]
  }
];

/** Les formats annoncés (lecture interne ; ne pas modifier). */
export const EXPORT_FORMATS: readonly ExportFormat[] = FORMATS;

/** Capacités d'export pour une version du paquet ; une copie neuve à
 * chaque appel (l'hôte peut la modifier sans effet sur le composant). */
export function exportCapabilities(version: string): ExportCapabilities {
  return {
    standard: '1',
    component: { name: 'urban-sequence', version },
    formats: JSON.parse(JSON.stringify(FORMATS)) as ExportFormat[]
  };
}
