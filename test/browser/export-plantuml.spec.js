/**
 * Export PlantUML (contrat : exportPlantUml, fonction pure
 * toPlantUml). La validité par le vrai PlantUML est vérifiée en CI
 * (scripts/export-plantuml-fixtures.mjs) ; ici : correspondances,
 * échappement, aller-retour export → import.
 */

import { describe, expect, it } from 'vitest';

import { fromPlantUml, toPlantUml } from '../../src/index.ts';
import { parseSequence } from '../../src/model/parse.ts';
import { SequenceDocument } from '../../src/model/document.ts';
import { emptyExtend } from '../../src/model/extend.ts';

import exemple from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';

const fixtures = import.meta.glob('../fixtures/roundtrip/*.mmd', {
  query: '?raw', import: 'default', eager: true
});

const modelOf = (mermaid) => {
  const parsed = parseSequence(mermaid);
  expect(parsed.ok).toBe(true);
  return new SequenceDocument(parsed, emptyExtend()).getModel();
};

/** Ce que l'aller-retour garantit : participants (ordre, nom),
 * messages (émetteur, destinataire, libellé), blocs (type, nombre de
 * branches) ; les pertes documentées sont normalisées. */
const BLOCK_AFTER = { rect: 'critical' };
const summary = (model) => ({
  participants: model.participants.map((p) => [ p.id, p.label.replace(/"/g, '\'') ]),
  // les espaces en fin de libellé ne survivent pas (perte documentée)
  messages: model.items.filter((i) => i.kind === 'message')
    .map((m) => [ m.from, m.to, m.label.trimEnd() ]),
  blocks: model.items.filter((i) => i.kind === 'block')
    .map((b) => [ BLOCK_AFTER[b.type] ?? b.type, b.branches.length ]),
  notes: model.items.filter((i) => i.kind === 'note')
    .map((n) => [ n.position, n.participants, n.text ])
});

describe('export PlantUML', () => {
  it('correspondances : participants, flèches, blocs, identifiants', () => {
    const text = toPlantUml(exemple);
    expect(text.startsWith('@startuml\n')).toBe(true);
    expect(text.trimEnd().endsWith('@enduml')).toBe(true);
    expect(text).toContain('autonumber');
    expect(text).toContain('participant "Client" as C');
    expect(text).toContain('\' @m-7f3a\nC -> A : Créer la commande');
    expect(text).toMatch(/alt stock disponible\n[\s\S]*else rupture\n[\s\S]*\nend\n/);
    expect(text).toContain('A --> C : 201 Created');
  });

  it('les 8 flèches et les blocs par / rect', () => {
    const text = toPlantUml('sequenceDiagram\n'
      + '  A->B: a\n  A-->B: b\n  A->>B: c\n  A-->>B: d\n'
      + '  A-xB: e\n  A--xB: f\n  A-)B: g\n  A--)B: h\n'
      + '  par un\n    A->>B: x\n  and deux\n    B->>A: y\n  end\n'
      + '  rect rgb(200,200,255)\n    A->>B: z\n  end\n');
    for (const line of [ 'A -> B : a', 'A --> B : b', 'A -> B : c',
      'A --> B : d', 'A ->x B : e', 'A -->x B : f', 'A ->> B : g',
      'A -->> B : h', 'par un', 'else deux', 'group rgb(200,200,255)' ]) {
      expect(text).toContain(line);
    }
  });

  it('une ligne Mermaid non convertie reste en commentaire', () => {
    const text = toPlantUml('sequenceDiagram\n  A->>B: a\n  box Aqua Groupe\n  end\n');
    expect(text).toContain('\' [non converti] box Aqua Groupe');
  });

  it('caractères spéciaux : échappés, puis relus à l’identique', () => {
    const label = '**gras** //it// --barré-- __s__ ~tilde <b> \\n x "q"';
    const text = toPlantUml(`sequenceDiagram\n  A->>B: ${ label }\n`);
    expect(text).toContain('~**gras~**');
    const back = modelOf(fromPlantUml(text).mermaid);
    expect(back.items[0].label).toBe(label);
  });

  for (const [ path, mermaid ] of Object.entries(fixtures)) {
    const name = path.split('/').pop();
    it(`aller-retour export → import : ${ name }`, () => {
      const before = summary(modelOf(mermaid));
      const { mermaid: back } = fromPlantUml(toPlantUml(mermaid));
      expect(summary(modelOf(back))).toEqual(before);
    });
  }

  it('méthode exportPlantUml de l’élément', async () => {
    const element = document.createElement('urban-sequence');
    document.body.appendChild(element);
    element.setSource({ mermaid: exemple });
    expect(element.exportPlantUml()).toBe(toPlantUml(exemple));
    element.remove();
  });
});
