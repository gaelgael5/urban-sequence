/**
 * Barres d'activation : dessin (raccourcis + / - et lignes activate /
 * deactivate, imbrication, barre jamais fermée), création en tirant
 * verticalement sur une ligne de vie, sélection au clic et
 * suppression. Ossie ne reçoit rien : tout vit dans le diagramme.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

import activations from '../fixtures/roundtrip/09-activations.mmd?raw';

async function until(condition, { timeout = 15000, step = 30 } = {}) {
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

const TROIS = 'sequenceDiagram\n  participant A\n  participant B\n'
  + '  %% @m-1\n  A->>B: un\n  %% @m-2\n  B-->>A: deux\n'
  + '  %% @m-3\n  A->>B: trois\n';

let element;
let errors;
beforeEach(() => {
  element = document.createElement('urban-sequence');
  element.style.width = '800px';
  element.style.height = '500px';
  document.body.appendChild(element);
  errors = [];
  element.addEventListener('urban-sequence-error',
    (event) => errors.push(event.detail.code));
});
afterEach(() => {
  element.remove();
});

async function load(mermaid) {
  element.setSource({ mermaid });
  await until(() => element.shadowRoot.querySelector('svg'));
}

const root = () => element.shadowRoot;
const svg = () => root().querySelector('svg');
const bars = () => [ ...root().querySelectorAll('rect.us-activation') ];
const lifeX = (id) => {
  const r = root().querySelector(`g[data-item-id="${ id }"]`)
    .getBoundingClientRect();
  return (r.left + r.right) / 2;
};
const lineY = (id) => root()
  .querySelector(`g[data-item-id="${ id }"] .us-msg-line`)
  .getBoundingClientRect().top;
function pointer(type, x, y) {
  svg().dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true,
    clientX: x, clientY: y, pointerId: 4, isPrimary: true, button: 0
  }));
}
/** Tire verticalement le long de la ligne de vie de `id`. */
function dragDown(id, y1, y2) {
  const x = lifeX(id);
  pointer('pointerdown', x, y1);
  pointer('pointermove', x, y1 + 12);
  pointer('pointermove', x + 2, y2);
  pointer('pointerup', x + 2, y2);
  root().querySelector('.urban-sequence-diagram-zone').dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true,
      clientX: x + 2, clientY: y2 }));
}
const key = (name) => root().querySelector('.urban-sequence-diagram-wrap')
  .dispatchEvent(new KeyboardEvent('keydown', {
    key: name, bubbles: true, composed: true, cancelable: true
  }));

describe('barres d’activation', () => {
  it('raccourcis + / - et lignes activate / deactivate : deux barres sur B', async () => {
    await load(activations);
    await until(() => bars().length === 2);
    expect(bars().every((bar) =>
      bar.getAttribute('data-participant-bar') === 'B')).toBe(true);
    expect(element.getSource().mermaid).toBe(activations);
  });

  it('activations imbriquées : barres empilées et décalées', async () => {
    await load('sequenceDiagram\n  A->>B: un\n  activate B\n  A->>B: deux\n'
      + '  activate B\n  A->>B: trois\n  deactivate B\n  A->>B: quatre\n'
      + '  deactivate B\n');
    await until(() => bars().length === 2);
    const [ x1, x2 ] = bars().map((bar) => Number(bar.getAttribute('x')))
      .sort((a, b) => a - b);
    expect(x2).toBeGreaterThan(x1);
  });

  it('une activation jamais fermée va jusqu’en bas de la ligne de vie', async () => {
    await load('sequenceDiagram\n  A->>+B: un\n  A->>B: deux\n');
    const bar = await until(() => bars()[0]);
    const lifeline = root().querySelector('[data-participant="B"]');
    expect(Number(bar.getAttribute('y')) + Number(bar.getAttribute('height')))
      .toBeCloseTo(Number(lifeline.getAttribute('y2')), 0);
  });

  it('deactivate sans activation : avertissement, dessin, texte gardé', async () => {
    const text = 'sequenceDiagram\n  A->>B: un\n  deactivate B\n';
    await load(text);
    expect(errors).toContain('UNMATCHED_DEACTIVATE');
    expect(bars().length).toBe(0);
    expect(element.getSource().mermaid).toBe(text);
  });

  it('tirer verticalement sur une ligne de vie crée une barre, pas une flèche', async () => {
    await load(TROIS);
    const before = element.getModel().items.length;
    dragDown('B', lineY('m-1') + 3, lineY('m-3') - 4);
    const { mermaid } = element.getSource();
    expect(mermaid).toMatch(/A->>B: un\n\s*activate B\n/);
    expect(mermaid).toMatch(/A->>B: trois\n\s*deactivate B\n/);
    expect(element.getModel().items.length).toBe(before);
    await until(() => bars().length === 1);
  });

  it('un geste court : la barre va jusqu’au message suivant', async () => {
    await load(TROIS);
    dragDown('A', lineY('m-2') - 10, lineY('m-2') + 12);
    expect(element.getSource().mermaid)
      .toMatch(/B-->>A: deux\n\s*activate A\n[\s\S]*A->>B: trois\n\s*deactivate A/);
  });

  it('clic sur une barre puis Suppr : retirée (lignes ou raccourcis) ; undo la rend', async () => {
    await load(activations);
    await until(() => bars().length === 2);
    const before = element.getSource().mermaid;
    for (let i = 0; i < 2; i++) {
      bars()[0].dispatchEvent(new MouseEvent('click',
        { bubbles: true, composed: true }));
      await until(() => root().querySelector('rect.us-activation-selected'));
      key('Delete');
      await until(() => bars().length === 1 - i);
    }
    const { mermaid } = element.getSource();
    expect(mermaid).not.toMatch(/activate|->>\+|-->>-/);
    expect(mermaid).toContain('A->>B: avec activation');
    element.undo();
    element.undo();
    expect(element.getSource().mermaid).toBe(before);
  });

  it('lecture seule : barres dessinées, ni création ni suppression', async () => {
    await load(activations);
    element.readonly = true;
    await until(() => bars().length === 2);
    const before = element.getSource().mermaid;
    bars()[0].dispatchEvent(new MouseEvent('click',
      { bubbles: true, composed: true }));
    key('Delete');
    dragDown('A', 60, 200);
    expect(element.getSource().mermaid).toBe(before);
  });
});
