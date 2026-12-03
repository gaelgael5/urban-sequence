/**
 * Espace entre les participants réglable par l'hôte (contrat :
 * participantGap, attribut participant-gap).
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

let element;

beforeEach(() => {
  element = document.createElement('urban-sequence');
  element.style.width = '900px';
  element.style.height = '400px';
  document.body.appendChild(element);
});

afterEach(() => {
  element.remove();
});

async function load(mermaid) {
  element.setSource({ mermaid });
  await until(() => element.shadowRoot.querySelector('svg'));
}

const boxOf = (id) => element.shadowRoot
  .querySelector(`g[data-item-id="${ id }"] .us-part-box`)
  .getBoundingClientRect();
const space = () => boxOf('B').left - boxOf('A').right;
const DEUX = 'sequenceDiagram\n  participant A\n  participant B\n';

describe('espace entre les participants', () => {
  it('par défaut : 42 px bord à bord', async () => {
    await load(DEUX);
    expect(space()).toBeCloseTo(42, 0);
    expect(element.participantGap).toBe(42);
  });

  it('réglé à 120 : 120 px ; à 0 : les boîtes se touchent sans se chevaucher', async () => {
    await load(DEUX);
    element.participantGap = 120;
    await until(() => Math.abs(space() - 120) < 1);
    element.setAttribute('participant-gap', '0');
    await until(() => Math.abs(space()) < 1);
    expect(space()).toBeGreaterThanOrEqual(-0.5);
  });

  it('un libellé long élargit toujours l’espace (minimum, pas valeur imposée)', async () => {
    await load(DEUX + '  A->>B: un libellé de message nettement plus long que l’écart\n');
    element.participantGap = 10;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(space()).toBeGreaterThan(100);
  });

  it('valeur invalide : l’écart par défaut s’applique', async () => {
    await load(DEUX);
    for (const value of [ 'abc', '-5', '' ]) {
      element.setAttribute('participant-gap', value);
      expect(element.participantGap).toBe(42);
    }
    expect(space()).toBeCloseTo(42, 0);
  });

  it('changer l’écart garde la sélection', async () => {
    await load(DEUX + '  %% @m-1\n  A->>B: un\n');
    element.select([ 'm-1' ]);
    element.participantGap = 90;
    expect(element.getSelection()[0].id).toBe('m-1');
    const selected = await until(() =>
      element.shadowRoot.querySelector('g.us-selected'));
    expect(selected.getAttribute('data-item-id')).toBe('m-1');
  });
});
