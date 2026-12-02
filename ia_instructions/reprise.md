# Reprise de session — 2 décembre 2026

Note d'état pour l'agent qui reprend le travail (session Claude
réinitialisée ce jour). Le pilotage se fait par le **backlog docflow**
du workspace `urban-sequence` (bloc `backlog`) ; ce fichier ne fait que
pointer ce qui ne se lit pas dans git.

## Où on en est

- Branche de travail : `claude/bold-volta-p8ynm9`, poussée.
  PR ouverte vers `main` :
  https://github.com/gaelgael5/urban-sequence/pull/1 (le merge
  déclenchera GitHub Pages — critère 4 du ticket « Squelette »).
- Dernier commit : `5ce2981` (import PlantUML). **Sa CI était encore
  en cours au moment du reset** : vérifier le run sur ce sha ; si
  vert, passer le ticket « Import PlantUML vers Mermaid » en
  `en_review` dans le backlog (il est resté `en_dev`).
- Tous les autres tickets livrés sont `en_review` dans le backlog :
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

1. **`DUPLICATE_ID`** : le critère 5 du ticket parseur exige un
   avertissement sur identifiant en double ; aucun code du contrat ne
   le couvre. Le composant émet `DUPLICATE_ID` via
   `urban-sequence-error` (signalé « proposé au contrat » dans le
   CHANGELOG). À inscrire dans `docs/contrat.yaml` (ajout mineur) si
   Gael valide.
2. Merge de la PR #1 (Pages), puis vérification de la page publiée.
3. Clôtures d'epics (questions d'intention dans chaque ticket de
   clôture).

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
