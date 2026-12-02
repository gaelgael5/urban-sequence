/**
 * Délégué textEditor (contrat : delegues.textEditor) : la
 * description Markdown d'un item s'édite dans la fenêtre intégrée —
 * zone de texte par défaut, ou éditeur monté par l'hôte, démonté
 * (dispose) à chaque changement de sélection.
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

function click(node) {
  node.dispatchEvent(new MouseEvent('click', {
    bubbles: true,
    composed: true,
    cancelable: true
  }));
}

let element;

beforeEach(async () => {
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
const descriptionArea = () =>
  element.shadowRoot.querySelector('.us-description-area');

async function load(extend) {
  element.setSource({ mermaid: exemple, extend });
  await until(() => element.shadowRoot.querySelector('svg'));
}

describe('délégué textEditor', () => {
  it('sans délégué : zone de texte, la description va dans l’annexe', async () => {
    await load();
    click(group('m-7f3a'));
    await until(() => descriptionArea());

    let changed = false;
    element.addEventListener('urban-sequence-change',
      () => { changed = true; });
    const area = descriptionArea();
    area.value = 'Créée depuis le **panier**.';
    area.dispatchEvent(new Event('input'));

    expect(changed).toBe(true);
    expect(element.getSource().extend.items['m-7f3a'].description)
      .toBe('Créée depuis le **panier**.');
  });

  it('un délégué hôte est monté, et démonté à chaque changement de sélection', async () => {
    await load();
    const mounted = [];
    const disposed = [];
    element.delegates = {
      textEditor: (container, { value, onChange, item }) => {
        mounted.push(item.id);
        const custom = document.createElement('div');
        custom.className = 'hote-editeur';
        const input = document.createElement('input');
        input.value = value;
        input.addEventListener('input', () => onChange(input.value));
        custom.appendChild(input);
        container.appendChild(custom);
        return () => disposed.push(item.id);
      }
    };

    click(group('m-7f3a'));
    await until(() =>
      element.shadowRoot.querySelector('.hote-editeur'));
    expect(mounted).toEqual([ 'm-7f3a' ]);
    expect(descriptionArea()).toBeNull(); // pas la zone par défaut

    // changement de sélection : dispose puis remontage
    click(group('m-91c2'));
    await until(() => disposed.length === 1);
    expect(disposed).toEqual([ 'm-7f3a' ]);
    await until(() => mounted.length === 2);
    expect(mounted[1]).toBe('m-91c2');

    // fermeture de la fenêtre : dispose aussi
    propsWindow().querySelector('.us-close').click();
    await until(() => disposed.length === 2);
    expect(disposed[1]).toBe('m-91c2');

    // l'éditeur hôte écrit bien dans l'annexe
    click(group('m-7f3a'));
    const input = await until(() => element.shadowRoot
      .querySelector('.hote-editeur input'));
    input.value = 'Via l\'hôte.';
    input.dispatchEvent(new Event('input'));
    expect(element.getSource().extend.items['m-7f3a'].description)
      .toBe('Via l\'hôte.');
  });

  it('description vidée : la clé disparaît, l’entrée aussi si elle est vide', async () => {
    await load(`version: 1
items:
  m-7f3a:
    description: à retirer.
  m-91c2:
    description: à retirer aussi.
    cle-hote: conservée
`);
    click(group('m-7f3a'));
    await until(() => descriptionArea());
    descriptionArea().value = '';
    descriptionArea().dispatchEvent(new Event('input'));
    expect(element.getSource().extend.items['m-7f3a']).toBeUndefined();

    click(group('m-91c2'));
    await until(() => descriptionArea()
      && descriptionArea().value === 'à retirer aussi.');
    descriptionArea().value = '   ';
    descriptionArea().dispatchEvent(new Event('input'));
    const entry = element.getSource().extend.items['m-91c2'];
    expect(entry.description).toBeUndefined();
    expect(entry['cle-hote']).toBe('conservée');
  });

  it('les éléments décrits portent un repère avec info-bulle', async () => {
    await load(`version: 1
items:
  m-7f3a:
    description: |
      **Création** de la commande depuis le panier validé.
  C:
    description: le client final.
`);
    const dots = element.shadowRoot.querySelectorAll('g.us-desc');
    expect(dots.length).toBeGreaterThanOrEqual(2);
    const tips = [ ...dots ]
      .map((dot) => dot.querySelector('title')?.textContent ?? '');
    expect(tips.some((tip) =>
      tip.includes('Création de la commande'))).toBe(true);
  });

  it('en readonly, la description s’affiche sans éditeur', async () => {
    await load(`version: 1
items:
  m-7f3a:
    description: non modifiable ici.
`);
    element.readonly = true;
    click(group('m-7f3a'));
    await until(() => propsWindow());
    expect(descriptionArea()).toBeNull();
    expect(propsWindow().textContent).toContain('non modifiable ici.');
  });
});
