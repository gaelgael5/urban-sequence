/**
 * Citation bornée dans les messages (src/model/excerpt.ts) : un
 * message qui cite un texte venu du fichier n'en garde qu'un extrait
 * de longueur bornée, suivi de « … » quand il a été coupé. Une ligne
 * non reconnue de 200 000 caractères sans espace donnait un message
 * aussi long, qui élargissait la page de l'hôte qui l'affiche. Le
 * texte exporté, lui, reste entier.
 */

import { describe, expect, it } from 'vitest';

import { exportDocument, fromPlantUml } from '../../src/index.ts';
import { excerpt, EXCERPT_MAX } from '../../src/model/excerpt.ts';

const LONG = 200_000;

/** Texte PlantUML de séquence dont la ligne 4 est `line`. */
const plantUml = (line) =>
  `@startuml\nparticipant a\na -> b : bonjour\n${ line }\n@enduml\n`;

// sans le blanc après `b`, la suite collée se lit comme le nom de la
// cible : la ligne est alors un message, sans avertissement
const VARIANTS = {
  points: 'a -> b ' + '.'.repeat(LONG),
  tirets: 'a -> b ' + '-'.repeat(LONG),
  lettres: 'a -> b ' + 'x'.repeat(LONG)
};

describe('excerpt', () => {
  it('rend tel quel un texte qui tient dans la borne', () => {
    expect(excerpt('')).toBe('');
    expect(excerpt('   ')).toBe('   ');
    const exact = 'x'.repeat(EXCERPT_MAX);
    expect(excerpt(exact)).toBe(exact);
  });

  it('coupe au-delà de la borne et ajoute « … »', () => {
    const cut = excerpt('x'.repeat(EXCERPT_MAX + 1));
    expect(cut).toBe('x'.repeat(EXCERPT_MAX) + '…');
  });

  it('ne laisse jamais une demi-paire de substitution', () => {
    for (const prefix of [ '', 'x' ]) {
      const cut = excerpt(prefix + '🙂'.repeat(LONG));
      const body = cut.slice(0, -1);
      expect(cut.endsWith('…')).toBe(true);
      expect(body.length).toBeLessThanOrEqual(EXCERPT_MAX);
      expect(body).toBe(prefix + '🙂'.repeat((body.length - prefix.length) / 2));
      expect(/[\uD800-\uDBFF]$/.test(body)).toBe(false);
    }
  });
});

describe('fromPlantUml : citation bornée', () => {
  for (const [ name, line ] of Object.entries(VARIANTS)) {
    it(`ligne non reconnue de ${ LONG } ${ name }`, () => {
      const { warnings } = fromPlantUml(plantUml(line));
      const cited = warnings.filter((warning) => warning.line === 4);
      expect(cited.length).toBeGreaterThan(0);
      for (const warning of warnings) {
        expect(warning.message.length).toBeLessThan(300);
      }
      for (const warning of cited) {
        expect(warning.code).toBe('PLANTUML_UNSUPPORTED');
        expect(Object.keys(warning).sort())
          .toEqual([ 'code', 'line', 'message' ]);
        expect(warning.message)
          .toContain(`« ${ line.slice(0, EXCERPT_MAX) }… »`);
      }
    });
  }

  it('activation de 200 000 signes sur un message', () => {
    const signs = '-'.repeat(LONG);
    const { warnings } = fromPlantUml(plantUml(`a ->${ signs } b`));
    expect(warnings).toEqual([ {
      code: 'PLANTUML_UNSUPPORTED',
      message: `ligne 4 non convertie (activation « ${
        signs.slice(0, EXCERPT_MAX) }… » sur le message, ignorée)`,
      line: 4
    } ]);
  });

  it('ligne non reconnue faite d’emoji : pas de demi-caractère', () => {
    const { warnings } = fromPlantUml(plantUml('🙂'.repeat(LONG)));
    expect(warnings.some((warning) => warning.line === 4)).toBe(true);
    for (const warning of warnings) {
      expect(warning.message.length).toBeLessThan(300);
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(warning.message))
        .toBe(false);
    }
  });

  it('une ligne courte donne le même message qu’avant', () => {
    const line = 'a ??? b';
    const { warnings } = fromPlantUml(plantUml(line));
    expect(warnings).toEqual([ {
      code: 'PLANTUML_UNSUPPORTED',
      message: `ligne 4 non convertie (construction non reconnue : « ${
        line } »)`,
      line: 4
    } ]);
  });

  it('une ligne de la longueur de la borne n’est pas coupée', () => {
    const line = 'a -> b ' + '-'.repeat(EXCERPT_MAX - 7);
    expect(line.length).toBe(EXCERPT_MAX);
    const { warnings } = fromPlantUml(plantUml(line));
    const cited = warnings.filter((warning) => warning.line === 4);
    expect(cited.length).toBeGreaterThan(0);
    for (const warning of cited) {
      expect(warning.message).not.toContain('…');
    }
  });
});

describe('export PlantUML : citation bornée, fichier entier', () => {
  for (const [ name, filler ] of Object.entries({
    points: '.'.repeat(LONG),
    tirets: '-'.repeat(LONG),
    lettres: 'x'.repeat(LONG)
  })) {
    it(`ligne gardée en commentaire de ${ LONG } ${ name }`, async () => {
      const kept = `frobnicate ${ filler }`;
      const result = await exportDocument(
        { mermaid: `sequenceDiagram\n  participant A\n  ${ kept }\n` },
        { format: 'plantuml' });
      expect(result.content).toContain(`' [non converti] ${ kept }\n`);
      const skipped = result.warnings
        .filter((warning) => warning.code === 'EXPORT_LINE_SKIPPED');
      expect(skipped.length).toBe(1);
      expect(skipped[0].message.length).toBeLessThan(300);
      expect(skipped[0].message)
        .toBe('ligne non convertie, gardée en commentaire : '
          + `« ${ kept.slice(0, EXCERPT_MAX) }… »`);
      for (const warning of result.warnings) {
        expect(warning.message.length).toBeLessThan(300);
      }
    });
  }

  it('une ligne courte donne le même message qu’avant', async () => {
    const result = await exportDocument(
      { mermaid: 'sequenceDiagram\n  participant A\n  frobnicate A\n' },
      { format: 'plantuml' });
    expect(result.warnings).toContainEqual({
      code: 'EXPORT_LINE_SKIPPED',
      message: 'ligne non convertie, gardée en commentaire : '
        + '« frobnicate A »'
    });
  });
});
