/**
 * Relier un élément à un objet de l'hôte : clé d'annexe `link`
 * { ref, label? } écrite par l'hôte (apply / update), marqueur sur le
 * dessin (contrat : annexe, comportements.liens).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

async function until(condition, { timeout = 15000, step = 30 } = {}) {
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

const MMD = 'sequenceDiagram\n  participant A\n  participant B\n'
  + '  %% @m-1\n  A->>B: commande\n';

let element;
beforeEach(() => {
  element = document.createElement('urban-sequence');
  element.style.width = '800px';
  element.style.height = '400px';
  document.body.appendChild(element);
});
afterEach(() => {
  element.remove();
});

async function load(extend) {
  element.setSource({ mermaid: MMD, extend });
  await until(() => element.shadowRoot.querySelector('svg'));
}
const markOf = (id) => element.shadowRoot
  .querySelector(`g[data-item-id="${ id }"] .us-link`);

describe('liens vers un objet de l’hôte', () => {
  it('message et participant reliés : marqueur, info-bulle = libellé (sinon réf.)', async () => {
    await load({ version: 1, items: {
      'm-1': { link: { ref: 'flux/FLX-1', label: 'Flux commande' } },
      'B': { link: { ref: 'objet/API' } }
    } });
    expect(markOf('m-1').querySelector('title').textContent)
      .toBe('Flux commande');
    expect(markOf('B').querySelector('title').textContent).toBe('objet/API');
    expect(markOf('A')).toBeNull();
  });

  it('l’hôte écrit le lien par update / apply : annexe seule, un événement, annulable', async () => {
    await load({ version: 1, items: { 'm-1': { description: 'garder' } } });
    element.update('B', { label: 'B' }); // écrit les identifiants d'abord
    const mermaid = element.getSource().mermaid;
    let changes = 0;
    element.addEventListener('urban-sequence-change', () => changes++);
    element.update('m-1', { extend: { link: { ref: 'flux/FLX-9' } } });
    expect(changes).toBe(1);
    expect(element.getSource().mermaid).toBe(mermaid);
    expect(element.getSource().extend.items['m-1'])
      .toEqual({ description: 'garder', link: { ref: 'flux/FLX-9' } });
    expect(element.getModel().items[0].extend.link.ref).toBe('flux/FLX-9');
    await until(() => markOf('m-1'));
    element.undo();
    await until(() => !markOf('m-1'));
  });

  it('link: null retire la clé et le marqueur', async () => {
    await load({ version: 1, items: { 'm-1': { link: { ref: 'x' } } } });
    element.update('m-1', { extend: { link: null } });
    expect(element.getSource().extend.items['m-1']).toBeUndefined();
    await until(() => !markOf('m-1'));
  });

  it('lien mal formé : pas de marqueur, aucune erreur, valeur gardée', async () => {
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail.code));
    await load({ version: 1, items: { 'm-1': { link: { label: 'sans réf.' } } } });
    expect(markOf('m-1')).toBeNull();
    expect(errors).toEqual([]);
    expect(element.getSource().extend.items['m-1'].link)
      .toEqual({ label: 'sans réf.' });
  });

  it('export SVG sans marqueur ; lecture seule : marqueur affiché', async () => {
    await load({ version: 1, items: { 'm-1': { link: { ref: 'flux/1' } } } });
    const exported = new DOMParser().parseFromString(
      await element.exportSvg(), 'image/svg+xml');
    expect(exported.querySelector('.us-link')).toBeNull();
    element.readonly = true;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(markOf('m-1')).not.toBeNull();
  });
});
