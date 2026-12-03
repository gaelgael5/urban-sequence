/**
 * Annuler / rétablir (contrat : undo, redo, canUndo, canRedo,
 * undoDepth, urban-sequence-history, comportements.annulation).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

import exemple from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';

const EXTEND = `version: 1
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
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let element;
let changes;
let history;

beforeEach(async () => {
  element = document.createElement('urban-sequence');
  element.style.width = '900px';
  element.style.height = '500px';
  document.body.appendChild(element);
  element.setSource({ mermaid: exemple, extend: EXTEND });
  await until(() => element.shadowRoot.querySelector('svg'));
  changes = 0;
  history = [];
  element.addEventListener('urban-sequence-change', () => changes++);
  element.addEventListener('urban-sequence-history',
    (event) => history.push(event.detail));
});

afterEach(() => {
  element.remove();
});

const source = () => element.getSource();
const snapshot = () => JSON.stringify(source());

describe('annuler / rétablir', () => {
  it('un libellé modifié s’annule et se rétablit à l’identique', () => {
    const before = snapshot();
    element.update('m-7f3a', { label: 'Passer commande' });
    const after = snapshot();
    expect(element.canUndo).toBe(true);
    element.undo();
    expect(snapshot()).toBe(before);
    expect(element.canRedo).toBe(true);
    element.redo();
    expect(snapshot()).toBe(after);
  });

  it('encadrer, déplacer, supprimer un participant : chacun s’annule et se rétablit', () => {
    const states = [ snapshot() ];
    element.wrap([ 'm-7f3a' ], 'opt', 'si besoin');
    states.push(snapshot());
    element.moveDown('m-91c2');
    states.push(snapshot());
    element.remove([ 'C' ]);
    states.push(snapshot());
    for (let i = states.length - 2; i >= 0; i--) {
      element.undo();
      expect(snapshot()).toBe(states[i]);
    }
    for (let i = 1; i < states.length; i++) {
      element.redo();
      expect(snapshot()).toBe(states[i]);
    }
  });

  it('une modification après une annulation vide le rétablissement', () => {
    element.update('m-7f3a', { label: 'un' });
    element.undo();
    element.update('m-7f3a', { label: 'deux' });
    expect(element.canRedo).toBe(false);
  });

  it('profondeur N = 2 : seules les 2 dernières actions s’annulent', () => {
    element.undoDepth = 2;
    element.update('m-7f3a', { label: 'un' });
    element.update('m-7f3a', { label: 'deux' });
    element.update('m-7f3a', { label: 'trois' });
    element.undo();
    element.undo();
    expect(element.canUndo).toBe(false);
    expect(element.getModel().items[0].label).toBe('un');
  });

  it('rien à annuler : sans effet, sans erreur, sans événement', () => {
    expect(element.canUndo).toBe(false);
    element.undo();
    element.redo();
    expect(changes).toBe(0);
  });

  it('enregistrer (getSource) garde l’historique ; recharger ou importer le vide', () => {
    element.update('m-7f3a', { label: 'un' });
    element.getSource();
    expect(element.canUndo).toBe(true);
    element.importMermaid('sequenceDiagram\n  A->>B: salut\n');
    expect(element.canUndo).toBe(false);
    element.update(element.getModel().items[0].id, { label: 'bonjour' });
    expect(element.canUndo).toBe(true);
    element.setSource({ mermaid: exemple });
    expect(element.canUndo).toBe(false);
    expect(element.canRedo).toBe(false);
    expect(history.at(-1)).toEqual({ canUndo: false, canRedo: false });
  });

  it('lecture seule : undo et redo refusent avec READONLY', () => {
    element.update('m-7f3a', { label: 'un' });
    element.readonly = true;
    expect(() => element.undo()).toThrow(
      expect.objectContaining({ code: 'READONLY' }));
    expect(() => element.redo()).toThrow(
      expect.objectContaining({ code: 'READONLY' }));
  });

  it('urban-sequence-change après annuler et rétablir ; historique notifié', () => {
    element.update('m-7f3a', { label: 'un' });
    expect(history.at(-1)).toEqual({ canUndo: true, canRedo: false });
    const count = changes;
    element.undo();
    expect(changes).toBe(count + 1);
    expect(history.at(-1)).toEqual({ canUndo: false, canRedo: true });
    element.redo();
    expect(changes).toBe(count + 2);
  });

  it('une rafale de frappe dans la vue source s’annule en une fois', async () => {
    const before = snapshot();
    element.view = 'source';
    const area = await until(() =>
      element.shadowRoot.querySelector('.urban-sequence-source textarea'));
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype, 'value').set;
    let text = area.value;
    for (const letter of [ 'm', 'o', 't' ]) {
      text = text.replace('Créer la commande', `Créer la commande ${ letter }`);
      setter.call(area, text);
      area.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(260); // chaque lettre est appliquée au dessin
    }
    element.view = 'diagram';
    await until(() => element.getSource().mermaid.includes('commande t'));
    element.undo();
    expect(snapshot()).toBe(before);
  });

  it('Ctrl+Z sur le dessin annule ; hors du composant, rien', async () => {
    element.update('m-7f3a', { label: 'un' });
    document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'z', ctrlKey: true, bubbles: true
    }));
    expect(element.getModel().items[0].label).toBe('un');
    const wrap = element.shadowRoot
      .querySelector('.urban-sequence-diagram-wrap');
    wrap.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'z', ctrlKey: true, bubbles: true, composed: true,
      cancelable: true
    }));
    expect(element.getModel().items[0].label).toBe('Créer la commande');
    wrap.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'y', ctrlKey: true, bubbles: true, composed: true,
      cancelable: true
    }));
    expect(element.getModel().items[0].label).toBe('un');
  });

  it('boutons ↶ ↷ avec la boîte à outils, absents avec toolbox="none"', async () => {
    const undoButton = () => element.shadowRoot
      .querySelector('.us-history button[aria-label="Annuler"]');
    await until(() => undoButton());
    expect(undoButton().disabled).toBe(true);
    element.update('m-7f3a', { label: 'un' });
    await until(() => !undoButton().disabled);
    undoButton().click();
    expect(element.getModel().items[0].label).toBe('Créer la commande');
    element.toolbox = 'none';
    await until(() => !element.shadowRoot.querySelector('.us-history'));
  });
});
