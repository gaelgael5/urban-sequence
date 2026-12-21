/**
 * Extrait borné d'un texte venu du fichier, pour le citer dans un
 * message d'avertissement ou d'erreur. Un message cite la ligne qui
 * pose problème pour qu'on la reconnaisse : son début y suffit. Citer
 * une ligne entière de plusieurs centaines de milliers de caractères
 * rendait le message illisible, et élargissait la page de l'hôte qui
 * l'affiche quand la ligne n'a pas d'espace.
 *
 * Seul le message est coupé : le texte lui-même (ligne gardée en
 * commentaire à l'export, modèle) reste entier.
 */

/** Longueur maximale de l'extrait, en unités UTF-16 (`String.length`),
 * avant la marque de coupe. */
export const EXCERPT_MAX = 120;

/** Marque ajoutée après un extrait coupé. */
export const EXCERPT_MARK = '…';

/**
 * `text` tel quel s'il tient dans `max` unités UTF-16 ; sinon ses
 * `max` premières unités suivies de « … ». La coupe ne sépare jamais
 * les deux moitiés d'un caractère hors du plan de base (emoji…).
 */
export function excerpt(text: string, max: number = EXCERPT_MAX): string {
  if (text.length <= max) {
    return text;
  }
  let end = max;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) {
    end--; // moitié haute d'une paire : elle part avec sa moitié basse
  }
  return text.slice(0, end) + EXCERPT_MARK;
}
