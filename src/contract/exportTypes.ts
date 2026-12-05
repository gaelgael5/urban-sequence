/**
 * Standard d'export des composants web urban-* (version 1) — types
 * publics (contrat : import_export.standard). `getExportCapabilities()`
 * dit ce que le composant sait exporter, `exportDiagram(request)`
 * produit l'export. Livré sous `types/contract/exportTypes.d.ts`.
 */

/** Un choix nommé (genre, version, valeur d'option, vue). */
export interface ExportChoice {
  id: string;
  /** Libellé lisible, en français ; l'hôte peut le traduire par l'id. */
  label: string;
}

/** Valeur d'option d'export. */
export type ExportOptionValue = boolean | number | string;

/** Description d'une option propre à un format. */
export interface ExportOptionSpec {
  id: string;
  label: string;
  type: 'boolean' | 'number' | 'string' | 'enum';
  default: ExportOptionValue;
  /** Pour 'enum' : valeurs autorisées. */
  values?: ExportChoice[];
  /** Pour 'number' : bornes acceptées (incluses). */
  min?: number;
  max?: number;
}

/** Un format d'export annoncé. */
export interface ExportFormat {
  /** Identifiant stable du vocabulaire commun : svg, png, mermaid, plantuml. */
  id: string;
  label: string;
  mediaType: string;
  /** Extension de fichier sans point. */
  extension: string;
  /** 'text' : contenu en string ; 'binary' : en Uint8Array. */
  output: 'text' | 'binary';
  /** Au moins un ; le premier est le défaut. */
  genres: ExportChoice[];
  /** Au moins une ; la première est le défaut. */
  versions: ExportChoice[];
  /** urban-sequence : toujours 'document' (le diagramme entier). */
  scope: 'view' | 'document';
  options: ExportOptionSpec[];
}

/** Ce que le composant sait exporter ; ne dépend pas du document chargé. */
export interface ExportCapabilities {
  /** Version majeure du standard implémentée. */
  standard: '1';
  /** Nom du paquet et sa version. */
  component: { name: string; version: string };
  /** L'ordre est celui de présentation ; le premier est le défaut. */
  formats: ExportFormat[];
}

/** Demande d'export. */
export interface ExportRequest {
  format: string;
  /** Absent : premier genre du format. */
  genre?: string;
  /** Absent : première version du format. */
  version?: string;
  /** Formats de portée 'view' seulement ; ignoré par urban-sequence. */
  view?: string;
  /** Une option absente prend son défaut. */
  options?: Record<string, ExportOptionValue>;
}

/** Perte ou approximation ; l'hôte se fonde sur le code. */
export interface ExportWarning {
  code: string;
  message: string;
  itemId?: string;
}

/** Résultat d'un export. */
export interface ExportResult {
  /** Ce qui a été réellement produit (défauts résolus). */
  format: string;
  genre: string;
  version: string;
  mediaType: string;
  /** Sans chemin, extension incluse, base [a-z0-9-]. */
  filename: string;
  /** string si output = 'text', Uint8Array si output = 'binary'. */
  content: string | Uint8Array;
  /** Portée 'view' seulement (absents ici). */
  view?: ExportChoice;
  views?: ExportChoice[];
  /** Par catégorie ; seules les catégories non nulles figurent. */
  counts: {
    exported: Record<string, number>;
    skipped: Record<string, number>;
  };
  warnings: ExportWarning[];
}

/** Codes d'erreur du standard (rejet de la promesse). */
export type ExportErrorCode =
  | 'EXPORT_FORMAT_UNKNOWN'
  | 'EXPORT_GENRE_UNKNOWN'
  | 'EXPORT_VERSION_UNKNOWN'
  | 'EXPORT_OPTION_INVALID'
  /** Jamais rendu par urban-sequence (portée 'document'). */
  | 'EXPORT_VIEW_UNKNOWN'
  | 'EXPORT_NO_DOCUMENT'
  | 'EXPORT_FAILED';
