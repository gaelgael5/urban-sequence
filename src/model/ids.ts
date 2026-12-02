/**
 * Identifiants stables (contrat, formats.diagramme.identifiants) :
 * un commentaire « %% @<id> » sur la ligne juste avant un message,
 * une note ou un bloc. Format généré :
 * `<préfixe>-<4 à 8 caractères base36>` — m- message, n- note,
 * b- bloc. Les participants utilisent leur alias Mermaid.
 *
 * La génération est DÉTERMINISTE : pour un même texte, chaque
 * relecture attribue les mêmes identifiants aux éléments qui n'en
 * ont pas (FNV-1a sur « kind:ligne:contenu »). Le parseur Python
 * (python/urban_sequence/parse.py) implémente exactement le même
 * calcul — un test de parité compare les deux modèles. Ces
 * identifiants ne sont écrits dans le texte qu'à la première
 * modification ; un hôte ne référence durablement que des
 * identifiants présents dans le texte.
 */

export type IdKind = 'message' | 'note' | 'block';

const PREFIX: Record<IdKind, string> = {
  message: 'm',
  note: 'n',
  block: 'b'
};

/** Ligne commentaire d'identifiant : indentation, « %% @ », l'id. */
export const ID_COMMENT_RE = /^(\s*)%%\s*@(\S+)\s*$/;

/** FNV-1a 32 bits sur l'UTF-8 de `text`. */
function fnv1a(text: string): number {
  const bytes = new TextEncoder().encode(text);
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** 6 caractères base36 déterministes (mêmes règles côté Python). */
function base36of(hash: number): string {
  return hash.toString(36).padStart(7, '0').slice(-6);
}

/**
 * Identifiant déterministe absent de `seen` (ajouté à `seen`).
 * `seed` décrit l'élément : « <ligne>:<contenu> » — même entrée,
 * même identifiant, à chaque relecture et des deux côtés (TS et
 * Python).
 */
export function generateId(
  kind: IdKind,
  seen: Set<string>,
  seed: string
): string {
  const base = `${ PREFIX[kind] }:${ seed }`;
  for (let attempt = 0; ; attempt++) {
    const input = attempt === 0 ? base : `${ base }#${ attempt }`;
    const id = `${ PREFIX[kind] }-${ base36of(fnv1a(input)) }`;
    if (!seen.has(id)) {
      seen.add(id);
      return id;
    }
  }
}
