/**
 * Document de séquence : le CST issu de parse.ts, l'annexe, et tout
 * ce qui s'en déduit — réécriture sans perte, modèle du contrat,
 * modifications.
 *
 * Réécriture (contrat, formats.diagramme) : tant que rien n'a été
 * modifié, `write()` rend exactement le texte d'origine — les
 * identifiants générés restent en mémoire. À la première
 * modification, les identifiants de tous les éléments sont écrits
 * dans le Mermaid ; seules les lignes touchées changent, le reste
 * est rendu tel quel.
 */

import { encodeText } from './text.ts';
import type {
  ArrowKind,
  Autonumber,
  Block,
  DiagramExtend,
  ExtendEntry,
  Item,
  Message,
  Note,
  Participant,
  SequenceExtend,
  SequenceModel,
  SequenceSource
} from '../contract/types.ts';
import { UrbanSequenceError } from '../errors.ts';
import { excerpt } from './excerpt.ts';
import { cloneExtend, mergeEntry } from './extend.ts';
import { generateId, ID_COMMENT_RE } from './ids.ts';
import type {
  ArrowToken,
  AutonumberNode,
  BlockNode,
  CstNode,
  IdTag,
  MessageNode,
  NoteNode,
  ParticipantNode,
  ParseSuccess,
  RawNode
} from './parse.ts';
import { parseSequence } from './parse.ts';

const ARROW_KIND: Record<ArrowToken, ArrowKind> = {
  '->': 'solid',
  '-->': 'dotted',
  '->>': 'solid-arrow',
  '-->>': 'dotted-arrow',
  '-x': 'solid-cross',
  '--x': 'dotted-cross',
  '-)': 'solid-async',
  '--)': 'dotted-async'
};

/** Position d'un nœud dans le CST (conteneur + parent de bloc). */
interface CstLocation {
  container: CstNode[];
  index: number;
  parent: { block: BlockNode; branchIndex: number } | null;
}

export interface OrphanWarning {
  code: 'ORPHAN_ITEM';
  id: string;
  message: string;
}

/* Modèle de RENDU (interne, pour src/render) : l'ordre du document
 * avec les blocs imbriqués, plus ce qui n'est pas dans le modèle du
 * contrat — le titre et les lignes inconnues, à dessiner comme
 * repères discrets. */

export interface RenderRowMessage {
  kind: 'message';
  item: Message;
  /** Raccourci d'activation après la flèche (`+` active la cible, `-`
   * désactive l'émetteur), tel qu'écrit. */
  activation: string;
}
/** Ligne `activate X` / `deactivate X` (barres d'activation). */
export interface RenderRowActivation {
  kind: 'activation';
  action: 'activate' | 'deactivate';
  participant: string;
  /** Ligne du texte (identité interne, pour la retirer). */
  ref: object;
}
export interface RenderRowNote { kind: 'note'; item: Note; }
export interface RenderRowBlock {
  kind: 'block';
  item: Block;
  branches: Array<{
    keyword: string;
    label: string;
    rows: RenderRow[];
  }>;
}
export interface RenderRowUnknown { kind: 'unknown'; text: string; }
export type RenderRow =
  | RenderRowMessage
  | RenderRowActivation
  | RenderRowNote
  | RenderRowBlock
  | RenderRowUnknown;

export interface RenderModel {
  title: string | null;
  autonumber: false | true | { start: number; step: number };
  participants: Participant[];
  rows: RenderRow[];
  /** Forme des participants déclarés avec un type Mermaid 11
   * (`participant A@{ "type" : "database" }`), par id : dessinée par
   * le rendu, écrite par l'export PlantUML. Absente : aucune. */
  shapes?: ReadonlyMap<string, ParticipantShape>;
}

/** Champs modifiables par update(id, patch) — contrat : « modifie un
 * item (champs du modèle et/ou extend) ». */
/** Ligne d'activation explicite. */
const ACTIVATION_RE = /^(activate|deactivate)\s+(\S+)$/;

/** Ce qui ouvre ou ferme une barre d'activation : une ligne
 * `activate` / `deactivate`, ou le raccourci `+` / `-` d'un message. */
export type ActivationEnd =
  | { kind: 'line'; ref: object }
  | { kind: 'message'; id: string; sign: '+' | '-' };

/** Types de participants de Mermaid 11 (`participant A@{ "type" : … }`),
 * cible de l'export avec types (exportMermaid({ withTypes })). */
export const MERMAID_PARTICIPANT_TYPES: ReadonlySet<string> = new Set([
  'boundary', 'control', 'entity', 'database', 'collections', 'queue'
]);

/** Un type de participant Mermaid 11 (forme dessinée). */
export type ParticipantShape =
  | 'boundary' | 'control' | 'entity' | 'database' | 'collections'
  | 'queue';

/** Forme portée par la configuration d'une déclaration `participant`
 * (`@{ "type" : "database" }`, guillemets facultatifs) ; null si
 * aucune, ou si le type n'est pas l'un des six de Mermaid 11. */
export function shapeOfConfig(config: string | undefined): ParticipantShape | null {
  if (config === undefined) {
    return null;
  }
  const match = config.match(/(?:^@\{|,)\s*"?type"?\s*:\s*"?([A-Za-z]+)"?/);
  const type = match === null ? '' : match[1].toLowerCase();
  return MERMAID_PARTICIPANT_TYPES.has(type) ? type as ParticipantShape : null;
}

/** Position d'insertion hors contrat (geste de tracé d'un message) :
 * avant un élément, ou à la fin d'une branche de bloc (branche vide). */
export interface InsertPlace {
  before?: string;
  into?: { block: string; branch: number };
}

export interface UpdatePatch {
  /** message, participant déclaré, ou libellé de la 1re branche. */
  label?: string;
  /** note. */
  text?: string;
  /** message : id de participant. Un id inconnu crée un participant
   * implicite à la réécriture (sémantique Mermaid) — la fenêtre
   * intégrée, elle, ne propose que les participants existants. */
  from?: string;
  to?: string;
  arrow?: ArrowKind;
  /** note. */
  position?: 'left' | 'right' | 'over';
  participants?: string[];
  /** participant : « participant » | « actor » ; bloc : alt, opt,
   * loop, par, critical, break, rect. */
  type?: string;
  /** bloc : libellés par branche, positionnels. */
  branches?: Array<{ label?: string } | null | undefined>;
  /** fusion clé à clé dans l'entrée d'annexe ; null retire la clé. */
  extend?: Record<string, unknown>;
}

const ARROW_TOKEN = Object.fromEntries(
  Object.entries(ARROW_KIND).map(([ token, kind ]) => [ kind, token ])
) as Record<ArrowKind, ArrowToken>;

const BLOCK_TYPES =
  new Set([ 'alt', 'opt', 'loop', 'par', 'critical', 'break', 'rect' ]);

/** Mot-clé des branches 2..n par type de bloc (sinon : une seule). */
const BRANCH_KEYWORD: Record<string, 'else' | 'and' | 'option'> = {
  alt: 'else',
  par: 'and',
  critical: 'option'
};

export class SequenceDocument {
  #nodes: CstNode[];
  #trailingNewline: boolean;
  #autonumber: ParseSuccess['autonumber'];
  #extend: SequenceExtend;
  #modified = false;
  /** messages / notes / blocs par id, participants déclarés par alias. */
  #index = new Map<string, CstNode>();

  constructor(parsed: ParseSuccess, extend: SequenceExtend) {
    this.#nodes = parsed.nodes;
    this.#trailingNewline = parsed.trailingNewline;
    this.#autonumber = parsed.autonumber;
    this.#extend = cloneExtend(extend);
    this.#walk(this.#nodes, (node) => {
      if (node.kind === 'participant') {
        if (!this.#index.has(node.alias)) {
          this.#index.set(node.alias, node);
        }
      } else if (node.kind === 'message' || node.kind === 'note'
        || node.kind === 'block') {
        this.#index.set(node.idTag.id, node);
      }
    });
  }

  get modified(): boolean {
    return this.#modified;
  }

  // -------------------------------------------------------------- CST

  #walk(nodes: CstNode[], visit: (node: CstNode) => void): void {
    for (const node of nodes) {
      visit(node);
      if (node.kind === 'block') {
        for (const branch of node.branches) {
          this.#walk(branch.children, visit);
        }
      }
    }
  }

  /** Tous les identifiants adressables : items + participants,
   * déclarés ou implicites (apparus dans un message ou une note). */
  #modelIds(): Set<string> {
    const ids = new Set<string>(this.#index.keys());
    this.#walk(this.#nodes, (node) => {
      if (node.kind === 'message') {
        ids.add(node.from);
        ids.add(node.to);
      } else if (node.kind === 'note') {
        for (const participant of node.participants) {
          ids.add(participant);
        }
      }
    });
    return ids;
  }

  // ------------------------------------------------------- réécriture

  write(): string {
    const out: string[] = [];
    this.#emitNodes(this.#nodes, out);
    return out.join('\n') + (this.#trailingNewline ? '\n' : '');
  }

  /** Marque le document modifié : les identifiants générés seront
   * écrits à la prochaine réécriture (import : « les identifiants
   * manquants sont écrits tout de suite »). */
  touch(): void {
    this.#modified = true;
  }

  /** Mermaid à exporter, lisible par Mermaid 11 (version annoncée),
   * avec ou sans les commentaires « %% @id » (contrat : exportMermaid
   * — withIds=false pour coller le diagramme dans un outil tiers) : un
   * libellé contenant « ; » est réécrit (`#59;`) ; `types` (alias →
   * type Mermaid 11) écrit `@{ "type" : … }` sur ces participants
   * (déclarés au besoin). Le document courant n'est pas modifié. */
  exportMermaid(withIds = true,
    options: { types?: ReadonlyMap<string, string> } = {}): string {
    return this.exportMermaidReport(withIds, options).text;
  }

  /** Comme exportMermaid ; `stripConfig` retire la configuration
   * Mermaid 11 des participants (`participant A@{ … }`, inconnue de
   * Mermaid 10 — le participant reste, en boîte ordinaire) et rend
   * les participants concernés (export standard, version 10). */
  exportMermaidReport(withIds = true,
    options: {
      types?: ReadonlyMap<string, string>;
      stripConfig?: boolean;
    } = {}): { text: string; removedConfigs: string[] } {
    let text = this.write();
    const removedConfigs: string[] = [];
    const parsed = parseSequence(text);
    if (parsed.ok) {
      const copy = new SequenceDocument(parsed, this.getExtend());
      if (copy.#prepareForMermaid(options.types ?? new Map(),
        options.stripConfig === true ? removedConfigs : null)) {
        text = copy.write();
      }
    }
    if (!withIds) {
      text = text.split('\n')
        .filter((line) => !ID_COMMENT_RE.test(line))
        .join('\n');
    }
    return { text, removedConfigs };
  }

  /** Marque à réécrire ce que Mermaid 11 refuserait (« ; » dans un
   * texte) et pose les types de participants ; rend true si quelque
   * chose change. */
  #prepareForMermaid(types: ReadonlyMap<string, string>,
    stripConfig: string[] | null): boolean {
    let changed = false;
    this.#walk(this.#nodes, (node) => {
      if ((node.kind === 'message' || node.kind === 'participant')
        && node.label.includes(';')) {
        node.dirty = true;
        changed = true;
      } else if (node.kind === 'note' && node.text.includes(';')) {
        node.dirty = true;
        changed = true;
      } else if (node.kind === 'block') {
        for (const branch of node.branches) {
          if (branch.label.includes(';')) {
            branch.dirty = true;
            changed = true;
          }
        }
      }
    });
    for (const [ id, type ] of types) {
      if (!this.getModel().participants.some((p) => p.id === id)) {
        continue;
      }
      this.declareParticipant(id);
      const node = this.#index.get(id);
      if (node !== undefined && node.kind === 'participant') {
        node.config = `@{ "type" : "${ type }" }`;
        node.dirty = true;
        changed = true;
      }
    }
    if (stripConfig !== null) {
      this.#walk(this.#nodes, (node) => {
        if (node.kind === 'participant' && node.config !== undefined) {
          delete node.config;
          node.dirty = true;
          changed = true;
          stripConfig.push(node.alias);
        }
      });
    }
    if (changed) {
      this.#modified = true;
    }
    return changed;
  }

  #emitIdTag(idTag: IdTag, indent: string, out: string[]): void {
    if (!this.#modified) {
      if (idTag.raw !== null) {
        out.push(idTag.raw);
      }
      return;
    }
    if (idTag.raw !== null && !idTag.regenerated) {
      out.push(idTag.raw);
      return;
    }
    out.push(`${ indent }%% @${ idTag.id }`);
  }

  #emitNodes(nodes: CstNode[], out: string[]): void {
    for (const node of nodes) {
      switch (node.kind) {
        case 'raw':
        case 'autonumber':
          out.push(node.raw);
          break;
        case 'participant':
          out.push(node.dirty
            ? `${ node.indent }${ node.keyword } ${ node.alias }`
              + `${ node.config ?? '' }`
              + (node.label === node.alias
                ? '' : ` as ${ encodeText(node.label) }`)
            : node.raw);
          break;
        case 'message':
          this.#emitIdTag(node.idTag, node.indent, out);
          out.push(node.full === true
            ? `${ node.indent }${ node.from }${ node.arrow }`
              + `${ node.activation }${ node.to }: ${ encodeText(node.label) }`
            : node.dirty
              ? `${ node.leftRaw }: ${ encodeText(node.label) }`
              : node.raw);
          break;
        case 'note': {
          this.#emitIdTag(node.idTag, node.indent, out);
          const position = node.position === 'over'
            ? 'over'
            : `${ node.position } of`;
          out.push(node.full === true
            ? `${ node.indent }Note ${ position } `
              + `${ node.participants.join(',') }: ${ encodeText(node.text) }`
            : node.dirty
              ? `${ node.leftRaw }: ${ encodeText(node.text) }`
              : node.raw);
          break;
        }
        case 'block': {
          this.#emitIdTag(node.idTag, node.branches[0].indent, out);
          for (const branch of node.branches) {
            out.push(branch.dirty
              ? `${ branch.indent }${ branch.keyword }`
                + (branch.label === '' ? '' : ` ${ encodeText(branch.label) }`)
              : branch.headerRaw);
            this.#emitNodes(branch.children, out);
          }
          out.push(node.endRaw);
          break;
        }
      }
    }
  }

  // ------------------------------------------------------------ modèle

  #extendOf(id: string): ExtendEntry {
    return this.#extend.items[id] ?? {};
  }

  /** Entrée d'annexe du diagramme entier (copie ; vide si absente). */
  #diagramExtend(): DiagramExtend {
    return this.#extend.diagram === undefined
      ? {}
      : JSON.parse(JSON.stringify(this.#extend.diagram)) as DiagramExtend;
  }

  /**
   * Modifie l'entrée d'annexe du diagramme entier (contrat :
   * updateDiagram) : fusion clé à clé, `null` retire une clé ; une
   * entrée sans clé disparaît de l'annexe. Le Mermaid ne change pas.
   */
  updateDiagram(patch: Record<string, unknown>): void {
    const merged = mergeEntry<DiagramExtend>(this.#extend.diagram, patch);
    if (Object.keys(merged).length === 0) {
      delete this.#extend.diagram;
    } else {
      this.#extend.diagram = merged;
    }
  }

  getModel(): SequenceModel {
    const participants: Participant[] = [];
    const declared = new Set<string>();
    const addParticipant = (
      alias: string,
      type: 'participant' | 'actor',
      label: string
    ) => {
      if (!declared.has(alias)) {
        declared.add(alias);
        participants.push({
          kind: 'participant',
          id: alias,
          type,
          label,
          extend: this.#extendOf(alias)
        });
      }
    };

    // déclarés d'abord (dans l'ordre), puis implicites à la première
    // apparition
    this.#walk(this.#nodes, (node) => {
      if (node.kind === 'participant') {
        addParticipant(
          node.alias,
          node.keyword === 'actor' ? 'actor' : 'participant',
          node.label
        );
      }
    });
    this.#walk(this.#nodes, (node) => {
      if (node.kind === 'message') {
        addParticipant(node.from, 'participant', node.from);
        addParticipant(node.to, 'participant', node.to);
      } else if (node.kind === 'note') {
        for (const participant of node.participants) {
          addParticipant(participant, 'participant', participant);
        }
      }
    });

    const items: Item[] = [];
    let counter = this.#autonumber === false || this.#autonumber === true
      ? 1
      : this.#autonumber.start;
    const step = this.#autonumber === false || this.#autonumber === true
      ? 1
      : this.#autonumber.step;

    const itemOf = (node: MessageNode | NoteNode | BlockNode): Item => {
      if (node.kind === 'message') {
        const number = this.#autonumber === false ? null : counter;
        if (this.#autonumber !== false) {
          counter += step;
        }
        return {
          kind: 'message',
          id: node.idTag.id,
          from: node.from,
          to: node.to,
          arrow: ARROW_KIND[node.arrow],
          label: node.label,
          number,
          extend: this.#extendOf(node.idTag.id)
        };
      }
      if (node.kind === 'note') {
        return {
          kind: 'note',
          id: node.idTag.id,
          position: node.position,
          participants: [ ...node.participants ],
          text: node.text,
          extend: this.#extendOf(node.idTag.id)
        };
      }
      const block: Block = {
        kind: 'block',
        id: node.idTag.id,
        type: node.type,
        branches: node.branches.map((branch) => ({
          label: branch.label,
          children: branch.children
            .filter((child): child is MessageNode | NoteNode | BlockNode =>
              child.kind === 'message' || child.kind === 'note'
                || child.kind === 'block')
            .map((child) => child.idTag.id)
        })),
        extend: this.#extendOf(node.idTag.id)
      };
      return block;
    };

    this.#walk(this.#nodes, (node) => {
      if (node.kind === 'message' || node.kind === 'note'
        || node.kind === 'block') {
        items.push(itemOf(node));
      }
    });

    return {
      autonumber: this.#autonumber,
      participants,
      items,
      extend: this.#diagramExtend()
    };
  }

  /** Modèle de rendu (interne) : ordre du document, blocs imbriqués,
   * titre et lignes inconnues comprises. */
  getRenderModel(): RenderModel {
    const model = this.getModel();
    const itemById = new Map(model.items.map((item) => [ item.id, item ]));
    let title: string | null = null;

    const toRows = (nodes: CstNode[]): RenderRow[] => {
      const rows: RenderRow[] = [];
      for (const node of nodes) {
        switch (node.kind) {
          case 'raw': {
            const trimmed = node.raw.trim();
            if (trimmed === '' || trimmed.startsWith('%%')
              || trimmed === 'sequenceDiagram'
              || trimmed === 'end') { // fin d'un « box »
              break;
            }
            const titleMatch = trimmed.match(/^title\s+(.+)$/);
            if (titleMatch !== null && title === null) {
              title = titleMatch[1];
              break;
            }
            const activation = trimmed.match(ACTIVATION_RE);
            if (activation !== null) {
              rows.push({
                kind: 'activation',
                action: activation[1] as 'activate' | 'deactivate',
                participant: activation[2],
                ref: node
              });
              break;
            }
            rows.push({ kind: 'unknown', text: trimmed });
            break;
          }
          case 'autonumber':
          case 'participant':
            break;
          case 'message':
            rows.push({
              kind: 'message',
              item: itemById.get(node.idTag.id) as Message,
              activation: node.activation
            });
            break;
          case 'note':
            rows.push({
              kind: 'note',
              item: itemById.get(node.idTag.id) as Note
            });
            break;
          case 'block':
            rows.push({
              kind: 'block',
              item: itemById.get(node.idTag.id) as Block,
              branches: node.branches.map((branch) => ({
                keyword: branch.keyword,
                label: branch.label,
                rows: toRows(branch.children)
              }))
            });
            break;
        }
      }
      return rows;
    };

    const rows = toRows(this.#nodes);
    // forme : celle de la déclaration `participant` (un acteur garde
    // son bonhomme) — la première déclaration d'un alias compte
    const shapes = new Map<string, ParticipantShape>();
    const seen = new Set<string>();
    this.#walk(this.#nodes, (node) => {
      if (node.kind === 'participant' && !seen.has(node.alias)) {
        seen.add(node.alias);
        const shape = node.keyword === 'participant'
          ? shapeOfConfig(node.config) : null;
        if (shape !== null) {
          shapes.set(node.alias, shape);
        }
      }
    });
    return {
      title,
      autonumber: this.#autonumber,
      participants: model.participants,
      rows,
      ...(shapes.size > 0 ? { shapes } : {})
    };
  }

  // ------------------------------------------------------------ annexe

  getExtend(): SequenceExtend {
    return cloneExtend(this.#extend);
  }

  getSource(): SequenceSource {
    return { mermaid: this.write(), extend: this.getExtend() };
  }

  /** true si l'alias correspond à une déclaration participant/actor
   * (un participant implicite n'a pas de ligne à réécrire). */
  isDeclaredParticipant(id: string): boolean {
    return this.#index.get(id)?.kind === 'participant';
  }

  /** Entrées d'annexe sans item correspondant (contrat : conservées
   * et signalées, avertissement ORPHAN_ITEM). */
  orphans(): OrphanWarning[] {
    const ids = this.#modelIds();
    return Object.keys(this.#extend.items)
      .filter((id) => !ids.has(id))
      .map((id) => ({
        code: 'ORPHAN_ITEM' as const,
        id,
        message: 'entrée d\'annexe sans item correspondant : '
          + `« ${ excerpt(id) } »`
      }));
  }

  // ------------------------------------------------------ modification

  update(id: string, patch: UpdatePatch): void {
    if (!this.#modelIds().has(id)) {
      throw new UrbanSequenceError(
        'UNKNOWN_ID',
        `identifiant inconnu : « ${ id } »`,
        { id }
      );
    }
    const node = this.#index.get(id);
    let changed = false;

    const expect = (condition: boolean, message: string) => {
      if (!condition) {
        throw new TypeError(message);
      }
    };

    for (const key of Object.keys(patch) as Array<keyof UpdatePatch>) {
      switch (key) {
        case 'label':
          if (node !== undefined && node.kind === 'block') {
            node.branches[0].label = patch.label as string;
            node.branches[0].dirty = true;
          } else {
            expect(node !== undefined && (node.kind === 'message'
              || node.kind === 'participant'),
            '« label » se modifie sur un message, un bloc ou un '
              + 'participant déclaré');
            (node as MessageNode).label = patch.label as string;
            (node as MessageNode).dirty = true;
          }
          changed = true;
          break;
        case 'text':
          expect(node !== undefined && node.kind === 'note',
            '« text » ne se modifie que sur une note');
          (node as NoteNode).text = patch.text as string;
          (node as NoteNode).dirty = true;
          changed = true;
          break;
        case 'from':
        case 'to': {
          expect(node !== undefined && node.kind === 'message',
            `« ${ key } » ne se modifie que sur un message`);
          const message = node as MessageNode;
          message[key] = patch[key] as string;
          message.dirty = true;
          message.full = true;
          changed = true;
          break;
        }
        case 'arrow': {
          expect(node !== undefined && node.kind === 'message',
            '« arrow » ne se modifie que sur un message');
          const token = ARROW_TOKEN[patch.arrow as ArrowKind];
          expect(token !== undefined,
            `type de flèche inconnu : « ${ String(patch.arrow) } »`);
          const message = node as MessageNode;
          message.arrow = token;
          message.dirty = true;
          message.full = true;
          changed = true;
          break;
        }
        case 'position': {
          expect(node !== undefined && node.kind === 'note',
            '« position » ne se modifie que sur une note');
          expect(patch.position === 'left' || patch.position === 'right'
            || patch.position === 'over',
          `position inconnue : « ${ String(patch.position) } »`);
          const note = node as NoteNode;
          note.position = patch.position as 'left' | 'right' | 'over';
          note.dirty = true;
          note.full = true;
          changed = true;
          break;
        }
        case 'participants': {
          expect(node !== undefined && node.kind === 'note',
            '« participants » ne se modifie que sur une note');
          const list = patch.participants as string[];
          expect(Array.isArray(list) && list.length > 0
            && list.every((entry) => typeof entry === 'string'
              && entry.trim() !== ''),
          'participants : liste non vide d\'identifiants attendue');
          const note = node as NoteNode;
          note.participants = list.map((entry) => entry.trim());
          note.dirty = true;
          note.full = true;
          changed = true;
          break;
        }
        case 'type': {
          if (node !== undefined && node.kind === 'participant') {
            expect(patch.type === 'participant' || patch.type === 'actor',
              `type de participant inconnu : « ${ String(patch.type) } »`);
            node.keyword = patch.type as 'participant' | 'actor';
            node.dirty = true;
          } else if (node !== undefined && node.kind === 'block') {
            const newType = patch.type as string;
            expect(BLOCK_TYPES.has(newType),
              `type de bloc inconnu : « ${ String(patch.type) } »`);
            expect(node.branches.length === 1
              || BRANCH_KEYWORD[newType] !== undefined,
            `un bloc « ${ newType } » n'a qu'une branche`);
            node.type = newType as BlockNode['type'];
            node.branches.forEach((branch, index) => {
              branch.keyword = index === 0
                ? node.type
                : BRANCH_KEYWORD[newType];
              branch.dirty = true;
            });
          } else {
            throw new TypeError(
              '« type » se modifie sur un participant déclaré ou un bloc');
          }
          changed = true;
          break;
        }
        case 'branches': {
          expect(node !== undefined && node.kind === 'block',
            '« branches » ne se modifie que sur un bloc');
          const block = node as BlockNode;
          (patch.branches ?? []).forEach((entry, index) => {
            if (entry && typeof entry.label === 'string'
              && block.branches[index] !== undefined) {
              block.branches[index].label = entry.label;
              block.branches[index].dirty = true;
              changed = true;
            }
          });
          break;
        }
        case 'extend': {
          // fusion clé à clé ; null retire la clé, une entrée sans
          // clé disparaît de l'annexe
          const merged = mergeEntry<ExtendEntry>(this.#extend.items[id],
            patch.extend as Record<string, unknown>);
          if (Object.keys(merged).length === 0) {
            delete this.#extend.items[id];
          } else {
            this.#extend.items[id] = merged;
          }
          changed = true;
          break;
        }
        default:
          throw new TypeError(
            `champ non pris en charge : « ${ String(key) } »`);
      }
    }

    if (changed) {
      this.#modified = true;
    }
  }

  /** Active, règle ou retire la numérotation automatique (contrat :
   * setAutonumber) — écrit « autonumber [start [step]] » dans le
   * Mermaid ; l'activer puis la retirer rend le texte de départ. */
  setAutonumber(value: Autonumber): void {
    if (typeof value === 'object' && value !== null) {
      if (!Number.isInteger(value.start)
        || !Number.isInteger(value.step) || value.step < 1) {
        throw new TypeError(
          'setAutonumber : start entier et step entier ≥ 1 attendus');
      }
    } else if (value !== true && value !== false) {
      throw new TypeError(
        'setAutonumber : false, true ou { start, step }');
    }
    const indices: number[] = [];
    this.#nodes.forEach((node, index) => {
      if (node.kind === 'autonumber') {
        indices.push(index);
      }
    });
    if (value === false) {
      for (const index of indices.reverse()) {
        this.#nodes.splice(index, 1);
      }
    } else {
      const indent = this.#bodyIndent();
      const raw = value === true
        ? `${ indent }autonumber`
        : value.step === 1
          ? `${ indent }autonumber ${ value.start }`
          : `${ indent }autonumber ${ value.start } ${ value.step }`;
      const nodeValue = value === true
        ? true as const
        : { start: value.start, step: value.step };
      if (indices.length > 0) {
        const node = this.#nodes[indices[0]] as AutonumberNode;
        node.raw = raw;
        node.value = nodeValue;
        for (const index of indices.slice(1).reverse()) {
          this.#nodes.splice(index, 1);
        }
      } else {
        let headerIndex = 0;
        for (let i = 0; i < this.#nodes.length; i++) {
          const node = this.#nodes[i];
          if (node.kind === 'raw'
            && /^\s*sequenceDiagram\s*$/.test(node.raw)) {
            headerIndex = i;
            break;
          }
        }
        this.#nodes.splice(headerIndex + 1, 0,
          { kind: 'autonumber', raw, value: nodeValue });
      }
    }
    this.#autonumber = value === false
      ? false
      : (value === true
        ? true
        : { start: value.start, step: value.step });
    this.#modified = true;
  }

  // ----------------------------------------------------- déplacement

  /** Un nœud compte dans l'ordre de parcours s'il est modélisé. */
  static #isMovable(node: CstNode): node is
  MessageNode | NoteNode | BlockNode {
    return node.kind === 'message' || node.kind === 'note'
      || node.kind === 'block';
  }

  /** Localise le conteneur CST d'un item et sa position. */
  #locate(id: string): CstLocation | null {
    const search = (
      nodes: CstNode[],
      parent: { block: BlockNode; branchIndex: number } | null
    ): CstLocation | null => {
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (SequenceDocument.#isMovable(node)
          && node.idTag.id === id) {
          return { container: nodes, index: i, parent };
        }
        if (node.kind === 'block') {
          for (let b = 0; b < node.branches.length; b++) {
            const found = search(node.branches[b].children,
              { block: node, branchIndex: b });
            if (found !== null) {
              return found;
            }
          }
        }
      }
      return null;
    };
    return search(this.#nodes, null);
  }

  /**
   * Décrit le déplacement d'un cran (sans l'exécuter) :
   * - échange avec le voisin modélisé du même conteneur ;
   * - voisin bloc : on y ENTRE (fin de la dernière branche en
   *   montant, début de la première en descendant) ;
   * - début/fin de branche : passage à la branche voisine, ou
   *   SORTIE du bloc (juste au-dessus / au-dessous) ;
   * - bord du diagramme : null (INVALID_MOVE).
   */
  planMove(id: string, direction: -1 | 1): {
    kind: 'swap' | 'enter' | 'branch' | 'exit';
    refId: string;
    branchIndex?: number;
  } | null {
    const location = this.#locate(id);
    if (location === null) {
      return null;
    }
    const { container, index, parent } = location;
    for (let j = index + direction;
      j >= 0 && j < container.length; j += direction) {
      const sibling = container[j];
      if (!SequenceDocument.#isMovable(sibling)) {
        continue;
      }
      if (sibling.kind === 'block') {
        const branchIndex = direction === -1
          ? sibling.branches.length - 1
          : 0;
        return { kind: 'enter', refId: sibling.idTag.id, branchIndex };
      }
      return { kind: 'swap', refId: sibling.idTag.id };
    }
    if (parent === null) {
      return null;
    }
    const target = parent.branchIndex + direction;
    if (target >= 0 && target < parent.block.branches.length) {
      return {
        kind: 'branch',
        refId: parent.block.idTag.id,
        branchIndex: target
      };
    }
    return { kind: 'exit', refId: parent.block.idTag.id };
  }

  #move(id: string, direction: -1 | 1): void {
    const ids = this.#modelIds();
    if (!ids.has(id)) {
      throw new UrbanSequenceError(
        'UNKNOWN_ID', `identifiant inconnu : « ${ id } »`, { id });
    }
    const location = this.#locate(id);
    if (location === null) {
      // participant ou élément non déplaçable
      throw new UrbanSequenceError(
        'INVALID_MOVE',
        `« ${ id } » ne se déplace pas (participant ?)`,
        { id });
    }
    const plan = this.planMove(id, direction);
    if (plan === null) {
      throw new UrbanSequenceError(
        'INVALID_MOVE',
        direction === -1
          ? 'déjà premier élément'
          : 'déjà dernier élément',
        { id });
    }
    const node = location.container[location.index] as
      MessageNode | NoteNode | BlockNode;

    if (plan.kind === 'swap') {
      const other = this.#locate(plan.refId) as CstLocation;
      location.container[location.index] =
        other.container[other.index];
      other.container[other.index] = node;
    } else if (plan.kind === 'enter') {
      const block = this.#index.get(plan.refId) as BlockNode;
      const branch = block.branches[plan.branchIndex as number];
      // l'élément prend le niveau de ses nouveaux voisins (à défaut :
      // un niveau sous l'en-tête de la branche)
      const movable = branch.children.filter(SequenceDocument.#isMovable);
      const neighbour = direction === -1 ? movable.at(-1) : movable[0];
      this.#reindent([ node ], neighbour === undefined
        ? branch.indent + this.#indentUnit()
        : this.#indentOf(neighbour));
      location.container.splice(location.index, 1);
      if (direction === -1) {
        branch.children.push(node);
      } else {
        branch.children.unshift(node);
      }
    } else if (plan.kind === 'branch') {
      const block = this.#index.get(plan.refId) as BlockNode;
      location.container.splice(location.index, 1);
      const branch = block.branches[plan.branchIndex as number];
      if (direction === -1) {
        branch.children.push(node);
      } else {
        branch.children.unshift(node);
      }
    } else {
      // sortie du bloc parent : juste au-dessus ou au-dessous, au
      // niveau de son en-tête
      const blockLocation = this.#locate(plan.refId) as CstLocation;
      this.#reindent([ node ], this.#indentOf(
        blockLocation.container[blockLocation.index] as BlockNode));
      location.container.splice(location.index, 1);
      blockLocation.container.splice(
        blockLocation.index + (direction === -1 ? 0 : 1), 0, node);
    }
    this.#modified = true;
  }

  /** Monte l'élément d'un cran (contrat : moveUp). */
  moveUp(id: string): void {
    this.#move(id, -1);
  }

  /** Descend l'élément d'un cran (contrat : moveDown). */
  moveDown(id: string): void {
    this.#move(id, 1);
  }

  // ----------------------------------------------------- encadrement

  /** Le segment contigu (même conteneur) couvert par `ids`, ou null
   * si la sélection n'est pas encadrable telle quelle. */
  #wrapSpan(ids: string[]): {
    container: CstNode[];
    start: number;
    end: number;
  } | null {
    if (ids.length === 0) {
      return null;
    }
    const locations = ids.map((id) => this.#locate(id));
    if (locations.some((location) => location === null)) {
      return null;
    }
    const container = (locations[0] as CstLocation).container;
    if (locations.some((location) =>
      (location as CstLocation).container !== container)) {
      return null; // niveaux ou conteneurs différents
    }
    const indices = locations
      .map((location) => (location as CstLocation).index);
    const start = Math.min(...indices);
    const end = Math.max(...indices);
    // tous les éléments modélisés du segment doivent être sélectionnés
    const wanted = new Set(ids);
    for (let i = start; i <= end; i++) {
      const node = container[i];
      if (SequenceDocument.#isMovable(node)
        && !wanted.has(node.idTag.id)) {
        return null;
      }
    }
    return { container, start, end };
  }

  /** true si `wrap(ids, …)` serait accepté (pour griser la commande). */
  canWrap(ids: string[]): boolean {
    return this.#wrapSpan(ids) !== null;
  }

  /** Encadre une sélection continue dans un bloc (contrat : wrap). */
  wrap(ids: string[], type: string, label = ''): BlockNode {
    if (!BLOCK_TYPES.has(type)) {
      throw new TypeError(`type de bloc inconnu : « ${ type } »`);
    }
    const span = this.#wrapSpan(ids);
    if (span === null) {
      throw new UrbanSequenceError(
        'SELECTION_NOT_CONTIGUOUS',
        'la sélection doit être continue et de même niveau');
    }
    const unit = this.#indentUnit();
    const children = span.container
      .splice(span.start, span.end - span.start + 1);
    const first = children.find(SequenceDocument.#isMovable) as
      MessageNode | NoteNode | BlockNode;
    const indent = this.#indentOf(first);
    // le contenu encadré descend d'un niveau sous l'en-tête
    this.#reindent(children, indent + unit);
    const seen = this.#modelIds();
    const id = generateId('block', seen,
      `wrap:${ type }:${ ids.join(',') }`);
    const block: BlockNode = {
      kind: 'block',
      idTag: { raw: null, id, regenerated: false },
      type: type as BlockNode['type'],
      branches: [ {
        keyword: type as BlockNode['type'],
        headerRaw: `${ indent }${ type }`
          + (label === '' ? '' : ` ${ encodeText(label) }`),
        indent,
        label,
        dirty: false,
        children
      } ],
      endRaw: `${ indent }end`
    };
    span.container.splice(span.start, 0, block);
    this.#index.set(id, block);
    this.#modified = true;
    return block;
  }

  /** Retire le cadre, garde le contenu de toutes les branches dans
   * l'ordre (contrat : unwrap). */
  unwrap(blockId: string): void {
    const node = this.#index.get(blockId);
    if (node === undefined || node.kind !== 'block') {
      throw new UrbanSequenceError(
        'UNKNOWN_ID', `bloc inconnu : « ${ blockId } »`, { id: blockId });
    }
    const location = this.#locate(blockId) as CstLocation;
    // le contenu remonte d'un niveau : au niveau de l'en-tête retiré
    for (const branch of node.branches) {
      this.#reindent(branch.children, node.branches[0].indent);
    }
    const content = node.branches
      .flatMap((branch) => branch.children);
    location.container.splice(location.index, 1, ...content);
    this.#index.delete(blockId);
    this.#modified = true;
  }

  /** Ajoute un else / and / option (contrat : addBranch). */
  addBranch(blockId: string, label = ''): void {
    const node = this.#index.get(blockId);
    if (node === undefined || node.kind !== 'block') {
      throw new UrbanSequenceError(
        'UNKNOWN_ID', `bloc inconnu : « ${ blockId } »`, { id: blockId });
    }
    const keyword = BRANCH_KEYWORD[node.type];
    if (keyword === undefined) {
      throw new TypeError(
        `un bloc « ${ node.type } » n'a qu'une branche`);
    }
    const indent = node.branches[0].indent;
    node.branches.push({
      keyword,
      headerRaw: `${ indent }${ keyword }`
        + (label === '' ? '' : ` ${ encodeText(label) }`),
      indent,
      label,
      dirty: false,
      children: []
    });
    this.#modified = true;
  }

  /** Retire une branche (2..n) : son contenu remonte dans la branche
   * précédente. Hors contrat public — utilisé par la fenêtre. */
  removeBranch(blockId: string, branchIndex: number): void {
    const node = this.#index.get(blockId);
    if (node === undefined || node.kind !== 'block') {
      throw new UrbanSequenceError(
        'UNKNOWN_ID', `bloc inconnu : « ${ blockId } »`, { id: blockId });
    }
    if (branchIndex <= 0 || branchIndex >= node.branches.length) {
      throw new TypeError(
        'seule une branche else / and / option se retire');
    }
    const [ removed ] = node.branches.splice(branchIndex, 1);
    node.branches[branchIndex - 1].children.push(...removed.children);
    this.#modified = true;
  }

  // ------------------------------------------- insertion / suppression

  /** Alias Mermaid valable : un mot, sans espace ni < > : , ; « % ». */
  static #ALIAS_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

  /** Indentation par défaut d'une ligne insérée au niveau racine. */
  #bodyIndent(): string {
    let indent = '  ';
    this.#walk(this.#nodes, (node) => {
      if (node.kind === 'participant') {
        indent = node.indent;
      }
    });
    return indent;
  }

  /** Insère une déclaration de participant (contrat). `index` :
   * position parmi les participants déclarés (défaut : à la fin). */
  insertParticipant(options: {
    id: string;
    label?: string;
    type?: 'participant' | 'actor';
    index?: number;
  }): void {
    const alias = options.id;
    if (typeof alias !== 'string'
      || !SequenceDocument.#ALIAS_RE.test(alias)) {
      throw new TypeError(
        `identifiant de participant invalide : « ${ String(alias) } » `
        + '(un mot, sans espace ni caractère spécial)');
    }
    if (this.#modelIds().has(alias)) {
      throw new TypeError(
        `identifiant déjà pris : « ${ alias } »`);
    }
    const label = options.label ?? alias;
    const keyword = options.type === 'actor' ? 'actor' : 'participant';
    const indent = this.#bodyIndent();
    const node: ParticipantNode = {
      kind: 'participant',
      raw: `${ indent }${ keyword } ${ alias }`
        + (label === alias ? '' : ` as ${ encodeText(label) }`),
      indent,
      keyword,
      alias,
      label,
      hasAs: label !== alias,
      dirty: false
    };
    this.#placeDeclaration(node, options.index);
  }

  /** Range une déclaration : avant le (index)-ième participant
   * déclaré, sinon après la dernière déclaration (ou l'en-tête /
   * autonumber). */
  #placeDeclaration(node: ParticipantNode, index?: number): void {
    const declarations: number[] = [];
    let headerIndex = 0;
    for (let i = 0; i < this.#nodes.length; i++) {
      const existing = this.#nodes[i];
      if (existing.kind === 'participant') {
        declarations.push(i);
      } else if (existing.kind === 'autonumber'
        || (existing.kind === 'raw'
          && /^\s*sequenceDiagram\s*$/.test(existing.raw))) {
        headerIndex = i;
      }
    }
    let position: number;
    if (index !== undefined && index >= 0 && index < declarations.length) {
      position = declarations[index];
    } else if (declarations.length > 0) {
      position = declarations[declarations.length - 1] + 1;
    } else {
      position = headerIndex + 1;
    }
    this.#nodes.splice(position, 0, node);
    this.#index.set(node.alias, node);
    this.#modified = true;
  }

  /** Crée une barre d'activation de `participant` : `activate` après
   * le message `startId`, `deactivate` après le message `endId` (même
   * indentation que chacun). */
  addActivation(participant: string, startId: string, endId: string): void {
    this.#requireParticipant(participant);
    const insertAfter = (id: string, line: string) => {
      const location = this.#locate(id);
      if (location === null) {
        throw new UrbanSequenceError(
          'UNKNOWN_ID', `identifiant inconnu : « ${ id } »`, { id });
      }
      const node = location.container[location.index] as MessageNode;
      location.container.splice(location.index + 1, 0,
        { kind: 'raw', raw: `${ node.indent }${ line } ${ participant }` });
    };
    // la fin d'abord : l'insertion ne décale pas le début
    insertAfter(endId, 'deactivate');
    insertAfter(startId, 'activate');
    this.#modified = true;
  }

  /** Retire une barre d'activation : ses lignes `activate` /
   * `deactivate`, ou ses raccourcis `+` / `-` sur les messages. */
  removeActivation(start: ActivationEnd, end: ActivationEnd | null): void {
    for (const part of [ start, end ]) {
      if (part === null) {
        continue;
      }
      if (part.kind === 'line') {
        this.#removeRaw(part.ref);
      } else {
        const node = this.#index.get(part.id);
        if (node !== undefined && node.kind === 'message') {
          node.activation = node.activation.replace(part.sign, '');
          node.dirty = true;
          node.full = true;
        }
      }
    }
    this.#modified = true;
  }

  #removeRaw(ref: object): void {
    const remove = (nodes: CstNode[]): boolean => {
      const index = nodes.indexOf(ref as CstNode);
      if (index !== -1) {
        nodes.splice(index, 1);
        return true;
      }
      return nodes.some((node) => node.kind === 'block'
        && node.branches.some((branch) => remove(branch.children)));
    };
    remove(this.#nodes);
  }

  /** Déplace un participant à la position `index` (0 = tout à gauche)
   * de l'ordre des participants : réordonne les lignes de déclaration
   * ; les participants implicites concernés reçoivent leur
   * déclaration. Les messages, notes et blocs ne changent pas. Rend
   * false si rien ne change (même place). */
  moveParticipant(id: string, index: number): boolean {
    const order = this.getModel().participants
      .map((participant) => participant.id);
    const from = order.indexOf(id);
    if (from === -1) {
      throw new UrbanSequenceError(
        'UNKNOWN_ID', `participant inconnu : « ${ id } »`, { id });
    }
    const to = Math.max(0, Math.min(order.length - 1, Math.trunc(index)));
    if (to === from) {
      return false;
    }
    // tous les participants jusqu'à la position la plus à droite en
    // jeu doivent être déclarés pour que leur ordre soit écrit
    this.declareParticipant(order[Math.max(from, to)]);
    const final = order.filter((entry) => entry !== id);
    final.splice(to, 0, id);
    const node = this.#index.get(id) as ParticipantNode;
    const at = this.#nodes.indexOf(node);
    if (at === -1) {
      return false; // déclaration hors du niveau racine : non déplacée
    }
    this.#nodes.splice(at, 1);
    // avant le participant déclaré qui le suit dans l'ordre final,
    // sinon après la dernière déclaration
    const next = final.slice(to + 1)
      .map((alias) => this.#index.get(alias))
      .find((entry): entry is ParticipantNode =>
        entry !== undefined && entry.kind === 'participant');
    if (next !== undefined) {
      this.#nodes.splice(this.#nodes.indexOf(next), 0, node);
    } else {
      let last = -1;
      this.#nodes.forEach((entry, i) => {
        if (entry.kind === 'participant') {
          last = i;
        }
      });
      this.#nodes.splice(last + 1, 0, node);
    }
    this.#modified = true;
    return true;
  }

  /** Déclare un participant implicite (ligne `participant <id>`) sans
   * changer l'ordre des participants : déclarés d'abord, implicites
   * ensuite, donc les implicites qui le précèdent sont déclarés avec
   * lui, dans l'ordre. Sans effet s'il est déjà déclaré. */
  declareParticipant(id: string): void {
    if (this.isDeclaredParticipant(id)) {
      return;
    }
    const order = this.getModel().participants
      .map((participant) => participant.id);
    if (!order.includes(id)) {
      throw new UrbanSequenceError(
        'UNKNOWN_ID', `participant inconnu : « ${ id } »`, { id });
    }
    const indent = this.#bodyIndent();
    for (const alias of order) {
      if (!this.isDeclaredParticipant(alias)) {
        this.#placeDeclaration({
          kind: 'participant',
          raw: `${ indent }participant ${ alias }`,
          indent,
          keyword: 'participant',
          alias,
          label: alias,
          hasAs: false,
          dirty: false
        });
      }
      if (alias === id) {
        break;
      }
    }
  }

  /** Vérifie qu'un participant existe (déclaré ou implicite). */
  #requireParticipant(id: string): void {
    if (!this.#modelIds().has(id)
      || this.#index.get(id)?.kind === 'message'
      || this.#index.get(id)?.kind === 'note'
      || this.#index.get(id)?.kind === 'block') {
      throw new UrbanSequenceError(
        'UNKNOWN_ID', `participant inconnu : « ${ id } »`, { id });
    }
  }

  /** Point d'insertion : après l'élément `after` (contrat) ; sinon,
   * hors contrat (geste de tracé), avant l'élément `place.before` ou
   * en fin de la branche `place.into` ; sinon fin du diagramme (niveau
   * racine). `indent` : indentation imposée par le voisin, s'il y en
   * a un. */
  #insertionPoint(after?: string, place: InsertPlace = {})
    : { container: CstNode[]; at: number; indent?: string } {
    const unknown = (id: string) => new UrbanSequenceError(
      'UNKNOWN_ID', `identifiant inconnu : « ${ id } »`, { id });
    if (after !== undefined) {
      const location = this.#locate(after);
      if (location === null) {
        throw unknown(after);
      }
      return {
        container: location.container,
        at: location.index + 1
      };
    }
    if (place.before !== undefined) {
      const location = this.#locate(place.before);
      if (location === null) {
        throw unknown(place.before);
      }
      return {
        container: location.container,
        at: location.index,
        indent: this.#indentOf(location.container[location.index] as
          MessageNode | NoteNode | BlockNode)
      };
    }
    if (place.into !== undefined) {
      const location = this.#locate(place.into.block);
      const block = location?.container[location.index];
      const branch = block?.kind === 'block'
        ? block.branches[place.into.branch]
        : undefined;
      if (branch === undefined) {
        throw unknown(place.into.block);
      }
      return {
        container: branch.children,
        at: branch.children.length,
        indent: branch.indent + '  '
      };
    }
    return { container: this.#nodes, at: this.#nodes.length };
  }

  /** Insère un message (contrat) ; rend son identifiant. */
  insertMessage(options: {
    from: string;
    to: string;
    label?: string;
    arrow?: ArrowKind;
    after?: string;
  } & InsertPlace): string {
    this.#requireParticipant(options.from);
    this.#requireParticipant(options.to);
    const token = ARROW_TOKEN[options.arrow ?? 'solid-arrow'];
    if (token === undefined) {
      throw new TypeError(
        `type de flèche inconnu : « ${ String(options.arrow) } »`);
    }
    const point = this.#insertionPoint(options.after, options);
    const indent = point.indent ?? (point.container === this.#nodes
      ? this.#bodyIndent()
      : (point.at > 0 && point.container[point.at - 1] !== undefined
        && SequenceDocument.#isMovable(point.container[point.at - 1])
        ? this.#indentOf(point.container[point.at - 1] as
          MessageNode | NoteNode | BlockNode)
        : this.#bodyIndent() + '  '));
    const label = options.label ?? '';
    const id = generateId('message', this.#modelIds(),
      `insert:${ options.from }:${ options.to }:${ label }`);
    const leftRaw = `${ indent }${ options.from }${ token }`
      + options.to;
    const node: MessageNode = {
      kind: 'message',
      raw: `${ leftRaw }: ${ encodeText(label) }`,
      leftRaw,
      indent,
      idTag: { raw: null, id, regenerated: false },
      from: options.from,
      arrow: token,
      activation: '',
      to: options.to,
      label,
      dirty: false
    };
    point.container.splice(point.at, 0, node);
    this.#index.set(id, node);
    this.#modified = true;
    return id;
  }

  #indentOf(node: MessageNode | NoteNode | BlockNode): string {
    return node.kind === 'block'
      ? node.branches[0].indent
      : node.indent;
  }

  /** Unité d'indentation du fichier : écart entre un en-tête de bloc
   * et ses enfants ; à défaut, l'indentation du corps (2 espaces si
   * le corps n'est pas indenté). */
  #indentUnit(): string {
    const found: { unit?: string } = {};
    this.#walk(this.#nodes, (node) => {
      if (found.unit !== undefined || node.kind !== 'block') {
        return;
      }
      for (const branch of node.branches) {
        const child = branch.children.find(SequenceDocument.#isMovable);
        if (child === undefined) {
          continue;
        }
        const indent = this.#indentOf(child);
        if (indent.length > branch.indent.length
          && indent.startsWith(branch.indent)) {
          found.unit = indent.slice(branch.indent.length);
          return;
        }
      }
    });
    if (found.unit !== undefined) {
      return found.unit;
    }
    const body = this.#bodyIndent();
    return body === '' ? '  ' : body;
  }

  /**
   * Change le niveau d'indentation de `nodes` et de tout leur contenu
   * (lignes « %% @id », en-têtes, branches et « end » des blocs,
   * commentaires) : le préfixe d'indentation du premier élément
   * devient `target`. Les lignes vides, et celles qui ne commencent
   * pas par ce préfixe, ne changent pas.
   */
  #reindent(nodes: CstNode[], target: string): void {
    const first = nodes.find(SequenceDocument.#isMovable);
    const comment = nodes.find((node): node is RawNode =>
      node.kind === 'raw' && node.raw.trim() !== '');
    const from = first !== undefined
      ? this.#indentOf(first)
      : /^\s*/.exec(comment?.raw ?? '')?.[0] ?? '';
    if (from === target) {
      return;
    }
    const indent = (value: string): string => (value.startsWith(from)
      ? target + value.slice(from.length)
      : value);
    const line = (value: string): string => (value.trim() === ''
      ? value
      : indent(value));
    const tag = (idTag: IdTag): void => {
      if (idTag.raw !== null) {
        idTag.raw = line(idTag.raw);
      }
    };
    const visit = (node: CstNode): void => {
      switch (node.kind) {
        case 'raw':
        case 'autonumber':
          node.raw = line(node.raw);
          break;
        case 'participant':
          node.raw = line(node.raw);
          node.indent = indent(node.indent);
          break;
        case 'message':
        case 'note':
          tag(node.idTag);
          node.raw = line(node.raw);
          node.leftRaw = line(node.leftRaw);
          node.indent = indent(node.indent);
          break;
        case 'block':
          tag(node.idTag);
          for (const branch of node.branches) {
            branch.headerRaw = line(branch.headerRaw);
            branch.indent = indent(branch.indent);
            branch.children.forEach(visit);
          }
          node.endRaw = line(node.endRaw);
          break;
      }
    };
    nodes.forEach(visit);
  }

  /** Insère une note (contrat) ; rend son identifiant. */
  insertNote(options: {
    position: 'left' | 'right' | 'over';
    participants: string[];
    text?: string;
    after?: string;
  }): string {
    if (options.position !== 'left' && options.position !== 'right'
      && options.position !== 'over') {
      throw new TypeError(
        `position inconnue : « ${ String(options.position) } »`);
    }
    if (!Array.isArray(options.participants)
      || options.participants.length === 0) {
      throw new TypeError('participants : liste non vide attendue');
    }
    for (const participant of options.participants) {
      this.#requireParticipant(participant);
    }
    const point = this.#insertionPoint(options.after);
    const indent = this.#bodyIndent();
    const text = options.text ?? '';
    const id = generateId('note', this.#modelIds(),
      `insert:note:${ options.participants.join(',') }:${ text }`);
    const position = options.position === 'over'
      ? 'over'
      : `${ options.position } of`;
    const leftRaw = `${ indent }Note ${ position } `
      + options.participants.join(',');
    const node: NoteNode = {
      kind: 'note',
      raw: `${ leftRaw }: ${ encodeText(text) }`,
      leftRaw,
      indent,
      idTag: { raw: null, id, regenerated: false },
      position: options.position,
      participants: [ ...options.participants ],
      text,
      dirty: false
    };
    point.container.splice(point.at, 0, node);
    this.#index.set(id, node);
    this.#modified = true;
    return id;
  }

  /** Les identifiants d'un sous-arbre (bloc compris). */
  #collectIds(node: CstNode, into: Set<string>): void {
    if (node.kind === 'participant') {
      into.add(node.alias);
      return;
    }
    if (!SequenceDocument.#isMovable(node)) {
      return;
    }
    into.add(node.idTag.id);
    if (node.kind === 'block') {
      for (const branch of node.branches) {
        for (const child of branch.children) {
          this.#collectIds(child, into);
        }
      }
    }
  }

  /** Supprime des éléments (contrat : remove). Un bloc part avec son
   * contenu ; un participant part avec sa déclaration, ses messages
   * et ses notes ; les entrées d'annexe suivent. */
  remove(ids: string[]): void {
    const gone = new Set<string>();
    for (const id of ids) {
      if (!this.#modelIds().has(id)) {
        throw new UrbanSequenceError(
          'UNKNOWN_ID', `identifiant inconnu : « ${ id } »`, { id });
      }
    }
    const removeNode = (id: string) => {
      const location = this.#locate(id);
      if (location !== null) {
        const [ node ] = location.container.splice(location.index, 1);
        this.#collectIds(node, gone);
        return;
      }
      // participant : déclaration (si présente) + messages + notes
      gone.add(id);
      const prune = (nodes: CstNode[]) => {
        for (let i = nodes.length - 1; i >= 0; i--) {
          const node = nodes[i];
          if (node.kind === 'participant' && node.alias === id) {
            nodes.splice(i, 1);
          } else if (node.kind === 'message'
            && (node.from === id || node.to === id)) {
            this.#collectIds(node, gone);
            nodes.splice(i, 1);
          } else if (node.kind === 'note'
            && node.participants.includes(id)) {
            this.#collectIds(node, gone);
            nodes.splice(i, 1);
          } else if (node.kind === 'block') {
            for (const branch of node.branches) {
              prune(branch.children);
            }
          }
        }
      };
      prune(this.#nodes);
    };
    for (const id of ids) {
      if (!gone.has(id)) {
        removeNode(id);
      }
    }
    for (const id of gone) {
      this.#index.delete(id);
      delete this.#extend.items[id];
    }
    this.#modified = true;
  }

  /** Les messages et notes qui impliquent un participant (pour la
   * confirmation de suppression côté interface). */
  participantUsage(id: string): number {
    let count = 0;
    this.#walk(this.#nodes, (node) => {
      if ((node.kind === 'message'
        && (node.from === id || node.to === id))
        || (node.kind === 'note' && node.participants.includes(id))) {
        count++;
      }
    });
    return count;
  }
}
