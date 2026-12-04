/**
 * Tracer un message en tirant d'un participant à un autre (contrat :
 * comportements.trace) : geste disponible quelle que soit toolbox,
 * jamais en lecture seule ; message inséré à la hauteur du
 * relâchement, puis sélectionné.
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
let changes;
let selections;

beforeEach(async () => {
  element = document.createElement('urban-sequence');
  element.style.width = '900px';
  element.style.height = '500px';
  element.toolbox = 'none';
  document.body.appendChild(element);
  element.setSource({ mermaid: exemple });
  await until(() => element.shadowRoot.querySelector('svg'));
  changes = 0;
  selections = [];
  element.addEventListener('urban-sequence-change', () => changes++);
  element.addEventListener('urban-sequence-select',
    (event) => selections.push(event.detail.items.map((item) => item.id)));
});

afterEach(() => {
  element.remove();
});

const root = () => element.shadowRoot;
const svg = () => root().querySelector('svg');
const zone = () => root().querySelector('.urban-sequence-diagram-zone');
/** Abscisse écran de la ligne de vie d'un participant. */
const lifeX = (id) => {
  const r = root().querySelector(`g[data-item-id="${ id }"]`)
    .getBoundingClientRect();
  return (r.left + r.right) / 2;
};
const headerOf = (id) => root()
  .querySelector(`g[data-item-id="${ id }"]`);
const lineOf = (id) => root()
  .querySelector(`g[data-item-id="${ id }"] .us-msg-line`)
  .getBoundingClientRect();
const frameOf = (id) => root()
  .querySelector(`g[data-item-id="${ id }"] .us-block`)
  .getBoundingClientRect();

function pointer(target, type, x, y) {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true,
    clientX: x, clientY: y, pointerId: 3, isPrimary: true, button: 0
  }));
}

/** Tire depuis la boîte du participant `from` jusqu'au point (x, y),
 * puis relâche ; le clic que le navigateur envoie suit. */
function trace(from, x, y, { escape = false } = {}) {
  const box = headerOf(from).getBoundingClientRect();
  const startX = (box.left + box.right) / 2;
  const startY = (box.top + box.bottom) / 2;
  pointer(headerOf(from), 'pointerdown', startX, startY);
  // premier pas déjà à la hauteur visée : l'écart s'ouvre là, comme
  // pour un geste continu
  pointer(svg(), 'pointermove', startX + 20, y);
  pointer(svg(), 'pointermove', x, y);
  if (escape) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  }
  pointer(svg(), 'pointerup', x, y);
  zone().dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y
  }));
}

const lastItem = () => element.getModel().items.at(-1);
/** Sous tout le diagramme : fin du diagramme. */
const bottomY = () => svg().getBoundingClientRect().bottom + 40;

describe('tracer un message', () => {
  it('toolbox="none" : de C vers A crée C->>A, un seul changement, puis la sélection', () => {
    trace('C', lifeX('A'), bottomY());
    const item = lastItem();
    expect(item.kind).toBe('message');
    expect(item.from).toBe('C');
    expect(item.to).toBe('A');
    expect(element.getSource().mermaid)
      .toMatch(new RegExp(`%% @${ item.id }\\n\\s*C->>A: message`));
    expect(changes).toBe(1);
    expect(selections.at(-1)).toEqual([ item.id ]);
    expect(element.getSelection().map((entry) => entry.id))
      .toEqual([ item.id ]);
  });

  it('toolbox="default" : le geste fonctionne aussi', () => {
    element.toolbox = 'default';
    trace('A', lifeX('C'), bottomY());
    expect(lastItem().from).toBe('A');
    expect(lastItem().to).toBe('C');
  });

  it('sorti de la ligne de vie puis revenu dessus : message vers lui-même', () => {
    const box = headerOf('A').getBoundingClientRect();
    const y = bottomY();
    pointer(headerOf('A'), 'pointerdown', (box.left + box.right) / 2,
      (box.top + box.bottom) / 2);
    pointer(svg(), 'pointermove', lifeX('A') + 90, y);
    pointer(svg(), 'pointermove', lifeX('A') + 4, y);
    pointer(svg(), 'pointerup', lifeX('A') + 4, y);
    expect(lastItem().from).toBe('A');
    expect(lastItem().to).toBe('A');
  });

  it('relâché hors de tout participant : rien ne change', () => {
    const before = element.getSource().mermaid;
    trace('C', svg().getBoundingClientRect().right + 200, bottomY());
    expect(element.getSource().mermaid).toBe(before);
    expect(changes).toBe(0);
  });

  it('Échap pendant le geste : rien ne change', () => {
    const before = element.getSource().mermaid;
    trace('C', lifeX('A'), bottomY(), { escape: true });
    expect(element.getSource().mermaid).toBe(before);
    expect(changes).toBe(0);
  });

  it('un clic sans déplacement sélectionne le participant, sans message', () => {
    const before = element.getSource().mermaid;
    const box = headerOf('C').getBoundingClientRect();
    pointer(headerOf('C'), 'pointerdown', box.left + 5, box.top + 5);
    pointer(svg(), 'pointerup', box.left + 5, box.top + 5);
    headerOf('C').dispatchEvent(new MouseEvent('click', {
      bubbles: true, composed: true, cancelable: true
    }));
    expect(element.getSource().mermaid).toBe(before);
    expect(element.getSelection().map((entry) => entry.id)).toEqual([ 'C' ]);
  });

  it('lecture seule : aucun geste, aucune flèche provisoire', async () => {
    element.readonly = true;
    await until(() => !root().querySelector('.us-wrap-bar'));
    const before = element.getSource().mermaid;
    const box = headerOf('C').getBoundingClientRect();
    pointer(headerOf('C'), 'pointerdown', box.left + 5, box.top + 5);
    pointer(svg(), 'pointermove', lifeX('A'), bottomY());
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(root().querySelector('.us-trace')).toBeNull();
    pointer(svg(), 'pointerup', lifeX('A'), bottomY());
    expect(element.getSource().mermaid).toBe(before);
  });

  it('affiche la flèche provisoire pendant le geste, jamais de lasso', async () => {
    const box = headerOf('C').getBoundingClientRect();
    pointer(headerOf('C'), 'pointerdown', box.left + 5, box.top + 5);
    pointer(svg(), 'pointermove', lifeX('A'), bottomY());
    await until(() => root().querySelector('.us-trace'));
    expect(root().querySelector('.us-lasso')).toBeNull();
    pointer(svg(), 'pointerup', lifeX('A'), bottomY());
    await until(() => !root().querySelector('.us-trace'));
  });

  it('relâché entre deux éléments : inséré entre eux, au niveau du diagramme', () => {
    const y = (lineOf('m-7f3a').bottom + frameOf('b-2k9d').top) / 2;
    trace('A', lifeX('C'), y);
    const ids = element.getModel().items.map((item) => item.id);
    const created = element.getSelection()[0].id;
    expect(ids.indexOf(created)).toBe(ids.indexOf('m-7f3a') + 1);
    expect(ids.indexOf('b-2k9d')).toBe(ids.indexOf(created) + 1);
  });

  it('relâché dans la branche « sinon » : il entre dans cette branche', () => {
    const y = (lineOf('m-0b44').bottom + frameOf('b-2k9d').bottom) / 2;
    trace('C', lifeX('A'), y);
    const created = element.getSelection()[0].id;
    const block = element.getModel().items
      .find((item) => item.id === 'b-2k9d');
    expect(block.branches[1].children).toEqual([ 'm-0b44', created ]);
  });

  it('relâché en haut de la première branche : avant son premier message', () => {
    const y = frameOf('b-2k9d').top + 20;
    trace('C', lifeX('A'), y);
    const created = element.getSelection()[0].id;
    const block = element.getModel().items
      .find((item) => item.id === 'b-2k9d');
    expect(block.branches[0].children).toEqual([ created, 'm-91c2' ]);
  });

  it('preventDefault de l’hôte : pas de fenêtre intégrée, apply fonctionne', async () => {
    let apply;
    element.addEventListener('urban-sequence-select', (event) => {
      event.preventDefault();
      apply = event.detail.apply;
    });
    trace('C', lifeX('A'), bottomY());
    expect(root().querySelector('.urban-sequence-props')).toBeNull();
    const created = element.getSelection()[0].id;
    apply(created, { label: 'Payer' });
    expect(element.getSource().mermaid).toContain('C->>A: Payer');
  });

  it('le Mermaid produit se relit sans perte', () => {
    trace('C', lifeX('A'), frameOf('b-2k9d').top + 20);
    const { mermaid } = element.getSource();
    const other = document.createElement('urban-sequence');
    document.body.appendChild(other);
    other.setSource({ mermaid });
    expect(other.getSource().mermaid).toBe(mermaid);
    expect(other.getModel()).toEqual(element.getModel());
    other.remove();
  });

  it('appui maintenu sur la ligne de vie : le dessous s’écarte d’environ 1 cm, relâché sans glisser rien ne change', async () => {
    const before = element.getSource().mermaid;
    const top0 = frameOf('b-2k9d').top;
    const y = (lineOf('m-7f3a').bottom + top0) / 2;
    pointer(svg(), 'pointerdown', lifeX('C'), y);
    await new Promise((resolve) => setTimeout(resolve, 450));
    await until(() => root().querySelector('.us-trace'));
    const shift = frameOf('b-2k9d').top - top0;
    expect(shift).toBeGreaterThan(30);
    expect(shift).toBeLessThan(45);
    pointer(svg(), 'pointerup', lifeX('C'), y);
    zone().dispatchEvent(new MouseEvent('click', {
      bubbles: true, composed: true, cancelable: true,
      clientX: lifeX('C'), clientY: y
    }));
    expect(element.getSource().mermaid).toBe(before);
    expect(changes).toBe(0);
    await until(() => !root().querySelector('.us-trace'));
    expect(Math.abs(frameOf('b-2k9d').top - top0)).toBeLessThan(1);
  });

  it('l’écart suit le pointeur : sous le bloc, le bloc revient à sa place', async () => {
    const top0 = frameOf('b-2k9d').top;
    const bottom0 = frameOf('b-2k9d').bottom;
    const y = (lineOf('m-7f3a').bottom + top0) / 2;
    pointer(svg(), 'pointerdown', lifeX('C'), y);
    pointer(svg(), 'pointermove', lifeX('C') + 10, y);
    await until(() => frameOf('b-2k9d').top - top0 > 30);
    pointer(svg(), 'pointermove', lifeX('C'), bottom0 + 60);
    await until(() => Math.abs(frameOf('b-2k9d').top - top0) < 1);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    pointer(svg(), 'pointerup', lifeX('C'), bottom0 + 60);
  });

  it('appui sur la ligne de vie entre deux éléments puis glissement : inséré à cette place', () => {
    const y = (lineOf('m-7f3a').bottom + frameOf('b-2k9d').top) / 2;
    pointer(svg(), 'pointerdown', lifeX('C'), y);
    pointer(svg(), 'pointermove', lifeX('C') + 20, y + 2);
    pointer(svg(), 'pointermove', lifeX('A'), y + 2);
    pointer(svg(), 'pointerup', lifeX('A'), y + 2);
    const ids = element.getModel().items.map((item) => item.id);
    const created = element.getSelection()[0].id;
    expect(ids.indexOf(created)).toBe(ids.indexOf('m-7f3a') + 1);
    expect(element.getModel().items[ids.indexOf(created)].from).toBe('C');
  });

  /** Message vers lui-même sur la ligne de vie de `id`, l'appui
   * touchant `under` (un élément dessiné par-dessus la ligne). */
  function selfTrace(id, under, y, { ctrlKey = false } = {}) {
    const x = lifeX(id);
    under.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, composed: true, cancelable: true, ctrlKey,
      clientX: x, clientY: y, pointerId: 3, isPrimary: true, button: 0
    }));
    pointer(svg(), 'pointermove', x + 90, y);
    pointer(svg(), 'pointermove', x + 4, y);
    pointer(svg(), 'pointerup', x + 4, y);
  }

  const separatorOf = (id) => root()
    .querySelector(`g[data-item-id="${ id }"] .us-separator`);

  it('appui sur le séparateur d’un bloc, sur une ligne de vie : le cadre ne masque pas la ligne', () => {
    const separator = separatorOf('b-2k9d');
    const y = separator.getBoundingClientRect().top;
    selfTrace('C', separator, y);
    const created = element.getSelection()[0].id;
    const message = element.getModel().items
      .find((item) => item.id === created);
    expect(message.from).toBe('C');
    expect(message.to).toBe('C');
    // dans le bloc, à la frontière des deux branches
    const block = element.getModel().items
      .find((item) => item.id === 'b-2k9d');
    expect(block.branches.flatMap((branch) => branch.children))
      .toContain(created);
  });

  it('Ctrl + appui sur le cadre d’un bloc : trace un message, ne déplace pas le participant', () => {
    const separator = separatorOf('b-2k9d');
    selfTrace('C', separator, separator.getBoundingClientRect().top,
      { ctrlKey: true });
    expect(element.getModel().participants.map((entry) => entry.id))
      .toEqual([ 'C', 'A' ]);
    const created = element.getSelection()[0].id;
    const message = element.getModel().items
      .find((item) => item.id === created);
    expect([ message.from, message.to ]).toEqual([ 'C', 'C' ]);
  });

  it('un clic sur le séparateur près d’une ligne de vie sélectionne toujours le bloc', () => {
    const before = element.getSource().mermaid;
    const separator = separatorOf('b-2k9d');
    const y = separator.getBoundingClientRect().top;
    pointer(separator, 'pointerdown', lifeX('C'), y);
    pointer(svg(), 'pointerup', lifeX('C'), y);
    separator.dispatchEvent(new MouseEvent('click', {
      bubbles: true, composed: true, cancelable: true,
      clientX: lifeX('C'), clientY: y
    }));
    expect(element.getSource().mermaid).toBe(before);
    expect(element.getSelection().map((entry) => entry.id))
      .toEqual([ 'b-2k9d' ]);
  });

  it('zone colorée (rect rgb) : son fond ne masque pas les lignes de vie', async () => {
    element.setSource({ mermaid: [
      'sequenceDiagram',
      '  participant C as Client',
      '  participant A as API',
      '  %% @m-1',
      '  C->>A: avant',
      '  %% @b-z',
      '  rect rgb(200, 220, 255)',
      '    %% @m-2',
      '    C->>A: dans la zone',
      '  end'
    ].join('\n') });
    await until(() => root().querySelector('g[data-item-id="b-z"]'));
    const zoneRect = root().querySelector('g[data-item-id="b-z"] .us-block');
    const y = zoneRect.getBoundingClientRect().bottom - 6;
    selfTrace('A', zoneRect, y);
    const created = element.getSelection()[0].id;
    const block = element.getModel().items
      .find((item) => item.id === 'b-z');
    expect(block.branches[0].children).toEqual([ 'm-2', created ]);
    const message = element.getModel().items
      .find((item) => item.id === created);
    expect([ message.from, message.to ]).toEqual([ 'A', 'A' ]);
  });

  /** Appui sur la ligne de vie de `id` à l'ordonnée y, puis
   * parcours des points (écart horizontal, écart vertical) ; rend la
   * fonction de relâchement au dernier point. */
  function pressAndMove(id, y, steps) {
    const x = lifeX(id);
    pointer(svg(), 'pointerdown', x, y);
    let last = [ x, y ];
    for (const [ dx, dy ] of steps) {
      last = [ x + dx, y + dy ];
      pointer(svg(), 'pointermove', last[0], last[1]);
    }
    return () => pointer(svg(), 'pointerup', last[0], last[1]);
  }

  const betweenFirstMessageAndBlock = () =>
    (lineOf('m-7f3a').bottom + frameOf('b-2k9d').top) / 2;

  it('message vers lui-même : sortir d’environ 2 cm sur le côté puis revenir suffit, même en descendant', () => {
    const release = pressAndMove('C', betweenFirstMessageAndBlock(),
      [ [ 12, 8 ], [ 28, 20 ], [ 4, 34 ] ]);
    release();
    const created = element.getSelection()[0].id;
    const message = element.getModel().items
      .find((item) => item.id === created);
    expect([ message.from, message.to ]).toEqual([ 'C', 'C' ]);
    expect(element.getSource().mermaid).not.toContain('activate C');
  });

  it('message vers lui-même : relâché juste à côté de la ligne, sans revenir dessus', () => {
    const release = pressAndMove('A', betweenFirstMessageAndBlock(),
      [ [ 12, 0 ], [ 28, 6 ] ]);
    release();
    const created = element.getSelection()[0].id;
    const message = element.getModel().items
      .find((item) => item.id === created);
    expect([ message.from, message.to ]).toEqual([ 'A', 'A' ]);
  });

  it('le seuil ne dépend pas de la largeur de la boîte du participant', async () => {
    element.setSource({ mermaid: [
      'sequenceDiagram',
      '  participant L as Service de facturation des commandes clients',
      '  participant B as B',
      '  %% @m-1',
      '  L->>B: un',
      '  %% @m-2',
      '  B->>L: deux'
    ].join('\n') });
    await until(() => root().querySelector('g[data-item-id="m-2"]'));
    const box = headerOf('L').getBoundingClientRect();
    expect(box.width).toBeGreaterThan(120);
    const y = (lineOf('m-1').bottom + lineOf('m-2').top) / 2;
    const release = pressAndMove('L', y, [ [ 14, 4 ], [ 30, 10 ], [ 3, 16 ] ]);
    release();
    const created = element.getSelection()[0].id;
    const message = element.getModel().items
      .find((item) => item.id === created);
    expect([ message.from, message.to ]).toEqual([ 'L', 'L' ]);
  });

  it('glissé droit le long de la ligne de vie : toujours une barre d’activation', () => {
    const y = lineOf('m-7f3a').top - 4;
    const release = pressAndMove('A', y, [ [ 2, 10 ], [ 6, 40 ], [ 4, 70 ] ]);
    release();
    expect(element.getSource().mermaid).toContain('activate A');
    expect(element.getModel().items
      .filter((item) => item.kind === 'message')
      .some((item) => item.from === item.to)).toBe(false);
  });

  it('aperçu : la boucle du message vers lui-même s’affiche avant le relâchement', async () => {
    const release = pressAndMove('C', betweenFirstMessageAndBlock(),
      [ [ 12, 4 ], [ 30, 10 ], [ 4, 16 ] ]);
    await until(() => root().querySelector('.us-trace path.us-trace-line'));
    expect(root().querySelector('.us-trace line.us-trace-line')).toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    release();
  });

  it('aperçu : vers un autre participant, une flèche droite, pas de boucle', async () => {
    const y = betweenFirstMessageAndBlock();
    pointer(svg(), 'pointerdown', lifeX('C'), y);
    pointer(svg(), 'pointermove', lifeX('C') + 30, y);
    pointer(svg(), 'pointermove', lifeX('A'), y);
    await until(() => root().querySelector('.us-trace line.us-trace-line'));
    expect(root().querySelector('.us-trace path.us-trace-line')).toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    pointer(svg(), 'pointerup', lifeX('A'), y);
  });

  it('la flèche provisoire est en face du curseur', async () => {
    const y = (lineOf('m-91c2').bottom + lineOf('m-0b44').top) / 2;
    const box = headerOf('C').getBoundingClientRect();
    pointer(headerOf('C'), 'pointerdown', box.left + 5, box.top + 5);
    pointer(svg(), 'pointermove', lifeX('A') - 20, y);
    pointer(svg(), 'pointermove', lifeX('A'), y);
    const line = await until(() => root().querySelector('.us-trace-line'));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const r = root().querySelector('.us-trace-line').getBoundingClientRect();
    expect(line).toBeTruthy();
    expect(Math.abs((r.top + r.bottom) / 2 - y)).toBeLessThan(1.5);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    pointer(svg(), 'pointerup', lifeX('A'), y);
  });
});

