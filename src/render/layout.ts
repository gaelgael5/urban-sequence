/**
 * Mise en page du diagramme de séquence : des colonnes (une par
 * participant), des flèches horizontales, des cadres. Produit des
 * formes positionnées, dessinées par svg.ts.
 *
 * Largeurs : chaque paire de colonnes reçoit des contraintes (les
 * libellés des messages qui les relient, les cadres de blocs, les
 * notes) appliquées de la plus courte portée à la plus longue — pas
 * de chevauchement de textes, les libellés longs passent à la ligne.
 */

import type { Message } from '../contract/types.ts';
import type {
  RenderModel,
  ActivationEnd,
  ParticipantShape,
  RenderRow,
  RenderRowBlock
} from '../model/document.ts';
import {
  maxLineWidth,
  wrapText,
  type Measure
} from './measure.ts';

export const FONT_SIZE = 13;
export const LINE_H = 17;
/** Marge propre de la mise en page, autour du dessin (export : la
 * marge demandée s'y substitue). */
export const MARGIN = 16;
const BOX_PAD_X = 12;
const MSG_MAX_W = 280;
const NOTE_MAX_W = 220;
const PART_MAX_W = 160;
const ROW_GAP = 14;
export const SELF_LOOP_W = 30;
export const SELF_LOOP_H = 18;
const BLOCK_INSET = 8;
export const TAG_H = 18;
const NUMBER_R = 9;

export interface ColumnLayout {
  id: string;
  descriptionHint?: string;
  /** Texte du marqueur de référence (annexe : reference). */
  referenceHint?: string;
  type: 'participant' | 'actor';
  /** Nom de l'icône de l'hôte dessinée au-dessus (annexe : icon). */
  icon?: string;
  /** Forme du type Mermaid 11 (`@{ "type" : … }`), dessinée au-dessus
   * de la boîte ; une icône de l'hôte passe devant. */
  shape?: ParticipantShape;
  lines: string[];
  cx: number;
  boxW: number;
  boxH: number;
}

export interface MessageShape {
  kind: 'message';
  id: string;
  descriptionHint?: string;
  /** Texte du marqueur de référence (annexe : reference). */
  referenceHint?: string;
  /** Type de l'objet lié (reference.type d'une référence valide) : la
   * clé de son style imposé par l'hôte (setReferenceStyles). */
  referenceType?: string;
  lines: string[];
  number: number | null;
  fromX: number;
  toX: number;
  y: number;
  labelX: number;
  labelTop: number;
  arrow: Message['arrow'];
  self: boolean;
}

export interface NoteShape {
  kind: 'note';
  id: string;
  descriptionHint?: string;
  lines: string[];
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BlockShape {
  kind: 'block';
  id: string;
  descriptionHint?: string;
  type: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  separators: Array<{ y: number; label: string }>;
}

export interface UnknownShape {
  kind: 'unknown';
  text: string;
  x: number;
  y: number;
}

/** Barre d'activation sur la ligne de vie d'un participant. */
export interface ActivationShape {
  participant: string;
  /** Bord gauche de la barre (largeur ACTIVATION_W). */
  x: number;
  y1: number;
  y2: number;
  /** Rang d'imbrication sur ce participant (0 = la plus extérieure). */
  depth: number;
  start: ActivationEnd;
  /** null : jamais fermée (prolongée jusqu'en bas). */
  end: ActivationEnd | null;
}

/** Largeur (px) d'une barre d'activation. */
export const ACTIVATION_W = 10;

export interface Layout {
  width: number;
  height: number;
  title: { text: string; x: number; y: number } | null;
  columns: ColumnLayout[];
  headerY: number;
  lifelineTop: number;
  lifelineBottom: number;
  footerY: number;
  blocks: BlockShape[];
  messages: MessageShape[];
  notes: NoteShape[];
  unknowns: UnknownShape[];
  activations: ActivationShape[];
  /** Lignes `deactivate` sans activation ouverte (avertissement). */
  unmatchedDeactivations: Array<{ participant: string }>;
}

interface Fonts {
  normal: string;
  bold: string;
}

/** Texte du marqueur de référence (clé d'annexe `reference`) : son
 * nom, sinon sa clé, suivi du type s'il est donné ; rien si la
 * référence est absente ou mal formée (clé vide). */
function referenceOf(item: { extend: Record<string, unknown> }):
  string | undefined {
  const reference = item.extend['reference'] as
    { cle?: unknown; type?: unknown; nom?: unknown } | null | undefined;
  if (reference === null || typeof reference !== 'object'
    || typeof reference.cle !== 'string' || reference.cle.trim() === '') {
    return undefined;
  }
  const name = typeof reference.nom === 'string' && reference.nom.trim() !== ''
    ? reference.nom.trim() : reference.cle.trim();
  return typeof reference.type === 'string' && reference.type.trim() !== ''
    ? `${ name } (${ reference.type.trim() })` : name;
}

/** Type de l'objet lié par une référence valide (cle texte non vide,
 * comme le marqueur), tel qu'écrit : clé du style de l'hôte. */
function referenceTypeOf(item: { extend: Record<string, unknown> }):
  string | undefined {
  const reference = item.extend['reference'] as
    { cle?: unknown; type?: unknown } | null | undefined;
  return reference !== null && typeof reference === 'object'
    && typeof reference.cle === 'string' && reference.cle.trim() !== ''
    && typeof reference.type === 'string'
    ? reference.type : undefined;
}

/** Début de la description d'un item (annexe), en texte brut, pour
 * le repère au survol. */
function hintOf(item: { extend: Record<string, unknown> }):
string | undefined {
  const description = item.extend['description'];
  if (typeof description !== 'string' || description.trim() === '') {
    return undefined;
  }
  const plain = description
    .replace(/[#*_`>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 90 ? plain.slice(0, 89) + '…' : plain;
}

/** Écart minimal par défaut (px) entre deux boîtes de participants
 * voisines (contrat : participantGap). */
export const DEFAULT_PARTICIPANT_GAP = 42;

export interface LayoutOptions {
  /** Écart minimal entre deux boîtes voisines (bord à bord), px. */
  participantGap?: number;
  /** Noms des icônes disponibles (catalogue de l'hôte) : un
   * participant dont l'annexe cite l'une d'elles la reçoit. */
  iconNames?: ReadonlySet<string>;
}

export function layoutDiagram(
  model: RenderModel,
  fontFamily: string,
  measure: Measure,
  options: LayoutOptions = {}
): Layout | null {
  const columnGap = options.participantGap ?? DEFAULT_PARTICIPANT_GAP;
  if (model.participants.length === 0) {
    return null;
  }
  const fonts: Fonts = {
    normal: `${ FONT_SIZE }px ${ fontFamily }`,
    bold: `600 ${ FONT_SIZE }px ${ fontFamily }`
  };

  // ----- colonnes : boîtes des participants ------------------------
  const columns: ColumnLayout[] = model.participants.map((participant) => {
    const lines = wrapText(
      participant.label, fonts.bold, PART_MAX_W, measure);
    const boxW = Math.max(
      participant.type === 'actor' ? 48 : 68,
      maxLineWidth(lines, fonts.bold, measure) + 2 * BOX_PAD_X);
    const icon = participant.extend?.icon;
    const shape = model.shapes?.get(participant.id);
    return {
      id: participant.id,
      descriptionHint: hintOf(participant),
      referenceHint: referenceOf(participant),
      type: participant.type,
      ...(typeof icon === 'string' && options.iconNames?.has(icon)
        ? { icon } : {}),
      ...(shape === undefined ? {} : { shape }),
      lines,
      cx: 0,
      boxW,
      boxH: 0
    };
  });
  const boxH = Math.max(
    ...columns.map((column) => column.lines.length)) * LINE_H + 12;
  const actorExtra = columns.some((column) => column.type === 'actor'
    || column.icon !== undefined || column.shape !== undefined)
    ? 30
    : 0;
  for (const column of columns) {
    column.boxH = boxH;
  }
  const index = new Map(columns.map((column, i) => [ column.id, i ]));
  const count = columns.length;

  // ----- contraintes horizontales -----------------------------------
  const spanNeeds: Array<{ a: number; b: number; need: number }> = [];
  const extraRight = new Array<number>(count).fill(0);
  const extraLeft = new Array<number>(count).fill(0);

  const msgLines = new Map<string, string[]>();
  const noteLines = new Map<string, string[]>();
  const blockRange = new Map<string, [ number, number ]>();
  const blockDepth = new Map<string, number>();
  let maxDepth = 0;

  const rangeOf = (row: RenderRowBlock): [ number, number ] => {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    const visit = (rows: RenderRow[]) => {
      for (const child of rows) {
        if (child.kind === 'message') {
          min = Math.min(min,
            index.get(child.item.from) ?? 0,
            index.get(child.item.to) ?? 0);
          max = Math.max(max,
            index.get(child.item.from) ?? 0,
            index.get(child.item.to) ?? 0);
        } else if (child.kind === 'note') {
          for (const participant of child.item.participants) {
            min = Math.min(min, index.get(participant) ?? 0);
            max = Math.max(max, index.get(participant) ?? 0);
          }
        } else if (child.kind === 'block') {
          for (const branch of child.branches) {
            visit(branch.rows);
          }
        }
      }
    };
    for (const branch of row.branches) {
      visit(branch.rows);
    }
    if (!Number.isFinite(min)) {
      return [ 0, count - 1 ];
    }
    return [ min, max ];
  };

  const collect = (rows: RenderRow[], depth: number) => {
    maxDepth = Math.max(maxDepth, depth);
    for (const row of rows) {
      if (row.kind === 'message') {
        const lines = wrapText(row.item.label, fonts.normal,
          MSG_MAX_W, measure);
        msgLines.set(row.item.id, lines);
        const labelW = maxLineWidth(lines, fonts.normal, measure);
        const numberW = row.item.number === null ? 0 : 2 * NUMBER_R + 4;
        const a = index.get(row.item.from) ?? 0;
        const b = index.get(row.item.to) ?? 0;
        if (a === b) {
          extraRight[a] = Math.max(extraRight[a],
            SELF_LOOP_W + labelW + numberW + 16);
        } else {
          spanNeeds.push({
            a: Math.min(a, b),
            b: Math.max(a, b),
            need: labelW + numberW + 28
          });
        }
      } else if (row.kind === 'note') {
        const lines = wrapText(row.item.text, fonts.normal,
          NOTE_MAX_W, measure);
        noteLines.set(row.item.id, lines);
        const w = maxLineWidth(lines, fonts.normal, measure) + 20;
        const refs = row.item.participants
          .map((participant) => index.get(participant) ?? 0);
        const min = Math.min(...refs);
        const max = Math.max(...refs);
        if (row.item.position === 'left') {
          extraLeft[min] = Math.max(extraLeft[min], w + 14);
        } else if (row.item.position === 'right') {
          extraRight[max] = Math.max(extraRight[max], w + 14);
        } else if (min === max) {
          extraLeft[min] = Math.max(extraLeft[min], w / 2 + 6);
          extraRight[max] = Math.max(extraRight[max], w / 2 + 6);
        } else {
          spanNeeds.push({ a: min, b: max, need: w - 24 });
        }
      } else if (row.kind === 'block') {
        const range = rangeOf(row);
        blockRange.set(row.item.id, range);
        blockDepth.set(row.item.id, depth);
        const header = measure(row.item.type, fonts.bold)
          + measure(row.branches[0].label, fonts.normal) + 44;
        if (range[0] === range[1]) {
          extraRight[range[0]] = Math.max(
            extraRight[range[0]], header - 20);
        } else {
          spanNeeds.push({ a: range[0], b: range[1], need: header });
        }
        for (const branch of row.branches) {
          collect(branch.rows, depth + 1);
        }
      }
    }
  };
  collect(model.rows, 0);

  // ----- positions des colonnes -------------------------------------
  const sidePad = MARGIN + maxDepth * BLOCK_INSET + 10;
  const halfL = columns.map(
    (column, i) => column.boxW / 2 + Math.max(0, extraLeft[i]));
  const halfR = columns.map(
    (column, i) => column.boxW / 2 + Math.max(0, extraRight[i]));
  const xs: number[] = [];
  for (let i = 0; i < count; i++) {
    xs.push(i === 0
      ? sidePad + halfL[0]
      : xs[i - 1] + halfR[i - 1] + columnGap + halfL[i]);
  }
  spanNeeds.sort((left, right) => (left.b - left.a) - (right.b - right.a));
  for (const { a, b, need } of spanNeeds) {
    const deficit = need - (xs[b] - xs[a]);
    if (deficit > 0) {
      for (let j = b; j < count; j++) {
        xs[j] += deficit;
      }
    }
  }
  for (let i = 0; i < count; i++) {
    columns[i].cx = xs[i];
  }

  // ----- passe verticale --------------------------------------------
  const title = model.title === null
    ? null
    : { text: model.title, x: 0, y: MARGIN + FONT_SIZE };
  const headerY = MARGIN + (title === null ? 0 : 30);
  const lifelineTop = headerY + boxH + actorExtra;

  const blocks: BlockShape[] = [];
  const messages: MessageShape[] = [];
  const notes: NoteShape[] = [];
  const unknowns: UnknownShape[] = [];
  let maxX = xs[count - 1] + halfR[count - 1];

  let y = lifelineTop + 18;

  // barres d'activation : piles ouvertes par participant, à la hauteur
  // du dernier message (les lignes activate / deactivate ne prennent
  // pas de place, comme dans Mermaid)
  const activations: ActivationShape[] = [];
  const unmatchedDeactivations: Array<{ participant: string }> = [];
  const open = new Map<string, Array<{ y1: number; start: ActivationEnd }>>();
  let lastY = lifelineTop + 8;
  const activate = (participant: string, start: ActivationEnd) => {
    const stack = open.get(participant) ?? [];
    stack.push({ y1: lastY, start });
    open.set(participant, stack);
  };
  const close = (participant: string, end: ActivationEnd | null,
    y2: number): boolean => {
    const stack = open.get(participant);
    const top = stack?.pop();
    if (top === undefined || stack === undefined) {
      return false;
    }
    const depth = stack.length;
    activations.push({
      participant,
      x: xs[index.get(participant) ?? 0] - ACTIVATION_W / 2 + depth * 5,
      y1: top.y1,
      y2: Math.max(y2, top.y1 + 8),
      depth,
      start: top.start,
      end
    });
    return true;
  };

  /** Après un message : sa hauteur devient celle des activations ;
   * `-` ferme la barre de l'émetteur, `+` ouvre celle de la cible. */
  const onMessage = (row: { item: Message; activation: string },
    arrowY: number) => {
    lastY = arrowY;
    if (row.activation.includes('-')) {
      close(row.item.from,
        { kind: 'message', id: row.item.id, sign: '-' }, arrowY);
    }
    if (row.activation.includes('+')) {
      activate(row.item.to, { kind: 'message', id: row.item.id, sign: '+' });
    }
  };

  const layoutRows = (rows: RenderRow[], depth: number) => {
    for (const row of rows) {
      if (row.kind === 'message') {
        const lines = msgLines.get(row.item.id) ?? [ row.item.label ];
        const a = index.get(row.item.from) ?? 0;
        const b = index.get(row.item.to) ?? 0;
        const self = a === b;
        const labelTop = y;
        const arrowY = y + lines.length * LINE_H + 5;
        if (self) {
          messages.push({
            kind: 'message',
            id: row.item.id,
            descriptionHint: hintOf(row.item),
            referenceHint: referenceOf(row.item),
            referenceType: referenceTypeOf(row.item),
            lines,
            number: row.item.number,
            fromX: xs[a],
            toX: xs[a],
            y: arrowY,
            labelX: xs[a] + SELF_LOOP_W + 14
              + (row.item.number === null ? 0 : 2 * NUMBER_R),
            labelTop,
            arrow: row.item.arrow,
            self: true
          });
          y = arrowY + SELF_LOOP_H + ROW_GAP;
          onMessage(row, arrowY);
        } else {
          messages.push({
            kind: 'message',
            id: row.item.id,
            descriptionHint: hintOf(row.item),
            referenceHint: referenceOf(row.item),
            referenceType: referenceTypeOf(row.item),
            lines,
            number: row.item.number,
            fromX: xs[a],
            toX: xs[b],
            y: arrowY,
            labelX: (xs[a] + xs[b]) / 2,
            labelTop,
            arrow: row.item.arrow,
            self: false
          });
          y = arrowY + ROW_GAP;
          onMessage(row, arrowY);
        }
      } else if (row.kind === 'note') {
        const lines = noteLines.get(row.item.id) ?? [ row.item.text ];
        const w = Math.max(
          maxLineWidth(lines, fonts.normal, measure) + 20, 40);
        const h = lines.length * LINE_H + 10;
        const refs = row.item.participants
          .map((participant) => index.get(participant) ?? 0);
        const min = Math.min(...refs);
        const max = Math.max(...refs);
        let x: number;
        let width = w;
        if (row.item.position === 'left') {
          x = xs[min] - 12 - w;
        } else if (row.item.position === 'right') {
          x = xs[max] + 12;
        } else {
          width = Math.max(w, xs[max] - xs[min] + 44);
          x = (xs[min] + xs[max]) / 2 - width / 2;
        }
        notes.push({
          kind: 'note',
          id: row.item.id,
          descriptionHint: hintOf(row.item),
          lines,
          x,
          y,
          w: width,
          h
        });
        maxX = Math.max(maxX, x + width);
        y += h + ROW_GAP;
      } else if (row.kind === 'block') {
        const range = blockRange.get(row.item.id) ?? [ 0, count - 1 ];
        const inset = (maxDepth - depth) * BLOCK_INSET + 10;
        const x1 = xs[range[0]] - columns[range[0]].boxW / 2 - inset;
        let x2 = xs[range[1]] + columns[range[1]].boxW / 2 + inset;
        const header = measure(row.item.type, fonts.bold)
          + measure(row.branches[0].label, fonts.normal) + 40;
        x2 = Math.max(x2, x1 + header);
        maxX = Math.max(maxX, x2);
        const top = y;
        y += TAG_H + 8;
        const separators: Array<{ y: number; label: string }> = [];
        row.branches.forEach((branch, i) => {
          if (i > 0) {
            const label = branch.label === ''
              ? branch.keyword
              : `${ branch.keyword } ${ branch.label }`;
            separators.push({ y, label });
            y += LINE_H + 6;
          }
          layoutRows(branch.rows, depth + 1);
        });
        y += 4;
        blocks.push({
          kind: 'block',
          id: row.item.id,
          descriptionHint: hintOf(row.item),
          type: row.item.type,
          label: row.branches[0].label,
          x: x1,
          y: top,
          w: x2 - x1,
          h: y - top,
          separators
        });
        y += ROW_GAP;
      } else if (row.kind === 'activation') {
        if (row.action === 'activate') {
          activate(row.participant, { kind: 'line', ref: row.ref });
        } else if (!close(row.participant, { kind: 'line', ref: row.ref },
          lastY)) {
          unmatchedDeactivations.push({ participant: row.participant });
        }
      } else {
        unknowns.push({ kind: 'unknown', text: row.text, x: 6, y });
        y += 16;
      }
    }
  };
  layoutRows(model.rows, 0);

  const lifelineBottom = Math.max(y + 4, lifelineTop + 30);
  for (const [ participant, stack ] of open) {
    while (stack.length > 0) {
      close(participant, null, lifelineBottom);
    }
  }
  const footerY = lifelineBottom;
  const height = footerY + boxH + actorExtra + MARGIN;
  const width = Math.max(maxX + sidePad, 220);
  if (title !== null) {
    title.x = width / 2;
  }

  // les blocs extérieurs se peignent d'abord (dessous)
  blocks.sort((left, right) =>
    (blockDepth.get(left.id) ?? 0) - (blockDepth.get(right.id) ?? 0));

  return {
    width,
    height,
    title,
    columns,
    headerY,
    lifelineTop,
    lifelineBottom,
    footerY,
    blocks,
    messages,
    notes,
    unknowns,
    activations,
    unmatchedDeactivations
  };
}
