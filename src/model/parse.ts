/**
 * Parseur Mermaid `sequenceDiagram` → CST (arbre de syntaxe concret).
 *
 * Le CST garde CHAQUE ligne d'origine telle quelle (`raw`) : la
 * réécriture sans modification rend exactement le texte d'entrée
 * (document.ts). Les constructions non prévues (activate, create,
 * destroy, box, links…) deviennent des lignes « inconnues »,
 * conservées à leur place, jamais supprimées.
 *
 * Identifiants (contrat, formats.diagramme.identifiants) : un
 * commentaire « %% @<id> » sur la ligne JUSTE avant un message, une
 * note ou un bloc appartient à cet élément. Un élément sans
 * identifiant en reçoit un ici, en mémoire ; il n'est écrit qu'à la
 * première modification (document.ts).
 */

import { decodeEntities } from './text.ts';
import { generateId, ID_COMMENT_RE, type IdKind } from './ids.ts';

export type ArrowToken =
  | '->' | '-->' | '->>' | '-->>' | '-x' | '--x' | '-)' | '--)';

export type BlockKeyword =
  | 'alt' | 'opt' | 'loop' | 'par' | 'critical' | 'break' | 'rect';

export type BranchKeyword = 'else' | 'and' | 'option';

/** Identifiant d'un élément : la ligne d'origine si elle existe. */
export interface IdTag {
  /** Ligne « %% @id » d'origine, ou null si l'id a été généré. */
  raw: string | null;
  id: string;
  /** true : id en doublon dans le texte, régénéré (avertissement). */
  regenerated: boolean;
}

/** Ligne conservée telle quelle (blanc, commentaire, inconnue…). */
export interface RawNode {
  kind: 'raw';
  raw: string;
}

export interface AutonumberNode {
  kind: 'autonumber';
  raw: string;
  value: true | { start: number; step: number };
}

export interface ParticipantNode {
  kind: 'participant';
  raw: string;
  indent: string;
  keyword: 'participant' | 'actor';
  alias: string;
  /** Configuration Mermaid 11 après l'alias (`@{ "type" : … }`),
   * conservée telle quelle. */
  config?: string;
  label: string;
  hasAs: boolean;
  dirty: boolean;
}

export interface MessageNode {
  kind: 'message';
  raw: string;
  /** Partie avant le « : » (sans les espaces qui le précèdent). */
  leftRaw: string;
  indent: string;
  idTag: IdTag;
  from: string;
  arrow: ArrowToken;
  /** Raccourci d'activation « + » / « - » après la flèche, conservé. */
  activation: string;
  to: string;
  label: string;
  dirty: boolean;
  /** true : champs structurels modifiés — réécrire toute la ligne. */
  full?: boolean;
}

export interface NoteNode {
  kind: 'note';
  raw: string;
  leftRaw: string;
  indent: string;
  idTag: IdTag;
  position: 'left' | 'right' | 'over';
  participants: string[];
  text: string;
  dirty: boolean;
  /** true : position/participants modifiés — réécrire toute la ligne. */
  full?: boolean;
}

/** Une branche de bloc : sa ligne d'en-tête et ses enfants. */
export interface BranchCst {
  keyword: BlockKeyword | BranchKeyword;
  headerRaw: string;
  indent: string;
  label: string;
  dirty: boolean;
  children: CstNode[];
}

export interface BlockNode {
  kind: 'block';
  idTag: IdTag;
  type: BlockKeyword;
  branches: BranchCst[];
  endRaw: string;
}

export type CstNode =
  | RawNode
  | AutonumberNode
  | ParticipantNode
  | MessageNode
  | NoteNode
  | BlockNode;

export interface ParseWarning {
  code: 'DUPLICATE_ID';
  message: string;
  id: string;
  line: number;
}

export interface ParseFailure {
  code: 'PARSE_ERROR' | 'NOT_SEQUENCE';
  message: string;
  line?: number;
}

export interface ParseSuccess {
  ok: true;
  nodes: CstNode[];
  trailingNewline: boolean;
  autonumber: false | true | { start: number; step: number };
  seenIds: Set<string>;
  warnings: ParseWarning[];
}

export type ParseResult = ParseSuccess | { ok: false; error: ParseFailure };

const HEADER_RE = /^\s*sequenceDiagram\s*$/;
const COMMENT_RE = /^\s*%%/;
const END_RE = /^\s*end\s*$/;
const BOX_RE = /^\s*box(\s|$)/i;
const AUTONUMBER_RE = /^(\s*)autonumber(?:\s+(\d+)(?:\s+(\d+))?)?\s*$/;
// configuration Mermaid 11 facultative après l'alias :
// participant A@{ "type" : "database" } as Nom
const PARTICIPANT_RE =
  /^(\s*)(participant|actor)\s+(.+?)(@\{[^}]*\})?(?:\s+as\s+(.+?))?\s*$/;
// [^\r]* : en JS « . » ne matche pas \r — un fichier CRLF doit
// classer ses messages et notes comme un fichier LF (libellé sans \r)
const NOTE_RE =
  /^((\s*)[Nn]ote\s+(left of|right of|over)\s+(.+?))\s*:\s?([^\r]*)\r?$/i;
const BLOCK_OPEN_RE =
  /^(\s*)(alt|opt|loop|par|critical|break|rect)(?:\s+(.*?))?\s*$/;
const BRANCH_RE = /^(\s*)(else|and|option)(?:\s+(.*?))?\s*$/;
// la partie gauche (groupe 1) s'arrête avant le premier « : » qui
// suit la cible — l'ordre des flèches va du plus long au plus court
const MESSAGE_RE =
  /^((\s*)(.+?)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))\s*([+-]?)\s*(.+?))\s*:\s?([^\r]*)\r?$/;

/** Bloc parent exigé par chaque mot-clé de branche. */
const BRANCH_PARENT: Record<BranchKeyword, BlockKeyword> = {
  else: 'alt',
  and: 'par',
  option: 'critical'
};

const ID_KIND: Record<'message' | 'note' | 'block', IdKind> = {
  message: 'message',
  note: 'note',
  block: 'block'
};

interface PendingId {
  raw: string;
  id: string;
  line: number;
}

export function parseSequence(text: string): ParseResult {
  const failure = (
    code: ParseFailure['code'],
    message: string,
    line?: number
  ): ParseResult => ({ ok: false, error: { code, message, line } });

  if (text.trim() === '') {
    return failure('NOT_SEQUENCE', 'texte vide : pas de sequenceDiagram');
  }

  const allLines = text.split('\n');
  let trailingNewline = false;
  if (allLines.length > 1 && allLines[allLines.length - 1] === '') {
    trailingNewline = true;
    allLines.pop();
  }

  // --- En-tête : blancs et commentaires admis avant sequenceDiagram ---
  const nodes: CstNode[] = [];
  let headerIndex = -1;
  for (let i = 0; i < allLines.length; i++) {
    const line = allLines[i];
    if (HEADER_RE.test(line)) {
      headerIndex = i;
      break;
    }
    if (line.trim() === '' || COMMENT_RE.test(line)) {
      continue;
    }
    return failure(
      'NOT_SEQUENCE',
      `la ligne ${ i + 1 } n'est pas « sequenceDiagram »`,
      i + 1
    );
  }
  if (headerIndex === -1) {
    return failure('NOT_SEQUENCE', 'aucune ligne « sequenceDiagram »');
  }
  for (let i = 0; i <= headerIndex; i++) {
    nodes.push({ kind: 'raw', raw: allLines[i] });
  }

  // --- Corps ---
  const warnings: ParseWarning[] = [];
  const seenIds = new Set<string>();
  const containerStack: CstNode[][] = [ nodes ];
  const openStack: Array<
    | { type: 'block'; node: BlockNode; line: number }
    | { type: 'box'; line: number }
  > = [];
  let autonumber: ParseSuccess['autonumber'] = false;
  let pendingId: PendingId | null = null;

  const current = () => containerStack[containerStack.length - 1];

  const flushPendingId = () => {
    if (pendingId !== null) {
      current().push({ kind: 'raw', raw: pendingId.raw });
      pendingId = null;
    }
  };

  const takeIdTag = (kind: IdKind, line: number, raw: string): IdTag => {
    const seed = `${ line }:${ raw.trim() }`;
    if (pendingId === null) {
      return {
        raw: null,
        id: generateId(kind, seenIds, seed),
        regenerated: false
      };
    }
    const pending = pendingId;
    pendingId = null;
    if (seenIds.has(pending.id)) {
      const id = generateId(kind, seenIds, `dup:${ pending.id }:${ seed }`);
      warnings.push({
        code: 'DUPLICATE_ID',
        message: `identifiant « ${ pending.id } » en double (ligne `
          + `${ pending.line }) : régénéré en « ${ id } »`,
        id: pending.id,
        line: pending.line
      });
      return { raw: pending.raw, id, regenerated: true };
    }
    seenIds.add(pending.id);
    return { raw: pending.raw, id: pending.id, regenerated: false };
  };

  for (let i = headerIndex + 1; i < allLines.length; i++) {
    const raw = allLines[i];
    const lineNo = i + 1;
    let m: RegExpMatchArray | null;

    // ligne d'identifiant « %% @id » : en attente d'un élément
    if ((m = raw.match(ID_COMMENT_RE)) !== null) {
      flushPendingId();
      pendingId = { raw, id: m[2], line: lineNo };
      continue;
    }

    // autre commentaire ou ligne vide : conservés tels quels
    if (COMMENT_RE.test(raw) || raw.trim() === '') {
      flushPendingId();
      current().push({ kind: 'raw', raw });
      continue;
    }

    if (END_RE.test(raw)) {
      flushPendingId();
      const top = openStack.pop();
      if (top === undefined) {
        return failure(
          'PARSE_ERROR',
          `« end » sans bloc ouvert (ligne ${ lineNo })`,
          lineNo
        );
      }
      if (top.type === 'box') {
        current().push({ kind: 'raw', raw });
      } else {
        top.node.endRaw = raw;
        containerStack.pop();
      }
      continue;
    }

    if ((m = raw.match(BRANCH_RE)) !== null) {
      flushPendingId();
      const keyword = m[2] as BranchKeyword;
      const top = openStack[openStack.length - 1];
      if (top === undefined || top.type !== 'block'
        || top.node.type !== BRANCH_PARENT[keyword]) {
        return failure(
          'PARSE_ERROR',
          `« ${ keyword } » hors d'un bloc « `
            + `${ BRANCH_PARENT[keyword] } » (ligne ${ lineNo })`,
          lineNo
        );
      }
      const branch: BranchCst = {
        keyword,
        headerRaw: raw,
        indent: m[1],
        label: decodeEntities(m[3] ?? ''),
        dirty: false,
        children: []
      };
      top.node.branches.push(branch);
      containerStack.pop();
      containerStack.push(branch.children);
      continue;
    }

    if ((m = raw.match(BLOCK_OPEN_RE)) !== null) {
      const idTag = takeIdTag(ID_KIND.block, lineNo, raw);
      const branch: BranchCst = {
        keyword: m[2] as BlockKeyword,
        headerRaw: raw,
        indent: m[1],
        label: decodeEntities(m[3] ?? ''),
        dirty: false,
        children: []
      };
      const node: BlockNode = {
        kind: 'block',
        idTag,
        type: m[2] as BlockKeyword,
        branches: [ branch ],
        endRaw: ''
      };
      current().push(node);
      openStack.push({ type: 'block', node, line: lineNo });
      containerStack.push(branch.children);
      continue;
    }

    // box … end : groupement de participants, construction inconnue ;
    // on route son « end » mais les lignes restent telles quelles
    if (BOX_RE.test(raw)) {
      flushPendingId();
      current().push({ kind: 'raw', raw });
      openStack.push({ type: 'box', line: lineNo });
      continue;
    }

    if ((m = raw.match(AUTONUMBER_RE)) !== null) {
      flushPendingId();
      const value = m[2] === undefined
        ? true as const
        : {
          start: Number(m[2]),
          step: m[3] === undefined ? 1 : Number(m[3])
        };
      current().push({ kind: 'autonumber', raw, value });
      autonumber = value;
      continue;
    }

    if ((m = raw.match(PARTICIPANT_RE)) !== null) {
      flushPendingId();
      current().push({
        kind: 'participant',
        raw,
        indent: m[1],
        keyword: m[2] as 'participant' | 'actor',
        alias: m[3],
        ...(m[4] === undefined ? {} : { config: m[4] }),
        label: m[5] === undefined ? m[3] : decodeEntities(m[5]),
        hasAs: m[5] !== undefined,
        dirty: false
      });
      continue;
    }

    if ((m = raw.match(NOTE_RE)) !== null) {
      const position = m[3].toLowerCase() === 'over'
        ? 'over' as const
        : (m[3].toLowerCase().startsWith('left')
          ? 'left' as const
          : 'right' as const);
      current().push({
        kind: 'note',
        raw,
        leftRaw: m[1],
        indent: m[2],
        idTag: takeIdTag(ID_KIND.note, lineNo, raw),
        position,
        participants: m[4].split(',').map((p) => p.trim()),
        text: decodeEntities(m[5]),
        dirty: false
      });
      continue;
    }

    // garde : « A<<->>B » (bidirectionnel, hors contrat) ne doit pas
    // devenir un message d'un participant « A<< » — ligne inconnue
    if ((m = raw.match(MESSAGE_RE)) !== null
      && !/[<>]/.test(m[3]) && !/[<>]/.test(m[6])) {
      current().push({
        kind: 'message',
        raw,
        leftRaw: m[1],
        indent: m[2],
        idTag: takeIdTag(ID_KIND.message, lineNo, raw),
        from: m[3],
        arrow: m[4] as ArrowToken,
        activation: m[5],
        to: m[6],
        label: decodeEntities(m[7]),
        dirty: false
      });
      continue;
    }

    // construction non prévue (activate, create, destroy, links…) :
    // conservée telle quelle, à sa place
    flushPendingId();
    current().push({ kind: 'raw', raw });
  }

  flushPendingId();

  const unclosed = openStack[openStack.length - 1];
  if (unclosed !== undefined) {
    return failure(
      'PARSE_ERROR',
      `bloc ouvert ligne ${ unclosed.line } jamais fermé `
        + '(« end » manquant)',
      unclosed.line
    );
  }

  return { ok: true, nodes, trailingNewline, autonumber, seenIds, warnings };
}
