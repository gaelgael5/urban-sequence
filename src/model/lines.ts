/**
 * Lecture en temps linéaire des lignes de participant, de note, de
 * message, de bloc et de branche (parse.ts).
 *
 * La grammaire reste celle des anciennes expressions, gardées comme
 * référence dans test/browser/parse-linear.spec.js :
 *
 *   participant  ^(\s*)(participant|actor)\s+(.+?)(@\{[^}]*\})?
 *                (?:\s+as\s+(.+?))?\s*$
 *   note         ^((\s*)[Nn]ote\s+(left of|right of|over)\s+(.+?))
 *                \s*:\s?([^\r]*)\r?$   (casse indifférente)
 *   message      ^((\s*)(.+?)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))
 *                \s*([+-]?)\s*(.+?))\s*:\s?([^\r]*)\r?$
 *
 * Un moteur à retour arrière y essayait toutes les façons de répartir
 * une longue suite de blancs entre ces groupes : une ligne piégée
 * bloquait la lecture plusieurs minutes. Les fonctions ci-dessous
 * rendent les mêmes groupes, dans le même ordre, en un seul passage.
 *
 * « . » y prend tout caractère, comme dans le parseur Python : en
 * JavaScript, il refusait \r, U+2028 et U+2029 au milieu d'une ligne,
 * et une telle ligne pouvait être classée autrement des deux côtés.
 * Le texte d'une note ou d'un message garde sa règle ([^\r]*).
 */

// (?:\S(?:[^\n]*\S)?)? : le libellé sans ses blancs de fin, en un
// seul passage (l'ancien « (.*?)\s*$ » revenait sur chaque blanc)
export const BLOCK_OPEN_RE =
  /^(\s*)(alt|opt|loop|par|critical|break|rect)(?:\s+((?:\S(?:[^\n]*\S)?)?))?\s*$/;
export const BRANCH_RE =
  /^(\s*)(else|and|option)(?:\s+((?:\S(?:[^\n]*\S)?)?))?\s*$/;

const SPACES_RE = /\s*/y;
const SPACE_RE = /\s/;
const PARTICIPANT_HEAD_RE = /^(\s*)(participant|actor)(\s+)/;
const NOTE_HEAD_RE = /^(\s*)[Nn]ote\s+(left of|right of|over)(\s+)/i;
// l'ordre des flèches va du plus long au plus court
const ARROW_SEARCH_RE = /-->>|->>|-->|->|--x|-x|--\)|-\)/g;
const ARROW_AT_RE = /-->>|->>|-->|->|--x|-x|--\)|-\)/y;
const SPACE_OR_AT_RE = /[\s@]/g;

export interface ParticipantLine {
  indent: string;
  keyword: 'participant' | 'actor';
  alias: string;
  config: string | undefined;
  label: string | undefined;
}

export interface NoteLine {
  left: string;
  indent: string;
  position: string;
  participants: string;
  text: string;
}

export interface MessageLine {
  left: string;
  indent: string;
  source: string;
  arrow: string;
  activation: string;
  target: string;
  label: string;
}

/** Premier index à partir de `start` qui n'est pas un blanc. */
function skipSpaces(raw: string, start: number): number {
  if (start >= raw.length) {
    return start;
  }
  SPACES_RE.lastIndex = start;
  SPACES_RE.exec(raw);
  return SPACES_RE.lastIndex;
}

/** Début de la suite de blancs qui finit juste avant `end`. */
function spacesBefore(raw: string, end: number): number {
  return raw.slice(0, end).trimEnd().length;
}

function isSpace(char: string | undefined): boolean {
  return char !== undefined && SPACE_RE.test(char);
}

interface Colons {
  /** Dernier \r qui n'est pas en fin de ligne, ou -1. */
  cr: number;
  /** Dernier « : » utile, ou -1. */
  last: number;
}

/**
 * Les « : » qui peuvent ouvrir le texte d'une note ou d'un message.
 * Ce texte (\s?([^\r]*)\r?$) ne contient pas de \r, sauf un \r final :
 * un « : » ne convient que s'il suit le dernier \r qui n'est pas en fin
 * de ligne, ou s'il le précède juste (\s? prend alors ce \r). Un
 * fichier CRLF classe ainsi ses messages et notes comme un fichier LF.
 */
function colonsOf(raw: string): Colons {
  const cr = raw.length >= 2 ? raw.lastIndexOf('\r', raw.length - 2) : -1;
  const last = raw.lastIndexOf(':');
  if (last > cr) {
    return { cr, last };
  }
  if (cr >= 1 && raw[cr - 1] === ':') {
    return { cr, last: cr - 1 };
  }
  return { cr, last: -1 };
}

function firstColonFrom(raw: string, colons: Colons, start: number): number {
  if (colons.cr - 1 >= Math.max(start, 0) && raw[colons.cr - 1] === ':') {
    return colons.cr - 1;
  }
  return raw.indexOf(':', Math.max(start, colons.cr + 1));
}

/** \s?([^\r]*)\r?$ après le « : » choisi. */
function textAfter(raw: string, colon: number): string {
  let start = colon + 1;
  if (isSpace(raw[start])) {
    start += 1;
  }
  const end = raw.endsWith('\r') ? raw.length - 1 : raw.length;
  return raw.slice(start, end);
}

export function matchNote(raw: string): NoteLine | null {
  const head = NOTE_HEAD_RE.exec(raw);
  if (head === null) {
    return null;
  }
  const colons = colonsOf(raw);
  let start = head[0].length;
  let colon: number;
  let end: number;
  if (colons.last > start) {
    // (.+?) s'arrête aux blancs qui précèdent le premier « : » utile
    colon = firstColonFrom(raw, colons, start + 1);
    end = Math.max(start + 1, spacesBefore(raw, colon));
  } else if (colons.last === start && head[3].length >= 2) {
    // le « : » suit les blancs : (.+?) prend le dernier de ces blancs
    start -= 1;
    colon = colons.last;
    end = colons.last;
  } else {
    return null;
  }
  return {
    left: raw.slice(0, end),
    indent: head[1],
    position: head[2],
    participants: raw.slice(start, end),
    text: textAfter(raw, colon)
  };
}

export function matchMessage(raw: string): MessageLine | null {
  const colons = colonsOf(raw);
  if (colons.last < 0) {
    return null;
  }
  const indent = skipSpaces(raw, 0);
  // la première flèche qui laisse au moins un caractère de cible avant
  // le dernier « : » utile
  const before = raw.slice(0, Math.max(colons.last - 1, 0));
  ARROW_SEARCH_RE.lastIndex = indent + 1;
  let arrow = ARROW_SEARCH_RE.exec(before);
  let source: number;
  let sourceEnd: number;
  if (arrow !== null) {
    source = indent;
    sourceEnd = Math.max(indent + 1, spacesBefore(raw, arrow.index));
  } else {
    // pas de source : (\s*) rend son dernier blanc à (.+?)
    if (indent < 1) {
      return null;
    }
    ARROW_AT_RE.lastIndex = indent;
    arrow = ARROW_AT_RE.exec(before);
    if (arrow === null) {
      return null;
    }
    source = indent - 1;
    sourceEnd = indent;
  }
  const after = skipSpaces(raw, arrow.index + arrow[0].length);
  const sign = raw[after] === '+' || raw[after] === '-' ? raw[after] : '';
  // pas de cible avant le « : » : (.+?) reprend le blanc ou le signe
  // qui le précède
  const target = Math.min(
    sign === '' ? after : skipSpaces(raw, after + 1),
    colons.last - 1
  );
  const colon = firstColonFrom(raw, colons, target + 1);
  const end = Math.max(target + 1, spacesBefore(raw, colon));
  return {
    left: raw.slice(0, end),
    indent: raw.slice(0, source),
    source: raw.slice(source, sourceEnd),
    arrow: arrow[0],
    activation: target > after ? sign : '',
    target: raw.slice(target, end),
    label: textAfter(raw, colon)
  };
}

/**
 * Le libellé si « as », un blanc et au moins un caractère commencent
 * en `at` ; `last` est la fin du dernier non-blanc.
 */
function labelAfterAs(raw: string, at: number, last: number): string | undefined {
  if (!raw.startsWith('as', at) || at + 3 >= raw.length
    || !isSpace(raw[at + 2])) {
    return undefined;
  }
  const label = skipSpaces(raw, at + 2);
  // que des blancs après « as » : (.+?) prend le dernier
  return label < last ? raw.slice(label, last) : raw[raw.length - 1];
}

export function matchParticipant(raw: string): ParticipantLine | null {
  const head = PARTICIPANT_HEAD_RE.exec(raw);
  if (head === null) {
    return null;
  }
  const indent = head[1];
  const keyword = head[2] as ParticipantLine['keyword'];
  const alias = head[0].length;
  if (alias === raw.length) {
    // que des blancs après le mot-clé : (.+?) prend le dernier
    if (head[3].length < 2) {
      return null;
    }
    return {
      indent, keyword, alias: raw[raw.length - 1],
      config: undefined, label: undefined
    };
  }
  const last = raw.trimEnd().length;
  // l'alias (au moins un caractère) s'arrête au premier endroit d'où la
  // suite se lit : « @{…} » puis « as … » ou des blancs, une suite de
  // blancs puis « as … », ou les blancs de fin
  let closing = -2; // -2 : pas encore cherchée, -1 : aucune
  const afterConfig = new Map<number, [ boolean, string | undefined ]>();
  let pos = alias + 1;
  while (pos < last) {
    SPACE_OR_AT_RE.lastIndex = pos;
    const stop = SPACE_OR_AT_RE.exec(raw);
    if (stop === null || stop.index >= last) {
      break;
    }
    pos = stop.index;
    if (raw[pos] !== '@') {
      const runEnd = skipSpaces(raw, pos);
      const label = labelAfterAs(raw, runEnd, last);
      if (label !== undefined) {
        return {
          indent, keyword, alias: raw.slice(alias, pos),
          config: undefined, label
        };
      }
      pos = runEnd;
      continue;
    }
    if (raw[pos + 1] === '{') {
      if (closing === -2 || (closing >= 0 && closing < pos + 2)) {
        closing = raw.indexOf('}', pos + 2);
      }
      if (closing >= 0) {
        let fits = afterConfig.get(closing);
        if (fits === undefined) {
          const after = closing + 1;
          if (after === last) {
            fits = [ true, undefined ];
          } else if (isSpace(raw[after])) {
            const label = labelAfterAs(raw, skipSpaces(raw, after), last);
            fits = [ label !== undefined, label ];
          } else {
            fits = [ false, undefined ];
          }
          afterConfig.set(closing, fits);
        }
        if (fits[0]) {
          return {
            indent, keyword, alias: raw.slice(alias, pos),
            config: raw.slice(pos, closing + 1), label: fits[1]
          };
        }
      }
    }
    pos += 1;
  }
  return {
    indent, keyword, alias: raw.slice(alias, last),
    config: undefined, label: undefined
  };
}
