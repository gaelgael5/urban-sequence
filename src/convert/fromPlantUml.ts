/**
 * Conversion PlantUML (diagramme de séquence) → Mermaid, hors ligne
 * (contrat : import_export.import_plantuml ; fonction pure exportée
 * par le module). Aucune perte silencieuse : chaque construction non
 * convertie produit un avertissement `PLANTUML_UNSUPPORTED` avec la
 * ligne et le motif.
 *
 * Correspondances choisies (documentées dans le README) :
 * - flèches : `->` → `->>`, `-->` → `-->>`, `->>` → `-)` (fine →
 *   asynchrone ouverte), `-->>` → `--)`, `-x` → `-x`, `--x` → `--x` ;
 *   formes inversées (`<-`, `<--`, `<<-`, `x-`) : participants
 *   échangés ;
 * - `boundary`, `control`, `entity`, `database`, `collections`,
 *   `queue` → `participant A@{ "type" : … }` (types de participants
 *   de Mermaid 11, dessinés par le composant ; depuis 2.2.0) ;
 * - séparateur `== Titre ==` → note sur toute la largeur
 *   `Note over <premier>,<dernier>: == Titre ==` (l'export PlantUML
 *   redonne le séparateur ; depuis 2.2.0) ;
 * - `return libellé` → message retour pointillé de l'activé vers
 *   son appelant, qui ferme la barre : `B-->>-A: libellé` (depuis
 *   2.2.0) ;
 * - `group [label]` → `critical label` (le libellé est conservé —
 *   `rect` n'en affiche pas) ; `else` d'un `par` → `and`, d'un
 *   `group`/`critical` → `option` ;
 * - notes multilignes (`note … end note`) : lignes jointes par
 *   `<br/>` ; `hnote` / `rnote` traités comme `note` ;
 * - commentaires `' …` → `%% …`.
 */

import { UrbanSequenceError } from '../errors.ts';
import { SequenceDocument } from '../model/document.ts';
import { excerpt } from '../model/excerpt.ts';
import { emptyExtend } from '../model/extend.ts';
import { parseSequence } from '../model/parse.ts';
import { encodeText } from '../model/text.ts';
import {
  matchBlock,
  matchNoteBlock,
  matchOverNote,
  matchPlantUmlMessage,
  matchSeparator,
  matchSideNote,
  matchTitle,
  trimUnderscores
} from './plantUmlLines.ts';

export interface PlantUmlWarning {
  code: 'PLANTUML_UNSUPPORTED';
  message: string;
  line: number;
}

export interface FromPlantUmlResult {
  mermaid: string;
  warnings: PlantUmlWarning[];
}

/** Jetons de flèche PlantUML → (flèche Mermaid, inversée ?). */
function arrowOf(token: string): { arrow: string; reversed: boolean } | null {
  // retirer la couleur éventuelle : -[#red]> etc.
  const clean = token.replace(/\[#[^\]]*\]/g, '');
  const table: Record<string, string> = {
    '->': '->>',
    '-->': '-->>',
    '->>': '-)',
    '-->>': '--)',
    '-\\': '->>',
    '-/': '->>',
    '-x': '-x',
    '--x': '--x',
    '->x': '-x',
    '-->x': '--x',
    '->o': '-)',
    '-->o': '--)'
  };
  if (table[clean] !== undefined) {
    return { arrow: table[clean], reversed: false };
  }
  const reversedTable: Record<string, string> = {
    '<-': '->>',
    '<--': '-->>',
    '<<-': '-)',
    '<<--': '--)',
    'x-': '-x',
    'x--': '--x',
    'o<-': '-)',
    'o<--': '--)'
  };
  if (reversedTable[clean] !== undefined) {
    return { arrow: reversedTable[clean], reversed: true };
  }
  return null;
}

/** Nom de participant : alias nu, ou "entre guillemets". Les lignes
 * de message, de note, de bloc, de séparateur et de titre se lisent
 * en temps linéaire (plantUmlLines.ts). */
const NAME = '(?:"[^"]+"|[^\\s":]+)';

const DECL_RE = new RegExp(
  `^(participant|actor|boundary|control|entity|database|collections`
  + `|queue)\\s+(${ NAME })`
  + `(?:\\s+as\\s+(${ NAME }))?`
  + '((?:\\s+<<[^>]*>>|\\s+#\\S+|\\s+order\\s+\\d+)*)\\s*$',
  'i');

/** Texte libre PlantUML → Mermaid : `~x` (échappement) donne `x`,
 * `\n` (saut de ligne PlantUML) donne `<br/>`. Symétrique de
 * l'échappement de l'export (toPlantUml). */
export function unescapePlantUml(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '~' && i + 1 < text.length) {
      out += text[i + 1];
      i++;
    } else if (char === '\\' && text[i + 1] === 'n') {
      out += '<br/>';
      i++;
    } else {
      out += char;
    }
  }
  return out;
}

/** Texte PlantUML → texte Mermaid 11 : échappement défait, « ; »
 * écrit `#59;`. */
function mermaidText(text: string): string {
  return encodeText(unescapePlantUml(text));
}

/** Types de participants PlantUML qui sont aussi des types Mermaid 11. */
const SHAPE_KEYWORDS = new Set([
  'boundary', 'control', 'entity', 'database', 'collections', 'queue'
]);

/** Profondeur au-delà de laquelle l'indentation n'augmente plus.
 * Mermaid ne lit pas l'indentation ; sans plafond, des milliers de
 * blocs imbriqués dans un petit fichier donnaient des centaines de
 * millions de blancs. */
const MAX_INDENT_DEPTH = 32;

/** Indentation d'une ligne à la profondeur `depth`. */
function indentOf(depth: number): string {
  return '  '.repeat(Math.min(depth, MAX_INDENT_DEPTH));
}

/**
 * Barres d'activation ouvertes, la plus récente en dernier, avec leur
 * appelant (émetteur du message qui les a ouvertes) : cible d'un
 * `return`. Fermer la dernière barre d'un participant et retirer la
 * plus récente se font en temps constant : un fichier qui ouvre des
 * milliers de barres puis les ferme dans l'ordre ne relit plus toute
 * la pile à chaque fermeture.
 */
class OpenBars {
  private readonly bars: Array<{
    participant: string;
    caller: string | null;
    open: boolean;
  }> = [];
  /** Index des barres ouvertes de chaque participant, dans l'ordre. */
  private readonly byParticipant = new Map<string, number[]>();

  open(participant: string, caller: string | null): void {
    let indexes = this.byParticipant.get(participant);
    if (indexes === undefined) {
      indexes = [];
      this.byParticipant.set(participant, indexes);
    }
    indexes.push(this.bars.length);
    this.bars.push({ participant, caller, open: true });
  }

  /** Ferme la dernière barre ouverte du participant, s'il en a une. */
  close(participant: string): void {
    const index = this.byParticipant.get(participant)?.pop();
    if (index !== undefined) {
      this.bars[index].open = false;
    }
  }

  /** Retire et rend la barre ouverte la plus récente. */
  pop(): { participant: string; caller: string | null } | undefined {
    while (this.bars.length > 0) {
      const bar = this.bars.pop() as typeof this.bars[number];
      if (bar.open) {
        this.byParticipant.get(bar.participant)?.pop();
        return { participant: bar.participant, caller: bar.caller };
      }
    }
    return undefined;
  }
}

/** Marque provisoire d'un séparateur, remplacée en fin de conversion
 * (la note couvre tous les participants, connus seulement à la fin). */
const SEPARATOR_MARK = '\u0000separateur ';

function unquote(name: string): string {
  return name.startsWith('"') && name.endsWith('"')
    ? name.slice(1, -1)
    : name;
}

/** Alias Mermaid sûr dérivé d'un nom : lettres (accentuées
 * comprises), chiffres, `_`, `.`, `-` ; le reste devient `_`. */
function aliasOf(name: string): string {
  const cleaned = unquote(name)
    .replace(/[^\p{L}\p{N}_.-]+/gu, '_');
  // sans expression : « _+$ » relisait chaque suite de `_` jusqu'au bout
  const trimmed = trimUnderscores(cleaned);
  return trimmed === '' ? 'P' : trimmed;
}

/**
 * Convertit un diagramme de séquence PlantUML en Mermaid.
 * Lève `UrbanSequenceError` (`PLANTUML_PARSE_ERROR`, avec la ligne)
 * sur un texte illisible ou qui n'est pas une séquence.
 */
export function fromPlantUml(text: string): FromPlantUmlResult {
  const warnings: PlantUmlWarning[] = [];
  const out: string[] = [ 'sequenceDiagram' ];
  const aliasByName = new Map<string, string>();
  const knownAliases = new Set<string>();
  const stack: Array<{ keyword: string; line: number }> = [];
  let sequenceSignals = 0;
  let unknownSignals = 0;

  const warn = (line: number, motif: string) => {
    warnings.push({
      code: 'PLANTUML_UNSUPPORTED',
      message: `ligne ${ line } non convertie (${ motif })`,
      line
    });
  };

  const indent = () => indentOf(stack.length + 1);
  // déclarations des noms entre guillemets jamais déclarés, posées en
  // tête à la fin (la plus récente d'abord) : les insérer une à une en
  // tête recopiait toute la sortie à chaque nom
  const implicitDeclarations: string[] = [];

  const resolve = (raw: string): string => {
    const name = unquote(raw);
    const known = aliasByName.get(name);
    if (known !== undefined) {
      return known;
    }
    if (knownAliases.has(name)) {
      return name;
    }
    if (raw.startsWith('"')) {
      // nom affiché jamais déclaré : alias dérivé + déclaration
      let alias = aliasOf(raw);
      while (knownAliases.has(alias)) {
        alias += '_';
      }
      aliasByName.set(name, alias);
      knownAliases.add(alias);
      implicitDeclarations.push(`  participant ${ alias } as ${ name }`);
      return alias;
    }
    knownAliases.add(name);
    return name;
  };

  const activations = new OpenBars();
  let lastMessage: { from: string; to: string } | null = null;
  // séparateurs : titre et ligne, dans l'ordre des marques
  const separators: Array<{ title: string; line: number }> = [];

  const lines = text.split('\n');
  let noteBlock: {
    header: string;
    lines: string[];
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim().replace(/\r$/, '');

    if (noteBlock !== null) {
      if (/^end\s*[hr]?note$/i.test(trimmed)) {
        out.push(`${ indent() }${ noteBlock.header }: `
          + noteBlock.lines.map(mermaidText).join('<br/>'));
        noteBlock = null;
      } else {
        noteBlock.lines.push(trimmed);
      }
      continue;
    }

    if (trimmed === '') {
      out.push('');
      continue;
    }
    if (/^@startuml\b/i.test(trimmed) || /^@enduml\b/i.test(trimmed)) {
      continue;
    }
    if (trimmed.startsWith("'")) {
      out.push(`${ indent() }%%${ trimmed.slice(1) }`);
      continue;
    }

    // barres d'activation : activate / deactivate gardés
    const activation = trimmed.match(
      /^(activate|deactivate)\s+("[^"]+"|[^\s"#]+)(?:\s+#\S+)?\s*$/i);
    if (activation !== null) {
      sequenceSignals++;
      const participant = resolve(activation[2]);
      if (activation[1].toLowerCase() === 'activate') {
        // la barre s'ouvre sur le dernier message reçu : son émetteur
        // est l'appelant
        activations.open(participant,
          lastMessage !== null && lastMessage.to === participant
            ? lastMessage.from : null);
      } else {
        activations.close(participant);
      }
      out.push(`${ indent() }${ activation[1].toLowerCase() } ${ participant }`);
      continue;
    }

    // séparateur == Titre == : note sur toute la largeur, posée en fin
    // de conversion
    const separator = matchSeparator(trimmed);
    if (separator !== null) {
      separators.push({ title: mermaidText(separator), line: lineNo });
      out.push(`${ indent() }${ SEPARATOR_MARK }${ separators.length - 1 }`);
      continue;
    }

    // return : message retour vers l'appelant de la dernière barre
    // ouverte, qui la ferme
    const returned = trimmed.match(/^return\b\s*(.*)$/i);
    if (returned !== null) {
      const top = activations.pop();
      if (top === undefined) {
        warn(lineNo, 'return sans barre d\'activation ouverte');
      } else if (top.caller === null) {
        warn(lineNo, 'return : appelant de la barre inconnu, barre fermée');
        sequenceSignals++;
        out.push(`${ indent() }deactivate ${ top.participant }`);
      } else {
        sequenceSignals++;
        lastMessage = { from: top.participant, to: top.caller };
        out.push(`${ indent() }${ top.participant }-->>-${ top.caller }: `
          + mermaidText(returned[1]));
      }
      continue;
    }

    // constructions connues comme non converties — avant le reste
    const unsupported: Array<[ RegExp, string ]> = [
      [ /^\.\.\./, 'délai …' ],
      [ /^\|\|\|/, 'espacement |||' ],
      [ /^ref\b/i, 'ref over' ],
      [ /^skinparam\b/i, 'skinparam' ],
      [ /^!/, 'préprocesseur !' ],
      [ /^(hide|show)\b/i, 'hide / show' ],
      [ /^box\b/i, 'box' ],
      [ /^end\s*box$/i, 'box' ],
      [ /^(header|footer|legend|end\s+legend|caption)\b/i,
        'header / footer / legend' ],
      [ /^(create|destroy)\b/i, 'create / destroy' ],
      [ /^title$/i, 'titre multiligne' ],
      [ /^autoactivate\b/i, 'autoactivate' ],
      [ /^\/'/, 'commentaire bloc' ]
    ];
    const notConverted = unsupported.find(([ pattern ]) =>
      pattern.test(trimmed));
    if (notConverted !== undefined) {
      warn(lineNo, notConverted[1]);
      continue;
    }

    if (/^autonumber\b/i.test(trimmed)) {
      const match = trimmed.match(/^autonumber(?:\s+(\d+)(?:\s+(\d+))?)?\s*$/i);
      if (match === null) {
        warn(lineNo, 'autonumber avancé (stop / resume / format)');
      } else {
        sequenceSignals++;
        out.push(`${ indent() }autonumber`
          + (match[1] === undefined ? '' : ` ${ match[1] }`)
          + (match[2] === undefined ? '' : ` ${ match[2] }`));
      }
      continue;
    }

    const title = matchTitle(trimmed);
    if (title !== null) {
      out.push(`${ indent() }title ${ mermaidText(title) }`);
      continue;
    }

    const declaration = trimmed.match(DECL_RE);
    if (declaration !== null) {
      const keyword = declaration[1].toLowerCase();
      const extras = (declaration[4] ?? '').trim();
      if (extras !== '') {
        warn(lineNo,
          `attributs de déclaration ignorés (${ excerpt(extras) })`);
      }
      let display: string;
      let alias: string;
      if (declaration[3] !== undefined) {
        // participant "Nom affiché" as Alias  (ou Alias as "Nom")
        const left = unquote(declaration[2]);
        const right = unquote(declaration[3]);
        if (declaration[2].startsWith('"')
          || !declaration[3].startsWith('"')) {
          display = left;
          alias = aliasOf(declaration[3]);
          aliasByName.set(right, alias); // les messages citent l'alias
        } else {
          alias = aliasOf(declaration[2]);
          display = right;
        }
      } else {
        display = unquote(declaration[2]);
        alias = aliasOf(declaration[2]);
      }
      // actor gardé ; les six formes deviennent des types Mermaid 11
      const mermaidKeyword = keyword === 'actor' ? 'actor' : 'participant';
      const config = SHAPE_KEYWORDS.has(keyword)
        ? `@{ "type" : "${ keyword }" }` : '';
      aliasByName.set(display, alias);
      aliasByName.set(unquote(declaration[2]), alias);
      display = mermaidText(display);
      knownAliases.add(alias);
      sequenceSignals++;
      out.push(`${ indent() }${ mermaidKeyword } ${ alias }${ config }`
        + (display === alias ? '' : ` as ${ display }`));
      continue;
    }

    const noteOne = matchSideNote(trimmed);
    if (noteOne !== null) {
      const target = resolve(noteOne[1].trim());
      sequenceSignals++;
      out.push(`${ indent() }Note ${ noteOne[0].toLowerCase() } of `
        + `${ target }: ${ mermaidText(noteOne[2]) }`);
      continue;
    }
    const noteOver = matchOverNote(trimmed);
    if (noteOver !== null) {
      const targets = noteOver[0].split(',')
        .map((part) => resolve(part.trim())).join(',');
      sequenceSignals++;
      out.push(`${ indent() }Note over ${ targets }: `
        + mermaidText(noteOver[1]));
      continue;
    }
    const noteBlockStart = matchNoteBlock(trimmed);
    if (noteBlockStart !== null) {
      const position = noteBlockStart[0] === undefined
        ? 'over'
        : `${ noteBlockStart[0].toLowerCase() } of`;
      const targets = noteBlockStart[1].split(',')
        .map((part) => resolve(part.trim())).join(',');
      sequenceSignals++;
      noteBlock = {
        header: `Note ${ position } ${ targets }`,
        lines: []
      };
      continue;
    }

    if (/^end$/i.test(trimmed)) {
      if (stack.length === 0) {
        throw new UrbanSequenceError(
          'PLANTUML_PARSE_ERROR',
          `« end » sans bloc ouvert (ligne ${ lineNo })`,
          { line: lineNo });
      }
      stack.pop();
      out.push(`${ indent() }end`);
      continue;
    }

    if (/^else\b/i.test(trimmed) || /^option\b/i.test(trimmed)) {
      const label = mermaidText(
        trimmed.replace(/^(else|option)\s*/i, ''));
      const top = stack[stack.length - 1];
      if (top === undefined) {
        throw new UrbanSequenceError(
          'PLANTUML_PARSE_ERROR',
          `« else » hors d'un bloc (ligne ${ lineNo })`,
          { line: lineNo });
      }
      const keyword = top.keyword === 'par'
        ? 'and'
        : (top.keyword === 'critical' || top.keyword === 'group'
          ? 'option'
          : 'else');
      out.push(`${ indentOf(stack.length) }${ keyword }`
        + (label === '' ? '' : ` ${ label }`));
      continue;
    }

    const block = matchBlock(trimmed);
    if (block !== null) {
      const keyword = block[0].toLowerCase();
      const label = mermaidText(block[1] ?? '');
      // group → critical : le libellé est conservé (rect n'en a pas)
      const mermaidKeyword = keyword === 'group' ? 'critical' : keyword;
      out.push(`${ indent() }${ mermaidKeyword }`
        + (label === '' ? '' : ` ${ label }`));
      stack.push({ keyword, line: lineNo });
      sequenceSignals++;
      continue;
    }

    const message = matchPlantUmlMessage(trimmed);
    if (message !== null) {
      const [ source, token, signs, target, shortcut, label ] = message;
      const arrow = arrowOf(token);
      if (arrow !== null) {
        if (signs !== '') {
          warn(lineNo,
            `activation « ${ excerpt(signs) } » sur le message, ignorée`);
        }
        // raccourcis après la cible : `++` active la cible (`+` Mermaid),
        // `--` désactive l'émetteur (`-`) ; création / destruction : non
        let sign = '';
        if (shortcut === '++') {
          sign = '+';
        } else if (shortcut === '--') {
          sign = '-';
        } else if (shortcut !== undefined) {
          warn(lineNo,
            `raccourci « ${ excerpt(shortcut) } » sur le message, ignoré`);
        }
        let from = resolve(source);
        let to = resolve(target);
        if (arrow.reversed) {
          [ from, to ] = [ to, from ];
        }
        if (sign === '-') {
          activations.close(from);
        } else if (sign === '+') {
          activations.open(to, from);
        }
        lastMessage = { from, to };
        sequenceSignals++;
        out.push(`${ indent() }${ from }${ arrow.arrow }${ sign }${ to }: `
          + mermaidText(label ?? ''));
        continue;
      }
    }

    unknownSignals++;
    warn(lineNo, `construction non reconnue : « ${ excerpt(trimmed) } »`);
  }

  if (noteBlock !== null) {
    throw new UrbanSequenceError(
      'PLANTUML_PARSE_ERROR',
      'note multiligne jamais fermée (« end note » manquant)');
  }
  if (stack.length > 0) {
    throw new UrbanSequenceError(
      'PLANTUML_PARSE_ERROR',
      `bloc ouvert ligne ${ stack[stack.length - 1].line } jamais `
      + 'fermé (« end » manquant)',
      { line: stack[stack.length - 1].line });
  }
  if (sequenceSignals === 0) {
    throw new UrbanSequenceError(
      'PLANTUML_PARSE_ERROR',
      'pas un diagramme de séquence PlantUML (aucun participant, '
      + 'message ni bloc de séquence)',
      { line: 1 });
  }

  // un texte massivement incompris est plus sûrement un autre type
  // de diagramme PlantUML (classes, activité…)
  if (unknownSignals > sequenceSignals) {
    throw new UrbanSequenceError(
      'PLANTUML_PARSE_ERROR',
      'pas un diagramme de séquence PlantUML (constructions '
      + 'majoritairement inconnues)',
      { line: 1 });
  }

  const declared = [
    out[0], ...implicitDeclarations.reverse(), ...out.slice(1)
  ];
  const placed = placeSeparators(declared, separators, warn);
  warnings.sort((left, right) => left.line - right.line); // tri stable

  let mermaid = placed.join('\n');
  if (!mermaid.endsWith('\n')) {
    mermaid += '\n';
  }
  return { mermaid, warnings };
}

/** Remplace les marques de séparateur par une note qui couvre tous
 * les participants, du premier au dernier dans l'ordre du dessin.
 * Une note cite le dernier participant : s'il n'était pas déclaré, il
 * passerait devant ceux qui apparaissent plus tard. Les participants
 * implicites sont donc d'abord déclarés (dans leur ordre), avant le
 * premier séparateur : l'ordre ne change pas, ni dans le composant ni
 * dans Mermaid. Sans participant, le séparateur reste non converti. */
function placeSeparators(out: string[],
  separators: Array<{ title: string; line: number }>,
  warn: (line: number, motif: string) => void): string[] {
  if (separators.length === 0) {
    return out;
  }
  const isMark = (line: string) => line.trimStart().startsWith(SEPARATOR_MARK);
  const participantsOf = (lines: string[]) => {
    const parsed = parseSequence(
      lines.filter((line) => !isMark(line)).join('\n') + '\n');
    if (!parsed.ok) {
      return { ids: [], implicit: [] };
    }
    const document = new SequenceDocument(parsed, emptyExtend());
    const ids = document.getModel().participants
      .map((participant) => participant.id);
    return {
      ids,
      implicit: ids.filter((id) => !document.isDeclaredParticipant(id))
    };
  };

  const initial = participantsOf(out);
  let ids = initial.ids;
  let lines = out;
  if (initial.implicit.length > 0) {
    // après la dernière déclaration qui précède le premier séparateur
    const firstMark = out.findIndex(isMark);
    let at = 1;
    for (let i = 1; i < firstMark; i++) {
      if (/^\s*(participant|actor)\s/.test(out[i])) {
        at = i + 1;
      }
    }
    // un nouveau tableau : étaler des milliers de lignes dans les
    // arguments de splice dépassait la pile
    lines = [
      ...out.slice(0, at),
      ...initial.implicit.map((id) => `  participant ${ id }`),
      ...out.slice(at)
    ];
    ids = participantsOf(lines).ids;
  }

  const placed: string[] = [];
  for (const line of lines) {
    if (!isMark(line)) {
      placed.push(line);
      continue;
    }
    const indentation = line.slice(0, line.indexOf(SEPARATOR_MARK));
    const { title, line: lineNo } = separators[
      Number(line.trimStart().slice(SEPARATOR_MARK.length))];
    if (ids.length === 0) {
      warn(lineNo, 'séparateur == sans participant');
      continue;
    }
    const first = ids[0];
    const last = ids[ids.length - 1];
    placed.push(`${ indentation }Note over ${ first }`
      + `${ last === first ? '' : `,${ last }` }: == ${ title } ==`);
  }
  return placed;
}
