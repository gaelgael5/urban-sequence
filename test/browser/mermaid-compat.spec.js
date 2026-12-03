/**
 * Compatibilité Mermaid 11 (contrat : import_export.mermaid) : le
 * texte exporté est accepté par Mermaid 11 (dépendance de test
 * seulement) ; « ; » écrit `#59;`, codes `#nn;` décodés ; export avec
 * types de participants ; relecture de `participant A@{ … } as Nom`.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import mermaid from 'mermaid';

import '../../src/index.ts';

const fixtures = import.meta.glob('../fixtures/roundtrip/*.mmd', {
  query: '?raw', import: 'default', eager: true
});

beforeAll(() => {
  mermaid.initialize({ startOnLoad: false });
});

/** Accepté par le vrai Mermaid 11 (lève sinon, avec le message). */
async function acceptedByMermaid(text) {
  await expect(mermaid.parse(text)).resolves.toBeTruthy();
}

function mount(mermaidText, extend) {
  const element = document.createElement('urban-sequence');
  document.body.appendChild(element);
  element.setSource({ mermaid: mermaidText, extend });
  return element;
}

describe('compatibilité Mermaid 11', () => {
  for (const [ path, text ] of Object.entries(fixtures)) {
    const name = path.split('/').pop();
    it(`export accepté par Mermaid 11 : ${ name }`, async () => {
      const element = mount(text);
      await acceptedByMermaid(element.exportMermaid());
      await acceptedByMermaid(element.exportMermaid({ withIds: false }));
      await acceptedByMermaid(element.exportMermaid({ withTypes: true }));
      element.remove();
    });
  }

  it('un « ; » saisi s’écrit #59; et se relit « ; »', async () => {
    const element = mount('sequenceDiagram\n  %% @m-1\n  A->>B: un\n');
    element.update('m-1', { label: 'prix ; stock' });
    const { mermaid: text } = element.getSource();
    expect(text).toContain('A->>B: prix #59; stock');
    expect(element.getModel().items[0].label).toBe('prix ; stock');
    await acceptedByMermaid(text);
    element.remove();
  });

  it('codes #nn; décodés dans le modèle, texte réécrit sans perte', () => {
    const text = fixtures['../fixtures/roundtrip/19-mermaid11-types-codes.mmd'];
    const element = mount(text);
    const model = element.getModel();
    expect(model.items.find((i) => i.id === 'm-e1').label)
      .toBe('prix ; stock #12 ♥');
    expect(model.participants.map((p) => [ p.id, p.label ])).toEqual([
      [ 'B', 'Base de données' ], [ 'Q', 'Q' ], [ 'C', 'Client ; web' ]
    ]);
    expect(element.getSource().mermaid).toBe(text);
    element.update('B', { label: 'Base principale' });
    expect(element.getSource().mermaid)
      .toContain('participant B@{ "type" : "database" } as Base principale');
    element.remove();
  });

  it('export avec types : icône « database » → @{ "type" : "database" }', async () => {
    const element = mount('sequenceDiagram\n  participant A as API\n  A->>D: x\n',
      { version: 1, items: { D: { icon: 'database' }, A: { icon: 'serveur' } } });
    const text = element.exportMermaid({ withTypes: true, withIds: false });
    expect(text).toContain('participant D@{ "type" : "database" }');
    expect(text).toContain('participant A as API');
    expect(text).not.toContain('serveur');
    await acceptedByMermaid(text);
    // le document courant n'est pas modifié
    expect(element.getSource().mermaid).not.toContain('@{');
    element.remove();
  });

  it('une fixture avec « ; » brut s’exporte quand même valide', async () => {
    const text = fixtures['../fixtures/roundtrip/12-caracteres-speciaux.mmd'];
    await expect(mermaid.parse(text)).rejects.toBeTruthy();
    const element = mount(text);
    expect(element.exportMermaid()).toContain('#59;');
    expect(element.getSource().mermaid).toBe(text); // stockage sans perte
    element.remove();
  });
});
