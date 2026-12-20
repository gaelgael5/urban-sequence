/**
 * Import PlantUML en temps linéaire (src/convert/plantUmlLines.ts et
 * src/convert/fromPlantUml.ts).
 *
 * Les anciennes expressions restent ici comme référence. Les nouvelles
 * fonctions doivent rendre les mêmes groupes sur toutes les lignes
 * courtes d'un petit alphabet piégeux, puis sur des lignes tirées au
 * hasard. Les lignes piégées, qui bloquaient la conversion (et
 * l'onglet qui affichait le fichier) plusieurs minutes, se convertissent
 * maintenant en une fraction de seconde, de même que les fichiers dont
 * le coût croissait avec le carré du nombre de lignes.
 */

import { describe, expect, it } from 'vitest';

import { fromPlantUml } from '../../src/index.ts';
import {
  matchBlock,
  matchNoteBlock,
  matchOverNote,
  matchPlantUmlMessage,
  matchSeparator,
  matchSideNote,
  matchTitle,
  trimUnderscores
} from '../../src/convert/plantUmlLines.ts';

const NAME = '(?:"[^"]+"|[^\\s":]+)';
const REFERENCE = {
  message: new RegExp(
    `^(${ NAME })\\s*(<<--|<<-|-->>|-->x|-->o|-->|->>|->x|->o|->`
    + `|x--|x-|o<--|o<-|<--|<-|--x|-x|-\\\\|-/`
    + `|-\\[#[^\\]]*\\]>|--\\[#[^\\]]*\\]>)`
    + `\\s*([+*!-]*)\\s*(${ NAME })\\s*(\\+\\+|--|\\*\\*|!!)?`
    + `\\s*(?::\\s*(.*))?$`),
  side: /^[hr]?note\s+(left|right)\s+of\s+(.+?)\s*:\s*(.*)$/i,
  over: /^[hr]?note\s+over\s+(.+?)\s*:\s*(.*)$/i,
  noteBlock: /^[hr]?note\s+(?:(left|right)\s+of|over)\s+(.+?)\s*$/i,
  block: /^(alt|opt|loop|par|break|critical|group)(?:\s+(.*?))?\s*$/i,
  separator: /^==\s*(.*?)\s*==$/,
  title: /^title\s+(.+)$/i
};

const LINEAR = {
  message: matchPlantUmlMessage,
  side: matchSideNote,
  over: matchOverNote,
  noteBlock: matchNoteBlock,
  block: matchBlock,
  separator: (line) => {
    const title = matchSeparator(line);
    return title === null ? null : [ title ];
  },
  title: (line) => {
    const title = matchTitle(line);
    return title === null ? null : [ title ];
  }
};

/** Les lignes dont la lecture diffère de la référence (au plus 5). */
function differences(kind, lines) {
  const found = [];
  for (const line of lines) {
    const before = REFERENCE[kind].exec(line);
    const expected = before && before.slice(1);
    const actual = LINEAR[kind](line);
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      found.push({ line, expected, actual });
      if (found.length === 5) {
        break;
      }
    }
  }
  return found;
}

function* allLines(heads, alphabet, depth) {
  function* tails(size) {
    if (size === 0) {
      yield '';
      return;
    }
    for (const tail of tails(size - 1)) {
      for (const char of alphabet) {
        yield tail + char;
      }
    }
  }
  for (const head of heads) {
    for (let size = 0; size <= depth; size++) {
      yield* Array.from(tails(size), (tail) => head + tail);
    }
  }
}

// (genre, débuts de ligne, alphabet, longueur maximale de la suite)
const EXHAUSTIVE = [
  [ 'message', [ '', 'a', 'a-' ], [ ...' \r"a:->+' ], 5 ],
  [ 'message', [ 'a->', 'a<<--', '"a" -' ], [ ...' \u2028"b:-+*!' ], 5 ],
  [ 'message', [ 'a-[#', 'a' ], [ ...'-[#]> x' ], 5 ],
  [ 'side', [ 'note left of', 'rnote right of a' ], [ ...' \t\r\u2028a:' ], 6 ],
  [ 'over', [ 'note over', 'hnote over a' ], [ ...' \t\r\u2028a:' ], 6 ],
  [ 'noteBlock', [ 'note over', 'note lefT  of' ], [ ...' \t\r\u2028a:' ], 6 ],
  [ 'block', [ 'alt', 'GROUP', 'alter' ], [ ...' \t\r\u2028a:' ], 6 ],
  [ 'separator', [ '' ], [ ...'= \t\r\u2028a' ], 7 ],
  [ 'title', [ 'title', 'TITLE', 'titl' ], [ ...' \t\r\u2028a' ], 7 ]
];

const COMMON = [ ' ', ' ', '  ', '\t', '\r', '\u2028', '\u00a0', 'a', 'B',
  'é', ':', ': ', ',', 'x', 'o' ];
const RANDOM = {
  message: [ [ '', 'a', '"a b"', 'x' ],
    [ ...COMMON, '"', '""', '->', '-->', '->>', '-->>', '<-', '<--', '<<-',
      '<<--', 'x-', 'x--', 'o<-', 'o<--', '-x', '--x', '->x', '-->o',
      '-\\', '-/', '-[#red]>', '--[#a b]>', '-[#', ']>', ']', '+', '++',
      '--', '*', '**', '!', '!!', '-', '>', '<' ] ],
  side: [ [ 'note left of', 'rnote right of', 'note' ],
    [ ...COMMON, '"a"', ' : ' ] ],
  over: [ [ 'note over', 'hnote over', 'note' ], [ ...COMMON, ' : ', 'A,B' ] ],
  noteBlock: [ [ 'note over', 'note left of', 'note' ], [ ...COMMON ] ],
  block: [ [ 'alt', 'loop', 'group' ], [ ...COMMON, 'end' ] ],
  separator: [ [ '==', '=' ], [ ...COMMON, '=', '==' ] ],
  title: [ [ 'title', 'Title' ], [ ...COMMON ] ]
};

/** Générateur pseudo-aléatoire à graine (mulberry32) : tirages rejouables. */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function* randomLines(kind, count) {
  const [ heads, tokens ] = RANDOM[kind];
  const random = seeded(kind.length * 7919);
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let index = 0; index < count; index++) {
    let line = random() < 0.8 ? pick(heads) : '';
    const size = Math.floor(random() * 12);
    for (let token = 0; token < size; token++) {
      line += pick(tokens);
    }
    yield line;
  }
}

function plantuml(...lines) {
  return `@startuml\n${ lines.join('\n') }\n@enduml\n`;
}

/** Durée d'une conversion, en millisecondes (refus compris). */
function timed(text) {
  const started = performance.now();
  try {
    fromPlantUml(text);
  } catch (error) {
    if (error?.code !== 'PLANTUML_PARSE_ERROR') {
      throw error;
    }
  }
  return performance.now() - started;
}

describe('import PlantUML lu en temps linéaire', () => {
  for (const [ kind, heads, alphabet, depth ] of EXHAUSTIVE) {
    it(`${ kind } : toutes les lignes courtes de ${ JSON.stringify(alphabet.join('')) } `
      + 'se lisent comme avant', () => {
      expect(differences(kind, allLines(heads, alphabet, depth)))
        .toEqual([]);
    });
  }

  for (const kind of Object.keys(RANDOM)) {
    it(`${ kind } : des lignes tirées au hasard se lisent comme avant`, () => {
      expect(differences(kind, randomLines(kind, 30000))).toEqual([]);
    });
  }

  it('les `_` du début et de la fin se retirent comme avant', () => {
    for (const line of allLines([ '' ], [ '_', 'a', '.' ], 8)) {
      expect(trimUnderscores(line)).toBe(line.replace(/^_+|_+$/g, ''));
    }
  });

  const SIZE = 200000;
  const spaces = ' '.repeat(SIZE);
  const mixed = ' \t'.repeat(SIZE / 2);
  // chacune bloquait l'ancienne conversion plus de 5 secondes
  const TRAPS = [
    `a -> ${ spaces }"`,
    `a -> b${ spaces }!`,
    `a -> b ${ spaces }:\rx\ry`,
    `a${ '->'.repeat(SIZE / 2) }"`,
    `a${ '->'.repeat(SIZE / 2) }b c`,
    `a${ 'x-'.repeat(SIZE / 2) }"`,
    `a<${ '-'.repeat(SIZE) }"`,
    `a -> ${ '+'.repeat(SIZE) }"`,
    `a${ '-[#'.repeat(SIZE / 3) } !`,
    `"a"${ spaces }->${ spaces }"`,
    `note left of a${ spaces }b`,
    `note left of ${ spaces }"`,
    `note left of a${ spaces }:\rb\rc`,
    `note over a${ spaces }b`,
    `note over${ spaces }a\rb`,
    `alt a${ spaces }b\u0000`,
    `alt a${ mixed }\rb`,
    `== a${ spaces }b`,
    `==${ mixed }:`,
    `title${ spaces }a\rb`,
    `"a${ '_'.repeat(SIZE) }b" -> c`
  ];

  for (const line of TRAPS) {
    it(`une ligne piégée se convertit en moins d'une seconde : ${ JSON.stringify(line.slice(0, 16)) }`, () => {
      expect(timed(plantuml(line, 'a -> b'))).toBeLessThan(1000);
    });
  }

  const LINES = 100000;
  const many = (count, line) => Array.from({ length: count }, (_, i) => line(i));
  const BIG_FILES = {
    'barres ouvertes puis fermées dans l\'ordre': [
      ...many(LINES / 2, (i) => `activate p${ i }`),
      ...many(LINES / 2, (i) => `deactivate p${ i }`)
    ],
    'messages ++ puis -- dans l\'ordre': [
      ...many(LINES / 2, (i) => `a -> p${ i } ++`),
      ...many(LINES / 2, (i) => `p${ i } -> a --`)
    ],
    'noms entre guillemets jamais déclarés':
      many(LINES, (i) => `"p ${ i }" -> "q ${ i }" : m`),
    'blocs imbriqués': [
      ...many(LINES / 2, () => 'alt c'), 'a -> b', ...many(LINES / 2, () => 'end')
    ],
    'participants implicites et un séparateur':
      [ ...many(LINES, (i) => `p${ i } -> q${ i }`), '== fin ==' ]
  };

  for (const [ name, lines ] of Object.entries(BIG_FILES)) {
    it(`${ LINES } lignes se convertissent en moins de 5 secondes : ${ name }`, () => {
      expect(timed(plantuml(...lines))).toBeLessThan(5000);
    });
  }
});

describe('import PlantUML : mêmes résultats sur de petits fichiers', () => {
  it('les noms entre guillemets se déclarent en tête, le plus récent d\'abord', () => {
    const { mermaid } = fromPlantUml(plantuml(
      'participant A',
      '"Un" -> A',
      'A -> "Deux"'));
    expect(mermaid.split('\n').slice(0, 4)).toEqual([
      'sequenceDiagram',
      '  participant Deux as Deux',
      '  participant Un as Un',
      '  participant A'
    ]);
  });

  it('deactivate ferme la dernière barre du participant ; return la plus récente', () => {
    const { mermaid, warnings } = fromPlantUml(plantuml(
      'a -> b',
      'activate b',
      'b -> c',
      'activate c',
      'c -> b',
      'activate b',
      'deactivate b',
      'return fini',
      'return encore',
      'return de trop'));
    expect(mermaid).toContain('  c-->>-b: fini');
    expect(mermaid).toContain('  b-->>-a: encore');
    expect(warnings.map((warning) => warning.line)).toEqual([ 11 ]);
  });

  it('les messages ++ et -- ouvrent et ferment les barres comme avant', () => {
    const { mermaid } = fromPlantUml(plantuml(
      'a -> b ++',
      'b -> c ++',
      'b -> a --',
      'return fin'));
    expect(mermaid).toContain('  c-->>-b: fin');
  });

  it('l\'indentation s\'arrête de croître au-delà de 32 niveaux', () => {
    const depth = 40;
    const { mermaid } = fromPlantUml(plantuml(
      ...Array.from({ length: depth }, () => 'alt c'),
      'a -> b',
      ...Array.from({ length: depth }, () => 'end')));
    const indents = mermaid.split('\n')
      .map((line) => line.length - line.trimStart().length);
    expect(Math.max(...indents)).toBe(64);
    expect(mermaid).toContain(`\n${ ' '.repeat(62) }alt c\n`);
    expect(mermaid).toContain(`\n${ ' '.repeat(64) }a->>b: \n`);
  });
});
