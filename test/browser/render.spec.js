/**
 * Rendu SVG maison : toutes les fixtures s'affichent sans
 * chevauchement de textes (entre éléments distincts), les libellés
 * longs passent à la ligne, diagramme vide lisible, 30 participants
 * et 300 messages en moins d'une seconde, le rendu suit setSource,
 * getDiagramSvg autonome, thème par variables CSS.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

const fixtures = import.meta.glob('../fixtures/roundtrip/*.mmd', {
  query: '?raw',
  import: 'default',
  eager: true
});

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
  element.style.height = '500px';
  document.body.appendChild(element);
});

afterEach(() => {
  element.remove();
});

async function load(mermaid) {
  element.setSource({ mermaid });
  return until(() => element.shadowRoot.querySelector('svg'));
}

/** Les <text> de groupes distincts ne doivent pas se chevaucher. */
function assertNoTextOverlap(svg) {
  const texts = [ ...svg.querySelectorAll('text') ].map((node) => ({
    node,
    group: node.closest('g[data-item-id], g.us-unknown') ?? node,
    rect: node.getBoundingClientRect()
  }));
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      if (texts[i].group === texts[j].group) {
        continue;
      }
      const a = texts[i].rect;
      const b = texts[j].rect;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      expect(w > 2 && h > 2,
        `« ${ texts[i].node.textContent } » chevauche `
        + `« ${ texts[j].node.textContent } »`).toBe(false);
    }
  }
}

describe('rendu SVG', () => {
  for (const [ path, text ] of Object.entries(fixtures)) {
    const name = path.split('/').pop();
    it(`dessine ${ name } sans chevauchement de textes`, async () => {
      const svg = await load(text);
      for (const item of element.getModel().items) {
        expect(svg.querySelector(`[data-item-id="${ item.id }"]`),
          `item ${ item.id } non dessiné`).not.toBeNull();
      }
      for (const participant of element.getModel().participants) {
        expect(
          svg.querySelector(`[data-item-id="${ participant.id }"]`),
          `participant ${ participant.id } non dessiné`).not.toBeNull();
      }
      assertNoTextOverlap(svg);
    });
  }

  it('les libellés longs passent à la ligne, jamais coupés', async () => {
    const longLabel = 'Une demande de création de commande avec '
      + 'vérification du stock, du plafond de crédit, des adresses '
      + 'de livraison et de facturation, puis notification';
    const svg = await load(
      `sequenceDiagram\n  A->>B: ${ longLabel }\n`);
    const messageTexts = [
      ...svg.querySelectorAll('g[data-item-id] text.us-msg-text')
    ];
    expect(messageTexts.length).toBeGreaterThan(1);
    for (const node of messageTexts) {
      expect(node.getBoundingClientRect().width).toBeLessThanOrEqual(300);
    }
    expect(messageTexts.map((node) => node.textContent).join(' '))
      .toBe(longLabel);
  });

  it('diagramme vide : un état vide lisible', async () => {
    element.setSource({ mermaid: 'sequenceDiagram\n' });
    await until(() =>
      element.shadowRoot.textContent.includes('Diagramme vide'));
  });

  it('30 participants et 300 messages en moins d’une seconde', async () => {
    const lines = [ 'sequenceDiagram' ];
    for (let i = 0; i < 30; i++) {
      lines.push(`  participant P${ i } as Service ${ i }`);
    }
    for (let i = 0; i < 300; i++) {
      lines.push(`  P${ i % 30 }->>P${ (i * 7 + 3) % 30 }: étape ${ i }`);
    }
    const source = lines.join('\n') + '\n';
    const start = performance.now();
    const svg = await load(source);
    const elapsed = performance.now() - start;
    expect(svg.querySelectorAll('g[data-item-id]').length)
      .toBeGreaterThan(300);
    expect(elapsed, `rendu en ${ Math.round(elapsed) } ms`)
      .toBeLessThan(1000);
    // défilement : le dessin déborde et sa zone le fait défiler, la
    // barre d'édition restant fixe au-dessus
    const scroller = element.shadowRoot
      .querySelector('.urban-sequence-scroll');
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    const editbar = element.shadowRoot.querySelector('.us-editbar');
    expect(editbar.getBoundingClientRect().bottom)
      .toBeLessThanOrEqual(scroller.getBoundingClientRect().top + 1);
  });

  it('le rendu suit le texte : setSource met le dessin à jour', async () => {
    let svg = await load('sequenceDiagram\n  A->>B: premier\n');
    expect(svg.textContent).toContain('premier');
    element.setSource({ mermaid: 'sequenceDiagram\n  A->>B: second\n' });
    await until(() => element.shadowRoot.querySelector('svg')
      .textContent.includes('second'));
    svg = element.shadowRoot.querySelector('svg');
    expect(svg.textContent).not.toContain('premier');
  });

  it('update() met le dessin à jour', async () => {
    const svg = await load('sequenceDiagram\n  A->>B: avant\n');
    const message = element.getModel().items[0];
    element.update(message.id, { label: 'après' });
    await until(() => element.shadowRoot.querySelector('svg')
      .textContent.includes('après'));
    void svg;
  });

  it('getDiagramSvg rend un SVG autonome (thème résolu)', async () => {
    await load(fixtures['../fixtures/roundtrip/01-exemple-contrat.mmd']);
    const svg = await element.getDiagramSvg();
    expect(svg).toContain('<svg');
    expect(svg).toContain('Créer la commande');
    expect(svg).not.toContain('var(');
  });

  it('les lignes inconnues : repère discret avec info-bulle', async () => {
    const svg = await load(
      fixtures['../fixtures/roundtrip/17-constructions-inconnues.mmd']);
    const markers = [ ...svg.querySelectorAll('g.us-unknown') ];
    expect(markers.length).toBeGreaterThanOrEqual(3);
    const tooltips = markers.map(
      (marker) => marker.querySelector('title')?.textContent ?? '');
    expect(tooltips.some((tip) => tip.startsWith('links A:'))).toBe(true);
  });

  it('le thème suit les variables --urban-sequence-* à chaud', async () => {
    const svg = await load(
      fixtures['../fixtures/roundtrip/01-exemple-contrat.mmd']);
    element.style.setProperty('--urban-sequence-accent', 'rgb(200, 10, 10)');
    const chip = svg.querySelector('circle.us-number');
    expect(chip).not.toBeNull();
    await until(() =>
      getComputedStyle(chip).fill === 'rgb(200, 10, 10)');
  });

  it('les 8 flèches : marqueurs et pointillés attendus', async () => {
    const svg = await load(fixtures['../fixtures/roundtrip/04-fleches.mmd']);
    const lines = [
      ...svg.querySelectorAll('g[data-item-id] .us-msg-line')
    ];
    expect(lines.length).toBe(8);
    const markerOf = (node) => node.getAttribute('marker-end') ?? '';
    expect(markerOf(lines[0])).toBe('');
    expect(markerOf(lines[2])).toContain('us-arrow');
    expect(markerOf(lines[4])).toContain('us-cross');
    expect(markerOf(lines[6])).toContain('us-async');
    expect(lines[1].classList.contains('us-dashed')).toBe(true);
    expect(lines[0].classList.contains('us-dashed')).toBe(false);
  });
});
