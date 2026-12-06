/**
 * Recherche par le libellé, délégué search de l'hôte et sélection par
 * clé (contrat : search, select, ObjectMatch, SearchCandidate,
 * delegues.search — depuis 2.0.0).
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
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const COMMANDES = [
  'sequenceDiagram',
  '  participant S as Service des commandes',
  '  participant C as Commande',
  '  participant P as Paiement',
  '  %% @m-1',
  '  S->>C: Valider la commande',
  '  %% @m-2',
  '  C->>P: Étape 10',
  '  %% @m-3',
  '  C->>P: étape 9',
  '  %% @n-1',
  '  Note over C: Commande<br/>en attente',
  '  %% @b-1',
  '  alt Commande payée',
  '    %% @m-5',
  '    P-->>C: OK',
  '  else rupture',
  '    %% @m-4',
  '    P-->>C: OK',
  '  end',
  '  %% @b-2',
  '  rect rgb(200,220,255)',
  '    %% @m-6',
  '    C->>S: fin',
  '  end',
  '  %% @b-3',
  '  loop',
  '    %% @m-7',
  '    C->>S: relance',
  '  end',
  ''
].join('\n');

/** Tous les objets de COMMANDES, par ordre alphabétique du libellé
 * (collation fr, numérique), puis de la clé. */
const ALPHABETIQUE = [
  'b-2', 'b-3', 'C', 'n-1', 'b-1', 'm-3', 'm-2', 'm-6', 'm-4', 'm-5',
  'P', 'm-7', 'S', 'm-1'
];

const LONG = 'sequenceDiagram\n  participant A\n  participant B\n'
  + Array.from({ length: 40 }, (_, i) =>
    `  %% @m-${ i }\n  A->>B: étape ${ i }\n`).join('');

let element;
let events;

beforeEach(() => {
  element = document.createElement('urban-sequence');
  element.style.width = '700px';
  element.style.height = '420px';
  document.body.appendChild(element);
  events = [];
  for (const type of [ 'urban-sequence-change', 'urban-sequence-select',
    'urban-sequence-zoom', 'urban-sequence-error',
    'urban-sequence-history' ]) {
    element.addEventListener(type, () => events.push(type));
  }
});

afterEach(() => {
  element.remove();
});

async function load(mermaid) {
  element.setSource({ mermaid });
  await until(() => element.shadowRoot.querySelector('svg'));
  await frame();
  events = [];
}

const scroller = () => element.shadowRoot
  .querySelector('.urban-sequence-scroll');
const keys = (matches) => matches.map((match) => match.cle);
const selected = () => element.getSelection().map((item) => item.id);

/** Un délégué search qui note ses appels et rend `answer(texte,
 * candidats)`. */
function spy(answer = (texte, candidats) =>
  candidats.filter((c) => c.trouve).map((c) => c.cle)) {
  const calls = [];
  const search = (texte, candidats) => {
    calls.push({ texte, candidats });
    return answer(texte, candidats);
  };
  return { calls, search };
}

describe('search(texte), sans délégué', () => {
  it('rend une promesse de [{ cle, libelle }] : commençant par le texte, puis le contenant, alphabétique dans chaque groupe', async () => {
    await load(COMMANDES);
    const pending = element.search('commande');
    expect(pending).toBeInstanceOf(Promise);
    const found = await pending;
    expect(found).toEqual([
      { cle: 'C', libelle: 'Commande' },
      { cle: 'n-1', libelle: 'Commande en attente' },
      { cle: 'b-1', libelle: 'Commande payée / rupture' },
      { cle: 'S', libelle: 'Service des commandes' },
      { cle: 'm-1', libelle: 'Valider la commande' }
    ]);
    for (const match of found) {
      expect(Object.keys(match).sort()).toEqual([ 'cle', 'libelle' ]);
    }
  });

  it('collation fr numérique, puis la clé à libellé égal', async () => {
    await load(COMMANDES);
    // « étape 9 » avant « Étape 10 » : numérique, accents et casse
    // ignorés pour trouver
    expect(keys(await element.search('ETAPE'))).toEqual([ 'm-3', 'm-2' ]);
    // deux « OK » : m-4 avant m-5, quoique m-5 vienne d'abord
    expect(await element.search('ok')).toEqual([
      { cle: 'm-4', libelle: 'OK' },
      { cle: 'm-5', libelle: 'OK' }
    ]);
  });

  it('casse, accents et espaces ignorés ; le libellé d’un bloc réunit ses branches', async () => {
    await load(COMMANDES);
    expect(keys(await element.search('  COMMANDE   PAYEE '))).toEqual([ 'b-1' ]);
    expect(keys(await element.search('payée / rupture'))).toEqual([ 'b-1' ]);
    expect(keys(await element.search('Rupture'))).toEqual([ 'b-1' ]);
    expect(keys(await element.search('en attente'))).toEqual([ 'n-1' ]);
    expect(await element.search('introuvable')).toEqual([]);
  });

  it('objet sans nom (zone rect, bloc sans libellé) : son libellé est sa clé', async () => {
    await load(COMMANDES);
    expect(await element.search('b-')).toEqual([
      { cle: 'b-2', libelle: 'b-2' },
      { cle: 'b-3', libelle: 'b-3' }
    ]);
    expect(await element.search('rgb')).toEqual([]); // la couleur n'est pas un nom
    expect(await element.search('loop')).toEqual([]);
  });

  it('texte vide : tous les objets, par ordre alphabétique', async () => {
    await load(COMMANDES);
    expect(keys(await element.search(''))).toEqual(ALPHABETIQUE);
    expect(keys(await element.search('   '))).toEqual(ALPHABETIQUE);
  });

  it('aucun diagramme chargé : [] ; texte qui n’est pas une chaîne : rejet TypeError', async () => {
    expect(await element.search('commande')).toEqual([]);
    expect(await element.search('')).toEqual([]);
    element.setSource({ mermaid: 'graph TD\n  A-->B' });
    expect(await element.search('')).toEqual([]); // NOT_SEQUENCE : pas de modèle
    await expect(element.search(undefined)).rejects.toThrow(TypeError);
    await expect(element.search(42)).rejects.toThrow(TypeError);
  });

  it('ne change rien : ni document, ni sélection, ni vue ; aucun événement', async () => {
    await load(LONG);
    element.select('m-3');
    scroller().scrollTop = 120;
    events = [];
    const source = element.getSource();
    const zoom = element.zoom;
    await element.search('étape');
    await element.search('');
    expect(events).toEqual([]);
    expect(selected()).toEqual([ 'm-3' ]);
    expect(scroller().scrollTop).toBe(120);
    expect(element.zoom).toBe(zoom);
    expect(element.getSource()).toEqual(source);
  });

  it('suit le document : un objet renommé est trouvé sous son nouveau nom', async () => {
    await load(COMMANDES);
    element.update('m-6', { label: 'Clôturer le dossier' });
    expect(await element.search('cloturer')).toEqual([
      { cle: 'm-6', libelle: 'Clôturer le dossier' }
    ]);
    expect(keys(await element.search('fin'))).toEqual([]);
  });

  it('un délégué textEditor seul ne change rien à la recherche', async () => {
    await load(COMMANDES);
    const before = await element.search('commande');
    element.delegates = { textEditor: () => () => {} };
    expect(await element.search('commande')).toEqual(before);
  });
});

describe('délégué search', () => {
  it('appelé une fois avec le texte tel quel et TOUS les objets : trouvés d’abord (ordre par défaut), puis les autres par ordre alphabétique', async () => {
    await load(COMMANDES);
    const delegate = spy();
    element.delegates = { search: delegate.search };
    const found = await element.search('  Commande');
    expect(delegate.calls).toHaveLength(1);
    const [ { texte, candidats } ] = delegate.calls;
    expect(texte).toBe('  Commande');
    expect(keys(candidats)).toEqual([
      'C', 'n-1', 'b-1', 'S', 'm-1',
      'b-2', 'b-3', 'm-3', 'm-2', 'm-6', 'm-4', 'm-5', 'P', 'm-7'
    ]);
    expect(candidats.map((c) => c.trouve)).toEqual([
      true, true, true, true, true,
      false, false, false, false, false, false, false, false, false
    ]);
    // les trouvés redonnent exactement le résultat par défaut
    element.delegates = {};
    const defaut = await element.search('  Commande');
    expect(keys(candidats.filter((c) => c.trouve))).toEqual(keys(defaut));
    expect(found).toEqual(defaut);
  });

  it('chaque candidat : cle, libelle, trouve et l’Item vivant (une copie), une relation porte from et to', async () => {
    await load(COMMANDES);
    element.update('m-1', { extend: {
      reference: { cle: 'FLX-1', type: 'flux', nom: 'Flux commande' } } });
    element.update('P', { label: 'Paiement en ligne' }); // non enregistré
    const delegate = spy();
    element.delegates = { search: delegate.search };
    await element.search('');
    const { candidats } = delegate.calls[0];
    const model = element.getModel();
    const items = new Map([ ...model.participants, ...model.items ]
      .map((item) => [ item.id, item ]));
    for (const candidat of candidats) {
      expect(Object.keys(candidat).sort())
        .toEqual([ 'cle', 'libelle', 'objet', 'trouve' ]);
      expect(candidat.objet).toEqual(items.get(candidat.cle));
    }
    const byKey = new Map(candidats.map((c) => [ c.cle, c ]));
    expect(byKey.get('P').libelle).toBe('Paiement en ligne');
    expect(byKey.get('m-1').objet).toMatchObject({ kind: 'message',
      from: 'S', to: 'C',
      extend: { reference: { cle: 'FLX-1', type: 'flux' } } });
    // une copie : la modifier ne change pas le diagramme
    const source = element.getSource();
    byKey.get('m-1').objet.label = 'modifié';
    byKey.get('m-1').objet.extend.reference.cle = 'AUTRE';
    expect(element.getSource()).toEqual(source);
    expect(element.getModel().items.find((i) => i.id === 'm-1').extend
      .reference.cle).toBe('FLX-1');
  });

  it('texte vide : tous les candidats ont trouve: true', async () => {
    await load(COMMANDES);
    const delegate = spy();
    element.delegates = { search: delegate.search };
    await element.search('');
    const { candidats } = delegate.calls[0];
    expect(keys(candidats)).toEqual(ALPHABETIQUE);
    expect(candidats.every((c) => c.trouve)).toBe(true);
  });

  it('l’ordre rendu par le délégué est respecté, objets non trouvés compris', async () => {
    await load(COMMANDES);
    element.delegates = { search: () => [ 'm-7', 'C', 'b-2' ] };
    expect(await element.search('commande')).toEqual([
      { cle: 'm-7', libelle: 'relance' },
      { cle: 'C', libelle: 'Commande' },
      { cle: 'b-2', libelle: 'b-2' }
    ]);
    element.delegates = { search: () => [] };
    expect(await element.search('commande')).toEqual([]);
  });

  it('délégué asynchrone : sa promesse est attendue', async () => {
    await load(COMMANDES);
    element.delegates = {
      search: async (texte, candidats) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return candidats.filter((c) => c.objet.kind === 'participant')
          .map((c) => c.cle);
      }
    };
    expect(keys(await element.search('zzz'))).toEqual([ 'C', 'P', 'S' ]);
  });

  it('clés inconnues ignorées ; un doublon ne compte qu’une fois, à sa première place', async () => {
    await load(COMMANDES);
    element.delegates = {
      search: () => [ 'x-inconnu', 'C', 'm-1', 'C', 'Commande', 'm-1', 'P' ]
    };
    expect(await element.search('')).toEqual([
      { cle: 'C', libelle: 'Commande' },
      { cle: 'm-1', libelle: 'Valider la commande' },
      { cle: 'P', libelle: 'Paiement' }
    ]);
  });

  it('rejet du délégué : search rejette avec la même erreur (synchrone ou non)', async () => {
    await load(COMMANDES);
    const error = new Error('service de la carto indisponible');
    element.delegates = { search: () => Promise.reject(error) };
    await expect(element.search('commande')).rejects.toBe(error);
    element.delegates = { search: () => { throw error; } };
    await expect(element.search('commande')).rejects.toBe(error);
    expect(events).toEqual([]); // le rejet est le seul canal
  });

  it('retour qui n’est pas un tableau de chaînes : TypeError qui nomme le délégué search', async () => {
    await load(COMMANDES);
    for (const answer of [ undefined, null, 'C', { 0: 'C' }, [ 'C', 1 ],
      [ 'C', null ], Promise.resolve('C') ]) {
      element.delegates = { search: () => answer };
      let caught = null;
      try {
        await element.search('commande');
      } catch (error) {
        caught = error;
      }
      expect(caught, JSON.stringify(answer)).toBeInstanceOf(TypeError);
      expect(caught.message).toMatch(/search/);
    }
  });

  it('aucun diagramme chargé : le délégué n’est pas appelé, search rend []', async () => {
    const delegate = spy(() => [ 'C' ]);
    element.delegates = { search: delegate.search };
    expect(await element.search('commande')).toEqual([]);
    expect(delegate.calls).toHaveLength(0);
  });

  it('candidats et libellés du moment de l’appel', async () => {
    await load(COMMANDES);
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    element.delegates = {
      search: async (texte, candidats) => {
        candidats.find((c) => c.cle === 'S').libelle = 'touché par l’hôte';
        await gate;
        return [ 'C', 'S' ];
      }
    };
    const pending = element.search('commande');
    element.update('C', { label: 'Client' }); // pendant l'attente
    release();
    expect(await pending).toEqual([
      { cle: 'C', libelle: 'Commande' },
      { cle: 'S', libelle: 'Service des commandes' }
    ]);
  });

  it('lecture seule : diagramme, sélection et vue inchangés ; aucun événement', async () => {
    await load(LONG);
    element.select('m-3');
    scroller().scrollTop = 120;
    events = [];
    const source = element.getSource();
    element.delegates = {
      search: (texte, candidats) => {
        for (const c of candidats) {
          c.objet.label = 'effacé';
        }
        return [ 'm-30', 'm-1' ];
      }
    };
    expect(keys(await element.search('étape'))).toEqual([ 'm-30', 'm-1' ]);
    expect(events).toEqual([]);
    expect(selected()).toEqual([ 'm-3' ]);
    expect(scroller().scrollTop).toBe(120);
    expect(element.getSource()).toEqual(source);
  });
});

describe('select(cle)', () => {
  it('une clé rendue par search se sélectionne et émet urban-sequence-select, comme un clic → true', async () => {
    await load(COMMANDES);
    let detail = null;
    let cancelable = null;
    element.addEventListener('urban-sequence-select', (event) => {
      detail = event.detail;
      cancelable = event.cancelable;
    });
    const [ first ] = await element.search('paiement');
    expect(element.select(first.cle)).toBe(true);
    expect(selected()).toEqual([ 'P' ]);
    expect(events).toEqual([ 'urban-sequence-select' ]);
    expect(detail.items.map((item) => item.id)).toEqual([ 'P' ]);
    expect(typeof detail.apply).toBe('function');
    expect(cancelable).toBe(true);
    await until(() => element.shadowRoot.querySelector('g[data-item-id="P"]')
      .classList.contains('us-selected'));
    // la petite fenêtre intégrée, placée au pointeur, ne s'ouvre pas
    expect(element.shadowRoot.querySelector('.urban-sequence-props'))
      .toBeNull();
  });

  it('une liste est acceptée ; [] désélectionne (événement, items vide)', async () => {
    await load(COMMANDES);
    const details = [];
    element.addEventListener('urban-sequence-select',
      (event) => details.push(event.detail.items.map((item) => item.id)));
    expect(element.select([ 'm-1', 'm-2', 'm-1' ])).toBe(true);
    expect(selected()).toEqual([ 'm-1', 'm-2' ]);
    expect(element.select([])).toBe(true);
    expect(selected()).toEqual([]);
    expect(details).toEqual([ [ 'm-1', 'm-2' ], [] ]);
  });

  it('clé inconnue : false, sélection inchangée, aucun événement', async () => {
    await load(COMMANDES);
    element.select('m-1');
    events = [];
    expect(element.select('x-inconnu')).toBe(false);
    expect(element.select([ 'm-2', 'x-inconnu' ])).toBe(false);
    expect(selected()).toEqual([ 'm-1' ]);
    expect(events).toEqual([]);
  });

  it('aucun diagramme chargé : false, aucun événement', () => {
    expect(element.select('C')).toBe(false);
    expect(element.select([])).toBe(false);
    expect(events).toEqual([]);
  });

  it('objet hors de vue : amené dans la zone, zoom inchangé ; visible : rien ne bouge', async () => {
    await load(LONG);
    const zoom = element.zoom;
    expect(scroller().scrollTop).toBe(0);
    expect(element.select('m-38')).toBe(true);
    const view = scroller().getBoundingClientRect();
    const box = element.shadowRoot.querySelector('g[data-item-id="m-38"]')
      .getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(view.top);
    expect(box.bottom).toBeLessThanOrEqual(view.top + scroller().clientHeight);
    expect(element.zoom).toBe(zoom);
    const top = scroller().scrollTop;
    expect(top).toBeGreaterThan(0);
    element.select('m-37'); // déjà visible : pas de défilement
    expect(scroller().scrollTop).toBe(top);
  });

  it('lecture seule : search et select marchent, le document ne change pas', async () => {
    await load(COMMANDES);
    element.readonly = true;
    const source = element.getSource();
    const [ first ] = await element.search('rupture');
    expect(element.select(first.cle)).toBe(true);
    expect(selected()).toEqual([ 'b-1' ]);
    expect(element.getSource()).toEqual(source);
    expect(events).toEqual([ 'urban-sequence-select' ]);
  });
});
