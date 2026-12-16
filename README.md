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

> État : version 0.1.0 publiée — lecture, rendu, réécriture sans
> perte, édition au dessin, imports Mermaid et PlantUML. Exports
> PlantUML et SVG à venir (voir `CHANGELOG.md`).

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
`/api/sequence/types/`, et les capacités d'export (standard urban-*)
dans `/api/sequence/export-capabilities.json`.

L'écart minimal entre deux participants voisins se règle par
l'attribut `participant-gap` (px, 42 par défaut) :
`<urban-sequence participant-gap="80">`.

Rattacher un élément à un objet de l'hôte (la carto d'Ossie, par
exemple) : la grille de l'hôte écrit la clé d'annexe `reference`,
avec les mêmes champs qu'urban-bpmn et urban-dmn —
`apply(id, { extend: { reference: { cle: 'FLX-1', type: 'flux', nom: 'Flux commande' } } })`,
`reference: null` pour la retirer. Le composant n'interprète pas
`cle` : il montre un pictogramme de lien sur le message ou le
participant, avec le nom en info-bulle (absent des exports).

Styler les messages selon le type de leur objet lié : l'hôte envoie
la même table qu'à `urban-archimate` pour ses relations —

```js
editor.setReferenceStyles({
  flux: { motif: 'plein', couleur: '#c0392b', epaisseur: 2 },
  evenement: { motif: 'pointilles', couleur: '#2e6fd8' }
});
```

Un message dont la `reference` a pour type une clé de la table prend
ce style ; un champ absent garde le trait de la flèche Mermaid (un
`-->>` avec `{ couleur }` reste en tirets), `motif` le remplace (la
pointe reste celle de la flèche et prend la couleur). Le changement
se voit tout de suite et suit l'édition (lier, délier un objet). Le
style n'est jamais enregistré : `.mmd` et annexe identiques avec ou
sans table. `exportSvg` et `exportDiagram` le dessinent ; `toSvg` et
`exportDocument` le reçoivent par l'option `referenceStyles`. Valeur
invalide (motif inconnu, épaisseur hors de 1 à 6, couleur vide) :
ignorée avec un avertissement en console. `{}` retire tout ;
`getReferenceStyles()` relit la table retenue.

Rattacher le diagramme entier à des objets de l'hôte : quand rien
n'est sélectionné, la grille de l'hôte écrit leurs références (mêmes
champs) dans l'entrée `diagram` de l'annexe —
`element.updateDiagram({ extend: { references: [ { cle: 'DOM-COMMANDE', type: 'domaine', nom: 'Domaine Commande' } ] } })`
— et les relit par `element.getModel().extend.references` (même champ
`extend` dans `urban_sequence.parse`). Rien n'est dessiné : c'est
l'hôte qui les montre ; la modification s'annule comme les autres.

Icônes de participants : l'hôte fournit son catalogue
(`element.icons = { base: '<svg …>…</svg>' }`, SVG assaini à
l'entrée ; `currentColor` pour suivre le thème) ; un participant les
reçoit par l'annexe (`items.<alias>.icon: base`), jamais par le
`.mmd`. Le composant ne livre aucune icône.

Pour afficher sa propre grille de propriétés à la place de la petite
fenêtre intégrée, l'hôte écoute `urban-sequence-select`, appelle
`preventDefault()` et modifie par `apply(id, patch)` — voir
`site/demo.js` (onglet « Propriétés » de la démonstration).

Pour retrouver un objet par son libellé (boîte de recherche de
l'hôte) — mêmes noms qu'aux autres composants urban-* :

```js
const matches = await editor.search('commande');
// → [{ cle: 'm-7f3a', libelle: 'Créer la commande' }, …]
editor.select(matches[0].cle);   // sélectionne, montre l'objet → true
```

`search` est asynchrone (avec ou sans délégué) et ne change rien. Il
compare sans casse, accents ni espaces répétés, rend d'abord les
libellés qui commencent par le texte, puis ceux qui le contiennent,
par ordre alphabétique dans chaque groupe ; texte vide : tous les
objets. Le libellé est le nom dessiné, ou la clé pour un objet sans
nom (zone `rect`). `select` prend une clé ou une liste de clés, fait
défiler jusqu'à la sélection si elle est hors de vue (zoom inchangé)
et émet `urban-sequence-select` comme un clic : la grille de l'hôte
suit d'elle-même. Clé inconnue ou aucun diagramme : `false`, rien ne
change.

Pour filtrer sur ses propres données (la carto, objets reliés
compris), l'hôte fournit le délégué `search` : il reçoit le texte et
**tous** les objets du diagramme — `{ cle, libelle, trouve, objet }`,
les trouvés d'abord, `objet` étant l'Item vivant avec son `extend`
(dont `reference`, l'objet de l'hôte) — et rend les clés à garder,
dans l'ordre voulu (une promesse est attendue). Exemple : les
participants reliés par un message à un participant dont l'objet de
l'hôte a pour responsable X :

```js
editor.delegates = {
  async search(texte, candidats) {
    const carto = await chargerCarto();   // données de l'hôte, par clé
    const responsableX = (cle) => {
      const ref = candidats.find((c) => c.cle === cle)?.objet.extend.reference;
      return ref !== undefined && carto.get(ref.cle)?.responsable === 'X';
    };
    const relieAX = (cle) => candidats.some(({ objet: m }) =>
      m.kind === 'message' &&
      ((m.from === cle && responsableX(m.to)) ||
       (m.to === cle && responsableX(m.from))));
    return candidats
      .filter((c) => c.trouve && c.objet.kind === 'participant' && relieAX(c.cle))
      .map((c) => c.cle);
  }
};
```

Une clé inconnue ou en double est ignorée ; si le délégué rejette,
`search` rejette avec la même erreur ; une réponse qui n'est pas un
tableau de chaînes donne un `TypeError`. Case « Délégué search » et
champ « Recherche » de la démonstration.

## Gestes au dessin

Disponibles quelle que soit la valeur de `toolbox` (`default` ou
`none`) ; décrits dans `docs/contrat.yaml`, section `comportements`.

- **Clic** : sélectionne l'élément touché, sinon le plus proche du
  pointeur ; au survol, curseur « main » sur ce qui est cliquable.
- **Lasso** : glisser depuis le vide sélectionne les éléments
  entièrement contenus (Ctrl/Maj ajoute).
- **Tracer un message** : appuyer sur un participant (sa boîte ou sa
  ligne de vie) — en maintenant l'appui, les éléments du dessous
  s'écartent d'environ 1 cm pour montrer où le message arrivera — et
  tirer jusqu'au destinataire. Le message `->>` est
  inséré à la hauteur du relâchement — dans la branche de bloc visée —
  puis sélectionné (l'hôte reçoit `urban-sequence-select` et affiche
  sa grille). Message vers lui-même : un pas de côté (environ 20 px,
  quelle que soit la largeur de la boîte) puis retour sur la ligne de
  départ, ou relâché juste à côté d'elle — la boucle s'affiche avant
  le relâchement ; tout droit le long de la ligne : une barre
  d'activation ; ailleurs ou Échap : rien. Jamais en lecture seule.
  Libellé par défaut : « message », comme l'outil de la boîte à
  outils — un libellé vide laisserait une flèche sans texte, difficile
  à viser pour la renommer.
- **Barre d'activation** : tirer verticalement le long de la ligne de
  vie d'un participant, sans la quitter, trace une barre (pas une
  flèche), calée sur les messages les plus proches ; un clic la
  sélectionne, Suppr la retire. Les barres écrites dans le texte
  (`A->>+B`, `B-->>-A`, `activate` / `deactivate`) sont dessinées,
  imbriquées comprises.
- **Déplacer un participant** (sa ligne de vie et ses messages
  suivent) : Ctrl+clic (Cmd sur Mac) sur son étiquette, ou double-clic
  en gardant le second appui, puis glisser à gauche ou à droite (un
  repère montre sa future place) ; ou flèches gauche / droite quand il
  est sélectionné.
- **Double-clic sur une étiquette** (message, nom d'un participant,
  note, condition d'un bloc) : le libellé s'édite sur place ; Entrée
  ou clic ailleurs valide, Échap annule.
- **Zoom** : boutons −, niveau, +, ajuster à la largeur (↔), ajuster
  pour lire (⤢) dans la barre du composant ; Ctrl/Cmd + molette ou
  pincement autour du pointeur ; Ctrl/Cmd + `+` / `-` / `0`. L'hôte
  fixe le zoom au chargement (`zoom="fit"`, `zoom="fit-width"`,
  `zoom="1.5"`…), le pilote par `zoomIn()`, `zoomOut()`,
  `zoomTo(niveau)`, `fit(mode?)` et peut retenir le choix grâce à
  `urban-sequence-zoom`.
- **Ajuster pour lire** : `fit()` sans argument prend le plus grand
  zoom où tout le diagramme tient, sans descendre sous 75 % ni monter
  au-delà de 150 %, et met le dessin au milieu de la zone. Trop grand
  même à 75 % : le milieu de la largeur et le début de la séquence
  sont montrés. `fit('width')` et `fit('all')` restent disponibles.
- **Centrage** : à tous les niveaux de zoom, un dessin plus petit que
  la zone est au milieu, sur les deux axes.
- **Annuler / rétablir** : Ctrl/Cmd+Z, Ctrl/Cmd+Maj+Z ou Ctrl+Y quand
  le dessin a le focus, ou les boutons ↶ ↷ de la barre d'édition. Un
  hôte avec sa propre boîte à outils (`toolbox="none"`) appelle
  `undo()` / `redo()` et grise ses boutons sur l'événement
  `urban-sequence-history` (`canUndo`, `canRedo`). L'historique
  (`undoDepth` actions, 100 par défaut) dure tant que le document est
  ouvert : enregistrer (`getSource()`) ne le vide pas, `setSource()`
  le vide — un hôte ne doit donc pas rappeler `setSource()` après
  chaque enregistrement.
- Un appui sur la boîte d'un participant ou à quelques pixels de sa
  ligne de vie démarre un tracé ; ailleurs dans le vide, un lasso :
  les deux gestes ne se confondent jamais.

## Contrat

La surface publique (propriétés, méthodes, événements, codes
d'erreur, formats stockés, délégués) est **figée** dans
[`docs/contrat.yaml`](docs/contrat.yaml), avec sa politique semver ;
ce qui n'y figure pas est interne. Les libellés et messages d'erreur
ne font pas partie du contrat : un hôte s'appuie sur les codes.

## Compatibilité Mermaid

Le texte stocké et `exportMermaid()` visent **Mermaid 11** (vérifié en
test avec Mermaid 11.17.2, qui n'est qu'une dépendance de test : le
composant ne l'embarque pas).

- Un `;` dans un libellé s'écrit `#59;` (Mermaid refuse un `;` brut) ;
  les codes numériques Mermaid (`#59;`, `#9829;`…) sont décodés dans
  le modèle. Un texte chargé tel quel reste réécrit sans perte ;
  `exportMermaid()` rend toujours un texte valide.
- `exportMermaid({ withTypes: true })` traduit une icône dont le nom
  est un type de participant Mermaid 11 (`database`, `queue`,
  `collections`, `boundary`, `control`, `entity`) en
  `participant A@{ "type" : "database" }` ; les autres icônes restent
  dans l'annexe. Cette syntaxe est relue et conservée.
- Depuis 2.2.0, ces six types sont **dessinés** : forme UML du type
  au-dessus du nom du participant (comme une icône, aux couleurs du
  thème). Une icône de l'annexe passe devant ; un type inconnu garde
  la boîte ordinaire.

## Exports selon le standard urban-*

Le composant suit le standard d'export commun aux composants
`urban-*` (version 1) : un hôte découvre les formats sans connaître
le composant, puis produit le fichier en un appel.

```js
const caps = await element.getExportCapabilities();
// { standard: '1', component: { name, version }, formats: [svg, png, mermaid, plantuml] }
const result = await element.exportDiagram({
  format: 'png',                 // svg | png | mermaid | plantuml
  options: { scale: 2, background: 'transparent' }
});
// result.content : string (svg, mermaid, plantuml) ou Uint8Array (png)
// result.filename, result.counts { exported, skipped }, result.warnings
```

| Format | Genre | Versions | Options |
|---|---|---|---|
| `svg` | `diagram` | `1.1` | `margin` (20), `background` (`#ffffff`), `theme` (`light` / `current`) |
| `png` | `diagram` | `1.2` | `scale` (2, de 1 à 4), `margin`, `background`, `theme` |
| `mermaid` | `sequenceDiagram` | `11`, `10` | `withIds` (false), `withTypes` (false) |
| `plantuml` | `sequence` | `1.2023+` | `withIds` (false) |

- L'export se calcule depuis le modèle : il marche sur un élément
  jamais mis dans la page, masqué ou hors écran, sans rien changer
  (ni sélection, ni vue, ni zoom, aucun événement).
- Une valeur inconnue (format, genre, version, option) est refusée
  avec une `ExportError` (`err.code` : `EXPORT_FORMAT_UNKNOWN`,
  `EXPORT_OPTION_INVALID`…), jamais remplacée par le défaut. Aucun
  document : `EXPORT_NO_DOCUMENT`.
- Ce qui ne se traduit pas est compté (`counts.skipped`) et signalé
  (`warnings`) : configuration `participant A@{ … }` retirée en
  Mermaid 10, icônes sans équivalent, flèches sans pointe et zones
  `rect` approchées en PlantUML…
- Côté serveur, le paquet Python publie la même description dans
  `export-capabilities.json` (servi par `mount`).
- Sans élément : `exportDocument({ mermaid, extend }, request)`, mêmes
  requête, résultat et erreurs.

Détail des règles : section `import_export.standard` de
[`docs/contrat.yaml`](docs/contrat.yaml). `exportSvg()`,
`exportMermaid()`, `exportPlantUml()` et `toSvg()` restent, inchangés.

## Export SVG

`await element.exportSvg()` rend un SVG autonome du diagramme
courant (thème actif, styles intégrés, sans repères d'édition, à
100 %). Sans élément : `import { toSvg } from '…/urban-sequence.js'`
puis `toSvg(texteMermaid)` (options : `palette`, `participantGap`).

## Import PlantUML — correspondances

`importPlantUml(text)` (et la fonction pure `fromPlantUml`)
convertissent un **diagramme de séquence** PlantUML, hors ligne.
Aucune perte silencieuse : chaque construction non convertie produit
un avertissement `PLANTUML_UNSUPPORTED` (ligne, motif). Choix
documentés :

| PlantUML | Mermaid |
|---|---|
| `->` / `-->` | `->>` / `-->>` |
| `->>` / `-->>` (flèche fine) | `-)` / `--)` (asynchrone) |
| `-x` / `--x` | `-x` / `--x` |
| `<-`, `<--`, `x-`… (inversées) | participants échangés |
| `boundary`, `control`, `entity`, `database`, `collections`, `queue` | `participant A@{ "type" : "database" }` — type de participant Mermaid 11, dessiné par le composant (forme au-dessus du nom) |
| `== Titre ==` (séparateur) | `Note over <premier>,<dernier>: == Titre ==` — note sur toute la largeur, à sa place ; les participants implicites sont alors déclarés, pour garder leur ordre |
| `return libellé` | `B-->>-A: libellé` — message retour pointillé de la dernière barre ouverte vers son appelant, qui ferme la barre |
| `activate` / `deactivate`, `A -> B ++`, `B --> A --` | identiques / `A->>+B`, `B-->>-A` |
| `par` … `else` | `par` … `and` |
| `group [libellé]` | `critical libellé` (le libellé est conservé — `rect` n'en affiche pas) |
| `note … end note` (multiligne) | une ligne, jointe par `<br/>` |
| `' commentaire` | `%% commentaire` |
| `autonumber [début [pas]]`, `title …` | identiques |

Non converti (avertissement) : délais `...`, `|||`, `ref over`,
`box`, `skinparam`, préprocesseur `!…`, couleurs, `create` /
`destroy`, `header` / `footer` / `legend`, `autoactivate` ; un
`return` sans barre ouverte. Un `return` dont la barre n'a pas
d'appelant connu (`activate` sans message reçu juste avant) ferme la
barre, avec un avertissement.

## Export PlantUML — correspondances

`element.exportPlantUml()` ou, sans élément, `toPlantUml(mermaid)`.
Chaque export des fixtures est vérifié par le vrai PlantUML en CI.
L'aller-retour n'est pas garanti sans perte ; ce qui change est listé
ici.

| Mermaid | PlantUML |
|---|---|
| `participant A as Nom` / `actor` | `participant "Nom" as A` / `actor` — tous déclarés, dans l'ordre |
| `participant A@{ "type" : "database" }` (et les cinq autres types) | `database A` (`boundary`, `control`, `entity`, `collections`, `queue`) |
| `->>` / `-->>` | `->` / `-->` |
| `-)` / `--)` | `->>` / `-->>` |
| `-x` / `--x` | `->x` / `-->x` |
| `->` / `-->` (sans pointe) | `->` / `-->` (PlantUML n'a pas de flèche sans pointe : **perte**) |
| `alt`/`else`, `opt`, `loop`, `break`, `critical` | identiques |
| `par`/`and` | `par`/`else` |
| `critical`/`option` | `critical`/`else` |
| `rect` | `group` (relu `critical` à l'import : **perte**) |
| `Note left of` / `right of` / `over A,B` | `note left of` / `right of` / `over A, B` |
| `Note over A,B: == Titre ==` | `== Titre ==` (séparateur) |
| `<br/>` | `\n` |
| `autonumber [début [pas]]`, `title` | identiques |
| `%% @id` | `' @id` |
| `A->>+B` / `B-->>-A` (activation) | `A -> B ++` / `B --> A --` (un `return` importé revient sous cette forme, équivalente) |
| `activate` / `deactivate` | identiques (deux changements d'activation d'un participant sur le même message sont fusionnés : PlantUML les refuse) |
| ligne non reconnue | `' [non converti] …` |

Texte : `~` (caractère d'échappement de PlantUML) est doublé, et les
marques Creole (`**`, `//`, `""`, `--`, `__`, `^^`), `<` et `\n`
littéral sont précédés de `~` ; l'import fait l'inverse. Pertes
connues à l'aller-retour : les guillemets d'un nom de participant
deviennent des apostrophes, les espaces en fin de libellé
disparaissent.

## Thème

Le dessin se règle par variables CSS posées sur l'élément (elles
héritent dans le shadow tree), comme pour `urban-dmn` :

```css
urban-sequence {
  --urban-sequence-font-family: 'IBM Plex Sans', system-ui, sans-serif;
  --urban-sequence-accent: #0f5c55;      /* numéros, étiquettes de blocs */
  --urban-sequence-text: #13232e;
  --urban-sequence-muted: #64727b;
  --urban-sequence-surface: #ffffff;
  --urban-sequence-border: #b9c7cc;
  --urban-sequence-note-background: #fdf6d8;
  --urban-sequence-note-border: #d6c47e;
  /* barres d'activation (depuis 1.2.0) ; défaut : surface et text */
  --urban-sequence-activation-background: #ffffff;
  --urban-sequence-activation-border: #13232e;
}
```

Sans variable, l'apparence par défaut — sobre, cohérente avec
`urban-dmn`. Les barres d'activation suivent `surface` (fond) et
`text` (contour) tant que leurs variables ne sont pas posées ; une
barre sélectionnée garde le contour `accent`. Liste complète et
défauts : section `theme` de [`docs/contrat.yaml`](docs/contrat.yaml). `getDiagramSvg()` rend un SVG autonome avec le thème
résolu.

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

Site de démonstration sur GitHub Pages : le workflow `pages.yml` le
publie à chaque push sur `main`. **Activation unique, à faire une
fois par le propriétaire du dépôt** (le jeton du workflow n'a pas le
droit de créer le site Pages) : *Settings → Pages → Build and
deployment → Source : GitHub Actions*, puis relancer le workflow
(*Actions → Pages → Run workflow*). Sans cette étape, l'adresse
répond 404.
