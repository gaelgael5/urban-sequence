/**
 * Sélection remontée à l'hôte et petite fenêtre de propriétés
 * intégrée (contrat : urban-sequence-select, select, getSelection,
 * update, comportements.selection).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

import exemple from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';

const EXTEND_YAML = `version: 1
items:
  m-7f3a:
    description: Création de la commande.
`;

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
    bubbles: true,
    composed: true,
    cancelable: true,
    ...init
  }));
}

/** Tape une valeur dans un input contrôlé par React. */
function typeInto(input, value) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function selectValue(select, value) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype, 'value').set;
  setter.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

let element;

beforeEach(async () => {
  element = document.createElement('urban-sequence');
  element.style.width = '900px';
  element.style.height = '500px';
  document.body.appendChild(element);
  element.setSource({ mermaid: exemple, extend: EXTEND_YAML });
  await until(() => element.shadowRoot.querySelector('svg'));
});

afterEach(() => {
  element.remove();
});

const group = (id) =>
  element.shadowRoot.querySelector(`g[data-item-id="${ id }"]`);
const propsWindow = () =>
  element.shadowRoot.querySelector('.urban-sequence-props');

describe('sélection', () => {
  it('clic sur une flèche : l’événement porte l’Item message avec son extend', () => {
    let detail = null;
    element.addEventListener('urban-sequence-select',
      (event) => { detail = event.detail; });
    click(group('m-7f3a'));
    expect(detail).not.toBeNull();
    expect(detail.items.length).toBe(1);
    expect(detail.items[0].kind).toBe('message');
    expect(detail.items[0].id).toBe('m-7f3a');
    expect(detail.items[0].extend.description)
      .toBe('Création de la commande.');
    expect(typeof detail.apply).toBe('function');
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'm-7f3a' ]);
  });

  it('la fenêtre intégrée s’affiche ; preventDefault l’empêche', async () => {
    click(group('m-7f3a'));
    await until(() => propsWindow());
    expect(propsWindow().textContent).toContain('Message');

    // désélection puis re-clic avec preventDefault
    element.addEventListener('urban-sequence-select',
      (event) => event.preventDefault(), { once: true });
    click(group('b-2k9d'));
    await until(() => !propsWindow());
    // la sélection, elle, a bien eu lieu
    expect(element.getSelection()[0].id).toBe('b-2k9d');
  });

  it('apply depuis l’hôte modifie le dessin, réécrit le Mermaid et émet change', async () => {
    let apply = null;
    element.addEventListener('urban-sequence-select', (event) => {
      apply = event.detail.apply;
      event.preventDefault();
    }, { once: true });
    click(group('m-7f3a'));
    let changed = null;
    element.addEventListener('urban-sequence-change',
      (event) => { changed = event.detail; });
    apply('m-7f3a', { label: 'Créer la commande (hôte)' });
    expect(changed).not.toBeNull();
    expect(changed.mermaid).toContain('C->>A: Créer la commande (hôte)');
    await until(() => element.shadowRoot.querySelector('svg')
      .textContent.includes('(hôte)'));
  });

  it('clic dans le vide : items vide', () => {
    click(group('m-7f3a'));
    let detail = null;
    element.addEventListener('urban-sequence-select',
      (event) => { detail = event.detail; });
    click(element.shadowRoot.querySelector('svg'));
    expect(detail).not.toBeNull();
    expect(detail.items).toEqual([]);
    expect(element.getSelection()).toEqual([]);
  });

  it('la sélection est surlignée (classe us-selected)', async () => {
    click(group('m-7f3a'));
    await until(() =>
      group('m-7f3a').classList.contains('us-selected'));
    expect(group('m-91c2').classList.contains('us-selected')).toBe(false);
  });

  it('Ctrl+clic ajoute, Maj+clic étend en plage, Échap désélectionne', () => {
    click(group('m-7f3a'));
    click(group('m-91c2'), { ctrlKey: true });
    expect(element.getSelection().map((item) => item.id).sort())
      .toEqual([ 'm-7f3a', 'm-91c2' ]);

    click(group('m-7f3a'));
    click(group('m-91c2'), { shiftKey: true });
    // plage : m-7f3a, b-2k9d, m-91c2 (ordre du document)
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'm-7f3a', 'b-2k9d', 'm-91c2' ]);

    let detail = null;
    element.addEventListener('urban-sequence-select',
      (event) => { detail = event.detail; });
    const wrap = element.shadowRoot
      .querySelector('.urban-sequence-diagram-wrap');
    wrap.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, composed: true, cancelable: true
    }));
    expect(detail.items).toEqual([]);
    expect(element.getSelection()).toEqual([]);
  });

  it('select(ids) et getSelection ; id inconnu → UNKNOWN_ID', async () => {
    element.select([ 'm-91c2', 'C' ]);
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'm-91c2', 'C' ]);
    await until(() =>
      group('m-91c2').classList.contains('us-selected'));
    expect(group('C').classList.contains('us-selected')).toBe(true);

    expect(() => element.select([ 'x-inconnu' ])).toThrowError();
    try {
      element.select([ 'x-inconnu' ]);
    } catch (error) {
      expect(error.code).toBe('UNKNOWN_ID');
    }
  });

  it('readonly : la sélection reste possible, update refuse READONLY', () => {
    element.readonly = true;
    click(group('m-7f3a'));
    expect(element.getSelection()[0].id).toBe('m-7f3a');
    expect(() => element.update('m-7f3a', { label: 'x' }))
      .toThrowError();
    element.readonly = false;
  });

  it('la fenêtre : émetteur et destinataire ne proposent que les participants existants', async () => {
    click(group('m-7f3a'));
    await until(() => propsWindow());
    const selects = propsWindow().querySelectorAll('select');
    const fromOptions = [ ...selects[0].options ]
      .map((option) => option.value);
    expect(fromOptions).toEqual([ 'C', 'A' ]);
    const toOptions = [ ...selects[1].options ]
      .map((option) => option.value);
    expect(toOptions).toEqual([ 'C', 'A' ]);
  });

  it('la fenêtre modifie le libellé et l’émetteur (ligne réécrite)', async () => {
    click(group('m-7f3a'));
    await until(() => propsWindow());
    const labelInput = propsWindow().querySelector('input');
    typeInto(labelInput, 'Commande changée');
    expect(element.getSource().mermaid)
      .toContain('C->>A: Commande changée');

    const fromSelect = propsWindow().querySelectorAll('select')[0];
    selectValue(fromSelect, 'A');
    expect(element.getSource().mermaid)
      .toContain('A->>A: Commande changée');
  });

  it('la fenêtre d’un bloc : type et libellés de branches', async () => {
    click(group('b-2k9d'));
    await until(() => propsWindow());
    expect(propsWindow().textContent).toContain('Bloc');
    const typeSelect = propsWindow().querySelector('select');
    // deux branches : seuls alt / par / critical restent possibles
    const disabled = [ ...typeSelect.options ]
      .filter((option) => option.disabled)
      .map((option) => option.value);
    expect(disabled).toContain('loop');
    selectValue(typeSelect, 'par');
    expect(element.getSource().mermaid).toContain('  par stock disponible');
    expect(element.getSource().mermaid).toContain('  and rupture');

    const branchInput = propsWindow().querySelectorAll('input')[1];
    typeInto(branchInput, 'indisponible');
    expect(element.getSource().mermaid).toContain('  and indisponible');
  });

  it('update complète : flèche, note (position, texte), participant', async () => {
    element.setSource({
      mermaid: 'sequenceDiagram\n'
        + '  participant A as Alice\n'
        + '  A->>B: appel\n'
        + '  Note over A,B: mémo\n'
    });
    await until(() => element.shadowRoot.querySelector('svg'));
    const items = element.getModel().items;
    const message = items.find((item) => item.kind === 'message');
    const note = items.find((item) => item.kind === 'note');

    element.update(message.id, { arrow: 'dotted-cross' });
    expect(element.getSource().mermaid).toContain('A--xB: appel');

    element.update(note.id, { position: 'right', participants: [ 'B' ] });
    expect(element.getSource().mermaid)
      .toContain('Note right of B: mémo');

    element.update('A', { type: 'actor', label: 'Alice K.' });
    expect(element.getSource().mermaid)
      .toContain('actor A as Alice K.');
  });
});
