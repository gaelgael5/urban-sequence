/**
 * Texte des libellés dans le Mermaid stocké, compatible Mermaid 11
 * (version annoncée, contrat : import_export.mermaid) :
 * - à l'écriture, `;` (séparateur d'instructions pour Mermaid) s'écrit
 *   `#59;` ;
 * - à la lecture, les codes numériques Mermaid `#59;`, `#9829;`… sont
 *   décodés dans le modèle, comme Mermaid les affiche.
 * Même règle dans le parseur Python (urban_sequence/parse.py).
 */

/** Décode les codes numériques Mermaid (`#59;` → `;`). */
export function decodeEntities(text: string): string {
  return text.replace(/#(\d{1,7});/g, (whole, digits: string) => {
    const code = Number(digits);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** Encode un libellé pour le Mermaid stocké (`;` → `#59;`). Encoder
 * `;` suffit : un `#12;` saisi s'écrit `#12#59;`, relu `#12;`. */
export function encodeText(text: string): string {
  return text.replace(/;/g, '#59;');
}
