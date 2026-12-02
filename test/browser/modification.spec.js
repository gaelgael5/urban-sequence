/**
 * Critère 2 : après une modification, seul ce qui est touché change
 * dans le texte, plus les identifiants ajoutés. Et « charger puis
 * relire sans modifier rend le texte d'origine » (couvert aussi par
 * parse-roundtrip).
 */

import { describe, expect, it } from 'vitest';

import { parseSequence } from '../../src/model/parse.ts';
import { SequenceDocument } from '../../src/model/document.ts';
import { emptyExtend } from '../../src/model/extend.ts';

import sansIds from '../fixtures/roundtrip/02-sans-ids.mmd?raw';
import avecIds from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';

function docOf(text) {
  const parsed = parseSequence(text);
  expect(parsed.ok, JSON.stringify(parsed)).toBe(true);
  return new SequenceDocument(parsed, emptyExtend());
}

/** Multiset différentiel : lignes de `after` absentes de `before`. */
function addedLines(before, after) {
  const pool = [ ...before ];
  const added = [];
  for (const line of after) {
    const index = pool.indexOf(line);
    if (index === -1) {
      added.push(line);
    } else {
      pool.splice(index, 1);
    }
  }
  return added;
}

describe('modification minimale', () => {
  it('changer un libellé ne touche que sa ligne, plus les ids ajoutés', () => {
    const doc = docOf(sansIds);
    const before = sansIds.split('\n');

    const firstMessage = doc.getModel().items
      .find((item) => item.kind === 'message');
    doc.update(firstMessage.id, { label: 'Créer la commande (bis)' });

    const after = doc.write().split('\n');

    const removed = addedLines(after, before);
    expect(removed).toEqual([ '  C->>A: Créer la commande' ]);

    const added = addedLines(before, after);
    expect(added).toContain('  C->>A: Créer la commande (bis)');
    for (const line of added) {
      if (line !== '  C->>A: Créer la commande (bis)') {
        // les seules autres lignes nouvelles sont des identifiants
        expect(line).toMatch(/^\s*%% @[a-z0-9][a-z0-9-]*$/);
      }
    }
    // tous les items portent désormais leur id dans le texte
    const idLines = after.filter((line) => /^\s*%% @/.test(line));
    expect(idLines.length).toBe(doc.getModel().items.length);
  });

  it('sur un texte déjà identifié, seule la ligne touchée change', () => {
    const doc = docOf(avecIds);
    doc.update('m-7f3a', { label: 'Créer la commande (bis)' });

    const before = avecIds.split('\n');
    const after = doc.write().split('\n');

    expect(addedLines(after, before))
      .toEqual([ '  C->>A: Créer la commande' ]);
    expect(addedLines(before, after))
      .toEqual([ '  C->>A: Créer la commande (bis)' ]);
  });

  it('modifier l’annexe matérialise aussi les identifiants', () => {
    const doc = docOf(sansIds);
    const note = doc.getModel().items[0];
    doc.update(note.id, { extend: { description: 'Depuis le panier.' } });

    const text = doc.write();
    expect(text).toContain(`%% @${ note.id }`);
    expect(doc.getExtend().items[note.id].description)
      .toBe('Depuis le panier.');
  });

  it('un libellé de note se modifie par « text »', () => {
    const doc = docOf(
      'sequenceDiagram\n  Note over A: avant\n  A->>B: x\n');
    const note = doc.getModel().items
      .find((item) => item.kind === 'note');
    doc.update(note.id, { text: 'après' });
    expect(doc.write()).toContain('  Note over A: après');
  });

  it('un id inconnu lève UNKNOWN_ID', () => {
    const doc = docOf(sansIds);
    expect(() => doc.update('m-zzzz', { label: 'x' }))
      .toThrowError(/inconnu/);
    try {
      doc.update('m-zzzz', { label: 'x' });
    } catch (error) {
      expect(error.code).toBe('UNKNOWN_ID');
    }
  });
});
