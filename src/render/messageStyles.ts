/**
 * Styles des messages imposés par l'hôte selon le type de leur objet
 * lié (contrat : setReferenceStyles, MessageStyle). Validation de la
 * table, champ par champ, et traduction en règles CSS et en pointes
 * SVG pour le rendu (svg.ts). Le style ne touche jamais au modèle : il
 * n'existe qu'au dessin et dans les exports dessinés (SVG, PNG).
 */

import type { MessageStyle } from '../contract/types.ts';

/** Table validée : type de l'objet de l'hôte → style retenu. */
export type MessageStyles = ReadonlyMap<string, MessageStyle>;

const MOTIFS = new Set([ 'plein', 'tirets', 'pointilles' ]);

/** Épaisseur du trait d'un message sans style (svg.ts : .us-msg-line). */
export const BASE_WIDTH = 1.3;

/** Couleur CSS sûre à écrire dans une feuille de style SVG. */
function isCssColor(value: string): boolean {
  if (/[;{}<>"'\\\n\r]/.test(value)) {
    return false;
  }
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('color', value);
  }
  return /^(#[0-9a-f]{3,8}|[a-z]+|[a-z]+\([0-9a-z%.,\s/+-]*\))$/i.test(value);
}

/**
 * Table de l'hôte → table retenue. Les valeurs invalides sont ignorées
 * champ par champ, chacune signalée par `warn`, jamais par une
 * exception : motif inconnu, épaisseur hors de 1 à 6, couleur vide ou
 * invalide, champ inconnu, style qui n'est pas un objet. Une table qui
 * n'est pas un objet vaut {} (rien d'imposé).
 */
export function sanitizeMessageStyles(input: unknown,
  warn: (message: string) => void): Map<string, MessageStyle> {
  const out = new Map<string, MessageStyle>();
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    if (input !== undefined) {
      warn('la table des styles doit être un objet { type: style } : '
        + 'rien n\'est imposé');
    }
    return out;
  }
  for (const [ type, raw ] of Object.entries(input as Record<string, unknown>)) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      warn(`type « ${ type } » : le style doit être un objet, ignoré`);
      continue;
    }
    const style: MessageStyle = {};
    for (const [ field, value ] of Object.entries(raw as Record<string, unknown>)) {
      if (field === 'motif') {
        if (typeof value === 'string' && MOTIFS.has(value)) {
          style.motif = value as MessageStyle['motif'];
        } else {
          warn(`type « ${ type } » : motif inconnu « ${ String(value) } » `
            + '(plein, tirets ou pointilles), ignoré');
        }
      } else if (field === 'couleur') {
        if (typeof value === 'string' && value.trim() !== ''
          && isCssColor(value.trim())) {
          style.couleur = value.trim();
        } else {
          warn(`type « ${ type } » : couleur CSS invalide `
            + `« ${ String(value) } », ignorée`);
        }
      } else if (field === 'epaisseur') {
        if (typeof value === 'number' && Number.isFinite(value)
          && value >= 1 && value <= 6) {
          style.epaisseur = value;
        } else {
          warn(`type « ${ type } » : épaisseur hors de 1 à 6 `
            + `« ${ String(value) } », ignorée`);
        }
      } else {
        warn(`type « ${ type } » : champ inconnu « ${ field } », ignoré`);
      }
    }
    out.set(type, style);
  }
  return out;
}

/** Copie de la table retenue, en objet (contrat : getReferenceStyles). */
export function messageStylesObject(styles: MessageStyles)
  : Record<string, MessageStyle> {
  return Object.fromEntries([ ...styles ].map(
    ([ type, style ]) => [ type, { ...style } ]));
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** Motif → stroke-dasharray, proportionné à l'épaisseur (à 1,3 px :
 * les tirets « 5 3 » des flèches pointillées Mermaid). */
function dashArray(motif: NonNullable<MessageStyle['motif']>,
  width: number): string {
  if (motif === 'plein') {
    return 'none';
  }
  if (motif === 'tirets') {
    return `${ fmt(Math.max(5, 3.5 * width)) } ${ fmt(Math.max(3, 2.2 * width)) }`;
  }
  // pointillés : traits nuls à bouts ronds
  return `0.01 ${ fmt(Math.max(3, 2.5 * width)) }`;
}

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Ce que le rendu applique à un message stylé : sa classe, et ses
 * pointes quand la couleur ou l'épaisseur changent. */
export interface MessageStyleUse {
  className: string;
  /** Suffixe des pointes (`us-arrow${ suffix }`…) ; '' : pointes
   * ordinaires. */
  markerSuffix: string;
}

/**
 * Prépare les styles utilisés par un dessin : `use(type)` donne la
 * classe d'un message selon le type de son objet lié (null : pas de
 * style), `css()` et `markers()` les règles et les pointes de ceux qui
 * ont servi. Couleur de base des pointes : `ink` (palette.text).
 */
export function messageStyleSheet(styles: MessageStyles | undefined,
  ink: string) {
  const used = new Map<string, { index: number; style: MessageStyle }>();
  const use = (type: string | undefined): MessageStyleUse | null => {
    if (type === undefined || styles === undefined) {
      return null;
    }
    const style = styles.get(type);
    if (style === undefined
      || (style.motif === undefined && style.couleur === undefined
        && style.epaisseur === undefined)) {
      return null;
    }
    let entry = used.get(type);
    if (entry === undefined) {
      entry = { index: used.size, style };
      used.set(type, entry);
    }
    const custom = style.couleur !== undefined || style.epaisseur !== undefined;
    return {
      className: `us-ref-${ entry.index }`,
      markerSuffix: custom ? `-ref-${ entry.index }` : ''
    };
  };

  const css = (): string => [ ...used.values() ].map(({ index, style }) => {
    const width = style.epaisseur ?? BASE_WIDTH;
    const cls = `.us-msg-line.us-ref-${ index }`;
    const rules: string[] = [];
    const own: string[] = [];
    if (style.couleur !== undefined) {
      own.push(`stroke:${ style.couleur }`);
    }
    if (style.epaisseur !== undefined) {
      own.push(`stroke-width:${ fmt(width) }px`);
    }
    if (style.motif !== undefined) {
      own.push(`stroke-dasharray:${ dashArray(style.motif, width) }`);
      if (style.motif === 'pointilles') {
        own.push('stroke-linecap:round');
      }
    }
    rules.push(`${ cls }{${ own.join(';') };}`);
    if (style.motif === undefined && style.epaisseur !== undefined) {
      // flèche pointillée Mermaid : ses tirets suivent l'épaisseur
      rules.push(`.us-msg-line.us-dashed.us-ref-${ index }{`
        + `stroke-dasharray:${ dashArray('tirets', width) };}`);
    }
    if (width > 2) {
      // sélectionné : couleur d'accent, sans amincir le trait
      rules.push(`g.us-selected ${ cls }{stroke-width:${ fmt(width) }px;}`);
    }
    return rules.join('');
  }).join('');

  const markers = (): string => [ ...used.values() ]
    .filter(({ style }) => style.couleur !== undefined
      || style.epaisseur !== undefined)
    .map(({ index, style }) => {
      const color = esc(style.couleur ?? ink);
      const width = style.epaisseur ?? BASE_WIDTH;
      // pointe à l'échelle du trait, sans grossir autant que lui
      const k = BASE_WIDTH * (1 + (width - BASE_WIDTH) * 0.22);
      const size = (n: number) => fmt(n * k);
      const head = (name: string, refX: number, box: number, body: string) =>
        `<marker id="us-${ name }-ref-${ index }" viewBox="0 0 10 10" `
        + `refX="${ refX }" refY="5" markerUnits="userSpaceOnUse" `
        + `markerWidth="${ size(box) }" markerHeight="${ size(box) }" `
        + `orient="auto-start-reverse">${ body }</marker>`;
      return head('arrow', 9, 8,
        `<path d="M 0 0 L 10 5 L 0 10 z" fill="${ color }"/>`)
        + head('async', 9, 9, '<path d="M 0 0 L 10 5 L 0 10" fill="none" '
          + `stroke="${ color }" stroke-width="1.4"/>`)
        + head('cross', 7, 9, '<path d="M 2 2 L 8 8 M 8 2 L 2 8" fill="none" '
          + `stroke="${ color }" stroke-width="1.6"/>`);
    }).join('');

  return { use, css, markers };
}
