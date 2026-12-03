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
 *   (`participant "Libellé" as A`, `actor` gardé) ;
 * - flèches : `->>` → `->`, `-->>` → `-->`, `-)` → `->>`, `--)` →
 *   `-->>`, `-x` → `->x`, `--x` → `-->x` ; sans pointe (`->`, `-->`)
 *   → avec pointe (`->`, `-->`), PlantUML n'en a pas d'autre ;
 * - blocs : `alt/else`, `opt`, `loop`, `break`, `critical` gardés ;
 *   `par/and` → `par/else` ; `critical/option` → `critical/else` ;
 *   `rect` → `group` ;
 * - notes : `note left of` / `right of` / `over A, B` ;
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

function rowsToPlantUml(rows: RenderRow[], indent: string, out: string[]):
  void {
  for (const row of rows) {
    if (row.kind === 'unknown') {
      const text = row.text.trim();
      if (/^(activate|deactivate)\s+\S+$/i.test(text)) {
        out.push(`${ indent }${ text }`);
      } else {
        out.push(`${ indent }' [non converti] ${ text }`);
      }
      continue;
    }
    out.push(`${ indent }' @${ row.item.id }`);
    if (row.kind === 'message') {
      const { from, to, arrow, label } = row.item;
      out.push(`${ indent }${ aliasOf(from) } ${ ARROW[arrow] } `
        + `${ aliasOf(to) }${ label === '' ? '' : ` : ${ escapePlantUml(label) }` }`);
    } else if (row.kind === 'note') {
      const { position, participants, text } = row.item;
      const where = position === 'over'
        ? `over ${ participants.map(aliasOf).join(', ') }`
        : `${ position } of ${ aliasOf(participants[0]) }`;
      out.push(`${ indent }note ${ where } : ${ escapePlantUml(text) }`);
    } else {
      const type = row.item.type;
      const keyword = type === 'rect' ? 'group' : type;
      row.branches.forEach((branch, index) => {
        const word = index === 0 ? keyword : (BRANCH[type] ?? 'else');
        const label = escapePlantUml(branch.label).trim();
        out.push(`${ indent }${ word }${ label === '' ? '' : ` ${ label }` }`);
        rowsToPlantUml(branch.rows, indent + '  ', out);
      });
      out.push(`${ indent }end`);
    }
  }
}

/** PlantUML d'un modèle de rendu (interne : partagé avec l'élément). */
export function plantUmlOfModel(model: RenderModel): string {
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
    const keyword = participant.type === 'actor' ? 'actor' : 'participant';
    const alias = aliasOf(participant.id);
    out.push(participant.label === alias
      ? `${ keyword } ${ alias }`
      : `${ keyword } ${ quoted(participant.label) } as ${ alias }`);
    const icon = participant.extend?.icon;
    if (typeof icon === 'string' && icon !== '') {
      out.push(`' icône : ${ icon }`); // pas d'équivalent PlantUML
    }
  }
  rowsToPlantUml(model.rows, '', out);
  out.push('@enduml');
  return out.join('\n') + '\n';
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
