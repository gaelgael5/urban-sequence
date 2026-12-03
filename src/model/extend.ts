/**
 * Annexe `.extend.yaml` (contrat, formats.annexe) : ce qui ne rentre
 * pas dans Mermaid. Chargée avec `setSource` (objet déjà parsé, ou
 * texte YAML pour servir le fichier tel quel), rendue par
 * `getSource`. Les entrées orphelines et les clés inconnues sont
 * toujours conservées.
 */

import { parse as parseYaml } from 'yaml';

import type {
  DiagramExtend, ExtendEntry, SequenceExtend
} from '../contract/types.ts';

export function emptyExtend(): SequenceExtend {
  return { version: 1, items: {} };
}

function isPlainObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Fusionne un patch dans une entrée d'annexe (item ou diagramme) :
 * clé à clé, `null` retire la clé, les valeurs sont copiées. Rend la
 * nouvelle entrée (vide si plus aucune clé).
 */
export function mergeEntry<T extends Record<string, unknown>>(
  entry: T | undefined,
  patch: Record<string, unknown>
): T {
  const merged = { ...entry } as Record<string, unknown>;
  for (const [ field, value ] of Object.entries(patch)) {
    if (value === null) {
      delete merged[field];
    } else {
      merged[field] = JSON.parse(JSON.stringify(value));
    }
  }
  return merged as T;
}

/**
 * Normalise l'entrée de `setSource` : objet, texte YAML, ou rien.
 * Jette une `Error` si le YAML est illisible ou si la forme n'est
 * pas un objet — l'appelant décide du code d'erreur à émettre.
 */
export function normalizeExtend(
  input: SequenceExtend | string | null | undefined
): SequenceExtend {
  if (input === undefined || input === null) {
    return emptyExtend();
  }
  let value: unknown = input;
  if (typeof input === 'string') {
    if (input.trim() === '') {
      return emptyExtend();
    }
    value = parseYaml(input);
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error("l'annexe doit être un objet { version, items }");
  }
  const source = value as Record<string, unknown>;
  const items: Record<string, ExtendEntry> = {};
  const sourceItems = source.items;
  if (typeof sourceItems === 'object' && sourceItems !== null
    && !Array.isArray(sourceItems)) {
    for (const [ id, entry ] of Object.entries(sourceItems)) {
      // une entrée non-objet est conservée telle quelle (clé hôte
      // libre) mais exposée comme objet vide côté modèle
      items[id] = isPlainObject(entry)
        ? { ...entry as ExtendEntry }
        : { value: entry } as ExtendEntry;
    }
  }
  const extend: SequenceExtend = { version: 1 } as SequenceExtend;
  // entrée du diagramme entier : même traitement qu'une entrée d'item
  const diagram = source.diagram;
  if (diagram !== undefined && diagram !== null) {
    extend.diagram = isPlainObject(diagram)
      ? { ...diagram as DiagramExtend }
      : { value: diagram };
  }
  extend.items = items;
  // clés inconnues au niveau racine : conservées sans être lues
  for (const [ key, val ] of Object.entries(source)) {
    if (key !== 'version' && key !== 'items' && key !== 'diagram') {
      (extend as unknown as Record<string, unknown>)[key] = val;
    }
  }
  return extend;
}

/** Copie profonde (l'annexe n'est que du JSON-compatible). */
export function cloneExtend(extend: SequenceExtend): SequenceExtend {
  return JSON.parse(JSON.stringify(extend)) as SequenceExtend;
}
