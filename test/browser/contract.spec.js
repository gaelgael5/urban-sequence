/**
 * Le contrat (docs/contrat.yaml) est la référence de la surface
 * publique : il doit rester un YAML lisible, et ses méthodes et
 * propriétés exister sur l'élément.
 */

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import contractText from '../../docs/contrat.yaml?raw';
import '../../src/index.ts';

const contract = parse(contractText);

describe('contrat', () => {
  it('est un YAML valide avec ses sections', () => {
    for (const section of [ 'formats', 'modele', 'proprietes', 'methodes',
      'evenements', 'codes_erreur', 'comportements' ]) {
      expect(contract[section], section).toBeTypeOf('object');
    }
  });

  it('chaque méthode du contrat existe sur l’élément', () => {
    const element = document.createElement('urban-sequence');
    for (const signature of Object.keys(contract.methodes)) {
      const name = signature.replace(/\(.*$/, '');
      expect(typeof element[name], name).toBe('function');
    }
  });

  it('chaque propriété du contrat existe sur l’élément', () => {
    const element = document.createElement('urban-sequence');
    for (const name of Object.keys(contract.proprietes)) {
      expect(name in element, name).toBe(true);
    }
  });
});
