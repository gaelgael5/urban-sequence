import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';

/* Styles internes du composant : dans le Shadow DOM, jamais dans la
 * page hôte. */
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
  font: 14px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}
.urban-sequence-waiting {
  max-width: 44em;
  padding: 16px 20px;
  text-align: center;
}
.urban-sequence-waiting strong {
  display: block;
  margin-bottom: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
`;

function WaitingView() {
  return (
    <div className="urban-sequence-waiting">
      <strong>&lt;urban-sequence&gt;</strong>
      <span>
        Éditeur de diagrammes de séquence — squelette en place, le
        dessin du diagramme arrive avec le ticket «&nbsp;Rendu SVG
        maison&nbsp;».
      </span>
    </div>
  );
}

/**
 * `<urban-sequence>` — éditeur de diagrammes de séquence stockés en
 * Mermaid pur (`.mmd`) plus une annexe `.extend.yaml`.
 *
 * Le composant rend dans un shadow root : ses styles ne touchent pas
 * la page hôte et les styles de la page ne l'altèrent pas. La surface
 * publique est figée par `docs/contrat.yaml` ; à ce stade (squelette),
 * l'élément n'affiche qu'un texte d'attente.
 */
export class UrbanSequenceElement extends HTMLElement {
  #container: HTMLDivElement;
  #root: Root | null = null;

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
    this.#root.render(<WaitingView />);
  }
}
