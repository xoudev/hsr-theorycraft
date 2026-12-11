# DESIGN.md

## Lecture du projet

Application compagnon personnelle pour un seul joueur de Honkai: Star Rail. On l'ouvre pour répondre à trois questions : « ce perso est-il prêt ? », « cette pièce vaut-elle la peine ? », « quoi farmer ensuite ? ». Le langage visuel est calme et éditorial : papier clair ou graphite sombre, titres en serif, et l'art des personnages comme seule source de couleur riche.

| Réglage | Valeur | Effet |
|---|---|---|
| ÉNERGIE | 3 (v5, site de lancement) | l'art du perso en très grand au centre de la fiche, les noms en serif géant, des pages qui s'ouvrent comme une affiche ; la couleur reste réservée aux statuts, à un seul accent et à l'art |
| RYTHME | 3 | chaque page alterne une scène plein cadre (fiche, accueil, en-têtes de page) et des sections de lecture plus calmes ; les compositions changent d'une section à l'autre (orbite de reliques, affiches, colonnes) |
| MOUVEMENT | 3 (chorégraphie courte, réactive en v6) | écran de chargement, transition entre les pages, apparition des sections au défilement, reliques qui entrent l'une après l'autre ; chaque mouvement a un but écrit (tableau « Mouvement v5 »), joue une seule fois, rien ne boucle, et tout est coupé en mouvement réduit |

Version 3 : la v2 (nuit et or, carte stellaire WebGL, cartes inclinées) a été jugée « dashboard » et difficile à comprendre par le propriétaire. Cette refonte repart de la question que chaque écran doit trancher.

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

v4 : rail à gauche en mode TV, barre en bas sur téléphone (voir « Version 4 »). Quatre destinations, la page courante marquée par `aria-current`, une pastille de fond, un trait or et le gras (la marque reste visible sans la couleur, rail replié compris). La recherche (`Ctrl K`, `/`, Y ou le bouton « Rechercher ») est dans les deux barres. Le lien d'évitement « Aller au contenu » déplace le focus sans changer l'adresse (le routeur lit le hash).

## Thème

Clair et sombre, choix du propriétaire. Par défaut l'app suit le système ; « Système / Clair / Sombre » se règle dans Réglages, catégorie Apparence. L'accueil, la fiche perso, le rail, la barre du bas et le verdict du testeur restent sombres dans les deux thèmes (`.stage`, mêmes jetons que le thème sombre), comme un écran de télé ; formulaires, équipes et réglages suivent le thème. `public/theme-init.js` pose le thème avant le premier rendu pour éviter un flash.

## Palette

Jetons dans `src/index.css` (`:root` clair, `[data-theme="dark"]` et `prefers-color-scheme` pour le sombre), exposés à Tailwind par `@theme inline`.

| Rôle | Clair | Sombre | Raison |
|---|---|---|---|
| Fond | `#f6f5f2` | `#111113` | papier chaud et graphite neutre, pas de bleu nuit : la couleur reste à l'art |
| Surfaces | `#fff`, `#f0efeb`, `#e6e4df` | `#19191c`, `#212125`, `#2a2a2f` | trois niveaux pour page, panneau et élément actif, sans ombre |
| Texte | `#1a1a1e` / `#45454c` / `#5f5f67` | `#ededef` / `#b0b0b8` / `#9a9aa3` | le plus faible passe AA sur la surface la plus foncée de son thème (4,98:1 et 5,12:1) |
| Accent | `#c08a2e`, texte `#8a6220` | `#e0b565` | or discret, rappel de l'univers du jeu ; variante foncée pour le texte en clair |
| Bouton principal | encre sur blanc | clair sur graphite | le bouton principal est noir/blanc, pas doré : l'accent garde sa rareté |
| Statuts | `#c0362c`, `#a15c07`, `#18794e`, `#6e56cf` | `#ff8a80`, `#f5b94c`, `#4cc38a`, `#b9a3f5` | à corriger, à améliorer, prêt, excellente ; toujours accompagnés d'un libellé texte |

## Accent : où et pourquoi

Uniquement pour orienter : trait de la rubrique courante (rail, barre du bas) et de l'élément choisi dans une liste, anneau de focus, pièce sélectionnée dans le testeur, premier set à farmer, set récent. Jamais sur un bouton principal ni en fond de section.

## Typographie

| Usage | Police | Raison |
|---|---|---|
| Titres de page (H1), nom du perso, verdict du testeur | Instrument Serif | ton éditorial et posé ; un seul niveau en serif pour marquer le titre de chaque page |
| Échelle TV (v4) | `text-hero` 40 à 88 px, `text-title` 28 à 48 px, `text-lead` 16 à 24 px, `text-meta` 15 à 20 px (`clamp()` sur la hauteur de l'écran) | lisible à 3 m sur une télé, sans grossir sur un petit écran |
| Tout le reste | Instrument Sans (variable) | sans-serif lisible en petite taille, même famille de dessin que le serif |
| Chiffres | Instrument Sans, `tabular-nums` (`.num`) | les colonnes de stats s'alignent sans police monospace |

Auto-hébergées via `@fontsource`, aucune requête vers un service de polices.

## Motif d'identité : le rail gradué

Le logo (hexagone de relique traversé d'un rail en orbite) porte trois graduations. Le même rail gradué sert de barre d'avancement et de qualité partout dans l'app, avec les graduations aux seuils de qualité réglés par l'utilisateur (« Provisoire », « Bonne », « Excellente »). Aucun élément de marque HoYoverse.

## Doses

| Effet | Où | Raison |
|---|---|---|
| Ombre | toasts, panneaux latéraux, palette de recherche | seuls éléments posés au-dessus de la page ; tout le reste est à plat |
| Verre (flou) | aucun | retiré en v3 |
| Flou, dégradé | fond des scènes uniquement (art flou + voile dégradé) | ambiance propre à chaque perso ; le voile tient le contraste du texte (mesuré) |
| Lueur | aucune | |
| Rayons | 6 / 10 / 16 px, pilule | champs et boutons, panneaux, cartes d'art ; pilule seulement pour les boutons d'action des pages TV (voir « Version 4 ») |
| Icônes | icônes du jeu (Voie, élément, stat, pièces) | elles disent quelque chose de précis ; en clair, les icônes blanches du jeu sont passées en encre (`.glyph`) |

## Mouvement

| Mouvement | But | Arrêt |
|---|---|---|
| Couleur au survol | montrer ce qui est cliquable | aucun besoin |
| Rotation du chevron des sections repliables | indiquer ouvert ou fermé | désactivé en mouvement réduit |
| Défilement des rangées (boutons ‹ ›) | montrer d'où viennent les affiches suivantes | instantané en mouvement réduit |
| Rail qui se déplie (180 ms) | montrer les libellés au moment où on entre dans le menu | désactivé en mouvement réduit |
| Rangée focalisée remontée en haut | garder la rangée courante et le héros visibles ensemble | instantané en mouvement réduit |
| Remplissage du rail (300 ms) | relier une modification à son effet | désactivé en mouvement réduit |
| Entrée des toasts (180 ms) | signaler un message nouveau | une fois, désactivé en mouvement réduit |

La carte stellaire WebGL et l'inclinaison des cartes ont été retirées (three.js désinstallé, bundle allégé d'environ 140 Ko gzip).

## États

- Rien importé : « Pour commencer » avec les deux actions qui remplissent l'app.
- Box sans rien à corriger : « Tout est en ordre. » au-dessus des étagères.
- Perso sans reliques : la fiche explique quoi faire (importer ou saisir), avec les deux liens.
- Testeur sans pièce : le panneau « Verdict » dit ce qu'il attend.
- Import : bouton occupé pendant l'appel, erreurs en phrases (« Le service de vitrine a répondu par une erreur (502). Réessaie plus tard. »), jamais de trace technique.
- Image absente : initiales du perso, abréviation de Voie ou d'élément.
