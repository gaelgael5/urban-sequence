# Changelog

Politique de version : semver, sur la surface décrite par
[`docs/contrat.yaml`](docs/contrat.yaml) — une rupture de ce contrat
impose une version majeure et est annoncée ici.

## 0.1.0 — non publiée

Squelette du dépôt (epic « Socle ») :

- **Composant web `<urban-sequence>`** (React + TypeScript, Shadow
  DOM) : à ce stade l'élément n'affiche qu'un texte d'attente — le
  dessin du diagramme arrive avec le ticket « Rendu SVG maison ».
- **Contrat v1** recopié dans [`docs/contrat.yaml`](docs/contrat.yaml)
  depuis le document de référence du workspace ; sa forme machine est
  livrée en déclarations TypeScript (`types/contract/types.d.ts`).
- **Paquet Python `urban-sequence`** :
  `urban_sequence.mount(app, "/api/sequence")` sert
  `urban-sequence.js`, `urban-sequence.css` et `types/` depuis
  FastAPI / Starlette (tests pytest).
- **CI GitHub Actions** (`ci.yml`) : lint, typecheck, build, tests
  navigateur, smoke test du module sur page vierge, build + smoke du
  site, roue Python installée et testée.
- **GitHub Pages** (`pages.yml`) : site de démonstration statique —
  l'élément plus le fichier d'exemple `commande.mmd` et son annexe
  `commande.extend.yaml`.
- **Publication PyPI** (`publish.yml`) : sur tag `v*`, via trusted
  publishing.
- **Déploiement dev/test** : `dev-deploy.sh` →
  `scripts/deploy-demo.sh` (script unique idempotent) +
  `demo/docker-compose.dev.yml` ; l'application FastAPI de
  démonstration installe la roue et sert le composant par `mount`.
