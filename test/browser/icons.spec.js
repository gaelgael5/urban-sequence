/**
 * Icônes de participants fournies par l'hôte (contrat : icons, clé
 * d'annexe icon, comportements.icones).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { toPlantUml, toSvg } from '../../src/index.ts';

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

const DB = '<svg viewBox="0 0 24 24"><ellipse class="db" cx="12" cy="6" '
  + 'rx="8" ry="3" fill="none" stroke="currentColor"/></svg>';
const PIEGE = '<svg viewBox="0 0 10 10" onload="window.__pwned=1">'
  + '<script>window.__pwned=2</script><a href="https://exemple.test">'
  + '<rect width="10" height="10"/></a><foreignObject><div>x</div>'
  + '</foreignObject></svg>';
const MMD = 'sequenceDiagram\n  participant A\n  actor B\n  A->>B: un\n';
const EXTEND = { version: 1, items: { A: { icon: 'db' }, B: { icon: 'db' } } };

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

async function load(extend = EXTEND) {
  element.setSource({ mermaid: MMD, extend });
  await until(() => element.shadowRoot.querySelector('svg'));
}
const iconsOf = (id) => element.shadowRoot
  .querySelectorAll(`g[data-item-id="${ id }"] .us-part-icon`);

describe('icônes de participants', () => {
  it('dessinée en haut et en bas, à la place du bonhomme d’un acteur', async () => {
    element.icons = { db: DB };
    await load();
    await until(() => iconsOf('A').length === 2);
    expect(iconsOf('B').length).toBe(2);
    expect(element.shadowRoot
      .querySelector('g[data-item-id="B"] .us-actor-figure')).toBeNull();
    expect(iconsOf('A')[0].querySelector('ellipse.db')).not.toBeNull();
  });

  it('sans catalogue, ou nom inconnu : dessin par défaut, sans erreur', async () => {
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail.code));
    await load();
    expect(iconsOf('A').length).toBe(0);
    expect(element.shadowRoot
      .querySelector('g[data-item-id="B"] .us-actor-figure')).not.toBeNull();
    element.icons = { autre: DB };
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(iconsOf('A').length).toBe(0);
    expect(errors).toEqual([]);
  });

  it('un SVG piégé est assaini (script, on…, lien externe, foreignObject)', async () => {
    window.__pwned = 0;
    element.icons = { db: PIEGE };
    await load();
    await until(() => iconsOf('A').length === 2);
    const html = iconsOf('A')[0].outerHTML;
    expect(html).not.toMatch(/script|onload|foreignObject|https:/i);
    expect(window.__pwned).toBe(0);
  });

  it('changer l’icône réécrit l’annexe, jamais le Mermaid ; vide retire la clé', async () => {
    element.icons = { db: DB, file: DB };
    await load({ version: 1, items: {} });
    // la première modification écrit les identifiants %% @id des
    // messages (règle du composant) : la référence est prise après
    element.update('A', { extend: { icon: 'db' } });
    const mermaid = element.getSource().mermaid;
    element.update('A', { extend: { icon: 'file' } });
    expect(element.getSource().extend.items.A.icon).toBe('file');
    expect(element.getSource().mermaid).toBe(mermaid);
    await until(() => iconsOf('A').length === 2);
    element.update('A', { extend: { icon: null } });
    expect(element.getSource().extend.items.A).toBeUndefined();
    expect(element.getSource().mermaid).toBe(mermaid);
  });

  it('exports : SVG avec l’icône, PlantUML en commentaire', async () => {
    element.icons = { db: DB };
    await load();
    expect(await element.exportSvg()).toContain('class="db"');
    expect(toSvg(MMD, { icons: { db: DB }, extend: EXTEND }))
      .toContain('class="db"');
    expect(element.exportPlantUml()).toContain('participant A\n\' icône : db');
    expect(toPlantUml(MMD)).not.toContain('icône');
  });

  it('les attributs de présentation de la racine (fill, stroke) sont gardés', async () => {
    element.icons = { db: '<svg viewBox="0 0 24 24" fill="none" '
      + 'stroke="currentColor" stroke-width="1.6" onclick="x()">'
      + '<rect x="3" y="3" width="18" height="7"/></svg>' };
    await load();
    await until(() => iconsOf('A').length === 2);
    const group = iconsOf('A')[0].querySelector('g');
    expect(group.getAttribute('fill')).toBe('none');
    expect(group.getAttribute('stroke')).toBe('currentColor');
    expect(iconsOf('A')[0].outerHTML).not.toContain('onclick');
  });
});

