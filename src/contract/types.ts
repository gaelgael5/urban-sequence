/**
 * Forme machine du contrat (docs/contrat.yaml) — v2 (depuis 2.0.0).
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

/** Mode de zoom : niveau choisi, ou ajusté (tient au redimensionnement) —
 * « fit » : lisible et centré (depuis 1.3.0), « fit-width » : à la
 * largeur, « fit-all » : tout le dessin dans la zone. */
export type ZoomMode = 'fixed' | 'fit' | 'fit-width' | 'fit-all';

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

/** Référence vers un objet de l'hôte (un objet de la carto d'Ossie,
 * par exemple) — mêmes champs qu'urban-bpmn et urban-dmn : `cle`
 * identifie l'objet chez l'hôte (format libre, non interprété),
 * `type` est son type chez l'hôte, `nom` son nom lisible. Portée par
 * un élément (`reference`) ou par le diagramme entier (`references`). */
export interface ObjectReference {
  cle: string;
  type: string;
  nom?: string;
}

/** Style du trait d'un message, imposé par l'hôte selon le type de son
 * objet lié (setReferenceStyles) — même forme que le RelationStyle
 * d'urban-archimate : l'hôte envoie la même table aux deux composants.
 * Un champ absent garde le trait donné par la flèche Mermaid. Jamais
 * enregistré (ni dans le .mmd, ni dans l'annexe). Depuis 2.1.0. */
export interface MessageStyle {
  /** Motif du trait ; remplace celui de la flèche Mermaid (la pointe
   * reste celle de la flèche). */
  motif?: 'plein' | 'tirets' | 'pointilles';
  /** Couleur CSS du trait et de sa pointe. */
  couleur?: string;
  /** Épaisseur du trait, en px, de 1 à 6. */
  epaisseur?: number;
}

/** Entrée d'annexe d'un item : description Markdown, icône, référence
 * vers un objet de l'hôte (message ou participant, info-bulle du
 * marqueur = nom), clés libres de l'hôte. */
export interface ExtendEntry {
  description?: string;
  icon?: string;
  reference?: ObjectReference;
  [hostKey: string]: unknown;
}

/** Entrée d'annexe du diagramme entier : références vers des objets
 * de l'hôte, clés libres de l'hôte. */
export interface DiagramExtend {
  references?: ObjectReference[];
  [hostKey: string]: unknown;
}

/** Annexe `.extend.yaml` : ce qui ne rentre pas dans le Mermaid. */
export interface SequenceExtend {
  version: 1;
  /** Entrée du diagramme entier (absente tant qu'elle est vide). */
  diagram?: DiagramExtend;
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

/** Clé d'un objet du diagramme : l'id de son Item (alias d'un
 * participant, id d'un message, d'une note ou d'un bloc), celle que
 * prennent select, update et apply. Même nom qu'aux autres composants
 * urban-* (depuis 2.0.0). */
export type ObjectKey = string;

/** Un résultat de search() : un objet du diagramme et son libellé —
 * mêmes champs qu'aux autres composants urban-* (depuis 2.0.0, à la
 * place de SearchMatch { slug, label }). */
export interface ObjectMatch {
  /** Clé de l'objet : l'id de son Item. */
  cle: ObjectKey;
  /** Nom dessiné : libellé (participant, message), texte (note),
   * libellés des branches séparés par « / » (bloc), `<br>` remplacé
   * par une espace ; la clé pour un objet sans nom (zone rect, bloc
   * sans libellé). */
  libelle: string;
}

/** Un objet proposé au délégué search (depuis 2.0.0). */
export interface SearchCandidate extends ObjectMatch {

  /** Verdict de la recherche du composant : son libellé contient le
   * texte. */
  trouve: boolean;

  /**
   * Données vivantes de l'objet : l'Item tel que getModel() le rend au
   * moment de l'appel — modifications de la session comprises,
   * enregistrées ou non — avec son `extend` (dont `reference`, l'objet
   * de l'hôte). Une copie : la modifier ne change pas le diagramme.
   * Une relation est un message : il porte `from` et `to` (ids de
   * participants).
   */
  objet: Item;
}

/**
 * Délégué `search` : l'hôte reprend la main sur la recherche d'objets
 * (filtrer sur ses propres données, objets reliés compris). Reçoit le
 * texte tel que passé à search et TOUS les objets du diagramme ; rend
 * les clés à garder, dans l'ordre voulu. Même signature qu'aux autres
 * composants urban-* (depuis 2.0.0).
 */
export type SearchDelegate = (
  texte: string,
  candidats: SearchCandidate[]
) => Promise<ObjectKey[]> | ObjectKey[];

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
  /** Entrée de l'annexe pour le diagramme entier (objet, peut être
   * vide). */
  extend: DiagramExtend;
}

/** Modification du diagramme entier (updateDiagram) : fusion clé à
 * clé dans l'entrée d'annexe du diagramme, `null` retire une clé. */
export interface DiagramPatch {
  extend: Record<string, unknown>;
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
  /** Recherche confiée à l'hôte (contrat : delegues.search). */
  search?: SearchDelegate;
}
