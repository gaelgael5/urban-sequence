/**
 * Déplacer un participant : double-clic dont le second appui est
 * maintenu sur sa boîte, puis glissement horizontal ; au clavier,
 * flèches gauche / droite sur un participant sélectionné.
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

const ABC = 'sequenceDiagram\n'
  + '  participant A as Service A\n'
  + '  participant B\n'
  + '  participant C\n'
  + '  %% @m-1\n'
  + '  A->>B: un\n'
  + '  %% @n-1\n'
  + '  Note over A,B: entre A et B\n'
  + '  %% @b-1\n'
  + '  opt si besoin\n'
  + '    %% @m-2\n'
  + '    B->>C: deux\n'
  + '  end\n';

let element;
let changes;

beforeEach(() => {
  element = document.createElement('urban-sequence');
  element.style.width = '900px';
  element.style.height = '500px';
  document.body.appendChild(element);
  changes = 0;
  element.addEventListener('urban-sequence-change', () => changes++);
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
const box = (id) => root().querySelector(`g[data-item-id="${ id }"]`);
const centre = (id) => {
  const r = box(id).getBoundingClientRect();
  return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
};
const order = () => element.getModel().participants.map((p) => p.id);

function pointer(target, type, x, y) {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true,
    clientX: x, clientY: y, pointerId: 5, isPrimary: true, button: 0
  }));
}

/** Double-clic sur la boîte de `id`, second appui maintenu, glissé
 * jusqu'à l'abscisse `x` (et l'ordonnée `y`), relâché. */
function dragBox(id, x, y) {
  const c = centre(id);
  pointer(box(id), 'pointerdown', c.x, c.y);
  pointer(box(id), 'pointerup', c.x, c.y);
  pointer(box(id), 'pointerdown', c.x, c.y);
  pointer(svg(), 'pointermove', c.x + (x > c.x ? 10 : -10), c.y);
  pointer(svg(), 'pointermove', x, y ?? c.y);
  pointer(svg(), 'pointerup', x, y ?? c.y);
}

const between = (left, right) => (centre(left).x + centre(right).x) / 2;

describe('déplacer un participant', () => {
  it('glisser C entre A et B : ordre A, C, B, messages inchangés', async () => {
    await load(ABC);
    dragBox('C', between('A', 'B'));
    expect(order()).toEqual([ 'A', 'C', 'B' ]);
    const { mermaid } = element.getSource();
    expect(mermaid).toMatch(
      /participant A as Service A\n\s*participant C\n\s*participant B\n/);
    expect(mermaid).toContain('A->>B: un');
    expect(mermaid).toContain('B->>C: deux');
    expect(mermaid).toContain('Note over A,B: entre A et B');
    expect(changes).toBe(1);
    expect(root().querySelectorAll('g[data-item-id]').length)
      .toBeGreaterThan(5); // dessin sans erreur
  });

  it('participant implicite placé en premier : déclaration ajoutée en tête', async () => {
    await load('sequenceDiagram\n  participant A\n  A->>D: vers D\n');
    dragBox('D', centre('A').x - 40);
    expect(order()).toEqual([ 'D', 'A' ]);
    expect(element.getSource().mermaid)
      .toMatch(/sequenceDiagram\n\s*participant D\n\s*participant A\n/);
  });

  it('à sa propre place ou hors du dessin : rien ne change', async () => {
    await load(ABC);
    const before = element.getSource().mermaid;
    dragBox('B', centre('B').x + 15);
    const r = svg().getBoundingClientRect();
    dragBox('B', r.right + 100, r.bottom + 100);
    expect(element.getSource().mermaid).toBe(before);
    expect(changes).toBe(0);
  });

  it('un double-clic relâché sur la boîte édite le nom, sans déplacer', async () => {
    await load(ABC);
    const c = centre('B');
    pointer(box('B'), 'pointerdown', c.x, c.y);
    pointer(box('B'), 'pointerup', c.x, c.y);
    pointer(box('B'), 'pointerdown', c.x, c.y);
    pointer(box('B'), 'pointerup', c.x, c.y);
    box('B').querySelector('text').dispatchEvent(new MouseEvent('dblclick', {
      bubbles: true, composed: true, clientX: c.x, clientY: c.y
    }));
    await until(() => root().querySelector('.us-label-editor'));
    expect(order()).toEqual([ 'A', 'B', 'C' ]);
  });

  it('un appui simple glissé depuis la boîte trace toujours un message', async () => {
    await load(ABC);
    const c = centre('A');
    pointer(box('A'), 'pointerdown', c.x, c.y);
    pointer(svg(), 'pointermove', c.x + 20, c.y + 200);
    pointer(svg(), 'pointermove', centre('C').x, svg().getBoundingClientRect().bottom + 30);
    pointer(svg(), 'pointerup', centre('C').x, svg().getBoundingClientRect().bottom + 30);
    expect(order()).toEqual([ 'A', 'B', 'C' ]);
    expect(element.getModel().items.at(-1).from).toBe('A');
  });

  it('clavier : flèche droite sur un participant sélectionné', async () => {
    await load(ABC);
    element.select([ 'A' ]);
    const wrap = root().querySelector('.urban-sequence-diagram-wrap');
    wrap.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowRight', bubbles: true, composed: true, cancelable: true
    }));
    expect(order()).toEqual([ 'B', 'A', 'C' ]);
    expect(element.getSelection()[0].id).toBe('A');
  });

  it('lecture seule : pas de déplacement ; undo rétablit l’ordre', async () => {
    await load(ABC);
    const before = element.getSource().mermaid;
    dragBox('C', between('A', 'B'));
    element.undo();
    expect(element.getSource().mermaid).toBe(before);
    element.readonly = true;
    dragBox('C', between('A', 'B'));
    expect(order()).toEqual([ 'A', 'B', 'C' ]);
  });

  it('Ctrl (ou Cmd) + glisser l’étiquette : déplace le participant', async () => {
    await load(ABC);
    for (const modifier of [ 'ctrlKey', 'metaKey' ]) {
      const c = centre('C');
      const x = modifier === 'ctrlKey'
        ? between('A', 'B') : centre('A').x - 40;
      const send = (target, type, px) => target.dispatchEvent(
        new PointerEvent(type, { bubbles: true, composed: true,
          cancelable: true, clientX: px, clientY: c.y, pointerId: 6,
          isPrimary: true, button: 0, [modifier]: true }));
      send(box('C'), 'pointerdown', c.x);
      send(svg(), 'pointermove', c.x - 10);
      send(svg(), 'pointermove', x);
      send(svg(), 'pointerup', x);
    }
    expect(order()).toEqual([ 'C', 'A', 'B' ]);
  });

  it('Ctrl + clic sans glisser : ajoute à la sélection, sans déplacer', async () => {
    await load(ABC);
    element.select([ 'A' ]);
    const c = centre('B');
    const init = { bubbles: true, composed: true, cancelable: true,
      clientX: c.x, clientY: c.y, pointerId: 6, isPrimary: true,
      button: 0, ctrlKey: true };
    box('B').dispatchEvent(new PointerEvent('pointerdown', init));
    box('B').dispatchEvent(new PointerEvent('pointerup', init));
    box('B').dispatchEvent(new MouseEvent('click', init));
    expect(order()).toEqual([ 'A', 'B', 'C' ]);
    expect(element.getSelection().map((i) => i.id)).toEqual([ 'A', 'B' ]);
  });
});

