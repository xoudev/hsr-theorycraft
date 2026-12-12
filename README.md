# HSR Theorycraft

Application web personnelle pour gérer, diagnostiquer et optimiser les builds du compte **Xou_** (UID 700638156) sur Honkai: Star Rail, méta 4.7.

Règle de conception : aucune recommandation n'est inventée. Chaque set, cône, palier ou poids affiché vient de l'une de ces trois couches, et l'interface indique laquelle :

| Couche | Fichier | Badge | Priorité |
|---|---|---|---|
| 3. Critères perso | `localStorage` (fiche perso, « Modifier les critères ») | « Critères personnalisés » | 1 |
| 2. Builds vérifiés 4.7 | `src/data/verified-builds.ts` (18 builds transcrits de la spec) | « Build vérifié 4.7 » | 2 |
| 1. Données communautaires | `src/data/generated/` (StarRailRes + StarRailScore ; sets : optimiseur Fribbels) | « Estimation communautaire » | 3 |

Un personnage sans build vérifié obtient les poids StarRailScore et, pour les sets, ceux que l'optimiseur de Fribbels ([fribbels/hsr-optimizer](https://github.com/fribbels/hsr-optimizer)) simule pour lui (source affichée : « optimiseur Fribbels », commit tracé dans `fribbels-sets.json`). Les sets génériques que Fribbels ajoute à toutes ses simulations pour comparer (ex. Aigle de la frontière du crépuscule) sont exclus : ce ne sont pas des recommandations. Ni cône ni palier pour ces persos. Sans aucune source de set (aujourd'hui : Asta, Tingyun, Yukong, Hanya), le testeur de relique les marque « set non vérifié », ou les ignore selon le réglage.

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
| `npm run import-fribbels-sets -- <clone hsr-optimizer>` | Relit les sets simulés par Fribbels dans un clone local (`git clone --depth 1 https://github.com/fribbels/hsr-optimizer.git`) et régénère `src/data/generated/fribbels-sets.json` (sets génériques exclus, sets validés contre les données du jeu, commit noté) |
| `npm test` | Vitest (moteur de scoring, paliers, cross-box, planner, imports, proxy, intégrité des données) |
| `npm run typecheck` / `npm run lint` | TypeScript strict / ESLint (règles de sécurité incluses) |
| `npm run build` puis `npm run preview` | Build statique + serveur de prévisualisation (proxy actif aussi) |

Les données générées sont versionnées : l'application fonctionne hors-ligne sans lancer la synchro. Le bouton « Ajouter la démo » (Réglages, catégorie Sauvegarde) ou « Essayer avec la démo » (accueil vide) ajoute Castorice et La Grande Herta avec des reliques d'exemple, sans écraser de personnage existant.

## Appli de bureau (Linux, Windows)

La même appli, en natif : Rust et [Slint](https://slint.dev) dans `desktop/` (cœur métier `desktop/core`, interface `desktop/app`). Données du jeu embarquées dans le binaire, fonctionne hors ligne ; seuls l'import de la vitrine (api.mihomo.me) et les images (cdn.jsdelivr.net) passent par le réseau, et les images peuvent être coupées dans les Réglages.

### Installer

Chaque push qui touche `desktop/` lance la CI « Bureau » (`.github/workflows/desktop.yml`). Si elle passe, les paquets sont dans les artefacts du run (onglet Actions, run du commit, section Artifacts), gardés 14 jours :

| Système | Fichier | Installation |
|---|---|---|
| Debian, Ubuntu, Mint… | `hsr-theorycraft_<version>_amd64.deb` | `sudo apt install ./hsr-theorycraft_<version>_amd64.deb`, puis « HSR Theorycraft » dans le menu des applis |
| Fedora et autres Linux | `hsr-theorycraft_<version>_x86_64.AppImage` | `chmod +x` sur le fichier, puis le lancer ; rien n'est installé. Il faut la bibliothèque FUSE 2 (Fedora : `sudo dnf install fuse-libs`), ou lancer avec `--appimage-extract-and-run` |
| Windows 10 ou 11 | `hsr-theorycraft_<version>_x64-setup.exe` | double-clic ; installation pour ton compte seulement, sans droits administrateur |

Le binaire Windows n'est pas signé : SmartScreen affichera « Windows a protégé votre ordinateur » au premier lancement (« Informations complémentaires », puis « Exécuter quand même »). Les noms de fichiers ci-dessus suivent le format de cargo-packager ; le nom exact est celui de l'artefact.

GitHub ne donne les artefacts qu'aux comptes connectés : un artefact arrive en `.zip`, à extraire avant usage. Pour vérifier un fichier, compare son empreinte à celle du résumé du run (section « Empreintes SHA-256 ») : `sha256sum <fichier>` sous Linux, `Get-FileHash .\<fichier> -Algorithm SHA256` dans PowerShell sous Windows.

### Compiler soi-même

```bash
# Rust 1.95 au minimum (la CI utilise 1.97.0), par rustup. Bibliothèques de compilation :
sudo apt install libfontconfig1-dev libudev-dev                     # Debian, Ubuntu
sudo dnf install gcc cmake git fontconfig-devel systemd-devel rustup  # Fedora (puis rustup-init)
cd desktop
cargo run --release --locked             # lance l'appli
cargo test --workspace --locked          # tests du moteur, des imports et de l'interface
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo deny check                         # failles connues, licences, sources (cargo install --locked cargo-deny)

# Paquets (cargo install --locked cargo-packager@0.11.8), depuis desktop/app :
cargo packager --release --formats deb   # ou appimage ; nsis sous Windows
```

### Installer depuis les sources, sans paquet (Fedora ou autre)

Pour ton compte seulement, sans `sudo` après les outils de compilation :

```bash
git clone https://github.com/xoudev/hsr-theorycraft.git
cd hsr-theorycraft/desktop
cargo build --release --locked
install -Dm755 target/release/hsr-theorycraft ~/.local/bin/hsr-theorycraft
for s in 32 48 64 128 256 512; do
  install -Dm644 app/assets/icons/${s}x${s}.png ~/.local/share/icons/hicolor/${s}x${s}/apps/hsr-theorycraft.png
done
mkdir -p ~/.local/share/applications
cat > ~/.local/share/applications/hsr-theorycraft.desktop <<EOF
[Desktop Entry]
Type=Application
Name=HSR Theorycraft
Comment=Builds Honkai: Star Rail : reliques, verdicts et équipes.
Exec=$HOME/.local/bin/hsr-theorycraft
Icon=hsr-theorycraft
Terminal=false
Categories=Utility;
StartupWMClass=hsr-theorycraft
EOF
```

Mise à jour : `git pull`, puis `cargo build --release --locked` et la ligne `install -Dm755` ci-dessus. Désinstallation : supprimer `~/.local/bin/hsr-theorycraft`, le fichier `.desktop` et les icônes `hsr-theorycraft.png` (tes données restent, voir ci-dessous).

### Où sont mes données

| Système | Données (compte, critères, inventaire, réglages) | Cache des images |
|---|---|---|
| Linux | `~/.local/share/hsr-theorycraft` | `~/.cache/hsr-theorycraft` |
| Windows | `%APPDATA%\hsr-theorycraft\data` | `%LOCALAPPDATA%\hsr-theorycraft\cache` |

Désinstaller l'appli ne les efface pas (on peut réinstaller sans rien perdre). Pour tout effacer : Réglages, Sauvegarde, « Tout effacer », ou supprimer ces dossiers. Pour un autre dossier (clé USB, tests), lancer avec `HSR_TC_DATA_DIR=/chemin/absolu`.

### Imports

Réglages, Importer : vitrine par UID, fichier d'un scanner de reliques, sauvegarde de l'optimiseur Fribbels, sauvegarde de l'appli (celle du site est acceptée). Un fichier peut aussi être déposé sur la fenêtre. Chaque fichier est lu en entier puis validé (taille bornée, schéma strict) ; un aperçu dit ce qui va changer, et rien n'est écrit avant la confirmation.

### Sécurité (bureau)

- **Réseau** : deux hôtes seulement, en liste blanche (api.mihomo.me, cdn.jsdelivr.net), HTTPS avec certificats du système, aucune redirection suivie, délais (10 s pour se connecter, 25 s au total) et tailles bornés (vitrine 5 Mo, image 8 Mo). Aucun secret : ces services sont publics.
- **Liens** : l'appli n'ouvre dans le navigateur que des liens `https` vers les sites des sources citées (liste blanche dans `src/platform.rs`), passés en un seul argument, sans shell.
- **Fichiers importés** : lus en entier (32 Mo au plus), validés par un schéma strict avant tout usage, aperçu puis confirmation. Images décodées avec des limites (4096 × 4096 px). Les données sont écrites de façon atomique (fichier temporaire puis renommage).
- **Code** : aucun `unsafe` dans nos sources (interdit par les lints, vérifié en CI), aucune erreur brute montrée à l'utilisateur (messages courts, détails sur la sortie d'erreur).
- **CI** (`.github/workflows/desktop.yml`) : format, clippy avec avertissements bloquants, tests sous Linux et Windows, cargo-deny (failles connues RustSec, licences, sources) ; permissions en lecture seule, aucun secret. Dependabot suit aussi les crates (`/desktop`).
- **Paquets** : le binaire n'est pas signé (pas de certificat de signature de code). Pour vérifier un téléchargement, comparer son empreinte (`sha256sum`) avec celle du résumé du run de la CI.

### Icône

`desktop/app/assets/icon.svg` (48 px et plus) et `icon-small.svg` (16 à 32 px) sont les sources ; les PNG et le `.ico` de `assets/icons/` en sont des rendus. Pour les refaire après une retouche : rendre chaque SVG en PNG transparent aux tailles 16, 24, 32 (variante small), 48, 64, 128, 256 et 512, puis `convert 16.png 24.png 32.png 48.png 64.png 128.png 256.png icon.ico` (ImageMagick).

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
  ui/                    Vues (Mes personnages, Fiche perso, Tester une relique, Équipes, Réglages),
                         components/ (Logo, NavIcon, CommandPalette, ThemeChoice, media : affiches, étagères et panneaux,
                         RelicStage : colonne des reliques, primitives), tv/ (navigation spatiale, manette), nav.ts, toasts, préférences d'UI
```

## Interface

Choix visuels et règles de design : voir [`DESIGN.md`](DESIGN.md).

Quatre pages, chacune répond à une question :

| Page | Question | Contenu |
|---|---|---|
| Mes personnages (`#/box`) | Par qui commencer ? | page qui défile : en premier écran le quai, avec le perso mis en avant (« Prochain départ » : le plus urgent par défaut) et « Ouvrir la fiche » / « Tester une relique », à côté du tableau des départs (jusqu'à 8 lignes, une ligne en choisit un autre). En dessous, « Reprendre » (persos ouverts récemment) puis un billet par perso, groupés par statut. Pour trouver un perso par son nom : la recherche |
| Fiche perso (`#/char/:id`) | Ce perso est-il prêt ? | page qui défile. En haut, l'art en pied, le nom, le statut, Avancement / Actions / Reliques, les sets portés et les boutons « Voir quoi faire », « Modifier les critères », « Tester une relique », puis le plan de ligne des 6 reliques dans la couleur de l'élément (Caverne, correspondance, Planaire ; anneau de qualité ; clic, Entrée ou A pour saisir une pièce). En dessous, les sections À faire, Build conseillé, Détail des reliques et Stats et traces, avec une barre de sections collée en haut |
| Tester une relique (`#/drop`) | Je garde cette pièce ? | Pour qui ? (liste à gauche sur un écran d'au moins 1536 px, avec les persos récents en tête ; liste déroulante sinon), la pièce, puis le verdict, tamponné sur un billet, et les autres persos qui en voudraient |
| Équipes (`#/plan`) | Quoi farmer ? | combinaison d'équipes, les 3 équipes (membres en affiches), sets à farmer dans l'ordre |
| Réglages (`#/data`) | Où sont mes données ? | menu de catégories (une à la fois sur grand écran) ; import de la vitrine, sauvegarde, thème, seuils de qualité, provenance des données |

- **v7, l'Express** (détails dans `DESIGN.md`) : l'app est une gare de l'Astral Express. Barre de ligne en haut avec les quatre stations et la rame rouge sur la page courante, tableau des départs à palettes, billets, plan de ligne des reliques, verdict tamponné. Titres en Big Shoulders Display (signalétique), texte en Overpass (panneaux routiers), polices auto-hébergées. Écran d'ouverture une fois par session (une touche le passe). Tout mouvement est coupé si le système demande moins d'animations.
- **Grand écran** (fenêtre d'au moins 1024 × 576 px) : barre de ligne en haut, navigation aux flèches comme avec une télécommande ; la page défile et suit le focus. En dessous de cette taille (téléphone), la ligne passe dans une barre en bas.
- **Manette** (Xbox, PlayStation ou compatible, Gamepad API) : toute l'app se pilote sans souris ni clavier. La manette est lue localement, rien n'est enregistré ni envoyé.
- **Thème clair et sombre** : suit le système par défaut, réglable (Système / Clair / Sombre) dans Réglages, catégorie Apparence, mémorisé. Le quai de l'accueil, la vitrine de la fiche, les en-têtes et les barres de navigation restent de nuit, comme un quai éclairé ; billets et formulaires suivent le thème.
- **Libellés en clair** : statuts (Pas encore importé, À corriger, À améliorer, Prêt), qualité des pièces (À recycler, Provisoire, Bonne, Excellente) et priorités (Urgent à Plus tard). Le score chiffré reste disponible dans « Voir le calcul ».
- **Images** : art des personnages et des cônes, icônes de pièces de reliques, de Voie, d'élément et de stat, issues de StarRailRes (jsDelivr, ou local après `sync-data:icons`). Chaque image a une taille fixée et un repli (initiales ou abréviation) si elle ne charge pas.
- La carte stellaire 3D et l'inclinaison des cartes de la v2 ont été retirées ; three.js n'est plus une dépendance.

### Raccourcis et confort

| Action | Comment |
|---|---|
| Aller à un perso ou à une vue | `Ctrl K` / `⌘ K` ou `/`, puis ↑ ↓ et Entrée (recherche sans accents) |
| Se déplacer | ↑ ↓ ← → (ou croix / stick gauche), puis Entrée (ou A) |
| Retour | Échap (ou B) : ferme le panneau, puis revient à Mes personnages |
| Perso précédent / suivant | Page préc. / Page suiv. (ou LT / RT) sur une fiche, ordre alphabétique ; dans les réglages, catégorie précédente / suivante |
| Rubrique précédente / suivante | LB / RB (les 4 pages, comme des chaînes) ; Start, ou ← au bord de l'écran, amène au rail sur la rubrique courante, → revient au contenu |
| Recherche | `Ctrl K` ou `/` (ou Y), bouton « Rechercher » du rail, « Chercher » de la barre du bas |
| Annuler une action | bouton « Annuler » du message en bas d'écran (relique enregistrée ou vidée, critères CUSTOM, import, effacement) |
| Retrouver un perso | les persos consultés récemment apparaissent en tête de la recherche |
| Tester une relique | « Pièce suivante » garde l'emplacement et le set ; les sets récents sont proposés en un clic |

Persos et sets récents, perso cible du testeur et thème sont mémorisés dans `localStorage` (`hsr-tc:ui:v1`, validé par Zod, réinitialisé proprement s'il est corrompu).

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
- Sets : Prydwen ne publie pas de données réutilisables ; les sets hors builds vérifiés viennent donc de l'optimiseur Fribbels. Ce sont ceux de ses simulations (le meilleur set et quelques alternatives), pas une liste exhaustive : une pièce d'un set jouable mais non simulé sera jugée « hors set ». Dans ce cas, ajoute le set au perso avec « Modifier les critères ». Les supports sans simulation chez Fribbels et sans build vérifié restent sans set connu.
- Les sources ouvertes n'indiquent pas quels sets partagent une même Caverne : le planificateur de farm classe donc des sets, pas des domaines.
- Les images viennent de jsDelivr ; si le CDN est bloqué, l'interface affiche les initiales. `npm run sync-data:icons` permet de les servir en local. Un art de personnage pèse ~250 Ko : la grille les charge au défilement (`loading="lazy"`), seul l'art de la fiche ouverte est prioritaire.
- Un nom de set genré est affiché sous ses deux formes (« Libérateur/Libératrice ») : les données ne disent pas quel Pionnier le joueur utilise.
- Le service Mihomo n'était pas joignable depuis l'environnement de développement (réponse 502) : l'import réel de la vitrine reste à valider sur ta machine. Le message d'erreur affiché dans ce cas a été vérifié.
