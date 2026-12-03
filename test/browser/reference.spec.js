/**
 * Rattacher un élément à un objet de l'hôte : clé d'annexe `reference`
 * { cle, type, nom? } (mêmes champs qu'urban-bpmn / urban-dmn) écrite
 * par l'hôte (apply / update), marqueur sur le dessin (contrat :
 * annexe, comportements.references).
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
  .querySelector(`g[data-item-id="${ id }"] .us-reference`);

describe('références vers un objet de l’hôte', () => {
  it('message et participant rattachés : marqueur, info-bulle = nom (sinon clé) et type', async () => {
    await load({ version: 1, items: {
      'm-1': { reference: { cle: 'FLX-1', type: 'flux', nom: 'Flux commande' } },
      'B': { reference: { cle: 'OBJ-API', type: 'objet' } }
    } });
    expect(markOf('m-1').querySelector('title').textContent)
      .toBe('Flux commande (flux)');
    expect(markOf('B').querySelector('title').textContent)
      .toBe('OBJ-API (objet)');
    expect(markOf('A')).toBeNull();
  });

  it('l’hôte écrit la référence par update / apply : annexe seule, un événement, annulable', async () => {
    await load({ version: 1, items: { 'm-1': { description: 'garder' } } });
    element.update('B', { label: 'B' }); // écrit les identifiants d'abord
    const mermaid = element.getSource().mermaid;
    let changes = 0;
    element.addEventListener('urban-sequence-change', () => changes++);
    const reference = { cle: 'FLX-9', type: 'flux' };
    element.update('m-1', { extend: { reference } });
    expect(changes).toBe(1);
    expect(element.getSource().mermaid).toBe(mermaid);
    expect(element.getSource().extend.items['m-1'])
      .toEqual({ description: 'garder', reference });
    expect(element.getModel().items[0].extend.reference.cle).toBe('FLX-9');
    await until(() => markOf('m-1'));
    element.undo();
    await until(() => !markOf('m-1'));
  });

  it('reference: null retire la clé et le marqueur', async () => {
    await load({ version: 1, items: {
      'm-1': { reference: { cle: 'x', type: 'flux' } } } });
    element.update('m-1', { extend: { reference: null } });
    expect(element.getSource().extend.items['m-1']).toBeUndefined();
    await until(() => !markOf('m-1'));
  });

  it('référence mal formée : pas de marqueur, aucune erreur, valeur gardée', async () => {
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail.code));
    await load({ version: 1, items: {
      'm-1': { reference: { type: 'flux', nom: 'sans clé' } } } });
    expect(markOf('m-1')).toBeNull();
    expect(errors).toEqual([]);
    expect(element.getSource().extend.items['m-1'].reference)
      .toEqual({ type: 'flux', nom: 'sans clé' });
  });

  it('l’ancienne clé link n’est plus lue : aucun marqueur, valeur gardée', async () => {
    await load({ version: 1, items: { 'm-1': { link: { ref: 'flux/1' } } } });
    expect(markOf('m-1')).toBeNull();
    expect(element.getSource().extend.items['m-1'].link)
      .toEqual({ ref: 'flux/1' });
  });

  it('export SVG sans marqueur ; lecture seule : marqueur affiché', async () => {
    await load({ version: 1, items: {
      'm-1': { reference: { cle: 'FLX-1', type: 'flux' } } } });
    const exported = new DOMParser().parseFromString(
      await element.exportSvg(), 'image/svg+xml');
    expect(exported.querySelector('.us-reference')).toBeNull();
    element.readonly = true;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(markOf('m-1')).not.toBeNull();
  });
});
