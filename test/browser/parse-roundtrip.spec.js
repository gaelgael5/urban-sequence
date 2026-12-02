/**
 * Critère 1 du ticket « Parseur Mermaid » : parse puis write sans
 * modification rend EXACTEMENT le texte d'origine, sur un jeu d'au
 * moins 15 fixtures (ids présents ou absents, indentation
 * irrégulière, commentaires, lignes vides, constructions inconnues,
 * CRLF…).
 */

import { describe, expect, it } from 'vitest';

import { parseSequence } from '../../src/model/parse.ts';
import { SequenceDocument } from '../../src/model/document.ts';
import { emptyExtend } from '../../src/model/extend.ts';

const fixtures = import.meta.glob('../fixtures/roundtrip/*.mmd', {
  query: '?raw',
  import: 'default',
  eager: true
});

describe('réécriture sans perte', () => {
  it('le jeu compte au moins 15 fixtures', () => {
    expect(Object.keys(fixtures).length).toBeGreaterThanOrEqual(15);
  });

  for (const [ path, text ] of Object.entries(fixtures)) {
    const name = path.split('/').pop();
    it(`parse puis write rend exactement ${ name }`, () => {
      const parsed = parseSequence(text);
      expect(parsed.ok, JSON.stringify(parsed)).toBe(true);
      const doc = new SequenceDocument(parsed, emptyExtend());
      expect(doc.write()).toBe(text);
    });
  }
});
