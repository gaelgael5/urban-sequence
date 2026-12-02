/**
 * Insertion et suppression (contrat : insertParticipant,
 * insertMessage, insertNote, remove ; boite_a_outils) : méthodes
 * pour l'hôte, boîte à outils par défaut masquable, flux d'ajout de
 * message au dessin, touche Suppr.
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
const toolbox = () =>
  element.shadowRoot.querySelector('.us-toolbox');

const BASE = 'sequenceDiagram\n'
  + '  participant A as Alice\n'
  + '  participant B as Bob\n'
  + '  %% @m-un\n'
  + '  A->>B: un\n';

async function load(mermaid = BASE, options = {}) {
  element.setSource({ mermaid, ...options });
  await until(() => element.shadowRoot.querySelector('svg'));
}

describe('insertion et suppression', () => {
  it('insertParticipant ajoute la déclaration ; id pris ou invalide refusés', async () => {
    await load();
    element.insertParticipant({ id: 'C', label: 'Cécile', type: 'actor' });
    expect(element.getSource().mermaid).toContain('  actor C as Cécile');
    // le nouvel élément est sélectionné
    expect(element.getSelection()[0].id).toBe('C');

    expect(() => element.insertParticipant({ id: 'A' }))
      .toThrowError(/déjà pris/);
    expect(() => element.insertParticipant({ id: 'mon id' }))
      .toThrowError(/invalide/);
    expect(() => element.insertParticipant({ id: 'x<y' }))
      .toThrowError(/invalide/);
  });

  it('insertMessage : après l’élément donné, à la fin sinon ; participant inconnu → UNKNOWN_ID', async () => {
    await load();
    let selectDetail = null;
    element.addEventListener('urban-sequence-select',
      (event) => { selectDetail = event.detail; });
    element.insertMessage({
      from: 'B', to: 'A', label: 'réponse', arrow: 'dotted-arrow',
      after: 'm-un'
    });
    const text = element.getSource().mermaid;
    const lines = text.split('\n');
    const first = lines.findIndex((line) => line.includes('A->>B: un'));
    const second = lines.findIndex((line) =>
      line.includes('B-->>A: réponse'));
    expect(second).toBeGreaterThan(first);
    // sélectionné + événement émis
    expect(selectDetail).not.toBeNull();
    expect(selectDetail.items[0].kind).toBe('message');
    expect(selectDetail.items[0].label).toBe('réponse');

    expect(() => element.insertMessage({ from: 'A', to: 'Z', label: 'x' }))
      .toThrowError();
    try {
      element.insertMessage({ from: 'A', to: 'Z', label: 'x' });
    } catch (error) {
      expect(error.code).toBe('UNKNOWN_ID');
    }
  });

  it('insertNote : au-dessus d’un participant, après la sélection', async () => {
    await load();
    element.insertNote({
      position: 'over', participants: [ 'A', 'B' ], text: 'mémo'
    });
    expect(element.getSource().mermaid).toContain('Note over A,B: mémo');
    expect(element.getSelection()[0].kind).toBe('note');
  });

  it('remove purge l’annexe de l’élément supprimé (et du contenu d’un bloc)', async () => {
    await load(BASE, {
      extend: 'version: 1\nitems:\n  m-un:\n    description: à purger.\n'
    });
    element.remove([ 'm-un' ]);
    expect(element.getSource().mermaid).not.toContain('A->>B: un');
    expect(element.getSource().extend.items['m-un']).toBeUndefined();

    // un bloc part avec son contenu, annexe comprise
    await load('sequenceDiagram\n'
      + '  participant A\n'
      + '  participant B\n'
      + '  %% @b-x\n'
      + '  opt cas\n'
      + '    %% @m-in\n'
      + '    A->>B: dedans\n'
      + '  end\n', {
      extend: 'version: 1\nitems:\n  m-in:\n    description: aussi.\n'
    });
    element.remove([ 'b-x' ]);
    expect(element.getModel().items).toEqual([]);
    expect(element.getSource().extend.items['m-in']).toBeUndefined();
  });

  it('remove d’un participant supprime sa déclaration, ses messages et ses notes', async () => {
    await load(BASE + '  Note over B: suit B\n');
    element.remove([ 'B' ]);
    const text = element.getSource().mermaid;
    expect(text).not.toContain('participant B');
    expect(text).not.toContain('A->>B');
    expect(text).not.toContain('Note over B');
    expect(element.getModel().participants.map((p) => p.id))
      .toEqual([ 'A' ]);
  });

  it('readonly : méthodes refusées (READONLY) et boîte à outils masquée', async () => {
    await load();
    await until(() => toolbox());
    element.readonly = true;
    await until(() => !toolbox());
    expect(() => element.insertMessage({ from: 'A', to: 'B' }))
      .toThrowError();
    try {
      element.insertParticipant({ id: 'Z' });
    } catch (error) {
      expect(error.code).toBe('READONLY');
    }
    element.readonly = false;
  });

  it('toolbox="none" : pas de boîte à outils, méthodes opérantes', async () => {
    await load();
    element.toolbox = 'none';
    await until(() => !toolbox());
    element.insertParticipant({ id: 'C' });
    expect(element.getSource().mermaid).toContain('participant C');
    element.toolbox = 'default';
    await until(() => toolbox());
  });

  it('boîte à outils : participant auto, message en deux clics sur les lignes de vie', async () => {
    await load();
    await until(() => toolbox());
    const buttons = [ ...toolbox().querySelectorAll('button') ];
    const byName = (name) => buttons.find(
      (button) => button.textContent.includes(name));

    byName('Participant').click();
    expect(element.getSource().mermaid).toContain('participant P1');

    // message : émetteur puis destinataire au clic
    byName('Message').click();
    await until(() => element.shadowRoot
      .querySelector('.us-insert-hint'));
    click(group('A'));
    await until(() => element.shadowRoot
      .querySelector('.us-insert-hint').textContent
      .includes('destinataire'));
    click(element.shadowRoot
      .querySelector('[data-participant="B"]'));
    await until(() => !element.shadowRoot
      .querySelector('.us-insert-hint'));
    expect(element.getSource().mermaid).toContain('A->>B: message');
    expect(element.getSelection()[0].label).toBe('message');
  });

  it('touche Suppr : supprime la sélection ; participant lié → confirmation', async () => {
    await load();
    const wrap = () => element.shadowRoot
      .querySelector('.urban-sequence-diagram-wrap');
    click(group('m-un'));
    wrap().dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Delete', bubbles: true, composed: true, cancelable: true
    }));
    expect(element.getSource().mermaid).not.toContain('A->>B: un');

    // participant avec message : confirm refusé → rien ne bouge
    await load();
    const originalConfirm = window.confirm;
    window.confirm = () => false;
    try {
      click(group('B'));
      wrap().dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Delete', bubbles: true, composed: true, cancelable: true
      }));
      expect(element.getSource().mermaid).toContain('participant B');
      window.confirm = () => true;
      wrap().dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Delete', bubbles: true, composed: true, cancelable: true
      }));
      expect(element.getSource().mermaid).not.toContain('participant B');
    } finally {
      window.confirm = originalConfirm;
    }
  });
});
