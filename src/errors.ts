/**
 * Erreurs du contrat (docs/contrat.yaml, section codes_erreur).
 *
 * L'hôte s'appuie sur les codes, jamais sur les textes : les messages
 * ne font pas partie du contrat.
 */

import type { ExportErrorCode } from './contract/exportTypes.ts';

/** Événement émis à chaque erreur ou avertissement. */
export const ERROR_EVENT = 'urban-sequence-error';

export type UrbanSequenceErrorCode =
  /** Mermaid invalide (line renseignée) — le texte est conservé. */
  | 'PARSE_ERROR'
  /** Le texte n'est pas un sequenceDiagram. */
  | 'NOT_SEQUENCE'
  /** Id inconnu passé à une méthode. */
  | 'UNKNOWN_ID'
  /** wrap sur une sélection non continue. */
  | 'SELECTION_NOT_CONTIGUOUS'
  /** Déplacement impossible (premier ou dernier élément). */
  | 'INVALID_MOVE'
  /** Avertissement — entrée d'annexe sans item correspondant. */
  | 'ORPHAN_ITEM'
  /** Avertissement — identifiant en double dans le texte (id et line
   * renseignés), le second est régénéré. */
  | 'DUPLICATE_ID'
  /** Avertissement — « deactivate X » sans activation ouverte de X ;
   * le diagramme s'affiche, la ligne est gardée telle quelle. */
  | 'UNMATCHED_DEACTIVATE'
  /** Modification demandée alors que readonly. */
  | 'READONLY'
  /** PlantUML illisible (line renseignée). */
  | 'PLANTUML_PARSE_ERROR'
  /** Avertissement — construction PlantUML ignorée lors d'un import. */
  | 'PLANTUML_UNSUPPORTED';

/** detail de l'événement `urban-sequence-error`. */
export interface ErrorDetail {
  code: UrbanSequenceErrorCode;
  message: string;
  line?: number;
  id?: string;
}

/** Erreur levée par les méthodes, portant le même code stable. */
export class UrbanSequenceError extends Error {
  readonly code: UrbanSequenceErrorCode;
  readonly line?: number;
  readonly id?: string;

  constructor(
    code: UrbanSequenceErrorCode,
    message: string,
    options: { line?: number; id?: string } = {}
  ) {
    super(message);
    this.name = 'UrbanSequenceError';
    this.code = code;
    this.line = options.line;
    this.id = options.id;
  }
}

/**
 * Rejet de getExportCapabilities / exportDiagram / exportDocument
 * (standard d'export urban-*, contrat : import_export.standard). Les
 * hôtes testent `err.name === 'ExportError'` ou `err.code`, pas
 * `instanceof` (la classe peut venir d'un autre paquet).
 */
export class ExportError extends Error {
  readonly code: ExportErrorCode;
  /** Ce qui a été demandé et, pour une valeur inconnue, ce qui était
   * accepté. */
  readonly detail?: { requested?: string; accepted?: string[] };

  constructor(
    code: ExportErrorCode,
    message: string,
    detail?: { requested?: string; accepted?: string[] },
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = 'ExportError';
    this.code = code;
    if (detail !== undefined) {
      this.detail = detail;
    }
  }
}
