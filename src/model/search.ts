/**
 * Recherche d'objets par leur nom (contrat : search). Fonction pure sur
 * le modèle : ne touche ni au document, ni à la vue, ni à la sélection.
 *
 * - nom d'un objet : libellé d'un participant ou d'un message, texte
 *   d'une note, libellés des branches d'un bloc (une zone `rect` n'a
 *   qu'une couleur : pas de nom) ;
 * - comparaison sans casse, sans accents, espaces répétés et retours
 *   à la ligne (`<br>`) réduits à une espace ;
 * - ordre : noms égaux au texte, puis qui commencent par lui, puis qui
 *   le contiennent ; ordre du document dans chaque groupe
 *   (participants d'abord, puis messages, notes et blocs).
 */

import type { Item, SearchMatch, SequenceModel } from '../contract/types.ts';

const BREAK = /<br\s*\/?>/gi;

/** Texte affichable : retours à la ligne Mermaid réduits à une espace. */
function readable(text: string): string {
  return text.replace(BREAK, ' ').replace(/\s+/g, ' ').trim();
}

/** Forme comparable d'un nom. */
function comparable(text: string): string {
  return readable(text).normalize('NFD').replace(/\p{M}+/gu, '')
    .toLowerCase();
}

/** Noms d'un objet, chacun cherchable ; vide : objet sans nom. */
function namesOf(item: Item): string[] {
  switch (item.kind) {
    case 'participant':
    case 'message':
      return [ item.label ];
    case 'note':
      return [ item.text ];
    case 'block':
      return item.type === 'rect' ? [] : item.branches.map((b) => b.label);
  }
}

/** → [{ slug, label }] des objets dont un nom correspond à `text`. */
export function searchModel(model: SequenceModel, text: string)
  : SearchMatch[] {
  const wanted = comparable(text);
  if (wanted === '') {
    return [];
  }
  const groups: SearchMatch[][] = [ [], [], [] ];
  const seen = new Set<string>();
  for (const item of [ ...model.participants, ...model.items ]) {
    if (seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    const names = namesOf(item).map(readable).filter((name) => name !== '');
    let rank = groups.length;
    for (const name of names) {
      const candidate = comparable(name);
      rank = Math.min(rank, candidate === wanted ? 0
        : candidate.startsWith(wanted) ? 1
          : candidate.includes(wanted) ? 2 : groups.length);
    }
    if (rank < groups.length) {
      groups[rank].push({ slug: item.id, label: names.join(' / ') });
    }
  }
  return groups.flat();
}
