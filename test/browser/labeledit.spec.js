/**
 * Double-clic sur une étiquette : modifier le libellé sur le dessin
 * (message, nom d'un participant, note, condition de bloc).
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
const editor = () => root().querySelector('.us-label-editor');
const group = (id) => root().querySelector(`g[data-item-id="${ id }"]`);

/** Double-clic sur un élément (sur son texte), à une hauteur donnée. */
async function dblclick(id, { at = 'text', y } = {}) {
  const node = group(id).querySelector(at) ?? group(id);
  const r = node.getBoundingClientRect();
  node.dispatchEvent(new MouseEvent('dblclick', {
    bubbles: true, composed: true, cancelable: true,
    clientX: (r.left + r.right) / 2, clientY: y ?? (r.top + r.bottom) / 2
  }));
  return until(() => editor());
}

function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const key = (input, name) => input.dispatchEvent(new KeyboardEvent(
  'keydown', { key: name, bubbles: true, cancelable: true }));

const lines = (text) => text.split('\n');
const diffCount = (a, b) =>
  lines(a).filter((line, i) => line !== lines(b)[i]).length;

describe('double-clic sur une étiquette', () => {
  it('message : Entrée valide, une seule ligne du Mermaid change', async () => {
    await load(exemple);
    const before = element.getSource().mermaid;
    const input = await dblclick('m-7f3a');
    expect(input.value).toBe('Créer la commande');
    type(input, 'Créer la commande validée');
    key(input, 'Enter');
    await until(() => !editor());
    const after = element.getSource().mermaid;
    expect(after).toContain('C->>A: Créer la commande validée');
    expect(lines(after).length).toBe(lines(before).length);
    expect(diffCount(before, after)).toBe(1);
    expect(changes).toBe(1);
  });

  it('Échap : rien ne change, aucun événement', async () => {
    await load(exemple);
    const before = element.getSource().mermaid;
    const input = await dblclick('m-7f3a');
    type(input, 'autre chose');
    key(input, 'Escape');
    await until(() => !editor());
    expect(element.getSource().mermaid).toBe(before);
    expect(changes).toBe(0);
  });

  it('quitter le champ valide', async () => {
    await load(exemple);
    const input = await dblclick('m-7f3a');
    type(input, 'par perte du focus');
    input.blur();
    await until(() => !editor());
    expect(element.getSource().mermaid).toContain('C->>A: par perte du focus');
  });

  it('participant sans alias ni déclaration : « as » ajouté, messages inchangés, ordre gardé', async () => {
    await load('sequenceDiagram\n  A->>B: un\n  B->>C: deux\n');
    const input = await dblclick('B');
    type(input, 'Service B');
    key(input, 'Enter');
    await until(() => !editor());
    const { mermaid } = element.getSource();
    expect(mermaid).toMatch(/participant A\n\s*participant B as Service B/);
    expect(mermaid).toContain('A->>B: un');
    expect(element.getModel().participants.map((p) => p.id))
      .toEqual([ 'A', 'B', 'C' ]);
    expect(changes).toBe(1);
  });

  it('participant vidé : refusé, l’ancien nom reste', async () => {
    await load(exemple);
    const before = element.getSource().mermaid;
    const input = await dblclick('C');
    type(input, '   ');
    key(input, 'Enter');
    await until(() => !editor());
    expect(element.getSource().mermaid).toBe(before);
  });

  it('message vidé : accepté (étiquette vide)', async () => {
    await load(exemple);
    const input = await dblclick('m-7f3a');
    type(input, '');
    key(input, 'Enter');
    await until(() => !editor());
    expect(element.getModel().items[0].label).toBe('');
  });

  it('condition de bloc : première branche et branche « sinon »', async () => {
    await load(exemple);
    let input = await dblclick('b-2k9d', { at: '.us-block-label' });
    expect(input.value).toBe('stock disponible');
    type(input, 'stock suffisant');
    key(input, 'Enter');
    await until(() => !editor());
    const sep = group('b-2k9d').querySelector('.us-separator')
      .getBoundingClientRect();
    input = await dblclick('b-2k9d', { at: '.us-block-label', y: sep.top + 8 });
    expect(input.value).toBe('rupture');
    type(input, 'rupture de stock');
    key(input, 'Enter');
    await until(() => !editor());
    const block = element.getModel().items.find((i) => i.id === 'b-2k9d');
    expect(block.branches.map((b) => b.label))
      .toEqual([ 'stock suffisant', 'rupture de stock' ]);
  });

  it('note : texte modifié', async () => {
    await load('sequenceDiagram\n  participant A\n  %% @n-1\n  Note over A: à revoir\n');
    const input = await dblclick('n-1');
    expect(input.value).toBe('à revoir');
    type(input, 'revu');
    key(input, 'Enter');
    await until(() => !editor());
    expect(element.getSource().mermaid).toContain('Note over A: revu');
  });

  it('ligne de vie ou vide : rien ; lecture seule : rien', async () => {
    await load(exemple);
    const lifeline = root().querySelector('[data-participant="C"]');
    const r = lifeline.getBoundingClientRect();
    lifeline.dispatchEvent(new MouseEvent('dblclick', {
      bubbles: true, composed: true, clientX: r.left, clientY: r.bottom - 5
    }));
    root().querySelector('svg').dispatchEvent(new MouseEvent('dblclick', {
      bubbles: true, composed: true, clientX: 5, clientY: 5
    }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(editor()).toBeNull();
    element.readonly = true;
    group('m-7f3a').querySelector('text').dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true, composed: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(editor()).toBeNull();
  });

  it('la modification s’annule par undo()', async () => {
    await load(exemple);
    const before = element.getSource().mermaid;
    const input = await dblclick('m-7f3a');
    type(input, 'changé');
    key(input, 'Enter');
    await until(() => !editor());
    element.undo();
    expect(element.getSource().mermaid).toBe(before);
  });
});
