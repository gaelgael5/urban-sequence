/**
 * Export selon le standard urban-* (version 1 — contrat :
 * import_export.standard) : une requête (format, genre, version,
 * options) validée contre les capacités annoncées, puis produite à
 * partir du modèle — jamais du dessin affiché. Aucun effet de bord :
 * le document n'est que lu.
 *
 * Partagé par l'élément (exportDiagram) et la fonction pure
 * exportDocument(input, request, options).
 */

import type {
  ExportFormat,
  ExportOptionValue,
  ExportRequest,
  ExportResult,
  ExportWarning
} from '../contract/exportTypes.ts';
import type { MessageStyle, SequenceExtend } from '../contract/types.ts';
import { ExportError, UrbanSequenceError } from '../errors.ts';
import {
  MERMAID_PARTICIPANT_TYPES,
  SequenceDocument,
  type RenderModel,
  type RenderRow
} from '../model/document.ts';
import { excerpt } from '../model/excerpt.ts';
import { normalizeExtend } from '../model/extend.ts';
import { parseSequence } from '../model/parse.ts';
import { prepareIcons, type PreparedIcon } from '../render/icons.ts';
import { DEFAULTS, type Palette } from '../render/palette.ts';
import {
  plantUmlOfModel,
  type PlantUmlReport
} from '../convert/toPlantUml.ts';
import { pureMessageStyles, svgDrawing } from '../convert/toSvg.ts';
import type { MessageStyles } from '../render/messageStyles.ts';
import { EXPORT_FORMATS } from './capabilities.ts';
import { fontFallback, rasterize } from './raster.ts';

/** Ce que l'export lit : le document, ou pourquoi il n'y en a pas. */
export type ExportSource =
  | { kind: 'document'; doc: SequenceDocument }
  | { kind: 'none' }
  | { kind: 'invalid'; error: UrbanSequenceError };

/** Contexte de l'élément (ou des options de la fonction pure). */
export interface ExportContext {
  /** Palette du thème « current ». */
  palette: Palette;
  participantGap?: number;
  icons: ReadonlyMap<string, PreparedIcon>;
  /** Styles des messages par type d'objet lié (setReferenceStyles). */
  messageStyles?: MessageStyles;
}

type Options = Record<string, ExportOptionValue>;

const ids = (list: ReadonlyArray<{ id: string }>) =>
  list.map((entry) => entry.id);

/** Valide la requête contre les capacités : valeur inconnue refusée,
 * jamais remplacée par le défaut. */
function resolveRequest(request: unknown): {
  format: ExportFormat; genre: string; version: string; options: Options;
} {
  const ask = (typeof request === 'object' && request !== null
    ? request : {}) as Partial<Record<keyof ExportRequest, unknown>>;
  const format = EXPORT_FORMATS.find((entry) => entry.id === ask.format);
  if (format === undefined) {
    throw new ExportError('EXPORT_FORMAT_UNKNOWN',
      `format d'export inconnu : « ${ String(ask.format) } »`,
      { requested: String(ask.format), accepted: ids(EXPORT_FORMATS) });
  }
  const pick = (value: unknown, list: Array<{ id: string }>,
    code: 'EXPORT_GENRE_UNKNOWN' | 'EXPORT_VERSION_UNKNOWN',
    what: string): string => {
    if (value === undefined) {
      return list[0].id;
    }
    if (typeof value !== 'string' || !ids(list).includes(value)) {
      throw new ExportError(code,
        `${ what } inconnu(e) pour ${ format.id } : « ${ String(value) } »`,
        { requested: String(value), accepted: ids(list) });
    }
    return value;
  };
  const genre = pick(ask.genre, format.genres, 'EXPORT_GENRE_UNKNOWN',
    'genre');
  const version = pick(ask.version, format.versions,
    'EXPORT_VERSION_UNKNOWN', 'version');

  const given = ask.options ?? {};
  if (typeof given !== 'object' || given === null || Array.isArray(given)) {
    throw new ExportError('EXPORT_OPTION_INVALID',
      'options : un objet { option: valeur } est attendu',
      { requested: String(given), accepted: ids(format.options) });
  }
  const options: Options = {};
  for (const spec of format.options) {
    options[spec.id] = spec.default;
  }
  for (const [ key, value ] of Object.entries(given)) {
    const spec = format.options.find((entry) => entry.id === key);
    const invalid = (why: string, accepted?: string[]) =>
      new ExportError('EXPORT_OPTION_INVALID',
        `option « ${ key } » de ${ format.id } : ${ why }`,
        { requested: key, accepted: accepted ?? ids(format.options) });
    if (spec === undefined) {
      throw invalid('inconnue');
    }
    if (spec.type === 'boolean' && typeof value !== 'boolean') {
      throw invalid('booléen attendu');
    }
    if (spec.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw invalid('nombre attendu');
      }
      if ((spec.min !== undefined && value < spec.min)
        || (spec.max !== undefined && value > spec.max)) {
        throw invalid(`hors bornes (${ spec.min } à ${ spec.max })`);
      }
    }
    if (spec.type === 'enum'
      && (typeof value !== 'string' || !ids(spec.values ?? []).includes(value))) {
      throw invalid(`valeur « ${ String(value) } » inconnue`,
        ids(spec.values ?? []));
    }
    if (spec.type === 'string' && typeof value !== 'string') {
      throw invalid('texte attendu');
    }
    if (key === 'background' && !isColor(value as string)) {
      throw invalid(`couleur CSS attendue, reçu « ${ String(value) } »`);
    }
    options[key] = value as ExportOptionValue;
  }
  return { format, genre, version, options };
}

function isColor(value: string): boolean {
  if (value.trim().toLowerCase() === 'transparent') {
    return true;
  }
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports('color', value)
    : /^#[0-9a-f]{3,8}$/i.test(value);
}

/** Nom de fichier : slug du titre (ou « sequence »), [a-z0-9-]. */
export function exportFilename(title: string | null, extension: string)
  : string {
  const slug = (title ?? '').normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return `${ slug === '' ? 'sequence' : slug }.${ extension }`;
}

/** Comptes par catégorie du modèle (seules les catégories non nulles). */
function countModel(model: RenderModel): Record<string, number> {
  const counts: Record<string, number> = {};
  const add = (key: string, n = 1) => {
    if (n > 0) {
      counts[key] = (counts[key] ?? 0) + n;
    }
  };
  add('participant', model.participants.length);
  const walk = (rows: RenderRow[]) => {
    for (const row of rows) {
      if (row.kind === 'message') {
        add('message');
        if (row.activation.includes('+')) {
          add('activation');
        }
      } else if (row.kind === 'note') {
        add('note');
      } else if (row.kind === 'block') {
        add('block');
        for (const branch of row.branches) {
          walk(branch.rows);
        }
      } else if (row.kind === 'activation') {
        if (row.action === 'activate') {
          add('activation');
        }
      } else {
        add('line');
      }
    }
  };
  walk(model.rows);
  return counts;
}

/** Participants dont l'icône est dessinée (présente au catalogue). */
function drawnIcons(model: RenderModel,
  icons: ReadonlyMap<string, PreparedIcon>): Array<{ id: string; icon: string }> {
  const out: Array<{ id: string; icon: string }> = [];
  for (const participant of model.participants) {
    const icon = participant.extend?.icon;
    if (typeof icon === 'string' && icons.has(icon)) {
      out.push({ id: participant.id, icon });
    }
  }
  return out;
}

function move(counts: Record<string, number>, from: string, to: string,
  n: number, target: Record<string, number>): void {
  if (n <= 0) {
    return;
  }
  counts[from] -= n;
  if (counts[from] <= 0) {
    delete counts[from];
  }
  target[to] = (target[to] ?? 0) + n;
}

/** Produit l'export d'une source selon une requête (promesse rejetée
 * avec une ExportError, jamais levée). */
export async function runExport(source: ExportSource, request: unknown,
  context: ExportContext): Promise<ExportResult> {
  const { format, genre, version, options } = resolveRequest(request);
  if (source.kind === 'none') {
    throw new ExportError('EXPORT_NO_DOCUMENT', 'aucun document chargé');
  }
  if (source.kind === 'invalid') {
    throw new ExportError('EXPORT_FAILED',
      `le diagramme chargé est illisible : ${ source.error.message }`,
      undefined, { cause: source.error });
  }
  const doc = source.doc;
  const model = doc.getRenderModel();
  const exported = countModel(model);
  const skipped: Record<string, number> = {};
  const warnings: ExportWarning[] = [];
  const contract = doc.getModel();
  if (Object.keys(exported).length === 0) {
    warnings.push({ code: 'EXPORT_EMPTY',
      message: 'le diagramme est vide : fichier valide sans contenu' });
  }
  const icons = drawnIcons(model, context.icons);
  let content: string | Uint8Array;

  try {
    if (format.id === 'svg' || format.id === 'png') {
      const colors = options.theme === 'current'
        ? context.palette
        : { ...DEFAULTS, fontFamily: context.palette.fontFamily };
      const background = String(options.background).trim();
      const frame = {
        margin: Number(options.margin),
        background: background.toLowerCase() === 'transparent'
          ? null : background
      };
      if (icons.length > 0) {
        exported.icon = icons.length;
      }
      if (format.id === 'svg') {
        content = '<?xml version="1.0" encoding="UTF-8"?>\n'
          + svgDrawing(model, colors, context.participantGap,
            context.icons, frame, context.messageStyles).svg;
      } else {
        const scale = Number(options.scale);
        const drawing = svgDrawing(model, colors, context.participantGap,
          context.icons, { ...frame, scale }, context.messageStyles);
        content = await rasterize(drawing.svg, drawing.width * scale,
          drawing.height * scale);
        const fallback = fontFallback(colors.fontFamily);
        if (fallback !== null) {
          warnings.push({ code: 'EXPORT_FONT_FALLBACK',
            message: `police « ${ fallback } » de la page, indisponible `
              + 'dans l\'image : rendu avec la police de repli' });
        }
      }
    } else if (format.id === 'mermaid') {
      const v10 = version === '10';
      // types Mermaid 11 d'après l'icône : sans objet en version 10
      const types = new Map<string, string>();
      if (options.withTypes === true && !v10) {
        for (const participant of contract.participants) {
          const icon = String(participant.extend?.icon ?? '').toLowerCase();
          if (MERMAID_PARTICIPANT_TYPES.has(icon)) {
            types.set(participant.id, icon);
          }
        }
      }
      const report = doc.exportMermaidReport(options.withIds === true,
        { types, stripConfig: v10 });
      content = report.text;
      for (const id of report.removedConfigs) {
        warnings.push({ code: 'EXPORT_PARTICIPANT_CONFIG_REMOVED',
          message: `configuration Mermaid 11 de « ${ excerpt(id) } » `
            + 'retirée (inconnue de Mermaid 10) : boîte ordinaire', itemId: id });
      }
      if (report.removedConfigs.length > 0) {
        skipped.participantConfig = report.removedConfigs.length;
      }
      let iconsKept = 0;
      for (const { id, icon } of icons) {
        if (types.has(id)) {
          iconsKept++;
        } else {
          warnings.push({ code: 'EXPORT_ICON_SKIPPED',
            message: `icône « ${ excerpt(icon) } » de « ${ excerpt(id) } » : `
              + `pas d'équivalent en Mermaid ${ version }`, itemId: id });
        }
      }
      if (iconsKept > 0) {
        exported.icon = iconsKept;
      }
      if (icons.length - iconsKept > 0) {
        skipped.icon = icons.length - iconsKept;
      }
    } else {
      const report: PlantUmlReport = {
        approximatedArrows: [], approximatedBlocks: [], skippedLines: []
      };
      content = plantUmlOfModel(model,
        { withIds: options.withIds === true, report });
      for (const id of report.approximatedArrows) {
        warnings.push({ code: 'EXPORT_ARROW_APPROXIMATED',
          message: 'flèche sans pointe : PlantUML n\'en a pas, écrite '
            + 'avec pointe', itemId: id });
      }
      for (const id of report.approximatedBlocks) {
        warnings.push({ code: 'EXPORT_BLOCK_APPROXIMATED',
          message: 'zone rect écrite en group : la couleur est perdue',
          itemId: id });
      }
      for (const text of report.skippedLines) {
        warnings.push({ code: 'EXPORT_LINE_SKIPPED',
          message: 'ligne non convertie, gardée en commentaire : '
            + `« ${ excerpt(text) } »` });
      }
      move(exported, 'line', 'line', report.skippedLines.length, skipped);
      for (const { id, icon } of icons) {
        warnings.push({ code: 'EXPORT_ICON_SKIPPED',
          message: `icône « ${ excerpt(icon) } » de « ${ excerpt(id) } » : `
            + "pas d'équivalent en PlantUML (gardée en commentaire)",
          itemId: id });
      }
      if (icons.length > 0) {
        skipped.icon = icons.length;
      }
    }
  } catch (error) {
    if (error instanceof ExportError) {
      throw error;
    }
    throw new ExportError('EXPORT_FAILED',
      `échec de l'export ${ format.id } : ${ String(error) }`,
      undefined, { cause: error });
  }

  return {
    format: format.id,
    genre,
    version,
    mediaType: format.mediaType,
    filename: exportFilename(model.title, format.extension),
    content,
    counts: { exported, skipped },
    warnings
  };
}

/** Options de la fonction pure exportDocument (mêmes rôles que les
 * propriétés de l'élément). */
export interface ExportDocumentOptions {
  /** Couleurs et police du thème « current » (défaut : l'apparence
   * par défaut du composant). */
  palette?: Partial<Palette>;
  /** Écart minimal entre participants (contrat : participantGap). */
  participantGap?: number;
  /** Catalogue d'icônes de l'hôte (contrat : icons). */
  icons?: Record<string, string>;
  /** Styles des messages par type d'objet lié (contrat :
   * setReferenceStyles), depuis 2.1.0. */
  referenceStyles?: Record<string, MessageStyle>;
}

/**
 * Export standard sans élément dans la page (contrat :
 * import_export.fonctions_pures) : mêmes requête, résultat et erreurs
 * que exportDiagram. Un Mermaid illisible rejette avec EXPORT_FAILED
 * (cause : l'UrbanSequenceError PARSE_ERROR / NOT_SEQUENCE).
 */
export function exportDocument(
  input: { mermaid: string; extend?: SequenceExtend | string | null },
  request: ExportRequest,
  options: ExportDocumentOptions = {}
): Promise<ExportResult> {
  const context: ExportContext = {
    palette: { ...DEFAULTS, ...options.palette },
    participantGap: options.participantGap,
    icons: prepareIcons(options.icons),
    ...(options.referenceStyles === undefined ? {} : {
      messageStyles: pureMessageStyles(options.referenceStyles)
    })
  };
  let source: ExportSource;
  if (typeof input?.mermaid !== 'string') {
    source = { kind: 'none' };
  } else {
    const parsed = parseSequence(input.mermaid);
    source = parsed.ok
      ? {
        kind: 'document',
        doc: new SequenceDocument(parsed, normalizeExtend(input.extend))
      }
      : {
        kind: 'invalid',
        error: new UrbanSequenceError(parsed.error.code,
          parsed.error.message, { line: parsed.error.line })
      };
  }
  return runExport(source, request, context);
}
