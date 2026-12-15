/**
 * Export SVG autonome (contrat : exportSvg, fonction pure toSvg) :
 * même dessin que le composant, styles intégrés (aucune variable CSS
 * de la page), sans sélection, survol ni repères d'édition, police
 * générique de repli garantie. Diagramme vide : un SVG valide qui le
 * dit.
 */

import { UrbanSequenceError } from '../errors.ts';
import {
  SequenceDocument,
  type RenderModel
} from '../model/document.ts';
import { normalizeExtend } from '../model/extend.ts';
import { parseSequence } from '../model/parse.ts';
import { layoutDiagram, MARGIN } from '../render/layout.ts';
import { createMeasurer } from '../render/measure.ts';
import { prepareIcons, type PreparedIcon } from '../render/icons.ts';
import { DEFAULTS, type Palette } from '../render/palette.ts';
import { renderSvg } from '../render/svg.ts';
import {
  sanitizeMessageStyles,
  type MessageStyles
} from '../render/messageStyles.ts';
import type { MessageStyle } from '../contract/types.ts';

export interface ToSvgOptions {
  /** Couleurs et police (défaut : l'apparence par défaut du composant). */
  palette?: Partial<Palette>;
  /** Écart minimal entre participants (contrat : participantGap). */
  participantGap?: number;
  /** Catalogue d'icônes de l'hôte (contrat : icons) ; le choix d'un
   * participant est dans l'annexe (`extend`). */
  icons?: Record<string, string>;
  /** Annexe .extend.yaml (objet ou texte), pour les icônes et les
   * références des messages. */
  extend?: Parameters<typeof normalizeExtend>[0];
  /** Styles des messages par type d'objet lié (contrat :
   * setReferenceStyles), validés de la même façon (depuis 2.1.0). */
  referenceStyles?: Record<string, MessageStyle>;
}

/** Table de styles d'une fonction pure : validée, avertissements en
 * console. */
export function pureMessageStyles(input: unknown): MessageStyles {
  return sanitizeMessageStyles(input,
    (message) => console.warn(`urban-sequence : referenceStyles — ${ message }`));
}

const measure = createMeasurer();

/** Familles génériques CSS : l'une d'elles termine toujours la pile de
 * polices, pour un rendu correct hors du navigateur (Inkscape…). */
const GENERIC = /\b(serif|sans-serif|monospace|cursive|fantasy|system-ui)\s*$/i;

function withGenericFont(palette: Palette): Palette {
  const family = palette.fontFamily.trim();
  return GENERIC.test(family)
    ? palette
    : { ...palette, fontFamily: `${ family }, sans-serif` };
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Cadre d'un export selon le standard : marge (px) et fond (null :
 * transparent) ; `scale` multiplie la taille, pas les coordonnées. */
export interface SvgFrame {
  margin: number;
  background: string | null;
  scale?: number;
}

/** SVG autonome d'un modèle de rendu, et la taille du dessin (unités
 * du SVG, marge comprise, avant `scale`) — interne : partagé avec
 * l'élément et l'export standard. */
export function svgDrawing(model: RenderModel, palette: Palette,
  participantGap?: number,
  icons: ReadonlyMap<string, PreparedIcon> = new Map(),
  frame?: SvgFrame,
  messageStyles?: MessageStyles)
  : { svg: string; width: number; height: number } {
  const safe = withGenericFont(palette);
  const scale = frame?.scale ?? 1;
  const layout = layoutDiagram(model, safe.fontFamily, measure,
    { participantGap, iconNames: new Set(icons.keys()) });
  if (layout === null) {
    const margin = frame?.margin ?? 0;
    const width = 240 + 2 * margin;
    const height = 60 + 2 * margin;
    const background = frame !== undefined && frame.background !== null
      ? `<rect x="${ -margin }" y="${ -margin }" width="${ width }" `
        + `height="${ height }" fill="${ escapeXml(frame.background) }"/>`
      : '';
    return {
      svg: '<svg xmlns="http://www.w3.org/2000/svg" version="1.1" '
        + `width="${ width * scale }" height="${ height * scale }" `
        + `viewBox="${ -margin } ${ -margin } ${ width } ${ height }" `
        + `font-family="${ escapeXml(safe.fontFamily) }" font-size="13">`
        + background
        + `<rect x="0.5" y="0.5" width="239" height="59" rx="6" `
        + `fill="${ escapeXml(safe.surface) }" `
        + `stroke="${ escapeXml(safe.border) }" stroke-dasharray="4 3"/>`
        + `<text x="120" y="35" text-anchor="middle" `
        + `fill="${ escapeXml(safe.muted) }">Diagramme vide</text></svg>`,
      width,
      height
    };
  }
  const shift = frame === undefined ? 0 : frame.margin - MARGIN;
  return {
    svg: renderSvg(layout, safe, new Set(), scale, {
      exportMode: true,
      icons,
      messageStyles,
      ...(frame === undefined ? {} : {
        frame: { margin: frame.margin, background: frame.background }
      })
    }),
    width: layout.width + 2 * shift,
    height: layout.height + 2 * shift
  };
}

/** SVG d'un modèle de rendu (interne : partagé avec l'élément). */
export function svgOfModel(model: RenderModel, palette: Palette,
  participantGap?: number,
  icons: ReadonlyMap<string, PreparedIcon> = new Map(),
  messageStyles?: MessageStyles): string {
  return svgDrawing(model, palette, participantGap, icons, undefined,
    messageStyles).svg;
}

/** Mermaid → SVG autonome, sans élément dans la page. Lève
 * `NOT_SEQUENCE` ou `PARSE_ERROR` (avec la ligne) si le texte n'est pas
 * un diagramme de séquence lisible. */
export function toSvg(mermaid: string, options: ToSvgOptions = {}): string {
  const parsed = parseSequence(mermaid);
  if (!parsed.ok) {
    throw new UrbanSequenceError(parsed.error.code, parsed.error.message,
      { line: parsed.error.line });
  }
  const doc = new SequenceDocument(parsed, normalizeExtend(options.extend));
  return svgOfModel(doc.getRenderModel(),
    { ...DEFAULTS, ...options.palette }, options.participantGap,
    prepareIcons(options.icons),
    options.referenceStyles === undefined
      ? undefined : pureMessageStyles(options.referenceStyles));
}
