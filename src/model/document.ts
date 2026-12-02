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

import type {
  ArrowKind,
  Block,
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
import { cloneExtend } from './extend.ts';
import type {
  ArrowToken,
  BlockNode,
  CstNode,
  IdTag,
  MessageNode,
  NoteNode,
  ParseSuccess
} from './parse.ts';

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

export interface OrphanWarning {
  code: 'ORPHAN_ITEM';
  id: string;
  message: string;
}

/* Modèle de RENDU (interne, pour src/render) : l'ordre du document
 * avec les blocs imbriqués, plus ce qui n'est pas dans le modèle du
 * contrat — le titre et les lignes inconnues, à dessiner comme
 * repères discrets. */

export interface RenderRowMessage { kind: 'message'; item: Message; }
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
  | RenderRowNote
  | RenderRowBlock
  | RenderRowUnknown;

export interface RenderModel {
  title: string | null;
  autonumber: false | true | { start: number; step: number };
  participants: Participant[];
  rows: RenderRow[];
}

/** Champs modifiables par update() à ce stade (le reste viendra
 * avec les tickets d'édition). */
export interface UpdatePatch {
  label?: string;
  text?: string;
  extend?: ExtendEntry;
}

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
            ? `${ node.indent }${ node.keyword } ${ node.alias } as `
              + node.label
            : node.raw);
          break;
        case 'message':
          this.#emitIdTag(node.idTag, node.indent, out);
          out.push(node.dirty
            ? `${ node.leftRaw }: ${ node.label }`
            : node.raw);
          break;
        case 'note':
          this.#emitIdTag(node.idTag, node.indent, out);
          out.push(node.dirty
            ? `${ node.leftRaw }: ${ node.text }`
            : node.raw);
          break;
        case 'block': {
          this.#emitIdTag(node.idTag, node.branches[0].indent, out);
          for (const branch of node.branches) {
            out.push(branch.dirty
              ? `${ branch.indent }${ branch.keyword }`
                + (branch.label === '' ? '' : ` ${ branch.label }`)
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
      items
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
            rows.push({ kind: 'unknown', text: trimmed });
            break;
          }
          case 'autonumber':
          case 'participant':
            break;
          case 'message':
            rows.push({
              kind: 'message',
              item: itemById.get(node.idTag.id) as Message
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
    return {
      title,
      autonumber: this.#autonumber,
      participants: model.participants,
      rows
    };
  }

  // ------------------------------------------------------------ annexe

  getExtend(): SequenceExtend {
    return cloneExtend(this.#extend);
  }

  getSource(): SequenceSource {
    return { mermaid: this.write(), extend: this.getExtend() };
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
        message: `entrée d'annexe sans item correspondant : « ${ id } »`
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

    for (const key of Object.keys(patch)) {
      if (key === 'label') {
        if (node !== undefined && node.kind === 'message') {
          node.label = patch.label as string;
          node.dirty = true;
        } else if (node !== undefined && node.kind === 'participant') {
          node.label = patch.label as string;
          node.dirty = true;
        } else {
          throw new TypeError(
            '« label » ne se modifie à ce stade que sur un message ou '
              + 'un participant déclaré');
        }
        changed = true;
      } else if (key === 'text') {
        if (node === undefined || node.kind !== 'note') {
          throw new TypeError('« text » ne se modifie que sur une note');
        }
        node.text = patch.text as string;
        node.dirty = true;
        changed = true;
      } else if (key === 'extend') {
        const entry = patch.extend as ExtendEntry;
        this.#extend.items[id] = {
          ...this.#extend.items[id],
          ...JSON.parse(JSON.stringify(entry)) as ExtendEntry
        };
        changed = true;
      } else {
        throw new TypeError(
          `champ non pris en charge à ce stade : « ${ key } »`);
      }
    }

    if (changed) {
      this.#modified = true;
    }
  }
}
