/**
 * Recherche par le nom et sélection par identifiant (contrat : search,
 * select, SearchMatch).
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
  '  C->>P: commande',
  '  %% @n-1',
  '  Note over C: Commande<br/>en attente',
  '  %% @b-1',
  '  alt Commande payée',
  '    %% @m-3',
  '    P-->>C: OK',
  '  else rupture',
  '    %% @m-4',
  '    P-->>C: KO',
  '  end',
  '  %% @b-2',
  '  rect rgb(200,220,255)',
  '    %% @m-5',
  '    C->>S: fin',
  '  end',
  '  %% @b-3',
  '  loop',
  '    %% @m-6',
  '    C->>S: relance',
  '  end',
  ''
].join('\n');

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
    'urban-sequence-zoom', 'urban-sequence-error' ]) {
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
const ids = (matches) => matches.map((match) => match.slug);

describe('search(text)', () => {
  it('égaux, puis commençant par le texte, puis le contenant ; { slug, label } seulement', async () => {
    await load(COMMANDES);
    const found = element.search('commande');
    expect(found).toEqual([
      { slug: 'C', label: 'Commande' },
      { slug: 'm-2', label: 'commande' },
      { slug: 'n-1', label: 'Commande en attente' },
      { slug: 'b-1', label: 'Commande payée / rupture' },
      { slug: 'S', label: 'Service des commandes' },
      { slug: 'm-1', label: 'Valider la commande' }
    ]);
    for (const match of found) {
      expect(Object.keys(match).sort()).toEqual([ 'label', 'slug' ]);
    }
  });

  it('casse, accents et espaces ignorés ; toutes les branches d’un bloc', async () => {
    await load(COMMANDES);
    expect(ids(element.search('  COMMANDE   PAYEE '))).toEqual([ 'b-1' ]);
    expect(ids(element.search('payée'))).toEqual([ 'b-1' ]);
    expect(ids(element.search('Rupture'))).toEqual([ 'b-1' ]);
    expect(ids(element.search('relance'))).toEqual([ 'm-6' ]);
    expect(ids(element.search('en attente'))).toEqual([ 'n-1' ]);
  });

  it('sans nom : ni zone rect (couleur), ni bloc sans libellé ; texte vide → []', async () => {
    await load(COMMANDES);
    expect(element.search('rgb')).toEqual([]);
    expect(element.search('loop')).toEqual([]);
    expect(element.search('')).toEqual([]);
    expect(element.search('   ')).toEqual([]);
    expect(element.search('introuvable')).toEqual([]);
  });

  it('avant tout document : [] ; texte qui n’est pas une chaîne : TypeError', () => {
    expect(element.search('commande')).toEqual([]);
    expect(() => element.search(undefined)).toThrow(TypeError);
    expect(() => element.search(42)).toThrow(TypeError);
  });

  it('ne change rien : ni document, ni sélection, ni vue ; aucun événement', async () => {
    await load(LONG);
    element.select('m-3');
    scroller().scrollTop = 120;
    events = [];
    const source = element.getSource();
    const zoom = element.zoom;
    element.search('étape');
    element.search('A');
    expect(events).toEqual([]);
    expect(element.getSelection().map((item) => item.id)).toEqual([ 'm-3' ]);
    expect(scroller().scrollTop).toBe(120);
    expect(element.zoom).toBe(zoom);
    expect(element.getSource()).toEqual(source);
  });

  it('suit le document : un objet renommé est trouvé sous son nouveau nom', async () => {
    await load(COMMANDES);
    element.update('m-5', { label: 'Clôturer le dossier' });
    expect(element.search('cloturer')).toEqual([
      { slug: 'm-5', label: 'Clôturer le dossier' }
    ]);
    expect(ids(element.search('fin'))).toEqual([]);
  });
});

describe('select(slug)', () => {
  it('un slug rendu par search se sélectionne ; sans urban-sequence-select', async () => {
    await load(COMMANDES);
    const [ first ] = element.search('paiement');
    element.select(first.slug);
    expect(element.getSelection().map((item) => item.id)).toEqual([ 'P' ]);
    await until(() => element.shadowRoot.querySelector('g[data-item-id="P"]')
      .classList.contains('us-selected'));
    expect(events).toEqual([]);
  });

  it('la liste reste acceptée ; [] efface la sélection', async () => {
    await load(COMMANDES);
    element.select([ 'm-1', 'm-2' ]);
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'm-1', 'm-2' ]);
    element.select([]);
    expect(element.getSelection()).toEqual([]);
  });

  it('slug inconnu : UNKNOWN_ID, sélection inchangée', async () => {
    await load(COMMANDES);
    element.select('m-1');
    let caught = null;
    try {
      element.select('x-inconnu');
    } catch (error) {
      caught = error;
    }
    expect(caught?.code).toBe('UNKNOWN_ID');
    expect(events).toEqual([ 'urban-sequence-error' ]);
    expect(element.getSelection().map((item) => item.id)).toEqual([ 'm-1' ]);
  });

  it('objet hors de vue : amené dans la zone, zoom inchangé ; visible : rien ne bouge', async () => {
    await load(LONG);
    const zoom = element.zoom;
    expect(scroller().scrollTop).toBe(0);
    element.select('m-38');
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
    element.select(element.search('rupture')[0].slug);
    expect(element.getSelection().map((item) => item.id)).toEqual([ 'b-1' ]);
    expect(element.getSource()).toEqual(source);
    expect(events).toEqual([]);
  });
});
