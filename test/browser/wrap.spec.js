/**
 * Encadrer une sélection dans un bloc (contrat : wrap, unwrap,
 * addBranch, comportements.encadrement) : sélection continue de
 * même niveau, blocs imbriqués, retrait de cadre et de branche.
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

function click(node, init = {}) {
  node.dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true, ...init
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

const group = (id) =>
  element.shadowRoot.querySelector(`g[data-item-id="${ id }"]`);
const propsWindow = () =>
  element.shadowRoot.querySelector('.urban-sequence-props');

async function load(mermaid) {
  element.setSource({ mermaid });
  await until(() => element.shadowRoot.querySelector('svg'));
}

const DEUX_MESSAGES = 'sequenceDiagram\n'
  + '  %% @m-un\n'
  + '  A->>B: un\n'
  + '  %% @m-deux\n'
  + '  B-->>A: deux\n';

describe('encadrement', () => {
  it('wrap crée le bloc autour de la sélection, avec libellé', async () => {
    await load(DEUX_MESSAGES);
    element.wrap([ 'm-un', 'm-deux' ], 'alt', 'cas nominal');
    const text = element.getSource().mermaid;
    const lines = text.split('\n').map((line) => line.trim());
    const open = lines.indexOf('alt cas nominal');
    expect(open).toBeGreaterThan(-1);
    expect(lines.indexOf('end')).toBeGreaterThan(
      lines.indexOf('B-->>A: deux'));
    // le bloc existe au modèle, les messages sont ses enfants
    const block = element.getModel().items
      .find((item) => item.kind === 'block');
    expect(block.type).toBe('alt');
    expect(block.branches[0].children).toEqual([ 'm-un', 'm-deux' ]);
    // et il devient la sélection
    expect(element.getSelection()[0].id).toBe(block.id);
  });

  it('sélection non continue ou de niveaux différents : SELECTION_NOT_CONTIGUOUS', async () => {
    await load(exemple);
    // m-7f3a (racine) + m-0b44 (dans le bloc) : niveaux différents
    expect(() => element.wrap([ 'm-7f3a', 'm-0b44' ], 'opt'))
      .toThrowError();
    try {
      element.wrap([ 'm-7f3a', 'm-0b44' ], 'opt');
    } catch (error) {
      expect(error.code).toBe('SELECTION_NOT_CONTIGUOUS');
    }
    // m-91c2 et m-0b44 : branches différentes du même bloc
    expect(() => element.wrap([ 'm-91c2', 'm-0b44' ], 'opt'))
      .toThrowError();
  });

  it('wrap puis unwrap rend le Mermaid de départ', async () => {
    await load(DEUX_MESSAGES);
    element.wrap([ 'm-un', 'm-deux' ], 'loop', 'deux fois');
    const block = element.getModel().items
      .find((item) => item.kind === 'block');
    element.unwrap(block.id);
    expect(element.getSource().mermaid).toBe(DEUX_MESSAGES);
  });

  it('encadrer dans un bloc existant crée un bloc imbriqué', async () => {
    await load(exemple);
    element.wrap([ 'm-91c2' ], 'opt', 'journaliser');
    const blocks = element.getModel().items
      .filter((item) => item.kind === 'block');
    const alt = blocks.find((block) => block.type === 'alt');
    const opt = blocks.find((block) => block.type === 'opt');
    expect(opt).toBeDefined();
    expect(alt.branches[0].children).toContain(opt.id);
    expect(opt.branches[0].children).toEqual([ 'm-91c2' ]);
  });

  it('addBranch ajoute un else vide ; refusé sur une boucle', async () => {
    await load(DEUX_MESSAGES);
    element.wrap([ 'm-un', 'm-deux' ], 'alt', 'ok');
    const block = () => element.getModel().items
      .find((item) => item.kind === 'block');
    element.addBranch(block().id, 'sinon');
    expect(block().branches.length).toBe(2);
    expect(block().branches[1].label).toBe('sinon');
    expect(block().branches[1].children).toEqual([]);
    expect(element.getSource().mermaid).toContain('  else sinon');

    await load(DEUX_MESSAGES);
    element.wrap([ 'm-un' ], 'loop');
    expect(() => element.addBranch(block().id, 'x')).toThrowError();
  });

  it('unwrap d’un bloc à plusieurs branches garde tout, dans l’ordre', async () => {
    await load(exemple);
    element.unwrap('b-2k9d');
    const text = element.getSource().mermaid;
    expect(text).not.toContain('alt stock');
    expect(text).not.toContain('else');
    const lines = text.split('\n');
    const first = lines.findIndex((line) => line.includes('201 Created'));
    const second = lines.findIndex((line) => line.includes('409 Conflict'));
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(element.getModel().items.map((item) => item.id))
      .toEqual([ 'm-7f3a', 'm-91c2', 'm-0b44' ]);
  });

  it('la barre Encadrer s’active et se grise selon la contiguïté', async () => {
    await load(exemple);
    // présente mais grisée tant que rien n'est sélectionné
    const bar = await until(() => element.shadowRoot
      .querySelector('.us-wrap-bar'));
    expect(bar.querySelector('button').disabled).toBe(true);
    click(group('m-7f3a'));
    await until(() => !element.shadowRoot
      .querySelector('.us-wrap-bar button').disabled);

    // ajout d'un élément d'un autre niveau : grisée
    click(group('m-0b44'), { ctrlKey: true });
    await until(() => element.shadowRoot
      .querySelector('.us-wrap-bar button').disabled);
  });

  it('la fenêtre d’un bloc retire une branche (contenu remonté) et le cadre', async () => {
    await load(exemple);
    click(group('b-2k9d'));
    await until(() => propsWindow());
    // retirer la branche else : m-0b44 remonte dans la 1re branche
    const removeButton = propsWindow()
      .querySelector('.us-branch-row button');
    removeButton.click();
    let block = element.getModel().items
      .find((item) => item.kind === 'block');
    expect(block.branches.length).toBe(1);
    expect(block.branches[0].children)
      .toEqual([ 'm-91c2', 'm-0b44' ]);

    // retirer le cadre
    await until(() => propsWindow());
    const unwrapButton = [ ...propsWindow()
      .querySelectorAll('.us-block-action') ]
      .find((button) => button.textContent.includes('Retirer le cadre'));
    unwrapButton.click();
    expect(element.getModel().items
      .filter((item) => item.kind === 'block')).toEqual([]);
  });
});

describe('barre « Encadrer » hors du dessin (toolbox="none")', () => {
  const HUIT = 'sequenceDiagram\n'
    + Array.from({ length: 8 }, (_, i) =>
      `  participant P${ i } as Service numéro ${ i }\n`).join('')
    + '  %% @m-loin\n'
    + '  P0->>P7: un message qui traverse tout le diagramme\n';

  it('dans la barre d’édition, jamais sur le dessin, sans faire sauter le dessin', async () => {
    element.toolbox = 'none';
    await load(HUIT);
    const root = element.shadowRoot;
    const scroller = root.querySelector('.urban-sequence-scroll');
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    const svgTop = root.querySelector('svg').getBoundingClientRect().top;
    // présente (grisée) avant toute sélection : l'espace est réservé
    const bar = root.querySelector('.us-editbar .us-wrap-bar');
    expect(bar).not.toBeNull();
    expect(root.querySelector('.us-toolbox')).toBeNull();
    click(group('m-loin'));
    await until(() => !root.querySelector('.us-wrap-bar button').disabled);
    expect(root.querySelector('.us-wrap-bar').closest('.us-editbar'))
      .not.toBeNull();
    expect(root.querySelector('.us-editbar').getBoundingClientRect().bottom)
      .toBeLessThanOrEqual(scroller.getBoundingClientRect().top + 1);
    expect(root.querySelector('svg').getBoundingClientRect().top)
      .toBe(svgTop);
    // défilement au maximum à droite : la barre reste au-dessus
    scroller.scrollLeft = scroller.scrollWidth;
    expect(root.querySelector('.us-editbar').getBoundingClientRect().bottom)
      .toBeLessThanOrEqual(scroller.getBoundingClientRect().top + 1);
    // désélection : le dessin ne bouge pas
    element.select([]);
    await until(() => root.querySelector('.us-wrap-bar button').disabled);
    expect(root.querySelector('svg').getBoundingClientRect().top)
      .toBe(svgTop);
  });

  it('en lecture seule : la barre ne garde que le zoom', async () => {
    await load(HUIT);
    element.readonly = true;
    await until(() => !element.shadowRoot.querySelector('.us-wrap-bar'));
    expect(element.shadowRoot.querySelector('.us-editbar .us-zoom'))
      .not.toBeNull();
    expect(element.shadowRoot.querySelector('.us-toolbox')).toBeNull();
  });
});
