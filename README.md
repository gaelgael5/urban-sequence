# urban-sequence

Éditeur de **diagrammes de séquence** en composant web
(`<urban-sequence>`), stocké en **Mermaid pur** (`.mmd`) plus une
annexe `.extend.yaml`, et livré en **paquet Python** servi depuis
FastAPI / Starlette. Destiné à la cartographie
d'[Ossie-studio](https://github.com/gaelgael5), sur le même modèle
qu'`urban-archimate`, `urban-bpmn` et `urban-dmn`.

**Démonstration** : https://gaelgael5.github.io/urban-sequence/ ·
**PyPI** : https://pypi.org/project/urban-sequence/
(`pip install urban-sequence`)

> État : **squelette** — l'élément s'affiche avec un texte d'attente ;
> le parseur Mermaid et le rendu SVG maison arrivent avec les tickets
> suivants de l'epic « Socle ».

## Les choix qui structurent le dépôt

- **Le stockage est du Mermaid pur** : lisible, rendu par n'importe
  quel outil, et c'est le format que les IA écrivent le mieux. Ce qui
  ne rentre pas dans Mermaid (descriptions Markdown…) va dans une
  annexe `.extend.yaml` stockée à part, reliée par des identifiants
  stables en commentaires Mermaid `%% @<id>`.
- **Parseur et rendu maison, en TypeScript, dans le composant** :
  pas de format standard d'échange pour les diagrammes de séquence,
  pas d'éditeur graphique React open source maintenu, et Mermaid.js
  ne rend pas les flèches cliquables — il n'est **pas** utilisé.
- **Le paquet Python ne fait que servir les fichiers** construits en
  v1 — pas de parseur Python.

## Intégration (côté hôte)

```python
from fastapi import FastAPI
import urban_sequence

app = FastAPI()
urban_sequence.mount(app, "/api/sequence")
```

La page charge ensuite `/api/sequence/urban-sequence.js` (module ES)
et `/api/sequence/urban-sequence.css`, puis utilise l'élément :

```html
<link rel="stylesheet" href="/api/sequence/urban-sequence.css" />
<script type="module" src="/api/sequence/urban-sequence.js"></script>
<urban-sequence></urban-sequence>
```

Les déclarations TypeScript du contrat sont servies sous
`/api/sequence/types/`.

## Contrat

La surface publique (propriétés, méthodes, événements, codes
d'erreur, formats stockés, délégués) est **figée** dans
[`docs/contrat.yaml`](docs/contrat.yaml), avec sa politique semver ;
ce qui n'y figure pas est interne. Les libellés et messages d'erreur
ne font pas partie du contrat : un hôte s'appuie sur les codes.

## Développement

```bash
npm ci                # Node 22
npm run all           # lint + typecheck + build + tests (comme la CI)
npm run build:site    # site de démonstration → dist-site/
npm run build:python  # assemble python/urban_sequence/static/
```

Déploiement de l'instance de dev/test : `./dev-deploy.sh [branche]`
(script unique idempotent `scripts/deploy-demo.sh` +
`demo/docker-compose.dev.yml`).
