/**
 * Critère 7 : annexe absente → annexe vide ; entrée orpheline →
 * conservée et signalée (ORPHAN_ITEM) ; clés hôte conservées sans
 * être lues ; exposition sur chaque Item (extend).
 */

import { describe, expect, it } from 'vitest';

import { parseSequence } from '../../src/model/parse.ts';
import { SequenceDocument } from '../../src/model/document.ts';
import { emptyExtend, normalizeExtend } from '../../src/model/extend.ts';

import exemple from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';

const EXTEND_YAML = `version: 1
items:
  A:
    description: |
      API **commandes**.
  m-7f3a:
    description: Création de la commande.
    cle-hote: { conservee: true }
  x-disparu:
    description: entrée orpheline.
`;

function docOf(text, extend) {
  const parsed = parseSequence(text);
  expect(parsed.ok, JSON.stringify(parsed)).toBe(true);
  return new SequenceDocument(parsed, extend ?? emptyExtend());
}

describe('annexe .extend.yaml', () => {
  it('absente : annexe vide', () => {
    expect(normalizeExtend(undefined)).toEqual({ version: 1, items: {} });
    expect(normalizeExtend('')).toEqual({ version: 1, items: {} });
    const doc = docOf(exemple);
    expect(doc.getExtend()).toEqual({ version: 1, items: {} });
  });

  it('se charge depuis le texte YAML du fichier', () => {
    const extend = normalizeExtend(EXTEND_YAML);
    expect(extend.version).toBe(1);
    expect(extend.items['m-7f3a'].description)
      .toBe('Création de la commande.');
  });

  it('chaque Item expose son entrée (objet vide sinon)', () => {
    const doc = docOf(exemple, normalizeExtend(EXTEND_YAML));
    const model = doc.getModel();
    const message = model.items.find((item) => item.id === 'm-7f3a');
    expect(message.extend.description).toBe('Création de la commande.');
    const participant = model.participants.find((p) => p.id === 'A');
    expect(participant.extend.description).toContain('API **commandes**');
    const autre = model.items.find((item) => item.id === 'm-91c2');
    expect(autre.extend).toEqual({});
  });

  it('entrée orpheline : conservée et signalée', () => {
    const doc = docOf(exemple, normalizeExtend(EXTEND_YAML));
    const orphans = doc.orphans();
    expect(orphans.length).toBe(1);
    expect(orphans[0].code).toBe('ORPHAN_ITEM');
    expect(orphans[0].id).toBe('x-disparu');
    // jamais supprimée
    expect(doc.getExtend().items['x-disparu'].description)
      .toBe('entrée orpheline.');
  });

  it('les clés hôte sous un item sont conservées sans être lues', () => {
    const doc = docOf(exemple, normalizeExtend(EXTEND_YAML));
    doc.update('m-7f3a', { extend: { description: 'Mise à jour.' } });
    const entry = doc.getExtend().items['m-7f3a'];
    expect(entry.description).toBe('Mise à jour.');
    expect(entry['cle-hote']).toEqual({ conservee: true });
  });

  it('un YAML illisible est refusé avec une erreur claire', () => {
    expect(() => normalizeExtend('version: [1')).toThrowError();
    expect(() => normalizeExtend('- liste\n- pas un objet\n'))
      .toThrowError(/objet/);
  });
});
