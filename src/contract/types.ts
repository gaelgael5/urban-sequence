/**
 * Forme machine du contrat (docs/contrat.yaml) — v1.
 *
 * Le contrat fait foi : toute évolution incompatible de ces types est
 * une rupture (version majeure). Ce fichier est livré en déclarations
 * TypeScript sous `types/contract/types.d.ts` pour le front de l'hôte.
 */

/** Événement émis après chaque modification (dessin, texte ou méthode). */
export const CHANGE_EVENT = 'urban-sequence-change';

/** Événement de sélection, annulable (l'hôte affiche alors sa propre fenêtre). */
export const SELECT_EVENT = 'urban-sequence-select';

/** Événement d'historique : canUndo / canRedo ont changé. */
export const HISTORY_EVENT = 'urban-sequence-history';

/** Événement de zoom : le niveau ou le mode a changé. */
export const ZOOM_EVENT = 'urban-sequence-zoom';

/** Mode de zoom : niveau choisi, ou ajusté (tient au redimensionnement). */
export type ZoomMode = 'fixed' | 'fit-width' | 'fit-all';

/** detail de l'événement `urban-sequence-zoom`. */
export interface ZoomDetail {
  /** 1 = 100 %. */
  zoom: number;
  mode: ZoomMode;
}

/** Types de flèche Mermaid d'un message. */
export type ArrowKind =
  | 'solid'
  | 'dotted'
  | 'solid-arrow'
  | 'dotted-arrow'
  | 'solid-cross'
  | 'dotted-cross'
  | 'solid-async'
  | 'dotted-async';

/** Lien d'un élément vers un objet de l'hôte (clé d'annexe `link`) :
 * `ref` identifie l'objet chez l'hôte (format libre, non interprété),
 * `label` est son nom lisible (info-bulle du marqueur). */
export interface ItemLink {
  ref: string;
  label?: string;
}

/** Entrée d'annexe d'un item : description Markdown, lien vers un objet
 * de l'hôte, clés libres de l'hôte. */
export interface ExtendEntry {
  description?: string;
  link?: ItemLink;
  [hostKey: string]: unknown;
}

/** Annexe `.extend.yaml` : ce qui ne rentre pas dans le Mermaid. */
export interface SequenceExtend {
  version: 1;
  items: Record<string, ExtendEntry>;
}

export interface Participant {
  kind: 'participant';
  /** Alias Mermaid (`participant API as …`). */
  id: string;
  type: 'participant' | 'actor';
  label: string;
  /** Entrée de l'annexe pour cet item (objet, peut être vide). */
  extend: ExtendEntry;
}

export interface Message {
  kind: 'message';
  id: string;
  /** Id de participant. */
  from: string;
  to: string;
  arrow: ArrowKind;
  /** Texte court, dans le Mermaid. */
  label: string;
  /** Calculé si autonumber, lecture seule. */
  number: number | null;
  extend: ExtendEntry;
}

export interface Note {
  kind: 'note';
  id: string;
  position: 'left' | 'right' | 'over';
  participants: string[];
  text: string;
  extend: ExtendEntry;
}

export interface BlockBranch {
  label: string;
  children: string[];
}

export interface Block {
  kind: 'block';
  id: string;
  type: 'alt' | 'opt' | 'loop' | 'par' | 'critical' | 'break' | 'rect';
  /** alt / par / critical : plusieurs branches (else / and / option). */
  branches: BlockBranch[];
  extend: ExtendEntry;
}

export type Item = Participant | Message | Note | Block;

/** Réglage de la numérotation automatique. */
export type Autonumber = boolean | { start: number; step: number };

/** Ce que rendent getSource() / setSource(). */
export interface SequenceSource {
  mermaid: string;
  extend: SequenceExtend;
}

/** Ce que rend getModel(). */
export interface SequenceModel {
  autonumber: Autonumber;
  participants: Participant[];
  items: Item[];
}

/** detail de l'événement `urban-sequence-change`. */
export interface ChangeDetail {
  mermaid: string;
  extend: SequenceExtend;
}

/** detail de l'événement `urban-sequence-history`. */
export interface HistoryDetail {
  canUndo: boolean;
  canRedo: boolean;
}

/** detail de l'événement `urban-sequence-select`. */
export interface SelectDetail {
  /** Vide = désélection. */
  items: Item[];
  /** Renvoie une modification au diagramme. */
  apply: (id: string, patch: object) => void;
}

/**
 * Délégué `textEditor` : édite la description Markdown d'un item.
 * L'hôte monte ce qu'il veut dans `container` (Ossie : BlockNote) et
 * rend une fonction de démontage. Défaut : une zone de texte simple.
 */
export type TextEditorDelegate = (
  container: HTMLElement,
  options: {
    value: string;
    onChange: (value: string) => void;
    item: Item;
  }
) => () => void;

/** Délégués facultatifs posés par l'hôte sur l'élément. */
export interface UrbanSequenceDelegates {
  textEditor?: TextEditorDelegate;
}
