import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';

import {
  CHANGE_EVENT,
  type SequenceExtend,
  type SequenceModel,
  type SequenceSource
} from '../contract/types.ts';
import {
  ERROR_EVENT,
  UrbanSequenceError,
  type ErrorDetail,
  type UrbanSequenceErrorCode
} from '../errors.ts';
import { SequenceDocument, type UpdatePatch } from '../model/document.ts';
import { cloneExtend, emptyExtend, normalizeExtend } from '../model/extend.ts';
import { parseSequence, type ParseSuccess } from '../model/parse.ts';
import { layoutDiagram } from '../render/layout.ts';
import { createMeasurer } from '../render/measure.ts';
import {
  effectiveFontFamily,
  livePalette,
  resolvedPalette
} from '../render/palette.ts';
import { renderSvg } from '../render/svg.ts';

/** Délai avant d'appliquer le texte tapé dans la vue source. */
const APPLY_DELAY_MS = 200;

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
  align-items: flex-start;
  justify-content: flex-start;
  overflow: auto;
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
.urban-sequence-diagram-wrap {
  display: flex;
  flex-direction: column;
  min-width: 100%;
}
.urban-sequence-diagram svg {
  display: block;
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

function View(props: {
  state: DiagramState;
  mode: 'diagram' | 'source';
  sourceText: string;
  sourceError: SourceError | null;
  readOnly: boolean;
  onSourceChange: (value: string) => void;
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
    return (
      <div className="urban-sequence-diagram-wrap">
        {props.sourceError !== null
          && <ErrorBanner error={props.sourceError} />}
        <div
          className="urban-sequence-diagram"
          dangerouslySetInnerHTML={{ __html: state.svg }}
        />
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
 * `update(id, patch)` limité au libellé, au texte d'une note et à
 * l'annexe, le dessin SVG maison (`getDiagramSvg`, `data-item-id`
 * sur chaque élément) et la vue source (`view="diagram|source"`).
 */
export class UrbanSequenceElement extends HTMLElement {
  static readonly observedAttributes = [ 'view', 'readonly' ];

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

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = COMPONENT_CSS;
    shadow.appendChild(style);
    this.#container = document.createElement('div');
    this.#container.className = 'urban-sequence-container';
    shadow.appendChild(this.#container);
  }

  connectedCallback(): void {
    if (!this.#root) {
      this.#root = createRoot(this.#container);
    }
    this.#render();
  }

  attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null
  ): void {
    if (oldValue === newValue) {
      return;
    }
    if (name === 'view' && this.view === 'diagram') {
      // retour au dessin : appliquer tout de suite le texte en cours
      this.#flushApply();
    }
    this.#render();
  }

  #render(): void {
    const mode = this.view;
    this.#container.classList.toggle('us-mode-source', mode === 'source');
    this.#container.classList.toggle('us-has-diagram',
      mode === 'diagram' && this.#state.kind === 'diagram');
    this.#root?.render(
      <View
        state={this.#state}
        mode={mode}
        sourceText={this.#sourceText()}
        sourceError={this.#sourceError}
        readOnly={this.readonly}
        onSourceChange={(value) => this.#onSourceChange(value)}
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

  #emitChange(): void {
    if (this.#doc === null) {
      return;
    }
    this.dispatchEvent(new CustomEvent(CHANGE_EVENT, {
      detail: this.#doc.getSource(),
      bubbles: true,
      composed: true
    }));
  }

  /** Avertissements d'un parse réussi + orphelins nouveaux. */
  #emitWarnings(parsed: ParseSuccess): void {
    for (const warning of parsed.warnings) {
      // DUPLICATE_ID : proposé au contrat (ajout mineur), voir
      // CHANGELOG — émis dès maintenant pour ne pas perdre
      // l'information
      this.#emitError({
        code: warning.code as UrbanSequenceErrorCode,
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

  /** Reconstruit le dessin depuis le document courant. */
  #refreshDiagram(): void {
    if (this.#doc === null) {
      return;
    }
    const layout = layoutDiagram(
      this.#doc.getRenderModel(), effectiveFontFamily(this), measure);
    this.#state = layout === null
      ? { kind: 'empty-diagram' }
      : { kind: 'diagram', svg: renderSvg(layout, livePalette()) };
    this.#render();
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
    this.#refreshDiagram();
    this.#emitWarnings(parsed);
    this.#emitChange();
  }

  // ------------------------------------------------------ contrat

  /** Propriété du contrat : readonly (reflétée sur l'attribut). */
  get readonly(): boolean {
    return this.hasAttribute('readonly');
  }

  set readonly(value: boolean) {
    this.toggleAttribute('readonly', value);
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
      this.#emitError({
        code: parsed.error.code,
        message: parsed.error.message,
        line: parsed.error.line
      });
      return;
    }

    this.#doc = new SequenceDocument(parsed, extend);
    this.#refreshDiagram();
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

  /** → { autonumber, participants, items } (contrat : modele). */
  getModel(): SequenceModel {
    if (this.#doc !== null) {
      return this.#doc.getModel();
    }
    return { autonumber: false, participants: [], items: [] };
  }

  /** → SVG courant, autonome (styles et thème intégrés), pour une
   * vignette (contrat : getDiagramSvg). */
  getDiagramSvg(): Promise<string> {
    if (this.#doc === null) {
      return Promise.resolve(
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" '
        + 'height="40"><text x="10" y="25">(aucun diagramme)</text>'
        + '</svg>');
    }
    const layout = layoutDiagram(
      this.#doc.getRenderModel(), effectiveFontFamily(this), measure);
    if (layout === null) {
      return Promise.resolve(
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" '
        + 'height="40"><text x="10" y="25">(diagramme vide)</text>'
        + '</svg>');
    }
    return Promise.resolve(renderSvg(layout, resolvedPalette(this)));
  }

  /**
   * Modifie un item (contrat : update). À ce stade : `label`
   * (message, participant déclaré), `text` (note), `extend` (tous
   * les items). Émet `urban-sequence-change` et met le dessin à
   * jour.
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
}
