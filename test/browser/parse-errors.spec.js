/**
 * Critères 3, 4 et 5 : PARSE_ERROR avec numéro de ligne,
 * NOT_SEQUENCE sur texte vide ou autre diagramme, identifiant en
 * double régénéré avec avertissement.
 */

import { describe, expect, it } from 'vitest';

import { parseSequence } from '../../src/model/parse.ts';
import { SequenceDocument } from '../../src/model/document.ts';
import { emptyExtend } from '../../src/model/extend.ts';

describe('erreurs de parse', () => {
  it('un bloc jamais fermé émet PARSE_ERROR avec sa ligne', () => {
    const parsed = parseSequence(
      'sequenceDiagram\n  alt choix\n    A->>B: x\n');
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('PARSE_ERROR');
    expect(parsed.error.line).toBe(2);
  });

  it('un « end » orphelin émet PARSE_ERROR avec sa ligne', () => {
    const parsed = parseSequence('sequenceDiagram\n  A->>B: x\n  end\n');
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('PARSE_ERROR');
    expect(parsed.error.line).toBe(3);
  });

  it('un « else » hors d’un alt émet PARSE_ERROR', () => {
    const parsed = parseSequence(
      'sequenceDiagram\n  loop x\n    A->>B: a\n  else y\n  end\n');
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('PARSE_ERROR');
    expect(parsed.error.line).toBe(4);
  });

  it('un texte vide émet NOT_SEQUENCE', () => {
    const parsed = parseSequence('');
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('NOT_SEQUENCE');
  });

  it('un flowchart émet NOT_SEQUENCE', () => {
    const parsed = parseSequence('flowchart TD\n  A --> B\n');
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('NOT_SEQUENCE');
  });

  it('deux identifiants en double : le second est régénéré, avec avertissement', () => {
    const parsed = parseSequence(
      'sequenceDiagram\n'
      + '  %% @m-dupe\n'
      + '  A->>B: premier\n'
      + '  %% @m-dupe\n'
      + '  B-->>A: second\n');
    expect(parsed.ok).toBe(true);
    expect(parsed.warnings.length).toBe(1);
    expect(parsed.warnings[0].code).toBe('DUPLICATE_ID');
    expect(parsed.warnings[0].id).toBe('m-dupe');
    expect(parsed.warnings[0].line).toBe(4);

    const model = new SequenceDocument(parsed, emptyExtend()).getModel();
    const [ first, second ] = model.items;
    expect(first.id).toBe('m-dupe');
    expect(second.id).not.toBe('m-dupe');
    expect(second.id).toMatch(/^m-[a-z0-9]{4,8}$/);
  });

  it('le texte d’un parse en échec n’est jamais perdu (réécriture impossible mais entrée conservée par l’appelant)', () => {
    const text = 'sequenceDiagram\n  alt choix\n    A->>B: x\n';
    const parsed = parseSequence(text);
    expect(parsed.ok).toBe(false);
    // le composant conserve le texte : vérifié dans element-source.spec.js
  });
});
