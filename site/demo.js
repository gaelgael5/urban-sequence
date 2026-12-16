/**
 * Logique de la page de démonstration, partagée entre la livraison
 * statique (GitHub Pages, site/main.ts) et la livraison FastAPI
 * (demo/index.html) : exemples à charger, fichier .mmd local,
 * panneaux Mermaid / annexe / modèle mis à jour à chaque
 * modification, téléchargements, bascule dessin / texte, update,
 * thème.
 *
 * `mod` est le module du composant (déjà importé : l'élément est
 * défini).
 */

/** Sérialisation YAML minimale de l'annexe (objet du contrat) :
 * textes sur plusieurs lignes en blocs littéraux, autres valeurs en
 * JSON (sous-ensemble de YAML). Ordre : version, diagram, items, puis
 * les autres clés racine de l'hôte. */
function extendToYaml(extend) {
  const entryLines = (entry, indent) => {
    const lines = [];
    for (const [ key, value ] of Object.entries(entry)) {
      if (typeof value === 'string' && value.includes('\n')) {
        lines.push(indent + key + ': |');
        for (const row of value.replace(/\n$/, '').split('\n')) {
          lines.push(indent + '  ' + row);
        }
      } else {
        lines.push(indent + key + ': ' + JSON.stringify(value));
      }
    }
    return lines;
  };
  const lines = [ 'version: ' + (extend.version ?? 1) ];
  if (extend.diagram !== undefined) {
    lines.push('diagram:', ...entryLines(extend.diagram, '  '));
  }
  lines.push('items:');
  for (const [ id, entry ] of Object.entries(extend.items ?? {})) {
    lines.push('  ' + id + ':', ...entryLines(entry, '    '));
  }
  const rest = Object.fromEntries(Object.entries(extend)
    .filter(([ key ]) => ![ 'version', 'diagram', 'items' ].includes(key)));
  lines.push(...entryLines(rest, ''));
  return lines.join('\n') + '\n';
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([ text ], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/* ------------------------------------------------------------------
 * Grille de propriétés de l'hôte (onglet « Propriétés »). Elle ne lit
 * que la surface du contrat : les Items de urban-sequence-select et
 * de getSelection(), et modifie par apply(id, patch).
 * ---------------------------------------------------------------- */

const KIND_LABELS = {
  participant: 'Participant',
  message: 'Message',
  note: 'Note',
  block: 'Bloc'
};
const PARTICIPANT_TYPES = [
  [ 'participant', 'Participant' ],
  [ 'actor', 'Acteur' ]
];
const ARROWS = [
  [ 'solid-arrow', 'Plein, flèche (->>)' ],
  [ 'dotted-arrow', 'Pointillé, flèche (-->>)' ],
  [ 'solid', 'Plein, sans pointe (->)' ],
  [ 'dotted', 'Pointillé, sans pointe (-->)' ],
  [ 'solid-cross', 'Plein, croix (-x)' ],
  [ 'dotted-cross', 'Pointillé, croix (--x)' ],
  [ 'solid-async', 'Plein, asynchrone (-))' ],
  [ 'dotted-async', 'Pointillé, asynchrone (--))' ]
];
const NOTE_POSITIONS = [
  [ 'over', 'Au-dessus' ],
  [ 'left', 'À gauche' ],
  [ 'right', 'À droite' ]
];
const BLOCK_TYPES = [
  [ 'alt', 'Si / Sinon' ],
  [ 'opt', 'Optionnel' ],
  [ 'loop', 'Boucle' ],
  [ 'par', 'Parallèle' ],
  [ 'critical', 'Critique' ],
  [ 'break', 'Interruption' ],
  [ 'rect', 'Zone' ]
];

/** Icônes d'exemple fournies par la page HÔTE (contrat : icons) — le
 * composant n'en livre aucune. `currentColor` : elles suivent le thème. */
const DEMO_ICONS = {
  serveur: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
    + 'stroke-width="1.6"><rect x="3" y="3" width="18" height="7" rx="1.5"/>'
    + '<rect x="3" y="14" width="18" height="7" rx="1.5"/>'
    + '<circle cx="7" cy="6.5" r="1" fill="currentColor"/>'
    + '<circle cx="7" cy="17.5" r="1" fill="currentColor"/></svg>',
  base: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
    + 'stroke-width="1.6"><ellipse cx="12" cy="5" rx="8" ry="3"/>'
    + '<path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/>'
    + '<path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
    + 'stroke-width="1.6"><path d="M4 7h16M4 12h16M4 17h16"/>'
    + '<path d="M18 4l3 3-3 3"/></svg>'
};
const ICON_CHOICES = [ [ '', '(aucune)' ],
  ...Object.keys(DEMO_ICONS).map((name) => [ name, name ]) ];

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const EMPTY = 'Sélectionnez un élément du diagramme pour afficher '
  + 'ses propriétés.';

function createPropertyGrid(root) {
  let current = null; // { id, signature } ou { diagram: true }
  let builtin = false; // fenêtre intégrée du composant active
  let committing = false; // modification venue de la grille elle-même
  let apply = null;
  let fields = []; // { control, sync(item) } — valeurs à resynchroniser
  let fieldCount = 0;

  const message = (text) => {
    current = null;
    fields = [];
    root.replaceChildren(el('p', { className: 'grille-vide' }, text));
  };

  const signature = (item, participants) => [
    item.id, item.kind, item.branches?.length ?? 0,
    participants.map((participant) => participant.id).join(',')
  ].join('|');

  const build = (item, editor) => {
    const participants = editor.getModel().participants;
    const readOnly = editor.readonly;
    current = { id: item.id, signature: signature(item, participants) };
    fields = [];
    const rows = el('div', { className: 'grille-lignes' });
    const error = el('div', { className: 'grille-erreur' });

    const commit = (patch) => {
      error.textContent = '';
      try {
        apply(item.id, patch);
      } catch (failure) {
        error.textContent = '[' + (failure.code ?? 'erreur') + '] '
          + failure.message;
        refreshValues(editor);
      }
    };
    const row = (label, control) => {
      const id = 'grille-champ-' + (++fieldCount);
      control.id = id;
      rows.append(el('label', { htmlFor: id }, label), control);
      return control;
    };
    const text = (label, read, toPatch, { multiline = false } = {}) => {
      const control = multiline
        ? el('textarea', { rows: 3 })
        : el('input', { type: 'text' });
      control.disabled = readOnly;
      control.value = read(item);
      control.addEventListener('change',
        () => commit(toPatch(control.value)));
      fields.push({ control, sync: (it) => { control.value = read(it); } });
      return row(label, control);
    };
    const choice = (label, options, read, toPatch) => {
      const control = el('select', {},
        ...options.map(([ value, name ]) =>
          el('option', { value }, name)));
      control.disabled = readOnly;
      control.value = read(item);
      control.addEventListener('change',
        () => commit(toPatch(control.value)));
      fields.push({ control, sync: (it) => { control.value = read(it); } });
      return row(label, control);
    };
    const fixed = (label, value) =>
      row(label, el('code', { className: 'grille-fixe' }, value));
    // référence vers un objet de l'hôte (clé d'annexe `reference`,
    // mêmes champs qu'urban-bpmn / urban-dmn) : c'est ainsi que la
    // grille d'Ossie relie un message ou un participant à la carto
    const referenceFields = () => {
      const inputs = {
        cle: el('input', { type: 'text', disabled: readOnly,
          placeholder: 'ex. FLX-COMMANDE' }),
        type: el('input', { type: 'text', disabled: readOnly,
          placeholder: 'ex. flux' }),
        nom: el('input', { type: 'text', disabled: readOnly })
      };
      const read = (it) => it.extend?.reference ?? {};
      const sync = (it) => {
        for (const [ key, input ] of Object.entries(inputs)) {
          if (!input.contains(document.activeElement)) {
            input.value = read(it)[key] ?? '';
          }
        }
      };
      sync(item);
      const commitReference = () => {
        const cle = inputs.cle.value.trim();
        const type = inputs.type.value.trim();
        const nom = inputs.nom.value.trim();
        commit({ extend: { reference: cle === ''
          ? null : (nom === '' ? { cle, type } : { cle, type, nom }) } });
      };
      for (const input of Object.values(inputs)) {
        input.addEventListener('change', commitReference);
      }
      row('Référence (clé)', inputs.cle);
      row('Référence (type)', inputs.type);
      row('Référence (nom)', inputs.nom);
      fields.push({ control: inputs.cle, sync });
    };
    const participantOptions = participants.map((participant) =>
      [ participant.id, participant.label + ' (' + participant.id + ')' ]);

    fixed('Identifiant', item.id);
    if (item.kind === 'participant') {
      text('Libellé', (it) => it.label, (label) => ({ label }));
      choice('Type', PARTICIPANT_TYPES,
        (it) => it.type, (type) => ({ type }));
      // icône : clé de l'annexe, jamais le Mermaid
      choice('Icône', ICON_CHOICES, (it) => it.extend?.icon ?? '',
        (icon) => ({ extend: { icon: icon === '' ? null : icon } }));
      referenceFields();
    } else if (item.kind === 'message') {
      if (item.number !== null) {
        fixed('N° (auto)', String(item.number));
      }
      choice('Émetteur', participantOptions,
        (it) => it.from, (from) => ({ from }));
      choice('Destinataire', participantOptions,
        (it) => it.to, (to) => ({ to }));
      choice('Flèche', ARROWS, (it) => it.arrow, (arrow) => ({ arrow }));
      text('Libellé', (it) => it.label, (label) => ({ label }));
      referenceFields();
    } else if (item.kind === 'note') {
      choice('Position', NOTE_POSITIONS,
        (it) => it.position, (position) => ({ position }));
      const boxes = el('div', { className: 'grille-cases' });
      for (const participant of participants) {
        const box = el('input', {
          type: 'checkbox', value: participant.id, disabled: readOnly
        });
        box.checked = item.participants.includes(participant.id);
        box.addEventListener('change', () => {
          const chosen = [ ...boxes.querySelectorAll('input:checked') ]
            .map((input) => input.value);
          commit({ participants: chosen });
        });
        boxes.append(el('label', {}, box, ' ' + participant.label));
      }
      row('Participants', boxes);
      fields.push({
        control: boxes,
        sync: (it) => {
          for (const box of boxes.querySelectorAll('input')) {
            box.checked = it.participants.includes(box.value);
          }
        }
      });
      text('Texte', (it) => it.text, (value) => ({ text: value }),
        { multiline: true });
    } else if (item.kind === 'block') {
      choice('Type', BLOCK_TYPES, (it) => it.type, (type) => ({ type }));
      item.branches.forEach((_branch, index) => {
        text(index === 0 ? 'Libellé' : 'Branche ' + (index + 1),
          (it) => it.branches[index]?.label ?? '',
          (label) => ({
            branches: item.branches.map((_b, i) =>
              (i === index ? { label } : null))
          }));
      });
    }
    text('Description (Markdown)',
      (it) => it.extend?.description ?? '',
      (value) => ({ extend: { description: value === '' ? null : value } }),
      { multiline: true });

    root.replaceChildren(
      el('div', { className: 'grille-titre' },
        KIND_LABELS[item.kind] ?? item.kind),
      rows, error);
  };

  /** Rien n'est sélectionné : propriétés du diagramme entier, ici
   * ses références vers des objets de l'hôte (annexe
   * `diagram.references`, mêmes champs que la référence d'un élément),
   * écrites par updateDiagram — c'est le chemin de la grille d'Ossie. */
  const buildDiagram = (editor) => {
    const readOnly = editor.readonly;
    current = { diagram: true };
    fields = [];
    const error = el('div', { className: 'grille-erreur' });
    const list = el('div', { className: 'grille-references' });

    const collect = () => [ ...list.querySelectorAll('.grille-reference') ]
      .map((line) => {
        const [ cle, type, nom ] = [ ...line.querySelectorAll('input') ]
          .map((input) => input.value.trim());
        return nom === '' ? { cle, type } : { cle, type, nom };
      })
      .filter((ref) => ref.cle !== '' || ref.type !== '');
    const commit = () => {
      error.textContent = '';
      const references = collect();
      committing = true; // la grille montre déjà ce qu'elle écrit
      try {
        editor.updateDiagram({ extend: {
          references: references.length === 0 ? null : references } });
      } catch (failure) {
        error.textContent = '[' + (failure.code ?? 'erreur') + '] '
          + failure.message;
      } finally {
        committing = false;
      }
    };
    const addLine = (reference = {}) => {
      const input = (key, label, placeholder) => {
        const control = el('input', { type: 'text', disabled: readOnly,
          placeholder, value: reference[key] ?? '' });
        control.setAttribute('aria-label', label);
        control.addEventListener('change', commit);
        return control;
      };
      const line = el('div', { className: 'grille-reference' },
        input('cle', 'Clé de l’objet', 'clé (ex. DOM-COMMANDE)'),
        input('type', 'Type de l’objet', 'type (ex. domaine)'),
        input('nom', 'Nom de l’objet', 'nom (facultatif)'));
      if (!readOnly) {
        const remove = el('button', { type: 'button',
          title: 'Retirer cette référence' }, '×');
        remove.setAttribute('aria-label', 'Retirer cette référence');
        remove.addEventListener('click', () => {
          line.remove();
          commit();
        });
        line.append(remove);
      }
      list.append(line);
      return line;
    };
    for (const reference of editor.getModel().extend.references ?? []) {
      addLine(reference);
    }
    const children = [
      el('div', { className: 'grille-titre' }, 'Diagramme'),
      el('p', { className: 'grille-vide' }, EMPTY),
      el('div', { className: 'grille-sous-titre' },
        'Objets de l’hôte rattachés'),
      list
    ];
    if (!readOnly) {
      const add = el('button', { type: 'button',
        className: 'grille-ajouter' }, '+ Rattacher un objet');
      add.addEventListener('click',
        () => addLine().querySelector('input').focus());
      children.push(add);
    }
    root.replaceChildren(...children, error);
  };

  const selectedItem = (editor) => (current === null || current.diagram
    ? null
    : editor.getSelection().find((item) => item.id === current.id)
      ?? null);

  /** Valeurs remises à jour sans reconstruire (le champ en cours de
   * saisie garde le focus). */
  const refreshValues = (editor) => {
    const item = selectedItem(editor);
    if (item === null) {
      return;
    }
    for (const { control, sync } of fields) {
      if (!control.contains(document.activeElement)) {
        sync(item);
      }
    }
  };

  message('Chargement…');

  return {
    show(items, applyFn, editor) {
      apply = applyFn;
      builtin = false;
      if (items.length === 0) {
        buildDiagram(editor);
      } else if (items.length > 1) {
        message(items.length + ' éléments sélectionnés ('
          + items.map((item) => item.id).join(', ')
          + ') — la grille modifie un élément à la fois.');
      } else {
        build(items[0], editor);
      }
    },
    /** Après chaque modification : valeurs à jour, ou reconstruction
     * si la forme de l'élément a changé (branches, participants). */
    refresh(editor) {
      if (current === null) {
        return;
      }
      if (current.diagram) {
        // reconstruite (annulation, autre écrivain…), sauf si la
        // modification vient d'elle ou pendant une saisie
        if (!committing && !root.contains(document.activeElement)) {
          buildDiagram(editor);
        }
        return;
      }
      const item = selectedItem(editor);
      if (item === null) {
        buildDiagram(editor);
      } else if (signature(item, editor.getModel().participants)
        !== current.signature) {
        build(item, editor);
      } else {
        refreshValues(editor);
      }
    },
    /** Après un chargement (setSource) : rien n'est sélectionné. */
    reload(editor) {
      if (!builtin) {
        buildDiagram(editor);
      }
    },
    showBuiltin() {
      builtin = true;
      message('Fenêtre intégrée du composant active : les propriétés '
        + 's’affichent sur le dessin.');
    }
  };
}

/** Séparateur entre la colonne du composant et les onglets : à la
 * souris, au clavier (flèches, Maj = grand pas, Début / Fin), double-
 * clic pour revenir à la largeur par défaut. La largeur est retenue
 * dans le navigateur (simple confort : la page marche sans). */
function setupSplitter(handle, column) {
  const KEY = 'urban-sequence-demo:largeur';
  const DEFAULT = 60;
  const MIN = 25;
  const MAX = 80;
  const apply = (percent) => {
    const value = Math.min(MAX, Math.max(MIN, percent));
    column.style.flexBasis = value + '%';
    handle.setAttribute('aria-valuenow', String(Math.round(value)));
    return value;
  };
  const save = () => {
    try {
      localStorage.setItem(KEY, String(Math.round(current)));
    } catch {
      // stockage indisponible (navigation privée…) : sans mémoire
    }
  };
  let current = DEFAULT;
  try {
    current = Number(localStorage.getItem(KEY)) || DEFAULT;
  } catch {
    current = DEFAULT;
  }
  current = apply(current);

  const percentAt = (clientX) => {
    const area = column.parentElement;
    const style = getComputedStyle(area);
    const box = area.getBoundingClientRect();
    const left = box.left + parseFloat(style.paddingLeft);
    const width = box.width - parseFloat(style.paddingLeft)
      - parseFloat(style.paddingRight);
    return ((clientX - left) / width) * 100;
  };
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('actif');
  });
  handle.addEventListener('pointermove', (event) => {
    if (handle.hasPointerCapture(event.pointerId)) {
      current = apply(percentAt(event.clientX));
    }
  });
  const end = (event) => {
    if (!handle.classList.contains('actif')) {
      return;
    }
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
    handle.classList.remove('actif');
    save();
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 10 : 2;
    const next = {
      ArrowLeft: current - step,
      ArrowRight: current + step,
      Home: MIN,
      End: MAX
    }[event.key];
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    current = apply(next);
    save();
  });
  handle.addEventListener('dblclick', () => {
    current = apply(DEFAULT);
    save();
  });
}

export async function wire(mod, { fixturesBase }) {
  void mod;

  const editor = document.getElementById('editeur');
  editor.icons = DEMO_ICONS;
  const mermaidPanel = document.getElementById('source-mermaid');
  const annexePanel = document.getElementById('source-annexe');
  const modelePanel = document.getElementById('modele');
  const messages = document.getElementById('messages');
  let currentName = 'commande';

  // Onglets de la colonne de droite : Propriétés, Mermaid, Annexe.
  const showTab = (name) => {
    for (const tab of document.querySelectorAll('[data-onglet]')) {
      tab.setAttribute('aria-selected',
        String(tab.dataset.onglet === name));
    }
    for (const panel of document.querySelectorAll('[data-panneau]')) {
      panel.hidden = panel.dataset.panneau !== name;
    }
  };
  for (const tab of document.querySelectorAll('[data-onglet]')) {
    tab.addEventListener('click', () => showTab(tab.dataset.onglet));
  }

  setupSplitter(document.getElementById('separateur'),
    document.getElementById('colonne-editeur'));

  editor.addEventListener('urban-sequence-error', (event) => {
    const { code, message } = event.detail;
    const line = document.createElement('div');
    line.textContent = '[' + code + '] ' + message;
    messages.appendChild(line);
  });

  // après un chargement (setSource, import), la grille montre le
  // diagramme : rien n'est sélectionné (posé plus bas avec la grille)
  let onLoaded = () => {};
  const loaded = () => {
    onLoaded();
    refresh();
  };
  const refresh = (source) => {
    const data = source ?? editor.getSource();
    mermaidPanel.textContent = data.mermaid;
    annexePanel.textContent = JSON.stringify(data.extend, null, 2);
    modelePanel.textContent = JSON.stringify(editor.getModel(), null, 2);
  };

  editor.addEventListener('urban-sequence-change',
    (event) => refresh(event.detail));

  const fetchText = async (file) => {
    const response = await fetch(fixturesBase + file);
    if (!response.ok) {
      throw new Error(file + ' : HTTP ' + response.status);
    }
    return response.text();
  };

  const loadExample = async (name) => {
    messages.textContent = '';
    currentName = name;
    try {
      const mermaid = await fetchText(name + '.mmd');
      let extend;
      try {
        extend = await fetchText(name + '.extend.yaml');
      } catch {
        extend = undefined; // pas d'annexe pour cet exemple
      }
      editor.setSource({ mermaid, extend });
    } catch (error) {
      messages.textContent = String(error);
    }
    loaded();
  };

  for (const button of document.querySelectorAll('[data-exemple]')) {
    button.addEventListener('click', () => {
      loadExample(button.dataset.exemple);
      for (const other of document.querySelectorAll('[data-exemple]')) {
        other.classList.toggle('actif', other === button);
      }
    });
  }

  // fichier .mmd local : une erreur s'affiche sans casser la page
  const localInput = document.getElementById('fichier-local');
  localInput.addEventListener('change', () => {
    const file = localInput.files?.[0];
    if (!file) {
      return;
    }
    messages.textContent = '';
    currentName = file.name.replace(/\.mmd$/, '');
    const reader = new FileReader();
    reader.onload = () => {
      editor.setSource({ mermaid: String(reader.result) });
      loaded();
    };
    reader.readAsText(file);
    localInput.value = '';
    for (const other of document.querySelectorAll('[data-exemple]')) {
      other.classList.remove('actif');
    }
  });

  // téléchargements du Mermaid et de l'annexe courants
  document.getElementById('dl-mmd').addEventListener('click', () => {
    download(currentName + '.mmd',
      editor.getSource().mermaid, 'text/plain');
  });
  document.getElementById('dl-yaml').addEventListener('click', () => {
    download(currentName + '.extend.yaml',
      extendToYaml(editor.getSource().extend), 'text/yaml');
  });

  // Export SVG autonome (contrat : exportSvg), thème actif compris.
  document.getElementById('dl-svg').addEventListener('click', async () => {
    download(currentName + '.svg', await editor.exportSvg(),
      'image/svg+xml');
  });

  // Export PlantUML (contrat : exportPlantUml).
  document.getElementById('dl-puml').addEventListener('click', () => {
    download(currentName + '.puml', editor.exportPlantUml(), 'text/plain');
  });

  // Import / export Mermaid (contrat : importMermaid, exportMermaid)
  document.getElementById('export-sans-ids')
    .addEventListener('click', () => {
      download(currentName + '-sans-ids.mmd',
        editor.exportMermaid({ withIds: false, withTypes: true }),
        'text/plain');
    });
  // Export selon le standard urban-* : la fenêtre ne connaît pas le
  // composant, elle se construit depuis getExportCapabilities() (ce
  // que ferait un hôte comme Ossie) et produit par exportDiagram().
  const exportPanel = document.getElementById('panneau-export');
  const exportChoice = document.getElementById('export-choix');
  const exportOptions = document.getElementById('export-options');
  const exportReport = document.getElementById('export-compte-rendu');
  const capabilities = await editor.getExportCapabilities();
  const select = (label, choices, onChange) => {
    const wrap = document.createElement('label');
    wrap.textContent = label + ' ';
    const input = document.createElement('select');
    for (const choice of choices) {
      input.add(new Option(choice.label, choice.id));
    }
    input.addEventListener('change', () => onChange?.());
    wrap.appendChild(input);
    exportChoice.appendChild(wrap);
    return input;
  };
  const formatInput = select('Format', capabilities.formats,
    () => showFormat());
  let genreInput;
  let versionInput;
  let optionInputs = [];
  const currentFormat = () => capabilities.formats
    .find((format) => format.id === formatInput.value);
  function showFormat() {
    const format = currentFormat();
    genreInput?.parentElement.remove();
    versionInput?.parentElement.remove();
    genreInput = select('Genre', format.genres);
    versionInput = select('Version', format.versions);
    exportOptions.textContent = '';
    optionInputs = format.options.map((option) => {
      const wrap = document.createElement('label');
      let input;
      if (option.type === 'enum') {
        input = document.createElement('select');
        for (const value of option.values) {
          input.add(new Option(value.label, value.id));
        }
        input.value = option.default;
      } else {
        input = document.createElement('input');
        if (option.type === 'boolean') {
          input.type = 'checkbox';
          input.checked = option.default;
        } else if (option.type === 'number') {
          input.type = 'number';
          input.min = option.min ?? '';
          input.max = option.max ?? '';
          input.step = 'any';
          input.value = option.default;
          input.style.width = '5em';
        } else {
          input.value = option.default;
          input.style.width = '7em';
        }
      }
      if (option.type === 'boolean') {
        wrap.append(input, ' ' + option.label);
      } else {
        wrap.append(option.label + ' ', input);
      }
      exportOptions.appendChild(wrap);
      return { option, input };
    });
  }
  showFormat();
  document.getElementById('exporter').addEventListener('click', () => {
    exportPanel.hidden = !exportPanel.hidden;
  });
  document.getElementById('export-fermer').addEventListener('click', () => {
    exportPanel.hidden = true;
  });
  document.getElementById('export-lancer')
    .addEventListener('click', async () => {
      const options = {};
      for (const { option, input } of optionInputs) {
        options[option.id] = option.type === 'boolean' ? input.checked
          : option.type === 'number' ? Number(input.value) : input.value;
      }
      exportReport.textContent = '';
      const say = (text) => {
        const line = document.createElement('div');
        line.textContent = text;
        exportReport.appendChild(line);
      };
      try {
        const result = await editor.exportDiagram({
          format: formatInput.value, genre: genreInput.value,
          version: versionInput.value, options
        });
        download(result.filename, result.content, result.mediaType);
        const list = (counts) => Object.entries(counts)
          .map(([ key, n ]) => `${ key } ${ n }`).join(', ') || 'rien';
        say(`${ result.filename } — exportés : ${ list(result.counts.exported) }`
          + ` ; sautés : ${ list(result.counts.skipped) }`);
        for (const warning of result.warnings) {
          say(`[${ warning.code }] ${ warning.message }`);
        }
      } catch (error) {
        say(`[${ error.code ?? 'erreur' }] ${ error.message }`);
      }
    });

  const importPanel = document.getElementById('panneau-import');
  const importWarnings =
    document.getElementById('import-avertissements');
  document.getElementById('importer').addEventListener('click', () => {
    importPanel.hidden = !importPanel.hidden;
  });
  document.getElementById('import-fermer')
    .addEventListener('click', () => {
      importPanel.hidden = true;
    });
  const runImport = (how) => {
    importWarnings.textContent = '';
    try {
      const { warnings } = how(
        document.getElementById('import-texte').value);
      currentName = 'import';
      for (const warning of warnings) {
        const line = document.createElement('div');
        line.textContent = warning.message;
        importWarnings.appendChild(line);
      }
      loaded();
    } catch (error) {
      importWarnings.textContent =
        '[' + (error.code ?? 'erreur') + '] ' + error.message;
    }
  };
  document.getElementById('import-charger')
    .addEventListener('click',
      () => runImport((text) => editor.importMermaid(text)));
  document.getElementById('import-plantuml')
    .addEventListener('click',
      () => runImport((text) => editor.importPlantUml(text)));
  // Exemple PlantUML (depuis 2.2.0) : les phases == … == deviennent des
  // notes sur toute la largeur, les return des messages retour, et
  // entity / database / queue des formes dessinées.
  document.getElementById('import-exemple-plantuml')
    .addEventListener('click', () => {
      document.getElementById('import-texte').value = [
        '@startuml',
        'actor ADMIN',
        'entity PopUpTraitements',
        'entity Controller',
        'database "Base des traitements" as Base',
        'queue C21Engine',
        '== Traitement C21 ==',
        'ADMIN -> PopUpTraitements : Traitement',
        'activate PopUpTraitements',
        'PopUpTraitements -> Controller ++ : lancer(C21)',
        'Controller -> Base ++ : lire paramètres',
        'return paramètres',
        'return accepté',
        'deactivate PopUpTraitements',
        '== Publish to C21 ==',
        'ActionMsgOut -> C21Engine : Publish(EventGroup)',
        '@enduml'
      ].join('\n');
      runImport((text) => editor.importPlantUml(text));
    });

  // Boîte à outils de l'hôte (critère du ticket insertion) :
  // toolbox="none" masque celle du composant, l'hôte branche la
  // sienne sur les méthodes insert*.
  const hostToolboxToggle = document.getElementById('toolbox-hote');
  const hostToolbar = document.getElementById('barre-hote');
  hostToolboxToggle.addEventListener('change', () => {
    editor.toolbox = hostToolboxToggle.checked ? 'none' : 'default';
    hostToolbar.hidden = !hostToolboxToggle.checked;
  });
  hostToolbar.addEventListener('click', (event) => {
    const action = event.target.dataset?.hote;
    if (!action) {
      return;
    }
    if (action === 'undo' || action === 'redo') {
      editor[action]();
      return;
    }
    const participants = editor.getModel().participants;
    try {
      if (action === 'participant') {
        let i = 1;
        while (participants.some((p) => p.id === 'H' + i)) {
          i++;
        }
        editor.insertParticipant({
          id: 'H' + i, label: 'Hôte ' + i
        });
      } else if (action === 'message' && participants.length >= 2) {
        editor.insertMessage({
          from: participants[0].id,
          to: participants[1].id,
          label: 'depuis la boîte de l\'hôte',
          arrow: 'solid-arrow'
        });
      } else if (action === 'note' && participants.length >= 1) {
        editor.insertNote({
          position: 'over',
          participants: [ participants[0].id ],
          text: 'note de l\'hôte'
        });
      }
    } catch (error) {
      messages.textContent = String(error);
    }
  });

  // Zoom (contrat : zoom, fit, urban-sequence-zoom) : la démo retient
  // le dernier choix dans le navigateur ; le composant ne mémorise
  // rien. Sans choix retenu : « fit », ajusté pour lire, au milieu.
  const ZOOM_KEY = 'urban-sequence-demo:zoom';
  let savedZoom = null;
  try {
    savedZoom = localStorage.getItem(ZOOM_KEY);
  } catch {
    // stockage indisponible : zoom par défaut de la démo
  }
  editor.setAttribute('zoom', savedZoom || 'fit');
  editor.addEventListener('urban-sequence-zoom', (event) => {
    try {
      localStorage.setItem(ZOOM_KEY, event.detail.mode === 'fixed'
        ? String(event.detail.zoom) : event.detail.mode);
    } catch {
      // stockage indisponible : sans mémoire
    }
  });

  // Espace entre participants (contrat : participantGap).
  const gapInput = document.getElementById('espace-participants');
  gapInput.addEventListener('input', () => {
    editor.participantGap = Number(gapInput.value);
    refresh();
  });

  // Historique (contrat : undo / redo, urban-sequence-history) : la
  // boîte de l'hôte grise ses boutons selon canUndo / canRedo.
  editor.addEventListener('urban-sequence-history', (event) => {
    hostToolbar.querySelector('[data-hote="undo"]').disabled =
      !event.detail.canUndo;
    hostToolbar.querySelector('[data-hote="redo"]').disabled =
      !event.detail.canRedo;
  });

  // Délégué textEditor factice : un éditeur différent de la zone de
  // texte par défaut (c'est le chemin de BlockNote dans Ossie).
  const textEditor = (container, { value, onChange }) => {
    const wrap = document.createElement('div');
    wrap.className = 'delegue-editeur';
    const titre = document.createElement('div');
    titre.textContent = 'Éditeur de l\'hôte (factice)';
    const area = document.createElement('textarea');
    area.value = value;
    area.rows = 3;
    const compteur = document.createElement('small');
    compteur.textContent = value.length + ' caractères';
    area.addEventListener('input', () => {
      onChange(area.value);
      compteur.textContent = area.value.length + ' caractères';
    });
    wrap.append(titre, area, compteur);
    container.appendChild(wrap);
    return () => wrap.remove();
  };

  // Délégué search de l'hôte (contrat : delegues.search) : l'hôte
  // reprend la main sur la recherche et filtre sur les objets RELIÉS —
  // ici, aux participants trouvés il ajoute les messages qu'ils
  // envoient ou reçoivent (from / to). Un hôte réel lirait ses propres
  // données par objet.extend.reference.cle (la carto d'Ossie).
  const searchDelegate = (texte, candidats) => {
    const trouves = candidats.filter((c) => c.trouve);
    const participants = new Set(trouves
      .filter((c) => c.objet.kind === 'participant').map((c) => c.cle));
    const relies = candidats.filter(({ trouve, objet }) => !trouve
      && objet.kind === 'message'
      && (participants.has(objet.from) || participants.has(objet.to)));
    return [ ...trouves, ...relies ].map((c) => c.cle);
  };

  // Styles des messages selon le type de l'objet lié (contrat :
  // setReferenceStyles) : la même table que l'hôte envoie à
  // urban-archimate pour ses relations. Jamais enregistrée : le .mmd et
  // l'annexe ne changent pas.
  const REFERENCE_STYLES = {
    flux: { motif: 'plein', couleur: '#c0392b', epaisseur: 2.5 },
    evenement: { motif: 'pointilles', couleur: '#2e6fd8', epaisseur: 2 }
  };
  const stylesToggle = document.getElementById('styles-references');
  stylesToggle.addEventListener('change', () => {
    editor.setReferenceStyles(stylesToggle.checked ? REFERENCE_STYLES : {});
  });

  const delegateToggle = document.getElementById('delegue-factice');
  const searchDelegateToggle = document.getElementById('delegue-recherche');
  const applyDelegates = () => {
    editor.delegates = {
      ...(delegateToggle.checked ? { textEditor } : {}),
      ...(searchDelegateToggle.checked ? { search: searchDelegate } : {})
    };
  };
  delegateToggle.addEventListener('change', applyDelegates);
  searchDelegateToggle.addEventListener('change', () => {
    applyDelegates();
    showMatches();
  });

  // Grille de propriétés de l'HÔTE, dans l'onglet « Propriétés » :
  // la page appelle preventDefault() sur urban-sequence-select (la
  // fenêtre intégrée ne s'affiche pas) et modifie par apply() — c'est
  // le chemin de la property grid d'Ossie. La case « fenêtre
  // intégrée » montre l'autre chemin : un hôte sans grille.
  const builtinToggle = document.getElementById('fenetre-integree');
  const grid = createPropertyGrid(document.getElementById('grille'));
  onLoaded = () => {
    grid.reload(editor);
    showMatches();
  };
  editor.addEventListener('urban-sequence-select', (event) => {
    if (builtinToggle.checked) {
      grid.showBuiltin();
      return;
    }
    event.preventDefault();
    grid.show(event.detail.items, event.detail.apply, editor);
    if (event.detail.items.length > 0) {
      showTab('proprietes');
    }
  });
  editor.addEventListener('urban-sequence-change', () => {
    if (!builtinToggle.checked) {
      grid.refresh(editor);
    }
  });
  builtinToggle.addEventListener('change', () => {
    if (builtinToggle.checked) {
      grid.showBuiltin();
    } else {
      grid.show(editor.getSelection(),
        (id, patch) => editor.update(id, patch), editor);
    }
  });

  // Recherche (contrat : search, select) : l'hôte cherche un objet par
  // son libellé (search est asynchrone : le délégué search peut aller
  // chercher des données), puis le sélectionne par sa clé. select émet
  // urban-sequence-select comme un clic : la grille de l'hôte suit
  // (écouteur ci-dessus). Champ vide : rien n'est listé (search('')
  // rendrait tous les objets).
  const searchInput = document.getElementById('recherche');
  const searchResults = document.getElementById('resultats-recherche');
  const MAX_MATCHES = 8;
  let searchTurn = 0;
  async function showMatches() {
    const turn = ++searchTurn;
    const texte = searchInput.value;
    let matches;
    try {
      matches = texte.trim() === '' ? [] : await editor.search(texte);
    } catch (error) {
      if (turn === searchTurn) {
        searchResults.textContent = String(error);
      }
      return;
    }
    if (turn !== searchTurn) {
      return; // une frappe plus récente a déjà répondu
    }
    searchResults.replaceChildren();
    if (texte.trim() !== '' && matches.length === 0) {
      searchResults.textContent = 'aucun objet';
      return;
    }
    for (const match of matches.slice(0, MAX_MATCHES)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = match.libelle;
      button.title = `select('${ match.cle }')`;
      button.addEventListener('click', () => editor.select(match.cle));
      searchResults.append(button);
    }
    if (matches.length > MAX_MATCHES) {
      searchResults.append(`… ${ matches.length - MAX_MATCHES } de plus`);
    }
  }
  searchInput.addEventListener('input', showMatches);
  searchInput.addEventListener('keydown', async (event) => {
    if (event.key !== 'Enter' || searchInput.value.trim() === '') {
      return;
    }
    const [ first ] = await editor.search(searchInput.value)
      .catch(() => []);
    if (first !== undefined) {
      editor.select(first.cle);
    }
  });
  editor.addEventListener('urban-sequence-change', showMatches);

  document.getElementById('renommer').addEventListener('click', () => {
    const first = editor.getModel().items
      .find((item) => item.kind === 'message');
    if (first) {
      editor.update(first.id, { label: first.label + ' (bis)' });
    }
  });

  // Vue dessin / texte (propriété view du contrat).
  for (const button of document.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => {
      editor.view = button.dataset.view;
      for (const other of document.querySelectorAll('[data-view]')) {
        other.classList.toggle('actif', other === button);
      }
    });
  }

  // Thème par variables CSS --urban-sequence-* posées sur l'élément.
  const THEMES = {
    defaut: {},
    ossie: {
      '--urban-sequence-font-family':
        "'IBM Plex Sans', system-ui, sans-serif",
      '--urban-sequence-accent': '#0f5c55',
      '--urban-sequence-surface': '#ffffff',
      '--urban-sequence-text': '#13232e',
      '--urban-sequence-border': '#c3d2d5',
      '--urban-sequence-note-background': '#eef3f4',
      '--urban-sequence-note-border': '#c3d2d5',
      '--urban-sequence-activation-background': '#dcf1ee',
      '--urban-sequence-activation-border': '#0b6e6a'
    }
  };
  const VARIABLES = [ ...new Set(
    Object.values(THEMES).flatMap((theme) => Object.keys(theme))) ];
  for (const button of document.querySelectorAll('[data-theme]')) {
    button.addEventListener('click', () => {
      for (const name of VARIABLES) {
        editor.style.removeProperty(name);
      }
      for (const [ name, value ]
        of Object.entries(THEMES[button.dataset.theme] ?? {})) {
        editor.style.setProperty(name, value);
      }
      // la police change : recharger pour re-mesurer la mise en page
      editor.setSource(editor.getSource());
      loaded();
      for (const other of document.querySelectorAll('[data-theme]')) {
        other.classList.toggle('actif', other === button);
      }
    });
  }

  await loadExample('commande');
}
