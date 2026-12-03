/**
 * Références du diagramme entier vers des objets de l'hôte : entrée
 * d'annexe `diagram` (clé `references: [{ cle, type, nom? }]`), écrite
 * par l'hôte avec updateDiagram, lue par getModel().extend (contrat :
 * annexe, updateDiagram, comportements.references).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

const MMD = 'sequenceDiagram\n  participant A\n  participant B\n'
  + '  %% @m-1\n  A->>B: commande\n';

const REFS = [
  { cle: 'DOM-COMMANDE', type: 'domaine', nom: 'Domaine Commande' },
  { cle: 'APP-BOUTIQUE', type: 'application' }
];

let element;
beforeEach(() => {
  element = document.createElement('urban-sequence');
  element.style.width = '800px';
  element.style.height = '400px';
  document.body.appendChild(element);
});
afterEach(() => {
  element.remove();
});

function changes() {
  const seen = [];
  element.addEventListener('urban-sequence-change',
    (event) => seen.push(event.detail));
  return seen;
}

describe('références du diagramme', () => {
  it('lus depuis l’annexe : getModel().extend, getSource() inchangé', () => {
    element.setSource({ mermaid: MMD, extend: {
      version: 1, items: {}, diagram: { references: REFS, ossie: { x: 1 } }
    } });
    expect(element.getModel().extend)
      .toEqual({ references: REFS, ossie: { x: 1 } });
    expect(element.getSource().extend.diagram.references).toEqual(REFS);
  });

  it('texte YAML servi tel quel', () => {
    element.setSource({ mermaid: MMD, extend: 'version: 1\n'
      + 'diagram:\n  references:\n    - { cle: DOM-1, type: domaine }\n'
      + 'items: {}\n' });
    expect(element.getModel().extend.references)
      .toEqual([ { cle: 'DOM-1', type: 'domaine' } ]);
  });

  it('sans entrée : extend vide, et pas de clé diagram dans l’annexe', () => {
    expect(element.getModel().extend).toEqual({});
    element.setSource({ mermaid: MMD });
    expect(element.getModel().extend).toEqual({});
    expect('diagram' in element.getSource().extend).toBe(false);
  });

  it('updateDiagram : annexe seule, un événement, annulable et rétablissable', () => {
    element.setSource({ mermaid: MMD });
    const mermaid = element.getSource().mermaid;
    const seen = changes();
    element.updateDiagram({ extend: { references: REFS } });
    expect(seen).toHaveLength(1);
    expect(seen[0].mermaid).toBe(mermaid);
    expect(seen[0].extend.diagram).toEqual({ references: REFS });
    expect(element.getModel().extend.references).toEqual(REFS);
    element.undo();
    expect(element.getModel().extend).toEqual({});
    element.redo();
    expect(element.getModel().extend.references).toEqual(REFS);
  });

  it('fusion clé à clé : les clés de l’hôte restent ; null retire', () => {
    element.setSource({ mermaid: MMD, extend: {
      version: 1, items: {}, diagram: { references: REFS, ossie: 1 }
    } });
    element.updateDiagram({ extend: { references: [ REFS[0] ] } });
    expect(element.getModel().extend)
      .toEqual({ references: [ REFS[0] ], ossie: 1 });
    element.updateDiagram({ extend: { references: null, ossie: null } });
    expect(element.getModel().extend).toEqual({});
    expect('diagram' in element.getSource().extend).toBe(false);
  });

  it('le modèle rendu est une copie : le modifier ne change pas l’annexe', () => {
    element.setSource({ mermaid: MMD, extend: {
      version: 1, items: {}, diagram: { references: [ { ...REFS[0] } ] }
    } });
    element.getModel().extend.references[0].nom = 'modifié dehors';
    expect(element.getModel().extend.references[0].nom).toBe('Domaine Commande');
  });

  it('readonly : READONLY levée et émise, rien ne change', () => {
    element.setSource({ mermaid: MMD });
    element.readonly = true;
    const codes = [];
    element.addEventListener('urban-sequence-error',
      (event) => codes.push(event.detail.code));
    const seen = changes();
    expect(() => element.updateDiagram({ extend: { references: REFS } }))
      .toThrow(expect.objectContaining({ code: 'READONLY' }));
    expect(codes).toEqual([ 'READONLY' ]);
    expect(seen).toHaveLength(0);
    expect(element.getModel().extend).toEqual({});
  });

  it('patch mal formé : TypeError, rien ne change', () => {
    element.setSource({ mermaid: MMD });
    expect(() => element.updateDiagram({ references: REFS }))
      .toThrow(TypeError);
    expect(() => element.updateDiagram(null)).toThrow(TypeError);
    expect(element.getModel().extend).toEqual({});
  });

  it('Mermaid illisible : l’annexe est modifiée quand même, puis gardée une fois le texte corrigé', () => {
    element.setSource({ mermaid: 'pas un diagramme' });
    const seen = changes();
    element.updateDiagram({ extend: { references: REFS } });
    expect(seen).toHaveLength(1);
    expect(seen[0].mermaid).toBe('pas un diagramme');
    expect(element.getSource().extend.diagram.references).toEqual(REFS);
    expect(element.getModel().extend.references).toEqual(REFS);
  });

  it('rien sur le dessin ni dans les exports Mermaid et PlantUML', async () => {
    element.setSource({ mermaid: MMD });
    const before = await element.exportSvg();
    element.updateDiagram({ extend: { references: REFS } });
    expect(await element.exportSvg()).toBe(before);
    expect(element.exportMermaid()).not.toContain('DOM-COMMANDE');
    expect(element.exportPlantUml()).not.toContain('DOM-COMMANDE');
  });
});
