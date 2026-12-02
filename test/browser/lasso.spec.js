/**
 * Sélection à la souris : clic au plus près, curseur, et lasso
 * (contrat : comportements.selection.clic et .lasso). Lasso :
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
    // départ à plus de 8 px de la ligne de vie (sinon : tracé)
    drag(Math.min(first.left, second.left) - 16, first.top - 2,
      Math.max(first.right, second.right) + 2, second.bottom + 2);
    expect(selected()).toEqual([ 'm-91c2', 'm-0b44' ]);
  });

  it('affiche le rectangle pendant le glissement, plus après', async () => {
    const r = rectOf('m-7f3a');
    pointer('pointerdown', r.left - 16, r.top - 4);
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
    // départ hors de portée du participant : un appui près de lui
    // tracerait un message (comportements.trace.coexistence)
    lassoAround(rectOf('C'), 35);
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

// ------------------------------------------------------------------
// Clic au plus près et curseur (contrat : comportements.selection.clic)
// ------------------------------------------------------------------

const SIMPLE = 'sequenceDiagram\n'
  + '  participant A\n'
  + '  participant B\n'
  + '  %% @m-un\n'
  + '  A->>B: un\n'
  + '  %% @b-boucle\n'
  + '  loop chaque jour\n'
  + '    %% @m-deux\n'
  + '    B->>A: deux\n'
  + '  end\n';

describe('clic au plus près', () => {
  beforeEach(async () => {
    element.setSource({ mermaid: SIMPLE });
    await until(() => element.shadowRoot
      .querySelector('g[data-item-id="b-boucle"]'));
  });

  const lineOf = (id) => element.shadowRoot
    .querySelector(`g[data-item-id="${ id }"] .us-msg-line`)
    .getBoundingClientRect();
  const frameOf = (id) => element.shadowRoot
    .querySelector(`g[data-item-id="${ id }"] .us-block`)
    .getBoundingClientRect();
  /** Clic sur le fond du dessin (pas sur un élément), à un point
   * donné. */
  const clickAt = (x, y) => svg().dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y
  }));

  it('un clic à côté d’une flèche sélectionne cette flèche', () => {
    const line = lineOf('m-un');
    clickAt((line.left + line.right) / 2, line.bottom + 7);
    expect(selected()).toEqual([ 'm-un' ]);
  });

  it('dans un cadre, le message proche l’emporte sur le cadre', () => {
    const line = lineOf('m-deux');
    clickAt((line.left + line.right) / 2, line.bottom + 7);
    expect(selected()).toEqual([ 'm-deux' ]);
  });

  it('près du bord du cadre, c’est le cadre', () => {
    const frame = frameOf('b-boucle');
    const line = lineOf('m-deux');
    clickAt(frame.left + 3, line.top);
    expect(selected()).toEqual([ 'b-boucle' ]);
  });

  it('loin de tout, le clic désélectionne', () => {
    element.select([ 'm-un' ]);
    const box = svg().getBoundingClientRect();
    clickAt(box.right + 300, box.top + 5);
    expect(selected()).toEqual([]);
  });

  it('au survol d’un élément cliquable : curseur main et surlignage', () => {
    const line = lineOf('m-un');
    pointer('pointermove', (line.left + line.right) / 2, line.bottom + 7);
    expect(zone().style.cursor).toBe('pointer');
    expect(element.shadowRoot.querySelector('g.us-hover')
      .getAttribute('data-item-id')).toBe('m-un');
    const box = svg().getBoundingClientRect();
    pointer('pointermove', box.right + 300, box.top + 5);
    expect(zone().style.cursor).toBe('');
    expect(element.shadowRoot.querySelector('g.us-hover')).toBeNull();
  });
});
