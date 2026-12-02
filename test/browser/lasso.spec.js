/**
 * Sélection au lasso (contrat : comportements.selection.lasso) :
 * glisser depuis le vide trace un rectangle, les éléments entièrement
 * contenus sont sélectionnés ; un bloc contenu est pris seul ; à
 * défaut d'élément, les participants ; Ctrl/Maj ajoute ; un petit
 * glissement reste un clic.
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
let selectEvents;

beforeEach(async () => {
  element = document.createElement('urban-sequence');
  element.style.width = '900px';
  element.style.height = '500px';
  document.body.appendChild(element);
  selectEvents = [];
  element.addEventListener('urban-sequence-select',
    (event) => selectEvents.push(event.detail.items.map((item) => item.id)));
  element.setSource({ mermaid: exemple });
  await until(() => element.shadowRoot.querySelector('svg'));
});

afterEach(() => {
  element.remove();
});

const svg = () => element.shadowRoot.querySelector('svg');
const zone = () =>
  element.shadowRoot.querySelector('.urban-sequence-diagram-zone');
const rectOf = (id) => element.shadowRoot
  .querySelector(`g[data-item-id="${ id }"]`).getBoundingClientRect();
const selected = () => element.getSelection().map((item) => item.id);

function pointer(type, x, y, init = {}) {
  svg().dispatchEvent(new PointerEvent(type, {
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    pointerId: 7,
    isPrimary: true,
    button: 0,
    ...init
  }));
}

/** Glisse de (x1, y1) à (x2, y2), puis le clic que le navigateur
 * envoie au relâchement. */
function drag(x1, y1, x2, y2, init = {}) {
  pointer('pointerdown', x1, y1, init);
  pointer('pointermove', (x1 + x2) / 2, (y1 + y2) / 2, init);
  pointer('pointermove', x2, y2, init);
  pointer('pointerup', x2, y2, init);
  zone().dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true, ...init
  }));
}

/** Lasso autour d'un rectangle écran, avec une marge. */
function lassoAround(rect, margin = 4, init = {}) {
  drag(rect.left - margin, rect.top - margin,
    rect.right + margin, rect.bottom + margin, init);
}

describe('lasso', () => {
  it('un bloc entièrement contenu est sélectionné seul, sans son contenu', () => {
    lassoAround(rectOf('b-2k9d'));
    expect(selected()).toEqual([ 'b-2k9d' ]);
    expect(selectEvents.at(-1)).toEqual([ 'b-2k9d' ]);
  });

  it('des messages contenus dans un bloc non contenu sont sélectionnés', () => {
    const first = rectOf('m-91c2');
    const second = rectOf('m-0b44');
    drag(Math.min(first.left, second.left) - 2, first.top - 2,
      Math.max(first.right, second.right) + 2, second.bottom + 2);
    expect(selected()).toEqual([ 'm-91c2', 'm-0b44' ]);
  });

  it('affiche le rectangle pendant le glissement, plus après', async () => {
    const r = rectOf('m-7f3a');
    pointer('pointerdown', r.left - 4, r.top - 4);
    pointer('pointermove', r.right + 4, r.bottom + 4);
    await until(() => element.shadowRoot.querySelector('.us-lasso'));
    pointer('pointerup', r.right + 4, r.bottom + 4);
    await until(() => !element.shadowRoot.querySelector('.us-lasso'));
    expect(selected()).toEqual([ 'm-7f3a' ]);
  });

  it('Ctrl + lasso ajoute à la sélection', () => {
    element.select([ 'm-7f3a' ]);
    lassoAround(rectOf('b-2k9d'), 4, { ctrlKey: true });
    expect(selected()).toEqual([ 'm-7f3a', 'b-2k9d' ]);
  });

  it('sans élément contenu : les participants dont la boîte est contenue', () => {
    lassoAround(rectOf('C'), 3);
    expect(selected()).toEqual([ 'C' ]);
  });

  it('un petit glissement reste un clic : dans le vide, il désélectionne', () => {
    element.select([ 'm-7f3a' ]);
    const box = svg().getBoundingClientRect();
    drag(box.right - 6, box.bottom - 6, box.right - 4, box.bottom - 5);
    expect(selected()).toEqual([]);
  });

  it('en lecture seule, le lasso sélectionne aussi', () => {
    element.readonly = true;
    lassoAround(rectOf('b-2k9d'));
    expect(selected()).toEqual([ 'b-2k9d' ]);
  });
});
