/**
 * Conversion Mermaid → PlantUML (diagramme de séquence), hors ligne
 * (contrat : exportPlantUml, fonction pure toPlantUml). Aller-retour
 * non garanti sans perte (import_export.export_plantuml) : les
 * identifiants sont écrits en commentaires `' @id`, et rien n'est
 * perdu sans trace — une ligne Mermaid non convertie devient un
 * commentaire `' [non converti] …`.
 *
 * Correspondances, symétriques de l'import (fromPlantUml) — tableau
 * au README :
 * - participants : tous déclarés, dans l'ordre du diagramme
 *   (`participant "Libellé" as A`, `actor` gardé ; un type Mermaid 11
 *   `@{ "type" : "database" }` redonne `database`, etc.) ;
 * - flèches : `->>` → `->`, `-->>` → `-->`, `-)` → `->>`, `--)` →
 *   `-->>`, `-x` → `->x`, `--x` → `-->x` ; sans pointe (`->`, `-->`)
 *   → avec pointe (`->`, `-->`), PlantUML n'en a pas d'autre ;
 * - blocs : `alt/else`, `opt`, `loop`, `break`, `critical` gardés ;
 *   `par/and` → `par/else` ; `critical/option` → `critical/else` ;
 *   `rect` → `group` ;
 * - notes : `note left of` / `right of` / `over A, B` ; une note
 *   `over` dont le texte est `== Titre ==` (séparateur importé)
 *   redonne le séparateur `== Titre ==` ;
 * - `<br/>` → `\n` ; `autonumber [début [pas]]`, `title` gardés ;
 *   `activate` / `deactivate` gardés ;
 * - texte : `~` (caractère d'échappement de PlantUML) est doublé, puis
 *   les marques Creole (`**`, `//`, `""`, `--`, `__`, `^^`), `<` et
 *   `\n` littéral sont échappés par `~`.
 */

import type { ArrowKind } from '../contract/types.ts';
import { UrbanSequenceError } from '../errors.ts';
import {
  SequenceDocument,
  type RenderModel,
  type RenderRow
} from '../model/document.ts';
import { emptyExtend } from '../model/extend.ts';
import { parseSequence } from '../model/parse.ts';

const ARROW: Record<ArrowKind, string> = {
  'solid': '->',
  'dotted': '-->',
  'solid-arrow': '->',
  'dotted-arrow': '-->',
  'solid-async': '->>',
  'dotted-async': '-->>',
  'solid-cross': '->x',
  'dotted-cross': '-->x'
};

/** Mot-clé PlantUML des branches 2..n d'un bloc. */
const BRANCH: Record<string, string> = {
  alt: 'else',
  par: 'else',
  critical: 'else'
};

/** Échappe un texte libre PlantUML : marques Creole, `<` et `\n`
 * littéral, par le caractère d'échappement `~` ; `<br/>` (saut de
 * ligne Mermaid) devient `\n`. */
export function escapePlantUml(text: string): string {
  // `~` est lui-même le caractère d'échappement : doublé d'abord
  const marked = text.replace(/~/g, '~~')
    .replace(/(\*\*|\/\/|""|--|__|\^\^|<(?!br\s*\/?>)|\\n)/gi, '~$1');
  return marked.replace(/<br\s*\/?>/gi, '\\n');
}

/** Nom affiché d'un participant, entre guillemets (les guillemets
 * internes deviennent des apostrophes). */
function quoted(label: string): string {
  return `"${ escapePlantUml(label).replace(/"/g, '\'') }"`;
}

/** Alias PlantUML : un mot (lettres, y compris accentuées, chiffres,
 * `_`) ; un identifiant Mermaid qui n'en est pas un est converti (les
 * autres caractères deviennent `_`), son nom affiché reste exact. */
function aliasOf(id: string): string {
  if (/^[\p{L}\p{N}_]+$/u.test(id)) {
    return id;
  }
  const word = id.replace(/[^\p{L}\p{N}_]/gu, '_');
  return word === '' ? '_' : word;
}

/** Ce que l'export PlantUML n'a pas pu traduire exactement (export
 * standard : counts.skipped et warnings). */
export interface PlantUmlReport {
  /** Messages sans pointe (`->`, `-->`), écrits avec pointe. */
  approximatedArrows: string[];
  /** Zones `rect` écrites en `group` (couleur perdue). */
  approximatedBlocks: string[];
  /** Lignes Mermaid non converties, écrites en commentaire. */
  skippedLines: string[];
}

interface Emit {
  withIds: boolean;
  report: PlantUmlReport | null;
}

function rowsToPlantUml(rows: RenderRow[], indent: string, out: string[],
  emit: Emit): void {
  for (const row of rows) {
    if (row.kind === 'activation') {
      out.push(`${ indent }${ row.action } ${ aliasOf(row.participant) }`);
      continue;
    }
    if (row.kind === 'unknown') {
      const text = row.text.trim();
      if (/^(activate|deactivate)\s+\S+$/i.test(text)) {
        out.push(`${ indent }${ text }`);
      } else {
        out.push(`${ indent }' [non converti] ${ text }`);
        emit.report?.skippedLines.push(text);
      }
      continue;
    }
    if (emit.withIds) {
      out.push(`${ indent }' @${ row.item.id }`);
    }
    if (row.kind === 'message') {
      const { from, to, arrow, label } = row.item;
      if (arrow === 'solid' || arrow === 'dotted') {
        emit.report?.approximatedArrows.push(row.item.id);
      }
      // raccourcis d'activation : `+` (active la cible) → `++`, `-`
      // (désactive l'émetteur) → `--`
      const shortcut = (row.activation.includes('+') ? ' ++' : '')
        + (row.activation.includes('-') ? ' --' : '');
      out.push(`${ indent }${ aliasOf(from) } ${ ARROW[arrow] } `
        + `${ aliasOf(to) }${ shortcut }`
        + `${ label === '' ? '' : ` : ${ escapePlantUml(label) }` }`);
    } else if (row.kind === 'note') {
      const { position, participants, text } = row.item;
      const separator = position === 'over'
        ? text.match(/^==\s*(.*?)\s*==$/) : null;
      if (separator !== null) {
        out.push(`${ indent }== ${ escapePlantUml(separator[1]) } ==`);
        continue;
      }
      const where = position === 'over'
        ? `over ${ participants.map(aliasOf).join(', ') }`
        : `${ position } of ${ aliasOf(participants[0]) }`;
      out.push(`${ indent }note ${ where } : ${ escapePlantUml(text) }`);
    } else {
      const type = row.item.type;
      const keyword = type === 'rect' ? 'group' : type;
      if (type === 'rect') {
        emit.report?.approximatedBlocks.push(row.item.id);
      }
      row.branches.forEach((branch, index) => {
        const word = index === 0 ? keyword : (BRANCH[type] ?? 'else');
        const label = escapePlantUml(branch.label).trim();
        out.push(`${ indent }${ word }${ label === '' ? '' : ` ${ label }` }`);
        rowsToPlantUml(branch.rows, indent + '  ', out, emit);
      });
      out.push(`${ indent }end`);
    }
  }
}

/**
 * PlantUML refuse deux changements d'activation d'un même participant
 * sur le même message (« Activate/Deactivate already done »), que
 * Mermaid accepte : une barre fermée puis rouverte au même message
 * (ou ouverte puis fermée) devient une seule barre continue (ou
 * aucune) — rendu équivalent. Les deux changements sont retirés.
 */
function mergeSameTickActivations(lines: string[]): string[] {
  const MESSAGE = /^(\s*)(\S+) (->|-->|->>|-->>|->x|-->x) (\S+)( \+\+)?( --)?( : .*)?$/;
  const ACTIVATION = /^\s*(activate|deactivate) (\S+)$/;
  const out = [ ...lines ];
  const removed = new Set<number>();
  // retire un raccourci en reconstruisant la ligne depuis ses parties
  // (un simple remplacement toucherait la flèche « --> »)
  const parts = new Map<number, RegExpMatchArray>();
  const strip = (index: number, token: ' ++' | ' --') => {
    const m = parts.get(index) as RegExpMatchArray;
    if (token === ' ++') {
      m[5] = undefined as unknown as string;
    } else {
      m[6] = undefined as unknown as string;
    }
    out[index] = `${ m[1] }${ m[2] } ${ m[3] } ${ m[4] }${ m[5] ?? '' }`
      + `${ m[6] ?? '' }${ m[7] ?? '' }`;
  };
  let tick = 0;
  const last = new Map<string, {
    tick: number; action: 'activate' | 'deactivate'; undo: () => void;
  }>();
  const change = (participant: string, action: 'activate' | 'deactivate',
    undo: () => void) => {
    const previous = last.get(participant);
    if (previous !== undefined && previous.tick === tick
      && previous.action !== action) {
      previous.undo();
      undo();
      last.delete(participant);
    } else {
      last.set(participant, { tick, action, undo });
    }
  };
  out.forEach((line, index) => {
    const message = line.match(MESSAGE);
    if (message !== null) {
      parts.set(index, message);
      tick++;
      if (message[6] !== undefined) {
        change(message[2], 'deactivate', () => strip(index, ' --'));
      }
      if (message[5] !== undefined) {
        change(message[4], 'activate', () => strip(index, ' ++'));
      }
      return;
    }
    const activation = line.match(ACTIVATION);
    if (activation !== null) {
      change(activation[2], activation[1] as 'activate' | 'deactivate',
        () => removed.add(index));
    }
  });
  return out.filter((_line, index) => !removed.has(index));
}

/** PlantUML d'un modèle de rendu (interne : partagé avec l'élément).
 * `withIds` (défaut true) écrit les identifiants en commentaires
 * `' @id` ; `report` reçoit ce qui n'a pas été traduit exactement. */
export function plantUmlOfModel(model: RenderModel,
  options: { withIds?: boolean; report?: PlantUmlReport } = {}): string {
  const out = [ '@startuml' ];
  if (model.title !== null) {
    out.push(`title ${ escapePlantUml(model.title) }`);
  }
  if (model.autonumber === true) {
    out.push('autonumber');
  } else if (model.autonumber !== false) {
    out.push(`autonumber ${ model.autonumber.start } ${ model.autonumber.step }`);
  }
  for (const participant of model.participants) {
    const keyword = participant.type === 'actor'
      ? 'actor'
      : (model.shapes?.get(participant.id) ?? 'participant');
    const alias = aliasOf(participant.id);
    out.push(participant.label === alias
      ? `${ keyword } ${ alias }`
      : `${ keyword } ${ quoted(participant.label) } as ${ alias }`);
    const icon = participant.extend?.icon;
    if (typeof icon === 'string' && icon !== '') {
      out.push(`' icône : ${ icon }`); // pas d'équivalent PlantUML
    }
  }
  rowsToPlantUml(model.rows, '', out,
    { withIds: options.withIds ?? true, report: options.report ?? null });
  out.push('@enduml');
  return mergeSameTickActivations(out).join('\n') + '\n';
}

/** Mermaid → PlantUML, sans élément dans la page. Lève `NOT_SEQUENCE`
 * ou `PARSE_ERROR` (avec la ligne) si le texte n'est pas lisible. */
export function toPlantUml(mermaid: string): string {
  const parsed = parseSequence(mermaid);
  if (!parsed.ok) {
    throw new UrbanSequenceError(parsed.error.code, parsed.error.message,
      { line: parsed.error.line });
  }
  return plantUmlOfModel(
    new SequenceDocument(parsed, emptyExtend()).getRenderModel());
}
