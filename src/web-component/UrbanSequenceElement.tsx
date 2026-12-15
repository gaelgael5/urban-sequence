import * as React from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

import {
  CHANGE_EVENT,
  HISTORY_EVENT,
  ZOOM_EVENT,
  SELECT_EVENT,
  type ArrowKind,
  type DiagramExtend,
  type DiagramPatch,
  type HistoryDetail,
  type ZoomMode,
  type Item,
  type MessageStyle,
  type ObjectKey,
  type ObjectMatch,
  type Participant,
  type SelectDetail,
  type SequenceExtend,
  type SequenceModel,
  type SequenceSource,
  type TextEditorDelegate,
  type UrbanSequenceDelegates
} from '../contract/types.ts';
import {
  ERROR_EVENT,
  UrbanSequenceError,
  type ErrorDetail,
  type UrbanSequenceErrorCode
} from '../errors.ts';
import { fromPlantUml } from '../convert/fromPlantUml.ts';
import { plantUmlOfModel } from '../convert/toPlantUml.ts';
import { svgOfModel } from '../convert/toSvg.ts';
import type {
  ExportCapabilities,
  ExportRequest,
  ExportResult
} from '../contract/exportTypes.ts';
import { exportCapabilities } from '../export/capabilities.ts';
import { searchCandidates, searchModel } from '../model/search.ts';
import {
  messageStylesObject,
  sanitizeMessageStyles,
  type MessageStyles
} from '../render/messageStyles.ts';
import { runExport, type ExportSource } from '../export/exportDiagram.ts';
import {
  MERMAID_PARTICIPANT_TYPES,
  SequenceDocument,
  type InsertPlace,
  type RenderModel,
  type RenderRow,
  type UpdatePatch
} from '../model/document.ts';
import {
  cloneExtend, emptyExtend, mergeEntry, normalizeExtend
} from '../model/extend.ts';
import { parseSequence, type ParseSuccess } from '../model/parse.ts';
import {
  ACTIVATION_W,
  DEFAULT_PARTICIPANT_GAP,
  layoutDiagram,
  type LayoutOptions,
  LINE_H,
  SELF_LOOP_H,
  SELF_LOOP_W,
  TAG_H,
  type Layout
} from '../render/layout.ts';
import { createMeasurer } from '../render/measure.ts';
import {
  effectiveFontFamily,
  livePalette,
  resolvedPalette
} from '../render/palette.ts';
import { prepareIcons, type PreparedIcon } from '../render/icons.ts';
import { renderSvg } from '../render/svg.ts';

/** Délai avant d'appliquer le texte tapé dans la vue source. */
const APPLY_DELAY_MS = 200;

/** Une frappe dans la vue source à moins de ce délai (ms) de la
 * précédente prolonge la même action d'historique. */
const SOURCE_BURST_MS = 1500;

/** Zoom : bornes et paliers (contrat : comportements.zoom). */
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const ZOOM_LEVELS = [ 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4 ];

/** Profondeur d'historique par défaut (contrat : undoDepth). */
const DEFAULT_UNDO_DEPTH = 100;

/** Marge à gauche du dessin où se placent les boutons ▲ ▼ de
 * déplacement d'un bloc de premier niveau (les deux boutons côte à
 * côte font ~40 px, le dessin a déjà sa propre marge de 16 px). */
const MOVE_GUTTER = 32;
/** Bornes de fit() sans argument : le dessin reste lisible (en deçà
 * de 75 % le texte devient difficile à lire, au-delà de 150 % un petit
 * diagramme paraît démesuré). */
const FIT_MIN = 0.75;
const FIT_MAX = 1.5;

/** Déplacement minimal (px) pour qu'un glissement devienne un lasso
 * plutôt qu'un clic. */
const LASSO_THRESHOLD = 5;

/** Délai (ms) entre deux appuis sur la boîte d'un participant pour
 * former un double-clic (le second, maintenu, déplace le participant). */
const DOUBLE_PRESS_MS = 400;

/** Tolérance (px) autour d'une ligne de vie pour le destinataire d'un
 * tracé (au moins une demi-boîte de participant). */
const TRACE_REACH = 36;

/** Distance (px) à une ligne de vie sous laquelle un appui saisit le
 * participant pour tracer un message. */
const LIFELINE_GRAB = 8;

/** Écart horizontal (px écran) au-delà duquel un tracé a quitté la
 * ligne de vie de départ, quelle que soit la largeur de la boîte :
 * revenir dessus, ou relâcher près d'elle, trace alors un message
 * vers lui-même ; en deçà, un glissement vertical trace une barre. */
const LEAVE_LIFELINE = 20;

/** Durée d'appui (ms) sur une ligne de vie avant que l'écart s'ouvre,
 * signe que le tracé d'un message est prêt. */
const HOLD_MS = 300;

/** Glissement vertical minimal (px écran) le long d'une ligne de vie
 * pour tracer une barre d'activation plutôt qu'une flèche. */
const BAR_MIN_DRAG = 20;

/** Identifiant de la ligne fantôme ouverte pendant un tracé. */
const PHANTOM_ID = '__us-trace__';

/** Déplacement d'un participant en cours (double-clic maintenu). */
interface PartMoveState {
  id: string;
  pointerId: number;
  x: number;
  active: boolean;
}

/** Champ d'édition d'un libellé, en coordonnées de la zone du dessin. */
interface LabelEditView {
  key: string;
  value: string;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Taille du texte, qui suit le zoom. */
  fontSize: number;
}

/** Libellé en cours d'édition : l'élément, et la branche d'un bloc. */
interface LabelEditState {
  id: string;
  kind: Item['kind'];
  branch: number;
  view: LabelEditView;
}

/** Tracé d'un message en cours : participant de départ, point d'appui
 * (écran), seuil franchi ou non. */
interface TraceState {
  from: string;
  /** Appui sur la boîte du participant (et non sa ligne de vie). */
  onBox: boolean;
  pointerId: number;
  x: number;
  y: number;
  /** Dernière position connue du pointeur (écran). */
  lastX: number;
  lastY: number;
  /** Geste visible (maintien écoulé ou seuil franchi). */
  active: boolean;
  /** Le pointeur a franchi le seuil au moins une fois : sans cela, le
   * relâchement ne crée rien (un appui long seul n'ajoute pas de
   * message). */
  moved: boolean;
  /** Le pointeur s'est éloigné de la ligne de vie de départ : revenir
   * dessus fait un message vers soi-même, pas une barre. */
  leftLifeline: boolean;
  /** Glissement vertical le long de la ligne de vie : barre
   * d'activation (pas de flèche). */
  barMode: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

/** Vue provisoire d'un tracé, en coordonnées de la scène du dessin. */
interface TraceView {
  x1: number;
  x2: number;
  y: number;
  targetX: number | null;
  /** Mode barre : aperçu de la barre d'activation (pas de flèche). */
  bar?: { x: number; y1: number; y2: number; width: number };
  /** Message vers lui-même : aperçu de la boucle partant de x1, à
   * la hauteur y (pas de flèche droite). */
  self?: { width: number; height: number };
}

/** Portée d'un clic (px) : au-delà, le clic est dans le vide. */
const CLICK_REACH = 28;

/** Pénalité (px) de la ligne de vie face aux autres éléments : une
 * flèche qui aboutit sur la ligne l'emporte sur le participant. */
const LIFELINE_PENALTY = 6;

/* Styles internes du composant : dans le Shadow DOM, jamais dans la
 * page hôte. Le thème passe par les variables --urban-sequence-*
 * posées sur l'élément (voir src/render/palette.ts). */
const COMPONENT_CSS = `
:host {
  display: block;
  min-height: 120px;
}
.urban-sequence-container {
  height: 100%;
  min-height: inherit;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed #9aa7ad;
  border-radius: 6px;
  background: #fbfcfc;
  color: #3c4a52;
  font: 14px/1.5 var(--urban-sequence-font-family, system-ui,
    -apple-system, 'Segoe UI', Roboto, sans-serif);
}
.urban-sequence-container.us-has-diagram {
  align-items: stretch;
  justify-content: flex-start;
  overflow: hidden;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  background: var(--urban-sequence-surface, #ffffff);
}
.urban-sequence-container.us-mode-source {
  align-items: stretch;
  justify-content: stretch;
  overflow: hidden;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  background: var(--urban-sequence-surface, #ffffff);
}
/* Barre d'édition en haut (dans le flux, jamais par-dessus le
 * dessin), puis zone de défilement du dessin. */
.urban-sequence-diagram-wrap {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  outline: none;
}
/* La zone remplit au moins la partie visible ; la scène (dessin et
 * repères) y est centrée sur les deux axes tant qu'elle est plus
 * petite, et la zone s'agrandit avec elle sinon (défilement depuis
 * le bord, jamais rogné). */
.urban-sequence-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
}
.urban-sequence-diagram-zone {
  position: relative;
  flex: 1 0 auto;
  display: flex;
  width: max-content;
  min-width: 100%;
}
/* marge gauche réservée aux boutons ▲ ▼ (MOVE_GUTTER) : ils ne
 * recouvrent pas le dessin ; la même à droite, pour que le dessin
 * soit au milieu */
.us-stage {
  position: relative;
  margin: auto;
  padding: 0 ${ MOVE_GUTTER }px;
}
.us-editbar {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--urban-sequence-border, #b9c7cc);
  background: var(--urban-sequence-surface, #ffffff);
  font-size: 12px;
}
.urban-sequence-diagram svg {
  display: block;
  /* un glissement trace le lasso, il ne sélectionne pas le texte */
  user-select: none;
  -webkit-user-select: none;
}
.us-trace {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  z-index: 3;
}
.us-trace-line {
  stroke: var(--urban-sequence-accent, #0f5c55);
  stroke-width: 2;
}
.us-trace-head {
  fill: var(--urban-sequence-accent, #0f5c55);
}
.us-trace-bar {
  fill: var(--urban-sequence-accent, #0f5c55);
  fill-opacity: 0.25;
  stroke: var(--urban-sequence-accent, #0f5c55);
  stroke-width: 1.5;
}
.us-trace-target {
  stroke: var(--urban-sequence-accent, #0f5c55);
  stroke-width: 3;
  opacity: 0.35;
}
/* ligne fantôme : elle ouvre l'écart, la flèche provisoire s'y loge */
g[data-item-id="__us-trace__"] {
  opacity: 0;
  pointer-events: none;
}
.us-part-move {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 3px;
  margin-left: -1.5px;
  background: var(--urban-sequence-accent, #0f5c55);
  opacity: 0.8;
  pointer-events: none;
  z-index: 3;
}
.us-label-editor {
  position: absolute;
  z-index: 6;
  box-sizing: border-box;
  font: 13px/1.2 var(--urban-sequence-font-family, system-ui, sans-serif);
  padding: 2px 6px;
  border: 1.5px solid var(--urban-sequence-accent, #0f5c55);
  border-radius: 4px;
  background: var(--urban-sequence-surface, #ffffff);
  color: var(--urban-sequence-text, #13232e);
  outline: none;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}
.us-lasso {
  position: absolute;
  z-index: 3;
  border: 1px dashed var(--urban-sequence-accent, #0f5c55);
  background: rgba(15, 92, 85, 0.08);
  pointer-events: none;
}
.urban-sequence-source {
  display: flex;
  flex-direction: column;
  width: 100%;
}
.urban-sequence-source textarea {
  flex: 1;
  width: 100%;
  min-height: 160px;
  border: 0;
  outline: none;
  resize: none;
  padding: 10px 12px;
  box-sizing: border-box;
  background: transparent;
  color: var(--urban-sequence-text, #13232e);
  font: 12.5px/1.55 var(--urban-sequence-font-family-mono,
    ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
}
.urban-sequence-banner {
  padding: 6px 12px;
  color: #7a1f1f;
  font-size: 12.5px;
  border-top: 1px solid var(--urban-sequence-border, #b9c7cc);
}
.urban-sequence-diagram-wrap .urban-sequence-banner {
  border-top: 0;
  border-bottom: 1px solid var(--urban-sequence-border, #b9c7cc);
  position: sticky;
  left: 0;
}
.urban-sequence-banner code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.urban-sequence-waiting,
.urban-sequence-empty {
  max-width: 44em;
  padding: 16px 20px;
  text-align: center;
}
.urban-sequence-waiting strong {
  display: block;
  margin-bottom: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.urban-sequence-error {
  max-width: 44em;
  padding: 16px 20px;
  text-align: left;
  color: #7a1f1f;
}
.urban-sequence-error code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.urban-sequence-props {
  position: absolute;
  z-index: 5;
  min-width: 230px;
  max-width: 300px;
  background: var(--urban-sequence-surface, #ffffff);
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  border-radius: 6px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.14);
  padding: 10px 12px 12px;
  font-size: 12.5px;
}
.urban-sequence-props header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 4px;
  font-weight: 600;
}
.urban-sequence-props header code {
  font-weight: 400;
  font-size: 11px;
  color: var(--urban-sequence-muted, #64727b);
}
.urban-sequence-props .us-close {
  border: 0;
  background: none;
  cursor: pointer;
  font-size: 15px;
  line-height: 1;
  color: var(--urban-sequence-muted, #64727b);
}
.us-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 6px 0 0;
}
.us-field > span {
  color: var(--urban-sequence-muted, #64727b);
  font-size: 11.5px;
}
.us-field input,
.us-field select {
  font: inherit;
  padding: 4px 6px;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  border-radius: 4px;
  background: var(--urban-sequence-surface, #ffffff);
  color: var(--urban-sequence-text, #13232e);
}
.us-field input.us-invalid {
  border-color: #b3261e;
  outline-color: #b3261e;
}
.urban-sequence-props .us-hint {
  color: var(--urban-sequence-muted, #64727b);
  font-style: italic;
  margin-top: 6px;
}
.us-description-area {
  width: 100%;
  box-sizing: border-box;
  min-height: 72px;
  resize: vertical;
  font: inherit;
  padding: 6px;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  border-radius: 4px;
  background: var(--urban-sequence-surface, #ffffff);
  color: var(--urban-sequence-text, #13232e);
}
.us-zoom {
  display: flex;
  gap: 2px;
  order: 99;
  margin-left: auto;
}
.us-zoom button {
  font: inherit;
  font-size: 12px;
  min-width: 26px;
  padding: 3px 6px;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  border-radius: 4px;
  background: var(--urban-sequence-surface, #ffffff);
  color: var(--urban-sequence-text, #13232e);
  cursor: pointer;
}
.us-zoom button:disabled {
  opacity: 0.4;
  cursor: default;
}
.us-history {
  display: flex;
  gap: 2px;
}
.us-history button {
  font: inherit;
  font-size: 14px;
  line-height: 1;
  padding: 3px 7px;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  border-radius: 4px;
  background: var(--urban-sequence-surface, #ffffff);
  color: var(--urban-sequence-text, #13232e);
  cursor: pointer;
}
.us-history button:disabled {
  opacity: 0.4;
  cursor: default;
}
.us-toolbox {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.us-toolbox button {
  font: inherit;
  font-size: 12px;
  text-align: left;
  padding: 3px 8px;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  border-radius: 4px;
  background: var(--urban-sequence-surface, #ffffff);
  color: var(--urban-sequence-text, #13232e);
  cursor: pointer;
}
.us-toolbox button:disabled {
  opacity: 0.4;
  cursor: default;
}
.us-insert-hint {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 4;
  padding: 5px 10px;
  background: var(--urban-sequence-accent, #0f5c55);
  color: var(--urban-sequence-surface, #ffffff);
  border-radius: 4px;
  font-size: 12px;
}
.us-wrap-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  font-size: 12px;
}
.us-editbar .us-insert-hint {
  position: static;
  transform: none;
}
.us-wrap-bar select,
.us-wrap-bar input,
.us-wrap-bar button {
  font: inherit;
  padding: 3px 6px;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  border-radius: 4px;
  background: var(--urban-sequence-surface, #ffffff);
  color: var(--urban-sequence-text, #13232e);
}
.us-wrap-bar input {
  width: 110px;
}
.us-wrap-bar select:disabled,
.us-wrap-bar input:disabled {
  opacity: 0.5;
}
.us-wrap-bar button {
  cursor: pointer;
}
.us-wrap-bar button:disabled {
  opacity: 0.4;
  cursor: default;
}
.us-wrap-bar .us-wrap-warn {
  color: #7a1f1f;
}
.us-branch-row {
  display: flex;
  gap: 4px;
}
.us-branch-row input {
  flex: 1;
  min-width: 0;
}
.us-branch-row button,
.urban-sequence-props .us-block-action {
  font: inherit;
  padding: 2px 8px;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  border-radius: 4px;
  background: var(--urban-sequence-surface, #ffffff);
  color: var(--urban-sequence-text, #13232e);
  cursor: pointer;
}
.urban-sequence-props .us-block-actions {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  flex-wrap: wrap;
}
.urban-sequence-props .us-block-action:disabled {
  opacity: 0.4;
  cursor: default;
}
/* côte à côte, centrés sur la ligne de l'élément : peu de hauteur,
 * ils ne débordent pas sur l'élément voisin */
.us-move-controls {
  position: absolute;
  z-index: 4;
  display: flex;
  flex-direction: row;
  gap: 2px;
}
.us-move-controls button {
  font-size: 10px;
  line-height: 1;
  padding: 3px 5px;
  border: 1px solid var(--urban-sequence-border, #b9c7cc);
  border-radius: 3px;
  background: var(--urban-sequence-surface, #ffffff);
  color: var(--urban-sequence-text, #13232e);
  cursor: pointer;
}
.us-move-controls button:disabled {
  opacity: 0.35;
  cursor: default;
}
.us-move-hint {
  position: absolute;
  left: 0;
  right: 0;
  border-top: 2px dashed var(--urban-sequence-accent, #0f5c55);
  pointer-events: none;
  z-index: 3;
}
.us-description-static {
  white-space: pre-wrap;
  border: 1px dashed var(--urban-sequence-border, #b9c7cc);
  border-radius: 4px;
  padding: 6px;
  max-height: 120px;
  overflow: auto;
}
`;

type DiagramState =
  | { kind: 'empty' }
  | { kind: 'empty-diagram' }
  | { kind: 'diagram'; svg: string }
  | { kind: 'error'; code: string; message: string; line?: number };

interface SourceError {
  code: string;
  message: string;
  line?: number;
}

interface PropsWindowState {
  id: string;
  x: number;
  y: number;
}

const ARROWS: ArrowKind[] = [
  'solid', 'dotted', 'solid-arrow', 'dotted-arrow',
  'solid-cross', 'dotted-cross', 'solid-async', 'dotted-async'
];

const BLOCK_TYPE_CHOICES =
  [ 'alt', 'opt', 'loop', 'par', 'critical', 'break', 'rect' ];

const KIND_LABEL: Record<Item['kind'], string> = {
  message: 'Message',
  note: 'Note',
  block: 'Bloc',
  participant: 'Participant'
};

function ErrorBanner({ error }: { error: SourceError }) {
  return (
    <div className="urban-sequence-banner" role="alert">
      <code>{error.code}</code>
      {error.line !== undefined && <> (ligne {error.line})</>}
      {' — '}
      {error.message}
    </div>
  );
}

function Field(props: { label: string; children: React.ReactNode }) {
  return (
    <label className="us-field">
      <span>{props.label}</span>
      {props.children}
    </label>
  );
}

/** Saisie de la liste de participants d'une note, validée contre
 * les participants existants (jamais appliquée invalide). */
function NoteParticipantsField(props: {
  item: Item & { kind: 'note' };
  known: Set<string>;
  readOnly: boolean;
  onApply: (id: string, patch: UpdatePatch) => void;
}) {
  const [ draft, setDraft ] = React.useState(
    props.item.participants.join(', '));
  React.useEffect(() => {
    setDraft(props.item.participants.join(', '));
  }, [ props.item.id, props.item.participants.join(',') ]);
  const parts = draft.split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
  const valid = parts.length > 0
    && parts.every((entry) => props.known.has(entry))
    && (props.item.position === 'over' || parts.length === 1);
  return (
    <Field label="Participants (séparés par des virgules)">
      <input
        value={draft}
        readOnly={props.readOnly}
        className={valid ? '' : 'us-invalid'}
        onChange={(event) => {
          const value = event.target.value;
          setDraft(value);
          const next = value.split(',')
            .map((entry) => entry.trim())
            .filter((entry) => entry !== '');
          const ok = next.length > 0
            && next.every((entry) => props.known.has(entry))
            && (props.item.position === 'over' || next.length === 1);
          if (ok && !props.readOnly) {
            props.onApply(props.item.id, { participants: next });
          }
        }}
      />
    </Field>
  );
}

/** Délégué par défaut du contrat : une zone de texte simple. */
const defaultTextEditor: TextEditorDelegate = (container, options) => {
  const textarea = document.createElement('textarea');
  textarea.className = 'us-description-area';
  textarea.value = options.value;
  textarea.rows = 4;
  textarea.addEventListener('input',
    () => options.onChange(textarea.value));
  container.appendChild(textarea);
  return () => textarea.remove();
};

/** Section « Description (Markdown) » : monte le délégué textEditor
 * de l'hôte (ou la zone de texte par défaut) et appelle son dispose
 * quand la sélection change ou que la fenêtre se ferme. */
function DescriptionSection(props: {
  item: Item;
  delegate: TextEditorDelegate | undefined;
  readOnly: boolean;
  onChange: (id: string, value: string) => void;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const description = typeof props.item.extend.description === 'string'
    ? props.item.extend.description
    : '';
  const { item, delegate, readOnly, onChange } = props;
  React.useEffect(() => {
    const container = ref.current;
    if (container === null || readOnly) {
      return undefined;
    }
    const editor = delegate ?? defaultTextEditor;
    const dispose = editor(container, {
      value: typeof item.extend.description === 'string'
        ? item.extend.description
        : '',
      onChange: (value) => onChange(item.id, value),
      item
    });
    return () => {
      try {
        if (typeof dispose === 'function') {
          dispose();
        }
      } finally {
        container.replaceChildren();
      }
    };
    // remonté seulement quand l'élément ou le délégué change
  }, [ item.id, delegate, readOnly ]);
  if (readOnly) {
    return (
      <div className="us-field">
        <span>Description (Markdown)</span>
        <div className="us-description-static">
          {description === '' ? '—' : description}
        </div>
      </div>
    );
  }
  return (
    <div className="us-field">
      <span>Description (Markdown)</span>
      <div ref={ref} />
    </div>
  );
}

/** Boîte à outils par défaut (contrat : boite_a_outils), masquée
 * par toolbox="none" — l'hôte branche alors la sienne sur les
 * méthodes insert* / wrap. */
function Toolbox(props: {
  canWrapSelection: boolean;
  autonumberOn: boolean;
  onAction: (action: 'participant' | 'actor' | 'message'
    | 'reply' | 'note' | 'block' | 'autonumber') => void;
}) {
  const button = (
    action: Parameters<typeof props.onAction>[0],
    name: string,
    enabled = true
  ) => (
    <button type="button" disabled={!enabled}
      onClick={(event) => {
        event.stopPropagation();
        props.onAction(action);
      }}>{name}</button>
  );
  return (
    <div className="us-toolbox" aria-label="Boîte à outils">
      {button('participant', 'Participant')}
      {button('actor', 'Acteur')}
      {button('message', 'Message')}
      {button('reply', 'Réponse')}
      {button('note', 'Note')}
      {button('block', 'Bloc (sélection)', props.canWrapSelection)}
      {button('autonumber',
        `N° auto : ${ props.autonumberOn ? 'oui' : 'non' }`)}
    </div>
  );
}

/** Commandes de zoom de la barre du composant : − , niveau (clic :
 * 100 %), +, ajuster à la largeur, ajuster pour lire (fit()). */
function ZoomControls(props: {
  zoom: number;
  onZoom: (action: 'in' | 'out' | 'reset' | 'fit' | 'fit-width') => void;
}) {
  const button = (action: Parameters<typeof props.onZoom>[0], text: string,
    label: string, disabled = false) => (
    <button type="button" aria-label={label} title={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        props.onZoom(action);
      }}>{text}</button>
  );
  return (
    <div className="us-zoom" aria-label="Zoom">
      {button('out', '−', 'Réduire (Ctrl −)', props.zoom <= ZOOM_MIN + 1e-6)}
      {button('reset', `${ Math.round(props.zoom * 100) } %`,
        'Revenir à 100 % (Ctrl 0)')}
      {button('in', '+', 'Agrandir (Ctrl +)', props.zoom >= ZOOM_MAX - 1e-6)}
      {button('fit-width', '↔', 'Ajuster à la largeur')}
      {button('fit', '⤢', 'Ajuster pour lire')}
    </div>
  );
}

/** Champ de saisie posé sur une étiquette (double-clic) : Entrée
 * valide, Échap annule, quitter le champ valide. */
function LabelEditor(props: {
  view: LabelEditView;
  onCommit: (value: string) => void;
  onCancel: () => void;
}) {
  const [ value, setValue ] = React.useState(props.view.value);
  const done = React.useRef(false);
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    // sans défilement : le champ reste là où l'on a double-cliqué
    ref.current?.focus({ preventScroll: true });
    ref.current?.select();
  }, []);
  const finish = (commit: boolean) => {
    if (done.current) {
      return;
    }
    done.current = true;
    if (commit) {
      props.onCommit(value);
    } else {
      props.onCancel();
    }
  };
  const { left, top, width, height, fontSize } = props.view;
  return (
    <input ref={ref} className="us-label-editor" value={value}
      aria-label="Libellé"
      style={{ left, top, width, height, fontSize }}
      onChange={(event) => setValue(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        event.stopPropagation(); // ni Échap ni Suppr pour le dessin
        if (event.key === 'Enter') {
          event.preventDefault();
          finish(true);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          finish(false);
        }
      }} />
  );
}

/** Copie du modèle de rendu avec `row` insérée à `place` (après ou
 * avant un élément, en fin de branche, sinon en fin de diagramme) :
 * la mise en page ouvre alors l'écart de la ligne fantôme. */
function withPhantomRow(model: RenderModel, place: InsertPlace & {
  after?: string;
}, row: RenderRow): RenderModel {
  const insert = (rows: RenderRow[]): RenderRow[] | null => {
    const idOf = (entry: RenderRow) => ('item' in entry ? entry.item.id : null);
    const index = rows.findIndex((entry) => idOf(entry) !== null
      && (idOf(entry) === place.after || idOf(entry) === place.before));
    if (index !== -1) {
      const at = idOf(rows[index]) === place.after ? index + 1 : index;
      return [ ...rows.slice(0, at), row, ...rows.slice(at) ];
    }
    let changed = false;
    const next = rows.map((entry) => {
      if (changed || entry.kind !== 'block') {
        return entry;
      }
      const branches = entry.branches.map((branch, b) => {
        if (changed) {
          return branch;
        }
        if (place.into?.block === entry.item.id && place.into.branch === b) {
          changed = true;
          return { ...branch, rows: [ ...branch.rows, row ] };
        }
        const inner = insert(branch.rows);
        if (inner !== null) {
          changed = true;
          return { ...branch, rows: inner };
        }
        return branch;
      });
      return changed ? { ...entry, branches } : entry;
    });
    return changed ? next : null;
  };
  const placed = place.after === undefined && place.before === undefined
    && place.into === undefined
    ? null
    : insert(model.rows);
  return { ...model, rows: placed ?? [ ...model.rows, row ] };
}

/** Flèche provisoire d'un tracé, à la hauteur du curseur : depuis la
 * ligne de vie de départ jusqu'au destinataire (ou au pointeur), ligne
 * de vie visée en évidence ; l'écart ouvert montre la place. */
function TraceOverlay(props: { view: TraceView }) {
  const { view } = props;
  return (
    <svg className="us-trace" aria-hidden="true">
      <defs>
        <marker id="us-trace-head" viewBox="0 0 10 10" refX="9" refY="5"
          markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="us-trace-head" />
        </marker>
      </defs>
      {view.targetX !== null && (
        <line className="us-trace-target" x1={view.targetX}
          x2={view.targetX} y1="0" y2="100%" />
      )}
      {view.bar !== undefined && (
        <rect className="us-trace-bar" x={view.bar.x} y={view.bar.y1}
          width={view.bar.width} height={view.bar.y2 - view.bar.y1} />
      )}
      {view.self !== undefined && (
        <path className="us-trace-line" fill="none"
          d={`M ${ view.x1 } ${ view.y - view.self.height / 2 } `
            + `h ${ view.self.width } v ${ view.self.height } `
            + `h ${ -view.self.width + 4 }`}
          markerEnd="url(#us-trace-head)" />
      )}
      {view.bar === undefined && view.self === undefined
        && Math.abs(view.x2 - view.x1) >= 6 && (
        // pas de flèche de longueur nulle (pointe orpheline) au
        // maintien, avant le glissement
        <line className="us-trace-line" x1={view.x1} y1={view.y}
          x2={view.x2} y2={view.y} markerEnd="url(#us-trace-head)" />
      )}
    </svg>
  );
}

const WRAP_CHOICES: Array<[ string, string ]> = [
  [ 'alt', 'Si / Sinon' ],
  [ 'opt', 'Optionnel' ],
  [ 'loop', 'Boucle' ],
  [ 'par', 'Parallèle' ],
  [ 'critical', 'Critique' ],
  [ 'break', 'Interruption' ],
  [ 'rect', 'Zone' ]
];

/** Barre « Encadrer » (contrat : comportements.encadrement) —
 * grisée quand la sélection n'est pas continue et de même niveau. */
function WrapBar(props: {
  count: number;
  canWrap: boolean;
  onWrap: (type: string, label: string) => void;
}) {
  const [ type, setType ] = React.useState('alt');
  const [ label, setLabel ] = React.useState('');
  // sans sélection (barre d'édition) : présente mais grisée, pour que
  // le dessin ne se décale pas à la première sélection
  const empty = props.count === 0;
  return (
    <div className="us-wrap-bar"
      onClick={(event) => event.stopPropagation()}>
      <span>Encadrer ({props.count})</span>
      <select value={type} aria-label="Type de bloc" disabled={empty}
        onChange={(event) => setType(event.target.value)}>
        {WRAP_CHOICES.map(([ value, name ]) =>
          <option key={value} value={value}>{name}</option>)}
      </select>
      <input value={label} placeholder="libellé (condition)"
        aria-label="Libellé du bloc" disabled={empty}
        onChange={(event) => setLabel(event.target.value)} />
      <button type="button" disabled={!props.canWrap}
        title={empty
          ? 'Sélectionnez les éléments à encadrer'
          : (props.canWrap
            ? 'Encadrer la sélection'
            : 'Sélection non continue ou de niveaux différents')}
        onClick={() => props.onWrap(type, label)}>Encadrer</button>
      {!props.canWrap && !empty
        && <span className="us-wrap-warn">non contiguë</span>}
    </div>
  );
}

/** Boutons de déplacement près de l'élément sélectionné (contrat :
 * comportements.deplacement). Le survol affiche la ligne de repère
 * à l'endroit d'arrivée. */
function MoveControls(props: {
  x: number;
  y: number;
  canUp: boolean;
  canDown: boolean;
  onMove: (direction: -1 | 1) => void;
  onHover: (direction: -1 | 1 | null) => void;
}) {
  const button = (direction: -1 | 1, glyph: string, label: string,
    enabled: boolean) => (
    <button type="button" aria-label={label} disabled={!enabled}
      onMouseEnter={() => props.onHover(direction)}
      onMouseLeave={() => props.onHover(null)}
      onClick={(event) => {
        event.stopPropagation();
        props.onMove(direction);
      }}>{glyph}</button>
  );
  return (
    <div className="us-move-controls"
      style={{ left: props.x, top: props.y }}>
      {button(-1, '▲', 'Monter', props.canUp)}
      {button(1, '▼', 'Descendre', props.canDown)}
    </div>
  );
}

function PropertyWindow(props: {
  item: Item;
  participants: Participant[];
  declared: boolean;
  readOnly: boolean;
  x: number;
  y: number;
  textEditor: TextEditorDelegate | undefined;
  onApply: (id: string, patch: UpdatePatch) => void;
  onDescription: (id: string, value: string) => void;
  onUnwrap: (blockId: string) => void;
  onAddBranch: (blockId: string) => void;
  onRemoveBranch: (blockId: string, branchIndex: number) => void;
  onClose: () => void;
}) {
  const { item, readOnly } = props;
  const apply = (patch: UpdatePatch) => {
    if (!readOnly) {
      props.onApply(item.id, patch);
    }
  };
  const participantIds = new Set(
    props.participants.map((participant) => participant.id));
  const participantOptions = props.participants.map((participant) => (
    <option key={participant.id} value={participant.id}>
      {participant.label === participant.id
        ? participant.id
        : `${ participant.label } (${ participant.id })`}
    </option>
  ));

  let fields: React.ReactNode;
  let hint: string | null = null;

  if (item.kind === 'message') {
    // émetteur / destinataire : seuls les participants existants
    // sont proposés — un participant inexistant est refusé ici
    fields = (
      <>
        <Field label="Émetteur">
          <select value={item.from} disabled={readOnly}
            onChange={(event) => apply({ from: event.target.value })}>
            {participantOptions}
          </select>
        </Field>
        <Field label="Destinataire">
          <select value={item.to} disabled={readOnly}
            onChange={(event) => apply({ to: event.target.value })}>
            {participantOptions}
          </select>
        </Field>
        <Field label="Type de flèche">
          <select value={item.arrow} disabled={readOnly}
            onChange={(event) =>
              apply({ arrow: event.target.value as ArrowKind })}>
            {ARROWS.map((arrow) =>
              <option key={arrow} value={arrow}>{arrow}</option>)}
          </select>
        </Field>
        <Field label="Libellé court">
          <input value={item.label} readOnly={readOnly}
            onChange={(event) => apply({ label: event.target.value })} />
        </Field>
      </>
    );
  } else if (item.kind === 'note') {
    fields = (
      <>
        <Field label="Position">
          <select value={item.position} disabled={readOnly}
            onChange={(event) => apply({
              position: event.target.value as 'left' | 'right' | 'over'
            })}>
            <option value="left">à gauche de</option>
            <option value="right">à droite de</option>
            <option value="over">sur</option>
          </select>
        </Field>
        <NoteParticipantsField item={item} known={participantIds}
          readOnly={readOnly} onApply={props.onApply} />
        <Field label="Texte">
          <input value={item.text} readOnly={readOnly}
            onChange={(event) => apply({ text: event.target.value })} />
        </Field>
      </>
    );
  } else if (item.kind === 'block') {
    const multi = item.branches.length > 1;
    fields = (
      <>
        <Field label="Type">
          <select value={item.type} disabled={readOnly}
            onChange={(event) => apply({ type: event.target.value })}>
            {BLOCK_TYPE_CHOICES.map((type) => (
              <option key={type} value={type}
                disabled={multi
                  && ![ 'alt', 'par', 'critical' ].includes(type)}>
                {type}
              </option>
            ))}
          </select>
        </Field>
        {item.branches.map((branch, index) => (
          <Field key={index}
            label={index === 0
              ? 'Libellé'
              : `Branche ${ index + 1 }`}>
            <span className="us-branch-row">
              <input value={branch.label} readOnly={readOnly}
                onChange={(event) => {
                  const branches: Array<{ label?: string } | undefined> =
                    item.branches.map(() => undefined);
                  branches[index] = { label: event.target.value };
                  apply({ branches });
                }} />
              {index > 0 && !readOnly && (
                <button type="button"
                  title="Retirer la branche (son contenu remonte)"
                  aria-label={`Retirer la branche ${ index + 1 }`}
                  onClick={() =>
                    props.onRemoveBranch(item.id, index)}>✕</button>
              )}
            </span>
          </Field>
        ))}
        {!readOnly && (
          <div className="us-block-actions">
            <button type="button" className="us-block-action"
              disabled={![ 'alt', 'par', 'critical' ]
                .includes(item.type)}
              title="Ajoute un else / and / option vide"
              onClick={() => props.onAddBranch(item.id)}>
              Ajouter une branche</button>
            <button type="button" className="us-block-action"
              title="Retire le cadre, garde le contenu"
              onClick={() => props.onUnwrap(item.id)}>
              Retirer le cadre</button>
          </div>
        )}
      </>
    );
  } else {
    const editable = props.declared && !readOnly;
    if (!props.declared) {
      hint = 'Participant implicite : déclarez-le dans le texte pour '
        + 'modifier son type ou son libellé.';
    }
    fields = (
      <>
        <Field label="Identifiant (alias)">
          <input value={item.id} readOnly disabled />
        </Field>
        <Field label="Type">
          <select value={item.type} disabled={!editable}
            onChange={(event) => apply({ type: event.target.value })}>
            <option value="participant">participant</option>
            <option value="actor">acteur</option>
          </select>
        </Field>
        <Field label="Libellé">
          <input value={item.label} readOnly={!editable}
            onChange={(event) => apply({ label: event.target.value })} />
        </Field>
      </>
    );
  }

  return (
    <div className="urban-sequence-props" role="dialog"
      aria-label={`Propriétés — ${ KIND_LABEL[item.kind] }`}
      style={{ left: props.x, top: props.y }}>
      <header>
        <span>{KIND_LABEL[item.kind]} <code>{item.id}</code></span>
        <button type="button" className="us-close" aria-label="Fermer"
          onClick={props.onClose}>✕</button>
      </header>
      {fields}
      <DescriptionSection
        item={item}
        delegate={props.textEditor}
        readOnly={readOnly}
        onChange={props.onDescription}
      />
      {hint !== null && <div className="us-hint">{hint}</div>}
      {readOnly && <div className="us-hint">Lecture seule.</div>}
    </div>
  );
}

function View(props: {
  state: DiagramState;
  mode: 'diagram' | 'source';
  sourceText: string;
  sourceError: SourceError | null;
  readOnly: boolean;
  propsWindow: PropsWindowState | null;
  windowItem: Item | null;
  participants: Participant[];
  declared: boolean;
  textEditor: TextEditorDelegate | undefined;
  moveControls: {
    x: number; y: number; canUp: boolean; canDown: boolean;
  } | null;
  moveHint: number | null;
  wrapBar: { count: number; canWrap: boolean } | null;
  toolbox: {
    canWrapSelection: boolean;
    autonumberOn: boolean;
  } | null;
  insertHint: string | null;
  /** Rectangle du lasso en cours, en coordonnées de la zone. */
  lasso: { left: number; top: number; width: number; height: number }
    | null;
  onDiagramPointer: (event: React.PointerEvent<HTMLDivElement>) => void;
  /** Tracé d'un message en cours (flèche provisoire). */
  trace: TraceView | null;
  history: { canUndo: boolean; canRedo: boolean };
  onUndo: () => void;
  onRedo: () => void;
  /** Abscisse (scène) du repère de déplacement d'un participant. */
  partMoveX: number | null;
  /** Scène figée (tracé en cours) ; null : centrée. */
  stagePin: { left: number; top: number } | null;
  /** Zone de défilement montée / démontée (suivi de sa taille). */
  scrollRef: (element: HTMLDivElement | null) => void;
  zoom: number;
  onZoom: (action: 'in' | 'out' | 'reset' | 'fit' | 'fit-width') => void;
  /** Édition d'un libellé sur le dessin (double-clic). */
  labelEdit: LabelEditView | null;
  onLabelCommit: (value: string) => void;
  onLabelCancel: () => void;
  onDiagramDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void;
  onSourceChange: (value: string) => void;
  onDescription: (id: string, value: string) => void;
  onMove: (direction: -1 | 1) => void;
  onMoveHover: (direction: -1 | 1 | null) => void;
  onWrap: (type: string, label: string) => void;
  onToolbox: (action: 'participant' | 'actor' | 'message'
    | 'reply' | 'note' | 'block' | 'autonumber') => void;
  onUnwrap: (blockId: string) => void;
  onAddBranch: (blockId: string) => void;
  onRemoveBranch: (blockId: string, branchIndex: number) => void;
  onDiagramClick: (event: React.MouseEvent<HTMLDivElement>) => void;
  onDiagramKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
  onApply: (id: string, patch: UpdatePatch) => void;
  onCloseWindow: () => void;
}) {
  if (props.mode === 'source') {
    return (
      <div className="urban-sequence-source">
        <textarea
          value={props.sourceText}
          readOnly={props.readOnly}
          spellCheck={false}
          aria-label="Texte Mermaid du diagramme"
          onChange={(event) => props.onSourceChange(event.target.value)}
        />
        {props.sourceError !== null
          && <ErrorBanner error={props.sourceError} />}
      </div>
    );
  }
  const { state } = props;
  if (state.kind === 'error') {
    return (
      <div className="urban-sequence-error" role="alert">
        <strong>Ce diagramme ne peut pas être ouvert.</strong>
        <div>
          <code>{state.code}</code>
          {state.line !== undefined && <> (ligne {state.line})</>}
          {' — '}
          {state.message}
        </div>
        <div>Le texte source est conservé tel quel.</div>
      </div>
    );
  }
  if (state.kind === 'diagram') {
    // barre Encadrer et consigne d'insertion : dans la barre d'édition
    // quand la boîte à outils est affichée, flottantes sinon
    const wrapBar = props.wrapBar === null ? null : (
      <WrapBar
        count={props.wrapBar.count}
        canWrap={props.wrapBar.canWrap}
        onWrap={props.onWrap}
      />
    );
    const insertHint = props.insertHint === null ? null : (
      <div className="us-insert-hint">{props.insertHint}</div>
    );
    return (
      <div className="urban-sequence-diagram-wrap" tabIndex={0}
        onKeyDown={props.onDiagramKeyDown}>
        {(
          // barre du composant dans le flux, toujours présente : zoom
          // (lecture seule comprise) et, si modifiable (toolbox="none"
          // compris), édition. Elle ne recouvre jamais le dessin, ne
          // défile pas avec lui, et son espace est réservé
          <div className="us-editbar">
            <ZoomControls zoom={props.zoom} onZoom={props.onZoom} />
            {props.toolbox !== null && (
              <div className="us-history" aria-label="Historique">
                <button type="button" disabled={!props.history.canUndo}
                  title="Annuler (Ctrl+Z)" aria-label="Annuler"
                  onClick={props.onUndo}>↶</button>
                <button type="button" disabled={!props.history.canRedo}
                  title="Rétablir (Ctrl+Y)" aria-label="Rétablir"
                  onClick={props.onRedo}>↷</button>
              </div>
            )}
            {props.toolbox !== null && (
              <Toolbox
                canWrapSelection={props.toolbox.canWrapSelection}
                autonumberOn={props.toolbox.autonumberOn}
                onAction={props.onToolbox}
              />
            )}
            {insertHint}
            {!props.readOnly && (wrapBar ?? (
              <WrapBar count={0} canWrap={false} onWrap={props.onWrap} />
            ))}
          </div>
        )}
        {props.sourceError !== null
          && <ErrorBanner error={props.sourceError} />}
        <div className="urban-sequence-scroll" ref={props.scrollRef}>
          <div className="urban-sequence-diagram-zone"
            onClick={props.onDiagramClick}
            onDoubleClick={props.onDiagramDoubleClick}
            onPointerDown={props.onDiagramPointer}
            onPointerMove={props.onDiagramPointer}
            onPointerUp={props.onDiagramPointer}
            onPointerCancel={props.onDiagramPointer}
            onPointerLeave={props.onDiagramPointer}>
            {/* la scène, centrée dans la zone : le dessin et les repères
              * posés dessus (coordonnées relatives à la scène) */}
            <div className="us-stage" style={props.stagePin === null
              ? undefined
              : { margin: `${ props.stagePin.top }px 0 0 ${ props.stagePin.left }px` }}>
              <div
                className="urban-sequence-diagram"
                dangerouslySetInnerHTML={{ __html: state.svg }}
              />
              {props.moveControls !== null && (
                <MoveControls
                  x={props.moveControls.x}
                  y={props.moveControls.y}
                  canUp={props.moveControls.canUp}
                  canDown={props.moveControls.canDown}
                  onMove={props.onMove}
                  onHover={props.onMoveHover}
                />
              )}
              {props.moveHint !== null && (
                <div className="us-move-hint"
                  style={{ top: props.moveHint }} />
              )}
              {props.trace !== null && <TraceOverlay view={props.trace} />}
              {props.partMoveX !== null && (
                <div className="us-part-move"
                  style={{ left: props.partMoveX }} />
              )}
              {props.labelEdit !== null && (
                <LabelEditor key={props.labelEdit.key} view={props.labelEdit}
                  onCommit={props.onLabelCommit}
                  onCancel={props.onLabelCancel} />
              )}
            </div>
            {/* repères liés au pointeur (coordonnées relatives à la zone) */}
            {props.lasso !== null && (
              <div className="us-lasso" style={props.lasso} />
            )}
            {props.propsWindow !== null && props.windowItem !== null && (
              <PropertyWindow
                item={props.windowItem}
                participants={props.participants}
                declared={props.declared}
                readOnly={props.readOnly}
                x={props.propsWindow.x}
                y={props.propsWindow.y}
                textEditor={props.textEditor}
                onApply={props.onApply}
                onDescription={props.onDescription}
                onUnwrap={props.onUnwrap}
                onAddBranch={props.onAddBranch}
                onRemoveBranch={props.onRemoveBranch}
                onClose={props.onCloseWindow}
              />
            )}
          </div>
        </div>
      </div>
    );
  }
  if (state.kind === 'empty-diagram') {
    return (
      <div className="urban-sequence-empty">
        Diagramme vide — ajoutez des participants et des messages au
        texte Mermaid (<code>setSource</code> ou vue source).
      </div>
    );
  }
  return (
    <div className="urban-sequence-waiting">
      <strong>&lt;urban-sequence&gt;</strong>
      <span>
        Éditeur de diagrammes de séquence — chargez un diagramme avec
        <code> setSource(&#123; mermaid &#125;)</code>.
      </span>
    </div>
  );
}

const measure = createMeasurer();

/**
 * `<urban-sequence>` — éditeur de diagrammes de séquence stockés en
 * Mermaid pur (`.mmd`) plus une annexe `.extend.yaml`.
 *
 * La surface publique est figée par `docs/contrat.yaml`. En place :
 * `setSource` / `getSource` / `getModel` (réécriture sans perte),
 * `update(id, patch)`, le dessin SVG maison (`getDiagramSvg`,
 * `data-item-id` sur chaque élément), la vue source
 * (`view="diagram|source"`) et la sélection : clic (simple,
 * Ctrl/Cmd, Maj pour une plage, Échap pour désélectionner),
 * événement annulable `urban-sequence-select` (`items`, `apply`),
 * `select(cle)` / `getSelection()`, `search(texte)` (délégué
 * `search`), petite fenêtre de propriétés intégrée (l'hôte l'empêche
 * par `preventDefault()` et affiche son propre composant).
 */
export class UrbanSequenceElement extends HTMLElement {
  static readonly observedAttributes = [
    'view', 'readonly', 'toolbox', 'undo-depth', 'participant-gap', 'zoom'
  ];

  #container: HTMLDivElement;
  #root: Root | null = null;
  #state: DiagramState = { kind: 'empty' };
  #doc: SequenceDocument | null = null;
  #rawMermaid = '';
  #rawExtend: SequenceExtend = emptyExtend();
  /** Texte de la vue source, possiblement invalide, jamais perdu. */
  #pendingSource: string | null = null;
  #sourceError: SourceError | null = null;
  #applyTimer: ReturnType<typeof setTimeout> | null = null;
  #emittedOrphans = new Set<string>();
  #selection: string[] = [];
  #anchor: string | null = null;
  #propsWindow: PropsWindowState | null = null;
  #lastLayout: Layout | null = null;
  #delegates: UrbanSequenceDelegates = {};
  #moveHint: number | null = null;
  #pendingInsert: {
    arrow: ArrowKind;
    step: 'from' | 'to';
    from?: string;
  } | null = null;
  /** Lasso : point de départ (coordonnées écran) puis rectangle
   * courant une fois le seuil de glissement franchi. */
  #lassoStart: {
    x: number; y: number; pointerId: number; additive: boolean;
  } | null = null;
  #lassoClient: { x1: number; y1: number; x2: number; y2: number }
    | null = null;
  #lassoView: { left: number; top: number; width: number; height: number }
    | null = null;
  #lassoFrame = 0;
  /** Le clic qui suit un lasso ne doit pas désélectionner. */
  #suppressClick = false;
  /** Élément survolé (celui qu'un clic sélectionnerait). */
  #hoverId: string | null = null;
  /** Historique (contrat : comportements.annulation) : états
   * complets (Mermaid + annexe) avant chaque modification. */
  #undoStack: SequenceSource[] = [];
  #redoStack: SequenceSource[] = [];
  /** État courant tel qu'enregistré (après la dernière modification). */
  #snapshot: SequenceSource | null = null;
  #lastOrigin: 'edit' | 'source' = 'edit';
  #lastRecordAt = 0;
  #restoring = false;
  /** Barre d'activation sélectionnée (rang dans la mise en page). */
  #selectedBar: number | null = null;
  /** Libellé en cours d'édition sur le dessin (double-clic). */
  #labelEdit: LabelEditState | null = null;
  /** Zoom (contrat : zoom) : échelle d'affichage et mode (ajusté à la
   * largeur / à tout, tant que l'utilisateur ne choisit pas un niveau). */
  #scale = 1;
  /** Icônes de l'hôte (contrat : icons), catalogue brut et assaini. */
  #iconCatalog: Record<string, string> = {};
  #icons: Map<string, PreparedIcon> = new Map();
  /** Styles des messages imposés par l'hôte, par type d'objet lié
   * (contrat : setReferenceStyles) ; jamais enregistrés. */
  #messageStyles: MessageStyles = new Map();
  #zoomMode: ZoomMode = 'fixed';
  /** Dernier niveau / mode annoncé par urban-sequence-zoom. */
  #reportedZoom: { zoom: number; mode: ZoomMode } = { zoom: 1, mode: 'fixed' };
  #resizeObserver: ResizeObserver | null = null;
  /** Zone de défilement montée (null hors du dessin). */
  #scroller: HTMLDivElement | null = null;
  /** Dernier clic simple sur la boîte d'un participant : un second
   * appui maintenu juste après (double-clic) le déplace. */
  #lastBoxClick: { id: string; at: number; x: number; y: number } | null
    = null;
  #partMove: PartMoveState | null = null;
  #partMoveX: number | null = null;
  #partMoveEscape: ((event: KeyboardEvent) => void) | null = null;
  #historyEmitted = { canUndo: false, canRedo: false };
  /** Tracé d'un message en cours (appui sur un participant). */
  #trace: TraceState | null = null;
  /** Position de la scène figée pendant un tracé (px dans la zone) ;
   * null : centrée par la mise en page. */
  #stagePin: { left: number; top: number } | null = null;
  #traceView: TraceView | null = null;
  #traceEscape: ((event: KeyboardEvent) => void) | null = null;
  /** Mise en page avec la ligne fantôme, et la place qu'elle occupe. */
  #traceLayout: Layout | null = null;
  #tracePlaceKey: string | null = null;
  #tracePlace: (InsertPlace & { after?: string }) | null = null;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = COMPONENT_CSS;
    shadow.appendChild(style);
    this.#container = document.createElement('div');
    this.#container.className = 'urban-sequence-container';
    shadow.appendChild(this.#container);
    // Ctrl/Cmd + molette (et pincement) : zoom autour du pointeur ; la
    // molette seule fait défiler (écouteur non passif pour l'empêcher)
    this.#container.addEventListener('wheel', (event) => {
      if ((event.ctrlKey || event.metaKey) && this.#doc !== null
        && (event.target as Element).closest('.urban-sequence-scroll')
          !== null) {
        event.preventDefault();
        const unit = event.deltaMode === 1 ? 16 : 1;
        this.#setScale(this.#scale * Math.exp(-event.deltaY * unit * 0.0015),
          { clientX: event.clientX, clientY: event.clientY });
      }
    }, { passive: false });
    if (typeof ResizeObserver !== 'undefined') {
      this.#resizeObserver = new ResizeObserver(() => {
        if (this.#zoomMode !== 'fixed') {
          this.fit(this.#zoomMode);
        }
      });
    }
  }

  connectedCallback(): void {
    if (!this.#root) {
      this.#root = createRoot(this.#container);
    }
    this.#resizeObserver?.observe(this);
    if (this.#scroller !== null) {
      this.#resizeObserver?.observe(this.#scroller, { box: 'border-box' });
    }
    this.#render();
  }

  disconnectedCallback(): void {
    this.#resizeObserver?.disconnect();
  }

  /** La zone de défilement est suivie en plus de l'élément : elle
   * change de taille sans lui quand la barre d'édition change de
   * hauteur (polices chargées, retour à la ligne). Boîte bordure
   * comprise : une barre de défilement qui apparaît ne relance pas un
   * ajustement (pas d'oscillation). Champ fléché : identité stable
   * pour React, appelé seulement au montage / démontage. */
  #scrollRef = (element: HTMLDivElement | null): void => {
    if (element === this.#scroller) {
      return;
    }
    if (this.#scroller !== null) {
      this.#resizeObserver?.unobserve(this.#scroller);
    }
    this.#scroller = element;
    if (element !== null && this.isConnected) {
      this.#resizeObserver?.observe(element, { box: 'border-box' });
    }
  };

  attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null
  ): void {
    if (oldValue === newValue) {
      return;
    }
    if (name === 'zoom') {
      this.#applyZoomAttribute();
      return;
    }
    if (name === 'participant-gap') {
      this.#refreshDiagram(); // nouvelle mise en page, sélection gardée
      return;
    }
    if (name === 'undo-depth') {
      const excess = this.#undoStack.length - this.undoDepth;
      if (excess > 0) {
        this.#undoStack.splice(0, excess);
        this.#emitHistory();
      }
    }
    if (name === 'view' && this.view === 'diagram') {
      // retour au dessin : appliquer tout de suite le texte en cours
      this.#flushApply();
    }
    this.#render();
  }

  #windowItem(): Item | null {
    if (this.#propsWindow === null || this.#doc === null) {
      return null;
    }
    const model = this.#doc.getModel();
    const id = this.#propsWindow.id;
    return model.items.find((item) => item.id === id)
      ?? model.participants.find((participant) => participant.id === id)
      ?? null;
  }

  #render(): void {
    const mode = this.view;
    this.#container.classList.toggle('us-mode-source', mode === 'source');
    this.#container.classList.toggle('us-has-diagram',
      mode === 'diagram' && this.#state.kind === 'diagram');
    const windowItem = this.#windowItem();
    const model = this.#doc?.getModel() ?? null;
    this.#root?.render(
      <View
        state={this.#state}
        mode={mode}
        sourceText={this.#sourceText()}
        sourceError={this.#sourceError}
        readOnly={this.readonly}
        propsWindow={windowItem === null ? null : this.#propsWindow}
        windowItem={windowItem}
        participants={model?.participants ?? []}
        declared={windowItem !== null && this.#doc !== null
          && (windowItem.kind !== 'participant'
            || this.#doc.isDeclaredParticipant(windowItem.id))}
        textEditor={this.#delegates.textEditor}
        moveControls={this.#moveControls()}
        moveHint={this.#moveHint === null
          ? null : this.#moveHint * this.#scale}
        wrapBar={this.#wrapBar()}
        toolbox={this.#doc !== null && !this.readonly
          && this.toolbox === 'default'
          ? {
            canWrapSelection: this.#selection.length > 0
              && this.#doc.canWrap(this.#selection),
            autonumberOn: this.getModel().autonumber !== false
          }
          : null}
        insertHint={this.#pendingInsert === null
          ? null
          : (this.#pendingInsert.step === 'from'
            ? 'Cliquez l\u2019émetteur (ligne de vie) — Échap pour annuler'
            : 'Cliquez le destinataire — Échap pour annuler')}
        onSourceChange={(value) => this.#onSourceChange(value)}
        onDescription={(id, value) => this.#setDescription(id, value)}
        onWrap={(type, label) => this.wrap(this.#selection, type, label)}
        onToolbox={(action) => this.#toolboxAction(action)}
        onUnwrap={(blockId) => this.unwrap(blockId)}
        onAddBranch={(blockId) => this.addBranch(blockId, '')}
        onRemoveBranch={(blockId, branchIndex) =>
          this.#removeBranch(blockId, branchIndex)}
        onMove={(direction) => this.#moveSelected(direction)}
        onMoveHover={(direction) => {
          this.#moveHint = direction === null
            ? null
            : this.#hintFor(this.#selection[0], direction);
          this.#render();
        }}
        lasso={this.#lassoView}
        trace={this.#traceView}
        history={{ canUndo: this.canUndo, canRedo: this.canRedo }}
        partMoveX={this.#partMoveX}
        stagePin={this.#stagePin}
        scrollRef={this.#scrollRef}
        zoom={this.#scale}
        onZoom={(action) => {
          if (action === 'in') {
            this.zoomIn();
          } else if (action === 'out') {
            this.zoomOut();
          } else if (action === 'reset') {
            this.zoomTo(1);
          } else {
            this.fit(action);
          }
        }}
        labelEdit={this.#labelEdit === null ? null : this.#labelEdit.view}
        onLabelCommit={(value) => this.#commitLabel(value)}
        onLabelCancel={() => {
          this.#labelEdit = null;
          this.#render();
        }}
        onDiagramDoubleClick={(event) => this.#onDiagramDoubleClick(event)}
        onUndo={() => this.undo()}
        onRedo={() => this.redo()}
        onDiagramPointer={(event) => this.#onDiagramPointer(event)}
        onDiagramClick={(event) => this.#onDiagramClick(event)}
        onDiagramKeyDown={(event) => this.#onDiagramKeyDown(event)}
        onApply={(id, patch) => this.update(id, patch)}
        onCloseWindow={() => {
          this.#propsWindow = null;
          this.#render();
        }}
      />
    );
  }

  #sourceText(): string {
    if (this.#pendingSource !== null) {
      return this.#pendingSource;
    }
    if (this.#doc !== null) {
      return this.#doc.write();
    }
    return this.#rawMermaid;
  }

  #emitError(detail: ErrorDetail): void {
    this.dispatchEvent(new CustomEvent(ERROR_EVENT, {
      detail,
      bubbles: true,
      composed: true
    }));
  }

  #emitChange(origin: 'edit' | 'source' = 'edit'): void {
    if (this.#doc === null) {
      return;
    }
    const source = this.#doc.getSource();
    if (!this.#restoring) {
      this.#record(source, origin);
    }
    this.dispatchEvent(new CustomEvent(CHANGE_EVENT, {
      detail: source,
      bubbles: true,
      composed: true
    }));
  }

  // ---------------------------------------------------- historique

  /** Enregistre une modification : l'état d'avant part dans la pile
   * « annuler ». Une rafale de frappe dans la vue source compte pour
   * une seule action. */
  #record(next: SequenceSource, origin: 'edit' | 'source'): void {
    const previous = this.#snapshot;
    if (previous !== null && previous.mermaid === next.mermaid
      && JSON.stringify(previous.extend) === JSON.stringify(next.extend)) {
      return; // rien n'a changé
    }
    const now = Date.now();
    const merge = origin === 'source' && this.#lastOrigin === 'source'
      && now - this.#lastRecordAt < SOURCE_BURST_MS
      && this.#undoStack.length > 0;
    if (!merge && previous !== null) {
      this.#undoStack.push(previous);
      const excess = this.#undoStack.length - this.undoDepth;
      if (excess > 0) {
        this.#undoStack.splice(0, excess);
      }
    }
    this.#redoStack = [];
    this.#snapshot = next;
    this.#lastOrigin = origin;
    this.#lastRecordAt = now;
    this.#emitHistory();
  }

  /** Nouveau document (setSource, import) : l'historique repart de
   * zéro. */
  #resetHistory(): void {
    this.#undoStack = [];
    this.#redoStack = [];
    this.#snapshot = this.#doc === null ? null : this.#doc.getSource();
    this.#lastOrigin = 'edit';
    this.#emitHistory();
  }

  #emitHistory(): void {
    const detail: HistoryDetail = {
      canUndo: this.canUndo,
      canRedo: this.canRedo
    };
    if (detail.canUndo === this.#historyEmitted.canUndo
      && detail.canRedo === this.#historyEmitted.canRedo) {
      return;
    }
    this.#historyEmitted = detail;
    this.dispatchEvent(new CustomEvent(HISTORY_EVENT, {
      detail: { ...detail },
      bubbles: true,
      composed: true
    }));
    this.#render();
  }

  /** Remet le diagramme dans un état enregistré, sans l'enregistrer. */
  #restore(state: SequenceSource): void {
    const parsed = parseSequence(state.mermaid);
    if (!parsed.ok) {
      return; // ne peut pas arriver : l'état a été écrit par le composant
    }
    this.#doc = new SequenceDocument(parsed, cloneExtend(state.extend));
    this.#rawMermaid = state.mermaid;
    this.#rawExtend = cloneExtend(state.extend);
    this.#pendingSource = null;
    this.#sourceError = null;
    this.#selection = this.#selection
      .filter((id) => this.#modelIds().has(id));
    if (this.#propsWindow !== null
      && !this.#modelIds().has(this.#propsWindow.id)) {
      this.#propsWindow = null;
    }
    this.#snapshot = state;
    this.#refreshDiagram();
    this.#restoring = true;
    try {
      this.#emitChange();
    } finally {
      this.#restoring = false;
    }
    this.#emitHistory();
  }

  /** Annule la dernière modification (contrat : undo). */
  undo(): void {
    if (this.readonly) {
      this.#guardWrite(); // READONLY
    }
    this.#flushApply();
    const previous = this.#undoStack.pop();
    if (previous === undefined || this.#snapshot === null) {
      return;
    }
    this.#redoStack.push(this.#snapshot);
    this.#restore(previous);
  }

  /** Rétablit la dernière modification annulée (contrat : redo). */
  redo(): void {
    if (this.readonly) {
      this.#guardWrite(); // READONLY
    }
    const next = this.#redoStack.pop();
    if (next === undefined || this.#snapshot === null) {
      return;
    }
    this.#undoStack.push(this.#snapshot);
    this.#restore(next);
  }

  /** Une annulation est possible (contrat : canUndo). */
  get canUndo(): boolean {
    return this.#undoStack.length > 0;
  }

  /** Un rétablissement est possible (contrat : canRedo). */
  get canRedo(): boolean {
    return this.#redoStack.length > 0;
  }

  // --------------------------------------------------------- zoom

  /** Niveau de zoom courant (contrat : zoom ; 1 = 100 %). L'écriture
   * accepte un nombre, « fit », « fit-width » ou « fit-all » (attribut
   * zoom). */
  get zoom(): number {
    return this.#scale;
  }

  set zoom(value: number | 'fit' | 'fit-width' | 'fit-all') {
    this.setAttribute('zoom', String(value));
  }

  /** Palier suivant (contrat : zoomIn). */
  zoomIn(): void {
    const next = ZOOM_LEVELS.find((level) => level > this.#scale + 1e-6);
    this.#setScale(next ?? ZOOM_MAX);
  }

  /** Palier précédent (contrat : zoomOut). */
  zoomOut(): void {
    const previous = [ ...ZOOM_LEVELS ].reverse()
      .find((level) => level < this.#scale - 1e-6);
    this.#setScale(previous ?? ZOOM_MIN);
  }

  /** Niveau donné, borné à 25 %–400 % (contrat : zoomTo). */
  zoomTo(level: number): void {
    if (Number.isFinite(level) && level > 0) {
      this.#setScale(level);
    }
  }

  /** Ajuste le zoom à la zone (contrat : fit). Sans argument (ou
   * « fit ») : le plus grand niveau où tout le dessin tient, borné à
   * FIT_MIN–FIT_MAX pour rester lisible, dessin au milieu ; plus grand
   * que la zone même au plancher : centré en largeur, montré depuis le
   * haut. « width » / « fit-width » : à la largeur ; « all » /
   * « fit-all » : tout le dessin, sans bornes de lisibilité. Le mode
   * tient au redimensionnement tant qu'aucun niveau n'est choisi. */
  fit(mode?: 'fit' | 'width' | 'all' | 'fit-width' | 'fit-all'): void {
    const wanted: ZoomMode = mode === 'all' || mode === 'fit-all' ? 'fit-all'
      : mode === 'width' || mode === 'fit-width' ? 'fit-width' : 'fit';
    const layout = this.#lastLayout;
    const scroller = this.shadowRoot
      ?.querySelector('.urban-sequence-scroll') as HTMLElement | null;
    this.#zoomMode = wanted;
    if (layout === null || scroller === null
      || scroller.clientWidth === 0) {
      return; // appliqué au prochain dessin
    }
    // la scène ajoute MOVE_GUTTER de chaque côté ; 8 px de jeu pour
    // l'arrondi du niveau
    const byWidth = (scroller.clientWidth - 2 * MOVE_GUTTER - 8)
      / layout.width;
    const byHeight = (scroller.clientHeight - 8) / layout.height;
    const scale = wanted === 'fit-width' ? byWidth
      : wanted === 'fit-all' ? Math.min(byWidth, byHeight)
        : Math.min(FIT_MAX, Math.max(FIT_MIN, Math.min(byWidth, byHeight)));
    this.#setScale(scale, undefined, wanted);
    if (wanted === 'fit') {
      // au milieu : la scène est centrée par la mise en page tant
      // qu'elle tient ; plus grande, on montre le milieu en largeur et
      // le haut du dessin
      scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2;
      scroller.scrollTop = 0;
    }
  }

  #applyZoomAttribute(): void {
    const raw = (this.getAttribute('zoom') ?? '').trim();
    if (raw === 'fit' || raw === 'fit-width' || raw === 'fit-all') {
      this.fit(raw);
    } else if (raw !== '' && Number.isFinite(Number(raw))) {
      this.zoomTo(Number(raw));
    }
  }

  /** Change l'échelle ; `anchor` (point écran) reste sous le pointeur,
   * sinon le centre de la zone visible. */
  #setScale(value: number,
    anchor?: { clientX: number; clientY: number },
    mode: ZoomMode = 'fixed'): void {
    const scale = Math.round(
      Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value)) * 1000) / 1000;
    this.#zoomMode = mode;
    if (scale === this.#scale) {
      this.#reportZoom(); // le mode seul a pu changer
      return;
    }
    const scroller = this.shadowRoot
      ?.querySelector('.urban-sequence-scroll') as HTMLElement | null;
    const svgBefore = scroller?.querySelector('svg') ?? null;
    let point: { x: number; y: number; clientX: number; clientY: number }
      | null = null;
    if (scroller !== null && svgBefore !== null) {
      const view = scroller.getBoundingClientRect();
      const clientX = anchor?.clientX ?? view.left + view.width / 2;
      const clientY = anchor?.clientY ?? view.top + view.height / 2;
      const origin = svgBefore.getBoundingClientRect();
      point = {
        x: (clientX - origin.left) / this.#scale,
        y: (clientY - origin.top) / this.#scale,
        clientX,
        clientY
      };
    }
    this.#scale = scale;
    flushSync(() => this.#refreshDiagram(false));
    const svgAfter = scroller?.querySelector('svg') ?? null;
    if (scroller !== null && svgAfter !== null && point !== null) {
      const origin = svgAfter.getBoundingClientRect();
      scroller.scrollLeft += origin.left + point.x * scale - point.clientX;
      scroller.scrollTop += origin.top + point.y * scale - point.clientY;
    }
    this.#reportZoom();
  }

  /** urban-sequence-zoom quand le niveau ou le mode diffère du dernier
   * annoncé (contrat : evenements.urban-sequence-zoom). */
  #reportZoom(): void {
    if (this.#reportedZoom.zoom === this.#scale
      && this.#reportedZoom.mode === this.#zoomMode) {
      return;
    }
    this.#reportedZoom = { zoom: this.#scale, mode: this.#zoomMode };
    this.dispatchEvent(new CustomEvent(ZOOM_EVENT, {
      detail: { ...this.#reportedZoom },
      bubbles: true,
      composed: true
    }));
  }

  /** Options de mise en page de l'hôte : écart et icônes. */
  #layoutOptions(): LayoutOptions {
    return {
      participantGap: this.participantGap,
      iconNames: new Set(this.#icons.keys())
    };
  }

  /** Catalogue d'icônes de participants fourni par l'hôte (contrat :
   * icons) : { nom: '<svg …>…</svg>' }. Un participant dont l'annexe
   * porte « icon: nom » est dessiné avec l'icône ; nom inconnu ou
   * catalogue absent : dessin par défaut. SVG assaini à l'entrée. */
  get icons(): Record<string, string> {
    return { ...this.#iconCatalog };
  }

  set icons(value: Record<string, string> | null) {
    this.#iconCatalog = { ...(value ?? {}) };
    this.#icons = prepareIcons(this.#iconCatalog);
    this.#refreshDiagram();
  }

  /**
   * Style du trait des messages selon le type de leur objet lié
   * (contrat : setReferenceStyles) : remplace toute la table ; {} :
   * rien d'imposé. Un message dont la référence (valide) a pour type
   * une clé de la table prend ce style ; un champ absent garde le trait
   * de la flèche Mermaid. Valeurs invalides ignorées champ par champ,
   * avec un avertissement en console, sans exception. Permis avant
   * l'ajout au document et en lecture seule ; visible tout de suite ;
   * jamais enregistré (ni .mmd, ni annexe) ; n'émet rien.
   */
  setReferenceStyles(styles: Record<string, MessageStyle>): void {
    this.#messageStyles = sanitizeMessageStyles(styles, (message) =>
      console.warn(`urban-sequence : setReferenceStyles — ${ message }`));
    this.#refreshDiagram(false);
  }

  /** La table retenue par setReferenceStyles (valeurs valides
   * seulement), en copie (contrat : getReferenceStyles). */
  getReferenceStyles(): Record<string, MessageStyle> {
    return messageStylesObject(this.#messageStyles);
  }

  /** Écart minimal entre deux participants voisins, bord à bord, en
   * px (contrat : participantGap, attribut participant-gap) ; défaut 42
   * ; valeur invalide → défaut. Les libellés longs élargissent
   * toujours l'espace. */
  get participantGap(): number {
    const raw = this.getAttribute('participant-gap');
    const value = raw === null || raw.trim() === '' ? NaN : Number(raw);
    return Number.isFinite(value) && value >= 0
      ? value
      : DEFAULT_PARTICIPANT_GAP;
  }

  set participantGap(value: number) {
    this.setAttribute('participant-gap', String(value));
  }

  /** Nombre d'actions annulables (contrat : undoDepth, attribut
   * undo-depth) ; 0 = pas d'historique ; invalide → 100. */
  get undoDepth(): number {
    const raw = this.getAttribute('undo-depth');
    const value = raw === null ? NaN : Number(raw);
    return Number.isInteger(value) && value >= 0 ? value : DEFAULT_UNDO_DEPTH;
  }

  set undoDepth(value: number) {
    this.setAttribute('undo-depth', String(value));
  }

  /** Avertissements d'un parse réussi + orphelins nouveaux. */
  #emitWarnings(parsed: ParseSuccess): void {
    for (const warning of parsed.warnings) {
      this.#emitError({
        code: warning.code,
        message: warning.message,
        line: warning.line,
        id: warning.id
      });
    }
    if (this.#doc === null) {
      return;
    }
    for (const orphan of this.#doc.orphans()) {
      if (!this.#emittedOrphans.has(orphan.id)) {
        this.#emittedOrphans.add(orphan.id);
        this.#emitError({
          code: 'ORPHAN_ITEM',
          message: orphan.message,
          id: orphan.id
        });
      }
    }
  }

  /** Reconstruit le dessin ; `recompute` false réutilise la mise en
   * page (changement de sélection seul). */
  #refreshDiagram(recompute = true): void {
    if (this.#doc === null) {
      return;
    }
    if (recompute || this.#lastLayout === null) {
      this.#lastLayout = layoutDiagram(
        this.#doc.getRenderModel(), effectiveFontFamily(this), measure,
        this.#layoutOptions());
    }
    this.#state = this.#lastLayout === null
      ? { kind: 'empty-diagram' }
      : {
        kind: 'diagram',
        svg: renderSvg(this.#lastLayout, livePalette(),
          new Set(this.#selection), this.#scale,
          {
            icons: this.#icons,
            selectedActivation: this.#selectedBar,
            messageStyles: this.#messageStyles
          })
      };
    this.#render();
  }

  // ---------------------------------------------------- déplacement

  /** Position de la forme d'un item dans la mise en page. */
  #shapeAnchor(id: string): { x: number; y: number } | null {
    const layout = this.#lastLayout;
    if (layout === null) {
      return null;
    }
    const message = layout.messages.find((shape) => shape.id === id);
    if (message !== undefined) {
      return {
        x: Math.min(message.fromX, message.toX),
        y: message.y
      };
    }
    const note = layout.notes.find((shape) => shape.id === id);
    if (note !== undefined) {
      return { x: note.x, y: note.y };
    }
    const block = layout.blocks.find((shape) => shape.id === id);
    if (block !== undefined) {
      return { x: block.x, y: block.y };
    }
    return null;
  }

  /** Boutons ▲ ▼ : visibles pour une sélection simple déplaçable. */
  #moveControls(): {
    x: number; y: number; canUp: boolean; canDown: boolean;
  } | null {
    if (this.#doc === null || this.readonly
      || this.#selection.length !== 1) {
      return null;
    }
    const id = this.#selection[0];
    const anchor = this.#shapeAnchor(id);
    if (anchor === null) {
      return null; // participant ou introuvable
    }
    return {
      // à gauche de l'élément, dans la marge réservée : le dessin est
      // décalé de MOVE_GUTTER dans la scène
      x: Math.max(2, anchor.x * this.#scale + MOVE_GUTTER - 44),
      y: Math.max(2, anchor.y * this.#scale - 9),
      canUp: this.#doc.planMove(id, -1) !== null,
      canDown: this.#doc.planMove(id, 1) !== null
    };
  }

  /** Ordonnée (dans le dessin) où l'élément atterrirait. */
  #hintFor(id: string | undefined, direction: -1 | 1): number | null {
    if (id === undefined || this.#doc === null
      || this.#lastLayout === null) {
      return null;
    }
    const plan = this.#doc.planMove(id, direction);
    if (plan === null) {
      return null;
    }
    const layout = this.#lastLayout;
    if (plan.kind === 'swap') {
      return this.#shapeAnchor(plan.refId)?.y ?? null;
    }
    const block = layout.blocks.find((shape) => shape.id === plan.refId);
    if (block === undefined) {
      return null;
    }
    if (plan.kind === 'exit') {
      return direction === -1 ? block.y - 3 : block.y + block.h + 3;
    }
    if (plan.kind === 'enter') {
      return direction === -1 ? block.y + block.h - 6 : block.y + 24;
    }
    // branch : fin de la branche cible en montant, début en
    // descendant — les séparateurs encadrent les branches
    const target = plan.branchIndex as number;
    if (direction === -1) {
      const separator = block.separators[target];
      return separator !== undefined
        ? separator.y - 4
        : block.y + block.h - 6;
    }
    const separator = block.separators[target - 1];
    return separator !== undefined
      ? separator.y + 20
      : block.y + 24;
  }

  /** Déplace la sélection simple (boutons et flèches clavier). */
  #moveSelected(direction: -1 | 1): void {
    if (this.#selection.length !== 1) {
      return;
    }
    this.#moveHint = null;
    if (direction === -1) {
      this.moveUp(this.#selection[0]);
    } else {
      this.moveDown(this.#selection[0]);
    }
  }

  #moveItem(id: string, direction: -1 | 1): void {
    if (this.readonly) {
      const error = new UrbanSequenceError(
        'READONLY',
        'déplacement demandé alors que readonly',
        { id });
      this.#emitError({ code: error.code, message: error.message, id });
      throw error;
    }
    if (this.#doc === null) {
      const error = new UrbanSequenceError(
        'UNKNOWN_ID',
        `aucun diagramme chargé : « ${ id } » est inconnu`,
        { id });
      this.#emitError({ code: error.code, message: error.message, id });
      throw error;
    }
    try {
      if (direction === -1) {
        this.#doc.moveUp(id);
      } else {
        this.#doc.moveDown(id);
      }
    } catch (error) {
      if (error instanceof UrbanSequenceError) {
        this.#emitError({
          code: error.code,
          message: error.message,
          id: error.id
        });
      }
      throw error;
    }
    // l'élément reste sélectionné ; la numérotation suit le modèle
    this.#pendingSource = null;
    this.#sourceError = null;
    this.#refreshDiagram();
    this.#emitChange();
  }

  /** Monte l'élément d'un cran (contrat : moveUp). */
  moveUp(id: string): void {
    this.#moveItem(id, -1);
  }

  /** Descend l'élément d'un cran (contrat : moveDown). */
  moveDown(id: string): void {
    this.#moveItem(id, 1);
  }

  // ------------------------------------------- insertion / suppression

  /**
   * Importe un Mermaid écrit ailleurs (contrat : importMermaid) →
   * `{ warnings }`. Différences avec setSource : l'annexe repart de
   * zéro, les identifiants manquants sont écrits tout de suite (le
   * diagramme importé est considéré comme modifié), et le résultat
   * liste ce qui n'est pas éditable au dessin (lignes inconnues
   * conservées). Un texte qui n'est pas un sequenceDiagram lève
   * `NOT_SEQUENCE` sans remplacer le diagramme courant.
   */
  importMermaid(text: string): {
    warnings: Array<{ message: string; code?: string; line?: number }>;
  } {
    // valable aussi sur un élément vierge : seul readonly bloque
    if (this.readonly) {
      const error = new UrbanSequenceError(
        'READONLY', 'import demandé alors que readonly');
      this.#emitError({ code: error.code, message: error.message });
      throw error;
    }
    const parsed = parseSequence(text);
    if (!parsed.ok) {
      const error = new UrbanSequenceError(
        parsed.error.code, parsed.error.message,
        { line: parsed.error.line });
      this.#emitError({
        code: parsed.error.code,
        message: parsed.error.message,
        line: parsed.error.line
      });
      throw error;
    }
    const doc = new SequenceDocument(parsed, emptyExtend());
    doc.touch(); // les identifiants manquants s'écrivent tout de suite
    this.#doc = doc;
    this.#rawMermaid = text;
    this.#rawExtend = emptyExtend();
    this.#pendingSource = null;
    this.#sourceError = null;
    this.#emittedOrphans = new Set();
    this.#selection = [];
    this.#anchor = null;
    this.#propsWindow = null;
    this.#refreshDiagram();
    this.#emitWarnings(parsed);
    this.#emitChange();
    this.#resetHistory(); // autre document : l'historique repart de zéro

    const warnings: Array<{
      message: string; code?: string; line?: number;
    }> = parsed.warnings.map((warning) => ({
      message: warning.message,
      code: warning.code,
      line: warning.line
    }));
    const collectUnknown = (rows: ReturnType<
      SequenceDocument['getRenderModel']>['rows']) => {
      for (const row of rows) {
        if (row.kind === 'unknown') {
          warnings.push({
            message: 'ligne conservée telle quelle, non éditable au '
              + `dessin : « ${ row.text } »`
          });
        } else if (row.kind === 'block') {
          for (const branch of row.branches) {
            collectUnknown(branch.rows);
          }
        }
      }
    };
    collectUnknown(doc.getRenderModel().rows);
    return { warnings };
  }

  /**
   * Convertit un diagramme de séquence PlantUML en Mermaid puis le
   * charge (contrat : importPlantUml) → `{ warnings }` — les
   * avertissements PLANTUML_UNSUPPORTED (ligne, motif) suivis de
   * ceux de l'import Mermaid. `PLANTUML_PARSE_ERROR` : le diagramme
   * courant n'est pas remplacé.
   */
  importPlantUml(text: string): {
    warnings: Array<{ message: string; code?: string; line?: number }>;
  } {
    if (this.readonly) {
      const error = new UrbanSequenceError(
        'READONLY', 'import demandé alors que readonly');
      this.#emitError({ code: error.code, message: error.message });
      throw error;
    }
    let converted: ReturnType<typeof fromPlantUml>;
    try {
      converted = fromPlantUml(text);
    } catch (error) {
      if (error instanceof UrbanSequenceError) {
        this.#emitError({
          code: error.code,
          message: error.message,
          line: error.line
        });
      }
      throw error;
    }
    for (const warning of converted.warnings) {
      this.#emitError({
        code: warning.code,
        message: warning.message,
        line: warning.line
      });
    }
    const result = this.importMermaid(converted.mermaid);
    return {
      warnings: [ ...converted.warnings, ...result.warnings ]
    };
  }

  /** → PlantUML du diagramme courant (contrat : exportPlantUml) ;
   * correspondances et pertes documentées au README. */
  exportPlantUml(): string {
    return plantUmlOfModel(this.#doc?.getRenderModel()
      ?? { title: null, autonumber: false, participants: [], rows: [] });
  }

  /** → le Mermaid courant (contrat : exportMermaid) ;
   * `withIds: false` retire les commentaires « %% @id ». */
  exportMermaid(options: { withIds?: boolean; withTypes?: boolean } = {})
    : string {
    if (this.#doc === null) {
      return this.#rawMermaid;
    }
    // withTypes : une icône dont le nom est un type de participant de
    // Mermaid 11 (database, queue…) s'exporte en @{ "type" : … }
    const types = new Map<string, string>();
    if (options.withTypes) {
      for (const participant of this.#doc.getModel().participants) {
        const icon = String(participant.extend?.icon ?? '').toLowerCase();
        if (MERMAID_PARTICIPANT_TYPES.has(icon)) {
          types.set(participant.id, icon);
        }
      }
    }
    return this.#doc.exportMermaid(options.withIds ?? true, { types });
  }

  /** Active, règle ou retire la numérotation automatique (contrat :
   * setAutonumber) : false | true | { start, step }. */
  setAutonumber(value: false | true | { start: number; step: number }):
  void {
    const doc = this.#guardWrite();
    doc.setAutonumber(value);
    this.#afterStructuralChange();
  }

  /** Insère une déclaration de participant (contrat). */
  insertParticipant(options: {
    id: string;
    label?: string;
    type?: 'participant' | 'actor';
    index?: number;
  }): void {
    const doc = this.#guardWrite(options?.id);
    doc.insertParticipant(options);
    this.#afterStructuralChange();
    this.#applySelection([ options.id ], { emit: true });
  }

  /** Insère un message (contrat) — after = id, sinon à la fin. */
  insertMessage(options: {
    from: string;
    to: string;
    label?: string;
    arrow?: ArrowKind;
    after?: string;
  }): void {
    const doc = this.#guardWrite();
    let id: string;
    try {
      id = doc.insertMessage(options);
    } catch (error) {
      if (error instanceof UrbanSequenceError) {
        this.#emitError({
          code: error.code, message: error.message, id: error.id
        });
      }
      throw error;
    }
    this.#afterStructuralChange();
    this.#applySelection([ id ], { emit: true });
  }

  /** Insère une note (contrat). */
  insertNote(options: {
    position: 'left' | 'right' | 'over';
    participants: string[];
    text?: string;
    after?: string;
  }): void {
    const doc = this.#guardWrite();
    let id: string;
    try {
      id = doc.insertNote(options);
    } catch (error) {
      if (error instanceof UrbanSequenceError) {
        this.#emitError({
          code: error.code, message: error.message, id: error.id
        });
      }
      throw error;
    }
    this.#afterStructuralChange();
    this.#applySelection([ id ], { emit: true });
  }

  /** Supprime des éléments (contrat : remove). Un participant part
   * avec ses messages et notes — la boîte à outils demande
   * confirmation avant. ATTENTION : sans argument, c'est le
   * remove() du DOM (l'élément se détache de la page), car
   * <urban-sequence> est un HTMLElement. */
  remove(ids?: string[]): void {
    if (ids === undefined) {
      super.remove();
      return;
    }
    const doc = this.#guardWrite(ids[0]);
    try {
      doc.remove([ ...ids ]);
    } catch (error) {
      if (error instanceof UrbanSequenceError) {
        this.#emitError({
          code: error.code, message: error.message, id: error.id
        });
      }
      throw error;
    }
    this.#propsWindow = null;
    this.#anchor = null;
    this.#afterStructuralChange();
    const known = this.#modelIds();
    this.#applySelection(
      this.#selection.filter((id) => known.has(id)), { emit: false });
  }

  /** Après le dernier élément sélectionné, sinon à la fin. */
  #insertAfterId(): string | undefined {
    const last = this.#selection[this.#selection.length - 1];
    if (last === undefined || this.#doc === null) {
      return undefined;
    }
    // un participant n'est pas un point d'insertion
    const model = this.getModel();
    return model.items.some((item) => item.id === last)
      ? last
      : undefined;
  }

  /** Prochain alias libre pour la boîte à outils (P1, P2…). */
  #freeAlias(prefix: string): string {
    const known = this.#modelIds();
    for (let i = 1; ; i++) {
      const candidate = `${ prefix }${ i }`;
      if (!known.has(candidate)) {
        return candidate;
      }
    }
  }

  #toolboxAction(action: 'participant' | 'actor' | 'message'
    | 'reply' | 'note' | 'block' | 'autonumber'): void {
    if (this.#doc === null || this.readonly) {
      return;
    }
    if (action === 'autonumber') {
      this.setAutonumber(this.getModel().autonumber === false);
      return;
    }
    if (action === 'participant' || action === 'actor') {
      const alias = this.#freeAlias('P');
      this.insertParticipant({
        id: alias,
        label: (action === 'actor' ? 'Acteur ' : 'Participant ')
          + alias.slice(1),
        type: action === 'actor' ? 'actor' : 'participant'
      });
      return;
    }
    if (action === 'message' || action === 'reply') {
      if (this.getModel().participants.length === 0) {
        return;
      }
      this.#pendingInsert = {
        arrow: action === 'reply' ? 'dotted-arrow' : 'solid-arrow',
        step: 'from'
      };
      this.#render();
      return;
    }
    if (action === 'note') {
      const model = this.getModel();
      if (model.participants.length === 0) {
        return;
      }
      const selected = this.getSelection()
        .find((item) => item.kind === 'message');
      const target = selected !== undefined && selected.kind === 'message'
        ? selected.from
        : model.participants[0].id;
      this.insertNote({
        position: 'over',
        participants: [ target ],
        text: 'note',
        after: this.#insertAfterId()
      });
      return;
    }
    // bloc : encadre la sélection courante
    if (this.#selection.length > 0
      && this.#doc.canWrap(this.#selection)) {
      this.wrap(this.#selection, 'alt', '');
    }
  }

  /** Le participant visé par un clic (boîte, bonhomme ou ligne de
   * vie), pour le flux d'insertion de message. */
  #participantFromTarget(target: Element): string | null {
    const lifeline = target.closest('[data-participant]');
    if (lifeline !== null) {
      return lifeline.getAttribute('data-participant');
    }
    const group = target.closest('g[data-item-id]');
    if (group === null || this.#doc === null) {
      return null;
    }
    const id = group.getAttribute('data-item-id') as string;
    return this.getModel().participants
      .some((participant) => participant.id === id)
      ? id
      : null;
  }

  // ---------------------------------------------------- encadrement

  /** Barre « Encadrer » : sélection non vide d'items en vue dessin. */
  #wrapBar(): { count: number; canWrap: boolean } | null {
    if (this.#doc === null || this.readonly
      || this.#selection.length === 0) {
      return null;
    }
    return {
      count: this.#selection.length,
      canWrap: this.#doc.canWrap(this.#selection)
    };
  }

  #guardWrite(id?: string): SequenceDocument {
    if (this.readonly) {
      const error = new UrbanSequenceError(
        'READONLY', 'modification demandée alors que readonly',
        { id });
      this.#emitError({ code: error.code, message: error.message, id });
      throw error;
    }
    if (this.#doc === null) {
      const error = new UrbanSequenceError(
        'UNKNOWN_ID', 'aucun diagramme chargé', { id });
      this.#emitError({ code: error.code, message: error.message, id });
      throw error;
    }
    return this.#doc;
  }

  #afterStructuralChange(): void {
    this.#pendingSource = null;
    this.#sourceError = null;
    this.#refreshDiagram();
    this.#emitChange();
  }

  /** Encadre une sélection continue dans un bloc (contrat : wrap). */
  wrap(ids: string[], type: string, label?: string): void {
    const doc = this.#guardWrite(ids[0]);
    let blockId: string;
    try {
      blockId = doc.wrap([ ...ids ], type, label ?? '').idTag.id;
    } catch (error) {
      if (error instanceof UrbanSequenceError) {
        this.#emitError({ code: error.code, message: error.message });
      }
      throw error;
    }
    // le bloc créé devient la sélection (sa fenêtre édite le libellé)
    this.#selection = [ blockId ];
    this.#anchor = blockId;
    this.#propsWindow = null;
    this.#afterStructuralChange();
  }

  /** Retire le cadre, garde le contenu (contrat : unwrap). */
  unwrap(blockId: string): void {
    const doc = this.#guardWrite(blockId);
    try {
      doc.unwrap(blockId);
    } catch (error) {
      if (error instanceof UrbanSequenceError) {
        this.#emitError({
          code: error.code, message: error.message, id: blockId
        });
      }
      throw error;
    }
    this.#selection = this.#selection
      .filter((entry) => entry !== blockId);
    if (this.#propsWindow?.id === blockId) {
      this.#propsWindow = null;
    }
    this.#afterStructuralChange();
  }

  /** Ajoute un else / and / option (contrat : addBranch). */
  addBranch(blockId: string, label = ''): void {
    const doc = this.#guardWrite(blockId);
    try {
      doc.addBranch(blockId, label);
    } catch (error) {
      if (error instanceof UrbanSequenceError) {
        this.#emitError({
          code: error.code, message: error.message, id: blockId
        });
      }
      throw error;
    }
    this.#afterStructuralChange();
  }

  /** Retrait d'une branche (fenêtre) : contenu vers la précédente. */
  #removeBranch(blockId: string, branchIndex: number): void {
    const doc = this.#guardWrite(blockId);
    doc.removeBranch(blockId, branchIndex);
    this.#afterStructuralChange();
  }

  // ------------------------------------------------------ sélection

  #modelIds(): Set<string> {
    const model = this.getModel();
    const ids = new Set(model.items.map((item) => item.id));
    for (const participant of model.participants) {
      ids.add(participant.id);
    }
    return ids;
  }

  #rangeBetween(fromId: string, toId: string): string[] | null {
    const order = this.getModel().items.map((item) => item.id);
    const start = order.indexOf(fromId);
    const end = order.indexOf(toId);
    if (start === -1 || end === -1) {
      return null;
    }
    return order.slice(Math.min(start, end), Math.max(start, end) + 1);
  }

  /** Applique une sélection ; `emit` déclenche l'événement annulable
   * du contrat, `windowAt` positionne la fenêtre intégrée. */
  #applySelection(
    ids: string[],
    options: { emit: boolean; windowAt?: { x: number; y: number } }
  ): void {
    this.#selection = ids;
    let showWindow = !options.emit;
    if (options.emit) {
      const detail: SelectDetail = {
        items: this.getSelection(),
        apply: (id, patch) => this.update(id, patch as UpdatePatch)
      };
      showWindow = this.dispatchEvent(new CustomEvent(SELECT_EVENT, {
        detail,
        cancelable: true,
        bubbles: true,
        composed: true
      }));
    }
    if (ids.length !== 1) {
      this.#propsWindow = null;
    } else if (showWindow && options.windowAt !== undefined) {
      this.#propsWindow = { id: ids[0], ...options.windowAt };
    } else if (this.#propsWindow !== null
      && this.#propsWindow.id !== ids[0]) {
      this.#propsWindow = null;
    }
    this.#refreshDiagram(false);
  }

  /** Lasso (contrat : comportements.selection.lasso) : glisser depuis
   * le vide trace un rectangle ; au relâchement, les éléments
   * entièrement contenus sont sélectionnés. Un glissement sous le
   * seuil reste un clic. */
  #onDiagramPointer(event: React.PointerEvent<HTMLDivElement>): void {
    const zone = event.currentTarget;
    if (event.type === 'pointerdown') {
      this.#suppressClick = false;
      this.#lassoStart = null;
      this.#trace = null;
      const target = event.target as Element;
      if (event.button !== 0 || this.#doc === null
        || this.#pendingInsert !== null
        || target.closest('button, input, select, textarea, '
          + '.urban-sequence-props, .us-wrap-bar, '
          + '.us-move-controls') !== null) {
        return;
      }
      if (target.closest('[data-activation]') !== null) {
        return; // une barre se sélectionne au clic
      }
      // un appui sur la boîte ou la ligne de vie d'un participant
      // démarre un tracé de message ; depuis le vide, un lasso — les
      // deux gestes ne se confondent jamais
      const hit = this.#participantGrab(zone, target, event.clientX,
        event.clientY);
      // la boîte du participant lui-même, pas le cadre d'un bloc
      // posé sur sa ligne de vie
      const onBox = hit !== null && target.closest('g[data-item-id]')
        ?.getAttribute('data-item-id') === hit;
      const last = this.#lastBoxClick;
      const withModifier = event.ctrlKey || event.metaKey;
      const secondPress = last !== null && last.id === hit
        && Date.now() - last.at < DOUBLE_PRESS_MS
        && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 8;
      if (hit !== null && onBox && !this.readonly
        && (withModifier || secondPress)) {
        // Ctrl/Cmd + appui sur l'étiquette, ou second appui d'un
        // double-clic, maintenu et glissé : déplace le participant.
        // Relâché sans glisser : Ctrl/Cmd + clic garde son sens
        // (ajout à la sélection), le double-clic édite le nom
        this.#lastBoxClick = null;
        this.#partMove = {
          id: hit, pointerId: event.pointerId, x: event.clientX,
          active: false
        };
        return;
      }
      if (hit !== null) {
        if (!this.readonly) {
          const trace: TraceState = {
            from: hit,
            onBox,
            pointerId: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            lastX: event.clientX,
            lastY: event.clientY,
            active: false,
            moved: false,
            leftLifeline: false,
            barMode: false,
            timer: null
          };
          // maintien sans bouger : l'écart s'ouvre pour montrer que le
          // tracé est prêt
          trace.timer = setTimeout(() => {
            trace.timer = null;
            if (this.#trace === trace && !trace.active) {
              this.#activateTrace(zone);
              this.#updateTrace(zone);
            }
          }, HOLD_MS);
          this.#trace = trace;
        }
        return;
      }
      if (target.closest('g[data-item-id]') !== null) {
        return;
      }
      this.#lassoStart = {
        x: event.clientX,
        y: event.clientY,
        pointerId: event.pointerId,
        additive: event.shiftKey || event.ctrlKey || event.metaKey
      };
      return;
    }
    if (this.#partMove !== null
      && event.pointerId === this.#partMove.pointerId
      && event.type !== 'pointerleave') {
      this.#onPartMovePointer(event, zone);
      return;
    }
    if (this.#trace !== null && event.pointerId === this.#trace.pointerId
      && event.type !== 'pointerleave') {
      this.#onTracePointer(event, zone);
      return;
    }
    const start = this.#lassoStart;
    if (event.type === 'pointermove' && this.#lassoClient === null) {
      this.#updateHover(zone, event.target as Element,
        event.clientX, event.clientY);
    }
    if (event.type === 'pointerleave') {
      zone.style.cursor = '';
      this.#clearHover(zone);
      return;
    }
    if (start === null || event.pointerId !== start.pointerId) {
      return;
    }
    if (event.type === 'pointermove') {
      if (this.#lassoClient === null
        && Math.hypot(event.clientX - start.x, event.clientY - start.y)
          < LASSO_THRESHOLD) {
        return;
      }
      if (this.#lassoClient === null) {
        try {
          // suivre le glissement même hors de la zone
          zone.setPointerCapture(event.pointerId);
        } catch {
          // pointeur déjà relâché ou synthétique : sans capture
        }
      }
      this.#lassoClient = {
        x1: Math.min(start.x, event.clientX),
        y1: Math.min(start.y, event.clientY),
        x2: Math.max(start.x, event.clientX),
        y2: Math.max(start.y, event.clientY)
      };
      const box = zone.getBoundingClientRect();
      this.#lassoView = {
        left: this.#lassoClient.x1 - box.left,
        top: this.#lassoClient.y1 - box.top,
        width: this.#lassoClient.x2 - this.#lassoClient.x1,
        height: this.#lassoClient.y2 - this.#lassoClient.y1
      };
      if (this.#lassoFrame === 0) {
        this.#lassoFrame = requestAnimationFrame(() => {
          this.#lassoFrame = 0;
          this.#render();
        });
      }
      return;
    }
    // pointerup / pointercancel
    const client = this.#lassoClient;
    this.#lassoStart = null;
    this.#lassoClient = null;
    this.#lassoView = null;
    if (client === null) {
      return; // simple clic : géré par onClick
    }
    // le clic éventuel suit le relâchement dans la même tâche ; s'il
    // ne vient pas (capture du pointeur), le drapeau retombe seul
    this.#suppressClick = true;
    setTimeout(() => {
      this.#suppressClick = false;
    }, 0);
    const svg = zone.querySelector('svg');
    if (event.type === 'pointerup' && svg !== null) {
      const origin = svg.getBoundingClientRect();
      const hits = this.#lassoHits({
        x1: (client.x1 - origin.left) / this.#scale,
        y1: (client.y1 - origin.top) / this.#scale,
        x2: (client.x2 - origin.left) / this.#scale,
        y2: (client.y2 - origin.top) / this.#scale
      });
      const ids = start.additive
        ? this.#inDocumentOrder([ ...this.#selection, ...hits ])
        : hits;
      this.#anchor = ids.length > 0 ? ids[ids.length - 1] : null;
      this.#applySelection(ids, { emit: true });
      // garder le clavier (Suppr, flèches) sur le dessin
      (zone.closest('.urban-sequence-diagram-wrap') as HTMLElement | null)
        ?.focus();
    }
    this.#render();
  }

  /** Participant saisi par un appui : sa boîte touchée, ou sa ligne
   * de vie à moins de LIFELINE_GRAB px (sauf si l'appui touche une
   * flèche ou une note dessinée par-dessus). Le cadre d'un bloc —
   * libellé, condition, séparateur, fond coloré — ne masque pas les
   * lignes de vie qui le traversent : un clic y sélectionne le bloc,
   * un glissement trace un message. */
  #participantGrab(zone: HTMLElement, target: Element, clientX: number,
    clientY: number): string | null {
    const direct = target.closest('g[data-item-id]');
    if (direct !== null) {
      const id = direct.getAttribute('data-item-id') as string;
      if (this.#isParticipant(id)) {
        return id;
      }
      if (!this.#isBlock(id)) {
        return null;
      }
    }
    const lifeline = target.closest('[data-participant]');
    if (lifeline !== null) {
      return lifeline.getAttribute('data-participant');
    }
    const layout = this.#lastLayout;
    const svg = zone.querySelector('svg');
    if (layout === null || svg === null) {
      return null;
    }
    const origin = svg.getBoundingClientRect();
    const px = (clientX - origin.left) / this.#scale;
    const py = (clientY - origin.top) / this.#scale;
    if (py < layout.lifelineTop || py > layout.footerY) {
      return null;
    }
    let best: string | null = null;
    let bestDistance = LIFELINE_GRAB;
    for (const column of layout.columns) {
      const distance = Math.abs(px - column.cx);
      if (distance <= bestDistance) {
        best = column.id;
        bestDistance = distance;
      }
    }
    return best;
  }

  /** Double-clic sur une étiquette : champ de saisie posé dessus
   * (message, nom d'un participant, note, condition d'une branche de
   * bloc). Ligne de vie ou vide : rien. */
  #onDiagramDoubleClick(event: React.MouseEvent<HTMLDivElement>): void {
    const zone = event.currentTarget;
    const group = (event.target as Element).closest('g[data-item-id]');
    const layout = this.#lastLayout;
    const svg = zone.querySelector('svg');
    if (this.readonly || this.#doc === null || group === null
      || layout === null || svg === null) {
      return;
    }
    const id = group.getAttribute('data-item-id') as string;
    const model = this.#doc.getModel();
    const item = [ ...model.participants, ...model.items ]
      .find((entry) => entry.id === id);
    if (item === undefined) {
      return;
    }
    const origin = svg.getBoundingClientRect();
    const box = this.#stageRect(zone);
    const dx = origin.left - box.left;
    const dy = origin.top - box.top;
    const py = (event.clientY - origin.top) / this.#scale;
    let rect: { x: number; y: number; w: number; h: number } | null = null;
    let value: string;
    let branch = 0;
    if (item.kind === 'message') {
      const shape = layout.messages.find((entry) => entry.id === id);
      if (shape !== undefined) {
        const w = Math.max(160,
          Math.abs(shape.toX - shape.fromX) - 16);
        rect = {
          x: shape.self ? shape.labelX : shape.labelX - w / 2,
          y: shape.labelTop - 2,
          w,
          h: Math.max(1, shape.lines.length) * LINE_H + 6
        };
      }
      value = item.label;
    } else if (item.kind === 'participant') {
      const column = layout.columns.find((entry) => entry.id === id);
      if (column !== undefined) {
        const height = layout.lifelineTop - layout.headerY;
        const base = py > layout.footerY ? layout.footerY : layout.headerY;
        const w = Math.max(column.boxW, 120);
        rect = {
          x: column.cx - w / 2,
          y: base + height - column.boxH,
          w,
          h: column.boxH
        };
      }
      value = item.label;
    } else if (item.kind === 'note') {
      const shape = layout.notes.find((entry) => entry.id === id);
      if (shape !== undefined) {
        rect = { x: shape.x, y: shape.y, w: Math.max(shape.w, 120),
          h: shape.h };
      }
      value = item.text;
    } else {
      const shape = layout.blocks.find((entry) => entry.id === id);
      if (shape !== undefined) {
        shape.separators.forEach((separator, index) => {
          if (py >= separator.y - 3) {
            branch = index + 1;
          }
        });
        const y = branch === 0 ? shape.y : shape.separators[branch - 1].y;
        rect = { x: shape.x + 4, y, w: Math.min(Math.max(shape.w - 8, 140),
          320), h: TAG_H + 4 };
      }
      value = item.branches[branch]?.label ?? '';
    }
    if (rect === null) {
      return;
    }
    event.preventDefault();
    this.#propsWindow = null; // le champ remplace la petite fenêtre
    this.#labelEdit = {
      id,
      kind: item.kind,
      branch,
      view: {
        key: `${ id }:${ branch }:${ Date.now() }`,
        value,
        left: rect.x * this.#scale + dx,
        top: rect.y * this.#scale + dy,
        width: rect.w * this.#scale,
        height: rect.h * this.#scale,
        fontSize: 13 * this.#scale
      }
    };
    this.#render();
  }

  /** Valide le libellé saisi : inchangé, rien ; participant vide,
   * refusé ; sinon une seule modification (un participant implicite
   * reçoit sa déclaration). */
  #commitLabel(value: string): void {
    const edit = this.#labelEdit;
    this.#labelEdit = null;
    if (edit === null || this.#doc === null || this.readonly
      || value === edit.view.value) {
      this.#render();
      return;
    }
    if (edit.kind === 'participant') {
      if (value.trim() === '') {
        this.#render(); // un participant garde un nom
        return;
      }
      this.#doc.declareParticipant(edit.id);
      this.update(edit.id, { label: value.trim() });
    } else if (edit.kind === 'message') {
      this.update(edit.id, { label: value });
    } else if (edit.kind === 'note') {
      this.update(edit.id, { text: value });
    } else if (edit.branch === 0) {
      this.update(edit.id, { label: value });
    } else {
      const branches: Array<{ label: string } | null> = [];
      branches[edit.branch] = { label: value };
      this.update(edit.id, { branches });
    }
    (this.shadowRoot?.querySelector('.urban-sequence-diagram-wrap') as
      HTMLElement | null)?.focus();
  }

  /** Déplacement d'un participant (Ctrl/Cmd + appui sur son
   * étiquette, ou double-clic maintenu, puis glissement horizontal) :
   * un repère vertical montre sa future place ; au relâchement, il la
   * prend. Échap ou même place : rien. */
  #onPartMovePointer(event: React.PointerEvent<HTMLDivElement>,
    zone: HTMLElement): void {
    const move = this.#partMove as PartMoveState;
    if (event.type === 'pointermove') {
      if (!move.active && Math.abs(event.clientX - move.x) < LASSO_THRESHOLD) {
        return;
      }
      if (!move.active) {
        move.active = true;
        try {
          zone.setPointerCapture(move.pointerId);
        } catch {
          // pointeur synthétique : sans capture
        }
        this.#clearHover(zone);
        zone.style.cursor = 'grabbing';
        this.#partMoveEscape = (key: KeyboardEvent) => {
          if (key.key === 'Escape') {
            key.preventDefault();
            this.#endPartMove(zone);
            this.#suppressClick = true;
            this.#render();
          }
        };
        window.addEventListener('keydown', this.#partMoveEscape, true);
      }
      const target = this.#participantDrop(zone, move.id, event.clientX,
        event.clientY);
      this.#partMoveX = target?.x ?? null;
      if (this.#lassoFrame === 0) {
        this.#lassoFrame = requestAnimationFrame(() => {
          this.#lassoFrame = 0;
          this.#render();
        });
      }
      return;
    }
    // pointerup / pointercancel
    const { active, id } = move;
    const target = this.#participantDrop(zone, id, event.clientX,
      event.clientY);
    this.#endPartMove(zone);
    if (!active) {
      return; // double-clic relâché : l'édition du nom suit
    }
    this.#suppressClick = true;
    setTimeout(() => {
      this.#suppressClick = false;
    }, 0);
    if (event.type === 'pointerup' && target !== null && this.#doc !== null
      && !this.readonly && this.#doc.moveParticipant(id, target.index)) {
      this.#afterStructuralChange();
      this.#anchor = id;
      this.#applySelection([ id ], { emit: true });
      return;
    }
    this.#render();
  }

  #endPartMove(zone: HTMLElement): void {
    this.#partMove = null;
    this.#partMoveX = null;
    zone.style.cursor = '';
    if (this.#partMoveEscape !== null) {
      window.removeEventListener('keydown', this.#partMoveEscape, true);
      this.#partMoveEscape = null;
    }
  }

  /** Future place d'un participant glissé jusqu'au point écran
   * (`clientX`, `clientY`) : son rang parmi les autres, et l'abscisse
   * (zone) du repère entre deux colonnes ; hors du dessin, aucune. */
  /** Rectangle de la scène centrée : repère des surimpressions posées
   * sur le dessin (champ d'édition, tracé, place d'un participant). Le
   * lasso et la petite fenêtre suivent le pointeur : repère de la zone. */
  #stageRect(zone: HTMLElement): DOMRect {
    return (zone.querySelector('.us-stage') ?? zone).getBoundingClientRect();
  }

  #participantDrop(zone: HTMLElement, id: string, clientX: number,
    clientY: number): { index: number; x: number } | null {
    const layout = this.#lastLayout;
    const svg = zone.querySelector('svg');
    if (layout === null || svg === null) {
      return null;
    }
    const origin = svg.getBoundingClientRect();
    if (clientX < origin.left || clientX > origin.right
      || clientY < origin.top || clientY > origin.bottom) {
      return null; // hors du dessin : pas de place
    }
    const dx = origin.left - this.#stageRect(zone).left;
    const px = (clientX - origin.left) / this.#scale;
    const others = layout.columns.filter((column) => column.id !== id);
    const index = others.filter((column) => column.cx < px).length;
    const before = others[index - 1];
    const after = others[index];
    let x: number;
    if (before === undefined && after === undefined) {
      return null;
    } else if (before === undefined) {
      x = after.cx - after.boxW / 2 - 10;
    } else if (after === undefined) {
      x = before.cx + before.boxW / 2 + 10;
    } else {
      x = (before.cx + before.boxW / 2 + after.cx - after.boxW / 2) / 2;
    }
    return { index, x: x * this.#scale + dx };
  }

  #isParticipant(id: string): boolean {
    return this.#doc !== null && this.#doc.getModel().participants
      .some((participant) => participant.id === id);
  }

  #isBlock(id: string): boolean {
    return this.#doc !== null && this.#doc.getModel().items
      .some((item) => item.id === id && item.kind === 'block');
  }

  /** Tracé d'un message (contrat : comportements.trace) : appui sur un
   * participant, puis maintien (HOLD_MS) ou glissement au-delà du
   * seuil : une ligne fantôme s'ouvre dans le dessin à la place
   * d'insertion (les éléments du dessous s'écartent d'environ 1 cm),
   * la flèche provisoire s'y loge ; relâchement sur le destinataire →
   * message inséré là, puis sélectionné. Relâché ailleurs, sans avoir
   * glissé, ou Échap : rien ne change. */
  #onTracePointer(event: React.PointerEvent<HTMLDivElement>,
    zone: HTMLElement): void {
    const trace = this.#trace as TraceState;
    if (event.type === 'pointermove') {
      trace.lastX = event.clientX;
      trace.lastY = event.clientY;
      if (Math.hypot(event.clientX - trace.x, event.clientY - trace.y)
        >= LASSO_THRESHOLD) {
        trace.moved = true;
      }
      if (!trace.active && !trace.moved) {
        return;
      }
      if (!trace.active) {
        this.#activateTrace(zone);
      }
      this.#updateBarMode(zone);
      this.#updateTrace(zone);
      return;
    }
    // pointerup / pointercancel
    const { active, moved, from } = trace;
    const layout = this.#traceLayout ?? this.#lastLayout;
    const place = this.#tracePlace;
    this.#endTrace();
    if (!active) {
      if (trace.onBox && event.type === 'pointerup') {
        this.#lastBoxClick = {
          id: from, at: Date.now(), x: event.clientX, y: event.clientY
        };
      }
      return; // simple clic sur le participant : géré par onClick
    }
    this.#suppressClick = true;
    setTimeout(() => {
      this.#suppressClick = false;
    }, 0);
    zone.style.cursor = '';
    const svg = zone.querySelector('svg');
    if (event.type === 'pointerup' && trace.barMode && svg !== null
      && this.#doc !== null && !this.readonly) {
      const anchors = this.#barAnchors(zone, trace.y, event.clientY);
      if (anchors !== null) {
        this.#doc.addActivation(from, anchors.start, anchors.end);
        this.#afterStructuralChange();
        return;
      }
    }
    if (event.type === 'pointerup' && moved && !trace.barMode
      && svg !== null && layout !== null && this.#doc !== null
      && !this.readonly) {
      const origin = svg.getBoundingClientRect();
      const found = this.#columnAt((event.clientX - origin.left) / this.#scale, layout);
      // sur la ligne de départ sans l'avoir quittée : ni barre ni flèche
      const target = found !== null && found.id === from
        && !trace.leftLifeline ? null : found;
      if (target !== null) {
        const id = this.#doc.insertMessage({
          from,
          to: target.id,
          label: 'message',
          arrow: 'solid-arrow',
          // la place affichée par l'écart au moment du relâchement
          ...(place ?? this.#dropPlace((event.clientY - origin.top) / this.#scale))
        });
        this.#afterStructuralChange();
        const box = zone.getBoundingClientRect();
        this.#anchor = id;
        this.#applySelection([ id ], {
          emit: true,
          windowAt: {
            x: Math.max(4, event.clientX - box.left + 10),
            y: Math.max(4, event.clientY - box.top + 10)
          }
        });
        (zone.closest('.urban-sequence-diagram-wrap') as HTMLElement | null)
          ?.focus();
        return;
      }
    }
    this.#refreshDiagram(false); // le dessin sans la ligne fantôme
  }

  /** Démarre le geste visible : capture du pointeur, Échap, curseur. */
  #activateTrace(zone: HTMLElement): void {
    const trace = this.#trace as TraceState;
    trace.active = true;
    // l'écart va agrandir le dessin : la scène reste où elle est au
    // lieu de se recentrer sous le pointeur
    const stage = zone.querySelector('.us-stage') as HTMLElement | null;
    if (stage !== null) {
      this.#stagePin = { left: stage.offsetLeft, top: stage.offsetTop };
    }
    if (trace.timer !== null) {
      clearTimeout(trace.timer);
      trace.timer = null;
    }
    try {
      zone.setPointerCapture(trace.pointerId);
    } catch {
      // pointeur synthétique ou déjà relâché : sans capture
    }
    this.#traceEscape = (key: KeyboardEvent) => {
      if (key.key === 'Escape') {
        key.preventDefault();
        this.#endTrace();
        this.#suppressClick = true;
        zone.style.cursor = '';
        this.#refreshDiagram(false);
      }
    };
    window.addEventListener('keydown', this.#traceEscape, true);
    this.#clearHover(zone);
    zone.style.cursor = 'crosshair';
  }

  /** Ligne fantôme à la place d'insertion sous le pointeur, puis
   * flèche provisoire dans l'écart ouvert. */
  #updateTrace(zone: HTMLElement): void {
    const trace = this.#trace as TraceState;
    const svg = zone.querySelector('svg');
    const base = this.#lastLayout;
    if (svg === null || base === null || this.#doc === null) {
      return;
    }
    if (trace.barMode) {
      this.#updateBarPreview(zone);
      return;
    }
    let origin = svg.getBoundingClientRect();
    // ordonnée ramenée au dessin SANS écart : dans l'écart, la place
    // ne bouge pas ; en dessous, on retire la hauteur de l'écart — la
    // place ne dépend pas de l'écart qu'elle ouvre (pas d'oscillation)
    let py = (trace.lastY - origin.top) / this.#scale;
    const shownPhantom = this.#traceLayout?.messages
      .find((shape) => shape.id === PHANTOM_ID);
    if (this.#traceLayout !== null && shownPhantom !== undefined) {
      const gap = this.#traceLayout.height - base.height;
      const top = shownPhantom.labelTop;
      if (py >= top + gap) {
        py -= gap;
      } else if (py > top) {
        py = top;
      }
    }
    const place = this.#dropPlace(py, base);
    const key = JSON.stringify(place);
    if (key !== this.#tracePlaceKey) {
      this.#tracePlaceKey = key;
      this.#tracePlace = place;
      this.#traceLayout = layoutDiagram(
        withPhantomRow(this.#doc.getRenderModel(), place,
          this.#phantomRow(trace.from)),
        effectiveFontFamily(this), measure,
        this.#layoutOptions());
      if (this.#traceLayout !== null) {
        this.#state = {
          kind: 'diagram',
          svg: renderSvg(this.#traceLayout, livePalette(),
            new Set(this.#selection), this.#scale,
            { icons: this.#icons, messageStyles: this.#messageStyles })
        };
      }
    }
    const layout = this.#traceLayout ?? base;
    origin = svg.getBoundingClientRect();
    const box = this.#stageRect(zone);
    const dx = origin.left - box.left;
    const from = layout.columns.find((column) => column.id === trace.from);
    const target = this.#columnAt((trace.lastX - origin.left) / this.#scale, layout);
    // la flèche provisoire suit le curseur, en face de lui ; l'écart
    // montre la place où le message atterrira
    const y = trace.lastY - box.top;
    // sorti de la ligne de départ et revenu près d'elle : la boucle
    // du message vers lui-même, telle qu'elle sera dessinée
    const toSelf = target !== null && target.id === trace.from
      && trace.leftLifeline;
    this.#traceView = {
      x1: (from?.cx ?? 0) * this.#scale + dx,
      x2: target !== null && target.id !== trace.from
        ? target.cx * this.#scale + dx
        : trace.lastX - box.left,
      y,
      targetX: target === null ? null : target.cx * this.#scale + dx,
      ...(toSelf
        ? { self: {
          width: SELF_LOOP_W * this.#scale,
          height: SELF_LOOP_H * this.#scale
        } }
        : {})
    };
    if (this.#lassoFrame === 0) {
      this.#lassoFrame = requestAnimationFrame(() => {
        this.#lassoFrame = 0;
        this.#render();
      });
    }
  }

  /** Ligne fantôme : un message sans texte visible (une ligne de
   * haut, ~1 cm) vers un voisin, pour ne pas déplacer les colonnes. */
  #phantomRow(from: string): RenderRow {
    const participants = this.#doc?.getModel().participants ?? [];
    const other = participants.find((participant) => participant.id !== from);
    return {
      kind: 'message',
      item: {
        kind: 'message',
        id: PHANTOM_ID,
        from,
        to: other?.id ?? from,
        arrow: 'solid-arrow',
        label: '\u00a0',
        number: null,
        extend: {}
      },
      activation: ''
    };
  }

  /** Mode barre : glissement surtout vertical, sans quitter la ligne
   * de vie de départ. Le quitter une fois fait repasser en flèche. */
  #updateBarMode(zone: HTMLElement): void {
    const trace = this.#trace as TraceState;
    const svg = zone.querySelector('svg');
    const layout = this.#lastLayout;
    const column = layout?.columns.find((entry) => entry.id === trace.from);
    if (svg === null || column === undefined) {
      return;
    }
    // écart mesuré en px écran depuis la ligne de vie ; un appui
    // posé à côté d'elle (bord de la boîte) part de son propre écart
    const origin = svg.getBoundingClientRect();
    const lineX = origin.left + column.cx * this.#scale;
    const reach = Math.abs(trace.x - lineX) + LEAVE_LIFELINE;
    if (Math.abs(trace.lastX - lineX) > reach) {
      trace.leftLifeline = true;
    }
    const wasBar = trace.barMode;
    trace.barMode = !trace.leftLifeline
      && Math.abs(trace.lastY - trace.y) >= BAR_MIN_DRAG;
    if (trace.barMode && !wasBar && this.#traceLayout !== null) {
      // la barre ne prend pas de place : refermer l'écart de la flèche
      this.#traceLayout = null;
      this.#tracePlaceKey = null;
      this.#tracePlace = null;
      this.#refreshDiagram(false);
    }
  }

  /** Messages d'ancrage d'une barre tirée de `fromY` à `toY` (écran) :
   * le message le plus proche de chaque bout ; le même deux fois, la
   * barre va jusqu'au suivant. */
  #barAnchors(zone: HTMLElement, fromY: number, toY: number)
    : { start: string; end: string; y1: number; y2: number } | null {
    const layout = this.#lastLayout;
    const svg = zone.querySelector('svg');
    if (layout === null || svg === null) {
      return null;
    }
    const messages = layout.messages
      .filter((message) => message.id !== PHANTOM_ID)
      .sort((left, right) => left.y - right.y);
    if (messages.length === 0) {
      return null;
    }
    const origin = svg.getBoundingClientRect();
    const nearest = (clientY: number) => {
      const py = (clientY - origin.top) / this.#scale;
      return messages.reduce((best, message) =>
        (Math.abs(message.y - py) < Math.abs(best.y - py) ? message : best));
    };
    let first = nearest(Math.min(fromY, toY));
    let last = nearest(Math.max(fromY, toY));
    if (first === last) {
      const next = messages[messages.indexOf(first) + 1];
      if (next !== undefined) {
        last = next;
      } else {
        const previous = messages[messages.indexOf(first) - 1];
        if (previous !== undefined) {
          first = previous;
        }
      }
    }
    return { start: first.id, end: last.id, y1: first.y, y2: last.y };
  }

  /** Aperçu de la barre en cours de tracé, calée sur les messages. */
  #updateBarPreview(zone: HTMLElement): void {
    const trace = this.#trace as TraceState;
    const layout = this.#lastLayout;
    const svg = zone.querySelector('svg');
    const column = layout?.columns.find((entry) => entry.id === trace.from);
    const anchors = this.#barAnchors(zone, trace.y, trace.lastY);
    if (svg === null || column === undefined || anchors === null) {
      this.#traceView = null;
    } else {
      const origin = svg.getBoundingClientRect();
      const box = this.#stageRect(zone);
      const dx = origin.left - box.left;
      const dy = origin.top - box.top;
      this.#traceView = {
        x1: 0,
        x2: 0,
        y: 0,
        targetX: column.cx * this.#scale + dx,
        bar: {
          x: (column.cx - ACTIVATION_W / 2) * this.#scale + dx,
          y1: anchors.y1 * this.#scale + dy,
          y2: Math.max(anchors.y2 * this.#scale + dy,
            anchors.y1 * this.#scale + dy + 8),
          width: ACTIVATION_W * this.#scale
        }
      };
    }
    if (this.#lassoFrame === 0) {
      this.#lassoFrame = requestAnimationFrame(() => {
        this.#lassoFrame = 0;
        this.#render();
      });
    }
  }

  #endTrace(): void {
    if (this.#trace?.timer != null) {
      clearTimeout(this.#trace.timer);
    }
    this.#trace = null;
    this.#stagePin = null;
    this.#traceView = null;
    this.#traceLayout = null;
    this.#tracePlaceKey = null;
    this.#tracePlace = null;
    if (this.#traceEscape !== null) {
      window.removeEventListener('keydown', this.#traceEscape, true);
      this.#traceEscape = null;
    }
  }

  #clearHover(zone: HTMLElement): void {
    for (const node of zone.querySelectorAll('g.us-hover')) {
      node.classList.remove('us-hover');
    }
    this.#hoverId = null;
  }

  /** Participant dont la ligne de vie est sous le pointeur (abscisse
   * dans le dessin), avec une tolérance d'une demi-boîte. */
  #columnAt(px: number, layout: Layout | null = this.#lastLayout)
    : Layout['columns'][number] | null {
    if (layout === null) {
      return null;
    }
    let best: Layout['columns'][number] | null = null;
    for (const column of layout.columns) {
      const distance = Math.abs(px - column.cx);
      if (distance <= Math.max(column.boxW / 2, TRACE_REACH)
        && (best === null || distance < Math.abs(px - best.cx))) {
        best = column;
      }
    }
    return best;
  }

  /** Place dans l'ordre du diagramme d'un message relâché à l'ordonnée
   * `py` (dessin `layout`, ligne fantôme ignorée) : dans la branche de
   * bloc qui contient `py`, après l'élément au-dessus, sinon avant
   * celui au-dessous, sinon dans la branche vide ; au niveau du
   * diagramme, fin par défaut. */
  #dropPlace(py: number, layout: Layout | null = this.#lastLayout): InsertPlace & {
    after?: string;
  } {
    const found = this.#dropContainer(py, layout);
    if (found === null) {
      return {};
    }
    const { children, into } = found;
    const above = children.filter((id) => {
      const extent = this.#extentOf(id, layout);
      return extent !== null && (extent.top + extent.bottom) / 2 < py;
    });
    if (above.length > 0) {
      return { after: above[above.length - 1] };
    }
    if (children.length > 0) {
      return { before: children[0] };
    }
    return into === null ? {} : { into };
  }

  /** Conteneur (niveau du diagramme ou branche de bloc) qui contient
   * l'ordonnée `py`, avec ses enfants dans l'ordre du document. */
  #dropContainer(py: number, layout: Layout | null): {
    children: string[];
    into: { block: string; branch: number } | null;
  } | null {
    if (layout === null || this.#doc === null) {
      return null;
    }
    const model = this.#doc.getModel();
    const nested = new Set<string>();
    for (const item of model.items) {
      if (item.kind === 'block') {
        for (const branch of item.branches) {
          branch.children.forEach((child) => nested.add(child));
        }
      }
    }
    let children = model.items
      .filter((item) => !nested.has(item.id))
      .map((item) => item.id);
    let into: { block: string; branch: number } | null = null;
    for (;;) {
      const block = children
        .map((id) => layout.blocks.find((shape) => shape.id === id))
        .find((shape) => shape !== undefined
          && py > shape.y && py < shape.y + shape.h);
      const item = block === undefined
        ? undefined
        : model.items.find((entry) => entry.id === block.id);
      if (block === undefined || item?.kind !== 'block') {
        return { children, into };
      }
      let branch = 0;
      block.separators.forEach((separator, index) => {
        if (py >= separator.y) {
          branch = index + 1;
        }
      });
      into = { block: block.id, branch };
      children = [ ...(item.branches[branch]?.children ?? []) ];
    }
  }

  /** Étendue verticale d'un élément dans le dessin `layout`. */
  #extentOf(id: string, layout: Layout | null)
    : { top: number; bottom: number } | null {
    if (layout === null) {
      return null;
    }
    const message = layout.messages.find((shape) => shape.id === id);
    if (message !== undefined) {
      return {
        top: message.labelTop,
        bottom: message.y + (message.self ? SELF_LOOP_H : 0)
      };
    }
    const shape = [ ...layout.notes, ...layout.blocks ]
      .find((entry) => entry.id === id);
    return shape === undefined
      ? null
      : { top: shape.y, bottom: shape.y + shape.h };
  }

  /** Éléments entièrement contenus dans le rectangle (coordonnées du
   * dessin) : un bloc contenu est pris seul, sans son contenu ; à
   * défaut d'élément, les participants dont la boîte est contenue. */
  #lassoHits(r: { x1: number; y1: number; x2: number; y2: number })
    : string[] {
    const layout = this.#lastLayout;
    if (layout === null || this.#doc === null) {
      return [];
    }
    const inside = (x1: number, y1: number, x2: number, y2: number) =>
      x1 >= r.x1 && x2 <= r.x2 && y1 >= r.y1 && y2 <= r.y2;
    const hits = new Set<string>();
    for (const message of layout.messages) {
      const left = message.self
        ? message.fromX : Math.min(message.fromX, message.toX);
      const right = message.self
        ? message.fromX + SELF_LOOP_W : Math.max(message.fromX, message.toX);
      const bottom = message.self ? message.y + SELF_LOOP_H : message.y;
      if (inside(left, message.y, right, bottom)) {
        hits.add(message.id);
      }
    }
    for (const shape of [ ...layout.notes, ...layout.blocks ]) {
      if (inside(shape.x, shape.y, shape.x + shape.w, shape.y + shape.h)) {
        hits.add(shape.id);
      }
    }
    const model = this.#doc.getModel();
    if (hits.size > 0) {
      // un bloc retenu emporte son contenu : ne garder que le bloc
      const parent = new Map<string, string>();
      for (const item of model.items) {
        if (item.kind === 'block') {
          for (const branch of item.branches) {
            for (const child of branch.children) {
              parent.set(child, item.id);
            }
          }
        }
      }
      const hasHitAncestor = (id: string) => {
        for (let up = parent.get(id); up !== undefined;
          up = parent.get(up)) {
          if (hits.has(up)) {
            return true;
          }
        }
        return false;
      };
      return model.items
        .filter((item) => hits.has(item.id) && !hasHitAncestor(item.id))
        .map((item) => item.id);
    }
    const height = layout.lifelineTop - layout.headerY;
    return layout.columns
      .filter((column) => [ layout.headerY, layout.footerY ].some((y) =>
        inside(column.cx - column.boxW / 2, y,
          column.cx + column.boxW / 2, y + height)))
      .map((column) => column.id);
  }

  /** Élément le plus proche d'un point écran, à moins de CLICK_REACH
   * px ; null sinon. Distances au dessin : message = sa flèche et son
   * libellé ; note = son cadre ; bloc = son bord, son bandeau de
   * libellé et ses séparateurs (pas son intérieur, laissé à son
   * contenu) ; participant = ses boîtes, puis sa ligne de vie avec une
   * pénalité (une flèche qui y aboutit l'emporte). */
  #nearestAt(zone: HTMLElement, clientX: number, clientY: number,
    options: { participantsOnly?: boolean } = {}): string | null {
    const layout = this.#lastLayout;
    const svg = zone.querySelector('svg');
    if (layout === null || svg === null) {
      return null;
    }
    const origin = svg.getBoundingClientRect();
    const px = (clientX - origin.left) / this.#scale;
    const py = (clientY - origin.top) / this.#scale;
    const toRect = (x1: number, y1: number, x2: number, y2: number) =>
      Math.hypot(Math.max(x1 - px, 0, px - x2), Math.max(y1 - py, 0, py - y2));
    let best: string | null = null;
    let bestDistance = CLICK_REACH;
    const consider = (id: string, distance: number) => {
      if (distance < bestDistance) {
        best = id;
        bestDistance = distance;
      }
    };
    if (!options.participantsOnly) {
      for (const message of layout.messages) {
        const left = message.self
          ? message.fromX : Math.min(message.fromX, message.toX);
        const right = message.self
          ? message.fromX + SELF_LOOP_W
          : Math.max(message.fromX, message.toX);
        const bottom = message.y + (message.self ? SELF_LOOP_H : 3);
        consider(message.id, toRect(left, message.labelTop, right, bottom));
      }
      for (const note of layout.notes) {
        consider(note.id,
          toRect(note.x, note.y, note.x + note.w, note.y + note.h));
      }
      for (const block of layout.blocks) {
        const x2 = block.x + block.w;
        const y2 = block.y + block.h;
        const inside = px >= block.x && px <= x2
          && py >= block.y && py <= y2;
        let distance = inside
          ? Math.min(px - block.x, x2 - px, py - block.y, y2 - py)
          : toRect(block.x, block.y, x2, y2);
        if (inside && py - block.y <= TAG_H) {
          distance = 0; // bandeau du libellé
        }
        for (const separator of block.separators) {
          if (inside && py >= separator.y - 3
            && py <= separator.y + TAG_H) {
            distance = 0; // séparateur et libellé de la branche
          }
        }
        consider(block.id, distance);
      }
    }
    const height = layout.lifelineTop - layout.headerY;
    for (const column of layout.columns) {
      const x1 = column.cx - column.boxW / 2;
      const x2 = column.cx + column.boxW / 2;
      consider(column.id, Math.min(
        toRect(x1, layout.headerY, x2, layout.headerY + height),
        toRect(x1, layout.footerY, x2, layout.footerY + height),
        toRect(column.cx, layout.lifelineTop, column.cx, layout.footerY)
          + LIFELINE_PENALTY));
    }
    return best;
  }

  /** Élément visé : celui touché directement s'il y en a un, sinon le
   * plus proche. */
  #itemAt(zone: HTMLElement, target: Element, clientX: number,
    clientY: number): string | null {
    const direct = target.closest('g[data-item-id]');
    return direct !== null
      ? direct.getAttribute('data-item-id')
      : this.#nearestAt(zone, clientX, clientY);
  }

  /** Survol : curseur « main » et léger surlignage de l'élément que
   * le clic sélectionnerait. */
  #updateHover(zone: HTMLElement, target: Element, clientX: number,
    clientY: number): void {
    let id: string | null = null;
    if (target.closest('.urban-sequence-props, .us-wrap-bar, '
      + '.us-move-controls') === null) {
      id = this.#pendingInsert !== null
        ? (this.#participantFromTarget(target)
          ?? this.#nearestAt(zone, clientX, clientY,
            { participantsOnly: true }))
        : this.#itemAt(zone, target, clientX, clientY);
    }
    zone.style.cursor = id === null
      && target.closest('[data-activation]') === null ? '' : 'pointer';
    if (id === this.#hoverId) {
      return;
    }
    for (const node of zone.querySelectorAll('g.us-hover')) {
      node.classList.remove('us-hover');
    }
    this.#hoverId = id;
    if (id !== null) {
      for (const node of zone.querySelectorAll(
        `g[data-item-id="${ CSS.escape(id) }"]`)) {
        node.classList.add('us-hover');
      }
    }
  }

  /** Ids sans doublon, dans l'ordre du document (participants
   * d'abord). */
  #inDocumentOrder(ids: string[]): string[] {
    if (this.#doc === null) {
      return [];
    }
    const wanted = new Set(ids);
    const model = this.#doc.getModel();
    return [ ...model.participants, ...model.items ]
      .map((entry) => entry.id)
      .filter((id) => wanted.has(id));
  }

  #onDiagramClick(event: React.MouseEvent<HTMLDivElement>): void {
    if (this.#suppressClick) {
      this.#suppressClick = false;
      return; // fin d'un lasso : la sélection est déjà faite
    }
    if (this.#doc === null) {
      return;
    }
    const target = event.target as Element;
    if (target.closest('.urban-sequence-props') !== null) {
      return; // clic dans la fenêtre de propriétés
    }
    const bar = target.closest('[data-activation]');
    if (bar !== null && this.#pendingInsert === null) {
      // barre d'activation : sélectionnée dans le dessin (Suppr la
      // retire) ; pour l'hôte, aucun élément n'est sélectionné
      this.#selectedBar = Number(bar.getAttribute('data-activation'));
      this.#anchor = null;
      this.#applySelection([], { emit: true });
      return;
    }
    this.#selectedBar = null;
    if (this.#pendingInsert !== null) {
      const participant = this.#participantFromTarget(target)
        ?? this.#nearestAt(event.currentTarget, event.clientX,
          event.clientY, { participantsOnly: true });
      if (participant === null) {
        this.#pendingInsert = null; // clic dans le vide : annulation
        this.#render();
        return;
      }
      if (this.#pendingInsert.step === 'from') {
        this.#pendingInsert = {
          ...this.#pendingInsert,
          step: 'to',
          from: participant
        };
        this.#render();
        return;
      }
      const { from, arrow } = this.#pendingInsert;
      this.#pendingInsert = null;
      this.insertMessage({
        from: from as string,
        to: participant,
        label: 'message',
        arrow,
        after: this.#insertAfterId()
      });
      return;
    }
    // l'élément le plus proche du clic (contrat :
    // comportements.selection.clic), pas seulement celui sous le
    // pointeur : dans un cadre, un message proche l'emporte sur le
    // bord du cadre
    const id = this.#itemAt(event.currentTarget, target,
      event.clientX, event.clientY);
    if (id === null) {
      // clic loin de tout : désélection (items vide)
      this.#anchor = null;
      this.#applySelection([], { emit: true });
      return;
    }
    const wrap = event.currentTarget;
    const rect = wrap.getBoundingClientRect();
    const windowAt = {
      x: Math.max(4, event.clientX - rect.left + 10),
      y: Math.max(4, event.clientY - rect.top + 10)
    };
    let next: string[];
    if (event.ctrlKey || event.metaKey) {
      next = this.#selection.includes(id)
        ? this.#selection.filter((entry) => entry !== id)
        : [ ...this.#selection, id ];
      this.#anchor = id;
    } else if (event.shiftKey && this.#anchor !== null) {
      next = this.#rangeBetween(this.#anchor, id) ?? [ id ];
    } else {
      next = [ id ];
      this.#anchor = id;
    }
    this.#applySelection(next, { emit: true, windowAt });
  }

  #onDiagramKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey
      && [ '+', '=', '-', '0' ].includes(event.key)
      && (event.target as Element).closest('input, textarea, select')
        === null) {
      event.preventDefault(); // pas le zoom de la page
      if (event.key === '0') {
        this.zoomTo(1);
      } else if (event.key === '-') {
        this.zoomOut();
      } else {
        this.zoomIn();
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey
      && (key === 'z' || key === 'y')) {
      // un champ de saisie garde son annulation native
      if ((event.target as Element).closest(
        'input, textarea, select, [contenteditable]') !== null) {
        return;
      }
      event.preventDefault();
      if (!this.readonly) {
        if (key === 'y' || event.shiftKey) {
          this.redo();
        } else {
          this.undo();
        }
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.#pendingInsert !== null) {
        this.#pendingInsert = null;
        this.#render();
        return;
      }
      this.#anchor = null;
      this.#applySelection([], { emit: true });
      return;
    }
    if (this.#selectedBar !== null && (event.key === 'Delete'
      || event.key === 'Backspace' || event.key === 'Escape')) {
      event.preventDefault();
      const bar = this.#lastLayout?.activations[this.#selectedBar];
      this.#selectedBar = null;
      if (event.key !== 'Escape' && bar !== undefined && !this.readonly
        && this.#doc !== null) {
        this.#doc.removeActivation(bar.start, bar.end);
        this.#afterStructuralChange();
      } else {
        this.#refreshDiagram(false);
      }
      return;
    }
    if (event.key === 'Delete' && this.#selection.length > 0
      && !this.readonly && this.#doc !== null) {
      event.preventDefault();
      const doc = this.#doc;
      const participants = new Set(
        this.getModel().participants.map((entry) => entry.id));
      const linked = this.#selection
        .filter((id) => participants.has(id))
        .reduce((total, id) => total + doc.participantUsage(id), 0);
      if (linked > 0 && !window.confirm(
        `Supprimer aussi ${ linked } message(s) ou note(s) lié(s) `
        + 'aux participants sélectionnés ?')) {
        return;
      }
      this.remove([ ...this.#selection ]);
      return;
    }
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight')
      && this.#selection.length === 1 && !this.readonly
      && this.#doc !== null && this.#isParticipant(this.#selection[0])) {
      const id = this.#selection[0];
      const order = this.#doc.getModel().participants.map((p) => p.id);
      const index = order.indexOf(id)
        + (event.key === 'ArrowLeft' ? -1 : 1);
      event.preventDefault();
      if (index >= 0 && index < order.length
        && this.#doc.moveParticipant(id, index)) {
        this.#afterStructuralChange();
      }
      return;
    }
    if ((event.key === 'ArrowUp' || event.key === 'ArrowDown')
      && this.#selection.length === 1 && !this.readonly
      && this.#doc !== null) {
      const direction = event.key === 'ArrowUp' ? -1 as const : 1 as const;
      if (this.#doc.planMove(this.#selection[0], direction) !== null) {
        event.preventDefault();
        this.#moveSelected(direction);
      }
    }
  }

  // --------------------------------------------------- vue source

  #onSourceChange(value: string): void {
    if (this.readonly) {
      return;
    }
    this.#pendingSource = value;
    if (this.#applyTimer !== null) {
      clearTimeout(this.#applyTimer);
    }
    this.#applyTimer = setTimeout(
      () => this.#applyPendingSource(), APPLY_DELAY_MS);
    this.#render();
  }

  #flushApply(): void {
    if (this.#applyTimer !== null) {
      clearTimeout(this.#applyTimer);
      this.#applyTimer = null;
      this.#applyPendingSource();
    }
  }

  #applyPendingSource(): void {
    this.#applyTimer = null;
    const text = this.#pendingSource;
    if (text === null) {
      return;
    }
    // inchangé : ne pas recharger (les identifiants générés restent)
    if (this.#doc !== null && text === this.#doc.write()) {
      this.#sourceError = null;
      this.#render();
      return;
    }
    const parsed = parseSequence(text);
    if (!parsed.ok) {
      // le texte reste dans la zone, le dernier dessin valide reste
      this.#sourceError = {
        code: parsed.error.code,
        message: parsed.error.message,
        line: parsed.error.line
      };
      this.#render();
      this.#emitError({
        code: parsed.error.code,
        message: parsed.error.message,
        line: parsed.error.line
      });
      return;
    }
    const extend = this.#doc !== null
      ? this.#doc.getExtend()
      : this.#rawExtend;
    this.#doc = new SequenceDocument(parsed, extend);
    this.#rawMermaid = text;
    this.#sourceError = null;
    this.#selection = this.#selection
      .filter((id) => this.#modelIds().has(id));
    this.#refreshDiagram();
    this.#emitWarnings(parsed);
    this.#emitChange('source');
  }

  // ------------------------------------------------------ contrat

  /** Délégués facultatifs du contrat (textEditor…). */
  get delegates(): UrbanSequenceDelegates {
    return this.#delegates;
  }

  set delegates(value: UrbanSequenceDelegates) {
    this.#delegates = value ?? {};
    this.#render();
  }

  /** Écrit la description Markdown d'un item dans l'annexe ; vide,
   * la clé est retirée (l'entrée disparaît si plus aucune clé). */
  #setDescription(id: string, value: string): void {
    this.update(id, {
      extend: { description: value.trim() === '' ? null : value }
    });
  }

  /** Propriété du contrat : readonly (reflétée sur l'attribut). */
  get readonly(): boolean {
    return this.hasAttribute('readonly');
  }

  set readonly(value: boolean) {
    this.toggleAttribute('readonly', value);
  }

  /** Propriété du contrat : toolbox (default | none). */
  get toolbox(): 'default' | 'none' {
    return this.getAttribute('toolbox') === 'none' ? 'none' : 'default';
  }

  set toolbox(value: 'default' | 'none') {
    this.setAttribute('toolbox', value === 'none' ? 'none' : 'default');
  }

  /** Propriété du contrat : view (diagram | source). */
  get view(): 'diagram' | 'source' {
    return this.getAttribute('view') === 'source' ? 'source' : 'diagram';
  }

  set view(value: 'diagram' | 'source') {
    this.setAttribute('view', value === 'source' ? 'source' : 'diagram');
  }

  /**
   * Charge le diagramme et son annexe (contrat : setSource).
   * `extend` : objet du contrat, ou texte YAML du fichier
   * `.extend.yaml` servi tel quel. Un Mermaid invalide n'est jamais
   * perdu : il est conservé, l'erreur est émise (`PARSE_ERROR` /
   * `NOT_SEQUENCE`) et affichée à la place du dessin.
   */
  setSource(source: {
    mermaid: string;
    extend?: SequenceExtend | string | null;
  }): void {
    const extend = normalizeExtend(source.extend);
    this.#rawMermaid = source.mermaid;
    this.#rawExtend = extend;
    this.#pendingSource = null;
    this.#sourceError = null;
    this.#emittedOrphans = new Set();
    this.#selection = [];
    this.#anchor = null;
    this.#propsWindow = null;
    this.#lastLayout = null;
    if (this.#applyTimer !== null) {
      clearTimeout(this.#applyTimer);
      this.#applyTimer = null;
    }

    const parsed = parseSequence(source.mermaid);
    if (!parsed.ok) {
      this.#doc = null;
      this.#state = {
        kind: 'error',
        code: parsed.error.code,
        message: parsed.error.message,
        line: parsed.error.line
      };
      this.#render();
      this.#resetHistory();
      this.#emitError({
        code: parsed.error.code,
        message: parsed.error.message,
        line: parsed.error.line
      });
      return;
    }

    this.#doc = new SequenceDocument(parsed, extend);
    this.#selectedBar = null;
    this.#refreshDiagram();
    this.#resetHistory(); // document (ré)ouvert : historique vide
    // relu typé : TypeScript croit #lastLayout encore nul (remis à
    // null plus haut), alors que #refreshDiagram vient de le calculer
    const laidOut = this.#lastLayout as Layout | null;
    for (const orphan of laidOut?.unmatchedDeactivations ?? []) {
      this.#emitError({
        code: 'UNMATCHED_DEACTIVATE',
        message: `« deactivate ${ orphan.participant } » sans activation `
          + 'ouverte : ligne gardée telle quelle'
      });
    }
    if (this.#zoomMode !== 'fixed') {
      const mode = this.#zoomMode;
      requestAnimationFrame(() => this.fit(mode)); // après la mise en page
    }
    this.#emitWarnings(parsed);
  }

  /** → { mermaid, extend } — réécriture sans perte. */
  getSource(): SequenceSource {
    if (this.#doc !== null) {
      return this.#doc.getSource();
    }
    return {
      mermaid: this.#rawMermaid,
      extend: cloneExtend(this.#rawExtend)
    };
  }

  /** → { autonumber, participants, items, extend } (contrat : modele). */
  getModel(): SequenceModel {
    if (this.#doc !== null) {
      return this.#doc.getModel();
    }
    return {
      autonumber: false,
      participants: [],
      items: [],
      extend: cloneExtend(this.#rawExtend).diagram ?? {}
    };
  }

  /**
   * Objets du diagramme dont le libellé contient `text` (contrat :
   * search) → Promise<[{ cle, libelle }]>. Sans délégué : casse,
   * accents et espaces ignorés ; ceux qui commencent par le texte,
   * puis les autres, par ordre alphabétique dans chaque groupe ; texte
   * vide : tous. Avec le délégué `search` : il reçoit tous les objets
   * (trouvés d'abord) et rend les clés à garder, dans l'ordre voulu.
   * Ne change rien (document, vue, sélection) et n'émet rien ; aucun
   * diagramme chargé : [] sans appeler le délégué.
   */
  async search(text: string): Promise<ObjectMatch[]> {
    if (typeof text !== 'string') {
      throw new TypeError('search(text) : text doit être une chaîne');
    }
    if (this.#doc === null) {
      return [];
    }
    const model = this.#doc.getModel();
    const delegates = this.#delegates;
    const delegate = delegates.search;
    if (typeof delegate !== 'function') {
      return searchModel(model, text);
    }
    const candidates = searchCandidates(model, text);
    // libellés du moment de l'appel : ni le délégué (qui peut toucher
    // aux candidats) ni une modification pendant l'attente n'y changent
    const labels = new Map(candidates.map((c) => [ c.cle, c.libelle ]));
    const answer: unknown = await delegate.call(delegates, text, candidates);
    if (!Array.isArray(answer)
      || answer.some((key) => typeof key !== 'string')) {
      throw new TypeError(
        'délégué search : il doit rendre un tableau de clés (chaînes)');
    }
    const matches: ObjectMatch[] = [];
    const seen = new Set<string>();
    for (const cle of answer as string[]) {
      const libelle = labels.get(cle);
      if (libelle !== undefined && !seen.has(cle)) {
        seen.add(cle);
        matches.push({ cle, libelle });
      }
    }
    return matches;
  }

  /**
   * Sélectionne par programme (contrat : select) : une clé (celle d'un
   * résultat de search) ou une liste de clés ; [] désélectionne. Amène
   * la sélection dans la partie visible (zoom inchangé) et émet
   * urban-sequence-select, comme un clic (la petite fenêtre intégrée,
   * placée au pointeur, ne s'ouvre pas). → false, sans rien changer
   * ni émettre, si une clé ne désigne aucun objet ou si aucun
   * diagramme n'est chargé. Marche en lecture seule.
   */
  select(keys: ObjectKey | ObjectKey[]): boolean {
    if (typeof keys !== 'string' && !Array.isArray(keys)) {
      throw new TypeError(
        'select(cle) : une clé ou un tableau de clés est attendu');
    }
    if (this.#doc === null) {
      return false;
    }
    const wanted = [ ...new Set(typeof keys === 'string' ? [ keys ] : keys) ];
    const known = this.#modelIds();
    if (wanted.some((key) => typeof key !== 'string' || !known.has(key))) {
      return false;
    }
    this.#anchor = wanted.length > 0 ? wanted[wanted.length - 1] : null;
    this.#propsWindow = null;
    this.#applySelection(wanted, { emit: true });
    this.#render();
    this.#reveal(wanted);
    return true;
  }

  /** Fait défiler la zone du dessin (zoom inchangé) pour montrer les
   * éléments s'ils sont hors de vue, avec une petite marge ; plus
   * grands que la zone : leur début (haut, gauche). Rien s'ils sont
   * déjà visibles ou pas encore dessinés. */
  #reveal(ids: string[]): void {
    const scroller = this.#scroller;
    if (scroller === null) {
      return;
    }
    const boxes = ids
      .map((id) => scroller.querySelector(
        `g[data-item-id="${ CSS.escape(id) }"]`))
      .filter((node): node is Element => node !== null)
      .map((node) => node.getBoundingClientRect());
    if (boxes.length === 0) {
      return;
    }
    const box = {
      left: Math.min(...boxes.map((b) => b.left)),
      right: Math.max(...boxes.map((b) => b.right)),
      top: Math.min(...boxes.map((b) => b.top)),
      bottom: Math.max(...boxes.map((b) => b.bottom))
    };
    const view = scroller.getBoundingClientRect();
    const margin = 24;
    const shift = (start: number, end: number, viewStart: number,
      size: number): number => {
      const viewEnd = viewStart + size;
      if (start >= viewStart && end <= viewEnd) {
        return 0;
      }
      return start < viewStart || end - start > size - 2 * margin
        ? start - viewStart - margin
        : end - viewEnd + margin;
    };
    scroller.scrollLeft += shift(box.left, box.right, view.left,
      scroller.clientWidth);
    scroller.scrollTop += shift(box.top, box.bottom, view.top,
      scroller.clientHeight);
  }

  /** → [Item] (contrat : getSelection). */
  getSelection(): Item[] {
    const model = this.getModel();
    const byId = new Map<string, Item>();
    for (const item of model.items) {
      byId.set(item.id, item);
    }
    for (const participant of model.participants) {
      byId.set(participant.id, participant);
    }
    return this.#selection
      .map((id) => byId.get(id))
      .filter((item): item is Item => item !== undefined);
  }

  /** → SVG courant, autonome (styles et thème intégrés), pour une
   * vignette (contrat : getDiagramSvg). */
  getDiagramSvg(): Promise<string> {
    return this.exportSvg();
  }

  /** SVG autonome du diagramme courant (contrat : exportSvg) : thème
   * actif, styles intégrés, sans sélection ni repères d'édition,
   * toujours à 100 % quel que soit le zoom. */
  exportSvg(): Promise<string> {
    const model = this.#doc?.getRenderModel()
      ?? { title: null, autonumber: false, participants: [], rows: [] };
    return Promise.resolve(svgOfModel(model, resolvedPalette(this),
      this.participantGap, this.#icons, this.#messageStyles));
  }

  /** Ce que le composant sait exporter (standard d'export urban-*,
   * contrat : getExportCapabilities) : statique, disponible avant tout
   * chargement et sur un élément jamais attaché. */
  getExportCapabilities(): Promise<ExportCapabilities> {
    return Promise.resolve(exportCapabilities(__URBAN_SEQUENCE_VERSION__));
  }

  /** Produit un export du diagramme (standard d'export urban-*,
   * contrat : exportDiagram) : calculé depuis le modèle, jamais depuis
   * le dessin affiché ; sans effet de bord ni événement. Rejette avec
   * une ExportError (code du standard). */
  exportDiagram(request: ExportRequest): Promise<ExportResult> {
    let source: ExportSource;
    if (this.#doc !== null) {
      source = { kind: 'document', doc: this.#doc };
    } else if (this.#state.kind === 'error') {
      source = {
        kind: 'invalid',
        // seul un texte illisible laisse l'état en erreur
        error: new UrbanSequenceError(
          this.#state.code as UrbanSequenceErrorCode, this.#state.message,
          { line: this.#state.line })
      };
    } else {
      source = { kind: 'none' };
    }
    return runExport(source, request, {
      palette: resolvedPalette(this),
      participantGap: this.participantGap,
      icons: this.#icons,
      messageStyles: this.#messageStyles
    });
  }

  /**
   * Modifie un item (contrat : update) : libellé, texte, émetteur /
   * destinataire / flèche d'un message, position / participants
   * d'une note, type et libellés de branches d'un bloc, type /
   * libellé d'un participant déclaré, annexe (`extend`). Émet
   * `urban-sequence-change` et met le dessin à jour.
   */
  update(id: string, patch: UpdatePatch): void {
    if (this.readonly) {
      const error = new UrbanSequenceError(
        'READONLY',
        'modification demandée alors que readonly',
        { id }
      );
      this.#emitError({ code: error.code, message: error.message, id });
      throw error;
    }
    if (this.#doc === null) {
      const error = new UrbanSequenceError(
        'UNKNOWN_ID',
        `aucun diagramme chargé : « ${ id } » est inconnu`,
        { id }
      );
      this.#emitError({ code: error.code, message: error.message, id });
      throw error;
    }
    try {
      this.#doc.update(id, patch);
    } catch (error) {
      if (error instanceof UrbanSequenceError) {
        this.#emitError({
          code: error.code,
          message: error.message,
          id: error.id
        });
      }
      throw error;
    }

    // la vue source repart du texte réécrit
    this.#pendingSource = null;
    this.#sourceError = null;
    this.#refreshDiagram();
    this.#emitChange();
  }

  /**
   * Modifie l'entrée d'annexe du diagramme entier (contrat :
   * updateDiagram) — par exemple ses références vers des objets de
   * l'hôte : `updateDiagram({ extend: { references: [ … ] } })`. Fusion clé à
   * clé, `null` retire une clé. Le Mermaid ne change pas ; émet
   * `urban-sequence-change`, s'annule comme toute modification. Un
   * Mermaid illisible n'empêche rien : l'annexe est gardée telle quelle
   * et modifiée.
   */
  updateDiagram(patch: DiagramPatch): void {
    if (this.readonly) {
      const error = new UrbanSequenceError(
        'READONLY', 'modification demandée alors que readonly');
      this.#emitError({ code: error.code, message: error.message });
      throw error;
    }
    const entry = (patch as { extend?: unknown } | null)?.extend;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new TypeError('updateDiagram attend { extend: { … } }');
    }
    if (this.#doc !== null) {
      this.#doc.updateDiagram(entry as Record<string, unknown>);
      this.#emitChange();
      return;
    }
    // pas de modèle (Mermaid illisible) : l'annexe brute est modifiée,
    // sans historique — rien n'est perdu quand le texte sera corrigé
    const merged = mergeEntry<DiagramExtend>(this.#rawExtend.diagram,
      entry as Record<string, unknown>);
    if (Object.keys(merged).length === 0) {
      delete this.#rawExtend.diagram;
    } else {
      this.#rawExtend.diagram = merged;
    }
    this.dispatchEvent(new CustomEvent(CHANGE_EVENT, {
      detail: this.getSource(),
      bubbles: true,
      composed: true
    }));
  }
}
