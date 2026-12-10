# DESIGN.md

## Lecture du projet

Application compagnon personnelle pour un seul joueur de Honkai: Star Rail. On l'ouvre pour répondre à trois questions : « ce perso est-il prêt ? », « cette pièce vaut-elle la peine ? », « quoi farmer ensuite ? ». Le langage visuel est calme et éditorial : papier clair ou graphite sombre, titres en serif, et l'art des personnages comme seule source de couleur riche.

| Réglage | Valeur | Effet |
|---|---|---|
| ÉNERGIE | 2 (v3.1, style IPTV) | scènes sombres et art en grand ; la couleur reste réservée aux statuts, à un seul accent et à l'art des persos |
| RYTHME | 2 | chaque vue a sa propre composition (héros + rangées d'affiches, vitrine perso + onglets, formulaire en étapes + verdict en scène, équipes en scènes + liste de farm, réglages à catégories) |
| MOUVEMENT | 1 | changements de couleur au survol, remplissage des barres et entrée des toasts ; rien ne boucle |

Version 3 : la v2 (nuit et or, carte stellaire WebGL, cartes inclinées) a été jugée « dashboard » et difficile à comprendre par le propriétaire. Cette refonte repart de la question que chaque écran doit trancher.

## Style IPTV (v3.1)

Demande du propriétaire : « un design style IPTV où il y aurait le personnage au milieu et les reliques autour », puis le même style sur les autres vues. Le vocabulaire repris des interfaces de télé et de vidéo à la demande, et sa raison :

| Élément | Où | Raison |
|---|---|---|
| Scène (`Stage`, `.stage`) | héros de l'accueil, vitrine de la fiche, verdict du testeur, chaque équipe | un bloc sombre dans les deux thèmes, comme un lecteur vidéo dans une page claire : l'art des persos y ressort ; mêmes jetons que le thème sombre, donc mêmes contrastes |
| Ambiance tirée de l'art | fond des scènes | l'art du perso, flou (opacité 35 %) sous un voile ; chaque perso colore sa propre scène. Dosage mesuré : le point le plus clair du fond reste à au moins 4,94:1 pour le texte le plus pâle (`#9a9aa3`), 6,04:1 pour le rouge |
| Vitrine plein écran | fiche perso | toute la largeur et la hauteur sous l'en-tête : l'art en pied officiel (StarRailRes `character_portrait`, lu sur jsDelivr, repli sur l'art carte) au centre, les 6 reliques flottantes en arc sur les côtés (cavernes à gauche, Pieds / Sphère / Corde à droite). Chaque pièce porte un anneau de qualité (couleur = verdict, longueur = qualité) et ouvre la saisie. En bas : nom, sets réellement portés, avancement, aide clavier (seulement les raccourcis qui existent). Rien d'inventé de la référence (pas d'horloge, de « direct » ni de faux menu). « Classique » reste disponible |
| Héros « À faire ensuite » | accueil | le perso le plus urgent mis en avant comme un programme, sa prochaine action et deux boutons ; la suite de la file défile dessous |
| Rangées d'affiches (`PosterRail`) | accueil (par statut), testeur (persos qui voudraient la pièce) | on reconnaît un perso à son art avant de lire son nom ; « Grille » et « Liste » restent disponibles |
| Navigation « télécommande » | vitrine, rangées | flèches : haut / bas dans une colonne ou d'une rangée à l'autre, gauche / droite d'une affiche à l'autre ; au bord, rien ne se passe (jamais de changement de perso par surprise) |
| Focus épais (3 px) | scènes et affiches | lisible de loin, comme sur une télé |
| Menu de catégories | Import et réglages (grand écran) | la disposition des réglages de télé : catégories à gauche, contenu à droite ; un clic amène la section et le focus clavier |

Pas de zoom au survol ni de lecture automatique : le réglage MOUVEMENT reste à 1.

## Principes et sources

Recherches faites avant la refonte (extraits de recherche web, les pages elles-mêmes n'étaient pas consultables depuis l'environnement) :

| Principe | Application ici | Source |
|---|---|---|
| Réduire le bruit visuel, laisser le contenu porter la hiérarchie | pas de bordures colorées décoratives, gris neutres, une seule couleur d'accent | [Linear, refonte 2024](https://linear.app/now/behind-the-latest-design-refresh) |
| Un état vide explique ce qui manque et propose l'action qui le remplit | « Pour commencer » avec « Importer ma vitrine » et « Essayer avec la démo » ; chaque liste vide dit pourquoi | [NN/g, empty states](https://www.nngroup.com/articles/empty-state-interface-design/) |
| Divulgation progressive : l'essentiel d'abord, le détail à la demande | « Plus de filtres et tri », « Voir le calcul », « Comment l'avancement est calculé », solution de secours d'import repliée | [IxDF, progressive disclosure](https://www.interaction-design.org/literature/topics/progressive-disclosure) |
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
| Ma Box, Testeur de drop, Équipes & Farm, Import, export & réglages | Mes personnages, Tester une relique, Équipes, Import et réglages |
| `ERR`, `HPAddedRatio` dans les messages | noms français des stats (« PV% : ce perso a besoin de DC ou TC. ») |

Noms de sets genrés : le jeu choisit la forme selon le Pionnier du joueur ; l'app affiche les deux (« Libérateur/Libératrice ») plutôt que d'en deviner une (`cleanGameText`, testé).

## Navigation

Barre supérieure avec quatre destinations, la page courante marquée par `aria-current`, le texte en gras et un soulignement d'accent (la marque reste visible sans la couleur). Sur mobile, un bouton « Menu » ouvre un panneau : focus piégé, Échap ferme, le focus revient au bouton. La recherche (`Ctrl K` ou `/`) reste accessible depuis le bouton « Rechercher ». Raison du passage de la barre latérale à la barre supérieure : quatre destinations seulement, et le contenu récupère toute la largeur (1200 px max).

## Thème

Clair et sombre, choix du propriétaire. Par défaut l'app suit le système ; « Système / Clair / Sombre » se règle dans le menu mobile et dans Import et réglages, et un bouton de bascule rapide est dans la barre (bureau). `public/theme-init.js` pose le thème avant le premier rendu pour éviter un flash.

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

Uniquement pour orienter : soulignement de la page courante, anneau de focus, pièce sélectionnée dans le testeur, premier set à farmer, set récent. Jamais sur un bouton principal ni en fond de section.

## Typographie

| Usage | Police | Raison |
|---|---|---|
| Titres de page (H1), verdict du testeur | Instrument Serif | ton éditorial et posé ; un seul niveau en serif pour marquer le titre de chaque page |
| Tout le reste | Instrument Sans (variable) | sans-serif lisible en petite taille, même famille de dessin que le serif |
| Chiffres | Instrument Sans, `tabular-nums` (`.num`) | les colonnes de stats s'alignent sans police monospace |

Auto-hébergées via `@fontsource`, aucune requête vers un service de polices.

## Motif d'identité : le rail gradué

Le logo (hexagone de relique traversé d'un rail en orbite) porte trois graduations. Le même rail gradué sert de barre d'avancement et de qualité partout dans l'app, avec les graduations aux seuils de qualité réglés par l'utilisateur (« Provisoire », « Bonne », « Excellente »). Aucun élément de marque HoYoverse.

## Doses

| Effet | Où | Raison |
|---|---|---|
| Ombre | toasts, panneau de menu mobile, palette de recherche | seuls éléments posés au-dessus de la page ; tout le reste est à plat |
| Verre (flou) | aucun | retiré en v3 |
| Flou, dégradé | fond des scènes uniquement (art flou + voile dégradé) | ambiance propre à chaque perso ; le voile tient le contraste du texte (mesuré) |
| Lueur | aucune | |
| Rayons | 6 / 10 / 16 px | champs et boutons, panneaux, cartes d'art |
| Icônes | icônes du jeu (Voie, élément, stat, pièces) | elles disent quelque chose de précis ; en clair, les icônes blanches du jeu sont passées en encre (`.glyph`) |

## Mouvement

| Mouvement | But | Arrêt |
|---|---|---|
| Couleur au survol | montrer ce qui est cliquable | aucun besoin |
| Rotation du chevron des sections repliables | indiquer ouvert ou fermé | désactivé en mouvement réduit |
| Défilement des rangées (boutons ‹ ›) | montrer d'où viennent les affiches suivantes | instantané en mouvement réduit |
| Remplissage du rail (300 ms) | relier une modification à son effet | désactivé en mouvement réduit |
| Entrée des toasts (180 ms) | signaler un message nouveau | une fois, désactivé en mouvement réduit |

La carte stellaire WebGL et l'inclinaison des cartes ont été retirées (three.js désinstallé, bundle allégé d'environ 140 Ko gzip).

## États

- Rien importé : « Pour commencer » avec les deux actions qui remplissent l'app.
- Filtré à zéro : message et « Effacer les filtres ».
- Perso sans reliques : la fiche explique quoi faire (importer ou saisir), avec les deux liens.
- Testeur sans pièce : le panneau « Verdict » dit ce qu'il attend.
- Import : bouton occupé pendant l'appel, erreurs en phrases (« Le service de vitrine a répondu par une erreur (502). Réessaie plus tard. »), jamais de trace technique.
- Image absente : initiales du perso, abréviation de Voie ou d'élément.
