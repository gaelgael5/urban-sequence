/**
 * Logique de la page de démonstration, partagée entre la livraison
 * statique (GitHub Pages, site/main.ts) et la livraison FastAPI
 * (demo/index.html) : charge le fichier d'exemple et son annexe
 * dans l'élément (setSource), montre la réécriture sans perte
 * (getSource), le modèle (getModel) et une modification (update).
 *
 * `mod` est le module du composant (déjà importé : l'élément est
 * défini).
 */

export async function wire(mod, { fixturesBase }) {
  void mod;

  const editor = document.getElementById('editeur');
  const mermaidPanel = document.getElementById('source-mermaid');
  const annexePanel = document.getElementById('source-annexe');
  const modelePanel = document.getElementById('modele');
  const messages = document.getElementById('messages');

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

  try {
    const [ mermaid, extend ] = await Promise.all([
      fetchText('commande.mmd'),
      fetchText('commande.extend.yaml')
    ]);
    editor.setSource({ mermaid, extend });
  } catch (error) {
    messages.textContent = String(error);
  }
  refresh();

  document.getElementById('renommer').addEventListener('click', () => {
    const first = editor.getModel().items
      .find((item) => item.kind === 'message');
    if (first) {
      editor.update(first.id, { label: first.label + ' (bis)' });
    }
  });
}
