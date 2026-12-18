/**
 * Indentation du Mermaid réécrit quand un élément change de niveau
 * (Encadrer, retrait du cadre, ▲ ▼ à l'entrée ou à la sortie d'un
 * bloc) : les lignes déplacées prennent l'indentation de leur nouveau
 * niveau, dans l'unité du fichier ; les autres restent identiques.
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
  await until(() => element.shadowRoot.querySelector('svg'));
}
const text = () => element.getSource().mermaid;
/** Lignes triées : même contenu, ordre ignoré. */
const sortedLines = (value) => value.split('\n').sort();
/** Identifiant du bloc créé par le dernier wrap. */
const newBlockId = (before) => element.getModel().items
  .find((item) => item.kind === 'block'
    && !before.includes(item.id)).id;
const blockIds = () => element.getModel().items
  .filter((item) => item.kind === 'block').map((item) => item.id);

const ENTETE = 'sequenceDiagram\n'
  + '  autonumber\n'
  + '  participant C as Client\n'
  + '  participant A as API\n';
const ALT = '  %% @b-2k9d\n'
  + '  alt stock disponible\n'
  + '    %% @m-91c2\n'
  + '    A-->>C: 201 Created\n'
  + '  else rupture\n'
  + '    %% @m-0b44\n'
  + '    A-->>C: 409 Conflict\n'
  + '  end\n';

describe('Encadrer : le contenu descend d’un niveau', () => {
  it('des messages : en-tête et « end » au niveau d’origine, contenu décalé', async () => {
    await load(exemple);
    const before = blockIds();
    element.wrap([ 'm-7f3a' ], 'opt', 'panier valide');
    const id = newBlockId(before);
    expect(text()).toBe(ENTETE
      + `  %% @${ id }\n`
      + '  opt panier valide\n'
      + '    %% @m-7f3a\n'
      + '    C->>A: Créer la commande\n'
      + '  end\n'
      + ALT);
  });

  it('un bloc : tout son contenu, à toutes les profondeurs', async () => {
    await load(exemple);
    const before = blockIds();
    element.wrap([ 'b-2k9d' ], 'loop', 'trois fois');
    const id = newBlockId(before);
    expect(text()).toBe(ENTETE
      + '  %% @m-7f3a\n'
      + '  C->>A: Créer la commande\n'
      + `  %% @${ id }\n`
      + '  loop trois fois\n'
      + '    %% @b-2k9d\n'
      + '    alt stock disponible\n'
      + '      %% @m-91c2\n'
      + '      A-->>C: 201 Created\n'
      + '    else rupture\n'
      + '      %% @m-0b44\n'
      + '      A-->>C: 409 Conflict\n'
      + '    end\n'
      + '  end\n');
  });

  it('commentaires libres décalés, lignes vides laissées vides', async () => {
    await load('sequenceDiagram\n'
      + '  %% @m-un\n'
      + '  A->>B: un\n'
      + '\n'
      + '  %% un commentaire libre\n'
      + '  %% @m-deux\n'
      + '  B-->>A: deux\n');
    const before = blockIds();
    element.wrap([ 'm-un', 'm-deux' ], 'critical');
    const id = newBlockId(before);
    expect(text()).toBe('sequenceDiagram\n'
      + `  %% @${ id }\n`
      + '  critical\n'
      + '    %% @m-un\n'
      + '    A->>B: un\n'
      + '\n'
      + '    %% un commentaire libre\n'
      + '    %% @m-deux\n'
      + '    B-->>A: deux\n'
      + '  end\n');
  });

  it('Encadrer puis retirer le cadre rend le texte d’origine', async () => {
    await load(exemple);
    const before = blockIds();
    element.wrap([ 'm-7f3a' ], 'opt', 'panier valide');
    element.unwrap(newBlockId(before));
    expect(text()).toBe(exemple);
  });

  it('Ctrl+Z rend exactement le texte d’avant, indentation comprise', async () => {
    await load(exemple);
    element.wrap([ 'b-2k9d' ], 'loop');
    element.undo();
    expect(text()).toBe(exemple);
  });
});

describe('retirer un cadre : le contenu remonte d’un niveau', () => {
  it('toutes les branches, au niveau de l’en-tête retiré', async () => {
    await load(exemple);
    element.unwrap('b-2k9d');
    expect(text()).toBe(ENTETE
      + '  %% @m-7f3a\n'
      + '  C->>A: Créer la commande\n'
      + '  %% @m-91c2\n'
      + '  A-->>C: 201 Created\n'
      + '  %% @m-0b44\n'
      + '  A-->>C: 409 Conflict\n');
  });
});

describe('▲ ▼ : l’élément prend l’indentation de son nouveau niveau', () => {
  it('▲ sort du bloc : au niveau de l’en-tête', async () => {
    await load(exemple);
    element.moveUp('m-91c2');
    expect(text()).toBe(ENTETE
      + '  %% @m-7f3a\n'
      + '  C->>A: Créer la commande\n'
      + '  %% @m-91c2\n'
      + '  A-->>C: 201 Created\n'
      + '  %% @b-2k9d\n'
      + '  alt stock disponible\n'
      + '  else rupture\n'
      + '    %% @m-0b44\n'
      + '    A-->>C: 409 Conflict\n'
      + '  end\n');
  });

  it('▼ entre dans le bloc : au niveau de ses voisins', async () => {
    await load(exemple);
    element.moveDown('m-7f3a');
    expect(text()).toBe(ENTETE
      + '  %% @b-2k9d\n'
      + '  alt stock disponible\n'
      + '    %% @m-7f3a\n'
      + '    C->>A: Créer la commande\n'
      + '    %% @m-91c2\n'
      + '    A-->>C: 201 Created\n'
      + '  else rupture\n'
      + '    %% @m-0b44\n'
      + '    A-->>C: 409 Conflict\n'
      + '  end\n');
  });

  it('▲ entre par la fin dans une branche vide : un niveau sous son en-tête', async () => {
    await load('sequenceDiagram\n'
      + '  %% @b-o\n'
      + '  opt vide\n'
      + '  end\n'
      + '  %% @m-un\n'
      + '  A->>B: un\n');
    element.moveUp('m-un');
    expect(text()).toBe('sequenceDiagram\n'
      + '  %% @b-o\n'
      + '  opt vide\n'
      + '    %% @m-un\n'
      + '    A->>B: un\n'
      + '  end\n');
  });

  it('un bloc qui entre dans un autre emmène tout son contenu', async () => {
    await load('sequenceDiagram\n'
      + '  %% @b-o\n'
      + '  opt option\n'
      + '    %% @m-un\n'
      + '    A->>B: un\n'
      + '  end\n'
      + '  %% @b-l\n'
      + '  loop boucle\n'
      + '    %% @m-deux\n'
      + '    B-->>A: deux\n'
      + '  end\n');
    element.moveDown('b-o');
    expect(text()).toBe('sequenceDiagram\n'
      + '  %% @b-l\n'
      + '  loop boucle\n'
      + '    %% @b-o\n'
      + '    opt option\n'
      + '      %% @m-un\n'
      + '      A->>B: un\n'
      + '    end\n'
      + '    %% @m-deux\n'
      + '    B-->>A: deux\n'
      + '  end\n');
  });

  it('même niveau (branche voisine, échange) : aucune ligne ne change', async () => {
    await load(exemple);
    element.moveDown('m-91c2'); // de « si » à « sinon »
    expect(sortedLines(text())).toEqual(sortedLines(exemple));
    element.moveUp('m-0b44'); // échange dans « sinon »
    expect(sortedLines(text())).toEqual(sortedLines(exemple));
  });

  it('Ctrl+Z rend exactement le texte d’avant', async () => {
    await load(exemple);
    element.moveDown('m-7f3a');
    element.undo();
    expect(text()).toBe(exemple);
  });
});

describe('unité d’indentation du fichier', () => {
  it('4 espaces entre un en-tête de bloc et ses enfants : 4 espaces', async () => {
    await load('sequenceDiagram\n'
      + '  %% @b-a\n'
      + '  alt x\n'
      + '      %% @m-un\n'
      + '      A->>B: un\n'
      + '  end\n'
      + '  %% @m-deux\n'
      + '  B-->>A: deux\n');
    const before = blockIds();
    element.wrap([ 'm-deux' ], 'opt');
    const id = newBlockId(before);
    expect(text()).toContain(`  %% @${ id }\n  opt\n`
      + '      %% @m-deux\n      B-->>A: deux\n  end\n');
  });

  it('fichier indenté par tabulations : tabulations', async () => {
    await load('sequenceDiagram\n'
      + '\tparticipant A\n'
      + '\tparticipant B\n'
      + '\t%% @m-un\n'
      + '\tA->>B: un\n');
    const before = blockIds();
    element.wrap([ 'm-un' ], 'loop');
    const id = newBlockId(before);
    expect(text()).toBe('sequenceDiagram\n'
      + '\tparticipant A\n'
      + '\tparticipant B\n'
      + `\t%% @${ id }\n`
      + '\tloop\n'
      + '\t\t%% @m-un\n'
      + '\t\tA->>B: un\n'
      + '\tend\n');
  });

  it('sans bloc ni indentation du corps : 2 espaces', async () => {
    await load('sequenceDiagram\n'
      + '%% @m-un\n'
      + 'A->>B: un\n');
    const before = blockIds();
    element.wrap([ 'm-un' ], 'opt');
    const id = newBlockId(before);
    expect(text()).toBe('sequenceDiagram\n'
      + `%% @${ id }\n`
      + 'opt\n'
      + '  %% @m-un\n'
      + '  A->>B: un\n'
      + 'end\n');
  });
});

describe('réécriture sans perte', () => {
  it('les lignes non déplacées gardent leur indentation personnelle', async () => {
    await load('sequenceDiagram\n'
      + '  %% @m-un\n'
      + '  A->>B: un\n'
      + '     %% @m-deux\n'
      + '     B-->>A: deux, indenté à la main\n');
    element.wrap([ 'm-un' ], 'opt');
    expect(text()).toContain('     %% @m-deux\n'
      + '     B-->>A: deux, indenté à la main\n');
  });

  it('le modèle ne change que par la structure, jamais par les textes', async () => {
    await load(exemple);
    const labels = () => element.getModel().items
      .filter((item) => item.kind === 'message')
      .map((item) => [ item.id, item.from, item.to, item.label ]);
    const expected = labels();
    element.moveDown('m-7f3a');
    element.moveUp('m-0b44');
    element.wrap([ 'b-2k9d' ], 'loop');
    expect(labels()).toEqual(expected);
  });
});
