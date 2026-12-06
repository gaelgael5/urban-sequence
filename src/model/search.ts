/**
 * Recherche d'objets par leur libellé (contrat : search, delegues.search).
 * Fonctions pures sur le modèle : ne touchent ni au document, ni à la
 * vue, ni à la sélection.
 *
 * - objets : tous les Items du diagramme (participants, messages,
 *   notes, blocs), un par clé ;
 * - libellé : le nom dessiné — libellé d'un participant ou d'un
 *   message, texte d'une note, libellés des branches d'un bloc séparés
 *   par « / » ; la clé pour un objet sans nom (zone `rect`, bloc sans
 *   libellé) ;
 * - comparaison sans casse ni accents, espaces répétés et retours à la
 *   ligne (`<br>`) réduits à une espace ; texte vide : tout est trouvé ;
 * - ordre : libellés qui commencent par le texte, puis les autres ;
 *   dans chaque groupe, ordre alphabétique du libellé (collation fr,
 *   numérique), puis de la clé.
 */

import type {
  Item,
  ObjectMatch,
  SearchCandidate,
  SequenceModel
} from '../contract/types.ts';

const BREAK = /<br\s*\/?>/gi;

const COLLATOR = new Intl.Collator('fr', { numeric: true });

/** Texte affichable : retours à la ligne Mermaid réduits à une espace. */
function readable(text: string): string {
  return text.replace(BREAK, ' ').replace(/\s+/g, ' ').trim();
}

/** Forme comparable d'un texte. */
function comparable(text: string): string {
  return readable(text).normalize('NFD').replace(/\p{M}+/gu, '')
    .toLowerCase();
}

/** Noms dessinés d'un objet ; vide : objet sans nom. */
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

interface Entry {
  match: ObjectMatch;
  item: Item;
  /** Libellé sous forme comparable. */
  key: string;
}

/** Objets du diagramme, un par clé, participants d'abord. */
function entriesOf(model: SequenceModel): Entry[] {
  const entries: Entry[] = [];
  const seen = new Set<string>();
  for (const item of [ ...model.participants, ...model.items ]) {
    if (seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    const names = namesOf(item).map(readable).filter((name) => name !== '');
    const libelle = names.length > 0 ? names.join(' / ') : item.id;
    entries.push({
      match: { cle: item.id, libelle },
      item,
      key: comparable(libelle)
    });
  }
  return entries;
}

/** Ordre alphabétique du libellé (fr, numérique), puis de la clé. */
function byLabel(a: Entry, b: Entry): number {
  return COLLATOR.compare(a.match.libelle, b.match.libelle)
    || COLLATOR.compare(a.match.cle, b.match.cle)
    || (a.match.cle < b.match.cle ? -1 : a.match.cle > b.match.cle ? 1 : 0);
}

/** Objets trouvés, dans l'ordre que rend search, et les autres
 * (ordre alphabétique). */
function rank(model: SequenceModel, text: string)
  : { found: Entry[]; others: Entry[] } {
  const wanted = comparable(text);
  const starting: Entry[] = [];
  const containing: Entry[] = [];
  const others: Entry[] = [];
  for (const entry of entriesOf(model)) {
    if (entry.key.startsWith(wanted)) {
      starting.push(entry);
    } else if (entry.key.includes(wanted)) {
      containing.push(entry);
    } else {
      others.push(entry);
    }
  }
  return {
    found: [ ...starting.sort(byLabel), ...containing.sort(byLabel) ],
    others: others.sort(byLabel)
  };
}

/** → [{ cle, libelle }] des objets dont le libellé contient `text`
 * (texte vide : tous). */
export function searchModel(model: SequenceModel, text: string)
  : ObjectMatch[] {
  return rank(model, text).found.map((entry) => ({ ...entry.match }));
}

/** Candidats du délégué search : les objets trouvés (`trouve: true`)
 * dans l'ordre de searchModel, puis les autres par ordre alphabétique ;
 * `objet` est une copie de l'Item. */
export function searchCandidates(model: SequenceModel, text: string)
  : SearchCandidate[] {
  const { found, others } = rank(model, text);
  const candidate = (entry: Entry, trouve: boolean): SearchCandidate => ({
    ...entry.match,
    trouve,
    objet: JSON.parse(JSON.stringify(entry.item)) as Item
  });
  return [
    ...found.map((entry) => candidate(entry, true)),
    ...others.map((entry) => candidate(entry, false))
  ];
}
