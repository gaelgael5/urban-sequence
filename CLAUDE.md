# urban-sequence — instructions pour l'agent

Éditeur de diagrammes de séquence en composant web `<urban-sequence>`
(React + TypeScript), stocké en **Mermaid pur** (`.mmd`) plus une
annexe `.extend.yaml`, livré en paquet Python `urban-sequence`
(`urban_sequence.mount(app, "/api/sequence")`).

## Le contrat fait foi

**`docs/contrat.yaml` est la référence de toute la surface publique**
(propriétés, méthodes, événements, codes d'erreur, formats stockés,
délégués). Avant d'ajouter ou de modifier un comportement :

- ce qui figure au contrat s'implémente tel quel — noms, signatures,
  codes d'erreur compris ;
- ce qui n'y figure pas est interne et ne se promet pas à l'hôte ;
- une évolution incompatible du contrat est une rupture : version
  majeure, discutée avant, jamais en passant ;
- les libellés affichés et les messages d'erreur ne font pas partie
  du contrat — un hôte s'appuie sur les codes, jamais sur les textes.

## Commandes

```bash
npm ci                     # installer (Node 22)
npm run all                # lint + typecheck + build + tests (la CI exécute ceci)
npm test                   # tests navigateur seuls (vitest + Chromium headless)
npm run build              # dist/urban-sequence.js + .css + types/
npm run build:site         # site de démonstration → dist-site/
npm run build:python       # assemble python/urban_sequence/static/ et aligne la version
node scripts/smoke-package.mjs dist        # le module se charge dans une page vierge
node scripts/smoke-site.mjs dist-site      # le site construit s'affiche
```

Tests Python du paquet (après `npm run build:python`) :

```bash
python -m venv /tmp/venv && /tmp/venv/bin/pip install -e python/ fastapi httpx pytest
node --experimental-strip-types scripts/dump-ts-models.mjs /tmp/ts-models
URBAN_SEQUENCE_TS_MODELS=/tmp/ts-models /tmp/venv/bin/python -m pytest python/tests -q
```

Le test de parité (`python/tests/test_parity.py`) compare le modèle
des deux parseurs sur les fixtures partagées
(`test/fixtures/roundtrip/`) ; sans la variable, il est sauté. Les
identifiants générés sont déterministes et doivent le rester **des
deux côtés** (même FNV-1a dans `src/model/ids.ts` et
`python/urban_sequence/parse.py`).

Dans le conteneur de dev, Chromium est préinstallé : poser
`CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium` avant `npm test`
et les smoke tests (la CI installe ses navigateurs normalement).

## Règles du dépôt

- La version vit dans `package.json` ; `npm run build:python` la
  recopie dans `python/urban_sequence/__init__.py`. Tag `v<version>`
  = publication PyPI (workflow `publish.yml`).
- Chaque ticket qui ajoute un comportement visible l'ajoute aussi au
  site de démonstration (`site/`), et le consigne dans `CHANGELOG.md`.
- Le paquet Python ne fait que **servir** les fichiers construits en
  v1 — pas de parseur Python.
- Parseur et réécriture Mermaid : en TypeScript, dans le composant
  (le site Pages est statique, sans Python). Mermaid.js n'est **pas**
  une dépendance : parseur et rendu sont maison.
