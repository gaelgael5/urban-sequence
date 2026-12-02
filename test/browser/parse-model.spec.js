/**
 * Le modèle extrait (contrat, section modele) : participants
 * déclarés et implicites, 8 types de flèches, notes, blocs et
 * branches, autonumber, libellés à caractères spéciaux.
 */

import { describe, expect, it } from 'vitest';

import { parseSequence } from '../../src/model/parse.ts';
import { SequenceDocument } from '../../src/model/document.ts';
import { emptyExtend } from '../../src/model/extend.ts';

import fleches from '../fixtures/roundtrip/04-fleches.mmd?raw';
import blocs from '../fixtures/roundtrip/06-blocs-imbriques.mmd?raw';
import autonumber from '../fixtures/roundtrip/08-autonumber-title.mmd?raw';
import implicites from '../fixtures/roundtrip/13-acteurs-implicites.mmd?raw';
import speciaux from '../fixtures/roundtrip/12-caracteres-speciaux.mmd?raw';

function modelOf(text) {
  const parsed = parseSequence(text);
  expect(parsed.ok, JSON.stringify(parsed)).toBe(true);
  return new SequenceDocument(parsed, emptyExtend()).getModel();
}

describe('getModel', () => {
  it('rend les 8 types de flèches du contrat', () => {
    const model = modelOf(fleches);
    const arrows = model.items
      .filter((item) => item.kind === 'message')
      .map((message) => message.arrow);
    expect(arrows).toEqual([
      'solid', 'dotted', 'solid-arrow', 'dotted-arrow',
      'solid-cross', 'dotted-cross', 'solid-async', 'dotted-async'
    ]);
  });

  it('déclare les participants, y compris implicites, dans l’ordre', () => {
    const model = modelOf(implicites);
    expect(model.participants.map((p) => p.id))
      .toEqual([ 'U', 'Guichet', 'Backoffice' ]);
    expect(model.participants[0].type).toBe('actor');
    expect(model.participants[0].label).toBe('Utilisatrice');
    expect(model.participants[1].type).toBe('participant');
  });

  it('structure les blocs en branches avec les ids des enfants', () => {
    const model = modelOf(blocs);
    const blocks = model.items.filter((item) => item.kind === 'block');
    const types = blocks.map((block) => block.type);
    expect(types).toEqual([ 'loop', 'alt', 'opt', 'par' ]);

    const alt = blocks[1];
    expect(alt.branches.length).toBe(2);
    const par = blocks[3];
    expect(par.branches.length).toBe(3);
    expect(par.branches.map((branch) => branch.label))
      .toEqual([ 'en parallèle', 'aussi', 'encore' ]);
    for (const branch of par.branches) {
      expect(branch.children.length).toBe(1);
    }

    // chaque enfant référencé existe dans items
    const ids = new Set(model.items.map((item) => item.id));
    for (const block of blocks) {
      for (const branch of block.branches) {
        for (const child of branch.children) {
          expect(ids.has(child), child).toBe(true);
        }
      }
    }
  });

  it('numérote selon autonumber (début et pas)', () => {
    const model = modelOf(autonumber);
    expect(model.autonumber).toEqual({ start: 10, step: 5 });
    const numbers = model.items
      .filter((item) => item.kind === 'message')
      .map((message) => message.number);
    expect(numbers).toEqual([ 10, 15 ]);
  });

  it('sans autonumber, number vaut null', () => {
    const model = modelOf(implicites);
    expect(model.autonumber).toBe(false);
    for (const message of model.items.filter((i) => i.kind === 'message')) {
      expect(message.number).toBeNull();
    }
  });

  it('conserve les libellés à caractères spéciaux', () => {
    const model = modelOf(speciaux);
    const labels = model.items
      .filter((item) => item.kind === 'message')
      .map((message) => message.label);
    expect(labels[0]).toBe('prix : 3,50 € ; stock #12');
    expect(labels[1]).toBe("d'accord 👍<br/>à demain");
    const note = model.items.find((item) => item.kind === 'note');
    expect(note.text).toBe('négociation : terminée ; OK #fin');
    expect(note.participants).toEqual([ 'É', 'C' ]);
  });

  it('les ids du texte sont repris, les manquants générés au bon préfixe', () => {
    const model = modelOf(
      'sequenceDiagram\n'
      + '  %% @m-aaaa\n'
      + '  A->>B: avec id\n'
      + '  B-->>A: sans id\n'
      + '  Note over A: une note\n'
    );
    const [ withId, withoutId, note ] = model.items;
    expect(withId.id).toBe('m-aaaa');
    expect(withoutId.id).toMatch(/^m-[a-z0-9]{4,8}$/);
    expect(note.id).toMatch(/^n-[a-z0-9]{4,8}$/);
  });

  it('les ids générés sont déterministes (deux lectures identiques)', () => {
    const text = 'sequenceDiagram\n'
      + '  A->>B: un\n'
      + '  B-->>A: deux\n'
      + '  Note over A: annotation\n'
      + '  alt choix\n'
      + '    A->>B: trois\n'
      + '  end\n';
    const first = modelOf(text).items.map((item) => item.id);
    const second = modelOf(text).items.map((item) => item.id);
    expect(first).toEqual(second);
    expect(new Set(first).size).toBe(first.length);
  });
});
