/**
 * Import et export Mermaid (contrat : importMermaid, exportMermaid)
 * — diagrammes venus d'autres outils, export sans identifiants.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

import exemple from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';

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
  element.style.width = '900px';
  element.style.height = '500px';
  document.body.appendChild(element);
});

afterEach(() => {
  element.remove();
});

/** Exemples de la documentation officielle Mermaid (sequenceDiagram). */
const DOC_EXAMPLES = [
  // mermaid.js.org — exemple d'ouverture
  'sequenceDiagram\n'
  + '    Alice->>John: Hello John, how are you?\n'
  + '    John-->>Alice: Great!\n'
  + '    Alice-)John: See you later!\n',
  // alt / else / opt
  'sequenceDiagram\n'
  + '    Alice->>Bob: Hello Bob, how are you?\n'
  + '    alt is sick\n'
  + '        Bob->>Alice: Not so good :(\n'
  + '    else is well\n'
  + '        Bob->>Alice: Feeling fresh like a daisy\n'
  + '    end\n'
  + '    opt Extra response\n'
  + '        Bob->>Alice: Thanks for asking\n'
  + '    end\n',
  // participants, acteur, notes, loop, autonumber, activations
  'sequenceDiagram\n'
  + '    autonumber\n'
  + '    actor Alice\n'
  + '    participant John\n'
  + '    Note over Alice,John: A typical interaction\n'
  + '    loop Every minute\n'
  + '        John-->Alice: Great!\n'
  + '    end\n'
  + '    activate John\n'
  + '    Alice->>John: Hello John, how are you?\n'
  + '    deactivate John\n'
];

async function waitDiagram() {
  await until(() => element.shadowRoot.querySelector('svg'));
}

describe('import / export Mermaid', () => {
  it('les exemples de la documentation Mermaid s’importent sans perte de texte', async () => {
    for (const text of DOC_EXAMPLES) {
      element.importMermaid(text);
      await waitDiagram();
      // les identifiants sont écrits tout de suite…
      expect(element.getSource().mermaid).toContain('%% @');
      // …et l'export sans identifiants rend exactement l'original
      expect(element.exportMermaid({ withIds: false })).toBe(text);
    }
  });

  it('export sans identifiants puis import : même dessin, nouveaux identifiants', async () => {
    element.setSource({ mermaid: exemple });
    await waitDiagram();
    const before = element.getModel();
    const exported = element.exportMermaid({ withIds: false });
    expect(exported).not.toContain('%% @');

    element.importMermaid(exported);
    const after = element.getModel();
    // même structure…
    expect(after.items.map((item) => item.kind))
      .toEqual(before.items.map((item) => item.kind));
    expect(after.items
      .filter((item) => item.kind === 'message')
      .map((item) => item.label))
      .toEqual(before.items
        .filter((item) => item.kind === 'message')
        .map((item) => item.label));
    // …mais de nouveaux identifiants
    expect(after.items.map((item) => item.id))
      .not.toContain('m-7f3a');
  });

  it('import d’un texte qui n’est pas un sequenceDiagram : NOT_SEQUENCE, courant conservé', async () => {
    element.setSource({ mermaid: exemple });
    await waitDiagram();
    expect(() => element.importMermaid('flowchart TD\n  A --> B\n'))
      .toThrowError();
    try {
      element.importMermaid('flowchart TD\n  A --> B\n');
    } catch (error) {
      expect(error.code).toBe('NOT_SEQUENCE');
    }
    expect(element.getSource().mermaid).toBe(exemple);
  });

  it('l’annexe repart de zéro et les lignes inconnues sont listées', async () => {
    element.setSource({
      mermaid: exemple,
      extend: 'version: 1\nitems:\n  m-7f3a:\n    description: x.\n'
    });
    await waitDiagram();
    const { warnings } = element.importMermaid(
      'sequenceDiagram\n'
      + '  A->>B: ok\n'
      + '  create participant C\n'
      + '  activate B\n'
      + '  deactivate B\n');
    expect(element.getSource().extend).toEqual({ version: 1, items: {} });
    const texts = warnings.map((warning) => warning.message);
    expect(texts.some((message) => message.includes('create participant C')))
      .toBe(true);
    // activate / deactivate sont compris (barres d'activation)
    expect(texts.some((message) => message.includes('activate B')))
      .toBe(false);
  });

  it('import émet urban-sequence-change ; readonly refuse', async () => {
    element.setSource({ mermaid: exemple });
    await waitDiagram();
    let changed = false;
    element.addEventListener('urban-sequence-change',
      () => { changed = true; });
    element.importMermaid('sequenceDiagram\n  A->>B: neuf\n');
    expect(changed).toBe(true);

    element.readonly = true;
    try {
      element.importMermaid('sequenceDiagram\n  A->>B: x\n');
      throw new Error('aurait dû refuser');
    } catch (error) {
      expect(error.code).toBe('READONLY');
    }
  });
});
