# Changelog

Politique de version : semver, sur la surface décrite par
[`docs/contrat.yaml`](docs/contrat.yaml) — une rupture de ce contrat
impose une version majeure et est annoncée ici.

## 2.2.4 — 2026-12-21

Correctif : un avertissement ne cite plus qu'un extrait borné du
fichier. Aucun changement de contrat.

- **Citation bornée dans les messages** : un avertissement qui cite un
  texte venu du fichier (ligne PlantUML non reconnue, activation ou
  attributs ignorés, ligne gardée en commentaire à l'export,
  identifiant ou icône d'un participant…) n'en garde plus que les 120
  premiers caractères, suivis de « … » quand le texte a été coupé. Une
  ligne de 200 000 caractères sans espace donnait jusqu'ici un message
  aussi long, illisible, qui élargissait la page de l'hôte qui
  l'affiche.
  - Un texte plus court que la borne donne exactement le même message
    qu'avant ; la coupe ne sépare jamais un caractère hors du plan de
    base (emoji).
  - Seul le message est coupé : à l'export PlantUML, la ligne gardée
    en commentaire reste entière dans le fichier produit.
  - Codes et forme des avertissements inchangés.

## 2.2.3 — 2026-12-20

Correctif de sécurité : un fichier PlantUML piégé ne bloque plus
l'import. Aucun changement de contrat.

- **Import PlantUML en temps linéaire** (`fromPlantUml`) : les
  lignes de message, de note, d'ouverture de bloc, de séparateur et
  de titre se lisent en un seul passage. Jusqu'ici, une longue suite
  de blancs, de tirets ou de flèches dans l'une de ces lignes (par
  exemple `a -> b`, quelques milliers de blancs, puis `!`) bloquait
  la conversion plusieurs minutes. Un hôte qui convertit des fichiers
  venus d'ailleurs, à l'affichage d'un dépôt par exemple, pouvait
  ainsi être bloqué par un seul fichier. Une ligne de 200 000
  caractères se convertit maintenant en moins d'une seconde.
  - La grammaire ne change pas. Les anciennes expressions restent
    dans les tests comme référence
    (`test/browser/plantuml-linear.spec.js`). La nouvelle lecture
    rend les mêmes groupes qu'elles sur toutes les lignes courtes
    d'un alphabet piégeux et sur des lignes tirées au hasard.
- **Gros fichiers** : trois coûts qui croissaient avec le carré du
  nombre de lignes sont devenus linéaires — les noms entre
  guillemets jamais déclarés, des barres d'activation fermées dans
  l'ordre où elles ont été ouvertes, et les participants implicites
  d'un fichier qui contient un séparateur (qui pouvait aussi faire
  échouer la conversion faute de pile). 100 000 lignes se
  convertissent en quelques secondes au plus.
- **Indentation plafonnée** : au-delà de 32 blocs imbriqués,
  l'indentation du Mermaid produit n'augmente plus. Sans plafond,
  quelques milliers de blocs imbriqués dans un petit fichier
  donnaient des centaines de millions de blancs. Mermaid ne lit pas
  l'indentation : le diagramme ne change pas.

## 2.2.2 — 2026-12-19

Correctif de sécurité : une ligne piégée ne bloque plus la lecture.
Aucun changement de contrat.

- **Lecture en temps linéaire** : les lignes de message, de note,
  de déclaration de participant et d'en-tête de bloc ou de branche
  se lisent en un seul passage, côté navigateur (`parseSequence`)
  comme côté Python (`urban_sequence.parse`). Jusqu'ici, une longue
  suite de blancs dans l'une de ces lignes (par exemple `A -> `,
  quelques milliers de blancs, puis `B`) bloquait la lecture
  plusieurs minutes. Un hôte qui lit des diagrammes venus d'ailleurs
  pouvait ainsi être bloqué par un seul fichier. 200 000 blancs se
  lisent maintenant en moins d'une seconde.
  - La grammaire ne change pas. Les anciennes expressions restent
    dans les tests comme référence (`test/browser/parse-linear.spec.js`,
    `python/tests/test_parse_linear.py`). La nouvelle lecture rend les
    mêmes groupes qu'elles sur toutes les lignes courtes d'un alphabet
    piégeux et sur des lignes tirées au hasard.
  - Un seul écart, côté TypeScript : une ligne qui contient `\r`,
    U+2028 ou U+2029 ailleurs qu'à la fin se lit désormais comme en
    Python, où ce sont des caractères ordinaires. Avant, les deux
    parseurs pouvaient classer une telle ligne différemment. L'écart
    touche aussi une déclaration sans nom dans un fichier CRLF
    (`participant ` ou `participant A as ` seuls sur leur ligne) :
    elle se lit maintenant comme en Python.

## 2.2.1 — 2026-12-18

Correctifs, relevés à la clôture de l'epic « Édition au dessin ».
Aucun changement de contrat.

- **Indentation du Mermaid réécrit** : quand une édition change le
  niveau d'un élément, ses lignes prennent l'indentation de leur
  nouveau niveau, commentaire `%% @id` compris (et, pour un bloc,
  en-tête, branches, `end` et tout le contenu). Cela vaut pour
  « Encadrer » (`wrap`), le retrait d'un cadre (`unwrap`) et ▲ ▼
  (`moveUp` / `moveDown`) quand l'élément entre dans un bloc ou en
  sort. Jusqu'ici, ces lignes gardaient leur ancienne indentation :
  le Mermaid restait valide, mais se lisait mal.
  - L'unité est celle du fichier : l'écart entre un en-tête de bloc
    et ses enfants. À défaut, c'est l'indentation du corps, ou
    2 espaces si le corps n'est pas indenté. Les tabulations restent
    des tabulations.
  - Les lignes qui ne changent pas de niveau restent identiques,
    indentation personnelle comprise. Les lignes vides restent vides.
- **Pastille de lien et numéro automatique** : la pastille d'un
  message relié à un objet de l'hôte se place désormais du côté du
  destinataire. Sur un message de droite à gauche (une réponse, par
  exemple), elle recouvrait le numéro, qui est au départ de la
  flèche. Les messages de gauche à droite ne changent pas.

## 2.2.0 — 2026-12-16

Import PlantUML : les phases, les retours et la forme des
participants ne se perdent plus — ajout au contrat
(`import_export.import_plantuml`, `export_plantuml`,
`comportements.icones.formes`), rien de retiré, signature de
`fromPlantUml` inchangée (`{ mermaid, warnings }`) :

- `== Titre ==` devient une note sur toute la largeur, à sa place :
  `Note over <premier>,<dernier>: == Titre ==`. Les participants
  implicites sont alors déclarés avant le premier séparateur, pour
  que la note ne change pas leur ordre (dans le composant comme dans
  Mermaid) ;
- `return libellé` devient le message retour pointillé de la
  dernière barre ouverte vers son appelant, qui ferme la barre :
  `B-->>-A: libellé`. Sans barre ouverte : avertissement ; barre sans
  appelant connu : fermée, avec avertissement ;
- `boundary`, `control`, `entity`, `database`, `collections`, `queue`
  deviennent des types de participants Mermaid 11
  (`participant A@{ "type" : "database" }`), sans avertissement ;
- le composant **dessine** ces six types : forme UML au-dessus du nom,
  en tête et en pied, aux couleurs du thème, accent à la sélection.
  Vaut pour tout texte Mermaid qui porte ces types, pas seulement
  pour l'import. Une icône de l'hôte (annexe) passe devant ; le
  modèle (`Participant.type`) ne change pas ; les exports SVG et PNG
  dessinent la forme ;
- export PlantUML : une note over `== Titre ==` redonne le séparateur,
  un type Mermaid 11 redonne son mot-clé (`database A`…) ; un retour
  s'écrit `B --> A --`, équivalent de `return` ;
- ce qui est converti n'est plus signalé ; un PlantUML qui se
  convertissait sans avertissement donne le même Mermaid qu'avant.

## 2.1.0 — 2026-12-15

Style des messages imposé par l'hôte selon le type de l'objet lié —
ajout au contrat (`setReferenceStyles`, `getReferenceStyles`, type
`MessageStyle`, `comportements.styles_messages`, option
`referenceStyles` de `toSvg` et `exportDocument`), rien de retiré :

- `setReferenceStyles({ <type>: { motif?, couleur?, epaisseur? } })`
  remplace toute la table (`{}` : rien d'imposé) ; même forme que le
  `RelationStyle` d'urban-archimate, l'hôte envoie la même table aux
  deux composants ;
- un message dont la `reference` (valide) a pour type une clé de la
  table prend ce style : `motif` (plein, tirets, pointillés) remplace
  celui de la flèche Mermaid, la pointe reste celle de la flèche ;
  `couleur` colore le trait et la pointe ; `epaisseur` (1 à 6 px)
  épaissit le trait, tirets et pointillés suivent ; un champ absent
  garde le trait de la flèche ;
- visible tout de suite, sans rechargement ; suit l'édition (lier,
  délier, changer le type) ; gardé après `setSource` ; permis avant
  l'ajout au document et en lecture seule ;
- jamais enregistré : `.mmd`, annexe, `exportMermaid`, `exportPlantUml`
  identiques ; aucun événement, aucun historique ;
- `exportSvg`, `getDiagramSvg`, `exportDiagram` (SVG, PNG) dessinent
  le style ;
- valeurs invalides ignorées champ par champ, avec un avertissement en
  console, jamais d'exception ;
- démonstration : exemple « Commande » relié à des flux et à un
  événement, case « Styles des messages » dans les options
  d'intégration.

## 2.0.0 — 2026-12-06

Recherche confiée à l'hôte (délégué `search`) et alignement de
`search` / `select` sur les autres composants urban-* (même contrat
qu'urban-archimate). Contrat v2.

**Ruptures** (la 1.3.0 a publié un `search` synchrone) :

- `search(text)` devient `search(texte)` **asynchrone** : il rend
  toujours `Promise<ObjectMatch[]>`, avec ou sans délégué ; un texte
  qui n'est pas une chaîne fait rejeter la promesse (`TypeError`) au
  lieu de lever ;
- le type `SearchMatch { slug, label }` est remplacé par
  `ObjectMatch { cle, libelle }` (mêmes valeurs, champs renommés) ;
- ordre des résultats : les libellés qui commencent par le texte,
  puis les autres, par ordre alphabétique dans chaque groupe
  (collation fr, numérique), puis par clé — auparavant égaux,
  commençant, contenant, dans l'ordre du document ;
- texte vide : tous les objets (auparavant `[]`) ; un objet sans nom
  (zone `rect`, bloc sans libellé) est désormais cherchable, sa clé
  lui sert de libellé (il était exclu) ;
- `select(cle)` rend un booléen : `false`, sans rien changer ni
  émettre, pour une clé inconnue ou sans diagramme chargé (auparavant
  `UNKNOWN_ID` levé et `urban-sequence-error` émis) ; il émet
  désormais `urban-sequence-select` comme un clic (même `detail`,
  annulable ; la petite fenêtre intégrée ne s'ouvre pas). Il accepte
  toujours une liste de clés, et amène toute la sélection dans la
  partie visible (le premier élément seulement en 1.3.0).

Migration : `await editor.search(t)`, `match.cle` / `match.libelle`
au lieu de `match.slug` / `match.label` ; tester le retour de
`select` au lieu d'attraper `UNKNOWN_ID` ; un hôte qui mettait sa
grille à jour après `select` peut s'en remettre à son écouteur
`urban-sequence-select`.

**Ajouts** :

- délégué facultatif `search(texte, candidats)` dans
  `UrbanSequenceDelegates` (type `SearchDelegate`) : appelé une fois
  par `search`, avec tous les objets du diagramme — trouvés d'abord,
  dans l'ordre par défaut, puis les autres par ordre alphabétique —,
  il rend les clés à garder, dans l'ordre voulu (tableau ou
  promesse) ; clés inconnues et doublons ignorés ; son rejet est
  propagé tel quel, une réponse qui n'est pas un tableau de chaînes
  donne un `TypeError` ; jamais appelé sans diagramme chargé ;
  lecture seule, aucun événement ;
- types `ObjectKey`, `ObjectMatch`, `SearchCandidate`
  (`{ cle, libelle, trouve, objet }`, `objet` = copie de l'Item
  vivant, avec son `extend`) et `SearchDelegate` ;
- démonstration : champ « Recherche » asynchrone, case « Délégué
  search » (aux participants trouvés, l'hôte ajoute les messages qui
  les relient).

## 1.3.0 — 2026-12-06

Ajuster pour lire et dessin au milieu — ajout au contrat
(`fit(mode?)`, mode `fit`, `comportements.zoom.lisible` et
`.centrage`), rien de retiré :

- `fit()` sans argument (ou `fit('fit')`, attribut `zoom="fit"`) : le
  plus grand niveau où tout le dessin tient dans la zone, borné à
  75–150 % pour rester lisible ; trop grand même à 75 % : le milieu
  de la largeur et le haut du dessin sont montrés ; le mode tient au
  redimensionnement et au rechargement, jusqu'à ce qu'un niveau soit
  choisi ;
- `urban-sequence-zoom` annonce le mode `fit`, et part aussi quand
  seul le mode change (même niveau) ;
- le dessin plus petit que la zone est au milieu, sur les deux axes,
  à tous les niveaux (il était collé en haut à gauche) ; pendant le
  tracé d'un message, il ne bouge pas sous le pointeur ;
- le bouton ⤢ de la barre passe à `fit()` (« Ajuster pour lire » ;
  il faisait « Tout afficher », toujours disponible par
  `fit('all')`) ;
- `fit()` appelé sans argument faisait jusqu'ici `fit('width')`
  (usage hors contrat, la signature demandait un mode) ;
- `fit('width')` / `fit('all')` laissent désormais la même marge à
  droite qu'à gauche (dessin au milieu) : niveau très légèrement
  inférieur à celui de la 1.2 ;
- démonstration : zoom « fit » par défaut quand aucun choix n'est
  retenu.

Rechercher un objet par son nom et le sélectionner — ajout au
contrat (`search(text)`, type `SearchMatch`, `select(slug)`,
`comportements.recherche`), rien de retiré :

- `search(text)` → `[{ slug, label }]` : participants, messages,
  notes et blocs dont le nom contient le texte (casse, accents,
  espaces et `<br>` ignorés) ; égaux d'abord, puis commençant par le
  texte, puis le contenant, ordre du document dans chaque groupe ;
  `slug` = l'id que prennent `select`, `update`, `apply` ; ne change
  ni le document, ni la sélection, ni la vue ; aucun composant visuel
  ajouté ;
- `select` accepte aussi un identifiant seul (`select('m-7f3a')`) ; il
  amène désormais l'élément sélectionné dans la partie visible s'il
  est hors de vue (défilement seul, zoom inchangé) ; toujours sans
  `urban-sequence-select`, `UNKNOWN_ID` pour un id inconnu ;
- démonstration : champ « Recherche » de l'hôte (`search` puis
  `select`, objet montré dans la grille).

## 1.2.0 — 2026-12-05

Barres d'activation colorables par l'hôte (ajout au contrat, nouvelle
section `theme` qui liste aussi les variables existantes) :

- `--urban-sequence-activation-background` : fond des barres ;
  défaut, la valeur de `--urban-sequence-surface` ;
- `--urban-sequence-activation-border` : leur contour ; défaut, la
  valeur de `--urban-sequence-text` ;
- sans ces variables, rendu identique à la version 1.0 ; une barre
  sélectionnée garde le contour `accent`, plus épais ;
- prises en compte à chaud, résolues par `exportSvg` /
  `getDiagramSvg` ; `toSvg` les reçoit par `palette.activationFill` /
  `palette.activationBorder` ;
- démonstration : le thème « Ossie » colore les barres (exemple
  « Constructions »).

Exports selon le standard urban-* (version 1) — ajout au contrat
(`import_export.standard`), rien de retiré :

- `getExportCapabilities()` : ce que le composant sait exporter, avant
  tout chargement et sur un élément jamais attaché ;
- `exportDiagram(request)` : `svg` (1.1), `png` (1.2, nouveau),
  `mermaid` (11 ou 10), `plantuml` (1.2023+), avec options (`margin`,
  `background`, `theme`, `scale`, `withIds`, `withTypes`), nom de
  fichier, compteurs et avertissements ; refus par `ExportError`
  (`EXPORT_FORMAT_UNKNOWN`, `EXPORT_OPTION_INVALID`,
  `EXPORT_NO_DOCUMENT`…), jamais de repli sur le défaut ;
- PNG : rastérisation du SVG hors page, dimensions = dessin ×
  `scale`, fond blanc par défaut ou transparent, mêmes octets d'un
  appel à l'autre ;
- Mermaid 10 : la configuration `participant A@{ … }` est retirée,
  comptée et signalée ;
- PlantUML : flèches sans pointe, zones `rect` et lignes non
  converties comptées et signalées ;
- export calculé depuis le modèle : même contenu pour un élément
  jamais attaché, masqué ou hors écran ; aucun effet de bord ;
- fonction pure `exportDocument(input, request, options)` ;
- paquet Python : `export-capabilities.json`, identique à
  `getExportCapabilities()` (vérifié par le test de fumée du paquet),
  servi par `mount` ;
- `exportSvg()` et `toSvg()` portent désormais `version="1.1"` sur la
  racine ; sur un élément jamais attaché, ils lisent le thème dans
  ses styles en ligne ;
- démonstration : bouton « Exporter… », fenêtre construite depuis
  `getExportCapabilities()`.

## 1.0.2 — 2026-12-04

Geste du message vers lui-même plus facile (contrat :
`comportements.trace.geste`, précision compatible) :

- il fallait s'écarter de la ligne de vie de plus d'une demi-boîte de
  participant avant de revenir : en pratique, le geste naturel (un
  pas de côté en descendant, puis retour) traçait une barre
  d'activation. S'écarter d'environ 20 px suffit désormais, quelle que
  soit la largeur de la boîte ; relâcher juste à côté de la ligne
  après l'avoir quittée vaut aussi ;
- la boucle du message vers lui-même s'affiche en aperçu avant le
  relâchement, comme la flèche vers un autre participant ou la barre
  d'activation ;
- glisser tout droit le long de la ligne de vie trace toujours une
  barre d'activation ;
- démonstration : le texte d'aide décrit les deux gestes.

CI et image de démonstration : `opentelemetry-api` est limité à
`< 1.46`. Sa version 1.46 change la signature de `get_logger`, que
FastAPI 0.165 appelle encore à l'ancienne : toute requête échouait.
Limite à retirer quand FastAPI suivra.

## 1.0.1 — 2026-12-04

Correction — tracer un message dans un bloc (contrat :
`comportements.trace`, précision `cadres`, sans changement de
surface) :

- l'étiquette d'un bloc (`[condition]`), le séparateur d'une branche
  (`else`, `and`, `option`) et le fond d'une zone colorée
  (`rect rgb(…)`) masquaient les lignes de vie qu'ils traversent : un
  appui à cet endroit ne démarrait aucun tracé. Il était donc
  difficile de tracer un message vers soi-même en tête de branche, et
  impossible dans une zone colorée. Ces cadres ne masquent plus la
  ligne de vie : un glissement y démarre le tracé, un clic y
  sélectionne toujours le bloc. Une flèche ou une note dessinée
  par-dessus une ligne de vie la masque toujours.

## 1.0.0 — 2026-12-03

**Rupture du contrat** (d'où la version majeure) — la clé
d'annexe `link { ref, label? }`, publiée en 0.2.0 et encore utilisée
par aucun hôte, est remplacée par `reference { cle, type, nom? }`,
alignée sur urban-bpmn et urban-dmn :

- `ItemLink` / `ExtendEntry.link` deviennent `ObjectReference` /
  `ExtendEntry.reference` ; `comportements.liens` devient
  `comportements.references` ;
- l'hôte écrit `apply(id, { extend: { reference: { cle, type, nom } } })`
  (ou `update`), `reference: null` la retire ; le marqueur montre le
  nom (sinon la clé) suivi du type ;
- une ancienne clé `link` n'est plus lue : elle reste dans l'annexe,
  sans marqueur ;
- démonstration : champs « Référence (clé / type / nom) » dans la
  grille.

Références du diagramme entier vers des objets de l'hôte (contrat :
entrée d'annexe `diagram`, méthode `updateDiagram`, champ `extend` de
`getModel()`, `comportements.references` — ajouts compatibles) :

- annexe : `diagram: { references: [{ cle, type, nom? }] }` (même
  forme `ObjectReference` que la référence d'un élément), plus les
  clés propres de l'hôte, conservées sans être lues ;
- `updateDiagram({ extend })` : fusion clé à clé (`null` retire),
  émet `urban-sequence-change`, s'annule et se rétablit, `READONLY` en
  lecture seule, `TypeError` si le patch est mal formé ; avec un
  Mermaid illisible, l'annexe est modifiée quand même ;
- lecture : `getModel().extend` (une copie), et le même `extend` dans
  `urban_sequence.parse` (Python) ;
- rien sur le dessin ni dans les exports : l'hôte montre ces
  références ;
- démonstration : quand rien n'est sélectionné, la grille montre
  « Diagramme » et les objets rattachés (rattacher, modifier,
  retirer) ; l'exemple « Commande » en porte deux ; le téléchargement
  `.extend.yaml` garde désormais `diagram` et les clés racine de
  l'hôte.

Correctifs :

- `docs/contrat.yaml` est de nouveau un YAML valide (une valeur non
  citée le cassait depuis 0.2.0) ; un test le vérifie, ainsi que la
  présence de chaque méthode et propriété du contrat sur l'élément.

## 0.2.0 — 2026-12-03

Icônes de participants fournies par l'hôte (contrat : propriété
`icons`, clé d'annexe `icon`, `comportements.icones` — ajouts
compatibles) :

- l'hôte donne son catalogue `{ nom: '<svg …>' }` ; un participant ou
  un acteur dont l'annexe porte `icon: nom` est dessiné avec l'icône
  au-dessus de son nom (26 px, en haut et en bas), à la place du
  bonhomme ; `currentColor` suit le thème ; le composant ne livre
  aucune icône ;
- SVG **assaini** à l'entrée : ni script, ni attribut `on…`, ni lien
  externe, ni `foreignObject` ;
- nom inconnu ou catalogue absent : dessin par défaut, sans
  avertissement ; le choix vit dans l'annexe, jamais dans le `.mmd` ;
- exports : `exportSvg` / `toSvg` (options `icons`, `extend`)
  intègrent l'icône ; `exportPlantUml` l'écrit en commentaire ;
- démonstration : trois icônes d'exemple fournies par la page hôte,
  champ « Icône » dans la grille de propriétés, l'API de l'exemple
  « Commande » en porte une.

Export PlantUML (contrat : `exportPlantUml()`, fonction pure
`toPlantUml(mermaid)`) :

- `@startuml … @enduml` : participants et acteurs (tous déclarés,
  dans l'ordre), les 8 flèches, notes, blocs et branches,
  `autonumber`, titre ; identifiants en commentaires `' @id` ; une
  ligne non convertie devient `' [non converti] …`, jamais perdue sans
  trace ; tableau des correspondances et des pertes au README ;
- échappement symétrique : `~` doublé, marques Creole, `<` et `\n`
  littéral précédés de `~` ; l'import PlantUML défait l'échappement,
  et garde désormais les lettres accentuées dans les alias (un alias
  `É` créait un participant en double) ;
- **CI** : chaque fixture exportée est vérifiée par le vrai PlantUML
  (version épinglée, empreinte contrôlée) ; tests d'aller-retour export
  → import sur toutes les fixtures ;
- démonstration : téléchargement « .puml ».

Export SVG autonome (contrat : `exportSvg()`, fonction pure
`toSvg(mermaid, options?)`) :

- même dessin que le composant, styles intégrés (aucune variable CSS
  de la page : le thème actif est résolu), sans sélection, survol ni
  repères d'édition (pastilles de description), toujours à 100 %
  quel que soit le zoom ; la pile de polices finit toujours par une
  famille générique (`sans-serif` ajouté au besoin) ;
- `toSvg` fonctionne sans élément dans la page (options : `palette`,
  `participantGap`) et lève `NOT_SEQUENCE` / `PARSE_ERROR` ;
- diagramme vide : un SVG valide « Diagramme vide » ;
  `getDiagramSvg()` (vignette) rend désormais le même SVG ;
- démonstration : téléchargement « .svg ».

Zoom (contrat : propriété / attribut `zoom`, méthodes `zoomIn()`,
`zoomOut()`, `zoomTo(niveau)`, `fit(mode)`, événement
`urban-sequence-zoom`, `comportements.zoom` — ajouts compatibles) :

- commandes dans la barre du composant, hors du dessin : −, niveau
  (clic = 100 %), +, ajuster à la largeur, tout afficher ; présentes
  aussi en lecture seule ;
- Ctrl/Cmd + molette et pincement zooment autour du pointeur (la
  molette seule fait défiler) ; Ctrl/Cmd + `+`, `-`, `0` ;
- de 25 % à 400 %, paliers 25, 50, 75, 100, 125, 150, 200, 300, 400 ;
  le mode ajusté tient au redimensionnement tant qu'aucun niveau
  n'est choisi ;
- clic au plus près, lasso, tracé, déplacement de participant,
  double-clic (le champ suit le zoom) marchent à tous les niveaux ;
- le zoom ne touche ni au Mermaid ni à l'annexe, n'émet pas de
  changement ; vignette et exports à 100 % ;
- démonstration : le zoom est retenu dans l'espace de travail.

Espace entre les participants (contrat : propriété `participantGap`,
attribut `participant-gap`, ajout compatible) :

- l'hôte règle l'écart minimal entre deux boîtes de participants
  voisines (bord à bord, 42 px par défaut, dessin inchangé sans
  réglage) ; les libellés longs, notes et blocs élargissent toujours
  l'espace ; valeur invalide → 42 ; le dessin se recalcule aussitôt,
  sélection gardée ;
- démonstration : réglage dans les options d'intégration.

Déplacer un participant (contrat :
`comportements.deplacement.participant`, ajout compatible) :

- **Ctrl+clic (Cmd sur Mac) sur son étiquette, ou double-clic en
  gardant le second appui, puis glisser** à gauche ou à droite : un
  repère vertical montre sa future place, il la prend au relâchement
  (sa ligne de vie et ses messages suivent). Un appui simple glissé
  trace toujours un message ; Ctrl+clic sans glisser ajoute à la
  sélection ; un double-clic relâché édite le nom ;
- **flèches gauche / droite** sur un participant sélectionné ;
- réécriture : l'ordre des lignes `participant` / `actor` change, les
  participants implicites concernés sont déclarés ; alias, messages,
  notes et blocs inchangés ; même place, hors du dessin ou Échap :
  rien ; annulable ; pas en lecture seule.

Relier un élément à un objet de l'hôte (contrat : clé d'annexe `link`,
type `ExtendEntry.link` / `ItemLink`, `comportements.liens` — ajouts
compatibles) :

- le modèle prévoit le lien : `link: { ref, label? }` dans l'annexe
  d'un élément ; l'hôte l'écrit depuis sa propre grille par
  `apply(id, { extend: { link } })` (ou `update`), `link: null` le
  retire ; le composant n'interprète pas `ref` et ne navigue pas ;
- pictogramme de lien sur les messages et les participants reliés,
  info-bulle = libellé (sinon référence) ; lien mal formé gardé tel
  quel, sans marqueur ; absent des exports ; annulable ;
- démonstration : champs « Lien (réf.) » et « Lien (libellé) » dans
  la grille de l'hôte (onglet Propriétés).

Barres d'activation (contrat : `comportements.activations`, code
`UNMATCHED_DEACTIVATE` — ajouts compatibles ; le modèle du contrat ne
change pas, l'hôte ne reçoit rien de nouveau) :

- dessin des barres sur les lignes de vie, depuis les raccourcis
  `A->>+B` / `B-->>-A` et les lignes `activate` / `deactivate` ;
  activations imbriquées empilées et décalées ; une activation jamais
  fermée va jusqu'en bas ; `deactivate` sans activation ouverte :
  avertissement `UNMATCHED_DEACTIVATE`, la ligne est gardée ;
- **tirer verticalement le long d'une ligne de vie** (sans la
  quitter) trace une barre, pas une flèche : `activate X` après le
  message le plus proche du départ, `deactivate X` après celui le plus
  proche du relâchement ; un aperçu se cale pendant le geste. Revenir
  sur sa propre ligne de vie après l'avoir quittée fait toujours un
  message vers soi-même ;
- un clic sélectionne une barre, Suppr la retire (ses lignes ou ses
  raccourcis), Échap la désélectionne ; annulable ; pas en lecture
  seule ;
- PlantUML : l'import convertit `activate` / `deactivate` et `++` /
  `--` ; l'export écrit `++` / `--` et fusionne deux changements
  d'activation d'un participant sur le même message (PlantUML les
  refuse), vérifié par le vrai PlantUML.

Compatibilité Mermaid 11 (contrat : `import_export.mermaid`,
`exportMermaid({ withIds, withTypes })` — ajouts compatibles) :

- version annoncée : **Mermaid 11**, vérifiée par un test qui fait
  lire chaque fixture exportée par Mermaid 11.17.2 (dépendance de test
  seulement, le composant ne l'embarque pas) ;
- un `;` dans un texte (Mermaid le refuse) s'écrit `#59;` ; les codes
  numériques `#nn;` sont décodés dans le modèle, dans les deux
  parseurs (TypeScript et Python, parité vérifiée) ; un texte chargé
  tel quel reste réécrit sans perte, `exportMermaid()` rend toujours un
  texte valide ;
- `exportMermaid({ withTypes: true })` : une icône nommée comme un
  type de participant Mermaid 11 (`database`, `queue`, `collections`,
  `boundary`, `control`, `entity`) s'exporte en
  `participant A@{ "type" : … }` ; la syntaxe est relue et conservée
  par les deux parseurs ; l'import PlantUML écrit aussi ses `;` en
  `#59;` ;
- démonstration : « .mmd sans ids » exporte avec les types.

Double-clic sur une étiquette (contrat : `comportements.texte.double_clic`,
ajout compatible) :

- un champ de saisie se pose sur le texte d'un message, le nom d'un
  participant, le texte d'une note ou la condition d'une branche de
  bloc (`alt`, `else`, `loop`…) ; Entrée ou quitter le champ valide,
  Échap annule (aucun événement) ; une seule ligne du Mermaid change ;
- participant : un nom vide est refusé ; un participant implicite
  reçoit sa déclaration `participant X as Nom` sans changer l'ordre
  des participants (les implicites qui le précèdent sont déclarés avec
  lui) ; les messages gardent l'identifiant ;
- la modification passe par `update` : événement de changement,
  annuler / rétablir, fenêtre de propriétés à jour ;
- un `;` saisi s'écrit `#59;` (voir « Compatibilité Mermaid 11 »).

Annuler / rétablir (contrat : `undo()`, `redo()`, `canUndo`,
`canRedo`, `undoDepth` / attribut `undo-depth`, événement
`urban-sequence-history`, `comportements.annulation` — ajouts
compatibles) :

- toute modification du diagramme faite dans l'éditeur s'annule et se
  rétablit **à l'identique** (Mermaid et annexe) : dessin, boîte à
  outils, fenêtre de propriétés, `apply`, méthodes d'édition, vue
  source (une rafale de frappe = une action) ;
- profondeur réglable (100 par défaut) ; `setSource`, `importMermaid`
  et `importPlantUml` vident l'historique, enregistrer (`getSource`)
  non ;
- Ctrl/Cmd+Z, Ctrl/Cmd+Maj+Z, Ctrl+Y quand le dessin a le focus ;
  boutons ↶ ↷ dans la barre d'édition ; refus `READONLY` en lecture
  seule ;
- démonstration : boutons Annuler / Rétablir dans la boîte à outils
  de l'hôte, grisés selon `urban-sequence-history`.

Correction — barre « Encadrer » (bug signalé dans Ossie-studio) :

- avec `toolbox="none"`, la barre « Encadrer » flottait en haut à
  droite et cachait l'en-tête du dernier participant. La **barre
  d'édition** au-dessus du dessin est désormais présente dès que le
  diagramme est modifiable, boîte à outils intégrée ou non : la barre
  « Encadrer » y vit toujours (grisée sans sélection, espace réservé),
  ne recouvre jamais le dessin, reste visible au défilement et passe à
  la ligne si la place manque. Absente en lecture seule.

## 0.1.1 — 2026-12-02

Tracer un message au dessin (contrat : `comportements.trace`, ajout
compatible) :

- **appuyer sur un participant** (boîte ou ligne de vie) **et tirer
  jusqu'au destinataire** : un message `->>` « message » est inséré à
  la hauteur du relâchement, dans la branche de bloc visée, puis
  sélectionné — l'hôte reçoit `urban-sequence-select` et peut
  afficher sa grille. Relâché sur le participant de départ : message
  vers lui-même ; ailleurs ou Échap : rien ne change. Disponible
  **quelle que soit `toolbox`** (Ossie monte le composant avec
  `toolbox="none"` et ne pouvait plus ajouter de message), jamais en
  lecture seule ;
- **appui maintenu** sur une ligne de vie (300 ms) ou début de
  glissement : les éléments sous la place d'insertion **s'écartent
  d'environ 1 cm** (une ligne fantôme s'ouvre dans la mise en page, les
  blocs s'agrandissent), la flèche provisoire suit le curseur, à sa hauteur, et l'écart
  qui suit le pointeur montre la place où le message atterrira ; la ligne de vie visée est mise en évidence. Un appui
  long relâché sans glisser n'ajoute rien ;
- un appui sur la boîte d'un participant ou à moins de 8 px de sa
  ligne de vie démarre un tracé, ailleurs dans le vide un lasso : les
  deux gestes ne se confondent pas ;
- fixture `18-messages-traces.mmd` : parité des parseurs TypeScript
  et Python vérifiée.

## 0.1.0 — 2026-12-02

Sélection au clic plus simple (contrat :
`comportements.selection.clic` et `.curseur`, précisés) :

- un clic sélectionne l'élément **touché, sinon le plus proche** du
  pointeur (portée 28 px ; au-delà, désélection). Dans un cadre, un
  message proche l'emporte sur le cadre ; le cadre se prend par son
  bord, son bandeau de libellé ou ses séparateurs. Un participant se
  prend aussi par sa ligne de vie (une flèche qui y aboutit reste
  prioritaire). Même règle pour choisir émetteur et destinataire à
  l'insertion d'un message ;
- au survol, **curseur « main »** et surlignage léger de l'élément
  que le clic sélectionnerait.

Sélection au lasso (contrat : `comportements.selection.lasso`, ajout
compatible) :

- **Glisser depuis le vide** trace un rectangle ; au relâchement, les
  éléments **entièrement contenus** sont sélectionnés et
  `urban-sequence-select` est émis. Un bloc contenu est pris **seul**,
  sans son contenu (la sélection reste encadrable) ; à défaut
  d'élément, les participants dont la boîte est contenue.
  **Ctrl/Cmd ou Maj** ajoute à la sélection. Un glissement de moins
  de 5 px reste un clic. Possible aussi en lecture seule.

Démonstration, espace de travail :

- la page tient dans la fenêtre : le **diagramme descend jusqu'en
  bas**, commandes au-dessus, options d'intégration repliables ;
- **séparateur** entre le diagramme et les onglets (souris, clavier :
  flèches, Maj, Début / Fin ; double-clic = largeur par défaut ;
  largeur retenue par le navigateur) ;
- le **modèle** (`getModel()`) rejoint les onglets : Propriétés,
  Mermaid, Annexe, Modèle.

Mise en page (retours de test sur la démonstration en ligne) :

- **Boîte à outils en barre horizontale au-dessus du dessin**, dans
  le flux : elle ne recouvre plus le diagramme et ne défile pas avec
  lui (le dessin défile dans sa propre zone). La barre « Encadrer »
  y est toujours présente, grisée sans sélection, pour que le dessin
  ne se décale pas à la première sélection ; avec `toolbox="none"`,
  elle reste flottante.
- **Boutons ▲ ▼ côte à côte**, centrés sur la ligne de l'élément,
  dans une marge réservée à gauche du dessin : ils ne recouvrent ni
  l'élément voisin ni l'étiquette d'un bloc.
- **Démonstration** : la colonne de droite devient un panneau à
  onglets **Propriétés / Mermaid / Annexe**. La grille de propriétés
  est celle de l'hôte, hors du dessin (`urban-sequence-select` +
  `preventDefault()`, modifications par `apply()`) — le chemin de la
  property grid d'Ossie ; une case rétablit la fenêtre intégrée du
  composant (hôte sans grille).

Contrat (ajout mineur, compatible) :

- **Code `DUPLICATE_ID`** inscrit dans `codes_erreur` : avertissement
  émis par `urban-sequence-error` quand un identifiant `%% @id`
  apparaît deux fois dans le texte (`id` et `line` renseignés) ; le
  second élément reçoit un nouvel identifiant. Le composant l'émettait
  déjà, le contrat le promet désormais.

Import PlantUML (epic « Import / export ») :

- **`fromPlantUml(text)` → `{ mermaid, warnings }`** (fonction pure
  exportée par le module, hors ligne) et **`importPlantUml(text)`**
  qui la charge. Périmètre : déclarations (`participant`, `actor` ;
  `boundary` / `control` / `entity` / `database` / `collections` /
  `queue` → `participant` avec avertissement), alias `as` et noms
  entre guillemets, flèches (`->`→`->>`, `-->`→`-->>`, fines →
  asynchrones, croix, formes inversées = participants échangés),
  auto-messages, `alt/else`, `opt`, `loop`, `par`…`else` → `and`,
  `critical`, `break`, `group [libellé]` → `critical` (libellé
  conservé), notes gauche/droite/over y compris multilignes
  (`end note` → `<br/>`), `autonumber`, `title`, commentaires `'` →
  `%%`. Tableau complet au README.
- **Aucune perte silencieuse** : chaque construction non convertie
  (`activate`, `== … ==`, `...`, `|||`, `ref over`, `box`,
  `skinparam`, `!…`, couleurs…) produit `PLANTUML_UNSUPPORTED` avec
  la **ligne et le motif**. PlantUML illisible ou autre type de
  diagramme : `PLANTUML_PARSE_ERROR`, le diagramme courant n'est pas
  remplacé. Texte sans `@startuml` accepté si c'est une séquence.
- Démonstration : « Charger (PlantUML) » dans le panneau d'import,
  avertissements affichés.

Import et export Mermaid (epic « Import / export ») :

- **`importMermaid(text)` → `{ warnings }`** : charge un diagramme
  écrit ailleurs (Mermaid Live, documentation, IA) — l'annexe
  repart de zéro, les identifiants manquants sont **écrits tout de
  suite**, et le résultat liste les lignes conservées telles
  quelles (non éditables au dessin) et les identifiants en double.
  Un texte qui n'est pas un `sequenceDiagram` lève `NOT_SEQUENCE`
  sans remplacer le diagramme courant. Fonctionne aussi sur un
  élément vierge ; refusé en `readonly`.
- **`exportMermaid({ withIds })`** : le Mermaid courant ;
  `withIds: false` retire les commentaires `%% @id` pour coller le
  diagramme dans un outil tiers — export sans identifiants puis
  import : même dessin, nouveaux identifiants.
- Démonstration : panneau « Importer Mermaid… » (avec la liste des
  avertissements) et téléchargement « .mmd sans ids ».

Numérotation automatique et lecture seule (epic « Édition au
dessin ») :

- **`setAutonumber(false | true | { start, step })`** : écrit
  `autonumber` / `autonumber 10 5` dans le Mermaid (la ligne
  existante est remplacée à sa place) ; activer puis désactiver
  rend le texte de départ ; `step` nul ou négatif refusé. Les
  numéros sont dessinés sur les flèches et exposés en lecture seule
  (`number`). Interrupteur « N° auto » dans la boîte à outils.
- **Lecture seule** (bilan) : la sélection et son événement restent
  possibles ; aucune commande d'édition n'est visible (boîte à
  outils, boutons ▲ ▼, barre Encadrer, actions de bloc) ; la fenêtre
  de propriétés s'affiche en lecture ; toute modification refuse
  avec `READONLY`.

Ajouter et supprimer des éléments, boîte à outils (epic « Édition au
dessin ») :

- **Méthodes du contrat** : `insertParticipant` (alias validé — un
  mot sans espace ni caractère spécial — et unique, sinon refus
  explicite), `insertMessage` / `insertNote` (participants
  existants exigés, `UNKNOWN_ID` sinon ; `after` = id, sinon à la
  fin), `remove(ids)` — un bloc part avec son contenu, un
  participant avec sa déclaration, ses messages et ses notes, et
  les **entrées d'annexe suivent**. Le nouvel élément est
  sélectionné et l'événement de sélection émis.
- NB : `remove()` **sans argument** reste le `remove()` du DOM
  (l'élément se détache de la page) — `<urban-sequence>` est un
  HTMLElement ; le `remove(ids)` du contrat prend toujours un
  tableau.
- **Boîte à outils par défaut** (`toolbox="default"`), masquée par
  `toolbox="none"` : participant, acteur, message, réponse
  (pointillée), note, bloc (encadre la sélection). Ajout d'un
  message **en deux clics** sur les lignes de vie (émetteur puis
  destinataire, Échap annule), insertion après l'élément
  sélectionné sinon à la fin.
- **Touche Suppr** : supprime la sélection ; un participant qui a
  des messages demande **confirmation** et part avec eux. En
  `readonly` : tout refuse (`READONLY`), boîte à outils masquée.
- Démonstration : case « Boîte à outils de l'hôte »
  (`toolbox="none"` + méthodes `insert*`).

Encadrer une sélection dans un bloc (epic « Édition au dessin ») :

- **`wrap(ids, type, label?)`** : encadre une sélection **continue
  et de même niveau** dans un bloc (`alt`, `opt`, `loop`, `par`,
  `critical`, `break`, `rect`) — sinon `SELECTION_NOT_CONTIGUOUS`.
  Encadrer dans un bloc existant crée un bloc imbriqué ; le bloc
  créé devient la sélection.
- **`unwrap(blockId)`** : retire le cadre, le contenu de toutes les
  branches est conservé dans l'ordre ; `wrap` puis `unwrap` rend le
  Mermaid de départ. **`addBranch(blockId, label)`** ajoute un
  `else` / `and` / `option` vide (refusé sur un bloc à une seule
  branche possible).
- **Barre « Encadrer »** sur la sélection (type en clair : Si /
  Sinon, Optionnel, Boucle, Parallèle, Critique, Interruption,
  Zone ; saisie du libellé), grisée quand la sélection n'est pas
  continue. Dans la fenêtre d'un bloc : changer le type (déjà là),
  **ajouter une branche**, **retirer une branche** (son contenu
  remonte dans la précédente), **retirer le cadre**.

Monter / descendre un élément (epic « Édition au dessin ») :

- **`moveUp(id)` / `moveDown(id)`** : échange avec le voisin du même
  niveau ; au bord d'un bloc, l'élément **en sort** (juste au-dessus
  / au-dessous) ou **y entre** (fin de la dernière branche en
  montant, début de la première en descendant) ; passage d'une
  branche à l'autre (`else` / `and` / `option`) dans le même bloc.
  Un bloc entier se déplace aussi. Aux bords du diagramme :
  `INVALID_MOVE`. Le commentaire `%% @id` suit l'élément ; la
  numérotation `autonumber` est recalculée ; une suite de
  déplacements puis leurs inverses rend le Mermaid de départ (sur un
  texte aux identifiants écrits).
- **Boutons ▲ ▼** près de l'élément sélectionné (grisés aux bords),
  **flèches haut / bas** du clavier ; au survol d'un bouton, une
  **ligne de repère** montre où l'élément atterrira. L'élément reste
  sélectionné après le déplacement. En `readonly` : refus
  (`READONLY`), boutons masqués.
- Les lignes déplacées gardent leur texte exact (l'indentation
  d'origine suit l'élément — sans incidence Mermaid).

Description Markdown par le délégué textEditor (epic « Édition au
dessin ») :

- **Section « Description (Markdown) »** dans la fenêtre intégrée :
  monte le **délégué `textEditor`** du contrat
  (`element.delegates = { textEditor }` —
  `(container, { value, onChange, item }) => dispose`) ou, par
  défaut, une zone de texte simple. `onChange` écrit dans l'annexe
  (`items.<id>.description`) et émet `urban-sequence-change` ;
  `dispose` est appelé quand la sélection change ou que la fenêtre
  se ferme. Aucune dépendance BlockNote.
- Description **vidée** : la clé `description` est retirée de
  l'annexe, l'entrée disparaît si elle n'a plus aucune clé (dans un
  patch `extend`, une valeur `null` retire la clé).
- **Repère discret** (point accent) sur les éléments qui portent une
  description — messages, notes, blocs, participants — avec le début
  du texte en info-bulle. En `readonly`, la description s'affiche
  sans éditeur.
- Démonstration : case « Délégué textEditor factice » (éditeur de
  l'hôte différent du défaut).

Sélection remontée à l'hôte et fenêtre de propriétés (epic
« Édition au dessin ») :

- **Sélection au clic** sur une flèche, une note, un bloc (par son
  cadre ou son libellé) ou un participant ; multiple par Ctrl/Cmd +
  clic, plage par Maj + clic (ordre du document), Échap
  désélectionne ; surbrillance aux couleurs du thème.
- **Événement annulable `urban-sequence-select`** : `items` (les
  Items du contrat, `extend` compris — vide à la désélection) et
  `apply(id, patch)` qui renvoie une modification au diagramme.
  Sans `preventDefault()`, la **petite fenêtre de propriétés
  intégrée** s'affiche près de l'élément ; avec, l'hôte affiche son
  propre composant (property grid d'Ossie).
- Fenêtre intégrée par type — message : émetteur, destinataire
  (listes des participants existants : un participant inexistant est
  refusé), type de flèche, libellé ; note : position, participants
  (validés), texte ; bloc : type (contraint par le nombre de
  branches), libellés des branches ; participant : type, libellé
  (alias non modifiable ; participant implicite non éditable).
- Méthodes du contrat `select(ids)` (programmatique, sans événement
  ni fenêtre) et `getSelection()`.
- **`update(id, patch)` complété** : `from` / `to` / `arrow` d'un
  message, `position` / `participants` d'une note, `type` et
  `branches` (libellés) d'un bloc, `type` d'un participant déclaré —
  seule la ligne touchée est réécrite. En `readonly`, la sélection
  reste possible, la modification refuse (`READONLY`).
- Démonstration : case « Hôte factice » (preventDefault + fiche
  maison, avec `apply`).

Parseur Python en lecture pour les hôtes (epic « Socle ») :

- **`urban_sequence.parse(mermaid, extend=None)`** → le même modèle
  que `getModel()` côté TypeScript (participants, items avec
  identifiants, blocs, numéros, `extend` de chaque item), en dicts
  JSON-compatibles, sans dépendance. **Lecture seule** : pas de
  réécriture Python en v1. Erreurs typées `UrbanSequenceError` avec
  les codes du contrat (`PARSE_ERROR` avec ligne, `NOT_SEQUENCE`).
- **Identifiants générés DÉTERMINISTES des deux côtés** (FNV-1a sur
  « kind:ligne:contenu », base36, 6 caractères) : deux lectures du
  même texte rendent les mêmes identifiants, en TypeScript comme en
  Python — un hôte ne référence durablement que des identifiants
  écrits dans le texte. (Avant : identifiants aléatoires côté
  TypeScript.)
- **Parité testée** : les fixtures sont partagées (pas recopiées) et
  la CI compare le modèle JSON des deux parseurs sur chacune
  (`scripts/dump-ts-models.mjs` + `python/tests/test_parity.py`).
- Contrat mis à jour (ajout mineur, prévu par le ticket) :
  `livraison.paquet_python.portee` et `hors_perimetre` — la
  réécriture Python reste hors périmètre.

Site de démonstration (epic « Socle ») :

- **Quatre exemples** d'un domaine neutre (commande en ligne) :
  Commande (exemple du contrat), Paiement & stock (Client /
  Boutique / Paiement / Stock, si/sinon + boucle, annexe),
  Inscription (acteur, opt, auto-message, asynchrone), Tour des
  constructions (8 flèches, par, critical, break, rect,
  activations).
- **Fichier `.mmd` local** : chargement dans la page ; un fichier
  invalide affiche l'erreur sans casser la page.
- **Téléchargement** du `.mmd` et du `.extend.yaml` courants (mis à
  jour à chaque modification).
- Même contenu dans les deux livraisons (page statique GitHub
  Pages, application FastAPI servie par `urban_sequence.mount`),
  utilisable à 1280 px.

Vue source (epic « Socle ») :

- **Propriété `view`** (`diagram` | `source`, reflétée sur
  l'attribut) : en `source`, le texte Mermaid s'édite dans une zone
  à police fixe (`--urban-sequence-font-family-mono`). Chaque
  modification valide est appliquée (débouncée) et émet
  `urban-sequence-change` ; le dessin se met à jour.
- Aller-retour dessin → texte → dessin sans modification :
  `getSource()` inchangé (pas de rechargement si le texte est
  identique).
- Texte invalide : `PARSE_ERROR` avec la ligne, la saisie reste dans
  la zone, le dernier dessin valide reste affiché avec un bandeau
  d'erreur — aucune perte.
- Un `%% @id` supprimé à la main est régénéré ; l'entrée d'annexe
  correspondante devient orpheline (`ORPHAN_ITEM`, émis une seule
  fois par entrée). En `readonly`, la zone n'est pas modifiable.
- Démonstration : boutons Vue « Dessin / Texte ».

Rendu SVG maison (epic « Socle ») :

- **Dessin à partir du modèle**, sans Mermaid.js : participants
  (boîte) et acteurs (bonhomme) en tête et en pied, lignes de vie,
  les 8 types de flèches, auto-messages, notes (gauche / droite /
  sur un ou plusieurs participants), blocs imbriqués avec type,
  libellé et séparateurs de branches, numéros `autonumber`, titre ;
  `rect rgb(…)` colore le fond. Libellés longs : retour à la ligne
  (`<br/>` respecté), largeur de colonnes adaptée aux contraintes —
  pas de chevauchement de textes (testé sur toutes les fixtures).
- Chaque élément dessiné porte son **`data-item-id`** — la prise de
  la sélection de l'epic « Édition au dessin ».
- **Lignes inconnues** : repère discret grisé avec info-bulle
  portant le texte, sans casser la mise en page.
- **Thème par variables CSS** `--urban-sequence-*` (font-family,
  text, muted, accent, surface, border, note-background,
  note-border), même mécanisme qu'urban-dmn ; le dessin suit les
  variables à chaud.
- **`getDiagramSvg()`** : SVG autonome (styles et thème résolus
  intégrés), pour une vignette.
- Performance : 30 participants × 300 messages en moins d'une
  seconde, défilement dans l'élément. Diagramme vide : état lisible.
- Démonstration : le dessin remplace le texte d'attente ; boutons de
  thème (Défaut / Ossie).

Parseur Mermaid et réécriture sans perte (epic « Socle ») :

- **Parseur TypeScript** `sequenceDiagram` → modèle du contrat, et
  réécriture modèle → Mermaid **sans perte** : parse puis write sans
  modification rend exactement le texte d'origine (indentation,
  commentaires, lignes vides, CRLF compris — jeu de 17 fixtures).
- Constructions comprises : `participant` / `actor` (avec `as`), les
  8 types de flèches, raccourcis d'activation `+`/`-`, notes,
  `alt/else`, `opt`, `loop`, `par/and`, `critical/option`, `break`,
  `rect`, `autonumber` (début, pas). Les autres (`activate`, `box`,
  `create`, `destroy`, `links`, flèches bidirectionnelles…) sont des
  **lignes inconnues** : conservées telles quelles, à leur place.
- **Identifiants `%% @<id>`** : un élément sans identifiant en reçoit
  un au chargement, en mémoire ; les identifiants ne sont écrits dans
  le Mermaid qu'à la première modification. Identifiant en double :
  le second est régénéré, avec un avertissement (code `DUPLICATE_ID`,
  émis par `urban-sequence-error`, inscrit au contrat).
- **Annexe `.extend.yaml`** : chargée par `setSource` (objet du
  contrat ou texte YAML du fichier), rendue par `getSource`, exposée
  sur chaque Item (`extend`) ; entrées orphelines conservées et
  signalées (`ORPHAN_ITEM`) ; clés hôte conservées sans être lues
  (dépendance `yaml`).
- **Méthodes du contrat** `setSource`, `getSource`, `getModel`, et
  `update(id, patch)` limité à ce stade au libellé d'un message ou
  d'un participant déclaré, au texte d'une note et à l'annexe —
  seule la ligne touchée change, plus les identifiants ajoutés.
  Propriété `readonly` respectée (`READONLY`). Erreurs
  `PARSE_ERROR` (avec ligne) et `NOT_SEQUENCE` ; le texte n'est
  jamais perdu, même invalide.
- Démonstration : le fichier d'exemple est chargé dans l'élément,
  panneaux réécriture / annexe / modèle, bouton « Renommer le
  premier message » (update → urban-sequence-change).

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
