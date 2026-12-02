# Reprise de session — 2 décembre 2026

Note d'état pour l'agent qui reprend le travail (session Claude
réinitialisée ce jour). Le pilotage se fait par le **backlog docflow**
du workspace `urban-sequence` (bloc `backlog`) ; ce fichier ne fait que
pointer ce qui ne se lit pas dans git.

## Où on en est

- Branche de travail : `claude/bold-volta-p8ynm9`, poussée.
  PR ouverte vers `main` :
  https://github.com/gaelgael5/urban-sequence/pull/2 (le merge
  met GitHub Pages à jour — critère 4 du ticket « Squelette »).
- Tous les tickets livrés sont `en_review` dans le backlog :
  - Epic **Socle** : Squelette, Parseur Mermaid sans perte, Rendu
    SVG maison, Vue source, Site de démonstration, Parseur Python
    (`urban_sequence.parse`, parité testée en CI).
  - Epic **Édition au dessin** : Sélection + fenêtre de propriétés,
    Délégué textEditor, Monter/descendre, Encadrer,
    Ajouter/supprimer + boîte à outils, Numérotation + lecture seule.
  - Epic **Import / export** : Import/export Mermaid ; Import
    PlantUML (voir CI ci-dessus).
- Restent à faire : **Export PlantUML** (`toPlantUml`), **Export SVG
  autonome** (`exportSvg` / `toSvg`), et les trois tickets de
  **clôture d'epic — à traiter avec Gael, jamais seul**.

## En attente de Gael

1. Merge de la PR #2 (la PR #1 a été fusionnée sur son état initial,
   Squelette + Parseur seulement), puis vérification de la page
   publiée.
2. Clôtures d'epics (questions d'intention dans chaque ticket de
   clôture).

`DUPLICATE_ID` : validé par Gael et inscrit au contrat (ajout
mineur).

## Choix structurants faits en route (déjà documentés)

- **Identifiants générés déterministes** des deux côtés : FNV-1a sur
  `kind:ligne:contenu`, base36, 6 caractères — le même calcul dans
  `src/model/ids.ts` et `python/urban_sequence/parse.py`, parité
  testée (`scripts/dump-ts-models.mjs` + `python/tests/test_parity.py`).
  Toute évolution doit rester synchrone.
- `remove()` sans argument = `Element.remove()` du DOM ; le
  `remove(ids)` du contrat prend toujours un tableau.
- Import PlantUML : `group` → `critical` (libellé conservé), flèches
  fines → asynchrones — tableau complet dans le README.
- Les lignes déplacées (moveUp/moveDown) gardent leur indentation
  d'origine (sans incidence Mermaid, assumé).
- CRLF : `[^\r]*` dans les deux parseurs (en JS « . » ne matche pas
  `\r`).

## Commandes

Tout est dans `CLAUDE.md` (npm run all, smoke tests, pytest avec le
dump de parité, `CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium`
dans le conteneur de dev). Processus : un ticket = statut `en_dev` →
implémentation + tests + démo (« chaque comportement visible va au
site de démonstration ») + CHANGELOG → commit poussé → CI verte →
`en_review`.
