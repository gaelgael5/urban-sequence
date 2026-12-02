/**
 * Identifiants stables (contrat, formats.diagramme.identifiants) :
 * un commentaire « %% @<id> » sur la ligne juste avant un message,
 * une note ou un bloc. Format généré :
 * `<préfixe>-<4 à 8 caractères base36>` — m- message, n- note,
 * b- bloc. Les participants utilisent leur alias Mermaid.
 */

export type IdKind = 'message' | 'note' | 'block';

const PREFIX: Record<IdKind, string> = {
  message: 'm',
  note: 'n',
  block: 'b'
};

/** Ligne commentaire d'identifiant : indentation, « %% @ », l'id. */
export const ID_COMMENT_RE = /^(\s*)%%\s*@(\S+)\s*$/;

function randomBase36(length: number): string {
  let out = '';
  while (out.length < length) {
    out += Math.random().toString(36).slice(2);
  }
  return out.slice(0, length);
}

/**
 * Génère un identifiant absent de `seen`, et l'y ajoute. Quatre
 * caractères d'abord, puis plus long en cas de collision.
 */
export function generateId(kind: IdKind, seen: Set<string>): string {
  for (let length = 4; ; length = Math.min(length + 1, 8)) {
    const id = `${PREFIX[kind]}-${randomBase36(length)}`;
    if (!seen.has(id)) {
      seen.add(id);
      return id;
    }
  }
}
