/**
 * Import PlantUML (contrat : importPlantUml, fonction pure
 * fromPlantUml) : participants, messages et blocs dans le même
 * ordre, rapport PLANTUML_UNSUPPORTED (ligne, motif), jamais de
 * perte silencieuse, PLANTUML_PARSE_ERROR sans remplacer le
 * diagramme courant.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';
import { fromPlantUml } from '../../src/convert/fromPlantUml.ts';

const fixtures = import.meta.glob('../fixtures/plantuml/*.puml', {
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

describe('fromPlantUml (fonction pure)', () => {
  it('le jeu compte au moins 10 fixtures, toutes converties et chargées', async () => {
    const names = Object.keys(fixtures);
    expect(names.length).toBeGreaterThanOrEqual(10);
    for (const [ path, text ] of Object.entries(fixtures)) {
      const { mermaid } = fromPlantUml(text);
      expect(mermaid.startsWith('sequenceDiagram'), path).toBe(true);
      element.importPlantUml(text);
      await until(() => element.shadowRoot.querySelector('svg'));
      expect(element.getModel().items.length, path).toBeGreaterThan(0);
    }
  });

  it('participants, messages et blocs dans le même ordre (alt / else de la doc)', () => {
    const { mermaid, warnings } = fromPlantUml(
      fixtures['../fixtures/plantuml/05-alt-else.puml']);
    expect(warnings).toEqual([]);
    element.importPlantUml(
      fixtures['../fixtures/plantuml/05-alt-else.puml']);
    const model = element.getModel();
    expect(model.participants.map((p) => p.id))
      .toEqual([ 'Alice', 'Bob' ]);
    const block = model.items.find((item) => item.kind === 'block');
    expect(block.type).toBe('alt');
    expect(block.branches.map((branch) => branch.label)).toEqual([
      'successful case',
      'some kind of failure',
      'Another type of failure'
    ]);
    expect(model.items.filter((item) => item.kind === 'message')
      .map((item) => item.label)).toEqual([
      'Authentication Request',
      'Authentication Accepted',
      'Authentication Failure',
      'Please repeat'
    ]);
    void mermaid;
  });

  it('stéréotypes sans équivalent → participant, avec avertissement', () => {
    const { mermaid, warnings } = fromPlantUml(
      fixtures['../fixtures/plantuml/02-declarations.puml']);
    expect(mermaid).toContain('participant Foo2 as Boundary');
    expect(mermaid).toContain('actor Foo1 as Actor');
    const motifs = warnings.map((warning) => warning.message);
    for (const stereotype of [ 'boundary', 'control', 'entity',
      'database', 'collections', 'queue' ]) {
      expect(motifs.some((message) => message.includes(stereotype)),
        stereotype).toBe(true);
    }
  });

  it('flèches : correspondances et formes inversées (échange des participants)', () => {
    const { mermaid } = fromPlantUml(
      fixtures['../fixtures/plantuml/04-fleches.puml']);
    expect(mermaid).toContain('A->>B: pleine');
    expect(mermaid).toContain('A-->>B: pointillée');
    expect(mermaid).toContain('A-)B: fine');
    expect(mermaid).toContain('A-xB: croix');
    // inversées : B devient l'émetteur
    expect(mermaid).toContain('B->>A: inversée pleine');
    expect(mermaid).toContain('B-->>A: inversée pointillée');
    expect(mermaid).toContain('A->>A: vers soi-même');
  });

  it('notes, y compris multilignes (end note → <br/>)', () => {
    const { mermaid } = fromPlantUml(
      fixtures['../fixtures/plantuml/08-notes.puml']);
    expect(mermaid).toContain(
      'Note left of Alice: this is a first note');
    expect(mermaid).toContain('Note over Alice,Bob: note partagée');
    expect(mermaid).toContain(
      'Note over Bob: une note<br/>sur plusieurs lignes');
  });

  it('par → and, group → critical (choix documenté), autonumber et titre', () => {
    const par = fromPlantUml(
      fixtures['../fixtures/plantuml/07-par-break.puml']).mermaid;
    expect(par).toContain('  par action parallèle');
    expect(par).toContain('  and l\'autre branche');
    expect(par).toContain('  break erreur fatale');

    const grp = fromPlantUml(
      fixtures['../fixtures/plantuml/10-group-critical.puml']).mermaid;
    expect(grp).toContain('  critical Mon groupe à moi');
    expect(grp).toContain('  option repli');

    const auto = fromPlantUml(
      fixtures['../fixtures/plantuml/09-autonumber-titre.puml']).mermaid;
    expect(auto).toContain('  autonumber 10 5');
    expect(auto).toContain('  title Flux d\'inscription');
  });

  it('chaque construction non couverte des fixtures apparaît dans warnings', () => {
    const { warnings } = fromPlantUml(
      fixtures['../fixtures/plantuml/11-non-couvert.puml']);
    const text = warnings.map((warning) =>
      `${ warning.line }:${ warning.message }`).join('\n');
    for (const motif of [ 'skinparam', 'box',
      'séparateur', 'délai', 'espacement', 'ref over' ]) {
      expect(text.includes(motif), motif).toBe(true);
    }
    // activate / deactivate sont désormais convertis (barres)
    expect(text.includes('activation')).toBe(false);
    for (const warning of warnings) {
      expect(warning.code).toBe('PLANTUML_UNSUPPORTED');
      expect(warning.line).toBeGreaterThan(0);
    }
  });

  it('texte sans @startuml accepté si le contenu est une séquence', () => {
    const { mermaid } = fromPlantUml(
      fixtures['../fixtures/plantuml/12-sans-startuml.puml']);
    expect(mermaid).toContain('Alice->>Bob: sans en-tête');
  });

  it('un PlantUML qui n’est pas une séquence : PLANTUML_PARSE_ERROR, courant conservé', async () => {
    element.setSource({ mermaid: 'sequenceDiagram\n  A->>B: garde\n' });
    await until(() => element.shadowRoot.querySelector('svg'));
    const classDiagram = '@startuml\n'
      + 'class Voiture {\n'
      + '  +rouler()\n'
      + '}\n'
      + 'Voiture <|-- Berline\n'
      + '@enduml\n';
    expect(() => element.importPlantUml(classDiagram)).toThrowError();
    try {
      element.importPlantUml(classDiagram);
    } catch (error) {
      expect(error.code).toBe('PLANTUML_PARSE_ERROR');
    }
    expect(element.getSource().mermaid)
      .toBe('sequenceDiagram\n  A->>B: garde\n');
  });

  it('importPlantUml charge le dessin et rend tous les avertissements', async () => {
    const { warnings } = element.importPlantUml(
      fixtures['../fixtures/plantuml/11-non-couvert.puml']);
    await until(() => element.shadowRoot.querySelector('svg'));
    expect(element.getModel().participants.map((p) => p.id))
      .toEqual([ 'A', 'B' ]);
    expect(warnings.some((warning) =>
      warning.code === 'PLANTUML_UNSUPPORTED')).toBe(true);
    // les identifiants sont écrits (même chemin que importMermaid)
    expect(element.getSource().mermaid).toContain('%% @');
  });

  it('barres d’activation : activate / deactivate et ++ / -- convertis', () => {
    const { mermaid, warnings } = fromPlantUml('@startuml\n'
      + 'A -> B ++ : demande\n'
      + 'B --> A -- : réponse\n'
      + 'activate A\n'
      + 'A -> B : suite\n'
      + 'deactivate A\n'
      + '@enduml\n');
    expect(mermaid).toContain('A->>+B: demande');
    expect(mermaid).toContain('B-->>-A: réponse');
    expect(mermaid).toMatch(/activate A\n\s*A->>B: suite\n\s*deactivate A/);
    expect(warnings).toEqual([]);
  });
});

