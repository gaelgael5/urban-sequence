/**
 * Export SVG autonome (contrat : exportSvg, fonction pure toSvg).
 */

import { afterEach, describe, expect, it } from 'vitest';

import { toSvg } from '../../src/index.ts';

import exemple from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';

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

const EXTEND = 'version: 1\nitems:\n  m-7f3a:\n    description: décrit\n';

/** Le texte est un SVG bien formé (aucune erreur d'analyse XML). */
function parseSvg(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  expect(doc.documentElement.localName).toBe('svg');
  return doc.documentElement;
}

let element = null;
afterEach(() => {
  element?.remove();
  element = null;
});

async function mount(mermaid, extend) {
  element = document.createElement('urban-sequence');
  element.style.width = '800px';
  element.style.height = '400px';
  document.body.appendChild(element);
  element.setSource({ mermaid, extend });
  await until(() => element.shadowRoot.querySelector('svg')
    || element.shadowRoot.textContent.includes('Diagramme vide'));
  return element;
}

describe('export SVG', () => {
  it('toSvg fonctionne sans élément dans la page', () => {
    expect(document.querySelector('urban-sequence')).toBeNull();
    const svg = parseSvg(toSvg(exemple));
    expect(svg.textContent).toContain('Créer la commande');
    expect(svg.getAttribute('font-family')).toMatch(/sans-serif\s*$/);
  });

  it('toSvg : texte illisible → code d’erreur du contrat', () => {
    expect(() => toSvg('flowchart LR\n  A --> B\n'))
      .toThrow(expect.objectContaining({ code: 'NOT_SEQUENCE' }));
  });

  it('exportSvg : thème actif, sans sélection ni repères, à 100 % quel que soit le zoom', async () => {
    await mount(exemple, EXTEND);
    element.style.setProperty('--urban-sequence-accent', 'rgb(200, 10, 10)');
    element.select([ 'm-7f3a' ]);
    element.zoomTo(2);
    const text = await element.exportSvg();
    const svg = parseSvg(text);
    expect(text).toContain('rgb(200, 10, 10)');
    expect(text).not.toContain('var(--');
    expect(svg.querySelector('.us-selected')).toBeNull();
    expect(svg.querySelector('.us-desc-dot')).toBeNull();
    const shown = element.shadowRoot.querySelector('svg');
    expect(Number(svg.getAttribute('width')))
      .toBeCloseTo(Number(shown.getAttribute('width')) / 2, 0);
  });

  it('diagramme vide : un SVG valide qui le dit', async () => {
    expect(parseSvg(toSvg('sequenceDiagram\n')).textContent)
      .toContain('Diagramme vide');
    await mount('sequenceDiagram\n');
    expect(parseSvg(await element.exportSvg()).textContent)
      .toContain('Diagramme vide');
  });

  it('une police de thème sans famille générique reçoit sans-serif', async () => {
    const svg = parseSvg(toSvg(exemple, { palette: { fontFamily: 'Inter' } }));
    expect(svg.getAttribute('font-family')).toBe('Inter, sans-serif');
  });
});
