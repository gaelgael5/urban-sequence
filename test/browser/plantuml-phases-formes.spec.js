/**
 * Import PlantUML, suite (depuis 2.2.0) : séparateurs « == … == »,
 * « return » et forme des participants (boundary, control, entity,
 * database, collections, queue → types de participants Mermaid 11,
 * dessinés par le composant). L'export PlantUML les redonne.
 */

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import mermaid from 'mermaid';

import { fromPlantUml, toPlantUml, toSvg } from '../../src/index.ts';

const fixtures = import.meta.glob('../fixtures/plantuml/*.puml', {
  query: '?raw', import: 'default', eager: true
});
const roundtrip = import.meta.glob('../fixtures/roundtrip/*.mmd', {
  query: '?raw', import: 'default', eager: true
});
const PHASES = fixtures['../fixtures/plantuml/13-phases-return-formes.puml'];
const FORMES = roundtrip['../fixtures/roundtrip/20-formes-separateurs.mmd'];
const SIX = [ 'boundary', 'control', 'entity', 'database', 'collections', 'queue' ];
const ACCENT = 'rgb(15, 92, 85)';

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

async function mount(mermaidText, extend) {
  element = document.createElement('urban-sequence');
  element.style.width = '1200px';
  element.style.height = '700px';
  document.body.appendChild(element);
  element.setSource({ mermaid: mermaidText, extend });
  return until(() => element.shadowRoot.querySelector('svg'));
}

/** Élément <text> du dessin dont le contenu est `content`. */
function textOf(svg, content) {
  return [ ...svg.querySelectorAll('text') ]
    .find((text) => text.textContent === content);
}

beforeAll(() => {
  mermaid.initialize({ startOnLoad: false });
});

afterEach(() => {
  element?.remove();
  element = undefined;
});

describe('séparateurs == … ==', () => {
  it('l’extrait du ticket : deux phases en notes sur toute la largeur, sans avertissement', () => {
    const { mermaid: text, warnings } = fromPlantUml([
      'actor ADMIN',
      'entity PopUpTraitements',
      'entity Controller',
      '== Traitement C21 ==',
      'ADMIN -> PopUpTraitements : Traitement',
      '== Publish to C21 ==',
      'ActionMsgOut -> C21Engine : Publish(EventGroup)'
    ].join('\n'));
    expect(warnings).toEqual([]);
    // les participants implicites sont déclarés avant la première
    // phase : la note ne change pas leur ordre
    expect(text).toContain([
      '  participant Controller@{ "type" : "entity" }',
      '  participant ActionMsgOut',
      '  participant C21Engine',
      '  Note over ADMIN,C21Engine: == Traitement C21 =='
    ].join('\n'));
    // du premier au dernier participant du dessin, à leur place
    expect(text).toContain([
      '  Note over ADMIN,C21Engine: == Traitement C21 ==',
      '  ADMIN->>PopUpTraitements: Traitement',
      '  Note over ADMIN,C21Engine: == Publish to C21 ==',
      '  ActionMsgOut->>C21Engine: Publish(EventGroup)'
    ].join('\n'));
  });

  it('tous les participants sont déclarés avant la première phase (même ordre dans Mermaid)', () => {
    const text = fromPlantUml(
      'A -> B : x\n== Phase ==\nC -> D : y\nparticipant E\nD -> A : z').mermaid;
    const lines = text.split('\n');
    const firstNote = lines.findIndex((line) => line.includes('Note over'));
    const declared = lines.slice(0, firstNote)
      .filter((line) => /^\s*participant /.test(line))
      .map((line) => line.trim().split(/\s+/)[1]);
    expect(declared).toEqual([ 'A', 'B', 'C', 'D' ]);
    // E, déclaré plus loin, vient en dernier — l'ordre de PlantUML
    // (première apparition) — et la note va jusqu'à lui
    expect(lines[firstNote]).toBe('  Note over A,E: == Phase ==');
  });

  for (const [ name, source ] of [
    [ 'extrait du ticket', 'actor ADMIN\nentity PopUpTraitements\n'
      + '== Traitement C21 ==\nADMIN -> PopUpTraitements : Traitement\n'
      + '== Publish to C21 ==\nActionMsgOut -> C21Engine : Publish(EventGroup)' ],
    [ 'fixture 13', null ]
  ]) {
    it(`dessinées à leur place, sur toute la largeur (${ name })`, async () => {
      const svg = await mount(fromPlantUml(source ?? PHASES).mermaid);
      const lifelines = [ ...svg.querySelectorAll('.us-lifeline') ]
        .map((line) => line.getBoundingClientRect().left);
      for (const title of [ '== Traitement C21 ==', '== Publish to C21 ==' ]) {
        const note = textOf(svg, title).closest('g[data-item-id]')
          .querySelector('.us-note').getBoundingClientRect();
        expect(note.left).toBeLessThanOrEqual(Math.min(...lifelines));
        expect(note.right).toBeGreaterThanOrEqual(Math.max(...lifelines));
      }
    });
  }

  it('dessinées à leur place dans la séquence, sur toute la largeur', async () => {
    const svg = await mount(fromPlantUml(PHASES).mermaid);
    const top = (content) => textOf(svg, content).getBoundingClientRect().top;
    expect(top('== Traitement C21 ==')).toBeLessThan(top('Traitement'));
    expect(top('accepté')).toBeLessThan(top('== Publish to C21 =='));
    expect(top('== Publish to C21 ==')).toBeLessThan(top('Publish(EventGroup)'));
    // la note couvre toutes les lignes de vie
    const note = textOf(svg, '== Traitement C21 ==').closest('g[data-item-id]')
      .querySelector('.us-note').getBoundingClientRect();
    const lifelines = [ ...svg.querySelectorAll('.us-lifeline') ]
      .map((line) => line.getBoundingClientRect().left);
    expect(lifelines.length).toBe(6);
    expect(note.left).toBeLessThanOrEqual(Math.min(...lifelines));
    expect(note.right).toBeGreaterThanOrEqual(Math.max(...lifelines));
  });

  it('un seul participant : note sur lui seul ; aucun : avertissement gardé', () => {
    expect(fromPlantUml('== Début ==\nA -> A : seul').mermaid)
      .toContain('Note over A: == Début ==');
    expect(fromPlantUml('== Début ==\nA -> A : seul').warnings).toEqual([]);
    // dans un bloc : indentée comme le bloc
    expect(fromPlantUml('A -> B : x\nalt cas\n== Phase ==\nB -> A : y\nend').mermaid)
      .toContain('  alt cas\n    Note over A,B: == Phase ==\n    B->>A: y');
  });
});

describe('return', () => {
  it('A -> B / activate B / return résultat : message pointillé de B vers A, barre fermée', () => {
    const { mermaid: text, warnings } = fromPlantUml(
      'A -> B : appel\nactivate B\nreturn résultat');
    expect(warnings).toEqual([]);
    expect(text).toContain('  activate B\n  B-->>-A: résultat');
  });

  it('dessiné et lu comme un message retour (modèle)', async () => {
    await mount(fromPlantUml('A -> B : appel\nactivate B\nreturn résultat').mermaid);
    const message = element.getModel().items
      .find((item) => item.kind === 'message' && item.label === 'résultat');
    expect(message).toMatchObject({ from: 'B', to: 'A', arrow: 'dotted-arrow' });
  });

  it('retours imbriqués : chacun vers l’appelant de la dernière barre ouverte', () => {
    const { mermaid: text, warnings } = fromPlantUml(PHASES);
    expect(warnings).toEqual([]);
    expect(text).toContain('  Controller->>+Base: lire paramètres\n'
      + '  Base-->>-Controller: paramètres\n'
      + '  Controller-->>-PopUpTraitements: accepté\n'
      + '  deactivate PopUpTraitements');
  });

  it('++ et libellé vide', () => {
    expect(fromPlantUml('A -> B ++ : appel\nreturn').mermaid)
      .toContain('  A->>+B: appel\n  B-->>-A: \n');
  });

  it('sans barre ouverte, ou appelant inconnu : avertissement avec la ligne', () => {
    const seul = fromPlantUml('A -> B : appel\nreturn rien');
    expect(seul.mermaid).not.toContain('rien');
    expect(seul.warnings).toEqual([ expect.objectContaining({
      code: 'PLANTUML_UNSUPPORTED', line: 2
    }) ]);
    expect(seul.warnings[0].message).toContain('return');

    // barre fermée par deactivate : plus rien à retourner
    expect(fromPlantUml('A -> B ++ : x\ndeactivate B\nreturn y').warnings)
      .toHaveLength(1);

    // activate sans message reçu juste avant : la barre est fermée
    const inconnu = fromPlantUml('A -> B : x\nactivate A\nreturn y');
    expect(inconnu.mermaid).toContain('  activate A\n  deactivate A\n');
    expect(inconnu.warnings).toEqual([ expect.objectContaining({ line: 3 }) ]);
  });
});

describe('forme des participants', () => {
  it('les six types deviennent des types Mermaid 11, sans avertissement', () => {
    const { mermaid: text, warnings } = fromPlantUml(
      fixtures['../fixtures/plantuml/02-declarations.puml']);
    expect(warnings).toEqual([]);
    expect(text).toContain('participant Foo2@{ "type" : "boundary" } as Boundary');
    expect(text).toContain('participant Foo5@{ "type" : "database" } as Database');
    expect(text).toContain('participant Foo7@{ "type" : "queue" } as Queue');
    expect(text).toContain('actor Foo1 as Actor');
    expect(text).toContain('participant Foo as Participant');
  });

  it('dessinées au-dessus de la boîte, en tête et en pied ; l’acteur garde son bonhomme', async () => {
    const svg = await mount(FORMES);
    const shapes = [ ...svg.querySelectorAll('.us-part-shape') ];
    expect(shapes).toHaveLength(12);
    expect(new Set(shapes.map((shape) => shape.getAttribute('data-shape'))))
      .toEqual(new Set(SIX));
    expect(svg.querySelector('g[data-item-id="B"] .us-part-shape')
      .getAttribute('data-shape')).toBe('database');
    expect(svg.querySelectorAll('g[data-item-id="U"] .us-actor-figure')).toHaveLength(2);
    expect(svg.querySelector('g[data-item-id="U"] .us-part-shape')).toBeNull();
    // le texte chargé n'est pas réécrit, le modèle reste celui du contrat
    expect(element.getSource().mermaid).toBe(FORMES);
    expect(element.getModel().participants.find((p) => p.id === 'B'))
      .toEqual({ kind: 'participant', id: 'B', type: 'participant',
        label: 'Base', extend: {} });
  });

  it('une icône de l’hôte passe devant la forme', async () => {
    await mount(FORMES, { version: 1, items: { B: { icon: 'srv' } } });
    element.icons = { srv: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>' };
    await until(() => element.shadowRoot
      .querySelector('g[data-item-id="B"] .us-part-icon:not(.us-part-shape)'));
    const current = element.shadowRoot.querySelector('svg');
    expect(current.querySelector('g[data-item-id="B"] .us-part-shape')).toBeNull();
    expect(current.querySelectorAll('.us-part-shape')).toHaveLength(10);
  });

  it('type inconnu ou absent : boîte ordinaire, texte conservé', async () => {
    const text = 'sequenceDiagram\n  participant A@{ "type" : "cloud" }\n  A->>B: x\n';
    const svg = await mount(text);
    expect(svg.querySelector('.us-part-shape')).toBeNull();
    expect(element.getSource().mermaid).toBe(text);
  });

  it('sélection : la forme prend l’accent', async () => {
    await mount(FORMES);
    expect(element.select('B')).toBe(true);
    const shape = await until(() => element.shadowRoot
      .querySelector('g.us-selected[data-item-id="B"] .us-part-shape'));
    expect(getComputedStyle(shape).color).toBe(ACCENT);
  });

  it('les exports SVG dessinent les formes', async () => {
    await mount(FORMES);
    const exported = await element.exportSvg();
    expect(exported.match(/data-shape="/g)).toHaveLength(12);
    expect(toSvg(FORMES).match(/data-shape="database"/g)).toHaveLength(2);
  });
});

describe('aller-retour et compatibilité', () => {
  it('réexporté en PlantUML : séparateurs, formes et retours (équivalent : --> et --)', () => {
    const converted = fromPlantUml(PHASES).mermaid;
    const back = toPlantUml(converted);
    expect(back).toContain('\n== Traitement C21 ==\n');
    expect(back).toContain('\n== Publish to C21 ==\n');
    expect(back).toContain('\nentity PopUpTraitements\n');
    expect(back).toContain('\ndatabase "Base des traitements" as Base\n');
    expect(back).toContain('\nqueue C21Engine\n');
    expect(back).toContain('\nBase --> Controller -- : paramètres\n');
    expect(back).not.toContain('Note');
  });

  it('PlantUML → Mermaid → PlantUML → Mermaid : même modèle', async () => {
    const first = fromPlantUml(PHASES).mermaid;
    await mount(first);
    const model = element.getModel();
    const again = fromPlantUml(toPlantUml(first));
    expect(again.warnings).toEqual([]);
    element.setSource({ mermaid: again.mermaid });
    expect(element.getModel()).toEqual(model);
  });

  it('une note over « == … == » écrite à la main redonne aussi un séparateur', () => {
    expect(toPlantUml('sequenceDiagram\n  A->>B: x\n  Note over A: == Fin ==\n'))
      .toContain('\n== Fin ==\n');
    // pas une note left / right
    expect(toPlantUml('sequenceDiagram\n  A->>B: x\n  Note left of A: == Fin ==\n'))
      .toContain('note left of A : == Fin ==');
  });

  for (const [ path, text ] of Object.entries(fixtures)) {
    const name = path.split('/').pop();
    it(`Mermaid produit accepté par Mermaid 11 : ${ name }`, async () => {
      await expect(mermaid.parse(fromPlantUml(text).mermaid)).resolves.toBeTruthy();
    });
  }
});
