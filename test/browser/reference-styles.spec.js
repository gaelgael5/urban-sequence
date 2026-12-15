/**
 * Style du trait des messages imposé par l'hôte selon le type de leur
 * objet lié (contrat : setReferenceStyles, getReferenceStyles,
 * MessageStyle — depuis 2.1.0).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { exportDocument, toSvg } from '../../src/index.ts';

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

const MMD = [
  'sequenceDiagram',
  '  participant C as Client',
  '  participant A as API',
  '  %% @m-1',
  '  C-->>A: lié à un flux',
  '  %% @m-2',
  '  C-->>A: sans lien',
  '  %% @m-3',
  '  A->>C: trait plein lié à un flux',
  '  %% @m-4',
  '  A->>A: vers soi, lié à un événement',
  ''
].join('\n');

const EXTEND = {
  version: 1,
  items: {
    'm-1': { reference: { cle: 'FLX-1', type: 'flux', nom: 'Flux commande' } },
    'm-3': { reference: { cle: 'FLX-2', type: 'flux' } },
    'm-4': { reference: { cle: 'EVT-1', type: 'evenement' } }
  }
};

const ROUGE = 'rgb(192, 57, 43)';
const ENCRE = 'rgb(19, 35, 46)'; // --urban-sequence-text par défaut
const ACCENT = 'rgb(15, 92, 85)';

let element;
let events;

function make() {
  const created = document.createElement('urban-sequence');
  created.style.width = '800px';
  created.style.height = '420px';
  return created;
}

beforeEach(() => {
  element = make();
  document.body.appendChild(element);
  events = [];
  for (const type of [ 'urban-sequence-change', 'urban-sequence-select',
    'urban-sequence-history', 'urban-sequence-error' ]) {
    element.addEventListener(type, () => events.push(type));
  }
});

afterEach(() => {
  element.remove();
  vi.restoreAllMocks();
});

async function load(target = element) {
  target.setSource({ mermaid: MMD, extend: EXTEND });
  await until(() => target.shadowRoot.querySelector('svg'));
  events = [];
}

const line = (id, target = element) => target.shadowRoot
  .querySelector(`g[data-item-id="${ id }"] .us-msg-line`);
const look = (id, target = element) => {
  const style = getComputedStyle(line(id, target));
  return {
    stroke: style.stroke,
    width: style.strokeWidth,
    dash: style.strokeDasharray,
    cap: style.strokeLinecap
  };
};
const styled = (id, target = element) =>
  /\bus-ref-\d+\b/.test(line(id, target)?.getAttribute('class') ?? '');
const markerFill = (id, target = element) => {
  const url = line(id, target).getAttribute('marker-end');
  const markerId = /#([^)]+)\)/.exec(url)[1];
  return target.shadowRoot.querySelector(`marker[id="${ markerId }"] path`)
    .getAttribute('fill');
};

describe('setReferenceStyles : le trait suit le type de l’objet lié', () => {
  it('motif plein : un -->> lié à un flux est plein, un -->> sans lien reste en tirets', async () => {
    await load();
    expect(look('m-1').dash).not.toBe('none');
    element.setReferenceStyles({ flux: { motif: 'plein' } });
    await until(() => styled('m-1'));
    expect(look('m-1').dash).toBe('none');
    expect(look('m-2').dash).not.toBe('none');
    expect(styled('m-2')).toBe(false);
    // la pointe reste celle de la flèche, couleur inchangée
    expect(line('m-1').getAttribute('marker-end')).toBe('url(#us-arrow)');
    expect(look('m-1').stroke).toBe(ENCRE);
  });

  it('couleur et épaisseur : le trait et sa pointe ; un -->> reste en tirets', async () => {
    await load();
    element.setReferenceStyles({ flux: { couleur: '#c0392b', epaisseur: 3 } });
    await until(() => styled('m-1'));
    expect(look('m-1')).toMatchObject({ stroke: ROUGE, width: '3px' });
    expect(look('m-1').dash).not.toBe('none'); // motif de la flèche gardé
    expect(markerFill('m-1')).toBe('#c0392b');
    expect(look('m-3')).toMatchObject({ stroke: ROUGE, width: '3px',
      dash: 'none' });
    expect(look('m-2')).toMatchObject({ stroke: ENCRE, width: '1.3px' });
    expect(markerFill('m-2')).not.toBe('#c0392b');
  });

  it('pointillés sur un message vers soi-même ; tirets sur un trait plein', async () => {
    await load();
    element.setReferenceStyles({
      evenement: { motif: 'pointilles' },
      flux: { motif: 'tirets' }
    });
    await until(() => styled('m-4'));
    expect(line('m-4').tagName).toBe('path');
    expect(look('m-4').dash).toMatch(/^0\.01(px)?,? /);
    expect(look('m-4').cap).toBe('round');
    expect(look('m-3').dash).not.toBe('none');
  });

  it('{} : les traits des flèches Mermaid reviennent, sans rechargement', async () => {
    await load();
    element.setReferenceStyles({ flux: { motif: 'plein', couleur: '#c0392b' } });
    await until(() => styled('m-1'));
    element.setReferenceStyles({});
    await until(() => !styled('m-1'));
    expect(look('m-1')).toMatchObject({ stroke: ENCRE });
    expect(look('m-1').dash).not.toBe('none');
    expect(line('m-1').getAttribute('marker-end')).toBe('url(#us-arrow)');
    expect(element.getReferenceStyles()).toEqual({});
    expect(events).toEqual([]);
  });

  it('valeurs invalides ignorées champ par champ, avertissement en console, sans exception', async () => {
    await load();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => element.setReferenceStyles({
      flux: { motif: 'zigzag', epaisseur: 7, couleur: '', fleche: 'x' },
      evenement: { couleur: 'pas-une-couleur', epaisseur: '3', motif: 'tirets' },
      bornes: { epaisseur: 1 },
      haut: { epaisseur: 6 },
      bas: { epaisseur: 0.5 },
      autre: 'rouge'
    })).not.toThrow();
    expect(warn.mock.calls.length).toBe(8);
    expect(warn.mock.calls.every(([ text ]) => /setReferenceStyles/.test(text)))
      .toBe(true);
    expect(element.getReferenceStyles()).toEqual({
      flux: {},
      evenement: { motif: 'tirets' },
      bornes: { epaisseur: 1 },
      haut: { epaisseur: 6 },
      bas: {}
    });
    await until(() => styled('m-4'));
    expect(styled('m-1')).toBe(false); // aucun champ valide : rien ne change
    expect(look('m-1')).toMatchObject({ stroke: ENCRE, width: '1.3px' });

    warn.mockClear();
    expect(() => element.setReferenceStyles(null)).not.toThrow();
    expect(() => element.setReferenceStyles([ 'flux' ])).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(element.getReferenceStyles()).toEqual({});
    expect(events).toEqual([]);
  });

  it('permis avant l’ajout au document et en lecture seule ; gardé après un rechargement', async () => {
    const detached = make();
    detached.setReferenceStyles({ flux: { couleur: '#c0392b' } });
    expect(detached.getReferenceStyles()).toEqual({ flux: { couleur: '#c0392b' } });
    document.body.appendChild(detached);
    try {
      await load(detached);
      await until(() => styled('m-1', detached));
      expect(look('m-1', detached).stroke).toBe(ROUGE);

      detached.readonly = true;
      expect(() => detached.setReferenceStyles({ flux: { epaisseur: 4 } }))
        .not.toThrow();
      await until(() => look('m-1', detached).width === '4px');

      // rechargement (setSource) : la table reste appliquée
      detached.setSource({ mermaid: MMD.replace('sans lien', 'autre texte'),
        extend: EXTEND });
      await until(() => line('m-2', detached)?.closest('g')
        .textContent.includes('autre texte'));
      expect(look('m-1', detached).width).toBe('4px');
      expect(look('m-3', detached).width).toBe('4px');
    } finally {
      detached.remove();
    }
  });

  it('lier ou délier un objet met le trait à jour aussitôt', async () => {
    await load();
    element.setReferenceStyles({ flux: { couleur: '#c0392b' } });
    await until(() => styled('m-1'));
    expect(look('m-2').stroke).toBe(ENCRE);
    element.update('m-2', { extend: { reference: { cle: 'FLX-3', type: 'flux' } } });
    await until(() => styled('m-2'));
    expect(look('m-2').stroke).toBe(ROUGE);
    element.update('m-2', { extend: { reference: { cle: 'FLX-3', type: 'autre' } } });
    await until(() => !styled('m-2'));
    element.update('m-1', { extend: { reference: null } });
    await until(() => !styled('m-1'));
    expect(look('m-1').stroke).toBe(ENCRE);
    // référence mal formée (clé vide) : pas de lien, pas de style
    element.update('m-1', { extend: { reference: { cle: '', type: 'flux' } } });
    await until(() => line('m-1'));
    expect(styled('m-1')).toBe(false);
  });

  it('jamais enregistré : .mmd et annexe identiques, aucun événement, aucun historique', async () => {
    await load();
    const source = element.getSource();
    const mermaid = element.exportMermaid();
    const canUndo = element.canUndo;
    events = [];
    element.setReferenceStyles({ flux: { motif: 'pointilles', couleur: '#c0392b',
      epaisseur: 2 } });
    await until(() => styled('m-1'));
    expect(element.getSource()).toEqual(source);
    expect(JSON.stringify(element.getSource())).not.toMatch(/c0392b|pointilles/);
    expect(element.exportMermaid()).toBe(mermaid);
    expect(element.getModel().items.find((i) => i.id === 'm-1').extend)
      .toEqual(EXTEND.items['m-1']);
    expect(element.canUndo).toBe(canUndo);
    expect(events).toEqual([]);
  });

  it('exportSvg, exportDiagram et les fonctions pures dessinent le style', async () => {
    await load();
    const before = await element.exportSvg();
    expect(before).not.toMatch(/c0392b/);
    element.setReferenceStyles({ flux: { motif: 'plein', couleur: '#c0392b',
      epaisseur: 3 } });
    const svg = await element.exportSvg();
    expect(svg).toMatch(/\.us-msg-line\.us-ref-0\{stroke:#c0392b;stroke-width:3px;stroke-dasharray:none;\}/);
    expect(svg).toMatch(/<marker id="us-arrow-ref-0"[^>]*><path [^>]*fill="#c0392b"/);
    expect(svg).toMatch(/class="us-msg-line us-dashed us-ref-0"/);
    expect(await element.getDiagramSvg()).toBe(svg);
    // invariant du standard : current / transparent / 16 = en-tête + exportSvg
    const result = await element.exportDiagram({ format: 'svg',
      options: { theme: 'current', background: 'transparent', margin: 16 } });
    expect(result.content).toBe('<?xml version="1.0" encoding="UTF-8"?>\n' + svg);
    // fonctions pures : même table, même dessin
    const pure = toSvg(MMD, { extend: EXTEND,
      referenceStyles: { flux: { motif: 'plein', couleur: '#c0392b', epaisseur: 3 } } });
    expect(pure).toMatch(/stroke:#c0392b;stroke-width:3px/);
    expect(toSvg(MMD, { extend: EXTEND })).not.toMatch(/c0392b/);
    const pureResult = await exportDocument({ mermaid: MMD, extend: EXTEND },
      { format: 'svg' },
      { referenceStyles: { flux: { couleur: '#c0392b' } } });
    expect(pureResult.content).toMatch(/stroke:#c0392b/);
  });

  it('un message stylé sélectionné prend l’accent, sans s’amincir', async () => {
    await load();
    element.setReferenceStyles({ flux: { couleur: '#c0392b', epaisseur: 4 } });
    await until(() => styled('m-1'));
    element.select('m-1');
    await until(() => look('m-1').stroke === ACCENT);
    expect(look('m-1').width).toBe('4px');
  });

  it('getReferenceStyles rend une copie ; un type hérité d’Object n’est pas un style', async () => {
    await load();
    const table = { flux: { couleur: '#c0392b' } };
    element.setReferenceStyles(table);
    table.flux.couleur = 'blue';
    const copy = element.getReferenceStyles();
    copy.flux.couleur = 'green';
    expect(element.getReferenceStyles()).toEqual({ flux: { couleur: '#c0392b' } });
    element.update('m-2', { extend: { reference: { cle: 'X', type: 'constructor' } } });
    await until(() => styled('m-1'));
    expect(styled('m-2')).toBe(false);
  });
});
