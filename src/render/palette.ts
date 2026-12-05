/**
 * Thème par variables CSS `--urban-sequence-*` posées sur l'élément
 * (même mécanisme qu'urban-dmn : les custom properties héritent dans
 * le shadow tree ; sans variable, l'apparence par défaut, sobre et
 * cohérente avec urban-dmn).
 *
 * Deux palettes : « live » (références var() — le SVG affiché suit
 * les variables à chaud) et « résolue » (valeurs calculées — pour un
 * SVG autonome, getDiagramSvg).
 *
 * Les barres d'activation ont leurs propres variables, qui suivent
 * par défaut surface (remplissage) et text (contour) : un hôte qui ne
 * les pose pas ne voit aucun changement.
 */

export interface Palette {
  fontFamily: string;
  text: string;
  muted: string;
  accent: string;
  surface: string;
  border: string;
  noteFill: string;
  noteBorder: string;
  /** Remplissage des barres d'activation
   * (`--urban-sequence-activation-background`) ; absent : `surface`. */
  activationFill?: string;
  /** Contour des barres d'activation
   * (`--urban-sequence-activation-border`) ; absent : `text`. Une barre
   * sélectionnée garde le contour `accent`, plus épais. */
  activationBorder?: string;
}

/** Couleurs qui suivent une autre couleur tant qu'elles ne sont pas
 * posées : leur variable, et la couleur suivie. */
type Follower = 'activationFill' | 'activationBorder';
type BaseKey = Exclude<keyof Palette, Follower>;

const FOLLOWERS: Record<Follower, { variable: string; follows: BaseKey }> = {
  activationFill: {
    variable: '--urban-sequence-activation-background', follows: 'surface'
  },
  activationBorder: {
    variable: '--urban-sequence-activation-border', follows: 'text'
  }
};

export const DEFAULTS: Palette = {
  fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  text: '#13232e',
  muted: '#64727b',
  accent: '#0f5c55',
  surface: '#ffffff',
  border: '#b9c7cc',
  noteFill: '#fdf6d8',
  noteBorder: '#d6c47e'
};

const VARIABLES: Record<BaseKey, string> = {
  fontFamily: '--urban-sequence-font-family',
  text: '--urban-sequence-text',
  muted: '--urban-sequence-muted',
  accent: '--urban-sequence-accent',
  surface: '--urban-sequence-surface',
  border: '--urban-sequence-border',
  noteFill: '--urban-sequence-note-background',
  noteBorder: '--urban-sequence-note-border'
};

/** Palette en références var() : le rendu suit le thème à chaud. */
export function livePalette(): Palette {
  const out = {} as Record<keyof Palette, string>;
  for (const key of Object.keys(VARIABLES) as BaseKey[]) {
    out[key] = `var(${ VARIABLES[key] }, ${ DEFAULTS[key] })`;
  }
  for (const key of Object.keys(FOLLOWERS) as Follower[]) {
    const { variable, follows } = FOLLOWERS[key];
    out[key] = `var(${ variable }, ${ out[follows] })`;
  }
  return out;
}

/** Style où lire les variables : calculé si l'élément est dans la
 * page (masqué compris) ; sinon — élément jamais attaché, sans style
 * calculé — ses styles en ligne. */
function styleOf(element: Element): Pick<CSSStyleDeclaration,
  'getPropertyValue'> {
  if (element.isConnected) {
    return getComputedStyle(element);
  }
  return (element as HTMLElement).style ?? getComputedStyle(element);
}

/** Palette résolue sur un élément : pour un SVG autonome. */
export function resolvedPalette(element: Element): Palette {
  const style = styleOf(element);
  const out = {} as Palette;
  for (const key of Object.keys(VARIABLES) as BaseKey[]) {
    const value = style.getPropertyValue(VARIABLES[key]).trim();
    out[key] = value === '' ? DEFAULTS[key] : value;
  }
  for (const key of Object.keys(FOLLOWERS) as Follower[]) {
    const value = style.getPropertyValue(FOLLOWERS[key].variable).trim();
    if (value !== '') {
      out[key] = value;
    }
  }
  return out;
}

/** La famille de police effective d'un élément (pour la mesure). */
export function effectiveFontFamily(element: Element): string {
  const style = styleOf(element);
  const variable = style
    .getPropertyValue('--urban-sequence-font-family').trim();
  return variable === '' ? DEFAULTS.fontFamily : variable;
}
