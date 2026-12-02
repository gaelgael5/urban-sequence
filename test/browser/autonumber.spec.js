/**
 * Numérotation automatique (contrat : setAutonumber) et mode
 * lecture seule : sélection possible, aucune édition visible.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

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

function click(node) {
  node.dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true
  }));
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

const BASE = 'sequenceDiagram\n'
  + '  participant A\n'
  + '  participant B\n'
  + '  %% @m-un\n'
  + '  A->>B: un\n'
  + '  %% @m-deux\n'
  + '  B-->>A: deux\n';

async function load(mermaid = BASE) {
  element.setSource({ mermaid });
  await until(() => element.shadowRoot.querySelector('svg'));
}

describe('numérotation automatique', () => {
  it('activer puis désactiver rend le Mermaid de départ', async () => {
    await load();
    element.setAutonumber(true);
    expect(element.getSource().mermaid).toContain('  autonumber\n');
    expect(element.getModel().items.map((item) => item.number))
      .toEqual([ 1, 2 ]);
    element.setAutonumber(false);
    expect(element.getSource().mermaid).toBe(BASE);
    expect(element.getModel().autonumber).toBe(false);
  });

  it('start et step : numéros 10, 15… ; step nul ou négatif refusé', async () => {
    await load();
    element.setAutonumber({ start: 10, step: 5 });
    expect(element.getSource().mermaid).toContain('autonumber 10 5');
    expect(element.getModel().items.map((item) => item.number))
      .toEqual([ 10, 15 ]);
    expect(() => element.setAutonumber({ start: 1, step: 0 }))
      .toThrowError();
    expect(() => element.setAutonumber({ start: 1, step: -2 }))
      .toThrowError();
    // step 1 s'écrit sans le pas
    element.setAutonumber({ start: 3, step: 1 });
    expect(element.getSource().mermaid).toContain('autonumber 3\n');
  });

  it('remplace la ligne autonumber existante à sa place', async () => {
    await load('sequenceDiagram\n'
      + '  autonumber\n'
      + '  participant A\n'
      + '  A->>A: x\n');
    element.setAutonumber({ start: 7, step: 2 });
    const lines = element.getSource().mermaid.split('\n');
    expect(lines[1]).toBe('  autonumber 7 2');
    expect(lines.filter((line) =>
      line.trim().startsWith('autonumber')).length).toBe(1);
  });

  it('l’interrupteur de la boîte à outils bascule la numérotation', async () => {
    await load();
    const buttons = () => [ ...element.shadowRoot
      .querySelectorAll('.us-toolbox button') ];
    await until(() => buttons().length > 0);
    const toggle = buttons().find((button) =>
      button.textContent.includes('N° auto'));
    expect(toggle.textContent).toContain('non');
    toggle.click();
    expect(element.getModel().autonumber).toBe(true);
    await until(() => buttons().find((button) =>
      button.textContent.includes('N° auto')).textContent
      .includes('oui'));
    buttons().find((button) =>
      button.textContent.includes('N° auto')).click();
    expect(element.getModel().autonumber).toBe(false);
  });

  it('les numéros apparaissent sur les flèches du dessin', async () => {
    await load();
    element.setAutonumber(true);
    await until(() => element.shadowRoot
      .querySelectorAll('circle.us-number').length === 2);
  });
});

describe('lecture seule', () => {
  it('sélection possible, aucune commande d’édition visible, READONLY partout', async () => {
    await load();
    element.readonly = true;
    await until(() => !element.shadowRoot
      .querySelector('.us-toolbox'));

    click(element.shadowRoot
      .querySelector('g[data-item-id="m-un"]'));
    expect(element.getSelection()[0].id).toBe('m-un');
    // pas de boutons ▲▼ ni de barre Encadrer
    expect(element.shadowRoot.querySelector('.us-move-controls'))
      .toBeNull();
    expect(element.shadowRoot.querySelector('.us-wrap-bar'))
      .toBeNull();
    // la fenêtre s'affiche en lecture : champs non modifiables,
    // pas d'actions de bloc
    const propsWindow = await until(() => element.shadowRoot
      .querySelector('.urban-sequence-props'));
    expect(propsWindow.textContent).toContain('Lecture seule');
    expect(propsWindow.querySelector('.us-block-actions')).toBeNull();

    for (const call of [
      () => element.setAutonumber(true),
      () => element.wrap([ 'm-un' ], 'opt'),
      () => element.insertParticipant({ id: 'C' }),
      () => element.moveDown('m-un')
    ]) {
      try {
        call();
        throw new Error('aurait dû refuser');
      } catch (error) {
        expect(error.code).toBe('READONLY');
      }
    }
  });
});
