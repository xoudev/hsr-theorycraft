# HSR Theorycraft

Application web personnelle pour gérer, diagnostiquer et optimiser les builds du compte **Xou_** (UID 700638156) sur Honkai: Star Rail, méta 4.7.

Règle de conception : aucune recommandation n'est inventée. Chaque set, cône, palier ou poids affiché vient de l'une de ces trois couches, et l'interface indique laquelle :

| Couche | Fichier | Badge | Priorité |
|---|---|---|---|
| 3. Critères perso | `localStorage` (fiche perso, « Modifier les critères ») | « Critères personnalisés » | 1 |
| 2. Builds vérifiés 4.7 | `src/data/verified-builds.ts` (18 builds transcrits de la spec) | « Build vérifié 4.7 » | 2 |
| 1. Données communautaires | `src/data/generated/` (StarRailRes + StarRailScore, option Fribbels) | « Estimation communautaire » | 3 |

Un personnage sans build vérifié n'obtient que des poids StarRailScore : pas de set ni de cône recommandé, et le scan multi-box le marque « set non vérifié ».

## Démarrage

```bash
nvm use            # Node 22 (voir .nvmrc)
npm ci
npm run dev        # http://127.0.0.1:5173 (proxy Mihomo actif)
```

| Commande | Rôle |
|---|---|
| `npm run sync-data` | Régénère `src/data/generated/*.json` depuis les sources ouvertes |
| `npm run sync-data:icons` | Idem + télécharge les images dans `public/game-assets/` (~40 Mo, ignoré par git) : art des 49 persos, pièces de reliques, cônes, icônes de Voie / élément / stat |
| `npm run import-fribbels -- <fichier.json>` | Convertit un export local du ScoringMetadata de Fribbels |
| `npm test` | Vitest (moteur de scoring, paliers, cross-box, planner, imports, proxy, intégrité des données) |
| `npm run typecheck` / `npm run lint` | TypeScript strict / ESLint (règles de sécurité incluses) |
| `npm run build` puis `npm run preview` | Build statique + serveur de prévisualisation (proxy actif aussi) |

Les données générées sont versionnées : l'application fonctionne hors-ligne sans lancer la synchro. Le bouton « Ajouter la démo » (Import et réglages) ou « Essayer avec la démo » (accueil vide) ajoute Castorice et La Grande Herta avec des reliques d'exemple, sans écraser de personnage existant.

## Arborescence

```
scripts/                 Couche 1 : synchronisation (Node, hors bundle)
  sync-game-data.ts        télécharge, valide, transforme, écrit de façon atomique
  import-fribbels-scoring.ts
  lib/http.ts              fetch borné : allowlist d'hôtes, timeout, taille max, sha256
  lib/transform.ts         transformation pure, testée
server/mihomoProxy.ts    Proxy Vite /api/mihomo (dev + preview uniquement)
src/
  data/                  Données : generated/ (couche 1), verified-builds.ts (couche 2),
                         box.ts (49 persos / 51 profils), teams.ts, gameData.ts (chargement validé)
  domain/                Types et constantes de stats (valeurs de roll, slots, libellés)
  engine/                Logique pure, sans React :
    relicScorer.ts         score Fribbels, perfection, projection, verdict
    crossBox.ts            scan des 51 profils pour une pièce
    gapAnalysis.ts         paliers, sets, To-Do priorisée, complétion
    teamPlanner.ts         3 équipes simultanées, cônes, swaps de sustain
    farmPlanner.ts         classement des sets à farmer
    buildResolver.ts       fusion CUSTOM > vérifié > Fribbels > StarRailScore
  import/                ImportAdapter + Mihomo, export natif, scoring Fribbels, fusion
  store/                 État du compte, schémas Zod, persistance localStorage, démo
  ui/                    Vues (Mes personnages, Fiche perso, Tester une relique, Équipes, Import et réglages),
                         components/ (Logo, CommandPalette, ThemeChoice, media : scènes et affiches, RelicStage : vitrine, primitives), nav.ts, toasts, préférences d'UI
```

## Interface

Choix visuels et règles de design : voir [`DESIGN.md`](DESIGN.md).

Quatre pages, chacune répond à une question :

| Page | Question | Contenu |
|---|---|---|
| Mes personnages (`#/box`) | Par qui commencer ? | bandeau en haut (le perso le plus urgent, ou celui qui a le focus : art, statut, prochaine action), puis toute la box en rangées d'affiches par statut, en grille ou en liste ; recherche par nom, filtres par statut, « Filtres et tri » |
| Fiche perso (`#/char/:id`) | Ce perso est-il prêt ? | panneau à gauche (nom, avancement, résumé, menu des sections, actions, sets portés) et, au centre, la vitrine : l'art en pied du perso, ses 6 reliques flottantes autour avec un anneau de qualité (clic, Entrée ou A pour saisir une pièce dans un tiroir latéral). Le menu affiche une section à la fois : Vitrine, À faire, Détail des reliques, Build conseillé, Stats et traces |
| Tester une relique (`#/drop`) | Je garde cette pièce ? | 1. Pour qui ? (avec les persos récents en un clic) 2. La pièce ; verdict « À garder » ou « À recycler » en grand, puis les persos qui en voudraient en affiches |
| Équipes (`#/plan`) | Quoi farmer ? | combinaison d'équipes, les 3 équipes (membres en affiches), sets à farmer dans l'ordre |
| Import et réglages (`#/data`) | Où sont mes données ? | menu de catégories (une à la fois sur grand écran) ; import de la vitrine, sauvegarde, thème, seuils de qualité, provenance des données |

- **Style IPTV** : scènes sombres colorées par l'art du perso, affiches en rangées, navigation aux flèches comme avec une télécommande. Détails et raisons dans `DESIGN.md`.
- **Mode TV** (fenêtre d'au moins 1024 × 576 px) : écran fixe, la page ne défile jamais ; chaque colonne ou rangée défile seule en suivant le focus. Une barre en bas liste les commandes disponibles sur la page. En dessous de cette taille, mise en page classique.
- **Manette** (Xbox, PlayStation ou compatible, Gamepad API) : toute l'app se pilote sans souris ni clavier. La manette est lue localement, rien n'est enregistré ni envoyé.
- **Thème clair et sombre** : suit le système par défaut, réglable (Système / Clair / Sombre) dans le menu et dans Import et réglages, mémorisé.
- **Libellés en clair** : statuts (Pas encore importé, À corriger, À améliorer, Prêt), qualité des pièces (À recycler, Provisoire, Bonne, Excellente) et priorités (Urgent à Plus tard). Le score chiffré reste disponible dans « Voir le calcul ».
- **Images** : art des personnages et des cônes, icônes de pièces de reliques, de Voie, d'élément et de stat, issues de StarRailRes (jsDelivr, ou local après `sync-data:icons`). Chaque image a une taille fixée et un repli (initiales ou abréviation) si elle ne charge pas.
- La carte stellaire 3D et l'inclinaison des cartes de la v2 ont été retirées ; three.js n'est plus une dépendance.

### Raccourcis et confort

| Action | Comment |
|---|---|
| Aller à un perso ou à une vue | `Ctrl K` / `⌘ K` ou `/`, puis ↑ ↓ et Entrée (recherche sans accents) |
| Se déplacer | ↑ ↓ ← → (ou croix / stick gauche), puis Entrée (ou A) |
| Retour | Échap (ou B) : ferme le tiroir, puis revient à la vitrine, puis à Mes personnages |
| Perso précédent / suivant | Page préc. / Page suiv. (ou LT / RT) sur une fiche, ordre alphabétique ; dans les réglages, catégorie précédente / suivante |
| Rubrique précédente / suivante | LB / RB (les 4 pages, comme des chaînes) ; Start amène au menu des rubriques |
| Recherche | `Ctrl K` (ou Y) |
| Annuler une action | bouton « Annuler » du message en bas d'écran (relique enregistrée ou vidée, critères CUSTOM, import, effacement) |
| Retrouver un perso | les persos consultés récemment apparaissent en tête de la recherche |
| Tester une relique | « Pièce suivante » garde l'emplacement et le set ; les sets récents sont proposés en un clic |

Tri, filtres et mode d’affichage de la box, perso cible du testeur et thème sont mémorisés dans `localStorage` (`hsr-tc:ui:v1`, validé par Zod, réinitialisé proprement s'il est corrompu).

## Pipeline de données (`sync-data`)

1. Télécharge 13 fichiers depuis `raw.githubusercontent.com` (seul hôte autorisé) : `Mar-7th/StarRailRes/index_new/{fr,en}/` (personnages, cônes, sets, pièces, affixes principaux et secondaires, propriétés, chemins, éléments) et `Mar-7th/StarRailScore/score.json`.
2. Valide chaque entrée avec Zod. Une entrée invalide est ignorée avec un avertissement ; un personnage de la box manquant fait échouer la synchro.
3. Déduit le type de set (caverne / planaire) des slots de ses pièces, construit la table des rolls 5★ depuis `relic_sub_affixes.json` (base + pas × 2).
4. Écrit chaque JSON via fichier temporaire + renommage, et `meta.json` liste l'URL, la taille et le sha256 de chaque source.

## Moteur de scoring

Pour une relique et un profil de build :

- **Roll-équivalent** d'une sous-stat = valeur ÷ valeur de roll haute (ex. VIT : 2,0 / 2,3 / 2,6).
- **Poids effectif** : poids du build ; une stat plate vaut 40 % du poids de son équivalent en % ; une stat visée par une règle négative vaut 0 et génère un malus explicite.
- **Rolls pondérés** = Σ(roll-équivalent × poids effectif) − malus.
- **Maximum théorique** du slot = 6 × meilleur poids + les 3 poids suivants, dans le pool de sous-stats possible (la main stat en est exclue). Une pièce à 3 lignes en +0 est plafonnée à 8/9 de ce maximum.
- **Perfection** = rolls pondérés ÷ maximum. Verdict par défaut : < 40 % « À recycler », 40 à 65 % « Provisoire », 65 à 85 % « Bonne », ≥ 85 % « Excellente » (seuils réglables ; 65 % vient de la spec, 40 et 85 sont des valeurs par défaut).
- Mauvaise stat principale sur Corps, Pieds, Sphère ou Corde : « À recycler » immédiat.
- Pièce non montée : projection attendue (rolls moyens répartis uniformément) et meilleur cas (tous les rolls hauts sur la meilleure ligne).
- **Cross-box** : la pièce est évaluée pour les 51 profils (set + main stat + rolls pondérés). Au-delà de 65 % pour un autre profil, le testeur affiche « À garder » et liste ces persos sous « Autres persos qui en voudraient ».

## Sécurité

- **Aucun secret** dans le dépôt ni dans le bundle : l'API Mihomo est publique et ne demande pas de clé. Si une clé devient nécessaire un jour, elle passera par une variable d'environnement lue côté proxy (`process.env`), jamais par `import.meta.env` côté client.
- **Proxy Mihomo** : GET uniquement, UID `^\d{9,10}$`, langue en liste blanche (`fr`, `en`), URL protocol-relative refusée, aucun en-tête client relayé, timeout 15 s, réponse limitée à 5 Mo, erreurs génériques côté client. Il n'existe qu'en `dev` / `preview` ; sur un hébergement statique, utiliser le collage du JSON.
- **Entrées non fiables** (API, import de fichier, `localStorage`) : toujours validées par Zod. Import limité à 3 Mo ; un état stocké corrompu est sauvegardé sous une clé de secours au lieu d'être écrasé ; les clés `__proto__` sont retirées.
- **Rendu** : pas de `dangerouslySetInnerHTML`, `eval`, `new Function` ni `innerHTML` (interdits par ESLint). Liens externes en `rel="noopener noreferrer"`, slug Prydwen validé puis encodé.
- **En-têtes** : CSP injectée dans le build (scripts `self`, images `self` + `data:` + jsDelivr, connexions `self`, `object-src none`), plus `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` et `X-Frame-Options: DENY` sur les serveurs dev/preview. À reproduire dans la configuration de l'hébergeur (`frame-ancestors` n'est pas pris en compte dans une balise meta).
- **Erreurs** : un ErrorBoundary affiche un message générique, sans stack trace ; le détail part dans la console.
- **Synchro** : allowlist d'hôtes, timeouts, taille max, sha256 journalisé, chemins d'icônes validés par regex avant téléchargement.
- **CI** (`.github/workflows/ci.yml`) : `npm ci --ignore-scripts`, `npm audit --audit-level=high`, typecheck, lint, tests, build, plus CodeQL (`security-extended`). Permissions en lecture seule par défaut. Dependabot met à jour npm et les actions ; pour un durcissement maximal, épingler les actions par SHA.

## Limites connues

- L'adaptateur Mihomo a été écrit d'après le schéma documenté de `sr_info_parsed` et testé sur une fixture construite, pas sur une réponse réelle : à valider au premier import.
- Les sources ouvertes n'indiquent pas quels sets partagent une même Caverne : le planificateur de farm classe donc des sets, pas des domaines.
- Les images viennent de jsDelivr ; si le CDN est bloqué, l'interface affiche les initiales. `npm run sync-data:icons` permet de les servir en local. Un art de personnage pèse ~250 Ko : la grille les charge au défilement (`loading="lazy"`), seul l'art de la fiche ouverte est prioritaire.
- Un nom de set genré est affiché sous ses deux formes (« Libérateur/Libératrice ») : les données ne disent pas quel Pionnier le joueur utilise.
- Le service Mihomo n'était pas joignable depuis l'environnement de développement (réponse 502) : l'import réel de la vitrine reste à valider sur ta machine. Le message d'erreur affiché dans ce cas a été vérifié.
