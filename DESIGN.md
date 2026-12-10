# DESIGN.md

## Lecture du projet

Outil personnel de theorycraft pour un seul joueur de Honkai: Star Rail. On l'utilise à côté du client du jeu pour décider vite : garder ou recycler une pièce, quoi farmer, quel perso traiter en priorité. Langage visuel : nuit et or champagne, repris de l'interface du jeu, avec la densité d'un outil de travail plutôt que celle d'une vitrine.

| Réglage | Valeur | Effet |
|---|---|---|
| ÉNERGIE | 2 | couleur réservée aux statuts et à l'accent, l'art des persos apporte la vie |
| RYTHME | 2 | les sections varient selon leur contenu (carte 3D + file d'actions, grille d'art, panneaux de fiche), sans mise en scène |
| MOUVEMENT | 2 | survols, inclinaison des cartes, rotation lente de la carte stellaire ; rien ne boucle sans pause possible |

## Thème

Sombre uniquement. Raisons : c'est la demande du propriétaire, et l'outil s'ouvre à côté du client du jeu, lui aussi sombre ; un thème clair éblouirait en alternance.

## Palette

| Rôle | Valeur | Raison |
|---|---|---|
| Fond | `#0B0D12` | spec d'origine |
| Surfaces | `#121620`, `#181D2A`, `#1F2535` | trois niveaux pour séparer page, panneau et élément actif sans ombre |
| Texte | `#E6E8EE` / `#9AA2B5` / `#8A93A6` | le gris le plus faible a été remonté (ancien `#6B7385` à 3,5:1) pour passer AA (5,45:1 sur le fond, 4,95:1 sur la surface la plus claire) |
| Accent or | `#D4AF6A` | spec d'origine |
| Statuts (remplissage) | `#EF4444`, `#F59E0B`, `#10B981`, `#A855F7` | spec d'origine, gardés pour barres et pastilles |
| Statuts (texte) | `#F87171`, `#C084FC` | rouge et violet d'origine sous 4,5:1 en texte ; variantes éclaircies (6,08 et 6,37:1) |
| Rareté | or `r5`, violet `#A78BFA` | reprend le code du jeu, sert de bordure basse aux cartes (information, pas décoration) |

## Accent or : où et pourquoi

Seulement aux moments de décision ou d'orientation : logo, entrée de navigation active, bouton principal, anneau de focus, barre de sélection de la palette de commande, set n°1 à farmer, cœur de la carte stellaire. Partout ailleurs, la couleur vient des statuts ou de l'art.

## Typographie

| Usage | Police | Raison |
|---|---|---|
| Titres, noms de persos | Barlow Condensed 600/700 | les plaques de nom du jeu sont condensées ; les noms français longs (« Dan Heng • Imbibitor Lunae ») tiennent sur une ligne |
| Texte courant | Barlow 400/500/600 | même famille, lisible en petite taille dense |
| Chiffres, stats | IBM Plex Mono 400/500 | chiffres tabulaires : les colonnes de sous-stats et de pourcentages s'alignent |

Polices auto-hébergées (`@fontsource`), sous-ensemble latin seulement.

## Motif d'identité : le rail gradué

Le logo est un hexagone (forme d'une relique) traversé par un rail en orbite, avec trois graduations dorées. Ces graduations correspondent aux seuils de verdict 40 / 65 / 85 %. Le même rail gradué sert de barre de perfection sur chaque relique, avec les graduations aux seuils réglés par l'utilisateur. Aucun élément de marque HoYoverse.

## Doses

| Effet | Où | Raison |
|---|---|---|
| Verre (flou) | voile de la palette de commande uniquement | seul élément posé au-dessus de toute la page |
| Ombre | carte inclinée au survol, toasts, palette | marque l'élévation réelle ; le reste est à plat |
| Lueur | étoiles de la carte 3D | l'intensité code la complétion du build (0,25 + 0,55 × complétion) |
| Dégradé | fond radial derrière chaque art, couleur de l'élément du perso | identifie l'élément d'un coup d'œil ; plaque sombre sous le nom pour la lisibilité sur l'art |
| Rayons | 4 / 6 / 10 px | petit pour champs et boutons, moyen pour les panneaux, grand pour les cartes d’art (rail : 1 à 3 px) |

## Mouvement

| Mouvement | But | Arrêt |
|---|---|---|
| Rotation de la carte stellaire (0,06 rad/s) | donner la profondeur des anneaux | bouton pause mémorisé ; arrêt au survol d'une étoile ; arrêt hors écran ou onglet caché ; désactivée en mouvement réduit |
| Inclinaison des cartes (≤ 6–8°) | relief au survol, retour d'information du pointeur | souris uniquement ; désactivée en mouvement réduit |
| Entrée des toasts | signaler un message nouveau | une fois, désactivée en mouvement réduit |

## États

- Vide : la box sans données propose « Importer ma vitrine » ou « Charger la démo ».
- Filtré à zéro : message et bouton « Réinitialiser les filtres ».
- Chargement 3D : « Chargement de la carte 3D… » ; WebGL absent : message, la grille garde l'information.
- Image absente : initiales du perso, abréviation de Voie ou d'élément.
