/**
 * Mesure de texte (canvas 2D, avec cache) et retour à la ligne.
 * `<br/>` et `<br>` forcent un saut de ligne (convention Mermaid).
 */

export type Measure = (text: string, font: string) => number;

export function createMeasurer(): Measure {
  let context: CanvasRenderingContext2D | null = null;
  let contextTried = false;
  const cache = new Map<string, number>();
  return (text, font) => {
    const key = font + '\u0000' + text;
    const hit = cache.get(key);
    if (hit !== undefined) {
      return hit;
    }
    if (!contextTried) {
      contextTried = true;
      context = document.createElement('canvas').getContext('2d');
    }
    let width: number;
    if (context === null) {
      width = text.length * 7.2; // repli grossier sans canvas
    } else {
      context.font = font;
      width = context.measureText(text).width;
    }
    cache.set(key, width);
    return width;
  };
}

const BR_RE = /<br\s*\/?>/gi;

/** Coupe `text` en lignes tenant dans `maxWidth` pixels. */
export function wrapText(
  text: string,
  font: string,
  maxWidth: number,
  measure: Measure
): string[] {
  const lines: string[] = [];
  for (const segment of text.split(BR_RE)) {
    const words = segment.split(/\s+/).filter((word) => word !== '');
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line === '' ? word : `${ line } ${ word }`;
      if (line !== '' && measure(candidate, font) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line !== '') {
      lines.push(line);
    }
  }
  // mots plus larges que maxWidth : coupés brut, jamais illisibles
  return lines.flatMap((line) => {
    if (measure(line, font) <= maxWidth) {
      return [ line ];
    }
    const parts: string[] = [];
    let current = '';
    for (const char of line) {
      if (current !== '' && measure(current + char, font) > maxWidth) {
        parts.push(current);
        current = char;
      } else {
        current += char;
      }
    }
    if (current !== '') {
      parts.push(current);
    }
    return parts;
  });
}

/** Largeur de la ligne la plus large. */
export function maxLineWidth(
  lines: string[],
  font: string,
  measure: Measure
): number {
  let max = 0;
  for (const line of lines) {
    max = Math.max(max, measure(line, font));
  }
  return max;
}
