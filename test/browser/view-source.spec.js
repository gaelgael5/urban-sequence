/**
 * Vue source (contrat : proprietes.view) : bascule dessin / texte,
 * édition du Mermaid dans une zone de texte, erreurs sans perte de
 * saisie, identifiant supprimé régénéré + ORPHAN_ITEM, readonly.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

import exemple from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';

const EXTEND_YAML = `version: 1
items:
  m-7f3a:
    description: Création de la commande.
`;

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

/** Tape une valeur dans la textarea contrôlée par React. */
function typeInto(textarea, value) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype, 'value').set;
  setter.call(textarea, value);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

let element;

beforeEach(() => {
  element = document.createElement('urban-sequence');
  element.style.width = '900px';
  element.style.height = '400px';
  document.body.appendChild(element);
});

afterEach(() => {
  element.remove();
});

const textarea = () => element.shadowRoot.querySelector('textarea');

describe('vue source', () => {
  it('view vaut diagram par défaut et se reflète sur l’attribut', () => {
    expect(element.view).toBe('diagram');
    element.view = 'source';
    expect(element.getAttribute('view')).toBe('source');
    element.setAttribute('view', 'diagram');
    expect(element.view).toBe('diagram');
  });

  it('montre le texte Mermaid en vue source', async () => {
    element.setSource({ mermaid: exemple });
    element.view = 'source';
    await until(() => textarea());
    expect(textarea().value).toBe(exemple);
  });

  it('aller-retour sans modification : getSource inchangé', async () => {
    element.setSource({ mermaid: exemple, extend: EXTEND_YAML });
    const before = element.getSource();
    element.view = 'source';
    await until(() => textarea());
    element.view = 'diagram';
    await until(() => element.shadowRoot.querySelector('svg'));
    expect(element.getSource()).toEqual(before);
  });

  it('une modification valide émet urban-sequence-change et redessine', async () => {
    element.setSource({ mermaid: exemple });
    element.view = 'source';
    await until(() => textarea());
    let detail = null;
    element.addEventListener('urban-sequence-change',
      (event) => { detail = event.detail; });
    typeInto(textarea(),
      exemple.replace('Créer la commande', 'Annuler la commande'));
    await until(() => detail !== null);
    expect(detail.mermaid).toContain('Annuler la commande');
    expect(element.getSource().mermaid).toContain('Annuler la commande');
    element.view = 'diagram';
    await until(() => (element.shadowRoot.querySelector('svg')
      ?.textContent ?? '').includes('Annuler la commande'));
  });

  it('texte invalide : PARSE_ERROR avec ligne, saisie conservée, dernier dessin affiché', async () => {
    element.setSource({ mermaid: exemple });
    element.view = 'source';
    await until(() => textarea());
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail));
    const invalid = 'sequenceDiagram\n  alt choix\n    A->>B: x\n';
    typeInto(textarea(), invalid);
    await until(() =>
      errors.some((detail) => detail.code === 'PARSE_ERROR'));
    const parseError = errors.find(
      (detail) => detail.code === 'PARSE_ERROR');
    expect(parseError.line).toBe(2);
    // la saisie reste dans la zone
    expect(textarea().value).toBe(invalid);
    // le dernier texte valide reste la source
    expect(element.getSource().mermaid).toBe(exemple);
    // retour au dessin : dernier dessin valide + message d'erreur
    element.view = 'diagram';
    await until(() => element.shadowRoot.querySelector('svg'));
    expect(element.shadowRoot.querySelector('svg').textContent)
      .toContain('Créer la commande');
    expect(element.shadowRoot.textContent).toContain('PARSE_ERROR');
    // et la saisie n'est pas perdue en revenant au texte
    element.view = 'source';
    await until(() => textarea());
    expect(textarea().value).toBe(invalid);
  });

  it('un %% @id supprimé est régénéré et l’entrée d’annexe devient orpheline', async () => {
    element.setSource({ mermaid: exemple, extend: EXTEND_YAML });
    element.view = 'source';
    await until(() => textarea());
    const errors = [];
    element.addEventListener('urban-sequence-error',
      (event) => errors.push(event.detail));
    let changed = false;
    element.addEventListener('urban-sequence-change',
      () => { changed = true; });
    typeInto(textarea(), exemple.replace('  %% @m-7f3a\n', ''));
    await until(() => changed);
    const ids = element.getModel().items.map((item) => item.id);
    expect(ids).not.toContain('m-7f3a');
    expect(ids.filter((id) => id.startsWith('m-')).length).toBe(3);
    const orphan = errors.find(
      (detail) => detail.code === 'ORPHAN_ITEM');
    expect(orphan).toBeDefined();
    expect(orphan.id).toBe('m-7f3a');
    // l'entrée d'annexe est conservée
    expect(element.getSource().extend.items['m-7f3a']).toBeDefined();
  });

  it('readonly : la zone de texte n’est pas modifiable', async () => {
    element.setSource({ mermaid: exemple });
    element.readonly = true;
    element.view = 'source';
    await until(() => textarea());
    expect(textarea().readOnly).toBe(true);
  });
});
