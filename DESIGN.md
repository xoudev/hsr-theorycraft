# DESIGN.md

## Lecture du projet

Application compagnon personnelle pour un seul joueur de Honkai: Star Rail. On l'ouvre pour répondre à trois questions : « ce perso est-il prêt ? », « cette pièce vaut-elle la peine ? », « quoi farmer ensuite ? ». Depuis la v7, l'app est une gare de l'Astral Express (et depuis la v8, aussi une appli de bureau Rust pour Linux et Windows, même identité) : la signalétique ferroviaire (tableau des départs, plan de ligne, billets) répond à ces questions, sur papier crème ou de nuit, avec l'art des personnages comme seule image riche.

**Design Read (v7)** : « Reading this as: outil personnel pour un seul fan de HSR, à la télé (manette) et au téléphone, dans un langage de signalétique ferroviaire, réglages ÉNERGIE 3 / RYTHME 3 / MOUVEMENT 3. »

| Réglage | Valeur | Effet |
|---|---|---|
| ÉNERGIE | 3 | noms en lettres condensées géantes, tableau des départs en cases, art en pied ; la couleur reste réservée à l'art, aux statuts (toujours avec un libellé), à la ligne de l'élément du perso et à un seul accent, le rouge Express |
| RYTHME | 3 | chaque page a sa composition : quai + tableau puis billets (accueil), art + plan de ligne puis sections (fiche), billet tamponné à côté du formulaire (testeur), rames et ligne d'arrêts (équipes) ; scènes de nuit et sections de lecture alternent |
| MOUVEMENT | 3 (chorégraphies courtes) | palettes qui tournent, ligne qui se trace, rame qui glisse, tampon ; chaque mouvement a un but écrit (« Mouvement v7 »), joue une fois, rien ne boucle, tout est coupé en mouvement réduit |

Version 3 : la v2 (nuit et or, carte stellaire WebGL, cartes inclinées) a été jugée « dashboard » et difficile à comprendre par le propriétaire. Cette refonte repart de la question que chaque écran doit trancher.

## Version 8 : l'appli de bureau (Rust, Slint)

Demande du propriétaire : « reprendre exactement ce que tu as fait en améliorant encore l'interface », mais en application native pour Linux et Windows, en Rust, « rapide, je peux importer des trucs, je peux l'installer chez moi ». Architecture retenue avec lui : 100 % Rust, interface Slint 1.19.1 (`desktop/`). Imports demandés : scanner de reliques, sauvegarde Fribbels, et ceux qui existaient déjà (vitrine par UID, sauvegarde de l'appli).

**Design Read (v8)** : « Reading this as: appli de bureau personnelle pour un seul fan de HSR, sur PC (souris, clavier, manette), dans le langage de signalétique ferroviaire de la v7, réglages ÉNERGIE 3 / RYTHME 3 / MOUVEMENT 2. »

| Réglage | Valeur | Effet |
|---|---|---|
| ÉNERGIE | 3 | inchangée : noms en capitales condensées géantes, cases du tableau des départs, art en pied, un seul accent (le rouge Express) |
| RYTHME | 3 | inchangé : chaque page garde sa composition v7 ; la nouvelle page « Consigne » a la sienne (une liste dense, comme une consigne à bagages) |
| MOUVEMENT | 2 (transitions) | une marche en dessous de la v7 : pas de palettes lettre par lettre ni de transition de page. Restent les gestes qui disent quelque chose (rame, ligne tracée, nom qui monte, tampon), chacun une fois et coupé en mouvement réduit |

Même identité que la v7 : jetons de couleur, polices (Big Shoulders Display, Overpass, embarquées dans le binaire), accent, motif de la ligne et logo sont repris tels quels. Ce qui change vient du support (une fenêtre de bureau, pas un site) :

| Élément | Où | Raison |
|---|---|---|
| Barre de ligne, cinq stations | toutes les pages | Accueil, Tester, Équipes, Consigne, Réglages ; la rame rouge glisse vers la station choisie. Toujours de nuit |
| Consigne (nouveau) | rubrique | l'inventaire d'un scan de reliques, une ligne par pièce : emplacement, set, stat principale, sous-stats, verdict, et le perso qui la porte (à partir de 1280 px). Filtres « À recycler », « À garder », « Toutes ». Liste virtualisée (900 pièces testées), parcourue aux flèches ; Entrée ouvre la pièce dans le testeur |
| Fenêtre « Ouvrir » et glisser-déposer | Réglages, Importer, et toute la fenêtre | un fichier déposé n'importe où arrive dans « Importer » avec son aperçu ; rien n'est modifié avant la confirmation |
| Provenance | Réglages | sources des données (dates, versions, empreintes des fichiers), puis les crédits du logiciel : Slint (widget AboutSlint, exigé par sa licence libre de droits), polices et leurs licences |
| Icône | lanceur, barre des tâches, installateur | le logo validé pour le site (hexagone de relique, rail en orbite), aux couleurs de la barre de ligne : fond de nuit, rail rouge. Variante sans détails à 16, 24 et 32 px (`assets/icon-small.svg`), comme le favicon |
| Filets de colonne | Tester (verdict), Équipes (farm) | 1 px `line-strong` à gauche de la colonne de nuit : en thème nuit, sans lui, la colonne se fondait dans la page |

### Mouvement v8

| Mouvement | Déclencheur | Durée | But | Mouvement réduit |
|---|---|---|---|---|
| Rame qui glisse | changement de rubrique | 560 ms | dire d'où l'on part et où l'on arrive | posée d'emblée |
| Tracé de la ligne des reliques | ouverture de la fiche, changement de perso | 820 ms ; chaque station paraît au passage du trait (240 ms) | lire l'ordre des emplacements, Caverne puis Planaire | tracée d'emblée |
| Nom qui monte | nom à quai (accueil), nom de la fiche | 460 ms (montée), 240 ms (fondu) | un nouveau départ s'affiche ; remplace les palettes de la v7 | posé d'emblée |
| Tampon | nouveau verdict | 520 ms (de 160 % à sa taille), apparition 140 ms | un verdict est une décision : il se tamponne | déjà posé (mesuré : posé 150 ms après la frappe) |
| Billet soulevé | survol, focus | 240 ms, 6 px | dire « ce billet se prend » | aucun déplacement |
| Rail gradué | changement de valeur | 460 ms | relier une modification à son effet | instantané |
| Image | fin de chargement | fondu 240 ms | masquer l'arrivée de l'image ; remplace le flou de la v7 | instantané |
| Interrupteur | bascule | 140 ms | montrer le nouvel état | instantané |

Rien ne boucle. Réglage « Animations » : Système, Réduites, Complètes. « Système » lit le réglage du bureau sous GNOME (`gsettings`) ; ailleurs, les animations restent complètes et le réglage de l'appli sert à les réduire.

### Contraste (v8)

Les jetons sont ceux de la v7. 22 paires texte et fond utilisées par l'appli, calculées avec la formule WCAG : toutes au-dessus de 4,5:1. La plus faible est le vert « prêt » de jour `#18693c` sur `surface-3` `#dfd3bd` (4,54:1), puis l'orange « à corriger » de jour sur le fond (5,02:1). Le widget AboutSlint garde les couleurs du style de Slint, posé sur le fond de ce style (`Palette.background`).

### Compromis du passage au natif

| Compromis | Raison |
|---|---|
| Palettes lettre par lettre remplacées par un nom qui monte dans un cadre | le texte de Slint ne se découpe pas en lettres animées sans recomposer chaque glyphe à la main |
| Flou à l'arrivée des images remplacé par un fondu | pas de filtre de flou dans Slint |
| Pas d'équilibrage des lignes de titre (`text-wrap: balance`) | absent de Slint |
| Focus au Tab dans l'ordre de la page, pas de navigation spatiale aux flèches partout | les flèches servent dans les listes (Consigne, sélecteurs) ; la manette suit le même ordre |
| Lignes de la Consigne : pas un arrêt de Tab chacune | liste virtualisée (seules les lignes visibles existent) : un seul arrêt, puis les flèches, Début, Fin, Page préc., Page suiv. |
| Rotation du tampon ignorée par le rendu logiciel | marche avec le rendu OpenGL (femtovg), choisi par défaut ; le rendu logiciel n'est qu'un repli |
| Cartes des membres d'équipe recréées quand la combinaison change | Slint compare les listes imbriquées par adresse ; le focus, posé sur la combinaison, n'est pas touché |
| Fenêtre « Ouvrir » sous Linux : il faut un portail XDG | sans portail, un message le dit et propose le glisser-déposer |
| `unsafe_code` en « deny » (et pas « forbid ») dans `hsr-app` | le code généré par Slint pose son propre `allow` ; la CI vérifie qu'aucun `unsafe` n'est écrit dans nos sources |
| Windows non testé à la main | compilé, testé et empaqueté par la CI sur Windows ; pas lancé sur un vrai poste |
| Tuile AboutSlint claire en thème nuit (quand le système est en clair) | le widget suit le thème du système, pas celui de l'appli ; forcer celui de Slint casserait la détection du thème « Système » |
| AppImage et installateur Windows non construits en local | l'environnement de travail ne peut pas télécharger les outils de paquet (GitHub refusé) ; la CI les construit. Le .deb a été construit, installé avec ses dépendances et lancé |
| Pas de fichier de notices de toutes les crates dans le paquet | seules les licences demandées par les composants embarqués affichés (polices, Slint) sont installées |

### Défauts trouvés par la vérification v8 et corrigés

| Défaut | Cause | Correction |
|---|---|---|
| En remontant au clavier dans la fiche, le focus passait sous la barre des sections | la zone qui défile commençait sous une barre collée par-dessus | la zone qui défile commence sous la barre (WCAG 2.4.11) |
| Le focus se perdait quand une liste se mettait à jour | remplacer un modèle Slint recrée ses lignes | mise à jour sur place des modèles (`sync_model`, `sync_nested`) |
| « Corps ·Actrice… » | Overpass dessine U+00B7 sans chasse (même défaut que la v7) | séparateur U+2219 (`SEP`) |
| Le premier clic sur un sélecteur ne l'ouvrait pas | la zone de focus prenait le clic | `focus-on-click: false` et ouverture au clic |
| Un bouton cliqué ne prenait pas le focus | le clic n'était pas relayé au focus | le focus suit le clic (boutons et zones cliquables) |
| Sans portail XDG, « Ouvrir un fichier » ne faisait rien | la fenêtre de choix échoue sans erreur | durée mesurée : un retour en moins de 400 ms sans fichier affiche un message et propose le glisser-déposer ; idem pour « Enregistrer » |
| Le message d'une catégorie des réglages restait affiché dans les autres | message global | effacé au changement de catégorie |
| Interrupteurs centrés dans leur ligne | un élément plus étroit que son parent est centré | `x: 0` |
| « 1 persos » | pluriel fixe | `coverage_line`, testé (le site a le même défaut, laissé tel quel) |
| Texte « Plus prudent » et ligne de provenance en double | aide écrite deux fois | une seule source par texte |
| Icône de fenêtre vide (barre des tâches) | l'icône PNG intégrée à l'interface se décode à l'exécution, et l'appli n'embarque pas ce décodeur | icône en SVG, rendue à la taille demandée par le système (vérifié : `_NET_WM_ICON` 64 × 64) |
| Aide « Animations » qui citait le tableau des départs, qui n'est pas animé | texte repris du site | liste exacte des mouvements coupés |
| Cases d'avancement du tableau des départs posées en haut de leur ligne | une rangée de cases a une hauteur maximale ; le layout horizontal la place en haut | rangée centrée verticalement, comme le numéro |
| Billets de l'accueil absents sous « Reprendre », « À corriger », « Pas encore importés » ; lettres des grands titres rognées (signalé sur Fedora) | la surface cliquable du billet n'avait pas de taille : ses enfants sont placés à la main, sans layout, donc 0 × 0. Seules les deux encoches rondes (couleur du fond) restaient, et elles tombaient sur le titre au-dessus | taille explicite (`width/height: parent`) ; test d'interface `app/tests/home_tickets.rs` qui ouvre l'accueil hors écran, descend la page et exige des billets d'au moins 100 × 150 px |

## Version 7 : l'Express (refonte complète)

Demande du propriétaire : « repense tout le design de 0 car il n'est pas incroyable, prends ton temps et fais un truc de fou », avec la mise en garde déjà donnée contre le « design IA ». Lecture retenue : les v4 à v6 empilaient des effets (lueur, cartes holographiques, orbites) sur une base d'app de streaming générique ; aucun élément ne disait « Star Rail ». La v7 part du monde du jeu plutôt que d'une tendance d'interface : on voyage à bord de l'Astral Express, l'app devient donc une gare, et chaque écran emprunte l'objet de signalétique ferroviaire qui répond déjà à sa question.

**Références** (méthode, rien de copié : ni logo, ni plan, ni mise en page relevée d'un réseau réel ou d'un site) :

| Source | Ce qui en est repris |
|---|---|
| Tableaux de départs à palettes (convention des gares et aéroports) | des lettres qui défilent avant de se poser ; une ligne par départ ; colonnes N°, Destination, Voie, État |
| Plans de ligne de métro (convention) | des stations sur un trait à la couleur de la ligne, une correspondance en pointillé, la station courante cerclée |
| Billets de train (convention) | talon séparé par un pointillé, encoches, tampon de contrôle |
| [Big Shoulders](https://github.com/xotypeco/big_shoulders) (README du dépôt officiel) | « créée pour le Chicago Design System », des formes ancrées dans l'histoire ferroviaire de Chicago : la voix des titres |
| [Overpass](https://github.com/RedHatOfficial/Overpass) (README du dépôt officiel) | « inspirée de Highway Gothic », la police de la signalisation routière américaine : lisible de loin, la voix du texte courant |

Galeries visées mais non consultables : Codrops et Prydwen répondent par une vérification Cloudflare (403), Awwwards par « upstream request failed », activetheory.net renvoie vers une page « navigateur non pris en charge ». Rien n'en est tiré.

Jeu de mots assumé : en français, « Voie » désigne à la fois la Voie du perso (Chasse, Érudition…) et le quai d'une gare ; le tableau des départs a donc une colonne « Voie ».

| Élément | Où | Raison |
|---|---|---|
| Barre de ligne | toutes les pages, mode TV | les 4 rubriques sont les stations d'une ligne en haut de l'écran (72 px, fixe) ; la station courante porte la rame rouge (forme, couleur, gras et `aria-current`), qui glisse d'une station à l'autre au changement de page. Aux flèches, on y entre par la station courante, et Bas ramène à l'élément du contenu quitté. Sur téléphone, la même ligne en bas |
| Quai | haut de l'accueil, nuit dans les deux thèmes | par défaut, le perso renseigné dont l'action est la plus urgente, sous l'écriteau « Prochain départ » ; un perso choisi sur le tableau est « À quai ». Le nom en très grand se pose en palettes, avec son statut et deux actions ; à droite, le tableau des départs |
| Tableau des départs | accueil | jusqu'à 8 persos à mettre à quai (le prochain départ, les récents, puis les deux premiers de chaque statut). Une ligne : numéro en cases (rouge sur la ligne à quai), art, nom en palettes, Voie (à partir de 1440 px), avancement en cases, État (à partir de 640 px ; sur téléphone, sous le nom). Choisir une ligne met ce perso à quai (`aria-pressed`). Colonnes de largeur fixe : toutes les lignes s'alignent |
| Billets | accueil, plus bas (suit le thème) | chaque perso est un billet perforé : art, filet de rareté (or 5★, violet 4★), talon pointillé avec nom, statut et avancement ; billets groupés par statut. Il se soulève et pivote un peu au survol ou au focus |
| Plan de ligne des reliques | fiche | les 6 pièces sont les stations d'une ligne à la couleur de l'élément du perso (éclaircie si besoin pour garder 3:1 sur la nuit, `lineColor`) : Caverne (Tête, Mains, Corps, Pieds), une correspondance en pointillé, puis Planaire (Sphère, Corde). Les sets réellement portés sont écrits au-dessus de chaque tronçon. Chaque station dit la pièce, la stat principale (en rouge si elle est à changer), le verdict et la qualité ; une station vide est en pointillé (« Saisir la pièce »). Horizontale en mode TV, verticale sur téléphone |
| Billet tamponné | Tester une relique | la pièce testée est un billet ; le verdict tombe dessus comme un tampon de contrôle (« À garder » en vert, « À recycler » en orange) et le talon donne la destination : le perso visé, d'autres persos de la box, ou le recyclage |
| Rames attelées | Équipes | chaque équipe est une rame, ses membres des voitures reliées par un attelage |
| Prochains arrêts | Équipes | les sets à farmer sont les arrêts d'une ligne verticale, dans l'ordre ; seul le premier est cerclé de rouge (le prochain arrêt) |
| En-tête de page | Tester, Équipes, Réglages | titre en capitales condensées sur la nuit, posé sur un « quai » (pastille de station et trait), puis la phrase qui dit à quoi sert la page |
| Écran d'ouverture | une fois par session | « HSR / THEORYCRAFT » en cases de tableau qui défilent puis se posent, pendant le chargement réel |

Retirés en v7 : cartes holographiques, lumière de l'élément, orbite de reliques et ses ellipses, nom révélé derrière un cache, chiffres qui montent, tirage du verdict avec faisceau, rail de navigation à gauche, polices Instrument Serif et Instrument Sans.

### Mouvement v7

| Mouvement | Déclencheur | Durée | But | Arrêt |
|---|---|---|---|---|
| Palettes | nom à quai, lignes du tableau, nom de la fiche, ouverture | 50 ms par pas, quelques caractères par lettre, de gauche à droite (environ 1 s) | le geste du tableau des départs : un nouveau départ s'affiche | une fois, à l'entrée à l'écran ; texte posé d'emblée en mouvement réduit |
| Tracé de la ligne | ouverture de la fiche | 260 ms par segment, à la suite ; stations en 600 ms, 110 ms d'écart | lire l'ordre des emplacements, Caverne puis Planaire | une fois ; coupé en mouvement réduit |
| Rame qui glisse | changement de rubrique | 560 ms | dire d'où l'on part et où l'on arrive, dans la barre | API View Transitions requise ; coupé en mouvement réduit |
| Nez de la rame | changement de page | 640 ms | un trait rouge passe devant le bord de la page qui entre | idem |
| Tampon | nouveau verdict | 520 ms, puis le billet encaisse le coup (360 ms) | un verdict est une décision : il se tamponne | une fois par verdict ; tampon déjà posé en mouvement réduit |
| Billet soulevé | survol, focus clavier ou manette | 220 ms | dire « ce billet se prend » | instantané en mouvement réduit |
| Transition de page, sections au défilement, art qui recule | inchangés (v5) | | | |

Rien ne boucle. Pendant que les palettes tournent, les lettres séparées sont cachées aux lecteurs d'écran, qui lisent une copie entière du texte (sinon le nom serait épelé) ; en cases, le conteneur porte `role="img"` et le libellé complet.

### Accent v7 : le rouge Express

Un seul accent, `#b8241c` (clair) et `#c42b22` (nuit). Il veut dire « vous êtes ici », « ce que vous avez choisi » et « l'action principale », rien d'autre :

- position : station courante et rame (barre de ligne et barre du bas), nez de la rame, barre de l'écran d'ouverture ;
- choix : trait de l'élément choisi dans une liste (cible du testeur, combinaison, catégorie de réglage), emplacement et set choisis dans le formulaire, case du numéro de la ligne à quai, anneau de la relique ouverte dans le tiroir, soulignement de la section courante de la fiche, carte de stat en cours de modification ;
- prochain : premier arrêt de la ligne de farm ;
- action principale : bouton principal (« Ouvrir la fiche », « Voir quoi faire »), lien d'évitement, cases à cocher.

Jamais pour un statut (« À corriger » est orange, `--fail`), ni en fond de section, ni en décoration. Le petit carré « Critères personnalisés » est passé de l'accent à l'encre en v7 pour cette raison. Le bouton principal devient rouge (il était encre en v3) : dans une gare, l'action se lit à sa couleur, et elle reste unique par écran.

### Contraste mesuré (v7)

Méthode des versions précédentes (texte rendu transparent, capture du fond réel, pire pixel sous chaque texte visible ; petites icônes et pastille de quai masquées pour la mesure, car la boîte de ligne des très grands titres les touche sans qu'aucune lettre ne les recouvre ; texte passé sous une barre fixe non compté). 12 vues (accueil en haut et défilé, deux fiches, les 4 sections de la fiche, Tester avant et après verdict, Équipes, Réglages), deux thèmes, 1920 × 1080, 1280 × 720 et 390 × 844, plus l'accueil en 1600 × 900 : aucun texte sous le seuil AA ; le pire cas est 5,02:1 (« Urgent », thème clair). Jetons, calculés : texte le plus pâle 6,57:1 (clair) et 7,43:1 (nuit) sur le fond ; texte sur accent 6,02:1 et 5,36:1 ; texte des cases 12,54:1.

### Défauts trouvés par la vérification v7 et corrigés

| Défaut | Cause | Correction |
|---|---|---|
| Aux flèches, le focus restait bloqué sur « Aller au contenu » en remontant vers la barre | le lien d'évitement est collé en haut à gauche, sur le chemin des flèches vers la barre de ligne | les éléments `data-tv-ignore` sont exclus de la navigation spatiale ; le lien reste atteint au premier Tab |
| Un titre en palettes était lu lettre par lettre (« P o u r … ») pendant l'animation | chaque lettre est une boîte à part | copie entière masquée à l'écran pour les lecteurs d'écran, lettres cachées aux technologies d'assistance |
| « Corps ·Actrice des songes étoilés » | Overpass dessine le point médian U+00B7 avec une chasse nulle (mesuré : 0 px) | séparateur U+2219, même dessin, vraie chasse (7 px à 28 px) : constantes `DOT` et `SEP` |
| Au-delà de 1440 px, la colonne État du tableau passait à la ligne | variante `min-[1440px]` (px) rangée avant `sm:` (rem) par Tailwind | seuil écrit en rem (`min-[90rem]`) |
| La colonne Voie se décalait d'une ligne à l'autre | chaque ligne est sa propre grille, colonnes « auto » | colonnes de largeur fixe (cases : 3,4 fois leur taille, de quoi loger « 100% » ; État : la place de « Pas encore importé ») |
| Une frappe ou un Échap juste après l'ouverture de la recherche partaient au bouton | le champ recevait le focus une image plus tard | focus avant la première image ; Échap écouté sur la fenêtre tant que la recherche est ouverte |

Note de méthode : quelques classes ont été modifiées en lot par `sed` ou par un court script Python pendant la v7 (barre de navigation dans `App.tsx`, classes de `PlannerView`, du testeur et d'un libellé de `media.tsx`, un commentaire de `motion.tsx`). Ce sont des remplacements ponctuels dans le source, relus et vérifiés par la compilation, le lint et le parcours ; aucun script ne reste dans le dépôt et aucune fonctionnalité ne dépend d'un correctif appliqué au CSS.

Les sections « Version 6 » à « Mode TV et manette (v3.2) » ci-dessous sont l'historique des versions précédentes : ce qu'elles décrivent et que la liste « Retirés en v7 » nomme n'existe plus. Les sections générales (à partir de « Principes et sources ») décrivent l'état actuel.

## Version 6 : profondeur et cartes de collection

Retour du propriétaire sur la v5 : l'interface n'est « toujours pas assez oh wouhou », avec la consigne de chercher des inspirations et de se méfier du « design IA ». Lecture retenue : la v5 est belle à l'arrêt mais immobile sous la main. La v6 garde la composition et ajoute de la réaction : l'interface répond au pointeur, au focus et au défilement, avec le vocabulaire d'un jeu à collectionner (cartes, rareté, tirage).

**Références** : la technique des cartes holographiques en CSS (variables pilotées par le pointeur, dégradés, modes de fusion), popularisée par le projet [pokemon-cards-css](https://github.com/simeydotme/pokemon-cards-css) de simeydotme. Ce projet est sous licence GPL-3.0 : aucune ligne n'en est reprise, l'implémentation (`ui/components/depth.tsx`, section « Profondeur v6 » de `index.css`) est écrite pour l'app. Les galeries Awwwards et Codrops n'ont pas pu être consultées depuis l'environnement de travail (accès réseau refusé).

| Élément | Où | Raison |
|---|---|---|
| Carte de collection | affiches de l'accueil | la carte s'incline vers le pointeur (9° au plus) et accroche la lumière ; une feuille holographique à la couleur de la rareté (or pour 5★, violet pour 4★, jamais d'arc-en-ciel) n'apparaît que près du pointeur. Au clavier et à la manette, la lumière balaie la carte une fois quand elle reçoit le focus. Au repos, la carte est mate : l'effet récompense le geste, il ne décore pas la rangée |
| Vitrine par plans | fiche, bandeau de l'accueil | le fond flou, l'art, les ellipses et les reliques bougent à des vitesses différentes selon le pointeur (le plus proche bouge le plus) ; à la manette, la scène « regarde » la relique focalisée. Retour au repos en 1,2 s |
| Lumière de l'élément | fiche, bandeau de l'accueil | une lueur large et faible de la couleur officielle de l'élément du perso suit le pointeur ; chaque perso éclaire sa propre page. Seule lueur de ces pages, placée sous les voiles qui portent le texte |
| Nom révélé | fiche, bandeau de l'accueil | le nom géant monte lettre par lettre derrière un cache à chaque ouverture ; le titre garde son nom entier pour les lecteurs d'écran (`aria-label`) |
| Chiffres qui montent | fiche (Avancement, Actions, Reliques) | le chiffre arrive sur sa valeur en 1,1 s la première fois qu'il est à l'écran ; le lecteur d'écran lit directement la valeur finale |
| Tirage du verdict | Tester une relique | à chaque nouveau verdict, la pièce se retourne et un faisceau monte derrière elle : or quand elle sert au perso visé, vert quand elle sert à d'autres ; « À recycler » n'a pas de faisceau, la pièce se ternit. Le mot du verdict monte derrière un cache |
| Trait rail | changement de page | un trait or vertical, gradué comme le rail du logo, accompagne le bord de la page qui entre (motif d'identité, mêmes durée et courbe que le balayage) |
| Lignes au défilement | À faire, Stats à atteindre, grille de l'accueil, Équipes | chaque ligne entre (fondu et montée de 32 px) au moment où elle arrive à l'écran, au rythme du défilement ; elle est entière dès qu'elle est entièrement visible |
| Art qui recule | fiche, bandeau de l'accueil | en descendant vers les sections, l'art grossit un peu et s'efface : le passage de la vitrine aux sections de lecture se sent |
| Pièce dans « À faire » | fiche | l'icône de la pièce concernée devant chaque action qui en vise une : on la reconnaît avant de lire |

## Mouvement v6

| Mouvement | Déclencheur | Durée | Arrêt |
|---|---|---|---|
| Inclinaison et reflet des cartes | pointeur sur la carte, focus clavier ou manette | suivi 140 ms, retour 600 ms ; balayage au focus 900 ms, une fois | coupé en mouvement réduit ; jamais au doigt (pas de survol sur écran tactile) |
| Plans de la vitrine, lumière de l'élément | pointeur sur la scène, relique focalisée | suivi 700 ms, retour 1,2 s | coupé en mouvement réduit |
| Nom lettre par lettre | ouverture de la fiche, changement de perso en avant | 950 ms par lettre, 32 ms d'écart | nom affiché directement en mouvement réduit |
| Chiffres | première apparition à l'écran | 1,1 s après 350 ms | valeur finale directe en mouvement réduit |
| Tirage du verdict | nouveau verdict | retournement 800 ms, faisceau 1,3 s, une fois | coupé en mouvement réduit |
| Trait rail | changement de page | 620 ms | absent sans l'API View Transitions et en mouvement réduit |
| Lignes et art liés au défilement | défilement | suit le défilement (aucune durée) | navigateurs sans `animation-timeline` : rien ne bouge ; coupé en mouvement réduit |

Rien ne boucle : chaque mouvement répond à un geste ou à un événement et s'arrête.

**Doses v6** : une seule lueur par page (la lumière de l'élément), invisible au repos ; la feuille holographique n'existe qu'au survol ou au focus d'une carte ; pas d'ombre portée sous les cartes soulevées (elle déborderait sur le nom écrit dessous).

**Manette** : elle est désormais lue sur un minuteur de 16 ms au lieu de chaque image. Quand l'affichage ralentit (télé peu puissante, page chargée), un appui bref n'est plus perdu entre deux images.

**Contraste mesuré (v6)** : même méthode que la v5, sur les mêmes 12 vues, deux thèmes, 1920 × 1080, 1280 × 720 et 390 × 844 : texte courant au moins 5,60:1 ; une lettre isolée du nom géant descend à 4,81:1, elle relève du seuil des grands textes (3:1). Mesure refaite avec la lumière de l'élément allumée, pointeur posé à trois endroits (accueil et fiche, 1920 et 1280, thème sombre) : texte courant au moins 5,14:1, lettre du nom géant au moins 4,75:1.

## Version 5 : fiche qui défile, ambiance site de lancement

Retour du propriétaire sur la v4 (capture de la fiche Sparkle à l'appui) : la fiche avait trop changé ; il veut « l'artwork du personnage au centre en grand et tout autour les reliques », une page qui défile, des autres pages inspirées des sites que les jeux gacha publient avant leur lancement, et des effets de chargement et de transitions souples entre les pages.

**Références** : les deux sites cités en exemple (le site officiel du jeu et celui d'un autre gacha) n'ont pas pu être consultés depuis l'environnement de travail (accès réseau refusé). Les motifs ci-dessous viennent donc de la description du propriétaire et de conventions générales de ce genre de page, pas d'une analyse de ces sites ; rien n'en est copié (ni image, ni logo, ni texte, ni mise en page relevée).

| Élément | Où | Raison |
|---|---|---|
| Orbite de reliques | haut de la fiche | l'art en pied occupe le centre de l'écran ; les 6 reliques l'entourent en deux arcs (Tête, Mains, Corps à gauche ; Pieds, Sphère, Corde à droite), les tuiles du milieu plus près du bord pour dessiner l'arc. Deux ellipses fines (un trait de 1,5 px à la couleur de l'accent, à 32 % d'opacité, sans lueur) relient les arcs à l'art. Le nom en très grand, le statut et les chiffres passent sous l'art, en bas de la scène. Sur téléphone : art, puis nom, puis les 6 reliques en grille |
| Fiche qui défile | fiche | plus de panneaux latéraux : À faire, Build conseillé, Détail des reliques et Stats et traces sont des sections de la page, avec un très grand titre. Une barre de sections collée en haut indique où l'on est (`aria-current`, trait or) et y amène d'un clic, d'Entrée ou de A |
| Halo de lecture | bloc d'identité de la fiche | un voile radial sombre, limité au nom et aux libellés, garde le contraste quand ils passent sur l'art, sans assombrir le perso au centre (mesuré) |
| Scène d'accueil | Mes personnages | le perso mis en avant occupe tout le premier écran (art à droite, nom géant, deux actions) ; une rangée de vignettes permet d'en mettre un autre en avant. En dessous, une section par statut, chacune avec son grand titre, ses affiches et leur nom |
| En-tête de page | Tester, Équipes, Réglages | même voix que la fiche : très grand titre serif, une phrase qui dit à quoi sert la page, une ellipse fine, et sur grand écran l'art des persos concernés (la cible, ou le premier membre de chaque équipe) derrière un dégradé |
| Écran de chargement | ouverture de l'app, une fois par session | le logo se trace, le titre apparaît, une barre suit des étapes réelles (polices, compte, première illustration) ; au moins 1,3 s pour être lisible, au plus 2,6 s, une touche ou un clic le passe. Barre de progression accessible (`role="progressbar"`, étape en clair) |
| Transition de page | entre les rubriques | fondu et léger glissement via l'API View Transitions (navigateurs qui la proposent ; sinon changement direct) ; le rail et la barre du bas ne bougent pas. Depuis une affiche, l'image se transforme en l'art de la fiche (même nom de transition) |

## Mouvement v5

| Mouvement | Durée | But | Arrêt |
|---|---|---|---|
| Écran de chargement | 1,3 à 2,6 s, une fois par session | couvrir le chargement réel (polices, compte, art) au lieu de montrer une page qui se remplit par à-coups | passé à la première touche ; absent en mouvement réduit |
| Transition entre les pages | 320 ms (sortie), 620 ms (entrée), 640 ms pour l'affiche qui devient l'art | garder le fil quand on change de rubrique ; l'affiche qui devient l'art de la fiche dit « c'est ce perso que tu ouvres » | absente en mouvement réduit ou si le navigateur n'a pas l'API |
| Apparition des sections au défilement | 700 à 900 ms, une fois | rythmer la lecture d'une page longue, section par section ; déclenchée dès que le haut de la section entre à l'écran, même pour une section très haute | contenu visible d'emblée en mouvement réduit |
| Entrée des reliques en orbite | 800 ms par tuile, 90 ms d'écart | montrer l'ordre de lecture des 6 emplacements | désactivé en mouvement réduit |
| Ellipses qui se tracent | 1,6 s, une fois à l'ouverture de la fiche | relier les reliques à l'art | désactivé en mouvement réduit |
| Art qui se précise au chargement | 0,7 à 1,1 s | éviter le saut d'une image qui arrive d'un coup | désactivé en mouvement réduit |

Au clavier et à la manette, l'élément focalisé est amené à l'écran avec une marge (1,5 rem, plus la hauteur des barres collées sur la fiche), et la position est revérifiée une fois le défilement doux terminé.

Retirés en v5 : l'écran fixe sans défilement du mode TV, les panneaux latéraux des sections de la fiche et la colonne de reliques.

**Contraste mesuré (v5)** : texte rendu transparent, capture du fond réel, pire pixel sous chaque texte visible (petites icônes masquées pour la mesure ; texte passé sous une barre fixe non compté). 12 vues (accueil en haut et défilé, deux fiches, les 4 sections de la fiche, rail déplié, Tester, Équipes, Réglages), deux thèmes, 1920 × 1080, 1280 × 720 et 390 × 844  : aucun texte sous le seuil AA ; le pire cas, tous textes confondus, est à 4,95:1 (au-dessus de 4,5:1, le seuil du texte courant). Textes masqués aux lecteurs d’écran mais visibles (nom des affiches, nom de l’app dans le rail) compris.

## Version 4 : interface de télé (Google TV, Android TV)

Retour du propriétaire sur la v3.2 : « ça ne ressemble pas du tout à un style d'IPTV », avec la demande de faire des recherches et de sortir des références avant de continuer. Deux directions ont été proposées (planches de références) ; la direction A, plein écran immersif à la Google TV, a été retenue pour la refonte de tout le frontend.

Références consultées (méthode, pas modèle à copier : ni logo, ni nom, ni capture d'une autre app) :

| Source | Ce qui en est repris |
|---|---|
| [Android TV, navigation](https://developer.android.com/design/ui/tv/guides/foundations/navigation-on-tv), [mises en page](https://developer.android.com/design/ui/tv/guides/styles/layouts), [concevoir pour la TV](https://developer.android.com/design/ui/tv/guides/foundations/design-for-tv) | tiroir de navigation à gauche replié en icônes, qui se déplie au focus ; liste immersive (le fond suit l'élément focalisé) ; rangées horizontales ; marges de sécurité ; texte lisible à 3 m |
| [Amazon Fire TV, design et expérience](https://developer.amazon.com/docs/fire-tv/design-and-user-experience-guidelines.html) | un seul élément focalisé, très visible ; Retour revient toujours d'un cran ; pas de défilement de page |
| [Smashing Magazine, Designing for TV (2025, parties 1 et 2)](https://www.smashingmagazine.com/2025/08/designing-tv-evergreen-pattern-shapes-tv-experiences/), [suite](https://www.smashingmagazine.com/2025/09/designing-tv-principles-patterns-practical-guidance/) | la rangée focalisée remonte en haut ; entrer dans un menu par son élément courant ; boutons « pilules » sur les pages de détail |
| [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/), [TiviMate](https://tivimate.com/) | liste de « chaînes » à gauche avec l'élément courant marqué ; texte court, grandes cibles |

| Élément | Où | Raison |
|---|---|---|
| Rail de navigation | toutes les pages, mode TV | remplace l'en-tête : 88 px d'icônes à gauche, le reste de l'écran au contenu. Au focus clavier ou manette (ou au survol), il se déplie à 304 px avec les libellés et passe par-dessus le contenu, qu'un voile assombrit. Après un clic souris, il reste replié. Rubrique courante : pastille de fond, trait or, gras (pas la couleur seule). Aux flèches, on y entre toujours par la rubrique courante (`data-tv-entry`), pas par l'icône la plus proche |
| Barre du bas | téléphone et petite fenêtre | les mêmes rubriques en icône + libellé court, plus « Chercher » ; remplace le bouton « Menu » |
| Liste immersive | Mes personnages | en haut, le héros : l'art en pied du perso focalisé en fond à droite (dégradés vers la gauche et le bas pour le texte), son nom en très grand, son statut, son avancement et sa prochaine action. En bas, des étagères d'affiches sans texte (« Reprendre », puis une par statut) ; le héros suit le focus (220 ms après, pour ne pas clignoter), la rangée focalisée remonte en haut de la zone. Plus de filtres, de tri ni de grille : la recherche (`Ctrl K`, Y, « Rechercher ») trouve un perso par son nom |
| Affiche | étagères | l'art seul, une fine barre d'avancement à la couleur du statut ; le nom et le statut sont dans le nom accessible et dans le héros |
| Page de détail | fiche perso | trois colonnes plein écran : à gauche le nom en très grand, statut, Avancement / Actions / Reliques, sets portés, puis des boutons pilules (À faire, Build conseillé, Détail des reliques, Stats et traces, Modifier les critères, Tester une relique) ; au centre l'art en pied ; à droite les 6 reliques en colonne. Chaque section s'ouvre dans un grand panneau latéral (B ou Échap pour revenir) |
| Pilules | fiche, Tester, Équipes, Réglages | le seul élément en pilule de l'app : le bouton focalisé passe en couleurs inversées (encre sur fond clair), le signal de focus des pages de détail TV |
| Liste de « chaînes » | Tester une relique (fenêtre d'au moins 1536 px), Équipes, Réglages | la cible, la combinaison ou la catégorie se choisissent dans une liste verticale à gauche, l'élément choisi marqué d'une pastille, d'un trait or et du gras. En dessous de 1536 px, le testeur garde la liste déroulante |
| Échelle de texte 10 pieds | partout en mode TV | jetons `text-hero`, `text-title`, `text-lead`, `text-meta`, calculés sur la hauteur de l'écran : le texte grandit avec la télé |

Retirés en v4 : l'en-tête, la barre des touches (`HintBar`), le bouton de bascule de thème dans la barre, les filtres, le tri et les affichages Grille / Liste de l'accueil (leurs préférences enregistrées sont ignorées sans erreur).

**Contraste mesuré (v4)** : même méthode que plus bas (texte rendu transparent, pire pixel du fond réel sous chaque texte visible), sur les 5 pages, le panneau « À faire » ouvert et le rail déplié, dans les deux thèmes, en 1920 × 1080, 1280 × 720 et 390 × 844. Texte courant : au moins 4,89:1 (seuil AA 4,5:1). Nom du perso en très grand caractère au-dessus de l'art : au moins 3,42:1 (seuil AA pour le grand texte : 3:1).

Les sections v3.1 et v3.2 ci-dessous restent comme historique : la vitrine en arc, l'en-tête et la barre des touches qu'elles décrivent ont été remplacés par ce qui précède.

## Style IPTV (v3.1)

Demande du propriétaire : « un design style IPTV où il y aurait le personnage au milieu et les reliques autour », puis le même style sur les autres vues. Le vocabulaire repris des interfaces de télé et de vidéo à la demande, et sa raison :

| Élément | Où | Raison |
|---|---|---|
| Scène (`Stage`, `.stage`) | héros de l'accueil, vitrine de la fiche, verdict du testeur, chaque équipe | un bloc sombre dans les deux thèmes, comme un lecteur vidéo dans une page claire : l'art des persos y ressort ; mêmes jetons que le thème sombre, donc mêmes contrastes |
| Ambiance tirée de l'art | fond des scènes | l'art du perso, flou (opacité 35 %) sous un voile ; chaque perso colore sa propre scène. Dosage mesuré : le point le plus clair du fond reste à au moins 4,94:1 pour le texte le plus pâle (`#9a9aa3`), 6,04:1 pour le rouge |
| Vitrine plein écran | fiche perso | toute la largeur et la hauteur sous l'en-tête : l'art en pied officiel (StarRailRes `character_portrait`, lu sur jsDelivr, repli sur l'art carte) au centre, les 6 reliques flottantes en arc sur les côtés (cavernes à gauche, Pieds / Sphère / Corde à droite). Chaque pièce porte un anneau de qualité (couleur = verdict, longueur = qualité) et ouvre la saisie. En bas : nom, sets réellement portés, avancement, aide clavier (seulement les raccourcis qui existent). Rien d'inventé de la référence (pas d'horloge, de « direct » ni de faux menu). Depuis la v3.2, c'est la seule disposition de la fiche (« Classique » retiré, voir plus bas) |
| Héros « À faire ensuite » | accueil | le perso le plus urgent mis en avant comme un programme, sa prochaine action et deux boutons ; en v3.2 il suit le focus (voir « Bandeau qui suit le focus ») |
| Rangées d'affiches (`PosterRail`) | accueil (par statut), testeur (persos qui voudraient la pièce) | on reconnaît un perso à son art avant de lire son nom ; « Grille » et « Liste » restent disponibles |
| Navigation « télécommande » | toutes les pages (v3.2) | flèches : focus vers l'élément le plus proche dans la direction ; au bord, rien ne se passe (jamais de changement de perso par surprise : le perso voisin passe par LT / RT ou Page préc. / suiv.) |
| Focus épais (3 px) | scènes et affiches | lisible de loin, comme sur une télé |
| Menu de catégories | Import et réglages (grand écran) | la disposition des réglages de télé : catégories à gauche, une seule catégorie affichée à droite (v3.2) ; LT / RT ou Page préc. / suiv. passent à la voisine |

Pas de zoom au survol ni de lecture automatique.

## Mode TV et manette (v3.2)

Retour du propriétaire sur la v3.1 : « le personnage au milieu n'est pas assez gros », « tout le reste en bas, alors qu'il devrait plutôt être sur le côté », « sur une IPTV, tu scrolles très rarement vers le bas », « les autres pages ne sont pas du tout adaptées », « que ça soit contrôlable à la manette ».

**Quand** : fenêtre d'au moins 1024 × 576 px (variante Tailwind `tv:`). En dessous (téléphone, petite fenêtre), la mise en page classique et le défilement normal restent.

| Élément | Où | Raison |
|---|---|---|
| Écran fixe | toute l'app | en-tête, contenu, barre des touches : la page ne défile jamais ; seules des zones internes (rangées, colonnes, panneaux) défilent, amenées par le focus |
| Panneau latéral + scène | fiche perso | à gauche : perso voisin, nom, avancement, la phrase qui résume, menu des sections (Vitrine, À faire, Détail des reliques, Build conseillé, Stats et traces), actions, sets portés, sources. Au centre : la vitrine, l'art en pied à 118 % de la hauteur de la scène. Le menu remplace les onglets : une section à la fois, rien sous la ligne de flottaison |
| Étiquettes des reliques | vitrine | le texte repose sur une étiquette sombre opaque à 80 % : l'art passe dessous sans jamais dégrader le contraste |
| Tiroir latéral (`Drawer`) | saisie d'une relique, critères | la scène reste visible derrière ; modal, focus gardé dedans, Échap / B ferme et rend le focus à la relique |
| Bandeau qui suit le focus | Mes personnages | par défaut le perso le plus urgent ; dès qu'une affiche a le focus (250 ms après, pour ne pas clignoter en parcourant une rangée), le bandeau passe à ce perso : art en pied cadré sur le haut du corps à droite, statut, prochaine action et deux boutons à gauche |
| Colonnes | Tester une relique (2), Équipes (3), Import et réglages (menu + une catégorie) | tout est visible d'un coup, chaque colonne défile seule |
| Barre des touches (`HintBar`) | bas de l'écran | seulement les commandes qui existent sur la page (Retour, perso précédent / suivant, réglage précédent / suivant…), en touches clavier ou en boutons de manette selon ce qui a servi en dernier |

**Navigation spatiale** (`ui/tv/spatialNav.ts`) : flèches et croix déplacent le focus vers l'élément le plus proche dans la direction (même rangée ou colonne d'abord). Un élément seulement au-dessus ou au-dessous ne compte pas comme « à droite » : dans l'arc de la vitrine, Mains → droite va bien à la Sphère, pas à la Tête. Dans un tiroir ouvert, la navigation reste dedans. Les champs qui ont besoin des flèches (liste déroulante, nombre, texte) les gardent au clavier.

**Manette** (`ui/tv/gamepad.ts`, Gamepad API, disposition standard Xbox / PlayStation) : lue en local toutes les 16 ms (minuteur, pour ne rien perdre quand l'affichage ralentit) tant qu'une manette est branchée et la fenêtre active ; rien n'est stocké ni envoyé.

| Bouton | Action | Clavier |
|---|---|---|
| Croix, stick gauche | se déplacer (répétition après 380 ms, puis toutes les 120 ms) | flèches |
| A / Croix | valider | Entrée |
| B / Rond | retour : ferme le tiroir, puis revient à la vitrine, puis à Mes personnages | Échap |
| LB / RB | rubrique précédente / suivante (les 4 pages, comme des chaînes) | |
| LT / RT | perso précédent / suivant sur une fiche, catégorie précédente / suivante dans les réglages | Page préc. / Page suiv. |
| Y / Triangle | recherche | Ctrl K |
| Start | aller au menu des rubriques | |

Le focus est un contour d'accent de 3 px dès que le clavier ou la manette sert (`html[data-input]`), jamais à la souris.

**Contraste mesuré en mode TV** : texte rendu transparent, capture du fond réel (art, voiles, étiquettes), puis pire pixel sous chaque texte visible. Sur les 5 pages et la section « À faire », dans les deux thèmes, en 1920 × 1080 et 1280 × 720 : le texte le moins contrasté est à 5,00:1 (seuil AA : 4,5:1).

## Principes et sources

Recherches faites avant la refonte (extraits de recherche web, les pages elles-mêmes n'étaient pas consultables depuis l'environnement) :

| Principe | Application ici | Source |
|---|---|---|
| Réduire le bruit visuel, laisser le contenu porter la hiérarchie | pas de bordures colorées décoratives, gris neutres, une seule couleur d'accent | [Linear, refonte 2024](https://linear.app/now/behind-the-latest-design-refresh) |
| Un état vide explique ce qui manque et propose l'action qui le remplit | « Pour commencer » avec « Importer ma vitrine » et « Essayer avec la démo » ; chaque liste vide dit pourquoi | [NN/g, empty states](https://www.nngroup.com/articles/empty-state-interface-design/) |
| Divulgation progressive : l'essentiel d'abord, le détail à la demande | « Filtres et tri », « Voir le calcul », « Comment l'avancement est calculé », solution de secours d'import repliée | [IxDF, progressive disclosure](https://www.interaction-design.org/literature/topics/progressive-disclosure) |
| Clarté et déférence : l'interface s'efface devant le contenu | l'art des persos est l'image la plus forte de chaque page | [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/) |
| Les guides HSR parlent en verdicts et priorités, pas en scores bruts | libellés en clair, score visible seulement dans « Voir le calcul » | [Prydwen](https://www.prydwen.gg/star-rail/), [Icy Veins](https://www.icy-veins.com/hsr/), [Mobalytics](https://mobalytics.gg/hsr) |

Ces sites sont des références de méthode, pas des modèles à copier : la palette, la typographie et le motif sont propres à l'application.

## Langage en clair

Le vocabulaire interne du moteur ne s'affiche plus. Chaque libellé dit ce que le joueur doit faire.

| Avant (v2) | Maintenant |
|---|---|
| Statuts NO_DATA / INVALID / TRANSITION / VALID | Pas encore importé / À corriger / À améliorer / Prêt |
| Verdicts GARBAGE / TRANSITION / VALID / GODROLL | À recycler / Provisoire / Bonne / Excellente |
| Priorités P1 à P5 | Urgent / Important / Conseillé / Bonus / Plus tard |
| Ma Box, Testeur de drop, Équipes & Farm, Import, export & réglages | Mes personnages, Tester une relique, Équipes, Réglages (v4 ; « Import et réglages » en v3) |
| `ERR`, `HPAddedRatio` dans les messages | noms français des stats (« PV% : ce perso a besoin de DC ou TC. ») |

Noms de sets genrés : le jeu choisit la forme selon le Pionnier du joueur ; l'app affiche les deux (« Libérateur/Libératrice ») plutôt que d'en deviner une (`cleanGameText`, testé).

## Navigation

v7 : barre de ligne en haut en mode TV, la même ligne en bas sur téléphone (voir « Version 7 »). Quatre stations, la page courante marquée par `aria-current`, la rame rouge posée sur sa pastille et le gras (forme et graisse en plus de la couleur). La recherche (`Ctrl K`, `/`, Y ou le bouton « Rechercher ») est dans les deux barres. Le lien d'évitement « Aller au contenu » déplace le focus sans changer l'adresse (le routeur lit le hash) ; il est atteint au premier Tab, jamais aux flèches.

## Thème

Clair et sombre, choix du propriétaire. Par défaut l'app suit le système ; « Système / Clair / Sombre » se règle dans Réglages, catégorie Apparence. En v7, le haut de l'accueil (quai et tableau), la vitrine de la fiche, les en-têtes de page, la colonne du verdict et les barres de navigation restent de nuit dans les deux thèmes (`.stage`, mêmes jetons que le thème sombre), comme un quai éclairé la nuit ; le reste (billets, sections de la fiche, formulaires, équipes, réglages) suit le réglage, sur papier crème en clair. `public/theme-init.js` pose le thème avant le premier rendu pour éviter un flash.

## Palette

Jetons dans `src/index.css` (`:root` clair, `[data-theme="dark"]` et `prefers-color-scheme` pour le sombre), exposés à Tailwind par `@theme inline`. Contrastes calculés sur le fond de chaque thème.

| Rôle | Clair | Nuit | Raison |
|---|---|---|---|
| Fond | `#f2eadb` | `#100d0c` | papier de billet crème et nuit chaude (brun très sombre, pas de bleu) : la couleur reste à l'art |
| Surfaces | `#fbf6ec`, `#ebe2d0`, `#dfd3bd` | `#191513`, `#221d1a`, `#2d2622` | trois niveaux pour page, panneau et élément actif |
| Texte | `#18130f` / `#4a4036` / `#5b5044` | `#f4ecdc` / `#c8bca8` / `#ab9f8b` | encre d'imprimerie ; le plus pâle est à 6,57:1 (clair) et 7,43:1 (nuit) sur le fond |
| Accent (rouge Express) | `#b8241c`, texte `#9c1e17` | `#c42b22`, texte `#ff8a7c` | le rouge des voitures de l'Express ; texte clair dessus à 6,02:1 et 5,36:1. Voir « Accent v7 » |
| Cases du tableau | `#2f2825`, lettres `#f6eedd` | idem | les palettes sont un objet, pas une surface du thème : mêmes couleurs partout (12,54:1) |
| Statuts | `#a64600`, `#7a5d00`, `#18693c`, `#1d5899` | `#ff9a4d`, `#f2cf5b`, `#62d394`, `#8fc6ff` | à corriger (orange, distinct du rouge Express), à améliorer, prêt, excellente ; toujours avec un libellé texte et un carré |
| Ligne de l'élément | couleur officielle de l'élément | idem, éclaircie si besoin | seule couleur propre à chaque perso hors de son art, sur le plan de ligne ; au moins 3:1 sur la nuit (`lineColor`, testé) |

## Accent : où et pourquoi

Voir « Accent v7 : le rouge Express » plus haut.

## Typographie

| Usage | Police | Raison |
|---|---|---|
| Titres, noms des persos, écriteaux, tampon | Big Shoulders Display (variable), capitales | condensée « American Gothic » créée pour la signalétique de Chicago, dessinée d'après son histoire ferroviaire (README officiel) : beaucoup de lettres dans peu de largeur, lisible de loin, la voix d'un quai |
| Texte courant, formulaires | Overpass (variable) | inspirée de Highway Gothic, la police des panneaux routiers américains (README officiel) : faite pour être lue vite et de loin, chiffres nets |
| Chiffres | Overpass, `tabular-nums` (`.num`) | les colonnes de stats s'alignent sans police monospace |
| Échelle TV | `text-hero`, `text-title`, `text-lead`, `text-meta` (`clamp()` sur la hauteur de l'écran) | lisible à 3 m sur une télé, sans grossir sur un petit écran |

Auto-hébergées via `@fontsource-variable` (licence OFL-1.1), aucune requête vers un service de polices. Séparateur de texte : `∙` (U+2219) et non `·`, qu'Overpass dessine sans chasse (voir « Défauts trouvés »).

## Motif d'identité : la ligne

v7 : la ligne de l'Express (stations sur un trait) est le motif répété : barre de navigation, plan des reliques, prochains arrêts du farm, attelages des équipes, quai sous les titres de page. Le logo (hexagone de relique traversé d'un rail en orbite) reste ; le rail gradué reste la barre d'avancement et de qualité, avec les graduations aux seuils réglés par l'utilisateur (« Provisoire », « Bonne », « Excellente »). Aucun élément de marque HoYoverse.

## Doses

| Effet | Où | Raison |
|---|---|---|
| Ombre | toasts, panneaux latéraux, palette de recherche | seuls éléments posés au-dessus de la page ; tout le reste est à plat (v7 : la rame n'a qu'un liseré de 3 px couleur du fond, pour se détacher du trait) |
| Verre (flou) | aucun | retiré en v3 |
| Flou | apparition d'une image pendant son chargement (`.img-reveal`, 14 px) | masque le chargement progressif ; plus aucun art flou en fond depuis v7 |
| Dégradé | voile sous le texte posé sur un art (vitrine de la fiche) | tient le contraste du texte (mesuré), rien de décoratif |
| Lueur | aucune | |
| Rayons | `rounded-sm` / `rounded-md`, cases du tableau à 1 px, pilule pour les stations et la rame seulement | un billet et une palette ont des coins presque vifs ; le rond est réservé à ce qui est une station |
| Icônes | icônes du jeu (Voie, élément, stat, pièces) | elles disent quelque chose de précis ; en clair, les icônes blanches du jeu sont passées en encre (`.glyph`) |

## Mouvement

| Mouvement | But | Arrêt |
|---|---|---|
| Couleur au survol | montrer ce qui est cliquable | aucun besoin |
| Rotation du chevron des sections repliables | indiquer ouvert ou fermé | désactivé en mouvement réduit |
| Défilement des rangées (boutons ‹ ›) | montrer d'où viennent les affiches suivantes | instantané en mouvement réduit |
| Rangée focalisée remontée en haut | garder la rangée courante et le héros visibles ensemble | instantané en mouvement réduit |
| Remplissage du rail gradué (300 ms) | relier une modification à son effet | désactivé en mouvement réduit |
| Entrée des toasts (180 ms) | signaler un message nouveau | une fois, désactivé en mouvement réduit |

Les mouvements propres à la v7 (palettes, tracé de ligne, rame, nez, tampon, billet soulevé) sont décrits dans « Mouvement v7 ». Aucun ne boucle : chacun joue une fois, sur un changement réel.

La carte stellaire WebGL et l'inclinaison des cartes ont été retirées (three.js désinstallé, bundle allégé d'environ 140 Ko gzip).

## États

- Rien importé : « Pour commencer » avec les deux actions qui remplissent l'app.
- Box sans rien à corriger : « Tout est en ordre. » au-dessus des étagères.
- Perso sans reliques : la fiche explique quoi faire (importer ou saisir), avec les deux liens.
- Testeur sans pièce : le panneau « Verdict » dit ce qu'il attend.
- Import : bouton occupé pendant l'appel, erreurs en phrases (« Le service de vitrine a répondu par une erreur (502). Réessaie plus tard. »), jamais de trace technique.
- Image absente : initiales du perso, abréviation de Voie ou d'élément.
