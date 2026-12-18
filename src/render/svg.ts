/**
 * Génère le SVG du diagramme à partir de la mise en page (layout.ts)
 * et d'une palette (palette.ts). Chaîne SVG pure : la même sert au
 * rendu vivant (palette var(), injectée dans le Shadow DOM) et au
 * SVG autonome (palette résolue, getDiagramSvg).
 *
 * Chaque élément dessiné porte son identifiant de modèle en
 * `data-item-id` — c'est la prise de la sélection (epic « Édition au
 * dessin »).
 */

import type { PreparedIcon } from './icons.ts';
import { PARTICIPANT_SHAPES } from './shapes.ts';
import type { ArrowKind } from '../contract/types.ts';
import {
  ACTIVATION_W,
  FONT_SIZE,
  LINE_H,
  MARGIN,
  type Layout,
  type MessageShape
} from './layout.ts';
import type { Palette } from './palette.ts';
import {
  messageStyleSheet,
  type MessageStyles,
  type MessageStyleUse
} from './messageStyles.ts';

const SELF_LOOP_W = 30;
const SELF_LOOP_H = 18;
const NUMBER_R = 9;

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function textLines(
  lines: string[],
  x: number,
  topY: number,
  anchor: 'middle' | 'start',
  className: string
): string {
  const spans = lines.map((line, i) =>
    `<text class="${ className }" x="${ x }" `
    + `y="${ topY + (i + 1) * LINE_H - 4 }" `
    + `text-anchor="${ anchor }">${ esc(line) }</text>`);
  return spans.join('');
}

function arrowStyle(arrow: ArrowKind): {
  dashed: boolean;
  marker: 'arrow' | 'async' | 'cross' | null;
} {
  const dashed = arrow.startsWith('dotted');
  if (arrow.endsWith('-arrow')) {
    return { dashed, marker: 'arrow' };
  }
  if (arrow.endsWith('-async')) {
    return { dashed, marker: 'async' };
  }
  if (arrow.endsWith('-cross')) {
    return { dashed, marker: 'cross' };
  }
  return { dashed, marker: null };
}

/** Marqueur de référence vers un objet de l'hôte (annexe : reference) :
 * pastille avec deux maillons, info-bulle = nom de l'objet. */
function referenceMark(text: string, cx: number, cy: number): string {
  return `<g class="us-reference"><title>${ esc(text) }</title>`
    + `<circle class="us-reference-bg" cx="${ cx }" cy="${ cy }" r="6.5"/>`
    + `<g class="us-reference-glyph" transform="rotate(-35 ${ cx } ${ cy })">`
    + `<rect x="${ cx - 4.5 }" y="${ cy - 2 }" width="5" height="4" rx="2"/>`
    + `<rect x="${ cx - 0.5 }" y="${ cy - 2 }" width="5" height="4" rx="2"/>`
    + '</g></g>';
}

function messageSvg(message: MessageShape, attrs: string,
  style: MessageStyleUse | null): string {
  const { dashed, marker } = arrowStyle(message.arrow);
  const lineClass = `us-msg-line${ dashed ? ' us-dashed' : '' }`
    + (style === null ? '' : ` ${ style.className }`);
  const markerAttr = marker === null
    ? ''
    : ` marker-end="url(#us-${ marker }${ style?.markerSuffix ?? '' })"`;
  const parts: string[] = [];

  const anchor = message.self ? 'start' : 'middle';
  parts.push(textLines(
    message.lines, message.labelX, message.labelTop, anchor, 'us-msg-text'));

  if (message.self) {
    const x = message.fromX;
    parts.push(
      `<path class="${ lineClass }" fill="none" d="M ${ x } ${ message.y } `
      + `h ${ SELF_LOOP_W } v ${ SELF_LOOP_H } h ${ -SELF_LOOP_W + 4 }"`
      + `${ markerAttr }/>`);
  } else {
    const direction = message.toX >= message.fromX ? 1 : -1;
    const x2 = message.toX - direction * 2;
    parts.push(
      `<line class="${ lineClass }" x1="${ message.fromX }" `
      + `y1="${ message.y }" x2="${ x2 }" y2="${ message.y }"`
      + `${ markerAttr }/>`);
  }

  if (message.descriptionHint !== undefined) {
    const cx = message.self
      ? message.fromX + SELF_LOOP_W
      : (message.fromX + message.toX) / 2;
    const cy = message.self
      ? message.y + SELF_LOOP_H
      : message.y;
    parts.push(
      `<g class="us-desc"><title>${ esc(message.descriptionHint) }`
      + `</title><circle class="us-desc-dot" cx="${ cx }" `
      + `cy="${ cy }" r="3.5"/></g>`);
  }

  if (message.number !== null) {
    const direction = message.self || message.toX >= message.fromX ? 1 : -1;
    const cx = message.fromX + direction * (NUMBER_R + 2);
    parts.push(
      `<circle class="us-number" cx="${ cx }" cy="${ message.y }" `
      + `r="${ NUMBER_R }"/>`
      + `<text class="us-number-text" x="${ cx }" `
      + `y="${ message.y + 3.5 }" text-anchor="middle">`
      + `${ message.number }</text>`);
  }

  if (message.referenceHint !== undefined) {
    // côté destinataire, au-dessus du trait : le numéro est au départ
    // de la flèche, la pastille ne le recouvre jamais (droite à gauche
    // comme gauche à droite)
    const direction = message.toX >= message.fromX ? 1 : -1;
    parts.push(message.self
      ? referenceMark(message.referenceHint, message.fromX + SELF_LOOP_W + 8,
        message.y + SELF_LOOP_H / 2)
      : referenceMark(message.referenceHint,
        message.toX - direction * 14, message.y - 9));
  }
  return `<g ${ attrs }>${ parts.join('') }</g>`;
}

function actorSvg(cx: number, topY: number): string {
  const head = topY + 7;
  return `<g class="us-actor-figure">`
    + `<circle cx="${ cx }" cy="${ head }" r="5" fill="none"/>`
    + `<line x1="${ cx }" y1="${ head + 5 }" x2="${ cx }" `
    + `y2="${ head + 16 }"/>`
    + `<line x1="${ cx - 8 }" y1="${ head + 9 }" x2="${ cx + 8 }" `
    + `y2="${ head + 9 }"/>`
    + `<line x1="${ cx }" y1="${ head + 16 }" x2="${ cx - 7 }" `
    + `y2="${ head + 24 }"/>`
    + `<line x1="${ cx }" y1="${ head + 16 }" x2="${ cx + 7 }" `
    + `y2="${ head + 24 }"/>`
    + `</g>`;
}

/** Mise en page sans indices de description (export autonome). */
function withoutHints(layout: Layout): Layout {
  const strip = <T extends { descriptionHint?: string; referenceHint?: string }>(
    shape: T): T => {
    const copy = { ...shape };
    delete copy.descriptionHint;
    delete copy.referenceHint; // la référence est une information de l'hôte
    return copy;
  };
  return {
    ...layout,
    columns: layout.columns.map(strip),
    messages: layout.messages.map(strip),
    notes: layout.notes.map(strip),
    blocks: layout.blocks.map(strip)
  };
}

/** Taille (px) d'une icône de participant, au-dessus de sa boîte. */
const ICON_SIZE = 26;

export function renderSvg(
  layout: Layout,
  palette: Palette,
  selected: ReadonlySet<string> = new Set(),
  /** Échelle d'affichage (zoom) : taille du SVG, pas ses coordonnées
   * (viewBox inchangée) — 1 pour un export. */
  scale = 1,
  /** Export autonome : sans repères d'édition (pastilles de
   * description) ; icônes de l'hôte, déjà assainies. */
  options: {
    exportMode?: boolean;
    icons?: ReadonlyMap<string, PreparedIcon>;
    /** Rang (dans layout.activations) de la barre sélectionnée. */
    selectedActivation?: number | null;
    /** Export selon le standard : marge (px, à la place de la marge
     * propre de la mise en page) et fond (null : transparent). */
    frame?: { margin: number; background: string | null };
    /** Styles des messages imposés par l'hôte, par type d'objet lié
     * (contrat : setReferenceStyles), déjà validés. */
    messageStyles?: MessageStyles;
  } = {}
): string {
  if (options.exportMode) {
    layout = withoutHints(layout);
  }
  // styles de l'hôte : calculés d'abord, leurs règles et leurs pointes
  // vont dans <style> et <defs>
  const sheet = messageStyleSheet(options.messageStyles, palette.text);
  const messageUses = layout.messages.map(
    (message) => sheet.use(message.referenceType));
  const out: string[] = [];
  const groupAttrs = (id: string) =>
    `data-item-id="${ esc(id) }"`
    + (selected.has(id) ? ' class="us-selected"' : '');
  // repère discret sur les éléments qui portent une description
  // (annexe) : point accent + info-bulle avec le début du texte
  const descDot = (hint: string | undefined, cx: number, cy: number) =>
    hint === undefined
      ? ''
      : `<g class="us-desc"><title>${ esc(hint) }</title>`
        + `<circle class="us-desc-dot" cx="${ cx }" cy="${ cy }" `
        + 'r="3.5"/></g>';
  const actorExtra = layout.lifelineTop - layout.headerY
    - layout.columns[0].boxH;

  // cadre : la marge demandée remplace la marge propre (MARGIN) en
  // élargissant (ou resserrant) la viewBox, coordonnées inchangées
  const shift = options.frame === undefined ? 0 : options.frame.margin - MARGIN;
  const frameW = layout.width + 2 * shift;
  const frameH = layout.height + 2 * shift;
  out.push(
    '<svg xmlns="http://www.w3.org/2000/svg" '
    + (options.exportMode ? 'version="1.1" ' : '')
    + `width="${ frameW * scale }" height="${ frameH * scale }" `
    + `viewBox="${ -shift } ${ -shift } ${ frameW } ${ frameH }" `
    + `font-family="${ esc(palette.fontFamily) }" `
    + `font-size="${ FONT_SIZE }">`);

  out.push(
    '<defs>'
    + `<marker id="us-arrow" viewBox="0 0 10 10" refX="9" refY="5" `
    + `markerWidth="8" markerHeight="8" orient="auto-start-reverse">`
    + `<path d="M 0 0 L 10 5 L 0 10 z" fill="${ palette.text }"/></marker>`
    + `<marker id="us-async" viewBox="0 0 10 10" refX="9" refY="5" `
    + `markerWidth="9" markerHeight="9" orient="auto-start-reverse">`
    + `<path d="M 0 0 L 10 5 L 0 10" fill="none" `
    + `stroke="${ palette.text }" stroke-width="1.4"/></marker>`
    + `<marker id="us-cross" viewBox="0 0 10 10" refX="7" refY="5" `
    + `markerWidth="9" markerHeight="9" orient="auto-start-reverse">`
    + `<path d="M 2 2 L 8 8 M 8 2 L 2 8" fill="none" `
    + `stroke="${ palette.text }" stroke-width="1.6"/></marker>`
    + sheet.markers()
    + '</defs>');

  out.push(
    '<style>'
    + `.us-title{font-weight:600;font-size:${ FONT_SIZE + 2 }px;`
    + `fill:${ palette.text };}`
    + `.us-lifeline{stroke:${ palette.border };stroke-dasharray:4 4;}`
    + `.us-reference-bg{fill:${ palette.surface };stroke:${ palette.accent };`
    + 'stroke-width:1;}'
    + `.us-reference-glyph rect{fill:none;stroke:${ palette.accent };`
    + 'stroke-width:1.2;}'
    + `.us-activation{fill:${ palette.activationFill ?? palette.surface };`
    + `stroke:${ palette.activationBorder ?? palette.text };`
    + 'stroke-width:1;}'
    + `.us-activation-selected{stroke:${ palette.accent };stroke-width:2;}`
    + `.us-part-box{fill:${ palette.surface };stroke:${ palette.border };}`
    + `.us-part-text{font-weight:600;fill:${ palette.text };}`
    + `.us-actor-figure line,.us-actor-figure circle{`
    + `stroke:${ palette.text };stroke-width:1.3;}`
    + `.us-msg-line{stroke:${ palette.text };stroke-width:1.3;}`
    + `.us-dashed{stroke-dasharray:5 3;}`
    + `.us-msg-text{fill:${ palette.text };}`
    + `.us-number{fill:${ palette.accent };}`
    + `.us-number-text{fill:${ palette.surface };font-size:10px;}`
    + `.us-note{fill:${ palette.noteFill };stroke:${ palette.noteBorder };}`
    + `.us-note-text{fill:${ palette.text };}`
    + `.us-block{fill:none;stroke:${ palette.border };rx:4;}`
    + `.us-block-tag{fill:${ palette.accent };}`
    + `.us-block-tag-text{fill:${ palette.surface };font-size:11px;`
    + `font-weight:600;}`
    + `.us-block-label{fill:${ palette.muted };font-style:italic;}`
    + `.us-separator{stroke:${ palette.border };stroke-dasharray:4 4;}`
    + `.us-unknown-pill{fill:none;stroke:${ palette.muted };`
    + `stroke-dasharray:2 2;}`
    + `.us-unknown-text{fill:${ palette.muted };font-size:11px;}`
    // survol : ce que le clic sélectionnerait (sans épaissir)
    + `g.us-hover .us-msg-line,g.us-hover .us-part-box,g.us-hover .us-note,`
    + `g.us-hover .us-block{stroke:${ palette.accent };}`
    + `g.us-hover .us-msg-text,g.us-hover .us-part-text,`
    + `g.us-hover .us-note-text{fill:${ palette.accent };}`
    + `g.us-selected .us-msg-line{stroke:${ palette.accent };`
    + 'stroke-width:2;}'
    + `g.us-selected .us-msg-text,g.us-selected .us-part-text,`
    + `g.us-selected .us-note-text{fill:${ palette.accent };`
    + 'font-weight:600;}'
    + `g.us-selected .us-part-box,g.us-selected .us-note,`
    + `g.us-selected .us-block{stroke:${ palette.accent };`
    + 'stroke-width:1.8;}'
    + `.us-desc-dot{fill:${ palette.accent };stroke:${ palette.surface };`
    + 'stroke-width:1;}'
    + `g.us-selected .us-part-icon,g.us-hover .us-part-icon{`
    + `color:${ palette.accent } !important;}`
    + `g.us-selected .us-actor-figure line,`
    + `g.us-selected .us-actor-figure circle{`
    + `stroke:${ palette.accent };stroke-width:2;}`
    + sheet.css()
    + '</style>');

  if (options.frame !== undefined && options.frame.background !== null) {
    out.push(`<rect class="us-background" x="${ -shift }" y="${ -shift }" `
      + `width="${ frameW }" height="${ frameH }" `
      + `fill="${ esc(options.frame.background) }"/>`);
  }

  if (layout.title !== null) {
    out.push(
      `<text class="us-title" x="${ layout.title.x }" `
      + `y="${ layout.title.y }" text-anchor="middle">`
      + `${ esc(layout.title.text) }</text>`);
  }

  // lignes de vie (sous tout le reste)
  for (const column of layout.columns) {
    out.push(
      `<line class="us-lifeline" data-participant="${ esc(column.id) }" `
      + `x1="${ column.cx }" `
      + `y1="${ layout.lifelineTop }" x2="${ column.cx }" `
      + `y2="${ layout.lifelineBottom }"/>`);
  }

  // cadres de blocs (du plus englobant au plus imbriqué)
  for (const block of layout.blocks) {
    const parts: string[] = [];
    // « rect rgb(…) » : la couleur est un fond, pas un libellé
    const rectColor = block.type === 'rect'
      && /^(rgba?\(|#[0-9a-fA-F]{3,8}$)/.test(block.label)
      ? block.label
      : null;
    parts.push(
      `<rect class="us-block" x="${ block.x }" y="${ block.y }" `
      + `width="${ block.w }" height="${ block.h }" rx="4"`
      + (rectColor === null
        ? ''
        : ` style="fill:${ esc(rectColor) };fill-opacity:0.45"`)
      + '/>');
    if (rectColor !== null) {
      out.push(
        `<g ${ groupAttrs(block.id) }>${ parts.join('') }</g>`);
      continue;
    }
    const tagW = block.type.length * 7 + 14;
    parts.push(
      `<path class="us-block-tag" d="M ${ block.x } ${ block.y } `
      + `h ${ tagW } v 14 l -7 6 h ${ -(tagW - 7) } z"/>`
      + `<text class="us-block-tag-text" x="${ block.x + tagW / 2 - 2 }" `
      + `y="${ block.y + 13 }" text-anchor="middle">`
      + `${ esc(block.type) }</text>`);
    if (block.label !== '') {
      parts.push(
        `<text class="us-block-label" x="${ block.x + tagW + 10 }" `
        + `y="${ block.y + 13 }">[${ esc(block.label) }]</text>`);
    }
    parts.push(descDot(block.descriptionHint,
      block.x + block.w - 1, block.y + 1));
    for (const separator of block.separators) {
      parts.push(
        `<line class="us-separator" x1="${ block.x }" `
        + `y1="${ separator.y }" x2="${ block.x + block.w }" `
        + `y2="${ separator.y }"/>`
        + `<text class="us-block-label" x="${ block.x + 10 }" `
        + `y="${ separator.y + LINE_H - 4 }">`
        + `[${ esc(separator.label) }]</text>`);
    }
    out.push(
      `<g ${ groupAttrs(block.id) }>${ parts.join('') }</g>`);
  }

  // barres d'activation (sur les lignes de vie, sous notes et messages)
  layout.activations.forEach((bar, index) => {
    const selected = options.selectedActivation === index
      ? ' us-activation-selected' : '';
    out.push(`<rect class="us-activation${ selected }" `
      + `data-activation="${ index }" data-participant-bar="${ esc(bar.participant) }" `
      + `x="${ bar.x }" y="${ bar.y1 }" width="${ ACTIVATION_W }" `
      + `height="${ bar.y2 - bar.y1 }"/>`);
  });

  // notes
  for (const note of layout.notes) {
    out.push(
      `<g ${ groupAttrs(note.id) }>`
      + `<rect class="us-note" x="${ note.x }" y="${ note.y }" `
      + `width="${ note.w }" height="${ note.h }" rx="3"/>`
      + textLines(note.lines, note.x + note.w / 2,
        note.y + (note.h - note.lines.length * LINE_H) / 2,
        'middle', 'us-note-text')
      + descDot(note.descriptionHint, note.x + note.w - 1, note.y + 1)
      + '</g>');
  }

  // messages
  layout.messages.forEach((message, index) => {
    out.push(messageSvg(message, groupAttrs(message.id), messageUses[index]));
  });

  // lignes inconnues : repère discret + info-bulle
  for (const unknown of layout.unknowns) {
    const shortText = unknown.text.length > 28
      ? unknown.text.slice(0, 27) + '…'
      : unknown.text;
    out.push(
      `<g class="us-unknown"><title>${ esc(unknown.text) }</title>`
      + `<rect class="us-unknown-pill" x="${ unknown.x }" `
      + `y="${ unknown.y }" width="14" height="12" rx="6"/>`
      + `<text class="us-unknown-text" x="${ unknown.x + 20 }" `
      + `y="${ unknown.y + 10 }">${ esc(shortText) }</text></g>`);
  }

  // participants, en tête et en pied (par-dessus les lignes de vie)
  for (const column of layout.columns) {
    for (const baseY of [ layout.headerY, layout.footerY ]) {
      const parts: string[] = [];
      const icon = column.icon === undefined
        ? undefined : options.icons?.get(column.icon);
      // forme du type Mermaid 11, si l'hôte n'impose pas d'icône
      const shape = icon === undefined && column.shape !== undefined
        ? PARTICIPANT_SHAPES[column.shape] : undefined;
      const drawn = icon ?? shape;
      if (drawn !== undefined) {
        // icône de l'hôte (ou forme) à la place du bonhomme, couleur
        // du thème
        parts.push(`<svg class="us-part-icon${ shape === undefined ? '' : ' us-part-shape' }" `
          + (shape === undefined ? '' : `data-shape="${ column.shape }" `)
          + `x="${ column.cx - ICON_SIZE / 2 }" `
          + `y="${ baseY + 2 }" width="${ ICON_SIZE }" height="${ ICON_SIZE }" `
          + `viewBox="${ drawn.viewBox }" overflow="visible" `
          + `style="color:${ palette.text }">${ drawn.body }</svg>`);
      }
      if (column.type === 'actor') {
        if (icon === undefined) {
          parts.push(actorSvg(column.cx, baseY));
        }
        parts.push(textLines(column.lines, column.cx,
          baseY + actorExtra + 2, 'middle', 'us-part-text'));
      } else {
        parts.push(
          `<rect class="us-part-box" `
          + `x="${ column.cx - column.boxW / 2 }" `
          + `y="${ baseY + actorExtra }" width="${ column.boxW }" `
          + `height="${ column.boxH }" rx="4"/>`);
        if (baseY === layout.headerY) {
          parts.push(descDot(column.descriptionHint,
            column.cx + column.boxW / 2 - 1, baseY + actorExtra + 1));
          if (column.referenceHint !== undefined) {
            parts.push(referenceMark(column.referenceHint,
              column.cx - column.boxW / 2 + 1, baseY + actorExtra + 1));
          }
        }
        parts.push(textLines(column.lines, column.cx,
          baseY + actorExtra
            + (column.boxH - column.lines.length * LINE_H) / 2,
          'middle', 'us-part-text'));
      }
      out.push(
        `<g ${ groupAttrs(column.id) }>${ parts.join('') }</g>`);
    }
  }

  out.push('</svg>');
  return out.join('');
}
