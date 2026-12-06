/**
 * Zoom (contrat : zoom, zoomIn, zoomOut, zoomTo, fit,
 * urban-sequence-zoom, comportements.zoom) et centrage du dessin.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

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
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const HUIT = 'sequenceDiagram\n'
  + Array.from({ length: 8 }, (_, i) =>
    `  participant P${ i } as Service numéro ${ i }\n`).join('')
  + '  %% @m-loin\n  P0->>P7: un message qui traverse\n'
  + '  %% @m-bord\n  P6->>P7: au bord droit\n';
const LONG = 'sequenceDiagram\n  participant A\n  participant B\n'
  + Array.from({ length: 20 }, (_, i) => `  A->>B: étape ${ i }\n`).join('');
/** Large et haut : de la place pour défiler dans les deux sens. */
const GRAND = HUIT + Array.from({ length: 30 }, (_, i) =>
  `  %% @m-g${ i }\n  P${ i % 7 }->>P${ (i % 7) + 1 }: étape ${ i }\n`).join('');

let element;
let changes;
let zooms;

beforeEach(() => {
  element = document.createElement('urban-sequence');
  element.style.width = '700px';
  element.style.height = '420px';
  document.body.appendChild(element);
  changes = 0;
  zooms = [];
  element.addEventListener('urban-sequence-change', () => changes++);
  element.addEventListener('urban-sequence-zoom',
    (event) => zooms.push(event.detail));
});

afterEach(() => {
  element.remove();
});

async function load(mermaid) {
  element.setSource({ mermaid });
  await until(() => element.shadowRoot.querySelector('svg'));
  await frame();
}

const root = () => element.shadowRoot;
const svg = () => root().querySelector('svg');
const scroller = () => root().querySelector('.urban-sequence-scroll');
const zoomButton = (label) => root()
  .querySelector(`.us-zoom button[aria-label^="${ label }"]`);
const lineOf = (id) => root()
  .querySelector(`g[data-item-id="${ id }"] .us-msg-line`)
  .getBoundingClientRect();

describe('zoom', () => {
  it('« Ajuster à la largeur » : 8 participants sans défilement horizontal', async () => {
    await load(HUIT);
    expect(scroller().scrollWidth).toBeGreaterThan(scroller().clientWidth);
    zoomButton('Ajuster à la largeur').click();
    await until(() => scroller().scrollWidth <= scroller().clientWidth + 1);
    expect(element.zoom).toBeLessThan(1);
    expect(zooms.at(-1).mode).toBe('fit-width');
  });

  it('« Tout afficher » : un long diagramme tient dans la zone', async () => {
    await load(LONG);
    element.fit('all');
    await until(() => scroller().scrollHeight <= scroller().clientHeight + 1
      && scroller().scrollWidth <= scroller().clientWidth + 1);
  });

  it('fit() : petit diagramme agrandi au plafond (150 %) et au milieu', async () => {
    await load('sequenceDiagram\n  A->>B: un\n');
    element.fit();
    expect(element.zoom).toBe(1.5);
    expect(zooms.at(-1)).toEqual({ zoom: 1.5, mode: 'fit' });
    await frame();
    const view = scroller().getBoundingClientRect();
    const box = svg().getBoundingClientRect();
    expect(Math.abs((box.left + box.right) / 2
      - (view.left + view.right) / 2)).toBeLessThan(2);
    expect(Math.abs((box.top + box.bottom) / 2
      - (view.top + view.bottom) / 2)).toBeLessThan(2);
  });

  it('fit() : le plus grand niveau où tout tient, entre les bornes', async () => {
    await load(exemple);
    element.fit();
    const level = element.zoom;
    expect(level).toBeGreaterThanOrEqual(0.75);
    expect(level).toBeLessThanOrEqual(1.5);
    await frame();
    // tout le dessin est visible sans défiler, sauf si un plancher ou
    // plafond a été atteint
    if (level > 0.75 && level < 1.5) {
      expect(scroller().scrollWidth).toBeLessThanOrEqual(scroller().clientWidth);
      expect(scroller().scrollHeight).toBeLessThanOrEqual(scroller().clientHeight);
    }
  });

  it('fit() : trop haut même à 75 % : plancher, centré en largeur, depuis le haut', async () => {
    await load(LONG);
    scroller().scrollTop = 200;
    element.fit();
    expect(element.zoom).toBe(0.75);
    await frame();
    expect(scroller().scrollHeight).toBeGreaterThan(scroller().clientHeight);
    expect(scroller().scrollTop).toBe(0);
    const view = scroller().getBoundingClientRect();
    const box = svg().getBoundingClientRect();
    expect(Math.abs((box.left + box.right) / 2
      - (view.left + view.right) / 2)).toBeLessThan(2);
    expect(box.top).toBeGreaterThanOrEqual(view.top - 1);
  });

  it('fit() : trop large même à 75 % : milieu de la largeur montré', async () => {
    await load(GRAND);
    element.fit();
    expect(element.zoom).toBe(0.75);
    await frame();
    const s = scroller();
    expect(s.scrollWidth).toBeGreaterThan(s.clientWidth);
    expect(Math.abs(s.scrollLeft - (s.scrollWidth - s.clientWidth) / 2))
      .toBeLessThan(2);
    expect(s.scrollTop).toBe(0);
  });

  it('centré à tous les niveaux tant que le dessin est plus petit que la zone', async () => {
    await load('sequenceDiagram\n  A->>B: un\n');
    for (const level of [ 0.5, 1, 1.25 ]) {
      element.zoomTo(level);
      await frame();
      const view = scroller().getBoundingClientRect();
      const box = svg().getBoundingClientRect();
      expect(Math.abs((box.left + box.right) / 2
        - (view.left + view.right) / 2)).toBeLessThan(2);
      expect(Math.abs((box.top + box.bottom) / 2
        - (view.top + view.bottom) / 2)).toBeLessThan(2);
    }
  });

  it('bouton ⤢ « Ajuster pour lire » : mode fit ; un niveau choisi le quitte', async () => {
    await load(exemple);
    zoomButton('Ajuster pour lire').click();
    expect(zooms.at(-1).mode).toBe('fit');
    element.zoomIn();
    expect(zooms.at(-1).mode).toBe('fixed');
  });

  it('le mode seul change (même niveau) : urban-sequence-zoom quand même', async () => {
    await load('sequenceDiagram\n  A->>B: un\n');
    element.zoomTo(1.5);
    expect(zooms.at(-1)).toEqual({ zoom: 1.5, mode: 'fixed' });
    element.fit();
    expect(zooms.at(-1)).toEqual({ zoom: 1.5, mode: 'fit' });
    const count = zooms.length;
    element.fit(); // rien ne change : pas d'événement
    expect(zooms.length).toBe(count);
  });

  it('hôte zoom="fit" : ajusté et centré au chargement, et au redimensionnement', async () => {
    element.setAttribute('zoom', 'fit');
    await load('sequenceDiagram\n  A->>B: un\n');
    await until(() => element.zoom === 1.5);
    expect(zooms.at(-1).mode).toBe('fit');
    element.style.width = '320px';
    element.style.height = '300px';
    await until(() => element.zoom < 1.5);
    expect(element.zoom).toBeGreaterThanOrEqual(0.75);
    await frame();
    const view = scroller().getBoundingClientRect();
    const box = svg().getBoundingClientRect();
    expect(Math.abs((box.left + box.right) / 2
      - (view.left + view.right) / 2)).toBeLessThan(2);
  });

  it('fit : la zone rétrécit sans l’élément (barre plus haute) : réajusté', async () => {
    await load(exemple);
    element.fit();
    const first = element.zoom;
    expect(first).toBeGreaterThan(0.8);
    root().querySelector('.us-editbar').style.paddingBottom = '140px';
    await until(() => element.zoom < first - 0.05);
    expect(zooms.at(-1).mode).toBe('fit');
  });

  it('Ctrl + molette : zoom autour du pointeur, le message reste dessous', async () => {
    await load(GRAND);
    scroller().scrollLeft = scroller().scrollWidth / 3;
    scroller().scrollTop = scroller().scrollHeight / 3;
    await frame();
    const target = [ ...root().querySelectorAll('g[data-item-id^="m-g"]') ]
      .find((node) => {
        const r = node.getBoundingClientRect();
        const v = scroller().getBoundingClientRect();
        return r.left > v.left + 40 && r.right < v.right - 40
          && r.top > v.top + 40 && r.bottom < v.bottom - 40;
      }).getAttribute('data-item-id');
    const before = lineOf(target);
    const x = (before.left + before.right) / 2;
    const y = before.top;
    root().querySelector('.urban-sequence-diagram').dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true, composed: true, cancelable: true, ctrlKey: true,
        deltaY: -200, clientX: x, clientY: y
      }));
    expect(element.zoom).toBeGreaterThan(1.2);
    await frame();
    const after = lineOf(target);
    expect(Math.abs(after.top - y)).toBeLessThan(3);
    expect(x).toBeGreaterThan(after.left);
    expect(x).toBeLessThan(after.right);
  });

  it('à 50 % puis 200 % : le clic au plus près sélectionne toujours la flèche', async () => {
    await load(exemple);
    for (const level of [ 0.5, 2 ]) {
      element.zoomTo(level);
      await frame();
      const line = lineOf('m-7f3a');
      svg().dispatchEvent(new MouseEvent('click', {
        bubbles: true, composed: true, cancelable: true,
        clientX: (line.left + line.right) / 2,
        clientY: line.bottom + 4 * level
      }));
      expect(element.getSelection()[0]?.id).toBe('m-7f3a');
      element.select([]);
    }
  });

  it('à 200 % : le double-clic ouvre le champ sur l’étiquette', async () => {
    await load(exemple);
    element.zoomTo(2);
    await frame();
    const text = root().querySelector('g[data-item-id="m-7f3a"] text');
    const r = text.getBoundingClientRect();
    text.dispatchEvent(new MouseEvent('dblclick', {
      bubbles: true, composed: true, cancelable: true,
      clientX: (r.left + r.right) / 2, clientY: (r.top + r.bottom) / 2
    }));
    const input = await until(() => root().querySelector('.us-label-editor'));
    const box = input.getBoundingClientRect();
    expect(box.top).toBeLessThan(r.bottom);
    expect(box.bottom).toBeGreaterThan(r.top);
    expect(parseFloat(input.style.fontSize)).toBeCloseTo(26, 0);
  });

  it('bornes : « + » désactivé à 400 %, « − » à 25 %', async () => {
    await load(exemple);
    element.zoomTo(10);
    expect(element.zoom).toBe(4);
    await until(() => zoomButton('Agrandir').disabled);
    element.zoomIn();
    expect(element.zoom).toBe(4);
    element.zoomTo(0.01);
    expect(element.zoom).toBe(0.25);
    await until(() => zoomButton('Réduire').disabled);
  });

  it('paliers ; aucun événement de changement ; export à 100 %', async () => {
    await load(exemple);
    const svg100 = await element.getDiagramSvg();
    element.zoomIn();
    expect(element.zoom).toBe(1.25);
    element.zoomOut();
    element.zoomOut();
    expect(element.zoom).toBe(0.75);
    expect(changes).toBe(0);
    expect(zooms.map((z) => z.zoom)).toEqual([ 1.25, 1, 0.75 ]);
    expect(await element.getDiagramSvg()).toBe(svg100);
  });

  it('hôte zoom="fit-width" : ajusté au chargement, et au redimensionnement', async () => {
    element.setAttribute('zoom', 'fit-width');
    await load(HUIT);
    await until(() => element.zoom < 1
      && scroller().scrollWidth <= scroller().clientWidth + 1);
    const first = element.zoom;
    element.style.width = '500px';
    await until(() => element.zoom < first - 0.05);
    element.zoomTo(1); // choix de l'utilisateur : le mode ajusté cesse
    element.style.width = '650px';
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(element.zoom).toBe(1);
  });

  it('clavier : Ctrl+= , Ctrl+- , Ctrl+0 ; lecture seule : le zoom marche', async () => {
    await load(exemple);
    element.readonly = true;
    const wrap = root().querySelector('.urban-sequence-diagram-wrap');
    const press = (key) => wrap.dispatchEvent(new KeyboardEvent('keydown', {
      key, ctrlKey: true, bubbles: true, composed: true, cancelable: true
    }));
    press('=');
    expect(element.zoom).toBe(1.25);
    press('-');
    press('-');
    expect(element.zoom).toBe(0.75);
    press('0');
    expect(element.zoom).toBe(1);
  });

  it('à 200 % : glisser un participant le place au bon endroit', async () => {
    await load('sequenceDiagram\n  participant A\n  participant B\n'
      + '  participant C\n  A->>B: un\n');
    element.zoomTo(2);
    await frame();
    const box = (id) => root().querySelector(`g[data-item-id="${ id }"]`);
    const centre = (id) => {
      const r = box(id).getBoundingClientRect();
      return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
    };
    const pointer = (target, type, x, y) => target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, composed: true,
        cancelable: true, clientX: x, clientY: y, pointerId: 9,
        isPrimary: true, button: 0 }));
    const c = centre('C');
    const x = (centre('A').x + centre('B').x) / 2;
    pointer(box('C'), 'pointerdown', c.x, c.y);
    pointer(box('C'), 'pointerup', c.x, c.y);
    pointer(box('C'), 'pointerdown', c.x, c.y);
    pointer(svg(), 'pointermove', c.x - 10, c.y);
    pointer(svg(), 'pointermove', x, c.y);
    pointer(svg(), 'pointerup', x, c.y);
    expect(element.getModel().participants.map((p) => p.id))
      .toEqual([ 'A', 'C', 'B' ]);
  });
});

