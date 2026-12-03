/**
 * Icônes de participants fournies par l'hôte (contrat : propriété
 * icons, clé d'annexe icon). Le composant n'en livre aucune : l'hôte
 * donne un catalogue { nom: '<svg …>…</svg>' }.
 *
 * Le SVG reçu est ASSAINI avant d'entrer dans le dessin : ni
 * <script>, ni foreignObject, ni attribut on…, ni lien externe (seuls
 * les liens internes « #… » restent), ni « javascript: ».
 */

export interface PreparedIcon {
  viewBox: string;
  /** Contenu assaini (sans la balise <svg> racine). */
  body: string;
}

/** Attributs de présentation de la racine reportés sur l'icône. */
const PRESENTATION = new Set([
  'fill', 'fill-rule', 'fill-opacity', 'stroke', 'stroke-width',
  'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
  'stroke-opacity', 'stroke-dasharray', 'opacity', 'color'
]);

const FORBIDDEN = new Set([
  'script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video'
]);

/** Assainit un SVG d'icône ; null s'il est illisible ou si le DOM
 * n'est pas disponible (hors navigateur). */
export function prepareIcon(markup: string): PreparedIcon | null {
  if (typeof DOMParser === 'undefined' || typeof markup !== 'string') {
    return null;
  }
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const root = doc.documentElement;
  if (doc.querySelector('parsererror') !== null
    || root.localName !== 'svg') {
    return null;
  }
  for (const node of [ ...root.querySelectorAll('*') ]) {
    if (FORBIDDEN.has(node.localName.toLowerCase())) {
      node.remove();
      continue;
    }
    for (const attribute of [ ...node.attributes ]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim().toLowerCase();
      if (name.startsWith('on') || value.includes('javascript:')
        || ((name === 'href' || name === 'xlink:href')
          && !value.startsWith('#'))) {
        node.removeAttribute(attribute.name);
      }
    }
  }
  const width = parseFloat(root.getAttribute('width') ?? '');
  const height = parseFloat(root.getAttribute('height') ?? '');
  const viewBox = root.getAttribute('viewBox')
    ?? (width > 0 && height > 0 ? `0 0 ${ width } ${ height }` : '0 0 24 24');
  const serializer = new XMLSerializer();
  const inner = [ ...root.childNodes ]
    .map((child) => serializer.serializeToString(child)).join('');
  // les attributs de présentation de la racine (fill="none",
  // stroke="currentColor"…) passent sur un groupe englobant
  const inherited = [ ...root.attributes ]
    .filter((attribute) => PRESENTATION.has(attribute.name.toLowerCase())
      && !attribute.value.toLowerCase().includes('url('))
    .map((attribute) =>
      ` ${ attribute.name }="${ attribute.value.replace(/"/g, '&quot;') }"`)
    .join('');
  return {
    viewBox: viewBox.replace(/[^0-9.\s,-]/g, ''),
    body: inherited === '' ? inner : `<g${ inherited }>${ inner }</g>`
  };
}

/** Prépare un catalogue entier ; les icônes illisibles sont ignorées. */
export function prepareIcons(catalog: Record<string, string> | null
  | undefined): Map<string, PreparedIcon> {
  const prepared = new Map<string, PreparedIcon>();
  for (const [ name, markup ] of Object.entries(catalog ?? {})) {
    const icon = prepareIcon(markup);
    if (icon !== null) {
      prepared.set(name, icon);
    }
  }
  return prepared;
}
