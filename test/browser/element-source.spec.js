/**
 * L'élément <urban-sequence> : setSource / getSource / getModel /
 * update, événements urban-sequence-change et urban-sequence-error,
 * readonly, texte jamais perdu.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

import exemple from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';

const EXTEND_YAML = `version: 1
items:
  m-7f3a:
    description: Création de la commande.
  x-disparu:
    description: orpheline.
`;

async function until(condition, { timeout = 15000, step = 50 } = {}) {
  const start = Date.now();
  for (;;) {
    const value = condition();
    if (value) {
      return value;
    }
    if (Date.now() - start > timeout) {
      throw new Error('condition not met within ' + timeout + 'ms');
    }
    await new Promise((resolve) => setTimeout(resolve, step));
  }
}

let element;

beforeEach(() => {
  element = document.createElement('urban-sequence');
  element.style.width = '800px';
  document.body.appendChild(element);
});

afterEach(() => {
  element.remove();
});

describe('<urban-sequence> : source et modèle', () => {
  it('setSource puis getSource rend le texte et l’annexe tels quels', () => {
    element.setSource({ mermaid: exemple, extend: EXTEND_YAML });
    const source = element.getSource();
    expect(source.mermaid).toBe(exemple);
    expect(source.extend.items['m-7f3a'].description)
      .toBe('Création de la commande.');
    expect(source.extend.items['x-disparu']).toBeDefined();
  });

  it('émet ORPHAN_ITEM pour l’entrée orpheline au chargement', () => {
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail));
    element.setSource({ mermaid: exemple, extend: EXTEND_YAML });
    const orphan = errors.find((detail) => detail.code === 'ORPHAN_ITEM');
    expect(orphan).toBeDefined();
    expect(orphan.id).toBe('x-disparu');
  });

  it('émet DUPLICATE_ID (id et ligne) pour un identifiant en double', () => {
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail));
    element.setSource({
      mermaid: 'sequenceDiagram\n'
        + '  %% @m-dupe\n'
        + '  A->>B: premier\n'
        + '  %% @m-dupe\n'
        + '  B-->>A: second\n'
    });
    const duplicate = errors.find(
      (detail) => detail.code === 'DUPLICATE_ID');
    expect(duplicate).toBeDefined();
    expect(duplicate.id).toBe('m-dupe');
    expect(duplicate.line).toBe(4);
  });

  it('getModel rend participants et items', () => {
    element.setSource({ mermaid: exemple });
    const model = element.getModel();
    expect(model.participants.map((p) => p.id)).toEqual([ 'C', 'A' ]);
    expect(model.items.length).toBe(4);
    expect(model.autonumber).toBe(true);
  });

  it('dessine le diagramme dans son Shadow DOM', async () => {
    element.setSource({ mermaid: exemple });
    await until(() => element.shadowRoot.querySelector('svg'));
  });

  it('update émet urban-sequence-change avec { mermaid, extend }', () => {
    element.setSource({ mermaid: exemple });
    let detail = null;
    element.addEventListener('urban-sequence-change',
      (event) => { detail = event.detail; });
    element.update('m-7f3a', { label: 'Créer la commande (bis)' });
    expect(detail).not.toBeNull();
    expect(detail.mermaid).toContain('C->>A: Créer la commande (bis)');
    expect(detail.extend.version).toBe(1);
  });

  it('readonly : update refuse avec READONLY (erreur levée et émise)', () => {
    element.setSource({ mermaid: exemple });
    element.readonly = true;
    expect(element.hasAttribute('readonly')).toBe(true);
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail));
    expect(() => element.update('m-7f3a', { label: 'x' }))
      .toThrowError();
    expect(errors[0].code).toBe('READONLY');
    // le texte n'a pas bougé
    expect(element.getSource().mermaid).toBe(exemple);
  });

  it('un Mermaid invalide émet PARSE_ERROR et le texte est conservé', async () => {
    const invalide = 'sequenceDiagram\n  alt choix\n    A->>B: x\n';
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail));
    element.setSource({ mermaid: invalide });
    expect(errors[0].code).toBe('PARSE_ERROR');
    expect(errors[0].line).toBe(2);
    expect(element.getSource().mermaid).toBe(invalide);
    await until(() =>
      element.shadowRoot.textContent.includes('PARSE_ERROR'));
  });

  it('un flowchart émet NOT_SEQUENCE', () => {
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail));
    element.setSource({ mermaid: 'flowchart TD\n  A --> B\n' });
    expect(errors[0].code).toBe('NOT_SEQUENCE');
  });

  it('update sur un id inconnu lève et émet UNKNOWN_ID', () => {
    element.setSource({ mermaid: exemple });
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail));
    expect(() => element.update('m-zzzz', { label: 'x' })).toThrowError();
    expect(errors[0].code).toBe('UNKNOWN_ID');
  });
});
