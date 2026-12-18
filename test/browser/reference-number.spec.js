/**
 * Pastille de lien (référence vers un objet de l'hôte) et numéro
 * automatique : la pastille est du côté du destinataire, le numéro au
 * départ de la flèche — ils ne se recouvrent jamais, quel que soit le
 * sens du message.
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

const MMD = 'sequenceDiagram\n'
  + '  autonumber\n'
  + '  participant C as Client\n'
  + '  participant A as API\n'
  + '  participant S as Stock\n'
  + '  %% @m-aller\n'
  + '  C->>A: aller\n'
  + '  %% @m-retour\n'
  + '  A-->>C: retour\n'
  + '  %% @m-loin\n'
  + '  S-->>C: retour de loin\n'
  + '  %% @m-soi\n'
  + '  A->>A: vers soi\n';

const ref = (cle) => ({ reference: { cle, type: 'flux', nom: cle } });
const EXTEND = { version: 1, items: {
  'm-aller': ref('F-ALLER'),
  'm-retour': ref('F-RETOUR'),
  'm-loin': ref('F-LOIN'),
  'm-soi': ref('F-SOI')
} };

let element;
beforeEach(async () => {
  element = document.createElement('urban-sequence');
  element.style.width = '900px';
  element.style.height = '500px';
  document.body.appendChild(element);
  element.setSource({ mermaid: MMD, extend: EXTEND });
  await until(() => element.shadowRoot.querySelector('svg'));
});
afterEach(() => {
  element.remove();
});

const part = (id, selector) => element.shadowRoot
  .querySelector(`g[data-item-id="${ id }"] ${ selector }`)
  .getBoundingClientRect();
const mark = (id) => part(id, '.us-reference');
const number = (id) => part(id, '.us-number');
const centre = (r) => (r.left + r.right) / 2;
const intersect = (a, b) => a.left < b.right && b.left < a.right
  && a.top < b.bottom && b.top < a.bottom;

describe('pastille de lien et numéro automatique', () => {
  it('droite à gauche, participants voisins : pas de recouvrement', () => {
    expect(intersect(mark('m-retour'), number('m-retour'))).toBe(false);
  });

  it('droite à gauche, à travers une ligne de vie : pas de recouvrement', () => {
    expect(intersect(mark('m-loin'), number('m-loin'))).toBe(false);
  });

  it('gauche à droite et vers soi-même : pas de recouvrement', () => {
    expect(intersect(mark('m-aller'), number('m-aller'))).toBe(false);
    expect(intersect(mark('m-soi'), number('m-soi'))).toBe(false);
  });

  it('la pastille est du côté du destinataire, le numéro du côté de l’émetteur', () => {
    // gauche à droite : numéro à gauche, pastille à droite
    expect(centre(number('m-aller'))).toBeLessThan(centre(mark('m-aller')));
    // droite à gauche : l'inverse
    expect(centre(number('m-retour'))).toBeGreaterThan(centre(mark('m-retour')));
    expect(centre(number('m-loin'))).toBeGreaterThan(centre(mark('m-loin')));
  });

  it('la pastille garde son info-bulle', () => {
    const title = element.shadowRoot
      .querySelector('g[data-item-id="m-retour"] .us-reference title');
    expect(title.textContent).toBe('F-RETOUR (flux)');
  });

  it('message sélectionné : toujours pas de recouvrement', async () => {
    element.select('m-retour');
    await until(() => element.getSelection().length === 1);
    expect(intersect(mark('m-retour'), number('m-retour'))).toBe(false);
  });
});
