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
 * descriptions en blocs littéraux, autres valeurs en JSON (sous-
 * ensemble de YAML). */
function extendToYaml(extend) {
  const lines = [ 'version: ' + (extend.version ?? 1), 'items:' ];
  const items = extend.items ?? {};
  for (const [ id, entry ] of Object.entries(items)) {
    lines.push('  ' + id + ':');
    for (const [ key, value ] of Object.entries(entry)) {
      if (typeof value === 'string' && value.includes('\n')) {
        lines.push('    ' + key + ': |');
        for (const row of value.replace(/\n$/, '').split('\n')) {
          lines.push('      ' + row);
        }
      } else {
        lines.push('    ' + key + ': ' + JSON.stringify(value));
      }
    }
  }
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

export async function wire(mod, { fixturesBase }) {
  void mod;

  const editor = document.getElementById('editeur');
  const mermaidPanel = document.getElementById('source-mermaid');
  const annexePanel = document.getElementById('source-annexe');
  const modelePanel = document.getElementById('modele');
  const messages = document.getElementById('messages');
  let currentName = 'commande';

  editor.addEventListener('urban-sequence-error', (event) => {
    const { code, message } = event.detail;
    const line = document.createElement('div');
    line.textContent = '[' + code + '] ' + message;
    messages.appendChild(line);
  });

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
    refresh();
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
      refresh();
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

  // Import / export Mermaid (contrat : importMermaid, exportMermaid)
  document.getElementById('export-sans-ids')
    .addEventListener('click', () => {
      download(currentName + '-sans-ids.mmd',
        editor.exportMermaid({ withIds: false }), 'text/plain');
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
      refresh();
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

  // Délégué textEditor factice : un éditeur différent de la zone de
  // texte par défaut (c'est le chemin de BlockNote dans Ossie).
  const delegateToggle = document.getElementById('delegue-factice');
  delegateToggle.addEventListener('change', () => {
    editor.delegates = delegateToggle.checked
      ? {
        textEditor: (container, { value, onChange }) => {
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
        }
      }
      : {};
  });

  // Hôte factice (critère du ticket sélection) : coché, il appelle
  // preventDefault() et affiche sa propre fiche à la place de la
  // fenêtre intégrée — c'est le chemin de la property grid d'Ossie.
  const hostToggle = document.getElementById('hote-factice');
  const hostCard = document.getElementById('fiche-hote');
  editor.addEventListener('urban-sequence-select', (event) => {
    if (!hostToggle.checked) {
      hostCard.hidden = true;
      return;
    }
    event.preventDefault();
    const [ item ] = event.detail.items;
    if (!item) {
      hostCard.hidden = true;
      return;
    }
    hostCard.hidden = false;
    hostCard.querySelector('pre').textContent =
      JSON.stringify(item, null, 2);
    hostCard.querySelector('button').onclick = () => {
      if (item.kind === 'message') {
        event.detail.apply(item.id, { label: item.label + ' *' });
      }
    };
  });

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
      '--urban-sequence-note-border': '#c3d2d5'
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
      refresh();
      for (const other of document.querySelectorAll('[data-theme]')) {
        other.classList.toggle('actif', other === button);
      }
    });
  }

  await loadExample('commande');
}
