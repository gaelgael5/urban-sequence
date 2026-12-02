/**
 * Squelette : l'élément <urban-sequence> se définit, rend dans un
 * Shadow DOM et affiche le texte d'attente (le dessin du diagramme
 * arrive avec le ticket « Rendu SVG maison »).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

/** Waits until `condition` returns a truthy value. */
async function until(condition, { timeout = 15000, step = 100 } = {}) {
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
  element.style.width = '800px';
  element.style.height = '400px';
  document.body.appendChild(element);
});

afterEach(() => {
  element.remove();
});

describe('<urban-sequence>', () => {
  it('is registered as a custom element', () => {
    expect(customElements.get('urban-sequence')).toBeDefined();
  });

  it('renders the waiting text in its shadow root', async () => {
    await until(() =>
      element.shadowRoot.textContent.includes('urban-sequence'));
    await until(() =>
      element.shadowRoot.textContent.includes('diagrammes de séquence'));
  });

  it('keeps its rendering inside the shadow root', async () => {
    await until(() =>
      element.shadowRoot.querySelector('.urban-sequence-container'));
    // rien ne fuit dans le document de la page hôte
    expect(document.querySelector('.urban-sequence-container')).toBeNull();
    expect(element.childNodes.length).toBe(0);
  });

  it('supports several instances on the same page', async () => {
    const second = document.createElement('urban-sequence');
    document.body.appendChild(second);
    try {
      await until(() =>
        second.shadowRoot.textContent.includes('urban-sequence'));
    } finally {
      second.remove();
    }
  });
});
