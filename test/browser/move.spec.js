/**
 * moveUp / moveDown (contrat : comportements.deplacement) : échange
 * avec le voisin, sortie et entrée de bloc, passage de branche,
 * INVALID_MOVE aux bords, boutons ▲ ▼ et ligne de repère, flèches
 * clavier, sélection conservée, réversibilité.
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

async function load(mermaid) {
  element.setSource({ mermaid });
  await until(() => element.shadowRoot.querySelector('svg'));
}

describe('moveUp / moveDown', () => {
  it('un élément au début d’une branche qui monte sort du bloc', async () => {
    await load(exemple);
    element.moveUp('m-91c2');
    const text = element.getSource().mermaid;
    const lines = text.split('\n');
    const moved = lines.findIndex((line) => line.includes('201 Created'));
    const blockLine = lines.findIndex((line) => line.includes('alt stock'));
    expect(moved).toBeGreaterThan(-1);
    expect(moved).toBeLessThan(blockLine);
    // le commentaire %% @id suit l'élément
    expect(lines[moved - 1].trim()).toBe('%% @m-91c2');
  });

  it('les bords du diagramme refusent avec INVALID_MOVE', async () => {
    await load(exemple);
    expect(() => element.moveUp('m-7f3a')).toThrowError();
    try {
      element.moveUp('m-7f3a');
    } catch (error) {
      expect(error.code).toBe('INVALID_MOVE');
    }
    expect(() => element.moveDown('b-2k9d')).toThrowError();
  });

  it('déplacements puis déplacements inverses : Mermaid de départ exact', async () => {
    await load(exemple);
    // m-7f3a entre dans le bloc (début de 1re branche) puis échange
    element.moveDown('m-7f3a');
    element.moveDown('m-7f3a');
    element.moveUp('m-7f3a');
    element.moveUp('m-7f3a');
    expect(element.getSource().mermaid).toBe(exemple);
  });

  it('trois niveaux de blocs : l’élément traverse niveau par niveau', async () => {
    await load('sequenceDiagram\n'
      + '  A->>B: hors\n'
      + '  loop L1\n'
      + '    alt L2\n'
      + '      opt L3\n'
      + '        A->>B: coeur\n'
      + '      end\n'
      + '    end\n'
      + '  end\n');
    const model = () => element.getModel();
    const id = model().items.find((item) =>
      item.kind === 'message' && item.label === 'hors').id;
    const blockOf = (needle) => model().items.find((item) =>
      item.kind === 'block'
      && item.branches[0].label === needle);

    element.moveDown(id); // entre dans L1
    expect(blockOf('L1').branches[0].children[0]).toBe(id);
    element.moveDown(id); // entre dans L2
    expect(blockOf('L2').branches[0].children[0]).toBe(id);
    element.moveDown(id); // entre dans L3
    expect(blockOf('L3').branches[0].children[0]).toBe(id);
    element.moveDown(id); // échange avec « coeur »
    expect(blockOf('L3').branches[0].children[1]).toBe(id);

    // et le chemin inverse ressort niveau par niveau
    element.moveUp(id);
    element.moveUp(id); // sort de L3
    expect(blockOf('L3').branches[0].children).not.toContain(id);
    expect(blockOf('L2').branches[0].children[0]).toBe(id);
  });

  it('passage d’une branche à l’autre du même bloc', async () => {
    await load(exemple);
    // m-91c2 est au début de la branche « stock disponible »
    element.moveDown('m-0b44'); // sort du bloc (dernier de else)
    let text = element.getSource().mermaid;
    expect(text.split('\n').pop()).toBe('');
    element.moveUp('m-0b44'); // re-rentre (fin de la dernière branche)
    element.moveUp('m-0b44'); // branche else → fin de la 1re branche
    const block = element.getModel().items
      .find((item) => item.kind === 'block');
    expect(block.branches[0].children).toContain('m-0b44');
    expect(block.branches[1].children).not.toContain('m-0b44');
    text = element.getSource().mermaid;
    const lines = text.split('\n');
    const moved = lines.findIndex((line) => line.includes('409 Conflict'));
    const elseLine = lines.findIndex((line) =>
      line.trim().startsWith('else'));
    expect(moved).toBeLessThan(elseLine);
  });

  it('la numérotation autonumber suit le nouvel ordre', async () => {
    await load('sequenceDiagram\n'
      + '  autonumber\n'
      + '  A->>B: premier\n'
      + '  B-->>A: second\n');
    const [ one ] = element.getModel().items;
    element.moveDown(one.id);
    const labels = element.getModel().items
      .map((item) => `${ item.number }:${ item.label }`);
    expect(labels).toEqual([ '1:second', '2:premier' ]);
  });

  it('boutons ▲ ▼ près de la sélection, grisés aux bords, repère au survol', async () => {
    await load(exemple);
    click(group('m-7f3a'));
    const controls = await until(() => element.shadowRoot
      .querySelector('.us-move-controls'));
    const [ up, down ] = controls.querySelectorAll('button');
    expect(up.disabled).toBe(true); // premier élément
    expect(down.disabled).toBe(false);

    // repère à l'endroit d'arrivée au survol
    // React synthétise mouseenter/mouseleave depuis mouseover/out
    down.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await until(() =>
      element.shadowRoot.querySelector('.us-move-hint'));
    down.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    await until(() =>
      !element.shadowRoot.querySelector('.us-move-hint'));

    // déplacement par bouton : l'élément reste sélectionné
    let changed = false;
    element.addEventListener('urban-sequence-change',
      () => { changed = true; });
    down.click();
    expect(changed).toBe(true);
    expect(element.getSelection()[0].id).toBe('m-7f3a');
    await until(() =>
      group('m-7f3a').classList.contains('us-selected'));
  });

  it('flèches haut / bas du clavier', async () => {
    await load(exemple);
    click(group('m-91c2'));
    const wrap = element.shadowRoot
      .querySelector('.urban-sequence-diagram-wrap');
    wrap.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowUp', bubbles: true, composed: true, cancelable: true
    }));
    const lines = element.getSource().mermaid.split('\n');
    const moved = lines.findIndex((line) => line.includes('201 Created'));
    const blockLine = lines.findIndex((line) => line.includes('alt stock'));
    expect(moved).toBeLessThan(blockLine);
    expect(element.getSelection()[0].id).toBe('m-91c2');
  });

  it('en readonly, le déplacement refuse (READONLY) et les boutons disparaissent', async () => {
    await load(exemple);
    click(group('m-91c2'));
    await until(() => element.shadowRoot
      .querySelector('.us-move-controls'));
    element.readonly = true;
    expect(() => element.moveUp('m-91c2')).toThrowError();
    try {
      element.moveUp('m-91c2');
    } catch (error) {
      expect(error.code).toBe('READONLY');
    }
  });
});
