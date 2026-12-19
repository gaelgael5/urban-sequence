/**
 * Lecture en temps linéaire des lignes de participant, de note, de
 * message, de bloc et de branche (src/model/lines.ts).
 *
 * Les anciennes expressions restent ici comme référence, avec « . »
 * écrit [^\n] : elles lisent alors la ligne comme le parseur Python.
 * Les nouvelles fonctions doivent rendre les mêmes groupes sur toutes
 * les lignes courtes d'un petit alphabet piégeux, puis sur des lignes
 * tirées au hasard. Les lignes piégées, qui bloquaient la lecture
 * plusieurs minutes, se lisent maintenant en une fraction de seconde.
 */

import { describe, expect, it } from 'vitest';

import {
  BLOCK_OPEN_RE,
  BRANCH_RE,
  matchMessage,
  matchNote,
  matchParticipant
} from '../../src/model/lines.ts';
import { parseSequence } from '../../src/model/parse.ts';

const ANY = '[^\\n]';
const REFERENCE = {
  participant: new RegExp(
    String.raw`^(\s*)(participant|actor)\s+(${ ANY }+?)(@\{[^}]*\})?`
    + String.raw`(?:\s+as\s+(${ ANY }+?))?\s*$`),
  note: new RegExp(
    String.raw`^((\s*)[Nn]ote\s+(left of|right of|over)\s+(${ ANY }+?))`
    + String.raw`\s*:\s?([^\r]*)\r?$`, 'i'),
  message: new RegExp(
    String.raw`^((\s*)(${ ANY }+?)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))`
    + String.raw`\s*([+-]?)\s*(${ ANY }+?))\s*:\s?([^\r]*)\r?$`),
  block: new RegExp(
    String.raw`^(\s*)(alt|opt|loop|par|critical|break|rect)`
    + String.raw`(?:\s+(${ ANY }*?))?\s*$`),
  branch: new RegExp(
    String.raw`^(\s*)(else|and|option)(?:\s+(${ ANY }*?))?\s*$`)
};

function linear(kind, line) {
  if (kind === 'participant') {
    const found = matchParticipant(line);
    return found && [
      found.indent, found.keyword, found.alias, found.config, found.label
    ];
  }
  if (kind === 'note') {
    const found = matchNote(line);
    return found && [
      found.left, found.indent, found.position, found.participants,
      found.text
    ];
  }
  if (kind === 'message') {
    const found = matchMessage(line);
    return found && [
      found.left, found.indent, found.source, found.arrow,
      found.activation, found.target, found.label
    ];
  }
  const found = (kind === 'block' ? BLOCK_OPEN_RE : BRANCH_RE).exec(line);
  return found && found.slice(1);
}

/** Les lignes dont la lecture diffère de la référence (au plus 5). */
function differences(kind, lines) {
  const found = [];
  for (const line of lines) {
    const before = REFERENCE[kind].exec(line);
    const expected = before && before.slice(1);
    const actual = linear(kind, line);
    if (JSON.stringify(actual) !== JSON.stringify(expected)
      || (actual === null) !== (expected === null)) {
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
  [ 'message', [ '', ' ', 'a' ], ' \ra->:+x', 5 ],
  [ 'message', [ 'a-', ' -', 'a->' ], ' \r>:-+a', 5 ],
  [ 'note', [ 'note over', 'note over ', 'Note left of  ' ], ' \ra:,', 6 ],
  [ 'participant', [ 'participant', 'actor  ' ], ' as@{}\r', 6 ],
  [ 'participant', [ 'participant A', 'participant A as' ], ' as@{}', 6 ],
  [ 'block', [ 'alt', ' opt' ], ' \rax\u2028', 5 ],
  [ 'branch', [ 'else', ' and' ], ' \rax\u2028', 5 ]
];

const COMMON = [ ' ', ' ', '  ', '\t', '\r', '\u2028', '\u00a0', 'a', 'B',
  'é', ':', ': ', ',', 'x' ];
const RANDOM = {
  participant: [ [ 'participant', 'actor', ' participant' ],
    [ ...COMMON, 'as', ' as ', '@', '{', '}', '@{', '@{ }' ] ],
  note: [ [ 'note over', 'Note left of', ' note right of', 'note' ],
    [ ...COMMON, 'over', 'left of', 'right of', 'A,B', '#59;' ] ],
  message: [ [ '', ' ', 'A' ],
    [ ...COMMON, '-', '>', '>>', '->', '->>', '-->', '-->>', '--x', '-x',
      '--)', '-)', ')', '+', '<', '<<' ] ],
  block: [ [ 'alt', ' opt', 'loop' ], [ ...COMMON, 'alt', 'end' ] ],
  branch: [ [ 'else', ' and', 'option' ], [ ...COMMON, 'else', 'end' ] ]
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
    const size = Math.floor(random() * 11);
    for (let token = 0; token < size; token++) {
      line += pick(tokens);
    }
    yield line;
  }
}

describe('lignes lues en temps linéaire', () => {
  for (const [ kind, heads, alphabet, depth ] of EXHAUSTIVE) {
    it(`${ kind } : toutes les lignes courtes de « ${ JSON.stringify(alphabet) } » `
      + 'se lisent comme avant', () => {
      expect(differences(kind, allLines(heads, [ ...alphabet ], depth)))
        .toEqual([]);
    });
  }

  for (const kind of Object.keys(RANDOM)) {
    it(`${ kind } : des lignes tirées au hasard se lisent comme avant`, () => {
      expect(differences(kind, randomLines(kind, 20000))).toEqual([]);
    });
  }

  const SIZE = 200000;
  const TRAPS = [
    `  A -> ${ ' '.repeat(SIZE) }B`,
    `  A${ ' '.repeat(SIZE) }->B`,
    `  A->>B${ ' '.repeat(SIZE) }x`,
    `  A${ '-'.repeat(SIZE) }: x`,
    `  A->>B: x${ '\r:'.repeat(SIZE / 2) }y`,
    `  note over ${ ' '.repeat(SIZE) }A`,
    `  note over A${ ' '.repeat(SIZE) }B`,
    `  participant A${ ' '.repeat(SIZE) }B`,
    `  participant A${ '@{'.repeat(SIZE / 2) }`,
    `  participant A${ ' @{} B'.repeat(SIZE / 6) }`,
    `  participant A as${ ' '.repeat(SIZE) }x`,
    `  alt ${ ' '.repeat(SIZE) }x${ ' '.repeat(SIZE) }y\n  end`
  ];

  for (const line of TRAPS) {
    it(`une ligne piégée se lit en moins d'une seconde : ${ JSON.stringify(line.slice(0, 16)) }`, () => {
      const started = performance.now();
      const parsed = parseSequence(`sequenceDiagram\n${ line }`);
      expect(parsed.ok).toBe(true);
      expect(performance.now() - started).toBeLessThan(1000);
    });
  }
});
