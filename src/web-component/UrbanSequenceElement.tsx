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
import { parseSequence } from '../model/parse.ts';
import { layoutDiagram } from '../render/layout.ts';
import { createMeasurer } from '../render/measure.ts';
import {
  effectiveFontFamily,
  livePalette,
  resolvedPalette
} from '../render/palette.ts';
import { renderSvg } from '../render/svg.ts';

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
.urban-sequence-diagram svg {
  display: block;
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

type ViewState =
  | { kind: 'empty' }
  | { kind: 'empty-diagram' }
  | { kind: 'diagram'; svg: string }
  | { kind: 'error'; code: string; message: string; line?: number };

function View({ state }: { state: ViewState }) {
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
      <div
        className="urban-sequence-diagram"
        dangerouslySetInnerHTML={{ __html: state.svg }}
      />
    );
  }
  if (state.kind === 'empty-diagram') {
    return (
      <div className="urban-sequence-empty">
        Diagramme vide — ajoutez des participants et des messages au
        texte Mermaid (<code>setSource</code>).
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
 * l'annexe, et le dessin SVG maison (`getDiagramSvg`). Chaque
 * élément dessiné porte son `data-item-id` — prise de la sélection
 * de l'epic « Édition au dessin ».
 */
export class UrbanSequenceElement extends HTMLElement {
  #container: HTMLDivElement;
  #root: Root | null = null;
  #state: ViewState = { kind: 'empty' };
  #doc: SequenceDocument | null = null;
  #rawMermaid = '';
  #rawExtend: SequenceExtend = emptyExtend();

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

  #render(): void {
    this.#container.classList.toggle('us-has-diagram',
      this.#state.kind === 'diagram');
    this.#root?.render(<View state={this.#state} />);
  }

  #emitError(detail: ErrorDetail): void {
    this.dispatchEvent(new CustomEvent(ERROR_EVENT, {
      detail,
      bubbles: true,
      composed: true
    }));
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

  /** Propriété du contrat : readonly (reflétée sur l'attribut). */
  get readonly(): boolean {
    return this.hasAttribute('readonly');
  }

  set readonly(value: boolean) {
    this.toggleAttribute('readonly', value);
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
    for (const orphan of this.#doc.orphans()) {
      this.#emitError({
        code: 'ORPHAN_ITEM',
        message: orphan.message,
        id: orphan.id
      });
    }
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

    this.#refreshDiagram();

    this.dispatchEvent(new CustomEvent(CHANGE_EVENT, {
      detail: this.#doc.getSource(),
      bubbles: true,
      composed: true
    }));
  }
}
