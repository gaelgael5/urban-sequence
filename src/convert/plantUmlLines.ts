/**
 * Lecture en temps linéaire des lignes PlantUML de séquence
 * (fromPlantUml.ts) : message, notes, bloc, séparateur et titre.
 *
 * La grammaire reste celle des anciennes expressions, gardées comme
 * référence dans test/browser/plantuml-linear.spec.js :
 *
 *   message     ^(N)\s*(FLÈCHE)\s*([+*!-]*)\s*(N)\s*(\+\+|--|\*\*|!!)?
 *               \s*(?::\s*(.*))?$
 *               où N = (?:"[^"]+"|[^\s":]+)
 *   note de     ^[hr]?note\s+(left|right)\s+of\s+(.+?)\s*:\s*(.*)$
 *   note sur    ^[hr]?note\s+over\s+(.+?)\s*:\s*(.*)$
 *   note bloc   ^[hr]?note\s+(?:(left|right)\s+of|over)\s+(.+?)\s*$
 *   bloc        ^(alt|opt|loop|par|break|critical|group)
 *               (?:\s+(.*?))?\s*$
 *   séparateur  ^==\s*(.*?)\s*==$
 *   titre       ^title\s+(.+)$
 *   (casse indifférente, sauf message et séparateur)
 *
 * Un moteur à retour arrière y essayait toutes les façons de répartir
 * une longue suite de blancs, de tirets ou de lettres entre ces
 * groupes : une ligne piégée bloquait la conversion plusieurs minutes,
 * et l'onglet qui l'affichait. Les fonctions ci-dessous rendent les
 * mêmes groupes, dans le même ordre d'essai, en un seul passage.
 *
 * « . » garde ici sa règle JavaScript : il refuse \n, \r, U+2028 et
 * U+2029. « \s » est l'ensemble des blancs que retire trim().
 */

const SPACE_RE = /\s/;
const SPACES_RE = /\s*/y;
const SIGNS_RE = /[+*!-]*/y;
const LINE_END_RE = /[\n\r\u2028\u2029]/;

function isSpace(char: string | undefined): boolean {
  return char !== undefined && SPACE_RE.test(char);
}

/** Caractère refusé par « . ». */
function isLineEnd(char: string | undefined): boolean {
  return char === '\n' || char === '\r' || char === '\u2028'
    || char === '\u2029';
}

function hasLineEnd(text: string): boolean {
  return LINE_END_RE.test(text);
}

/** Dernière fin de ligne du texte, ou -1. */
function lastLineEnd(text: string): number {
  return Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r'),
    text.lastIndexOf('\u2028'), text.lastIndexOf('\u2029'));
}

/** Premier index à partir de `start` qui n'est pas un blanc. */
function skipSpaces(text: string, start: number): number {
  if (start >= text.length) {
    return start;
  }
  SPACES_RE.lastIndex = start;
  SPACES_RE.exec(text);
  return SPACES_RE.lastIndex;
}

/** :\s*(.*)$ sur le « : » en `colon` : le texte, ou null. */
function textAfterColon(text: string, colon: number,
  lastEnd: number): string | null {
  const start = skipSpaces(text, colon + 1);
  return lastEnd < start ? text.slice(start) : null;
}

/**
 * \s+(.+?)\s*:\s*(.*)$ à partir de `at` : [cible, texte], ou null.
 * La cible commence au premier non-blanc et s'arrête au premier « : »
 * dont le texte est lisible ; à défaut, une cible faite d'un seul blanc
 * reste possible quand le « : » suit directement les blancs.
 */
function targetAndText(text: string, at: number): [ string, string ] | null {
  const start = skipSpaces(text, at);
  const spaces = start - at;
  if (spaces === 0) {
    return null;
  }
  const lastEnd = lastLineEnd(text);
  if (start < text.length) {
    const firstEnd = text.slice(start).search(LINE_END_RE);
    const limit = firstEnd === -1 ? Infinity : start + firstEnd;
    let lastSolid = start;
    for (let i = start + 1; i < text.length; i++) {
      const char = text[i];
      if (char === ':') {
        const end = lastSolid + 1;
        if (limit < end) {
          break;
        }
        const after = textAfterColon(text, i, lastEnd);
        if (after !== null) {
          return [ text.slice(start, end), after ];
        }
      }
      if (!isSpace(char)) {
        lastSolid = i;
      }
    }
  }
  if (text[start] === ':') {
    const after = textAfterColon(text, start, lastEnd);
    if (after !== null) {
      for (let taken = spaces - 1; taken >= 1; taken--) {
        if (!isLineEnd(text[at + taken])) {
          return [ text[at + taken], after ];
        }
      }
    }
  }
  return null;
}

/** \s+(.+?)\s*$ à partir de `at` : la cible, ou null. */
function trailingTarget(text: string, at: number): string | null {
  const start = skipSpaces(text, at);
  const spaces = start - at;
  if (spaces === 0) {
    return null;
  }
  if (start < text.length) {
    const target = text.slice(start).trimEnd();
    return hasLineEnd(target) ? null : target;
  }
  for (let taken = spaces - 1; taken >= 1; taken--) {
    if (!isLineEnd(text[at + taken])) {
      return text[at + taken];
    }
  }
  return null;
}

const NOTE_SIDE_HEAD_RE = /^[hr]?note\s+(left|right)\s+of/i;
const NOTE_OVER_HEAD_RE = /^[hr]?note\s+over/i;
const NOTE_BLOCK_HEAD_RE = /^[hr]?note\s+(?:(left|right)\s+of|over)/i;
const BLOCK_HEAD_RE = /^(alt|opt|loop|par|break|critical|group)/i;
const TITLE_HEAD_RE = /^title\s/i;

/** note left|right of cible : texte → [côté, cible, texte]. */
export function matchSideNote(text: string): [ string, string, string ] | null {
  const head = NOTE_SIDE_HEAD_RE.exec(text);
  if (head === null) {
    return null;
  }
  const rest = targetAndText(text, head[0].length);
  return rest === null ? null : [ head[1], rest[0], rest[1] ];
}

/** note over cibles : texte → [cibles, texte]. */
export function matchOverNote(text: string): [ string, string ] | null {
  const head = NOTE_OVER_HEAD_RE.exec(text);
  return head === null ? null : targetAndText(text, head[0].length);
}

/** Début d'une note multiligne → [côté ou undefined, cibles]. */
export function matchNoteBlock(
  text: string): [ string | undefined, string ] | null {
  const head = NOTE_BLOCK_HEAD_RE.exec(text);
  if (head === null) {
    return null;
  }
  const target = trailingTarget(text, head[0].length);
  return target === null ? null : [ head[1], target ];
}

/** Ouverture de bloc → [mot-clé, libellé ou undefined]. */
export function matchBlock(
  text: string): [ string, string | undefined ] | null {
  const head = BLOCK_HEAD_RE.exec(text);
  if (head === null) {
    return null;
  }
  const at = head[0].length;
  if (at === text.length) {
    return [ head[1], undefined ];
  }
  if (!isSpace(text[at])) {
    return null;
  }
  const label = text.slice(at).trim();
  return hasLineEnd(label) ? null : [ head[1], label ];
}

/** Séparateur == Titre == → le titre, ou null. */
export function matchSeparator(text: string): string | null {
  if (text.length < 4 || !text.startsWith('==') || !text.endsWith('==')) {
    return null;
  }
  const title = text.slice(2, -2).trim();
  return hasLineEnd(title) ? null : title;
}

/** title Texte → le texte, ou null. */
export function matchTitle(text: string): string | null {
  if (!TITLE_HEAD_RE.test(text)) {
    return null;
  }
  const start = skipSpaces(text, 'title'.length);
  if (start < text.length) {
    const title = text.slice(start);
    return hasLineEnd(title) ? null : title;
  }
  const last = text[text.length - 1];
  return start - 'title'.length >= 2 && !isLineEnd(last) ? last : null;
}

/** Les flèches à longueur fixe, dans l'ordre de l'ancienne expression. */
const FIXED_ARROWS = [
  '<<--', '<<-', '-->>', '-->x', '-->o', '-->', '->>', '->x', '->o', '->',
  'x--', 'x-', 'o<--', 'o<-', '<--', '<-', '--x', '-x', '-\\', '-/'
];
const SHORTCUTS = new Set([ '++', '--', '**', '!!' ]);

/** Groupes d'un message : émetteur, flèche, signes, cible, raccourci,
 * texte (undefined comme dans un résultat d'expression). */
export type PlantUmlMessage = [
  string, string, string, string, string | undefined, string | undefined
];

/** Signes, cible, raccourci et texte : la suite d'une flèche. */
type AfterArrow = [ string, string, string | undefined, string | undefined ];

interface Ending {
  shortcut: string | undefined;
  label: string | undefined;
}

/** Codes ASCII qui arrêtent un nom nu : blancs, guillemet, « : ». */
const NAME_STOPS = new Uint8Array(128);
for (const char of ' \t\n\v\f\r":') {
  NAME_STOPS[char.charCodeAt(0)] = 1;
}

/** Le caractère en `index` peut-il être dans un nom nu ([^\s":]) ? */
function isNameAt(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  if (code < 128) {
    return NAME_STOPS[code] === 0;
  }
  return index < text.length && !SPACE_RE.test(text[index]);
}

/**
 * Message PlantUML → ses six groupes, ou null.
 *
 * L'ancienne expression essayait les émetteurs du plus long au plus
 * court, puis chaque flèche dans l'ordre, puis les signes du plus long
 * au plus court, puis les cibles du plus long au plus court. Le même
 * ordre est suivi ici, avec trois remarques qui rendent chaque essai
 * immédiat :
 * - un émetteur nu plus court que sa suite de caractères de nom finit
 *   juste avant une flèche, sans blanc ;
 * - la suite d'une flèche ne dépend que de l'endroit où elle finit :
 *   le résultat est gardé par position ;
 * - une cible nue ne peut finir qu'au bout de sa suite de caractères
 *   de nom, ou deux caractères avant quand ce sont `++`, `--`, `**` ou
 *   `!!` suivis de la fin du message.
 */
export function matchPlantUmlMessage(text: string): PlantUmlMessage | null {
  const length = text.length;
  if (length === 0) {
    return null;
  }
  // fin de la suite de caractères de nom qui contient chaque index (un
  // tableau ordinaire : allouer un tableau typé par ligne coûtait plus
  // que toute la lecture)
  const runEnd: number[] = new Array<number>(length + 1);
  runEnd[length] = length;
  for (let i = length - 1; i >= 0; i--) {
    runEnd[i] = isNameAt(text, i) ? runEnd[i + 1] : i;
  }
  const lastEnd = lastLineEnd(text);

  // premier « ] » à partir d'un index : les flèches sont essayées à des
  // index décroissants, la recherche s'arrête où la précédente a commencé
  let bracketFrom = -1;
  let bracketAt = -1;
  const nextBracket = (start: number): number => {
    const stop = bracketFrom === -1 || start > bracketFrom
      ? length : bracketFrom;
    let found = -1;
    for (let i = start; i < stop; i++) {
      if (text[i] === ']') {
        found = i;
        break;
      }
    }
    if (found === -1 && stop !== length) {
      found = bracketAt;
    }
    bracketFrom = start;
    bracketAt = found;
    return found;
  };

  const endings = new Map<number, Ending | null>();
  /** Suite d'une cible qui finit en `end` :
   * \s*(\+\+|--|\*\*|!!)?\s*(?::\s*(.*))?$ */
  const ending = (end: number): Ending | null => {
    const known = endings.get(end);
    if (known !== undefined) {
      return known;
    }
    const at = skipSpaces(text, end);
    const pair = text.slice(at, at + 2);
    const shortcut = SHORTCUTS.has(pair) ? pair : undefined;
    // sans raccourci lu, le texte commence ici ; avec un raccourci qui
    // ne mène à rien, le laisser ne mène à rien non plus (il n'est ni
    // « : » ni la fin)
    const from = shortcut === undefined ? at : skipSpaces(text, at + 2);
    let found: Ending | null = null;
    if (from === length) {
      found = { shortcut, label: undefined };
    } else if (text[from] === ':') {
      const label = textAfterColon(text, from, lastEnd);
      found = label === null ? null : { shortcut, label };
    }
    endings.set(end, found);
    return found;
  };

  /** Fin d'une cible nue qui commence en `start`, ou -1. */
  const bareTargetEnd = (start: number): number => {
    const end = runEnd[start];
    if (ending(end) !== null) {
      return end;
    }
    return end - 2 >= start + 1 && ending(end - 2) !== null ? end - 2 : -1;
  };

  const afterArrows = new Map<number, AfterArrow | null>();
  /** Signes, cible et fin du message après une flèche finie en `at`. */
  const afterArrow = (at: number): AfterArrow | null => {
    const known = afterArrows.get(at);
    if (known !== undefined) {
      return known;
    }
    let found: AfterArrow | null = null;
    const signsStart = skipSpaces(text, at);
    SIGNS_RE.lastIndex = signsStart;
    SIGNS_RE.exec(text);
    const signsEnd = SIGNS_RE.lastIndex;
    const withEnding = (signs: number, start: number,
      end: number): AfterArrow => {
      const stop = ending(end) as Ending;
      return [ text.slice(signsStart, signs), text.slice(start, end),
        stop.shortcut, stop.label ];
    };
    // tous les signes, puis la cible après les blancs
    const start = skipSpaces(text, signsEnd);
    if (text[start] === '"') {
      const close = text.indexOf('"', start + 1);
      if (close > start + 1 && ending(close + 1) !== null) {
        found = withEnding(signsEnd, start, close + 1);
      }
    } else if (isNameAt(text, start)) {
      const end = bareTargetEnd(start);
      if (end !== -1) {
        found = withEnding(signsEnd, start, end);
      }
    }
    // moins de signes : la cible commence par les signes laissés, et
    // finit au bout de leur suite de caractères de nom (ou deux avant)
    if (found === null && signsEnd > signsStart) {
      const end = runEnd[signsStart];
      if (ending(end) !== null) {
        found = withEnding(signsEnd - 1, signsEnd - 1, end);
      } else if (end - 2 >= signsStart + 1 && ending(end - 2) !== null) {
        const signs = Math.min(signsEnd - 1, end - 3);
        found = withEnding(signs, signs, end - 2);
      }
    }
    afterArrows.set(at, found);
    return found;
  };

  /** Les flèches qui commencent en `at`, dans l'ordre. */
  const tryArrows = (sourceEnd: number,
    at: number): PlantUmlMessage | null => {
    for (const arrow of FIXED_ARROWS) {
      if (text.startsWith(arrow, at)) {
        const found = afterArrow(at + arrow.length);
        if (found !== null) {
          return [ text.slice(0, sourceEnd), arrow, ...found ];
        }
      }
    }
    for (const opening of [ '-[#', '--[#' ]) {
      if (text.startsWith(opening, at)) {
        const close = nextBracket(at + opening.length);
        if (close !== -1 && text[close + 1] === '>') {
          const found = afterArrow(close + 2);
          if (found !== null) {
            return [ text.slice(0, sourceEnd), text.slice(at, close + 2),
              ...found ];
          }
        }
      }
    }
    return null;
  };

  if (text[0] === '"') {
    const close = text.indexOf('"', 1);
    return close > 1 ? tryArrows(close + 1, skipSpaces(text, close + 1))
      : null;
  }
  if (!isNameAt(text, 0)) {
    return null;
  }
  const sourceEnd = runEnd[0];
  const whole = tryArrows(sourceEnd, skipSpaces(text, sourceEnd));
  if (whole !== null) {
    return whole;
  }
  for (let end = sourceEnd - 1; end >= 1; end--) {
    const found = tryArrows(end, end);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

/** Retire les `_` du début et de la fin (ancien /^_+|_+$/g). */
export function trimUnderscores(text: string): string {
  let start = 0;
  while (start < text.length && text[start] === '_') {
    start++;
  }
  let end = text.length;
  while (end > start && text[end - 1] === '_') {
    end--;
  }
  return text.slice(start, end);
}
