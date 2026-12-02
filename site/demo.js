/**
 * Logique de la page de démonstration, partagée entre la livraison
 * statique (GitHub Pages, site/main.ts) et la livraison FastAPI
 * (demo/index.html) : charge le fichier d'exemple et son annexe,
 * et les affiche à côté de l'élément <urban-sequence>.
 *
 * `mod` est le module du composant (déjà importé : l'élément est
 * défini). À ce stade (squelette) l'élément n'expose pas encore
 * setSource : la page montre les fichiers stockés tels quels.
 */

export async function wire(mod, { fixturesBase }) {
  void mod;

  const load = async (file, targetId) => {
    const target = document.getElementById(targetId);
    try {
      const response = await fetch(fixturesBase + file);
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      target.textContent = await response.text();
    } catch (error) {
      target.textContent = '(' + file + ' indisponible : ' + error + ')';
    }
  };

  await Promise.all([
    load('commande.mmd', 'source-mermaid'),
    load('commande.extend.yaml', 'source-annexe')
  ]);
}
